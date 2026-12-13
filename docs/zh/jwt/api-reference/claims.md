---
sidebar_label: "Claims"
title: "Claims - CyberGo JWT | 内置声明结构"
description: "Claims 是 CyberGo JWT 的内置声明结构，含 UserID、Username、Role、权限、作用域、会话与客户端标识、Extra 扩展字段，嵌入 RFC 7519 注册声明；本页说明字段类型、创建时深度校验与长度上限、Extra 回读类型及方法签名。"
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

内置 Claims 结构：`UserID`、`Username` 标识主体，`Permissions`、`Scopes` 承载授权，`SessionID` 与 `ClientID` 关联会话和客户端，并嵌入标准 JWT 字段。

<Badge type="info" text="struct" />

### 字段

| 字段 | 类型 | 说明 |
|------|------|------|
| `Claims.UserID` | `string` | 用户 ID |
| `Claims.Username` | `string` | 用户名 |
| `Claims.Role` | `string` | 角色 |
| `Claims.Permissions` | `[]string` | 权限列表 |
| `Claims.Scopes` | `[]string` | 作用域列表 |
| `Claims.Extra` | `map[string]any` | 自定义扩展字段 |
| `Claims.SessionID` | `string` | 会话 ID |
| `Claims.ClientID` | `string` | 客户端 ID |
| `Claims.RegisteredClaims` | `RegisteredClaims` | 标准 JWT 字段 |

### 验证规则

`Validate()` 方法检查 `UserID` 或 `Username` 至少有一个非空。

深度字段校验只在令牌创建时执行。验证路径只执行标准注册声明检查（`exp`、`nbf`、`iss`、`aud` 与黑名单）加上 `Validate()` 方法，字符串清洗不会重新执行。深度校验规则如下：

| 规则 | 限制 |
|------|------|
| 字符串字段长度 | 不超过 256 字节（UTF-8 编码后）；中文约 85 字，英文约 256 字符 |
| 数组字段大小 | 最大 100 项 |
| `Extra` 字段数 | 最大 50 个键 |
| `Extra` 值类型 | JSON 标量（`nil`、`bool`、`int`、`int64`、`float64`）、`string`、`[]string` 及这些类型的扁平 `[]any`；嵌套 map 与嵌套数组拒绝 |
| 控制字符 | 除 tab、换行、回车外的控制字符拒绝 |
| 注入模式检测 | 包含 HTML/SQL/路径遍历等危险模式时拒绝 |

`Extra` 的数组值经 `Parse` 回读为 `[]any`，而不是写入时的 `[]string`。读取时应按 `[]any` 断言，再逐项转换为 `string`。

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `Claims.GetRegisteredClaims` | `func (c *Claims) GetRegisteredClaims() *RegisteredClaims` | 返回嵌入的标准字段 |
| `Claims.Validate` | `func (c *Claims) Validate() error` | 检查 UserID 或 Username 至少有一个非空 |
| `Claims.MarshalJSON` | `func (c *Claims) MarshalJSON() ([]byte, error)` | 实现 `json.Marshaler`，字段顺序与 `omitempty` 行为同 `encoding/json` |
| `Claims.UnmarshalJSON` | `func (c *Claims) UnmarshalJSON(data []byte) error` | 实现 `json.Unmarshaler`，先走快速扫描，必要时回退到 `encoding/json` |
| `Claims.AppendJSON` | `func (c *Claims) AppendJSON(dst []byte) ([]byte, error)` | 高级 API，把编码追加到 `dst` 并返回扩展后的切片 |
| `Claims.UnmarshalFastJSON` | `func (c *Claims) UnmarshalFastJSON(data []byte) error` | 高级 API，对解码后的 JWT 载荷运行快速扫描 |

`MarshalJSON` / `UnmarshalJSON` 由 `encoding/json` 与库的签名、解析管道自动调用，常规业务代码无需直接调用。

::: info 仅供高级用法
`AppendJSON` 与 `UnmarshalFastJSON` 属于高级 API（Advanced API），供对内存分配敏感的路径使用。`AppendJSON` 的字节输出与 `json.Marshal(*Claims)` 一致，只追加、不改写 `dst` 中的已有字节。`UnmarshalFastJSON` 返回非 nil 错误时，调用方有义务用 `encoding/json` 重新解码，此时接收者内容状态未定义。常规代码应改用 `MarshalJSON` / `UnmarshalJSON`。
:::

### AppendJSON 示例

`AppendJSON` 把编码结果追加到调用方提供的切片，适合复用缓冲区。输出与 `json.Marshal(*Claims)` 逐字节一致：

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

	// 契约：输出与 encoding/json 的 Marshal 逐字节一致
	std, err := stdjson.Marshal(claims)
	if err != nil {
		panic(err)
	}
	fmt.Println(string(dst) == string(std)) // 输出：true
}
```

### UnmarshalFastJSON 示例

`UnmarshalFastJSON` 直接运行快速扫描器。返回非 nil 错误时接收者内容未定义，须用 `encoding/json` 重新解码：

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
		// 快速扫描失败：用 encoding/json 重新解码（契约义务）
		if fbErr := stdjson.Unmarshal(data, claims); fbErr != nil {
			panic(fbErr)
		}
	}
	fmt.Println(claims.UserID, claims.Username) // 输出：user123 alice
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

标准 JWT 注册声明（RFC 7519）。

<Badge type="info" text="struct" />

### 字段

| 字段 | 类型 | JSON Tag | 说明 |
|------|------|----------|------|
| `RegisteredClaims.Issuer` | `string` | `iss` | 签发者 |
| `RegisteredClaims.Subject` | `string` | `sub` | 主题 |
| `RegisteredClaims.Audience` | `StringOrSlice` | `aud` | 受众 |
| `RegisteredClaims.ExpiresAt` | `NumericDate` | `exp` | 过期时间 |
| `RegisteredClaims.NotBefore` | `NumericDate` | `nbf` | 生效时间 |
| `RegisteredClaims.IssuedAt` | `NumericDate` | `iat` | 签发时间 |
| `RegisteredClaims.ID` | `string` | `jti` | 令牌 ID，黑名单操作的键 |
| `RegisteredClaims.TokenType` | `string` | `token_type` | 令牌类型（`access` 或 `refresh`，见 [TokenType 常量](./types#令牌类型常量)） |

`Audience` 的序列化与解析行为由 [`StringOrSlice`](./types#stringorslice) 定义；`ExpiresAt`、`NotBefore`、`IssuedAt` 由 `NumericDate` 承载，序列化为 Unix 时间戳数字。`ID` 为空时由 Processor 在签发时自动生成。
