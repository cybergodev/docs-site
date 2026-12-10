---
sidebar_label: "Digest 认证"
title: "Digest 认证 - CyberGo HTTPC | RFC 7616"
description: "HTTPC Digest 认证 API 参考：RFC 7616 无状态辅助函数——ParseWWWAuthenticate 解析挑战、BuildDigestAuthorization 计算 Authorization 头、DigestChallenge 字段与 WithAuthFunc 认证钩子。"
sidebar_position: 45
---

# Digest 认证

HTTPC 提供一组**无状态**的 RFC 7616 Digest 认证辅助函数：解析服务端挑战、计算 `Authorization` 头、生成客户端随机数。库不跟踪 nonce 计数，也不自动执行挑战/响应往返——调用方驱动标准两步流程：

```text
① 请求受保护资源 → 服务端 401 + WWW-Authenticate 挑战头
② ParseWWWAuthenticate     解析挑战（DigestChallenge）
③ NewDigestCNonce + BuildDigestAuthorization  计算 Authorization 值
④ 携带该头重发请求（WithHeader 或 WithAuthFunc）
```

无状态是刻意设计：nc（nonce 计数）由调用方在自己的会话状态中按 nonce 维护；收到 `Stale=true` 的挑战时重新走一遍流程，从新 nonce 重建。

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

从 WWW-Authenticate（或 Proxy-Authenticate）头值解析出的 Digest 挑战。零值字段表示挑战中未出现；挑战省略算法时 `ParseWWWAuthenticate` 按 RFC 7616 §3.3 补默认值 `"MD5"`。

字段速记：`Realm` 与 `Nonce` 必填；`Algorithm` 缺省补 `"MD5"`；`Opaque` 原样回传；`QOP` 保留原始列表；`Charset` 记录 charset 指令；`Stale` 置 true 表示 nonce 过期（同一凭据可重发）；`Userhash` 仅为完整性解析（用户名哈希未实现）。

| 字段 | 类型 | 说明 |
|------|------|------|
| `DigestChallenge.Realm` | `string` | 服务端引用的保护空间标识（必填） |
| `DigestChallenge.Nonce` | `string` | 服务端生成的挑战 nonce（必填） |
| `DigestChallenge.Opaque` | `string` | 挑战提供时原样回传的不透明值 |
| `DigestChallenge.Algorithm` | `string` | 哈希算法名：`"MD5"`（缺省默认）、`"MD5-sess"`、`"SHA-256"`、`"SHA-256-sess"` |
| `DigestChallenge.QOP` | `string` | 原始 quality-of-protection 列表，如 `auth,auth-int` |
| `DigestChallenge.Charset` | `string` | 挑战的 charset 指令（如存在） |
| `DigestChallenge.Stale` | `bool` | true 表示该挑战因 nonce 过期而签发：同一凭据可直接重发，无需重新提示用户 |
| `DigestChallenge.Userhash` | `bool` | 记录 userhash=true 请求（RFC 7616 §3.4.4）；仅为完整性解析，用户名哈希未实现——发送的是明文用户名 |

## ParseWWWAuthenticate

```go
func ParseWWWAuthenticate(headerValue string) (DigestChallenge, error)
```

解析 WWW-Authenticate 头值并返回其 Digest 挑战。

| 参数 | 类型 | 必需 | 说明 |
|------|------|:----:|------|
| `headerValue` | `string` | 是 | WWW-Authenticate 头的原始值 |

| 返回 | 类型 | 说明 |
|------|------|------|
| 挑战 | `DigestChallenge` | 解析结果；算法缺省时补 `"MD5"` |
| `err` | `error` | 非 Digest 值或挑战缺必填字段时非 nil |

解析边界：

- 逗号分隔的多挑战值（`Basic realm="x", Digest realm="y"`）可正确处理：scheme 词与其首个参数构成一个逗号 token，前导词先被分离再匹配参数。
- 引号字符串值遵循反斜杠转义；参数名与 scheme 名大小写不敏感。
- 引号内含 `,` 的 nonce 保持完整（不在引号内逗号处切分）。

| 错误 | 触发条件 |
|------|----------|
| `ErrInvalidDigestChallenge` | 值中不含任何 Digest 挑战；或 Digest 挑战缺失必填的 realm/nonce（RFC 7616 §3.3） |

## NewDigestCNonce

```go
func NewDigestCNonce() (string, error)
```

返回新的 64 位十六进制字符客户端随机数（cnonce），随机源为 crypto/rand——认证场景应使用加密安全随机源；RFC 7616 §3.2.2 要求 cnonce 不可预测。

| 返回 | 类型 | 说明 |
|------|------|------|
| cnonce | `string` | 64 个十六进制字符 |
| `err` | `error` | 系统随机源失败时非 nil |

## BuildDigestAuthorization

```go
func BuildDigestAuthorization(ch DigestChallenge, username, password, method, uri, cnonce string, nc uint64) (string, error)
```

计算应答挑战 `ch` 的 `Authorization` 头值（以 `"Digest "` 开头）。

| 参数 | 类型 | 必需 | 说明 |
|------|------|:----:|------|
| `ch` | `DigestChallenge` | 是 | 401 响应解析出的挑战（realm/nonce 必须非空） |
| `username` | `string` | 是 | 用户名，非空 |
| `password` | `string` | 是 | 密码 |
| `method` | `string` | 是 | 请求方法（如 `"GET"`） |
| `uri` | `string` | 是 | 请求的 path-with-query——与服务端签名的请求目标**逐字一致** |
| `cnonce` | `string` | 是/否 | 本次 nonce 复用的客户端随机数；qop=auth 与 -sess 算法下参与哈希（建议 `NewDigestCNonce` 生成） |
| `nc` | `uint64` | 是/否 | nonce 计数，从 1 开始；按 nonce 在调用方会话状态中维护 |

| 返回 | 类型 | 说明 |
|------|------|------|
| 头值 | `string` | 直接作为 `Authorization` 头发送 |
| `err` | `error` | 输入不合法或挑战不受支持时非 nil |

算法与 qop 行为：

| 挑战特征 | 行为 |
|----------|------|
| 算法 `MD5` / `MD5-sess` / `SHA-256` / `SHA-256-sess` | 支持；算法名按挑战拼写原样回传 |
| qop 列表含 `auth` | 使用 qop=auth，输出的 nc/cnonce 对保证响应在 qop 下有效 |
| qop 仅有 `auth-int` | 拒绝——请求体哈希是调用方的协议选择，库刻意不实现 |
| 无 qop | 回退 RFC 2069 旧式响应形态（无 nc/cnonce） |

| 错误 | 触发条件 |
|------|----------|
| `ErrInvalidDigestChallenge` | 挑战缺失 realm/nonce |
| `ErrInvalidDigestInput` | username 或 uri 为空 |
| 非哨兵错误 | 未知算法（`unsupported digest algorithm`）；仅 auth-int 的 qop |

username/realm/uri 中的 `"` 与 `\` 按 RFC 7616 quoted-string 规则转义，构造值无法向 `Authorization` 注入额外参数。

## 完整示例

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
		// 与服务端签名的请求目标逐字一致（path-with-query）
		digestURI = "/digest-auth/auth/alice/wonderland"
	)

	// ① 请求受保护资源，收取 401 挑战
	resp, err := client.Get(digestURL)
	if err != nil {
		log.Fatal(err)
	}
	header := ""
	if resp.Response != nil {
		header = resp.Response.Headers.Get("WWW-Authenticate")
	}

	// ② 解析挑战
	challenge, err := httpc.ParseWWWAuthenticate(header)
	if err != nil {
		log.Fatal(err)
	}

	// ③ 生成 cnonce 并计算 Authorization 值（首次使用该 nonce，nc = 1）
	cnonce, err := httpc.NewDigestCNonce()
	if err != nil {
		log.Fatal(err)
	}
	authorization, err := httpc.BuildDigestAuthorization(
		challenge, "alice", "wonderland", "GET", digestURI, cnonce, 1)
	if err != nil {
		log.Fatal(err)
	}

	// ④ 携带该头重发请求
	resp, err = client.Get(digestURL, httpc.WithHeader("Authorization", authorization))
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("认证后状态码：%d\n", resp.StatusCode())
	// 输出：认证后状态码：200
}
```

## 配合 WithAuthFunc

第 ④ 步改用 [`WithAuthFunc`](../core/options#withauthfunc) 可让 Authorization 在**每次重试尝试**上重新计算（时间戳签名、nonce 刷新类方案的自然形态）：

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

:::warning Digest 头与重定向
跨源重定向剥除 `Authorization` 头，与静态认证选项一致；同源 307/308 保留**原始**头——Digest 的 uri/nonce 绑定首个请求，重放应预期收到新的 401（此时从新挑战重建即可）。
:::

## 错误处理

三个哨兵错误的完整触发条件见[错误类型](../types/errors)：

<!-- check-code: skip -->
```go
_, err := httpc.ParseWWWAuthenticate(`Basic realm="only-basic"`)
if errors.Is(err, httpc.ErrInvalidDigestChallenge) {
	// 值中不含 Digest 挑战
}
```

## 另见

- [WithAuthFunc](../core/options#withauthfunc) - 逐次尝试的动态认证钩子
- [错误类型](../types/errors) - ErrInvalidDigestChallenge / ErrInvalidDigestInput / ErrNilAuthFunc
- [域名客户端](./domain-client) - 与会话管理配合的认证头持久化边界
