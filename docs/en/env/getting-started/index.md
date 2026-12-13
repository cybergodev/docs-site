---
sidebar_label: "Quick Start"
title: "Quick Start - CyberGo env | 5-Minute Tutorial"
description: "Get started with CyberGo env in 5 minutes: go get installation, .env loading, type-safe reads, GetSecure secure values, struct mapping and config presets."
sidebar_position: 1
---

# Quick Start

env is a Go library for managing environment variables: it loads configuration from `.env`, JSON, and YAML files, reads values by type, and maps them into structs.

## Installation

```bash
go get github.com/cybergodev/env
```

Requires Go 1.26 or later.

## Create a .env File

Create a `.env` file in your project root:

```bash
# Database configuration
DB_HOST=localhost
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=secret

# Application configuration
DEBUG=true
APP_NAME=myapp
LOG_LEVEL=info

# Multiple values (comma-separated)
ALLOWED_HOSTS=localhost,example.com,api.example.com
```

::: tip Full syntax reference
For the complete `.env` syntax rules — quoting, escapes, multi-line values, and more — see [File Format](../reference/file-format).
:::

## Minimal Usage

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

func main() {
	// Load the .env file and apply it to the process environment
	if err := env.Load(".env"); err != nil {
		panic(err)
	}

	// Get environment variables
	host := env.GetString("DB_HOST", "localhost")
	port := env.GetInt("DB_PORT", 5432)

	fmt.Printf("Server: %s:%d\n", host, port)
	// Output: Server: localhost:5432
}
```

::: tip Two usage modes

env offers two ways to use it:

| Mode | Usage | Best for |
|------|-------|----------|
| **Global mode** | `env.Load()` + `env.GetString()` | Simple apps, scripts, quick prototypes |
| **Instance mode** | `env.New()` + `loader.GetString()` | Multiple instances, test isolation, fine-grained lifecycle control |

Global mode uses package-level functions backed by a default Loader singleton: once you call `env.Load()`, every `env.GetXxx()` call reads from that instance. Instance mode creates an independent Loader via `env.New()` for scenarios that need isolation or several configurations managed at once.

The examples below use global mode by default; for the complete instance-mode usage, see [Using a Loader Instance](#using-a-loader-instance).

Calling these before `Load()` does not error, but each function behaves differently: `Get*` returns the default or zero value, `Lookup` returns `("", false)`, `Keys`/`All` return nil and `Len` returns 0, and `Set`/`Delete`/`Validate`/`ParseInto` return `ErrNotInitialized`. See [Package Functions](../api-reference/functions) for details.
:::

## Reading Values of All Types

### Basic Types

```go
// === With a default value ===

// String - returns the default "localhost" when not found
host := env.GetString("HOST", "localhost")

// Integer (int64) - returns the default 8080 when not found
port := env.GetInt("PORT", 8080)

// Float (float64) - returns the default 0.99 when not found
rate := env.GetFloat64("RATE", 0.99)

// Unsigned integer (uint64) - returns the default 4096 when not found
size := env.GetUint64("MAX_SIZE", 4096)

// Boolean - returns the default false when not found
debug := env.GetBool("DEBUG", false)

// Duration - returns the default 30s when not found
timeout := env.GetDuration("TIMEOUT", 30*time.Second)
```

```go
// === Without a default value ===

// String - returns the empty string "" when not found
host := env.GetString("HOST")

// Integer (int64) - returns 0 when not found
port := env.GetInt("PORT")

// Boolean - returns false when not found
debug := env.GetBool("DEBUG")

// Duration - returns 0 when not found
timeout := env.GetDuration("TIMEOUT")
```

::: tip Key-name resolution
The same key can be accessed in several ways:

```go
// JSON: {"app": {"name": "myapp"}}
// Stored as: APP_NAME=myapp

// All of the following reach that value (the variable names differ for illustration only)
nameFlat := env.GetString("APP_NAME")  // Flat key (recommended)
nameDot := env.GetString("app.name")   // Dot path (converted automatically)
nameUpper := env.GetString("APP.NAME") // Uppercase dot path

fmt.Println(nameFlat, nameDot, nameUpper) // all three are the same
```

**Resolution rules:**
1. **Exact match**: the exact key `KEY` is looked up first, including literal keys that contain dots (a YAML top-level key `apnews.com` is stored uppercase as APNEWS.COM)
2. **Uppercase fallback**: if the exact match fails, the key is uppercased and tried again: `key` → `KEY`
3. **Path resolution**: dot paths convert to underscores: `app.name` → `APP_NAME`
4. **Numeric index**: a key ending in an index (`hosts.0`) picks that element from the comma-separated value
:::

### Boolean Support

`GetBool` is case-insensitive: truthy values are `true`/`1`/`yes`/`on`/`enabled`, falsy values are `false`/`0`/`no`/`off`/`disabled`.

An empty string is treated as `false` instead of falling back to the default, and an unrecognized value is audited and returns the default. For `GetInt`, `GetFloat64`, and `GetDuration`, empty values fail to parse and fall back to the default. For the full table, see [FAQ · Which boolean formats are supported?](../reference/faq#which-boolean-formats-are-supported).

### Slice Types

```go
// String slice
hosts := env.GetSlice[string]("HOSTS", []string{"localhost"})

// Integer slices (supports int, int64, uint, uint64)
ports := env.GetSlice[int64]("PORTS", []int64{80, 443})
portsInt := env.GetSlice[int]("PORTS")  // int also works

// Float slice
rates := env.GetSlice[float64]("RATES", []float64{0.1, 0.2})

// Boolean slice
flags := env.GetSlice[bool]("FLAGS", []bool{true, false})

// Duration slice
timeouts := env.GetSlice[time.Duration]("TIMEOUTS")
```

**Parse order:**
1. Indexed keys `KEY_0`, `KEY_1`, `KEY_2`... are looked up first
2. If there are no indexed keys, the value of `KEY` is parsed as comma-separated

Indexed elements are parsed one by one; an element that fails is recorded as an audit event and skipped. If nothing remains after skipping, the key is handled as if it had no indexed keys and the comma-separated value is tried next. If the comma-separated parse fails, the entire list is discarded and the caller's default value is returned — no other candidate keys are tried.

```go
// Method 1: indexed keys (recommended)
// HOSTS_0=localhost
// HOSTS_1=example.com
hosts := env.GetSlice[string]("HOSTS")  // ["localhost", "example.com"]

// Method 2: comma-separated
// PORTS=80,443,8080
ports := env.GetSlice[int64]("PORTS")  // [80, 443, 8080]
```

### Lookup and Inspection

```go
// Check whether a key exists
value, exists := env.Lookup("API_KEY")
if !exists {
    // key does not exist
}

// Get all keys
keys := env.Keys()

// Get all key-value pairs
all := env.All()

// Get the variable count
count := env.Len()
```

### Secure Values

```go
secret := env.GetSecure("API_KEY")
if secret != nil {
    defer secret.Release()

    // Get the raw value (only call this when you need plaintext, e.g. crypto, API calls)
    value := secret.Reveal()

    // Use the mask for logging (prevents leakage); the number in brackets is the
    // value length — a 32-byte API_KEY prints: [SECURE:32 bytes] (a lock status is
    // appended once memory locking is enabled)
    log.Printf("API Key: %s", secret.Masked())
}
```

## Struct Mapping

Use tags to map environment variables onto a struct:

```go
package main

import (
	"fmt"
	"time"

	"github.com/cybergodev/env"
)

type Config struct {
	Host     string        `env:"DB_HOST" envDefault:"localhost"`
	Port     int64         `env:"DB_PORT" envDefault:"5432"`
	Password string        `env:"DB_PASSWORD"`
	Debug    bool          `env:"DEBUG" envDefault:"false"`
	Timeout  time.Duration `env:"TIMEOUT" envDefault:"30s"`
	Hosts    []string      `env:"ALLOWED_HOSTS"`
}

func main() {
	if err := env.Load(".env"); err != nil {
		panic(err)
	}

	var cfg Config
	if err := env.ParseInto(&cfg); err != nil {
		panic(err)
	}

	fmt.Printf("%+v\n", cfg)
	// Output: {Host:localhost Port:5432 Password:secret Debug:true Timeout:30s Hosts:[localhost example.com api.example.com]}
}
```

:::details
See the [Struct Mapping](../guides/struct-mapping) guide.
:::

## Configuration Presets

env ships four configuration presets, one per runtime scenario:

| Preset | Purpose | Characteristics |
|--------|---------|-----------------|
| `DefaultConfig()` | General use | Safe defaults, fits most cases |
| `DevelopmentConfig()` | Development | Relaxed limits, overwriting allowed |
| `TestingConfig()` | Testing | Compact limits, overwriting allowed, suited to unit tests |
| `ProductionConfig()` | Production | Strict validation + audit logging |

```go
// Development - relaxed limits
cfg := env.DevelopmentConfig()

// Testing - compact limits
cfg := env.TestingConfig()

// Production - strict validation + audit logging
cfg := env.ProductionConfig()
```

### Preset Comparison in Detail

| Feature | Default | Development | Testing | Production |
|---------|---------|-------------|---------|------------|
| Overwrite existing variables | ✗ | ✓ | ✓ | ✗ |
| Error on missing file | ✗ | ✗ | ✗ | ✓ |
| Audit logging | ✗ | ✗ | ✗ | ✓ |
| YAML syntax | ✗ | ✓ | ✗ | ✗ |
| File size limit | 8 MB | 10 MB | 64 KB | 64 KB |
| Max variables | 1000 | 1000 | 50 | 50 |
| Forbidden key check | ✓ | ✓ | ✓ | ✓ |
| Value validation | ✓ | ✓ | ✓ | ✓ |

::: tip Choosing a preset
- **Development**: use `DevelopmentConfig()` — relaxed limits make quick iteration easy
- **Testing**: use `TestingConfig()` — overwriting keeps tests isolated
- **Production**: use `ProductionConfig()` — enables auditing and strict validation
:::

## Multi-environment Configuration

### Load by Environment

```go
// Pick the config file based on the environment
goEnv := os.Getenv("GO_ENV")
if goEnv == "" {
    goEnv = "development"
}

// Default (DefaultConfig): the first file loaded wins — keys already set by .env
// are not overwritten by later files
env.Load(".env", ".env."+goEnv, ".env.local")

// When you need "later files override" (e.g. .env.local overriding .env):
cfg := env.DefaultConfig()
cfg.OverwriteExisting = true
cfg.Filenames = []string{".env", ".env." + goEnv, ".env.local"}
if err := env.LoadWithConfig(cfg); err != nil { log.Fatal(err) }
```

::: tip Overwrite semantics
Both the default configuration (`DefaultConfig()`) and `ProductionConfig()` are "first file loaded wins": keys in later files that share a name with an already-loaded key are skipped, so nothing loaded at startup can be overwritten at runtime. The `DevelopmentConfig()` and `TestingConfig()` presets have `OverwriteExisting=true` built in — only these two presets (or turning the option on manually) let later files override earlier ones.
:::

### Using a Loader Instance

When you need more control, use a Loader instance:

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

func main() {
	// Create the configuration (clear Filenames so New does not auto-load
	// and validate the required keys at construction time)
	cfg := env.ProductionConfig()
	cfg.Filenames = nil
	cfg.RequiredKeys = []string{"DB_HOST", "API_KEY"}

	// Create the loader
	loader, err := env.New(cfg)
	if err != nil {
		panic(err)
	}
	defer loader.Close()

	// Load files (in order; under ProductionConfig the first file wins,
	// existing keys are not overwritten)
	if err := loader.LoadFiles(".env", ".env.production"); err != nil {
		panic(err)
	}

	// Validate required keys (each file was already checked at parse time;
	// this re-checks the merged store)
	if err := loader.Validate(); err != nil {
		panic(err)
	}

	// Use it
	host := loader.GetString("DB_HOST")
	fmt.Println("Host:", host)
}
```

## Multi-file and Multi-format

### Multi-file Loading

Files load in argument order, and the override order follows the rules in [Multi-environment Configuration](#multi-environment-configuration) — by default the first file loaded wins. Set `OverwriteExisting = true` when you need "later files override":

::: code-group

```go [Package functions]
env.Load(".env", "config.json", "config.yaml")
```

```go [Loader instance]
loader.LoadFiles(".env", ".env.local")
```

:::

### Multi-format Support

A single load can mix formats; the parser is chosen automatically from each file's extension:

```go
loader.LoadFiles("config.env", "settings.json", "secrets.yaml")
```

:::details Supported formats
| Format | Extensions | Detection |
|--------|-----------|-----------|
| .env | `.env` | File extension |
| JSON | `.json` | File extension |
| YAML | `.yaml`, `.yml` | File extension |
:::

## Error Handling

```go
import "errors"

err := loader.LoadFiles(".env")
if err != nil {
    switch {
    case errors.Is(err, env.ErrFileNotFound):
        // file not found
    case errors.Is(err, env.ErrFileTooLarge):
        // file too large
    case errors.Is(err, env.ErrSecurityViolation):
        // forbidden key (actually returns *SecurityError)
    default:
        // other errors
    }

    // Invalid key format: actually returns *ValidationError, Field=="key"
    var valErr *env.ValidationError
    if errors.As(err, &valErr) && valErr.Field == "key" {
        // invalid key format
    }
}
```

:::details Getting detailed error information
```go
// Parse error details
var parseErr *env.ParseError
if errors.As(err, &parseErr) {
    fmt.Printf("File %s line %d: %v\n", parseErr.File, parseErr.Line, parseErr.Err)
}

// File error details
var fileErr *env.FileError
if errors.As(err, &fileErr) {
    fmt.Printf("File %s operation %s failed: %v\n", fileErr.Path, fileErr.Op, fileErr.Err)
}

// Security error details
var secErr *env.SecurityError
if errors.As(err, &secErr) {
    fmt.Printf("Security error: %s - %s\n", secErr.Action, secErr.Reason)
}
```
:::

## Next Steps

### Go Deeper
- [Struct Mapping](../guides/struct-mapping) - configuration binding in detail
- [Serialization](../guides/serialization) - serializing and deserializing configuration
- [Multi-format Config](../guides/multi-format) - JSON/YAML in depth
- [Testing](../guides/testing) - using env in tests

### API Reference
- [Package Functions](../api-reference/functions) - every package-level function
- [Loader API](../api-reference/loader) - loader methods
- [Config API](../api-reference/config) - configuration options

### Security
- [Security Overview](../security/) - security architecture and best practices
- [SecureValue API](../api-reference/secure-value) - secure value handling
