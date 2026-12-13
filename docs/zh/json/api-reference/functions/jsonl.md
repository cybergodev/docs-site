---
sidebar_label: "JSONL"
title: "JSONL 处理函数 - CyberGo JSON | ParseJSONL 与 ToJSONL 用法"
description: "JSONL 处理函数参考：ParseJSONL/ToJSONL 完成整块转换与格式化输出，StreamLinesInto[T] 与 StreamJSONL 家族逐行流式读取，NewJSONLWriter 将值逐行编码写入，坏行与内存上限均可经 Config 控制。"
sidebar_position: 80
---

# JSONL 处理函数

json 包的 JSONL（JSON Lines）处理函数，覆盖解析、流式读取、格式转换与逐行写入。

::: tip 完整教程
JSONL/NDJSON 的概念、流式处理模式与实战用法见 [JSONL 流式处理](../../streaming/jsonl)。
:::

## JSONL 处理函数

JSONL（JSON Lines）是换行分隔的 JSON 格式，每行一个独立的 JSON 值。

### ParseJSONL

签名：`func ParseJSONL(data []byte, cfg ...Config) ([]any, error)`

解析换行分隔的 JSONL 数据，返回每行解析结果的切片。任一行无法解析即整体失败，返回 `nil` 与错误，不产出部分结果；`JSONLContinueOnErr=true` 时跳过坏行继续。

**参数**

| 名称 | 类型 | 必需 | 说明 |
|------|------|------|------|
| `data` | `[]byte` | 是 | JSONL 字节数据 |
| `cfg` | `Config` | 否 | 可选配置 |

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	jsonl := `{"name":"Alice"}
{"name":"Bob"}
{"name":"Charlie"}`
	results, err := json.ParseJSONL([]byte(jsonl))
	if err != nil {
		panic(err)
	}
	for i, r := range results {
		fmt.Printf("[%d] %v\n", i, r)
	}
	// [0] map[name:Alice]
	// [1] map[name:Bob]
	// [2] map[name:Charlie]
}
```

### StreamLinesInto

签名：`func StreamLinesInto[T any](reader io.Reader, fn func(lineNum int, data T) error, cfg ...Config) ([]T, error)`

从 `io.Reader` 流式读取 JSONL，每行按目标类型 `T` 解码后传给回调；回调返回非 nil 错误即中断处理并作为函数返回值。这是泛型 JSONL 处理的首选入口。

**参数**

| 名称 | 类型 | 必需 | 说明 |
|------|------|------|------|
| `reader` | `io.Reader` | 是 | 数据源 |
| `fn` | `func(lineNum int, data T) error` | 是 | 处理回调（接收行号和数据） |
| `cfg` | `Config` | 否 | 可选配置 |

**返回值**

| 类型 | 说明 |
|------|------|
| `[]T` | 所有处理后的结果切片 |
| `error` | 错误信息 |

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
	"strings"
)

type User struct {
	Name string `json:"name"`
}

func main() {
	src := `{"name":"Alice"}
{"name":"Bob"}`

	// 基本用法
	results, err := json.StreamLinesInto[User](strings.NewReader(src), func(lineNum int, user User) error {
		fmt.Printf("行 %d：用户 %s\n", lineNum, user.Name)
		return nil // 返回 error 可中断处理
	})
	if err != nil {
		panic(err)
	}
	fmt.Printf("共处理 %d 条记录\n", len(results))
	// 输出：
	// 行 1：用户 Alice
	// 行 2：用户 Bob
	// 共处理 2 条记录
}
```

### StreamLinesIntoWithProcessor

签名：`func StreamLinesIntoWithProcessor[T any](p *Processor, reader io.Reader, fn func(lineNum int, data T) error, cfg ...Config) ([]T, error)`

`StreamLinesIntoWithProcessor` 是 `StreamLinesInto[T]` 的 Processor 层形态：用**指定 Processor** 流式解码 JSONL 到 `[]T`。Go 方法不能声明类型参数，因此处理器以显式首参传入。尾随可选 `cfg` 只覆盖本次调用的 JSONL 设置；省略时沿用处理器自身的配置。`fn` 可为 `nil`（只收集不处理）；回调返回错误即中止流。

**错误**：`ErrProcessorClosed`（处理器已关闭）、cfg 校验失败、行解码失败（`ErrInvalidJSON` / `UnmarshalTypeError`，携带行号；`JSONLContinueOnErr=true` 时跳过坏行继续）、累计字节数超过 `JSONLMaxMemory`（未设时回退 `MaxMemory`）时返回 `ErrSizeLimit`，以及 `fn` 返回或读取 `reader` 时遇到的任何错误（行超 `JSONLMaxLineSize` 时为 `bufio.ErrTooLong`）。

```go
package main

import (
	"fmt"
	"strings"

	"github.com/cybergodev/json"
)

type User struct {
	Name string `json:"name"`
}

func main() {
	p, err := json.New()
	if err != nil {
		panic(err)
	}
	defer p.Close()

	src := `{"name":"Alice"}
{"name":"Bob"}`

	// 复用同一处理器做 JSONL 解码
	results, err := json.StreamLinesIntoWithProcessor[User](p, strings.NewReader(src),
		func(lineNum int, user User) error {
			fmt.Printf("行 %d：%s\n", lineNum, user.Name)
			return nil
		})
	if err != nil {
		panic(err)
	}
	fmt.Printf("共处理 %d 条\n", len(results))
	// 输出：
	// 行 1：Alice
	// 行 2：Bob
	// 共处理 2 条
}
```

### ToJSONL

签名：`func ToJSONL(data []any, cfg ...Config) ([]byte, error)`

将数据切片转换为 JSONL 格式。

**参数**

| 名称 | 类型 | 必需 | 说明 |
|------|------|------|------|
| `data` | `[]any` | 是 | 数据切片 |
| `cfg` | `Config` | 否 | 可选配置 |

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	items := []any{
		map[string]any{"name": "Alice"},
		map[string]any{"name": "Bob"},
	}
	jsonl, err := json.ToJSONL(items)
	if err != nil {
		panic(err)
	}
	fmt.Println(string(jsonl))
	// {"name":"Alice"}
	// {"name":"Bob"}
}
```

### ToJSONLString

签名：`func ToJSONLString(data []any, cfg ...Config) (string, error)`

将数据切片转换为 JSONL 字符串。

**参数**

| 名称 | 类型 | 必需 | 说明 |
|------|------|------|------|
| `data` | `[]any` | 是 | 数据切片 |
| `cfg` | `Config` | 否 | 可选配置 |

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	items := []any{
		map[string]any{"name": "Alice"},
		map[string]any{"name": "Bob"},
	}
	jsonlStr, err := json.ToJSONLString(items)
	if err != nil {
		panic(err)
	}
	fmt.Println(jsonlStr)
	// {"name":"Alice"}
	// {"name":"Bob"}
}
```

## JSONL 流式处理函数（包级）

json 包的 JSONL 流式处理包级函数，签名与对应 Processor 方法一致（末尾同样接受可选的 `cfg ...Config`）。它们内部使用按 `cfg` 缓存的全局 Processor，无需手动创建实例，适合一次性处理；需要多次处理或共享同一份配置时，改用 [`json.New(cfg)`](../processor/#new) 创建独立 Processor。

完整用法与示例见 [JSONL 流式处理指南](../../streaming/jsonl#包级函数) 与 [Processor JSONL 方法](../processor/jsonl)。

**选型**

| 场景 | 推荐 |
|------|------|
| 逐行处理（顺序敏感） | `StreamJSONL` / `ForeachJSONL` |
| CPU 密集的行处理（顺序不敏感） | `StreamJSONLParallel` |
| 需要中途取消或超时 | `StreamJSONLParallelWithContext` |
| 批量落库等分块消费 | `StreamJSONLChunked` |
| 解码到具体结构体 `T` | `StreamLinesInto[T]` |
| 转换、聚合、筛选、查找首个 | `MapJSONL` / `ReduceJSONL` / `FilterJSONL` / `FirstJSONL` |
| 大于内存上限的文件 | `StreamJSONLFileSegmented` / `StreamJSONLParallelFileSegmented`（按 `JSONLMaxMemory` 分段） |
| 全量收集 | `CollectJSONL`（全量驻留内存，大文件慎用） |

**行为要点**

- **坏行处理**：默认（`JSONLContinueOnErr=false`）遇到无法解析的行**立即中止**，返回 `line N: ...` 形式的错误。`JSONLContinueOnErr=true` 时所有 JSONL 引擎（`StreamJSONL` 家族与 `StreamLinesInto`）都跳过坏行继续。
- **深度护栏**：每行解析前检查嵌套深度（`MaxNestingDepthSecurity`，默认 200），防止深嵌套行导致栈溢出。
- **并行语义**：`StreamJSONLParallel` 在 `workers <= 0` 时取 `JSONLWorkers` 配置（默认 4），`workers` 上限 64；回调在多个 goroutine 中并发执行，并发安全由调用方负责。回调返回 `item.Break()` 是**正常**提前结束（函数返回 `nil`）；返回其他错误会取消其余任务并成为函数返回值。
- **内存护栏**：`JSONLMaxMemory`（未设时回退 `MaxMemory`）限制已处理的总字节数，超限即中止；超过该上限的文件改用 `StreamJSONLFileSegmented` / `StreamJSONLParallelFileSegmented` 分段处理。
- **行级安全扫描（默认关闭）**：文档入口点的危险模式与严格 UTF-8 扫描对流式行默认不生效（行是流元素而非完整文档，逐行扫描开销大）。置 `Config.JSONLLineSecurityScan = true` 后，每条未跳过的行在解码前做严格 UTF-8 检查（失败 `ErrInvalidJSON`）与危险模式扫描（失败 `ErrSecurityViolation`），遵循同一 cfg 的 `DisableDefaultPatterns` / `AdditionalDangerousPatterns` / `FullSecurityScan`；`SkipValidation = true` 时扫描关闭，`JSONLContinueOnErr = true` 时扫描失败降级为跳过该行。错误携带物理行号。

### StreamJSONL

签名：`func StreamJSONL(reader io.Reader, fn func(lineNum int, item *IterableValue) error, cfg ...Config) error`

流式逐行处理 JSONL，每行解析为 `IterableValue` 后调用回调；回调返回 `nil` 继续，返回 `item.Break()` 提前正常结束，返回其他错误即中止。

### StreamJSONLParallel

签名：`func StreamJSONLParallel(reader io.Reader, workers int, fn func(lineNum int, item *IterableValue) error, cfg ...Config) error`

使用 `workers` 个 goroutine 并行处理 JSONL，适合 CPU 密集场景；`workers <= 0` 时取 `JSONLWorkers` 配置（默认 4），上限 64。

### StreamJSONLParallelWithContext

签名：`func StreamJSONLParallelWithContext(ctx context.Context, reader io.Reader, workers int, fn func(lineNum int, item *IterableValue) error, cfg ...Config) error`

支持上下文取消/超时的并行 JSONL 处理。

### StreamJSONLChunked

签名：`func StreamJSONLChunked(reader io.Reader, chunkSize int, fn func(chunk []*IterableValue) error, cfg ...Config) error`

按 `chunkSize` 分批处理，每批以 `[]*IterableValue` 传入回调。

### ForeachJSONL

签名：`func ForeachJSONL(reader io.Reader, fn func(lineNum int, item *IterableValue) error, cfg ...Config) error`

遍历 JSONL（`StreamJSONL` 的别名，行为相同）。

### MapJSONL

签名：`func MapJSONL(reader io.Reader, fn func(lineNum int, item *IterableValue) (any, error), cfg ...Config) ([]any, error)`

将每行映射为新值，返回结果切片。

### ReduceJSONL

签名：`func ReduceJSONL(reader io.Reader, initial any, fn func(acc any, item *IterableValue) any, cfg ...Config) (any, error)`

归约 JSONL 为单个值，`initial` 为累加器初值。

### FilterJSONL

签名：`func FilterJSONL(reader io.Reader, predicate func(item *IterableValue) bool, cfg ...Config) ([]*IterableValue, error)`

按谓词过滤，返回匹配项切片。

### StreamJSONLFile

签名：`func StreamJSONLFile(filename string, fn func(lineNum int, item *IterableValue) error, cfg ...Config) error`

直接流式处理整个 JSONL 文件。

### StreamJSONLFileSegmented

签名：`func StreamJSONLFileSegmented(filename string, fn func(lineNum int, item *IterableValue) error, cfg ...Config) error`

流式处理**可能超过 `Config.JSONLMaxMemory`** 的 JSONL 文件：按内存预算把文件切成行对齐的分段依次处理（预算作用于**每段**而非整个文件）。不超过有效内存上限的常规文件直接按单趟 `StreamJSONLFile` 处理（行为完全一致）；管道、设备等无法取大小的非常规文件始终单趟处理。

行为要点：

- **行号连续**：回调收到的是文件物理行号，回调看不到的空行与注释行同样计入行号，与 `StreamJSONLFile` 一致
- **提前结束**：回调返回 `item.Break()` 以 `nil` 结束整个流；其他错误中止流
- **操作计数**：整次调用只增加一次 `GetStats().OperationCount`（治理槽同样只占一次，而非每段一次）
- **大小门禁**：与文档类文件 API 不同，整文件 `MaxJSONSize` 门禁**不适用**——输入上限是每段 `JSONLMaxMemory` 预算（外加单行上限），因此无需调大 `MaxJSONSize` 也能处理超大文件；文件大小在打开时快照，追加的字节不会被读取
- **错误形态**：文件打开失败被包装为普通 `fmt.Errorf` 错误（**不是** `*JsonsError`，`errors.As` 与 `Op` 匹配不适用）；路径校验失败是 `*JsonsError`（`Op` 为 `validate_file_path` / `validate_file_dir_allowlist`，`Err` 为 `ErrSecurityViolation`），原样透传
- **JSONL 旋钮**：`JSONLContinueOnErr`、`JSONLSkipComments`、`Config.JSONLLineSecurityScan` 等按 cfg 生效，与其他 JSONL 引擎一致

```go
package main

import (
	"fmt"

	"github.com/cybergodev/json"
)

func main() {
	// 大于 JSONLMaxMemory 的文件按内存预算分段处理
	err := json.StreamJSONLFileSegmented("huge.jsonl", func(lineNum int, item *json.IterableValue) error {
		fmt.Printf("行 %d：%v\n", lineNum, item.Get("id"))
		return nil
	})
	if err != nil {
		panic(err)
	}
}
```

### StreamJSONLParallelFileSegmented

签名：`func StreamJSONLParallelFileSegmented(ctx context.Context, filename string, workers int, fn func(lineNum int, item *IterableValue) error, cfg ...Config) error`

`StreamJSONLFileSegmented` 的**并行解码**变体：任意大小的 JSONL 文件按行对齐、内存受限的分段处理，每段的逐行解码与回调都在 `workers` 个 goroutine 上运行。`StreamJSONLFileSegmented` 的全部语义都适用——小文件退化为单趟并行处理、每段独立的 `JSONLMaxMemory` 预算、连续物理行号、`item.Break()` 以 `nil` 结束整个流、路径校验不带整文件 `MaxJSONSize` 门禁、整次调用只计一次操作数。

`ctx` 在每段内部与段之间都生效（无更早错误时，取消以 `ctx.Err()` 呈现）。worker 按段重建（每段约 `JSONLMaxMemory` 大小，创建成本随之摊销）。**`fn` 必须并发安全**——它在 worker goroutine 上执行；跨行的回调顺序不确定，但行号保持正确。

```go
package main

import (
	"context"
	"fmt"
	"time"

	"github.com/cybergodev/json"
)

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()

	// 4 个 worker 并行解码与处理；fn 内部代码须并发安全
	err := json.StreamJSONLParallelFileSegmented(ctx, "huge.jsonl", 4,
		func(lineNum int, item *json.IterableValue) error {
			if item.GetString("level") == "error" {
				fmt.Printf("行 %d：%v\n", lineNum, item.GetData())
			}
			return nil
		})
	if err != nil {
		panic(err)
	}
}
```

### CollectJSONL

签名：`func CollectJSONL(reader io.Reader, cfg ...Config) ([]*IterableValue, error)`

读取全部 JSONL 行并收集为切片（全量加载到内存，大文件用 `StreamJSONL`）。

### FirstJSONL

签名：`func FirstJSONL(reader io.Reader, predicate func(item *IterableValue) bool, cfg ...Config) (*IterableValue, bool, error)`

返回第一个满足谓词的元素；第二个返回值表示是否找到。

## JSONL 配置

::: warning
独立的 JSONLConfig 结构与 DefaultJSONLConfig 函数已移除。JSONL 配置统一放在 `Config` 的 `JSONL*` 字段中。
:::

### 通过 Config 配置 JSONL

```go
cfg := json.DefaultConfig()

// JSONL 配置
cfg.JSONLBufferSize    = 64 * 1024    // 读取缓冲区大小（默认：64KB）
cfg.JSONLMaxLineSize   = 1024 * 1024  // 单行最大大小（默认：1MB）
cfg.JSONLSkipEmpty     = true         // 已废弃：空行总是无条件跳过，设置无效果
cfg.JSONLSkipComments  = false        // 跳过注释行（默认：false）
cfg.JSONLContinueOnErr = false        // 遇错继续（默认：false）
cfg.JSONLWorkers       = 4            // 并行 worker 数：StreamJSONLParallel 的 workers 参数省略 (<= 0) 时读取（默认 4，上限 64）
cfg.JSONLChunkSize     = 1000         // 分块大小：StreamJSONLChunked 的 chunkSize 参数省略 (<= 0) 时读取（钳制 [100, 10000]）
cfg.JSONLMaxMemory     = 100 * 1024 * 1024 // 最大内存（默认：100MB）

processor, err := json.New(cfg)
```

详见 [Config 配置](../config#config-结构体)。

## JSONL 写入器

### NewJSONLWriter

签名：`func NewJSONLWriter(writer io.Writer, cfg ...Config) *JSONLWriter`

创建 JSONL 写入器，后续每次 `Write` 输出一行。

```go
package main

import (
	"github.com/cybergodev/json"
	"os"
)

func main() {
	file, err := os.Create("output.jsonl")
	if err != nil {
		panic(err)
	}
	defer file.Close()
	jw := json.NewJSONLWriter(file)
	jw.Write(map[string]any{"id": 1, "name": "Alice"})
	jw.Write(map[string]any{"id": 2, "name": "Bob"})
}
```

### JSONLWriter 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `JSONLWriter.Write` | `func (w *JSONLWriter) Write(data any) error` | 将单个值编码为一行 JSON 写入 |
| `JSONLWriter.WriteAll` | `func (w *JSONLWriter) WriteAll(data []any) error` | 依次写入多个值，遇首个错误即停止 |
| `JSONLWriter.WriteRaw` | `func (w *JSONLWriter) WriteRaw(line []byte) error` | 写入已编码的原始 JSON 行 |
| `JSONLWriter.Err` | `func (w *JSONLWriter) Err() error` | 返回首个被缓存的写入错误 |
| `JSONLWriter.Stats` | `func (w *JSONLWriter) Stats() JSONLStats` | 返回写入统计 |

#### Write

签名：`func (w *JSONLWriter) Write(data any) error`

将单个 JSON 值编码为一行写入底层 writer，行尾自动追加 `\n`。

**参数**

| 名称 | 类型 | 必需 | 说明 |
|------|------|------|------|
| `data` | `any` | 是 | 要编码写入的值 |

**返回值**

| 类型 | 说明 |
|------|------|
| `error` | 编码或写入错误；出错后被缓存到写入器（见下方「行为细节」） |

#### WriteAll

签名：`func (w *JSONLWriter) WriteAll(data []any) error`

将多个值依次编码为多行写入，遇到首个错误立即停止并返回。

**参数**

| 名称 | 类型 | 必需 | 说明 |
|------|------|------|------|
| `data` | `[]any` | 是 | 要写入的值切片 |

**返回值**

| 类型 | 说明 |
|------|------|
| `error` | 首个由 `Write` 返回的错误（全部成功为 `nil`） |

```go
jw := json.NewJSONLWriter(file)

items := []any{
    map[string]any{"id": 1, "name": "Alice"},
    map[string]any{"id": 2, "name": "Bob"},
}
if err := jw.WriteAll(items); err != nil {
    log.Fatal(err)
}

if err := jw.Err(); err != nil {
    log.Fatal(err)
}
```

#### WriteRaw

签名：`func (w *JSONLWriter) WriteRaw(line []byte) error`

写入**已编码**的原始 JSON 行，避免二次编码开销；行尾没有 `\n` 时自动补一个。

**参数**

| 名称 | 类型 | 必需 | 说明 |
|------|------|------|------|
| `line` | `[]byte` | 是 | 已编码的 JSON 行（无需包含换行符） |

**返回值**

| 类型 | 说明 |
|------|------|
| `error` | 写入错误；出错后被缓存到写入器 |

#### Err

签名：`func (w *JSONLWriter) Err() error`

返回首个被缓存的写入/编码错误（无错为 `nil`），适合批量写入后统一检查。

**返回值**

| 类型 | 说明 |
|------|------|
| `error` | 首个缓存错误；从未出错时为 `nil` |

#### Stats

签名：`func (w *JSONLWriter) Stats() JSONLStats`

返回写入统计（成功写入的行数与字节数）。

**返回值**

| 类型 | 说明 |
|------|------|
| `JSONLStats` | 写入统计，字段见下文 [JSONLStats](#jsonlstats) |

### JSONLStats

`Stats()` 返回的写入统计类型。

```go
type JSONLStats struct {
    LinesProcessed int64 // 已成功写入的行数
    BytesWritten   int64 // 已写入的总字节数（含行尾换行符）
}
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `JSONLStats.LinesProcessed` | `int64` | 已成功写入的行数（失败的行不计入） |
| `JSONLStats.BytesWritten` | `int64` | 已写入底层 writer 的总字节数（含自动补齐的换行符） |

**行为细节**

- `Write`：将值编码为单行 JSON 后追加 `\n`；是否转义 `<`/`>`/`&` 由 `Config.EscapeHTML`（默认 `true`）决定。`NewJSONLWriter` 只读取该字段，`Pretty`/`Indent`/`FloatPrecision` 不影响输出。需要完整配置化编码时，先用 `Encode` 生成行，再交给 `WriteRaw`
- **错误粘性**：任一次写入或编码出错后，错误被缓存在写入器上，后续 `Write`/`WriteRaw` 不再写底层 writer、直接返回该错误，避免在半写状态上继续追加
- `Err()` 读取缓存错误（无错为 `nil`）；`Stats()` 返回 `JSONLStats`，字段见上表
- **并发**：`JSONLWriter` 不保证并发安全（错误与计数状态无锁保护）。每个 goroutine 各用一个写入器，或由调用方串行化 `Write`

### 使用示例

```go
package main

import (
	"fmt"
	"os"

	"github.com/cybergodev/json"
)

func main() {
	jw := json.NewJSONLWriter(os.Stdout)

	// 写入 3 条记录，每条一行
	for i := 1; i <= 3; i++ {
		if err := jw.Write(map[string]int{"id": i}); err != nil {
			panic(err)
		}
	}

	stats := jw.Stats()
	if err := jw.Err(); err != nil {
		panic(err)
	}
	fmt.Printf("已写入 %d 行，共 %d 字节\n", stats.LinesProcessed, stats.BytesWritten)
	// {"id":1}
	// {"id":2}
	// {"id":3}
	// 已写入 3 行，共 27 字节
}
```

## 相关

- [文件操作函数](./file-io) - LoadFromFile, SaveToFile 等文件操作
- [Processor JSONL 方法](../processor/jsonl) - Processor 级 JSONL 方法详解
- [JSONL 流式处理](../../streaming/jsonl#jsonlwriter) - JSONL/NDJSON 概念与流式实战教程
- [流式处理](../../streaming/large-files) - 流式处理器详解
