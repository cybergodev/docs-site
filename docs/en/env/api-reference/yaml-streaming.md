---
sidebar_label: "YAML Streaming"
title: "YAML Streaming - CyberGo env | Multi-Document YAML API"
description: "YAML streaming API for CyberGo env: parse multi-document YAML in one call with UnmarshalYAMLDocuments, decode lazily with YAMLDecoder, encode with YAMLEncoder."
sidebar_position: 9
---

# YAML Streaming

The YAML streaming APIs are the entry points for **multi-document YAML**: `UnmarshalYAMLDocuments` parses a `---`-separated stream into one key-value map per document in a single call; `YAMLDecoder` parses lazily, one document at a time, so each document's parse tree exists only for the duration of its own `Decode` call; `YAMLEncoder` writes several key-value datasets back out as a reloadable multi-document YAML stream.

Environment variables have no document dimension: loading a multi-document YAML **file** through the Loader is still an error (file loading keeps its single-document contract). These APIs target streams that legitimately carry several documents — switching configuration profiles, Kubernetes Config exports, and similar cases.

## One-Shot Parsing

### UnmarshalYAMLDocuments

```go
func UnmarshalYAMLDocuments(data string) ([]map[string]string, error)
```

Parses a multi-document YAML stream into a slice of key-value maps, returned in document order. Documents are separated by `---` and ended by `...`; empty documents (adjacent separators, or no content before EOF) are skipped, and an empty stream yields zero documents.

Every document runs exactly the same pipeline as a single-document `UnmarshalMap` parse (`DefaultConfig`): flattening, duplicate-key resolution (last occurrence wins by default), flat-key collision rejection, and key/value validation. Limits apply **per document**.

**Parameters:**
- `data` - multi-document YAML string

**Returns:**
- `[]map[string]string` - one flattened key-value map per document, in document order
- `error` - parse errors (`*YAMLError`, `*ValidationError`, etc.)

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
Loading a multi-document **file** (`LoadFiles`) errors on the second document; this function is the legitimate exit for stream scenarios. Duplicate-key semantics inside a single document match `UnmarshalMap`.
:::

---

### UnmarshalYAMLDocumentsWithConfig

```go
func UnmarshalYAMLDocumentsWithConfig(cfg Config, data string) ([]map[string]string, error)
```

The config-driven counterpart of `UnmarshalYAMLDocuments`. Every parsing rule of `UnmarshalMapWithConfig` applies per document (limits, duplicate-key policy, validation, custom components; YAML values are never expanded); the `Prefix` filter is applied to each document with the same rule as file loading (the prefix is upper-cased, then compared ASCII case-insensitively). `FileConfig` (`Filenames`/`FailOnMissingFile`/`OverwriteExisting`/`AutoApply`) has no one-shot counterpart and is ignored.

`cfg` follows the zero-value contract: a fully zero `Config` is treated as `DefaultConfig()`; a partially-set one is rejected with `ErrInvalidConfig` — always start from `DefaultConfig()`.

**Parameters:**
- `cfg` - full configuration (start from `DefaultConfig()` or a preset)
- `data` - multi-document YAML string

**Returns:**
- `[]map[string]string` - one flattened key-value map per document
- `error` - invalid configuration (wrapping `ErrInvalidConfig`) or parse errors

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

:::warning Document semantics with a custom parser
If a custom parser was installed via `ForceRegisterParser(FormatYAML, ...)`, the whole stream is handed to that parser's `Parse` as a **single** document (a multi-document stream then surfaces that parser's own error). True multi-document parsing happens only while the built-in YAML parser is in effect.
:::

---

## Streaming Decode

### YAMLDecoder

```go
type YAMLDecoder struct {
    // Contains private fields
}
```

A decoder that reads a multi-document YAML stream one document at a time, mirroring the shape of `yaml.v3`'s Decoder: each `Decode` call parses, flattens, and validates the next `---`-separated document (duplicate-key policy, key/value validation, limits, Prefix filter) and returns its key-value map; `io.EOF` signals the end of the stream.

The reader is **consumed once at construction** (bounded by `MaxFileSize`/`MaxLineLength`); documents are then parsed lazily — a document's parse tree exists only for the duration of its `Decode` call.

**Concurrency:** like `yaml.v3`'s Decoder, it is **not** safe for concurrent use — `Decode` and `Close` must not be called concurrently; a `Decode` after `Close` reports `io.EOF`.

Unlike `UnmarshalYAMLDocuments`, the decoder always uses the built-in YAML pipeline: a parser installed via `ForceRegisterParser` is not consulted.

### NewYAMLDecoder

```go
func NewYAMLDecoder(r io.Reader, cfg ...Config) (*YAMLDecoder, error)
```

Creates the streaming decoder; construction reads the whole stream under cfg's size limits. Call `Close` when done to release the token buffers and the config-built components.

**Parameters:**
- `r` - YAML stream reader; nil returns a `*ValidationError` (`Field` is `reader`). A reader whose `Read` panics is recovered into an error (SEC-003) and never crashes the process
- `cfg` - optional, at most one: fully zero is treated as `DefaultConfig()`, more than one returns `ErrInvalidConfig`; a partially-set config that fails validation likewise returns an error wrapping `ErrInvalidConfig`

**Returns:**
- `*YAMLDecoder` - decoder instance
- `error` - stream read failure (`ErrFileTooLarge`/`ErrLineTooLong` wrapped in a `*FileError` with `Op=size_check` when `MaxFileSize`/`MaxLineLength` are exceeded) or invalid configuration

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
`AuditFailClosed` is a guarantee at the Loader-operation level (`LoadFiles`/`Apply`/`Set`/`Delete`); the decoder arms the audit-failure latch but never consults it — audit-handler failures during `Decode` are dropped, matching the one-shot parse APIs.
:::

---

### Decode

```go
func (d *YAMLDecoder) Decode() (map[string]string, error)
```

Returns the next document's flattened key-value map; `io.EOF` at stream end. Every document runs the same pipeline as a single-document `UnmarshalMap` parse; the `Prefix` filter is applied per document with the same rule as file loading.

A nil or zero-value decoder (not built through `NewYAMLDecoder`) returns `io.EOF` instead of panicking, matching the package's panic contract.

**Returns:**
- `map[string]string` - the current document's key-value pairs; nil at stream end
- `error` - document parse/validation errors; `io.EOF` at stream end

---

### DecodeInto

```go
func (d *YAMLDecoder) DecodeInto(v any) error
```

Fills the next document into a struct. Fields resolve through the `env` → `yaml` → `json` tag chain (same as [UnmarshalInto](./functions#unmarshalinto)); `io.EOF` at stream end; per-field conversion failures aggregate into a `*TypeError`.

**Parameters:**
- `v` - struct pointer

**Returns:**
- `error` - `io.EOF` (stream end), fill errors (`*TypeError`/`*MarshalError`), or parse errors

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

Releases the stream's pooled token buffers and the config-built components. Does **not** close the underlying reader. Idempotent; a `Decode` after close reports `io.EOF`. A nil or zero-value decoder is a no-op returning nil.

**Returns:**
- `error` - the error from closing owned factories (the auditor); nil with built-in components. An already-closed or nil receiver returns nil

---

## Streaming Encode

### YAMLEncoder

```go
type YAMLEncoder struct {
    // Contains private fields
}
```

An encoder for multi-document YAML streams: each `Encode` call appends one `---`-separated document, and the output reloads through `UnmarshalYAMLDocuments` or a `YAMLDecoder`. Documents use the same nested shape and key rules as `Marshal` — a key the loader would reject fails that `Encode` with a `*MarshalError` before any byte of that document is written.

**Concurrency:** not safe for concurrent use — concurrent `Encode` calls would interleave document bytes with the separator logic. There is no internal buffer; every `Encode` writes straight through.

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

Appends one document to the stream. The input can be a `map[string]string` or a struct (converted through the `env`/`yaml`/`json` tag chain, like `Marshal`, with keys sorted lexicographically). `Encode` never returns `io.EOF` — that contract belongs to the decoder.

A nil encoder, or one constructed without a writer (`YAMLEncoder{}` instead of `NewYAMLEncoder`), returns a `*ValidationError` instead of panicking; a panicking writer `Write` is likewise recovered into an error (SEC-003).

**Parameters:**
- `v` - a `map[string]string` or a struct; nil data returns a `*ValidationError` (`Field` is `data`)

**Returns:**
- `error` - serialization errors (`*MarshalError`: a key that cannot round-trip, nesting beyond the limit, etc.) or write errors

---

## Choosing Between the Decoder and One-Shot Parsing

| Scenario | Recommended |
|----------|-------------|
| Stream is small; grab everything at once | `UnmarshalYAMLDocuments` (or the config-driven version) |
| Process documents one by one; keep memory residency low | `YAMLDecoder`, one `Decode` at a time |
| Map each document into a struct | `YAMLDecoder.DecodeInto` |
| Produce a multi-document YAML stream | `YAMLEncoder.Encode` |

A `YAMLDecoder` behaves document-for-document like `UnmarshalYAMLDocumentsWithConfig(DefaultConfig(), ...)` (the same flattening, validation, and limits pipeline); the differences are the consumption style (lazy vs all at once) and when the config takes effect (fixed at construction).

## Related Documentation

- [Package Functions](./functions) - UnmarshalInto and struct tags
- [Config API](./config) - Duplicate-key policy and limits configuration
- [Multi-format Config](../guides/multi-format) - Single-document YAML loading
- [Serialization](../guides/serialization) - The full Marshal/Unmarshal family
