---
sidebar_label: "Web Service Integration"
title: "Web Service Integration - CyberGo DD | HTTP Logging Example"
description: "CyberGo DD HTTP service integration: request timing/status logging, request-scoped fields, layered logs, graceful shutdown, and Shutdown flushing."
sidebar_position: 2
---

# Web Service Integration

This example shows how to integrate DD into an HTTP web service for request logging, tracing, error handling, and graceful shutdown.

## Basic Integration

Create the logger at service startup and optionally register it as the global logger for package-level helpers:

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

// Optional: register as the global logger so handlers can use dd.Info and other package-level functions
dd.SetDefault(logger)
```

For the complete runnable version (middleware and graceful shutdown included), see the [Complete Example](#complete-example) below.

## HTTP Middleware

The request-logging middleware does four things from a single entry point:

1. Generates or forwards `X-Request-ID` for each request and pre-binds it, together with method/path/remote_addr, into a request-scoped `LoggerEntry`;
2. Wraps the `http.ResponseWriter` to capture the response status code;
3. Logs the request start;
4. Logs the request completion after the handler returns (with status code and elapsed time).

For the full implementation (`LoggingMiddleware` and `responseWriter`), see the [Complete Example](#complete-example) below.

## Service-Layered Logging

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
    s.log.InfoWith("query user", dd.String("user_id", id))

    user, err := s.queryUser(ctx, id)
    if err != nil {
        s.log.ErrorWith("query user failed",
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

## Graceful Shutdown

Shutdown happens in two stages: first shut down the HTTP server gracefully (stop accepting new requests and wait for in-flight ones), then shut down the logger gracefully (flush buffers and wait for in-flight writes). The complete signal-handling wiring is in the [Complete Example](#complete-example) below; the core of the two-stage shutdown:

```go
// Stage 1: graceful shutdown of the HTTP server (10s timeout)
ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
defer cancel()
if err := server.Shutdown(ctx); err != nil {
    logger.ErrorWith("server shutdown failed", dd.Err(err))
}

// Stage 2: graceful shutdown of the logger (5s timeout)
logger.Info("server stopped")
logCtx, logCancel := context.WithTimeout(context.Background(), 5*time.Second)
defer logCancel()
logger.Shutdown(logCtx)
```

## Complete Example

The single complete runnable version of this page: request-ID middleware, status-code capture, and two-stage graceful shutdown:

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

// LoggingMiddleware is the request-logging middleware: request-ID binding,
// status-code capture, and elapsed-time measurement.
func LoggingMiddleware(logger *dd.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()

			requestID := r.Header.Get("X-Request-ID")
			if requestID == "" {
				requestID = fmt.Sprintf("req-%d", time.Now().UnixNano())
			}

			// Request-scoped logging
			reqLog := logger.WithFields(
				dd.String("request_id", requestID),
				dd.String("method", r.Method),
				dd.String("path", r.URL.Path),
				dd.String("remote_addr", r.RemoteAddr),
			)
			reqLog.Info("request started")

			// Wrap ResponseWriter to capture the status code
			wrapped := &responseWriter{ResponseWriter: w, status: 200}
			next.ServeHTTP(wrapped, r)

			reqLog.InfoWith("request completed",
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
		logger.InfoWith("handle users request", dd.String("path", r.URL.Path))
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"status":"ok"}`)
	})
	mux.HandleFunc("/api/orders", func(w http.ResponseWriter, r *http.Request) {
		logger.InfoWith("handle orders request", dd.String("path", r.URL.Path))
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"status":"ok"}`)
	})

	server := &http.Server{
		Addr:    ":8080",
		Handler: LoggingMiddleware(logger)(mux),
	}

	// Listen for shutdown signals
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)

	go func() {
		logger.InfoWith("server started", dd.String("addr", ":8080"))
		if err := server.ListenAndServe(); err != http.ErrServerClosed {
			logger.ErrorWith("server exited abnormally", dd.Err(err))
		}
	}()

	<-quit
	logger.Info("shutting down server...")

	// Stage 1: graceful shutdown of the HTTP server
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := server.Shutdown(ctx); err != nil {
		logger.ErrorWith("server shutdown failed", dd.Err(err))
	}

	// Stage 2: graceful shutdown of the logger
	logger.Info("server stopped")
	logCtx, logCancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer logCancel()
	logger.Shutdown(logCtx)
}
```

## Next Steps

- [Testing Patterns](./testing-patterns) -- Using LoggerRecorder in tests
- [Security & Audit in Practice](./security-audit) -- Security filtering and audit logging
- [Distributed Tracing](../guides/integration/context-tracing) -- Request tracing integration
