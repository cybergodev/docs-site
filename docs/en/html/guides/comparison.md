---
sidebar_label: "Comparison"
title: "Comparison - CyberGo HTML | vs goquery and colly"
description: "Compare CyberGo html with goquery and colly: content extraction, CSS-selector DOM queries, and a crawler framework — what each solves and how they combine."
sidebar_position: 5
---

# Comparison

CyberGo html is a Go library for extracting and cleaning HTML content: it identifies the page body, extracts structured metadata, detects encodings automatically, and provides a full-page reader mode. Two other common tool families in the Go ecosystem are goquery (a CSS-selector DOM query library) and colly (a crawler framework). The three solve different problems; this page lays out each one's positioning and how they combine.

## What Each Tool Solves

- **CyberGo html** — content extraction "after you have the HTML": an article-detection scorer locates the main content, structured metadata (author, publish time, description, etc.), automatic detection of 30+ encodings, and the `ReadPage` reader mode that outputs sectioned Markdown ready for LLMs.
- **goquery** — "querying inside the DOM": built on `golang.org/x/net/html` and a CSS-selector engine, with a jQuery-style `Find`/`Each` traversal API. Which nodes you select and which attributes you read is up to your own selectors.
- **colly** — "how to fetch the pages": a crawler framework covering request scheduling, concurrency and rate limiting, URL rules, and callback pipelines. Once a page is downloaded, you usually still need a layer that parses and extracts it.

## Comparison at a Glance

| Dimension | CyberGo html | goquery | colly |
|-----------|--------------|---------|-------|
| Type | Content extraction & cleaning library | CSS-selector DOM query library | Crawler framework |
| Core problem solved | Body detection, metadata, encoding, reader mode | DOM traversal and selector queries | Request scheduling, rate limiting, crawl rules |
| Parsing base | `golang.org/x/net/html` | `golang.org/x/net/html` + cascadia | Bundled download and parsing layer |
| Body/article detection | Built-in scoring algorithm | Assemble it yourself | Out of scope |
| Metadata extraction | Built in (author, time, description, etc.) | Assemble it yourself | Out of scope |
| Automatic encoding detection | Built in, 30+ encodings | Handle it yourself | Handle it yourself |
| Output | Plain text / Markdown / JSON / reader mode | DOM objects (assemble output yourself) | Handle it in callbacks |
| Security | Sanitization, path sandbox, audit pipeline | Not covered | Framework-level settings (delay, robots, etc.) |

## When to Pick Which

**Pick CyberGo html when**

- The goal is "turn web pages into clean content": news aggregation, full-text search indexes, corpus pipelines feeding LLMs/RAG;
- Page encodings vary (GBK, Shift_JIS, Windows-1252, etc.) and you need automatic detection;
- You need metadata such as author and publish time without hand-writing selectors.

**Pick goquery when**

- You know the page structure and need CSS selectors to pinpoint nodes for custom parsing;
- You need complex DOM-level traversal and rewriting.

**Pick colly when**

- You need the "fetching" layer: multi-page scheduling, concurrency and rate limiting, URL filtering;
- It complements rather than competes with CyberGo html: colly fetches the pages, html extracts the content.

:::tip A typical combination
colly (or HTTPC) fetches the page → CyberGo html extracts body and metadata → downstream indexing or LLMs. When you need CSS-selector-level control, use goquery between the two for structured fragments.
:::

## Related Guides

- [Content Extraction](./core-features/content-extraction) — the Extract family and quality signals
- [Reader Mode](./core-features/reader-mode) — sectioned ReadPage output for LLMs
- [Encoding Detection](./core-features/encoding-detection) — the boundaries of 30+ encoding auto-detection
- [Batch Processing](./performance/batch-processing) — concurrent batch extraction and failure isolation
