---
sidebar_label: "Claims"
title: "Claims - CyberGo JWT | Claim Structs"
description: "The built-in CyberGo JWT Claims struct carries UserID, Username, Role, permissions, scopes, and Extra plus RFC 7519 RegisteredClaims, with validation limits."
sidebar_position: 40
---

# Claims

## Claims

```go
type Claims struct {
    UserID      string         `json:"user_id,omitempty"`
    Username    string         `json:"username,omitempty"`
    Role        string         `json:"role,omitempty"`
    Permissions []string       `json:"permissions,omitempty"`
    Scopes      []string       `json:"scopes,omitempty"`
    Extra       map[string]any `json:"extra,omitempty"`
    SessionID   string         `json:"session_id,omitempty"`
    ClientID    string         `json:"client_id,omitempty"`
    RegisteredClaims
}
```

Built-in Claims struct: `UserID` and `Username` identify the subject, `Permissions` and `Scopes` carry authorization, and `SessionID` and `ClientID` associate sessions and clients, with the standard JWT fields embedded.

<Badge type="info" text="struct" />

### Fields

| Field | Type | Description |
|-------|------|-------------|
| `Claims.UserID` | `string` | User ID |
| `Claims.Username` | `string` | Username |
| `Claims.Role` | `string` | Role |
| `Claims.Permissions` | `[]string` | Permission list |
| `Claims.Scopes` | `[]string` | Scope list |
| `Claims.Extra` | `map[string]any` | Custom extension fields |
| `Claims.SessionID` | `string` | Session ID |
| `Claims.ClientID` | `string` | Client ID |
| `Claims.RegisteredClaims` | `RegisteredClaims` | Standard JWT fields |

### Validation Rules

The `Validate()` method checks that at least one of `UserID` or `Username` is non-empty.

Deep field validation runs only when a token is created. The validation path only runs the standard registered-claim checks (`exp`, `nbf`, `iss`, `aud`, and the blacklist) plus the `Validate()` method; string sanitization is not re-run. The deep rules are:

| Rule | Limit |
|------|-------|
| String field length | At most 256 bytes after UTF-8 encoding; about 85 Chinese characters, or 256 ASCII characters |
| Array field size | Max 100 items |
| `Extra` field count | Max 50 keys |
| `Extra` value types | JSON scalars (`nil`, `bool`, `int`, `int64`, `float64`), `string`, `[]string`, and flat `[]any` slices of those; nested maps and nested arrays are rejected |
| Control characters | Characters other than tab, newline, and carriage return are rejected |
| Injection pattern detection | Rejected when containing HTML/SQL/path traversal patterns |

Array values in `Extra` read back from `Parse` as `[]any`, not the `[]string` that was written. Read them with a `[]any` assertion, then convert each item to `string`.

### Methods

| Method | Signature | Description |
|--------|-----------|-------------|
| `Claims.GetRegisteredClaims` | `func (c *Claims) GetRegisteredClaims() *RegisteredClaims` | Returns the embedded standard fields |
| `Claims.Validate` | `func (c *Claims) Validate() error` | Checks that at least one of UserID or Username is non-empty |
| `Claims.MarshalJSON` | `func (c *Claims) MarshalJSON() ([]byte, error)` | Implements `json.Marshaler`; field order and `omitempty` behavior match `encoding/json` |
| `Claims.UnmarshalJSON` | `func (c *Claims) UnmarshalJSON(data []byte) error` | Implements `json.Unmarshaler`; runs a fast scan first and falls back to `encoding/json` when needed |
| `Claims.AppendJSON` | `func (c *Claims) AppendJSON(dst []byte) ([]byte, error)` | Advanced API; appends the encoding to `dst` and returns the extended slice |
| `Claims.UnmarshalFastJSON` | `func (c *Claims) UnmarshalFastJSON(data []byte) error` | Advanced API; runs the fast scan over a decoded JWT payload |

`MarshalJSON` / `UnmarshalJSON` are called automatically by `encoding/json` and by the library's signing and parsing pipelines; regular business code does not need to call them directly.

::: info Advanced Use Only
`AppendJSON` and `UnmarshalFastJSON` are Advanced APIs intended for allocation-sensitive paths. `AppendJSON` produces the same bytes as `json.Marshal(*Claims)` and only appends — it never rewrites existing bytes in `dst`. When `UnmarshalFastJSON` returns a non-nil error, the caller must re-decode with `encoding/json`; the receiver's contents are undefined at that point. Regular code should use `MarshalJSON` / `UnmarshalJSON` instead.
:::

### AppendJSON Example

`AppendJSON` appends the encoding to a caller-provided slice, which suits buffer reuse. Its output is byte-for-byte identical to `json.Marshal(*Claims)`:

```go
package main

import (
	stdjson "encoding/json"
	"fmt"

	"github.com/cybergodev/jwt"
)

func main() {
	claims := &jwt.Claims{UserID: "user123", Username: "alice"}

	dst := make([]byte, 0, 256)
	dst, err := claims.AppendJSON(dst)
	if err != nil {
		panic(err)
	}

	// Contract: the output matches encoding/json's Marshal byte for byte
	std, err := stdjson.Marshal(claims)
	if err != nil {
		panic(err)
	}
	fmt.Println(string(dst) == string(std)) // Output: true
}
```

### UnmarshalFastJSON Example

`UnmarshalFastJSON` runs the fast scanner directly. When it returns a non-nil error the receiver's contents are undefined, and the caller must re-decode with `encoding/json`:

```go
package main

import (
	stdjson "encoding/json"
	"fmt"

	"github.com/cybergodev/jwt"
)

func main() {
	data := []byte(`{"user_id":"user123","username":"alice"}`)

	claims := &jwt.Claims{}
	if err := claims.UnmarshalFastJSON(data); err != nil {
		// Fast scan failed: re-decode with encoding/json (contract obligation)
		if fbErr := stdjson.Unmarshal(data, claims); fbErr != nil {
			panic(fbErr)
		}
	}
	fmt.Println(claims.UserID, claims.Username) // Output: user123 alice
}
```

---

## RegisteredClaims

```go
type RegisteredClaims struct {
    Issuer    string        `json:"iss,omitempty"`
    Subject   string        `json:"sub,omitempty"`
    Audience  StringOrSlice `json:"aud,omitempty"`
    ExpiresAt NumericDate   `json:"exp"`
    NotBefore NumericDate   `json:"nbf"`
    IssuedAt  NumericDate   `json:"iat"`
    ID        string        `json:"jti,omitempty"`
    TokenType string        `json:"token_type,omitempty"`
}
```

Standard JWT registered claims (RFC 7519).

<Badge type="info" text="struct" />

### Fields

| Field | Type | JSON Tag | Description |
|-------|------|----------|-------------|
| `RegisteredClaims.Issuer` | `string` | `iss` | Issuer |
| `RegisteredClaims.Subject` | `string` | `sub` | Subject |
| `RegisteredClaims.Audience` | `StringOrSlice` | `aud` | Audience |
| `RegisteredClaims.ExpiresAt` | `NumericDate` | `exp` | Expiration time |
| `RegisteredClaims.NotBefore` | `NumericDate` | `nbf` | Not-before time |
| `RegisteredClaims.IssuedAt` | `NumericDate` | `iat` | Issued-at time |
| `RegisteredClaims.ID` | `string` | `jti` | Token ID; the key for blacklist operations |
| `RegisteredClaims.TokenType` | `string` | `token_type` | Token type (`access` or `refresh`; see [Token Type Constants](./types#token-type-constants)) |

The marshaling and parsing behavior of `Audience` is defined by [`StringOrSlice`](./types#stringorslice); `ExpiresAt`, `NotBefore`, and `IssuedAt` are carried by `NumericDate` and serialize as Unix timestamp numbers. When `ID` is empty, the Processor generates it automatically at issuance.
