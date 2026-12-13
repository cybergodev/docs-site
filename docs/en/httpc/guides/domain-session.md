---
sidebar_label: "Domain Client & Sessions"
title: "Domain Client & Sessions - CyberGo HTTPC | Session Handling"
description: "HTTPC domain client guide: NewDomain clients, URL joining, SetHeader session headers, cookie capture, option persistence, cross-origin isolation, REST wrappers."
sidebar_position: 40
---

# Domain Client and Sessions

The domain client (DomainClient) is a session-management client scoped to one domain. It maintains cookies and request headers across requests.

Three components, each with its own job:

| Component | Responsibility | When to use |
|-----------|----------------|-------------|
| `Client` | General-purpose HTTP client: configuration, connection pool, retries, middleware | Requests spread across many domains, no cross-request state needed |
| `DomainClient` | Domain-scoped client: automatic URL joining + built-in session | Pinned to one API domain, needs headers/cookies maintained across requests |
| `SessionManager` | Thread-safe session state store (headers + cookies), usable standalone | Managing session state yourself, combining with any Client |

## Creating a Domain Client

```go
dc, err := httpc.NewDomainDefault("https://api.example.com")
if err != nil {
    log.Fatal(err)
}
defer dc.Close()

// Set-Cookie responses enter the session automatically (EnableCookies not required)
dc.SetHeader("Authorization", "Bearer "+token)

// Send requests with relative paths
result, err := dc.Get("/users")
```

Three things happen at creation:

1. **baseURL validation**: the URL must include a scheme and host (e.g. `https://api.example.com`), otherwise an error is returned
2. **Session creation**: a `SessionManager` is created internally (with `DefaultSessionConfig` by default); session headers and cookies both live there
3. **Session injection and write-back**: headers and cookies are injected before each request, and `Set-Cookie` is written back after the response. This store is unaffected by `Connection.EnableCookies`

`NewDomain` also accepts a full Config for custom timeouts, retries, and so on. In that case `dc.Get` and the other methods behave exactly like a plain client's:

```go
package main

import (
	"fmt"
	"log"
	"time"

	"github.com/cybergodev/httpc"
)

func main() {
	cfg := httpc.DefaultConfig()
	cfg.Timeouts.Request = 15 * time.Second
	cfg.Retry.MaxRetries = 2
	cfg.Defaults.UserAgent = "my-app/1.0"

	dc, err := httpc.NewDomain("https://api.github.com", cfg)
	if err != nil {
		log.Fatal(err)
	}
	defer dc.Close()

	if err := dc.SetHeader("Accept", "application/vnd.github+json"); err != nil {
		log.Fatal(err)
	}

	result, err := dc.Get("/repos/golang/go")
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(result.StatusCode()) // 200
}
```

## URL Joining Rules

The first argument of `Get`/`Post` and the other methods is a path relative to the base URL. Joining rules:

| Input path | Result | Rule |
|-----------|--------|------|
| `/users` | `{base}/users` | Relative paths are joined onto the base path |
| `/users/` | `{base}/users/` | The trailing slash is preserved |
| `https://other.com/data` | Used as-is | Full URLs starting with `http://`/`https://` skip joining |
| `/users?page=2` | `{base}/users?page=2` | The query string is preserved; when the base carries its own query parameters, the two are merged |
| `""` | `{base}` | An empty path returns the base itself |

:::warning Path traversal protection
If the base URL carries a path prefix (e.g. `https://example.com/api/v1`), the joined result must stay inside that prefix. Paths that try to escape it with `..` return a `path escapes base URL scope` error and no request is sent.
:::

## Session Header Management

```go
// Set session headers (automatically included with all subsequent requests)
dc.SetHeader("Authorization", "Bearer "+token)
dc.SetHeader("Accept", "application/json")

// Set in bulk
dc.SetHeaders(map[string]string{
    "Authorization": "Bearer " + token,
    "Accept":        "application/json",
    "X-Version":     "2.0",
})

// Delete and clear
dc.DeleteHeader("X-Version")
dc.ClearHeaders()

// Query
headers := dc.GetHeaders()
```

All keys and values go through the same CRLF-injection validation as `WithHeader`; invalid keys or values return an error. `GetHeaders()` returns a **copy**, so modifying it does not affect the session; the returned keys are in canonical form (for example, `X-API-Version` is stored as `X-Api-Version`).

Headers set via options are applied after the session headers; when the names collide, the current request uses the option value. Note that `WithHeader` is one of the captured options (see "How Request Options Persist" below): the option value is also written back to the session and keeps applying to subsequent requests — it does not take effect for the current request only:

```go
dc.SetHeader("X-API-Version", "v1")

// This request sends v2; v2 is written back to the session, so subsequent requests also send v2
result, _ := dc.Get("/data", httpc.WithHeader("X-API-Version", "v2"))
```

When you need a one-shot header, set it inside a custom `RequestOptionFunc` (its `SetHeader` call is not captured), or send that request with the underlying `Client`.

## Cookie Management

```go
// Set a cookie
dc.SetCookie(&http.Cookie{Name: "session", Value: "abc123"})

// Set in bulk
dc.SetCookies([]*http.Cookie{
    {Name: "session", Value: "abc123"},
    {Name: "lang", Value: "en"},
})

// Response cookies are captured automatically
result, _ := dc.Get("/login")
// Set-Cookie from the server is stored into the session automatically

// Query
cookie := dc.GetCookie("session")
cookies := dc.GetCookies()

// Delete and clear
dc.DeleteCookie("session")
dc.ClearCookies()
```

Automatic cookie maintenance covers the following paths:

- **Response write-back**: after each request finishes, `Set-Cookie` from the response is written into the session. Only the `Set-Cookie` from the **final response** enters the session; `Set-Cookie` headers issued during intermediate redirect hops are discarded — a login flow that relies on a 3xx hop to hand out session cookies must have the final response re-issue that cookie, or write it explicitly with `SetCookie`. The `Download` method also captures response cookies
- **Deletion semantics**: a cookie carrying `Max-Age=0`/a negative value, or an already-expired Expires (a logout response, for example), removes the stored entry with the same name instead of storing that cookie itself
- **Expiry pruning**: expired cookies are dropped when read (`GetCookie`/`GetCookies`) and when replayed; a positive `Max-Age` is converted into the corresponding expiry moment
- **Replay scope**: a cookie is sent only when its stored Path and `Secure` attributes match the request URL (RFC 6265 path-match; `Secure` cookies are never replayed over plaintext http)
- **Validation and copies**: before writing, the same validity checks as `WithCookies` apply. When a cookie security policy is configured (see "Cookie Security Validation" below), non-compliant cookies are **silently skipped** without affecting the others. `GetCookie`/`GetCookies` return copies, so modifying the returned values does not change the session's internal state

### How Request Options Persist

Cookies and headers passed via **request options** are captured into the session and keep applying to subsequent requests. The capture is **static**: the session recognizes only the option types below and reads the headers and cookies they carry; it never executes an option closure.

| Option | Captured |
|--------|----------|
| `WithHeader` | A single header |
| `WithHeaderMap` | A set of headers |
| `WithUserAgent` | The User-Agent header (a `WithHeader` pass-through internally, so it is captured the same way — one probe request pins the UA as a session value) |
| `WithCookies` | A list of cookies |
| `WithCookieMap` | Cookies as name-value pairs |
| `WithCookieString` | Cookies parsed from a raw `Cookie` header string |

A custom `RequestOptionFunc` whose closure calls `SetHeader`/`SetCookies` is not one of these types and is not captured; use `dc.SetHeader`/`dc.SetCookie` when the value must persist. The same holds for `WithBasicAuth`/`WithBearerToken`: they set an Authorization header, but credentials are deliberately kept out of the session, so they must be passed on every request.

```go
// First request: the cookie and header passed via options...
_, err := dc.Get("/login",
    httpc.WithCookies([]http.Cookie{{Name: "session", Value: "abc"}}),
    httpc.WithHeader("X-Client", "mobile"),
)
if err != nil {
    log.Fatal(err)
}

// ...have been written into the session:
fmt.Println(dc.GetCookie("session").Value) // Output: abc
fmt.Println(dc.GetHeaders()["X-Client"])   // Output: mobile

// Later requests carry them automatically even without the options;
// passing the same name via an option again overwrites the session value
_, err = dc.Get("/profile")
```

Request options execute **once** for the request itself; the capture pass never re-runs an option closure.

:::warning Do not pass one-off headers via options
Headers and cookies carried by the options above are persisted to the session and apply to **all subsequent requests**. Remove one-shot headers whose value differs every time (e.g. an incrementing trace ID or a random nonce) with `DeleteHeader`/`DeleteCookie` after use, or send that request with the underlying `Client` instead.
:::

## Request Methods

```go
// Relative paths
result, _ := dc.Get("/users")
result, _ := dc.Post("/users", httpc.WithJSON(data))
result, _ := dc.Put("/users/1", httpc.WithJSON(data))
result, _ := dc.Patch("/users/1", httpc.WithJSON(data))
result, _ := dc.Delete("/users/1")
result, _ := dc.Head("/users/1")
result, _ := dc.Options("/users")

// With context
result, _ := dc.Request(ctx, "GET", "/users")

// Absolute URL (skips base URL joining)
result, _ := dc.Get("https://other-api.com/data")
```

:::warning Session state applies only to the base origin
When an absolute URL points to a **non-base origin** (its host:port differs from the base), session headers and cookies are neither sent nor captured, so base-domain credentials never leak to a third-party origin. The same applies while following redirects: when the final landing point is outside the base origin, the response's `Set-Cookie` does not enter the session.
:::

The `Download` method has the same signature as `Client.Download`, and the path is likewise resolved relative to the base URL. On completion, response cookies are captured into the session:

```go
dlCfg := httpc.DefaultDownloadConfig()
dlCfg.FilePath = "data.json"
dlCfg.Overwrite = true

result, err := dc.Download(ctx, "/export/data", dlCfg)
if err != nil {
    log.Fatal(err)
}
fmt.Println(result.FilePath, result.BytesWritten)
```

## Session Access

```go
// Basic information
dc.URL()     // "https://api.example.com"
dc.Domain()  // "api.example.com" (host without the port)

// Access the underlying SessionManager
session := dc.Session()
if err := session.SetHeader("X-Trace-ID", traceID); err != nil {
    log.Fatal(err)
}
```

`DomainClient` embeds a `SessionManager` and exposes all session methods through it, so `dc.SetHeader(...)` and `dc.Session().SetHeader(...)` are fully equivalent.

### Using SessionManager Standalone

A `SessionManager` can be created without a `DomainClient` and used as a thread-safe header/cookie store:

```go
session, err := httpc.NewSessionManagerDefault()
if err != nil {
    log.Fatal(err)
}

// Write state
if err := session.SetHeader("Authorization", "Bearer my-token"); err != nil {
    log.Fatal(err)
}
if err := session.SetCookies([]*http.Cookie{{Name: "session_id", Value: "abc123"}}); err != nil {
    log.Fatal(err)
}

// Backfill cookies from the response
result, err := client.Get("https://api.example.com/data")
if err != nil {
    log.Fatal(err)
}
session.UpdateFromResult(result)     // capture response cookies from the Result
session.UpdateFromCookies(cookies)   // bulk update from []*http.Cookie
```

`UpdateFromResult` / `UpdateFromCookies` take the same path as session writes: cookies carrying deletion semantics such as `Max-Age=0` remove the stored entry with the same name, and when a cookie security policy is configured, non-compliant cookies are silently skipped while the rest are written as usual.

Combined with a plain `Client`, the caller reads `GetHeaders()`/`GetCookies()` and turns them into `WithHeaderMap`/`WithCookies` options attached to requests. This is exactly how `DomainClient` injects session state into every request.

## Concurrency Semantics

- **SessionManager is concurrency-safe**: all read/write methods are protected by a `sync.RWMutex`; multiple goroutines can call `SetHeader`/`GetCookies` concurrently without extra locking
- **Session snapshots are eventually consistent**: each request runs "read a session snapshot → send the request → write response cookies back", and these three steps are not atomic. A concurrent request reads a slightly older snapshot; for example, a login cookie another request just received is not yet visible to the current request. This is a deliberate trade-off: the snapshot an individual request sees is always self-consistent
- **DomainClient is safe for concurrent use**: the methods carry no extra locks and can be shared by multiple goroutines

:::tip
Operations that change session state (logging in, refreshing a token) should not run concurrently with business requests. Complete them before issuing requests that depend on the new state.
:::

## Cookie Security Validation

A cookie security policy accepts only cookies that meet the security requirements:

```go
dc, _ := httpc.NewDomainDefault("https://api.example.com")

// Set strict cookie security
session := dc.Session()
session.SetCookieSecurity(httpc.StrictCookieSecurityConfig())
// Requires: Secure=true, HttpOnly=true, SameSite=Strict

// Cookies that fail the security requirements make SetCookie return an error
if err := dc.SetCookie(&http.Cookie{
    Name:  "insecure",
    Value: "test",
    // Missing Secure, HttpOnly -> rejected
}); err != nil {
    log.Println("Cookie rejected:", err)
}
```

Behavioral differences between the two validation entry points:

| Entry point | Behavior on non-compliance |
|-------------|----------------------------|
| `SetCookie` / `SetCookies` (explicit writes) | Returns an error; the cookie does not enter the session |
| Response write-back / option capture (automatic writes) | The cookie is **silently skipped**; everything else is processed as usual |

The policy applies to all subsequent writes after `SetCookieSecurity`. When creating a `SessionManager` standalone, preconfigure it via `SessionConfig.CookieSecurity`. `NewDomain` uses the default session config internally, so call `SetCookieSecurity` after creation.

For a lenient starting point use `DefaultCookieSecurityConfig()` (which enforces nothing by default) and tighten fields as needed.

## Lifecycle and Reuse

```go
// Recommended: keep one DomainClient alive for the whole process, reusing
// the connection pool and session across requests
dc, err := httpc.NewDomainDefault("https://api.example.com")
if err != nil {
    log.Fatal(err)
}
defer dc.Close()

// When the session expires (e.g. the token times out), reset the session and log in again
dc.ClearCookies()
dc.DeleteHeader("Authorization")
// ...run the login flow again, restoring state with SetCookie/SetHeader...
```

- `Close()` closes the underlying Client (connection pool, transport) and does **not** clear session headers or cookies, which live in the SessionManager. Requests after the close return `ErrClientClosed`
- Do not create a new `DomainClient` per request: this loses connection reuse and session accumulation, and the connection count grows with the number of concurrent requests
- To change client-wide settings such as the security policy, build a new instance and discard the old one after `Close`

## Complete Example: REST API Client

```go
package main

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/cybergodev/httpc"
)

func main() {
	// Create the domain client
	dc, err := httpc.NewDomainDefault("https://api.example.com")
	if err != nil {
		log.Fatal(err)
	}
	defer dc.Close()

	// Log in to get a token
	loginResult, err := dc.Post("/auth/login", httpc.WithJSON(map[string]string{
		"username": "admin",
		"password": "secret",
	}))
	if err != nil {
		log.Fatal(err)
	}

	// Parse the token from the response
	var loginResp struct {
		Token string `json:"token"`
	}
	if err := loginResult.Unmarshal(&loginResp); err != nil {
		log.Fatal(err)
	}

	// Set the session header
	if err := dc.SetHeader("Authorization", "Bearer "+loginResp.Token); err != nil {
		log.Fatal(err)
	}

	// Subsequent requests automatically carry the token and cookies
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	users, err := dc.Request(ctx, "GET", "/users")
	if err != nil {
		log.Fatal(err)
	}

	fmt.Println(users.StatusCode()) // 200
}
```

## Next Steps

- [Domain Client API](../api-reference/client-config/domain-client) - Complete API reference
- [Session Management API](../api-reference/client-config/session) - SessionManager reference
- [Request and Response](./request-response) - Basic request guide
