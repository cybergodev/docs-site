---
sidebar_label: "Data Masking"
title: "Data Masking - CyberGo env | Log Security Tools"
description: "Sensitive data masking guide for CyberGo env: IsSensitiveKey detection, MaskValue, MaskKey, MaskSensitiveInString, SanitizeForLog and ClearBytes zeroing."
sidebar_position: 2
---

# Data Masking

env's masking utilities are a set of **pure functions independent of the Loader** for hiding sensitive data in logs, error messages, and debug output; they can be called directly without creating a Loader.

## Why Masking Is Needed

Protecting sensitive values in memory with [SecureValue](../api-reference/secure-value) does not stop them from leaking at three points:

- **Application logs**: printing configs, request parameters, or connection strings directly
- **Error messages**: panics / errors carry secrets into log aggregation systems
- **Debug output**: casually printing environment variables with `fmt.Println` while debugging

```text
log.Printf("Loaded config DB_PASSWORD=%s", pwd)      ← log leak
panic("connect failed: password=hunter2")           ← error leak
fmt.Println(env.GetString("API_KEY"))               ← debug leak
```

Once such output reaches a log aggregation system (ELK, Datadog, etc.), or lands with someone who has no business seeing the secrets, those secrets are as good as leaked. Masking utilities replace sensitive content at recording time, cutting off this path at the source. They only process strings; they do not change how values are actually used.

## Function Details

### IsSensitiveKey

```go
func IsSensitiveKey(key string) bool
```

Checks case-insensitively whether `key` contains a sensitive pattern. Most patterns match as **substrings**: once the key name is upper-cased, containing any built-in pattern marks it sensitive. Short patterns are the exception; see the note below.

**Main built-in detection patterns:**

| Category | Patterns |
|----------|----------|
| Authentication | `PASSWORD`, `PASSWD`, `SECRET`, `TOKEN`, `AUTH`, `AUTHORIZATION`, `CREDENTIAL`, `PASSPHRASE`, `SESSION`, `COOKIE` |
| Keys | `API_KEY`, `APIKEY`, `ACCESS_KEY`, `SECRET_KEY`, `PRIVATE_KEY`, `PUBLIC_KEY`, `KEYSTORE` |
| Encryption | `PRIVATE`, `ENCRYPTION_KEY`, `ENCRYPT_KEY`, `DECRYPT_KEY`, `SIGNING_KEY`, `SIGN_KEY`, `VERIFY_KEY`, `CERT`, `SALT`, `NONCE` |
| Financial / PII | `SSN`, `SOCIAL_SECURITY`, `CREDIT_CARD`, `CARD_NUMBER`, `CVV`, `CVC`, `CCV`, `PAN`, `PWD`, `USERNAME` |
| Cryptocurrency | `MNEMONIC`, `SEED`, `RECOVERY`, `WALLET`, `PRIVATE_ADDRESS` |
| Infrastructure | `CONNECTION_STRING`, `CONN_STRING`, `DATABASE_URL`, `DB_PASSWORD`, `DSN` |
| Cloud services | `AWS_SECRET`, `AZURE_KEY`, `GCP_KEY`, `SERVICE_ACCOUNT` |

:::tip Substring matching and identifier boundaries
Most patterns match as substrings: `IsSensitiveKey("MY_API_KEY_TOKEN")` hits both `API_KEY` and `TOKEN` and returns true. The short patterns `AUTH`, `PAN`, `PWD`, and `USERNAME` are exceptions: they only match when the bytes immediately before and after are **neither a letter nor a digit** (`containsWordIgnoreCase` in `internal/sensitive.go`). So `AUTHOR` does not match (`AUTH` is immediately followed by the letter `O`; `AUTHORIZATION` is itself a full pattern and is not subject to the short-pattern boundary rule — it matches on any occurrence), while `AUTH_TOKEN`, `DB_AUTH`, and `PWD_HASH` all match (underscores count as boundaries).
:::

```go
package main

import (
	"fmt"

	"github.com/cybergodev/env"
)

func main() {
	// Authentication and key patterns
	fmt.Println(env.IsSensitiveKey("DB_PASSWORD"))  // true
	fmt.Println(env.IsSensitiveKey("API_KEY"))      // true
	fmt.Println(env.IsSensitiveKey("ACCESS_TOKEN")) // true

	// Case-insensitive
	fmt.Println(env.IsSensitiveKey("api_key")) // true
	fmt.Println(env.IsSensitiveKey("ApiKey"))  // true

	// Short patterns require that the adjacent bytes on both sides are not letters or digits (underscores count as boundaries)
	fmt.Println(env.IsSensitiveKey("AUTH_TOKEN"))    // true
	fmt.Println(env.IsSensitiveKey("DB_AUTH"))       // true
	fmt.Println(env.IsSensitiveKey("PWD_HASH"))      // true
	fmt.Println(env.IsSensitiveKey("AUTHORIZATION")) // true (a full pattern itself, not subject to the short-pattern boundary rule)
	fmt.Println(env.IsSensitiveKey("AUTHOR"))        // false

	// Non-sensitive keys
	fmt.Println(env.IsSensitiveKey("PORT"))    // false
	fmt.Println(env.IsSensitiveKey("DB_HOST")) // false
}
```

### MaskValue

```go
func MaskValue(key, value string) string
```

Masks `value` according to the sensitivity of `key`; suitable for logging config key-value pairs:

| Condition | Return value |
|-----------|--------------|
| `IsSensitiveKey(key)` is true | `[MASKED]` (fixed mask; length not exposed) |
| Non-sensitive and `len(value) ≤ 20` | the original value, returned after `SanitizeForLog` processing |
| Non-sensitive and `len(value) > 20` | `value[:17] + "..."`, then processed by `SanitizeForLog` |

```go
package main

import (
	"fmt"

	"github.com/cybergodev/env"
)

func main() {
	// Sensitive value → fixed mask (length not exposed)
	fmt.Println(env.MaskValue("DB_PASSWORD", "p@ssw0rd123"))
	// Output: [MASKED]

	// Non-sensitive short value → returned as-is after SanitizeForLog
	fmt.Println(env.MaskValue("PORT", "8080"))
	// Output: 8080

	// Non-sensitive long value (>20 bytes) → truncated to 17 bytes plus "..."
	fmt.Println(env.MaskValue("DESCRIPTION", "this-is-a-very-long-description-value"))
	// Output: this-is-a-very-lo...
}
```

:::tip Fixed mask
Sensitive values uniformly return the fixed string `[MASKED]`, which does not expose the value's length, so secret content cannot be inferred from length differences. Non-sensitive long values still get truncation (`value[:17] + "..."`).
:::

### MaskKey

```go
func MaskKey(key string) string
```

Masks the key name itself, for scenarios where you need to show that a key exists without revealing what it means. `MaskKey` wraps the library's internal default key-masking logic, shares the same implementation with error reporting, and returns the fixed `[MASKED]` for any key name. Key masking in audit logs goes through `MaskValue` instead: sensitive keys get `[MASKED]`, non-sensitive keys are kept as-is.

```go
package main

import (
	"fmt"

	"github.com/cybergodev/env"
)

func main() {
	fmt.Println(env.MaskKey("DB_PASSWORD")) // [MASKED]
	fmt.Println(env.MaskKey("API_KEY"))     // [MASKED]
	fmt.Println(env.MaskKey("TOKEN"))       // [MASKED]
	fmt.Println(env.MaskKey("AB"))          // [MASKED]
	fmt.Println(env.MaskKey("XYZ"))         // [MASKED]
}
```

:::warning Pairing with MaskValue
`MaskKey` returns the fixed `[MASKED]`, so `DB_HOST` and `DB_PASSWORD` both become the same mask string and cannot be told apart. To distinguish them in logs, output them together with `MaskValue`, or use `MaskKey` alone only when key names do not matter.
:::

### MaskSensitiveInString

```go
func MaskSensitiveInString(s string) string
```

Processing happens in two stages: when `len(s) > 50`, the string is first truncated to `s[:47] + "..."`, then the result is passed to [`SanitizeForLog`](#sanitizeforlog) to mask sensitive key/value pairs. Truncation without masking would leave `password=...` intact in the log — the problem fixed as SEC-04:

| Condition | Return value |
|-----------|--------------|
| `len(s) > 50` | `SanitizeForLog(s[:47] + "...")` |
| Otherwise | `SanitizeForLog(s)` |

```go
package main

import (
	"fmt"

	"github.com/cybergodev/env"
)

func main() {
	// Stage one: strings over 50 bytes are truncated to 47 bytes plus "..."
	long := "012345678901234567890123456789012345678901234567890123456789"
	fmt.Println(env.MaskSensitiveInString(long))
	// Output: 01234567890123456789012345678901234567890123456...

	// Stage two: sensitive key/value pairs are still masked after (or without) truncation
	s := "connect failed: user=admin password=hunter2"
	fmt.Println(env.MaskSensitiveInString(s))
	// Output: connect failed: user=admin password=[MASKED]

	short := "hello world"
	fmt.Println(env.MaskSensitiveInString(short))
	// Output: hello world
}
```

### SanitizeForLog

```go
func SanitizeForLog(s string) string
```

Scans a string for key/value patterns and, for sensitive key/value pairs, **keeps the key name and separator while replacing only the value with `[MASKED]`**; it also strips control characters (keeping `\n` and `\t`). Recognized forms include `key=value` and the YAML-style `key: value`, making it suitable for inline key/value content such as connection strings and error messages.

**Assignment patterns detected:** every sensitive-key pattern in the table above derives both a `key=` and a `key:` form (e.g. `password=` / `password:`, `db_password=` / `db_password:`, including `authorization=` and `pwd=`). The `Bearer <token>` form of the HTTP Authorization header is recognized as well.

```go
package main

import (
	"fmt"

	"github.com/cybergodev/env"
)

func main() {
	fmt.Println(env.SanitizeForLog("user=admin password=s3cret"))
	// Output: user=admin password=[MASKED]

	fmt.Println(env.SanitizeForLog("token=abc123 host=localhost"))
	// Output: token=[MASKED] host=localhost

	// Multiple sensitive values all masked
	fmt.Println(env.SanitizeForLog("user=pguser password=hunter2 api_key=sk_123"))
	// Output: user=pguser password=[MASKED] api_key=[MASKED]
}
```

:::tip Replacement granularity
`SanitizeForLog` keeps the `password=` key name and separator and replaces only the value `s3cret` with `[MASKED]`. The log still shows which config items exist, while the sensitive values themselves do not leak.
:::

### ClearBytes

```go
func ClearBytes(b []byte)
```

Zeroes an entire byte slice. Use it to manually clean up sensitive data obtained via `Reveal()` and handled as `[]byte`, so plaintext does not linger in memory.

```go
package main

import (
	"fmt"

	"github.com/cybergodev/env"
)

func main() {
	// Simulate sensitive data handled as []byte
	secret := []byte("secret123")
	fmt.Printf("before zeroing: %s\n", secret)
	// Output: before zeroing: secret123

	env.ClearBytes(secret)
	fmt.Printf("after zeroing: %q\n", secret)
	// Output: after zeroing: "\x00\x00\x00\x00\x00\x00\x00\x00\x00"
}
```

:::warning Limitations of ClearBytes
`ClearBytes` zeroes only the slice you pass in. When the same sensitive data has been copied multiple times (conversions between string and `[]byte` create new copies), those copies cannot be zeroed along with it. Minimize copying of sensitive data, and call `Release()` when done (lifecycle: [Memory Locking](./memory-locking#prefer-release-over-close)); when you need zeroable plaintext, use `Bytes()` rather than `Reveal()`.
:::

## Practical Example

The startup routine below uses all four functions together: `MaskValue` to print the config, `SanitizeForLog` to handle an error containing inline credentials, and `IsSensitiveKey` + `MaskKey` to list sensitive keys:

```go
package main

import (
	"errors"
	"fmt"

	"github.com/cybergodev/env"
)

func main() {
	// Simulate config loaded from environment variables
	config := []struct{ key, value string }{
		{"PORT", "8080"},
		{"DB_HOST", "localhost"},
		{"DB_PASSWORD", "super-secret-pwd"},
		{"API_KEY", "sk_live_1234567890abcdef"},
	}

	fmt.Println("=== Startup config (masked) ===")
	for _, c := range config {
		fmt.Printf("%-15s = %s\n", c.key, env.MaskValue(c.key, c.value))
	}

	fmt.Println("\n=== Error log (auto-masked) ===")
	err := errors.New("failed to connect: user=admin password=hunter2 host=db.local")
	fmt.Println(env.SanitizeForLog(err.Error()))

	fmt.Println("\n=== Sensitive key list (key names masked) ===")
	for _, c := range config {
		if env.IsSensitiveKey(c.key) {
			fmt.Printf("sensitive config: %s\n", env.MaskKey(c.key))
		}
	}
}
```

Output:

```text
=== Startup config (masked) ===
PORT            = 8080
DB_HOST         = localhost
DB_PASSWORD     = [MASKED]
API_KEY         = [MASKED]

=== Error log (auto-masked) ===
failed to connect: user=admin password=[MASKED] host=db.local

=== Sensitive key list (key names masked) ===
sensitive config: [MASKED]
sensitive config: [MASKED]
```

## Relationship with SecureValue

env's security system consists of two complementary lines of defense:

| Line of defense | What it protects | Tools |
|-----------------|------------------|-------|
| **Memory protection** | Values resident in memory at runtime | `GetSecure` / `Reveal` / `Masked` / `Release` |
| **Output masking** | Values written to logs, errors, and debug output | `IsSensitiveKey` / `MaskValue` / `SanitizeForLog`, etc. |

```go
// 1. Memory protection: read with SecureValue
secret := env.GetSecure("API_KEY")
defer secret.Release()
key := secret.Reveal()

// 2. Output masking: mask when recording
log.Printf("connecting with %s", secret.Masked())
// or manually mask a value from any source (not limited to SecureValue)
log.Printf("config %s", env.MaskValue("API_KEY", key))
```

:::tip Clear division of responsibilities
- `Masked()` on `SecureValue` applies only to the values it manages and outputs `[SECURE:N bytes]`; when memory locking is enabled, a lock-status suffix is attached (`locked` / `lock-failed` / `unlocked`). For all states, see [Memory Locking · Masked Output and Lock Status](./memory-locking#masked-output-and-lock-status).
- The masking utilities (`MaskValue` etc.) work on values from **any source** — not limited to SecureValue, and independent of the Loader.
:::

## Related Documentation

- [Security Overview](./) - overview of the security architecture
- [SecureValue API](../api-reference/secure-value) - in-memory value protection (including `Masked` / `Reveal`)
- [Memory Locking](./memory-locking) - keeping sensitive data from being swapped to disk
- [Production Checklist](./production-checklist) - security checks before launch
