---
sidebar_label: "FAQ"
title: "FAQ - CyberGo env | Environment Variable Common Questions"
description: "CyberGo env FAQ: global vs instance mode, one-time Load, nested JSON/YAML keys, GetSlice generics, thread safety, SecureValue lifecycle, and OverwriteExisting."
sidebar_position: 2
---

# FAQ

Frequent questions about env cluster around choosing between global and instance mode, type conversion and generics, concurrent access, the `SecureValue` lifecycle, and configuration validation and process-environment handling.

## Basic Usage

### Should I use Load() or New()?

**`env.Load()`** (global mode) is for single-process apps with a single set of configuration: load once, then read everything through package-level functions, with variables applied to `os.Environ` automatically.

**`env.New()`** (instance mode) is for tests and multi-config scenarios: it creates an isolated instance, does not apply automatically, and must be closed explicitly with `Close()` when done.

```go
// Simple app → global mode
env.Load(".env")
port := env.GetInt("PORT", 8080)

// Tests / multiple configs → instance mode
loader, _ := env.New(env.TestingConfig())
defer loader.Close()
loaderPort := loader.GetInt("PORT", 8080)
```

:::tip How to choose
Use `env.Load()` when the process holds a single set of configuration. Use `env.New()` when you need test isolation or hold multiple config instances at once.
:::

### Why can Load() be called only once?

`Load()` installs the default loader; calling it again returns `ErrAlreadyInitialized`, preventing runtime code from accidentally overwriting the loaded configuration.

```go
// First call — succeeds
env.Load(".env")

// Second call — returns an error
err := env.Load(".env.production")
// err == env.ErrAlreadyInitialized
```

**Solutions:**

```go
// Option 1: load multiple files at once (recommended)
env.Load(".env", ".env.production")

// Option 2: reset first when re-initialization is needed (mainly for tests)
if err := env.ResetDefaultLoader(); err != nil {
    log.Printf("warning: failed to reset loader: %v", err)
}
env.Load(".env.production")
```

### What happens when the .env file is missing?

The default behavior is not to error: a missing file is simply skipped, so the same configuration works unchanged across "load if present, ignore if not" deployments.

```go
// DefaultConfig: missing files are skipped silently
env.Load(".env", ".env.local")
// No error even if neither file exists
```

To error on a missing file, use the production preset:

```go
cfg := env.ProductionConfig()
// FailOnMissingFile defaults to true (ProductionConfig only)
loader, _ := env.New(cfg)
```

### How do I access nested JSON/YAML values?

Nested JSON/YAML structures are automatically **flattened** into underscore-separated key names:

```json
{
  "database": {
    "host": "localhost",
    "port": 5432
  }
}
```

```text
Stored as: DATABASE_HOST=localhost, DATABASE_PORT=5432
```

Flat key names, dot paths, and upper-cased dot paths are equivalent. The example below shows all three under different variable names (redeclaring the same variable name in one scope would not compile):

```go
nameFlat := env.GetString("DATABASE_HOST")  // flattened key name (recommended)
nameDot := env.GetString("database.host")   // dot path
nameUpper := env.GetString("DATABASE.HOST") // upper-cased dot path
```

For the full conversion table, see [Multi-format Configuration · Key Resolution](../guides/multi-format#key-resolution).

### How does env compare with viper and godotenv?

It depends on which layer you need: godotenv only loads `.env` into the process environment; viper is a full-featured application configuration system (multi-source precedence, hot reload, remote config sources); env centers on environment-variable management and adds typed reads, in-memory protection for sensitive values, and audit logging. The three compose by layer rather than conflict: while viper manages application configuration, typed reads of process environment variables and sensitive-value protection can be left to env.

For a dimension-by-dimension comparison table, see [Comparison](../guides/comparison).

## Types and Generics

### Why is GetSlice a generic function rather than a method?

Go does not support type parameters on methods. `GetSlice[T]` has to be a function, not a method:

```go
// ❌ As a method — compile error (unsupported in Go)
// loader.GetSlice[int]("PORTS")

// ✅ As a function — works
env.GetSliceFrom[int](loader, "PORTS")

// ✅ Package-level function
env.GetSlice[int]("PORTS")
```

### How does GetSlice resolve slice values?

Values are resolved by priority:

1. **Indexed keys** (recommended): `KEY_0`, `KEY_1`, `KEY_2`...
2. **Comma-separated**: `KEY=val1,val2,val3`

```bash
# Option 1: indexed keys
HOSTS_0=localhost
HOSTS_1=example.com

# Option 2: comma-separated
HOSTS=localhost,example.com
```

```go
hosts := env.GetSlice[string]("HOSTS") // ["localhost", "example.com"]
```

### Which boolean formats are supported?

`GetBool` is case-insensitive and recognizes only the spellings in this table:

| Truthy | Falsy |
|--------|-------|
| `true`, `1`, `yes`, `on`, `enabled` | `false`, `0`, `no`, `off`, `disabled` |

The empty string counts as `false`. Other unrecognized values do not error: with auditing enabled, one audit event is recorded and the caller-supplied default is returned (`false` when no default was given).

## Concurrency and Thread Safety

### Can Get be called from multiple goroutines at once?

**Yes.** All Loader methods are thread-safe; internally, sharded locks reduce lock contention under highly concurrent reads and writes.

```go
// Safe concurrent access
var wg sync.WaitGroup
for i := 0; i < 100; i++ {
    wg.Add(1)
    go func() {
        defer wg.Done()
        _ = env.GetString("KEY") // thread-safe
    }()
}
wg.Wait()
```

A single `Loader` instance (not just the package-level functions) can be shared this way too — see [Concurrency and Lifecycle](../guides/concurrency).

### What happens when Get is called after Loader.Close()?

It returns the zero value and does not panic. After closing, the Loader degrades to read-only: read methods keep returning zero values, write methods return `ErrClosed`.

```go
loader, _ := env.New()
defer loader.Close()

val := loader.GetString("KEY") // returns normally

// After Close()
val = loader.GetString("KEY")  // returns "" (the zero value)
err := loader.Set("KEY", "v")  // returns ErrClosed
_ = val
_ = err
```

## SecureValue

### What is the difference between Release and Close?

`Release()` zeroes, unlocks, and returns the object to the pool; `Close()` only zeroes and unlocks without returning it to the pool. Use `Release()` in most cases. For the full comparison, see [Memory Locking · Prefer Release over Close](../security/memory-locking#prefer-release-over-close).

### Does SecureValue zero itself automatically when collected by the GC?

**Yes.** SecureValue installs a finalizer on first creation, and its memory is zeroed automatically during garbage collection. Still, call `Release()` or `Close()` explicitly for timely cleanup rather than relying on GC timing.

```go
// ✅ Recommended: release explicitly
sv := env.GetSecure("API_KEY")
defer sv.Release()

// ⚠️ Relying on the GC — not recommended but safe
svNoRelease := env.GetSecure("API_KEY")
_ = svNoRelease // no Release call; the GC finalizer zeroes it eventually
```

### How do I log securely?

Use `Masked()` or the masking utilities; never print `Reveal()` output directly:

```go
sv := env.GetSecure("API_KEY")
defer sv.Release()

// ✅ Safe — masked output
log.Printf("API Key: %s", sv.Masked())    // [SECURE:32 bytes]
log.Printf("API Key: %s", sv)              // same as above (String() returns Masked())
// no status suffix while locking is disabled; [SECURE:32 bytes locked] only after locking is enabled and succeeds

// ✅ Safe — masking utilities
masked := env.MaskValue("API_KEY", "sk-xxx") // [MASKED] (sensitive key → fixed mask)
clean := env.SanitizeForLog(logMessage)       // detects and masks automatically

// ❌ Dangerous — plaintext leak
plaintext := sv.Reveal()
log.Printf("API Key: %s", plaintext) // do not do this
```

## Configuration and Validation

### How do I load only variables with a specific prefix?

Filter with the `Prefix` field:

```go
cfg := env.DefaultConfig()
cfg.Prefix = "MYAPP_"  // load only variables starting with MYAPP_
loader, _ := env.New(cfg)
loader.LoadFiles(".env")
```

```bash
# .env file contents
MYAPP_HOST=localhost    # ✅ loaded
MYAPP_PORT=8080         # ✅ loaded
OTHER_KEY=value         # ❌ ignored (no MYAPP_ prefix)
```

### How do I prevent configuration from being overwritten?

`OverwriteExisting` controls whether loading overwrites variables that already exist. `DefaultConfig()` sets it to `false`; `DevelopmentConfig()` and `TestingConfig()` set it to `true`:

```go
// Default: no overwrite (safe)
cfg := env.DefaultConfig()
cfg.OverwriteExisting = false

// Development: overwrite allowed
cfg = env.DevelopmentConfig()
// OverwriteExisting = true
```

### When is RequiredKeys validation performed?

It runs once at the end of parsing/loading: `loader.LoadFiles(...)` returns `validation error on field "required_keys": missing required keys: ...` directly when required keys are missing, and `env.New(cfg)` returns the same error when `Filenames` is non-empty. `Validate()` checks the current store once more, which suits cases where values are `Set` after loading:

```go
cfg := env.ProductionConfig()
cfg.RequiredKeys = []string{"DB_HOST", "API_KEY"}
cfg.Filenames = nil // loaded explicitly below

loader, err := env.New(cfg)
if err != nil {
    log.Fatal(err)
}

// Required keys are checked at the end of loading
if err := loader.LoadFiles(".env"); err != nil {
    if errors.Is(err, env.ErrMissingRequired) {
        log.Fatal("missing required environment variables")
    }
}

// Explicit validation: checks the current store once more
if err := loader.Validate(); err != nil {
    if errors.Is(err, env.ErrMissingRequired) {
        log.Fatal("missing required environment variables")
    }
}
```

## Testing

### How do I isolate the environment in tests?

Use `TestingConfig()` with an independent Loader instance:

```go
func TestConfig(t *testing.T) {
    cfg := env.TestingConfig()
    cfg.OverwriteExisting = true

    loader, err := env.New(cfg)
    if err != nil {
        t.Fatal(err)
    }
    defer loader.Close()

    // Each test is independent and does not affect the others
    loader.Set("KEY", "test-value")
    val := loader.GetString("KEY")
    // test...
}
```

### How do I reset global mode between tests?

Use `ResetDefaultLoader()`:

```go
func TestGlobalMode(t *testing.T) {
    // Clean up state left by the previous test
    if err := env.ResetDefaultLoader(); err != nil {
        t.Logf("reset default loader: %v", err)
    }
    defer func() {
        if err := env.ResetDefaultLoader(); err != nil {
            t.Logf("reset default loader: %v", err)
        }
    }()

    env.Load(".env.test")
    // test...
}
```

:::tip Full testing guide
See [Testing](../guides/testing).
:::

## Security and Lifecycle

### Do variables remain in the process environment after Close?

**Yes.** `Close()` zeroes and unlocks the in-memory copy but does not unset variables previously applied to `os.Environ`. This is deliberate: the process environment has no rollback semantics — once a value is written, there is no way to tell whether other code has already read it, and copies inherited by child processes cannot be recalled. To remove variables, `Delete` them key by key before closing; only keys written by this loader are unset. `ResetDefaultLoader()` likewise does not undo applied variables.

### How do I stop a config file from reading process secrets?

When a config file comes from an untrusted source (user uploads, external distribution), the expansion scope decides whether `${VAR}` may fall back to reading the process environment. With the fallback allowed, a single line `LEAK=${PROCESS_SECRET}` in the file copies a process secret into a variable value. `DefaultConfig()` already defaults to file-only scope (`ExpansionFileOnly`), which blocks this fallback; the snippet below writes that default out explicitly, for illustration only:

<!-- check-code: skip -->
```go
cfg := env.DefaultConfig()
cfg.ExpansionScope = env.ExpansionFileOnly // ${VAR} resolves only variables inside the file (already the default)
```

For the full rules on expansion scope, see [Variable Expansion](../guides/variable-expansion).

### Why does a `$` in a value change when read back?

With variable expansion on by default, `$VAR`/`${VAR}` sequences are expanded at load time. If a value contains literal dollar signs (prices, template strings), load with `cfg.ExpandVariables = false`. `.env` written via `Marshal` is unaffected: the library quotes values containing `$` and escapes `$` as `\$`, so they read back as literal dollar signs. Only hand-assembled `.env` text needs manual handling — see [Serialization · Round-trip Behavior](../guides/serialization).

## Related Documentation

- [Quick Start](../getting-started/) - get started in 5 minutes
- [Cheat Sheet](../getting-started/cheatsheet) - high-frequency code snippets
- [Error Handling](../guides/error-handling) - sentinel errors and recovery strategies
- [File Format](./file-format) - .env/JSON/YAML syntax
- [Comparison](../guides/comparison) - env vs viper vs godotenv
