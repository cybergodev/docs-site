---
sidebar_label: "错误处理"
title: "错误处理 - CyberGo JWT | 哨兵错误匹配"
description: "错误处理指南：分类梳理 CyberGo JWT 的 24 个哨兵错误在配置、令牌验证、限流与生命周期各阶段的触发条件，演示 errors.Is 与 errors.As 的匹配方式、ValidationError 字段级错误提取，以及 HTTP 状态码映射与 Web 服务示例。"
sidebar_position: 50
---

# 错误处理

CyberGo JWT 使用哨兵错误（sentinel errors）模式，所有错误通过 `errors.Is()` 判断。

## 基本模式

```go
claims, err := processor.Parse(tokenString)
if err != nil {
    switch {
    case errors.Is(err, jwt.ErrTokenExpired):
        // 令牌过期
    case errors.Is(err, jwt.ErrTokenRevoked):
        // 令牌已吊销
    case errors.Is(err, jwt.ErrTokenInvalidIssuer):
        // 签发者不匹配
    case errors.Is(err, jwt.ErrTokenInvalidAudience):
        // 受众不匹配
    case errors.Is(err, jwt.ErrInvalidToken):
        // 签名无效或格式错误
    case errors.Is(err, jwt.ErrProcessorClosed):
        // Processor 已关闭
    default:
        // 其他错误
    }
}
```

:::tip 使用 errors.Is()
不要使用 `err == jwt.ErrTokenExpired` 或字符串匹配。`errors.Is()` 能正确处理包装后的错误。
:::

## 错误分类

### 配置阶段

`jwt.New()` 可能返回以下错误：

| 错误 | 原因 | 解决方法 |
|------|------|----------|
| `ErrInvalidConfig` | 多项配置不合法（含 `SecretKey` 与 `SecretKeyBytes` 同时设置） | 检查 Config 各字段 |
| `ErrInvalidSecretKey` | HMAC 密钥长度低于算法要求（HS256 32 / HS384 48 / HS512 64 字节）或为弱密钥 | 使用更强的密钥 |
| `ErrInvalidSigningMethod` | 不支持的签名算法 | 使用内置的 12 种算法 |

### 令牌操作

| 错误 | 方法 | 处理建议 |
|------|------|----------|
| `ErrEmptyToken` | 所有令牌操作方法 | 检查请求头 |
| `ErrInvalidToken` | Parse, Refresh, ParseInto, RefreshInto, Revoke, IsRevoked | 签名不匹配，拒绝访问 |
| `ErrClaimsArrayTooLarge` | Parse, Refresh, ParseInto, RefreshInto, ParseUnverified | 声明数组字段超过 1000 元素解码上限，拒绝访问；Parse/ParseInto/Refresh/RefreshInto 中包装在 `ErrInvalidToken` 之下，ParseUnverified 中包装在解析错误之下 |
| `ErrAlgorithmMismatch` | Parse, Refresh, ParseInto, RefreshInto | 令牌算法与配置不匹配，拒绝访问 |
| `ErrExpirationRequired` | Parse, Refresh, ParseInto, RefreshInto | 启用 `RequireExpiration` 但令牌缺少 `exp` 声明 |
| `ErrTypHeaderMismatch` | Parse, Refresh, ParseInto, RefreshInto | 启用 `RejectTypMismatch` 且令牌 `typ` 头存在但不是 `JWT`，拒绝访问 |
| `ErrTokenTypeMismatch` | Refresh, RefreshInto；启用 `RejectRefreshAsAccess` 时的 Parse / ParseInto | 令牌类型不符：访问令牌尝试刷新，或刷新令牌被用作访问令牌，拒绝访问 |
| `ErrTokenExpired` | Parse, Refresh, ParseInto, RefreshInto | 引导用户刷新令牌 |
| `ErrTokenNotValidYet` | Parse, Refresh, ParseInto, RefreshInto | 检查时钟同步 |
| `ErrTokenInvalidIssuer` | Parse, Refresh, ParseInto, RefreshInto, Revoke, IsRevoked | 签发者不匹配 |
| `ErrTokenInvalidAudience` | Parse, Refresh, ParseInto, RefreshInto, Revoke, IsRevoked | 受众不匹配 |
| `ErrTokenRevoked` | Parse, Refresh, ParseInto, RefreshInto | 令牌已吊销，拒绝访问 |
| `ErrInvalidClaims` | Create, CreateRefresh, Parse, Refresh, ParseInto, RefreshInto | 业务验证失败 |
| `ErrTokenMissingID` | Revoke, IsRevoked；启用 `RotateRefreshTokens` 时的 Refresh / RefreshInto | 令牌缺少 jti |
| `ErrRefreshRotationFailed` | Refresh, RefreshInto（启用 `RotateRefreshTokens` 时） | 轮换时吊销旧刷新令牌失败，无新令牌签发 |

### 限流与黑名单

| 错误 | 方法 | 处理建议 |
|------|------|----------|
| `ErrRateLimitExceeded` | Create, CreateRefresh, Refresh, RefreshInto | 返回 429 |
| `ErrBlacklistNotConfigured` | Revoke；启用 `RotateRefreshTokens` 时的 Refresh / RefreshInto | 配置黑名单 |
| `ErrBlacklistTTLCapped` | Revoke | 条目已写入，但令牌无 `exp` 或剩余有效期超过 30 天上限；需全覆盖时轮换签名密钥或改用自定义存储 |

### 生命周期

| 错误 | 方法 | 处理建议 |
|------|------|----------|
| `ErrProcessorClosed` | 所有方法 | 重新创建 Processor |
| `ErrProcessorNotInitialized` | 除 IsClosed 外的所有方法 | Processor 为零值构造（未经 `New()`），改用 `New()` 创建 |
| `ErrStoreClosed` | Revoke 等 | 存储已关闭 |

## 错误类型

### ValidationError

字段级验证失败时返回，包含具体的字段和错误信息：

```go
type ValidationError struct {
    Field   string  // 出错的字段名
    Message string  // 错误描述
    Err     error   // 内部错误
}
```

## 错误包装链

CyberGo JWT 的错误分为哨兵错误（可用 `errors.Is` 匹配）和包装错误（需 `errors.As` 提取结构化信息）。分清包装链能更准确定位失败原因。

### ValidationError 与 errors.As

字段级校验失败（长度超限、注入检测等）返回 `*ValidationError`，包含具体的字段名和错误信息。无论它被多少层包装，`errors.As` 都能穿透：

```go
token, err := processor.Create(claims)
if err != nil {
    var ve *jwt.ValidationError
    if errors.As(err, &ve) {
        fmt.Printf("字段: %s, 原因: %s\n", ve.Field, ve.Message)
        // 字段：UserID, 原因：suspicious pattern detected
        return
    }
    // 非字段级错误，走 errors.Is 分支
}
```

### ErrInvalidClaims 包装 Claims.Validate()

`Claims.Validate()`（或自定义 Claims 的 `Validate()`）返回的是**描述性错误**（如 `errors.New("user_id is required")`），而非哨兵错误。Processor 会将其包装为 `ErrInvalidClaims`：

```text
invalid claims: user_id is required
└── ErrInvalidClaims（哨兵，外层）
    └── user_id is required（描述性，内层）
```

因此匹配方式是双层的：

```go
if errors.Is(err, jwt.ErrInvalidClaims) {
    // 是 Claims 验证失败这一类别
    fmt.Println("详情：", err) // invalid claims: user_id is required
}
```

### ParseUnverified 的解析错误

[`ParseUnverified`](../api-reference/processor#parseunverified) 在令牌格式错误（如 base64 解码失败、JSON 解析失败）时返回解析错误。多数解析错误是**包装错误**，无对应公开哨兵：

```go
err := processor.ParseUnverified(malformedToken, &claims)
if err != nil {
    // 多数格式错误无对应公开哨兵，无法用 errors.Is 匹配
    // 例外：claims 数组超过 1000 元素时返回 ErrClaimsArrayTooLarge，可 errors.Is 匹配
    fmt.Println("解析失败：", err) // failed to parse token: ...
}
```

`ParseUnverified` 的哨兵错误有三个：`ErrProcessorClosed`（Processor 已关闭）、`ErrEmptyToken`（传入空字符串），以及 claims 数组超限时的 `ErrClaimsArrayTooLarge`（可 `errors.Is` 匹配）。其余格式错误返回包装错误，无对应公开哨兵。

::: tip 何时用 errors.Is vs errors.As
- **`errors.Is`**：匹配哨兵错误（`ErrTokenExpired`、`ErrInvalidClaims` 等），用于判断"是哪一类失败"。
- **`errors.As`**：提取结构化错误（`*ValidationError`），用于获取"具体哪个字段出了什么问题"。
- 两者可组合使用：先用 `errors.Is` 定位类别，再用 `errors.As` 提取细节。
:::

## HTTP 状态码映射

在 RESTful API 中，把 JWT 错误映射到合适的 HTTP 状态码，客户端即可据此区分「凭据问题」（401）、「请求格式问题」（400）与「服务端问题」（500）。

### 映射表

| JWT 错误 | HTTP 状态码 | 客户端动作 |
|----------|-------------|------------|
| `ErrEmptyToken` | 401 Unauthorized | 提供认证令牌 |
| `ErrInvalidToken` | 401 Unauthorized | 重新登录 |
| `ErrAlgorithmMismatch` | 401 Unauthorized | 令牌来源不受信，重新登录 |
| `ErrTokenExpired` | 401 Unauthorized | 用刷新令牌换取新令牌 |
| `ErrTokenRevoked` | 401 Unauthorized | 令牌已吊销，重新登录 |
| `ErrTokenInvalidIssuer` | 401 Unauthorized | 令牌签发方不匹配 |
| `ErrTokenInvalidAudience` | 401 Unauthorized | 令牌受众不匹配 |
| `ErrTokenNotValidYet` | 401 Unauthorized | 检查客户端时钟同步 |
| `ErrTokenTypeMismatch` | 401 Unauthorized | 用正确的刷新令牌 |
| `ErrExpirationRequired` | 401 Unauthorized | 令牌缺少过期声明 |
| `ErrTypHeaderMismatch` | 401 Unauthorized | 令牌 `typ` 头与 `JWT` 不符 |
| `ErrClaimsArrayTooLarge` | 401 Unauthorized | 声明数组超过解码上限，视为恶意载荷拒绝 |
| `ErrInvalidClaims` | 400 Bad Request | 修正 Claims 内容（创建场景） |
| `ErrRateLimitExceeded` | 429 Too Many Requests | 降低请求频率，稍后重试 |
| `ErrProcessorClosed` | 500 Internal Server Error | 服务端需重启 Processor |
| `ErrBlacklistTTLCapped` | 200 / 记录告警 | 吊销已生效但覆盖不全；属服务端监控信号，不直接返回给客户端 |

四个状态码的取舍：

- **401**：覆盖全部令牌有效性问题（过期、吊销、签名错误、签发者/受众不匹配），客户端应重新认证或刷新令牌。
- **400**：仅用于创建令牌时 Claims 验证失败。这是调用方的编程错误，不是认证失败。
- **429**：限流触发时返回，并附带 `Retry-After` 头告知等待时间。
- **500**：`ErrProcessorClosed` 属于服务端状态异常，响应中不要暴露内部细节。

## Web 服务中的错误处理

下面的处理器覆盖了 `Parse` 可能返回的全部常见错误，并按 [HTTP 状态码映射](#http-状态码映射) 返回合适的响应：

<!-- check-code: skip -->
```go
package main

import (
    "encoding/json"
    "errors"
    "net/http"

    "github.com/cybergodev/jwt"
)

// authError 将 JWT 错误映射为 HTTP 状态码和消息（映射依据见上文表格）
func authError(w http.ResponseWriter, err error) {
    w.Header().Set("Content-Type", "application/json")

    switch {
    case errors.Is(err, jwt.ErrTokenExpired):
        w.WriteHeader(http.StatusUnauthorized)
        json.NewEncoder(w).Encode(map[string]string{
            "error":   "token_expired",
            "message": "令牌已过期，请刷新",
        })

    case errors.Is(err, jwt.ErrTokenRevoked):
        w.WriteHeader(http.StatusUnauthorized)
        json.NewEncoder(w).Encode(map[string]string{
            "error":   "token_revoked",
            "message": "令牌已被吊销",
        })

    case errors.Is(err, jwt.ErrTokenInvalidIssuer):
        w.WriteHeader(http.StatusUnauthorized)
        json.NewEncoder(w).Encode(map[string]string{
            "error":   "invalid_issuer",
            "message": "签发者不匹配",
        })

    case errors.Is(err, jwt.ErrTokenInvalidAudience):
        w.WriteHeader(http.StatusUnauthorized)
        json.NewEncoder(w).Encode(map[string]string{
            "error":   "invalid_audience",
            "message": "受众不匹配",
        })

    case errors.Is(err, jwt.ErrTokenNotValidYet):
        w.WriteHeader(http.StatusUnauthorized)
        json.NewEncoder(w).Encode(map[string]string{
            "error":   "token_not_valid_yet",
            "message": "令牌尚未生效",
        })

    case errors.Is(err, jwt.ErrAlgorithmMismatch):
        w.WriteHeader(http.StatusUnauthorized)
        json.NewEncoder(w).Encode(map[string]string{
            "error":   "algorithm_mismatch",
            "message": "签名算法不匹配",
        })

    case errors.Is(err, jwt.ErrInvalidToken),
        errors.Is(err, jwt.ErrEmptyToken),
        errors.Is(err, jwt.ErrExpirationRequired):
        w.WriteHeader(http.StatusUnauthorized)
        json.NewEncoder(w).Encode(map[string]string{
            "error":   "invalid_token",
            "message": "令牌无效",
        })

    case errors.Is(err, jwt.ErrInvalidClaims):
        var ve *jwt.ValidationError
        if errors.As(err, &ve) {
            w.WriteHeader(http.StatusBadRequest)
            json.NewEncoder(w).Encode(map[string]string{
                "error":   "validation_failed",
                "field":   ve.Field,
                "message": ve.Message,
            })
        } else {
            w.WriteHeader(http.StatusBadRequest)
            json.NewEncoder(w).Encode(map[string]string{
                "error":   "validation_failed",
                "message": "声明验证失败",
            })
        }

    case errors.Is(err, jwt.ErrRateLimitExceeded):
        w.Header().Set("Retry-After", "60")
        w.WriteHeader(http.StatusTooManyRequests)
        json.NewEncoder(w).Encode(map[string]string{
            "error":   "rate_limited",
            "message": "请求过于频繁，请稍后重试",
        })

    case errors.Is(err, jwt.ErrProcessorClosed):
        w.WriteHeader(http.StatusInternalServerError)
        json.NewEncoder(w).Encode(map[string]string{
            "error":   "internal_error",
            "message": "服务暂时不可用",
        })

    default:
        w.WriteHeader(http.StatusUnauthorized)
        json.NewEncoder(w).Encode(map[string]string{
            "error":   "auth_failed",
            "message": "认证失败",
        })
    }
}

func handleProtected(w http.ResponseWriter, r *http.Request) {
    claims, err := processor.Parse(extractToken(r))
    if err != nil {
        authError(w, err)
        return
    }
    _ = claims
}
```

::: tip 复用 authError
`authError` 是一个与具体路由无关的错误映射函数，可被所有需要认证的处理器复用。在[刷新端点](../examples/web-server#_5-刷新端点-refresh)中处理 `ErrTokenTypeMismatch` 时也可调用。
:::

## 下一步

- [API 参考 → 错误](../api-reference/errors) — 完整错误列表
- [API 参考 → 类型](../api-reference/types#validationerror) — 错误类型定义
