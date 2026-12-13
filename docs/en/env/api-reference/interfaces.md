---
sidebar_label: "Interfaces"
title: "Interfaces - CyberGo env | Core Interface Hierarchy"
description: "Fine-grained DI interfaces for CyberGo env: EnvLoader composite with EnvFileLoader, EnvGetter, EnvSetter, Validator, FullAuditLogger, EnvParser, FileSystem."
sidebar_position: 6
---

# Interfaces

The `env` library splits its interfaces into fine-grained, single-purpose contracts, so they can be injected and composed as needed.

## Core Interfaces

### EnvLoader

The complete loader interface, composing all sub-interfaces:

```go
type EnvLoader interface {
    EnvFileLoader
    EnvGetter
    EnvSetter
    EnvApplicator
    EnvCloser
}
```

---

### EnvFileLoader

The file loading interface:

```go
type EnvFileLoader interface {
    LoadFiles(filenames ...string) error
}
```

**Purpose:** scenarios that only need the ability to load files. The interface contains a single method, `EnvFileLoader.LoadFiles`.

```go
func loadConfig(loader env.EnvFileLoader) error {
    return loader.LoadFiles(".env")
}
```

---

### EnvGetter

The read access interface:

```go
type EnvGetter interface {
    GetString(key string, defaultValue ...string) string
    Lookup(key string) (string, bool)
    Keys() []string
    All() map[string]string
}
```

**Purpose:** read-only configuration access (the minimal interface). Four methods (qualified names):

| Method | Description |
|--------|-------------|
| `EnvGetter.GetString` | Read a string by key (with optional default) |
| `EnvGetter.Lookup` | Query by key, returning the value and whether it exists |
| `EnvGetter.Keys` | Return all key names |
| `EnvGetter.All` | Return a copy of all key/value pairs |

```go
func readConfig(getter env.EnvGetter) {
    host := getter.GetString("HOST", "localhost")
    value, exists := getter.Lookup("API_KEY")
    keys := getter.Keys()
}
```

:::warning
`GetInt`, `GetBool`, `GetUint64`, `GetFloat64`, `GetDuration`, `GetSecure`, and `Len` are **not** part of the `EnvGetter` interface. Those methods are implemented on the `*Loader` type and are not in the minimal interface.

When you need full read capability, use the `*Loader` type directly:

```go
func readFullConfig(loader *env.Loader) {
    port := loader.GetInt("PORT", 8080)      // ✓ available
    debug := loader.GetBool("DEBUG", false)  // ✓ available
    count := loader.Len()                     // ✓ available
}
```
:::

---

### EnvSetter

The write access interface:

```go
type EnvSetter interface {
    Set(key, value string) error
    Delete(key string) error
}
```

**Purpose:** scenarios that only need set/delete capability. Both methods return an error and carry operation semantics: `EnvSetter.Set` validates the key and value before writing; `EnvSetter.Delete` removes the key and reports errors. They differ from the corresponding `EnvStorage` methods, which are pure storage operations (no validation, no error).

```go
func updateConfig(setter env.EnvSetter) error {
    if err := setter.Set("KEY", "value"); err != nil {
        return err
    }
    return setter.Delete("TEMP_KEY")
}
```

---

### EnvApplicator

The apply-to-process-environment interface:

```go
type EnvApplicator interface {
    Apply() error
}
```

**Purpose:** writes loaded variables into the process environment; the single method is `EnvApplicator.Apply`.

```go
func applyToSystem(applicator env.EnvApplicator) error {
    return applicator.Apply()
}
```

---

### EnvCloser

The resource release interface:

```go
type EnvCloser interface {
    Close() error
}
```

**Purpose:** releases loader resources; the single method is `EnvCloser.Close`.

---

## Validation Interfaces

### Validator

The composite validation interface:

```go
type Validator interface {
    KeyValidator
    ValueValidator
    RequiredValidator
}
```

:::tip
`Validator` provides the `ValidateRequired` method through its embedded `RequiredValidator`. A custom validator implementing only `KeyValidator` returns `ErrValidateRequiredUnsupported` when `ValidateRequired` is called.
:::

---

### RequiredValidator

The required-key validation interface:

```go
type RequiredValidator interface {
    ValidateRequired(keys map[string]bool) error
}
```

Validates that all required keys exist. The single method is `RequiredValidator.ValidateRequired`.

---

### KeyValidator

The key validation interface:

```go
type KeyValidator interface {
    ValidateKey(key string) error
}
```

Validates that a key name conforms to the rules (length, format, forbidden keys, etc.). The single method is `KeyValidator.ValidateKey`.

---

### ValueValidator

The value validation interface:

```go
type ValueValidator interface {
    ValidateValue(value string) error
}
```

Validates that a value is safe (no null bytes, control characters, etc.). The single method is `ValueValidator.ValidateValue`.

---

## Audit Interfaces

### AuditLogger

The minimal audit logging interface (an alias of `internal.AuditLogger`):

```go
type AuditLogger interface {
    LogError(action AuditAction, key, errMsg string) error
}
```

**Purpose:** a minimal interface that keeps custom audit loggers easy to implement. The interface contains a single method, `AuditLogger.LogError`; use `FullAuditLogger` when you need full audit capability.

---

### FullAuditLogger

The extended audit logging interface, providing the full audit logging feature set:

```go
type FullAuditLogger interface {
    AuditLogger
    Log(action AuditAction, key, reason string, success bool) error
    LogWithFile(action AuditAction, key, file, reason string, success bool) error
    LogWithDuration(action AuditAction, key, reason string, success bool, duration time.Duration) error
    Close() error
}
```

**Purpose:** full audit logging capability. `ComponentFactory.Auditor()` returns this interface.

**Method descriptions:**

| Method | Purpose |
|--------|---------|
| `AuditLogger.LogError` | Inherited through the embedded `AuditLogger`; records error events |
| `FullAuditLogger.Log` | Records a general audit event |
| `FullAuditLogger.LogWithFile` | Records an event that includes file information |
| `FullAuditLogger.LogWithDuration` | Records an event that includes elapsed time |
| `FullAuditLogger.Close` | Closes the audit log |

---

### AuditHandler

The audit handler interface (used for the Config.AuditHandler option):

```go
type AuditHandler interface {
    Log(event AuditEvent) error
    Close() error
}
```

**Purpose:** implementing this interface lets you customize how audit events are processed. It differs from `AuditLogger` and requires two methods: `AuditHandler.Log` receives and processes audit events, and `AuditHandler.Close` releases resources.

`AuditHandler.Log` is called concurrently from multiple goroutines, so implementations must be concurrency-safe.

**Built-in implementations:**
- `JSONAuditHandler` - emits JSON-formatted logs (`JSONAuditHandler.Log` / `JSONAuditHandler.Close`)
- `LogAuditHandler` - emits through the standard log package (`LogAuditHandler.Log` / `LogAuditHandler.Close`)
- `ChannelAuditHandler` - sends to a channel (`ChannelAuditHandler.Log` / `ChannelAuditHandler.Close`; Close does not close an external channel)
- `CloseableChannelHandler` - a closeable handler owning its own buffered channel (`CloseableChannelHandler.Log` / `CloseableChannelHandler.Close`; `CloseableChannelHandler.Channel` returns the receive side, closed together with Close, and `CloseableChannelHandler.DroppedEvents` returns the total number of dropped events)
- `NopAuditHandler` - no-op handler (`NopAuditHandler.Log` / `NopAuditHandler.Close`)

---

## Variable Expansion Interfaces

### VariableExpander

The variable expansion interface:

```go
type VariableExpander interface {
    Expand(s string) (string, error)
}
```

**Purpose:** custom variable expansion logic; the single method is `VariableExpander.Expand`. The expansion syntax is up to the implementation: the built-in expander supports `$VAR`, `${VAR}`, and the braced operators `${VAR:-default}`, `${VAR:?err}`, and others.

```go
expanded, err := expander.Expand("${BASE_URL}/api")
```

---

## Parsing Interfaces

### EnvParser

The parser interface:

```go
type EnvParser interface {
    Parse(r io.Reader, filename string) (map[string]string, error)
}
```

**Parameters:**
- `r` - reader over the file content
- `filename` - file name (used in error messages)

**Returns:**
- `map[string]string` - parsed key/value pairs
- `error` - parse error

**Purpose:** custom file format parsers; the single method is `EnvParser.Parse`.

---

## Storage Interfaces

### EnvStorage

The environment variable storage interface:

```go
type EnvStorage interface {
    Get(key string) (string, bool)
    Set(key, value string)
    Delete(key string)
    Keys() []string
    Len() int
    ToMap() map[string]string
    Clear()
}
```

**Purpose:** custom storage backends. The library's internal sharded secure store satisfies this interface as a compile-time contract. No library API currently accepts an `EnvStorage` parameter; you only need to implement it when swapping in your own storage type.

**Method descriptions:**

| Method | Purpose |
|--------|---------|
| `EnvStorage.Get` | Get a value, returning the value and whether it exists |
| `EnvStorage.Set` | Set a key/value pair |
| `EnvStorage.Delete` | Delete a key |
| `EnvStorage.Keys` | Return all key names |
| `EnvStorage.Len` | Return the number of key/value pairs |
| `EnvStorage.ToMap` | Return a copy of all key/value pairs |
| `EnvStorage.Clear` | Clear all data |

---

## Serialization Interfaces

### Marshaler

The custom serialization interface:

```go
type Marshaler interface {
    MarshalEnv() ([]byte, error)
}
```

**Purpose:** serialization for custom types; the single method is `Marshaler.MarshalEnv`.

```go
type LogLevel string

func (l LogLevel) MarshalEnv() ([]byte, error) {
    return []byte(string(l)), nil
}

// Usage
level := LogLevel("debug")
env.Marshal(level)  // calls MarshalEnv
```

---

### Unmarshaler

The custom deserialization interface:

```go
type Unmarshaler interface {
    UnmarshalEnv(data map[string]string) error
}
```

**Purpose:** deserialization for custom types; the single method is `Unmarshaler.UnmarshalEnv`.

```go
type Config struct {
    Host string
    Port int
}

func (c *Config) UnmarshalEnv(data map[string]string) error {
    c.Host = data["HOST"]
    port, _ := strconv.Atoi(data["PORT"])
    c.Port = port
    return nil
}

// Usage
var cfg Config
env.UnmarshalInto(data, &cfg)  // calls UnmarshalEnv
```

---

## File System Interfaces

### FileSystem

The file system abstraction interface:

```go
type FileSystem interface {
    Open(name string) (File, error)
    OpenFile(name string, flag int, perm os.FileMode) (File, error)
    Stat(name string) (os.FileInfo, error)
    MkdirAll(path string, perm os.FileMode) error
    Remove(name string) error
    Rename(oldpath, newpath string) error
    Getenv(key string) string
    Setenv(key, value string) error
    Unsetenv(key string) error
    LookupEnv(key string) (string, bool)
}
```

**Purpose:** mocking the file system in tests.

**Methods (qualified names) and how the library uses them:**

| Method | Called by the library | Description |
|--------|:---------------------:|-------------|
| `FileSystem.Open` | ✓ | Opens a file for reading (the file loading entry point) |
| `FileSystem.LookupEnv` | ✓ | Distinguishes "unset" from "explicitly empty" |
| `FileSystem.Setenv` | ✓ | Writes a process environment variable |
| `FileSystem.Unsetenv` | ✓ | Deletes a process environment variable |
| `FileSystem.OpenFile` | — | Opens a file with flags and permissions |
| `FileSystem.Stat` | — | Queries file info by path |
| `FileSystem.MkdirAll` | — | Creates directories recursively |
| `FileSystem.Remove` | — | Deletes a file |
| `FileSystem.Rename` | — | Renames a file |
| `FileSystem.Getenv` | — | Reads a process environment variable (in-library reads go through `FileSystem.LookupEnv` uniformly) |

The library itself calls only the first four methods; file size checks go through `File.Stat` on the handle returned by `Open`. The remaining methods are for your own code that wraps a `FileSystem`.

`FileSystem.Stat` and `File.Stat` are two different methods; do not confuse them:

- `FileSystem.Stat` queries file info by path; the library does **not** call it
- `File.Stat` returns info for the handle from `Open`; the library **always** calls it: the loader uses it before reading content to compare `Size()` against `MaxFileSize` in a pre-check

A minimal in-memory mock needs to implement only `Open`, `LookupEnv`, `Setenv`, and `Unsetenv`, but the `File` returned by `Open` must implement `Stat` and report the real size. Returning `(nil, nil)` crashes the pre-check with a nil dereference, while returning an error (e.g. `errors.ErrUnsupported`) makes that file fail to load outright.

For a complete compilable in-memory mock implementation, see [ComponentFactory API · A custom file system](./factory#a-custom-file-system).

---

### File

The file interface:

```go
type File interface {
    io.Reader
    io.Writer
    io.Closer
    Stat() (os.FileInfo, error)
    Sync() error
}
```

**Method descriptions:**

| Method | Purpose |
|--------|---------|
| Read | Reads data |
| Write | Writes data |
| Close | Closes the file |
| `File.Stat` | Returns file info (used for size checks in the library) |
| `File.Sync` | Syncs to disk |

Read, Write, and `Close` come from the embedded io interfaces; the file-specific operations are `File.Stat` and `File.Sync`.

`File.Stat` cannot be omitted: the loader uses it for the `MaxFileSize` pre-check before reading content, and `Size()` must return the real content length.

---

### DefaultFileSystem

The default file system implementation:

```go
var DefaultFileSystem FileSystem = OSFileSystem{}
```

Uses the real operating system file system and environment:

```go
cfg := env.DefaultConfig()
cfg.FileSystem = env.DefaultFileSystem  // default value
```

---

## Audit Handlers

The full parameter documentation and examples of the four built-in `AuditHandler` implementations live in one place, under [Audit handler factories in the ComponentFactory API](./factory#audit-handler-factories); only the key points are listed here.

### JSONAuditHandler

```go
func NewJSONAuditHandler(w io.Writer) *JSONAuditHandler
```

Emits structured JSON audit logs. `Close()` closes writers implementing `io.Closer` — do not pass `os.Stdout` or a writer you still need; use `NewLogAuditHandler` to write to standard output. Passing a nil writer makes `Log` panic on a nil dereference (recovered into an error when called through the audit layer, with the event lost). See [NewJSONAuditHandler](./factory#newjsonaudithandler) for details.

---

### LogAuditHandler

```go
func NewLogAuditHandler(logger *log.Logger) *LogAuditHandler
```

Emits events as key/value pairs through the standard `log` package (sensitive keys masked to `[MASKED]` by `MaskValue`), and does **not** close the underlying writer; passing a nil logger uses the default logger (stderr, `[AUDIT] ` prefix, with timestamps). See [NewLogAuditHandler](./factory#newlogaudithandler) for the full format description.

---

### ChannelAuditHandler

```go
func NewChannelAuditHandler(ch chan<- AuditEvent) *ChannelAuditHandler
```

Sends events to an external channel and does **not** own it: `Close()` does not close it; the caller must `close(ch)` itself after the loader using this handler has closed and with no `Log` in flight, otherwise a send-on-closed-channel panic fires. With a nil channel, `Log()` returns an error for every event; with a full buffer it blocks. See [NewChannelAuditHandler](./factory#newchannelaudithandler) for details; use [NewCloseableChannelHandler](./factory#newcloseablechannelhandler) when the channel lifecycle should be managed for you.

---

### NopAuditHandler

```go
func NewNopAuditHandler() *NopAuditHandler
```

A no-op handler that discards every event.

---

## Audit Types

### AuditAction

Action type constants:

```go
type AuditAction = internal.Action

const (
    ActionLoad       AuditAction = "load"        // file loading
    ActionParse      AuditAction = "parse"       // parsing
    ActionGet        AuditAction = "get"         // variable read
    ActionSet        AuditAction = "set"         // variable set
    ActionDelete     AuditAction = "delete"      // variable delete
    ActionValidate   AuditAction = "validate"    // validation
    ActionExpand     AuditAction = "expand"      // variable expansion
    ActionSecurity   AuditAction = "security"    // security event
    ActionError      AuditAction = "error"       // error event
    ActionFileAccess AuditAction = "file_access" // file access
)
```

What the ten action constants mean:

| Constant | Meaning |
|----------|---------|
| `ActionLoad` | File loading |
| `ActionParse` | Parsing |
| `ActionGet` | Variable read |
| `ActionSet` | Variable set |
| `ActionDelete` | Variable delete |
| `ActionValidate` | Validation |
| `ActionExpand` | Variable expansion |
| `ActionSecurity` | Security event |
| `ActionError` | Error event |
| `ActionFileAccess` | File access |

---

### AuditEvent

The audit event struct:

```go
type AuditEvent = internal.Event
```

**Fields (qualified names):**

| Field | Type | Description |
|-------|------|-------------|
| `AuditEvent.Timestamp` | `time.Time` | Event timestamp |
| `AuditEvent.Action` | `AuditAction` | Action type |
| `AuditEvent.Key` | `string` | Key name (sensitive keys masked) |
| `AuditEvent.File` | `string` | Related file name |
| `AuditEvent.Reason` | `string` | Reason/description |
| `AuditEvent.Success` | `bool` | Whether the operation succeeded |
| `AuditEvent.Masked` | `bool` | Whether the key name is masked |
| `AuditEvent.Details` | `string` | Reserved free-form context (not populated by the built-in auditor) |
| `AuditEvent.Duration` | `int64` | Elapsed time (nanoseconds) |

---

## ComponentFactory

The component factory, managing shared components:

```go
type ComponentFactory struct {
    // private fields
}
```

### Methods

```go
func (f *ComponentFactory) Validator() Validator
func (f *ComponentFactory) Auditor() FullAuditLogger
func (f *ComponentFactory) Expander() VariableExpander
func (f *ComponentFactory) Close() error
func (f *ComponentFactory) IsClosed() bool
```

**Purpose:** internal use; managed automatically when a Loader is created. See [ComponentFactory API](./factory) for details.

---

## Complete Example

### Implementing a custom audit handler

```go
package main

import (
	"fmt"
	"sync"

	"github.com/cybergodev/env"
)

// Custom audit handler (Log is called concurrently from multiple goroutines; lock it yourself)
type CustomAuditHandler struct {
	mu     sync.Mutex
	events []env.AuditEvent
}

func (h *CustomAuditHandler) Log(event env.AuditEvent) error {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.events = append(h.events, event)
	return nil
}

func (h *CustomAuditHandler) Close() error {
	return nil
}

func main() {
	cfg := env.ProductionConfig()
	cfg.AuditEnabled = true
	handler := &CustomAuditHandler{}
	cfg.AuditHandler = handler

	loader, _ := env.New(cfg)
	defer loader.Close()
	// use the loader...

	// Inspect the audit events
	for _, event := range handler.events {
		fmt.Printf("%s: %s - %s\n", event.Action, event.Key, event.Reason)
	}
}
```

### Using the fine-grained interfaces

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

// Read capability only
func printConfig(getter env.EnvGetter) {
	for _, key := range getter.Keys() {
		value, _ := getter.Lookup(key)
		fmt.Printf("%s = %s\n", key, value)
	}
}

// Write capability only
func setDefaults(setter env.EnvSetter) error {
	return setter.Set("DEFAULT_KEY", "default_value")
}

// Load capability only
func loadConfig(loader env.EnvFileLoader) error {
	return loader.LoadFiles(".env")
}

func main() {
	cfg := env.DefaultConfig()
	loader, _ := env.New(cfg)
	defer loader.Close()

	// Use the fine-grained interfaces
	loadConfig(loader)
	setDefaults(loader)
	printConfig(loader)
}
```

## Related Documentation

- [Loader API](./loader) - Loader instance methods
- [ComponentFactory API](./factory) - component factory
- [Custom Parsers](../guides/custom-parser) - custom parser guide
