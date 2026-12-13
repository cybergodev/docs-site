---
sidebar_label: "生命周期"
title: "Processor 生命周期 - CyberGo JSON | Close 幂等关闭与统计"
description: "Processor 生命周期：Close 幂等关闭、IsClosed 状态检查、ClearCache 清缓存、GetStats/GetHealthStatus 观测，含扩展钩子与全局处理器管理。"
sidebar_position: 110
---

# 生命周期与统计

生命周期方法覆盖处理器实例的观测、统计与释放：`Close` 排空在途操作后释放资源，`GetStats` 与 `GetHealthStatus` 暴露运行指标。

## 生命周期

### Close

签名：`func (p *Processor) Close() error`

方法 `Processor.Close` 关闭处理器并释放资源（缓存、安全校验器、钩子引用）。使用完 Processor 后调用此方法。

```go
processor, _ := json.New(json.DefaultConfig())
defer processor.Close()
```

::: tip 关闭语义
- **幂等且线程安全**：多次调用 `Close` 只生效一次。
- **先排空在途操作**：`Close` 等待进行中的操作结束（有超时上限）。超时后处理器拒绝新操作（`IsClosed()` 返回 `true`），但资源保持完整，在途操作在未受扰动的状态下继续执行，全部结束后再释放。
- **两种结束方式返回值相同**：排空完成与超时移交都返回 `nil`，调用方无法从返回值区分，只能用 `IsClosed()` 确认状态。
- 关闭后所有操作返回 `ErrProcessorClosed`。
- `Close` **不清理**跨实例共享的全局缓存（路径类型缓存、结构体编码器缓存）。退出进程前的完整清理用 [`ShutdownGlobalProcessor`](#全局处理器管理)。
:::

### IsClosed

签名：`func (p *Processor) IsClosed() bool`

方法 `Processor.IsClosed` 检查处理器是否已关闭。处于「关闭中（排空）」状态时同样返回 `true`——该窗口内新操作已被拒绝。

```go
if processor.IsClosed() {
    // 处理器已关闭，不能再使用
}
```

## 缓存管理

### ClearCache

签名：`func (p *Processor) ClearCache()`

方法 `Processor.ClearCache` 清除处理器的结果缓存与解析缓存。适用于缓存占用偏高，或需要回到冷缓存状态的场景（如基准测试）。

```go
processor.ClearCache()
```

### WarmupCache

签名：`func (p *Processor) WarmupCache(jsonStr string, paths []string, cfg ...Config) (*WarmupResult, error)`

方法 `Processor.WarmupCache` 预热缓存，使后续对热点路径的首次查询直接命中。要求处理器开启缓存（默认开启），否则返回错误。完整示例与 `WarmupResult` 字段说明见[批量操作](./batch#缓存预热-warmupcache)。

```go
paths := []string{"user.name", "user.email", "items[*].id"}
result, err := processor.WarmupCache(data, paths)
if err != nil {
    panic(err)
}
fmt.Printf("成功预热 %d 个路径\n", result.Successful)
```

## 统计信息

### GetStats

签名：`func (p *Processor) GetStats() Stats`

方法 `Processor.GetStats` 获取处理器的统计信息：缓存实况（`CacheSize` / `CacheMemory` / 命中计数）、配置上限（`MaxCacheSize` / `CacheTTL`）以及操作与错误计数。

```go
stats := processor.GetStats()
fmt.Printf("缓存命中率：%.2f%%\n", stats.HitRatio * 100)
fmt.Printf("缓存大小：%d\n", stats.CacheSize)
```

**Stats 结构**：

```go
type Stats struct {
    CacheSize        int64         `json:"cache_size"`        // 缓存条目数
    CacheMemory      int64         `json:"cache_memory"`      // 缓存内存使用（字节）
    MaxCacheSize     int           `json:"max_cache_size"`    // 最大缓存大小
    HitCount         int64         `json:"hit_count"`         // 缓存命中次数
    MissCount        int64         `json:"miss_count"`        // 缓存未命中次数
    HitRatio         float64       `json:"hit_ratio"`         // 缓存命中率
    CacheTTL         time.Duration `json:"cache_ttl"`         // 缓存 TTL
    CacheEnabled     bool          `json:"cache_enabled"`     // 缓存是否启用
    IsClosed         bool          `json:"is_closed"`         // 处理器是否已关闭
    MemoryEfficiency float64       `json:"memory_efficiency"` // 内存效率
    OperationCount   int64         `json:"operation_count"`   // 操作总数
    ErrorCount       int64         `json:"error_count"`       // 错误总数
}
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `Stats.CacheSize` | `int64` | 当前缓存条目数 |
| `Stats.CacheMemory` | `int64` | 缓存内存使用（字节） |
| `Stats.MaxCacheSize` | `int` | 最大缓存大小限制 |
| `Stats.HitCount` | `int64` | 缓存命中次数 |
| `Stats.MissCount` | `int64` | 缓存未命中次数 |
| `Stats.HitRatio` | `float64` | 缓存命中率（0-1） |
| `Stats.CacheTTL` | `time.Duration` | 缓存过期时间 |
| `Stats.CacheEnabled` | `bool` | 缓存是否启用 |
| `Stats.IsClosed` | `bool` | 处理器是否已关闭 |
| `Stats.MemoryEfficiency` | `float64` | 内存效率（缓存命中次数 / 每 MB 缓存内存，可大于 1） |
| `Stats.OperationCount` | `int64` | 总操作次数 |
| `Stats.ErrorCount` | `int64` | 总错误次数 |

**字段解读**：

- `OperationCount` / `ErrorCount`：计入路径操作（`Get` / `GetMultiple` / `Set` / `SetMultiple` / `Delete`）、整个 `StreamJSONL` 家族（整条流计 1 次）与预解析捷径（`PreParse` / `GetFromParsed` / `SetFromParsed` / `GetCompiled`）；`Foreach` 系列迭代**不计入**。累计**与 `EnableMetrics` 无关**（该开关只控制耗时与并发指标采集）。生命周期类拒绝（处理器已关闭、并发超限）不计入错误数。不要在依赖迭代或预解析捷径的负载上用 `OperationCount` 计量工作量。
- `HitRatio`：0–1 区间（0.85 即 85%）；`CacheEnabled=false` 时无命中数据。
- `CacheSize` / `CacheMemory` 是缓存实况，`MaxCacheSize` / `CacheTTL` 是配置上限（见 [Config](../config)）。
- `IsClosed`：与 [`IsClosed()`](#isclosed) 一致，可在监控中发现被意外关闭的处理器。

## 健康检查

### GetHealthStatus

签名：`func (p *Processor) GetHealthStatus() HealthStatus`

方法 `Processor.GetHealthStatus` 获取处理器的健康状态：`Checks` 保存各分项检查结果，任一项不健康则整体 `Healthy=false`。

```go
status := processor.GetHealthStatus()
if status.Healthy {
    fmt.Println("处理器健康")
} else {
    for name, check := range status.Checks {
        if !check.Healthy {
            fmt.Printf("检查 %s 失败：%s\n", name, check.Message)
        }
    }
}
```

**HealthStatus 结构**（总体状态在 `HealthStatus` 中，各分项结果为 `CheckResult`）：

```go
type HealthStatus struct {
    Timestamp time.Time              `json:"timestamp"` // 检查时间
    Healthy   bool                   `json:"healthy"`   // 总体健康状态
    Checks    map[string]CheckResult `json:"checks"`    // 各项检查结果
}

type CheckResult struct {
    Healthy bool   `json:"healthy"` // 是否健康
    Message string `json:"message"` // 状态消息
}
```

`HealthStatus` 字段：

| 字段 | 类型 | 说明 |
|------|------|------|
| `HealthStatus.Timestamp` | `time.Time` | 检查时间 |
| `HealthStatus.Healthy` | `bool` | 总体是否健康 |
| `HealthStatus.Checks` | `map[string]CheckResult` | 各项检查详情 |

`CheckResult` 字段：

| 字段 | 类型 | 说明 |
|------|------|------|
| `CheckResult.Healthy` | `bool` | 该分项是否健康 |
| `CheckResult.Message` | `string` | 状态消息（失败原因等） |

::: tip 解读
`Checks` 是各分项检查的结果映射，任一分项不健康则 `Healthy=false`。nil 处理器直接返回 `Healthy=false`，并在 `Checks` 中给出 `processor: processor is nil`。

`EnableMetrics` 决定指标采集器是否存在，进而决定健康检查的结果：

| `EnableMetrics` | 指标采集器 | `GetHealthStatus()` |
|:---:|:---:|------|
| `false`（默认） | 不创建 | `metrics` 与 `error_rate` 两项按「跳过」处理（`Healthy=true`，消息为 `skipped: metrics collection disabled (Config.EnableMetrics=false)`），整体 `Healthy` 只由 `memory` 一项决定 |
| `true` | 创建 | 按 `metrics`、`memory`、`error_rate` 三项计算，任一不健康则 `Healthy=false` |

`memory` 项检查进程内存用量（上限 1GB），`error_rate` 项按失败操作占比计算（上限 10%）。因此默认配置的处理器的 `Healthy` 通常为 `true`，仅当进程内存超过 1GB 时报告不健康。`Healthy=false` 不代表处理器不可用；`EnableMetrics` 关闭时，`GetStats()` 的 `OperationCount` / `ErrorCount` 仍在累计，查询与修改操作都正常。需要包含延迟与错误率信号的健康判定时，在创建处理器时设置 `EnableMetrics=true`。<Badge type="danger" text="已废弃" /> `Config.EnableHealthCheck` 不被任何代码读取，设不设置都不影响此行为（见 [Config](../config#输入与可观测性开关)）。
:::

## 扩展钩子

### AddHook

签名：`func (p *Processor) AddHook(hook Hook)`

向处理器添加操作钩子。调用时序与错误传播规则：

- **Before 按注册顺序执行**：任一 Before 返回错误立即中止本次操作，该错误作为操作结果返回，操作计为失败。
- **After 按注册逆序执行**：可观察或转换操作的结果与错误；After 中的 panic 被捕获并记日志，结果与错误原样返回。
- 通过 `Config.Hooks` 传入的 per-call 钩子与处理器钩子合并执行，处理器钩子在前。
- 钩子 panic 不会击穿处理器。

```go
processor.AddHook(&LoggingHook{})
processor.AddHook(json.TimingHook(&MetricsRecorder{}))
```

钩子在每次操作前后被调用，用于日志记录、性能监控、指标收集与审计追踪。`Hook` 接口定义见[接口定义](../interfaces)，完整使用指南与示例见 [Hook 钩子系统](../../extensions/hooks)。

### SetLogger

签名：`func (p *Processor) SetLogger(logger *slog.Logger)`

方法 `Processor.SetLogger` 原子替换处理器的结构化日志记录器（自动附加 `component=json-processor` 字段），传入 `nil` 时回退 `slog.Default()`，用于调试与运行时诊断。

```go
processor, _ := json.New()
defer processor.Close()

processor.SetLogger(slog.Default())
```

### GetConfig

签名：`func (p *Processor) GetConfig() Config`

方法 `Processor.GetConfig` 返回处理器当前配置的深拷贝（内部走 `Config.Clone`），修改返回值不影响处理器；对 nil 处理器调用返回零值 Config。

```go
processor, _ := json.New()
defer processor.Close()

cfg := processor.GetConfig()
fmt.Printf("缓存启用：%v\n", cfg.EnableCache)
fmt.Printf("最大 JSON 大小：%d\n", cfg.MaxJSONSize)
```

## 全局处理器管理

包级函数依赖内部全局处理器，两个包级管理函数也属于生命周期范畴（签名与完整示例见 [Processor 概述](./index#全局处理器管理)）：

- `json.SetGlobalProcessor(p)` — 将自定义处理器设为全局：传入 `nil` 为 no-op，旧全局处理器先被关闭，该函数线程安全。
- `json.ShutdownGlobalProcessor()` — 关闭并移除全局处理器，同时清理跨实例共享的全局缓存与配置化处理器缓存，适合长驻服务退出前调用。

## 使用建议

### 资源管理

```go
processor, _ := json.New()
defer processor.Close()  // 确保释放资源

// 使用 processor...
```

### 统计与预热

```go
// 预热常用路径
processor.WarmupCache(data, []string{
    "user.name",
    "user.email",
    "items[*].id",
})

// 定期检查统计
stats := processor.GetStats()
if stats.HitRatio < 0.5 {
    // 命中率低，考虑调整缓存配置
}
```

### 监控集成

下面的健康检查以 `EnableMetrics=true` 创建处理器，`Healthy` 因此包含 `metrics`、`memory`、`error_rate` 全部三项。默认配置（`EnableMetrics=false`）下 `Healthy` 只反映内存检查，不含延迟与错误率信号：

```go
cfg := json.DefaultConfig()
cfg.EnableMetrics = true
processor, err := json.New(cfg)
if err != nil {
    panic(err)
}
defer processor.Close()

// 定期健康检查
go func() {
    ticker := time.NewTicker(30 * time.Second)
    for range ticker.C {
        status := processor.GetHealthStatus()
        if !status.Healthy {
            log.Printf("Processor unhealthy: %+v", status.Checks)
        }
    }
}()
```

## 相关

- [Config](../config) - 配置选项（缓存大小、TTL 等）
- [Hook 钩子系统](../../extensions/hooks) - 钩子详细使用指南
- [接口定义](../interfaces) - Hook 接口
