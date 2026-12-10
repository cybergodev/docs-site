---
sidebar_label: "Comparison"
title: "Comparison - CyberGo JWT | vs golang-jwt and jwx"
description: "Compare CyberGo JWT with golang-jwt and lestrrat-go/jwx: positioning, API style, blacklist, refresh rotation, and rate limiting, and when to pick which."
sidebar_position: 65
---

# Comparison

CyberGo JWT is a batteries-included Go JWT authentication library: 3 core functions cover issuing, verification, and revocation, with blacklist, refresh-token rotation, and rate limiting built in. Two other common choices in the Go ecosystem are golang-jwt (the community's widely used JWT base library) and lestrrat-go/jwx (a toolkit covering the full JOSE standard family). This page compares the three to help you pick.

## What Each Library Is

- **CyberGo JWT** — a production-grade JWT library with zero dependencies (Go standard library only). `Create`/`Parse`/`Revoke` cover the main lifecycle operations; blacklist, rate limiting, and refresh-token rotation are built in, configured via `DefaultConfig()` plus struct fields.
- **golang-jwt** — a community-maintained JWT base library (the community continuation of the original dgrijalva/jwt-go), one of the most widely used JWT implementations in the Go ecosystem. It provides the core issuance and parsing primitives (`NewWithClaims`/`Parse`); claims are carried in `MapClaims` by default, and the official docs encourage custom claim structs implementing the `Claims` interface; signing methods are pluggable.
- **lestrrat-go/jwx** — a toolkit covering the full JOSE standard family: beyond JWT issuance/verification it includes JWE encryption, JWK key management, JWS, and more. Broad standards coverage comes with a larger API surface.

## Comparison at a Glance

| Dimension | CyberGo JWT | golang-jwt | lestrrat-go/jwx |
|-----------|-------------|------------|-----------------|
| Positioning | Production-grade JWT library, batteries included | Core JWT issuance/parsing primitives | Full JOSE standards toolkit |
| Dependencies | Zero (standard library only) | Few | More, split by module |
| API style | 3 core functions + struct config | `Parse`/`NewWithClaims` + map claims | Packages split by JWS/JWE/JWK/JWT |
| Blacklist/revocation | Built in (Redis and other custom backends supported) | Assemble it yourself | Assemble it yourself |
| Token refresh/rotation | Built in (`Refresh`/`CreateRefresh`) | Assemble it yourself | Assemble it yourself |
| Rate limiting | Built-in token bucket (custom backends supported) | Assemble it yourself | Assemble it yourself |
| Signing algorithms | HMAC, RSA, RSA-PSS, ECDSA | HMAC, RSA, RSA-PSS, ECDSA, EdDSA | Full JOSE algorithm family |
| JWE encryption / JWK key management | Not covered | Not covered | Supported |
| Community & ecosystem | Maintained by the CyberGo organization; a younger ecosystem | Widely used, rich tutorials and integrations | Active community, complete standards coverage |

## When to Pick Which

**Pick CyberGo JWT when**

- You want revocation, refresh rotation, and rate limiting out of the box instead of assembling them yourself;
- You want zero external dependencies (standard library only) to simplify supply-chain audits;
- You prefer struct-based configuration and a smaller API surface.

**Pick golang-jwt when**

- You need to plug into the community's existing tutorials, middleware, and third-party integrations;
- You only need issuance/parsing primitives, and revocation and rate limiting live in your own infrastructure (gateway, Redis, etc.);
- You already have code built on map claims.

**Pick lestrrat-go/jwx when**

- You need the full JOSE standard family — JWE encryption, JWK key management — not just JWT;
- Standards coverage matters more to you than API simplicity.

:::tip An honest note on the choice
golang-jwt has the more mature community ecosystem and broader adoption; CyberGo JWT's value is shipping production features — blacklist, refresh rotation, and rate limiting — as built-in capabilities. Neither is absolutely better; it depends on whether you need "ecosystem and free assembly" or "integrated out of the box".
:::

## Related Guides

- [Signing Algorithms](./signing-algorithms) — HMAC, RSA, ECDSA selection and key requirements
- [Token Blacklist](./blacklist) — built-in storage and Redis-backed custom stores
- [Token Refresh & Rotation](./token-refresh) — two-tier tokens and one-time rotation
- [Rate Limiting](./rate-limiting) — built-in token bucket and custom backends
