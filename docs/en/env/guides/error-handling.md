---
sidebar_label: "Error Handling"
title: "Error Handling - CyberGo env | Sentinel Errors and Recovery"
description: "CyberGo env error handling guide: errors.Is for sentinel errors, errors.As context from ParseError and SecurityError, Unwrap tracing, recovery strategies."
sidebar_position: 5
---

# Error Handling

env's error system has two layers: sentinel errors are matched with `errors.Is`, and structured error types give up their context through `errors.As`.

## Sentinel Errors

### File Errors

```go
var (
    ErrFileNotFound  = errors.New("file not found")
    ErrFileTooLarge  = errors.New("file exceeds maximum size limit")
)
```

**Usage example:**

```go
err := loader.LoadFiles(".env")
if errors.Is(err, env.ErrFileNotFound) {
    log.Println("Configuration file not found")
}
if errors.Is(err, env.ErrFileTooLarge) {
    log.Println("Configuration file too large")
}
```

### Parse Errors

```go
var (
    ErrLineTooLong  = errors.New("line exceeds maximum length limit")
    ErrInvalidKey   = errors.New("invalid key format")
    ErrDuplicateKey = errors.New("duplicate key encountered")
)
```

`ErrDuplicateKey` is returned for a duplicate key within one document when `DuplicateKeyPolicy = DuplicateKeyError`; two different YAML/JSON paths that flatten to the same key name trigger it as well.

### Security Errors

```go
var (
    ErrForbiddenKey      = errors.New("key is forbidden for security reasons")
    ErrSecurityViolation = errors.New("security policy violation")
    ErrInvalidValue      = errors.New("invalid value content")
)
```

**Forbidden key check (actually returns `*SecurityError`, matching both `ErrSecurityViolation` and the more specific `ErrForbiddenKey`):**

```go
err := loader.Set("PATH", "/malicious")
if errors.Is(err, env.ErrSecurityViolation) {
    log.Println("Attempted to set a forbidden key")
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
var (
    ErrClosed             = errors.New("loader has been closed")
    ErrInvalidConfig      = errors.New("invalid configuration")
    ErrAlreadyInitialized = errors.New("default loader already initialized")
    ErrNotInitialized     = errors.New("default loader not initialized; call Load() first")
    ErrMissingRequired    = errors.New("required key is missing")
)
```

**How to check:**

```go
// Check whether the loader has been closed
if errors.Is(err, env.ErrClosed) {
    // the loader has been closed (or loader is nil)
}

// Check whether the default loader has been initialized
if errors.Is(err, env.ErrAlreadyInitialized) {
    // the default loader already exists; Load() cannot be called again
}

// Check whether the default loader is not initialized
if errors.Is(err, env.ErrNotInitialized) {
    // env.Load() or env.LoadWithConfig() must be called first
    // Affected package-level functions: Set, Delete, Validate, ParseInto
}

// Check for missing required keys: errors.Is matches ErrMissingRequired,
// and errors.As reaches the missing-key list in *ValidationError (Rule=="required")
if errors.Is(err, env.ErrMissingRequired) {
    var valErr *env.ValidationError
    if errors.As(err, &valErr) {
        // valErr.Message contains the list of missing keys
    }
}
```

When the configuration is invalid, `New()` returns `ErrInvalidConfig` with the specific validation error wrapped into the error chain, so `errors.Is` matches it directly.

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

:::tip Solution
Implement the `Validator` interface (the three methods ValidateKey, ValidateValue, and ValidateRequired) instead of only `KeyValidator`.
:::

## Structured Error Types

### ParseError

A parse error that carries location information:

```go
type ParseError struct {
    File    string  // File name
    Line    int     // Line number
    Content string  // Error content
    Err     error   // Original error
}
```

**Usage example:**

```go
err := loader.LoadFiles(".env")

var parseErr *env.ParseError
if errors.As(err, &parseErr) {
    log.Printf("Parse error %s:%d - %s\n",
        parseErr.File, parseErr.Line, parseErr.Err)
    // Output: Parse error .env:15 - invalid key format
}
```

### FileError

A file operation error:

```go
type FileError struct {
    Path  string  // File path
    Op    string  // Operation
    Err   error   // Original error
    Size  int64   // File size
    Limit int64   // Limit
}
```

**Usage example:**

```go
var fileErr *env.FileError
if errors.As(err, &fileErr) {
    if fileErr.Size > 0 {
        log.Printf("File %s size %d exceeds limit %d\n",
            fileErr.Path, fileErr.Size, fileErr.Limit)
    }
}
```

### SecurityError

A security error:

```go
type SecurityError struct {
    Action  string  // Operation
    Reason  string  // Reason
    Key     string  // Key name
    Details string  // Details
}
```

**Usage example:**

```go
var secErr *env.SecurityError
if errors.As(err, &secErr) {
    log.Printf("Security error: %s - %s (key: %s)\n",
        secErr.Action, secErr.Reason, secErr.Key)
}
```

### ValidationError

A validation error:

```go
type ValidationError struct {
    Field   string  // Field name
    Value   string  // Value
    Rule    string  // Rule
    Message string  // Message
}
```

**Usage example:**

```go
var valErr *env.ValidationError
if errors.As(err, &valErr) {
    log.Printf("Validation failed: field %s - %s\n", valErr.Field, valErr.Message)
}
```

### ExpansionError

A variable expansion error:

```go
type ExpansionError struct {
    Key   string             // Key name
    Depth int                // Current depth
    Limit int                // Limit
    Chain string             // Expansion chain
    Kind  ExpansionErrorKind // Error reason category (zero value = depth/cycle)
}
```

**Usage example:**

```go
var expErr *env.ExpansionError
if errors.As(err, &expErr) {
    log.Printf("Expansion depth exceeded: %s (chain: %s)\n", expErr.Key, expErr.Chain)
}
```

### JSONError

A JSON parse error:

```go
type JSONError struct {
    Path    string  // Path within the JSON document (error location)
    Message string  // Error message
    Err     error   // Original error
}
```

**Usage example:**

```go
var jsonErr *env.JSONError
if errors.As(err, &jsonErr) {
    log.Printf("JSON error %s: %s\n", jsonErr.Path, jsonErr.Message)
}
```

### YAMLError

A YAML parse error:

```go
type YAMLError struct {
    Path    string  // Path within the YAML document (error location)
    Line    int     // Line number
    Column  int     // Column number
    Message string  // Error message
    Err     error   // Original error
}
```

**Usage example:**

```go
var yamlErr *env.YAMLError
if errors.As(err, &yamlErr) {
    log.Printf("YAML error %s:%d:%d - %s\n",
        yamlErr.Path, yamlErr.Line, yamlErr.Column, yamlErr.Message)
}
```

### MarshalError

A marshaling/unmarshaling error:

```go
type MarshalError struct {
    Field   string  // Field name
    Message string  // Error message
}
```

**Usage example:**

```go
_, err := env.MarshalStruct(invalidData)
if err != nil && env.IsMarshalError(err) {
    var marshalErr *env.MarshalError
    if errors.As(err, &marshalErr) {
        log.Printf("Serialization error: field %s - %s\n", marshalErr.Field, marshalErr.Message)
    }
}
```

## Error Handling Patterns

### Matching Sentinel Errors with errors.Is

`errors.Is` only classifies, which makes it the right dispatch condition in a `switch` over sentinels such as `ErrFileNotFound`, `ErrFileTooLarge`, and `ErrSecurityViolation`. For the complete branch set see [Combined Handling](#combined-handling).

### Reading Structured Error Fields

`errors.As` tries types one by one; once one matches, you can read that type's fields (`*ParseError` for file and line, `*FileError` for path and size, `*SecurityError` for action and reason). The full form merged with sentinel branches is in [Combined Handling](#combined-handling); the field list for each type is in [Complete Error Type Reference](#complete-error-type-reference).

### Combined Handling

Dispatch on the sentinel errors first, then use `errors.As` for the structured fields when you need details:

```go
func handleLoadError(err error) {
    if err == nil {
        return
    }

    // Check sentinel errors first
    switch {
    case errors.Is(err, env.ErrFileNotFound):
        log.Println("Warning: configuration file not found")
        return

    case errors.Is(err, env.ErrFileTooLarge):
        var fileErr *env.FileError
        errors.As(err, &fileErr)
        // Size is filled only by the Stat pre-check and is 0 when the limit is
        // exceeded during reading; check it before printing
        if fileErr != nil && fileErr.Size > 0 {
            log.Fatalf("File %s too large (%d > %d)",
                fileErr.Path, fileErr.Size, fileErr.Limit)
        }

    case errors.Is(err, env.ErrSecurityViolation):
        log.Fatal("Forbidden key detected")
    }

    // Then check structured errors
    var parseErr *env.ParseError
    if errors.As(err, &parseErr) {
        log.Fatalf("Parse error %s:%d - %v",
            parseErr.File, parseErr.Line, parseErr.Err)
    }

    var secErr *env.SecurityError
    if errors.As(err, &secErr) {
        log.Fatalf("Security error: %s", secErr.Reason)
    }

    // Invalid key format (actually returns *ValidationError, Field=="key")
    var valErr *env.ValidationError
    if errors.As(err, &valErr) && valErr.Field == "key" {
        log.Fatalf("Invalid key detected: %s", valErr.Message)
    }

    // Unknown error
    log.Fatalf("Error: %v", err)
}
```

## Recovery Patterns

### Falling Back to Defaults

Use built-in defaults when the configuration file is missing; every other error stays fatal. The example below disables `Filenames` auto-loading, loads explicitly via `LoadFiles`, and handles `ErrFileNotFound` on its own:

```go
func loadConfig() *Config {
    cfg := env.ProductionConfig()
    cfg.Filenames = nil
    loader, err := env.New(cfg)
    if err != nil {
        log.Printf("Config error: %v, using default config", err)
        return defaultConfig()
    }
    defer loader.Close()

    err = loader.LoadFiles(".env")
    if err != nil {
        if errors.Is(err, env.ErrFileNotFound) {
            log.Println("Configuration file not found, using defaults")
            return defaultConfig()
        }
        log.Fatalf("Load failed: %v", err)
    }

    if err := loader.Validate(); err != nil {
        log.Fatalf("Validation failed: %v", err)
    }

    return parseConfig(loader)
}
```

:::tip ProductionConfig audit behavior
`ProductionConfig` enables auditing by default (`AuditEnabled=true`). Without an `AuditHandler` configured, events are written to stderr with an `[AUDIT]` prefix; set `cfg.AuditHandler` explicitly when they need to be persisted. See [Audit Logging](./audit-logging) for the setup and [Production Checklist](../security/production-checklist) for verifying the events reach disk.
:::

### Retry Pattern

By default (`FailOnMissingFile=false`), `LoadFiles` **silently skips** missing files, which makes the `ErrFileNotFound` branch unreachable. To retry missing files, set `FailOnMissingFile` to `true` first (the `ProductionConfig` preset already enables it):

```go
func loadWithRetry(filenames []string, maxRetries int) error {
    cfg := env.DefaultConfig()
    cfg.Filenames = nil
    cfg.FailOnMissingFile = true // missing files return ErrFileNotFound instead of being silently skipped
    loader, err := env.New(cfg)
    if err != nil {
        return err
    }
    defer loader.Close()

    for i := 0; i < maxRetries; i++ {
        err := loader.LoadFiles(filenames...)
        if err == nil {
            return nil
        }

        if errors.Is(err, env.ErrFileNotFound) {
            time.Sleep(time.Second * time.Duration(i+1))
            continue
        }

        return err
    }

    return errors.New("max retries exceeded")
}
```

The backoff above is linear (retry `i` waits `i+1` seconds), and only `ErrFileNotFound` is retried; oversized files, parse failures, and other errors return immediately.

## Complete Example

The program below assembles the earlier snippets into something runnable; `handleLoadError` keeps only the two branches this program needs, and the full dispatch is in [Combined Handling](#combined-handling).

```go
package main

import (
	"errors"
	"log"

	"github.com/cybergodev/env"
)

func main() {
	cfg := env.ProductionConfig()
	cfg.Filenames = nil
	cfg.FailOnMissingFile = true
	cfg.RequiredKeys = []string{"DB_HOST", "API_KEY"}

	loader, err := env.New(cfg)
	if err != nil {
		log.Fatal(err)
	}
	defer loader.Close()

	err = loader.LoadFiles(".env")
	if err != nil {
		handleLoadError(err)
	}

	if err := loader.Validate(); err != nil {
		handleValidationError(err)
	}

	log.Println("Configuration loaded successfully")
}

// For the full dispatch (sentinel + structured errors) see the Combined
// Handling section; only the minimal branches this program needs are kept.
func handleLoadError(err error) {
	switch {
	case errors.Is(err, env.ErrFileNotFound):
		log.Fatal("Configuration file not found")

	case errors.Is(err, env.ErrFileTooLarge):
		var fileErr *env.FileError
		errors.As(err, &fileErr)
		// Size is filled only by the Stat pre-check and is 0 when the limit is
		// exceeded during reading; check it before printing
		if fileErr != nil && fileErr.Size > 0 {
			log.Fatalf("File too large: %s (%d bytes)", fileErr.Path, fileErr.Size)
		}
	}

	log.Fatalf("Load failed: %v", err)
}

func handleValidationError(err error) {
	var valErr *env.ValidationError
	if errors.As(err, &valErr) {
		if valErr.Rule == "required" {
			// Missing required keys: valErr.Message contains the list of missing keys
			log.Fatalf("Missing required keys: %s", valErr.Message)
		}
		log.Fatalf("Validation failed: %s - %s", valErr.Field, valErr.Message)
	}

	log.Fatalf("Validation failed: %v", err)
}
```

## Complete Error Type Reference

`errors.As` extracts every structured error type and fills in its fields:

| Type | Scenario | Key information |
|------|----------|-----------------|
| `ParseError` | File parsing failure | File name, line, content (sanitized) |
| `ValidationError` | Config/key/value validation failure | Field, rule, message |
| `SecurityError` | Security policy violation (forbidden keys, path checks, etc.) | Violation details |
| `FileError` | File operation failure | Path, operation, size/limit |
| `ExpansionError` | Variable expansion failure | `Kind` (failure reason category) |
| `JSONError` | JSON parsing failure | Location information |
| `YAMLError` | YAML parsing failure | Location information |
| `MarshalError` | Marshaling/unmarshaling failure | Operation and cause |

### ExpansionErrorKind

The `Kind` field of `ExpansionError` distinguishes two failure classes:

| Constant | Meaning |
|----------|---------|
| `ExpansionDepthKind` | Recursion depth exceeded or a cycle detected |
| `ExpansionRequiredKind` | The variable referenced by `${VAR:?message}` is unset |

### ErrAuditFailed

When `AuditFailClosed` is enabled and an audit event is lost (the handler errors, panics, or the channel is full), the operation that produced the event returns `ErrAuditFailed` instead of succeeding silently; see [Audit Logging](./audit-logging) for the full semantics.

### Helper Predicates

`IsMarshalError(err)` uses `errors.As` to report whether an error is a `*MarshalError`, so no manual assertion is needed.

## Related Documentation

- [Constants & Errors](../api-reference/constants) - complete error list
- [Config API](../api-reference/config) - configuration limit settings
- [Security Overview](../security/) - security error handling
