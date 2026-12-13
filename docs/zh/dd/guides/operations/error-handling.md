---
sidebar_label: "错误处理"
title: "错误处理 - CyberGo DD | 日志错误管理"
description: "CyberGo DD 错误处理指南：LoggerError 结构化错误类型与 WriterError、MultiWriterError 层级体系、31 个哨兵错误的 errors.Is 匹配、写入与运行时错误处理模式、钩子错误与全局日志记录器错误处理。"
sidebar_position: 3
---

# 错误处理

> 📖 **使用教程** · 完整 API 签名见 [常量与错误](../../api-reference/core/constants)

DD 定义了结构化的错误体系，便于精确识别和处理各类错误。

## 错误类型

DD 库方法返回的错误均为哨兵错误的包装，统一用 `errors.Is(err, dd.ErrNilLogger)` 这类调用按具体哨兵值匹配；对库返回值做 `errors.As(*LoggerError)` 不会匹配。`LoggerError` 是调用方构造自己错误的工具，见下节。

### LoggerError

结构化错误，包含错误码、消息、原因和上下文：

```go
type LoggerError struct { ... }

// 创建（直接使用 LoggerError 结构体字段）
err := &dd.LoggerError{
    Code:    "CUSTOM_CODE",
    Message: "错误描述",
}

// 包装（使用 LoggerError 结构体字段）
err := &dd.LoggerError{
    Code:    "WRAP_CODE",
    Message: "包装描述",
    Cause:   originalErr,
}
```

方法：

| 方法 | 说明 |
|------|------|
| `Error() string` | 错误消息 |
| `Unwrap() error` | 获取内部错误 |
| `Is(target error) bool` | 错误比较 |
| `WithContext(key, value)` | 添加上下文信息 |
| `WithField(key, value)` | 添加字段信息 |

```go
err := &dd.LoggerError{
    Code:    "DB_ERROR",
    Message: "查询失败",
    Cause:   dbErr,
}
err = err.WithContext("query", "SELECT * FROM users")
err = err.WithField("retry_count", 3)
```

### WriterError

写入器错误，包含 Writer 索引和原始错误。

```go
type WriterError struct {
    Index  int
    Writer io.Writer
    Err    error
}
```

### MultiWriterError

多写入器聚合错误。

```go
type MultiWriterError struct { ... }
```

方法：`HasErrors()`、`ErrorCount()`、`FirstError()`

## 错误处理模式

### errors.Is 匹配

```go
logger, err := dd.New(config)
if err != nil {
    if errors.Is(err, dd.ErrMultipleConfigs) {
        // New(cfg1, cfg2) 传了多个 Config（0 或 1 个才合法）
    }
    if errors.Is(err, dd.ErrInvalidLevel) {
        // 配置校验失败：Level 超出 LevelDebug~LevelFatal 范围
    }
}
```

### 写入错误处理

```go
logger.SetWriteErrorHandler(func(w io.Writer, err error) {
    // 自定义写入错误处理
    // 注意：此回调在 writer.Write() 失败**或 panic**（panic 会被转为错误）时触发，传入的是 writer 自身错误；
    // dd.ErrWriterNotFound 由 RemoveWriter 直接返回给调用者，不会经此回调传递。
    // dd 不会合成 io.ErrShortWrite：writer 短写但未返回错误时会被静默忽略、不触发本回调；
    // 因此 errors.Is(err, io.ErrShortWrite) 仅当 writer 自身按约定返回该错误时才匹配。
    if errors.Is(err, io.ErrShortWrite) {
        // writer 自身报告了短写（如自定义 writer 实现 io.Writer 短写约定）
        return
    }
    // 记录错误指标
    metrics.WriteErrors.Inc()
})
```

### 运行时错误处理

```go
// 添加 Writer
if err := logger.AddWriter(w); err != nil {
    if errors.Is(err, dd.ErrLoggerClosed) {
        // 日志记录器已关闭
        return
    }
    if errors.Is(err, dd.ErrNilWriter) {
        // Writer 为空
        return
    }
}

// 设置级别
if err := logger.SetLevel(dd.LevelDebug); err != nil {
    if errors.Is(err, dd.ErrInvalidLevel) {
        // 无效级别
    }
}
```

### 安全错误

```go
fw, err := dd.NewFileWriter(userPath, dd.DefaultFileWriterConfig())
if err != nil {
    if errors.Is(err, dd.ErrPathTraversal) {
        // 路径遍历攻击
        log.Fatal("检测到路径遍历攻击")
    }
    if errors.Is(err, dd.ErrNullByte) {
        // Null 字节注入
        log.Fatal("检测到 null 字节注入")
    }
    if errors.Is(err, dd.ErrSymlinkNotAllowed) {
        // 符号链接不允许
    }
}
```

### 模式错误

```go
filter, err := dd.NewCustomSensitiveDataFilter(pattern)
if err != nil {
    if errors.Is(err, dd.ErrReDoSPattern) {
        // ReDoS 风险模式
        log.Fatal("正则模式存在 ReDoS 风险")
    }
    if errors.Is(err, dd.ErrInvalidPattern) {
        // 无效正则
    }
    if errors.Is(err, dd.ErrPatternTooLong) {
        // 模式过长
    }
}
```

## 钩子错误

使用钩子时可通过钩子配置的 `ErrorHandler` 回调来捕获和处理钩子执行中的错误：

```go
// 通过 HooksConfig 配置钩子错误处理
registry := dd.NewHooksFromConfig(dd.HooksConfig{
    ErrorHandler: func(event dd.HookEvent, hc *dd.HookContext, err error) {
        // 自定义钩子错误处理
        handleHookError(event.String(), err)
    },
})
cfg := dd.DefaultConfig()
cfg.Hooks = registry
logger, _ := dd.New(cfg)
```

## 全局日志记录器错误

```go
// 初始化时检查
err := dd.InitDefault(cfg)
if err != nil {
    log.Fatal(err)
}

// 运行时检查
if err := dd.DefaultInitError(); err != nil {
    fmt.Println("全局日志记录器初始化有误：", err)
}
```

## 下一步

- [常量与错误](../../api-reference/core/constants) -- 完整错误码列表
- [HookRegistry](../../api-reference/core/hooks) -- 钩子系统 API
- [安全过滤](../../api-reference/security-audit/security) -- 安全相关错误
