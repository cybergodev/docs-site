---
sidebar_label: "概述"
title: "日志库 - CyberGo DD | 结构化日志与多输出目标"
description: "CyberGo DD 是高性能 Go 结构化日志库，提供线程安全的日志记录、多输出目标、文件自动轮换、敏感数据过滤、字段验证、异步审计日志与 HMAC 完整性签名，内置钩子系统、上下文集成、日志采样与结构化错误处理。"
---

# DD

DD 是 CyberGo 组织推出的高性能结构化日志库，提供线程安全的日志记录、灵活的输出目标配置和安全防护能力。

## 特性

- **结构化日志** -- 支持类型安全的字段记录，可选 JSON 格式输出
- **多输出目标** -- 同时输出到控制台、文件、自定义 `io.Writer`
- **文件轮换** -- 按大小自动轮换，支持备份数量限制和时间保留策略
- **敏感数据过滤** -- 内置正则模式，自动脱敏密码、密钥、Token 等敏感信息
- **字段验证** -- 字段键命名约定校验（snake_case/camelCase 等）与 Log4Shell 注入防护
- **审计日志** -- 异步审计事件记录，支持 HMAC 完整性签名与序列号
- **钩子系统** -- BeforeLog、AfterLog、OnRotate 等生命周期钩子
- **上下文集成** -- 提供 TraceID/SpanID/RequestID 的 context 工具与 ContextExtractor 扩展点，详见[分布式追踪集成](./guides/integration/context-tracing)
- **日志采样** -- 高吞吐场景下可选的日志采样策略
- **低分配优化** -- 缓冲池复用让简单、结构化与 JSON 日志的热路径保持 0 allocs/op，降低 GC 压力

## 安装

```bash
go get github.com/cybergodev/dd
```

## 快速开始

```go
package main

import (
	"time"

	"github.com/cybergodev/dd"
)

func main() {
	// 使用默认日志记录器
	dd.Info("服务启动")

	// 结构化日志
	dd.InfoWith("请求处理完成",
		dd.String("method", "GET"),
		dd.Int("status", 200),
		dd.Duration("elapsed", 150*time.Millisecond),
	)

	// 创建自定义日志记录器
	logger, _ := dd.New(dd.DefaultConfig())
	defer logger.Close()

	logger.Info("自定义日志记录器已创建")
}
```

## 文档导航

**入门**

- [快速开始](./getting-started/) -- 5 分钟入门指南
- [安装](./getting-started/installation) -- 环境要求与依赖集成
- [全局 Logger](./getting-started/global-logger) -- 包级便捷函数与默认日志记录器
- [速查表](./getting-started/cheatsheet) -- 常用 API 速查

**指南**

- [核心概念](./guides/basics/core-concepts) -- Logger 体系、处理管道、接口层次
- [配置详解](./guides/basics/configuration) -- Config 结构体、预设方案、输出目标
- [结构化日志](./guides/basics/structured-logging) -- 字段构造器、链式调用
- [文件输出与轮换](./guides/basics/file-output) -- FileWriter、BufferedWriter
- [日志采样](./guides/operations/sampling) -- 高吞吐场景日志降量策略
- [钩子系统](./guides/operations/hooks) -- 生命周期钩子扩展
- [错误处理](./guides/operations/error-handling) -- 结构化错误、哨兵错误、errors.Is

**安全**

- [敏感数据过滤](./guides/security/sensitive-filtering) -- 自动脱敏、安全等级
- [字段验证](./guides/security/field-validation) -- 命名约定校验、Log4Shell 防护
- [审计日志](./guides/security/audit-logging) -- 异步审计事件、完整性签名
- [完整性](./guides/security/integrity) -- HMAC 签名与审计事件验证
- [合规](./guides/security/compliance) -- HIPAA/PCI-DSS/政府标准场景映射
- [生产检查清单](./guides/security/production-checklist) -- 上线前逐项确认

**集成与示例**

- [分布式追踪集成](./guides/integration/context-tracing) -- TraceID/SpanID/RequestID
- [迁移指南](./guides/integration/migration) -- 从 log/slog/zap/logrus 迁移
- [基础示例](./examples/basic-usage) -- 实用代码示例
- [Web 服务集成](./examples/web-service) -- HTTP 服务完整示例
- [安全与审计实战](./examples/security-audit) -- 安全过滤与审计日志
- [测试模式](./examples/testing-patterns) -- LoggerRecorder 测试断言
- [性能优化](./advanced/performance) -- 调优手段与基准数据

**参考**

- [API 参考](./api-reference/) -- 完整 API 文档
- [FAQ](./faq/) -- 常见问题
