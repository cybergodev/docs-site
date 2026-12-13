---
sidebar_label: "接口定义"
title: "接口定义 - CyberGo JWT | 核心扩展接口"
description: "接口定义参考：TokenManager 令牌操作核心接口、CustomClaims 自定义声明契约、BlacklistStore 黑名单后端、RateLimitProvider 限流器、ClockProvider 时钟注入与 RateLimitKeyer 限流键接口，附内置实现类型便于替换默认实现。"
sidebar_position: 50
---

# 接口定义

## TokenManager

```go
type TokenManager interface {
    Create(claims CustomClaims) (string, error)
    Parse(tokenString string) (Claims, error)
    CreateRefresh(claims CustomClaims) (string, error)
    Refresh(refreshTokenString string) (string, error)
    ParseInto(tokenString string, claims CustomClaims) (CustomClaims, error)
    RefreshInto(refreshTokenString string, claims CustomClaims) (string, error)
    Revoke(tokenString string) error
    IsRevoked(tokenString string) (bool, error)
    ParseUnverified(tokenString string, claims any) error
    Close() error
    IsClosed() bool
}
```

JWT 令牌操作核心接口。所有实现必须并发安全。默认实现为 [`*Processor`](./processor)。

::: info 建议使用小接口
`TokenManager` 是一个宽聚合接口（库的历史门面契约，为 API 兼容而保留）。依赖全部 11 个方法会让消费方耦合到每种操作。所需方法较少时，在消费方包中定义只含所需方法的小接口，`*Processor` 会自动满足它——例如只需要创建与解析时：

```go
type TokenCreator interface {
    Create(claims jwt.CustomClaims) (string, error)
    Parse(tokenString string) (jwt.Claims, error)
}
```
:::

方法按职责分为三组：
- **令牌创建**：`Create`、`CreateRefresh`
- **验证与刷新**：`Parse`、`ParseInto`、`Refresh`、`RefreshInto`
- **通用操作**：`Revoke`、`IsRevoked`、`ParseUnverified`、`Close`、`IsClosed`

<Badge type="info" text="interface" />

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `TokenManager.Create` | `Create(claims CustomClaims) (string, error)` | 创建访问令牌 |
| `TokenManager.Parse` | `Parse(tokenString string) (Claims, error)` | 验证令牌并返回声明值拷贝 |
| `TokenManager.CreateRefresh` | `CreateRefresh(claims CustomClaims) (string, error)` | 创建刷新令牌 |
| `TokenManager.Refresh` | `Refresh(refreshTokenString string) (string, error)` | 刷新令牌 |
| `TokenManager.ParseInto` | `ParseInto(tokenString string, claims CustomClaims) (CustomClaims, error)` | 验证并填充到自定义 Claims |
| `TokenManager.RefreshInto` | `RefreshInto(refreshTokenString string, claims CustomClaims) (string, error)` | 刷新到自定义 Claims |
| `TokenManager.Revoke` | `Revoke(tokenString string) error` | 吊销令牌 |
| `TokenManager.IsRevoked` | `IsRevoked(tokenString string) (bool, error)` | 检查是否已吊销 |
| `TokenManager.ParseUnverified` | `ParseUnverified(tokenString string, claims any) error` | 解析但不验证 |
| `TokenManager.Close` | `Close() error` | 释放资源 |
| `TokenManager.IsClosed` | `IsClosed() bool` | 是否已关闭 |

### 实现类型

| 类型 | 说明 |
|------|------|
| `*Processor` | 默认实现 |

---

## CustomClaims

```go
type CustomClaims interface {
    GetRegisteredClaims() *RegisteredClaims
    Validate() error
}
```

自定义 Claims 接口。用于 [`Create`](./processor#create)、[`ParseInto`](./processor#parseinto)、[`RefreshInto`](./processor#refreshinto) 等方法。`GetRegisteredClaims` 返回嵌入的 [`RegisteredClaims`](./claims#registeredclaims) 指针；`Validate` 承载自定义校验逻辑，在 `exp` / `nbf` / `iss` / `aud` 等标准检查通过后由 Processor 调用。

<Badge type="info" text="interface" />

### 验证契约

Processor 对 `*Claims` 和其他类型执行不同的创建路径校验：

| 类型 | 创建时的验证行为 |
|------|------------------|
| `*Claims` | 深度验证：所有字段（长度上限、注入模式、控制字符） |
| 其他类型 | 调用 `Validate()` + 注册声明字符串清洗（Issuer、Subject、ID、TokenType、Audience） |

深度字段校验只在令牌创建时执行。验证路径只执行标准注册声明检查（`exp`、`nbf`、`iss`、`aud` 与黑名单）加上 `Validate()` 方法，字符串清洗不会重新执行。

:::warning 注意
对于非 `*Claims` 类型，自定义结构体字段**不会**被深度验证。实现者须在 `Validate()` 方法中自行校验所有业务字段。
:::

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `CustomClaims.GetRegisteredClaims` | `GetRegisteredClaims() *RegisteredClaims` | 返回标准 JWT 字段 |
| `CustomClaims.Validate` | `Validate() error` | 自定义验证逻辑 |

### 实现类型

| 类型 | 说明 |
|------|------|
| `*Claims` | 内置 Claims 实现 |

---

## BlacklistStore

```go
type BlacklistStore interface {
    Add(tokenID string, expiresAt time.Time) error
    Contains(tokenID string) (bool, error)
    Close() error
}
```

黑名单存储后端接口。

<Badge type="info" text="interface" />

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `BlacklistStore.Add` | `Add(tokenID string, expiresAt time.Time) error` | 添加令牌 ID 及其过期时间 |
| `BlacklistStore.Contains` | `Contains(tokenID string) (bool, error)` | 检查令牌 ID 是否在黑名单中；已过期的条目视为不在黑名单中，返回 `false` |
| `BlacklistStore.Close` | `Close() error` | 释放资源；关闭后其余方法应返回错误 |

---

## RateLimitProvider

```go
type RateLimitProvider interface {
    Allow(key string) bool
    Reset(key string)
    Close()
}
```

限流接口。Processor 在创建令牌时调用 `Allow(key)` 做单次判断。

:::tip 关于 AllowN
接口本身只定义单次判断的 `Allow`。批量判断方法 `AllowN(key string, n int) bool` 是具体类型 [`*RateLimiter`](./types#ratelimiter) 的扩展方法，不属于此接口。
:::

<Badge type="info" text="interface" />

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `RateLimitProvider.Allow` | `Allow(key string) bool` | 检查单次请求是否允许 |
| `RateLimitProvider.Reset` | `Reset(key string)` | 移除指定 key 的限流状态；Processor 自身不调用此方法，属自定义限流器的实现契约 |
| `RateLimitProvider.Close` | `Close()` | 释放资源 |

### 实现类型

| 类型 | 说明 |
|------|------|
| `*RateLimiter` | 内置令牌桶实现 |

---

## ClockProvider

```go
type ClockProvider interface {
    Now() time.Time
}
```

时钟接口，用于注入时间（测试场景）。实现只需提供 `Now` 方法。

<Badge type="info" text="interface" />

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `ClockProvider.Now` | `Now() time.Time` | 返回当前时间；签发时的 `iat` / `exp` / `nbf` 时间戳与验证时的过期比较均以它为基准 |

### 实现类型

| 类型 | 说明 |
|------|------|
| `SystemClock` | 系统时钟 |
| `FixedClock` | 固定时间时钟 |

---

## RateLimitKeyer

```go
type RateLimitKeyer interface {
    RateLimitKey() string
}
```

可选接口，自定义 Claims 可实现此接口提供限流 key。限流 key 查找优先级：`Subject` → `*Claims.UserID` → `*Claims.Username` → `RateLimitKey`；`RateLimitKey` 返回的 key 为空时跳过限流。

<Badge type="info" text="interface" />

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `RateLimitKeyer.RateLimitKey` | `RateLimitKey() string` | 返回限流 key（`Subject`、`*Claims.UserID` 与 `*Claims.Username` 均为空时使用） |
