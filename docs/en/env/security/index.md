---
sidebar_label: "Security Overview"
title: "Security Overview - CyberGo env | Security Architecture"
description: "CyberGo env security architecture: SecureValue memory locking and zeroing, key/value validation, forbidden keys, sensitive-key detection, and audit tracking."
sidebar_position: 1
---

# Security Overview

env's security design has three layers: at the application layer, `SecureValue` handles memory locking and zeroing; the Loader layer validates keys and values and blocks forbidden keys; the parsing layer restricts expansion scope and file paths. Audit logging records write operations independently, for compliance and traceability.

## Security Architecture

```text
┌──────────────────────────────────────────────────────────────┐
│                      Application layer                       │
├──────────────────────────────────────────────────────────────┤
│ SecureValue  │   Masking   │   Zeroing   │  Memory locking   │
├──────────────────────────────────────────────────────────────┤
│                         Loader layer                         │
├──────────────────────────────────────────────────────────────┤
│ Key validation │ Value validation │ Forbidden keys │ Limits  │
├──────────────────────────────────────────────────────────────┤
│                        Parsing layer                         │
├──────────────────────────────────────────────────────────────┤
│  Format detection │ Expansion checks │   Path validation     │
└──────────────────────────────────────────────────────────────┘
```

## Core Security Features

| Feature | Description | Documentation |
|---------|-------------|---------------|
| **SecureValue** | In-memory protection for sensitive values, with automatic zeroing | [SecureValue API](../api-reference/secure-value) |
| **Forbidden keys** | Prevent modification of critical system variables | [Constants & Errors](../api-reference/constants#defaultforbiddenkeys) |
| **Sensitive-key detection** | Automatic detection of sensitive config keys, plus log-masking utilities | [Data Masking](./data-masking) |
| **Value validation** | Detects control characters, null bytes, and more | [Config API](../api-reference/config) |
| **Audit logging** | Records write operations and security events | [Component Factory](../api-reference/factory#audit-handler-factories) |

## Introduction to SecureValue

For sensitive data, use `GetSecure` instead of `GetString`:

```go
// Not recommended
plainPassword := env.GetString("DB_PASSWORD")

// Recommended
secret := env.GetSecure("DB_PASSWORD")
defer secret.Release()       // zeroes the memory and returns the object to the pool
password := secret.Reveal()  // call only when plaintext is needed
```

**Key capabilities:**

- **Memory locking**: prevents swapping to disk; supported on Linux/macOS/Windows only. On other platforms the lock attempt fails, `SecureValue` remains usable, and `Masked()` shows `lock-failed` while locking is enabled
- **Automatic zeroing**: memory is securely erased on `Release()` / `Close()`
- **Masked display**: `Masked()` for log output
- **Thread safety**: concurrent reads are supported

:::tip Full API
See [SecureValue API](../api-reference/secure-value) for the complete API.
:::

## Log Security

`SecureValue` protects sensitive values **in memory**. Logs, error messages, and debug output are a separate leak path; for those, env ships an independent set of masking utilities that do not depend on the Loader:

- `IsSensitiveKey` automatically detects sensitive key names such as passwords, keys, and tokens
- `MaskValue` / `MaskKey` mask values and key names before output
- `SanitizeForLog` scans log strings for `key=value` and `key: value` patterns and masks the values

```go
// Log configuration safely without exposing plaintext
log.Printf("Loaded config: %s", env.MaskValue("DB_PASSWORD", password))
// Output: Loaded config: [MASKED]

log.Printf("Connection params: %s", env.SanitizeForLog("user=admin password=s3cret"))
// Output: Connection params: user=admin password=[MASKED]
```

:::tip Full guide
See [Data Masking](./data-masking) for complete usage of the masking utilities.
:::

## Key/Value Validation

### Key Validation

By default, key names must match `^[A-Za-z][A-Za-z0-9_]*$`:

- Start with a letter
- Contain only letters, digits, and underscores
- Be no longer than `MaxKeyLength`

### Forbidden Keys

Built-in forbidden keys prevent modification of critical system variables:

| Category | Examples | Risk |
|----------|----------|------|
| System paths | `PATH`, `LD_LIBRARY_PATH` | Command/library hijacking |
| Dynamic linking | `LD_PRELOAD`, `DYLD_INSERT_LIBRARIES` | Malicious library injection |
| Shell | `SHELL`, `IFS`, `BASH_ENV` | Shell hijacking |
| Language runtimes | `PYTHONPATH`, `NODE_PATH` | Module hijacking |
| Windows system | `COMSPEC`, `PATHEXT`, `SYSTEMROOT`, `WINDIR` | Command interpreter / system path hijacking |

:::tip Full list
See [DefaultForbiddenKeys](../api-reference/constants#defaultforbiddenkeys) for the complete list of forbidden keys.
:::

### Value Validation

Value validation has two tiers:

- **Basic validation**: always performed by the built-in validator; no write path can bypass it — the value length cap, rejection of control characters and null bytes, plus a UTF-8 check when `ValidateUTF8` is enabled.
- **Full validation**: controlled by the `ValidateValues` switch. For the built-in validator, full validation is equivalent to basic validation and the switch has no practical effect; custom validators are affected by the switch — if they implement the basic validation capability (`ValidateValueBasic`), turning the switch off falls back to the basic tier; if they do not, turning it off skips value validation entirely.

```go
cfg := env.ProductionConfig()
cfg.ValidateValues = true // no practical effect on the built-in validator; custom validators are always affected
```

## File Security Basics

### File Permissions

```bash
# Owner read/write only
chmod 600 .env

# Or stricter (read-only)
chmod 400 .env
```

### Git Ignore

```bash
.env
.env.local
.env.*.local
*.pem
*.key
```

## Security Presets

| Preset | Purpose | Characteristics |
|--------|---------|-----------------|
| `DevelopmentConfig()` | Development | `OverwriteExisting=true`, YAML syntax allowed, file size cap relaxed to 10 MB |
| `TestingConfig()` | Testing | `OverwriteExisting=true`, `FailOnMissingFile=false`, file caps of 64 KB and 50 variables |
| `ProductionConfig()` | Production | `FailOnMissingFile=true`, `OverwriteExisting=false`, value validation and audit logging enabled |

```go
// Recommended configuration for production
cfg := env.ProductionConfig()
cfg.RequiredKeys = []string{"DB_HOST", "API_KEY"}
cfg.AllowedKeys = []string{"APP_NAME", "PORT", "DB_HOST", "API_KEY"}
```

## Expansion Scope Isolation

By default, `DefaultConfig()` sets the expansion scope to `ExpansionFileOnly`: variable expansion resolves only references within the file, blocking fallback reads of the process environment (cloud credentials, tokens, etc.) and their capture (SEC-03). If you truly need the traditional dotenv fallback semantics of "file first, then process", set `ExpansionScope: ExpansionFileThenProcess` instead. For configuration details and attack scenarios, see [Variable Expansion · Expansion Scope](../guides/variable-expansion).

## Related Documentation

- [SecureValue API](../api-reference/secure-value) - complete API for secure value handling
- [Memory Locking](./memory-locking) - full guide to mlock memory protection
- [Constants & Errors](../api-reference/constants) - complete list of forbidden keys and sensitive-key patterns
- [Production Checklist](./production-checklist) - security checks before launch
