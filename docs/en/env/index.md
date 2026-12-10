---
sidebar_label: "Overview"
title: "Library - CyberGo env | Multi-Format Config & Secure Storage"
description: "CyberGo env: .env/JSON/YAML loading, type-safe reads, SecureValue storage, shard-locked thread safety, variable expansion, struct mapping, audit logging."
---

# env

env is a Go library for managing environment variables. It loads `.env`, JSON, and YAML files, converts values to Go types, protects sensitive values in memory, and records audit events.

## Features

- **Multi-format loading** - `.env`, JSON, and YAML, picked by file extension
- **Type safety** - typed getters with conversion and validation
- **Concurrency safety** - one `Loader` is safe to share across goroutines
- **Secure storage** - memory locking and zeroing for sensitive values
- **Audit logging** - records load, set, and delete operations
- **Variable expansion** - `${VAR}` and `${VAR:-default}` references
- **Struct mapping** - tag-driven binding into Go structs

## Installation

```bash
go get github.com/cybergodev/env
```

**Requires Go 1.26+** (declared as `go 1.26` in `go.mod`).

## Navigate by Use Case

| Need | Entry point |
|------|-------------|
| Get started in 5 minutes | [Quick Start](./getting-started/) |
| Store passwords and keys securely | [Security Overview](./security/) → [SecureValue](./api-reference/secure-value) |
| Prevent sensitive data from being swapped to disk | [Memory Locking](./security/memory-locking) |
| Safely handle sensitive data in logs | [Data Masking](./security/data-masking) |
| Map environment variables to a struct | [Struct Mapping](./guides/struct-mapping) |
| Load JSON/YAML config files | [Multi-format Config](./guides/multi-format) |
| Configure variable references and reuse | [Variable Expansion](./guides/variable-expansion) |
| Serialize/export configuration | [Serialization](./guides/serialization) |
| Record security audit logs | [Audit Logging](./guides/audit-logging) |
| Handle and match errors | [Error Handling](./guides/error-handling) |
| Share a loader across goroutines and manage its lifecycle | [Concurrency & Lifecycle](./guides/concurrency) |
| Write unit tests | [Testing](./guides/testing) |
| Extend with custom file formats | [Custom Parser](./guides/custom-parser) |
| Review performance data and tuning | [Performance](./advanced/performance) |
| Compare with viper / godotenv | [Comparison](./guides/comparison) |
| Run the official examples | [Examples](./examples/) |
| Security checks before going live | [Production Checklist](./security/production-checklist) |
| See common code snippets | [Cheat Sheet](./getting-started/cheatsheet) |
| Find answers to common questions | [FAQ](./reference/faq) |

## Start Here

- [Quick Start](./getting-started/) - install, load a `.env` file, read typed values
- [Cheat Sheet](./getting-started/cheatsheet) - one-page snippet reference
- [Package Functions](./api-reference/functions) - full function reference
- [Loader](./api-reference/loader) - instance methods and lifecycle
- [SecureValue](./api-reference/secure-value) - secure value handling
- [Security Overview](./security/) - security architecture and defaults
