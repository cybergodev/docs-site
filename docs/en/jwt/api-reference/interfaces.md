---
sidebar_label: "Interfaces"
title: "Interfaces - CyberGo JWT | Extension Interfaces"
description: "Interfaces: TokenManager operations, CustomClaims validation contract, BlacklistStore backend, RateLimitProvider limiter, ClockProvider, and RateLimitKeyer."
sidebar_position: 50
---

# Interfaces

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

Core JWT token operations interface. All implementations must be concurrency-safe. The default implementation is [`*Processor`](./processor).

::: info Prefer Small Interfaces
`TokenManager` is a wide, aggregate interface (the library's historical facade contract, kept for API compatibility). Depending on all eleven methods couples a consumer to every operation. Where a narrower contract suffices, define a small consumer-side interface with only the methods you actually call; `*Processor` satisfies it automatically — for example, when you only need creation and parsing:

```go
type TokenCreator interface {
    Create(claims jwt.CustomClaims) (string, error)
    Parse(tokenString string) (jwt.Claims, error)
}
```
:::

Methods are grouped by responsibility:
- **Token Creation**: `Create`, `CreateRefresh`
- **Validation & Refresh**: `Parse`, `ParseInto`, `Refresh`, `RefreshInto`
- **General Operations**: `Revoke`, `IsRevoked`, `ParseUnverified`, `Close`, `IsClosed`

<Badge type="info" text="interface" />

### Methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `TokenManager.Create` | `Create(claims CustomClaims) (string, error)` | Create access token |
| `TokenManager.Parse` | `Parse(tokenString string) (Claims, error)` | Verify token and return a value copy of the claims |
| `TokenManager.CreateRefresh` | `CreateRefresh(claims CustomClaims) (string, error)` | Create refresh token |
| `TokenManager.Refresh` | `Refresh(refreshTokenString string) (string, error)` | Refresh token |
| `TokenManager.ParseInto` | `ParseInto(tokenString string, claims CustomClaims) (CustomClaims, error)` | Verify and populate custom Claims |
| `TokenManager.RefreshInto` | `RefreshInto(refreshTokenString string, claims CustomClaims) (string, error)` | Refresh into custom Claims |
| `TokenManager.Revoke` | `Revoke(tokenString string) error` | Revoke token |
| `TokenManager.IsRevoked` | `IsRevoked(tokenString string) (bool, error)` | Check if revoked |
| `TokenManager.ParseUnverified` | `ParseUnverified(tokenString string, claims any) error` | Parse without verification |
| `TokenManager.Close` | `Close() error` | Release resources |
| `TokenManager.IsClosed` | `IsClosed() bool` | Whether closed |

### Implementations

| Type | Description |
|------|-------------|
| `*Processor` | Default implementation |

---

## CustomClaims

```go
type CustomClaims interface {
    GetRegisteredClaims() *RegisteredClaims
    Validate() error
}
```

Custom Claims interface. Used with [`Create`](./processor#create), [`ParseInto`](./processor#parseinto), [`RefreshInto`](./processor#refreshinto), and other methods. `GetRegisteredClaims` returns the pointer to the embedded [`RegisteredClaims`](./claims#registeredclaims); `Validate` carries the custom validation logic and is called by the Processor after the standard checks (`exp` / `nbf` / `iss` / `aud`) pass.

<Badge type="info" text="interface" />

### Validation Contract

The Processor applies different creation-path validation for `*Claims` versus other types:

| Type | Validation at creation |
|------|------------------------|
| `*Claims` | Deep validation of every field (length limits, injection patterns, control characters) |
| Other types | Calls `Validate()` + registered claims string sanitization (Issuer, Subject, ID, TokenType, Audience) |

Deep field validation runs only when a token is created. The validation path only runs the standard registered-claim checks (`exp`, `nbf`, `iss`, `aud`, and the blacklist) plus the `Validate()` method; string sanitization is not re-run.

:::warning
For non-`*Claims` types, custom struct fields are **not** deep-validated. Implementers must validate all business fields in the `Validate()` method.
:::

### Methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `CustomClaims.GetRegisteredClaims` | `GetRegisteredClaims() *RegisteredClaims` | Returns standard JWT fields |
| `CustomClaims.Validate` | `Validate() error` | Custom validation logic |

### Implementations

| Type | Description |
|------|-------------|
| `*Claims` | Built-in Claims implementation |

---

## BlacklistStore

```go
type BlacklistStore interface {
    Add(tokenID string, expiresAt time.Time) error
    Contains(tokenID string) (bool, error)
    Close() error
}
```

Blacklist storage backend interface.

<Badge type="info" text="interface" />

### Methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `BlacklistStore.Add` | `Add(tokenID string, expiresAt time.Time) error` | Add a token ID and its expiry time |
| `BlacklistStore.Contains` | `Contains(tokenID string) (bool, error)` | Check whether the token ID is in the blacklist; an expired entry counts as not blacklisted and returns `false` |
| `BlacklistStore.Close` | `Close() error` | Release resources; after closing, the remaining methods should return errors |

---

## RateLimitProvider

```go
type RateLimitProvider interface {
    Allow(key string) bool
    Reset(key string)
    Close()
}
```

Rate limiting interface. The Processor calls `Allow(key)` for a single check during token creation.

:::tip About AllowN
The interface itself only defines `Allow` for single-request checks. The batch method `AllowN(key string, n int) bool` is an extension method on the concrete type [`*RateLimiter`](./types#ratelimiter) and is not part of this interface.
:::

<Badge type="info" text="interface" />

### Methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `RateLimitProvider.Allow` | `Allow(key string) bool` | Check if single request is allowed |
| `RateLimitProvider.Reset` | `Reset(key string)` | Remove the rate limit state for the given key; the Processor itself never calls this method — it is part of the implementation contract for custom limiters |
| `RateLimitProvider.Close` | `Close()` | Release resources |

### Implementations

| Type | Description |
|------|-------------|
| `*RateLimiter` | Built-in token bucket implementation |

---

## ClockProvider

```go
type ClockProvider interface {
    Now() time.Time
}
```

Clock interface for time injection (testing scenarios). An implementation only needs to provide the `Now` method.

<Badge type="info" text="interface" />

### Methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `ClockProvider.Now` | `Now() time.Time` | Returns the current time; both the `iat` / `exp` / `nbf` timestamps written at issuance and the expiration comparisons during validation are based on it |

### Implementations

| Type | Description |
|------|-------------|
| `SystemClock` | System clock |
| `FixedClock` | Fixed time clock |

---

## RateLimitKeyer

```go
type RateLimitKeyer interface {
    RateLimitKey() string
}
```

Optional interface. Custom Claims can implement this to provide a rate limit key. Key lookup priority: `Subject` → `*Claims.UserID` → `*Claims.Username` → `RateLimitKey`; when the key returned by `RateLimitKey` is empty, rate limiting is skipped.

<Badge type="info" text="interface" />

### Methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `RateLimitKeyer.RateLimitKey` | `RateLimitKey() string` | Returns the rate limit key (used when `Subject`, `*Claims.UserID`, and `*Claims.Username` are all empty) |
