---
sidebar_label: "FAQ"
title: "FAQ - CyberGo DD | Frequently Asked Questions"
description: "CyberGo DD FAQ: global vs custom loggers, Fatal exit, multi-output and rotation, filtering timeouts, HMAC signing, AddWriter errors, and test log capture."
sidebar_position: 1
---

# FAQ

## What is the difference between the global logger and a custom logger?

**Answer:** The **global logger** is used directly via package-level functions such as `dd.Info()`, suitable for simple scenarios. A **custom logger** is created via `dd.New()`, supporting independent configuration and lifecycle management.

```go
// Global logger
dd.Info("global log")

// Custom logger
logger, _ := dd.New(dd.JSONConfig())
logger.Info("independent log")
```

## How do I initialize the global logger at program startup?

**Answer:** Call `InitDefault` in `init()`:

```go
func init() {
    err := dd.InitDefault(dd.JSONConfig())
    if err != nil {
        log.Fatal(err)
    }
}
```

Or via `SetDefault`:

```go
cfg := dd.DefaultConfig()
cfg.Format = dd.FormatJSON
cfg.Targets = []dd.OutputTarget{
    dd.ConsoleOutput(),
    dd.FileOutput("logs/app.json"),
}
logger, _ := dd.New(cfg)
dd.SetDefault(logger)
```

## What happens with Fatal-level logs?

**Answer:** `Fatal` / `Fatalf` / `FatalWith` call `os.Exit(1)` after emitting the log (**deferred functions will not run**; internally it first tries to `Close()` to flush pending logs, waiting up to 5 seconds). You can customize the exit behavior via `FatalHandler`; for resource cleanup, use `ErrorWith` + an explicit `Shutdown(ctx)` instead.

## How do I output to both console and file?

**Answer:** Combine multiple targets in `Targets`:

```go
cfg := dd.DefaultConfig()
cfg.Targets = []dd.OutputTarget{
    dd.ConsoleOutput(),
    dd.FileOutput("logs/app.log"),
}
logger, _ := dd.New(cfg)

// Or JSON format
cfg = dd.DefaultConfig()
cfg.Format = dd.FormatJSON
cfg.Targets = []dd.OutputTarget{
    dd.ConsoleOutput(),
    dd.FileOutput("logs/app.json"),
}
logger, _ = dd.New(cfg)
```

## How do I dynamically change the log level?

**Answer:** Call `SetLevel` at runtime (on a Logger or on the global logger):

```go
_ = logger.SetLevel(dd.LevelDebug)  // Modify at runtime (returns an error)
_ = dd.SetLevel(dd.LevelDebug)      // Modify the global logger's level
```

## How do I configure the file-rotation strategy?

**Answer:** Configure via `FileWriter`:

```go
fw, _ := dd.NewFileWriter("logs/app.log",
    dd.DefaultFileWriterConfig(),  // 100MB, 30 days, 10 backups
)
```

## Will logging affect program performance?

**Answer:** DD incorporates the following performance-focused design choices:
- Low-allocation optimization on hot paths
- Atomic level checks, lock-free
- Sensitive-data filtering for large inputs (>=10KB) runs in a separate goroutine with timeout protection; small inputs are processed synchronously
- Optional buffered writes to reduce I/O

## How do I optimize for high-throughput scenarios?

**Answer:**
1. Use `BufferedWriter` to reduce I/O
2. Check the level before building fields
3. Consider enabling log sampling
4. Avoid `Any` fields on hot paths

See [Performance Tuning](../advanced/performance).

## How does sensitive-data filtering work?

**Answer:** `SensitiveDataFilter` uses regex pattern matching to automatically replace matching sensitive values with `[REDACTED]` before the log is written. Small inputs are processed synchronously; for large inputs the regex scan runs in a separate goroutine, but the **caller blocks waiting for the result** (the wait scales with input size — a fixed 50ms for inputs up to 32KB, then +200ms per additional 32KB; large inputs over 10KB return `[REDACTED]` on timeout).

## How do I customize sensitive-data patterns?

**Answer:** Pass custom regexes to `NewCustomSensitiveDataFilter` (ReDoS validation built in):

```go
filter, err := dd.NewCustomSensitiveDataFilter(
    `(?i)my_secret_field\s*[:=]\s*\S+`,
)
if err != nil {
    log.Fatal(err)
}
```

See [Sensitive Data Filtering](../guides/security/sensitive-filtering).

## How do I ensure logs are not tampered with?

**Answer:** Use `IntegritySigner` to HMAC-sign logs:

```go
cfg, _ := dd.DefaultIntegrityConfigSafe()
signer, _ := dd.NewIntegritySigner(cfg)
sig := signer.Sign(logMessage)
// Verify: signer.Verify(signedEntry)
```

See [Integrity](../guides/security/integrity).

## Why does AddWriter return an error?

**Answer:** `AddWriter` returns an error in the following cases:
- `ErrNilWriter` -- a nil Writer was passed
- `ErrLoggerClosed` -- the logger is closed
- `ErrMaxWritersExceeded` -- the writer count exceeds the limit (100)

## How do I handle write failures?

**Answer:** Register a callback via `SetWriteErrorHandler`:

```go
logger.SetWriteErrorHandler(func(w io.Writer, err error) {
    // Custom handling
    metrics.WriteErrors.Inc()
})
```

## How do I capture logs in tests?

**Answer:** Use `LoggerRecorder`:

```go
rec := dd.NewLoggerRecorder()
logger, _ := rec.NewLogger()

logger.Info("test")

if !rec.ContainsMessage("test") {
    t.Error("expected log not found")
}
```

See [Test Helper](../api-reference/dev-tools/recorder).

## Next Steps

- [Quick Start](../getting-started/) -- Getting started guide
- [API Reference](../api-reference/) -- Complete API
- [Production Checklist](../guides/security/production-checklist) -- Pre-launch checks
