---
sidebar_label: "Config"
title: "Config - CyberGo JWT | 统一配置说明"
description: "Config 是 CyberGo JWT 的统一配置，覆盖签名密钥与算法、访问与刷新令牌 TTL、签发者与受众、时钟偏移、黑名单与速率限制。本页列出全部字段的默认值、自动填充规则、注册声明覆盖规则，以及 Validate 的检查项与直接调用的差异。"
sidebar_position: 30
---

# Config

## Config

```go
type Config struct {
    SecretKey       string
    SecretKeyBytes  []byte
    SigningKey      any
    VerificationKey any
    SigningMethod   SigningMethod

    AccessTokenTTL        time.Duration
    RefreshTokenTTL       time.Duration
    Issuer                string
    ExpectedAudience      string
    RequireExpiration     bool
    RejectRefreshAsAccess bool
    RejectTypMismatch     bool
    RotateRefreshTokens   bool
    ClockSkew             time.Duration

    Blacklist BlacklistConfig

    EnableRateLimit       bool
    RateLimitRate         int
    RateLimitWindow       time.Duration
    RateLimiter           RateLimitProvider
    EnableGlobalRateLimit bool
    GlobalRateLimitRate   int
    GlobalRateLimitWindow time.Duration

    Clock ClockProvider
}
```

JWT Processor 的统一配置。零值字段会在 `New()` 中自动填充默认值（通过 `normalizeConfig`）。

:::tip 自动填充规则
- `RateLimitRate`、`RateLimitWindow` 仅在 `EnableRateLimit = true` 时填充
- `GlobalRateLimitRate` 零值默认取主体限流速率的 10 倍，`GlobalRateLimitWindow` 零值默认取主体限流窗口（仅在 `EnableGlobalRateLimit = true` 时填充）
- `EnableAutoCleanup` 仅在使用自定义 `Store` 时生效；内置存储恒为开启
- `SecretKey` / `SecretKeyBytes`、`SigningKey`、`VerificationKey` 不会自动填充，必须手动设置
- 显式提供 `RateLimiter` 视为明确意图，无视 `EnableRateLimit` 开关始终生效
:::

<Badge type="info" text="struct" />

### 字段

| 字段 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `Config.SecretKey` | `string` | — | HMAC 密钥（按算法最小长度：HS256 32 字节、HS384 48 字节、HS512 64 字节，RFC 7518 §3.0.2） |
| `Config.SecretKeyBytes` | `[]byte` | — | （v1.3.0 新增）HMAC 密钥的字节形式，长度与熵要求同 `SecretKey`；设置后为唯一密钥来源，与 `SecretKey` 互斥（同时设置返回 [`ErrInvalidConfig`](./errors#哨兵错误)）。密钥以字节可得时优先用它：`New()` 会复制密钥并在 `Close()` 时清零，调用方可随即清零原始切片 |
| `Config.SigningKey` | `any` | — | 非对称算法私钥 (`*rsa.PrivateKey` 或 `*ecdsa.PrivateKey`) |
| `Config.VerificationKey` | `any` | — | 非对称算法公钥（可选，默认使用 SigningKey） |
| `Config.SigningMethod` | `SigningMethod` | `HS256` | 签名算法 |
| `Config.AccessTokenTTL` | `time.Duration` | `15m` | 访问令牌有效期；Claims 的 `ExpiresAt` 为零值时才由它派生 |
| `Config.RefreshTokenTTL` | `time.Duration` | `168h` | 刷新令牌有效期；Claims 的 `ExpiresAt` 为零值时才由它派生 |
| `Config.Issuer` | `string` | `"jwt-service"` | 签发者；仅当 Claims 的 `Issuer` 为零值时写入（调用方显式赋值优先） |
| `Config.ExpectedAudience` | `string` | — | 期望的受众（可选） |
| `Config.RequireExpiration` | `bool` | `false` | 为 `true` 时拒绝缺少 `exp` 声明的令牌（返回 [`ErrExpirationRequired`](./errors#哨兵错误)） |
| `Config.RejectRefreshAsAccess` | `bool` | `false` | （v1.2.3 新增）为 `true` 时 [`Parse`](./processor#parse) / [`ParseInto`](./processor#parseinto) 拒绝 `token_type=refresh` 的令牌被用作访问令牌（返回 [`ErrTokenTypeMismatch`](./errors#哨兵错误)）；`Refresh` / `RefreshInto` 不受影响 |
| `Config.RejectTypMismatch` | `bool` | `false` | 为 `true` 时 `Parse` / `ParseInto` / `Refresh` / `RefreshInto` 拒绝 `typ` 头存在但不是 `JWT` 的令牌（返回 [`ErrTypHeaderMismatch`](./errors#哨兵错误)，RFC 8725 §3.11 类型混淆防护）；无 `typ` 头的令牌被接受，`Revoke` / `IsRevoked` / `ParseUnverified` 不受影响 |
| `Config.RotateRefreshTokens` | `bool` | `false` | （v1.2.3 新增）为 `true` 时 `Refresh` / `RefreshInto` 在签发新令牌前先按 jti 吊销传入的刷新令牌，实现一次性使用。该路径 fail-closed：底层存储返回错误时返回 [`ErrRefreshRotationFailed`](./errors#哨兵错误)，缺 jti 返回 `ErrTokenMissingID`。详见[令牌刷新与轮换](../guides/token-refresh#一次性轮换) |
| `Config.ClockSkew` | `time.Duration` | `0` | exp/nbf 的时钟偏移容忍度（容忍签发方与验证方的时钟漂移）；负值或超过 1 小时的值会被 `Validate()` 拒绝 |
| `Config.Blacklist` | `BlacklistConfig` | — | 黑名单配置，见 [BlacklistConfig](#blacklistconfig) |
| `Config.EnableRateLimit` | `bool` | `false` | 启用按主体限流 |
| `Config.RateLimitRate` | `int` | `100` | 窗口内单主体最大请求数 |
| `Config.RateLimitWindow` | `time.Duration` | `1m` | 限流窗口 |
| `Config.RateLimiter` | `RateLimitProvider` | — | 自定义限流器（可选） |
| `Config.EnableGlobalRateLimit` | `bool` | `false` | （v1.3.0 新增）启用处理器级全局令牌桶，叠加在按主体限流之上，覆盖所有令牌操作（`Create` / `CreateRefresh` / `Refresh`）。全局桶始终内置——注入的自定义 `RateLimiter` 只接管主体维度；限流范围限本进程，多实例部署需自行在入口限流 |
| `Config.GlobalRateLimitRate` | `int` | 主体速率 ×10 | （v1.3.0 新增）每全局窗口允许的令牌操作总数（仅 `EnableGlobalRateLimit = true` 时生效；零值默认取主体速率的 10 倍） |
| `Config.GlobalRateLimitWindow` | `time.Duration` | 同主体窗口 | （v1.3.0 新增）全局限流的测量窗口（零值默认取主体限流窗口） |
| `Config.Clock` | `ClockProvider` | `SystemClock{}` | 时钟提供者 |

:::warning 注册声明覆盖规则
库只补零值：调用方显式赋值的 `iss`/`exp`/`iat`/`jti` 会原样使用，覆盖配置与 TTL。

`Issuer` 被 Claims 中显式设置的值覆盖时，`Parse` 仍按 `Config.Issuer` 校验。此时自签自验会失败，返回 `ErrTokenInvalidIssuer`。`ExpiresAt` 同理：显式设置的过期时间会绕过 `AccessTokenTTL` / `RefreshTokenTTL` 策略。需要 TTL 策略生效时，不要预先填充 `ExpiresAt`；需要自签自验通过时，`Issuer` 应与 `Config.Issuer` 保持一致。
:::

:::warning 所有权与级联关闭
`Processor.Close` 会关闭通过 `Config.RateLimiter` 注入的限流器，也会关闭 `BlacklistConfig.Store` 提供的自定义黑名单存储。

不要在生命周期可能互相超越的多个 Processor 之间共享同一实例。其中一个 Processor 关闭共享限流器后，其 `Allow` 恒返回 `false`，其余实例的令牌创建将以 `ErrRateLimitExceeded` 失败。
:::

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `Config.Validate` | `func (c *Config) Validate() error` | 验证配置有效性 |

`New()` 先补零值默认（`normalizeConfig`）再校验。直接调用 `Validate` 时零值字段不会被补全，同一配置可能 `Validate` 失败而 `New()` 通过。需要与 `New()` 一致的行为时，从 `DefaultConfig()` 出发。

`Validate()` 检查项：

| 检查项 | 说明 |
|--------|------|
| 签名密钥 | HMAC 需 SecretKey / SecretKeyBytes 按算法达到最小长度（HS256 32 / HS384 48 / HS512 64 字节）且非弱密钥；RSA/ECDSA 需正确类型的 SigningKey；ECDSA 需曲线匹配；VerificationKey 需匹配算法公钥类型 |
| HMAC 密钥唯一性 | `SecretKey` 与 `SecretKeyBytes` 只能设置其一，同时设置返回 `ErrInvalidConfig` |
| TTL 有效性 | `AccessTokenTTL` 和 `RefreshTokenTTL` 必须为正数 |
| TTL 顺序 | `AccessTokenTTL` 必须小于 `RefreshTokenTTL` |
| ClockSkew | `ClockSkew` 不可为负值，且不得超过 1 小时 |
| 签名算法 | 必须为内置支持的 12 种算法之一 |
| 限流参数 | `EnableRateLimit` 为真时，`RateLimitRate` 与 `RateLimitWindow` 为负数返回 `ErrInvalidConfig` |
| 限流上限 | `EnableRateLimit` 为真时，`RateLimitRate > 1000000` 返回 `ErrInvalidConfig` |
| 限流窗口上限 | `EnableRateLimit` 为真时，`RateLimitWindow > 30 天` 返回 `ErrInvalidConfig` |
| 全局限流参数 | `EnableGlobalRateLimit` 为真时，`GlobalRateLimitRate` / `GlobalRateLimitWindow` 非负、≤ 1000000、≤ 30 天，规则同上 |
| 黑名单 | 内置存储时 MaxSize 和 CleanupInterval 必须为正数 |

### 示例

零值配置直接校验与从 `DefaultConfig()` 出发的对照：

```go
package main

import (
	"errors"
	"fmt"

	"github.com/cybergodev/jwt"
)

func main() {
	// 零值 Config 直接 Validate：SigningMethod 为空，返回 ErrInvalidSigningMethod
	zero := &jwt.Config{}
	err := zero.Validate()
	fmt.Println(err != nil, errors.Is(err, jwt.ErrInvalidSigningMethod)) // 输出：true true

	// 从 DefaultConfig 出发（与 New() 同一基线），只需补上密钥即可通过
	cfg := jwt.DefaultConfig()
	cfg.SecretKey = "hmac-key-that-has-at-least-32-bytes!"
	fmt.Println(cfg.Validate()) // 输出：<nil>
}
```

---

## BlacklistConfig

```go
type BlacklistConfig struct {
    CleanupInterval   time.Duration
    MaxSize           int
    EnableAutoCleanup bool
    Store             BlacklistStore
    OnActiveEviction  func(tokenID string, expiresAt time.Time)
}
```

黑名单配置。`BlacklistConfig.Store` 提供自定义存储后端（如 Redis）。

设置后 `CleanupInterval` 与 `MaxSize` 被忽略，清理与容量由后端自行负责。`Processor.Close` 会级联关闭该存储（见上方所有权说明）。`EnableAutoCleanup` 仅在使用自定义 `Store` 时生效，内置存储恒为开启。

:::warning 内置存储的容量行为
内置存储满时先清理已过期条目，再驱逐最早过期的约 10%，然后直接写入——`Add` 不会因容量满而失败。

代价是随驱逐丢弃的吊销记录会静默失效（fail-open），被吊销的令牌恢复可用。调大 `MaxSize` 可压低 fail-open 概率。
:::

<Badge type="info" text="struct" />

### 字段

| 字段 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `BlacklistConfig.CleanupInterval` | `time.Duration` | `5m` | 过期清理间隔（仅内置存储时有效） |
| `BlacklistConfig.MaxSize` | `int` | `100000` | 内存存储最大条目数（仅内置存储时有效；满时驱逐最早过期的条目，见上方容量行为） |
| `BlacklistConfig.EnableAutoCleanup` | `bool` | `true` | 自动清理过期条目（仅在使用自定义 `Store` 时生效；内置存储恒为开启） |
| `BlacklistConfig.Store` | `BlacklistStore` | — | 自定义存储后端（设置后其他字段被忽略） |
| `BlacklistConfig.OnActiveEviction` | `func(tokenID string, expiresAt time.Time)` | — | （v1.3.0 新增）仍有效吊销记录被驱逐时的回调（仅内置内存存储；见上方容量行为）。过期条目清理不触发。回调在驱逐批次之后同步调用、锁外执行，可重入存储，须保持快速非阻塞（记录日志/指标/告警）。设置自定义 `Store` 时被忽略——自定义存储自行管理驱逐策略 |

---

## BlacklistStats

```go
type BlacklistStats struct {
    Size            int
    MaxSize         int
    ActiveEvictions int64
}
```

内置黑名单存储饱和度状态的时间点快照，由 [`Processor.BlacklistStats()`](./processor#blackliststats) 返回，用于容量监控与饱和告警。

<Badge type="info" text="struct" />

### 字段

| 字段 | 类型 | 说明 |
|------|------|------|
| `BlacklistStats.Size` | `int` | 存储当前条目数 |
| `BlacklistStats.MaxSize` | `int` | 配置的存储容量；`Size` 逼近 `MaxSize` 意味着下一次饱和将驱逐仍有效的吊销记录（fail-open） |
| `BlacklistStats.ActiveEvictions` | `int64` | 累计在仍有效（未过期）时被驱逐丢弃的吊销记录数——与 `OnActiveEviction` 回调报告的是同一批事件，未配置回调时同样计数 |
