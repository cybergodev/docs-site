---
sidebar_label: "Overview"
title: "JWT Auth - CyberGo JWT | Token Sign & Verify"
description: "Production-grade Go JWT library with 12 HMAC, RSA, RSA-PSS, and ECDSA algorithms plus issuing, verification, refresh, revocation, blacklist, rate limiting."
---

# JWT - Production-Grade JWT Authentication Library

CyberGo JWT is a JWT authentication library for Go. It provides token issuing, verification, refresh, and revocation.

## Features

- **Multi-Algorithm Support** — HMAC (HS256/384/512), RSA (RS256/384/512), RSA-PSS (PS256/384/512), ECDSA (ES256/384/512)
- **Token Lifecycle** — Issue, verify, refresh, and revoke in one place
- **Custom Claims** — Support arbitrary business fields via `CustomClaims` interface
- **Blacklist Management** — Built-in memory store, supports custom backends like Redis
- **Rate Limiting** — Token bucket algorithm to prevent abuse of token issuance endpoints
- **Input Validation** — Field length limits, injection pattern detection, control character filtering
- **Clock Injection** — `ClockProvider` interface for testing scenarios
- **Concurrency Safe** — All exported methods can be called concurrently
- **Key Cleanup** — `Close()` zeroes HMAC key bytes and drains the hasher pool

## Installation

```bash
go get github.com/cybergodev/jwt
```

## Quick Start

```go
package main

import (
	"fmt"

	"github.com/cybergodev/jwt"
)

func main() {
	// 1. Create config
	cfg := jwt.DefaultConfig()
	cfg.SecretKey = "hmac-key-that-has-at-least-32-bytes!"

	// 2. Create Processor
	processor, err := jwt.New(cfg)
	if err != nil {
		panic(err)
	}
	defer processor.Close()

	// 3. Issue token
	claims := &jwt.Claims{
		UserID:   "user123",
		Username: "alice",
		Role:     "admin",
	}
	token, err := processor.Create(claims)
	if err != nil {
		panic(err)
	}
	fmt.Println("Token:", token)

	// 4. Validate token
	parsed, err := processor.Parse(token)
	if err != nil {
		panic(err)
	}
	fmt.Println("UserID:", parsed.UserID)
}
```

## Architecture Overview

```text
┌──────────────────────────────────────────────────┐
│                    Processor                     │
│       (implements TokenManager interface)        │
├──────────────────────────────────────────────────┤
│ Create / Parse / Refresh / Revoke                │
│ CreateRefresh / ParseInto / RefreshInto          │
│ ParseUnverified / IsRevoked / IsClosed / Close   │
├──────────────────┬───────────────────────────────┤
│ Blacklist        │ RateLimiter                   │
│ (always on)      │ (optional)                    │
├──────────────────┴───────────────────────────────┤
│ Config                                           │
│ SigningMethod / TTL / Blacklist / RateLimit      │
└──────────────────────────────────────────────────┘
```

## Next Steps

- [Getting Started](./getting-started/) — The complete flow from installation to issuing, verifying, refreshing, and revoking
- [Core Concepts](./getting-started/concepts) — Processor, token model, Claims architecture
- [Signing Algorithms](./guides/signing-algorithms) — HMAC, RSA, ECDSA selection guide
- [Token Refresh & Rotation](./guides/token-refresh) — Two-tier tokens and rotation strategies
- [Configuration](./guides/configuration) — Security config and input validation
- [Comparison](./guides/comparison) — Selection comparison with golang-jwt and jwx
- [Custom Claims](./guides/custom-claims) — Define business fields
- [API Reference](./api-reference/) — Complete API reference
- [Basic Examples](./examples/basic) — HMAC, token pair, validation examples
- [Web Server Integration](./examples/web-server) — Auth middleware and RBAC in practice
