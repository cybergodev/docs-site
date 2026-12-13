---
sidebar_label: "Hook System"
title: "Hook System - CyberGo DD | Lifecycle Hooks Guide"
description: "CyberGo DD hook system: 6 lifecycle events (BeforeLog, AfterLog, OnFilter, OnRotate, OnClose, OnError), HookRegistry, and HookContext usage scenarios."
sidebar_position: 2
---

# Hook System

Hooks execute custom logic at key points of the log lifecycle, such as before/after log writes, file rotation, and error occurrences.

## Hook Events

DD provides 6 lifecycle hook events:

| Event | When Triggered | Typical Use |
|-------|----------------|-------------|
| `HookBeforeLog` | Before a log is formatted (fields already filtered) | Conditional skip, sampling |
| `HookAfterLog` | After the log is written (triggered even if the write fails; write errors are reported via HookOnError) | Update metrics, send notifications |
| `HookOnFilter` | When sensitive data is redacted: field-value redaction (the hook receives the field key) or message-text redaction (empty key); the hook receives only the key, **never the original value** | Record redaction events, audit |
| `HookOnRotate` | After file rotation completes | Notify ops, upload old files |
| `HookOnClose` | When the Logger closes | Clean up resources, send final reports |
| `HookOnError` | When a write error occurs | Alerting, graceful degradation |

## Quick Start

### Using HooksConfig

```go
hooks := dd.NewHooksFromConfig(dd.HooksConfig{
    BeforeLog: []dd.Hook{func(ctx context.Context, hCtx *dd.HookContext) error {
        fmt.Printf("about to write: %s\n", hCtx.Message)
        return nil
    }},
    AfterLog: []dd.Hook{func(ctx context.Context, hCtx *dd.HookContext) error {
        metrics.LogCount.Inc()
        return nil
    }},
})

cfg := dd.DefaultConfig()
cfg.Hooks = hooks
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer logger.Close()
```

### Using HookRegistry

```go
registry := dd.NewHookRegistry()

// Register a BeforeLog hook: conditional handling by level
registry.Add(dd.HookBeforeLog, func(ctx context.Context, hCtx *dd.HookContext) error {
    fmt.Printf("about to write [%s]: %s\n", hCtx.Level, hCtx.Message)
    return nil
})

// Register an OnRotate hook
registry.Add(dd.HookOnRotate, func(ctx context.Context, hCtx *dd.HookContext) error {
    fmt.Printf("file rotated: %s\n", hCtx.Metadata)
    return nil
})

cfg := dd.DefaultConfig()
cfg.Hooks = registry
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer logger.Close()
```

## HookContext

Each hook receives a `HookContext` containing complete information about the current log:

```go
type HookContext struct {
    Event          HookEvent    // Triggered event type
    Level          LogLevel     // Log level
    Message        string       // Log message
    Fields         []Field      // Processed fields
    OriginalFields []Field      // Original fields (before filtering)
    Error          error        // Related error (OnError)
    Timestamp      time.Time    // Timestamp
    Writer         io.Writer    // Target Writer
    Metadata       map[string]any // Attached metadata
}
```

## Common Scenarios

### Metrics Collection

```go
var (
    logCounter   atomic.Int64
    errorCounter atomic.Int64
)

registry := dd.NewHookRegistry()

registry.Add(dd.HookAfterLog, func(ctx context.Context, hCtx *dd.HookContext) error {
    logCounter.Add(1)
    if hCtx.Level >= dd.LevelError {
        errorCounter.Add(1)
    }
    return nil
})

cfg := dd.DefaultConfig()
cfg.Hooks = registry
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer logger.Close()
```

### Log Sampling

For fixed-rate volume reduction (e.g., keep 1 of every 100 entries), do not use a BeforeLog error return — the error enters the error-handling path (WriteErrorHandler and the stderr fallback) and adds noise, while the built-in sampling gate is more efficient. Use the built-in [log sampling](./sampling) (`SamplingConfig`) instead.

A BeforeLog error return is appropriate for **content-based conditional** suppression, such as dropping individual entries that contain an unexpected field.

### File-Rotation Notification

```go
registry.Add(dd.HookOnRotate, func(ctx context.Context, hCtx *dd.HookContext) error {
    // Notify the monitoring system
    monitoring.Alert("log_rotated", map[string]any{
        "path": hCtx.Metadata["path"],
    })
    return nil
})
```

### Error Alerting

```go
registry.Add(dd.HookOnError, func(ctx context.Context, hCtx *dd.HookContext) error {
    // Send an alert
    alerting.Send(fmt.Sprintf("log write failed: %v", hCtx.Error))
    return nil
})
```

## Error Handling

### Global Error Handler

```go
hooks := dd.NewHooksFromConfig(dd.HooksConfig{
    BeforeLog: []dd.Hook{func(ctx context.Context, hCtx *dd.HookContext) error {
        // May return an error
        return someOperation()
    }},
    ErrorHandler: func(event dd.HookEvent, hCtx *dd.HookContext, err error) {
        log.Printf("hook %s failed: %v", event, err)
    },
})
```

### BeforeLog Aborting a Log

When a `BeforeLog` hook returns an error, the log entry is not written. Fatal entries are the exception: they are not suppressed by hooks — a Fatal entry is always written, and the Fatal termination flow then continues:

```go
registry.Add(dd.HookBeforeLog, func(ctx context.Context, hCtx *dd.HookContext) error {
    // Check a condition; skip if not met
    if shouldSkip(hCtx.Message) {
        return fmt.Errorf("skipped") // Prevents writing
    }
    return nil // Allow writing
})
```

:::warning Panics in Hooks
If a hook function panics, DD recovers automatically and converts the panic to an error, without affecting the main flow. Error handling has two cases: without an `ErrorHandler`, the first error (including a panic) stops execution of the remaining hooks; with an `ErrorHandler`, **all hooks still run** and each error is passed to it. In both cases, a `HookBeforeLog` error aborts that log entry.
:::

:::warning No log re-entry inside hooks
`HookBeforeLog`/`HookAfterLog` are dispatched synchronously within a logging call; a hook must not log again through any Logger — including other Logger instances. Re-entry is detected and the hook's write is dropped, and hook code should not rely on that fallback. One-shot events (`HookOnRotate`, `HookOnClose`) can log safely.
:::

## Dynamic Registration

```go
// To add a hook to an already-created Logger at runtime, the right way is logger.AddHook (Clone-Modify-Store, thread-safe)
if err := logger.AddHook(dd.HookAfterLog, newHookFunc); err != nil {
    log.Printf("failed to register hook: %v", err) // ErrNilHook or ErrLoggerClosed
}

// Remove at runtime: HookRegistry.Remove clears ALL hooks for the event (a single hook cannot be removed individually).
// For an already-created Logger: GetHooks() for a copy, Remove, then SetHooks() to write it back
if hooks := logger.GetHooks(); hooks != nil {
    hooks.Remove(dd.HookAfterLog)
    _ = logger.SetHooks(hooks)
}
```

:::warning registry cloning
When creating a Logger, the passed-in `registry` is cloned (after `dd.New(dd.Config{Hooks: registry})`, the Logger holds a copy); subsequent modifications to the original `registry` do not affect the already-created Logger. To change hooks of an **already-created Logger** at runtime, use `logger.AddHook(event, hook)` (internal Clone-Modify-Store).
:::

## Next Steps

- [Audit Logging](../security/audit-logging) -- Security audit integration
- [Distributed Tracing](../integration/context-tracing) -- Context integration
- [API Reference - Hooks](../../api-reference/core/hooks) -- Complete hook API
