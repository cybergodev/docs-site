---
sidebar_label: "Web 服务集成"
title: "Web 服务集成 - CyberGo DD | HTTP 服务日志示例"
description: "CyberGo DD Web 服务集成示例：HTTP 中间件记录请求耗时与状态码、请求作用域字段绑定、服务分层组件日志、信号监听与优雅关闭、进程退出前的日志刷新（Shutdown），并演示全局 Logger 与中间件的共存，附完整可运行示例代码。"
sidebar_position: 2
---

# Web 服务集成

本示例展示如何将 DD 集成到 HTTP Web 服务中，实现请求日志、追踪、错误处理和优雅关闭。

## 基本集成

服务启动时创建 Logger，并可注册为全局 Logger 供包级函数使用：

```go
cfg := dd.DefaultConfig()
cfg.Format = dd.FormatJSON
cfg.Targets = []dd.OutputTarget{
    dd.ConsoleOutput(),
    dd.FileOutput("logs/app.json"),
}
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}

// 可选：注册为全局 Logger，处理器内即可使用 dd.Info 等包级函数
dd.SetDefault(logger)
```

完整可运行版本（含中间件与优雅关闭）见下方[完整示例](#完整示例)。

## HTTP 中间件

请求日志中间件在单个入口完成四件事：

1. 为每个请求生成或透传 `X-Request-ID`，连同 method/path/remote_addr 预绑定为请求作用域 `LoggerEntry`；
2. 包装 `http.ResponseWriter` 捕获响应状态码；
3. 记录请求开始日志；
4. 请求完成后记录完成日志（含状态码与耗时）。

完整实现（`LoggingMiddleware` 与 `responseWriter`）见下方[完整示例](#完整示例)。

## 服务分层日志

```go
type UserService struct {
    log *dd.LoggerEntry
    db  *sql.DB
}

func NewUserService(logger *dd.Logger, db *sql.DB) *UserService {
    return &UserService{
        log: logger.WithFields(dd.String("component", "user_service")),
        db:  db,
    }
}

func (s *UserService) GetUser(ctx context.Context, id string) (*User, error) {
    s.log.InfoWith("查询用户", dd.String("user_id", id))

    user, err := s.queryUser(ctx, id)
    if err != nil {
        s.log.ErrorWith("查询用户失败",
            dd.String("user_id", id),
            dd.Err(err),
        )
        return nil, err
    }

    return user, nil
}

type OrderService struct {
    log *dd.LoggerEntry
}

func NewOrderService(logger *dd.Logger) *OrderService {
    return &OrderService{
        log: logger.WithFields(dd.String("component", "order_service")),
    }
}
```

## 优雅关闭

关闭分两段：先优雅关闭 HTTP 服务（停止接收新请求、等待进行中的请求完成），再优雅关闭日志记录器（冲刷缓冲、等待进行中的写入）。信号监听的完整接线见下方[完整示例](#完整示例)，两段关闭的核心代码：

```go
// 第一段：优雅关闭 HTTP 服务（10 秒超时）
ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
defer cancel()
if err := server.Shutdown(ctx); err != nil {
    logger.ErrorWith("服务关闭失败", dd.Err(err))
}

// 第二段：优雅关闭日志记录器（5 秒超时）
logger.Info("服务已停止")
logCtx, logCancel := context.WithTimeout(context.Background(), 5*time.Second)
defer logCancel()
logger.Shutdown(logCtx)
```

## 完整示例

以下为本页各节的唯一完整可运行版本：请求 ID 中间件、状态码捕获与两段优雅关闭：

```go
package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/cybergodev/dd"
)

// LoggingMiddleware 请求日志中间件：request_id 绑定、状态码捕获与耗时统计
func LoggingMiddleware(logger *dd.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()

			requestID := r.Header.Get("X-Request-ID")
			if requestID == "" {
				requestID = fmt.Sprintf("req-%d", time.Now().UnixNano())
			}

			// 请求作用域日志
			reqLog := logger.WithFields(
				dd.String("request_id", requestID),
				dd.String("method", r.Method),
				dd.String("path", r.URL.Path),
				dd.String("remote_addr", r.RemoteAddr),
			)
			reqLog.Info("请求开始")

			// 包装 ResponseWriter 捕获状态码
			wrapped := &responseWriter{ResponseWriter: w, status: 200}
			next.ServeHTTP(wrapped, r)

			reqLog.InfoWith("请求完成",
				dd.Int("status", wrapped.status),
				dd.Duration("elapsed", time.Since(start)),
			)
		})
	}
}

type responseWriter struct {
	http.ResponseWriter
	status int
}

func (rw *responseWriter) WriteHeader(code int) {
	rw.status = code
	rw.ResponseWriter.WriteHeader(code)
}

func main() {
	cfg := dd.DefaultConfig()
	cfg.Format = dd.FormatJSON
	cfg.Targets = []dd.OutputTarget{
		dd.ConsoleOutput(),
		dd.FileOutput("logs/app.json"),
	}
	logger, err := dd.New(cfg)
	if err != nil {
		log.Fatal(err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/api/users", func(w http.ResponseWriter, r *http.Request) {
		logger.InfoWith("处理用户请求", dd.String("path", r.URL.Path))
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"status":"ok"}`)
	})
	mux.HandleFunc("/api/orders", func(w http.ResponseWriter, r *http.Request) {
		logger.InfoWith("处理订单请求", dd.String("path", r.URL.Path))
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"status":"ok"}`)
	})

	server := &http.Server{
		Addr:    ":8080",
		Handler: LoggingMiddleware(logger)(mux),
	}

	// 监听关闭信号
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)

	go func() {
		logger.InfoWith("服务启动", dd.String("addr", ":8080"))
		if err := server.ListenAndServe(); err != http.ErrServerClosed {
			logger.ErrorWith("服务异常退出", dd.Err(err))
		}
	}()

	<-quit
	logger.Info("正在关闭服务...")

	// 第一段：优雅关闭 HTTP 服务
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := server.Shutdown(ctx); err != nil {
		logger.ErrorWith("服务关闭失败", dd.Err(err))
	}

	// 第二段：优雅关闭日志记录器
	logger.Info("服务已停止")
	logCtx, logCancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer logCancel()
	logger.Shutdown(logCtx)
}
```

## 下一步

- [测试模式](./testing-patterns) -- 在测试中使用 LoggerRecorder
- [安全与审计实战](./security-audit) -- 安全过滤和审计日志
- [分布式追踪](../guides/integration/context-tracing) -- 请求追踪集成
