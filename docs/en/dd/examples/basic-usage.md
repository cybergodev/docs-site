---
sidebar_label: "Basic Usage"
title: "Basic Usage - CyberGo DD | Practical Examples"
description: "CyberGo DD examples: HTTP middleware with request IDs, microservices, scheduled tasks, audited security logs, LoggerRecorder tests, multi-environment setup."
sidebar_position: 1
---

# Basic Usage

## Web Service Logging

```go
package main

import (
	"fmt"
	"net/http"
	"time"

	"github.com/cybergodev/dd"
)

var logger *dd.Logger

func init() {
	var err error
	cfg := dd.DefaultConfig()
	cfg.Format = dd.FormatJSON
	cfg.Targets = []dd.OutputTarget{dd.ConsoleOutput(), dd.FileOutput("logs/api.json")}
	logger, err = dd.New(cfg)
	if err != nil {
		panic(err)
	}
}

func loggingMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		reqID := fmt.Sprintf("req-%d", time.Now().UnixNano())

		ctx := dd.WithRequestID(r.Context(), reqID)
		ctx = dd.WithTraceID(ctx, r.Header.Get("X-Trace-ID"))

		logger.InfoWith("request started",
			dd.String("method", r.Method),
			dd.String("path", r.URL.Path),
			dd.String("remote", r.RemoteAddr),
			dd.String("request_id", reqID),
		)

		next.ServeHTTP(w, r.WithContext(ctx))

		logger.InfoWith("request completed",
			dd.String("method", r.Method),
			dd.String("path", r.URL.Path),
			dd.Duration("elapsed", time.Since(start)),
			dd.String("request_id", reqID),
		)
	})
}

func main() {
	defer logger.Close()

	mux := http.NewServeMux()
	mux.HandleFunc("/api/users", handleUsers)

	fmt.Println("server starting: :8080")
	http.ListenAndServe(":8080", loggingMiddleware(mux))
}

// handleUsers example handler
func handleUsers(w http.ResponseWriter, r *http.Request) {
	logger.InfoWith("handle users request",
		dd.String("path", r.URL.Path),
		dd.String("method", r.Method),
	)
	fmt.Fprintf(w, `{"status":"ok"}`)
}
```

## Microservice Logging

<!-- check-code: skip -->
```go
package service

import (
    "github.com/cybergodev/dd"
)

type UserService struct {
    logger *dd.LoggerEntry
    db     Database
}

func NewUserService(db Database) *UserService {
    cfg := dd.DefaultConfig()
    cfg.Targets = []dd.OutputTarget{dd.ConsoleOutput(), dd.FileOutput("logs/service.log")}
    svcLogger, _ := dd.New(cfg)
    return &UserService{
        logger: svcLogger.WithFields(
            dd.String("service", "user-service"),
            dd.String("version", "1.0.0"),
        ),
        db: db,
    }
}

func (s *UserService) GetUser(id int) (*User, error) {
    log := s.logger.WithField("user_id", id)
    log.Info("query user")

    user, err := s.db.FindUser(id)
    if err != nil {
        log.ErrorWith("query failed", dd.Err(err))
        return nil, err
    }

    log.InfoWith("query succeeded",
        dd.String("username", user.Name),
    )
    return user, nil
}
```

## Scheduled Task Logging

<!-- check-code: skip -->
```go
package cron

import (
    "time"

    "github.com/cybergodev/dd"
)

func RunCleanup() {
    cfg := dd.DefaultConfig()
    cfg.Targets = []dd.OutputTarget{dd.FileOutput("logs/cleanup.log")}
    logger, _ := dd.New(cfg)
    defer logger.Close()

    start := time.Now()
    logger.Info("cleanup task started")

    cleaned, err := cleanupExpiredRecords()
    if err != nil {
        logger.ErrorWith("cleanup failed",
            dd.Err(err),
            dd.Duration("elapsed", time.Since(start)),
        )
        return
    }

    logger.InfoWith("cleanup completed",
        dd.Int("cleaned", cleaned),
        dd.Duration("elapsed", time.Since(start)),
    )
}
```

## Security Logging with Audit

<!-- check-code: skip -->
```go
package auth

import (
    "github.com/cybergodev/dd"
)

var (
    logger *dd.Logger
    audit  *dd.AuditLogger
)

func init() {
    var err error
    cfg := dd.DefaultConfig()
    cfg.Level = dd.LevelInfo
    cfg.Format = dd.FormatJSON
    cfg.Security = dd.FinancialConfig()
    logger, err = dd.New(cfg)
    if err != nil {
        panic(err)
    }

    audit, _ = dd.NewAuditLogger(dd.DefaultAuditConfig())
}

func HandleLogin(username, password, ip string) error {
    logger.InfoWith("login attempt",
        dd.String("username", username),
        dd.String("ip", ip),  // FinancialConfig includes IP patterns; IP-shaped values are redacted to [REDACTED]
        // password is not logged (security practice: never log raw passwords)
    )

    if isBruteForce(ip) {
        audit.LogRateLimitExceeded("login rate too high", map[string]any{
            "ip":      ip,
            "attempts": getAttemptCount(ip),
        })
        return ErrTooManyAttempts
    }

    return nil
}
```

## Logging in Tests

```go
package service_test

import (
    "testing"

    "github.com/cybergodev/dd"
)

func TestUserCreation(t *testing.T) {
    rec := dd.NewLoggerRecorder()
    logger, _ := rec.NewLogger()

    svc := NewService(logger)
    svc.CreateUser("admin")

    if !rec.ContainsMessage("user created") {
        t.Error("expected a user-created log")
    }

    if !rec.ContainsField("username") {
        t.Error("expected the username field")
    }

    if rec.GetFieldValue("username") != "admin" {
        t.Error("username should be admin")
    }
}
```

## Multi-environment Configuration

```go
package logger

import (
	"github.com/cybergodev/dd"
)

func SetupLogger(env string) (*dd.Logger, error) {
	switch env {
	case "development":
		return dd.New(dd.DevelopmentConfig())

	case "staging":
		cfg := dd.DefaultConfig()
		cfg.Format = dd.FormatJSON
		cfg.Targets = []dd.OutputTarget{dd.ConsoleOutput(), dd.FileOutput("logs/app.json")}
		return dd.New(cfg)

	case "production":
		cfg := dd.DefaultConfig()
		cfg.Level = dd.LevelInfo
		cfg.Format = dd.FormatJSON
		cfg.Security = dd.DefaultSecurityConfig()
		cfg.Targets = []dd.OutputTarget{dd.ConsoleOutput(), dd.FileOutput("logs/app.json")}
		return dd.New(cfg)

	default:
		return dd.New(dd.DevelopmentConfig())
	}
}
```

## Next Steps

- [Quick Start](../getting-started/) -- Basic intro
- [API Reference](../api-reference/) -- Complete API
- [Security](../guides/security/) -- Security configuration
