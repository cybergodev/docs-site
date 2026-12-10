---
sidebar_label: "方案对比"
title: "方案对比 - CyberGo JWT | 与 golang-jwt、jwx 的选型指南"
description: "CyberGo JWT 与 golang-jwt、lestrrat-go/jwx 的选型对比指南：三个库的定位与 API 风格差异，黑名单、令牌刷新轮换与速率限制等生产能力的开箱程度，零依赖与生态现状，以及按部署形态与团队需求给出何时选谁的建议。"
sidebar_position: 65
---

# 方案对比

CyberGo JWT 是一个开箱即用的 Go JWT 认证库：3 个核心函数覆盖签发、验证与吊销，黑名单、令牌刷新轮换与速率限制等生产能力内置。Go 生态中另外两个常见选择是 golang-jwt（社区广泛使用的 JWT 基础库）与 lestrrat-go/jwx（覆盖 JOSE 全套标准的工具集）。本页对比三者的定位与取舍，帮助项目选型。

## 三个库分别是什么

- **CyberGo JWT** — 零依赖（仅 Go 标准库）的生产级 JWT 库。`Create`/`Parse`/`Revoke` 三个核心函数覆盖主要生命周期操作，黑名单、速率限制、刷新令牌轮换内置，通过 `DefaultConfig()` 加结构体字段配置。
- **golang-jwt** — 社区维护的 JWT 基础库（原 dgrijalva/jwt-go 的社区延续分支），是 Go 生态中使用最广的 JWT 实现之一。提供令牌签发与解析的核心原语（`NewWithClaims`/`Parse`），声明默认以 `MapClaims` 承载，官方鼓励自定义 Claims 结构体（实现 `Claims` 接口），签名方法可插拔。
- **lestrrat-go/jwx** — 覆盖 JOSE 全套标准的工具集：除 JWT 签发/验证外，还包括 JWE 加密、JWK 密钥管理、JWS 等模块。标准覆盖面广，API 面也更大。

## 对比一览

| 维度 | CyberGo JWT | golang-jwt | lestrrat-go/jwx |
|------|-------------|------------|-----------------|
| 定位 | 开箱即用的生产级 JWT 库 | JWT 签发/解析核心原语 | JOSE 全套标准工具集 |
| 依赖 | 零依赖（仅标准库） | 依赖少 | 依赖较多，按模块拆分 |
| API 风格 | 3 个核心函数 + 结构体配置 | `Parse`/`NewWithClaims` + map claims | 包按 JWS/JWE/JWK/JWT 划分 |
| 黑名单/吊销 | 内置（支持 Redis 等自定义后端） | 自行实现 | 自行实现 |
| 令牌刷新/轮换 | 内置（`Refresh`/`CreateRefresh`） | 自行实现 | 自行实现 |
| 速率限制 | 内置令牌桶（可自定义后端） | 自行实现 | 自行实现 |
| 签名算法 | HMAC、RSA、RSA-PSS、ECDSA | HMAC、RSA、RSA-PSS、ECDSA、EdDSA | 覆盖 JOSE 全部算法族 |
| JWE 加密/JWK 密钥管理 | 不涉及 | 不涉及 | 支持 |
| 社区与生态 | CyberGo 组织维护，生态较新 | 社区广泛使用，教程与集成丰富 | 社区活跃，标准覆盖完整 |

## 选型建议

**何时选 CyberGo JWT**

- 需要吊销、刷新轮换、速率限制等生产特性开箱即用，不想自行组装；
- 希望零外部依赖（纯标准库），简化供应链审计；
- 偏好结构体配置与较小的 API 面。

**何时选 golang-jwt**

- 需要与社区现成的教程、中间件与第三方集成对接；
- 只需要签发/解析原语，吊销与限流由自己的基础设施（网关、Redis 等）承担；
- 已有基于 map claims 的存量代码。

**何时选 lestrrat-go/jwx**

- 需要 JWE 加密、JWK 密钥管理等 JOSE 全套标准，而不仅仅是 JWT；
- 对标准覆盖面的要求高于对 API 简洁性的要求。

:::tip 诚实的选择说明
golang-jwt 的社区生态更成熟、使用更广；CyberGo JWT 的价值在于把黑名单、刷新轮换与速率限制等生产特性做成内置能力。两者没有绝对优劣，取决于你更需要「生态与自由组装」还是「开箱即用的集成」。
:::

## 相关指南

- [签名算法](./signing-algorithms) — HMAC、RSA、ECDSA 的选择与密钥要求
- [令牌黑名单](./blacklist) — 内置存储与 Redis 等自定义后端
- [令牌刷新与轮换](./token-refresh) — 双层令牌与一次性轮换
- [速率限制](./rate-limiting) — 内置令牌桶与自定义后端
