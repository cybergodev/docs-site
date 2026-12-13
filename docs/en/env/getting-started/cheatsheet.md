---
sidebar_label: "Cheat Sheet"
title: "Cheat Sheet - CyberGo env | Quick API Reference"
description: "CyberGo env API cheat sheet: core snippets for file loading, typed reads, struct mapping, variable expansion, SecureValue and Marshal/Unmarshal serialization."
sidebar_position: 2
---

# Cheat Sheet

Once you know the basics of env, use this page to look up frequently used snippets.

## Loading Configuration

```go
// Package-level loading
env.Load(".env")                                        // Load .env file
env.Load(".env", ".env.local", "config.json")          // Multiple files

// Loading through a loader
loader, _ := env.New()
loader.LoadFiles("config.json")                         // JSON
loader.LoadFiles("config.yaml")                         // YAML
loader.LoadFiles(".env", ".env.local", "config.json")   // Multiple files
```

## Reading Values

```go
// Basic types
env.GetString("KEY", "default")
env.GetInt("PORT", 8080)              // Returns int64
env.GetBool("DEBUG", false)
env.GetDuration("TIMEOUT", 30*time.Second)

// Slices (KEY_0, KEY_1 index keys, or comma-separated)
env.GetSlice[string]("HOSTS", []string{"localhost"})
env.GetSlice[int64]("PORTS", []int64{80})
env.GetSlice[int]("PORTS", []int{80})          // int also works
env.GetSlice[float64]("RATES", []float64{0.1})

// Slices from a Loader
env.GetSliceFrom[string](loader, "HOSTS")
env.GetSliceFrom[int64](loader, "PORTS")

// Query
val, ok := env.Lookup("KEY")
keys := env.Keys()
all := env.All()
count := env.Len()

// Secure value
secret := env.GetSecure("PASSWORD")
if secret != nil {
    defer secret.Release()     // zero + unlock + return to the pool
    value := secret.Reveal()   // plaintext (use only when needed)
    masked := secret.Masked()  // mask (for logs)
}
```

For the difference between `Release()` and `Close()`, see [Memory Locking · Prefer Release Over Close](../security/memory-locking#prefer-release-over-close): `Close()` only zeroes and unlocks — it does not return the object to the pool.

## Key Resolution

Flat keys, dot paths, and uppercase dot paths are all equivalent; array elements use paths such as `servers.0.host`. For the complete rules and the conversion table, see [Multi-format Config · Key Resolution](../guides/multi-format#key-resolution).

```go
env.GetString("APP_NAME")        // Flat key (recommended)
env.GetString("app.name")        // Dot path → APP_NAME
env.GetString("APP.NAME")        // Uppercase dot path
env.GetString("servers.0.host")  // Array index → SERVERS_0_HOST
```

## Struct Mapping

```go
type Config struct {
    Host    string   `env:"HOST" envDefault:"localhost"`
    Port    int64    `env:"PORT" envDefault:"8080"`
    Debug   bool     `env:"DEBUG" envDefault:"false"`
    Hosts   []string `env:"HOSTS"`
    Ignored string   `env:"-"`
}

cfg := Config{}
env.ParseInto(&cfg)
```

## Configuration Presets

| Preset | Purpose | Characteristics |
|--------|---------|-----------------|
| `DefaultConfig()` | General | Safe defaults |
| `DevelopmentConfig()` | Development | Relaxed limits, overwriting allowed, YAML syntax support, 10 MB file limit |
| `TestingConfig()` | Testing | Overwrites existing variables, test isolation, 64 KB file limit |
| `ProductionConfig()` | Production | Strict validation + audit, no overwriting, 64 KB file limit |

```go
cfg := env.ProductionConfig()
cfg.RequiredKeys = []string{"DB_HOST", "API_KEY"}
cfg.AllowedKeys = []string{"APP_NAME", "PORT"}
```

## Loader Instance

```go
loader, err := env.New(cfg)
if err != nil {
    log.Fatal(err)  // Terminate on creation failure (e.g. an invalid config)
}
defer loader.Close()

loader.LoadFiles(".env")
loader.GetString("KEY")
loader.Set("KEY", "value")
loader.Delete("KEY")
loader.Keys()
loader.All()
loader.Validate()
loader.Apply()  // Apply to os.Environ
loader.Len()    // Variable count
loader.LoadTime() // Time of the last load
loader.IsApplied() // Whether applied to the process environment
loader.IsClosed()  // Whether closed
loader.Config()    // Get the configuration
```

## Error Handling

```go
import "errors"

// Sentinel errors
errors.Is(err, env.ErrFileNotFound)
errors.Is(err, env.ErrFileTooLarge)
errors.Is(err, env.ErrSecurityViolation)  // Forbidden key (actually returns *SecurityError)
errors.Is(err, env.ErrClosed)
errors.Is(err, env.ErrAlreadyInitialized)

// Invalid key format: actually returns *ValidationError, Field=="key"
var keyErr *env.ValidationError
if errors.As(err, &keyErr) && keyErr.Field == "key" {
    // Invalid key format: keyErr.Message
}

// Structured errors
var parseErr *env.ParseError
errors.As(err, &parseErr)
// parseErr.File, parseErr.Line

var fileErr *env.FileError
errors.As(err, &fileErr)
// fileErr.Path, fileErr.Size, fileErr.Limit

var secErr *env.SecurityError
errors.As(err, &secErr)
// secErr.Action, secErr.Reason
```

## Security Tools

```go
// Value-level masking (for SecureValue usage, see Reading Values · Secure value above)
log.Printf("Key: %s", env.MaskValue("API_KEY", "secret"))

// Detection
env.IsSensitiveKey("PASSWORD")  // true
env.IsMemoryLockSupported()     // true on linux/darwin/windows, false elsewhere

// Cleanup
env.ClearBytes(sensitiveData)
clean := env.SanitizeForLog(msg)

// Key-name masking
masked := env.MaskKey("DB_PASSWORD")  // "[MASKED]"
```

## Multi-environment

```go
goEnv := os.Getenv("GO_ENV")
if goEnv == "" { goEnv = "development" }
// By default (DefaultConfig), the first file wins for duplicate keys. To let later
// files override earlier ones, switch to LoadWithConfig with cfg.OverwriteExisting = true,
// or simply call env.Overload()
env.Load(".env", ".env."+goEnv, ".env.local")
```

## Multi-format

```go
// Loading
loader.LoadFiles("config.env", "config.json", "config.yaml")

// Detect the format
format := env.DetectFormat("config.json")  // FormatJSON

// Serialize
env.Marshal(data, env.FormatEnv)   // values quoted and escaped as needed
env.Marshal(data, env.FormatJSON)
env.Marshal(data, env.FormatYAML)

// Deserialize
env.UnmarshalMap(data, env.FormatEnv)
env.UnmarshalMap(data, env.FormatAuto)  // detected from the content
```

## .env Syntax

```bash
# Comment
KEY=value
KEY="value with spaces"
KEY='literal \n value'     # Single quotes: no escape processing, and the value is not expanded
KEY=${OTHER_KEY}           # Variable reference
KEY=${MISSING:-default}    # Default value (used when the variable is undefined)
KEY=${MISSING:=default}    # Default value, also written back to the variable (when undefined)
KEY=${MISSING:?error}      # Error when the variable is undefined or empty
export KEY=value           # bash style
KEY=$$                     # Escaped dollar sign (yields a literal $)
```

::: tip Variable expansion and literal $
Single quotes **block** variable expansion: the value of `KEY='a ${UNDEF}'` is the literal text `a ${UNDEF}`. When you need a literal `$` in a double-quoted or unquoted value, escape it as `$$`, or set `cfg.ExpandVariables = false` to disable expansion globally. See [File Format](../reference/file-format) for the complete rules.

`KEY: value` lines are skipped and audited by default — only `=` is a separator. `:` works as a separator only when `cfg.AllowYamlSyntax = true` is enabled.
:::

## Boolean Values

Truthy values are `true`/`1`/`yes`/`on`/`enabled`, falsy values are `false`/`0`/`no`/`off`/`disabled`, all case-insensitive.

An empty string parses as `false` (the default is not used), and an unrecognized value is audited and returns the default. For the full table, see [FAQ · Which boolean formats are supported?](../reference/faq#which-boolean-formats-are-supported).

## Time Formats

```bash
TIMEOUT=30s
INTERVAL=5m
DURATION=1h30m
```

## Limit Constants

| Limit | Default | Hard max |
|-------|---------|----------|
| File size | 8 MB | 100 MB |
| Line length | 8 KB | 64 KB |
| Key length | 128 | 1024 |
| Value length | 8 KB | 1 MB |
| Variable count | 1000 | 10000 |
| Expansion depth | 5 | 20 |

## Testing

- Create an independent loader per test with `env.TestingConfig()`, and clear `Filenames` so the cwd `.env` is not loaded implicitly.
- When the package-level singleton needs cleaning up, check the error returned by `env.ResetDefaultLoader()` in TestMain.

```go
cfg := env.TestingConfig()
cfg.Filenames = nil
loader, _ := env.New(cfg)
defer loader.Close()
```

The full TestMain template and process-variable cleanup are in [Testing · Cleaning Up Test State](../guides/testing#cleaning-up-test-state); the in-memory filesystem is in [Testing · Mocking Filesystem](../guides/testing#mocking-filesystem).

## Built-in Forbidden Keys

The following keys cannot be set by default:

| Category | Keys |
|----------|------|
| System path | `PATH` |
| Linux dynamic linking | `LD_PRELOAD`, `LD_LIBRARY_PATH`, `LD_DEBUG`, `LD_AUDIT`, `LD_PRELOAD_32`, `LD_PRELOAD_64`, `LD_LIBRARY_PATH_32`, `LD_LIBRARY_PATH_64` |
| macOS | `DYLD_INSERT_LIBRARIES`, `DYLD_LIBRARY_PATH` |
| Shell | `SHELL`, `ENV`, `BASH_ENV`, `IFS`, `PS4`, `SHELLOPTS`, `BASHOPTS` |
| Language runtimes | `PYTHONPATH`, `PYTHONSTARTUP`, `PYTHONINSPECT`, `PERL5OPT`, `PERL5LIB`, `RUBYLIB`, `RUBYOPT`, `GEM_PATH`, `GEM_HOME`, `NODE_PATH`, `NODE_OPTIONS`, `RUSTFLAGS`, `JAVA_TOOL_OPTIONS`, `JDK_JAVA_OPTIONS`, `_JAVA_OPTIONS`, `CLASSPATH` |
| Git | `GIT_CONFIG_COUNT`, `GIT_PROXY_COMMAND` |
| Windows | `COMSPEC`, `PATHEXT`, `SYSTEMROOT`, `WINDIR` |

## Interface Types

```go
// Fine-grained interfaces
// env.EnvFileLoader    // LoadFiles
// env.EnvGetter        // GetString, Lookup, Keys, All
// env.EnvSetter        // Set, Delete
// env.EnvApplicator    // Apply
// env.EnvCloser        // Close

// Composite interface
// env.EnvLoader        // combines all of the above
```

## Related Documentation

- [Quick Start](./) - full tutorial
- [Package Functions](../api-reference/functions) - detailed API
- [Loader API](../api-reference/loader) - loader methods
- [Config API](../api-reference/config) - configuration options
- [Error Handling](../guides/error-handling) - error handling patterns
