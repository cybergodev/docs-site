---
sidebar_label: "Performance"
title: "Performance - CyberGo env | High-Concurrency Tuning"
description: "CyberGo env performance guide: 32-shard locking, single-key read fast path, sync.Pool reuse of SecureValue, mlock tradeoffs, lock hold-time and audit costs."
sidebar_position: 1
---

# Performance

env's performance model rests on three mechanisms: 32-shard storage spreads lock contention across 32 independent locks, single-key reads take a fast path that skips the loader-level mutex, and `SecureValue` is reused through `sync.Pool`. The sections below cover each mechanism, its benefits, and the tuning switches.

## Concurrency Safety

### Thread-Safety Guarantees

All `Loader` methods are thread-safe:

```go
loader, _ := env.New(env.DefaultConfig())
defer loader.Close()

var wg sync.WaitGroup

// Concurrent reads
for i := 0; i < 100; i++ {
    wg.Add(1)
    go func() {
        defer wg.Done()
        loader.GetString("KEY")
    }()
}

// Concurrent writes
for i := 0; i < 100; i++ {
    wg.Add(1)
    go func(n int) {
        defer wg.Done()
        loader.Set(fmt.Sprintf("KEY_%d", n), "value")
    }(i)
}

wg.Wait()
```

### Package-Level Functions Are Thread-Safe

Package-level functions use the default loader and are thread-safe as well:

```go
var wg sync.WaitGroup

for i := 0; i < 100; i++ {
    wg.Add(1)
    go func() {
        defer wg.Done()
        env.GetString("KEY", "default")
    }()
}

wg.Wait()
```

### Internal Implementation

The library uses sharded storage (`secureMap`) to reduce lock contention: all variables are stored as `SecureValue` entries distributed across 32 shards (raised from 8 to 32 in v1.3.0):

```text
┌──────────────────────────────────────────────┐
│              Loader (32 shards)              │
├──────────────────────────────────────────────┤
│  ┌─────────┐ ┌─────────┐        ┌──────────┐ │
│  │ Shard 0 │ │ Shard 1 │  ...   │ Shard 31 │ │
│  │  Lock   │ │  Lock   │        │   Lock   │ │
│  │  Data   │ │  Data   │        │   Data   │ │
│  └─────────┘ └─────────┘        └──────────┘ │
└──────────────────────────────────────────────┘
```

- Keys are mapped to shards by `internal.HashKey` (multiplicative hash for short keys, sampled FNV-1a for long ones)
- Each shard owns an independent `sync.RWMutex`
- Reads and writes on different shards run fully in parallel; lock contention is spread across 32 locks

## Object Pool

### Why an Object Pool

Frequently creating and destroying objects increases GC pressure:

```text
Without a pool:
create object → use → GC reclaims → create object → use → GC reclaims ...

With a pool:
create object → use → return to pool → acquire → use → return to pool ...
```

### The SecureValue Pool

`SecureValue` objects are pooled:

```go
// Acquire a SecureValue (reused from the pool when an idle object exists, otherwise newly allocated)
secret := env.GetSecure("API_KEY")

// Use it (Reveal returns plaintext; String/Masked return the mask)
value := secret.Reveal()

// Return the object to the pool
secret.Release()  // zeroes, unlocks, and returns it to the pool; Close() zeroes and unlocks but does not return it
```

### Using the Pool Correctly

**Release promptly:**

```go
func processData() {
    secret := env.GetSecure("SECRET")
    defer secret.Release()  // release as soon as you are done

    // use secret...
}
```

**Do not hold references:**

```go
// Wrong: holding a reference to an object already returned to the pool
var globalSecret *env.SecureValue

func init() {
    globalSecret = env.GetSecure("KEY")
    globalSecret.Release()  // zeroed and returned to the sync.Pool
}

func later() {
    // Dangerous: this object may already have been taken from the pool by another goroutine
    // and written with a different value — globalSecret now reads someone else's data
}

// Correct: acquire each time you need it
func getSecret() string {
    secret := env.GetSecure("KEY")
    defer secret.Release()
    return secret.Reveal()
}
```

**Check the closed state:**

```go
secret := env.GetSecure("KEY")

// Check before use
if secret.IsClosed() {
    // the object is closed and must not be used
}

// Close after use
secret.Close()

// Check after closing
if secret.IsClosed() {
    // closed
}
```

## Memory Safety

### Memory Locking

Memory locking keeps sensitive pages from being swapped to disk; it must be enabled explicitly at startup:

```go
// Check platform support
if env.IsMemoryLockSupported() {
    env.SetMemoryLockEnabled(true)
}
```

**Platform support:**

| Platform | Supported |
|----------|-----------|
| Linux | ✅ |
| macOS | ✅ |
| Windows | ✅ |
| Other platforms (FreeBSD/other BSDs, Solaris, WASM, etc.) | ❌ |

:::tip
See [SecureValue API - Memory Lock Configuration](../api-reference/secure-value#memory-lock-configuration) for the full configuration details.
:::

### Strict Mode

`SetMemoryLockStrict(true)` only changes whether failures are observable: by default a failed lock is silent (the value remains usable); with strict mode on, the failure produces a stderr warning. `NewSecureValueStrict` returns an error only when "memory locking is enabled and the lock failed" — independent of the strict switch.

```go
env.SetMemoryLockEnabled(true)
env.SetMemoryLockStrict(true)

secret, err := env.NewSecureValueStrict("sensitive_data")
if err != nil {
    // handle the error
}
if secret != nil {
    defer secret.Release()
}
```

When locking is enabled but the lock fails, `Masked()` shows `[SECURE:N bytes lock-failed]`. On platforms other than Linux/macOS/Windows, `IsMemoryLockSupported()` returns false, lock attempts fail, and the error is stored on the value (`Masked()` shows `lock-failed`); `SecureValue` remains fully usable.

### Secure Zeroing

Memory is zeroed automatically when a `SecureValue` is closed:

```go
secret := env.GetSecure("PASSWORD")
// internal storage: ['p', 'a', 's', 's', ...]

secret.Close()
// internal storage: [0, 0, 0, 0, ...]
```

Zero a byte slice manually:

```go
sensitiveBytes := []byte("secret")
env.ClearBytes(sensitiveBytes)
// sensitiveBytes is now all zeros
```

## Performance Patterns

### Read-Only After Initialization

Lowest overhead for read-heavy workloads: load the config and map it into a struct during startup, then only read that struct at runtime, never touching the loader.

```go
var config *Config

func init() {
    if err := env.Load(".env"); err != nil {
        panic(err)
    }

    config = &Config{}
    if err := env.ParseInto(config); err != nil {
        panic(err)
    }
}

// Safe to read from any goroutine
func getValue() string {
    return config.Key
}
```

### Dynamic Config Refresh

When config hot-reloading is needed, protect the ordering of "load" and "read" at the application layer with a single RWMutex:

```go
type ConfigManager struct {
    loader *env.Loader
    mu     sync.RWMutex
}

func (m *ConfigManager) Refresh() error {
    m.mu.Lock()
    defer m.mu.Unlock()

    return m.loader.LoadFiles(".env")
}

func (m *ConfigManager) Get(key string) string {
    m.mu.RLock()
    defer m.mu.RUnlock()

    return m.loader.GetString(key)
}
```

### Reduce Lock Hold Time

`GetString` takes no loader-level lock, and a single call is cheap. What really determines latency is the caller's own lock: if you fetch the value inside your own mutex and then do slow processing, other goroutines cannot acquire that lock for the entire processing duration. Keep the fetch inside the lock; move slow work outside it:

```go
// Not recommended: slow processing holds the caller's lock
func (s *Service) ProcessValue(key string) {
    s.mu.Lock()
    value := s.loader.GetString(key)
    processValue(value)  // the lock stays held for the entire slow operation
    s.mu.Unlock()
}

// Recommended: fetch inside the lock, process outside
func (s *Service) ProcessValue(key string) {
    s.mu.Lock()
    value := s.loader.GetString(key)
    s.mu.Unlock()

    processValue(value)
}
```

### Batch Operations

```go
// Fetch every value you need in one pass
func LoadAllConfig(loader *env.Loader) *Config {
    return &Config{
        Host:    loader.GetString("HOST"),
        Port:    loader.GetInt("PORT"),
        Debug:   loader.GetBool("DEBUG"),
        Timeout: loader.GetDuration("TIMEOUT"),
    }
}
```

### Avoid Frequent Calls

Single-key reads take no loader-level lock, but each call still parses the key name. On hot paths, cache config values into local variables or a struct:

```go
// Not recommended: the key is looked up again on every request
func Handler(w http.ResponseWriter, r *http.Request) {
    apiKey := env.GetString("API_KEY")  // every request pays the key lookup
    // ...
}

// Recommended: cache at startup
var apiKey string

func init() {
    env.Load(".env")
    apiKey = env.GetString("API_KEY")
}

func Handler(w http.ResponseWriter, r *http.Request) {
    // use the cached value directly
    // ...
}
```

## Performance Impact

### Object Pool Benefits

| Operation | Without pool | With pool |
|-----------|--------------|-----------|
| Allocations | N | ~constant |
| GC pressure | High | Low |
| Latency | Unstable | Stable |

### Memory Locking Overhead

The cost of memory locking (`mlock` on Linux / `VirtualLock` on Windows) is concentrated in one lock/unlock syscall each when a `SecureValue` is created and released; read operations (`Reveal` / `String` / `Masked`) are unaffected. Keep `SecureValue` small and short-lived: release as soon as you are done, and avoid holding large locked blocks for a long time. For the `Close()` vs `Release()` trade-off, see [SecureValue API - Close vs. Release](../api-reference/secure-value#close-vs-release).

## Benchmarks

### Read Performance

```go
func BenchmarkConcurrentRead(b *testing.B) {
    loader, _ := env.New(env.DefaultConfig())
    loader.Set("KEY", "value")

    b.RunParallel(func(pb *testing.PB) {
        for pb.Next() {
            loader.GetString("KEY")
        }
    })
}
```

### Write Performance

```go
func BenchmarkConcurrentWrite(b *testing.B) {
    loader, _ := env.New(env.DefaultConfig())

    var i int64
    b.RunParallel(func(pb *testing.PB) {
        for pb.Next() {
            n := atomic.AddInt64(&i, 1)
            loader.Set(fmt.Sprintf("KEY_%d", n), "value")
        }
    })
}
```

### Mixed Read/Write

```go
func BenchmarkMixedReadWrite(b *testing.B) {
    loader, _ := env.New(env.DefaultConfig())
    loader.Set("KEY", "value")

    b.RunParallel(func(pb *testing.PB) {
        i := 0
        for pb.Next() {
            if i%10 == 0 {
                loader.Set("KEY", "new_value")
            } else {
                loader.GetString("KEY")
            }
            i++
        }
    })
}
```

## Caveats

### The Write-Path Lock Window

`Set`, `Delete`, `Apply`, and `LoadFiles` all take the loader's write lock and serialize with each other; only when `OverwriteExisting = true` and `AutoApply` is off does `Set` take the read-lock fast path. For bulk imports, load a whole file at once instead of looping over `Set`:

```go
// Not recommended: one write-lock acquisition per key; with AutoApply, each also performs a Setenv
for key, value := range values {
    if err := loader.Set(key, value); err != nil {
        return err
    }
}

// Recommended: write a file and load it once — the whole batch takes the write lock only once
if err := loader.LoadFiles("batch.env"); err != nil {
    return err
}
```

When an expensive computation is passed as an argument to `Set`, it is evaluated before the call is entered and does not hold the loader's lock.

### Concurrent Access after Close

`GetString` returns no `error`, so calling it after `Close()` simply returns the empty string:

```go
loader, _ := env.New(cfg)

// Start a goroutine
go func() {
    time.Sleep(1 * time.Second)
    loader.GetString("KEY")  // returns the empty string (GetString returns no error)
}()

loader.Close()  // the main goroutine closes the loader
```

### Default Loader Reset

- `ResetDefaultLoader` is concurrency-safe and returns an `error` from closing the old loader; check and handle it
- After a reset and until the next `Load`, the package-level **write and validation** functions (`Set`/`Delete`/`Validate`/`ParseInto`) return `ErrNotInitialized`, while read functions return default or zero values; call it only in tests or during startup
- For the exact semantics, see [Package Functions](../api-reference/functions#resetdefaultloader)

## Internal Concurrency Implementation in Depth

The concurrency optimizations below come from the library's internal implementation (sharding model: [Internal Implementation](#internal-implementation) above); use them for evaluation and tuning. The quantitative figures (23.6% atomic-operation hotspot, finalizer ≈60% of creation cost) come from the library's benchmark and profiling records.

### Bucketed Batch Writes

`secureMap.SetAll` / `secureMap.SetAllIfAbsent` (the file-loading path) flat-allocates the whole batch of key/value pairs by bucket in one pass, then completes the entire batch write with **one lock acquisition per shard**. Existing keys are updated in place (reusing the `SecureValue` object), skipping the object-pool round trip and extra allocations.

### Lock Optimizations on the Read Path

- **Single-key reads bypass the loader-level read lock**: `Lookup`/`GetSecure` use an atomic closed flag to skip the loader-level read lock. Under high concurrency, the RWMutex's own reader count is the bottleneck
- **`secureMap.Has` is allocation-free**: it atomically reads only the closed flag and never copies the value string
- **`Get` avoids a second lock**: the shard read lock already guarantees `SecureValue` data stability, so the object-level read lock is skipped (it once accounted for 23.6% of atomic-operation hotspots in profiling)
- **`Set` fast path**: with `OverwriteExisting=true` and `AutoApply` off, only a read lock is needed, so concurrent `Set` calls do not serialize on the loader mutex

### The Object Pool and Finalizers

`SecureValue` is reused through `sync.Pool`. The GC finalizer is installed once, when the object is **first created** (about 60% of the creation cost); pooled reuse never pays it again. Overwriting an existing key resets in place, further reducing allocations.

### Approximate Snapshot Semantics

`Len` returns in O(1) via an atomic counter. `Keys`/`All` estimate capacity from the atomic count, then walk shard by shard under read locks. Under concurrent writes the result is therefore an **approximation**: modifications made during iteration are not guaranteed to be visible. When you need an exact snapshot, synchronize externally at the call site.

### Audit Overhead

With auditing enabled, the loading path pays extra for `time.Now` and event construction; with it disabled, these costs are avoided entirely. For high-frequency write workloads, enable auditing only under `ProductionConfig`, or switch to `ChannelAuditHandler` for asynchronous consumption.

## Related Documentation

- [SecureValue API](../api-reference/secure-value) - secure value handling and memory locking
- [Loader API](../api-reference/loader) - loader methods
- [Testing](../guides/testing) - benchmark examples
