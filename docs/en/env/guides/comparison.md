---
sidebar_label: "Comparison"
title: "Comparison - CyberGo env | vs viper and godotenv"
description: "Compare CyberGo env with viper and godotenv: env-var management versus app configuration versus a single-purpose .env loader, and how the three layer."
sidebar_position: 10
---

# Comparison

CyberGo env is a Go environment-variable management library: it loads `.env`/JSON/YAML, reads values with type safety, protects sensitive values in memory, and records audit logs. Two options often mentioned alongside it in the Go ecosystem are viper (a full-featured configuration library) and godotenv (a single-purpose `.env` loading library). The three do not replace one another — this page explains each one's positioning and how they complement each other.

## What Each Library Is

- **CyberGo env** — an environment-variable-centered management layer: loads multi-format files and applies them to the process environment, converts and validates types, locks and zeroes sensitive values in memory via `SecureValue`, and audit-logs load/set/delete operations.
- **viper** — a full-featured configuration library: multi-format config files, explicit multi-source precedence merging, hot-reload watching, remote configuration sources, and binding of command-line flags and environment variables. Its positioning is an "application configuration system".
- **godotenv** — a single responsibility: load a `.env` file into the process environment, with the `Load`/`Overload` entry points and almost nothing else. Its positioning is a "`.env` loader".

## Comparison at a Glance

| Dimension | CyberGo env | viper | godotenv |
|------|-------------|-------|----------|
| Positioning | Environment-variable management (security-oriented) | Application configuration system | `.env` file loader |
| Config formats | `.env`, JSON, YAML | Multiple formats and remote config sources | `.env` only |
| Type conversion | Built-in typed reads and validation | Strongly-typed getters (`GetString`/`GetInt`, etc., without validating value legality) and `Unmarshal` | No conversion |
| Hot reload | Not built in (focused on load-time semantics) | Supported (WatchConfig) | Not supported |
| Remote config sources | Not covered | Supported | Not covered |
| Sensitive-value memory protection | Built in (SecureValue page-locking and zeroing) | Not built in | Not built in |
| Audit logging | Built in (load/set/delete events) | Not built in | Not built in |
| Dependencies | Zero dependencies (standard library only) | Many dependencies | Very few dependencies |
| Variable expansion | `${VAR}` and default-value syntax | No equivalent built-in capability | Expands `$VAR`/`${VAR}` references; no `${VAR:-default}` syntax |

## When to Pick Which

**When to pick CyberGo env**

- Configuration is environment-variable-centered (containers, 12-Factor deployments) and you need typed reads and validation;
- You handle secrets, passwords, and other sensitive values that need memory protection and auditing;
- You want zero dependencies with one more layer of structure and safety than godotenv.

**When to pick viper**

- You need a complete application configuration system: multi-source precedence, hot reload, remote configuration;
- The consumer of the configuration is application-internal structure, not the process environment itself.

**When to pick godotenv**

- All you need is "load `.env` into the environment" — nothing more, with minimal dependencies.

:::tip A complementary view
While viper manages application configuration, typed reads of process environment variables, sensitive-value protection, and auditing can still be left to env; and the process environment loaded by godotenv can equally be read through env's typed API. The three compose by layer without conflict.
:::

## Related Guides

- [Multi-format Config](./multi-format) — `.env`/JSON/YAML loading and key resolution
- [Struct Mapping](./struct-mapping) — tag-driven configuration binding
- [Memory Locking](../security/memory-locking) — SecureValue and sensitive-value protection
- [Audit Logging](./audit-logging) — audit events for load/set/delete
