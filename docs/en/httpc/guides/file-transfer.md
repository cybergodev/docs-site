---
sidebar_label: "File Upload & Download"
title: "File Upload & Download - CyberGo HTTPC | Resume & Checksums"
description: "HTTPC file transfer: WithFile and WithFormData uploads, streaming Download with resume and SHA-256 checksums, atomic overwrite semantics, and path security."
sidebar_position: 50
---

# File Upload and Download

File transfer covers uploading file content in a request body and streaming response bodies to local disk.

## File Upload

### Simple File Upload

```go
package main

import (
	"log"
	"os"

	"github.com/cybergodev/httpc"
)

func main() {
	fileContent, err := os.ReadFile("document.pdf")
	if err != nil {
		log.Fatal(err)
	}

	result, err := httpc.Post("https://api.example.com/upload",
		httpc.WithFile("file", "document.pdf", fileContent),
	)
	if err != nil {
		log.Fatal(err)
	}

	log.Printf("Upload complete: %d", result.StatusCode()) // Sample output: Upload complete: 200 (actual status code depends on the server)
}
```

`WithFile` accepts **bare file names only**, for both the field name and the filename: any name containing a path separator or `..` is rejected outright rather than resolved. Multiple `WithFile` options merge into a single multipart body, and a later option with the same field name overwrites the earlier one.

### Multipart Form

Upload files with accompanying form fields:

```go
form := &httpc.FormData{
    Fields: map[string]string{
        "title": "My Document",
        "type":  "pdf",
    },
    Files: map[string]*httpc.FileData{
        "file": {
            Filename: "report.pdf",
            Content:  fileContent,
        },
    },
}

result, err := httpc.Post("https://api.example.com/upload",
    httpc.WithFormData(form),
)
```

`FileData` also exposes a `ContentType` field for explicitly declaring each file's MIME type (when unset, the part defaults to `application/octet-stream`):

```go
Files: map[string]*httpc.FileData{
    "file": {
        Filename:    "document.pdf",
        Content:     fileContent,
        ContentType: "application/pdf", // explicit MIME type
    },
},
```

### Multi-File Upload

```go
form := &httpc.FormData{
    Fields: map[string]string{
        "description": "batch upload",
    },
    Files: map[string]*httpc.FileData{
        "file1": {Filename: "doc1.pdf", Content: content1},
        "file2": {Filename: "doc2.pdf", Content: content2},
        "file3": {Filename: "image.png", Content: content3},
    },
}

result, err := httpc.Post(url, httpc.WithFormData(form))
```

### Binary Upload

```go
data, err := os.ReadFile("data.bin")
if err != nil {
    log.Fatal(err)
}
result, err := httpc.Post(url,
    httpc.WithBinary(data, "application/octet-stream"),
)
if err != nil {
    log.Fatal(err)
}
```

### Streaming Upload (Large Files)

`WithBody` accepts an `io.Reader` directly, so the whole file never has to be read into memory. Content-Type is not auto-detected for Reader bodies; set it explicitly:

```go
file, err := os.Open("large-video.mp4")
if err != nil {
    log.Fatal(err)
}
defer file.Close()

result, err := httpc.Post("https://api.example.com/upload",
    httpc.WithBody(file),
    httpc.WithHeader("Content-Type", "video/mp4"),
)
```

For large files in multipart scenarios, use [`WithFileFromPath`](../api-reference/core/options#withfilefrompath) / [`WithFileStream`](../api-reference/core/options#withfilestream): the content is read at send time instead of being fully buffered, and it travels as a multipart part carrying the field name and filename (no manual Content-Type needed).

```go
// Stream from disk: exact Content-Length; 307/308 redirects and retries can both replay
result, err := httpc.Post("https://api.example.com/upload",
    httpc.WithFileFromPath("media", "large-video.mp4"),
)

// Stream from an io.Reader: sent chunked; 307/308 are not followed, and enabling retries fails fast
result, err = httpc.Post("https://api.example.com/upload",
    httpc.WithFileStream("media", "large-video.mp4", file),
)
```

Both options append their part to `FormData.Streams` (a `StreamFileData`, with exactly one of `Reader` or `Path` set); when constructing `FormData` directly you can also populate that field yourself. Multipart parts are serialized in the order fields -> `Files` -> `Streams`. The same field name must not appear in both `Files` and a streamed part: two same-named parts make it ambiguous which value applies (servers disagree on which one wins), and the conflict is rejected with an error regardless of the order in which they were set.

Trade-offs between the three upload entry points:

| Entry point | Memory footprint | Content-Length | 307/308 following | Retries |
|-------------|------------------|----------------|-------------------|---------|
| `WithFile` / `FormData.Files` | Fully buffered in memory | Exact | Followed (replayable) | Retryable |
| `WithFileFromPath` / `Streams.Path` | Read part by part at send time, constant memory | Exact (from the file size) | Followed (the file is reopened on each hop) | Retryable (the file is reopened on each attempt) |
| `WithFileStream` / `Streams.Reader` | Streamed as it is sent, constant memory | None (chunked transfer) | Not followed (the body cannot be replayed) | Fails fast when retries are enabled |

How to choose: use `WithFile` when the file fits in memory — it has the most complete semantics; prefer `WithFileFromPath` for large files, which keeps Content-Length, redirect following, and retries; use `WithFileStream` only when the content cannot be staged to disk (network streams, generators), accepting chunked transfer and no retries as the cost. `WithFileFromPath` validates the file size at send time: if the file's size changes between request build and send, the request fails with an error instead of uploading truncated content.

For the retry/redirect semantic differences between the two sources, see [StreamFileData](../api-reference/types/constants#streamfiledata).

Combine with `io.Pipe` for a streaming upload: a producer goroutine writes chunks while the HTTP transport consumes them, with no whole-body buffering.

```go
pr, pw := io.Pipe()
go func() {
    defer pw.Close()
    // write chunks to pw, e.g. produced from a database or generator
    _, _ = pw.Write(chunk)
}()

result, err := httpc.Post("https://api.example.com/upload",
    httpc.WithBody(pr),
    httpc.WithHeader("Content-Type", "application/octet-stream"),
)
```

:::warning Reader body size validation depends on MaxRequestBodySize
An `io.Reader` has no way to know its length in advance, so by default (`MaxRequestBodySize = 0`) it is **not size-validated**. With `Security.MaxRequestBodySize > 0`, a counting reader aborts the transfer when the limit is exceeded and returns `request body exceeds limit of N bytes`. For untrusted data, wrapping it with `io.LimitReader` is still recommended, since that limits the data at the source:

```go
result, err := httpc.Post(url,
    httpc.WithBody(io.LimitReader(reader, 10<<20)), // cap at 10MB
    httpc.WithHeader("Content-Type", "application/octet-stream"),
)
```
:::

## File Download

`Download(ctx, url, cfg, options...)` is the download entry point shared by the package-level function, `Client`, and `DomainClient`.

Downloads **always stream**: `WithStreamBody(true)` is attached automatically, and the response body flows from the network straight to disk (`io.Copy`) without buffering the whole file in memory. When a checksum is enabled, the hash is computed during writing, with no second pass over the file (one exception: on a resumed download the existing prefix is read back once so it counts toward the full-file hash).

:::warning Downloads are bounded by MaxResponseBodySize
Streaming to disk **does not mean unbounded size**: the download body is still subject to the client's `Security.MaxResponseBodySize`. `DefaultConfig` uses 10MB; the other presets are `SecureConfig` 5MB, `PerformanceConfig` 50MB, and `MinimalConfig` 1MB.

A body over the limit fails the download with an error whose message contains `streamed response body exceeds size limit of N bytes` (wrapped as `failed to write file: ...`); it is **never** silently truncated into a success: a fresh download removes its temp file and leaves any existing destination untouched, while a resumed download keeps the appended bytes for the next attempt. This is **not** `ErrResponseBodyTooLarge`. Raise the value before downloading large files:

```go
cfg := httpc.DefaultConfig()
cfg.Security.MaxResponseBodySize = 200 << 20 // 200MB, adjust as needed
```
:::

### Basic Download

```go
cfg := httpc.DefaultDownloadConfig()
cfg.FilePath = "/tmp/file.zip"

result, err := httpc.Download(context.Background(), "https://example.com/file.zip", cfg)
if err != nil {
    log.Fatal(err)
}

fmt.Printf("Download complete: %s\n", httpc.FormatBytes(result.BytesWritten))
fmt.Printf("Duration: %v\n", result.Duration)
```

:::warning A 206 response to a download without Range
When a download that did not request `Range` receives `206 Partial Content`, HTTPC saves the content and reports the download as successful (the source `download.go` comment states this behavior explicitly). The one exception is a `Content-Range: bytes 0-…/<total>` that declares its own total: when the received byte count does not match that total, the download is reported as truncated; a fresh download removes its temp file and leaves the destination untouched. A malformed, missing, non-zero-start, or `*`-total `Content-Range` is still saved as-is, so a non-conforming server can return only part of the content without an error; set `DownloadConfig.Checksum` when integrity matters.
:::

### With Progress Callback

```go
cfg := httpc.DefaultDownloadConfig()
cfg.FilePath = "/tmp/file.zip"
cfg.Overwrite = true
cfg.ProgressCallback = func(downloaded, total int64, speed float64) {
    pct := float64(downloaded) / float64(total) * 100
    fmt.Printf("\rDownloading: %.1f%% (%s)", pct, httpc.FormatSpeed(speed))
}

result, err := httpc.Download(context.Background(), "https://example.com/file.zip", cfg)
if err != nil {
    log.Fatal(err)
}

fmt.Printf("\nDownload complete: %s, average speed %s\n",
    httpc.FormatBytes(result.BytesWritten),
    httpc.FormatSpeed(result.AverageSpeed),
)
```

:::tip How progress callbacks fire
The callback signature is `(bytes downloaded, total bytes, current speed)`, and the cadence is guaranteed by the implementation:

- **Minimum 200ms interval**: on fast networks, frequent callbacks do not slow down disk writes; on slow networks, refreshes stay steady.
- **One final callback at the end**: at that point `downloaded` equals the total byte count and `speed` is the average speed, which helps with CLI newline cleanup.
- **Where `total` comes from**: the `Content-Length` returned by the server. On a resumed download the server reports only the remaining bytes for a Range request, and HTTPC adds the existing file offset to obtain the full size.
- **When `total` is 0 or negative**: the server omitted Content-Length (chunked transfer), so the total is unknown. Check `total > 0` in the callback before computing percentages.
:::

### With Authentication and Custom Headers

The variadic arguments of `Download` are ordinary `RequestOption`s, so auth headers, query parameters, and per-request timeouts can be attached directly:

```go
cfg := httpc.DefaultDownloadConfig()
cfg.FilePath = "/tmp/report.pdf"
cfg.Overwrite = true

result, err := client.Download(context.Background(),
    "https://api.example.com/files/report.pdf",
    cfg,
    httpc.WithBearerToken("my-token"),                  // auth
    httpc.WithHeader("Accept", "application/pdf"),      // custom header
    httpc.WithTimeout(5*time.Minute),                   // per-download timeout budget
)
```

### Resumable Downloads

```go
cfg := httpc.DefaultDownloadConfig()
cfg.FilePath = "/tmp/large-file.zip"
cfg.ResumeDownload = true

result, err := httpc.Download(context.Background(), url, cfg)
if err != nil {
    log.Fatal(err)
}

if result.Resumed {
    fmt.Printf("Resumed download complete: recovered from breakpoint\n")
}
```

:::tip
Resumable downloads depend on server support for the Range request header. If the server does not support it and returns 200 instead of 206, HTTPC returns an error to protect the existing partial file.
:::

The resume decision logic:

| Server response | Behavior |
|-----------------|----------|
| `206 Partial Content` | Appends to the existing file with `O_APPEND`; `result.Resumed` is `true` |
| `200 OK` (Range unsupported) | Returns the error `server does not support range requests`; the existing partial file is **not truncated** |
| `416 Range Not Satisfiable` | Returns an error; typical causes are a locally complete file or a server-side resource that shrank |
| Any other non-2xx status | Returns an `unexpected status code` error; with `ErrorBodyPreview` set, the message includes a preview of up to the first 200 characters of the response body (off by default) |

:::warning When Overwrite and ResumeDownload are both true
`ResumeDownload` wins: the existing file is **extended by appending** rather than replaced. On a mid-write failure in resume mode, the bytes already on disk are kept for the next resume attempt; in non-resume mode the failure deletes the half-written temp file and leaves the existing destination untouched. A `.httpc-tmp` temp file left behind by a crashed process is cleaned up (overwritten) by the next download to the same target.
:::

### Checksum Verification (SHA-256)

Once `Checksum` is set, HTTPC computes the hash of the streamed data with the selected algorithm as it writes to disk (default SHA-256, plus `ChecksumSHA1`/`ChecksumSHA512`/`ChecksumMD5`; see [Constants and Types](../api-reference/types/constants#checksumalgorithm)) and compares it against the expected value when the download finishes:

- the comparison is **case-insensitive and ignores leading/trailing whitespace** in the expected value (normalized to lowercase and trimmed internally);
- **on mismatch an error is returned**: a fresh download deletes its temp file, leaving the existing destination untouched; a resumed download truncates the file back to the offset where this resume attempt started, keeping the already-verified prefix for the next retry;
- on a resumed download, the expected value must be the hash of the **complete file** — the existing prefix is read back into the hash, so the final verification covers the entire file;
- on success, `result.ActualChecksum` carries the computed hash for logging;
- algorithm validity is checked once before the request is sent and again before the target file is opened (only the four known algorithms are supported). A misconfiguration (such as an unknown `ChecksumAlgorithm`) never sends a network request and never truncates an existing file on disk.

```go
package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"log"
	"net/http"
	"net/http/httptest"

	"github.com/cybergodev/httpc"
)

func main() {
	payload := []byte("hello httpc checksum")

	// Local mock server returning fixed content; in production the expected
	// value should come from a trusted channel such as a release manifest.
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write(payload)
	}))
	defer server.Close()

	sum := sha256.Sum256(payload)
	expected := hex.EncodeToString(sum[:])

	cfg := httpc.DefaultConfig()
	cfg.Security.AllowPrivateIPs = true // allow connecting to the 127.0.0.1 local server
	client, err := httpc.New(cfg)
	if err != nil {
		log.Fatal(err)
	}
	defer client.Close()

	dlCfg := httpc.DefaultDownloadConfig()
	dlCfg.FilePath = "checksum-demo.txt"
	dlCfg.Overwrite = true
	dlCfg.Checksum = expected // expected SHA-256 (hex encoded)
	dlCfg.ChecksumAlgorithm = httpc.ChecksumSHA256

	result, err := client.Download(context.Background(), server.URL, dlCfg)
	if err != nil {
		log.Fatal(err) // verification failed: the temp file has been deleted; the error includes the expected and actual values
	}
	fmt.Printf("Checksum verified: %s\n", result.ActualChecksum) // Output: Checksum verified: 2f2b7c... (SHA-256 of payload)
}
```

### With Context Control

```go
ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
defer cancel()

cfg := httpc.DefaultDownloadConfig()
cfg.FilePath = "/tmp/file.zip"

result, err := httpc.Download(ctx, url, cfg)
if err != nil {
    if errors.Is(err, context.DeadlineExceeded) {
        log.Println("Download timed out")
    }
    log.Fatal(err)
}
```

### File Conflict and Cleanup Semantics

A summary of how downloads treat the target file. Pair with the `ErrFileExists` and `ErrEmptyFilePath` sentinel errors via `errors.Is`:

| Scenario | Behavior |
|----------|----------|
| Target file exists, both `Overwrite`/`ResumeDownload` false | Returns `ErrFileExists`; the file is not modified |
| Target path is a directory | Returns an error |
| `Overwrite = true` (non-resume) | Writes to a temp file `<target>.httpc-tmp` in the same directory, then atomically replaces the target via `os.Rename` once verification passes |
| `ResumeDownload = true` and the server supports Range | Appends to the target file itself via `O_APPEND` |
| Write/flush (sync/close) failure | Non-resume: the temp file is deleted and the target stays unchanged; resume: existing bytes are kept |
| Checksum mismatch | Non-resume: temp file deleted, target unchanged; resume: truncated back to the resume start offset, prefix kept |
| Requested algorithm unsupported (only the four known algorithms) | Error returned **before the request is sent**; existing files are never touched |
| Target directory missing | Created recursively (mode 0755); file mode 0644 |
| Empty path | Returns `ErrEmptyFilePath` |
| Concurrent downloads to the same target path | Serialized in-process: the later download returns `ErrDownloadInProgress` immediately instead of blocking |

On an error status code (anything other than 200/206), the download ends with an error; with `DownloadConfig.ErrorBodyPreview = true` (off by default), the error message includes a preview of up to the first 200 characters of the response body for troubleshooting. Up to 1MiB of the body is also drained so the connection can return to the pool for reuse.

### Download vs SaveToFile

`Result.SaveToFile(path)` writes a response body that is **already in memory** to disk; `Download` streams to disk from start to finish:

| Method | Best for | Notes |
|--------|----------|-------|
| `result.SaveToFile(path)` | Small-to-medium bodies (already in memory) | The path goes through the same safety checks as Download; an empty body returns `ErrResponseBodyEmpty` |
| `client.Download(ctx, url, cfg)` | Large files | Streaming writes with progress, resume, and checksum support; memory use is independent of file size |

```go
// Response body already in memory: write it straight to disk
result, err := client.Get("https://example.com/small.json")
if err != nil {
    log.Fatal(err)
}
if err := result.SaveToFile("/tmp/small.json"); err != nil {
    log.Fatal(err)
}
```

### DownloadResult Fields

Besides the usual byte count and duration, the `DownloadResult` returned by `Download` carries complete request/response metadata:

| Field | Type | Description |
|-------|------|-------------|
| `FilePath` | `string` | Validated absolute save path |
| `BytesWritten` | `int64` | Bytes written to disk this run (**excludes** the pre-existing offset on a resumed download) |
| `Duration` | `time.Duration` | Total download duration |
| `AverageSpeed` | `float64` | Average speed (bytes per second) |
| `StatusCode` | `int` | Response status code (200 or 206) |
| `ContentLength` | `int64` | Content-Length reported by the server (remaining bytes on a resumed download) |
| `Resumed` | `bool` | Whether this run was a resumed download |
| `ResponseCookies` | `[]*http.Cookie` | Cookies returned in the response (`DomainClient` captures them into the session automatically) |
| `ActualChecksum` | `string` | Actually computed checksum (non-empty only when `Checksum` is set) |
| `Proto` | `string` | Protocol version (e.g. `HTTP/2.0`) |
| `ResponseHeaders` | `http.Header` | Response headers |
| `RequestURL` / `RequestMethod` | `string` | The URL and method actually requested |
| `RequestHeaders` | `http.Header` | The request headers actually sent |

## Security Protection

File downloads include several built-in security layers, all applied **before the target file is opened**:

| Protection layer | Details |
|------------------|---------|
| Path validation | Blocks UNC paths (`\\server\share`, `//server`), control characters, and path traversal (rejected if the `Clean`ed path starts with `..` and escapes the working directory) |
| Length limit | Paths are capped at 4096 characters; longer paths are rejected outright |
| System path protection | Writing to system directories is forbidden: on Windows this covers `C:\Windows\`, `C:\Program Files\`, and `%SystemRoot%`-style environment-variable expansions; on Linux/macOS it covers `/etc/`, `/usr/`, `/bin/`, `/System/`, `/Library/`, and more |
| Symlink detection | Rejected if the target itself is a symlink, or if any parent directory resolves into a system directory (TOCTOU protection, checked recursively up to 32 levels) |
| Windows-specific checks | Rejects DOS device names (`CON`, `COM1`, etc., including extension and trailing-space variants), NTFS alternate data streams (`file.txt:ads`), and 8.3 short-name aliases in directory components (`PROGRA~1`) that could otherwise bypass the system-path and symlink checks |
| File size limit | Subject to the `MaxResponseBodySize` limit |

:::tip Directories are validated too
Automatic parent-directory creation (`MkdirAll`) happens **after** path validation, so no directory level in `FilePath` can bypass protection through a system path or a symlink. `Result.SaveToFile` reuses the same checks.
:::

## Domain Client Downloads

Domain client downloads automatically capture response cookies into the session:

```go
dc, err := httpc.NewDomainDefault("https://api.example.com")
if err != nil {
    log.Fatal(err)
}
defer dc.Close()

dc.SetHeader("Authorization", "Bearer "+token)

cfg := httpc.DefaultDownloadConfig()
cfg.FilePath = "/tmp/report.pdf"

// Download with automatic session management (path is relative to baseURL)
result, err := dc.Download(context.Background(), "/files/report.pdf", cfg)
if err != nil {
    log.Fatal(err)
}
```

:::warning Two caveats for domain clients
- **Session capture from request options is static**: request options execute once. For the capturable option types and persistence rules, see [Domain Client and Sessions](./domain-session#how-request-options-persist); use `dc.SetHeader`/`dc.SetCookie` for values that must persist.
- **Download is incompatible with custom middleware that wraps the response object**: the download path needs direct access to the raw response stream. If custom middleware replaces the `ResponseMutator` with a wrapper type, `Download` returns an explicit error. Built-in middleware (Recovery/Logging/Metrics, etc.) all pass through and are unaffected.
:::

## Next Steps

- [File Download API](../api-reference/client-config/download) - Complete download API reference
- [Domain Client and Sessions](./domain-session) - Session management
- [Request and Response](./request-response) - Basic request guide
- [Performance](./performance) - Performance presets and tuning for large downloads
- [Testing Guide](./testing) - Testing download logic with httptest
