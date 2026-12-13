---
sidebar_label: "Component Factory"
title: "ComponentFactory API - CyberGo env | Component Factory"
description: "CyberGo env ComponentFactory API reference: creates Validator, Auditor, FileSystem and Expander components; registers custom parsers; manages Close lifecycle."
sidebar_position: 8
---

# ComponentFactory API

`ComponentFactory` creates and holds the components shared by the Loader and its parsers (validator, auditor, expander) and manages their lifecycle.

## Type Definition

```go
type ComponentFactory struct {
    // private fields
}
```

**Core responsibilities:**
- Create the shared validator, auditor, and variable expander
- Manage component lifecycle
- Give custom parsers access to internal components

**Thread safety:** all methods are thread-safe.

---

## Methods

`ComponentFactory` provides five methods (qualified names look like `ComponentFactory.Validator`):

| Method | Returns | Description |
|--------|---------|-------------|
| `ComponentFactory.Validator` | `Validator` | The shared key/value validator |
| `ComponentFactory.Auditor` | `FullAuditLogger` | The shared audit logger |
| `ComponentFactory.Expander` | `VariableExpander` | The shared variable expander |
| `ComponentFactory.Close` | `error` | Release resources (idempotent, safe to repeat) |
| `ComponentFactory.IsClosed` | `bool` | Whether the factory is closed |

### Validator

```go
func (f *ComponentFactory) Validator() Validator
```

Returns the validator component, used for key-name and value validation. A nil receiver returns nil.

```go
// Inside a custom parser
validator := factory.Validator()

if err := validator.ValidateKey("MY_KEY"); err != nil {
    // invalid key name
}

if err := validator.ValidateValue("some value"); err != nil {
    // value contains illegal content (null bytes, control characters, etc.)
}
```

---

### Auditor

```go
func (f *ComponentFactory) Auditor() FullAuditLogger
```

Returns the audit logging component, providing the full audit logging feature set.

```go
auditor := factory.Auditor()
_ = auditor.Log(env.ActionSet, "KEY", "value set", true)
_ = auditor.LogError(env.ActionSet, "KEY", "validation failed")
_ = auditor.LogWithFile(env.ActionLoad, "KEY", ".env", "loaded", true)
_ = auditor.LogWithDuration(env.ActionParse, "", "parsed", true, time.Since(start))
```

---

### Expander

```go
func (f *ComponentFactory) Expander() VariableExpander
```

Returns the variable expander component, used for `${VAR}` variable expansion.

```go
expander := factory.Expander()
expanded, err := expander.Expand("${BASE_URL}/api")
```

---

### Close

```go
func (f *ComponentFactory) Close() error
```

Releases the resources held by the factory. After calling it, neither the factory nor the components it created may be used again.

**Returns:**
- `error` - the auditor's `Close()` error; nil when already closed or on a nil receiver

**Behavior:**
- Idempotent; repeated calls return nil (the second and later calls do nothing)
- Closes the auditor (when it implements `io.Closer`)
- Switches state with atomic operations internally; thread-safe

```go
// Usually managed automatically by the Loader
loader, _ := env.New(cfg)
defer loader.Close()  // closes the ComponentFactory automatically
```

---

### IsClosed

```go
func (f *ComponentFactory) IsClosed() bool
```

Reports whether the factory is closed. A nil receiver returns true.

```go
if factory.IsClosed() {
    // factory is closed; unusable
}
```

---

## Creation

### Automatic creation (recommended)

The Loader creates and manages a ComponentFactory automatically:

```go
cfg := env.DefaultConfig()
loader, _ := env.New(cfg)
// the Loader creates its ComponentFactory internally
defer loader.Close()  // closes the factory automatically
```

### Using the factory in a custom parser

When registering a custom parser, get the validator and auditor through the ComponentFactory:

```go
type CustomParser struct {
    cfg       env.Config
    validator env.Validator
    auditor   env.FullAuditLogger
}

func newCustomParser(cfg env.Config, factory *env.ComponentFactory) *CustomParser {
    return &CustomParser{
        cfg:       cfg,
        validator: factory.Validator(),
        auditor:   factory.Auditor(),
    }
}

// Register the parser: LoadFiles routes by extension only, and unknown extensions all land on FormatAuto
env.RegisterParser(env.FormatAuto, func(cfg env.Config, factory *env.ComponentFactory) (env.EnvParser, error) {
    return newCustomParser(cfg, factory), nil
})
```

---

## Lifecycle Management

```text
Config created
     ↓
env.New(cfg)
     ↓
ComponentFactory created automatically
     ↓
    ┌───────┼───────┐
    ↓       ↓       ↓
Validator  Auditor  Expander
    ↓       ↓       ↓
    └───────┼───────┘
            ↓
      Loader/Parser
            ↓
      Close() releases them
```

:::warning
- Every `New(cfg)` creates a fresh ComponentFactory, owned exclusively by that Loader and closed by its `Close()`
- Objects referenced by `ComponentConfig.CustomValidator` / `CustomAuditor` / `CustomExpander` are shared across multiple Loaders, so implementations must be concurrency-safe
- After `Close()`, no component created by that factory should be used again
- The factory is thread-safe and can be accessed concurrently
:::

---

## Audit Handler Factories

### NewJSONAuditHandler

```go
func NewJSONAuditHandler(w io.Writer) *JSONAuditHandler
```

Creates an audit handler that emits structured JSON logs.

**Parameters:**
- `w` - output target, e.g. an open file. Must be a non-nil writer: passing nil makes `Log` panic on a nil dereference (when called through the audit layer, that panic is recovered into an error and the event is lost)

```go
f, err := os.OpenFile("audit.log", os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
if err != nil {
    log.Fatal(err)
}

cfg := env.ProductionConfig()
cfg.AuditEnabled = true
cfg.AuditHandler = env.NewJSONAuditHandler(f)
```

:::warning Close closes the writer
`JSONAuditHandler.Close()` calls `Close()` on the writer when it implements `io.Closer`. Do not pass `os.Stdout`, nor any writer still needed elsewhere, or `loader.Close()` will close them too. To write to standard output, use `NewLogAuditHandler` instead (it does not close the underlying writer).
:::

**Output example:**
```json
{"timestamp":"2024-01-15T10:30:00Z","action":"load","file":".env","success":true,"duration_ns":1234567}
```

---

### NewLogAuditHandler

```go
func NewLogAuditHandler(logger *log.Logger) *LogAuditHandler
```

Creates an audit handler in standard log format.

**Parameters:**
- `logger` - a standard `log.Logger` instance. Passing nil uses the default logger: output to stderr, prefix `[AUDIT] `, with date and time (equivalent to `log.New(os.Stderr, "[AUDIT] ", log.LstdFlags)`)

```go
import "log"

logger := log.New(os.Stderr, "[AUDIT] ", log.LstdFlags)
cfg.AuditHandler = env.NewLogAuditHandler(logger)
```

**Output example:**
```text
[AUDIT] 2024/01/15 10:30:00 action=parse success=true reason="parsed: .env"
[AUDIT] 2024/01/15 10:30:00 action=set key=[MASKED] success=true reason="loaded"
[AUDIT] 2024/01/15 10:30:00 action=file_access success=true reason="file loaded: .env" duration=1.23ms
[AUDIT] 2024/01/15 10:30:00 action=load success=true reason="loaded files" duration=1.23ms
```

Events are printed as key/value pairs: `action`, `success`, `reason` (quoted), plus optional `key` and `file` (quoted) and `duration`. `key` is omitted when the event has no key name — `ActionLoad` and successful `ActionParse` events carry no key name; the ones that do are `ActionSet`, and `ActionParse` when parsing failed (duplicate keys, over-long keys). Sensitive keys are masked to `[MASKED]` by `MaskValue`. `duration` is printed only when greater than 0: under 1ms it is shown in μs, otherwise in ms (two decimals). The `[AUDIT]` prefix and timestamp come from the `log.Logger` you passed in.

---

### NewChannelAuditHandler

```go
func NewChannelAuditHandler(ch chan<- AuditEvent) *ChannelAuditHandler
```

Creates a channel audit handler for processing audit events asynchronously.

**Parameters:**
- `ch` - audit event channel

:::warning Channel ownership
`ChannelAuditHandler` does **not** own the channel, and its `Close()` does **not** close the underlying channel. You must close the channel yourself to signal the receiver to finish. Close it after the loader using this handler has closed and with no `Log` call in flight — calling `close(ch)` early makes later `Log` calls panic with send-on-closed-channel. When the channel buffer is full, `Log()` blocks; a buffered channel is recommended.

When `ch` is nil there is no permanent block: `Log()` returns an error for every event (the event is dropped). That error is not reported back to callers like `LoadFiles` / `Set`; it only surfaces as an audit failure when `AuditFailClosed` is enabled, so without `AuditFailClosed` a nil channel is equivalent to silently dropping every audit event.

To have the channel lifecycle managed for you, use `NewCloseableChannelHandler` below.
:::

```go
ch := make(chan env.AuditEvent, 100)
cfg.AuditHandler = env.NewChannelAuditHandler(ch)

// Process audit events asynchronously
go func() {
    for event := range ch {
        fmt.Printf("Audit: %+v\n", event)
    }
}()
```

---

### NewNopAuditHandler

```go
func NewNopAuditHandler() *NopAuditHandler
```

Creates a no-op audit handler for disabling audit logging.

```go
cfg.AuditEnabled = true
cfg.AuditHandler = env.NewNopAuditHandler() // nothing is ever logged
```

---

### NewCloseableChannelHandler

```go
func NewCloseableChannelHandler(bufferSize int) *CloseableChannelHandler
```

Creates a closeable audit handler that owns its own buffered channel. Unlike `ChannelAuditHandler`, which accepts an external channel, it creates and owns a buffered channel itself: `Close()` closes the handler and the channel, and `Channel()` is used to receive events.

**Parameters:**
- `bufferSize` - buffered channel size (negative values are treated as 0)

```go
handler := env.NewCloseableChannelHandler(64)
defer handler.Close()

go func() {
    for event := range handler.Channel() {
        fmt.Printf("Audit: %+v\n", event)
    }
}()
```

#### CloseableChannelHandler Methods

`CloseableChannelHandler` implements the `AuditHandler` interface (`CloseableChannelHandler.Log` / `CloseableChannelHandler.Close`) and adds these methods of its own:

```go
func (h *CloseableChannelHandler) Channel() <-chan AuditEvent
func (h *CloseableChannelHandler) DroppedEvents() int64
func (h *CloseableChannelHandler) IsClosed() bool
```

**Method descriptions:**

| Method | Purpose |
|--------|---------|
| `CloseableChannelHandler.Log` | Sends an event. With a buffered channel that is full, it **drops without blocking** and returns an error; with no buffer (capacity 0) it blocks until a receiver is ready or the handler closes |
| `CloseableChannelHandler.Close` | Closes the handler and its own channel (the `range` consumer loop exits as a result); safe to call repeatedly |
| `CloseableChannelHandler.Channel` | Returns the internal receive-only channel for consuming audit events |
| `CloseableChannelHandler.IsClosed` | Whether the handler is closed (thread-safe, callable concurrently) |
| `CloseableChannelHandler.DroppedEvents` | Total number of dropped events (full-channel drops plus send attempts after close); the counter only grows, never resets |

```go
handler := env.NewCloseableChannelHandler(64)
defer handler.Close()

// The state can be checked before closing
if !handler.IsClosed() {
    // handler is still usable
}

// Consume events until the channel closes
go func() {
    for event := range handler.Channel() {
        fmt.Printf("Audit: %+v\n", event)
    }
    // the channel closes after handler.Close(), and the loop exits
}()
```

---

## File System

### OSFileSystem

The default file system implementation, wrapping operating system file operations:

```go
type OSFileSystem struct{}
```

**Implements:** `FileSystem`

```go
// Method list
func (fs OSFileSystem) Open(name string) (File, error)
func (fs OSFileSystem) OpenFile(name string, flag int, perm os.FileMode) (File, error)
func (fs OSFileSystem) Stat(name string) (os.FileInfo, error)
func (fs OSFileSystem) MkdirAll(path string, perm os.FileMode) error
func (fs OSFileSystem) Remove(name string) error
func (fs OSFileSystem) Rename(oldpath, newpath string) error
func (fs OSFileSystem) Getenv(key string) string
func (fs OSFileSystem) Setenv(key, value string) error
func (fs OSFileSystem) Unsetenv(key string) error
func (fs OSFileSystem) LookupEnv(key string) (string, bool)
```

**Mapping to the standard library:** both the file-operation methods and the environment-variable methods pass straight through to the same-named standard library calls.

- `OSFileSystem.Open`, `OSFileSystem.OpenFile`, `OSFileSystem.Stat`, `OSFileSystem.MkdirAll`, `OSFileSystem.Remove`, and `OSFileSystem.Rename` pass through to the same-named os package functions
- `OSFileSystem.Getenv`, `OSFileSystem.Setenv`, `OSFileSystem.Unsetenv`, and `OSFileSystem.LookupEnv` pass through to the process environment variable operations

The library itself calls only `Open`, `LookupEnv`, `Setenv`, and `Unsetenv`; file size checks go through `File.Stat` on the handle returned by `Open`. The zero value is ready to use, and it is concurrency-safe.

---

### DefaultFileSystem

```go
var DefaultFileSystem FileSystem = OSFileSystem{}
```

The global default file system instance, a package-level exported variable holding `OSFileSystem{}`. When the `FileSystem` field provided by `ComponentConfig` in `Config` is not set explicitly, this instance is used.

---

### Using a Custom File System

To mock the file system in tests, implement the `FileSystem` interface (method list under [Interfaces](./interfaces#filesystem)). Note that `File.Stat` cannot be omitted: the loader uses it for the `MaxFileSize` pre-check before reading, and `Size()` must return the real content length. An `Open` returning `(nil, nil)` crashes the pre-check with a nil dereference, while returning an error (e.g. `errors.ErrUnsupported`) makes that file fail to load outright.

A complete compilable in-memory file system implementation follows under "[A custom file system](#a-custom-file-system)".

---

## Format Detection

### DetectFormat

```go
func DetectFormat(filename string) FileFormat
```

Detects the format from a file extension.

**Parameters:**
- `filename` - file name or path

**Returns:**
- `FileFormat` - the detected format

**Detection rules:**

| Extension | Returned format |
|-----------|-----------------|
| `.env` | `FormatEnv` |
| `.json` | `FormatJSON` |
| `.yaml`, `.yml` | `FormatYAML` |
| other | `FormatAuto` |

Detection uses `filepath.Ext` lower-cased, so `.ENV` also returns `FormatEnv`. `.env.local` and `unknown.txt` return `FormatAuto`: at load time, if a parser was registered for `FormatAuto` it is used, otherwise the built-in dotenv parser is the fallback.

```go
format := env.DetectFormat("config.json")  // FormatJSON
format = env.DetectFormat("settings.yaml") // FormatYAML
format = env.DetectFormat("app.yml")       // FormatYAML
format = env.DetectFormat(".env")          // FormatEnv
format = env.DetectFormat(".env.local")    // FormatAuto
format = env.DetectFormat("unknown.txt")   // FormatAuto
```

**How LoadFiles uses it:**

```go
loader.LoadFiles("config.env", "settings.json", "secrets.yaml")
// each file's format is detected from its extension and the matching parser is chosen; unknown extensions fall to FormatAuto
```

---

### FileFormat Constants

```go
const (
    FormatAuto  FileFormat = iota  // auto-detect
    FormatEnv                      // .env format
    FormatJSON                     // JSON format
    FormatYAML                     // YAML format
)
```

**Custom formats:**

```go
// Define custom format constants (to identify your own registry entries)
const (
    FormatTOML  env.FileFormat = 100
    FormatINI   env.FileFormat = 101
    FormatXML   env.FileFormat = 102
)
```

Custom format numbers exist only to identify your own registry entries. `LoadFiles` does not route by format number; it looks up `DetectFormat` by extension. To make `.toml`, `.ini`, etc. actually go through your parser, register it on `FormatAuto` (see "Parser Registration" below).

---

### FileFormat.String

```go
func (f FileFormat) String() string
```

Returns the string representation of the format (`FileFormat.String`).

```go
fmt.Println(env.FormatJSON.String())  // "json"
fmt.Println(env.FormatYAML.String())  // "yaml"
fmt.Println(env.FormatEnv.String())   // "dotenv"
fmt.Println(env.FormatAuto.String())  // "auto"
fmt.Println(env.FileFormat(999).String())  // "unknown"
```

---

## Parser Registration

### RegisterParser

```go
func RegisterParser(format FileFormat, factory ParserFactory) error
```

Registers a custom format parser.

**Parameters:**
- `format` - file format constant
- `factory` - parser factory function

**Returns:**
- `error` - registration failure

**Error cases:**
- built-in formats (FormatEnv, FormatJSON, FormatYAML) cannot be overridden; use `ForceRegisterParser` if you truly need to
- the format is already registered
- `factory` is nil

**Notes:**
- Register before calling `env.New()`: the registry is process-global, and the Loader snapshots it at creation
- To have `LoadFiles` reach your parser, register on `env.FormatAuto`; custom format numbers of 100+ are never hit by extension routing — see below
- The factory function should return a thread-safe parser

:::warning LoadFiles never matches custom format numbers by extension
`LoadFiles` routes by extension only: it queries the parser table with the result of `DetectFormat(filename)`, and `DetectFormat` knows only `.env`, `.json`, `.yaml`, `.yml` — every other extension returns `FormatAuto`. So a parser registered as `const FormatTOML env.FileFormat = 100` is **never** reached by `config.toml` — the file lands on the `FormatAuto` entry, and with no registration it falls back to the built-in dotenv parser, which force-parses lines like `[a]` as key/value pairs.

There are two paths to loading custom format files:

- (a) Use `RegisterParser(env.FormatAuto, ...)` to catch all unknown extensions, keeping `.toml`/`.conf` file names as-is (recommended; the example below does this)
- (b) Use `ForceRegisterParser(env.FormatEnv, ...)` to override the built-in dotenv parser and give files the `.env` extension

Routing details: see [Custom Parsers](../guides/custom-parser).
:::

```go
package main

import (
	"io"

	"github.com/cybergodev/env"
)

// 1. Implement the parser interface
type TOMLParser struct {
	cfg       env.Config
	validator env.Validator
	auditor   env.FullAuditLogger
}

func (p *TOMLParser) Parse(r io.Reader, filename string) (map[string]string, error) {
	// TOML parsing logic goes here
	result := make(map[string]string)
	// ... parsing code
	return result, nil
}

// 2. Register on FormatAuto to catch all unknown extensions (.toml included)
func init() {
	err := env.RegisterParser(env.FormatAuto, func(cfg env.Config, f *env.ComponentFactory) (env.EnvParser, error) {
		return &TOMLParser{
			cfg:       cfg,
			validator: f.Validator(),
			auditor:   f.Auditor(),
		}, nil
	})
	if err != nil {
		panic(err)
	}
}

// 3. Use the custom format
func main() {
	// registration already happened in init() (before main)
	loader, _ := env.New(env.DefaultConfig())
	defer loader.Close()

	// config.toml is detected as FormatAuto and reaches the parser registered above
	if err := loader.LoadFiles("config.toml"); err != nil {
		panic(err)
	}
}
```

---

### ForceRegisterParser

```go
func ForceRegisterParser(format FileFormat, factory ParserFactory) error
```

Forces parser registration, allowing built-in parsers to be overridden; likewise snapshotted when the Loader is created.

**Parameters:**
- `format` - file format constant
- `factory` - parser factory function

**Returns:**
- `error` - an error when `factory` is nil, nil otherwise

:::danger
Use with care. If the replacement parser does not implement equivalent security checks (key validation, value validation, size limits, etc.), it introduces security vulnerabilities.

Appropriate for these advanced scenarios:
- adding custom security checks on top of a built-in parser
- implementing format extensions (HEREDOC, multi-line values, etc.)
- testing with mock parsers
:::

```go
// Override the default .env parser (advanced use)
err := env.ForceRegisterParser(env.FormatEnv, func(cfg env.Config, f *env.ComponentFactory) (env.EnvParser, error) {
    return &MyCustomEnvParser{
        validator: f.Validator(),
        auditor:   f.Auditor(),
    }, nil
})
```

---

### ParserFactory Type

```go
type ParserFactory func(cfg Config, factory *ComponentFactory) (EnvParser, error)
```

The parser factory function signature. Each Loader calls it once per format during construction, producing one parser instance per format.

**Parameters:**
- `cfg` - configuration object, containing limit and security settings
- `factory` - component factory, from which the validator and auditor can be obtained

**Returns:**
- `EnvParser` - parser instance
- `error` - creation error; returning an error aborts Loader construction

---

### EnvParser Interface

```go
type EnvParser interface {
    Parse(r io.Reader, filename string) (map[string]string, error)
}
```

The interface every parser must implement. The returned key/value pairs are handed to the Loader's validation and write pipeline.

**Parameters:**
- `r` - reader over the file content
- `filename` - file name (used in error messages)

**Returns:**
- `map[string]string` - parsed key/value pairs
- `error` - parse error

---

## Built-in Parsers

The library ships three format parsers:

### DotEnv Parser

The `.env` format parser, supporting:
- `KEY=value` syntax
- `export KEY=value` syntax (requires `AllowExportPrefix=true`, on by default)
- single-quoted `'value'` and double-quoted `"value"` values
- variable expansion `${VAR}` and `${VAR:-default}` (requires `ExpandVariables=true`, on by default)
- `#` comments
- `KEY: value` colon separators (requires `AllowYamlSyntax=true`, off by default)

### JSON Parser

The JSON format parser, supporting:
- key/value objects
- nested structures (flattened)
- number, string, and boolean conversion
- arrays (flattened to `KEY_0`, `KEY_1`, ...)

### YAML Parser

The YAML format parser, supporting:
- key/value pairs
- nested structures (flattened)
- multiple scalar types
- lists (flattened to index keys)

---

## Complete Examples

### Registering a custom parser

```go
package main

import (
	"fmt"
	"io"
	"strings"

	"github.com/cybergodev/env"
)

// A custom INI parser
type INIParser struct {
	cfg       env.Config
	validator env.Validator
	auditor   env.FullAuditLogger
}

func (p *INIParser) Parse(r io.Reader, filename string) (map[string]string, error) {
	content, err := io.ReadAll(r)
	if err != nil {
		return nil, err
	}

	result := make(map[string]string)
	lines := strings.Split(string(content), "\n")
	var section string

	for lineNum, line := range lines {
		line = strings.TrimSpace(line)

		// Skip empty lines and comments
		if line == "" || strings.HasPrefix(line, ";") || strings.HasPrefix(line, "#") {
			continue
		}

		// Section [section]
		if strings.HasPrefix(line, "[") && strings.HasSuffix(line, "]") {
			section = strings.Trim(line, "[]")
			continue
		}

		// Key=Value
		if idx := strings.Index(line, "="); idx > 0 {
			key := strings.TrimSpace(line[:idx])
			value := strings.TrimSpace(line[idx+1:])

			// Add the section prefix
			if section != "" {
				key = section + "_" + key
			}

			// Validate the key
			if err := p.validator.ValidateKey(key); err != nil {
				_ = p.auditor.LogError(env.ActionParse, key, err.Error())
				return nil, fmt.Errorf("line %d: %w", lineNum+1, err)
			}

			result[strings.ToUpper(key)] = value
		}
	}

	_ = p.auditor.Log(env.ActionParse, "", fmt.Sprintf("parsed %d variables from %s", len(result), filename), true)
	return result, nil
}

func main() {
	// Register on FormatAuto: the .ini extension detects as FormatAuto and lands on this entry
	err := env.RegisterParser(env.FormatAuto, func(cfg env.Config, f *env.ComponentFactory) (env.EnvParser, error) {
		return &INIParser{
			cfg:       cfg,
			validator: f.Validator(),
			auditor:   f.Auditor(),
		}, nil
	})
	if err != nil {
		panic(err)
	}

	// Use the custom format
	cfg := env.DefaultConfig()
	loader, _ := env.New(cfg)
	defer loader.Close()

	// .ini files can be loaded now
	if err := loader.LoadFiles("config.ini"); err != nil {
		panic(err)
	}

	fmt.Println("INI parser registered")
}
```

### A custom file system

```go
package main

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/cybergodev/env"
)

// In-memory file system (for tests)
type MemoryFileSystem struct {
	files map[string]string
	env   map[string]string
}

func NewMemoryFileSystem() *MemoryFileSystem {
	return &MemoryFileSystem{
		files: make(map[string]string),
		env:   make(map[string]string),
	}
}

func (m *MemoryFileSystem) Open(name string) (env.File, error) {
	content, ok := m.files[name]
	if !ok {
		return nil, os.ErrNotExist
	}
	return &MemoryFile{name: name, size: int64(len(content)), reader: strings.NewReader(content)}, nil
}

func (m *MemoryFileSystem) OpenFile(name string, flag int, perm os.FileMode) (env.File, error) {
	return m.Open(name)
}

func (m *MemoryFileSystem) Stat(name string) (os.FileInfo, error) {
	content, ok := m.files[name]
	if !ok {
		return nil, os.ErrNotExist
	}
	return &MemoryFileInfo{name: name, size: int64(len(content))}, nil
}

func (m *MemoryFileSystem) MkdirAll(path string, perm os.FileMode) error {
	return nil
}

func (m *MemoryFileSystem) Remove(name string) error {
	delete(m.files, name)
	return nil
}

func (m *MemoryFileSystem) Rename(oldpath, newpath string) error {
	m.files[newpath] = m.files[oldpath]
	delete(m.files, oldpath)
	return nil
}

func (m *MemoryFileSystem) Getenv(key string) string {
	return m.env[key]
}

func (m *MemoryFileSystem) Setenv(key, value string) error {
	m.env[key] = value
	return nil
}

func (m *MemoryFileSystem) Unsetenv(key string) error {
	delete(m.env, key)
	return nil
}

func (m *MemoryFileSystem) LookupEnv(key string) (string, bool) {
	val, ok := m.env[key]
	return val, ok
}

// MemoryFile implements env.File
type MemoryFile struct {
	name   string
	size   int64
	reader *strings.Reader
}

func (f *MemoryFile) Read(p []byte) (n int, err error)  { return f.reader.Read(p) }
func (f *MemoryFile) Write(p []byte) (n int, err error) { return 0, errors.ErrUnsupported }
func (f *MemoryFile) Close() error                      { return nil }
func (f *MemoryFile) Sync() error                       { return nil }

// Stat must return the real size: the loader uses it for the MaxFileSize pre-check before reading
func (f *MemoryFile) Stat() (os.FileInfo, error) {
	return &MemoryFileInfo{name: f.name, size: f.size}, nil
}

// MemoryFileInfo implements os.FileInfo
type MemoryFileInfo struct {
	name string
	size int64
}

func (i *MemoryFileInfo) Name() string       { return i.name }
func (i *MemoryFileInfo) Size() int64        { return i.size }
func (i *MemoryFileInfo) Mode() os.FileMode  { return 0644 }
func (i *MemoryFileInfo) ModTime() time.Time { return time.Time{} }
func (i *MemoryFileInfo) IsDir() bool        { return false }
func (i *MemoryFileInfo) Sys() interface{}   { return nil }

// Usage example
func main() {
	// Create the in-memory file system
	fs := NewMemoryFileSystem()
	fs.files[".env"] = "APP_NAME=myapp\nPORT=8080\n"

	// Configure the custom file system
	cfg := env.TestingConfig()
	cfg.FileSystem = fs

	loader, err := env.New(cfg)
	if err != nil {
		panic(err)
	}
	defer loader.Close()

	if err := loader.LoadFiles(".env"); err != nil {
		panic(err)
	}

	fmt.Println(loader.GetString("APP_NAME")) // myapp
	fmt.Println(loader.GetInt("PORT"))        // 8080
}
```

---

## Related Documentation

- [Interfaces](./interfaces) - all interface definitions
- [Custom Parsers](../guides/custom-parser) - custom parser guide
- [Testing](../guides/testing) - testing with a custom file system
