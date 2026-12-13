---
sidebar_label: "Security Overview"
title: "Security Overview - CyberGo JSON | Validation & Limits"
description: "CyberGo JSON security: deep nesting, oversized input, traversal, and injection payloads are blocked by default; SecurityConfig enables FullSecurityScan."
sidebar_position: 10
---

# Security Overview

JSON input carries four risk classes: resource exhaustion, path traversal, injection payloads, and sensitive-data leakage. The library blocks the first three by default and provides defenses on the cache side and the error-output side for the fourth.

## Common Security Risks

### 1. Resource Exhaustion Attacks

Maliciously crafted JSON exhausts resources in three shapes: excessive nesting (stack overflow), oversized single values (memory), or flat ultra-wide objects/arrays (millions of keys).

**Minimal reproduction** (the library blocks deep nesting and oversized input by default):

```go
package main

import (
	"fmt"
	"strings"

	"github.com/cybergodev/json"
)

func main() {
	// 5000 levels of nesting, above the default cap of 200 (DefaultMaxNestingDepth)
	// and SecurityConfig's 30
	deep := strings.Repeat(`{"a":`, 5000) + `1` + strings.Repeat(`}`, 5000)

	p, err := json.New(json.SecurityConfig()) // Nesting cap tightened to 30
	if err != nil {
		panic(err)
	}
	defer p.Close()

	_, err = p.Get(deep, "a")
	fmt.Printf("Deep nesting blocked: %t\n", err != nil)
	// Output: Deep nesting blocked: true
}
```

**Protective measures:**

```go
cfg := json.DefaultConfig()
cfg.MaxNestingDepthSecurity = 50       // Limit nesting depth (default 200; >200 clamps back to 200, ≤0 falls back to the default)
cfg.MaxJSONSize = 10 * 1024 * 1024     // Limit JSON size (default 100MB)
cfg.MaxObjectKeys = 5000               // Limit keys per object (default 100000)
cfg.MaxArrayElements = 5000            // Limit elements per array (default 100000)
```

`MaxPathDepth` and `MaxSecurityValidationSize` are reserved fields that do not change behavior today (see the field overview below).

The effective path limits are fixed: paths longer than 5000 bytes return `ErrInvalidPath`, and more than 100 segments returns the parse error `path too deep`.

Use the [`json.SecurityConfig()`](./production-checklist#checklist-template) preset instead of setting fields by hand — it tightens the size, depth, key-count, and element-count caps for untrusted input and enables the full scan.

### 2. Path Traversal Attacks

A malicious path reaches data outside the intended scope. Both path kinds have built-in protection: **file paths** (`LoadFromFile`/`SaveToFile`, etc.) are **unconditionally** checked for traversal, symlinks, platform restrictions, and system directories at read/write time; **JSON paths** (`Get`/`Set`, etc.) reject `..`, URL-encoded bypasses, zero-width characters, and other injection patterns.

**Minimal reproduction** (both path kinds blocked by default):

```go
package main

import (
	"fmt"

	"github.com/cybergodev/json"
)

func main() {
	p, err := json.New()
	if err != nil {
		panic(err)
	}
	defer p.Close()

	// File path: NFC normalization + recursive URL decoding first, then traversal-pattern detection
	_, err = p.LoadFromFile("../../../etc/passwd")
	fmt.Printf("File path traversal blocked: %t\n", err != nil)

	// JSON path: reject "..", URL encoding, and zero-width character injection
	_, err = p.Get(`{"data": 1}`, "../../etc/passwd")
	fmt.Printf("JSON path traversal blocked: %t\n", err != nil)
	// Output:
	// File path traversal blocked: true
	// JSON path traversal blocked: true
}
```

**Protective measures:**

```go
// Validate user-supplied paths
func safePath(path string) bool {
    // Disallow special characters
    if strings.ContainsAny(path, `<>:"|\`) {
        return false
    }
    return true
}
```

Keep a path allowlist at the application layer as well; the library's built-in validation covers encoded-confusion bypasses.

### 3. JSON Injection

Malicious data can break JSON structure, or carry payloads like `<script>` or `__proto__` into downstream systems. By default the library scans all input for dangerous patterns (case-insensitive + word-boundary context checks, with no word-boundary exemption for the critical patterns) and rejects on any hit.

**Minimal reproduction** (blocked by default, no configuration needed):

```go
package main

import (
	"fmt"

	"github.com/cybergodev/json"
)

func main() {
	p, err := json.New()
	if err != nil {
		panic(err)
	}
	defer p.Close()

	payloads := []string{
		`{"name": "Alice", "bio": "<script>alert(1)</script>"}`, // XSS
		`{"__proto__": {"isAdmin": true}}`,                      // prototype pollution
	}
	for i, in := range payloads {
		_, err := p.Get(in, ".")
		fmt.Printf("Payload %d blocked: %v\n", i+1, err != nil)
	}
	// Output:
	// Payload 1 blocked: true
	// Payload 2 blocked: true
}
```

For the full built-in pattern list see [Security Mode](./security-mode#built-in-dangerous-patterns).

**Protective measures:**

```go
// Always serialize with the library functions; never concatenate strings
data := map[string]any{
    "user": userInput, // escaped automatically by the library
}
bytes, _ := json.Marshal(data)
```

### 4. Sensitive Data Leaks

Logs and error messages are the usual exit point for sensitive data. The library builds a defense into the cache side: results containing sensitive patterns (`password`, `token`, `api_key`, `ssn`, `aws_secret`, etc.) are **not written to the operation cache**, preventing sensitive data from lingering; the doc comment on `HookContext.JSONStr` also warns against logging raw input.

**Protective measures** (delete sensitive fields via a Hook before returning):

```go
// Filter sensitive fields with a custom Hook
type FilterFieldsHook struct {
    fields map[string]bool
}

func (h *FilterFieldsHook) Before(ctx json.HookContext) error {
    return nil
}

func (h *FilterFieldsHook) After(ctx json.HookContext, result any, err error) (any, error) {
    if m, ok := result.(map[string]any); ok {
        for field := range h.fields {
            delete(m, field)
        }
    }
    return result, err
}

cfg := json.DefaultConfig()
cfg.AddHook(&FilterFieldsHook{fields: map[string]bool{
    "password": true,
    "token":    true,
    "secret":   true,
}})
```

For runnable, production-ready code see [Production Checklist - Sensitive Data Handling](./production-checklist#sensitive-data-handling).

## Security Configuration Advice

### Security-Related Config Fields Overview

These limits have no separate aggregate type — they are provided directly as `Config` fields. The table lists values under the two common configurations and the error each one raises:

| Config field | `DefaultConfig()` default | `SecurityConfig()` preset | Error triggered |
|--------------|---------------------------|---------------------------|-----------------|
| `MaxJSONSize` | 100MB (`DefaultMaxJSONSize`) | 10MB | `ErrSizeLimit` |
| `MaxNestingDepthSecurity` | 200 (`DefaultMaxNestingDepth`) | 30 | `ErrDepthLimit` |
| `MaxPathDepth` | 50 (`DefaultMaxPathDepth`) | 50 (inherited default) | none — reserved field, no behavior today |
| `MaxBatchSize` | 2000 (`DefaultMaxBatchSize`) | 2000 | `ErrSizeLimit` |
| `MaxObjectKeys` | 100000 (`DefaultMaxObjectKeys`) | 5000 | `ErrSizeLimit` |
| `MaxArrayElements` | 100000 (`DefaultMaxArrayElements`) | 5000 | `ErrSizeLimit` |
| `MaxSecurityValidationSize` | 10MB (`DefaultMaxSecuritySize`) | 10MB | none — reserved field, does not change scanning |
| `FullSecurityScan` | `false` (tiered optimized scanning) | `true` (full scan) | — |

`MaxPathDepth` and `MaxSecurityValidationSize` only participate in config cache keying and in `Config.Validate` clamping; they do not affect any parsing or scanning behavior.

The effective limits are fixed: a path longer than 5000 bytes returns `ErrInvalidPath`, and more than 100 segments returns the parse error `path too deep`. Security scanning runs in full for inputs under 4KB; at 4KB and above it switches to a 32KB rolling window covering every byte, samples suspicious-character density in the 4KB regions at the beginning, middle, and end, and falls back to a full scan when the density is too high.

For these fields, `Config.Validate` treats values ≤0 as unset and resolves them to the default, and clamps values above the maximum back down (`MaxNestingDepthSecurity` caps at 200, `MaxObjectKeys` at 100000); explicit positive values are kept as-is. `ValidateWithWarnings` reports the adjustments.

### Dangerous Pattern Management

The library ships default dangerous-pattern detection and also supports registering, unregistering, and querying custom patterns.

Custom patterns are uniformly expressed with the `DangerousPattern` struct (`Pattern` detection substring, matched case-insensitively with word-boundary context checks; `Name` risk description; `Level` severity), with two registration routes: **global registration** (the `RegisterDangerousPattern`/`UnregisterDangerousPattern`/`ListDangerousPatterns` package-level functions, effective for all Processors) and **Config append** (the `AddDangerousPattern` method or the `AdditionalDangerousPatterns` field, affecting only Processors created with that Config).

The struct fields, function signatures, and the "Global registration vs Config append" comparison table are maintained in [Security Mode - Custom Pattern Registration](./security-mode#custom-pattern-registration).

#### Dangerous Pattern Levels

| Constant | Type | Value | Description |
|----------|------|-------|-------------|
| `PatternLevelCritical` | `PatternLevel` | `0` | Critical level; semantically always blocks |
| `PatternLevelWarning` | `PatternLevel` | `1` | Warning level; semantically blocks in strict mode |
| `PatternLevelInfo` | `PatternLevel` | `2` | Info level; semantically logs only |

::: warning Actual blocking behavior of levels
The current pattern-scanning implementation rejects the operation on **any hit** (one that passes the word-boundary context check); the `Level` field does not change blocking behavior and serves as semantic labeling only (to distinguish severity in audits and logs). See [Security Mode - PatternLevel behavior matrix](./security-mode#patternlevel-behavior-matrix).
:::

::: tip
`PatternLevel`'s `String()` method returns the corresponding string form (`"critical"`, `"warning"`, `"info"`), suitable for log output.
:::

#### Disabling Default Patterns

Use `Config.DisableDefaultPatterns` to disable the built-in default patterns:

```go
cfg := json.DefaultConfig()
cfg.DisableDefaultPatterns = true // Disable the built-in default patterns
```

::: warning
With `DisableDefaultPatterns=true`, every built-in pattern except the 3 critical patterns (`__proto__`, `constructor[`, `prototype.` — always enforced) is disabled. Although all built-in patterns are Critical level, what gets disabled depends only on whether a pattern is critical, not on its level.
:::

### Production Configuration

```go
func ProductionConfig() json.Config {
    cfg := json.SecurityConfig()
    cfg.AddHook(&AuditHook{logger: prodLogger})
    return cfg
}
```

### Development Configuration

```go
func DevelopmentConfig() json.Config {
    cfg := json.DefaultConfig()
    cfg.MaxNestingDepthSecurity = 100
    cfg.AddHook(json.LoggingHook(devLogger))
    return cfg
}
```

## Input Validation

### Custom Validation Hooks

::: warning <Badge type="danger" text="Deprecated" /> The `Validator` interface
The old approach of registering custom validators via the `Validator` interface (`Config.CustomValidators` / `Config.AddValidator`) is **deprecated** — registered validators are never executed. For pre-operation input checks use `AddHook` with the [`ValidationHook`](../extensions/hooks#validationhook) factory instead (a Before hook; returning an error aborts the operation); for structural validation use [`ValidateSchema`](../api-reference/schema).
:::

Use `ValidationHook` to validate input content before an operation (returning an error from the callback aborts that operation):

```go
// Register a validation hook: check the email field format
cfg := json.DefaultConfig()
cfg.AddHook(json.ValidationHook(func(jsonStr, path string) error {
    var data map[string]any
    if err := json.Unmarshal([]byte(jsonStr), &data); err != nil {
        return err
    }
    email, ok := data["email"].(string)
    if !ok {
        return nil
    }
    if !strings.Contains(email, "@") {
        return errors.New("invalid email format")
    }
    return nil
}))
```

### Schema Validation

Schema is a struct type usable for validating JSON structure:

```go
schema := &json.Schema{
    Type:     "object",
    Required: []string{"id", "name", "email"},
    Properties: map[string]*json.Schema{
        "id":    {Type: "string", Pattern: `^[a-zA-Z0-9]+$`},
        "name":  {Type: "string", MinLength: 1},
        "email": {Type: "string", Format: "email"},
        "age":   {Type: "number", Minimum: 0, Maximum: 150},
    },
}
```

## Error Handling

### Safe Error Messages

```go
val, err := json.Get(data, path)
if err != nil {
    // Do not expose internal error details
    return errors.New("invalid data format")
}
```

## Audit Logging

### Recording Key Operations

Use the `Hook` interface (`Before` returning `error`, `After` receiving `(HookContext, any, error)` and returning `(any, error)`) for audit logging:

```go
type AuditHook struct {
    logger *slog.Logger
}

func (h *AuditHook) Before(ctx json.HookContext) error {
    h.logger.Info("JSON operation started", "op", ctx.Operation, "path", ctx.Path)
    return nil
}

func (h *AuditHook) After(ctx json.HookContext, result any, err error) (any, error) {
    h.logger.Info("JSON operation completed", "op", ctx.Operation)
    return result, err
}
```

## See Also

- [Production Checklist](./production-checklist)
- [Config](../api-reference/config)
- [Schema Validation](../api-reference/schema)
