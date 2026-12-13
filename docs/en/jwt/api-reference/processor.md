---
sidebar_label: "Processor"
title: "Processor - CyberGo JWT | Core Type"
description: "The core CyberGo JWT Processor type: Create, Parse, ParseInto, Refresh, Revoke, IsRevoked, ParseUnverified, and Close, with signatures, errors, and examples."
sidebar_position: 20
---

# Processor

Processor is the core type for JWT operations, implementing the [`TokenManager`](./interfaces#tokenmanager) interface. All methods are concurrency-safe.

Create an instance via [`jwt.New(cfg)`](./functions#new).

## Method Index

| Method | Description |
|--------|-------------|
| [`Processor.Create`](#create) | Create an access token |
| [`Processor.CreateRefresh`](#createrefresh) | Create a refresh token |
| [`Processor.Parse`](#parse) | Verify and parse an access token |
| [`Processor.ParseInto`](#parseinto) | Verify and populate custom Claims in place |
| [`Processor.Refresh`](#refresh) | Exchange a refresh token for a new access token |
| [`Processor.RefreshInto`](#refreshinto) | Refresh with custom Claims |
| [`Processor.Revoke`](#revoke) | Revoke a token (blacklist it) |
| [`Processor.IsRevoked`](#isrevoked) | Check whether a token has been revoked |
| [`Processor.BlacklistStats`](#blackliststats) | Saturation snapshot of the built-in blacklist store |
| [`Processor.ParseUnverified`](#parseunverified) | Parse without signature verification (debug/logging only) |
| [`Processor.Close`](#close) | Release resources and clear key material |
| [`Processor.IsClosed`](#isclosed) | Check whether the processor is closed |

::: info Legacy API Migration
The legacy validation entry points (whose return values carried one redundant `bool`; deprecated in v1.2.3 and removed in v1.3.0) have been replaced by [`Parse`](#parse) / [`ParseInto`](#parseinto). See [Migrating from the legacy validation entry point to Parse](#migrating-from-the-legacy-validation-entry-point-to-parse) and [Migrating from the legacy validation entry point to ParseInto](#migrating-from-the-legacy-validation-entry-point-to-parseinto).
:::

::: info Nil or Uninitialized Receiver Behavior
Every `*Processor` method returns `ErrProcessorClosed` on a nil receiver (`IsClosed` returns `true`) instead of panicking. A Processor built as a zero value (bypassing `New`) makes every operation return `ErrProcessorNotInitialized`; `IsClosed` still returns `false` because it was never closed. Use `errors.Is` to tell the two apart.
:::

## Common Errors

`Parse`, `ParseInto`, `Refresh`, and `RefreshInto` share one parsing and validation pipeline. The table below lists every error of that pipeline; each method section adds only its own specific errors and otherwise refers to this table.

| Error | Trigger Condition |
|-------|-------------------|
| `ErrProcessorClosed` | Processor is closed or nil |
| `ErrProcessorNotInitialized` | Processor built as a zero value (not via `New`) |
| `ErrEmptyToken` | Token is empty |
| `ErrInvalidToken` | Invalid signature or malformed token |
| `ErrClaimsArrayTooLarge` | A claims array field exceeds the 1000-element decode cap (wrapped under `ErrInvalidToken`) |
| `ErrAlgorithmMismatch` | Token algorithm does not match configuration |
| `ErrExpirationRequired` | `RequireExpiration` is enabled but the token lacks an `exp` claim |
| `ErrTypHeaderMismatch` | `RejectTypMismatch` is enabled and the token's `typ` header is present but not `JWT` |
| `ErrTokenExpired` | Token expired |
| `ErrTokenNotValidYet` | Token not yet valid |
| `ErrTokenInvalidIssuer` | Issuer mismatch |
| `ErrTokenInvalidAudience` | Audience mismatch |
| `ErrTokenRevoked` | Token revoked |
| `ErrInvalidClaims` | Claims validation failed |
| `ErrTokenTypeMismatch` | Token type does not fit the call site (see each method) |
| `ErrStoreClosed` | Blacklist store is closed (returned while querying the blacklist) |

The common errors of `Create` and `CreateRefresh` are only `ErrProcessorClosed`, `ErrInvalidClaims`, and `ErrRateLimitExceeded`.

## Create

```go
func (p *Processor) Create(claims CustomClaims) (string, error)
```

Creates a new JWT access token. Accepts any type implementing the `CustomClaims` interface and runs full validation before issuing (including deep field validation). The caller's claims struct keeps its original values after the call returns — timing fields and defaults are written temporarily during signing and restored afterwards.

:::warning Concurrency Constraint
When calling concurrently, each goroutine should pass its own claims value: for custom Claims types (anything other than `*Claims`), signing briefly rewrites the embedded `RegisteredClaims`, so concurrent calls sharing one struct are a data race.
:::

### Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `claims` | `CustomClaims` | Token claims |

### Returns

| Return | Type | Description |
|--------|------|-------------|
| `token` | `string` | Signed JWT string |
| `err` | `error` | Error on validation or signing failure |

### Errors

The error set is `ErrProcessorClosed`, `ErrInvalidClaims`, and `ErrRateLimitExceeded`.

### Example

```go
// Built-in Claims
claims := &jwt.Claims{UserID: "user123", Username: "alice"}
token, err := processor.Create(claims)

// Custom Claims
myClaims := &MyClaims{UserID: "123"}
token, err := processor.Create(myClaims)
```

---

## Parse <Badge type="tip" text="v1.2.3+" />

```go
func (p *Processor) Parse(tokenString string) (Claims, error)
```

Verifies a JWT access token and returns the parsed Claims (a value copy). **A nil `err` means the token is valid** — there is no separate boolean to check. On error the returned `Claims` is the zero value.

This method was added in v1.2.3 and replaced the legacy validation entry points removed in v1.3.0.

### Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `tokenString` | `string` | JWT string |

### Returns

| Return | Type | Description |
|--------|------|-------------|
| `claims` | `Claims` | Parsed claims (value copy) |
| `err` | `error` | Error on validation failure; nil means valid |

### Errors

The error set is the same as [Common Errors](#common-errors).

### Example

```go
claims, err := processor.Parse(tokenString)
if err != nil {
    // Handle error
    return
}
fmt.Println(claims.UserID)
```

### Migrating from the legacy validation entry point to Parse

The legacy validation entry point (deprecated in v1.2.3, removed in v1.3.0) returned one redundant boolean flag whose value always equaled `err == nil`. To migrate, drop the boolean check and test `err` directly:

```go
// Old style (legacy validation entry point, removed in v1.3.0)
parsed, valid, err := processor.Validate(token)
if valid {
    // ...
}

// New style: a nil err means valid
parsed, err := processor.Parse(token)
if err != nil {
    // Handle error
}
```

---

## CreateRefresh

```go
func (p *Processor) CreateRefresh(claims CustomClaims) (string, error)
```

Creates a refresh token using `RefreshTokenTTL` instead of `AccessTokenTTL`. Claims validation follows the same rules as [`Create`](#create), and so does the concurrency constraint: do not share a single claims struct across concurrent calls (custom types are briefly rewritten during signing).

### Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `claims` | `CustomClaims` | Token claims |

### Returns

| Return | Type | Description |
|--------|------|-------------|
| `token` | `string` | Signed refresh token |
| `err` | `error` | Error on validation or signing failure |

### Errors

The error set matches [`Create`](#create): `ErrProcessorClosed`, `ErrInvalidClaims`, `ErrRateLimitExceeded`.

---

## Refresh

```go
func (p *Processor) Refresh(refreshTokenString string) (string, error)
```

Exchanges a refresh token for a new access token. The refresh token is fully validated first (signature, expiration, blacklist); once it passes, a new access token is issued. The original token's `IssuedAt`, `ExpiresAt`, and `ID` are reset and regenerated; `NotBefore` is inherited from the refresh token (it has already been verified to be in the past, so reassigning it adds no value).

:::warning Two Constraints for Custom Claims
- `Refresh` rebuilds the token from the built-in `Claims` type. When the supplied refresh token carries a custom type, every custom field is discarded and the new token keeps only the registered claims. To preserve business fields, use [`RefreshInto`](#refreshinto).
- Validation against the built-in `Claims` requires the refresh token to carry `UserID` or `Username`. A refresh token with only `Subject` returns `invalid claims: user_id or username is required`.
:::

:::info Token Type & Rotation
- **Token type check**: tokens with `token_type=access` are rejected with [`ErrTokenTypeMismatch`](./errors#sentinel-errors). Older tokens without `token_type` are still accepted for backward compatibility.
- **The original token is not revoked by default**: `Refresh` does not revoke the supplied refresh token. It remains valid until it expires or is explicitly revoked with [`Revoke()`](#revoke). For one-time-use semantics, enable `Config.RotateRefreshTokens`. See [Token Refresh & Rotation](../guides/token-refresh#one-time-rotation) for the authoritative description.
:::

:::warning Security Note
Refresh validates only the standard JWT fields (exp, nbf, iss, aud, blacklist) and basic structural validity. Deep field constraints (length limits, injection patterns) are not re-checked because they were validated at creation time.
:::

### Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `refreshTokenString` | `string` | Refresh token |

### Returns

| Return | Type | Description |
|--------|------|-------------|
| `token` | `string` | New access token |
| `err` | `error` | Error on validation failure |

### Errors

Beyond [Common Errors](#common-errors), `Refresh` has these specific errors:

| Error | Trigger Condition |
|-------|-------------------|
| `ErrTokenTypeMismatch` | Refreshing with an access token (`token_type=access`) |
| `ErrTokenMissingID` | `RotateRefreshTokens` is enabled but the refresh token lacks a `jti` claim |
| `ErrBlacklistNotConfigured` | `RotateRefreshTokens` is enabled but the blacklist is not configured |
| `ErrRefreshRotationFailed` | The underlying blacklist store returned an error while `RotateRefreshTokens` is enabled |
| `ErrRateLimitExceeded` | Rate limit threshold exceeded |

---

## ParseInto <Badge type="tip" text="v1.2.3+" />

```go
func (p *Processor) ParseInto(tokenString string, claims CustomClaims) (CustomClaims, error)
```

Verifies a token and populates the provided custom Claims struct **in place**; on success it returns the same pointer that was passed in. **A nil `err` means the token is valid.** Unlike [`Parse`](#parse), which returns a value copy, this fills the caller-supplied struct directly.

This method was added in v1.2.3 and replaced the legacy validation entry points removed in v1.3.0.

::: warning Claims state on error
On validation failure the supplied claims are **reset to their zero value** (the payload is decoded before signature verification; resetting guarantees no unverified data survives), and any pre-existing field values are also gone.
:::

### Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `tokenString` | `string` | JWT string |
| `claims` | `CustomClaims` | Target Claims pointer |

### Returns

| Return | Type | Description |
|--------|------|-------------|
| `claims` | `CustomClaims` | Populated Claims (same pointer as the input) |
| `err` | `error` | Error on validation failure; nil means valid |

### Errors

The error set is the same as [Common Errors](#common-errors).

### Example

```go
myClaims := &MyClaims{}
result, err := processor.ParseInto(tokenString, myClaims)
if err != nil {
    // Handle error
    return
}
fmt.Println(result.(*MyClaims).UserID)
```

### Migrating from the legacy validation entry point to ParseInto

The legacy validation entry point (deprecated in v1.2.3, removed in v1.3.0) likewise returned one redundant boolean flag. The migration is the same as for [Parse](#migrating-from-the-legacy-validation-entry-point-to-parse):

```go
// Old style (legacy validation entry point, removed in v1.3.0)
result, valid, err := processor.ValidateInto(tokenString, myClaims)
if valid {
    fmt.Println(result.(*MyClaims).UserID)
}

// New style: nil err means valid
result, err := processor.ParseInto(tokenString, myClaims)
if err != nil {
    // Handle error
    return
}
fmt.Println(result.(*MyClaims).UserID)
```

---

## RefreshInto

```go
func (p *Processor) RefreshInto(refreshTokenString string, claims CustomClaims) (string, error)
```

Refreshes a token using custom Claims. The Claims object's timing fields (`IssuedAt`, `ExpiresAt`, `ID`) are restored after the operation, even on error or panic; `NotBefore` is inherited from the refresh token. Custom fields are preserved in the new token.

::: warning Claims state on error
On validation failure the supplied claims are **reset to their zero value** (the payload is decoded before signature verification; resetting guarantees no unverified data survives), and any pre-existing field values are also gone.
:::

Custom Claims types must use this method rather than [`Refresh`](#refresh), which rebuilds the token from the built-in `Claims` and drops custom fields.

:::info Token Type Check
Tokens with `token_type=access` are rejected (returns [`ErrTokenTypeMismatch`](./errors#sentinel-errors)) to prevent access tokens from being exchanged for new tokens; older tokens without a `token_type` are still accepted for backward compatibility.
:::

:::warning Security Note
Refresh validates only the standard JWT fields (exp, nbf, iss, aud, blacklist) and basic structural validity. Deep field constraints (length limits, injection patterns) are not re-checked because they were validated at creation time.
:::

### Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `refreshTokenString` | `string` | Refresh token |
| `claims` | `CustomClaims` | Target Claims pointer |

### Returns

| Return | Type | Description |
|--------|------|-------------|
| `token` | `string` | New access token |
| `err` | `error` | Error on validation failure |

### Errors

Beyond [Common Errors](#common-errors), `RefreshInto` has these specific errors:

| Error | Trigger Condition |
|-------|-------------------|
| `ErrTokenTypeMismatch` | Refreshing with an access token (`token_type=access`) |
| `ErrTokenMissingID` | `RotateRefreshTokens` is enabled but the refresh token lacks a `jti` claim |
| `ErrBlacklistNotConfigured` | `RotateRefreshTokens` is enabled but the blacklist is not configured |
| `ErrRefreshRotationFailed` | The underlying blacklist store returned an error while `RotateRefreshTokens` is enabled |
| `ErrRateLimitExceeded` | Rate limit threshold exceeded |

---

## Revoke

```go
func (p *Processor) Revoke(tokenString string) error
```

Adds the token to the blacklist by verifying the signature and extracting the token ID (jti). Only tokens with a valid signature can be revoked, preventing malicious callers from adding arbitrary token IDs to the blacklist.

:::info Blacklist Entry TTL
An entry lives for the token's remaining lifetime plus the `ClockSkew` acceptance window (validation accepts a token until `exp + ClockSkew`, so the entry must cover that window), capped at 30 days — an oversized `exp` cannot occupy storage long-term; tokens with more than 30 days of remaining validity are written with the 30-day cap. Tokens without an `exp` claim default to 7 days. When the token has no `exp` or exceeds the cap, `Revoke` returns [`ErrBlacklistTTLCapped`](./errors#sentinel-errors): the entry was written, but it expires while the token is still valid.

Estimate capacity as peak revocation volume × entry lifetime: ordinary access tokens take their remaining lifetime, while long-TTL refresh tokens take the 30-day cap. Expired tokens can still be revoked (written with the default 7 days); the entry is removed by blacklist cleanup.
:::

:::warning Built-in Store Saturation
When the built-in store is full, expired entries are removed first, roughly the earliest-expiring 10% is then evicted, and the new entry is written directly — `Add` never fails because the store is full.

The cost is fail-open: revocation records dropped by eviction silently stop taking effect, and those tokens become usable again. Raising `MaxSize` lowers the fail-open probability.
:::

### Parameters

| Parameter | Type | Description |
|--------|------|-------------|
| `tokenString` | `string` | Token to revoke |

### Returns

| Return | Type | Description |
|--------|------|-------------|
| `err` | `error` | Error on validation failure or when the blacklist store is closed |

### Errors

`Revoke` verifies only the signature, issuer, audience, and jti; it does not check `exp`/`nbf`, so it never returns expiration errors.

| Error | Trigger Condition |
|-------|-------------------|
| `ErrProcessorClosed` | Processor is closed |
| `ErrEmptyToken` | Token is empty |
| `ErrBlacklistNotConfigured` | Blacklist not configured (`New()` always builds one; unreachable in practice) |
| `ErrInvalidToken` | Invalid signature or malformed token |
| `ErrTokenInvalidIssuer` | Issuer mismatch |
| `ErrTokenInvalidAudience` | Audience mismatch |
| `ErrTokenMissingID` | Token missing `jti` field |
| `ErrBlacklistTTLCapped` | The entry was written, but the token has no `exp` or its remaining validity exceeds the 30-day cap, so the entry expires while the token is still valid |
| `ErrStoreClosed` | Blacklist store is closed |

---

## IsRevoked

```go
func (p *Processor) IsRevoked(tokenString string) (bool, error)
```

Checks whether a token has been revoked. After verifying the signature it looks up the token's jti in the blacklist. When the blacklist is not configured it returns `false` and `nil`.

As with `Revoke`, this method does not check `exp`/`nbf`.

### Parameters

| Parameter | Type | Description |
|--------|------|-------------|
| `tokenString` | `string` | JWT string |

### Returns

| Return | Type | Description |
|--------|------|-------------|
| `revoked` | `bool` | Whether revoked |
| `err` | `error` | Error on query failure |

### Errors

The error set matches [`Revoke`](#revoke), except that an unconfigured blacklist returns `false` and `nil` instead of `ErrBlacklistNotConfigured`.

---

## BlacklistStats

```go
func (p *Processor) BlacklistStats() BlacklistStats
```

Returns a point-in-time snapshot of the built-in blacklist store's saturation state (current size, capacity, cumulative dropped active revocations). Use it for capacity monitoring and saturation alerting — a `Size` approaching `MaxSize` means the next saturation will evict still-active revocations (fail-open), and a growing `ActiveEvictions` means that has already happened.

It is the polling counterpart of the [`BlacklistConfig.OnActiveEviction`](./config#blacklistconfig) callback: the callback pushes each fail-open event as it happens, while the snapshot lets callers check capacity and cumulative damage on their own schedule.

### Returns

| Return | Type | Description |
|--------|------|-------------|
| `stats` | `BlacklistStats` | Saturation snapshot; see [BlacklistStats](./config#blackliststats) for the fields |

The zero value is returned when the processor is closed or nil, the blacklist is not configured, or a custom `BlacklistStore` without stats reporting is in use (the built-in store always reports).

### Example

```go
// processor is an instance created via jwt.New(cfg)
stats := processor.BlacklistStats()
fmt.Println(stats.Size)            // Output: current entry count
fmt.Println(stats.MaxSize)         // Output: configured capacity
fmt.Println(stats.ActiveEvictions) // Output: cumulative dropped active revocations
```

---

## ParseUnverified

```go
func (p *Processor) ParseUnverified(tokenString string, claims any) error
```

Parses a token without verifying its signature, for debugging or logging scenarios that need to read the Claims payload without trusting it.

:::warning
The returned Claims are not verified and **must not be trusted**. Use only for debugging or logging.
:::

### Parameters

| Parameter | Type | Description |
|--------|------|-------------|
| `tokenString` | `string` | JWT string |
| `claims` | `any` | Target Claims pointer |

### Returns

| Return | Type | Description |
|--------|------|-------------|
| `err` | `error` | Error on parse failure |

### Errors

| Error | Trigger Condition |
|-------|-------------------|
| `ErrProcessorClosed` | Processor is closed |
| `ErrEmptyToken` | Token is empty |
| `ErrClaimsArrayTooLarge` | A claims array field exceeds the 1000-element decode cap; matchable via `errors.Is` |
| Other parse errors | Wrapped errors with no corresponding public sentinel; cannot be matched against a public sentinel with `errors.Is` |

---

## Close

```go
func (p *Processor) Close() error
```

Releases resources and clears key material; it also closes the internal rate limiter and the blacklist store. Can be called multiple times; the second and later calls return `ErrProcessorClosed`.

What gets cleared depends on the algorithm:

- **HMAC**: the copied key bytes are zeroed and the process-wide HMAC hasher pool is drained. The pool is package-global, so this also invalidates cached hashers of other live processors — they rebuild transparently on next use, with no correctness impact and only a one-time performance cost.
- **Asymmetric**: only the references to `SigningKey` / `VerificationKey` are dropped; the caller-owned `*rsa.PrivateKey` / `*ecdsa.PrivateKey` is not overwritten. Destroying that key object remains the caller's responsibility.

Close waits for in-flight operations to finish by acquiring the write lock.

### Returns

| Return | Type | Description |
|--------|------|-------------|
| `err` | `error` | Error on close failure |

---

## IsClosed

```go
func (p *Processor) IsClosed() bool
```

Checks if the Processor is closed.

### Returns

| Return | Type | Description |
|--------|------|-------------|
| `closed` | `bool` | Whether closed |
