---
sidebar_label: "文件输出与轮换"
title: "文件输出与轮换 - CyberGo DD | 文件日志配置指南"
description: "CyberGo DD 文件输出与日志轮换配置指南：FileWriter 大小轮换与时间清理策略、BufferedWriter 缓冲写入与刷新时机、MultiWriter 多目标分发、运行时动态 Writer 管理与自定义 Writer 实现，构建可靠的生产级文件日志方案。"
sidebar_position: 4
---

# 文件输出与轮换

> 📖 **使用教程** · 完整 API 签名见 [输出目标 - FileWriter、BufferedWriter](../../api-reference/output-integration/writers)

DD 提供灵活的文件输出能力，支持自动轮换、缓冲写入和多目标分发，适合生产环境使用。

## 快速开始

### 基本文件输出

```go
package main

import (
	"log"

	"github.com/cybergodev/dd"
)

func main() {
	cfg := dd.DefaultConfig()
	cfg.Targets = []dd.OutputTarget{
		dd.FileOutput("logs/app.log"),
	}
	logger, err := dd.New(cfg)
	if err != nil {
		log.Fatal(err)
	}
	defer logger.Close()

	logger.Info("日志将写入文件") // 日志将写入 logs/app.log
}
```

### 控制台 + 文件双输出

```go
cfg := dd.DefaultConfig()
cfg.Targets = []dd.OutputTarget{
    dd.ConsoleOutput(),
    dd.FileOutput("logs/app.log"),
}
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer logger.Close()
```

## FileWriter 轮换配置

FileWriter 支持按大小自动轮换，按时间清理旧文件：

### 默认配置

```go
cfg := dd.DefaultFileWriterConfig()
// MaxSizeMB:   100   — 单文件最大 100MB
// MaxAge:      30 * 24 * time.Hour  — 保留 30 天
// MaxBackups:  10    — 最多保留 10 个备份
// Compress:    false — 不压缩
```

### 自定义轮换策略

```go
// 高流量服务：小文件、快速轮换
fwCfg := dd.DefaultFileWriterConfig()
fwCfg.MaxSizeMB = 50                // 50MB 轮换
fwCfg.MaxBackups = 20               // 保留 20 个备份
fwCfg.MaxAge = 7 * 24 * time.Hour   // 7 天清理
fwCfg.Compress = true      // 压缩旧文件

fw, err := dd.NewFileWriter("logs/app.log", fwCfg)
if err != nil {
    log.Fatal(err)
}

cfg := dd.DefaultConfig()
cfg.Targets = []dd.OutputTarget{dd.CustomOutput(fw)}
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer logger.Close()
```

### JSON 格式日志文件

```go
cfg := dd.DefaultConfig()
cfg.Format = dd.FormatJSON
cfg.Targets = []dd.OutputTarget{
    dd.FileOutput("logs/app.json"),
}
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer logger.Close()
```

轮换后的文件命名规则：

```text
logs/app.log           ← 当前日志
logs/app_log_1.log     ← 第一次轮换（较旧的备份）
logs/app_log_2.log     ← 第二次轮换（最新的备份）
logs/app_log_1.log.gz  ← 启用 Compress 后旧备份会被压缩为 .gz
```

每次轮换使用比现有编号更大的新编号（`maxIndex + 1`），因此**编号最大的是最新备份**；清理超出 `MaxBackups` 的备份时**从最小编号开始删除**。

:::info 压缩与备份不并存
启用 `Compress` 后，压缩在轮换之后由单独 goroutine 异步进行：先写入 `.gz.tmp` 临时文件，校验通过后原子改名为 `.log.gz`，再删除原 `.log` 备份，二者不会并存。
:::

## BufferedWriter 缓冲写入

在高吞吐场景下，使用 `BufferedWriter` 减少 I/O 次数：

```go
// 创建文件 Writer
fw, err := dd.NewFileWriter("logs/app.log", dd.DefaultFileWriterConfig())
if err != nil {
    log.Fatal(err)
}

// 包装为缓冲 Writer
bwCfg := dd.DefaultBufferedWriterConfig()
// BufferSize: 1024  — 1KB 缓冲
// FlushTime:  100ms — 100ms 自动刷新

bw, err := dd.NewBufferedWriter(fw, bwCfg)
if err != nil {
    log.Fatal(err)
}

cfg := dd.DefaultConfig()
cfg.Targets = []dd.OutputTarget{dd.CustomOutput(bw)}
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer logger.Close() // Close 时自动 Flush
```

### 调优建议

| 场景 | BufferSize | FlushTime | 说明 |
|------|-----------|-----------|------|
| 低延迟要求 | 1024 | 10ms | 默认缓冲 + 高频刷新，减少延迟（BufferSize 低于 1024 会被钳制到默认值） |
| 通用场景 | 1024 | 100ms | 默认值，平衡延迟与吞吐 |
| 高吞吐量 | 4096 | 500ms | 大缓冲，最大化吞吐 |
| 批处理任务 | 8192 | 1000ms | 大缓冲，适合离线处理（上限为 10MB） |

:::warning 数据安全
BufferedWriter 在缓冲区达半满（BufferSize/2）时按行边界刷新，定时器（FlushTime）到期时刷新全部缓冲数据。程序异常退出可能导致缓冲区中的数据丢失。确保调用 `Close()` 或 `Flush()` 以保证数据完整。
:::

## MultiWriter 多目标分发

```go
// 同时写入文件和远程服务
fw, err := dd.NewFileWriter("logs/app.log", dd.DefaultFileWriterConfig())
if err != nil {
    log.Fatal(err)
}
remote := &RemoteLogWriter{endpoint: "http://log-service/ingest"}

mw := dd.NewMultiWriter(fw, remote)

cfg := dd.DefaultConfig()
cfg.Targets = []dd.OutputTarget{dd.CustomOutput(mw)}
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer logger.Close()
```

MultiWriter 将日志分发到所有 Writer，某个 Writer 失败不影响其他 Writer。

## 动态 Writer 管理

Logger 支持运行时添加和移除 Writer：

```go
// 运行时添加 Writer
fw, err := dd.NewFileWriter("logs/debug.log", dd.DefaultFileWriterConfig())
if err != nil {
    log.Fatal(err)
}
err = logger.AddWriter(fw)

// 运行时移除 Writer
err = logger.RemoveWriter(fw)

// 查询当前 Writer 数量
count := logger.WriterCount()
_ = count
```

:::tip 使用场景
动态 Writer 适合需要在运行时切换日志目标的场景，如：调试模式开启时添加详细日志文件，或磁盘空间不足时切换到远程日志服务。
:::

## 自定义 Writer

实现 `io.Writer` 接口即可创建自定义输出目标：

```go
// 网络日志发送器
type LogstashWriter struct {
    endpoint string
    client   *http.Client
}

func (w *LogstashWriter) Write(p []byte) (n int, err error) {
    resp, err := w.client.Post(w.endpoint, "application/json", bytes.NewReader(p))
    if err != nil {
        return 0, err
    }
    defer resp.Body.Close()
    return len(p), nil
}

// 使用自定义 Writer
cfg := dd.DefaultConfig()
cfg.Format = dd.FormatJSON
cfg.Targets = []dd.OutputTarget{
    dd.FileOutput("logs/app.json"),
    dd.CustomOutput(&LogstashWriter{
        endpoint: "http://logstash:5044",
        client:   &http.Client{Timeout: 5 * time.Second},
    }),
}
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer logger.Close()
```

## 生产环境推荐配置

```go
func NewProductionLogger() (*dd.Logger, error) {
    // 文件 Writer：中等轮换 + 压缩
    fwCfg := dd.DefaultFileWriterConfig()
    fwCfg.MaxSizeMB = 100
    fwCfg.MaxAge = 30 * 24 * time.Hour
    fwCfg.MaxBackups = 15
    fwCfg.Compress = true

    fw, err := dd.NewFileWriter("logs/app.json", fwCfg)
    if err != nil {
        return nil, err
    }

    // 缓冲包装
    bw, err := dd.NewBufferedWriter(fw, dd.DefaultBufferedWriterConfig())
    if err != nil {
        return nil, err
    }

    cfg := dd.DefaultConfig()
    cfg.Level = dd.LevelInfo
    cfg.Format = dd.FormatJSON
    cfg.Targets = []dd.OutputTarget{
        dd.ConsoleOutput(),
        dd.CustomOutput(bw),
    }
    return dd.New(cfg)
}
```

## 下一步

- [结构化日志](./structured-logging) -- 字段与链式调用
- [日志采样](../operations/sampling) -- 高吞吐场景降量
- [API 参考 - Writers](../../api-reference/output-integration/writers) -- Writer 完整 API
- [性能优化](../../advanced/performance) -- 性能调优建议
