---
sidebar_label: "类型定义"
title: "类型定义 - CyberGo JSON | 核心类型一览"
description: "CyberGo JSON 类型参考：Result[T] 与 AccessResult 取值结果、CompiledPath 预编译路径、Schema/SchemaConfig 校验类型、Stats/HealthStatus 统计及 Encoder/Decoder 流式编解码。"
sidebar_position: 60
---

# 类型定义

类型定义页汇总 `json` 包导出的核心类型，覆盖取值结果、预编译路径、Schema 校验、批量操作、统计与流式编解码。

## Result[T] - 统一结果类型

`Result[T]` 是泛型结果包装类型，由调用方构造，提供类型安全的错误处理与取值。

### 结构定义

```go
type Result[T any] struct {
    Value  T     // 结果值
    Exists bool  // 值是否被找到
    Error  error // 错误（如有）
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `Result.Value` | `T` | 结果值，类型由泛型参数 `T` 决定 |
| `Result.Exists` | `bool` | 路径是否存在（是否找到值） |
| `Result.Error` | `error` | 操作错误（无错为 `nil`） |

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `Result.Ok` | `func (r Result[T]) Ok() bool` | 检查结果是否有效（无错误且已找到） |
| `Result.Unwrap` | `func (r Result[T]) Unwrap() T` | 返回值，失败时返回零值 |
| `Result.UnwrapOr` | `func (r Result[T]) UnwrapOr(defaultValue T) T` | 返回值或默认值 |

### 使用示例

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	data := `{"user": {"name": "Alice", "age": 30}}`

	// 使用 GetTyped 获取类型化值
	name := json.GetTyped[string](data, "user.name")
	fmt.Printf("姓名：%s\n", name)

	// 使用 defaultValue 参数提供默认值
	nickname := json.GetTyped[string](data, "user.nickname", "未设置")
	fmt.Printf("昵称：%s\n", nickname)

	age := json.GetTyped[int](data, "user.age", 0)
	fmt.Printf("年龄：%d\n", age)
}
```

::: tip 命名约定
- `GetTyped[T]` 取指定类型的值，直接返回 `T`，可带 `defaultValue` 参数
- `Result[T]` 是通用结果包装类型，用于需要区分「无值」与「出错」的场景
:::

---

## CompiledPath - 预编译路径

`CompiledPath` 是预编译 JSON 路径的类型别名，用于在频繁访问同一路径时省去重复解析路径字符串。

### 类型定义

```go
type CompiledPath = internal.CompiledPath
```

### 使用场景

典型场景是循环中对同一路径的批量查询：编译一次，后续调用复用。

### 编译函数

#### Processor.CompilePath

签名：`func (p *Processor) CompilePath(path string) (*CompiledPath, error)`

用 Processor 预编译 JSON 路径，返回可在后续操作中复用的 `*CompiledPath` 实例。

```go
processor, err := json.New()
if err != nil {
    panic(err)
}
defer processor.Close()

compiled, err := processor.CompilePath("user.profile.name")
if err != nil {
    panic(err)
}
// 可在后续操作中重复使用 compiled
val, err := processor.GetCompiled(jsonStr, compiled)
```

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `CompiledPath.Get` | `func (cp *CompiledPath) Get(data any) (any, error)` | 从已解析的 JSON 数据中按编译路径取值 |
| `CompiledPath.Exists` | `func (cp *CompiledPath) Exists(data any) bool` | 检查已解析数据中该路径是否存在值 |
| `CompiledPath.Len` | `func (cp *CompiledPath) Len() int` | 返回路径的段数 |
| `CompiledPath.IsEmpty` | `func (cp *CompiledPath) IsEmpty() bool` | 路径没有任何段时返回 true |
| `CompiledPath.Path` | `func (cp *CompiledPath) Path() string` | 返回编译时的原始路径字符串 |
| `CompiledPath.String` | `func (cp *CompiledPath) String() string` | 与 `Path` 等价的字符串表示 |
| `CompiledPath.Segments` | `func (cp *CompiledPath) Segments() []PathSegment` | 返回解析后的路径段（详见下文 PathSegment 一节） |
| `CompiledPath.Release` | `func (cp *CompiledPath) Release()` | 归还对象池；调用后不得再使用该实例 |

编译时还会预计算路径字符串的 64 位内容哈希，该哈希仅作内部缓存键，没有公开访问器。

路径段数与路径段列表的便捷访问用 `Len` 与 `Segments`（行为见上表）。

### 使用示例

```go
package main

import (
	"fmt"

	"github.com/cybergodev/json"
)

func main() {
	p, err := json.New()
	if err != nil {
		panic(err)
	}
	defer p.Close()

	cp, err := p.CompilePath("user.name")
	if err != nil {
		panic(err)
	}
	defer cp.Release()

	// GetCompiled 接收原始 JSON 字符串，无需先解析成 Go 值
	val, err := p.GetCompiled(`{"user": {"name": "CyberGo"}}`, cp)
	if err != nil {
		panic(err)
	}
	fmt.Println(val) // 输出：CyberGo
}
```

::: tip GetCompiled 与 PreParse 的取舍
`GetCompiled` 每次调用都会完整解析输入字符串，适合一次性查询；对同一文档做多次查询时，请改用 `PreParse` 获得 `ParsedJSON` 后调用 `GetFromParsed`，或先 `Parse` 再用 `cp.Get(data)`，避免重复解析。
:::

---

## PathSegment - 路径段

`PathSegment` 表示解析后的单个路径段，既是 [`PathParser`](./interfaces#pathparser) 接口 `ParsePath` 方法的返回元素，也可经 `CompiledPath.Segments` 取得。

### 类型定义

```go
type PathSegment = internal.PathSegment
```

::: warning 内部实现别名
与 `CompiledPath` 一样，`PathSegment` 是 `internal.PathSegment` 的类型别名：字段类型 PathSegmentType、PathSegmentFlags 及段类型常量（PropertySegment 等）未从根包导出。判断段类型请使用 `TypeString` 方法（返回 `property`/`array`/`slice`/`wildcard` 等类型名），不要直接比较 `Type` 字段与内部常量。
:::

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `PathSegment.Type` | PathSegmentType | 段类型枚举（属性/数组索引/切片/通配符等；判断请用 `TypeString`） |
| `PathSegment.Key` | `string` | 属性段与提取段使用的键名 |
| `PathSegment.Index` | `int` | 数组索引段的下标；切片段的起始值（是否设置见 `HasStart`） |
| `PathSegment.End` | `int` | 切片段的结束值（是否设置见 `HasEnd`） |
| `PathSegment.Step` | `int` | 切片段的步长（是否设置见 `HasStep`） |
| `PathSegment.Flags` | PathSegmentFlags | 位标志，记录负索引、通配符、扁平提取及起始/结束/步长是否设置 |

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `PathSegment.TypeString` | `func (ps PathSegment) TypeString() string` | 段类型名称：`property` / `array` / `slice` / `wildcard` / `recursive` / `filter` / `extract` / `append` |
| `PathSegment.String` | `func (ps PathSegment) String() string` | 段的路径表示（如 `name`、`[0]`、`[1:5:2]`、`[*]`、`{key}`） |
| `PathSegment.IsFlatExtract` | `func (ps *PathSegment) IsFlatExtract() bool` | 扁平提取段（`{flat:key}`）返回 true |
| `PathSegment.HasStart` | `func (ps *PathSegment) HasStart() bool` | 切片段是否显式设置了起始值 |
| `PathSegment.HasEnd` | `func (ps *PathSegment) HasEnd() bool` | 切片段是否显式设置了结束值 |
| `PathSegment.HasStep` | `func (ps *PathSegment) HasStep() bool` | 切片段是否显式设置了步长 |

::: tip 字段与标志位
切片段的 `Index`/`End`/`Step` 是直接字段（零值不代表「未设置」），配合 `HasStart`/`HasEnd`/`HasStep` 判断对应值是否被显式设置。扁平提取段用 `IsFlatExtract` 识别；数组索引段的负下标（`[-1]` 表示末元素）直接反映在 `Index` 字段上；通配符段可用 `TypeString() == "wildcard"` 识别。
:::

### 使用示例

```go
package main

import (
	"fmt"

	"github.com/cybergodev/json"
)

func main() {
	p, err := json.New()
	if err != nil {
		panic(err)
	}
	defer p.Close()

	cp, err := p.CompilePath(`items[1:5:2].name`)
	if err != nil {
		panic(err)
	}
	defer cp.Release()

	// Segments 返回解析后的路径段
	for _, seg := range cp.Segments() {
		fmt.Printf("段 %s（%s）\n", seg.String(), seg.TypeString())
	}

	// 切片段：HasStart/HasEnd/HasStep 检查 Index/End/Step 是否被显式设置
	sliceSeg := cp.Segments()[1]
	fmt.Printf("start=%d end=%d step=%d\n", sliceSeg.Index, sliceSeg.End, sliceSeg.Step)
	if sliceSeg.HasStart() {
		fmt.Println("起始值已设置")
	}
	// 输出：
	// 段 items（property）
	// 段 [1:5:2]（slice）
	// 段 name（property）
	// start=1 end=5 step=2
	// 起始值已设置
}
```

---

## AccessResult - 属性访问结果

`AccessResult` 是安全属性访问结果，提供链式类型转换。

### 结构定义

```go
type AccessResult struct {
    Value  any    // 结果值
    Exists bool   // 路径是否存在
    Type   string // 运行时类型信息（用于调试）
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `AccessResult.Value` | `any` | 结果值 |
| `AccessResult.Exists` | `bool` | 路径是否存在 |
| `AccessResult.Type` | `string` | 运行时类型信息（用于调试） |

值为 JSON `null` 时 `Exists` 为 `true`、`Type` 为 `"null"`、`Value` 为 `nil`——「存在但为空」与「不存在」靠 `Exists` 区分。

### 创建方法

#### Processor.SafeGet

签名：`func (p *Processor) SafeGet(jsonStr, path string, cfg ...Config) AccessResult`

安全获取属性，返回 `AccessResult` 用于链式类型转换。

也可以使用包级函数 `SafeGet`：

签名：`func SafeGet(jsonStr, path string, cfg ...Config) AccessResult`

```go
processor, err := json.New()
if err != nil {
    panic(err)
}
defer processor.Close()

result := processor.SafeGet(data, "user.age")

if !result.Exists {
    fmt.Println("路径不存在")
    return
}

// 检查类型
fmt.Printf("类型：%v\n", result.Type)
```

### 链式类型转换方法

| 方法 | 返回类型 | 说明 |
|------|----------|------|
| `AccessResult.Unwrap` | `any` | 返回值，不存在时返回 nil |
| `AccessResult.UnwrapOr` | `any` | 返回值或默认值 |
| `AccessResult.AsString` | `(string, error)` | 转换为字符串（严格类型检查） |
| `AccessResult.AsStringConverted` | `(string, error)` | 格式化转换为字符串 |
| `AccessResult.AsInt` | `(int, error)` | 转换为整数（bool 不转换） |
| `AccessResult.AsFloat64` | `(float64, error)` | 转换为 float64（bool 不转换） |
| `AccessResult.AsBool` | `(bool, error)` | 转换为布尔值 |
| `AccessResult.Ok` | `bool` | 检查路径是否存在 |

`AsString()`、`AsInt()`、`AsFloat64()`、`AsBool()` 转换失败时都返回包装 `ErrTypeMismatch` 的错误（`errors.Is` 命中）。路径不存在时各转换方法都返回 `ErrPathNotFound`。

::: warning 注意
`AsInt64()`, `AsArray()`, `AsObject()` 方法已移除，请使用 `GetTyped[T]` 获取对应类型。
:::

```go
// 对不同路径分别 SafeGet，再按目标类型转换
name, _ := processor.SafeGet(data, "user.name").AsString()
age, _ := processor.SafeGet(data, "user.age").AsInt()
price, _ := processor.SafeGet(data, "item.price").AsFloat64()
active, _ := processor.SafeGet(data, "user.active").AsBool()

// 需要数组或对象类型时使用 GetTyped
arr := json.GetTyped[[]any](data, "items")
obj := json.GetTyped[map[string]any](data, "user.profile")
```

### 使用示例

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	processor, err := json.New()
	if err != nil {
		panic(err)
	}
	defer processor.Close()

	data := `{"user": {"name": "Alice", "age": 30, "active": true}}`

	// 安全获取并转换
	result := processor.SafeGet(data, "user.age")

	// 直接使用 AccessResult 方法
	age, err := result.AsInt()
	if err != nil {
		panic(err)
	}
	fmt.Printf("年龄：%d\n", age)

	// 获取不存在的路径
	missing := processor.SafeGet(data, "user.nickname")
	if !missing.Exists {
		fmt.Println("昵称不存在")
	}
}
```

---

## Schema - JSON Schema 类型

`Schema` 用于定义 JSON 数据的结构验证规则，支持 JSON Schema Draft 7 的子集。

### 结构定义

```go
type Schema struct {
    Type                 string            `json:"type,omitempty"`
    Properties           map[string]*Schema `json:"properties,omitempty"`
    Items                *Schema           `json:"items,omitempty"`
    Required             []string          `json:"required,omitempty"`
    MinLength            int               `json:"minLength,omitempty"`
    MaxLength            int               `json:"maxLength,omitempty"`
    Minimum              float64           `json:"minimum,omitempty"`
    Maximum              float64           `json:"maximum,omitempty"`
    Pattern              string            `json:"pattern,omitempty"`
    Format               string            `json:"format,omitempty"`
    AdditionalProperties bool              `json:"additionalProperties,omitempty"`
    MinItems             int               `json:"minItems,omitempty"`
    MaxItems             int               `json:"maxItems,omitempty"`
    UniqueItems          bool              `json:"uniqueItems,omitempty"`
    Enum                 []any             `json:"enum,omitempty"`
    Const                any               `json:"const,omitempty"`
    MultipleOf           float64           `json:"multipleOf,omitempty"`
    ExclusiveMinimum     bool              `json:"exclusiveMinimum,omitempty"`
    ExclusiveMaximum     bool              `json:"exclusiveMaximum,omitempty"`
    Title                string            `json:"title,omitempty"`
    Description          string            `json:"description,omitempty"`
    Default              any               `json:"default,omitempty"`
    Examples             []any             `json:"examples,omitempty"`
}
```

### 创建 Schema

#### 直接构造

```go
schema := &json.Schema{
    Type:     "object",
    Required: []string{"name", "email"},
    Properties: map[string]*json.Schema{
        "name":  {Type: "string"},
        "email": {Type: "string", Format: "email"},
        "age":   {Type: "number"},
    },
}
```

::: warning 两条硬性限制
- `Type` 支持 `object`/`array`/`string`/`number`/`integer`/`boolean`/`null` 七种取值。`integer` 按 JSON Schema 语义接受数学上为整数的值：`1`、`1.0` 通过，`1.5` 报 `expected type integer`。详见 [Schema 校验](./schema#schema-约束字段总览)。
- `MinLength`/`MaxLength`/`Minimum`/`Maximum`/`MinItems`/`MaxItems`/`ExclusiveMinimum`/`ExclusiveMaximum` 用结构体字面量赋值**不会生效**，必须经 `NewSchema`（弃用别名 `NewSchemaWithConfig`）的指针字段启用。详见 [Schema 校验](./schema#schema-的创建方式)。
:::

#### 使用 NewSchema

签名：`func NewSchema(cfg SchemaConfig) *Schema`——创建已配置 Schema 的**规范构造函数**，长度/区间类指针约束经此启用。

```go
cfg := json.DefaultSchemaConfig()
cfg.Type = "object"
cfg.Required = []string{"name", "email"}
schema := json.NewSchema(cfg)
```

旧名 `NewSchemaWithConfig(cfg)` 与 `NewSchema` 完全等价，**已废弃**（v1 生命周期内保留）；新代码请使用 `NewSchema(cfg)`，详见 [Schema 校验](./schema#newschemawithconfig)。

#### 使用 DefaultSchema

签名：`func DefaultSchema() *Schema`

返回包含默认配置的空 Schema 实例。

```go
schema := json.DefaultSchema()
schema.Type = "object"
schema.Required = []string{"id"}
```

### SchemaConfig 结构

```go
type SchemaConfig struct {
    Type                 string
    Properties           map[string]*Schema
    Items                *Schema
    Required             []string
    MinLength            *int
    MaxLength            *int
    Minimum              *float64
    Maximum              *float64
    Pattern              string
    Format               string
    AdditionalProperties *bool
    MinItems             *int
    MaxItems             *int
    UniqueItems          bool
    Enum                 []any
    Const                any
    MultipleOf           *float64
    ExclusiveMinimum     *bool
    ExclusiveMaximum     *bool
    Title                string
    Description          string
    Default              any
    Examples             []any
}
```

| 字段类别 | 字段 | 类型 | 说明 |
|----------|------|------|------|
| 直接字段 | `Type`/`Pattern`/`Format`/`UniqueItems`/`Enum`/`Const`/`Title`/`Description`/`Default`/`Examples` | 值类型 | 直接赋值即生效 |
| 结构字段 | `Properties`/`Items`/`Required` | 值类型 | 子 Schema、必填属性 |
| 指针字段 | `MinLength`/`MaxLength`/`Minimum`/`Maximum`/`MinItems`/`MaxItems`/`MultipleOf`/`ExclusiveMinimum`/`ExclusiveMaximum` | `*int`/`*float64`/`*bool` | **非 nil 才启用对应约束**（传指针是为了区分「未设置」与「零值」） |
| 指针字段 | `AdditionalProperties` | `*bool` | 非 nil 生效；nil 时默认 `true` |

#### DefaultSchemaConfig

签名：`func DefaultSchemaConfig() SchemaConfig`

返回带默认值的 SchemaConfig（`AdditionalProperties` 指向 `true`，其余为零值）。

```go
cfg := json.DefaultSchemaConfig()
cfg.Type = "object"
cfg.Required = []string{"name", "email"}
schema := json.NewSchema(cfg)
```

### 使用示例

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	// 长度/区间约束经 NewSchema 的指针字段启用
	minLen, maxLen := 1, 100
	minAge, maxAge := 0.0, 150.0

	nameCfg := json.DefaultSchemaConfig()
	nameCfg.Type = "string"
	nameCfg.MinLength = &minLen
	nameCfg.MaxLength = &maxLen

	ageCfg := json.DefaultSchemaConfig()
	ageCfg.Type = "number" // "number" 接受一切数字；仅限整数可用 "integer"
	ageCfg.Minimum = &minAge
	ageCfg.Maximum = &maxAge

	schema := &json.Schema{
		Type:     "object",
		Required: []string{"name", "email"},
		Properties: map[string]*json.Schema{
			"name":  json.NewSchema(nameCfg),
			"email": {Type: "string", Format: "email"},
			"age":   json.NewSchema(ageCfg),
		},
	}

	// 验证 JSON
	data := `{"name": "Alice", "email": "alice@example.com", "age": 30}`
	validationErrs, err := json.ValidateSchema(data, schema)
	if err != nil {
		panic(err)
	}

	if len(validationErrs) > 0 {
		for _, e := range validationErrs {
			fmt.Printf("验证错误 [%s]: %s\n", e.Path, e.Message)
		}
	} else {
		fmt.Println("验证通过")
	}
	// 输出：验证通过
}
```

---

## ValidationError

Schema 验证错误类型。

### 结构定义

```go
type ValidationError struct {
    Path    string `json:"path"`    // 错误发生的路径
    Message string `json:"message"` // 错误消息
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `ValidationError.Path` | `string` | 验证错误发生的 JSON 路径 |
| `ValidationError.Message` | `string` | 验证失败的描述消息 |

### 方法

#### Error

签名：`func (ve *ValidationError) Error() string`

`ValidationError.Error` 实现 error 接口。

```go
for _, e := range errors {
    fmt.Println(e.Error())
}
```

---

## BatchOperation

批量操作定义，`ProcessBatch` 的输入单元。

### 结构定义

```go
type BatchOperation struct {
    Type    string `json:"type"`     // 操作类型："get", "set", "delete", "validate"
    JSONStr string `json:"json_str"` // JSON 数据字符串
    Path    string `json:"path"`     // 目标路径
    Value   any    `json:"value"`    // Set 操作的值
    ID      string `json:"id"`       // 操作标识
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `Type` | `string` | 操作类型，仅支持 `"get"`、`"set"`、`"delete"`、`"validate"`；其他值在对应 `BatchResult.Error` 中报 `unknown operation type` |
| `JSONStr` | `string` | 该操作作用的目标 JSON 字符串（每个操作独立携带） |
| `Path` | `string` | 目标路径 |
| `Value` | `any` | 仅 `"set"` 操作使用，要写入的值 |
| `ID` | `string` | 操作标识，原样回填到 `BatchResult.ID`，用于结果对账 |

::: tip 批量上限
`ProcessBatch` 的操作数超过 `Config.MaxBatchSize`（默认 2000）时整体返回 `ErrSizeLimit` 错误；`"validate"` 操作的 `BatchResult.Result` 为 `map[string]any{"valid": bool}`。
:::

---

## BatchResult

批量操作结果。

### 结构定义

```go
type BatchResult struct {
    ID     string `json:"id"`     // 操作标识（对应 BatchOperation.ID）
    Result any    `json:"result"` // 操作结果
    Error  error  `json:"error"`  // 错误（如有）
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `ID` | `string` | 对应 `BatchOperation.ID`，与输入顺序一一对应 |
| `Result` | `any` | 操作结果；`"get"` 为取到的值，`"set"`/`"delete"` 为修改后的 JSON 字符串，`"validate"` 为 `map[string]any{"valid": bool}` |
| `Error` | `error` | 该单条操作的错误；各操作逐项独立执行，单条失败不中断整批 |

---

## WarmupResult

缓存预热结果，由 `WarmupCache` 返回。

### 结构定义

```go
type WarmupResult struct {
    TotalPaths  int      `json:"total_paths"`            // 总路径数
    Successful  int      `json:"successful"`             // 成功预热数
    Failed      int      `json:"failed"`                 // 失败数
    SuccessRate float64  `json:"success_rate"`           // 成功率
    FailedPaths []string `json:"failed_paths,omitempty"` // 失败路径列表
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `TotalPaths` | `int` | 提交预热的路径总数 |
| `Successful` | `int` | 成功写入缓存的路径数 |
| `Failed` | `int` | 预热失败的路径数 |
| `SuccessRate` | `float64` | 成功率，**百分比 0–100**（非 0–1） |
| `FailedPaths` | `[]string` | 失败路径清单（全部成功时为 nil） |

::: warning 全部失败时返回 error
`WarmupCache` 在**所有路径都失败**时除返回 `WarmupResult` 外还会返回非 nil 的 error（含最后一条错误）；缓存被禁用（`EnableCache: false`）时直接返回错误。
:::

---

## ParsedJSON

预解析的 JSON 文档，可复用于多次查询操作。

### 结构定义

`ParsedJSON` 的内部字段不导出，只能经 `Data` 与 `Release` 两个方法访问。

```go
type ParsedJSON struct {
    // 内部字段（不导出）
    // 使用 Data() 方法获取已解析数据
}
```

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `ParsedJSON.Data` | `func (p *ParsedJSON) Data() any` | 返回底层已解析的数据；`Release` 之后返回 nil |
| `ParsedJSON.Release` | `func (p *ParsedJSON) Release()` | 将内部数据置 nil，即使 `ParsedJSON` 本身仍被引用，解析树也可被垃圾回收 |

```go
processor, err := json.New()
if err != nil {
    panic(err)
}
defer processor.Close()

// 预解析 JSON
parsed, err := processor.PreParse(`{"user": {"name": "Alice", "age": 30}}`)
if err != nil {
    panic(err)
}

// 多次查询预解析结果
name, _ := processor.GetFromParsed(parsed, "user.name")
age, _ := processor.GetFromParsed(parsed, "user.age")
```

### 使用场景

| 场景 | 说明 |
|------|------|
| 高频查询 | 同一 JSON 多次查询时只解析一次，避免重复解析开销 |
| 批量路径获取 | 使用 `GetMultiple` 批量获取多个路径 |

---

## Stats

处理器统计信息，取自包级 `GetStats()` 或 `Processor.GetStats()`。

### 结构定义

```go
type Stats struct {
    CacheSize        int64         `json:"cache_size"`        // 当前缓存大小
    CacheMemory      int64         `json:"cache_memory"`      // 缓存内存占用（字节）
    MaxCacheSize     int           `json:"max_cache_size"`    // 最大缓存大小
    HitCount         int64         `json:"hit_count"`         // 缓存命中数
    MissCount        int64         `json:"miss_count"`        // 缓存未命中数
    HitRatio         float64       `json:"hit_ratio"`         // 缓存命中率
    CacheTTL         time.Duration `json:"cache_ttl"`         // 缓存过期时间
    CacheEnabled     bool          `json:"cache_enabled"`     // 缓存是否启用
    IsClosed         bool          `json:"is_closed"`         // 处理器是否已关闭
    MemoryEfficiency float64       `json:"memory_efficiency"` // 内存效率
    OperationCount   int64         `json:"operation_count"`   // 操作总数
    ErrorCount       int64         `json:"error_count"`       // 错误总数
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `CacheSize` | `int64` | 当前缓存条目数 |
| `CacheMemory` | `int64` | 缓存占用内存估算（字节） |
| `MaxCacheSize` | `int` | 配置的缓存条目上限（`Config.MaxCacheSize`） |
| `HitCount` | `int64` | 缓存命中次数 |
| `MissCount` | `int64` | 缓存未命中次数 |
| `HitRatio` | `float64` | 命中率（0–1） |
| `CacheTTL` | `time.Duration` | 当前缓存条目 TTL |
| `CacheEnabled` | `bool` | 缓存是否启用 |
| `IsClosed` | `bool` | 处理器是否已 `Close` |
| `MemoryEfficiency` | `float64` | 内存效率指标（缓存命中次数 / 每 MB 缓存内存，可大于 1） |
| `OperationCount` | `int64` | 处理器累计操作数 |
| `ErrorCount` | `int64` | 处理器累计错误数 |

---

## Config 安全字段总览

安全限制不设独立的汇总类型，直接以 [`Config`](./config#config-结构体) 的字段形式提供：

| Config 字段 | 类型 | 默认值 | 说明 |
|------------|------|--------|------|
| `MaxJSONSize` | `int64` | 100MB（`DefaultMaxJSONSize`） | 输入 JSON 大小上限，超出返回 `ErrSizeLimit` |
| `MaxPathDepth` | `int` | 50（`DefaultMaxPathDepth`） | 已废弃死字段，当前不改变行为（仅参与配置缓存键与 `Validate` 钳制），v2 将移除。段数上限固定为内部 100 段，超出时错误消息为 `path too deep`；路径字符串上限 5000 字节，校验开启时超出返回 `ErrInvalidPath` |
| `MaxBatchSize` | `int` | 2000（`DefaultMaxBatchSize`） | 批处理操作的单批数量上限，超出返回 `ErrSizeLimit` |
| `MaxNestingDepthSecurity` | `int` | 200（`DefaultMaxNestingDepth`） | 输入嵌套深度上限（安全扫描用），超出返回 `ErrDepthLimit`；勿与编码/解码嵌套深度 `Config.MaxDepth`（默认 100）混淆 |
| `MaxSecurityValidationSize` | `int64` | 10MB（`DefaultMaxSecuritySize`） | 已废弃死字段，当前不改变行为（仅参与配置缓存键与 `Validate` 钳制），v2 将移除；安全扫描不按其值切换策略 |
| `MaxObjectKeys` | `int` | 100000（`DefaultMaxObjectKeys`） | 对象最大键数，超出返回 `ErrSizeLimit` |
| `MaxArrayElements` | `int` | 100000（`DefaultMaxArrayElements`） | 数组最大元素数，超出返回 `ErrSizeLimit` |
| `FullSecurityScan` | `bool` | `false`（按输入大小选择扫描方式） | `false`：小于 4KB 全量扫描，4KB 及以上用 32KB 滚动窗口覆盖全部字节，并对首/中/尾各 4KB 做可疑字符密度检测；`true`：所有输入单次全量扫描 |

`Config.Validate` 会自动修正无效值：验收上限字段（`MaxNestingDepthSecurity`、`MaxObjectKeys` 等）把 ≤0 视为未设置、回退到默认值，超出上限时下钳至上限（如 `MaxNestingDepthSecurity` >200 时钳至 200）；缓冲/计数类字段把 ≤0 修正为下限。可用 `ValidateWithWarnings` 查看调整明细；各字段完整语义见 [Config](./config#config-结构体)。

---

## HealthStatus

健康状态信息，取自包级 `GetHealthStatus()` 或 `Processor.GetHealthStatus()`。

### 结构定义

```go
type HealthStatus struct {
    Timestamp time.Time              `json:"timestamp"` // 检查时间戳
    Healthy   bool                   `json:"healthy"`   // 是否健康
    Checks    map[string]CheckResult `json:"checks"`    // 各检查项结果
}
```

### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `Timestamp` | `time.Time` | 本次健康检查的时间戳 |
| `Healthy` | `bool` | 总体健康结论（全部检查项通过为 true） |
| `Checks` | `map[string]CheckResult` | 各检查项结果，键为检查项名称 |

### CheckResult 结构

单项健康检查结果。

```go
type CheckResult struct {
    Healthy bool   `json:"healthy"` // 该检查项是否健康
    Message string `json:"message"` // 检查消息
}
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `Healthy` | `bool` | 该检查项是否通过 |
| `Message` | `string` | 通过/失败的描述消息 |

---

## IterableValue

迭代值封装。

### 方法概览

**基础访问**

| 方法 | 说明 |
|------|------|
| `Get(path)` | 按路径获取值 |
| `GetString(path)` | 获取字符串 |
| `GetInt(path)` | 获取整数 |
| `GetFloat64(path)` | 获取浮点数 |
| `GetBool(path)` | 获取布尔值 |
| `GetArray(path)` | 获取数组 |
| `GetObject(path)` | 获取对象 |

**带默认值获取**

| 方法 | 说明 |
|------|------|
| `GetWithDefault(path, defaultValue)` | 获取值，不存在时返回默认值 |
| `GetStringWithDefault(path, defaultValue)` | 获取字符串，不存在时返回默认值 |
| `GetIntWithDefault(path, defaultValue)` | 获取整数，不存在时返回默认值 |
| `GetFloat64WithDefault(path, defaultValue)` | 获取浮点数，不存在时返回默认值 |
| `GetBoolWithDefault(path, defaultValue)` | 获取布尔值，不存在时返回默认值 |

**检查与遍历**

| 方法 | 说明 |
|------|------|
| `Exists(path)` | 检查字段是否存在 |
| `IsNull(path)` | 检查指定路径是否为 null |
| `IsNullData()` | 检查底层值是否为 null |
| `IsEmpty(path)` | 检查指定路径是否为空 |
| `IsEmptyData()` | 检查底层值是否为空 |
| `GetData()` | 获取底层原始数据 |
| `Break()` | 返回中断信号；回调返回该信号即可停止迭代 |
| `ForeachNested(path, fn)` | 遍历嵌套结构 |
| `Release()` | 释放资源 |

详见 [迭代器](./iterator) 文档。

---

## 编码错误类型

json 包导出以下编码/解码过程中的错误类型，用于精细化的错误处理。

### SyntaxError - 语法错误

JSON 语法解析错误，表示输入数据不是合法的 JSON 格式。

#### 结构定义

```go
type SyntaxError struct {
    Offset int64 // 错误发生的位置（字节偏移量）
    // 包含其他未导出字段
}
```

#### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `SyntaxError.Offset` | `int64` | 输入位置：读入 Offset 字节后发生错误 |

#### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `SyntaxError.Error` | `func (e *SyntaxError) Error() string` | 返回错误描述，包含偏移位置 |

```go
data := `{invalid json}`
_, err := json.ParseAny(data)
if syntaxErr, ok := err.(*json.SyntaxError); ok {
    fmt.Printf("语法错误，偏移量：%d\n", syntaxErr.Offset)
}
```

---

### UnmarshalTypeError - 反序列化类型错误

当 JSON 值无法转换为目标 Go 类型时返回此错误。

#### 结构定义

```go
type UnmarshalTypeError struct {
    Value  string       // JSON 值的描述（如 "string", "number"）
    Type   reflect.Type // 目标 Go 类型
    Offset int64        // 错误发生的位置（字节偏移量）
    Struct string       // 包含该字段的结构体名称（如有）
    Field  string       // 字段名（如有）
    Err    error        // 内部错误（如有）
}
```

#### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `UnmarshalTypeError.Value` | `string` | JSON 值的描述（如 `"bool"`、`"array"`、`"number -5"`） |
| `UnmarshalTypeError.Type` | `reflect.Type` | JSON 值无法赋值到的目标 Go 类型 |
| `UnmarshalTypeError.Offset` | `int64` | 输入位置：读入 Offset 字节后发生错误 |
| `UnmarshalTypeError.Struct` | `string` | 包含出错字段的根结构体名 |
| `UnmarshalTypeError.Field` | `string` | 从根节点到出错值的完整字段路径 |
| `UnmarshalTypeError.Err` | `error` | 底层原因（可为 nil） |

#### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `UnmarshalTypeError.Error` | `func (e *UnmarshalTypeError) Error() string` | 返回类型不匹配的错误描述 |
| `UnmarshalTypeError.Unwrap` | `func (e *UnmarshalTypeError) Unwrap() error` | 返回内部错误 |

```go
type User struct {
    Age int `json:"age"`
}
var user User
err := json.Unmarshal([]byte(`{"age": "not_a_number"}`), &user)
if typeErr, ok := err.(*json.UnmarshalTypeError); ok {
    fmt.Printf("类型错误：JSON 值 %s 无法转换为 %v\n", typeErr.Value, typeErr.Type)
}
```

---

### UnsupportedTypeError - 不支持的类型错误

当尝试编码 Go 中不支持的类型时返回此错误。

#### 结构定义

```go
type UnsupportedTypeError struct {
    Type reflect.Type // 不支持的 Go 类型
}
```

#### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `UnsupportedTypeError.Type` | `reflect.Type` | 不支持的 Go 类型 |

#### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `UnsupportedTypeError.Error` | `func (e *UnsupportedTypeError) Error() string` | 返回不支持的类型描述 |

```go
type Chan chan int
data := Chan(make(chan int))
_, err := json.Marshal(data)
if unsupportedErr, ok := err.(*json.UnsupportedTypeError); ok {
    fmt.Printf("不支持的类型：%v\n", unsupportedErr.Type)
}
```

---

### UnsupportedValueError - 不支持的值错误

当尝试编码不支持的值时返回此错误（如 NaN、Infinity）。

#### 结构定义

```go
type UnsupportedValueError struct {
    Value reflect.Value // 不支持的值
    Str   string        // 错误描述
}
```

#### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `UnsupportedValueError.Value` | `reflect.Value` | 不支持的 Go 值 |
| `UnsupportedValueError.Str` | `string` | 不支持值的可打印形式 |

#### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `UnsupportedValueError.Error` | `func (e *UnsupportedValueError) Error() string` | 返回不支持的值描述 |

```go
val := math.NaN()
_, err := json.Marshal(val)
if valErr, ok := err.(*json.UnsupportedValueError); ok {
    fmt.Printf("不支持的值：%s\n", valErr.Str)
}
```

---

### InvalidUnmarshalError - 无效的反序列化目标错误

当 `Unmarshal` 的目标参数不是指针或 nil 时返回此错误。

#### 结构定义

```go
type InvalidUnmarshalError struct {
    Type reflect.Type // 目标参数的类型
}
```

#### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `InvalidUnmarshalError.Type` | `reflect.Type` | 无效参数的类型（参数本身为 nil 时为 nil） |

#### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `InvalidUnmarshalError.Error` | `func (e *InvalidUnmarshalError) Error() string` | 返回无效目标的错误描述 |

```go
var target string // 应传指针
err := json.Unmarshal([]byte(`"hello"`), target) // 错误：未传指针
if invalidErr, ok := err.(*json.InvalidUnmarshalError); ok {
    fmt.Printf("无效的反序列化目标：%v\n", invalidErr.Type)
}
```

---

### MarshalerError - 编码器错误

当类型的 `MarshalJSON` 或 `MarshalText` 方法返回错误时包装此错误。

#### 结构定义

```go
type MarshalerError struct {
    Type reflect.Type // 实现 MarshalJSON 或 MarshalText 的类型
    Err  error        // MarshalJSON 或 MarshalText 返回的错误
    // 包含其他未导出字段
}
```

#### 字段说明

| 字段 | 类型 | 说明 |
|------|------|------|
| `MarshalerError.Type` | `reflect.Type` | `MarshalJSON` 或 `MarshalText` 失败的 Go 类型 |
| `MarshalerError.Err` | `error` | 编码方法返回的错误 |

#### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `MarshalerError.Error` | `func (e *MarshalerError) Error() string` | 返回编码器错误描述 |
| `MarshalerError.Unwrap` | `func (e *MarshalerError) Unwrap() error` | 返回编码方法返回的内部错误 |

```go
type BadMarshaler struct{}

func (BadMarshaler) MarshalJSON() ([]byte, error) {
    return nil, errors.New("marshal failed")
}

_, err := json.Marshal(BadMarshaler{})
if marshalErr, ok := err.(*json.MarshalerError); ok {
    fmt.Printf("编码器错误 (类型：%v): %v\n", marshalErr.Type, marshalErr.Err)
}
```

---

## Encoder - JSON 编码器

`Encoder` 将 JSON 值写入输出流。方法签名与 `encoding/json.Encoder` 一致，另接受可选 `Config` 参数。

### 创建

签名：`func NewEncoder(w io.Writer, cfg ...Config) *Encoder`

创建写入 `w` 的编码器，可用 `Config` 自定义编码行为。

```go
file, _ := os.Create("output.json")
defer file.Close()

encoder := json.NewEncoder(file)
err := encoder.Encode(map[string]any{"name": "Alice"})
```

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `Encoder.Encode` | `func (enc *Encoder) Encode(v any) error` | 将 Go 值编码为 JSON 写入流 |
| `Encoder.SetEscapeHTML` | `func (enc *Encoder) SetEscapeHTML(on bool)` | 设置是否转义 HTML 特殊字符 |
| `Encoder.SetIndent` | `func (enc *Encoder) SetIndent(prefix, indent string)` | 设置缩进格式 |

### 使用示例

```go
package main

import (
	"bytes"
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	var buf bytes.Buffer
	encoder := json.NewEncoder(&buf)
	encoder.SetIndent("", "  ")
	encoder.SetEscapeHTML(true)

	err := encoder.Encode(map[string]any{
		"name":  "Alice",
		"email": "alice@example.com",
	})
	if err != nil {
		panic(err)
	}
	fmt.Println(buf.String())
}
```

---

## Decoder - JSON 解码器

`Decoder` 从输入流读取并解码 JSON 值。方法签名与 `encoding/json.Decoder` 一致，另接受可选 `Config` 参数。

### 创建

签名：`func NewDecoder(r io.Reader, cfg ...Config) *Decoder`

创建从 `r` 读取的解码器。

```go
file, _ := os.Open("data.json")
defer file.Close()

decoder := json.NewDecoder(file)
for decoder.More() {
    var obj map[string]any
    if err := decoder.Decode(&obj); err != nil {
        break
    }
    fmt.Println(obj)
}
```

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `Decoder.Decode` | `func (dec *Decoder) Decode(v any) error` | 从流中读取下一个 JSON 值并解码 |
| `Decoder.UseNumber` | `func (dec *Decoder) UseNumber()` | 使解码器将数字解析为 `Number` 而非 `float64` |
| `Decoder.DisallowUnknownFields` | `func (dec *Decoder) DisallowUnknownFields()` | 解码时遇到未知字段返回错误 |
| `Decoder.Buffered` | `func (dec *Decoder) Buffered() io.Reader` | 返回解码器缓冲区中剩余数据的 Reader |
| `Decoder.InputOffset` | `func (dec *Decoder) InputOffset() int64` | 返回当前输入位置的偏移量 |
| `Decoder.More` | `func (dec *Decoder) More() bool` | 检查流中是否还有更多 JSON 值 |
| `Decoder.Token` | `func (dec *Decoder) Token() (Token, error)` | 读取下一个 JSON token |

流式进度与缓冲观察用 `More`、`InputOffset`、`Buffered` 三个方法（行为见上表）。

### 使用示例

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
	"strings"
)

func main() {
	input := `{"name":"Alice","age":30}{"name":"Bob","age":25}`
	decoder := json.NewDecoder(strings.NewReader(input))

	for decoder.More() {
		var person map[string]any
		if err := decoder.Decode(&person); err != nil {
			break
		}
		fmt.Printf("姓名：%s, 年龄：%v\n", person["name"], person["age"])
	}
}
```

### 流式解码示例

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
	"strings"
)

func main() {
	// 解码 JSON 流中的多个值
	input := `[1,2,3][4,5,6]`
	decoder := json.NewDecoder(strings.NewReader(input))

	for decoder.More() {
		var arr []any
		if err := decoder.Decode(&arr); err != nil {
			panic(err)
		}
		fmt.Println(arr)
	}
}
```

### Token 读取示例

```go
decoder := json.NewDecoder(strings.NewReader(`{"name":"Alice"}`))
for {
    token, err := decoder.Token()
    if err != nil {
        break
    }
    switch v := token.(type) {
    case json.Delim:
        fmt.Printf("分隔符：%s\n", string(v))
    case string:
        fmt.Printf("字符串：%s\n", v)
    case float64:
        fmt.Printf("数字：%v\n", v)
    case bool:
        fmt.Printf("布尔：%v\n", v)
    case nil:
        fmt.Println("null")
    }
}
```

---

## Token - JSON Token

`Token` 是 JSON token 值，保存以下类型之一：

- `Delim`，表示四个 JSON 分隔符 `[ ] { }`
- `bool`，表示 JSON 布尔值
- `float64`，表示 JSON 数字
- `Number`，表示启用 `UseNumber` 时的 JSON 数字
- `string`，表示 JSON 字符串
- `nil`，表示 JSON null

```go
type Token any
```

由 `Decoder.Token()` 返回。

---

## Number - JSON 数字

`Number` 表示 JSON 数字字符串，在启用 `UseNumber` 模式时由 `Decoder` 使用。

```go
type Number string
```

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `Number.String` | `func (n Number) String() string` | 返回数字的字符串表示（字面文本） |
| `Number.Float64` | `func (n Number) Float64() (float64, error)` | 转换为 float64 |
| `Number.Int64` | `func (n Number) Int64() (int64, error)` | 转换为 int64 |
| `Number.MarshalJSON` | `func (n Number) MarshalJSON() ([]byte, error)` | 按字面量原样输出（不加引号），实现 `Marshaler` 接口 |
| `Number.UnmarshalJSON` | `func (n *Number) UnmarshalJSON(b []byte) error` | 保存原始数字字面量，实现 `Unmarshaler` 接口 |

```go
decoder := json.NewDecoder(strings.NewReader(`{"price": 19.99}`))
decoder.UseNumber()
var obj map[string]any
decoder.Decode(&obj)

if num, ok := obj["price"].(json.Number); ok {
    f, _ := num.Float64()
    fmt.Println(f) // 19.99
}
```

---

## Delim - JSON 分隔符

`Delim` 是 JSON 分隔符类型，对应 `[`、`]`、`{`、`}` 四个字符。

```go
type Delim rune
```

### 方法

#### String

签名：`func (d Delim) String() string`

`Delim.String` 返回分隔符的字符串表示。

```go
token, _ := decoder.Token()
if delim, ok := token.(json.Delim); ok {
    fmt.Println(delim.String()) // "[" 或 "{" 等
}
```

---

## 相关

- [包函数](./functions/) - 包级函数参考
- [Config](./config) - 配置选项
- [Processor](./processor/) - 处理器方法
- [接口定义](./interfaces) - 扩展接口
