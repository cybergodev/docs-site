---
sidebar_label: "Comparison"
title: "Comparison - CyberGo env | vs viper and godotenv"
description: "Compare CyberGo env with viper and godotenv: env-var management versus app configuration versus a single-purpose .env loader, and how the three layer."
sidebar_position: 10
---

# Comparison

CyberGo env is a Go library for managing environment variables: it loads `.env`/JSON/YAML, reads values with type safety, protects sensitive values in memory, and records audit events. Two alternatives often mentioned alongside it are viper (a full-featured configuration library) and godotenv (a single-purpose `.env` loader). The three do not replace one another — this page explains each positioning and how they combine.

## What Each Library Is

- **CyberGo env** — an environment-variable-centered management layer: loads multi-format files and applies them to the process environment, converts and validates types, locks and zeroes sensitive values via `SecureValue`, and audits load/set/delete operations.
- **viper** — a full-featured configuration library: multiple config file formats, explicit multi-source precedence merging, hot-reload watching, remote config sources, and binding of command-line flags and environment variables. Its positioning is "application configuration system".
- **godotenv** — a single responsibility: load a `.env` file into the process environment via the `Load`/`Overload` entry points, and almost nothing else. Its positioning is "`.env` loader".

## Comparison at a Glance

| Dimension | CyberGo env | viper | godotenv |
|-----------|-------------|-------|----------|
| Positioning | Environment-variable management (security-oriented) | Application configuration system | `.env` file loader |
| Config formats | `.env`, JSON, YAML | Multiple formats plus remote sources | `.env` only |
| Type conversion | Built-in typed reads with validation | Strongly-typed getters (`GetString`/`GetInt`, no validation) and `Unmarshal` | None |
| Hot reload | Not built in (focused on load-time semantics) | Supported (WatchConfig) | Not supported |
| Remote config sources | Not covered | Supported | Not covered |
| Secure-memory protection | Built in (SecureValue locking and zeroing) | Not built in | Not built in |
| Audit logging | Built in (load/set/delete events) | Not built in | Not built in |
| Dependencies | Zero (standard library only) | Many | Minimal |
| Variable expansion | `${VAR}` and default-value syntax | No equivalent built-in capability | Expands `$VAR`/`${VAR}` references; no `${VAR:-default}` syntax |

## When to Pick Which

**Pick CyberGo env when**

- Configuration is centered on environment variables (containers, 12-Factor deployments) and you need typed reads with validation;
- You handle secrets and credentials that need memory protection and auditing;
- You want zero dependencies with more structure and safety than godotenv.

**Pick viper when**

- You need a complete application configuration system: multi-source precedence, hot reload, remote sources;
- The consumer of the configuration is your application's internal structures, not the process environment itself.

**Pick godotenv when**

- All you need is "read `.env` into the environment" — the smaller, the better.

:::tip A complementary view
While viper manages application configuration, typed reads of process environment variables, sensitive-value protection, and auditing can still be handled by env; the process environment godotenv loads can likewise be read through env's typed API. The three layer together without conflict.
:::

## Related Guides

- [Multi-format Config](./multi-format) — `.env`/JSON/YAML loading and key resolution
- [Struct Mapping](./struct-mapping) — tag-driven configuration binding
- [Memory Locking](../security/memory-locking) — SecureValue and sensitive-value protection
- [Audit Logging](./audit-logging) — audit events for load/set/delete
