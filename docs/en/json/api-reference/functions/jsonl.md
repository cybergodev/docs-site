---
sidebar_label: "JSONL"
title: "JSONL Functions - CyberGo JSON | ParseJSONL & ToJSONL Usage"
description: "JSONL handling: ParseJSONL/ToJSONL convert blocks, StreamLinesInto[T]/StreamJSONL stream lines, NewJSONLWriter writes lines; bad-line & memory caps via Config."
sidebar_position: 80
---

# JSONL Functions

The json package's JSONL (JSON Lines) functions cover parsing, streaming reads, format conversion, and line-by-line writing.

:::tip Full tutorial
For JSONL/NDJSON concepts, streaming patterns, and hands-on usage, see [JSONL Streaming](../../streaming/jsonl).
:::

## JSONL Processing Functions

JSONL (JSON Lines) is a newline-delimited JSON format with one independent JSON value per line.

### ParseJSONL

Signature: `func ParseJSONL(data []byte, cfg ...Config) ([]any, error)`

Parses JSONL (newline-delimited JSON) data and returns one parsed value per line. Any bad line fails the call with `nil` and an error — no partial results; with `JSONLContinueOnErr=true` bad lines are skipped and processing continues.

**Parameters**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `data` | `[]byte` | Yes | JSONL byte data |
| `cfg` | `Config` | No | Optional configuration |

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	jsonl := `{"name":"Alice"}
{"name":"Bob"}
{"name":"Charlie"}`
	results, err := json.ParseJSONL([]byte(jsonl))
	if err != nil {
		panic(err)
	}
	for i, r := range results {
		fmt.Printf("[%d] %v\n", i, r)
	}
	// [0] map[name:Alice]
	// [1] map[name:Bob]
	// [2] map[name:Charlie]
}
```

### StreamLinesInto

Signature: `func StreamLinesInto[T any](reader io.Reader, fn func(lineNum int, data T) error, cfg ...Config) ([]T, error)`

Streams JSONL from an `io.Reader`, decoding each line into `T` and passing it to the callback; a non-nil callback error stops processing and becomes the function's return value. This is the primary entry point for generic JSONL processing.

**Parameters**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `reader` | `io.Reader` | Yes | Data source |
| `fn` | `func(lineNum int, data T) error` | Yes | Processing callback (receives the line number and data) |
| `cfg` | `Config` | No | Optional configuration |

**Returns**

| Type | Description |
|------|-------------|
| `[]T` | Slice of all processed results |
| `error` | Error information |

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
	"strings"
)

type User struct {
	Name string `json:"name"`
}

func main() {
	src := `{"name":"Alice"}
{"name":"Bob"}`

	// Basic usage
	results, err := json.StreamLinesInto[User](strings.NewReader(src), func(lineNum int, user User) error {
		fmt.Printf("Line %d: user %s\n", lineNum, user.Name)
		return nil // returning an error interrupts processing
	})
	if err != nil {
		panic(err)
	}
	fmt.Printf("Processed %d records in total\n", len(results))
	// Output:
	// Line 1: user Alice
	// Line 2: user Bob
	// Processed 2 records in total
}
```

### StreamLinesIntoWithProcessor

Signature: `func StreamLinesIntoWithProcessor[T any](p *Processor, reader io.Reader, fn func(lineNum int, data T) error, cfg ...Config) ([]T, error)`

`StreamLinesIntoWithProcessor` is the Processor-level form of `StreamLinesInto[T]`: it streams JSONL decoding into `[]T` through a **specified Processor**. Go methods cannot declare type parameters, so the processor is passed as an explicit first argument. The trailing optional `cfg` overrides only this call's JSONL settings; when omitted, the processor's own configuration applies. `fn` may be `nil` (collect without processing); a callback error aborts the stream.

**Errors**: `ErrProcessorClosed` (processor closed), cfg validation failure, line decoding failure (`ErrInvalidJSON` / `UnmarshalTypeError`, carrying the line number; bad lines are skipped when `JSONLContinueOnErr=true`), `ErrSizeLimit` when the accumulated bytes exceed `JSONLMaxMemory` (falling back to `MaxMemory` when unset), plus any error returned by `fn` or encountered while reading `reader` (`bufio.ErrTooLong` when a line exceeds `JSONLMaxLineSize`).

```go
package main

import (
	"fmt"
	"strings"

	"github.com/cybergodev/json"
)

type User struct {
	Name string `json:"name"`
}

func main() {
	p, err := json.New()
	if err != nil {
		panic(err)
	}
	defer p.Close()

	src := `{"name":"Alice"}
{"name":"Bob"}`

	// Reuse one processor for JSONL decoding
	results, err := json.StreamLinesIntoWithProcessor[User](p, strings.NewReader(src),
		func(lineNum int, user User) error {
			fmt.Printf("Line %d: %s\n", lineNum, user.Name)
			return nil
		})
	if err != nil {
		panic(err)
	}
	fmt.Printf("Processed %d records\n", len(results))
	// Output:
	// Line 1: Alice
	// Line 2: Bob
	// Processed 2 records
}
```

### ToJSONL

Signature: `func ToJSONL(data []any, cfg ...Config) ([]byte, error)`

Converts a data slice to JSONL format.

**Parameters**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `data` | `[]any` | Yes | Data slice |
| `cfg` | `Config` | No | Optional configuration |

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	items := []any{
		map[string]any{"name": "Alice"},
		map[string]any{"name": "Bob"},
	}
	jsonl, err := json.ToJSONL(items)
	if err != nil {
		panic(err)
	}
	fmt.Println(string(jsonl))
	// {"name":"Alice"}
	// {"name":"Bob"}
}
```

### ToJSONLString

Signature: `func ToJSONLString(data []any, cfg ...Config) (string, error)`

Converts a data slice to a JSONL string.

**Parameters**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `data` | `[]any` | Yes | Data slice |
| `cfg` | `Config` | No | Optional configuration |

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	items := []any{
		map[string]any{"name": "Alice"},
		map[string]any{"name": "Bob"},
	}
	jsonlStr, err := json.ToJSONLString(items)
	if err != nil {
		panic(err)
	}
	fmt.Println(jsonlStr)
	// {"name":"Alice"}
	// {"name":"Bob"}
}
```

## JSONL Streaming Functions (Package-Level)

Package-level JSONL streaming functions of the json package. Their signatures match the corresponding Processor methods (likewise accepting an optional trailing `cfg ...Config`). Internally they use a global Processor cached per `cfg`, so no manual instance is needed — a fit for one-shot processing. When processing repeatedly or sharing one configuration, create a standalone Processor with [`json.New(cfg)`](../processor/#new).

For full usage and examples see the [JSONL Streaming Guide](../../streaming/jsonl#package-level-functions) and [Processor JSONL Methods](../processor/jsonl).

**Choosing one**

| Scenario | Recommended |
|----------|-------------|
| Line-by-line processing (order-sensitive) | `StreamJSONL` / `ForeachJSONL` |
| CPU-heavy line processing (order-insensitive) | `StreamJSONLParallel` |
| Mid-flight cancellation or timeout | `StreamJSONLParallelWithContext` |
| Chunked consumption (e.g. batch DB writes) | `StreamJSONLChunked` |
| Decoding into a concrete struct `T` | `StreamLinesInto[T]` |
| Transform, aggregate, filter, find first | `MapJSONL` / `ReduceJSONL` / `FilterJSONL` / `FirstJSONL` |
| Files larger than the memory limit | `StreamJSONLFileSegmented` / `StreamJSONLParallelFileSegmented` (segmented by `JSONLMaxMemory`) |
| Collect everything | `CollectJSONL` (loads all into memory — careful with large files) |

**Behavior highlights**

- **Bad-line handling**: by default (`JSONLContinueOnErr=false`) an unparseable line **aborts immediately** with an error of the form `line N: ...`; with `JSONLContinueOnErr=true`, every JSONL engine (the `StreamJSONL` family and `StreamLinesInto`) skips bad lines and continues.
- **Depth guard**: before parsing each line a nesting-depth check runs (`MaxNestingDepthSecurity`, default 200) to prevent stack overflow from deeply nested lines.
- **Parallel semantics**: `StreamJSONLParallel` reads the `JSONLWorkers` config when `workers <= 0` (default 4), with `workers` capped at 64; callbacks run concurrently across goroutines, so concurrency safety is the caller's responsibility. A callback returning `item.Break()` is a **normal** early exit (the function returns `nil`); any other error cancels the remaining tasks and becomes the return value.
- **Memory guard**: `JSONLMaxMemory` (falling back to `MaxMemory` when unset) bounds the total processed bytes; exceeding it aborts processing. Files larger than that limit go through `StreamJSONLFileSegmented` / `StreamJSONLParallelFileSegmented` segmented processing instead.
- **Line-level security scanning (off by default)**: the document-entry dangerous-pattern and strict UTF-8 scans do not apply to streamed lines by default (a line is a stream element, not a full document, and per-line scanning is costly). With `Config.JSONLLineSecurityScan = true`, every non-skipped line is checked before decoding for strict UTF-8 (failure: `ErrInvalidJSON`) and dangerous patterns (failure: `ErrSecurityViolation`), honoring the same cfg's `DisableDefaultPatterns` / `AdditionalDangerousPatterns` / `FullSecurityScan`; with `SkipValidation = true` the scan is disabled, and with `JSONLContinueOnErr = true` a scan failure degrades to skipping the line. Errors carry the physical line number.

### StreamJSONL

Signature: `func StreamJSONL(reader io.Reader, fn func(lineNum int, item *IterableValue) error, cfg ...Config) error`

Streams JSONL line by line, parsing each line into an `IterableValue` before invoking the callback; returning `nil` continues, `item.Break()` ends early and normally, and any other error aborts.

### StreamJSONLParallel

Signature: `func StreamJSONLParallel(reader io.Reader, workers int, fn func(lineNum int, item *IterableValue) error, cfg ...Config) error`

Processes JSONL across `workers` goroutines, suited to CPU-bound work; when `workers <= 0` the `JSONLWorkers` config is read (default 4), capped at 64.

### StreamJSONLParallelWithContext

Signature: `func StreamJSONLParallelWithContext(ctx context.Context, reader io.Reader, workers int, fn func(lineNum int, item *IterableValue) error, cfg ...Config) error`

Parallel JSONL processing with context cancellation/timeout support.

### StreamJSONLChunked

Signature: `func StreamJSONLChunked(reader io.Reader, chunkSize int, fn func(chunk []*IterableValue) error, cfg ...Config) error`

Processes in batches of `chunkSize`, with each batch passed to the callback as `[]*IterableValue`.

### ForeachJSONL

Signature: `func ForeachJSONL(reader io.Reader, fn func(lineNum int, item *IterableValue) error, cfg ...Config) error`

Iterates JSONL (an alias of `StreamJSONL`, same behavior).

### MapJSONL

Signature: `func MapJSONL(reader io.Reader, fn func(lineNum int, item *IterableValue) (any, error), cfg ...Config) ([]any, error)`

Maps each line to a new value and returns the result slice.

### ReduceJSONL

Signature: `func ReduceJSONL(reader io.Reader, initial any, fn func(acc any, item *IterableValue) any, cfg ...Config) (any, error)`

Reduces JSONL to a single value; `initial` is the accumulator's starting value.

### FilterJSONL

Signature: `func FilterJSONL(reader io.Reader, predicate func(item *IterableValue) bool, cfg ...Config) ([]*IterableValue, error)`

Filters by predicate and returns the slice of matches.

### StreamJSONLFile

Signature: `func StreamJSONLFile(filename string, fn func(lineNum int, item *IterableValue) error, cfg ...Config) error`

Streams an entire JSONL file directly.

### StreamJSONLFileSegmented

Signature: `func StreamJSONLFileSegmented(filename string, fn func(lineNum int, item *IterableValue) error, cfg ...Config) error`

Streams JSONL files that **may exceed `Config.JSONLMaxMemory`**: the file is split into line-aligned segments processed sequentially under a memory budget (the budget applies to **each segment**, not the whole file). Regular files within the effective memory limit are handled directly as a single-pass `StreamJSONLFile` (identical behavior); non-regular files whose size cannot be determined, such as pipes and devices, are always processed in a single pass.

Behavior notes:

- **Contiguous line numbers**: the callback receives the file's physical line numbers; blank and comment lines invisible to the callback count too, matching `StreamJSONLFile`
- **Early exit**: a callback `item.Break()` ends the whole stream with `nil`; other errors abort the stream
- **Operation counting**: the whole call adds exactly one `GetStats().OperationCount` (and occupies one governance slot, not one per segment)
- **Size gate**: unlike the document-oriented file APIs, the whole-file `MaxJSONSize` gate does **not** apply — the input cap is the per-segment `JSONLMaxMemory` budget (plus the single-line cap), so huge files can be processed without raising `MaxJSONSize`; the file size is snapshotted at open time and bytes appended afterwards are not read
- **Error shapes**: file-open failures are wrapped as plain `fmt.Errorf` errors (**not** `*JsonsError`; `errors.As` and `Op` matching do not apply); path validation failures are `*JsonsError` (`Op` is `validate_file_path` / `validate_file_dir_allowlist`, `Err` is `ErrSecurityViolation`) and pass through unchanged
- **JSONL knobs**: `JSONLContinueOnErr`, `JSONLSkipComments`, `Config.JSONLLineSecurityScan`, and the like take effect per cfg, consistent with the other JSONL engines

```go
package main

import (
	"fmt"

	"github.com/cybergodev/json"
)

func main() {
	// Files larger than JSONLMaxMemory are processed segment by segment under the memory budget
	err := json.StreamJSONLFileSegmented("huge.jsonl", func(lineNum int, item *json.IterableValue) error {
		fmt.Printf("Line %d: %v\n", lineNum, item.Get("id"))
		return nil
	})
	if err != nil {
		panic(err)
	}
}
```

### StreamJSONLParallelFileSegmented

Signature: `func StreamJSONLParallelFileSegmented(ctx context.Context, filename string, workers int, fn func(lineNum int, item *IterableValue) error, cfg ...Config) error`

The **parallel decoding** variant of `StreamJSONLFileSegmented`: JSONL files of any size are processed in line-aligned, memory-bounded segments, with each segment's per-line decoding and callbacks running on `workers` goroutines. All semantics of `StreamJSONLFileSegmented` apply — small files degrade to a single parallel pass, an independent `JSONLMaxMemory` budget per segment, contiguous physical line numbers, `item.Break()` ending the whole stream with `nil`, path validation without the whole-file `MaxJSONSize` gate, and exactly one operation counted for the whole call.

`ctx` is honored both inside each segment and between segments (when no earlier error occurs, cancellation surfaces as `ctx.Err()`). Workers are rebuilt per segment (each roughly `JSONLMaxMemory` in size, amortizing the creation cost). **`fn` must be concurrency-safe** — it runs on worker goroutines; callback order across lines is not deterministic, but line numbers remain correct.

```go
package main

import (
	"context"
	"fmt"
	"time"

	"github.com/cybergodev/json"
)

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()

	// Decode and process in parallel across 4 workers; fn must be concurrency-safe
	err := json.StreamJSONLParallelFileSegmented(ctx, "huge.jsonl", 4,
		func(lineNum int, item *json.IterableValue) error {
			if item.GetString("level") == "error" {
				fmt.Printf("Line %d: %v\n", lineNum, item.GetData())
			}
			return nil
		})
	if err != nil {
		panic(err)
	}
}
```

### CollectJSONL

Signature: `func CollectJSONL(reader io.Reader, cfg ...Config) ([]*IterableValue, error)`

Reads all JSONL lines into a slice (everything is loaded into memory; use `StreamJSONL` for large files).

### FirstJSONL

Signature: `func FirstJSONL(reader io.Reader, predicate func(item *IterableValue) bool, cfg ...Config) (*IterableValue, bool, error)`

Returns the first element satisfying the predicate; the second return value reports whether one was found.

## JSONL Configuration

::: warning
The standalone JSONLConfig struct and the DefaultJSONLConfig function have been removed. JSONL configuration now lives in the `JSONL*` fields of `Config`.
:::

### Configuring JSONL via Config

```go
cfg := json.DefaultConfig()

// JSONL configuration
cfg.JSONLBufferSize    = 64 * 1024    // Read buffer size (default: 64KB)
cfg.JSONLMaxLineSize   = 1024 * 1024  // Maximum single-line size (default: 1MB)
cfg.JSONLSkipEmpty     = true         // Deprecated: empty lines are always skipped unconditionally; setting this has no effect
cfg.JSONLSkipComments  = false        // Skip comment lines (default: false)
cfg.JSONLContinueOnErr = false        // Continue on errors (default: false)
cfg.JSONLWorkers       = 4            // Parallel workers: read when StreamJSONLParallel's workers argument is omitted (<= 0) (default 4, cap 64)
cfg.JSONLChunkSize     = 1000         // Chunk size: read when StreamJSONLChunked's chunkSize argument is omitted (<= 0) (clamped to [100, 10000])
cfg.JSONLMaxMemory     = 100 * 1024 * 1024 // Maximum memory (default: 100MB)

processor, err := json.New(cfg)
```

See [Config](../config#the-config-struct).

## JSONL Writer

### NewJSONLWriter

Signature: `func NewJSONLWriter(writer io.Writer, cfg ...Config) *JSONLWriter`

Creates a JSONL writer; each subsequent `Write` emits one line.

```go
package main

import (
	"github.com/cybergodev/json"
	"os"
)

func main() {
	file, err := os.Create("output.jsonl")
	if err != nil {
		panic(err)
	}
	defer file.Close()
	jw := json.NewJSONLWriter(file)
	jw.Write(map[string]any{"id": 1, "name": "Alice"})
	jw.Write(map[string]any{"id": 2, "name": "Bob"})
}
```

### JSONLWriter Methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `JSONLWriter.Write` | `func (w *JSONLWriter) Write(data any) error` | Encode a single value as one JSON line and write it |
| `JSONLWriter.WriteAll` | `func (w *JSONLWriter) WriteAll(data []any) error` | Write multiple values in order; stops at the first error |
| `JSONLWriter.WriteRaw` | `func (w *JSONLWriter) WriteRaw(line []byte) error` | Write an already-encoded raw JSON line |
| `JSONLWriter.Err` | `func (w *JSONLWriter) Err() error` | Return the first cached write error |
| `JSONLWriter.Stats` | `func (w *JSONLWriter) Stats() JSONLStats` | Return write statistics |

#### Write

Signature: `func (w *JSONLWriter) Write(data any) error`

Encodes a single JSON value as one line and writes it to the underlying writer; a `\n` is appended automatically.

**Parameters**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `data` | `any` | Yes | The value to encode and write |

**Returns**

| Type | Description |
|------|-------------|
| `error` | Encoding or write error; once an error occurs it is cached on the writer (see "Behavior details" below) |

#### WriteAll

Signature: `func (w *JSONLWriter) WriteAll(data []any) error`

Encodes multiple values as multiple lines in order; stops immediately and returns on the first error.

**Parameters**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `data` | `[]any` | Yes | The slice of values to write |

**Returns**

| Type | Description |
|------|-------------|
| `error` | The first error returned by `Write` (`nil` when everything succeeds) |

```go
jw := json.NewJSONLWriter(file)

items := []any{
    map[string]any{"id": 1, "name": "Alice"},
    map[string]any{"id": 2, "name": "Bob"},
}
if err := jw.WriteAll(items); err != nil {
    log.Fatal(err)
}

if err := jw.Err(); err != nil {
    log.Fatal(err)
}
```

#### WriteRaw

Signature: `func (w *JSONLWriter) WriteRaw(line []byte) error`

Writes an **already-encoded** raw JSON line, avoiding double-encoding overhead; a `\n` is appended automatically when absent.

**Parameters**

| Name | Type | Required | Description |
|------|------|----------|-------------|
| `line` | `[]byte` | Yes | The encoded JSON line (no trailing newline needed) |

**Returns**

| Type | Description |
|------|-------------|
| `error` | Write error; once an error occurs it is cached on the writer |

#### Err

Signature: `func (w *JSONLWriter) Err() error`

Returns the first cached write/encode error (`nil` when none) — well suited to a single check after a batch of writes.

**Returns**

| Type | Description |
|------|-------------|
| `error` | The first cached error; `nil` when no error has ever occurred |

#### Stats

Signature: `func (w *JSONLWriter) Stats() JSONLStats`

Returns the write statistics (lines and bytes successfully written).

**Returns**

| Type | Description |
|------|-------------|
| `JSONLStats` | Write statistics; fields in [JSONLStats](#jsonlstats) below |

### JSONLStats

The write-statistics type returned by `Stats()`.

```go
type JSONLStats struct {
    LinesProcessed int64 // Lines successfully written
    BytesWritten   int64 // Total bytes written (including trailing newlines)
}
```

| Field | Type | Description |
|-------|------|-------------|
| `JSONLStats.LinesProcessed` | `int64` | Lines successfully written (failed lines not counted) |
| `JSONLStats.BytesWritten` | `int64` | Total bytes written to the underlying writer (including automatically appended newlines) |

**Behavior details**

- `Write`: encodes the value as a single-line JSON and appends `\n`; whether `<`/`>`/`&` are escaped is decided by `Config.EscapeHTML` (default `true`). `NewJSONLWriter` reads only that field — `Pretty`/`Indent`/`FloatPrecision` do not affect output; for fully config-driven encoding, build the line with `Encode` and pass it to `WriteRaw`
- **Sticky errors**: after any write or encoding failure the error is cached on the writer, and later `Write`/`WriteRaw` calls skip the underlying writer and return that error directly — no further appends on top of a half-written state
- `Err()` reads the cached error (`nil` when none); `Stats()` returns `JSONLStats`, with the fields in the table above
- **Concurrency**: `JSONLWriter` is not safe for concurrent use (its error and counters are unguarded). Use one writer per goroutine, or serialize `Write` calls

### Usage Example

```go
package main

import (
	"fmt"
	"os"

	"github.com/cybergodev/json"
)

func main() {
	jw := json.NewJSONLWriter(os.Stdout)

	// Write 3 records, one per line
	for i := 1; i <= 3; i++ {
		if err := jw.Write(map[string]int{"id": i}); err != nil {
			panic(err)
		}
	}

	stats := jw.Stats()
	if err := jw.Err(); err != nil {
		panic(err)
	}
	fmt.Printf("Wrote %d lines, %d bytes in total\n", stats.LinesProcessed, stats.BytesWritten)
	// {"id":1}
	// {"id":2}
	// {"id":3}
	// Wrote 3 lines, 27 bytes in total
}
```

## See Also

- [File Operation Functions](./file-io) - LoadFromFile, SaveToFile and other file operations
- [Processor JSONL Methods](../processor/jsonl) - Processor-level JSONL methods in detail
- [JSONL Streaming](../../streaming/jsonl#jsonlwriter) - JSONL/NDJSON concepts and hands-on streaming tutorial
- [Streaming](../../streaming/large-files) - Streaming processors in detail
