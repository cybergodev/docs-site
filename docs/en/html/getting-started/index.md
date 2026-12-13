---
sidebar_label: "Quick Start"
title: "Quick Start - CyberGo HTML | Get Started in 5 Minutes"
description: "CyberGo html quick start: install, extract from bytes or files, Config presets, encodings, text/Markdown/JSON output, context timeouts, Processor concurrency."
sidebar_position: 10
---

# Quick Start

Install the library, run a first extraction, then pick a configuration preset and output format for your case.

## Installation

```bash
go get github.com/cybergodev/html
```

Requires Go 1.26+.

## Basic Extraction

Extract content from HTML bytes:

```go
package main

import (
	"fmt"
	"log"

	"github.com/cybergodev/html"
)

func main() {
	data := []byte(`<html>
        <head><title>Go Tutorial</title></head>
        <body>
            <article>
                <h1>Getting Started with Go</h1>
                <p>Go is a statically typed compiled language.</p>
                <img src="gopher.png" alt="Gopher" />
                <a href="https://go.dev">Go Official Site</a>
            </article>
        </body>
    </html>`)

	result, err := html.Extract(data)
	if err != nil {
		log.Fatal(err)
	}

	fmt.Printf("Title: %s\n", result.Title)
	fmt.Printf("Text: %s\n", result.Text)
	fmt.Printf("Images: %d\n", len(result.Images))
	fmt.Printf("Links: %d\n", len(result.Links))
	fmt.Printf("Words: %d\n", result.WordCount)
}
```

Output:

```text
Title: Go Tutorial
Text: # Getting Started with Go

Go is a statically typed compiled language.

Go Official Site
Images: 1
Links: 1
Words: 14
```

The output above is illustrative: `WordCount` and `ReadingTime` change with the algorithm version; the actual values are whatever your run produces.

`WordCount` splits on whitespace and counts each CJK character as one additional word. `ReadingTime` is computed at per-script rates: space-separated languages at 200 words per minute, CJK characters at 350 characters per minute. Heading tags are written into `Text` with Markdown ATX markers (`# ` through `###### `); the ATX markers themselves are not counted as words, but the heading text still counts.

## Extract from File

```go
result, err := html.ExtractFromFile("page.html")
if err != nil {
    log.Fatal(err)
}
```

## Using Configuration

Customize extraction behavior with `Config`:

```go
cfg := html.MarkdownConfig()
p, err := html.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer p.Close()

result, err := p.Extract(data)
```

### Configuration Presets

| Preset | Function | Description |
|--------|----------|-------------|
| Default | `DefaultConfig()` | Balanced configuration for general use |
| Text | `TextOnlyConfig()` | Keeps no images, links, videos, or audio; the `Include*` switches of `ExtractAllLinks` are unaffected |
| Markdown | `MarkdownConfig()` | Sets `InlineImageFormat` and `InlineLinkFormat` to `markdown`; `ExtractToMarkdown` always emits Markdown and does not need it |
| High Security | `HighSecurityConfig()` | Tightens input size, depth, and timeout limits and enables full audit |

## Output Formats

```go
// Plain text
text, err := html.ExtractText(data)

// Markdown
md, err := html.ExtractToMarkdown(data)

// JSON
jsonBytes, err := html.ExtractToJSON(data)
```

`ExtractText` calls `Extract` internally and returns `.Text`, so it goes through the same processing path as `Extract`.

## Context Support

Extraction functions have variants with the `*WithContext` suffix (for example `ExtractWithContext`, `ExtractTextWithContext`) that support cancellation and timeouts:

```go
ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
defer cancel()

result, err := html.ExtractWithContext(ctx, data)
```

When the library's own `ProcessingTimeout` expires you get `ErrProcessingTimeout`; when the caller's context expires the original `context.DeadlineExceeded` is returned unchanged. See [the FAQ](../faq/#what-s-the-difference-between-processingtimeout-and-user-context-timeout) for the full comparison.

## Usage Notes

### Concurrency Safety

`Processor` instances are concurrency-safe and can be shared across goroutines:

```go
p, err := html.New(html.DefaultConfig())
if err != nil {
    log.Fatal(err)
}
defer p.Close()

// Safe to call from multiple goroutines
var wg sync.WaitGroup
for _, url := range urls {
    wg.Add(1)
    go func(u string) {
        defer wg.Done()
        result, err := p.Extract(fetchHTML(u))
        // ...
    }(url)
}
wg.Wait()
```

Package-level functions are also concurrency-safe: they take a Processor from an internal pool; pooled instances have the cache disabled, and statistics are reset and the audit log cleared on return, so package-level calls never hit the cache. Use `html.New(cfg)` for a long-lived Processor when you need cache hits.

### Encoding Detection

The library decides the encoding from a BOM, a `<meta charset>` declaration, and byte statistics:

```go
// Auto-detection works when the encoding is declared or the bytes are conclusive
result, err := html.Extract(pageData)

// When the source encoding is known, set it explicitly — the most reliable option
cfg := html.DefaultConfig()
cfg.Encoding = "gbk"
```

Supported encodings include UTF-8, GBK, Shift_JIS, EUC-JP, Windows-1252, and 30+ others. A GBK or Shift_JIS page without `<meta charset>` falls back to windows-1252 by basic detection, producing mojibake with no error; statistical scoring may correct it, but do not rely on it. Set `Config.Encoding` explicitly in production. See [Encoding Detection](../guides/core-features/encoding-detection).

## Next Steps

- [Content Extraction](../guides/core-features/content-extraction) - Extraction pipeline and article detection
- [Reader Mode](../guides/core-features/reader-mode) - Whole-page sectioned output, suited to LLM input
- [Output Formats](../guides/core-features/output-formats) - Choose the right output format for your case
- [Processor Cache & Reuse](../guides/performance/processor-cache) - Performance tuning for high-frequency calls
- [Cheat Sheet](./cheatsheet) - Common API quick reference
