---
sidebar_label: "YAML Streaming"
title: "YAML Streaming - CyberGo env | Multi-Document YAML API"
description: "YAML streaming API for CyberGo env: parse multi-document YAML in one call with UnmarshalYAMLDocuments, decode lazily with YAMLDecoder, encode with YAMLEncoder."
sidebar_position: 9
---

# YAML Streaming

The YAML streaming APIs are the entry points for **multi-document YAML**: `UnmarshalYAMLDocuments` parses a `---`-separated stream into one key-value map per document in a single call; `YAMLDecoder` parses lazily, one document at a time, so each document's parse tree exists only for the duration of its own `Decode` call; `YAMLEncoder` writes several key-value datasets back out as a reloadable multi-document YAML stream.

Environment variables have no "document" dimension: loading a multi-document YAML **file** through the Loader is still an error (file loading keeps its single-document contract). These APIs target streams that legitimately carry multiple documents — switching configuration profiles, Kubernetes Config exports, and the like.

## One-shot Parsing

### UnmarshalYAMLDocuments

```go
func UnmarshalYAMLDocuments(data string) ([]map[string]string, error)
```

Parses a multi-document YAML stream into a slice of key-value maps, returned in document order. Documents are separated by `---`, and `...` ends a document; empty documents (adjacent separators, or nothing before EOF) are skipped, and an empty stream yields 0 documents.

Every document runs exactly the same pipeline as `UnmarshalMap`'s single-document parsing (`DefaultConfig`): flattening, duplicate-key resolution (last occurrence wins by default), flattened-key conflict errors, key/value validation — with limits applied **per document**.

**Parameters:**
- `data` - multi-document YAML string

**Returns:**
- `[]map[string]string` - one flattened key-value map per document, in document order
- `error` - parse error (`*YAMLError`, `*ValidationError`, etc.)

```go
package main

import (
	"fmt"
	"log"

	"github.com/cybergodev/env"
)

func main() {
	docs, err := env.UnmarshalYAMLDocuments("a: 1\n---\nb:\n  c: 2\n")
	if err != nil {
		log.Fatal(err)
	}

	fmt.Println(len(docs))      // Output: 2
	fmt.Println(docs[0]["A"])   // Output: 1
	fmt.Println(docs[1]["B_C"]) // Output: 2
}
```

:::tip Difference from file loading
Loading a multi-document **file** (`LoadFiles`) errors on the second document; this function is the legitimate outlet for stream scenarios. Duplicate-key semantics inside a single document match `UnmarshalMap`.
:::

---

### UnmarshalYAMLDocumentsWithConfig

```go
func UnmarshalYAMLDocumentsWithConfig(cfg Config, data string) ([]map[string]string, error)
```

The config-driven version of `UnmarshalYAMLDocuments`. All parsing rules of `UnmarshalMapWithConfig` apply per document (limits, duplicate-key policy, validation, custom components; YAML values are never expanded); `Prefix` filtering is applied per document under the same rules as file loading (the prefix is upper-cased and compared ASCII case-insensitively). `FileConfig` (`Filenames`/`FailOnMissingFile`/`OverwriteExisting`/`AutoApply`) has no one-shot counterpart and is ignored.

`cfg` follows the zero-value convention: an all-zero `Config` is treated as `DefaultConfig()`; partial settings are rejected with `ErrInvalidConfig`, so always start from `DefaultConfig()`.

**Parameters:**
- `cfg` - full configuration (start from `DefaultConfig()` or a preset)
- `data` - multi-document YAML string

**Returns:**
- `[]map[string]string` - one flattened key-value map per document
- `error` - invalid configuration (wrapping `ErrInvalidConfig`) or parse error

```go
package main

import (
	"fmt"
	"log"

	"github.com/cybergodev/env"
)

func main() {
	cfg := env.DefaultConfig()
	cfg.DuplicateKeyPolicy = env.DuplicateKeyError

	docs, err := env.UnmarshalYAMLDocumentsWithConfig(cfg, "HOST: localhost\n---\nHOST: replica\n")
	if err != nil {
		log.Fatal(err)
	}

	fmt.Println(len(docs))       // Output: 2
	fmt.Println(docs[0]["HOST"]) // Output: localhost
	fmt.Println(docs[1]["HOST"]) // Output: replica
}
```

:::warning Document semantics with custom parsers
If a custom parser has been installed with `ForceRegisterParser(FormatYAML, ...)`, the whole stream is handed to that parser's `Parse` as a **single document** (the multi-document stream then surfaces that parser's own errors). True multi-document parsing only happens while the built-in YAML parser is in place.
:::

---

## Streaming Decoding

### YAMLDecoder

```go
type YAMLDecoder struct {
    // private fields
}
```

A decoder that reads a multi-document YAML stream one document at a time, shaped like `yaml.v3`'s Decoder: each `Decode` parses, flattens, and validates the next `---`-separated document (duplicate-key policy, key/value validation, limits, `Prefix` filtering) and returns its key-value map; `io.EOF` signals the end of the stream.

The reader is consumed **once, at construction time** (subject to `MaxFileSize`/`MaxLineLength`), and documents are then parsed lazily — a parse tree exists only for the duration of the current `Decode` call.

**Concurrency:** like `yaml.v3`'s Decoder, concurrent use is **not** supported — `Decode` and `Close` must not be called concurrently; `Decode` after `Close` reports `io.EOF`.

Unlike `UnmarshalYAMLDocuments`, the decoder always uses the built-in YAML pipeline: parsers installed through `ForceRegisterParser` are never consulted.

### NewYAMLDecoder

```go
func NewYAMLDecoder(r io.Reader, cfg ...Config) (*YAMLDecoder, error)
```

Creates a streaming decoder, reading the whole stream at construction within cfg's size limits. Call `Close` when done to release the token buffer and the components built from the config.

**Parameters:**
- `r` - YAML stream reader; a `*ValidationError` (Field of `reader`) is returned for nil. A `Read` panic on the reader is recovered into an error (SEC-003) and cannot take down the process
- `cfg` - optional, at most one: an all-zero value is treated as `DefaultConfig()`, more than one returns `ErrInvalidConfig`; a partially set config that fails validation likewise returns an error wrapping `ErrInvalidConfig`

**Returns:**
- `*YAMLDecoder` - decoder instance
- `error` - stream read failure (`ErrFileTooLarge`/`ErrLineTooLong` wrapped in a `*FileError` (`Op=size_check`) when `MaxFileSize`/`MaxLineLength` are exceeded) or invalid configuration

```go
package main

import (
	"errors"
	"fmt"
	"io"
	"log"
	"strings"

	"github.com/cybergodev/env"
)

func main() {
	dec, err := env.NewYAMLDecoder(strings.NewReader("DB_HOST: localhost\n---\nDB_HOST: replica\n"))
	if err != nil {
		log.Fatal(err)
	}
	defer dec.Close()

	var docs []map[string]string
	for {
		doc, err := dec.Decode()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			log.Fatal(err)
		}
		docs = append(docs, doc)
	}

	fmt.Println(docs[0]["DB_HOST"]) // Output: localhost
	fmt.Println(docs[1]["DB_HOST"]) // Output: replica
}
```

:::tip AuditFailClosed does not apply to the decoder
`AuditFailClosed` is a guarantee at the level of Loader operations (`LoadFiles`/`Apply`/`Set`/`Delete`); although the decoder assembles the audit failure latch, it never consumes it — audit handler failures during `Decode` are dropped, per the one-shot parsing APIs' convention.
:::

---

### Decode

```go
func (d *YAMLDecoder) Decode() (map[string]string, error)
```

Returns the next document as a flattened key-value map; `io.EOF` when the stream ends. Every document runs the same pipeline as single-document `UnmarshalMap`; `Prefix` filtering is applied per document under the same rules as file loading.

A nil or zero-value decoder (constructed without `NewYAMLDecoder`) returns `io.EOF` instead of panicking, consistent with the package's "errors over panics" convention.

**Returns:**
- `map[string]string` - the current document's key/value pairs; nil when the stream ends
- `error` - document parse/validation error; `io.EOF` when the stream ends

---

### DecodeInto

```go
func (d *YAMLDecoder) DecodeInto(v any) error
```

Fills the next document into a struct. Fields are resolved through the `env` → `yaml` → `json` struct tag chain (same as [UnmarshalInto](./functions#unmarshalinto)); `io.EOF` when the stream ends; field-level conversion failures aggregate into a `*TypeError`.

**Parameters:**
- `v` - pointer to a struct

**Returns:**
- `error` - `io.EOF` (stream ended), fill error (`*TypeError`/`*MarshalError`), or parse error

```go
package main

import (
	"errors"
	"fmt"
	"io"
	"log"
	"strings"

	"github.com/cybergodev/env"
)

type Database struct {
	Host string `env:"DB_HOST"`
}

func main() {
	dec, err := env.NewYAMLDecoder(strings.NewReader("DB_HOST: localhost\n---\nDB_HOST: replica\n"))
	if err != nil {
		log.Fatal(err)
	}
	defer dec.Close()

	var db Database
	if err := dec.DecodeInto(&db); err != nil {
		if errors.Is(err, io.EOF) {
			return
		}
		log.Fatal(err)
	}
	fmt.Println(db.Host) // Output: localhost
}
```

---

### Close

```go
func (d *YAMLDecoder) Close() error
```

Releases the stream's pooled token buffer and the components built from the config. Does **not** close the underlying reader. Idempotent; `Decode` after close reports `io.EOF`. A nil or zero-value decoder is a no-op returning nil.

**Returns:**
- `error` - the error from closing the owned factory (auditor); nil with built-in components. Returns nil when already closed or on a nil receiver

---

## Streaming Encoding

### YAMLEncoder

```go
type YAMLEncoder struct {
    // private fields
}
```

A multi-document YAML stream encoder: each `Encode` appends one `---`-separated document, and the output can be reloaded through `UnmarshalYAMLDocuments` or `YAMLDecoder`. Documents use the same nesting shapes and key rules as `Marshal` — a key the loader would reject makes this `Encode` fail before any byte of that document is written (`*MarshalError`).

**Concurrency:** concurrent use is not supported — concurrent `Encode` calls would interleave document bytes and separator logic. There is no internal buffer; every `Encode` writes straight through.

### NewYAMLEncoder

```go
func NewYAMLEncoder(w io.Writer) *YAMLEncoder
```

Returns an encoder that writes to `w`.

**Parameters:**
- `w` - output target

```go
package main

import (
	"fmt"
	"log"
	"strings"

	"github.com/cybergodev/env"
)

func main() {
	var out strings.Builder
	enc := env.NewYAMLEncoder(&out)

	if err := enc.Encode(map[string]string{"HOST": "localhost"}); err != nil {
		log.Fatal(err)
	}
	if err := enc.Encode(map[string]string{"HOST": "replica"}); err != nil {
		log.Fatal(err)
	}

	fmt.Print(out.String())
	// Output:
	// HOST: localhost
	// ---
	// HOST: replica
}
```

---

### Encode

```go
func (e *YAMLEncoder) Encode(v any) error
```

Appends one document to the stream. The input can be a `map[string]string` or a struct (converted through the `env`/`yaml`/`json` tag chain, same as `Marshal`, with keys sorted lexicographically). `Encode` never returns `io.EOF` — that is the decoder's contract.

A nil encoder, or an encoder without a writer (`YAMLEncoder{}` instead of `NewYAMLEncoder`), returns a `*ValidationError` instead of panicking; a `Write` panic on the writer is likewise recovered into an error (SEC-003).

**Parameters:**
- `v` - `map[string]string` or struct; nil data returns a `*ValidationError` (Field of `data`)

**Returns:**
- `error` - serialization error (`*MarshalError`: keys that cannot round-trip, depth exceeded, etc.) or write error

---

## Choosing Between the Decoder and One-shot Parsing

| Scenario | Recommendation |
|----------|----------------|
| Stream is small and wanted all at once | `UnmarshalYAMLDocuments` (or the config-driven version) |
| Documents processed one by one, memory footprint under control | `YAMLDecoder`, one `Decode` at a time |
| Each document mapped into a struct | `YAMLDecoder.DecodeInto` |
| Producing a multi-document YAML stream | `YAMLEncoder.Encode` |

`YAMLDecoder` behaves per document exactly like `UnmarshalYAMLDocumentsWithConfig(DefaultConfig(), ...)` (the same flattening, validation, and limits pipeline); the difference lies in consumption style (lazy vs. all at once) and when the configuration takes effect (fixed at construction).

## Related Documentation

- [Package Functions](./functions) - UnmarshalInto and struct tags
- [Config API](./config) - duplicate-key policy and limit configuration
- [Multi-Format Configuration](../guides/multi-format) - single-document YAML loading
- [Serialization](../guides/serialization) - the full Marshal/Unmarshal family
