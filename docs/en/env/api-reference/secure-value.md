---
sidebar_label: "SecureValue"
title: "SecureValue API - CyberGo env | Secure Value Storage"
description: "SecureValue API reference for CyberGo env: NewSecureValue creation, mlock locking, Reveal plaintext, Masked display, Release zeroing, IsSensitiveKey detection."
sidebar_position: 5
---

# SecureValue API

`SecureValue` holds sensitive data: optional memory locking, zeroing on close, and masked output in every formatted print.

## Thread Safety

All `SecureValue` methods are thread-safe and can be used concurrently from multiple goroutines:

- **Read methods** (`String()`, `Reveal()`, `Bytes()`, `Length()`, `Masked()`) hold the read lock and support concurrent reads
- **Close methods** (`Close()`, `Release()`) hold the write lock to guarantee secure zeroing
- **State checks**: `IsClosed()` reads an atomic closed flag; `IsMemoryLocked()` and `MemoryLockError()` hold the read lock

```go
secret := env.GetSecure("API_KEY")
if secret != nil {
    defer secret.Release()

    // Concurrent reads are safe
    go func() { fmt.Println(secret.Masked()) }()
    go func() { fmt.Println(secret.Length()) }()
}
```

:::warning
The code that obtains a `SecureValue` is responsible for releasing it. The difference between `Close()` and `Release()` is covered under "Close vs. Release" below.
:::

## Method Overview

All `SecureValue` methods (qualified names look like `SecureValue.Reveal`) are detailed in the sections below:

| Method | Description |
|--------|-------------|
| `SecureValue.String` | Masked representation (implements `fmt.Stringer`, used for formatted output) |
| `SecureValue.Reveal` | Returns the plaintext string |
| `SecureValue.Bytes` | Returns a byte slice copy (zero it with `ClearBytes` after use) |
| `SecureValue.Length` | Value length (no content exposed) |
| `SecureValue.Masked` | Masked representation (with a lock-state suffix) |
| `SecureValue.MarshalJSON` | JSON serialization emits the mask (implements `json.Marshaler`) |
| `SecureValue.MarshalText` | Text encoding emits the mask (implements `encoding.TextMarshaler`) |
| `SecureValue.Close` | Zeroes and unlocks the data without returning it to the pool |
| `SecureValue.Release` | Zeroes, unlocks, and returns the object to the pool |
| `SecureValue.IsClosed` | Whether the value is closed |
| `SecureValue.IsMemoryLocked` | Whether the memory is locked |
| `SecureValue.MemoryLockError` | The most recent lock failure error |

## Creation

### NewSecureValue

```go
func NewSecureValue(value string) *SecureValue
```

Creates a secure value wrapper.

**Parameters:**
- `value` - the string value to protect

**Returns:**
- `*SecureValue` - the secure value object

**Behavior:**
- Uses an object pool to reduce allocations
- Sets a GC finalizer that zeroes the data automatically when the object becomes unreachable
- When memory locking is enabled, locking is attempted; failures are silently ignored and the error can be read from `MemoryLockError()`

```go
secret := env.NewSecureValue("my-secret-password")
defer secret.Release()  // or Close()
```

---

### NewSecureValueStrict

```go
func NewSecureValueStrict(value string) (*SecureValue, error)
```

Creates a secure value, returning an error when memory locking is enabled but the lock fails.

**Parameters:**
- `value` - the string value to protect

**Returns:**
- `*SecureValue` - the secure value object. Even when the same call returns an error, the object remains valid and usable; only the data is unlocked
- `error` - the memory lock error. Returned only when locking fails after `SetMemoryLockEnabled(true)`; independent of the `SetMemoryLockStrict` switch

```go
env.SetMemoryLockEnabled(true)

secret, err := env.NewSecureValueStrict("my-secret")
if err != nil {
    // memory lock failed (secret is still valid, just not locked)
    log.Printf("Warning: %v", err)
}
if secret != nil {
    defer secret.Release()
}
```

---

### GetSecure (Loader method)

```go
func (l *Loader) GetSecure(key string) *SecureValue
```

Returns the secure value from the loader. Key resolution matches `Loader.Lookup` (exact match, upper-case fallback, dot paths), but there is **no** comma-separated index fallback, because that only produces virtual values, not real storage keys.

**Parameters:**
- `key` - key name

**Returns:**
- `*SecureValue` - a **defensive copy** of the secure value; the caller is responsible for releasing it. Returns nil when the key does not exist, the loader is closed, or the stored value has been closed

```go
secret := loader.GetSecure("API_KEY")
if secret != nil {
    defer secret.Release()
    // use secret
}
```

:::tip Defensive copy
`GetSecure` returns a copy of the original value, independent of the parent Loader. The caller is responsible for calling `Release()` or `Close()` to release it.
:::

---

## Methods

### String

```go
func (sv *SecureValue) String() string
```

Returns the masked representation, safe for logs and formatted output. Implements `fmt.Stringer`, preventing `fmt.Printf`, `log.Println`, or error wrapping from accidentally leaking the secret. The output is identical to `Masked()`.

**Returns:**
- `string` - masked representation (e.g. `[SECURE:32 bytes]`); `[NIL]` for nil

```go
secret := env.GetSecure("PASSWORD")
if secret != nil {
    log.Printf("Password: %s", secret)  // safe: prints the masked representation
    // equivalent to log.Printf("Password: %s", secret.Masked())
}
```

:::warning
`String()` returns the **masked representation**, not the plaintext. Use `Reveal()` to get the plaintext.
:::

---

### Reveal

```go
func (sv *SecureValue) Reveal() string
```

Returns the plaintext value. The return value is a **newly allocated string copy** — neither protected by memory locking nor zeroable. The caller is responsible for handling it securely: keep it out of logs, serialization, and persistent storage. Call it only when the actual value is genuinely needed (crypto operations, API calls, etc.).

**Returns:**
- `string` - the plaintext; the empty string when closed or nil

```go
secret := env.GetSecure("API_KEY")
if secret != nil {
    defer secret.Release()
    plaintext := secret.Reveal()  // get the plaintext value
    // use plaintext for API calls and other safe operations
    _ = plaintext
}
```

:::danger Security warning
`Reveal()` returns a **plaintext string**. Go strings are immutable and cannot be zeroed manually. Use it only when necessary, and keep the return value out of logs and storage.
:::

---

### Bytes

```go
func (sv *SecureValue) Bytes() []byte
```

Returns a byte slice copy of the value, which the caller can zero at any time with `ClearBytes`.

**Returns:**
- `[]byte` - a byte copy of the value; nil when closed or on a nil receiver

```go
secret := env.GetSecure("API_KEY")
if secret != nil {
    data := secret.Bytes()
    defer env.ClearBytes(data)  // zero it after use
    // use data
}
```

---

### Length

```go
func (sv *SecureValue) Length() int
```

Returns the value's length without exposing the content.

**Returns:**
- `int` - the value length; 0 when closed or on a nil receiver

```go
secret := env.GetSecure("API_KEY")
if secret != nil {
    fmt.Printf("API Key length: %d\n", secret.Length())
}
```

---

### Masked

```go
func (sv *SecureValue) Masked() string
```

Returns the masked value, for log output.

**Returns:**
- `string` - masked representation

**Output format:**
- nil receiver: `[NIL]`
- closed: `[CLOSED]`
- empty value: `[SECURE:0 bytes]` (no suffix even when memory locking is enabled)
- normal: `[SECURE:N bytes]`; a state suffix is appended only when the global memory lock switch is true at call time, and is one of `locked`, `lock-failed`, or `unlocked`

The full determination of each suffix is under "[Masked output format](#masked-output-format)" below; troubleshooting states is covered by [Memory Locking](../security/memory-locking).

```go
secret := env.GetSecure("API_KEY")
if secret != nil {
    log.Printf("API Key: %s", secret.Masked())
    // Output: API Key: [SECURE:32 bytes]
}
```

---

### MarshalJSON

```go
func (sv *SecureValue) MarshalJSON() ([]byte, error)
```

Implements the `json.Marshaler` interface. Emits the masked representation, preventing reflection-based serializers such as `json.Marshal` from accidentally leaking the secret; the plaintext never appears in JSON output.

**Returns:**
- `[]byte` - a JSON-safe masked string (e.g. `"[SECURE:32 bytes]"`); `"null"` for nil
- `error` - always nil

```go
type Response struct {
    APIKey *env.SecureValue `json:"api_key"`
}

resp := Response{APIKey: env.NewSecureValue("sk-1234567890")}
data, _ := json.Marshal(resp)
// {"api_key":"[SECURE:13 bytes]"}
// the plaintext never appears in the output
```

:::tip Safe by design
Even embedding a `SecureValue` in a struct and JSON-serializing it does not leak the plaintext. The output matches `String()` / `Masked()`.
:::

---

### MarshalText

```go
func (sv *SecureValue) MarshalText() ([]byte, error)
```

Implements the `encoding.TextMarshaler` interface. Emits the masked representation, identical to `String()`, preventing text encoders such as `encoding/xml`, `text/template`, and structured loggers from accidentally leaking the secret.

**Returns:**
- `[]byte` - the masked string (e.g. `"[SECURE:32 bytes]"`); `"[NIL]"` for nil
- `error` - always nil

```go
type Config struct {
    Token *env.SecureValue `xml:"token"`
}

cfg := Config{Token: env.NewSecureValue("Bearer xyz")}
data, _ := xml.Marshal(cfg)
// <Config><token>[SECURE:10 bytes]</token></Config>
```

---

### Close

```go
func (sv *SecureValue) Close() error
```

Unlocks the memory first (if locked), then securely zeroes the internal data and closes the object.

**Returns:**
- `error` - always nil

**Behavior:**
- Marks the object closed and does **not** return it to the object pool

```go
secret := env.GetSecure("TOKEN")
if secret != nil {
    defer secret.Close()
    // memory is zeroed after Close
}
```

---

### Release

```go
func (sv *SecureValue) Release()
```

Zeroes the memory and returns the object to the pool.

**Behavior:**
- Unlocks the memory first if locked, then securely zeroes the internal data
- Marks the object closed and returns it to the pool for reuse
- Does **not** clear the GC finalizer. The finalizer is set once when the object is first created and stays for its lifetime; when an evicted pooled object later triggers it, the finalizer is a no-op because the object is already closed

```go
secret := env.GetSecure("KEY")
if secret != nil {
    defer secret.Release()
    // after Release the memory is zeroed and the object is back in the pool
}
```

:::tip Close vs Release
- `Close()` - unlocks and zeroes, without pooling
- `Release()` - unlocks, zeroes, and returns to the pool; prefer it in high-frequency creation scenarios
:::

---

### IsClosed

```go
func (sv *SecureValue) IsClosed() bool
```

Reports whether the object is closed. A nil receiver counts as closed and returns `true`.

**Returns:**
- `bool` - whether closed

```go
if secret.IsClosed() {
    // object is closed; unusable
}
```

---

### IsMemoryLocked

```go
func (sv *SecureValue) IsMemoryLocked() bool
```

Reports whether the memory is locked (preventing swap to disk). A nil receiver or a closed object returns `false`.

**Returns:**
- `bool` - whether locked

```go
if secret.IsMemoryLocked() {
    fmt.Println("Memory is locked, protected from swapping")
}
```

---

### MemoryLockError

```go
func (sv *SecureValue) MemoryLockError() error
```

Returns the error from the most recent memory lock attempt, if any. A nil receiver returns nil.

**Returns:**
- `error` - the lock error; nil when locking succeeded or was never attempted

```go
if err := secret.MemoryLockError(); err != nil {
    log.Printf("Memory lock failed: %v", err)
}
```

---

## Memory Lock Configuration

### SetMemoryLockEnabled

```go
func SetMemoryLockEnabled(enabled bool)
```

Enables or disables memory locking globally, affecting only `SecureValue` objects created afterwards. Already-created objects keep the lock state from their creation.

**Parameters:**
- `enabled` - whether to enable

```go
package main

import "github.com/cybergodev/env"

func main() {
	// Enable at application startup
	env.SetMemoryLockEnabled(true)

	// Every SecureValue created afterwards attempts to lock
}
```

---

### IsMemoryLockEnabled

```go
func IsMemoryLockEnabled() bool
```

Reports whether memory locking is enabled.

**Returns:**
- `bool` - whether enabled

```go
if env.IsMemoryLockEnabled() {
    // memory locking is enabled
}
```

---

### SetMemoryLockStrict

```go
func SetMemoryLockStrict(strict bool)
```

Enables strict mode. When on, any memory lock failure prints a warning to stderr (`log.Printf`'s default target), regardless of the construction path.

Non-strict constructors such as `NewSecureValue` cannot return an error, so this warning is their only failure signal; the error return of `NewSecureValueStrict` is unaffected by this switch (see "Creation" above).

**Parameters:**
- `strict` - whether to enable strict mode

```go
env.SetMemoryLockEnabled(true)
env.SetMemoryLockStrict(true)

// NewSecureValue cannot return an error; if locking fails, this is printed:
// env: memory lock failed in strict mode: ...
secret := env.NewSecureValue("sensitive-data")
```

---

### IsMemoryLockStrict

```go
func IsMemoryLockStrict() bool
```

Reports whether memory locking is in strict mode (as set by `SetMemoryLockStrict`).

**Returns:**
- `bool` - whether enabled

```go
strict := env.IsMemoryLockStrict()
```

---

### IsMemoryLockSupported

```go
func IsMemoryLockSupported() bool
```

Reports whether the current platform supports memory locking.

**Returns:**
- `bool` - whether supported

| Platform | Supported |
|----------|-----------|
| Linux | ✅ |
| macOS | ✅ |
| Windows | ✅ |
| FreeBSD and other BSDs, Solaris | ❌ |
| wasm | ❌ |

:::tip Platform fallback
On platforms without a locking implementation (the ❌ rows above):

- `IsMemoryLockSupported()` returns false
- `SecureValue` objects can still be created and used normally
- with memory locking enabled, lock attempts fail and record the error, and `Masked()` shows the `lock-failed` suffix; with locking disabled there is no state suffix
:::

:::warning
A `true` return only means the platform supports locking, not that the process has sufficient privileges. Linux requires `CAP_IPC_LOCK` or root.
:::

```go
if env.IsMemoryLockSupported() {
    env.SetMemoryLockEnabled(true)
}
```

---

## Security Utility Functions

### ClearBytes

```go
func ClearBytes(b []byte)
```

Securely zeroes a byte slice. Call it as soon as sensitive data is no longer needed.

**Parameters:**
- `b` - the byte slice to zero

```go
sensitive := []byte("secret-data")
// use it...
env.ClearBytes(sensitive)
// sensitive is now all zeros
```

---

### IsSensitiveKey

```go
func IsSensitiveKey(key string) bool
```

Reports whether the key name matches a sensitive pattern.

**Parameters:**
- `key` - key name

**Returns:**
- `bool` - whether sensitive

```go
if env.IsSensitiveKey("DB_PASSWORD") {
    // sensitive key; handle it the secure way
    secret := env.GetSecure("DB_PASSWORD")
    if secret != nil {
        defer secret.Release()
    }
}
```

**Sensitive patterns:** password, secret, token, api_key, credential, etc.; see [Constants & Errors](./constants#sensitivekeypatterns) for the full pattern table.

Matching rules: a key containing any pattern matches (substring match, case-insensitive). The short patterns `AUTH`, `PAN`, `PWD`, `USERNAME` are exceptions and match only at **identifier boundaries** (SEC-06), so `AUTHOR` is not judged sensitive.

---

### MaskValue

```go
func MaskValue(key, value string) string
```

Returns a masked value depending on the key's sensitivity.

**Parameters:**
- `key` - key name
- `value` - original value

**Returns:**
- `string` - the masked value

**Rules:**
- sensitive key: returns `[MASKED]`
- non-sensitive key with length ≤ 20: returns `SanitizeForLog(value)`
- non-sensitive key with length > 20: takes the first 17 bytes plus `...`, then passes that through `SanitizeForLog`

```go
// Sensitive key - returns the fixed [MASKED]
masked := env.MaskValue("API_KEY", "secret123")
// Returns: [MASKED]

// Non-sensitive key - returns the sanitized original (truncated beyond 20 characters)
masked := env.MaskValue("APP_NAME", "myapp")
// Returns: myapp
```

---

### MaskKey

```go
func MaskKey(key string) string
```

Masks a key name for logging.

**Parameters:**
- `key` - key name

**Returns:**
- `string` - the masked key name, always `[MASKED]`

```go
masked := env.MaskKey("DB_PASSWORD")
// Returns: [MASKED]
```

---

### SanitizeForLog

```go
func SanitizeForLog(s string) string
```

Sanitizes sensitive key/value information from a string. It recognizes both the `key=value` form and YAML's `key: value` form and masks values based on key sensitivity; the HTTP Authorization `Bearer <token>` is masked as well. Key names and separators are kept as-is; only values are replaced. Control characters are removed too, except `\n` and `\t`.

**Parameters:**
- `s` - original string

**Returns:**
- `string` - the sanitized string

```go
// Sensitive key/value pairs are masked automatically
msg := "Connected with password=secret123 api_key=abc123"
clean := env.SanitizeForLog(msg)
// Returns: "Connected with password=[MASKED] api_key=[MASKED]"
```

---

### MaskSensitiveInString

```go
func MaskSensitiveInString(s string) string
```

Masks potentially sensitive content in a string, in two steps:

1. strings over 50 bytes are truncated to the first 47 bytes plus `...`
2. the result has `key=value`-shaped sensitive values masked

Truncation alone would let pairs like `password=...` slip through intact, so neither step can be skipped.

**Parameters:**
- `s` - original string

**Returns:**
- `string` - the masked string

```go
// Long strings are truncated (first 47 bytes kept, then "...")
long := "This is a very long string that exceeds 50 characters"
clean := env.MaskSensitiveInString(long)
// Returns: "This is a very long string that exceeds 50 char..."
```

:::tip When to use
Use it for long strings that may carry sensitive data — error details, parsed content — and get truncation and key/value masking in one step. When you only need `key=value` masking without truncation, use `SanitizeForLog`.
:::

---

## Complete Example

```go
package main

import (
	"fmt"
	"log"

	"github.com/cybergodev/env"
)

func main() {
	// Check for and enable memory locking
	if env.IsMemoryLockSupported() {
		env.SetMemoryLockEnabled(true)
		fmt.Println("Memory locking enabled")
	}

	// Load environment variables
	if err := env.Load(".env"); err != nil {
		log.Printf("Warning: %v", err)
	}

	// Get the secret securely
	apiKey := env.GetSecure("API_KEY")
	if apiKey == nil {
		log.Fatal("API_KEY not found")
	}
	defer apiKey.Release()

	// Use it safely
	fmt.Printf("API Key length: %d\n", apiKey.Length())
	fmt.Printf("API Key (masked): %s\n", apiKey.Masked())

	// Check the memory lock state
	if apiKey.IsMemoryLocked() {
		fmt.Println("Memory is locked")
	}

	// Check for lock errors
	if err := apiKey.MemoryLockError(); err != nil {
		fmt.Printf("Memory lock warning: %v\n", err)
	}

	// Pass it to another function
	connectAPI(apiKey.Reveal())

	// Use the security utility functions
	logMessage := "Processing with API_KEY=secret"
	safeMessage := env.SanitizeForLog(logMessage)
	fmt.Println(safeMessage) // Processing with API_KEY=[MASKED]
}

func connectAPI(key string) {
	// connect with the key...
	fmt.Printf("Connecting with key of length %d\n", len(key))
}
```

---

## Internal Implementation

### Object pool

`SecureValue` uses a `sync.Pool` to reduce allocations:

```go
var secureValuePool = sync.Pool{
    New: func() any {
        sv := &SecureValue{}
        runtime.SetFinalizer(sv, (*SecureValue).finalize) // set once when the object is first created, for its lifetime
        return sv
    },
}
```

### GC finalizer

The finalizer is set once when the object is first created and stays for its lifetime (see the object pool above). It zeroes the data when the object becomes unreachable; triggered on an already-closed object it is a no-op.

### Secure zeroing

Zeroes the slice's **entire capacity** (including the `[len, cap)` residue), writing through `unsafe.Pointer` to defeat compiler optimizations; must be called while holding the `sv.mu` lock:

```go
func (sv *SecureValue) clearDataLocked() {
    full := sv.data[:cap(sv.data)]
    if len(full) == 0 {
        return
    }
    // Unlock the memory (if locked)
    if sv.locked {
        internal.UnlockMemory(sv.data)
        sv.locked = false
    }
    dataPtr := unsafe.Pointer(&full[0])
    for i := range full {
        *(*byte)(unsafe.Add(dataPtr, i)) = 0
    }
    runtime.KeepAlive(full)
    sv.data = nil
    sv.lockErr = nil
}
```

---

## Leak-proof Interfaces and Lifecycle Details

### Leak-proof stringification interfaces

`SecureValue` implements a set of "safe stringification" interfaces so secrets do **not** leak through the usual formatting paths:

| Interface | Behavior |
|-----------|----------|
| `fmt.Stringer` (`String()`) | Returns the masked representation (same as `Masked()`); `fmt.Printf("%v")` and `log.Println` are safe |
| `json.Marshaler` (`MarshalJSON()`) | JSON serialization emits the masked string; the plaintext never enters JSON |
| `encoding.TextMarshaler` (`MarshalText()`) | Text encoders (XML, text/template, structured loggers) emit the mask |

There are only two explicit paths to the plaintext: `Reveal()` returns a string copy, `Bytes()` returns a `[]byte` copy.

### Close vs. Release

| Method | Zeroes and unlocks the data | Returns to the pool | Best for |
|--------|:---------------------------:|:-------------------:|----------|
| `Close()` | ✅ | ❌ | Ordinary one-shot use |
| `Release()` | ✅ | ✅ | High-frequency create/destroy scenarios (reuse lowers allocations) |

Both are safe to call repeatedly with no side effects. Dropping an unclosed object still has a safety net: the GC finalizer zeroes it automatically when the object becomes unreachable. `runtime.SetFinalizer` is set only once at first creation, so pooled reuse never pays that cost twice.

### Masked output format

The masked representation carries the lock state, so logs can verify that protection is actually in effect:

```text
[SECURE:24 bytes]             // global memory locking not enabled at call time (no suffix)
[SECURE:24 bytes locked]      // locked
[SECURE:24 bytes lock-failed] // lock failed (troubleshoot together with MemoryLockError)
[SECURE:24 bytes unlocked]    // locking enabled globally at call time, but the value is unlocked with no recorded error
[SECURE:0 bytes]              // empty value (no suffix, even when global memory locking is enabled)
[CLOSED]                      // closed
[NIL]                         // nil receiver
```

`unlocked` means "memory locking is enabled globally, but this value is not locked" — typically because the value was created before the switch was turned on and never attempted a lock at creation. The suffix depends on the global switch at call time: when the switch is false at call time no suffix is added at all, so do not read that as `unlocked`; for the full state determination and troubleshooting see [Memory Locking](../security/memory-locking).

### Lock-state queries

- `IsMemoryLocked()`: whether this value's memory is currently locked
- `MemoryLockError()`: the error from the most recent lock failure (nil on success or when never attempted); when troubleshooting permission problems in strict mode, look here first

### GetSecure returns a defensive copy

The `*SecureValue` returned by `Loader.GetSecure` is an **independent copy** from the storage layer whose lifecycle does not affect the Loader: the caller owns `Close`/`Release`, and the original held inside the Loader is untouched.

### Zero the Bytes copy after use

The copy returned by `Bytes()` must be zeroed explicitly when you are done. GC does not zero ordinary byte slices:

```go
package main

import (
	"fmt"

	"github.com/cybergodev/env"
)

func main() {
	sv := env.NewSecureValue("my-secret")
	defer sv.Release()

	data := sv.Bytes()
	defer env.ClearBytes(data) // zero it after use; no residue left

	fmt.Println(len(data))
	// Output: 9
}
```

## Related Documentation

- [Constants & Errors](./constants) - forbidden keys, sensitive key patterns, error types
- [Security Overview](../security/) - security architecture and core features
- [Production Checklist](../security/production-checklist) - pre-launch security checks
- [Loader API](./loader) - the GetSecure method
