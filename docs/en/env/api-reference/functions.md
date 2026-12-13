---
sidebar_label: "Package Functions"
title: "Package Functions - CyberGo env | Global Functions Reference"
description: "CyberGo env package function API reference: Load, GetString, GetInt, GetBool, GetDuration, GetSlice, GetSecure, Lookup, Keys and ParseInto, all thread-safe."
sidebar_position: 2
---

# Package Functions

Package-level functions operate directly on the package-level default loader (the "default loader" below), so you never need to pass a Loader instance around. All of them are thread-safe.

:::info Initialization requirements
The default loader must be initialized explicitly with `Load()`, `Overload()`, or `LoadWithConfig()`. It is **not** created automatically on first use. Before initialization:

- `Get*` functions (`GetString`, `GetInt`, `GetBool`, etc.): return the default value you passed, or the type's zero value if none was given
- `Lookup`: returns `("", false)`
- `Keys`/`All`/`GetSecure` return `nil`, and `Len` returns `0`
- `Set`/`Delete`/`Validate`/`ParseInto`: return `ErrNotInitialized`
:::

## Loading Functions

### Load

```go
func Load(filenames ...string) error
```

Loads environment variable files and applies them to the process environment.

**Parameters:**
- `filenames` - list of file paths. When omitted, `.env` is loaded by default (following `DefaultConfig()`'s `Filenames`). Paths must be relative

**Returns:**
- `error` - load error; returns `ErrAlreadyInitialized` if the default loader is already initialized

**Behavior:**
- Builds a new Loader on top of `DefaultConfig()` and makes it the default loader
- Forces `AutoApply = true`, so the values are written to the process environment after loading (rationale in [LoadWithConfig forces AutoApply](#loadwithconfig-forces-autoapply))
- `OverwriteExisting` stays at its default `false`: the first file loaded wins; to let later files override earlier ones, use `Overload`
- Accepts multiple formats (.env, JSON, YAML)

:::warning A failed initialization can still leave process variables behind
`New()` writes variables to the process environment during construction (`AutoApply=true`). If installing the default loader then fails (for example a concurrent `Load` returns `ErrAlreadyInitialized`), the internal Loader is closed, but the process variables already written are **not** reverted. Read a failed `Load` as "the default loader is unchanged", not as "the process environment is unchanged".
:::

```go
// Load the .env file
if err := env.Load(".env"); err != nil {
    log.Fatal(err)
}

// Load specified files (in order; to let later files override earlier ones, use Overload or LoadWithConfig)
if err := env.Load(".env", ".env.local", "config.json"); err != nil {
    log.Fatal(err)
}

// JSON/YAML nested structures support dot-path access
// config.json: {"database": {"host": "localhost", "port": 5432}}
env.Load("config.json")
host := env.GetString("database.host") // "localhost"
port := env.GetInt("database.port")    // 5432
```

---

### LoadWithConfig

```go
func LoadWithConfig(cfg Config) error
```

Initializes the default loader with a custom configuration.

**Parameters:**
- `cfg` - custom configuration. **An all-zero `Config` is rejected**, it is not "equivalent to `DefaultConfig()`":
  - This function sets `AutoApply` to `true` first, so `IsZero()` no longer holds, and then `Validate` fails because limits such as `MaxFileSize` are zero
  - `env.LoadWithConfig(env.Config{})` returns `invalid configuration: validation error on field "MaxFileSize": must be positive`, and `errors.Is(err, ErrInvalidConfig)` is `true`

Always start from `DefaultConfig()` or a preset and modify from there; `New()`, `UnmarshalMapWithConfig`, and `UnmarshalStructWithConfig` (and the `UnmarshalMap`/`UnmarshalStruct` built on top of them) treat an all-zero `Config` as `DefaultConfig()`.

**Returns:**
- `error` - initialization error; returns `ErrAlreadyInitialized` if the default loader is already initialized

**Behavior:**
- Sets the default loader (used by `GetString`, `GetInt`, and the other package functions)
- **Forces** `AutoApply = true`, ignoring the setting in cfg (rationale and trade-offs in [LoadWithConfig forces AutoApply](#loadwithconfig-forces-autoapply))
- Returns an error wrapping `ErrInvalidConfig` when the configuration is invalid

**Difference from Load:**
- `Load()` - accepts only a list of file names; everything else comes from the defaults
- `LoadWithConfig()` - accepts a full Config, so every option can be set

```go
cfg := env.DefaultConfig()
cfg.Filenames = []string{".env.production"}
cfg.OverwriteExisting = true
if err := env.LoadWithConfig(cfg); err != nil {
    log.Fatal(err)
}
// Package functions are ready to use now
port := env.GetInt("PORT", 8080)
```

---

### Overload

```go
func Overload(filenames ...string) error
```

The "last file wins" variant of `Load`: it initializes the default loader with `OverwriteExisting = true`. When several files define the same key, **the last file loaded wins**; `AutoApply` is likewise forced to `true` (see [LoadWithConfig forces AutoApply](#loadwithconfig-forces-autoapply)). Loaded values also replace same-named variables that **already exist in the process environment** (the godotenv Overload convention).

**Security note:** `Load` never touches variables that already exist in the process, so deployment-injected variables (container secrets, CI variables) always take precedence over file values; `Overload` removes that protection. When in doubt, prefer `Load` and order the files by priority. Duplicate keys within a single file are still governed by `DuplicateKeyPolicy` (see [Config API](./config#duplicatekeypolicy-duplicate-keys-within-one-document)).

**Parameters:**
- `filenames` - list of file paths; `.env` is loaded when omitted

**Returns:**
- `error` - load error; returns `ErrAlreadyInitialized` if the default loader is already initialized

```go
// Values from config.yaml override same-named keys from config.json
if err := env.Overload("config.json", "config.yaml"); err != nil {
    log.Fatal(err)
}
key := env.GetString("database.host", "")
```

---

## Key Resolution

All getters share the same key resolution rules: exact match, upper-case conversion, and dot paths.

### Resolution rules

**1. Exact match (highest priority)**
```go
// .env: APP_NAME=myapp
nameExact := env.GetString("APP_NAME")  // "myapp"
```

**2. Upper-case conversion**
```go
// If the exact match fails, the upper-case version is tried automatically
nameUpper := env.GetString("app_name")  // looks up app_name -> APP_NAME
```

**3. Dot-path resolution (nested keys)**
```go
// JSON: {"app": {"name": "myapp"}}
// stored as: APP_NAME=myapp

// All three forms below reach the same value
nameFlat := env.GetString("APP_NAME")  // flattened key (recommended)
nameDot := env.GetString("app.name")   // dot path (converted automatically)
nameUpperDot := env.GetString("APP.NAME") // upper-case dot path
```

### Path conversion table

| Input key | Stored key |
|-----------|------------|
| `"database.host"` | `"DATABASE_HOST"` |
| `"db.port"` | `"DB_PORT"` |
| `"servers.0.host"` | `"SERVERS_0_HOST"` |
| `"app.config.name"` | `"APP_CONFIG_NAME"` |

### Index access

Array elements can be accessed by index. When the index key misses, the getter falls back to the corresponding element of a comma-separated value:

```go
// JSON: {"servers": [{"host": "a.com"}, {"host": "b.com"}]}
// stored as: SERVERS_0_HOST=a.com, SERVERS_1_HOST=b.com

host0 := env.GetString("servers.0.host")  // "a.com"
host1 := env.GetString("servers.1.host")  // "b.com"

// The index key does not exist, but the base value is comma-separated
// HOSTS=localhost,example.com
firstHost := env.GetString("hosts.0")  // "localhost"
```

---

## Getter Functions

### GetString

```go
func GetString(key string, defaultValue ...string) string
```

Reads a string from the default loader. The returned value is not trimmed: `.env` values had their surrounding whitespace removed at parse time, while JSON/YAML values keep it. If the default loader is not initialized, the default value is returned, or `""` when none was provided.

```go
host := env.GetString("HOST", "localhost")
appName := env.GetString("app.name")  // dot-path access to a nested key
```

The instance method behaves the same way (including the trade-off for "key exists but is the empty string"); see [Loader · GetString](./loader#getstring).

---

### GetInt

```go
func GetInt(key string, defaultValue ...int64) int64
```

Reads an integer from the default loader. If the value cannot be parsed as an integer, an audit event is recorded and the default value is returned, or 0 when no default was provided; the same applies when the default loader is not initialized.

```go
port := env.GetInt("PORT", 8080)
maxConn := env.GetInt("database.max_connections", 10)
```

The instance method behaves the same way; see [Loader · GetInt](./loader#getint).

---

### GetBool

```go
func GetBool(key string, defaultValue ...bool) bool
```

Reads a boolean from the default loader. Comparison is case-insensitive (ASCII only).

| True values | False values |
|-------------|--------------|
| `true`, `1`, `yes`, `on`, `enabled` | `false`, `0`, `no`, `off`, `disabled` |

- **Key exists and the value is the empty string**: parsed as `false`, it does **not** fall back to the default value
- **Any other invalid value**: an audit event is recorded and the default value is returned
- **Default loader not initialized**: returns the default value (`false` when none was provided)

```go
debug := env.GetBool("DEBUG", false)
cacheEnabled := env.GetBool("cache.enabled", true)
```

The instance method behaves the same way; see [Loader · GetBool](./loader#getbool).

---

### GetUint64

```go
func GetUint64(key string, defaultValue ...uint64) uint64
```

Reads an unsigned integer from the default loader. Negative numbers or invalid formats record an audit event and return the default value, or 0 when no default was provided; the same applies when the default loader is not initialized.

```go
port := env.GetUint64("PORT", 8080)
maxSize := env.GetUint64("MAX_SIZE", 1024)
```

The instance method behaves the same way; see [Loader · GetUint64](./loader#getuint64).

---

### GetFloat64

```go
func GetFloat64(key string, defaultValue ...float64) float64
```

Reads a float from the default loader. Invalid formats record an audit event and return the default value, or 0 when no default was provided; the same applies when the default loader is not initialized.

```go
rate := env.GetFloat64("RATE", 0.5)
threshold := env.GetFloat64("THRESHOLD")
```

The instance method behaves the same way; see [Loader · GetFloat64](./loader#getfloat64).

---

### GetDuration

```go
func GetDuration(key string, defaultValue ...time.Duration) time.Duration
```

Reads a duration from the default loader. The value must match Go `time.ParseDuration` syntax, otherwise an audit event is recorded and the default value is returned, or 0 when no default was provided; the same applies when the default loader is not initialized.

| Example | Meaning |
|---------|---------|
| `300ms` | milliseconds |
| `1.5s` | seconds |
| `2m30s` | minutes + seconds |
| `1h30m` | hours + minutes |

```go
timeout := env.GetDuration("TIMEOUT", 30*time.Second)
interval := env.GetDuration("INTERVAL", 5*time.Minute)
```

The instance method behaves the same way; see [Loader · GetDuration](./loader#getduration).

---

### GetSecure

```go
func GetSecure(key string) *SecureValue
```

Reads a secret from the default loader. Every call returns a fresh defensive copy. Returns nil when the key does not exist, the default loader is not initialized, or the stored value has been closed.

```go
secret := env.GetSecure("API_KEY")
if secret != nil {
    defer secret.Release()

    value := secret.Reveal()   // plaintext (call only when needed)
    masked := secret.Masked()  // for logs: [SECURE:32 bytes]
}
```

:::warning
You must call `Release()` or `Close()` after use; `defer` is recommended.
:::

The instance method behaves the same way (including key resolution and the `nil` cases); see [Loader · GetSecure](./loader#getsecure). For the full API see [SecureValue API](./secure-value).

---

### GetSlice[T]

```go
func GetSlice[T sliceElement](key string, defaultValue ...[]T) []T
```

Generic function that reads a slice from the default loader.

**Supported types:** `string`, `int`, `int64`, `uint`, `uint64`, `bool`, `float64`, `time.Duration`

**Note:** This is a generic function, not a method on Loader. To read a slice from a specific Loader instance, use `GetSliceFrom[T]`.

**Resolution order:**
1. Index keys `KEY_0`, `KEY_1`, `KEY_2`, ... are looked up first
2. If no index keys exist, the value of `KEY` is parsed as a comma-separated list
3. Dot-path resolution is supported

The two sources have different failure semantics (index keys skip individual elements, comma-separated values fall back as a whole); see [Two failure semantics of GetSliceFrom](#two-failure-semantics-of-getslicefrom) below.

**Parameters:**
- `key` - key name
- `defaultValue` - optional default value

**Returns:**
- `[]T` - the slice; nil when nothing matched and no default was given

```go
// Index key format (recommended)
// HOSTS_0=localhost
// HOSTS_1=example.com
hosts := env.GetSlice[string]("HOSTS")  // ["localhost", "example.com"]

// Comma-separated format
// PORTS=80,443,8080
ports := env.GetSlice[int64]("PORTS", []int64{80})  // [80, 443, 8080]

// Float slices
rates := env.GetSlice[float64]("RATES", []float64{0.1, 0.2})

// Bool slices
flags := env.GetSlice[bool]("FLAGS")

// Duration slices
timeouts := env.GetSlice[time.Duration]("TIMEOUTS")

// Unsigned integer slices
portsUint := env.GetSlice[uint]("PORTS")
port64s := env.GetSlice[uint64]("PORTS")

// int type
portInts := env.GetSlice[int]("PORTS")

// Returns nil without a default value
value := env.GetSlice[string]("NON_EXISTENT")  // nil
```

---

### GetSliceFrom[T]

```go
func GetSliceFrom[T sliceElement](loader *Loader, key string, defaultValue ...[]T) []T
```

Reads a slice from a specific Loader instance (a standalone generic function, not a Loader method — Go does not support generic methods). Element sources and failure semantics match `GetSlice[T]` (index keys first, comma-separated fallback); see [Two failure semantics of GetSliceFrom](#two-failure-semantics-of-getslicefrom) below.

**Parameters:**
- `loader` - Loader instance pointer; returns the default value when nil or closed
- `key` - key name
- `defaultValue` - optional default value

**Returns:**
- `[]T` - the slice; nil when nothing matched and no default was given

**Supported types:** `string`, `int`, `int64`, `uint`, `uint64`, `bool`, `float64`, `time.Duration`

```go
loader, _ := env.New(cfg)
defer loader.Close()

// Read slices from the loader instance
hosts := env.GetSliceFrom[string](loader, "HOSTS")
ports := env.GetSliceFrom[int64](loader, "PORTS", []int64{80})

// int, uint, and uint64 are supported too
portsInt := env.GetSliceFrom[int](loader, "PORTS")
portsUint := env.GetSliceFrom[uint](loader, "PORTS")
portsUint64 := env.GetSliceFrom[uint64](loader, "PORTS")
```

---

## Query Functions

### Lookup

```go
func Lookup(key string) (string, bool)
```

Checks whether a key exists in the default loader and returns its value, with dot-path resolution support; index access likewise falls back to comma-separated values. The returned value is not trimmed: `.env` values had their surrounding whitespace removed at parse time, while JSON/YAML values keep it.

Returns `("", false)` when the default loader is not initialized or has been closed.

```go
value, exists := env.Lookup("API_KEY")
if !exists {
    // key does not exist
}
```

The instance method behaves the same way; see [Loader · Lookup](./loader#lookup).

---

### Keys

```go
func Keys() []string
```

Returns all key names from the default loader. Like `Loader.Keys`, the result is an **approximate snapshot** (shards are walked one by one; cross-shard consistency is not guaranteed); returns `nil` when the default loader is not initialized or has been closed.

```go
keys := env.Keys()
for _, key := range keys {
    fmt.Println(key)
}
```

The instance method behaves the same way; see [Loader · Keys](./loader#keys).

---

### All

```go
func All() map[string]string
```

Returns all key/value pairs from the default loader, also as an approximate snapshot. Values are copied into plain strings and are no longer protected by `SecureValue` (SEC-010); if your configuration contains secrets, do not log or store this snapshot long-term. Returns `nil` when the default loader is not initialized or has been closed.

```go
all := env.All()
for key, value := range all {
    fmt.Printf("%s=%s\n", key, value)
}
```

The instance method behaves the same way; see [Loader · All](./loader#all).

---

### Len

```go
func Len() int
```

Returns the variable count from the default loader. Based on an atomic counter (O(1)); the count can lag slightly while concurrent writes are in flight. Returns `0` when the default loader is not initialized or has been closed.

```go
count := env.Len()
fmt.Printf("Loaded %d environment variables\n", count)
```

The instance method behaves the same way; see [Loader · Len](./loader#len).

---

## Setting and Deleting

### Set

```go
func Set(key, value string) error
```

Sets an environment variable on the default loader, equivalent to `Loader.Set`. The skip/write rules (`OverwriteExisting`, `AutoApply`) match the instance method; the only package-level difference is that `ErrNotInitialized` is returned when the default loader is not initialized.

**Error types:**
- `*ValidationError` - invalid key format (Field="key")
- `*SecurityError` - key is forbidden (match with `errors.Is(err, env.ErrSecurityViolation)`)
- `ErrInvalidValue` - invalid value content: contains a null byte or control character (always checked by the built-in validator); a value exceeding `MaxValueLength` returns a `*ValidationError` instead (`Rule` of `max_length`), which does **not** match `ErrInvalidValue`
- `ErrClosed` - loader is closed
- `ErrAuditFailed` - an audit event was lost under fail-closed auditing
- `ErrNotInitialized` - default loader not initialized

```go
if err := env.Set("CUSTOM_KEY", "value"); err != nil {
    // Branch on the error types above: forbidden keys are *SecurityError, bad key formats are *ValidationError
}
```

The instance method behaves the same way (including key rules and `Setenv` failure behavior); see [Loader · Set](./loader#set).

---

### Delete

```go
func Delete(key string) error
```

Deletes an environment variable from the default loader, equivalent to `Loader.Delete`: the value is removed from memory and zeroed; if the key was written to the process environment by the default loader, it is unset there too. Returns `ErrNotInitialized` when the default loader is not initialized.

```go
if err := env.Delete("TEMP_KEY"); err != nil {
    panic(err)
}
```

The instance method behaves the same way (including the state left behind when unset fails); see [Loader · Delete](./loader#delete).

---

## Validation and Mapping

### Validate

```go
func Validate() error
```

Checks that required keys exist, delegating to the default loader (equivalent to `Loader.Validate`). `RequiredKeys` must be set on the default loader's Config through `LoadWithConfig`; returns `ErrNotInitialized` when the default loader is not initialized.

```go
// RequiredKeys are configured onto the default loader via LoadWithConfig
cfg := env.ProductionConfig()
cfg.RequiredKeys = []string{"DB_HOST", "API_KEY"}
// During construction (New), each file's parse end already checks required keys,
// so a missing key fails LoadWithConfig outright. The example clears Filenames
// and provides the keys with Set instead
cfg.Filenames = nil

if err := env.LoadWithConfig(cfg); err != nil {
    log.Fatal(err)
}

// In a real project these keys come from a configuration file
if err := env.Set("DB_HOST", "localhost"); err != nil {
    log.Fatal(err)
}
if err := env.Set("API_KEY", "example-key"); err != nil {
    log.Fatal(err)
}

if err := env.Validate(); err != nil {
    // required keys missing; errors.Is(err, env.ErrMissingRequired) is true
}
```

The instance method behaves the same way (including the `*ValidationError` `Rule`/`Field`); see [Loader · Validate](./loader#validate).

---

### ParseInto

```go
func ParseInto(v any) error
```

Maps the environment variables in the default loader onto a struct, equivalent to `Loader.ParseInto`. `v` must be a pointer to a struct, otherwise a `*ValidationError` is returned (Field of `value`); field-level conversion failures are aggregated into a single `*TypeError` (partial fill: the remaining fields are still assigned; see [UnmarshalInto](#unmarshalinto) for details); circular references or nesting beyond 100 levels return a `*MarshalError`; `ErrNotInitialized` is returned when the default loader is not initialized.

```go
type Config struct {
    Host string `env:"HOST" envDefault:"localhost"`
    Port int64  `env:"PORT" envDefault:"8080"`
}

var cfg Config
if err := env.ParseInto(&cfg); err != nil {
    panic(err)
}
```

**Struct tags:**
| Tag | Description |
|-----|-------------|
| `env:"KEY"` | Map to the given key |
| `env:"-"` | Ignore this field |
| `envDefault:"value"` | Default value |

Slice fields are split on commas `,` by default (whitespace around the separator is trimmed); there is no custom-separator tag.

The instance method behaves the same way; see [Loader · ParseInto](./loader#parseinto); for the full guide see [Struct Mapping](../guides/struct-mapping).

---

## Utility Functions

### ResetDefaultLoader

```go
func ResetDefaultLoader() error
```

Resets the default loader. Intended mainly for tests.

**Returns:**
- `error` - the error from closing the previous loader, if any. Returns nil when there was no loader or closing succeeded

**Behavior:**
- Takes the lock, atomically sets the default loader to nil with `defaultLoader.Swap(nil)`, then releases the lock
- Closes the old loader **outside** the lock, so cleanup never runs while the lock is held; otherwise `Close()` could deadlock if it triggered code that needs the default loader
- After the reset, a new default loader can be created with `Load()`, `Overload()`, or `LoadWithConfig()`

```go
func TestMain(m *testing.M) {
    if err := env.ResetDefaultLoader(); err != nil {
        log.Printf("warning: failed to reset loader: %v", err)
    }
    os.Exit(m.Run())
}

func TestSomething(t *testing.T) {
    if err := env.ResetDefaultLoader(); err != nil {
        t.Logf("warning: %v", err)
    }
    defer env.ResetDefaultLoader()
    // ... test code
}
```

:::warning
The function is concurrency-safe, but call it only during tests or startup; resetting at runtime lands in-flight calls on the old loader that is about to be closed (they get `ErrClosed`), while new calls return `ErrNotInitialized`.
:::

---

### ClearInternCache

```go
func ClearInternCache()
```

Releases the memory held by the `.env` key-interning cache.

While parsing `.env` content, key strings are interned into a **process-wide bounded cache** to avoid repeated allocations. The cache has a fixed cap and never grows without bound, but long-running applications that parse in bursts can call this function between batches to drop interned keys early.

```go
env.ClearInternCache() // call between batches
```

**Key points:**
- Concurrency-safe; like other process-wide switches, it is **not** part of `Config` and affects all loaders
- Only the cache itself is released; **already-loaded values are unaffected**, and reads through `GetString` and friends keep working
- Parsing `.env` again repopulates the cache, so there is no need to call this after every parse

---

## Serialization Functions

### Marshal

```go
func Marshal(data any, format ...FileFormat) (string, error)
```

Serializes data into a string of the given format. The input can be a `map[string]string` or a struct. Output keys are always sorted lexicographically.

**Interface integration:** if the input type implements the `Marshaler` interface, its `MarshalEnv()` method is called first to perform the serialization.

**Parameters:**
- `data` - data to serialize (map or struct)
- `format` - optional format, defaults to `FormatEnv`

**Returns:**
- `string` - the serialized string (keys sorted)
- `error` - serialization error, with these concrete types:
  - `data` is `nil` → `*ValidationError` (`Field` of `data`, not a `*MarshalError`)
  - `data` is neither a `map[string]string` nor a struct/pointer to struct → `*MarshalError`
  - nesting exceeds 100 levels or a circular reference exists → `*MarshalError` (message contains `maximum struct nesting depth (100) exceeded`)

Use `env.IsMarshalError(err)` to distinguish the last two.

**Supported formats:**
- `FormatEnv` (default) - .env format
- `FormatJSON` - JSON format
- `FormatYAML` - YAML format

`.env` output quotes and escapes values that need protection, so a `Marshal` → `Load` round trip returns the original value:

- Values containing `$` are quoted and `$` is escaped as `\$` (SEC-009). Otherwise a reload would expand them as variable references
- Values containing spaces, `#`, `'`, newlines, tabs, `"`, or backslashes are quoted as needed
- Values of `null` or `~` are quoted, otherwise a reload with `AllowYamlSyntax=true` would collapse them to the empty string
- Empty values are written as `""`

> For JSON/YAML output details — type inference, rebuilding nesting from underscore keys, quoting scalars to preserve round trips — see [Serialization · Output shapes](../guides/serialization).

```go
// map to .env format
mapData := map[string]string{"HOST": "localhost", "PORT": "8080"}
envStr, _ := env.Marshal(mapData)
// HOST=localhost
// PORT=8080

// map to JSON format (numeric strings are emitted as numbers, keys sorted)
jsonStr, _ := env.Marshal(mapData, env.FormatJSON)
// {
//   "HOST": "localhost",
//   "PORT": 8080
// }

// struct to .env format
type Config struct {
    Host string `env:"HOST"`
    Port string `env:"PORT"`
}
envStr, _ := env.Marshal(Config{Host: "localhost", Port: "8080"})
```

---

### UnmarshalMap

```go
func UnmarshalMap(data string, format ...FileFormat) (map[string]string, error)
```

Parses a formatted string into a map. With `FormatAuto` the format is detected from the content: empty content or a first non-blank line that does not look like JSON/YAML is treated as `.env`.

**Parameters:**
- `data` - formatted string
- `format` - optional format, defaults to `FormatEnv`; pass `FormatAuto` for detection

**Returns:**
- `map[string]string` - parsed key/value pairs
- `error` - parse error

```go
// .env format
m, _ := env.UnmarshalMap("HOST=localhost\nPORT=8080")

// JSON format (nested structures are flattened)
m, _ := env.UnmarshalMap(`{"database": {"host": "localhost"}}`, env.FormatJSON)
// m["DATABASE_HOST"] = "localhost"

// Auto-detect the format
m, _ := env.UnmarshalMap(jsonString, env.FormatAuto)
```

---

### UnmarshalMapWithConfig

```go
func UnmarshalMapWithConfig(cfg Config, data string, format ...FileFormat) (map[string]string, error)
```

`UnmarshalMap` with full `Config` semantics. All of the following config sections take effect:

- `LimitsConfig`: file size, line/key/value lengths, variable count
- `ParsingConfig`: duplicate-key policy; variable expansion applies only to `.env` input, JSON/YAML values are never expanded
- `JSONConfig`/`YAMLConfig`: format options
- `ValidationConfig`: key/value rules and `RequiredKeys` (required keys are checked at the end of parsing)
- `ComponentConfig`: custom validators/expanders/auditors; `Prefix` filters keys by the same rule as file loading (the prefix is upper-cased and compared case-insensitively)

`FileConfig` (`Filenames`/`FailOnMissingFile`/`OverwriteExisting`/`AutoApply`) has no one-shot counterpart and is ignored.

`cfg` follows the zero-value convention: an all-zero `Config` is treated as `DefaultConfig()` (`New()` and `UnmarshalStructWithConfig`, and the `UnmarshalMap`/`UnmarshalStruct` built on top of them, do the same; `LoadWithConfig` rejects an all-zero value — see [LoadWithConfig](#loadwithconfig) above); partial settings are rejected with `ErrInvalidConfig`, so always start from `DefaultConfig()`.

`UnmarshalMap` is the config-free shortcut and internally runs this function's `DefaultConfig` pipeline (SEC-002: forbidden-key policy and key validation are applied uniformly across formats).

**Parameters:**
- `cfg` - full configuration (start from `DefaultConfig()` or a preset)
- `data` - formatted string
- `format` - optional format, defaults to `FormatEnv`; `FormatAuto` detects from the data

**Returns:**
- `map[string]string` - parsed key/value pairs
- `error` - parse error

```go
cfg := env.DefaultConfig()
cfg.DuplicateKeyPolicy = env.DuplicateKeyError
m, err := env.UnmarshalMapWithConfig(cfg, yamlData, env.FormatYAML)
```

---

### UnmarshalStruct

```go
func UnmarshalStruct(data string, v any, format ...FileFormat) error
```

Parses a formatted string into a map, then fills it into a struct. Internally runs `UnmarshalMap`'s `DefaultConfig` pipeline.

**Parameters:**
- `data` - formatted string
- `v` - pointer to a struct
- `format` - optional format, defaults to `FormatEnv`; `FormatAuto` detects from the data

**Returns:**
- `error` - parse or fill error

```go
type Config struct {
    Host string `env:"SERVER_HOST"`
    Port int    `env:"SERVER_PORT"`
}

var cfg Config
err := env.UnmarshalStruct("SERVER_HOST=localhost\nSERVER_PORT=8080", &cfg)
// cfg.Host = "localhost", cfg.Port = 8080

// Parse from JSON
err = env.UnmarshalStruct(`{"server": {"host": "localhost"}}`, &cfg, env.FormatJSON)
```

---

### UnmarshalStructWithConfig

```go
func UnmarshalStructWithConfig(cfg Config, data string, v any, format ...FileFormat) error
```

The config-driven version of `UnmarshalStruct`. The string is first parsed into a map under all of cfg's parsing rules (limits, duplicate-key policy, expansion, validation, custom components — same as [UnmarshalMapWithConfig](#unmarshalmapwithconfig)), then filled into the struct.

**Parameters:**
- `cfg` - full configuration
- `data` - formatted string
- `v` - pointer to a struct
- `format` - optional format, defaults to `FormatEnv`; `FormatAuto` detects from the data

**Returns:**
- `error` - parse or fill error

```go
cfg := env.DefaultConfig()
cfg.DuplicateKeyPolicy = env.DuplicateKeyError
var out Config
if err := env.UnmarshalStructWithConfig(cfg, yamlData, &out, env.FormatYAML); err != nil {
    log.Fatal(err)
}
```

---

### UnmarshalInto

```go
func UnmarshalInto(data map[string]string, v any) error
```

Fills a struct from a map. Supports the `env` and `envDefault` tags. Returns a `*ValidationError` (Field of `value`) when `v` is nil or not a pointer to a struct.

**Interface integration:** if the target type implements the `Unmarshaler` interface, its `UnmarshalEnv(data)` method is called first.

**Parameters:**
- `data` - key/value mapping
- `v` - pointer to a struct

**Returns:**
- `error` - fill error
  - `*ValidationError` - `v` is nil or not a non-nil pointer to a struct (`Field` of `value`)
  - `*TypeError` - **field-level conversion failures** (e.g. the value at the tagged key cannot be parsed into the field type) are aggregated into it and returned together: every field is still processed and filled (partial-fill semantics, mirroring yaml.v3), and all failures are reported together instead of aborting at the first one. Each field error can be extracted one by one with `errors.Is`/`errors.As` via `TypeError.Unwrap`; use `IsTypeError` to detect it (see below)
  - `*MarshalError` - returned for **circular references or nesting beyond 100 levels** (message contains `maximum struct nesting depth (100) exceeded`), so self-referential types like `type Node struct { Next *Node }` never recurse to a stack overflow; over-limit failures inside a subtree usually surface wrapped in a `*TypeError` that contains a `*MarshalError` (`errors.As` sees through it), while a bare `*MarshalError` appears only for a top-level direct failure — see [IsTypeError](#istypeerror) for the division of labor

Slice fields are split on commas: string slices keep empty elements (`"a,,b"` yields 3 elements), while empty elements in numeric and bool slices count as field-level conversion errors and are likewise aggregated into the `*TypeError` (`errors.As` reaches the individual field errors).

```go
type Config struct {
    Host string `env:"HOST" envDefault:"localhost"`
    Port int    `env:"PORT" envDefault:"8080"`
}

data := map[string]string{"HOST": "example.com"}
var cfg Config
err := env.UnmarshalInto(data, &cfg)
// cfg.Host = "example.com", cfg.Port = 8080 (from envDefault)
```

---

### MarshalStruct

```go
func MarshalStruct(v any) (map[string]string, error)
```

Converts a struct into a `map[string]string`. Supports the `env` tag for key names; untagged fields use the upper-cased field name as the key. Nested structs are flattened into underscore-joined keys, and fields tagged `env:"-"` are skipped.

**Interface integration:** if the input type implements the `Marshaler` interface, its `MarshalEnv()` method is called first and its result is then parsed into a map.

**Parameters:**
- `v` - struct or pointer to a struct

**Returns:**
- `map[string]string` - key/value mapping; when `v` is `nil` or a nil struct pointer, a nil map and a `nil` error are returned, which is not a failure
- `error` - conversion error; when any error occurs **no map is returned** (all-or-nothing, unlike the partial-fill semantics of the fill direction)
  - `*TypeError` - aggregated field-level conversion failures (no map on error)
  - `*MarshalError` - `v` is not a struct or a pointer to a struct
  - `*MarshalError` - nesting exceeds 100 levels or a circular reference exists (message contains `maximum struct nesting depth (100) exceeded`; over-limit failures inside a subtree usually surface wrapped in a `*TypeError` that contains a `*MarshalError`, which `errors.As` sees through — see [IsTypeError](#istypeerror) for the division of labor)

```go
type Config struct {
    Host string `env:"SERVER_HOST"`
    Port int    `env:"SERVER_PORT"`
}

cfg := Config{Host: "localhost", Port: 8080}
m, _ := env.MarshalStruct(cfg)
// m["SERVER_HOST"] = "localhost"
// m["SERVER_PORT"] = "8080"
```

---

### IsMarshalError

```go
func IsMarshalError(err error) bool
```

Checks whether the error chain contains a `*MarshalError` (uses `errors.As` internally).

**Parameters:**
- `err` - error to check; nil returns false

**Returns:**
- `bool` - whether the error is a `MarshalError`

```go
_, err := env.Marshal(make(chan int)) // chan is neither a map nor a struct
if env.IsMarshalError(err) {
    // handle the marshal error
}
```

Note that `Marshal(nil)` returns a `*ValidationError` (Field of `data`), for which `IsMarshalError` is `false`.

---

### IsTypeError

```go
func IsTypeError(err error) bool
```

Checks whether the error chain contains a `*TypeError` — the error type in which struct mapping (`UnmarshalInto`/`ParseInto`/`MarshalStruct`) aggregates per-field failures (uses `errors.As` internally).

**Parameters:**
- `err` - error to check; nil returns false

**Returns:**
- `bool` - whether the error is a `TypeError`

```go
type Config struct {
    Port    int `env:"PORT"`
    Timeout int `env:"TIMEOUT"`
}

var cfg Config
err := env.UnmarshalInto(map[string]string{"PORT": "abc", "TIMEOUT": "xyz"}, &cfg)
if env.IsTypeError(err) {
    // The conversion failures of both PORT and TIMEOUT are aggregated into one *TypeError;
    // errors.As can extract the individual field errors
}
```

Division of labor with `IsMarshalError`: a `*TypeError` is the **aggregate** of field-level failures (partial fill on the fill side); a `*MarshalError` is a **fatal** failure where the mapping cannot continue (circular reference, depth exceeded). The field errors surfaced through `TypeError.Unwrap` may themselves be `*MarshalError`, in which case both checks are true — check the aggregate with `IsTypeError` first.

---

## Complete Example

```go
package main

import (
	"fmt"
	"log"
	"time"

	"github.com/cybergodev/env"
)

type AppConfig struct {
	Host    string        `env:"APP_HOST" envDefault:"0.0.0.0"`
	Port    int64         `env:"APP_PORT" envDefault:"8080"`
	Debug   bool          `env:"DEBUG" envDefault:"false"`
	Timeout time.Duration `env:"TIMEOUT" envDefault:"30s"`
	Hosts   []string      `env:"HOSTS"`
}

func main() {
	// Load the config file
	if err := env.Load(".env"); err != nil {
		log.Printf("Warning: %v", err)
	}

	// Read individual values
	host := env.GetString("APP_HOST", "localhost")
	port := env.GetInt("APP_PORT", 8080)
	debug := env.GetBool("DEBUG", false)
	timeout := env.GetDuration("TIMEOUT", 30*time.Second)

	fmt.Printf("Server: %s:%d\n", host, port)
	fmt.Printf("Debug: %v, Timeout: %v\n", debug, timeout)

	// Sensitive data
	secret := env.GetSecure("API_KEY")
	if secret != nil {
		defer secret.Release()
		fmt.Printf("API Key length: %d\n", secret.Length())
	}

	// Struct mapping
	var cfg AppConfig
	if err := env.ParseInto(&cfg); err != nil {
		log.Fatal(err)
	}
	fmt.Printf("Config: %+v\n", cfg)

	// All variables
	fmt.Printf("Loaded %d variables\n", env.Len())
}
```

## Typed Access Supplement

### Parse failures and default values

The `Get*` functions return the default value (or the type's zero value when none was given) when the **key does not exist** or the **value fails to parse**; they never panic and never return an error. A parse failure is recorded in the audit log as `parse failed`, which helps track down dirty configuration.

One exception: when the **key exists but the value is the empty string**, `GetBool` returns `false` instead of the default — the empty string is a valid explicit value that parses to `false`. `GetInt`, `GetUint64`, `GetFloat64`, and `GetDuration` have no such exception: an empty value fails to parse and falls back to the default as usual.

```go
// DEBUG= means explicitly set to the empty string
debug := env.GetBool("DEBUG", true) // false, not true
port := env.GetInt("PORT", 8080)    // PORT= falls back to 8080
```

### Two failure semantics of GetSliceFrom

In instance mode `GetSliceFrom[T](loader, key)` collects elements from index keys (`KEY_0`, `KEY_1`, ...), falling back to a comma-separated value when they miss. The two sources have different failure semantics:

| Source | When element parsing fails |
|--------|----------------------------|
| Index keys (`KEY_0`, ...) | The failing element is **skipped after an audit event**; the remaining elements are kept. If every element fails, it counts as a miss and the fallback proceeds |
| Comma-separated fallback | The **whole list fails**; the default value (or nil) is returned |

The difference: an invalid element in the index keys affects only itself, while a single invalid element anywhere in a comma-separated value rolls back the entire list.

```go
package main

import (
	"fmt"

	"github.com/cybergodev/env"
)

func main() {
	cfg := env.DefaultConfig()
	cfg.Filenames = nil // read no files; demo data is written with Set only

	loader, err := env.New(cfg)
	if err != nil {
		panic(err)
	}
	defer loader.Close()

	// Scenario 1: index keys, PORTS_1 is an invalid element
	if err := loader.Set("PORTS_0", "80"); err != nil {
		panic(err)
	}
	if err := loader.Set("PORTS_1", "abc"); err != nil {
		panic(err)
	}
	fmt.Println(env.GetSliceFrom[int64](loader, "PORTS")) // Output: [80]

	// Scenario 2: comma-separated, the invalid abc fails the whole list and the default is returned
	if err := loader.Set("LIMITS", "80,abc"); err != nil {
		panic(err)
	}
	fmt.Println(env.GetSliceFrom[int64](loader, "LIMITS", []int64{443})) // Output: [443]
}
```

The two scenarios use different key names because index keys take priority over comma-separated values: as soon as the index keys produce any element, the comma fallback is not consulted; only when the index keys are all missing or all fail to parse is the comma-separated value read.

The slice length cap of 10000 is a defensive limit; exceeding it is recorded in the audit log.

### LoadWithConfig forces AutoApply

`Load()`, `Overload()`, and `LoadWithConfig()` all **force** `AutoApply=true`, ignoring the passed configuration. The reason: the package-level convenience functions (`GetString`, `GetInt`, etc.) read only the loader's memory, while external readers such as `os.Getenv` depend on the variables having entered the process environment — forcing the apply lets a single initialization satisfy both.

Two consequences follow: `LoadWithConfig` therefore rejects an all-zero `Config` (see above); and when you need precise control over when values are applied, the only option is instance mode with `New()`, calling `Apply()` yourself.

## Related Documentation

- [Loader API](./loader) - Loader instance methods
- [Config API](./config) - Configuration options
- [SecureValue API](./secure-value) - Secure value handling
- [Struct Mapping](../guides/struct-mapping) - Struct mapping guide
