---
sidebar_label: "请求选项"
title: "请求选项 - CyberGo HTTPC | WithXxx 选项"
description: "HTTPC 请求选项 API 参考：全部 36 个 WithXxx 函数的签名、默认值与校验规则，覆盖请求头、认证、请求体、查询参数、Cookie、请求控制、包级路由与回调八个分组，并列出各选项覆盖的 Config 默认值与 nil 选项处理。"
sidebar_position: 20
---

# 请求选项

请求选项是函数式配置项，通过 `RequestOption` 类型传递给请求方法，用于控制单次请求的行为。

```go
result, err := client.Post(url,
    httpc.WithJSON(data),
    httpc.WithBearerToken(token),
    httpc.WithQuery("page", 1),
)
```

所有选项可自由组合，按传入顺序依次应用。

## 选项总览

| 分组 | 选项 |
|------|------|
| [请求头](#请求头) | `WithHeader`、`WithHeaderMap`、`WithUserAgent` |
| [认证](#认证) | `WithBasicAuth`、`WithBearerToken`、`WithAuthFunc` |
| [请求体](#请求体) | `WithJSON`、`WithXML`、`WithForm`、`WithFormData`、`WithFile`、`WithFileStream`、`WithFileFromPath`、`WithBinary`、`WithBody` |
| [查询参数](#查询参数) | `WithQuery`、`WithQueryMap`、`WithQueryValues` |
| [Cookie](#cookie) | `WithCookies`、`WithCookieMap`、`WithCookieString`、`WithSecureCookie` |
| [请求控制](#请求控制) | `WithContext`、`WithTimeout`、`WithNoTimeout`、`WithMaxRetries`、`WithRetryNonIdempotent`、`WithFollowRedirects`、`WithMaxRedirects`、`WithAllowPrivateIPs`、`WithStreamBody` |
| [包级路由](#包级路由) | `WithProxy`、`WithSystemProxy`、`WithTLSFingerprint` |
| [回调](#回调) | `WithOnRequest`、`WithOnResponse` |

部分选项可覆盖客户端配置（`Config`）中的同名默认值：

| 选项 | 覆盖的 Config 字段（默认值） |
|------|------------------------------|
| `WithUserAgent` | `Defaults.UserAgent`（`"httpc/1.0"`） |
| `WithHeader` / `WithHeaderMap` | `Defaults.Headers` 中的同名默认头 |
| `WithTimeout` | `Timeouts.Request`（180s） |
| `WithNoTimeout` | `Timeouts.Request`（解除该默认上限） |
| `WithMaxRetries` | `Retry.MaxRetries`（3） |
| `WithRetryNonIdempotent` | `Retry.RetryNonIdempotent`（false） |
| `WithFollowRedirects` | `Security.FollowRedirects`（true） |
| `WithMaxRedirects` | `Security.MaxRedirects`（10） |
| `WithAllowPrivateIPs` | `Security.AllowPrivateIPs`（false） |

:::tip
`nil` 选项被静默跳过，不会报错，便于按条件拼装选项切片。任一选项返回错误都会中止请求（统一包装为 `failed to apply request option`）。
:::

## 请求头

### WithHeader

```go
func WithHeader(key, value string) RequestOption
```

设置单个请求头。键和值经过安全验证（CRLF 注入防护）：键 ≤256 字符且仅限字母、数字与连字符 `-`（非 ASCII 与控制字符被拒绝），值 ≤8192 字节且不得含控制字符（制表符除外）。校验失败返回 `ErrInvalidHeader` 包装错误。同名默认头（`Config.Defaults.Headers`）会被覆盖。

在 `DomainClient` 上该头会被捕获进会话，并对后续请求持续生效；需要一次性头时用自定义 `RequestOptionFunc`（不会被捕获）。

```go
result, err := client.Get(url,
    httpc.WithHeader("X-Custom", "value"),
)
```

### WithHeaderMap

```go
func WithHeaderMap(headers map[string]string) RequestOption
```

批量设置请求头。按排序键序逐项执行与 `WithHeader` 相同的校验，首个非法键即报错——错误信息含该键名，且与 map 迭代顺序无关（确定性报错）。

```go
result, err := client.Get(url,
    httpc.WithHeaderMap(map[string]string{
        "Accept":        "application/json",
        "X-Request-ID":  "abc123",
    }),
)
```

### WithUserAgent

```go
func WithUserAgent(userAgent string) RequestOption
```

设置 User-Agent 头。是 `WithHeader("User-Agent", ...)` 的便捷包装，覆盖 `Config.Defaults.UserAgent` 默认值（`"httpc/1.0"`）。因为它底层就是 `WithHeader`，在 `DomainClient` 上同样会被捕获进会话，并固定后续所有请求的 UA。

## 认证

### WithBasicAuth

```go
func WithBasicAuth(username, password string) RequestOption
```

设置 HTTP Basic 认证，生成 `Authorization: Basic <base64>` 头。用户名与密码均不能为空、≤255 字符且不含控制字符；用户名还不得包含冒号 `:`。

在 `DomainClient` 上该选项**不会**被捕获进会话（凭据不持久化）；需要跨请求复用认证时改传 `WithHeader("Authorization", ...)`。

```go
result, err := client.Get(url,
    httpc.WithBasicAuth("admin", "password"),
)
```

### WithBearerToken

```go
func WithBearerToken(token string) RequestOption
```

设置 `Authorization: Bearer <token>` 头。Token 不能为空、≤2048 字符、不含空格与控制字符（遵循 RFC 6750 格式约束）。

在 `DomainClient` 上该选项**不会**被捕获进会话（凭据不持久化）；需要跨请求复用认证时改传 `WithHeader("Authorization", ...)`。

```go
result, err := client.Get(url,
    httpc.WithBearerToken("eyJhbGciOiJIUzI1NiIs..."),
)
```

### WithAuthFunc

```go
func WithAuthFunc(f func(ctx context.Context, req RequestMutator) error) RequestOption
```

安装逐次尝试（per-attempt）的动态 Authorization 钩子：`f` 在请求构建前运行（写入的头与其他头一样经过校验与序列化），并在**每次重试尝试**上再次运行，使基于时间的（HMAC 签名）或基于 nonce 的（[Digest](../client-config/digest-auth)）认证方案自然刷新。

语义与边界：

- `f` 在 `WithOnRequest` 回调**之前**运行；若 onRequest 也写 `Authorization`，后者按 SetHeader 末次写入语义胜出。
- 闭包**不会**被捕获进 Session/DomainClient 状态（仅具名头/Cookie 选项会被捕获）；需逐请求重新应用。
- 引擎只持有一个 auth 槽位：同一请求上第二个 `WithAuthFunc` 静默**替换**第一个（last one wins）——多个签名方需组合进同一个闭包。
- 跨源重定向剥除 `Authorization` 头，与静态认证选项一致；同源 307/308 保留**原始**头。Digest 方案的 uri/nonce 绑定与重放语义见 [Digest 认证](../client-config/digest-auth#配合-withauthfunc)。
- `f` 为 nil 时返回 `ErrNilAuthFunc`。

```go
package main

import (
	"context"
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

	// 每次尝试（含重试）动态计算 Authorization（如刷新时间戳签名）
	result, err := client.Get("https://api.example.com/data",
		httpc.WithAuthFunc(func(ctx context.Context, req httpc.RequestMutator) error {
			req.SetHeader("Authorization", "Bearer "+sign(req.URL()))
			return nil
		}),
	)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(result.StatusCode())
	// 输出：200
}

// sign 为占位的签名函数（真实实现按认证方案计算）
func sign(url string) string { return url }
```

与内置状态机无关的自定义认证方案（Digest、HMAC、STS 临时凭据等）都以该选项为标准出口；与无状态 Digest 辅助函数的配合见 [Digest 认证](../client-config/digest-auth)。

## 请求体

### WithJSON

```go
func WithJSON(data any) RequestOption
```

设置 JSON 请求体，自动添加 `Content-Type: application/json`。`data` 为 nil 时返回 `ErrNilBody`；等价于 `WithBody(data, BodyJSON)`。

```go
result, err := client.Post(url,
    httpc.WithJSON(map[string]any{
        "name":  "test",
        "email": "test@example.com",
    }),
)
```

### WithXML

```go
func WithXML(data any) RequestOption
```

设置 XML 请求体，自动添加 `Content-Type: application/xml`。`data` 为 nil 时返回 `ErrNilBody`；等价于 `WithBody(data, BodyXML)`。

### WithForm

```go
func WithForm(data map[string]string) RequestOption
```

设置 URL 编码表单请求体，自动添加 `Content-Type: application/x-www-form-urlencoded`。

每个字段的键（≤256 字符）与值（≤8192 字符）都经过控制字符与长度校验。编码时键按字母序输出，同一输入产生确定性的请求体，便于测试与请求签名。

仅接受 `map[string]string`；需要提交 `url.Values` 时改用 `WithBody(data, BodyForm)`（两者的校验与编码路径完全一致）。

```go
result, err := client.Post(url,
    httpc.WithForm(map[string]string{
        "username": "admin",
        "password": "secret",
    }),
)
```

### WithFormData

```go
func WithFormData(data *FormData) RequestOption
```

设置 `multipart/form-data` 请求体，支持文件和字段混合上传。`data` 为 nil 时返回 `ErrNilBody`；等价于 `WithBody(data, BodyMultipart)`。

`FormData.Streams` 字段承载流式文件部分（见 [`WithFileStream`](#withfilestream)/[`WithFileFromPath`](#withfilefrompath) 与 [StreamFileData](../types/constants#streamfiledata)）：含 Streams 的 FormData 在发送时逐部分序列化，而不是整体读入一个内存缓冲。

```go
result, err := client.Post(url,
    httpc.WithFormData(&httpc.FormData{
        Fields: map[string]string{"description": "upload"},
        Files: map[string]*httpc.FileData{
            "file": {Filename: "doc.pdf", Content: fileBytes},
        },
        // 大文件走 Streams，避免整体缓冲（见 WithFileStream / WithFileFromPath）
    }),
)
```

### WithFile

```go
func WithFile(fieldName, filename string, content []byte) RequestOption
```

便捷的单文件 multipart 上传。`fieldName` 与 `filename` 不能为空、≤256 字符，且必须是**单段名**：含 `/`、`\` 或 `..` 即报错（源码 `validation.ValidateFieldName`），此外引号、尖括号、`&` 等危险字符也被拒绝。

没有路径裁剪这一步——`filename` 原样写入 multipart 头；`"."` 同样报错。

:::warning 多次 WithFile 合并，与其他请求体选项混用则替换
多次 `WithFile` 会**合并**进同一个 multipart 请求体（源码行为，并由测试固定），可以一次上传多个文件；同一 `fieldName` 再次出现时后者覆盖前者。

与 `WithJSON`/`WithBinary` 等其他请求体选项混用时，后应用者替换整个请求体；先 `WithFormData` 后 `WithFile` 时，文件会并入该 FormData。需要「文件 + 字段」混合上传时，构建单个 `*FormData` 并使用 `WithFormData`。
:::

```go
result, err := client.Post(url,
    httpc.WithFile("upload", "report.csv", csvBytes),
)
```

### WithFileStream

```go
func WithFileStream(fieldName, filename string, src io.Reader) RequestOption
```

添加**流式**文件上传（multipart/form-data）：内容在发送时从 `src` 读取，不缓冲进内存，任意大小的上传都只占用常量内存。合并语义与 `WithFile` 一致——并入请求现有的 `*FormData`，替换此前设置的其他请求体；同一字段名不得同时出现在 `Files` 与流部分，也不得在流部分重复。

`io.Reader` 来源是**单次性**的（源码 `StreamFileData` 契约，见 [StreamFileData](../types/constants#streamfiledata)）：

- 请求以 `Transfer-Encoding: chunked` 发送（无精确 Content-Length），除非所有来源都是 Path。
- 307/308 重定向**原样返回不跟随**（请求体无法重放）。
- 对该请求启用重试会**快速失败**——reader 在第一次尝试后即耗尽，第二次尝试会静默上传空请求体。

需要精确 Content-Length、重定向重放与重试支持时，改用 [`WithFileFromPath`](#withfilefrompath)。`fieldName`/`filename` 为空或非法、`src` 为 nil、字段名与既有文件/流部分重复时返回错误。

```go
f, err := os.Open("big-video.mp4")
if err != nil {
    log.Fatal(err)
}
defer func() { _ = f.Close() }()

result, err := client.Post(url,
    httpc.WithFileStream("media", "big-video.mp4", f),
)
```

### WithFileFromPath

```go
func WithFileFromPath(fieldName, path string) RequestOption
```

添加**从磁盘流式**上传的文件：发送时打开文件（不整体载入内存），请求携带由文件大小推导的精确 Content-Length；307/308 重定向通过重新打开文件重放，重试也在每次尝试时重新打开。请求构建与发送之间文件大小发生变化时请求失败——宁可报错也不上传截断内容。

`filename` 默认取 `path` 的基本名称（`filepath.Base`），并按 `WithFile` 的同名规则校验（仅裸文件名：不得含路径分隔符、`..`）。合并语义与 [`WithFileStream`](#withfilestream) 一致。`fieldName` 为空或非法、`path` 为空、以分隔符结尾或不含可用文件名时返回错误。

```go
result, err := client.Post(url,
    httpc.WithFileFromPath("attachment", "/data/archive.tar.gz"),
)
```

### WithBinary

```go
func WithBinary(data []byte, contentType ...string) RequestOption
```

设置二进制请求体。`data` 为 nil **或零长度**均报错（`binary data cannot be empty`）。默认 Content-Type 为 `application/octet-stream`，可通过第二个参数自定义（传空字符串回退默认值）。

与 `WithBody(data, BodyBinary)` 的区别：两者都拒绝空数据；`WithBody(data, BodyBinary)` 额外接受 `string` 输入（转换为字节切片），本选项仅接受 `[]byte`。

```go
result, err := client.Post(url,
    httpc.WithBinary(imageBytes, "image/png"),
)
```

### WithBody

```go
func WithBody(data any, kind ...BodyKind) RequestOption
```

通用请求体设置，支持自动检测和显式指定类型。`kind` 省略时使用 `BodyAuto`。

**自动检测规则**（默认 `BodyAuto`）：

| 输入类型 | Content-Type |
|----------|-------------|
| `string` | text/plain; charset=utf-8 |
| `[]byte` | application/octet-stream |
| `map[string]string` | application/x-www-form-urlencoded |
| `*FormData` | multipart/form-data |
| `io.Reader` | 不设置（由调用方处理） |
| 其他类型 | application/json |

**显式指定类型**：

```go
// 自动检测（默认）
result, _ := client.Post(url, httpc.WithBody(data))

// 强制 JSON
result, _ := client.Post(url, httpc.WithBody(data, httpc.BodyJSON))

// 强制 XML
result, _ := client.Post(url, httpc.WithBody(data, httpc.BodyXML))
```

| 常量 | 含义 |
|------|------|
| `BodyAuto` | 自动检测（默认） |
| `BodyJSON` | 强制 JSON |
| `BodyXML` | 强制 XML |
| `BodyForm` | 强制表单 |
| `BodyBinary` | 强制二进制 |
| `BodyMultipart` | 强制 multipart（需要 `*FormData`） |

**显式类型的输入约束**：

| 类型 | 输入要求 |
|------|----------|
| `BodyJSON` / `BodyXML` | 任意非 nil 数据 |
| `BodyForm` | `map[string]string` 或 `url.Values`（逐字段校验） |
| `BodyBinary` | `[]byte` 或 `string`，且非空 |
| `BodyMultipart` | `*FormData` |

类型不匹配（如 `BodyMultipart` 传入非 `*FormData`，返回 `ErrInvalidBodyKind`）或 `data` 为 nil（返回 `ErrNilBody`）时报错。

| 错误 | 触发条件 |
|------|----------|
| `ErrNilBody` | `data` 为 nil |
| `ErrInvalidBodyKind` | 显式 `kind` 与数据类型不兼容 |

:::warning io.Reader 与请求体大小上限
`io.Reader` 无法预知长度，因此默认 `Security.MaxRequestBodySize = 0` 时不施加限制。

显式设置 `MaxRequestBodySize` 后，引擎在发送时用计数读取器包裹 `io.Reader`，读取超过上限即中止传输并返回 `request body exceeds limit of N bytes`。读取不可信来源时仍建议用 `io.LimitReader` 在调用方先行封顶：

```go
limited := io.LimitReader(untrustedReader, 10<<20) // 上限 10 MB
```

重试与 `io.Reader` 请求体的交互受 [`Retry.MaxRetryBodySize`](../client-config/config#retryconfig) 约束：启用重试时，引擎对 reader 请求体做一次预缓冲以便重试重放，上限取 `MaxRetryBodySize` 与 `MaxRequestBodySize` 中的较小者；超限请求在发送前以校验错误快速失败。reader 本体在第一次发送后即被消耗并关闭，重放使用的是预缓冲副本。
:::

## 查询参数

### WithQuery

```go
func WithQuery(key string, value any) RequestOption
```

设置单个查询参数。key 不能为空、≤256 字符，且不含控制字符与保留字符（`&`、`=`、`#`、`?`）；格式化后的值 ≤8192 字符。校验失败返回 `ErrInvalidQuery` 包装错误。

`value` 为 nil 时该参数被整体跳过，不会渲染成字面量 `<nil>`。支持 `string`、`bool`、整数、浮点等常用类型；其余类型走通用格式化路径（如实现了 `fmt.Stringer`）。

```go
result, err := client.Get(url,
    httpc.WithQuery("page", 1),
    httpc.WithQuery("limit", 10),
)
```

### WithQueryMap

```go
func WithQueryMap(params map[string]any) RequestOption
```

批量设置查询参数。校验规则与 `WithQuery` 一致（失败返回 `ErrInvalidQuery` 包装错误，按排序键顺序报告首个出错键）。nil 值条目被跳过；nil map 不产生任何参数。

```go
result, err := client.Get(url,
    httpc.WithQueryMap(map[string]any{
        "page":  1,
        "limit": 10,
        "sort":  "created_at",
    }),
)
```

### WithQueryValues

```go
func WithQueryValues(values url.Values) RequestOption
```

以 `url.Values` 语义设置查询参数，支持**同键多值**——`tag=a&tag=b` 这类重复键参数无法用 `WithQuery`/`WithQueryMap` 表达（后者的 map 每键只持一个值）。

校验遵循 `WithQuery`：键字符集与长度、逐元素值长度。空元素渲染为 `k=`。这里存在刻意的不对称：顶层 nil **值**不产生参数；切片（含 `[]any`）内的 nil 元素仍渲染为携带该键的一个位置（`k=`）。校验按排序键序进行、首个非法键即报错（与 map 迭代顺序无关），失败返回 `ErrInvalidQuery` 包装错误。

键合并进请求既有查询 map：先经 `WithQuery` 设置的键保留其原值，再追加本选项给出的值；反向地，之后对同一键的 `WithQuery` 会覆盖本选项设置的内容。传入的切片被复制，调用方可在请求在途时复用或修改自己的 `url.Values`。

```go
values := url.Values{}
values["tag"] = []string{"a", "b"} // 发送 tag=a&tag=b

result, err := client.Get(url, httpc.WithQueryValues(values))
```

## Cookie

### WithCookies

```go
func WithCookies(cookies []http.Cookie) RequestOption
```

添加一个或多个 Cookie，每个 Cookie 都经过安全验证：名称 ≤256 字符、值 ≤4096 字符，控制字符与 Cookie 非法字符被拒绝。设置 Domain（≤255）或 Path（≤1024）时同样校验。任一 Cookie 校验失败（如名称为空）返回 `ErrInvalidCookie` 包装错误。整批在一次遍历中预分配容量并完成验证。

同名 Cookie 按**后设者优先**（last-wins）合并：新 Cookie 替换请求中已有的同名条目，而不是追加为重复条目——无论已有条目来自更早应用的 Cookie 选项、同一切片内的重复名称，还是 DomainClient 注入的会话 Cookie（会话选项先应用，调用方选项后应用，后者胜出）。不合并会发出 `Cookie: sid=old; sid=new` 这样的重复条目，按首个匹配读取的服务端（如 `net/http` 的 `r.Cookie`）会拿到旧值。

```go
// 单个 Cookie：传单元素切片
result, err := client.Get(url,
    httpc.WithCookies([]http.Cookie{{Name: "session", Value: "abc123"}}),
)

// 多个 Cookie
cookies := []http.Cookie{
    {Name: "session_id", Value: "abc123"},
    {Name: "user_pref", Value: "dark_mode"},
    {Name: "lang", Value: "en"},
}
result, err = client.Get("https://api.example.com",
    httpc.WithCookies(cookies),
)
```

### WithCookieMap

```go
func WithCookieMap(cookies map[string]string) RequestOption
```

批量添加简单 Cookie，适用于仅含 name-value 对的场景。

```go
result, err := client.Get(url,
    httpc.WithCookieMap(map[string]string{
        "session_id": "abc123",
        "lang":       "zh",
    }),
)
```

### WithCookieString

```go
func WithCookieString(cookieString string) RequestOption
```

从原始 Cookie 头字符串添加 Cookie。空字符串为空操作；缺少 `=` 分隔符或 `=` 前名称为空时报错；解析出的每个 Cookie 再经过与 `WithCookies` 相同的校验。

```go
result, err := client.Get(url,
    httpc.WithCookieString("session=abc123; lang=zh"),
)
```

### WithSecureCookie

```go
func WithSecureCookie(securityConfig *CookieSecurityConfig) RequestOption
```

在应用时校验当时已存在的请求 Cookie 的安全属性（Secure、HttpOnly、SameSite）。

:::warning 选项顺序
`WithSecureCookie` **只校验应用时已存在的 Cookie**。必须将它放在所有 `WithCookies`/`WithCookieMap`/`WithCookieString` **之后**，否则后添加的 Cookie 不会被校验。需要不受顺序限制的会话级 Cookie 安全校验时，使用 `SessionManager.SetCookieSecurity`。
:::

```go
// 正确顺序：先添加 Cookie，再校验
result, err := client.Get(url,
    httpc.WithCookies(sessionCookies),
    httpc.WithCookieMap(otherCookies),
    httpc.WithSecureCookie(httpc.StrictCookieSecurityConfig()),
)
```

## 请求控制

### WithContext

```go
func WithContext(ctx context.Context) RequestOption
```

设置请求上下文，支持超时和取消。上下文不能为 nil；同一调用还传了 ctx 参数（如 `Request(ctx, "GET", url, ...)`）时，该选项的上下文替换参数（选项后应用，后者胜出）。上下文截止时间只**收窄**客户端默认超时（`Timeouts.Request`），二者取较短者；没有截止时间的上下文不会解除该默认值（需要 `WithNoTimeout`）；显式 `WithTimeout` 覆盖客户端默认预算，但更近的上下文截止仍然优先。

```go
ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
defer cancel()

result, err := client.Get(url, httpc.WithContext(ctx))
```

### WithTimeout

```go
func WithTimeout(timeout time.Duration) RequestOption
```

设置单次请求超时，覆盖 `Config.Timeouts.Request`（默认 180s，覆盖含重试在内的整段请求时长）。取值范围为大于 0 且不超过 30 分钟：传入 `0`、负值或超过 30 分钟均返回 `ErrInvalidTimeout`。需要无超时时改用 [`WithNoTimeout`](#withnotimeout)。

```go
result, err := client.Get(url, httpc.WithTimeout(5*time.Second))
```

### WithNoTimeout

```go
func WithNoTimeout() RequestOption
```

为单次请求解除客户端级默认整体超时（`Config.Timeouts.Request`，默认 180s），使慢调用可以运行到服务端处理完毕。该选项只解除客户端默认值，以下两项限制仍然生效：

- 同一请求上显式设置的 [`WithTimeout`](#withtimeout) 优先级更高。
- 调用方上下文（`WithContext` 或 ctx 参数）预设的截止时间始终被尊重。

拨号、TLS、响应头等分段超时不受影响。

```go
// 解除默认 180s 上限，用于大文件上传、慢报表等长调用
result, err := client.Post(uploadURL,
    httpc.WithFile("file", "backup.tar.gz", data),
    httpc.WithNoTimeout(),
)
```

### WithMaxRetries

```go
func WithMaxRetries(maxRetries int) RequestOption
```

设置单次请求最大重试次数，覆盖 `Config.Retry.MaxRetries`（默认 3）。范围：0-10，越界返回 `ErrInvalidRetry`。`0` 是显式生效的零值：本次请求**禁用**重试；只有未设置该选项时才回退客户端的 `Retry.MaxRetries`。对照重定向侧的 [`WithMaxRedirects(0)`](#withmaxredirects)，同样按显式禁用处理（Config 层的 `Security.MaxRedirects` 则把 0 视为「未设置」）。

```go
result, err := client.Get(url, httpc.WithMaxRetries(3))
```

### WithRetryNonIdempotent

```go
func WithRetryNonIdempotent(allow bool) RequestOption
```

为单次请求覆盖非幂等方法（POST、PATCH 及自定义方法）的重试许可，对客户端级 `Config.Retry.RetryNonIdempotent`（默认 false）做**双向**覆盖：

- 传 `true`：在默认禁止重试的客户端上允许重试 POST。
- 传 `false`：在默认允许重试的客户端上将本次请求固定为单次执行。

幂等方法（GET/HEAD 等）不受影响，[`WithMaxRetries`](#withmaxretries) 的次数上限照常适用。

:::warning 副作用风险
对非幂等请求启用重试后，超时或可重试 5xx 可能导致请求体被发送多次（如重复下单、重复支付）。仅对可容忍重放的端点启用，或用幂等键（Idempotency-Key）保护。
:::

```go
// 客户端默认不重试 POST；本次调用显式允许（端点已用幂等键防重放）
result, err := client.Post(orderURL,
    httpc.WithJSON(order),
    httpc.WithMaxRetries(3),
    httpc.WithRetryNonIdempotent(true),
)
```

### WithFollowRedirects

```go
func WithFollowRedirects(follow bool) RequestOption
```

控制是否跟随重定向，覆盖 `Config.Security.FollowRedirects`（默认 true）。

```go
// 禁止跟随重定向
result, err := client.Get(url, httpc.WithFollowRedirects(false))
```

### WithMaxRedirects

```go
func WithMaxRedirects(maxRedirects int) RequestOption
```

设置单次请求最大重定向次数，覆盖 `Config.Security.MaxRedirects`（默认 10）。范围：0-50，负数或超过 50 返回 `ErrInvalidMaxRedirects`。

:::warning 0 值语义：逐请求层与 Config 层不同
`0` 在本选项（逐请求 Option 层）**显式禁用重定向跟随**：首个重定向即不被跟随，请求以 `stopped after 0 redirects` 错误失败，`*Result` 为 nil（3xx 响应不交还调用方）。需要拿到 3xx 响应而不报错时，改用 [`WithFollowRedirects(false)`](#withfollowredirects)。

Config 层的 `Security.MaxRedirects` 语义相反：`0` 表示「未设置」，回退默认上限 10（见[配置](../client-config/config#securityconfig)）。
:::

计数口径与 `net/http` 一致：上限含初始请求本身，`WithMaxRedirects(n)` 最多跟随 `n-1` 次重定向（默认 10 即最多跟随 9 次）。

### WithAllowPrivateIPs

```go
func WithAllowPrivateIPs(allow bool) RequestOption
```

为单次请求覆盖客户端的 SSRF 策略（对应 `Config.Security.AllowPrivateIPs`，默认 false）。

- 传 `true`：该请求可访问 localhost 和私有/保留 IP 段（127.0.0.0/8、10.0.0.0/8、192.168.0.0/16、169.254.0.0/16 等），并可跟随到此类地址的重定向。
- 传 `false`：即使客户端配置了 `Security.AllowPrivateIPs=true`，本次请求仍强制启用 SSRF 防护。

客户端设置了 [`Security.DisablePerRequestSSRFOverride`](../client-config/config#ssrf-策略锁定-disableperrequestssrfoverride) = true 时，该选项**完全失效**（双向均被忽略），安全敏感服务以此阻止请求处理器逐请求放松 SSRF 策略。

:::warning 安全提示
该选项是 SSRF 防护的**单次请求豁免**，适用于默认安全的客户端（`AllowPrivateIPs=false`）偶尔需要访问内部服务、回环地址或本地开发服务器的场景。

仅在请求 URL 可信且**非**来自不受信任的外部输入时启用。需要整个客户端访问内部服务时，直接在 `Config` 上设置 `Security.AllowPrivateIPs=true`。
:::

```go
// 默认客户端阻止私有 IP；本次调用逐请求放行
result, err := httpc.Get("http://localhost:8080/health",
    httpc.WithAllowPrivateIPs(true),
)
```

### WithStreamBody

```go
func WithStreamBody(stream bool) RequestOption
```

启用流式模式，响应体不缓存到内存。

:::warning 重要限制
流式模式**仅在 [`Download`](./functions#download) 路径生效**。与标准请求方法（`Get`/`Post`/`Put`/`Patch`/`Delete`/`Head`/`Options`/`Request`）配合使用 `WithStreamBody(true)` 时，请求以 `ErrStreamBodyRequiresDownload` 失败。

这些方法会把响应体缓冲进 `Result`，无法把流交给调用方。

需要流式下载大文件且不缓存到内存时，使用 `Download`。
:::

## 包级路由

`WithProxy`、`WithSystemProxy`、`WithTLSFingerprint` 是三个**包级函数专属**的路由选项，把单个包级调用路由到专用客户端。

专用客户端使用独立连接池，并继承默认客户端的安全默认值（SSRF 防护、TLS 1.2+、超时、重试）。共享默认客户端与其它在途调用不受影响。每个不同的 `(proxy, 系统代理, fingerprint)` 组合缓存为各自的客户端，缓存容量由 `Config.MaxRoutedClients` 封顶（包级默认 `DefaultMaxRoutedClients` = 64，FIFO 淘汰最旧条目，详见[路由客户端缓存](../client-config/config#路由客户端缓存)），可用 `CloseRoutedClients` 一并关闭（详见[包级函数与客户端方法](./functions#closeroutedclients)）。

:::warning 仅包级函数
这三个选项只对包级函数（`Get`/`Post`/`Request`/`Download` 等）有效。在显式 `Client` 实例上使用会返回 `ErrRoutingOptionScope`（路由属于 `Config`，对单次请求无意义）；实例场景改用 `Config.Connection.ProxyURL` / `Config.Connection.EnableSystemProxy` / `Config.Security.TLSFingerprint`。
:::

### WithProxy

```go
func WithProxy(proxyURL string) RequestOption
```

把本次调用路由到显式代理（支持 `http`/`https`/`socks5`/`socks5h`），优先级高于默认客户端自身的代理配置。代理 URL 可携带凭据，httpc 不会记录这些凭据。

```go
result, err := httpc.Get("https://example.com",
    httpc.WithProxy("http://127.0.0.1:7890"),
)
```

### WithSystemProxy

```go
func WithSystemProxy() RequestOption
```

把本次调用路由到启用系统代理检测的客户端（`Connection.EnableSystemProxy`）。该客户端读取环境变量（`HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY`）与平台设置（Windows 注册表、macOS 系统配置）。

`localhost`/回环地址与 NO_PROXY 豁免主机按 `net/http` 语义绕过代理；未配置系统代理时直连。与 `WithProxy` 同时出现时，`WithProxy` 优先。

```go
result, err := httpc.Get("https://example.com", httpc.WithSystemProxy())
```

### WithTLSFingerprint

```go
func WithTLSFingerprint(preset string) RequestOption
```

把本次调用路由到浏览器 TLS 指纹客户端（等价于 `Config.Security.TLSFingerprint`）。值须为已知预设（大小写不敏感，自动去空白）：`chrome` / `firefox` 及其 OS/版本别名。

未知预设使请求以 `ErrInvalidSecurity` 失败。完整预设清单与行为说明见 [TLS 指纹指南](../../guides/tls-fingerprint)。

```go
result, err := httpc.Get("https://example.com",
    httpc.WithTLSFingerprint("chrome-windows"),
)
```

## 回调

### WithOnRequest

```go
func WithOnRequest(callback func(req RequestMutator) error) RequestOption
```

注册请求发送前的回调。可链式注册多个，按添加顺序执行。回调返回错误会中止请求；`callback` 为 nil 时返回错误。

```go
result, err := client.Get(url,
    httpc.WithOnRequest(func(req httpc.RequestMutator) error {
        log.Printf("发送 %s %s", req.Method(), req.URL())
        return nil
    }),
)
```

### WithOnResponse

```go
func WithOnResponse(callback func(resp ResponseMutator) error) RequestOption
```

注册响应接收后的回调。可链式注册多个，按添加顺序执行。任一回调返回错误会使请求以该错误失败；`callback` 为 nil 时返回错误。

```go
result, err := client.Get(url,
    httpc.WithOnResponse(func(resp httpc.ResponseMutator) error {
        log.Printf("收到响应: %d %s", resp.StatusCode(), resp.Status())
        return nil
    }),
)
```

## 自定义选项

### RequestOptionFunc

```go
type RequestOptionFunc func(RequestMutator) error
```

把函数字面量适配为 `RequestOption` 接口的公开适配器类型，与 net/http 的 Handler/HandlerFunc 拆分方式一致。`RequestOption` 的 `apply` 方法未导出，包外无法直接实现该接口，因此自定义逐请求选项统一经 `RequestOptionFunc` 表达，无需命名内部请求类型。

```go
result, err := client.Get(url,
    httpc.RequestOptionFunc(func(req httpc.RequestMutator) error {
        req.SetHeader("X-Custom", "value")
        return nil
    }),
)
```

nil 的 `RequestOptionFunc` 是 no-op，应用时直接跳过、不报错。

## 另见

- [常量与类型](../types/constants) - BodyKind 常量和类型别名
- [接口定义](../types/interfaces) - RequestMutator、ResponseMutator 接口
- [请求与响应变更器](../handler/mutators) - 回调中 RequestMutator/ResponseMutator 的完整读写契约
- [请求与响应](../../guides/request-response) - 请求选项使用指南
