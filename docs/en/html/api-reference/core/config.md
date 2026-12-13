---
sidebar_label: "Config"
title: "Config - CyberGo HTML | Fields, Presets & Validate"
description: "CyberGo html Config reference: 33 fields with defaults in six groups (resource, security, extraction, output, links, extensions), four presets, Validate rules."
sidebar_position: 20
---

# Config

## Config Struct

`Config` is the unified configuration struct for the HTML library, covering resource management, security, content extraction, output formats, link filtering, and extensions. It has 33 fields:

| Field | Type | Group | Default |
|-------|------|-------|---------|
| `Config.MaxInputSize` | `int` | Resource management | `52428800` (50 MB) |
| `Config.MaxCacheEntries` | `int` | Resource management | `2000` |
| `Config.CacheTTL` | `time.Duration` | Resource management | `1h` |
| `Config.CacheCleanup` | `time.Duration` | Resource management | `5m` |
| `Config.MaxCacheMemoryBytes` | `int64` | Resource management | `134217728` (128 MB) |
| `Config.WorkerPoolSize` | `int` | Resource management | `4` |
| `Config.ProcessingTimeout` | `time.Duration` | Resource management | `30s` |
| `Config.EnableSanitization` | `bool` | Security | `true` |
| `Config.MaxDepth` | `int` | Security | `500` |
| `Config.AllowedBaseDir` | `string` | Security | `""` |
| `Config.Audit` | `AuditConfig` | Security | `DefaultAuditConfig()` |
| `Config.SecurePoolClear` | `bool` | Security | `false` |
| `Config.ExtractArticle` | `bool` | Content extraction | `true` |
| `Config.ExtractMetadata` | `bool` | Content extraction | `true` |
| `Config.PreserveImages` | `bool` | Content extraction | `true` |
| `Config.PreserveLinks` | `bool` | Content extraction | `true` |
| `Config.PreserveVideos` | `bool` | Content extraction | `true` |
| `Config.PreserveAudios` | `bool` | Content extraction | `true` |
| `Config.InlineImageFormat` | `string` | Output format | `none` |
| `Config.InlineLinkFormat` | `string` | Output format | `none` |
| `Config.TableFormat` | `string` | Output format | `markdown` |
| `Config.Encoding` | `string` | Output format | `""` (auto-detect) |
| `Config.ResolveRelativeURLs` | `bool` | Link extraction | `true` |
| `Config.BaseURL` | `string` | Link extraction | `""` |
| `Config.IncludeImages` | `bool` | Link extraction | `true` |
| `Config.IncludeVideos` | `bool` | Link extraction | `true` |
| `Config.IncludeAudios` | `bool` | Link extraction | `true` |
| `Config.IncludeCSS` | `bool` | Link extraction | `true` |
| `Config.IncludeJS` | `bool` | Link extraction | `true` |
| `Config.IncludeContentLinks` | `bool` | Link extraction | `true` |
| `Config.IncludeExternalLinks` | `bool` | Link extraction | `true` |
| `Config.IncludeIcons` | `bool` | Link extraction | `true` |
| `Config.Scorer` | `Scorer` | Extension | `nil` (built-in default scorer) |

### Resource Management

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `MaxInputSize` | `int` | `52428800` (50 MB) | Maximum input in bytes; positive and ≤ `52428800` (50 MB) |
| `MaxCacheEntries` | `int` | `2000` | Cache entry limit; `0` disables the cache (upper bound `100000`) |
| `CacheTTL` | `time.Duration` | `1h` | Cache expiration time; cannot be negative; `0` means entries never expire (retention is still bounded by `MaxCacheEntries`) |
| `CacheCleanup` | `time.Duration` | `5m` | Interval for sweeping expired entries; `0` disables background cleanup |
| `MaxCacheMemoryBytes` | `int64` | `134217728` (128 MB) | Byte budget for the approximate total size of cached results; when an insertion would push the total over the budget, least-recently-used entries are evicted until it fits, and a single result larger than the whole budget is never cached; `0` means no byte budget (entry count is still bounded by `MaxCacheEntries`); ignored by the package-function path |
| `WorkerPoolSize` | `int` | `4` | Worker pool size for batch processing; range `1`–`256` |
| `ProcessingTimeout` | `time.Duration` | `30s` | Per-document processing timeout; `0` means unlimited |

:::tip Zero-value semantics and where to start
`MaxCacheEntries`, `CacheTTL`, `CacheCleanup`, `MaxCacheMemoryBytes`, and `ProcessingTimeout` accept `0` with a defined meaning: disable the cache, entries never expire, disable background cleanup, no byte budget, and no timeout. `MaxInputSize`, `WorkerPoolSize`, and `MaxDepth` must be positive, otherwise a `*ConfigError` is returned.

Therefore **the zero value `Config{}` does not pass `Validate()` and must not be used directly**. Start from `DefaultConfig()` or another preset, then override fields. `html.New()` with no arguments uses `DefaultConfig()` internally and calls `Validate()` before returning, so it is always safe.
:::

### Security

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `EnableSanitization` | `bool` | `true` | Enable content cleaning; disable only for trusted input |
| `MaxDepth` | `int` | `500` | Maximum DOM depth, range `1`–`500` |
| `AllowedBaseDir` | `string` | `""` | Restrict file operations to this directory; empty means no restriction |
| `Audit` | `AuditConfig` | `DefaultAuditConfig()` | Audit configuration |
| `SecurePoolClear` | `bool` | `false` | Zeroes pooled internal buffers (document text, entity decoding, traversal node slices) before they are returned to the pool, preventing content from the previous document from lingering in pooled memory |

Set `AllowedBaseDir` whenever file paths come from untrusted input.

`SecurePoolClear` provides secure zeroing for pooled buffers, with three boundary semantics: the switch is **process-level and one-way** — once any `Processor` is constructed with `true`, it takes effect for the whole process, and the package-function path (which builds its pooled instances with `SecurePoolClear=false`) can no longer turn it back off; buffers larger than 64 KiB are discarded rather than zeroed; extraction results are plain Go strings and are not covered by this switch. Enabling it adds a small overhead to pool operations.

### Content Extraction

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `ExtractArticle` | `bool` | `true` | Enable article detection |
| `ExtractMetadata` | `bool` | `true` | Collect JSON-LD, OpenGraph, `<meta>`, and canonical data, filling the metadata fields of `Result`/`ReadResult`, and prefer metadata titles for the title (JSON-LD `headline` > `og:title` > the WebPage/WebSite JSON-LD `name`, before `<title>`) |
| `PreserveImages` | `bool` | `true` | Preserve image information |
| `PreserveLinks` | `bool` | `true` | Preserve link information |
| `PreserveVideos` | `bool` | `true` | Preserve video information |
| `PreserveAudios` | `bool` | `true` | Preserve audio information |

With `ExtractMetadata=true`, five fields are filled: `Author`, `PublishedTime`, `Description`, `SiteName`, and `CanonicalURL`. Their source priority is in [Type Definitions](../types/type-defs#result). When it is off, those five fields stay empty and `Title` falls back to `<title>` → body h1 → first h1 in the document → first h2.

This field also participates in the cache key: `ExtractMetadata` is one of the 6 boolean switches in the cache key (the other five are `ExtractArticle`, `PreserveImages`, `PreserveLinks`, `PreserveVideos`, and `PreserveAudios`), so changing it yields a different cache entry.

`PreserveVideos`/`PreserveAudios` have one more input-size boundary: URLs that appear only in the raw HTML text (JSON inside scripts, comments, and similar spots) rather than in media elements are scanned additionally only when the document is at most 1 MB; larger documents get media elements extracted from the parsed DOM only.

### Output Formats

| Field | Type | Default | Options | Description |
|-------|------|---------|---------|-------------|
| `InlineImageFormat` | `string` | `none` | `none`, `markdown`, `html`, `placeholder` | Inline image format |
| `InlineLinkFormat` | `string` | `none` | `none`, `markdown`, `html` | Inline link format |
| `TableFormat` | `string` | `markdown` | `markdown`, `html` | Table format |
| `Encoding` | `string` | `""` | - | Encoding to use (e.g. `utf-8`, `windows-1252`, `gbk`); auto-detect when empty |

In reader mode (`ReadPage*`), `InlineLinkFormat="none"` is treated as `markdown` — links are part of the reading-view contract, and `none` only takes effect for the `Extract` family (see [Reader Mode](./reader)).

### Link Extraction

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `ResolveRelativeURLs` | `bool` | `true` | Resolve relative URLs; when `BaseURL` is empty, the base is inferred from the document in the order `<base>` → `<link rel="canonical">` → `og:url` → the first absolute `href`/`src`, and protocol-relative references (`//host/path`) do not inherit the base's scheme |
| `BaseURL` | `string` | `""` | Base URL for resolving relative paths |
| `IncludeImages` | `bool` | `true` | Include image links |
| `IncludeVideos` | `bool` | `true` | Include video links |
| `IncludeAudios` | `bool` | `true` | Include audio links |
| `IncludeCSS` | `bool` | `true` | Include CSS links |
| `IncludeJS` | `bool` | `true` | Include JS links |
| `IncludeContentLinks` | `bool` | `true` | Include content links |
| `IncludeExternalLinks` | `bool` | `true` | Include external links |
| `IncludeIcons` | `bool` | `true` | Include icon links |

### Extensions

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `Scorer` | `Scorer` | `nil` | Custom content scorer; the built-in scorer is used when nil |

## Configuration Presets

### DefaultConfig

`DefaultConfig` returns a balanced configuration: the starting point for most applications, and the foundation the other presets and custom configurations are built on.

```go
func DefaultConfig() Config
```

```go
cfg := html.DefaultConfig()
```

### TextOnlyConfig

`TextOnlyConfig` builds on the default configuration, setting `PreserveImages`, `PreserveLinks`, `PreserveVideos`, and `PreserveAudios` all to `false`, so no media or link information is retained. The `Include*` filters of `ExtractAllLinks` are unaffected by this preset.

```go
func TextOnlyConfig() Config
```

```go
cfg := html.TextOnlyConfig()
```

### MarkdownConfig

`MarkdownConfig` builds on the default configuration and sets `InlineImageFormat` and `InlineLinkFormat` to `markdown`, for rendering inline images and links in the body as Markdown. `ExtractToMarkdown` always emits Markdown and does not need this preset.

```go
func MarkdownConfig() Config
```

```go
cfg := html.MarkdownConfig()
```

### HighSecurityConfig

`HighSecurityConfig` tightens limits, shortens timeouts, and enables full audit.

```go
func HighSecurityConfig() Config
```

```go
cfg := html.HighSecurityConfig()
```

Differences from `DefaultConfig()`:

| Field | Default | High Security |
|-------|---------|---------------|
| `MaxInputSize` | `52428800` (50 MB) | `10485760` (10 MB) |
| `MaxCacheEntries` | `2000` | `500` |
| `CacheTTL` | `1h` | `30m` |
| `CacheCleanup` | `5m` | `1m` |
| `MaxCacheMemoryBytes` | `134217728` (128 MB) | `16777216` (16 MB) |
| `WorkerPoolSize` | `4` | `2` |
| `ProcessingTimeout` | `30s` | `10s` |
| `MaxDepth` | `500` | `100` |
| `Audit` | `DefaultAuditConfig()` | `HighSecurityAuditConfig()` |
| `SecurePoolClear` | `false` | `true` |

## Validate

Checks the configuration for validity (value receiver, callable as `cfg.Validate()`). When invalid it returns a `*ConfigError` wrapping `ErrInvalidConfig`.

```go
func (c Config) Validate() error
```

```go
cfg := html.DefaultConfig()
cfg.MaxInputSize = -1
err := cfg.Validate() // Returns ConfigError
```

### Validation Constraints

`Config.Validate` enforces these bounds on numeric fields and format strings; violations return a `ConfigError` (check with `errors.Is(err, html.ErrInvalidConfig)`):

| Field | Constraint | Invalid example |
|-------|------------|-----------------|
| `MaxInputSize` | Positive and ≤ `52428800` (50 MB) | `0`, `-1`, `100000000` |
| `MaxCacheEntries` | ≥ `0` and ≤ `100000` | `-1`, `200000` |
| `CacheTTL` | ≥ `0` | `-1 * time.Second` |
| `CacheCleanup` | ≥ `0` | `-1 * time.Minute` |
| `MaxCacheMemoryBytes` | ≥ `0` and ≤ `1073741824` (1 GiB) | `-1`, `2147483648` |
| `WorkerPoolSize` | Positive and ≤ `256` | `0`, `512` |
| `MaxDepth` | Positive and ≤ `500` | `0`, `1000` |
| `ProcessingTimeout` | ≥ `0` | `-1 * time.Second` |
| `Audit.MaxEntries` | ≥ `0` and ≤ `100000` (`0` means the default of 10000) | `-1`, `200000` |
| `Audit.MaxRawValueLength` | ≥ `0` and ≤ `8192` (`0` means the default of 200) | `-1`, `10000` |
| `InlineImageFormat` | Empty / `none` / `markdown` / `html` / `placeholder` | `"pdf"` |
| `InlineLinkFormat` | Empty / `none` / `markdown` / `html` | `"pdf"` |
| `TableFormat` | Empty / `markdown` / `html` | `"csv"` |

Format strings are case-insensitive with surrounding whitespace ignored, and an empty value means the default (`InlineImageFormat`/`InlineLinkFormat` → `none`, `TableFormat` → `markdown`). `New()` calls `Validate()` before returning, so an invalid config never yields a usable `Processor`.

## Related Documentation

- [Configuration Guide](../../guides/core-features/configuration) — Preset selection and common recipes
- [Package Functions](./functions) — Package-level convenience functions
- [Processor](./processor) — Where configs are consumed, plus concurrency semantics
- [Reader Mode](./reader) — How `InlineLinkFormat` and `ExtractMetadata` behave in `ReadPage`
- [Constants & Errors](../types/constants) — Sentinel errors and error types
