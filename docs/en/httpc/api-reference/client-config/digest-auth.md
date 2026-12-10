---
sidebar_label: "Digest Authentication"
title: "Digest Authentication - CyberGo HTTPC | RFC 7616"
description: "HTTPC Digest auth API reference: RFC 7616 stateless helpers — ParseWWWAuthenticate, BuildDigestAuthorization, NewDigestCNonce, and the WithAuthFunc hook."
sidebar_position: 45
---

# Digest Authentication

HTTPC provides a set of **stateless** RFC 7616 Digest authentication helpers: parse the server challenge, compute the `Authorization` header, generate client nonces. The library does not track nonce counts or perform the challenge/response round-trip for you — the caller drives the standard two-step flow:

```text
① Request the protected resource → server responds 401 + WWW-Authenticate challenge header
② ParseWWWAuthenticate     parse the challenge (DigestChallenge)
③ NewDigestCNonce + BuildDigestAuthorization  compute the Authorization value
④ Resend the request carrying that header (WithHeader or WithAuthFunc)
```

The stateless design is deliberate: nc (the nonce count) is maintained by the caller in its own session state, per nonce; when a challenge with `Stale=true` arrives, walk the flow again and rebuild from the new nonce.

## DigestChallenge

```go
type DigestChallenge struct {
    Realm     string
    Nonce     string
    Opaque    string
    Algorithm string
    QOP       string
    Charset   string
    Stale     bool
    Userhash  bool
}
```

A Digest challenge parsed from a WWW-Authenticate (or Proxy-Authenticate) header value. A zero-value field means the directive did not appear in the challenge; when the challenge omits the algorithm, `ParseWWWAuthenticate` fills in the RFC 7616 §3.3 default `"MD5"`.

Field quick reference: `Realm` and `Nonce` are required; `Algorithm` defaults to `"MD5"` when absent; `Opaque` is echoed back verbatim; `QOP` preserves the raw list; `Charset` records the charset directive; `Stale` set to true means the nonce expired (the same credentials may be resent); `Userhash` is parsed for completeness only (username hashing is not implemented).

| Field | Type | Description |
|------|------|------|
| `DigestChallenge.Realm` | `string` | Identifier of the protection space the server references (required) |
| `DigestChallenge.Nonce` | `string` | Server-generated challenge nonce (required) |
| `DigestChallenge.Opaque` | `string` | Opaque value echoed back verbatim when the challenge supplies it |
| `DigestChallenge.Algorithm` | `string` | Hash algorithm name: `"MD5"` (default when absent), `"MD5-sess"`, `"SHA-256"`, `"SHA-256-sess"` |
| `DigestChallenge.QOP` | `string` | Raw quality-of-protection list, e.g. `auth,auth-int` |
| `DigestChallenge.Charset` | `string` | The challenge's charset directive (if present) |
| `DigestChallenge.Stale` | `bool` | true means the challenge was issued because the nonce expired: the same credentials may be resent directly, without re-prompting the user |
| `DigestChallenge.Userhash` | `bool` | Records a userhash=true request (RFC 7616 §3.4.4); parsed for completeness only, username hashing is not implemented — the username is sent in plaintext |

## ParseWWWAuthenticate

```go
func ParseWWWAuthenticate(headerValue string) (DigestChallenge, error)
```

Parses a WWW-Authenticate header value and returns its Digest challenge.

| Parameter | Type | Required | Description |
|------|------|:----:|------|
| `headerValue` | `string` | Yes | Raw value of the WWW-Authenticate header |

| Return | Type | Description |
|------|------|------|
| challenge | `DigestChallenge` | The parse result; `"MD5"` is filled in when the algorithm is absent |
| `err` | `error` | Non-nil when the value is not Digest or the challenge lacks required fields |

Parsing boundaries:

- Comma-separated multi-challenge values (`Basic realm="x", Digest realm="y"`) are handled correctly: the scheme word and its first parameter form one comma token, and the leading word is split off before parameters are matched.
- Quoted string values honor backslash escaping; parameter names and scheme names are case-insensitive.
- A nonce containing `,` inside quotes stays intact (it is not split at commas inside quotes).

| Error | Trigger Condition |
|------|----------|
| `ErrInvalidDigestChallenge` | The value contains no Digest challenge; or the Digest challenge is missing the required realm/nonce (RFC 7616 §3.3) |

## NewDigestCNonce

```go
func NewDigestCNonce() (string, error)
```

Returns a fresh 64-hex-character client nonce (cnonce) sourced from crypto/rand — authentication scenarios should use a cryptographically secure randomness source; RFC 7616 §3.2.2 requires the cnonce to be unpredictable.

| Return | Type | Description |
|------|------|------|
| cnonce | `string` | 64 hexadecimal characters |
| `err` | `error` | Non-nil when the system randomness source fails |

## BuildDigestAuthorization

```go
func BuildDigestAuthorization(ch DigestChallenge, username, password, method, uri, cnonce string, nc uint64) (string, error)
```

Computes the `Authorization` header value (prefixed with `"Digest "`) answering challenge `ch`.

| Parameter | Type | Required | Description |
|------|------|:----:|------|
| `ch` | `DigestChallenge` | Yes | The challenge parsed from the 401 response (realm/nonce must be non-empty) |
| `username` | `string` | Yes | Username, non-empty |
| `password` | `string` | Yes | Password |
| `method` | `string` | Yes | Request method (e.g. `"GET"`) |
| `uri` | `string` | Yes | The request's path-with-query — must match the request target signed by the server **verbatim** |
| `cnonce` | `string` | Yes/No | Client nonce for this reuse of the server nonce; it participates in the hash under qop=auth and the -sess algorithms (generate it with `NewDigestCNonce`) |
| `nc` | `uint64` | Yes/No | Nonce count, starting at 1; maintained per nonce in the caller's session state |

| Return | Type | Description |
|------|------|------|
| header value | `string` | Send it directly as the `Authorization` header |
| `err` | `error` | Non-nil when an input is invalid or the challenge is unsupported |

Algorithm and qop behavior:

| Challenge property | Behavior |
|----------|------|
| Algorithm `MD5` / `MD5-sess` / `SHA-256` / `SHA-256-sess` | Supported; the algorithm name is echoed back verbatim as spelled in the challenge |
| The qop list contains `auth` | qop=auth is used; the emitted nc/cnonce pair keeps the response valid under qop |
| The qop offers only `auth-int` | Rejected — hashing the request body is the caller's protocol choice, deliberately not implemented by the library |
| No qop | Falls back to the legacy RFC 2069 response form (no nc/cnonce) |

| Error | Trigger Condition |
|------|----------|
| `ErrInvalidDigestChallenge` | The challenge is missing realm/nonce |
| `ErrInvalidDigestInput` | username or uri is empty |
| Non-sentinel error | Unknown algorithm (`unsupported digest algorithm`); a qop of auth-int only |

`"` and `\` in username/realm/uri are escaped per the RFC 7616 quoted-string rules, so the constructed value cannot inject extra parameters into `Authorization`.

## Complete Example

```go
package main

import (
	"fmt"
	"log"

	"github.com/cybergodev/httpc"
)

func main() {
	client, err := httpc.NewDefault()
	if err != nil {
		log.Fatal(err)
	}
	defer func() { _ = client.Close() }()

	const (
		digestURL = "https://httpbin.org/digest-auth/auth/alice/wonderland"
		// Must match the request target signed by the server verbatim (path-with-query)
		digestURI = "/digest-auth/auth/alice/wonderland"
	)

	// ① Request the protected resource and receive the 401 challenge
	resp, err := client.Get(digestURL)
	if err != nil {
		log.Fatal(err)
	}
	header := ""
	if resp.Response != nil {
		header = resp.Response.Headers.Get("WWW-Authenticate")
	}

	// ② Parse the challenge
	challenge, err := httpc.ParseWWWAuthenticate(header)
	if err != nil {
		log.Fatal(err)
	}

	// ③ Generate the cnonce and compute the Authorization value (first use of this nonce, nc = 1)
	cnonce, err := httpc.NewDigestCNonce()
	if err != nil {
		log.Fatal(err)
	}
	authorization, err := httpc.BuildDigestAuthorization(
		challenge, "alice", "wonderland", "GET", digestURI, cnonce, 1)
	if err != nil {
		log.Fatal(err)
	}

	// ④ Resend the request carrying that header
	resp, err = client.Get(digestURL, httpc.WithHeader("Authorization", authorization))
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("Status after auth: %d\n", resp.StatusCode())
	// Output: Status after auth: 200
}
```

## Using WithAuthFunc

Switching step ④ to [`WithAuthFunc`](../core/options#withauthfunc) recomputes the Authorization value on **every retry attempt** (the natural shape for timestamp-signature and nonce-refresh schemes):

<!-- check-code: skip -->
```go
answerChallenge := func() error {
	cnonce, err := httpc.NewDigestCNonce()
	if err != nil {
		return err
	}
	auth, err := httpc.BuildDigestAuthorization(challenge, "alice", "wonderland", "GET", digestURI, cnonce, 1)
	if err != nil {
		return err
	}
	_, err = client.Get(digestURL, httpc.WithAuthFunc(func(ctx context.Context, req httpc.RequestMutator) error {
		req.SetHeader("Authorization", auth)
		return nil
	}))
	return err
}
```

:::warning Digest header and redirects
Cross-origin redirects strip the `Authorization` header, consistent with the static authentication options; same-origin 307/308 keeps the **original** headers — Digest's uri/nonce are bound to the first request, so a replay should expect a fresh 401 (in that case simply rebuild from the new challenge).
:::

## Error Handling

The full trigger conditions for the three sentinel errors are documented under [Error Types](../types/errors):

<!-- check-code: skip -->
```go
_, err := httpc.ParseWWWAuthenticate(`Basic realm="only-basic"`)
if errors.Is(err, httpc.ErrInvalidDigestChallenge) {
	// no Digest challenge in the value
}
```

## See Also

- [WithAuthFunc](../core/options#withauthfunc) - The per-attempt dynamic authentication hook
- [Error Types](../types/errors) - ErrInvalidDigestChallenge / ErrInvalidDigestInput / ErrNilAuthFunc
- [Domain Clients](./domain-client) - Authentication-header persistence boundaries when combined with session management
