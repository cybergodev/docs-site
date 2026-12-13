---
sidebar_label: "Config"
title: "Config API - CyberGo env | Configuration Reference"
description: "Config API reference for CyberGo env: file loading options, size limits, key validation, JSON/YAML options, variable expansion, audit config, and presets."
sidebar_position: 4
---

# Config API

Complete reference for the configuration options of the `Config` struct.

## Struct Definition

Config organizes options in nested structs while staying backward compatible through Go's field promotion:

```go
type Config struct {
    FileConfig       // file loading behavior
    ValidationConfig // key and value validation
    LimitsConfig     // size and count limits
    JSONConfig       // JSON parsing options
    YAMLConfig       // YAML parsing options
    ParsingConfig    // general parsing behavior
    ComponentConfig  // custom components and advanced options
}
```

**Two ways to access:**

```go
// Old style (via field promotion, still works)
cfg.Filenames = []string{".env"}
cfg.MaxFileSize = 1024

// New style (recommended, clearer)
cfg.FileConfig.Filenames = []string{".env"}
cfg.LimitsConfig.MaxFileSize = 1024
```

### Nested Structs

```go
// FileConfig controls file loading behavior
type FileConfig struct {
    Filenames         []string // list of files to load
    FailOnMissingFile bool     // error out when a file is missing
    OverwriteExisting bool     // whether to overwrite existing environment variables
    AutoApply         bool     // whether to apply to os.Environ automatically
}

// ValidationConfig controls key and value validation
type ValidationConfig struct {
    RequiredKeys   []string       // list of required key names
    AllowedKeys    []string       // key-name allowlist
    ForbiddenKeys  []string       // additional forbidden keys
    KeyPattern     *regexp.Regexp // key-name match pattern
    ValidateValues bool           // whether to validate value safety
    ValidateUTF8   bool           // whether to validate values as valid UTF-8
}

// LimitsConfig controls size and count limits
type LimitsConfig struct {
    MaxFileSize       int64 // max bytes per file
    MaxVariables      int   // max variables per file
    MaxLineLength     int   // max length of a single line
    MaxKeyLength      int   // max key-name length
    MaxValueLength    int   // max value length
    MaxExpansionDepth int   // max variable expansion depth
}

// JSONConfig controls JSON parsing behavior
type JSONConfig struct {
    JSONNullAsEmpty    bool // null becomes the empty string
    JSONNumberAsString bool // numbers rendered as canonical decimal strings
    JSONBoolAsString   bool // kept for symmetry only; no effect on JSON output (Deprecated)
    JSONMaxDepth       int  // max nesting depth
}

// YAMLConfig controls YAML parsing behavior
type YAMLConfig struct {
    YAMLNullAsEmpty    bool // null/~ become the empty string
    YAMLNumberAsString bool // number-like scalars normalized (007 becomes 7)
    YAMLBoolAsString   bool // bools normalized to canonical lower case
    YAMLMaxDepth       int  // max nesting depth
}

// ParsingConfig controls general parsing behavior
type ParsingConfig struct {
    AllowExportPrefix bool            // allow export KEY=value syntax
    AllowYamlSyntax   bool            // allow KEY: value colon separators and YAML-style values
    ExpandVariables   bool            // whether ${VAR} references are expanded
    ExpansionScope    ExpansionScope  // scope ${VAR} references may resolve against
    DuplicateKeyPolicy DuplicateKeyPolicy // duplicate-key policy within a single document
}

// ComponentConfig custom components and advanced options
type ComponentConfig struct {
    CustomValidator Validator        // custom key/value validator
    CustomExpander  VariableExpander // custom variable expander
    CustomAuditor   AuditLogger      // custom audit logger
    FileSystem      FileSystem       // custom file system (for tests)
    AuditHandler    AuditHandler     // custom audit handler
    AuditEnabled    bool             // enable audit logging
    AuditFailClosed  bool             // fail the operation when audit events are lost
    Prefix          string           // only process variables with this prefix
}
```

### Field Quick Reference (Qualified Names)

Each of the seven embedded sections carries a group of qualified field names; the prefixes are listed below. Every field's qualified name, default value, and a short description follow, grouped by section; for full semantics see the matching subsection of "Configuration Fields".

| Section | Prefix |
|---------|--------|
| File loading | `Config.FileConfig` |
| Key/value validation | `Config.ValidationConfig` |
| Size and count limits | `Config.LimitsConfig` |
| JSON parsing | `Config.JSONConfig` |
| YAML parsing | `Config.YAMLConfig` |
| General parsing | `Config.ParsingConfig` |
| Components and advanced options | `Config.ComponentConfig` |

**`FileConfig` (file loading)**

| Field | Default | Description |
|-------|---------|-------------|
| `FileConfig.Filenames` | `[".env"]` | List of files to load |
| `FileConfig.FailOnMissingFile` | `false` | Error when a file is missing (otherwise skipped silently) |
| `FileConfig.OverwriteExisting` | `false` | Whether to overwrite existing variables |
| `FileConfig.AutoApply` | `false` | Apply to the process environment automatically after loading |

**`ValidationConfig` (key/value validation)**

| Field | Default | Description |
|-------|---------|-------------|
| `ValidationConfig.RequiredKeys` | `nil` | Required keys, checked by `Validate` and at each parse end (per-file check: required keys must all be satisfied within a single file) |
| `ValidationConfig.AllowedKeys` | `nil` | Key allowlist (empty = everything allowed) |
| `ValidationConfig.ForbiddenKeys` | `nil` | Additional forbidden keys (added to the built-in list) |
| `ValidationConfig.KeyPattern` | `nil` | Custom key-name regex (nil = fast byte-level validation) |
| `ValidationConfig.ValidateValues` | `true` | Value safety checks (control characters, null bytes, etc.) |
| `ValidationConfig.ValidateUTF8` | `false` | Value UTF-8 validity check (independent of `ValidateValues`) |

**`LimitsConfig` (size and count limits)**

| Field | Default | Description |
|-------|---------|-------------|
| `LimitsConfig.MaxFileSize` | 8 MB | Max bytes per file (hard cap 100 MB) |
| `LimitsConfig.MaxVariables` | 1000 | Max variables per file (hard cap 10000) |
| `LimitsConfig.MaxLineLength` | 8192 | Max length of a single line (hard cap 64 KB; applies to all formats) |
| `LimitsConfig.MaxKeyLength` | 128 | Max key-name length (hard cap 1024) |
| `LimitsConfig.MaxValueLength` | 8192 | Max value length (hard cap 1 MB) |
| `LimitsConfig.MaxExpansionDepth` | 5 | Max variable expansion depth (hard cap 20) |

**`JSONConfig` (JSON parsing)**

| Field | Default | Description |
|-------|---------|-------------|
| `JSONConfig.JSONNullAsEmpty` | `true` | `null` becomes the empty string |
| `JSONConfig.JSONNumberAsString` | `true` | Numbers rendered as canonical decimal strings |
| `JSONConfig.JSONBoolAsString` | `false` | Kept for symmetry only; no effect on JSON output (marked Deprecated) |
| `JSONConfig.JSONMaxDepth` | 16 | Max nesting depth (valid range 1–100) |

**`YAMLConfig` (YAML parsing)**

| Field | Default | Description |
|-------|---------|-------------|
| `YAMLConfig.YAMLNullAsEmpty` | `true` | `null`/`~` become the empty string |
| `YAMLConfig.YAMLNumberAsString` | `true` | Number-like scalars normalized (`007` → `7`) |
| `YAMLConfig.YAMLBoolAsString` | `true` | Bools normalized to canonical lower case (when off, the written form is kept) |
| `YAMLConfig.YAMLMaxDepth` | 16 | Max nesting depth (valid range 1–100) |

**`ParsingConfig` (general parsing)**

| Field | Default | Description |
|-------|---------|-------------|
| `ParsingConfig.AllowExportPrefix` | `true` | Allow `export KEY=value` syntax |
| `ParsingConfig.AllowYamlSyntax` | `false` | Allow `KEY: value` colon separators, values parsed with YAML scalar semantics |
| `ParsingConfig.ExpandVariables` | `true` | Enable `${VAR}` expansion (.env only) |
| `ParsingConfig.ExpansionScope` | `ExpansionFileOnly` | Visible scope for expansion references |
| `ParsingConfig.DuplicateKeyPolicy` | `DuplicateKeyInherit` | Duplicate-key policy within a single document |

**`ComponentConfig` (components and advanced options)**

| Field | Default | Description |
|-------|---------|-------------|
| `ComponentConfig.CustomValidator` | `nil` | Custom key/value validator |
| `ComponentConfig.CustomExpander` | `nil` | Custom variable expander |
| `ComponentConfig.CustomAuditor` | `nil` | Custom audit logger |
| `ComponentConfig.FileSystem` | `nil` | Custom file system (nil = `DefaultFileSystem`) |
| `ComponentConfig.AuditHandler` | `nil` | Audit event handler |
| `ComponentConfig.AuditEnabled` | `false` | Enable audit logging |
| `ComponentConfig.AuditFailClosed` | `false` | Fail the operation when audit events are lost |
| `ComponentConfig.Prefix` | `""` | Only process variables with this prefix (ASCII case-insensitive) |

## Configuration Fields

### File Loading

These fields control file loading behavior.

#### `Filenames` []string

List of file paths to load. **Defaults to `[".env"]`**. Paths must be relative (see [Loader.LoadFiles](./loader#loadfiles)). Clearing the field (set to `nil` or `[]string{}`) makes `New()` skip auto-loading entirely.

```go
cfg.Filenames = []string{".env", ".env.local"}
```

---

#### `FailOnMissingFile` bool

Whether to return an error when a file is missing. **Defaults to `false`** (skipped silently and loading continues with the next file). When set to `true`, `ErrFileNotFound` is returned.

```go
cfg.FailOnMissingFile = true  // error when a file is missing
```

---

#### `OverwriteExisting` bool

Whether to overwrite existing variables. **Defaults to `false`**.

Overwrite behavior has two layers:
- Across multiple files, `false` means the first file loaded wins; `true` means later files override earlier ones
- When writing to the process environment (`Apply`, or `Set` with `AutoApply` on), `false` means same-named variables already in the process are not overwritten

```go
cfg.OverwriteExisting = true  // allow overwriting
```

---

#### `AutoApply` bool

Applies to the process environment (`os.Environ`) automatically after loading. **Defaults to `false`**. `Set` is also affected by this switch: when `true`, it writes to the process environment as well.

```go
cfg.AutoApply = true  // apply automatically after loading
```

:::tip
The package-level `Load()`, `Overload()`, and `LoadWithConfig()` all force `AutoApply` to `true`. When creating a Loader with `New()` the field keeps the value you passed, default `false`.
:::

### Variable Expansion

#### `ExpandVariables` bool

Enables `${VAR}` and `$VAR` variable expansion. **Defaults to `true`**. The switch applies only to `.env` input; JSON/YAML values are never expanded.

```go
cfg.ExpandVariables = true
```

Supported expansion syntax:

| Syntax | Description |
|--------|-------------|
| `${VAR}` | Reference a variable |
| `${VAR:-default}` | Use the default when the variable does not exist; when it exists but is empty, use its (empty) value |
| `${VAR:=default}` | Same as `${VAR:-default}`, and additionally writes the default back into the variable |
| `${VAR:?error}` | Error when the variable is missing or empty; the message does not echo the text after `:?` |

:::tip Empty string handling
`${VAR:-default}` and `${VAR:=default}` use the default only when the variable is **unset**. If the variable was explicitly set to the empty string (`VAR=`), the expansion result is the empty string.

Only `${VAR:?error}` treats the empty string as an error. See [Variable Expansion](../guides/variable-expansion) for details.
:::

### Security Limits

#### `MaxFileSize` int64

Max bytes per file. **Defaults to 8 MB** (8388608 bytes), hard cap 100 MB.

```go
cfg.MaxFileSize = 10 * 1024 * 1024 // 10 MB
```

---

#### `MaxLineLength` int

Max length of a single line. **Defaults to 8192**, hard cap 64 KB. The limit applies to **all formats**, including JSON and YAML: a JSON document compressed onto one line counts as a single line and must fit within this limit.

64 KB is a hard cap that no configuration can exceed. For over-long single lines, switch to formatted output.

```go
cfg.MaxLineLength = 2048
```

---

#### `MaxKeyLength` int

Max key-name length. **Defaults to 128**, hard cap 1024.

```go
cfg.MaxKeyLength = 128
```

---

#### `MaxValueLength` int

Max value length. **Defaults to 8192**, hard cap 1 MB.

```go
cfg.MaxValueLength = 8192
```

---

#### `MaxVariables` int

Max variables per file. **Defaults to 1000**, hard cap 10000.

```go
cfg.MaxVariables = 1000
```

---

#### `MaxExpansionDepth` int

Max variable expansion depth. **Defaults to 5**, hard cap 20.

```go
cfg.MaxExpansionDepth = 10
```

### Key Validation

#### `KeyPattern` *regexp.Regexp

Custom key-name match pattern. **Defaults to `nil`** (fast byte-level validation is used).

:::tip Performance
`nil` enables the fast byte-level validation (see [Constants & Errors](./constants#defaultkeypattern)). Built-in rule: starts with a letter and contains only letters, digits, and underscores.

`Config.Validate()` probe-tests a custom pattern; see "KeyPattern security validation (SEC-06)" below for the specifics.
:::

```go
import "regexp"

// Custom pattern
cfg.KeyPattern = regexp.MustCompile(`^[A-Z][A-Z0-9_]*$`)
```

---

#### `AllowedKeys` []string

Key-name allowlist. When empty, all keys are allowed (the built-in forbidden keys and `ForbiddenKeys` still apply).

```go
cfg.AllowedKeys = []string{"APP_NAME", "APP_VERSION", "PORT"}
```

---

#### `ForbiddenKeys` []string

Additional forbidden keys, **added to** the built-in list (not replacing it). **Defaults to `nil`**.

```go
cfg.ForbiddenKeys = []string{"CUSTOM_DANGEROUS_VAR"}
```

:::tip Built-in forbidden keys
The library forbids system-critical variables such as `PATH`, `LD_PRELOAD`, `LD_LIBRARY_PATH`, and `DYLD_INSERT_LIBRARIES` out of the box; see [Constants & Errors](./constants#defaultforbiddenkeys) for the complete list.
:::

---

#### `RequiredKeys` []string

List of required key names, checked by `Validate()` and at the end of every parse/load. **Defaults to `nil`** (no check). Keys are compared upper-cased.

The check happens at **the end of each file's parse**, so required keys must all be satisfiable within a single file — do not split them across files.

```go
cfg.RequiredKeys = []string{"DB_HOST", "API_KEY"}
```

---

#### `ValidateValues` bool

Validates value safety (control characters, null bytes, etc.). **Defaults to `true`**.

With the built-in validator this switch no longer disables anything: the basic checks (value length cap, control character rejection, and UTF-8 checks when `ValidateUTF8` is on) always run on every write path, matching `.env` line parsing. Setting it to `false` still does not let values with control characters through. The switch also affects custom validators: when they have the basic-check capability (`ValidateValueBasic`) it toggles between full and basic check strength; custom validators without that capability skip value validation entirely while the switch is off.

:::warning Security recommendation
Keep it `true`. When a custom validator lacks the basic-check capability, turning it off amounts to giving up value validation.
:::

```go
cfg.ValidateValues = true  // enabled by default
```

---

#### `ValidateUTF8` bool

Validates that values are valid UTF-8. **Defaults to `false`**. This switch works independently of `ValidateValues`.

```go
cfg.ValidateUTF8 = true  // enable UTF-8 validation
```

### Parsing Options

#### `AllowExportPrefix` bool

Allows `export KEY=value` syntax. **Defaults to `true`**.

```go
cfg.AllowExportPrefix = false  // forbid the export prefix
```

---

#### `AllowYamlSyntax` bool

Allows `.env` files to use `KEY: value` colon separators and parses the value side with YAML scalar semantics: `null`/`~` become the empty string, other scalars (bools, numbers, etc.) are kept as-is. **Defaults to `false`**.

```go
cfg.AllowYamlSyntax = true
```

:::tip Colon separators and value semantics
With `AllowYamlSyntax=false` (the default), the line parser treats only `=` as the key/value separator. A colon line like `KEY: value` is skipped as "no separator" and, with auditing enabled, an event is recorded.

Only when set to `true` does the colon `:` act as the key/value separator, and the value side is parsed with YAML scalar semantics at the same time.
:::

### JSON Options

#### `JSONNullAsEmpty` bool

Converts JSON `null` values to the empty string. **Defaults to `true`**. When off, `null` is kept as the literal text `null`.

```go
cfg.JSONNullAsEmpty = true
```

---

#### `JSONNumberAsString` bool

Renders JSON numbers as canonical decimal strings (`8080`, `0.5`). **Defaults to `true`**. When off, numbers still load but are rendered with Go's default float formatting, e.g. 1e21 becomes `1e+21`. Numbers are never rejected under either setting.

```go
cfg.JSONNumberAsString = true
```

---

#### `JSONBoolAsString` bool

:::warning Deprecated
Kept only for symmetry with `YAMLBoolAsString`; it has **no actual effect on JSON output**: JSON booleans no longer keep their original text after decoding, and JSON bools always render as canonical `true`/`false` regardless of this field. The field is accepted and ignored — do not rely on it to control JSON boolean behavior; use `YAMLBoolAsString` when you need to control YAML boolean stringification.
:::

**Defaults to `false`**; no need to set it, keep the zero value.

```go
// Deprecated: assigning is legal but has no effect; JSON bools always render as canonical true/false
// cfg.JSONBoolAsString = true // accepted and ignored; do not rely on it
```

---

#### `JSONMaxDepth` int

Max JSON nesting depth. **Defaults to 16**, valid range 1–100; beyond that `Validate()` rejects it.

```go
cfg.JSONMaxDepth = 20
```

### YAML Options

#### `YAMLNullAsEmpty` bool

Converts YAML `null`/`~` values to the empty string. **Defaults to `true`**. When off, both literals are kept as `null`.

```go
cfg.YAMLNullAsEmpty = true
```

---

#### `YAMLNumberAsString` bool

Normalizes number-like YAML scalars (`007` becomes `7`). **Defaults to `true`**. When off, scalars are kept exactly as written; values are never rejected under any setting.

```go
cfg.YAMLNumberAsString = true
```

---

#### `YAMLBoolAsString` bool

Normalizes the written form of YAML booleans to canonical `true`/`false`. **Defaults to `true`**. When off, values are kept as written, e.g. False is not rewritten to false.

```go
cfg.YAMLBoolAsString = true
```

---

#### `YAMLMaxDepth` int

Max YAML nesting depth. **Defaults to 16**, valid range 1–100; beyond that `Validate()` rejects it.

```go
cfg.YAMLMaxDepth = 15
```

### Audit

#### `AuditEnabled` bool

Enables audit logging. **Defaults to `false`**.

```go
cfg.AuditEnabled = true
```

---

#### `AuditHandler` AuditHandler

Custom audit handler. Note that `loader.Close()` closes the handler, and `JSONAuditHandler` also closes the underlying writer, so do not pass `os.Stdout` or a writer you still need.

```go
auditFile, err := os.OpenFile("audit.log", os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
if err != nil {
    log.Fatal(err)
}
cfg.AuditHandler = env.NewJSONAuditHandler(auditFile)
```

:::tip
See [Audit Logging](../guides/audit-logging) for the full audit configuration guide.
:::

#### `AuditFailClosed` bool

With auditing enabled, a lost audit event makes **the operation that produced it** return an error instead of dropping silently. Match the error with `errors.Is(err, ErrAuditFailed)`; it surfaces through the return values of `LoadFiles`/`Apply`/`Set`/`Delete`.

Three situations count as lost:
- the handler returns an error
- the handler panics
- a full channel drops the event

The built-in auditor latches the first failure; a custom `CustomAuditor` participates by implementing `TakeFailure() error`. Under concurrency, the latched failure is taken by whichever operation checks first, so attribution is best-effort.

Defaults to `false` (fail-open; operation results do not depend on the audit pipeline).

```go
cfg := env.ProductionConfig()
cfg.AuditFailClosed = true // when an audit event is lost, the operation that produced it returns ErrAuditFailed
```

### Advanced Options

#### `Prefix` string

During file loading, only variables whose key names start with this prefix are kept. **Defaults to `""`** (keep everything). For comparison the prefix is upper-cased and matched ASCII case-insensitively, so `myapp_` and `MYAPP_` are equivalent. `Set` and `Delete` are not affected by it.

```go
cfg.Prefix = "MYAPP_"  // only load variables starting with MYAPP_
```

---

#### `FileSystem` FileSystem

Custom file system interface, mainly for tests. **Defaults to `nil`**, in which case `DefaultFileSystem` (`OSFileSystem{}`) is used.

```go
cfg.FileSystem = &MockFileSystem{}
```

---

#### `CustomValidator` Validator

Custom key/value validator; once set it fully replaces the built-in validator. **Defaults to `nil`**.

Once you take this path, the security checks the built-in validator performed (key length, forbidden keys, value control characters, etc.) no longer happen automatically — your implementation must do them itself. A validator implementing only `KeyValidator` returns `ErrValidateRequiredUnsupported` when `ValidateRequired` is called.

```go
cfg.CustomValidator = &MyValidator{}
```

---

#### `CustomExpander` VariableExpander

Custom variable expander; once set it replaces the built-in expander. **Defaults to `nil`**.

```go
cfg.CustomExpander = &MyExpander{}
```

---

#### `CustomAuditor` AuditLogger

Custom audit logger; once set it replaces the built-in auditor. **Defaults to `nil`**. To take part in fail-closed auditing (`AuditFailClosed=true`), additionally implement `TakeFailure() error`.

```go
cfg.CustomAuditor = &MyAuditLogger{}
```

---

## Factory Functions

### DefaultConfig

```go
func DefaultConfig() Config
```

Returns the safe default configuration. `New()` also uses it when it receives an entirely zero Config.

**Defaults:**

| Field | Value |
|-------|-------|
| `Filenames` | `[".env"]` |
| `FailOnMissingFile` | `false` |
| `OverwriteExisting` | `false` |
| `AutoApply` | `false` |
| `ExpandVariables` | `true` |
| `MaxFileSize` | 8 MB |
| `MaxLineLength` | 8192 |
| `MaxKeyLength` | 128 |
| `MaxValueLength` | 8192 |
| `MaxVariables` | 1000 |
| `MaxExpansionDepth` | 5 |
| `ValidateValues` | `true` |
| `KeyPattern` | `nil` (fast byte-level validation) |
| `AllowExportPrefix` | `true` |
| `AllowYamlSyntax` | `false` |
| `ExpansionScope` | `ExpansionFileOnly` |
| `DuplicateKeyPolicy` | `DuplicateKeyInherit` |
| `JSONNullAsEmpty` | `true` |
| `JSONNumberAsString` | `true` |
| `JSONBoolAsString` | `false` (marked Deprecated; no effect on JSON output) |
| `JSONMaxDepth` | 16 |
| `YAMLNullAsEmpty` | `true` |
| `YAMLNumberAsString` | `true` |
| `YAMLBoolAsString` | `true` |
| `YAMLMaxDepth` | 16 |
| `ValidateUTF8` | `false` |
| `AuditEnabled` | `false` |
| `Prefix` | `""` |

---

### DevelopmentConfig

```go
func DevelopmentConfig() Config
```

Returns the development configuration: convenience is relaxed, security floors are not.

**Differences from `DefaultConfig()`:**

| Field | Default | Development |
|-------|---------|-------------|
| `OverwriteExisting` | `false` | `true` |
| `AllowYamlSyntax` | `false` | `true` |
| `MaxFileSize` | 8 MB | 10 MB |

:::tip Security guarantees
`ValidateValues` is `true` in every preset (matching the default); no environment lowers value-check strength.
:::

```go
cfg := env.DevelopmentConfig()
cfg.Filenames = []string{".env.development"}
loader, _ := env.New(cfg)
```

---

### TestingConfig

```go
func TestingConfig() Config
```

Returns the testing configuration: tighter limits and overwriting allowed for isolation.

**Differences from `DefaultConfig()`:**

| Field | Default | Testing |
|-------|---------|---------|
| `OverwriteExisting` | `false` | `true` |
| `MaxFileSize` | 8 MB | 64 KB |
| `MaxVariables` | 1000 | 50 |

All other fields match the defaults, including `AuditEnabled=false` (no audit noise in tests) and `FailOnMissingFile=false`.

```go
func TestSomething(t *testing.T) {
    cfg := env.TestingConfig()
    cfg.Filenames = []string{".env.test"}
    loader, _ := env.New(cfg)
    defer loader.Close()
}
```

---

### ProductionConfig

```go
func ProductionConfig() Config
```

Returns the production configuration: strict validation and auditing on.

**Differences from `DefaultConfig()`:**

| Field | Default | Production |
|-------|---------|------------|
| `FailOnMissingFile` | `false` | `true` |
| `AuditEnabled` | `false` | `true` |
| `MaxFileSize` | 8 MB | 64 KB |
| `MaxVariables` | 1000 | 50 |

```go
cfg := env.ProductionConfig()
cfg.RequiredKeys = []string{"DB_HOST", "API_KEY"}
// The audit handler is closed by loader.Close() (JSONAuditHandler also closes the writer); use a file, not os.Stdout
auditFile, err := os.OpenFile("audit.log", os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
if err != nil {
    log.Fatal(err)
}
cfg.AuditHandler = env.NewJSONAuditHandler(auditFile)
loader, err := env.New(cfg)
if err != nil {
    auditFile.Close() // if New fails, the handler never took over the file; close it yourself
    log.Fatal(err)
}
```

---

### Preset Comparison

| Feature | Default | Development | Testing | Production |
|---------|---------|-------------|---------|------------|
| Overwrite existing variables | ✗ | ✓ | ✓ | ✗ |
| Error on missing file | ✗ | ✗ | ✗ | ✓ |
| Audit logging | ✗ | ✗ | ✗ | ✓ |
| YAML syntax | ✗ | ✓ | ✗ | ✗ |
| File size limit | 8 MB | 10 MB | 64 KB | 64 KB |
| Max variables | 1000 | 1000 | 50 | 50 |

:::tip Choosing a preset
- **Development**: use `DevelopmentConfig()` for loose limits and fast iteration
- **Testing**: use `TestingConfig()` for overwriting and test isolation
- **Production**: use `ProductionConfig()` for auditing and strict validation
:::

---

## Methods

Config provides two methods: `Config.Validate` and `Config.IsZero`.

### Validate

```go
func (c *Config) Validate() error
```

Validates the configuration itself. Both `New()` and `UnmarshalMapWithConfig` call it first.

```go
cfg := env.DefaultConfig()
cfg.MaxFileSize = 1000

if err := cfg.Validate(); err != nil {
    // invalid configuration
}
```

**Validation rules:**
- All limit values must be positive and must not exceed the hard caps
- A non-nil `KeyPattern` must pass three classes of security probes (to prevent round-trip injection); details in "KeyPattern security validation (SEC-06)" below
- `JSONMaxDepth` and `YAMLMaxDepth` must be within 1–100
- `ExpansionScope` must be `ExpansionFileThenProcess` or `ExpansionFileOnly`
- `DuplicateKeyPolicy` must be one of the four defined constants

Any failed check returns a `*ValidationError`; `New()` additionally wraps it in `ErrInvalidConfig`.

---

### IsZero

```go
func (c *Config) IsZero() bool
```

Reports whether the Config is the zero value. `true` means every field is zero, and `New()` replaces it with `DefaultConfig()`.

**Returns:**
- `bool` - whether this is a zero-value configuration

**Detection scope (covers all fields since v1.3.0):**
- numeric limits (MaxFileSize, MaxVariables, etc.)
- boolean fields (ValidateValues, AutoApply, etc.)
- enum and string fields (ExpansionScope, DuplicateKeyPolicy, Prefix)
- pointer/interface fields (KeyPattern, FileSystem, etc.)
- slice fields (Filenames, RequiredKeys, etc.)

:::tip Zero-value detection
A Config with only some fields set is not zero and is not replaced with `DefaultConfig()`: the unset limit fields make `Validate()` return an error wrapping `ErrInvalidConfig` (e.g. `MaxFileSize must be positive`). See "The IsZero pitfall" below for the way out.
:::

---

## Usage Examples

### Basic configuration

```go
cfg := env.DefaultConfig()
cfg.Filenames = []string{".env", ".env.local"}
cfg.OverwriteExisting = true

loader, err := env.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer loader.Close()
```

### Production configuration

```go
cfg := env.ProductionConfig()
cfg.RequiredKeys = []string{"DB_HOST", "DB_PORT", "API_KEY"}
auditFile, err := os.OpenFile("audit.log", os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
if err != nil {
    log.Fatal(err)
}
cfg.AuditHandler = env.NewJSONAuditHandler(auditFile)

loader, err := env.New(cfg)
if err != nil {
    auditFile.Close() // if New fails, the handler never took over the file; close it yourself
    log.Fatal(err)
}
defer loader.Close()

if err := loader.LoadFiles(".env"); err != nil {
    log.Fatal(err)
}

if err := loader.Validate(); err != nil {
    log.Fatal("missing required configuration: ", err)
}
```

### Filtering with a prefix

```go
cfg := env.DefaultConfig()
cfg.Prefix = "MYAPP_"  // only loads MYAPP_KEY1, MYAPP_KEY2, etc.
cfg.Filenames = []string{".env"}

loader, _ := env.New(cfg)
// the loader holds only variables starting with MYAPP_
```

### Custom validation

```go
import "regexp"

cfg := env.DefaultConfig()
// only upper-case-initial keys are allowed
cfg.KeyPattern = regexp.MustCompile(`^[A-Z][A-Z0-9_]*$`)
// add custom forbidden keys
cfg.ForbiddenKeys = []string{"DEBUG", "TRACE"}

loader, _ := env.New(cfg)
```

---

## Preset Tables and Configuration Pitfalls

### Values of the remaining fields across presets

The "Preset Comparison" table lists only the options where the four presets **differ**; the table below fills in the remaining fields (the four presets do not share the same `AllowYamlSyntax`, so it is listed here too for verification):

| Option | Default | Development | Testing | Production |
|--------|---------|-------------|---------|------------|
| `ValidateValues` | true | true | true | true |
| `AllowExportPrefix` | true | true | true | true |
| `AllowYamlSyntax` | false | **true** | false | false |
| `ExpandVariables` | true | true | true | true |
| `JSONMaxDepth`/`YAMLMaxDepth` | 16 | 16 | 16 | 16 |

The built-in forbidden-key checks (`PATH`, `LD_PRELOAD`, etc.) are unaffected by presets and stay on for all four.

The point: what `DevelopmentConfig` relaxes is only **convenience** (overwriting, YAML syntax, file size); value validation stays on, and no preset trades away injection protection.

### The IsZero pitfall: always start from DefaultConfig()

There is exactly one rule: start from `DefaultConfig()` and modify; never assign fields one by one onto a zero `Config`.

<!-- check-code: skip -->
```go
cfg := env.DefaultConfig() // modify on top of the full defaults
cfg.Filenames = []string{".env.production"}
cfg.OverwriteExisting = true
```

### KeyPattern security validation (SEC-06)

A custom `KeyPattern` is probe-tested with three classes of probes at `Config.Validate()` time; failing any one rejects the configuration:

1. it must reject the empty string
2. it must reject keys starting with a digit (e.g. `123_INVALID`)
3. it must reject keys containing `=`, `:`, newlines, or control characters. Such keys would re-parse into **different lines** after a serialization round trip — round-trip injection

The validation does not check whether the regex matches some sample key — failing to match any key only makes every key validation fail, which is not a security risk. So a regex like `^ZZZ_[A-Z0-9]*$` that matches only a specific namespace is accepted.

### ExpansionScope

`ExpansionScope` is an int enum type controlling the scope against which `${VAR}`/`$VAR` references in values may resolve. The configuration entry point is the `ParsingConfig.ExpansionScope` field:

```go
type ExpansionScope int

const (
    ExpansionFileThenProcess ExpansionScope = iota // enum zero value (not the runtime default)
    ExpansionFileOnly                              // only file-local variables visible (DefaultConfig default)
)
```

| Constant | Semantics |
|----------|-----------|
| `ExpansionFileThenProcess` | The enum zero value (`iota`). File-local variables are consulted first, falling back to the process environment (`os.LookupEnv`) when missing, matching classic dotenv semantics. Only effective when set explicitly: `DefaultConfig()` does not adopt it |
| `ExpansionFileOnly` | Only file-local variables are visible; references existing only in the process environment expand to the empty string. The `DefaultConfig()` default (SEC-03), blocking `${VAR}` from reading the process environment so that process secrets such as cloud credentials and tokens cannot leak into variable values |

For attack-scenario analysis and configuration examples, see [the "Expansion scope" section of the Variable Expansion guide](../guides/variable-expansion).

### DuplicateKeyPolicy (Duplicate Keys Within One Document)

`DuplicateKeyPolicy` is an int enum controlling how duplicate keys **within a single source document** are resolved (configured via `ParsingConfig.DuplicateKeyPolicy`):

```go
type DuplicateKeyPolicy = internal.DuplicateKeyPolicy

const (
    DuplicateKeyInherit   // zero value (default): keeps each format's historical behavior
    DuplicateKeyFirstWins // .env/YAML keep the first occurrence
    DuplicateKeyLastWins  // all formats keep the last occurrence
    DuplicateKeyError     // any duplicate key in the document is an error (errors.Is matches ErrDuplicateKey)
)
```

| Constant | Semantics |
|----------|-----------|
| `DuplicateKeyInherit` | Zero value (default). `.env` follows `OverwriteExisting` (false: first wins, true: last wins); YAML: last wins; JSON: last wins (`encoding/json` decode order) |
| `DuplicateKeyFirstWins` | `.env` and YAML keep the first occurrence. The policy cannot apply to JSON by itself, because `encoding/json` discards earlier occurrences during decoding; JSON data (including inline JSON inside YAML) is instead pre-scanned for duplicate keys and errors out, the same as `DuplicateKeyError`. JSON documents without duplicate keys are unaffected |
| `DuplicateKeyLastWins` | All formats keep the last occurrence, regardless of `OverwriteExisting` |
| `DuplicateKeyError` | Duplicate keys within the same object/mapping (or the same `.env` file) are an error; `errors.Is` matches `ErrDuplicateKey`. JSON data is detected by a conservative raw-byte pre-scan; equivalent keys differing only in escape spelling cannot be detected and fall back to last-wins |

**Two behaviors outside this policy's jurisdiction:**

- **Cross-file merging**: follows file order and `OverwriteExisting` (default false: first wins; true: later files override); this policy takes no part.
- **Flattened-key conflicts always error**: when flattening YAML/JSON, two distinct source paths collapsing into one key error out — e.g. `a_b: 1` alongside `a: {b: 2}`, or a literal `a_0` alongside the array `a`. `errors.Is` matches `ErrDuplicateKey`.

```go
cfg := env.DefaultConfig()
cfg.DuplicateKeyPolicy = env.DuplicateKeyError // error on duplicate keys
```

A note on case: YAML/JSON keys are upper-cased during flattening while `.env` keys are stored as-is. Therefore keys differing only in case do not conflict — e.g. `.env`'s `db_host` and YAML's `db: {host: ...}` (flattened to `DB_HOST`) can coexist in storage.

`DuplicateKeyPolicy.String` returns the policy's readable name: `inherit`, `first-wins`, `last-wins`, `error` (`unknown` for unknown values).

## Related Documentation

- [Loader API](./loader) - loader methods
- [Constants & Errors](./constants) - limit constants and error types
- [Audit Logging](../guides/audit-logging) - audit configuration guide
