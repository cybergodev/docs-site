---
sidebar_label: "Config"
title: "Config - CyberGo JWT | Configuration"
description: "CyberGo JWT Config: signing keys, token TTLs, issuer, audience, clock skew, blacklist, and rate limits, plus defaults, auto-fill rules, and Validate checks."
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

Unified configuration for the JWT Processor. Zero-value fields are filled with defaults in `New()` (via `normalizeConfig`).

:::tip Auto-fill Rules
- `RateLimitRate` and `RateLimitWindow` are only populated when `EnableRateLimit = true`
- A zero `GlobalRateLimitRate` defaults to 10× the effective subject rate, and a zero `GlobalRateLimitWindow` to the effective subject window (both only when `EnableGlobalRateLimit = true`)
- `EnableAutoCleanup` only takes effect with a custom `Store`; the built-in store always has auto-cleanup enabled
- `SecretKey` / `SecretKeyBytes`, `SigningKey`, and `VerificationKey` are not auto-populated; they must be set manually
- An explicitly provided `RateLimiter` always takes effect regardless of `EnableRateLimit` — supplying one is treated as explicit intent
:::

<Badge type="info" text="struct" />

### Fields

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `Config.SecretKey` | `string` | — | HMAC key (per-algorithm minimum: HS256 32 bytes, HS384 48 bytes, HS512 64 bytes, RFC 7518 §3.0.2) |
| `Config.SecretKeyBytes` | `[]byte` | — | (New in v1.3.0) HMAC key as bytes, same length and entropy requirements as `SecretKey`; when set it is the sole key source and is mutually exclusive with `SecretKey` (setting both returns [`ErrInvalidConfig`](./errors#sentinel-errors)). Prefer it when the key is available as bytes: `New()` copies the key and zeroes its copy on `Close()`, and the caller can zero the original slice right afterwards |
| `Config.SigningKey` | `any` | — | Asymmetric algorithm private key (`*rsa.PrivateKey` or `*ecdsa.PrivateKey`) |
| `Config.VerificationKey` | `any` | — | Asymmetric algorithm public key (optional, defaults to `SigningKey`) |
| `Config.SigningMethod` | `SigningMethod` | `HS256` | Signing algorithm |
| `Config.AccessTokenTTL` | `time.Duration` | `15m` | Access token lifetime; derived only when the claims' `ExpiresAt` is zero |
| `Config.RefreshTokenTTL` | `time.Duration` | `168h` | Refresh token lifetime; derived only when the claims' `ExpiresAt` is zero |
| `Config.Issuer` | `string` | `"jwt-service"` | Issuer; written only when the claims' `Issuer` is zero (an explicit caller value wins) |
| `Config.ExpectedAudience` | `string` | — | Expected audience (optional) |
| `Config.RequireExpiration` | `bool` | `false` | When `true`, rejects tokens lacking an `exp` claim during validation (returns [`ErrExpirationRequired`](./errors#sentinel-errors)) |
| `Config.RejectRefreshAsAccess` | `bool` | `false` | (New in v1.2.3) When `true`, [`Parse`](./processor#parse) / [`ParseInto`](./processor#parseinto) reject `token_type=refresh` tokens being used as access credentials (returns [`ErrTokenTypeMismatch`](./errors#sentinel-errors)); `Refresh` / `RefreshInto` are never affected |
| `Config.RejectTypMismatch` | `bool` | `false` | When `true`, `Parse` / `ParseInto` / `Refresh` / `RefreshInto` reject tokens whose `typ` header is present but not `JWT` (returns [`ErrTypHeaderMismatch`](./errors#sentinel-errors), RFC 8725 §3.11 type-confusion guard); tokens without a `typ` header are accepted, and `Revoke` / `IsRevoked` / `ParseUnverified` are never affected |
| `Config.RotateRefreshTokens` | `bool` | `false` | (New in v1.2.3) When `true`, `Refresh` / `RefreshInto` revoke the supplied refresh token (by jti) before minting the new token, giving one-time-use semantics. The path is fail-closed: a store error returns [`ErrRefreshRotationFailed`](./errors#sentinel-errors), and a missing jti returns `ErrTokenMissingID`. See [Token Refresh & Rotation](../guides/token-refresh#one-time-rotation) |
| `Config.ClockSkew` | `time.Duration` | `0` | Clock skew leeway applied to exp/nbf during validation (tolerates clock drift between issuer and validator); negative values and values above 1 hour are rejected by `Validate()` |
| `Config.Blacklist` | `BlacklistConfig` | — | Blacklist configuration; see [BlacklistConfig](#blacklistconfig) |
| `Config.EnableRateLimit` | `bool` | `false` | Enable per-subject rate limiting |
| `Config.RateLimitRate` | `int` | `100` | Max requests per subject per window |
| `Config.RateLimitWindow` | `time.Duration` | `1m` | Rate limit window |
| `Config.RateLimiter` | `RateLimitProvider` | — | Custom rate limiter (optional) |
| `Config.EnableGlobalRateLimit` | `bool` | `false` | (New in v1.3.0) Enable a processor-wide global token bucket on top of the per-subject limit, covering all token operations (`Create` / `CreateRefresh` / `Refresh`). The global bucket is always built-in — an injected custom `RateLimiter` keeps owning only the subject dimension; the limit is scoped to this process, so multi-instance deployments need their own edge limit |
| `Config.GlobalRateLimitRate` | `int` | subject rate ×10 | (New in v1.3.0) Max token operations per global window across all subjects (only when `EnableGlobalRateLimit = true`; a zero value defaults to 10× the effective subject rate) |
| `Config.GlobalRateLimitWindow` | `time.Duration` | subject window | (New in v1.3.0) Measurement window for `GlobalRateLimitRate` (a zero value defaults to the effective subject window) |
| `Config.Clock` | `ClockProvider` | `SystemClock{}` | Clock provider |

:::warning Registered Claim Override Rules
The library only fills zero values: an explicit `iss`/`exp`/`iat`/`jti` set by the caller is used as-is, overriding the configuration and the TTLs.

When the claims set `Issuer` explicitly, `Parse` still checks the token against `Config.Issuer`. A differing value makes self-signed tokens fail verification with `ErrTokenInvalidIssuer`. The same applies to `ExpiresAt`: an explicit expiration bypasses the `AccessTokenTTL` / `RefreshTokenTTL` policy. Leave `ExpiresAt` unset when the TTL policy must apply, and keep `Issuer` equal to `Config.Issuer` when self-signed tokens must verify.
:::

:::warning Ownership and Cascade Close
`Processor.Close` closes the limiter injected via `Config.RateLimiter` and also closes the custom blacklist store supplied through `BlacklistConfig.Store`.

Do not share one instance across processors that may outlive each other. After one processor closes a shared limiter, its `Allow` always returns `false` and the other processors' token creation fails with `ErrRateLimitExceeded`.
:::

### Methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `Config.Validate` | `func (c *Config) Validate() error` | Validates configuration |

`New()` fills zero-value defaults (`normalizeConfig`) and then validates. A direct `Validate()` call leaves zero-value fields untouched, so the same configuration can fail `Validate()` while passing `New()`. To match `New()` behavior, start from `DefaultConfig()`.

`Validate()` checks:

| Check | Description |
|-------|-------------|
| Signing keys | HMAC requires SecretKey / SecretKeyBytes to meet the per-algorithm minimum (HS256 32 / HS384 48 / HS512 64 bytes) and be non-weak; RSA/ECDSA requires correct SigningKey type; ECDSA requires curve match; VerificationKey must match algorithm public key type |
| HMAC key exclusivity | Set exactly one of `SecretKey` / `SecretKeyBytes`; setting both returns `ErrInvalidConfig` |
| TTL validity | `AccessTokenTTL` and `RefreshTokenTTL` must be positive |
| TTL ordering | `AccessTokenTTL` must be less than `RefreshTokenTTL` |
| ClockSkew | `ClockSkew` must not be negative and must not exceed 1 hour |
| Signing algorithm | Must be one of the 12 built-in algorithms |
| Rate limit parameters | When `EnableRateLimit` is true, a negative `RateLimitRate` or `RateLimitWindow` returns `ErrInvalidConfig` |
| Rate limit ceiling | When `EnableRateLimit` is true, `RateLimitRate > 1000000` returns `ErrInvalidConfig` |
| Rate limit window ceiling | When `EnableRateLimit` is true, `RateLimitWindow > 30 days` returns `ErrInvalidConfig` |
| Global rate limit parameters | When `EnableGlobalRateLimit` is true, `GlobalRateLimitRate` / `GlobalRateLimitWindow` must be non-negative, ≤ 1000000, and ≤ 30 days, same rules as above |
| Blacklist | Built-in store requires positive MaxSize and CleanupInterval |

### Example

A zero-value configuration validated directly, contrasted with starting from `DefaultConfig()`:

```go
package main

import (
	"errors"
	"fmt"

	"github.com/cybergodev/jwt"
)

func main() {
	// Validating a zero-value Config directly: SigningMethod is empty, so ErrInvalidSigningMethod is returned
	zero := &jwt.Config{}
	err := zero.Validate()
	fmt.Println(err != nil, errors.Is(err, jwt.ErrInvalidSigningMethod)) // Output: true true

	// Starting from DefaultConfig (the same baseline as New()), adding only the key passes
	cfg := jwt.DefaultConfig()
	cfg.SecretKey = "hmac-key-that-has-at-least-32-bytes!"
	fmt.Println(cfg.Validate()) // Output: <nil>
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

Blacklist configuration. `BlacklistConfig.Store` supplies a custom storage backend (e.g. Redis).

When set, `CleanupInterval` and `MaxSize` are ignored, and the backend owns cleanup and capacity. `Processor.Close` cascades a close to that store (see the ownership note above). `EnableAutoCleanup` only takes effect with a custom `Store`; the built-in store always has auto-cleanup enabled.

:::warning Built-in Store Capacity Behavior
When the built-in store is full, expired entries are removed first, roughly the earliest-expiring 10% is then evicted, and the new entry is written directly — `Add` never fails because the store is full.

The cost is fail-open: revocation records dropped by eviction silently stop taking effect, and those tokens become usable again. Raising `MaxSize` lowers the fail-open probability.
:::

<Badge type="info" text="struct" />

### Fields

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `BlacklistConfig.CleanupInterval` | `time.Duration` | `5m` | Expired entry cleanup interval (built-in store only) |
| `BlacklistConfig.MaxSize` | `int` | `100000` | Max entries in the memory store (built-in store only; when full, the entries closest to expiry are evicted — see the capacity behavior above) |
| `BlacklistConfig.EnableAutoCleanup` | `bool` | `true` | Automatic cleanup of expired entries (only takes effect with a custom `Store`; the built-in store always enables it) |
| `BlacklistConfig.Store` | `BlacklistStore` | — | Custom storage backend (when set, other fields are ignored) |
| `BlacklistConfig.OnActiveEviction` | `func(tokenID string, expiresAt time.Time)` | — | (New in v1.3.0) Callback invoked when a still-active revocation is evicted (built-in in-memory store only; see the capacity behavior above). Expired-entry cleanup does NOT invoke it. Calls happen synchronously after the eviction batch, outside the store lock, so the callback may re-enter the store; keep it fast and non-blocking (log/metric/alert). Ignored when a custom `Store` is set — custom stores own their eviction policy |

---

## BlacklistStats

```go
type BlacklistStats struct {
    Size            int
    MaxSize         int
    ActiveEvictions int64
}
```

Point-in-time snapshot of the built-in blacklist store's saturation state, returned by [`Processor.BlacklistStats()`](./processor#blackliststats) for capacity monitoring and saturation alerting.

<Badge type="info" text="struct" />

### Fields

| Field | Type | Description |
|-------|------|-------------|
| `BlacklistStats.Size` | `int` | Current number of entries in the store |
| `BlacklistStats.MaxSize` | `int` | Configured store capacity; a `Size` approaching `MaxSize` means the next saturation will evict still-active revocations (fail-open) |
| `BlacklistStats.ActiveEvictions` | `int64` | Cumulative count of revocations dropped while still active (expiry in the future) — the same events the `OnActiveEviction` callback reports, counted even when no callback is configured |
