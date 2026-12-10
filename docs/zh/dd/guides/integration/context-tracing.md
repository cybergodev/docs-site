---
sidebar_label: "分布式追踪集成"
title: "分布式追踪集成 - CyberGo DD | Context 与追踪指南"
description: "CyberGo DD 分布式追踪集成指南：TraceID、SpanID、RequestID 上下文传播，日志方法不接受 Context 参数的架构限制与出路、HTTP 中间件集成、请求作用域 LoggerEntry 日志模式与微服务间 HTTP 头传播实践。"
sidebar_position: 1
---

# 分布式追踪集成

DD 提供基于 `context.Context` 的追踪标识工具函数（`WithTraceID`/`GetTraceID` 等），便于在微服务架构中关联日志。**DD 的日志方法不接受 `context.Context` 参数**，无法自动从请求作用域提取 TraceID——追踪标识须通过 `WithFields()` 手动作为字段附加（详见 [HTTP 中间件集成](#http-中间件集成)）。

## 上下文键

DD 预定义三种上下文键：

| 键 | 说明 | 用途 |
|-----|------|------|
| `ContextKeyTraceID` | 追踪 ID | 跨服务追踪，关联一次完整请求链路 |
| `ContextKeySpanID` | Span ID | 服务内操作追踪 |
| `ContextKeyRequestID` | 请求 ID | 单次请求唯一标识 |

## 基本用法

### 设置和获取

```go
ctx := context.Background()

// 设置追踪标识
ctx = dd.WithTraceID(ctx, "trace-abc123")
ctx = dd.WithSpanID(ctx, "span-def456")
ctx = dd.WithRequestID(ctx, "req-789")

// 获取追踪标识
traceID := dd.GetTraceID(ctx)    // "trace-abc123"
spanID := dd.GetSpanID(ctx)      // "span-def456"
requestID := dd.GetRequestID(ctx) // "req-789"
```

### 为何不能「自动提取」到日志

:::warning 当前限制
DD 的日志方法（`Info`、`InfoWith` 等）不接受 `context.Context` 参数，也没有从调用栈读取请求作用域 context 的机制——追踪标识必须由调用方显式放入字段（见下方 HTTP 中间件集成）。
:::

```go
// 推荐方式：使用 WithFields 手动传递追踪字段
reqLog := logger.WithFields(
    dd.String("trace_id", traceID),
    dd.String("request_id", requestID),
)
reqLog.Info("处理请求")
```

## HTTP 中间件集成

### 基本追踪中间件

```go
func TracingMiddleware(logger *dd.Logger) func(http.Handler) http.Handler {
    return func(next http.Handler) http.Handler {
        return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
            // 从请求头提取或生成追踪标识
            traceID := r.Header.Get("X-Trace-ID")
            if traceID == "" {
                traceID = uuid.New().String()
            }

            requestID := r.Header.Get("X-Request-ID")
            if requestID == "" {
                requestID = uuid.New().String()
            }

            // 注入到 context
            ctx := r.Context()
            ctx = dd.WithTraceID(ctx, traceID)
            ctx = dd.WithRequestID(ctx, requestID)

            // 创建请求作用域的日志 Entry
            reqLog := logger.WithFields(
                dd.String("trace_id", traceID),
                dd.String("request_id", requestID),
            )

            // 将 Logger 传递给处理器（使用自定义类型键避免冲突）
            type ctxKey struct{}
            ctx = context.WithValue(ctx, ctxKey{}, reqLog)
            next.ServeHTTP(w, r.WithContext(ctx))

            reqLog.InfoWith("请求完成",
                dd.String("method", r.Method),
                dd.String("path", r.URL.Path),
            )
        })
    }
}
```

### 完整的请求追踪示例

<!-- check-code: skip -->
```go
package main

import (
    "net/http"

    "github.com/cybergodev/dd"
)

type Handler struct {
    log *dd.LoggerEntry
}

func (h *Handler) GetUser(w http.ResponseWriter, r *http.Request) {
    ctx := r.Context()

    // 从 context 获取追踪信息
    traceID := dd.GetTraceID(ctx)
    reqID := dd.GetRequestID(ctx)

    h.log.InfoWith("查询用户",
        dd.String("trace_id", traceID),
        dd.String("request_id", reqID),
        dd.String("user_id", r.PathValue("id")),
    )

    // 业务逻辑...

    h.log.InfoWith("查询完成",
        dd.String("trace_id", traceID),
        dd.Int("status", 200),
    )
}
```

## ContextExtractor 自定义提取器

`ContextExtractor` 在每次日志写入时以 `context.Background()` 调用（见上文限制），因此适用于静态/全局元数据而非请求作用域数据：

- 从全局 context 或 goroutine-local 存储提取静态字段
- 结合 HTTP 中间件手动将追踪字段传递给 `WithFields`

### 自定义提取器示例

```go
// 自定义提取器：为每条日志附加静态/全局元数据
func tenantExtractor(ctx context.Context) []dd.Field {
    return []dd.Field{
        dd.String("service", "order-service"),
        dd.String("env", os.Getenv("APP_ENV")),
    }
}

// 注册提取器
logger.AddContextExtractor(tenantExtractor)
```

### 组合多个提取器

```go
// 注册多个提取器以收集不同的全局元数据
logger.AddContextExtractor(func(ctx context.Context) []dd.Field {
    return []dd.Field{
        dd.String("hostname", getHostname()),
        dd.String("version", buildVersion),
    }
})

logger.AddContextExtractor(tenantExtractor)
```

## 微服务间传播

在微服务调用中，追踪标识通过 HTTP 头传播：

```go
// 发送端：将追踪标识注入请求头
func callUpstream(ctx context.Context, url string) (*http.Response, error) {
    req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
    if err != nil {
        return nil, err
    }

    // 传播追踪标识
    if traceID := dd.GetTraceID(ctx); traceID != "" {
        req.Header.Set("X-Trace-ID", traceID)
    }
    if reqID := dd.GetRequestID(ctx); reqID != "" {
        req.Header.Set("X-Request-ID", reqID)
    }

    return http.DefaultClient.Do(req)
}
```

## 请求作用域日志模式

```go
type RequestLogger struct {
    log    *dd.LoggerEntry
    ctx    context.Context
    start  time.Time
}

func NewRequestLogger(logger *dd.Logger, r *http.Request) *RequestLogger {
    ctx := r.Context()
    ctx = dd.WithTraceID(ctx, r.Header.Get("X-Trace-ID"))
    ctx = dd.WithRequestID(ctx, r.Header.Get("X-Request-ID"))

    return &RequestLogger{
        log: logger.WithFields(
            dd.String("trace_id", dd.GetTraceID(ctx)),
            dd.String("request_id", dd.GetRequestID(ctx)),
            dd.String("method", r.Method),
            dd.String("path", r.URL.Path),
        ),
        ctx:   ctx,
        start: time.Now(),
    }
}

func (rl *RequestLogger) Info(msg string, fields ...dd.Field) {
    rl.log.InfoWith(msg, fields...)
}

func (rl *RequestLogger) Finish(status int) {
    rl.log.InfoWith("请求完成",
        dd.Int("status", status),
        dd.Duration("elapsed", time.Since(rl.start)),
    )
}
```

## 下一步

- [钩子系统](../operations/hooks) -- 生命周期钩子扩展
- [审计日志](../security/audit-logging) -- 安全审计
- [API 参考 - Context](../../api-reference/output-integration/context) -- Context 完整 API
- [Web 服务示例](../../examples/web-service) -- 完整 Web 服务示例
