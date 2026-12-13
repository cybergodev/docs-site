---
sidebar_label: "Memory Locking"
title: "Memory Locking - CyberGo env | mlock Memory Protection"
description: "Memory locking for CyberGo env: SetMemoryLockEnabled, IsMemoryLockSupported, strict mode, platform permissions, mask states and SecureValue lifecycle."
sidebar_position: 3
---

# Memory Locking

Memory locking (`mlock` / `VirtualLock`) pins the memory pages holding sensitive data in RAM, preventing them from being swapped to disk.

## Why Memory Locking Is Needed

The operating system swaps inactive memory pages to disk (swap file / page file), and every swapped-out page leaves a copy on disk. Calling `ClearBytes` in code at that point zeroes only the RAM contents; the on-disk copy does not go away with it.

```text
Memory (RAM)                    Disk (Swap/Page File)
┌──────────────┐                ┌──────────────┐
│ API_KEY=xxx  │ ── swap ──→    │ API_KEY=xxx  │ ← residual copy
│              │                │ (still here   │
│              │ ←─ read back ─ │  even after   │
│              │                │  zeroing)     │
└──────────────┘                └──────────────┘
```

With memory locking enabled, the operating system guarantees these pages are **never swapped out**:

```text
Memory (RAM)                    Disk (Swap/Page File)
┌──────────────┐                ┌──────────────┐
│ API_KEY=xxx  │ ╳ non-swappable ╳ │            │
│ 🔒 mlock     │                   │ (no residue) │
└──────────────┘                └──────────────┘
```

## Platform Support

| Platform | System call | Supported |
|----------|-------------|:---------:|
| Linux | `mlock(2)` / `munlock(2)` | ✅ |
| macOS | `mlock(2)` / `munlock(2)` | ✅ |
| Windows | `VirtualLock` / `VirtualUnlock` | ✅ |
| Other platforms (FreeBSD/other BSDs, Solaris, WASM, etc.) | none | ❌ |

Platforms other than Linux, macOS, and Windows have no locking implementation: `IsMemoryLockSupported()` returns `false`, and a lock attempt returns a "platform not supported" error, which is stored on that value (queryable via `MemoryLockError()`). `SecureValue` remains usable, and `Masked()` shows `lock-failed` while locking is enabled. When locking is not enabled, no lock state is attached at all.

Detect the current platform at runtime with `IsMemoryLockSupported()`:

```go
if env.IsMemoryLockSupported() {
    fmt.Println("this platform supports memory locking")
} else {
    fmt.Println("this platform does not support memory locking (e.g. wasm)")
}
```

## Permission Requirements

Memory locking is subject to system resource limits, and each platform requires different privileges:

### Linux

Requires the `CAP_IPC_LOCK` capability or root, and is capped by `RLIMIT_MEMLOCK` (`ulimit -l`). Any one of the following three approaches works:

```bash
# Option 1: grant the capability to the binary via setcap
sudo setcap cap_ipc_lock=ep ./myapp

# Option 2: via a systemd service
# /etc/systemd/system/myapp.service
[Service]
CapabilityBoundingSet=CAP_IPC_LOCK
AmbientCapabilities=CAP_IPC_LOCK

# Option 3: raise the ulimit (RLIMIT_MEMLOCK)
# /etc/security/limits.conf
*    soft    memlock    unlimited
*    hard    memlock    unlimited
```

### macOS

No extra capability is required (macOS has no `CAP_IPC_LOCK` mechanism), but the `ulimit -l` (max locked memory) limit still applies.

### Windows

`VirtualLock` requires no privileges at all, but is bounded by the process minimum working set: lock requests beyond that limit fail, and raising the process minimum working set with `SetProcessWorkingSetSize` relaxes it. (`SeLockMemoryPrivilege` in the Windows documentation governs AWE-style physical page locking and is unrelated to `VirtualLock`.)

:::warning Behavior when locking fails
In the default mode, a memory lock failure is not an error: `SecureValue` remains usable, but the data is unlocked. Use strict mode when you need to detect lock failures.
:::

## Basic Usage

### Enabling Memory Locking

Enable it at application startup, before creating any SecureValue:

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

func main() {
	// Check platform support
	if !env.IsMemoryLockSupported() {
		fmt.Println("warning: this platform does not support memory locking")
	}

	// Enable memory locking globally
	env.SetMemoryLockEnabled(true)

	// Load configuration
	if err := env.Load(".env"); err != nil {
		panic(err)
	}

	// Every SecureValue created from now on attempts to lock its memory
	secret := env.GetSecure("API_KEY")
	if secret != nil {
		defer secret.Release()
		fmt.Println(secret.Masked()) // [SECURE:N bytes locked] (N is the actual value length)
	}
}
```

### Checking Lock Status

```go
sv := env.GetSecure("DB_PASSWORD")
defer sv.Release()

// Check whether the memory is locked
if sv.IsMemoryLocked() {
    fmt.Println("memory is locked and will not be swapped to disk")
} else {
    fmt.Println("memory is not locked")
}

// Inspect the lock error, if any
if err := sv.MemoryLockError(); err != nil {
    fmt.Printf("lock failed: %v\n", err)
}
```

## Strict Mode

In the default mode, lock failures are silent. Strict mode makes failures observable: when a lock fails, a warning is written to stderr.

### Enabling Strict Mode

```go
env.SetMemoryLockEnabled(true)
env.SetMemoryLockStrict(true)

// From then on, if a lock fails, the following is written to the standard logger:
// env: memory lock failed in strict mode: operation not permitted
```

### Explicit Error Handling

Use `NewSecureValueStrict` to obtain the lock error at creation time:

```go
env.SetMemoryLockEnabled(true) // the error return depends only on "locking enabled and the lock failed"

sv, err := env.NewSecureValueStrict("my-api-key")
if err != nil {
    // Memory locking failed
    // The SecureValue is still valid, but the data is not protected by the lock
    log.Printf("security warning: memory lock failed: %v", err)
}
defer sv.Release()

// Normal usage
fmt.Println(sv.Masked())
```

:::tip Independent of SetMemoryLockStrict
The error returned by `NewSecureValueStrict` depends only on "locking enabled and the lock failed", not on the strict-mode switch. `SetMemoryLockStrict` controls whether a failed lock produces a stderr warning; it applies to every construction path. `NewSecureValue` returns no error, so that warning is its only failure signal.
:::

:::tip Strict mode behavior
Strict mode only affects observability; it does not prevent use. When a lock fails, the SecureValue is still valid — the data is simply unlocked: `Masked()` shows `lock-failed`, and `MemoryLockError()` returns the specific reason.
:::

## Masked Output and Lock Status

The lock state in `Masked()` is decided by the global switch at call time. When `IsMemoryLockEnabled()` is `false`, no lock state is attached; when `true`, the state reflects the value's own locking result: `locked`, `lock-failed`, or `unlocked`. Empty and closed values have their own dedicated outputs:

```go
env.SetMemoryLockEnabled(true)

sv := env.GetSecure("API_KEY")
defer sv.Release()

fmt.Println(sv.Masked())
// Lock succeeded:      [SECURE:32 bytes locked]      // locking enabled and the lock succeeded
// Lock failed:         [SECURE:32 bytes lock-failed] // locking enabled but the lock failed (insufficient permissions / unsupported platform)
// Not locked:          [SECURE:32 bytes unlocked]    // locking enabled at call time, but this value is unlocked with no error (typical: created before locking was enabled)
// Locking not enabled: [SECURE:32 bytes]             // the global switch was false when Masked was called; no suffix is added
// Empty value:         [SECURE:0 bytes]
// Closed:              [CLOSED]
// nil:                 [NIL]
```

## Complete Production Example

```go
package main

import (
	"log"

	"github.com/cybergodev/env"
)

func main() {
	// ── Initialize security settings ──

	if env.IsMemoryLockSupported() {
		env.SetMemoryLockEnabled(true)
		env.SetMemoryLockStrict(true) // enable strict mode in production
		log.Println("memory locking enabled (strict mode)")
	} else {
		log.Println("warning: memory locking is not supported on this platform")
	}

	// ── Load configuration ──

	cfg := env.ProductionConfig()
	cfg.RequiredKeys = []string{"DB_PASSWORD", "API_KEY"}
	cfg.AutoApply = true

	loader, err := env.New(cfg)
	if err != nil {
		log.Fatal(err)
	}
	defer loader.Close()

	if err := loader.LoadFiles(".env"); err != nil {
		log.Fatal(err)
	}

	// ── Access sensitive values securely ──

	// GetSecure returns a defensive copy: releasing it does not affect the Loader's internal storage
	dbPassword := loader.GetSecure("DB_PASSWORD")
	if dbPassword == nil {
		log.Fatal("DB_PASSWORD not found")
	}
	defer dbPassword.Release()

	// Check the lock status
	if !dbPassword.IsMemoryLocked() {
		log.Printf("security warning: DB_PASSWORD is not locked")
		if err := dbPassword.MemoryLockError(); err != nil {
			log.Printf("reason: %v", err)
		}
	}

	// Obtain plaintext only when needed: Reveal returns a fresh string copy,
	// which is not protected by the memory lock and cannot be zeroed; discard it after use to keep the window short
	password := dbPassword.Reveal()
	_ = password // used for the database connection, etc.

	// Safe logging (no plaintext leaked)
	log.Printf("database password: %s", dbPassword.Masked())
	// Output: database password: [SECURE:12 bytes locked] (12 is the byte length of the example value)
}
```

## Best Practices

### Release Promptly

Locked pages cannot be swapped out and keep occupying physical memory, so release them as soon as you are done. If you forget, abandoned and unclosed SecureValues are zeroed by the GC finalizer as a backstop — but that is a last resort, not something to rely on. Always call `Release()` explicitly:

```go
// ✅ Recommended: release immediately after use
sv := env.GetSecure("API_KEY")
defer sv.Release()
value := sv.Reveal()
// use value...
// when the defer fires: zeroing + unlock + return to the pool

// ❌ Avoid: holding on for a long time
var globalSecret *env.SecureValue // not recommended
```

### Keep Values Small and Short-Lived

Locking large blocks of memory increases physical memory pressure. Each SecureValue should hold only the sensitive value it needs (a password, key, or token) — do not use it to store an entire config block.

### Plaintext Copies Are Not Protected by the Lock

`Reveal()` returns a **new string copy**, which is not protected by mlock and cannot be zeroed (strings are immutable). Treat plaintext as **discard-after-use** and keep the holding window as short as possible. When you need zeroable plaintext, use `Bytes()` to get a `[]byte` copy instead, then zero it with `ClearBytes` when done:

```go
// string copy: cannot be zeroed; discard after use and keep the window short
password := sv.Reveal()

// When zeroing is needed: Bytes() + ClearBytes
raw := sv.Bytes()
defer env.ClearBytes(raw)
```

### Prefer Release over Close

`Release()` zeroes, unlocks, and returns the object to the pool; `Close()` only zeroes and unlocks without returning it to the pool.

```go
sv := env.GetSecure("TOKEN")

// ✅ Release: zeroing + unlock + return to the pool (recommended)
defer sv.Release()

// Close also works, but does not return the object to the pool
// defer sv.Close()
```

## Troubleshooting

| Problem | Cause | Solution |
|---------|-------|----------|
| `lock-failed` appears in the Masked output | Insufficient permissions/quota, or an unsupported platform | On Linux configure `CAP_IPC_LOCK` or raise `ulimit -l`; on Windows raise the process minimum working set (`SetProcessWorkingSetSize`); other platforms cannot lock |
| Too many strict-mode warnings | Many SecureValues are being created while locking fails | Check the system `RLIMIT_MEMLOCK` limit, or use non-strict mode |
| `IsMemoryLockSupported()` returns false | The platform is not Linux/macOS/Windows (e.g. FreeBSD/other BSDs, Solaris, WASM) | These platforms have no locking implementation and lock attempts fail (the error is stored on the value); use other measures instead (e.g. encrypted storage) |
| Memory usage grows | Locked pages cannot be swapped out | Shorten how long SecureValues are held; release promptly |

## Related Documentation

- [Security Overview](./) - overview of the security architecture
- [SecureValue API](../api-reference/secure-value) - complete API for secure values (including the memory locking functions)
- [Performance](../advanced/performance) - performance cost analysis of memory locking
- [Production Checklist](./production-checklist) - security checks before launch
