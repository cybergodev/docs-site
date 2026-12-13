---
sidebar_label: "概述"
title: "JWT 鉴权库 - CyberGo JWT | 生产级令牌签发与验证"
description: "CyberGo JWT 是面向 Go 语言的生产级 JWT 认证库，覆盖 HMAC、RSA、RSA-PSS、ECDSA 四类共 12 种签名算法，提供令牌签发、验证、刷新、吊销、黑名单管理与速率限制的完整能力，所有导出方法并发安全，关闭时可清除内存中的密钥。"
---

# JWT - 生产级 JWT 认证库

CyberGo JWT 是面向 Go 语言的 JWT 认证库，提供令牌签发、验证、刷新与吊销能力。

## 特性

- **多算法支持** — HMAC (HS256/384/512)、RSA (RS256/384/512)、RSA-PSS (PS256/384/512)、ECDSA (ES256/384/512)
- **令牌生命周期** — 签发、验证、刷新、吊销统一管理
- **自定义 Claims** — 通过 `CustomClaims` 接口支持任意业务字段
- **黑名单管理** — 内置内存存储，支持 Redis 等自定义后端
- **限流保护** — 令牌桶算法，防止令牌签发接口被滥用
- **输入验证** — 字段长度限制、注入模式检测、控制字符过滤
- **时钟注入** — `ClockProvider` 接口支持测试场景
- **并发安全** — 所有导出方法可安全并发调用
- **密钥清理** — `Close()` 清零 HMAC 密钥字节并清空 hasher 池

## 安装

```bash
go get github.com/cybergodev/jwt
```

## 快速开始

```go
package main

import (
	"fmt"

	"github.com/cybergodev/jwt"
)

func main() {
	// 1. 创建配置
	cfg := jwt.DefaultConfig()
	cfg.SecretKey = "hmac-key-that-has-at-least-32-bytes!"

	// 2. 创建 Processor
	processor, err := jwt.New(cfg)
	if err != nil {
		panic(err)
	}
	defer processor.Close()

	// 3. 签发令牌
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

	// 4. 验证令牌
	parsed, err := processor.Parse(token)
	if err != nil {
		panic(err)
	}
	fmt.Println("UserID:", parsed.UserID)
}
```

## 架构概览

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

## 下一步

- [快速开始](./getting-started/) — 从安装到签发、验证、刷新、吊销的完整流程
- [核心概念](./getting-started/concepts) — Processor、令牌模型、Claims 架构
- [签名算法](./guides/signing-algorithms) — HMAC、RSA、ECDSA 选择指南
- [令牌刷新与轮换](./guides/token-refresh) — 双层令牌与轮换策略
- [配置详解](./guides/configuration) — 安全配置与输入校验
- [方案对比](./guides/comparison) — 与 golang-jwt、jwx 的选型对比
- [自定义 Claims](./guides/custom-claims) — 定义业务字段
- [API 参考](./api-reference/) — 完整 API 参考文档
- [基础示例](./examples/basic) — HMAC、令牌对、验证示例
- [Web 服务器集成](./examples/web-server) — 认证中间件与 RBAC 实战
