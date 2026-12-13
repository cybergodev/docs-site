---
sidebar_label: "Overview"
title: "Library - CyberGo env | Multi-Format Config & Secure Storage"
description: "CyberGo env: .env/JSON/YAML loading, type-safe reads, SecureValue storage, shard-locked thread safety, variable expansion, struct mapping, audit logging."
---

# env

env is CyberGo's Go library for managing environment variables. It loads `.env`, JSON, and YAML configuration files, converts values into Go types, protects sensitive values in memory, and records audit events.

## Features

- **Multi-format loading**: `.env`, JSON, and YAML, auto-detected by file extension
- **Type safety**: values are converted and validated as you read them
- **Concurrency safety**: a single `Loader` can be shared across goroutines
- **Secure storage**: memory locking and zeroing for sensitive values
- **Audit logging**: load, set, and delete operations are recorded
- **Variable expansion**: `${VAR}` and `${VAR:-default}` support
- **Struct mapping**: tag-driven configuration binding

## Installation

```bash
go get github.com/cybergodev/env
```

Requires Go 1.26 or later.

## Navigate by Use Case

Pick an entry point based on what you need:

| Need | Entry point |
|------|-------------|
| Get started in 5 minutes | [Quick Start](./getting-started/) |
| Store passwords and keys securely | [Security Overview](./security/) → [SecureValue](./api-reference/secure-value) |
| Keep sensitive data from being swapped to disk | [Memory Locking](./security/memory-locking) |
| Handle sensitive data safely in logs | [Data Masking](./security/data-masking) |
| Map environment variables onto a struct | [Struct Mapping](./guides/struct-mapping) |
| Load JSON/YAML config files | [Multi-format Config](./guides/multi-format) |
| Reference and reuse variables | [Variable Expansion](./guides/variable-expansion) |
| Serialize/export configuration | [Serialization](./guides/serialization) |
| Record security audit logs | [Audit Logging](./guides/audit-logging) |
| Handle and match errors | [Error Handling](./guides/error-handling) |
| Concurrent access and lifecycle management | [Concurrency & Lifecycle](./guides/concurrency) |
| Write unit tests | [Testing](./guides/testing) |
| Extend with custom file formats | [Custom Parser](./guides/custom-parser) |
| Review performance data and tuning | [Performance](./advanced/performance) |
| Compare against viper, godotenv, and alternatives | [Comparison](./guides/comparison) |
| Run the official examples | [Examples](./examples/) |
| Security checks before going live | [Production Checklist](./security/production-checklist) |
| Look up common code snippets | [Cheat Sheet](./getting-started/cheatsheet) |
| Find answers to common questions | [FAQ](./reference/faq) |

## Start Here

- [Quick Start](./getting-started/) - installation, loading a `.env` file, reading typed values
- [Cheat Sheet](./getting-started/cheatsheet) - code snippets on one page
- [Package Functions](./api-reference/functions) - complete package-level function reference
- [Loader](./api-reference/loader) - instance methods and lifecycle
- [SecureValue](./api-reference/secure-value) - secure value handling
- [Security Overview](./security/) - security architecture and defaults
