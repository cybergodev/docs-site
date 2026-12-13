---
sidebar_label: "Loader"
title: "Loader API - CyberGo env | Loader Reference"
description: "CyberGo env Loader API reference: multi-format LoadFiles, type-safe GetString/GetInt/GetSlice, Set/Delete, Validate, serialization and thread-safe lifecycle."
sidebar_position: 3
---

# Loader API

`Loader` is the core type of the `env` library: it loads, stores, and serves environment variables. Its methods are listed below, grouped by function.

:::tip Thread safety
All Loader methods are thread-safe and can be called concurrently from multiple goroutines.
:::

## Type Definition

```go
type Loader struct {
    // private fields
}

// Compile-time interface checks
var _ EnvLoader = (*Loader)(nil)
var _ io.Closer = (*Loader)(nil)
```

---

## Method Overview

All `Loader` methods, grouped as below (qualified names look like `Loader.GetString`); each method is detailed in its own section:

| Method | Description |
|--------|-------------|
| `Loader.LoadFiles` | Load multiple files in order (.env/JSON/YAML auto-detected) |
| `Loader.GetString` / `Loader.Lookup` | String reads and existence lookups |
| `Loader.GetInt` / `Loader.GetUint64` / `Loader.GetFloat64` / `Loader.GetBool` / `Loader.GetDuration` | Typed reads |
| `Loader.GetSecure` | Read a defensive copy of a secret |
| `Loader.Set` / `Loader.Delete` | Write and delete (with key/value validation) |
| `Loader.Keys` / `Loader.All` / `Loader.Len` | Collection views |
| `Loader.Apply` / `Loader.IsApplied` | Apply to the process environment and query state |
| `Loader.LoadTime` / `Loader.Config` | Load time and a read-only copy of the config |
| `Loader.Validate` / `Loader.ParseInto` | Required-key checks and struct mapping |
| `Loader.Close` / `Loader.IsClosed` | Lifecycle: zero the store and close |

---

## Creation

### New

```go
func New(cfg ...Config) (*Loader, error)
```

Creates a new loader instance.

**Parameters:**
- `cfg` - optional, at most one. When omitted or when an **entirely zero** Config is passed, `DefaultConfig()` is used automatically; passing more than one Config returns an error wrapping `ErrInvalidConfig`, and the extra configs are not applied

**Returns:**
- `*Loader` - loader instance
- `error` - an error wrapping `ErrInvalidConfig` when config validation fails; also an error when loading files during creation fails, in which case internal components have been cleaned up

**Behavior:**
- Validates the configuration
- Creates internal components (validator, auditor, expander) and per-format parsers
- Uses `DefaultConfig()` when no Config is given or an all-zero Config is passed; its `Filenames` is `[".env"]` — `New()` tries to load `.env` by default, so clear `Filenames` explicitly if you need an empty loader
- Loads files automatically when `cfg.Filenames` is non-empty; a load failure cleans up internal components and returns an error
- Applies to the process environment automatically when `cfg.AutoApply` is true
- Does not set the default loader (that is the job of `Load`/`LoadWithConfig`)

```go
// Default configuration
loader, err := env.New()

// Custom configuration
cfg := env.DefaultConfig()
cfg.Filenames = []string{".env"}
cfg.AutoApply = true
loader, err := env.New(cfg)

if err != nil {
    panic(err)
}
defer loader.Close()
```

---

## File Loading

### LoadFiles

```go
func (l *Loader) LoadFiles(filenames ...string) error
```

Loads one or more configuration files.

**Parameters:**
- `filenames` - list of file paths; `.env` is loaded when empty
- Paths must be **relative**. Absolute paths, Windows drive letters, UNC paths, and anything containing `..` are rejected with a `*SecurityError`; when configurations are mounted at absolute paths in Docker/Kubernetes, `chdir` to the config directory first, or pass paths relative to the working directory

**Returns:**
- `error` - load error

**Behavior:**
- Files are loaded in order. With the default `OverwriteExisting=false`, **the first file loaded wins**, and same-named keys in later files are skipped
- With `OverwriteExisting=true`, later files override earlier ones (the `DevelopmentConfig`/`TestingConfig` presets enable this)
- An error in one file returns immediately, but keys already loaded from earlier files are kept (**partial success**). Note the effect of `OverwriteExisting` when retrying: when it is `false`, the retained keys block the same-named keys in the retried files
- The "partial success" above applies to calling `LoadFiles` on an already-built loader; if the automatic load during `New()` construction fails, internal components are cleaned up and an error is returned
- File format is auto-detected (.env, JSON, YAML); unrecognized extensions are parsed as `.env`
- Missing files are governed by `FailOnMissingFile`: `false` skips silently, `true` returns `ErrFileNotFound`
- When `Prefix` is non-empty, only keys matching the prefix are kept (ASCII case-insensitive)
- Applies automatically after loading when `AutoApply` is true
- `RequiredKeys` are checked at **the end of each file's parse**, so required keys must all be satisfiable within a single file — do not split them across files

```go
// Load the default .env file
err := loader.LoadFiles()

// Load specified files
err := loader.LoadFiles(".env", ".env.local")

// Mixed formats
err := loader.LoadFiles("config.env", "settings.json", "secrets.yaml")
```

**Error types:**
- `ErrFileNotFound` - file missing and `FailOnMissingFile=true` (skipped silently when `false`). Returned wrapped in a `*FileError` (`Op=open`); matchable with `errors.Is`
- `ErrFileTooLarge` / `ErrLineTooLong` - file exceeds `MaxFileSize` or a line exceeds `MaxLineLength`. **Both** the `Stat` pre-check and the read path return errors wrapped in a `*FileError` (`Op=size_check`) (matchable with `errors.Is`); the pre-check path fills `FileError.Size`/`Limit`, the read path does not
- `ErrMaxVariables` - variable count exceeds `MaxVariables` (returns a `*ValidationError` with `Rule` of `max_variables`; `.env` aborts during parsing, JSON/YAML are counted after flattening)
- `ErrInvalidKey` - invalid key format (key-rule `*ValidationError`, with `Rule` such as `ascii_only`, `max_length`)
- `ErrForbiddenKey` - key hits the forbidden-key/allowlist policy (same source as the `*SecurityError` below; matchable with `errors.Is`)
- `ErrDuplicateKey` - duplicate keys within a document while `DuplicateKeyPolicy = DuplicateKeyError` (wrapped in a `*ParseError`); YAML/JSON flattened-key conflicts error out regardless of policy
- `ErrMissingRequired` - `RequiredKeys` not fully satisfied at the end of a single file's parse (returns a `*ValidationError` with `Rule` of `required`)
- `ErrClosed` - loader is closed
- `*ParseError` - `.env` parse error
- `*JSONError` - JSON parse error
- `*YAMLError` - YAML parse error
- `*SecurityError` - file path security check failed (e.g. path traversal) or a forbidden-key policy rejection
- `ErrAuditFailed` - fail-closed auditing is enabled and an audit event was lost

**Format detection rules:**

| Extension | Format |
|-----------|--------|
| `.env` | FormatEnv |
| `.json` | FormatJSON |
| `.yaml`, `.yml` | FormatYAML |
| other | FormatAuto (parsed as .env at load time) |

Detection looks only at the extension, never the content: `.env.local`'s extension is `.local`, so it gets `FormatAuto` and is still parsed as `.env` at load time.

---

## Getting Values

### Key Resolution

The getters share one set of key resolution rules (the single exception: `GetSecure` does no index fallback):

| Input key | Resolution result |
|-----------|-------------------|
| `"DATABASE_HOST"` | `"DATABASE_HOST"` (exact match) |
| `"database.host"` | `"DATABASE_HOST"` (dot to underscore) |
| `"app.name"` | `"APP_NAME"` (upper-case + underscore) |
| `"servers.0.host"` | `"SERVERS_0_HOST"` (array index) |

**Resolution order:**
1. Exact match: the key is looked up as given (including keys with literal dots)
2. Upper-case conversion: on a miss, the upper-cased version is tried
3. Path resolution: dot paths are converted to underscore form
4. Index fallback: when index access misses, the corresponding element of a comma-separated value is used

---

### GetString

```go
func (l *Loader) GetString(key string, defaultValue ...string) string
```

Returns the string value, with dot-path resolution support. The returned value is not trimmed (see the `Lookup` notes).

**Parameters:**
- `key` - key name (exact match, upper-case conversion, and dot paths supported)
- `defaultValue` - optional default value

**Returns:**
- `string` - when the key exists, the stored value as-is (even if it is the empty string); when it does not, the default value, or `""` if none was provided

```go
// Basic usage
host := loader.GetString("HOST", "localhost")

// Dot-path access (JSON/YAML nested structures)
dbHost := loader.GetString("database.host", "localhost")
appName := loader.GetString("app.name")

// Returns the empty string without a default
value := loader.GetString("NON_EXISTENT")  // ""
```

---

### GetInt

```go
func (l *Loader) GetInt(key string, defaultValue ...int64) int64
```

Returns the integer value, with dot-path resolution support. If the value cannot be parsed as an integer, an audit event is recorded and the default value is returned.

**Parameters:**
- `key` - key name (dot paths supported)
- `defaultValue` - optional default value of type `int64`

**Returns:**
- `int64` - the value or the default (0 when not found and no default was given)

```go
port := loader.GetInt("PORT", 8080)
maxConn := loader.GetInt("database.max_connections", 10)

// Returns 0 without a default
value := loader.GetInt("NON_EXISTENT")  // 0
```

---

### GetBool

```go
func (l *Loader) GetBool(key string, defaultValue ...bool) bool
```

Returns the boolean value. Dot-path resolution is supported and comparison is case-insensitive (ASCII only).

**Parameters:**
- `key` - key name (dot paths supported)
- `defaultValue` - optional default value

**Returns:**
- `bool` - the value or the default (false when not found and no default was given)

**Supported values:**
- true: `true`, `1`, `yes`, `on`, `enabled`
- false: `false`, `0`, `no`, `off`, `disabled`
- the empty string parses as `false` and does not fall back to the default
- other invalid values record an audit event and return the default

```go
debug := loader.GetBool("DEBUG", false)
cacheEnabled := loader.GetBool("cache.enabled", true)

// Returns false without a default
value := loader.GetBool("NON_EXISTENT")  // false
```

---

### GetUint64

```go
func (l *Loader) GetUint64(key string, defaultValue ...uint64) uint64
```

Returns the unsigned integer value, with dot-path resolution support. Negative numbers or invalid formats fail to parse, record an audit event, and return the default value.

**Parameters:**
- `key` - key name (dot paths supported)
- `defaultValue` - optional default value of type `uint64`

**Returns:**
- `uint64` - the value or the default (0 when not found and no default was given)

```go
port := loader.GetUint64("PORT", 8080)
maxSize := loader.GetUint64("MAX_SIZE", 1024)

// Returns 0 without a default
value := loader.GetUint64("NON_EXISTENT")  // 0
```

---

### GetFloat64

```go
func (l *Loader) GetFloat64(key string, defaultValue ...float64) float64
```

Returns the float value, with dot-path resolution support. Invalid formats record an audit event and return the default value.

**Parameters:**
- `key` - key name (dot paths supported)
- `defaultValue` - optional default value of type `float64`

**Returns:**
- `float64` - the value or the default (0 when not found and no default was given)

```go
rate := loader.GetFloat64("RATE", 0.5)
threshold := loader.GetFloat64("THRESHOLD")

// Returns 0 without a default
value := loader.GetFloat64("NON_EXISTENT")  // 0
```

---

### GetDuration

```go
func (l *Loader) GetDuration(key string, defaultValue ...time.Duration) time.Duration
```

Returns the duration value, with dot-path resolution support. The value must be in Go's `time.ParseDuration` format, otherwise parsing fails, an audit event is recorded, and the default value is returned.

**Parameters:**
- `key` - key name (dot paths supported)
- `defaultValue` - optional default value

**Returns:**
- `time.Duration` - the value or the default (0 when not found and no default was given)

**Supported formats:** `ns`, `us`, `ms`, `s`, `m`, `h`, combinable, e.g. `30s`, `5m`, `1h30m`

```go
timeout := loader.GetDuration("TIMEOUT", 30*time.Second)
ttl := loader.GetDuration("cache.ttl", 5*time.Minute)

// Returns 0 without a default
value := loader.GetDuration("NON_EXISTENT")  // 0
```

---

### GetSecure

```go
func (l *Loader) GetSecure(key string) *SecureValue
```

Returns the secure value (sensitive data protection). Key resolution matches `Lookup`, but there is **no** comma-separated index fallback.

**Parameters:**
- `key` - key name

**Returns:**
- `*SecureValue` - a **defensive copy** of the secure value, independent of the parent Loader; the caller is responsible for releasing it (`Release()` zeroes, unlocks, and returns the object to the pool; `Close()` only zeroes and unlocks without pooling). Returns nil when the key does not exist, the loader is closed, or the stored value has been closed

```go
secret := loader.GetSecure("API_SECRET")
if secret != nil {
    defer secret.Release()

    value := secret.Reveal()   // plaintext
    masked := secret.Masked()  // [SECURE:32 bytes]
}
```

:::tip
See [SecureValue API](./secure-value) for the full documentation.
:::

---

### Getting Slice Values

Loader has no slice getter methods (Go does not support generic methods). To read a slice from a Loader instance, use the standalone generic function `GetSliceFrom[T]`:

```go
// Using the standalone generic function
hosts := env.GetSliceFrom[string](loader, "HOSTS")
ports := env.GetSliceFrom[int64](loader, "PORTS", []int64{80})
portsInt := env.GetSliceFrom[int](loader, "PORTS")  // int is supported too
```

**Supported types:** `string`, `int`, `int64`, `uint`, `uint64`, `bool`, `float64`, `time.Duration`

:::tip
See [Package Functions - GetSliceFrom](./functions#getslicefrom-t) for the full documentation.
:::

---

### Lookup

```go
func (l *Loader) Lookup(key string) (string, bool)
```

Checks whether a key exists and returns its value, with dot-path resolution support. Index access (e.g. `hosts.0`) falls back to comma-separated values on a miss.

**Parameters:**
- `key` - key name (dot paths supported)

**Returns:**
- `string` - the value; returned as stored, without trimming. `.env` values had their surrounding whitespace removed at parse time, while JSON/YAML values keep it
- `bool` - whether the key exists; returns `("", false)` when the loader is closed

```go
value, exists := loader.Lookup("API_KEY")
if !exists {
    // key does not exist
}

// Dot path
if value, exists := loader.Lookup("database.host"); exists {
    fmt.Println(value)
}

// Index access (falls back to comma-separated values)
// HOSTS=localhost,example.com
if value, exists := loader.Lookup("hosts.0"); exists {
    fmt.Println(value)  // "localhost"
}
```

---

## Setting and Deleting

### Set

```go
func (l *Loader) Set(key, value string) error
```

Sets an environment variable.

**Parameters:**
- `key` - key name
- `value` - value

**Returns:**
- `error` - set error; `ErrAuditFailed` when fail-closed auditing is enabled and an event was lost

**Behavior:**
- Validates the key name
- Validates the value: the built-in validator's basic checks (length cap, control characters, and UTF-8 when `ValidateUTF8` is on) always run; the `ValidateValues` switch controls whether the validator's full `ValidateValue` runs — when off, validators that have the basic-check capability (`ValidateValueBasic`) still run the basic checks, and only custom validators that do not implement that capability skip value validation entirely (matching the `.env` line-parsing path)
- Silently skips (returns nil) when `OverwriteExisting` is false and the key already exists
- Also writes to the process environment when `AutoApply` is true; a `Setenv` failure returns an error immediately and the value is not stored in memory
- When `AutoApply` is true, the process already has the same-named variable, and `OverwriteExisting` is false, only memory is updated and the process environment keeps its original value
- Writes to memory only when `AutoApply` is false

```go
err := loader.Set("CUSTOM_KEY", "value")
if err != nil {
    // handle the error
}
```

**Error types:**
- `*ValidationError` - invalid key format (Field of `key`)
- `*SecurityError` - key is forbidden; match with `errors.Is(err, env.ErrSecurityViolation)` or `env.ErrForbiddenKey`
- `ErrInvalidValue` - invalid value content: contains a null byte or control character (always checked by the built-in validator); a value exceeding `MaxValueLength` returns a `*ValidationError` instead (`Rule` of `max_length`), which does **not** match `ErrInvalidValue`
- `ErrClosed` - loader is closed
- `ErrAuditFailed` - an audit event was lost under fail-closed auditing

`Set`'s key rules are looser than `.env` line parsing and match the key space loaded from JSON/YAML: `.`, `-`, and `@` are allowed, but empty keys, numeric-only keys, and characters other than letters, digits, `_`, `@`, `-`, `.` are rejected.

---

### Delete

```go
func (l *Loader) Delete(key string) error
```

Deletes an environment variable.

**Parameters:**
- `key` - key name

**Returns:**
- `error` - delete error; `ErrClosed` when the loader is closed, or the underlying os error when unsetting from the process environment fails (key name masked)

**Behavior:**
- Removes the value from memory storage and zeroes it securely
- Unsets from the process environment only when this key was written there by **this loader**; variables set by others (`HOME`, `TERM`, etc.) are untouched, and multiple loaders do not interfere with each other
- The order is: memory first, then unset from the process environment. When `Unsetenv` fails an error is returned, but at that point **memory is already deleted and `appliedKeys` still holds the key**: the variable remains live in the process environment (possibly a sensitive value); retry `Delete` or call `os.Unsetenv` manually to remove it

```go
err := loader.Delete("TEMP_KEY")
if err != nil {
    // unset failed: the memory copy is gone, but the process environment may still hold the variable
    log.Printf("delete failed: %v", err)
}
```

---

## Collection Operations

### Keys

```go
func (l *Loader) Keys() []string
```

Returns all key names. Storage is split into 32 shards; the implementation estimates capacity with an atomic counter, then walks each shard under its read lock, producing an **approximate snapshot**: concurrent writes by other goroutines during the walk mean the shards were read at slightly different points. If you need a strictly consistent view, take your own lock at the call site.

**Returns:**
- `[]string` - list of key names (**no ordering guarantee**), nil when the loader is closed

```go
keys := loader.Keys()
for _, key := range keys {
    fmt.Println(key)
}
```

---

### All

```go
func (l *Loader) All() map[string]string
```

Returns all key/value pairs. Like `Keys()`, it walks the shards one by one, so it is also an **approximate snapshot** without cross-shard consistency.

The returned `map[string]string` copies every value into a plain Go string, outside the reach of `SecureValue` protection and zeroing (SEC-010): once a secret enters this map, the library can no longer zero it.

So when the configuration contains secrets, do not log, serialize, or store this snapshot long-term; use `GetSecure` for reads that keep protection.

**Returns:**
- `map[string]string` - key/value mapping, nil when the loader is closed

```go
all := loader.All()
for key, value := range all {
    fmt.Printf("%s=%s\n", key, value)
}
```

---

### Len

```go
func (l *Loader) Len() int
```

Returns the variable count. Based on an atomic counter, O(1), without walking shards; the count can lag slightly while concurrent writes are in flight, so synchronize yourself when you need an exact value.

**Returns:**
- `int` - variable count, 0 when the loader is closed

```go
count := loader.Len()
fmt.Printf("Loaded %d variables\n", count)
```

---

## Applying to the Process Environment

### Apply

```go
func (l *Loader) Apply() error
```

Writes the in-memory variables to the process environment (`os.Environ`).

**Returns:**
- `error` - apply error; the first key whose `Setenv` fails aborts the round; already-written keys are not reverted and `IsApplied()` stays `false` (see "Failure handling" below)

**Behavior:**
- Walks all loaded variables and writes each to the process environment with `Setenv`
- **Stops at the first failure without rollback**: keys written before the failure stay in the process environment, and `appliedKeys` only records up to the failure
- With `OverwriteExisting=false`, keys already present in the process are skipped (determined via `LookupEnv`; variables explicitly set to empty also count as existing) and `skipped (existing)` is recorded in the audit log
- Successfully written keys are recorded in `appliedKeys`, which `Delete` uses to determine ownership
- `IsApplied()` becomes `true` only after every write succeeded
- After applying, values can be read with `os.Getenv()`

**Error types:**
- `ErrClosed` - loader is closed
- wrapped `os` error - setting an environment variable failed (key names are passed through `MaskKey`, so sensitive keys are not exposed in the message)
- with fail-closed auditing enabled, lost audit events return `ErrAuditFailed`

```go
if err := loader.Apply(); err != nil {
    log.Printf("apply failed: %v", err) // failure means "partially applied", do not panic
    return
}

// os.Getenv() can read the values afterwards
host := os.Getenv("HOST")
```

**Failure handling:**

Do not end an `Apply` failure with a `panic` — the error means "partially applied", not "nothing applied". Two ways forward: `Delete` the known-written keys one by one, or fix the environment and `Apply` again (with `OverwriteExisting=false`, existing keys are skipped, so nothing is written twice).

---

### IsApplied

```go
func (l *Loader) IsApplied() bool
```

Reports whether the variables have been applied to the process environment. `Apply`, loads with `AutoApply` enabled, and `Set` with `AutoApply` enabled all set it to `true`; a failed `Apply` keeps it `false` (even if some keys already reached the process environment).

**Returns:**
- `bool` - whether applied; false when the loader is closed

```go
if loader.IsApplied() {
    // variables are applied to os.Environ
}
```

---

## State Queries

### LoadTime

```go
func (l *Loader) LoadTime() time.Time
```

Returns the time of the last file load. Calling only `Set`/`Delete` does not update it.

**Returns:**
- `time.Time` - when the most recent load finished; the zero value if nothing was ever loaded; **a closed loader (after `Close`) or a zero-value Loader also returns the zero value**

```go
loadTime := loader.LoadTime()
if !loadTime.IsZero() {
    fmt.Printf("Last load time: %v\n", loadTime)
}
```

---

### Config

```go
func (l *Loader) Config() Config
```

Returns the loader's configuration. A nil receiver returns the zero `Config{}`.

**Returns:**
- `Config` - a copy of the configuration value (treat it as read-only)

:::warning
`Config()` returns a **value copy** of `l.config`; only value fields are truly isolated. The following still share underlying objects with the running loader, and mutating them affects its behavior:

- the `KeyPattern` pointer
- objects behind interface values such as `FileSystem` and `AuditHandler`
- slices like `AllowedKeys` and `RequiredKeys` (shared backing arrays with the loader)

If you need a mutable copy, copy the fields you need manually.
:::

```go
cfg := loader.Config()
fmt.Printf("Max file size: %d\n", cfg.MaxFileSize)
```

---

## Validation and Struct Mapping

### Validate

```go
func (l *Loader) Validate() error
```

Checks that required keys exist.

**Returns:**
- `error` - validation error; `ErrClosed` when the loader is closed. Missing keys return a `*ValidationError` with `Rule` of `required` (`errors.Is` matches `ErrMissingRequired`), `Field` of `required_keys`, and the missing keys listed in `Message`

**Behavior:**
- Only checks that the keys listed in `ValidationConfig.RequiredKeys` all exist
- `AllowedKeys` and `ForbiddenKeys` take effect during parsing and `Set`, and are not checked by this method

```go
cfg := env.DefaultConfig()
cfg.RequiredKeys = []string{"DB_HOST", "API_KEY"}
cfg.Filenames = nil // skip auto-loading for now, so New does not fail during construction over missing keys

loader, err := env.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer loader.Close()

if err := loader.LoadFiles(".env"); err != nil {
    log.Fatal(err) // required keys are checked at each file's parse end
}

// Note: required keys are checked at the end of **each file**; the example deliberately loads just one file

if err := loader.Validate(); err != nil {
    var missingErr *env.ValidationError
    if errors.As(err, &missingErr) {
        fmt.Printf("Missing required keys: %s\n", missingErr.Message)
    }
}
```

---

### ParseInto

```go
func (l *Loader) ParseInto(v any) error
```

Maps the environment variables onto a struct. Internally it first takes a snapshot of all key/value pairs and then hands it to `UnmarshalInto`, so the loader lock is not held during the fill. When the target type implements the `Unmarshaler` interface, its `UnmarshalEnv(data)` is called first.

**Parameters:**
- `v` - pointer to a struct

**Returns:**
- `error` - mapping error; `ErrClosed` when the loader is closed; a `*ValidationError` (Field of `value`) when `v` is nil or not a pointer to a struct; field-level conversion failures are aggregated into a `*TypeError` (the remaining fields are still filled; detect it with `env.IsTypeError` or `errors.As`, and extract individual field errors through `Unwrap`); a `*MarshalError` on circular references or nesting beyond 100 levels

**Supported tags:**
- `env:"KEY"` - environment variable name
- `env:"-"` - ignore this field
- `envDefault:"value"` - default value

Slice fields are split on commas `,` by default (whitespace around the separator is trimmed); there is no custom-separator tag.

```go
type Config struct {
    Host    string   `env:"HOST" envDefault:"localhost"`
    Port    int64    `env:"PORT" envDefault:"8080"`
    Debug   bool     `env:"DEBUG" envDefault:"false"`
    Hosts   []string `env:"HOSTS"`
    Ignored string   `env:"-"`
}

var cfg Config
err := loader.ParseInto(&cfg)
if err != nil {
    panic(err)
}
```

---

## Releasing Resources

### Close

```go
func (l *Loader) Close() error
```

Releases resources and empties the store.

**Returns:**
- `error` - the auditor's error when closing the owned factory; nil when already closed or on a nil receiver

**Behavior:**
- Securely zeroes all stored sensitive data (full capacity, not just the current length)
- Closes custom parsers that implement `io.Closer`
- When the loader owns the ComponentFactory, the factory is closed too
- Idempotent; repeated calls return nil
- Does **not** roll back variables already written to the process environment — see "Lifecycle and process environment semantics" below

```go
loader, _ := env.New(cfg)
defer loader.Close()

// use the loader...
```

:::warning Behavior after Close
After closing, all operations return errors or zero values:
- `LoadFiles` → `ErrClosed`
- `GetString` → returns the default value; the empty string when none was provided
- `Set` → `ErrClosed`
- `Keys` → returns nil
- `Len` → returns 0
:::

---

### IsClosed

```go
func (l *Loader) IsClosed() bool
```

Reports whether the loader is closed. A nil receiver counts as closed and returns `true`.

**Returns:**
- `bool` - whether closed

```go
if loader.IsClosed() {
    // loader is closed
}
```

---

## Complete Example

```go
package main

import (
	"errors"
	"fmt"
	"log"
	"os"
	"time"

	"github.com/cybergodev/env"
)

func main() {
	// Production configuration
	cfg := env.ProductionConfig()
	cfg.RequiredKeys = []string{"DB_HOST", "API_KEY"}

	// The audit handler is closed by loader.Close() (JSONAuditHandler also closes the writer),
	// so write to a file instead of os.Stdout
	auditFile, err := os.OpenFile("audit.log", os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
	if err != nil {
		log.Fatal(err)
	}
	cfg.AuditHandler = env.NewJSONAuditHandler(auditFile)

	// Create the loader
	loader, err := env.New(cfg)
	if err != nil {
		auditFile.Close() // if New fails, the handler never took over the file; close it yourself
		log.Fatal(err)
	}
	defer loader.Close()

	// Load files
	if err := loader.LoadFiles(".env", ".env.production"); err != nil {
		if errors.Is(err, env.ErrFileNotFound) {
			log.Fatal("config file not found")
		}
		log.Fatal(err)
	}

	// Check required keys
	if err := loader.Validate(); err != nil {
		log.Fatal("missing required configuration: ", err)
	}

	// Read configuration
	host := loader.GetString("DB_HOST")
	port := loader.GetInt("DB_PORT", 5432)
	debug := loader.GetBool("DEBUG", false)
	timeout := loader.GetDuration("TIMEOUT", 30*time.Second)

	fmt.Printf("Server: %s:%d\n", host, port)
	fmt.Printf("Debug: %v, Timeout: %v\n", debug, timeout)

	// Sensitive data
	secret := loader.GetSecure("API_KEY")
	if secret != nil {
		defer secret.Release()
		fmt.Printf("API Key length: %d\n", secret.Length())
	}

	// Apply to the process environment
	if err := loader.Apply(); err != nil {
		log.Fatal(err)
	}

	// All variables
	fmt.Printf("Loaded %d variables\n", loader.Len())
	fmt.Printf("Load time: %v\n", loader.LoadTime())
}
```

## Lifecycle and Process Environment Semantics

This section covers edge details the main text does not expand on; for concurrency scenarios and the full example, see the [Concurrency guide](../guides/concurrency).

### Close does not roll back os.Environ

- `Close()` zeroes and **unlocks** the in-memory copies of variables but does **not** remove variables previously written to the process environment; to remove them before closing, call `Delete` key by key first
- Unlocking happens before zeroing: both `SecureValue.Close` and `Release` unlock first and then zero the full capacity, so no memory pages remain locked

### Single-key read fast path

Single-key reads (`Lookup`/`GetSecure`) bypass the loader-level read lock via an atomic closed flag; the underlying sharded store still takes per-shard read/write locks (not entirely lock-free). When racing with `Close`, a read only ever sees "the value" or "the emptied state", never an intermediate state.

### Silent-skip semantics of Set

With `OverwriteExisting=false`, calling `Set` on an existing key **silently skips and returns nil** (no error). To notice the skip, look for the `skipped (no overwrite)` event in the audit log.

### Defense in depth for file loading (TOCTOU)

There is a theoretical swap window between the `Stat()` size check and the actual read; the library backs this up with three layers:

1. Parsers wrap the file stream in a hardened read path with an enforced size cap
2. Even if the file grows after the check, the read stops at `MaxFileSize` (at most the 100 MB hard cap) and returns `ErrFileTooLarge`, preventing memory exhaustion
3. Parsed content is then uniformly re-checked for size, format, and security, without relying on the original `Stat()` result

## Related Documentation

- [Package Functions](./functions) - package-level convenience functions
- [Config API](./config) - configuration options
- [SecureValue API](./secure-value) - secure value handling
- [Interfaces](./interfaces) - all interface definitions
