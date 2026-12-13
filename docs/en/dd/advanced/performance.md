---
sidebar_label: "Performance"
title: "Performance Tuning - CyberGo DD | High-Performance Logging"
description: "CyberGo DD performance tuning guide: level checks, BufferedWriter tuning, sampling, rotation and multi-file separation, typed fields vs Any, shutdown cleanup."
sidebar_position: 1
---

# Performance Tuning

DD's performance model is built on buffer pooling and atomic operations, keeping hot paths at 0 allocs/op; this page covers tuning techniques on top of that foundation.

## Benchmark Data

Published figures from the DD repository README:

| Metric | Value | Notes / Conditions |
|--------|-------|--------------------|
| Hot-path memory allocations | 0 allocs/op | Simple, structured, and JSON logging paths with buffer pooling |

Source: the [DD repository README](https://github.com/cybergodev/dd), "Zero-Allocation Hot Path" feature note. Actual figures vary by machine, Go version, and logging workload — benchmark on your own workload before drawing conclusions.

## Low-Allocation Optimization

DD minimizes memory allocations on hot paths:

- `IsLevelEnabled()` checks use atomic operations, lock-free
- Structured fields use pre-allocated buffers
- Avoids formatting messages when the log level does not match

## Level Checks

On hot paths, check the level first to avoid unnecessary field construction:

```go
// Recommended: check level first
if logger.IsDebugEnabled() {
    logger.DebugWith("detailed info",
        dd.String("data", expensiveToString()),
        dd.Int("size", len(largeSlice)),
    )
}

// Not recommended: always build fields
logger.DebugWith("detailed info",
    dd.String("data", expensiveToString()),
)
```

## Buffered Writes

Use `BufferedWriter` to reduce I/O syscalls:

```go
fw, _ := dd.NewFileWriter("logs/app.log", dd.DefaultFileWriterConfig())
bwCfg := dd.DefaultBufferedWriterConfig()
bwCfg.BufferSize = 8192
bw, _ := dd.NewBufferedWriter(fw, bwCfg)  // 8KB buffer

cfg := dd.DefaultConfig()
cfg.Targets = []dd.OutputTarget{dd.CustomOutput(bw)}
logger, _ := dd.New(cfg)
defer logger.Close()  // Close auto-flushes
```

:::tip Buffer Size
4KB-16KB is recommended. Too small a buffer fails to effectively reduce syscalls; too large a buffer increases memory usage and latency.
:::

## Log Sampling

For high-throughput scenarios, enable log sampling to reduce repeated logs:

```go
logger.SetSampling(&dd.SamplingConfig{
    Enabled:    true,
    Initial:    100,    // First 100 entries all logged
    Thereafter: 10,     // After that, 1 of every 10
    Tick:       time.Minute, // Reset the counter every minute
})

// Adjust dynamically at runtime
cfg := logger.GetSampling()
```

## File-Write Optimization

### Reasonable Rotation Configuration

```go
fw, _ := dd.NewFileWriter("logs/app.log", dd.DefaultFileWriterConfig())
// Defaults: 100MB / 30 days / 10 backups
```

- Too-small files cause frequent rotation and more I/O
- Too many backups consume disk space
- Tune parameters based on actual log volume

### Multi-file Separation

```go
// Separate by level
infoWriter, _ := dd.NewFileWriter("logs/info.log", dd.DefaultFileWriterConfig())
errorWriter, _ := dd.NewFileWriter("logs/error.log", dd.DefaultFileWriterConfig())
```

## Writer Management

### Dynamically Add/Remove Writers

```go
// Add dynamically at runtime
logger.AddWriter(newWriter)

// Remove unneeded Writers
logger.RemoveWriter(oldWriter)
```

### Avoid Too Many Writers

Each Writer adds write latency. A rule of thumb is no more than 3-4 Writers (a heuristic, not a library limit — the cap is 100).

## Field Optimization

### Use Typed Fields

```go
// Recommended: typed constructors
dd.Int("count", 42)
dd.String("name", "test")

// Avoid using Any for complex types on hot paths (the filtering and formatting stages require reflection)
dd.Any("payload", complexStruct)
```

### Avoid Large Objects

```go
// Not recommended: logging a large object
logger.InfoWith("data", dd.Any("payload", hugeStruct))

// Recommended: log only key information
logger.InfoWith("data",
    dd.Int("count", len(items)),
    dd.String("first", items[0].Name),
)
```

## Shutdown and Cleanup

```go
// Wait for filter goroutines to finish
logger.WaitForFilterGoroutines(3 * time.Second)

// Graceful shutdown; waits for all buffers to flush
ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
defer cancel()
logger.Shutdown(ctx)
```

## Next Steps

- [Output Targets](../api-reference/output-integration/writers) -- FileWriter, BufferedWriter API
- [Config](../api-reference/core/config) -- Performance-related config options
- [Production Checklist](../guides/security/production-checklist) -- Pre-launch checks
