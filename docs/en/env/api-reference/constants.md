---
sidebar_label: "Constants & Errors"
title: "Constants & Errors - CyberGo env | Sentinel Errors"
description: "Constants and errors for CyberGo env: DefaultMaxFileSize limits, ErrFileNotFound sentinels, ParseError, DefaultForbiddenKeys, and IsSensitiveKey/MaskValue."
sidebar_position: 7
---

# Constants & Errors

The constants, error types, sentinel errors, and predefined variables defined by the library.

## Security Limit Constants

### Default Limits

```go
const (
    // DefaultMaxFileSize - max bytes per file
    DefaultMaxFileSize int64 = 8 * 1024 * 1024  // 8 MB

    // DefaultMaxLineLength - max length of a single line
    DefaultMaxLineLength int = 8192  // 8 KB

    // DefaultMaxKeyLength - max key-name length
    DefaultMaxKeyLength int = 128

    // DefaultMaxValueLength - max value length
    DefaultMaxValueLength int = 8192  // 8 KB

    // DefaultMaxVariables - max variables per file
    DefaultMaxVariables int = 1000

    // DefaultMaxExpansionDepth - max variable expansion depth
    DefaultMaxExpansionDepth int = 5
)
```

The six default limit constants correspond one-to-one with the same-named `Config` fields and can be overridden by them (`DefaultMaxFileSize` → `MaxFileSize`, and so on).

### Hard Limits

:::warning
The following are library-internal hard caps checked by `Config.Validate()` (unexported). These constants cannot be referenced directly; calling `cfg.Validate()` automatically checks whether the configuration exceeds them.

The parsers also carry two further hard caps — YAML token count and JSON node count (HardMaxYAMLTokens / HardMaxJSONNodes, both 200000, also unexported) — which intercept memory-amplifying input during parsing and are outside `Config.Validate()`'s checks.
:::

| Constant | Value | Description |
|----------|-------|-------------|
| HardMaxFileSize | 100 MB | Hard cap on file size |
| HardMaxLineLength | 64 KB | Hard cap on line length |
| HardMaxKeyLength | 1024 | Hard cap on key length |
| HardMaxValueLength | 1 MB | Hard cap on value length |
| HardMaxVariables | 10000 | Hard cap on variable count |
| HardMaxExpansionDepth | 20 | Hard cap on expansion depth |

Configuration validation checks against the hard limits:

```go
cfg := env.DefaultConfig()
cfg.MaxFileSize = 200 * 1024 * 1024  // over the 100 MB cap

if err := cfg.Validate(); err != nil {
    // returns: MaxFileSize exceeds hard limit
}
```

## Sentinel Errors

:::tip How to match
All sentinels below can be matched with `errors.Is`. `*ValidationError`, `*SecurityError`, and `*ExpansionError` implement `Is()`, mapping by `Rule`/`Action`/`Kind` onto the sentinels `ErrInvalidKey`, `ErrMissingRequired`, `ErrMaxVariables`, `ErrInvalidValue`, `ErrForbiddenKey`, `ErrSecurityViolation`, `ErrExpansionDepth`, and others.

The specific mappings are in each type's `Is` row below. When you need file, line, or field details, extract the structured error with `errors.As` — the two approaches complement each other.
:::

### File Errors

```go
var ErrFileNotFound = errors.New("file not found")
var ErrFileTooLarge = errors.New("file exceeds maximum size limit")
```

How to check:

```go
err := loader.LoadFiles(".env")
if errors.Is(err, env.ErrFileNotFound) {
    // file not found
}
if errors.Is(err, env.ErrFileTooLarge) {
    // file too large
}
```

`ErrFileTooLarge` is returned wrapped in a `*FileError`, matchable with `errors.Is`:

- when the `Stat` pre-check finds the size over the limit, `Op` is `size_check` with both `Size` and `Limit` filled
- when the read path exceeds the cap (the `.env` hardened read layer and JSON/YAML structured reads handle this the same way), it is likewise wrapped in a `*FileError` (`Op=size_check`), but without `Size`/`Limit` filled

`ErrLineTooLong` (a line exceeding `MaxLineLength`) is likewise returned wrapped in a `*FileError` (`Op=size_check`). `ErrFileNotFound` is returned wrapped in a `*FileError` with `Op` of `open`.

### Parse Errors

```go
var ErrLineTooLong = errors.New("line exceeds maximum length limit")
var ErrInvalidKey = errors.New("invalid key format")
var ErrDuplicateKey = errors.New("duplicate key encountered")
```

:::tip When it fires
`ErrDuplicateKey` is returned in two situations, both matchable with `errors.Is`:

- with `DuplicateKeyPolicy = DuplicateKeyError`, when the same `.env`/YAML/JSON document (including inline JSON inside YAML) contains duplicate keys
- when YAML/JSON flattening hits a flattened-key conflict

Under the default `DuplicateKeyInherit`, duplicates are skipped or overwritten and no error is raised.
:::

### Security Errors

```go
var ErrForbiddenKey = errors.New("key is forbidden for security reasons")
var ErrSecurityViolation = errors.New("security policy violation")
var ErrInvalidValue = errors.New("invalid value content")
```

Checking for a forbidden key:

```go
err := loader.Set("PATH", "value")
if errors.Is(err, env.ErrSecurityViolation) {
    // setting a forbidden key returned a *SecurityError
}
```

### Expansion Errors

```go
var ErrExpansionDepth = errors.New("variable expansion depth exceeded")
```

### Limit Errors

```go
var ErrMaxVariables = errors.New("maximum number of variables exceeded")
```

### State Errors

```go
var ErrClosed = errors.New("loader has been closed")
var ErrInvalidConfig = errors.New("invalid configuration")
var ErrAlreadyInitialized = errors.New("default loader already initialized")
var ErrNotInitialized = errors.New("default loader not initialized; call Load() first")
var ErrMissingRequired = errors.New("required key is missing")
var ErrAuditFailed = errors.New("audit logging failed") // audit event lost (with fail-closed auditing enabled)
```

`ErrAuditFailed` is returned only when fail-closed auditing is enabled (`Config.AuditFailClosed = true`). A handler error, panic, or full-channel drop makes the operation that produced the event return this error.

Under concurrency, the latched failure is taken by **whichever operation checks first**, so error attribution is best-effort and not guaranteed to land on the call that originally lost the event. See [Config API](./config#auditfailclosed-bool).

**How to check:**

```go
// Check whether the loader is closed
if errors.Is(err, env.ErrClosed) {
    // loader is closed
}

// Check whether the default loader is already initialized
if errors.Is(err, env.ErrAlreadyInitialized) {
    // a default loader already exists: Load/Overload/LoadWithConfig share one default loader that can only be initialized once
}

// Check whether the default loader is not initialized
if errors.Is(err, env.ErrNotInitialized) {
    // call env.Load(), env.Overload(), or env.LoadWithConfig() first
}

// Check whether the key format is invalid (a *ValidationError's Is() maps it onto the sentinel)
if errors.Is(err, env.ErrInvalidKey) {
    // invalid key format
}

// Check whether required keys are missing
if errors.Is(err, env.ErrMissingRequired) {
    // missing required keys
}

// Optionally, extract the structured error with errors.As when you need field/rule details
var valErr *env.ValidationError
if errors.As(err, &valErr) {
    // valErr.Field / valErr.Rule give precise context
}
```

### Adapter Errors

```go
var ErrValidateRequiredUnsupported = errors.New(
    "custom validator does not implement ValidateRequired; " +
    "implement Validator interface for required key validation",
)
```

When a custom validator implements only the `KeyValidator` interface and not the full `Validator` interface, calling `ValidateRequired` returns this error.

**How to check:**

```go
if errors.Is(err, env.ErrValidateRequiredUnsupported) {
    // the custom validator does not support required-key validation
    // the full Validator interface must be implemented
}
```

:::tip Fix
Implement the `Validator` interface instead of only `KeyValidator`. `Validator` contains the three methods `ValidateKey`, `ValidateValue`, and `ValidateRequired`.
:::

## Error Types

All of the following types are public aliases of the same-named internal package types, and all implement the `Error` method. In addition:

- `ParseError`, `FileError`, `JSONError`, and `YAMLError` carry an underlying error and also implement `Unwrap`
- `ValidationError`, `SecurityError`, and `ExpansionError` take part in sentinel mapping and also implement `Is`

Each type's members are indexed below by qualified name (in the form `ParseError.File`).

### ParseError

Parse error, carrying position information:

| Member | Type/Signature | Description |
|--------|----------------|-------------|
| `ParseError.File` | `string` | File where the error occurred |
| `ParseError.Line` | `int` | Line number |
| `ParseError.Content` | `string` | Error content (masked) |
| `ParseError.Err` | `error` | Underlying error |
| `ParseError.Error` | `func (e *ParseError) Error() string` | Implements `error`; output includes file name and line number (the file segment is omitted when there is no file name) |
| `ParseError.Unwrap` | `func (e *ParseError) Unwrap() error` | Returns the underlying `Err` for `errors.Is` / `errors.As` |

Example:

```go
err := loader.LoadFiles(".env")
var parseErr *env.ParseError
if errors.As(err, &parseErr) {
    fmt.Printf("Parse error %s:%d: %v\n",
        parseErr.File, parseErr.Line, parseErr.Err)
}
```

### ValidationError

Validation error:

| Member | Type/Signature | Description |
|--------|----------------|-------------|
| `ValidationError.Field` | `string` | The config field or key field that failed |
| `ValidationError.Value` | `string` | The value (masked) |
| `ValidationError.Rule` | `string` | The rule that was violated |
| `ValidationError.Message` | `string` | Human-readable explanation |
| `ValidationError.Error` | `func (e *ValidationError) Error() string` | Implements `error`; includes the field name and message |
| `ValidationError.Is` | `func (e *ValidationError) Is(target error) bool` | Maps sentinels by `Rule`. `value`/`null_byte`/`control_char`/`utf8` → `ErrInvalidValue`; `required` → `ErrMissingRequired`; `max_variables` → `ErrMaxVariables`; with Field of `key`, `non_empty`/`max_length`/`ascii_only`/`pattern` → `ErrInvalidKey` |

### SecurityError

Security error:

| Member | Type/Signature | Description |
|--------|----------------|-------------|
| `SecurityError.Action` | `string` | The blocked operation |
| `SecurityError.Reason` | `string` | Reason for the block |
| `SecurityError.Key` | `string` | Key involved (masked) |
| `SecurityError.Details` | `string` | Additional details (masked) |
| `SecurityError.Error` | `func (e *SecurityError) Error() string` | Implements `error`; includes the blocked operation and reason |
| `SecurityError.Is` | `func (e *SecurityError) Is(target error) bool` | Matches `ErrSecurityViolation`; forbidden-key and allowlist rejections (Action of `key_access`) additionally match `ErrForbiddenKey` |

Example:

```go
var secErr *env.SecurityError
if errors.As(err, &secErr) {
    fmt.Printf("Security error: %s - %s\n", secErr.Action, secErr.Reason)
}
```

### FileError

File operation error:

| Member | Type/Signature | Description |
|--------|----------------|-------------|
| `FileError.Path` | `string` | File path |
| `FileError.Op` | `string` | Failed operation: `open` (open failed), `stat` (stat failed), `size_check` (size limit exceeded), `parse` (no parser found for the format) |
| `FileError.Err` | `error` | Underlying error |
| `FileError.Size` | `int64` | File size (on size checks) |
| `FileError.Limit` | `int64` | The limit exceeded (on size checks) |
| `FileError.Error` | `func (e *FileError) Error() string` | Implements `error`; when both `Size` and `Limit` are positive it appends the detail `(size N exceeds limit M)` |
| `FileError.Unwrap` | `func (e *FileError) Unwrap() error` | Returns the underlying `Err` for `errors.Is` / `errors.As` |

Example:

```go
var fileErr *env.FileError
if errors.As(err, &fileErr) {
    fmt.Printf("File %s size %d exceeds limit %d\n",
        fileErr.Path, fileErr.Size, fileErr.Limit)
}
```

### ExpansionError

Variable expansion error:

| Member | Type/Signature | Description |
|--------|----------------|-------------|
| `ExpansionError.Key` | `string` | Key being expanded (masked in output) |
| `ExpansionError.Depth` | `int` | Current expansion depth |
| `ExpansionError.Limit` | `int` | Depth cap |
| `ExpansionError.Chain` | `string` | Expansion chain (sanitized) |
| `ExpansionError.Kind` | `ExpansionErrorKind` | Error cause category (zero value = depth/cycle) |
| `ExpansionError.Error` | `func (e *ExpansionError) Error() string` | Implements `error`; key names in the output are replaced with `[MASKED]` (same as `MaskKey`, exposing neither spelling nor length) |
| `ExpansionError.Is` | `func (e *ExpansionError) Is(target error) bool` | Matches `ErrExpansionDepth` only when `Kind != ExpansionRequiredKind`; semantics under "`errors.Is` behavior" below |

**Error kinds (the Kind field):**

```go
type ExpansionErrorKind int

const (
    // ExpansionDepthKind means the expansion hit the recursion depth limit or a variable cycle was detected.
    // This is the zero value, so common depth/cycle errors need no explicit classification.
    // errors.Is(err, ErrExpansionDepth) matches this kind.
    ExpansionDepthKind ExpansionErrorKind = iota

    // ExpansionRequiredKind means a required variable (${VAR:?message}) is unset or empty.
    // This is not a depth overflow, so it does not match ErrExpansionDepth.
    ExpansionRequiredKind
)
```

**`errors.Is` behavior:** `*ExpansionError` matches `ErrExpansionDepth` only when `Kind != ExpansionRequiredKind`. Required-variable errors are a separate failure mode and are not matched through `ErrExpansionDepth`.

Example:

```go
var expErr *env.ExpansionError
if errors.As(err, &expErr) {
    switch expErr.Kind {
    case env.ExpansionDepthKind:
        // depth overflow or cycle: errors.Is(err, env.ErrExpansionDepth) == true
        fmt.Printf("Depth %d/%d, chain: %s\n", expErr.Depth, expErr.Limit, expErr.Chain)
    case env.ExpansionRequiredKind:
        // required variable unset: errors.Is(err, env.ErrExpansionDepth) == false
        fmt.Printf("Required variable %s is unset\n", expErr.Key)
    }
}
```

### JSONError

JSON parse error:

| Member | Type/Signature | Description |
|--------|----------------|-------------|
| `JSONError.Path` | `string` | Path within the JSON document (not a file path) |
| `JSONError.Message` | `string` | Error message |
| `JSONError.Err` | `error` | Underlying error |
| `JSONError.Error` | `func (e *JSONError) Error() string` | Implements `error`; includes the in-document path |
| `JSONError.Unwrap` | `func (e *JSONError) Unwrap() error` | Returns the underlying `Err` for `errors.Is` / `errors.As` |

### YAMLError

YAML parse error:

| Member | Type/Signature | Description |
|--------|----------------|-------------|
| `YAMLError.Path` | `string` | Path within the YAML document (not a file path) |
| `YAMLError.Line` | `int` | Line number |
| `YAMLError.Column` | `int` | Column number |
| `YAMLError.Message` | `string` | Error message |
| `YAMLError.Err` | `error` | Underlying error |
| `YAMLError.Error` | `func (e *YAMLError) Error() string` | Implements `error`; includes the in-document path and line/column |
| `YAMLError.Unwrap` | `func (e *YAMLError) Unwrap() error` | Returns the underlying `Err` for `errors.Is` / `errors.As` |

### MarshalError

Marshal error (checker `IsMarshalError(err error) bool`):

| Member | Type/Signature | Description |
|--------|----------------|-------------|
| `MarshalError.Field` | `string` | Field where the error occurred |
| `MarshalError.Message` | `string` | Error message |
| `MarshalError.Error` | `func (e *MarshalError) Error() string` | Implements `error`; includes the field name and message |

`MarshalError`'s fields are plain values; it has no `Unwrap` method, so there is no underlying error to unwrap.

### TypeError

Per-field error aggregate for struct mapping (checker `IsTypeError(err error) bool`):

| Member | Type/Signature | Description |
|--------|----------------|-------------|
| `TypeError.Errors` | `[]error` | List of per-field failure errors |
| `TypeError.Error` | `func (e *TypeError) Error() string` | Implements `error`; with a single error it prints its message directly, with several it prints a `N field errors:` summary line first, then one line per item prefixed with a tab and `- ` |
| `TypeError.Unwrap` | `func (e *TypeError) Unwrap() []error` | Returns the per-field errors for `errors.Is` / `errors.As` |

**Aggregate semantics:** the fill direction (`UnmarshalInto`/`ParseInto`) is a partial fill: every field is processed, fields other than the failing ones are assigned as usual, and all failures are aggregated into one `*TypeError` instead of aborting at the first failure (mirroring yaml.v3's `TypeError`). The export direction (`MarshalStruct`) likewise processes field by field and aggregates failures, but **returns no map on error** (all-or-nothing) — the two directions differ; do not conflate them.

Division of labor with `MarshalError`: a `*MarshalError` is a fatal failure (bare returns only for top-level direct failures; circular references, nesting beyond 100 levels) and does not aggregate field errors; a **single field error** surfaced through `TypeError.Unwrap` may itself be a `*MarshalError`, in which case both `IsTypeError` and `IsMarshalError` are true.

Example:

```go
var typeErr *env.TypeError
if errors.As(err, &typeErr) {
    for _, fieldErr := range typeErr.Errors {
        fmt.Println("Field failed: ", fieldErr)
    }
}
```

## Predefined Variables

### DefaultForbiddenKeys

The built-in forbidden key list, preventing system-critical variables from being modified:

:::warning
This list corresponds to the library-internal variable `defaultForbiddenKeysSlice` (unexported); it cannot be accessed under a name like `env.DefaultForbiddenKeys`. The table below is the complete list used internally, for reference.
:::

| Category | Forbidden keys |
|----------|----------------|
| System paths | `PATH` |
| Dynamic linker (Linux) | `LD_PRELOAD`, `LD_PRELOAD_32`, `LD_PRELOAD_64`, `LD_LIBRARY_PATH`, `LD_LIBRARY_PATH_32`, `LD_LIBRARY_PATH_64`, `LD_AUDIT`, `LD_DEBUG` |
| macOS | `DYLD_INSERT_LIBRARIES`, `DYLD_LIBRARY_PATH` |
| Windows | `COMSPEC`, `PATHEXT`, `SYSTEMROOT`, `WINDIR` |
| Shell | `SHELL`, `ENV`, `BASH_ENV`, `IFS`, `PS4`, `SHELLOPTS`, `BASHOPTS` |
| Python | `PYTHONPATH`, `PYTHONSTARTUP`, `PYTHONINSPECT` |
| Node.js | `NODE_PATH`, `NODE_OPTIONS` |
| Ruby | `RUBYLIB`, `RUBYOPT`, `GEM_PATH`, `GEM_HOME` |
| Perl | `PERL5OPT`, `PERL5LIB` |
| JVM | `JAVA_TOOL_OPTIONS`, `JDK_JAVA_OPTIONS`, `_JAVA_OPTIONS`, `CLASSPATH` |
| Rust | `RUSTFLAGS` |
| Git | `GIT_CONFIG_COUNT`, `GIT_PROXY_COMMAND` |

**Risk notes:**

| Key | Risk | Description |
|-----|------|-------------|
| `PATH` | Command hijacking | Alters the command search path |
| `LD_PRELOAD` | Library injection | Preloads a malicious shared library |
| `LD_LIBRARY_PATH` | Library hijacking | Alters the library search path |
| `DYLD_INSERT_LIBRARIES` | Library injection | macOS library injection |
| `COMSPEC` | Command hijacking | Overrides the Windows command interpreter path |
| `PATHEXT` | Command hijacking | Tampering with Windows executable extensions |
| `SYSTEMROOT` | System damage | Tampering with the Windows system root |
| `WINDIR` | System damage | Tampering with the Windows directory |
| `PYTHONPATH` | Module hijacking | Python module search path |
| `IFS` | Parsing attacks | Alters the field separator |

**Usage example:**

```go
// Setting a forbidden key returns a *SecurityError
err := loader.Set("PATH", "/malicious/path")
if errors.Is(err, env.ErrSecurityViolation) {
    // key is forbidden
}

// Add extra forbidden keys
cfg := env.DefaultConfig()
cfg.ForbiddenKeys = []string{"MY_SENSITIVE_VAR"}
```

### SensitiveKeyPatterns

Sensitive key pattern list, used to auto-detect sensitive configuration. Matching is case-insensitive.

:::warning
The sensitive pattern list is the library-internal variable `internal.Patterns`; it is not exported from the env package and can only be used indirectly through the `IsSensitiveKey()` function. The table below lists the main categories, for reference.
:::

**Main sensitive pattern categories:**

| Category | Example patterns |
|----------|------------------|
| Authentication and authorization | `PASSWORD`, `PASSWD`, `SECRET`, `TOKEN`, `AUTH`, `CREDENTIAL`, `PASSPHRASE`, `SESSION`, `COOKIE`, `PWD`, `USERNAME` |
| API and keys | `API_KEY`, `APIKEY`, `ACCESS_KEY`, `SECRET_KEY`, `PRIVATE_KEY`, `PUBLIC_KEY`, `KEYSTORE` |
| Crypto and security | `PRIVATE`, `ENCRYPTION_KEY`, `ENCRYPT_KEY`, `DECRYPT_KEY`, `SIGNING_KEY`, `SIGN_KEY`, `VERIFY_KEY`, `CERT`, `SALT`, `NONCE` |
| Finance and PII | `SSN`, `SOCIAL_SECURITY`, `CREDIT_CARD`, `CARD_NUMBER`, `CVV`, `CVC`, `CCV`, `PAN` |
| Cryptocurrency | `MNEMONIC`, `SEED`, `RECOVERY`, `WALLET`, `PRIVATE_ADDRESS` |
| Database | `CONNECTION_STRING`, `CONN_STRING`, `DATABASE_URL`, `DB_PASSWORD`, `DSN` |
| Cloud services | `AWS_SECRET`, `AZURE_KEY`, `GCP_KEY`, `SERVICE_ACCOUNT` |

**Matching rules:**
- a key containing any pattern is treated as sensitive (substring match)
- exception: the short patterns `AUTH`, `PAN`, `PWD`, `USERNAME` match only at **identifier boundaries** (SEC-06)
- boundary detection looks only at letters and digits; underscores count as boundaries. `DB_AUTH`, `AUTH_TOKEN`, `MYSQL_PWD` match; `AUTHOR`, `AUTHORITY`, `COMPANY` do not

**Usage example:**

```go
// Check whether a key is sensitive
if env.IsSensitiveKey("DB_PASSWORD") {
    // handle it the secure way
    secret := env.GetSecure("DB_PASSWORD")
    if secret != nil {
        defer secret.Release()
    }
}
```

### DefaultKeyPattern

The default key-name validation pattern:

```go
var DefaultKeyPattern *regexp.Regexp = nil
```

:::tip Performance
A `nil` value enables the fast byte-level validation (roughly 10x faster than a regex). The built-in rule is equivalent to `^[A-Za-z][A-Za-z0-9_]*$`: starts with a letter, contains only letters, digits, and underscores.

It is a process-global variable read by `New()` without locking. Assign it during program initialization; do not change it after the package is in concurrent use.
:::

**Custom pattern:**

```go
import "regexp"

cfg := env.DefaultConfig()
// only upper-case-initial keys are allowed
cfg.KeyPattern = regexp.MustCompile(`^[A-Z][A-Z0-9_]{1,63}$`)
```

## Security Utility Functions

The complete signatures, parameters, and examples of the six security utility functions — `IsSensitiveKey`, `MaskValue`, `MaskKey`, `MaskSensitiveInString`, `SanitizeForLog`, and `ClearBytes` — are maintained in one place under [Security Utility Functions in the SecureValue API](./secure-value#security-utility-functions). Quick division of labor:

| Function | Purpose |
|----------|---------|
| `IsSensitiveKey` | Whether a key name is sensitive |
| `MaskValue` | Mask a value depending on key sensitivity |
| `MaskKey` | Mask a key name (always `[MASKED]`) |
| `SanitizeForLog` | Sanitize for logs, masking sensitive values in `key=value` and `key: value` |
| `MaskSensitiveInString` | Truncate long strings, then sanitize for logs |
| `ClearBytes` | Securely zero a byte slice |

## FileFormat Constants

The file format type:

```go
type FileFormat int

const (
    FormatAuto  FileFormat = iota  // auto-detect
    FormatEnv                      // .env format
    FormatJSON                     // JSON format
    FormatYAML                     // YAML format
)
```

Usage example:

```go
// Detect the format
format := env.DetectFormat("config.json")  // FormatJSON

// Serialize in a given format
data, _ := env.Marshal(cfg, env.FormatJSON)

// Format string
fmt.Println(format.String())  // "json"
```

## Error Checking Patterns

### errors.Is pattern

Checking sentinel errors:

```go
err := loader.LoadFiles(".env")

switch {
case errors.Is(err, env.ErrFileNotFound):
    // file not found
case errors.Is(err, env.ErrFileTooLarge):
    // file too large
case errors.Is(err, env.ErrSecurityViolation):
    // forbidden key
case errors.Is(err, env.ErrClosed):
    // loader is closed
}
```

### errors.As pattern

Extracting detailed error information:

```go
err := loader.LoadFiles(".env")

var parseErr *env.ParseError
if errors.As(err, &parseErr) {
    fmt.Printf("Parse error at %s line %d\n", parseErr.File, parseErr.Line)
}

var fileErr *env.FileError
if errors.As(err, &fileErr) {
    fmt.Printf("File %s size %d exceeds limit %d\n",
        fileErr.Path, fileErr.Size, fileErr.Limit)
}

var secErr *env.SecurityError
if errors.As(err, &secErr) {
    fmt.Printf("Security error: %s - %s\n", secErr.Action, secErr.Reason)
}
```

## Complete Error Handling Example

```go
package main

import (
	"errors"
	"log"

	"github.com/cybergodev/env"
)

func main() {
	cfg := env.ProductionConfig()
	cfg.FailOnMissingFile = true

	loader, err := env.New(cfg)
	if err != nil {
		log.Fatal(err)
	}
	defer loader.Close()

	err = loader.LoadFiles(".env")
	if err != nil {
		switch {
		case errors.Is(err, env.ErrFileNotFound):
			log.Fatal("config file not found")

		case errors.Is(err, env.ErrFileTooLarge):
			log.Fatal("config file too large")

		case errors.Is(err, env.ErrClosed):
			log.Fatal("loader is closed")

		default:
			var parseErr *env.ParseError
			if errors.As(err, &parseErr) {
				log.Fatalf("Parse error %s:%d - %v",
					parseErr.File, parseErr.Line, parseErr.Err)
			}

			var fileErr *env.FileError
			if errors.As(err, &fileErr) {
				log.Fatalf("File error %s - %v", fileErr.Path, fileErr.Err)
			}

			var secErr *env.SecurityError
			if errors.As(err, &secErr) {
				log.Fatalf("Security error: %s - %s", secErr.Action, secErr.Reason)
			}

			var jsonErr *env.JSONError
			if errors.As(err, &jsonErr) {
				log.Fatalf("JSON error %s: %s", jsonErr.Path, jsonErr.Message)
			}

			var yamlErr *env.YAMLError
			if errors.As(err, &yamlErr) {
				log.Fatalf("YAML error %s:%d:%d - %s",
					yamlErr.Path, yamlErr.Line, yamlErr.Column, yamlErr.Message)
			}

			log.Fatal(err)
		}
	}

	// Check required keys
	if err := loader.Validate(); err != nil {
		var valErr *env.ValidationError
		if errors.As(err, &valErr) {
			log.Fatalf("Validation failed: %s - %s", valErr.Field, valErr.Message)
		}
		log.Fatal(err)
	}
}
```

## Related Documentation

- [SecureValue API](./secure-value) - full API of the security utility functions
- [Config API](./config) - configuration options and limits
- [Security Overview](../security/) - security architecture and core features
- [Production Checklist](../security/production-checklist) - pre-launch security checks
