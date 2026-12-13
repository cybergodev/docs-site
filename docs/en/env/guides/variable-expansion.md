---
sidebar_label: "Variable Expansion"
title: "Variable Expansion - CyberGo env | ${VAR} and Default Syntax"
description: "CyberGo env variable expansion: ${VAR} and ${VAR:-default} references, ${VAR:=default} defaults, ${VAR:?error} checks, $VAR shorthand, cycle and depth limits."
sidebar_position: 3
---

# Variable Expansion

Variable expansion lets values in a `.env` file reference other variables defined in the same file, so repeated configuration fragments can be defined once in a single place.

## Enabling Variable Expansion

```go
cfg := env.DefaultConfig()
cfg.ExpandVariables = true  // Can be omitted; DefaultConfig already enables it — shown explicitly here

loader, _ := env.New(cfg)
loader.LoadFiles(".env")
```

## Basic Syntax

### Simple References

```bash
# Reference other variables
BASE_URL=https://api.example.com
API_URL=${BASE_URL}/v1
# API_URL expands to: https://api.example.com/v1

# Shorthand syntax
HOST=localhost
URL=$HOST:8080
# URL expands to: localhost:8080
```

### Default Value Syntax

| Syntax | Description |
|--------|-------------|
| `${VAR:-default}` | Use `default` when VAR is undefined; when defined (including an empty string), keep the original value without writing back |
| `${VAR:=default}` | Use `default` when VAR is undefined and write it back to the variable; no write-back when defined |
| `${VAR:?error}` | Return an error when VAR is undefined or its value is empty |

:::warning Self-reference restriction
The variable referenced by `:-`, `:=`, or `:?` must be **different** from the key being assigned. A self-reference such as `KEY=${KEY:-default}` is handled as a circular reference and fails loading with an error matching `ErrExpansionDepth`. To give a key a default value, assign a literal directly (`KEY=default`) or reference another variable (examples under Syntax Details).
:::

---

## Syntax Details

### `${VAR:-default}` - Use Default Value

Returns `default` when the variable is undefined; returns the original value when defined, even if that value is an empty string:

```bash
# HOST is defined, so its value is used
HOST=localhost
PRIMARY_HOST=${HOST:-127.0.0.1}
# PRIMARY_HOST expands to: localhost

# When TIMEOUT is undefined, the default "30s" is used
TIMEOUT_VALUE=${TIMEOUT:-30s}
# TIMEOUT_VALUE expands to: 30s

# The default value can reference other variables
DB_HOST=localhost
DB_URL=${DB_HOST}:${DB_PORT:-5432}
# With DB_HOST=localhost and DB_PORT undefined
# DB_URL expands to: localhost:5432
```

**Use cases:**
- Default values for optional configuration items
- A configuration template shared by development and production environments

---

### `${VAR:=default}` - Use Default Value and Write Back

`:=` differs from `:-` in the write-back: when the variable is undefined, `:=` both returns the default value to the reference and writes it into the variable store. The written-back value is visible to keys processed later in the same file (in sorted order) and also appears in the map after loading. When the variable is defined, there is no write-back and the behavior is the same as returning the original value.

```bash
# When ASSIGNED is undefined it is written back as "created", and B expands to "created"
B=${ASSIGNED:=created}
# Result: B="created" and ASSIGNED="created"
```

:::info Relation to `:-`
`:-` only returns the default value and never writes back. `:=` writes back only when the reference cannot resolve the variable; a defined variable (including an empty string) degrades to `:-` behavior. The written-back default value is itself expanded first.
:::

---

### `${VAR:?error}` - Error on Missing

Returns an error when the variable is undefined or its value is an empty string, failing the load:

```bash
# Loading fails when DATABASE_URL is undefined
DB_URL=${DATABASE_URL:?Database URL is required}

# Loading fails when API_TOKEN is undefined or empty
AUTH_TOKEN=${API_TOKEN:?API_TOKEN must be set}
```

The error is a `*ExpansionError` (`Kind == ExpansionRequiredKind`), and `errors.Is(err, env.ErrExpansionDepth)` returns false for it. The hint text after the colon never enters the error message; in the `Error()` output the key name is always masked as `[MASKED]` (SEC-005, whether or not the key is sensitive), while the original key name is kept in the `Key` field for in-program checks after `errors.As`.

**Use cases:**
- Validation of required configuration items
- Fail early, so errors do not surface only at runtime

---

## Escaping

### Escaping Dollar Signs

Use `$$` for a literal `$`:

```bash
# Price configuration
PRICE=$$99.99
# Expands to: $99.99

# A string containing $
MESSAGE=Price is $$100
# Expands to: Price is $100
```

### Quotes and Expansion

**Single-quoted values do not take part in expansion**, matching bash's single-quote semantics. `PASSWORD='my$ecret'` loads as the literal text `my$ecret`; `SINGLE='${BASE}'` loads as the literal text `${BASE}`, not the value of `BASE`.

Double-quoted and unquoted values expand as usual: `GREET="hello $NAME"` (with `NAME=world`) expands to `hello world`.

Quotes also affect **literal parsing**: double quotes process the `\n`, `\r`, and `\t` escapes as well as `\"` and `\\`, while single quotes keep backslash sequences as written.

:::warning
There are three ways to keep a `${VAR}` literal:

```bash
# Method 1: single quotes (the whole value is not expanded)
LITERAL='${NO_EXPANSION}'
# Value: ${NO_EXPANSION}
```

```bash
# Method 2: double quotes or no quotes, escaping the dollar sign with $$
LITERAL="$${NO_EXPANSION}"
# Value: ${NO_EXPANSION}
```

```go
// Method 3: disable variable expansion globally
cfg := env.DefaultConfig()
cfg.ExpandVariables = false
```
:::

---

## Nested Expansion

References can be nested:

```bash
# Base configuration (avoid the built-in forbidden key ENV; use DEPLOY_ENV instead)
APP_NAME=myapp
DEPLOY_ENV=production

# Nested references
DB_HOST=db.${DEPLOY_ENV}.example.com
# Expands to: db.production.example.com

API_URL=https://${APP_NAME}.${DEPLOY_ENV}.api.example.com
# Expands to: https://myapp.production.api.example.com
```

---

## Circular Detection

When references form a cycle (for example `A=${B}` and `B=${A}`), loading returns an error matching `ErrExpansionDepth`. Self-references such as `KEY=${KEY}` and `KEY=${KEY:-default}` are handled as cycles too.

```bash
# Circular reference (error)
A=${B}
B=${A}

# Loading returns an error matching ErrExpansionDepth
```

---

## Expansion Depth Limit

The default maximum expansion depth is 5, with a hard cap of 20. Setting `MaxExpansionDepth` above 20 makes `Config.Validate()` return a `ValidationError` (`Field == "MaxExpansionDepth"`), and `New()` fails accordingly:

```go
cfg := env.DefaultConfig()
cfg.MaxExpansionDepth = 10  // Custom depth, range 1–20
```

| Constant | Value | Description |
|----------|-------|-------------|
| `DefaultMaxExpansionDepth` | 5 | Default value (public API) |

:::info
The hard cap of 20 is an internal limit (`internal.HardMaxExpansionDepth`). A configured `MaxExpansionDepth` above it is not clamped automatically — configuration validation fails instead.
:::

---

## Complete Example

```bash
# .env file

# Base configuration (avoid the built-in forbidden key ENV)
APP_NAME=myapp
DEPLOY_ENV=development
DEBUG=true

# Database configuration
DB_HOST=localhost
DB_PORT=5432
DB_NAME=${APP_NAME}
DB_URL=postgres://${DB_HOST}:${DB_PORT}/${DB_NAME}

# API configuration
API_BASE=https://api.${DEPLOY_ENV}.example.com
API_URL=${API_BASE}/v1

# Log configuration
LOG_LEVEL=info

# Price (escaped)
PRICE=$$99.99
```

```go
package main

import (
	"fmt"
	"log"

	"github.com/cybergodev/env"
)

func main() {
	cfg := env.DefaultConfig()
	cfg.ExpandVariables = true

	loader, err := env.New(cfg)
	if err != nil {
		log.Fatal(err)
	}
	defer loader.Close()

	err = loader.LoadFiles(".env")
	if err != nil {
		log.Fatal(err)
	}

	fmt.Println("DB_URL:", loader.GetString("DB_URL"))
	fmt.Println("API_URL:", loader.GetString("API_URL"))
	fmt.Println("PRICE:", loader.GetString("PRICE"))
}
```

---

## Expansion Scope (Security Isolation)

`ParsingConfig.ExpansionScope` decides where a `${VAR}` reference can take its value from. It has two values:

| Value | Behavior | Use case |
|-------|----------|----------|
| `ExpansionFileOnly` (runtime default) | Only variables defined within the file are resolved; undefined references expand to empty strings | Default behavior; blocks probing process-environment secrets through a config file (SEC-03) |
| `ExpansionFileThenProcess` (enum zero value) | File-local variables first, falling back to the process environment when missing | Must be set explicitly; for trusted config files and traditional dotenv semantics |

Two points are easy to confuse:

1. **The enum zero value is not the runtime default.** `ExpansionFileThenProcess` is the zero value of the `iota` enum, but when `New()` receives a zero-value `Config` it swaps in `DefaultConfig()`, and `DefaultConfig()` explicitly sets `ExpansionScope = ExpansionFileOnly`. So `env.New(env.Config{})` actually runs with FileOnly.
2. **A partially set `Config` is not treated as a zero value.** Since v1.3.0, `Config.IsZero()` covers every field (including enums such as `ExpansionScope`), so such a config is not silently replaced with `DefaultConfig()`. But `New()` then calls `Config.Validate()`: unset required limits (`MaxFileSize` and the like) are still zero, validation fails, and `New()` returns an error wrapping `ErrInvalidConfig`. Always start a custom config from `env.DefaultConfig()` or a preset and modify from there.

<!-- check-code: skip -->
```go
cfg := env.DefaultConfig()
// DefaultConfig already selects ExpansionFileOnly; explicit here for clarity
cfg.ExpansionScope = env.ExpansionFileOnly
loader, _ := env.New(cfg)
```

::: warning SEC-03
`DefaultConfig()` sets the expansion scope to `ExpansionFileOnly` by default: `${VAR}` references resolve only within the file, with no fallback to the process environment. When your application loads externally provided config files, keep this default and do not switch to `ExpansionFileThenProcess`.
:::

## Related Documentation

- [Quick Start](../getting-started/) - basic usage
- [Config API](../api-reference/config) - the ExpandVariables setting
- [Constants & Errors](../api-reference/constants) - expansion depth limits
