---
sidebar_label: "Concurrency & Lifecycle"
title: "Concurrency & Lifecycle - CyberGo env | Goroutine safety"
description: "CyberGo env concurrency and lifecycle: Load singleton init, ResetDefaultLoader, Apply/Close/Delete process-env rules, 32-shard storage, fast single-key reads."
sidebar_position: 9
---

# Concurrency & Lifecycle

Every public API in env is concurrency-safe, and a single `Loader` can be shared across goroutines; concurrency safety does not cover lifecycle semantics. Three things decide how the program behaves under long-running workloads and test isolation: how the global singleton is initialized and reset; what `Apply`/`Close`/`Delete` each do to the process environment (`os.Environ`); and which write wins when the same key is written concurrently.

## Global Mode Lifecycle

### One-Shot Initialization

`Load()` and `LoadWithConfig()` initialize the package-level default loader (the singleton). This is an **explicitly initialized** singleton with no lazy auto-creation: the singleton assignment is checked under a mutex and allowed exactly once. A repeated call returns `ErrAlreadyInitialized`, and the loader created by that call is closed and discarded immediately:

```go
if err := env.Load(".env"); err != nil {
    log.Fatal(err)
}

// A second initialization is rejected
err := env.Load(".env.local")
fmt.Println(errors.Is(err, env.ErrAlreadyInitialized)) // Output: true
```

Concurrent `Load()` calls from multiple goroutines are also safe: the mutex guarantees that exactly one call succeeds and the rest receive `ErrAlreadyInitialized`.

`Load()` **forces** `AutoApply = true`: every loaded variable is written to the process environment immediately. `LoadWithConfig` forces the same behavior even when the passed config says `false`. This is what makes the package-level getters work at all. When you need manual control over the apply timing, use instance mode with `New()`, whose default `AutoApply` is `false`.

### Behavior Before Initialization

Using package-level functions before `Load()`/`LoadWithConfig()` splits into "reads stay silent, writes and validation error":

| Operation | Behavior when not initialized |
|-----------|-------------------------------|
| `GetString` / `GetInt` / `GetBool` and other Get* | Returns the provided default (or the zero value if none was given), **no error** |
| `Lookup` | Returns `("", false)` |
| `Keys` / `All` / `Len` / `GetSecure` | Returns `nil` / `nil` / `0` / `nil`, in that order |
| `Set` / `Delete` / `Validate` / `ParseInto` | Returns `ErrNotInitialized` |

:::warning
Before initialization, getters silently return defaults: neither a mistyped key nor a missed `Load()` call raises an error, and the program keeps running on default values. When that happens, first confirm the startup path actually ran `Load()`, then check whether another test case called `ResetDefaultLoader()`.
:::

### ResetDefaultLoader: Resetting the Singleton

`ResetDefaultLoader()` atomically swaps out the current singleton and closes the old loader outside the lock, returning whatever error the close produced (`nil` when no singleton was ever set or the close succeeded). Closing outside the lock keeps slow cleanup from happening while holding it.

```go
if err := env.ResetDefaultLoader(); err != nil {
    log.Printf("warning: failed to reset loader: %v", err)
}
```

After a reset, `Load()` can be called again to re-initialize. This function targets **test isolation and program startup**; a normally running application initializes once and should not reset repeatedly. Between the reset and the re-initialization, package-level functions are briefly uninitialized (reads return defaults, and `Set`/`Delete`/`Validate`/`ParseInto` return `ErrNotInitialized`).

:::warning
`ResetDefaultLoader()` closes the old loader but does **not** undo the variables it already applied to the process environment (see the `Close` semantics below). Tests that need a clean process environment must also call `os.Unsetenv` themselves or use instance mode.
:::

## Loader Instance Lifecycle

### Creation: New()

`New()` creates a fully independent loader instance: it does not touch the global singleton, repeated calls do not interfere with each other, and variables reach the process environment only when `cfg.AutoApply = true`. When `Filenames` is configured, creation loads those files automatically. The typical lifecycle is **create → load → apply → use → close**:

```go
loader, err := env.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer loader.Close()

if err := loader.LoadFiles("app.env"); err != nil {
    log.Fatal(err)
}
// A failed Apply means "partially applied": keys written before the failure
// are not rolled back and IsApplied() stays false.
// This only logs and continues; production code should Delete the keys one
// by one, or fix the environment and Apply again.
if err := loader.Apply(); err != nil {
    log.Printf("apply failed (partially applied): %v", err)
}
// ... use loader ...
```

### Applying to the Process Environment: Apply()

`Apply()` writes the in-memory variables to the process environment. To decide whether a key already exists it uses `LookupEnv` internally, so "not set" is correctly distinguished from "explicitly empty". By default (`OverwriteExisting = false`) existing keys are skipped; they are rewritten only when `OverwriteExisting = true`.

Keys this loader actually wrote to the process environment are recorded in the internal `appliedKeys` set — the basis that lets `Delete()` undo precisely.

With `AutoApply` enabled there is no need to call `Apply()` manually: loading files and single `Set` calls sync to the process environment immediately.

A failed `Apply()` means a **partial apply**: keys written before the failure are not rolled back and `IsApplied()` stays `false`. So on failure, log the error and continue (or `Delete()` key by key, fix the environment, and `Apply` again) instead of panicking; see [Loader API · Apply](../api-reference/loader#apply) for the full semantics.

### Closing: Close()

`Close()` securely zeroes and unlocks every value stored in memory (sensitive values are wiped byte by byte; unlocking happens before zeroing), then closes each custom parser that implements `io.Closer` as well as the component factory the loader itself owns. `Close` is idempotent: calling it again on a closed or `nil` loader returns no error.

Key semantics: **`Close()` zeroes and unlocks the in-memory copies; it does not undo the process environment**. Variables previously written to the process environment via `Apply`, `AutoApply`, or `Set` with `AutoApply` remain in place; if they must leave the process environment before closing, call `Delete()` per key.

Behavior after closing:

| Operation | Behavior after Close |
|-----------|----------------------|
| `Lookup` / `GetSecure` | `("", false)` / `nil`, no error |
| `GetString` / `GetInt` and other Get* | Returns the provided default (or the zero value if none was given) |
| `Keys` / `All` / `Len` / `ParseInto` | Returns `nil` / `nil` / `0` / `ErrClosed`, in that order |
| `Set` / `Delete` / `Apply` / `LoadFiles` / `Validate` | Returns `ErrClosed` |
| `Close` / `IsClosed` | Idempotent `nil` / `true` |

### Per-Key Undo: Delete()

`Delete(key)` does two things: it removes the key from the loader's memory, and it calls `Unsetenv` in sync **only when this loader is the one that wrote the key to the process environment** (a hit in the `appliedKeys` tracking).

The per-key tracking is deliberate: without this ownership check, unconditionally calling `Unsetenv` for any key of the same name would destroy foreign process variables the loader never wrote, such as `HOME` or `TERM`.

### Full Lifecycle Example

```go
package main

import (
	"fmt"
	"log"
	"os"

	"github.com/cybergodev/env"
)

func main() {
	// Prepare a demo config file
	const file = "lifecycle_demo.env"
	if err := os.WriteFile(file, []byte("MY_APP_MODE=demo\n"), 0o600); err != nil {
		panic(err)
	}
	defer os.Remove(file)

	cfg := env.DefaultConfig() // AutoApply=false: Apply must be called manually
	cfg.Filenames = nil        // Load explicitly via LoadFiles below

	loader, err := env.New(cfg)
	if err != nil {
		panic(err)
	}

	// Load into memory (not yet in the process environment)
	if err := loader.LoadFiles(file); err != nil {
		panic(err)
	}

	// Write to the process environment. A failed Apply means "partially
	// applied": keys already written are not rolled back and IsApplied()
	// stays false, so log the error and continue rather than panicking.
	if err := loader.Apply(); err != nil {
		log.Printf("apply failed (partially applied): %v", err)
	}
	mode, ok := os.LookupEnv("MY_APP_MODE")
	fmt.Println("after Apply, in process:", mode, ok)

	// Close: zeroes and unlocks memory, but process-environment variables remain
	if err := loader.Close(); err != nil {
		panic(err)
	}
	_, ok = loader.Lookup("MY_APP_MODE")
	fmt.Println("after Close, in loader:", ok)
	mode, ok = os.LookupEnv("MY_APP_MODE")
	fmt.Println("after Close, in process:", mode, ok)
	// Output:
	// after Apply, in process: demo true
	// after Close, in loader: false
	// after Close, in process: demo true
}
```

The per-key protection of `Delete()` can be verified with this example:

```go
package main

import (
	"fmt"
	"os"

	"github.com/cybergodev/env"
)

func main() {
	// A foreign variable that already exists in the process
	// (simulating system variables like HOME/TERM)
	if err := os.Setenv("FOREIGN_VAR", "keep"); err != nil {
		panic(err)
	}
	defer os.Unsetenv("FOREIGN_VAR")

	cfg := env.DefaultConfig()
	cfg.AutoApply = true // Set writes straight to the process environment
	cfg.Filenames = nil

	loader, err := env.New(cfg)
	if err != nil {
		panic(err)
	}
	defer loader.Close()

	if err := loader.Set("MY_APP_TOKEN", "secret"); err != nil {
		panic(err)
	}

	// Delete a key this loader wrote: removed from memory
	// and from the process environment together
	if err := loader.Delete("MY_APP_TOKEN"); err != nil {
		panic(err)
	}
	_, tokenInProc := os.LookupEnv("MY_APP_TOKEN")

	// Delete a key this loader never wrote: the process environment is untouched
	if err := loader.Delete("FOREIGN_VAR"); err != nil {
		panic(err)
	}
	_, foreignInProc := os.LookupEnv("FOREIGN_VAR")

	fmt.Println("MY_APP_TOKEN in process:", tokenInProc)
	fmt.Println("FOREIGN_VAR in process:", foreignInProc)
	// Output:
	// MY_APP_TOKEN in process: false
	// FOREIGN_VAR in process: true
}
```

## Concurrency Safety Model

env's concurrency design has three layers: the storage layer uses sharded locks to reduce contention, the read path uses atomic flags to bypass the loader-level mutex, and the global singleton uses an atomic pointer. Every public API can be called from multiple goroutines at once with no external synchronization; concurrency safety is continuously verified by the `-race` detector.

| Layer | Mechanism |
|-------|-----------|
| Variable storage (secureMap) | **32** shards, each with its own RWMutex, to reduce lock contention; an atomic counter supports O(1) `Len()` |
| Single-key reads (`Lookup` / `GetSecure`; every Get* builds on `Lookup`) | Fast path: closed state checked via an atomic bit (`closedFast`) plus the shard's internal lock — no loader-level mutex |
| Multi-key reads (`All` / `Keys`) | Preallocates capacity from the atomic counter, then walks shard by shard under read locks, returning an approximate snapshot that is **not guaranteed to be consistent across shards**; other modifications made during concurrent writes may not be visible |
| `ParseInto` | Takes one snapshot under the loader read lock, releases it, then maps into the target struct |
| Writes (`Set` / `Delete` / `Apply`) | Loader-level write lock; `Set` with `OverwriteExisting = true` and no `AutoApply` takes a read-lock fast path |
| Global singleton | Atomic pointer reads; `Load` and `ResetDefaultLoader` set or swap under a lock |
| `SecureValue` | Mutex-protected data access plus an atomic closed bit; concurrent `Release` is safe |

### Racing Against Close

Reads racing with `Close()` do not crash on a data race. A single-key read observes either the pre-close value or the post-zeroing state (default / `("", false)` / `nil`) — never a panic, never torn data. Called after the close completes, `ParseInto` returns `ErrClosed`, `All` / `Keys` return `nil`, and `Len` returns 0.

### Concurrent Writes and OverwriteExisting

How `Set` treats an existing key depends on `OverwriteExisting`:

| Configuration | `Set` on an existing key |
|---------------|--------------------------|
| `false` (`DefaultConfig` / `ProductionConfig`) | Skipped silently; the first write wins, no error |
| `true` (`DevelopmentConfig` / `TestingConfig`) | Overwrites |

So when **multiple goroutines repeatedly write the same key** and you want "last write wins", you must use a config with `OverwriteExisting = true` (such as `DevelopmentConfig`).

### Multi-goroutine Concurrent Read/Write Example

```go
package main

import (
	"fmt"
	"sync"

	"github.com/cybergodev/env"
)

func main() {
	cfg := env.DevelopmentConfig() // OverwriteExisting=true, repeated Set takes effect
	cfg.Filenames = nil            // load no files, keeping the output deterministic

	loader, err := env.New(cfg)
	if err != nil {
		panic(err)
	}
	defer loader.Close()

	if err := loader.Set("APP_NAME", "demo"); err != nil {
		panic(err)
	}

	var wg sync.WaitGroup

	// 8 goroutines writing their own keys concurrently
	for i := range 8 {
		wg.Add(1)
		go func(id int) {
			defer wg.Done()
			key := fmt.Sprintf("WORKER_%d", id)
			if err := loader.Set(key, fmt.Sprintf("value-%d", id)); err != nil {
				fmt.Println("set error:", err)
			}
		}(i)
	}

	// Concurrent readers of existing keys at the same time
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_ = loader.GetString("APP_NAME")
		}()
	}

	wg.Wait()
	fmt.Println("APP_NAME =", loader.GetString("APP_NAME"))
	fmt.Println("total keys:", loader.Len())
	// Output:
	// APP_NAME = demo
	// total keys: 9
}
```

## Global Mode Full Example

The example below walks the full singleton lifecycle: uninitialized behavior → one-shot initialization → a rejected second initialization → re-initialization after a reset.

```go
package main

import (
	"errors"
	"fmt"
	"os"

	"github.com/cybergodev/env"
)

func main() {
	// Prepare a demo config file
	const file = ".env.global-demo"
	if err := os.WriteFile(file, []byte("GL_PORT=9000\n"), 0o600); err != nil {
		panic(err)
	}
	defer os.Remove(file)

	// 1) Not yet initialized: reads silently return defaults,
	//    Set/Delete/Validate/ParseInto return ErrNotInitialized
	fmt.Println("before Load, port =", env.GetInt("GL_PORT", 8080))
	if err := env.Set("GL_PORT", "9090"); err != nil {
		fmt.Println("before Load, Set is ErrNotInitialized:",
			errors.Is(err, env.ErrNotInitialized))
	}

	// 2) One-shot initialization (AutoApply forced, variables
	//    enter the process environment)
	if err := env.Load(file); err != nil {
		panic(err)
	}
	fmt.Println("after Load, port =", env.GetInt("GL_PORT"))
	_, inProc := os.LookupEnv("GL_PORT")
	fmt.Println("GL_PORT in process:", inProc)

	// 3) A repeated initialization is rejected
	err := env.Load(file)
	fmt.Println("second Load is ErrAlreadyInitialized:",
		errors.Is(err, env.ErrAlreadyInitialized))

	// 4) After resetting the singleton, Load works again
	if err := env.ResetDefaultLoader(); err != nil {
		panic(err)
	}
	if err := env.Load(file); err != nil {
		panic(err)
	}
	fmt.Println("reloaded, port =", env.GetInt("GL_PORT"))
	// Output:
	// before Load, port = 8080
	// before Load, Set is ErrNotInitialized: true
	// after Load, port = 9000
	// GL_PORT in process: true
	// second Load is ErrAlreadyInitialized: true
	// reloaded, port = 9000
}
```

## Resetting the Singleton Between Tests

The global singleton survives across test cases: a loader `Load()`ed by the previous case leaks into the next one, showing up as `ErrAlreadyInitialized` or stale values. The essentials:

- Reset once in TestMain, and check the error returned by `ResetDefaultLoader()`.
- Cases that use global mode call `Load()` themselves.
- `Load` forces `AutoApply = true` and `Close` does not undo the process environment, so tests must also clean the applied process variables with `t.Cleanup`.

The full TestMain template and process-variable cleanup are in [Testing · Cleaning Up Test State](./testing#cleaning-up-test-state); the in-memory filesystem is in [Testing · Mocking Filesystem](./testing#mocking-filesystem).

## Common Pitfalls

| Pitfall | Consequence | Correct approach |
|---------|-------------|------------------|
| Calling `Load()` from multiple code paths | Every call after the first returns `ErrAlreadyInitialized` | Initialize once in `main`/TestMain; use `ResetDefaultLoader()` in tests |
| Relying on Get* to error out and surface config problems before initialization | Getters silently return defaults, masking the problem | Call `Validate()` after startup, or probe with `Set` (write paths return `ErrNotInitialized`; an uninitialized `Lookup` returns `("", false)` just like a missing key) |
| Expecting the process environment to be restored after `Close()` | Applied variables remain in the process environment | `Delete()` each key before closing (`Close` only clears the in-memory copies and never touches the process environment) |
| Concurrent or repeated writes to the same key without `OverwriteExisting` | Later writes are silently skipped and stale values are read | Use `DevelopmentConfig`/`TestingConfig`, or set `cfg.OverwriteExisting = true` explicitly |
| Creating multiple loaders with `New()` for the same config | Duplicated resources and a muddled process environment | Share one loader (it is concurrency-safe), or use global mode |
| Forgetting to `Close()` an instance loader | Sensitive values in memory are only zeroed at GC | `defer loader.Close()` |

## Next Steps

- [Testing](./testing): `TestingConfig`, in-memory filesystems, and fuller test-isolation patterns
- [Performance](../advanced/performance): benchmark data and tuning details for sharded storage and the single-key read fast path
- [Loader API Reference](../api-reference/loader): full signatures and error semantics of `Apply`/`Close`/`Delete` and the other methods
