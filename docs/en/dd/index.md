---
sidebar_label: "Overview"
title: "Logging Library - CyberGo DD | Structured Logging for Go"
description: "CyberGo DD is a structured logging library for Go: thread-safe logging, file rotation, sensitive-data redaction, field validation, HMAC-signed audit events."
---

# DD

DD is a high-performance structured logging library from the CyberGo organization, providing thread-safe logging, flexible output-target configuration, and security protection.

## Features

- **Structured Logging** -- Type-safe field recording with optional JSON output
- **Multiple Output Targets** -- Simultaneous output to console, file, and custom `io.Writer`
- **File Rotation** -- Automatic size-based rotation with configurable backup count and retention policies
- **Sensitive Data Filtering** -- Built-in regex patterns for automatic redaction of passwords, keys, tokens, and other sensitive information
- **Field Validation** -- Field key naming convention validation (snake_case/camelCase, etc.) with Log4Shell injection protection
- **Audit Logging** -- Asynchronous audit event recording with HMAC integrity signing and sequence numbers
- **Hook System** -- Lifecycle hooks including BeforeLog, AfterLog, OnRotate, and more
- **Context Integration** -- Provides TraceID/SpanID/RequestID context utilities and a ContextExtractor extension point; see [Distributed Tracing](./guides/integration/context-tracing)
- **Log Sampling** -- Optional log sampling strategy for high-throughput scenarios
- **Low-Allocation Optimization** -- Buffer pooling keeps simple, structured, and JSON logging at 0 allocs/op on hot paths, reducing GC pressure

## Installation

```bash
go get github.com/cybergodev/dd
```

## Quick Start

```go
package main

import (
	"time"

	"github.com/cybergodev/dd"
)

func main() {
	// Use the default logger
	dd.Info("service started")

	// Structured logging
	dd.InfoWith("request completed",
		dd.String("method", "GET"),
		dd.Int("status", 200),
		dd.Duration("elapsed", 150*time.Millisecond),
	)

	// Create a custom logger
	logger, _ := dd.New(dd.DefaultConfig())
	defer logger.Close()

	logger.Info("custom logger created")
}
```

## Documentation Map

**Getting started**

- [Quick Start](./getting-started/) -- 5-minute getting started guide
- [Installation](./getting-started/installation) -- Requirements and integration
- [Global Logger](./getting-started/global-logger) -- Package-level helpers and the default logger
- [Cheat Sheet](./getting-started/cheatsheet) -- Common API quick reference

**Guides**

- [Core Concepts](./guides/basics/core-concepts) -- Logger hierarchy, processing pipeline, interface levels
- [Configuration](./guides/basics/configuration) -- Config struct, presets, output targets
- [Structured Logging](./guides/basics/structured-logging) -- Field constructors, method chaining
- [File Output & Rotation](./guides/basics/file-output) -- FileWriter, BufferedWriter
- [Log Sampling](./guides/operations/sampling) -- High-throughput log volume reduction
- [Hook System](./guides/operations/hooks) -- Lifecycle hook extensions
- [Error Handling](./guides/operations/error-handling) -- Structured errors, sentinel errors, errors.Is

**Security**

- [Sensitive Data Filtering](./guides/security/sensitive-filtering) -- Auto-redaction, security levels
- [Field Validation](./guides/security/field-validation) -- Naming convention checks, Log4Shell protection
- [Audit Logging](./guides/security/audit-logging) -- Asynchronous audit events, integrity signing
- [Integrity](./guides/security/integrity) -- HMAC signing and audit event verification
- [Compliance](./guides/security/compliance) -- HIPAA/PCI-DSS/government scenario mapping
- [Production Checklist](./guides/security/production-checklist) -- Item-by-item pre-launch review

**Integration & examples**

- [Distributed Tracing](./guides/integration/context-tracing) -- TraceID/SpanID/RequestID
- [Migration Guide](./guides/integration/migration) -- Migrate from log/slog/zap/logrus
- [Basic Examples](./examples/basic-usage) -- Practical code examples
- [Web Service Integration](./examples/web-service) -- Complete HTTP service example
- [Security & Audit in Practice](./examples/security-audit) -- Security filtering and audit logging
- [Testing Patterns](./examples/testing-patterns) -- Test assertions with LoggerRecorder
- [Performance](./advanced/performance) -- Tuning techniques and benchmark data

**Reference**

- [API Reference](./api-reference/) -- Complete API documentation
- [FAQ](./faq/) -- Frequently asked questions
