---
sidebar_label: "编码输出"
title: "编码输出函数 - CyberGo JSON | Marshal 与 Encode 用法"
description: "编码与格式化参考：Marshal/Unmarshal 签名兼容 encoding/json，Encode 系列配置化编码并遵循 EscapeHTML，Compact/Indent/Prettify 重排版，EncodeWithConfig 已废弃，含流式 Encoder/Decoder。"
sidebar_position: 50
---

# 编码输出函数

json 包的编码解码函数，覆盖序列化、反序列化、格式化与配置化编码。

## 序列化函数

### Marshal

签名：`func Marshal(value any, cfg ...Config) ([]byte, error)`

将 Go 值序列化为 JSON 字节切片。签名与 `encoding/json.Marshal` 一致，现有代码换 import 即可编译，典型值的输出字节相同；差异是输出受 `Config.MaxJSONSize` 限制（默认 100MB），超限返回 `ErrSizeLimit`，标准库没有这个上限。

可选的结尾 `Config` 参数控制编码行为（缩进、数字处理等），与 `Processor.Marshal` 形成包级/实例级镜像。

```go
package main

import (
	"fmt"

	"github.com/cybergodev/json"
)

func main() {
	// 与 encoding/json 签名一致（无 cfg）
	data, err := json.Marshal(map[string]any{"name": "test"})
	if err != nil {
		panic(err)
	}
	fmt.Println(string(data))
	// 输出：{"name":"test"}

	// 带配置（可选尾参）
	pretty, err := json.Marshal(map[string]any{"name": "test"}, json.PrettyConfig())
	if err != nil {
		panic(err)
	}
	fmt.Println(string(pretty))
	// 输出：
	// {
	//   "name": "test"
	// }
}
```

::: warning Marshal 输出始终 HTML 转义
与 `encoding/json.Marshal` 一致，`Marshal` 的输出**总是**经过 HTML 转义：即使传入 `cfg.EscapeHTML = false`，该路径也会把它改为开启。需要由调用方控制转义行为时，改用 [`Encode`](#encode)。
:::

### Unmarshal

签名：`func Unmarshal(data []byte, value any, cfg ...Config) error`

将 JSON 字节切片反序列化到 Go 值。签名与 `encoding/json.Unmarshal` 一致，现有代码换 import 即可编译；无 cfg 调用会额外做默认安全校验，与标准库存在少量行为差异（见下方 tip）。

可选的结尾 `Config` 参数控制安全限制、数字保留等，与 `Processor.Unmarshal` 形成镜像。

```go
var result struct {
    Name string `json:"name"`
}
// 与 encoding/json 签名一致（无 cfg）
err := json.Unmarshal([]byte(`{"name":"test"}`), &result)

// 带配置
err = json.Unmarshal(data, &v, json.SecurityConfig())
```

::: tip 无 cfg 路径仍执行安全校验
无 cfg 调用时，`Unmarshal` 在委托 `encoding/json` 前仍按处理器的内置安全限制校验输入。与标准库的三处差异：

- 输入超过 `Config.MaxJSONSize`（默认 100MB）→ 返回 `ErrSizeLimit`
- 字符串值含危险模式（如 `__proto__`、`<script`）→ 返回安全违规错误，标准库只当普通数据接受
- 字符串值含非法 UTF-8 → 拒绝，标准库替换为 U+FFFD

可信输入上需要标准库那种宽松行为时，传入 `SkipValidation: true` 的 `Config`。
:::

### MarshalIndent

签名：`func MarshalIndent(v any, prefix, indent string, cfg ...Config) ([]byte, error)`

带缩进的序列化。签名与 `encoding/json.MarshalIndent` 一致，现有代码换 import 即可编译，典型值的输出字节相同；与 `Marshal` 一样，输出受 `Config.MaxJSONSize` 限制，超限返回 `ErrSizeLimit`。

可选的结尾 `Config` 参数附加配置；`prefix` 与 `indent` 参数会覆盖 `Config` 中的对应字段。

```go
// 与 encoding/json 签名一致（无 cfg）
data, err := json.MarshalIndent(user, "", "  ")
if err != nil {
    panic(err)
}
fmt.Println(string(data))

// 带配置
data, err = json.MarshalIndent(v, "", "  ", json.SecurityConfig())
```

## 格式化函数

### Compact

签名：`func Compact(dst *bytes.Buffer, src []byte, cfg ...Config) error`

压缩 JSON，移除多余的空白字符，结果写入 `dst`。签名对应 `encoding/json.Compact` 的 buffer 形式，现有代码换 import 即可编译；默认同样对输入做安全校验（危险模式、非法 UTF-8 会被拒绝）。

```go
var buf bytes.Buffer
err := json.Compact(&buf, []byte(`{"name": "test"}`))
if err != nil {
    panic(err)
}
fmt.Println(buf.String()) // {"name":"test"}
```

### CompactString

签名：`func CompactString(jsonStr string, cfg ...Config) (string, error)`

以字符串输入/字符串输出形式压缩 JSON，移除多余的空白字符，是 `Processor.Compact` 的包级镜像。

::: info 签名不对称：Compact 家族与 Processor 的镜像关系
包级 `Compact` 保留的是 `encoding/json.Compact` 的兼容签名（buffer 入参），因此与 Processor 方法版**名字错位**：Processor 的 `Compact(jsonStr) (string, error)` 在包级叫 `CompactString`，其 buffer 形式叫 `CompactBuffer`：

| 包级函数 | 签名形式 | 镜像的 Processor 方法 |
|----------|----------|------------------------|
| `Compact(dst *bytes.Buffer, src []byte)` | buffer 入参（encoding/json 兼容） | `CompactBuffer(dst, src)` |
| `CompactString(jsonStr string) (string, error)` | 字符串进、字符串出 | `Compact(jsonStr)` |
| `Prettify(jsonStr string) (string, error)` | 字符串进、字符串出 | `Prettify(jsonStr)` |
:::

```go
compact, err := json.CompactString(`{
    "name": "Alice",
    "age": 30
}`)
// compact == `{"name":"Alice","age":30}`

// 带配置（例如保留原始数字格式）
cfg := json.DefaultConfig()
cfg.PreserveNumbers = true
compact, err = json.CompactString(jsonStr, cfg)
```

### Indent

签名：`func Indent(dst *bytes.Buffer, src []byte, prefix, indent string, cfg ...Config) error`

格式化 JSON 并添加缩进，结果写入 `dst`。签名对应 `encoding/json.Indent`；内部先按本库的输入校验规则解码再重排版，因此危险模式与非法 UTF-8 会被拒绝。

```go
var buf bytes.Buffer
err := json.Indent(&buf, []byte(`{"name":"test"}`), "", "  ")
if err != nil {
    panic(err)
}
fmt.Println(buf.String())
// {
//   "name": "test"
// }
```

### HTMLEscape

签名：`func HTMLEscape(dst *bytes.Buffer, src []byte, cfg ...Config)`

HTML 转义 JSON 内容，将 `<`、`>`、`&` 等特殊字符（以及 U+2028、U+2029）替换为对应的 Unicode 转义序列，结果写入 `dst`。无返回值。可选的 `cfg` 参数当前被忽略：转义是纯字节级重写，不受任何配置影响。

```go
var buf bytes.Buffer
json.HTMLEscape(&buf, []byte(`{"html":"<script>alert(1)</script>"}`))
fmt.Println(buf.String())
// {"html":"\u003cscript\u003ealert(1)\u003c/script\u003e"}
```

### Prettify

签名：`func Prettify(jsonStr string, cfg ...Config) (string, error)`

用两个空格（或由 `Config.Indent` 指定）缩进格式化 JSON 字符串，只改空白：键顺序、数字字面量与已有转义原样保留。输入不是合法 JSON 时返回包裹 `ErrInvalidJSON` 的错误。

```go
pretty, err := json.Prettify(`{"name":"Alice","age":30}`)
if err != nil {
    panic(err)
}
fmt.Println(pretty)
// {
//   "name": "Alice",
//   "age": 30
// }
```

## 配置化编码函数

### Encode

签名：`func Encode(value any, cfg ...Config) (string, error)`

将 Go 值编码为 JSON 字符串。这是返回 `string` 的**规范编码入口**；`Marshal` 是返回 `[]byte`、签名与 `encoding/json` 一致的版本。可选的结尾 `Config` 参数控制本次调用的编码行为（`Pretty`、`EscapeHTML`、`SortKeys`、`FloatPrecision` 等），省略时应用默认配置。与 `Marshal` 不同，`Encode` 遵循 `cfg.EscapeHTML`。

```go
result, err := json.Encode(user)
if err != nil {
    panic(err)
}
fmt.Println(result)
```

**带配置**

```go
result, err := json.Encode(user, json.SecurityConfig())
```

### EncodePretty

签名：`func EncodePretty(value any, cfg ...Config) (string, error)`

将 Go 值编码为带缩进的 JSON 字符串。无 cfg 时强制 `Pretty=true`，缩进取处理器配置（默认两空格）。传入 cfg 时按原样使用该 cfg，不再强制 `Pretty`；需要缩进时在 cfg 中设置 `Pretty: true`（例如用 `json.PrettyConfig()`）。

```go
result, err := json.EncodePretty(user)
if err != nil {
    panic(err)
}
fmt.Println(result)
```

**带配置**

```go
result, err := json.EncodePretty(user, json.PrettyConfig())
```

### EncodeWithConfig

<Badge type="danger" text="已废弃" />

签名：`func EncodeWithConfig(value any, cfg ...Config) (string, error)`

使用指定配置将 Go 值编码为 JSON 字符串。与 `Encode` 等价，仅为兼容旧代码保留。

::: warning 已废弃
`EncodeWithConfig` 与 [`Encode`](#encode) 完全等价（两者委托同一实现），该命名早于 `Encode` 接受可选的结尾 `Config`。新代码用 `Encode(value, cfg)`；需要 `[]byte` 输出时用 [`Marshal`](#marshal)。`EncodeWithConfig` 在 v1 生命周期内保留，不会移除。
:::

```go
// 与 json.Encode(data, json.PrettyConfig()) 完全等价
result, err := json.EncodeWithConfig(data, json.PrettyConfig())
if err != nil {
    panic(err)
}
fmt.Println(result)
```

## 批量编码函数

### EncodeBatch

签名：`func EncodeBatch(pairs map[string]any, cfg ...Config) (string, error)`

将键值对编码为一个 JSON 对象字符串。等价于 `Encode(map[string]any(pairs), cfg)`；键按字典序输出。

```go
result, err := json.EncodeBatch(map[string]any{
    "name":  "Alice",
    "age":   30,
    "email": "alice@example.com",
})
if err != nil {
    panic(err)
}
fmt.Println(result) // {"age":30,"email":"alice@example.com","name":"Alice"}
```

### EncodeFields

签名：`func EncodeFields(value any, fields []string, cfg ...Config) (string, error)`

仅编码指定字段。`fields` 中**实际不存在**的键被静默忽略（只输出两边交集）；`value` 编码后不是 JSON 对象时返回 `ErrTypeMismatch`（`value is not an object, cannot filter fields`）。

```go
user := struct {
    Name     string `json:"name"`
    Email    string `json:"email"`
    Password string `json:"password"`
}{
    Name: "Alice", Email: "a@b.com", Password: "secret",
}

// 仅输出公开字段
result, err := json.EncodeFields(user, []string{"name", "email"})
if err != nil {
    panic(err)
}
fmt.Println(result) // {"name":"Alice","email":"a@b.com"}
```

### EncodeStream

签名：`func EncodeStream(values any, cfg ...Config) (string, error)`

将多个值编码为 JSON 数组流（array stream）。`values` 通常是切片或可枚举集合，输出形如 `[v1,v2,...]` 的 JSON 数组字符串。等价于 `Encode(values, cfg)`：`values` 是切片时输出 JSON 数组；传入非集合值时按 `Encode` 的语义输出该值本身。

```go
values := []map[string]any{
    {"id": 1, "name": "Alice"},
    {"id": 2, "name": "Bob"},
}

result, err := json.EncodeStream(values)
if err != nil {
    panic(err)
}
fmt.Println(result)
```

## Processor 格式化方法

`Processor` 类型提供额外的格式化方法。使用 `json.New()` 创建 Processor（返回 `(*Processor, error)`）：

```go
p, err := json.New()
if err != nil {
    panic(err)
}
defer p.Close()
```

### Processor.CompactBuffer

签名：`func (p *Processor) CompactBuffer(dst *bytes.Buffer, src []byte, cfg ...Config) error`

压缩 JSON 字节并写入 `dst` 缓冲区。包级 `Compact` 函数委托给此方法。

```go
var buf bytes.Buffer
err := p.CompactBuffer(&buf, []byte(`{"name": "Alice"}`))
// buf.String() => {"name":"Alice"}
```

### Processor.Indent

签名：`func (p *Processor) Indent(dst *bytes.Buffer, src []byte, prefix, indent string, cfg ...Config) error`

将缩进格式的 JSON 写入 `dst` 缓冲区。与 `encoding/json.Indent` 兼容。

```go
var buf bytes.Buffer
err := p.Indent(&buf, []byte(`{"name":"Alice"}`), "", "  ")
```

### Processor.HTMLEscape

签名：`func (p *Processor) HTMLEscape(dst *bytes.Buffer, src []byte, cfg ...Config)`

将 HTML 转义后的 JSON 写入 `dst` 缓冲区，无返回值。与 `encoding/json.HTMLEscape` 兼容。

```go
var buf bytes.Buffer
p.HTMLEscape(&buf, []byte(`{"html":"<script>"}`))
```

:::tip
完整的 Processor 方法文档请参阅 [Processor](../processor/)。
:::

## 流式编解码

`NewEncoder(w)` / `NewDecoder(r)` 的签名与方法集均与 `encoding/json` 一一对应（含 `SetIndent`、`SetEscapeHTML`、`UseNumber`、`Token` 等），支持从 `io.Writer`/`io.Reader` 流式编解码；解码同样受本库的输入校验约束，`Decoder.DisallowUnknownFields` 在默认解码路径下即生效：

```go
// 流式编码到 stdout
enc := json.NewEncoder(os.Stdout)
enc.SetIndent("", "  ")
_ = enc.Encode(user)

// 流式解码（逐个读取 JSON 值）
dec := json.NewDecoder(resp.Body)
for dec.More() {
    var msg Message
    if err := dec.Decode(&msg); err != nil {
        break
    }
}
```

:::tip
`Encoder`/`Decoder` 的完整方法表见 [类型定义](../types#encoder-json-编码器)。
:::

## 配置预设

以下辅助函数返回预配置的 `Config` 值，可传递给任何接受 `...Config` 的函数：

```go
// 默认配置
cfg := json.DefaultConfig()

// 美化输出配置
cfg = json.PrettyConfig()

// 安全配置
cfg = json.SecurityConfig()
```

:::tip
完整的 Config 字段文档请参阅 [配置](../config)。
:::

## 相关

- [查询获取函数](./query) - Get, GetString 等查询操作
- [修改函数](./modify) - Set, Delete 等修改操作
- [文件操作](./file-io) - LoadFromFile, SaveToFile 等文件操作
- [配置](../config) - Config 类型和选项
- [接口](../interfaces) - Processor, Encoder, Decoder 类型
