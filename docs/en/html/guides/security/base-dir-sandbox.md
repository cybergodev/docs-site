---
sidebar_label: "Path Sandbox"
title: "Path Sandbox - CyberGo html | AllowedBaseDir File Safety"
description: "How AllowedBaseDir restricts file reads: OS handle real-path resolution against symlinks and junctions, four independent checks, and a closed TOCTOU window."
sidebar_position: 12
---

# Path Sandbox

This page is the deep dive into the `AllowedBaseDir` sandbox: why OS file handle resolution is required, the four stacked protection checks, and how sharing one handle between validation and reading closes the TOCTOU window; for its place in defense in depth, see [Security Overview](./index#defense-in-depth-architecture).

When `ExtractFromFile` receives a file path from an untrusted source, `AllowedBaseDir` restricts reads to a designated directory. The mechanism lives in `readContained` / `realPath` / `pathWithin` in `processor.go`.

### Why OS File Handle Resolution Is Needed

`filepath.EvalSymlinks` **cannot** resolve Windows directory junctions and reparse points — both are creatable without privileges and are the main way to bypass path restrictions on Windows. The library instead:

1. Opens the target with `os.Open()`, obtaining an OS file handle
2. Resolves the real on-disk path from the **already-open handle** via `realPath(f)`
3. Checks containment with `pathWithin(realBase, realTarget)`
4. Reads the content with `io.ReadAll` from the **same verified handle**

Validation and reading share one handle, which closes the TOCTOU (time-of-check to time-of-use) window: swapping the path for a symlink after validation cannot affect the result, because the read uses the inode that was validated.

### Cross-Platform Real Path Resolution

| Platform | Resolution method | Redirect types covered |
|----------|------------------|------------------------|
| Linux | Read the link at `/proc/self/fd/<fd>` | Symlinks (race-free) |
| macOS / BSD | Read the link at `/dev/fd/<fd>` | Symlinks (race-free) |
| Other Unix | Fall back to `filepath.EvalSymlinks` | Symlinks (minor residual TOCTOU) |
| Windows | `GetFinalPathNameByHandleW` | Symlinks + junctions + all reparse points |

On Windows the returned path has the `\\?\` extended-length prefix stripped and is passed through `filepath.Clean` so it matches the form produced by `filepath.Abs`, which keeps the containment comparison exact.

### Protection Layers

File reads in `AllowedBaseDir` mode stack four independent checks:

1. **Path traversal detection**: look for `..` components after `filepath.Clean`
2. **OS handle sandbox**: `realPath` resolves the real path, `pathWithin` decides containment
3. **Size pre-check**: `os.Stat` on the verified handle rejects files over `MaxInputSize` before `io.ReadAll`
4. **Byte-level ceiling**: `validateInput` re-checks the byte count after reading

`AllowedBaseDir` constrains *which file* can be read; `MaxInputSize` constrains *how large* it can be. The two are orthogonal and do not replace each other.

:::warning An empty AllowedBaseDir disables the sandbox
`AllowedBaseDir` defaults to the empty string, meaning **no directory restriction** (only the `..` component check remains). Set it explicitly whenever the file path comes from user input.
:::

### Configuration Example

```go
cfg := html.DefaultConfig()
// Only allow reading files under /var/app/uploads and its subdirectories
cfg.AllowedBaseDir = "/var/app/uploads"

p, err := html.New(cfg)
if err != nil {
	log.Fatal(err)
}
defer p.Close()

// OK: file is within the allowed directory
_, err = p.ExtractFromFile("/var/app/uploads/page.html")

// Rejected: points outside via symlink/junction
_, err = p.ExtractFromFile("/var/app/uploads/escape.txt") // if it is a junction → /etc
```

An out-of-bounds access records an `AuditEventPathTraversal` audit event and returns a `*FileError` wrapping "path outside allowed directory"; the error **does not include** the resolved real path, so the filesystem layout is not leaked. That error matches no sentinel and can only be judged from the `FileErr` message. A path traversal refusal, by contrast, wraps `ErrInvalidFilePath` and can be matched directly with `errors.Is`.
