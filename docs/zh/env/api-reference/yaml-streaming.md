---
sidebar_label: "YAML 流式"
title: "YAML 流式 - CyberGo env | 多文档 YAML 解码与编码"
description: "CyberGo env 的 YAML 流式 API 参考：UnmarshalYAMLDocuments 一次性解析多文档 YAML，YAMLDecoder 逐文档 Decode 与 DecodeInto，YAMLEncoder 逐文档 Encode，含重复键策略、Prefix 过滤与错误语义。"
sidebar_position: 9
---

# YAML 流式

YAML 流式 API 是处理**多文档 YAML** 的一组入口：`UnmarshalYAMLDocuments` 一次性把 `---` 分隔的流解析为「每文档一个」键值 map；`YAMLDecoder` 逐文档懒解析，每个文档的解析树只存在于它自己的 `Decode` 调用期间；`YAMLEncoder` 把多份键值数据写成可重载的多文档 YAML 流。

环境变量没有「文档」维度：通过 Loader 加载一个含多文档的 YAML **文件**仍是错误（文件加载保持单文档契约）。这些 API 面向合法携带多文档的流——切换配置档案、Kubernetes Config 导出等。

## 一次性解析

### UnmarshalYAMLDocuments

```go
func UnmarshalYAMLDocuments(data string) ([]map[string]string, error)
```

把多文档 YAML 流解析为键值 map 切片，按文档顺序返回。文档以 `---` 分隔，`...` 结束一个文档；空文档（相邻分隔符、或 EOF 前无内容）被跳过，空流返回 0 个文档。

每个文档运行与 `UnmarshalMap` 单文档解析完全相同的管线（`DefaultConfig`）：展平、重复键解析（默认末次出现胜出）、扁平键冲突报错、键/值验证，限制**逐文档**生效。

**参数：**
- `data` - 多文档 YAML 字符串

**返回：**
- `[]map[string]string` - 每文档一个展平后的键值 map，按文档顺序排列
- `error` - 解析错误（`*YAMLError`、`*ValidationError` 等）

```go
package main

import (
	"fmt"
	"log"

	"github.com/cybergodev/env"
)

func main() {
	docs, err := env.UnmarshalYAMLDocuments("a: 1\n---\nb:\n  c: 2\n")
	if err != nil {
		log.Fatal(err)
	}

	fmt.Println(len(docs))      // 输出：2
	fmt.Println(docs[0]["A"])   // 输出：1
	fmt.Println(docs[1]["B_C"]) // 输出：2
}
```

::: tip 与文件加载的区别
加载多文档 **文件**（`LoadFiles`）遇到第二个文档会报错；本函数是流场景的合法出口。单个文档内部的重复键语义与 `UnmarshalMap` 一致。
:::

---

### UnmarshalYAMLDocumentsWithConfig

```go
func UnmarshalYAMLDocumentsWithConfig(cfg Config, data string) ([]map[string]string, error)
```

`UnmarshalYAMLDocuments` 的配置驱动版本。`UnmarshalMapWithConfig` 的全部解析规则逐文档生效（限制、重复键策略、验证、自定义组件；YAML 值从不展开）；`Prefix` 过滤逐文档应用，规则与文件加载相同（前缀转大写后 ASCII 大小写不敏感比较）。`FileConfig`（`Filenames`/`FailOnMissingFile`/`OverwriteExisting`/`AutoApply`）无一次性对应，被忽略。

`cfg` 遵循零值约定：全零 `Config` 视为 `DefaultConfig()`；部分设置会被 `ErrInvalidConfig` 拒绝，始终从 `DefaultConfig()` 开始。

**参数：**
- `cfg` - 完整配置（从 `DefaultConfig()` 或预设开始）
- `data` - 多文档 YAML 字符串

**返回：**
- `[]map[string]string` - 每文档一个展平后的键值 map
- `error` - 配置非法（包装 `ErrInvalidConfig`）或解析错误

```go
package main

import (
	"fmt"
	"log"

	"github.com/cybergodev/env"
)

func main() {
	cfg := env.DefaultConfig()
	cfg.DuplicateKeyPolicy = env.DuplicateKeyError

	docs, err := env.UnmarshalYAMLDocumentsWithConfig(cfg, "HOST: localhost\n---\nHOST: replica\n")
	if err != nil {
		log.Fatal(err)
	}

	fmt.Println(len(docs))       // 输出：2
	fmt.Println(docs[0]["HOST"]) // 输出：localhost
	fmt.Println(docs[1]["HOST"]) // 输出：replica
}
```

::: warning 自定义解析器的文档语义
若已用 `ForceRegisterParser(FormatYAML, ...)` 安装自定义解析器，整条流会按**单文档**交给该解析器的 `Parse` 处理（多文档流随后暴露该解析器自己的错误）。内置 YAML 解析器不受影响时才是真正的多文档解析。
:::

---

## 流式解码

### YAMLDecoder

```go
type YAMLDecoder struct {
    // 包含私有字段
}
```

逐文档读取多文档 YAML 流的解码器，形态镜像 `yaml.v3` 的 Decoder：每次 `Decode` 解析、展平并验证下一个 `---` 分隔的文档（重复键策略、键/值验证、限制、Prefix 过滤），返回其键值 map；`io.EOF` 表示流结束。

读取器在**构造时一次性消费**（受 `MaxFileSize`/`MaxLineLength` 约束），文档随后懒解析——解析树只存在于当前 `Decode` 调用期间。

**并发安全：** 与 `yaml.v3` 的 Decoder 相同，**不**支持并发使用——`Decode` 与 `Close` 不得并发调用；`Close` 之后的 `Decode` 报 `io.EOF`。

与 `UnmarshalYAMLDocuments` 不同，解码器始终使用内置 YAML 管线：经 `ForceRegisterParser` 安装的解析器不会被征询。

### NewYAMLDecoder

```go
func NewYAMLDecoder(r io.Reader, cfg ...Config) (*YAMLDecoder, error)
```

创建流式解码器，构造时在 cfg 的大小限制内读取整个流。用完须 `Close` 释放令牌缓冲与配置构建的组件。

**参数：**
- `r` - YAML 流读取器；nil 返回 `*ValidationError`（`Field` 为 `reader`）。读取器 `Read` panic 会被恢复为错误（SEC-003），不会击穿进程
- `cfg` - 可选，最多一个：全零视为 `DefaultConfig()`，传多个返回 `ErrInvalidConfig`；部分设置的配置校验失败同样返回包装了 `ErrInvalidConfig` 的错误

**返回：**
- `*YAMLDecoder` - 解码器实例
- `error` - 流读取失败（超过 `MaxFileSize`/`MaxLineLength` 时为包装在 `*FileError`（`Op=size_check`）中的 `ErrFileTooLarge`/`ErrLineTooLong`）或配置非法

```go
package main

import (
	"errors"
	"fmt"
	"io"
	"log"
	"strings"

	"github.com/cybergodev/env"
)

func main() {
	dec, err := env.NewYAMLDecoder(strings.NewReader("DB_HOST: localhost\n---\nDB_HOST: replica\n"))
	if err != nil {
		log.Fatal(err)
	}
	defer dec.Close()

	var docs []map[string]string
	for {
		doc, err := dec.Decode()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			log.Fatal(err)
		}
		docs = append(docs, doc)
	}

	fmt.Println(docs[0]["DB_HOST"]) // 输出：localhost
	fmt.Println(docs[1]["DB_HOST"]) // 输出：replica
}
```

::: tip AuditFailClosed 不适用于解码器
`AuditFailClosed` 是 Loader 操作（`LoadFiles`/`Apply`/`Set`/`Delete`）层面的保证；解码器虽然装配了审计失败闩锁但从不消费它——`Decode` 期间的审计处理器失败按一次性解析 API 的约定被丢弃。
:::

---

### Decode

```go
func (d *YAMLDecoder) Decode() (map[string]string, error)
```

返回下一个文档展平后的键值 map；流结束时返回 `io.EOF`。每个文档运行与单文档 `UnmarshalMap` 相同的管线；`Prefix` 过滤逐文档应用，规则与文件加载相同。

nil 或零值解码器（不经 `NewYAMLDecoder` 构造）返回 `io.EOF` 而不是 panic，与包「以错误代替 panic」的约定一致。

**返回：**
- `map[string]string` - 当前文档的键值对；流结束返回 nil
- `error` - 文档解析/验证错误；流结束返回 `io.EOF`

---

### DecodeInto

```go
func (d *YAMLDecoder) DecodeInto(v any) error
```

把下一个文档填充到结构体。字段经 `env` → `yaml` → `json` 标签链解析（同 [UnmarshalInto](./functions#unmarshalinto)）；流结束返回 `io.EOF`；字段级转换失败聚合为 `*TypeError`。

**参数：**
- `v` - 结构体指针

**返回：**
- `error` - `io.EOF`（流结束）、填充错误（`*TypeError`/`*MarshalError`）或解析错误

```go
package main

import (
	"errors"
	"fmt"
	"io"
	"log"
	"strings"

	"github.com/cybergodev/env"
)

type Database struct {
	Host string `env:"DB_HOST"`
}

func main() {
	dec, err := env.NewYAMLDecoder(strings.NewReader("DB_HOST: localhost\n---\nDB_HOST: replica\n"))
	if err != nil {
		log.Fatal(err)
	}
	defer dec.Close()

	var db Database
	if err := dec.DecodeInto(&db); err != nil {
		if errors.Is(err, io.EOF) {
			return
		}
		log.Fatal(err)
	}
	fmt.Println(db.Host) // 输出：localhost
}
```

---

### Close

```go
func (d *YAMLDecoder) Close() error
```

释放流的池化令牌缓冲与配置构建的组件。**不**关闭底层读取器。幂等；关闭后的 `Decode` 报 `io.EOF`。nil 或零值解码器是返回 nil 的空操作。

**返回：**
- `error` - 关闭自有工厂（审计器）的错误；内置组件下为 nil。已关闭或 nil 接收器返回 nil

---

## 流式编码

### YAMLEncoder

```go
type YAMLEncoder struct {
    // 包含私有字段
}
```

多文档 YAML 流编码器：每次 `Encode` 追加一个 `---` 分隔的文档，产物可经 `UnmarshalYAMLDocuments` 或 `YAMLDecoder` 重载。文档使用与 `Marshal` 相同的嵌套形态与键规则——加载器会拒绝的键让本次 `Encode` 在写入该文档的任何字节前失败（`*MarshalError`）。

**并发安全：** 不支持并发使用——并发 `Encode` 会交错文档字节与分隔符逻辑。无内部缓冲，每次 `Encode` 直接写出。

### NewYAMLEncoder

```go
func NewYAMLEncoder(w io.Writer) *YAMLEncoder
```

返回写入 `w` 的编码器。

**参数：**
- `w` - 输出目标

```go
package main

import (
	"fmt"
	"log"
	"strings"

	"github.com/cybergodev/env"
)

func main() {
	var out strings.Builder
	enc := env.NewYAMLEncoder(&out)

	if err := enc.Encode(map[string]string{"HOST": "localhost"}); err != nil {
		log.Fatal(err)
	}
	if err := enc.Encode(map[string]string{"HOST": "replica"}); err != nil {
		log.Fatal(err)
	}

	fmt.Print(out.String())
	// 输出：
	// HOST: localhost
	// ---
	// HOST: replica
}
```

---

### Encode

```go
func (e *YAMLEncoder) Encode(v any) error
```

向流追加一个文档。输入可以是 `map[string]string` 或结构体（经 `env`/`yaml`/`json` 标签链转换，同 `Marshal`，键按字典序排序）。`Encode` 从不返回 `io.EOF`——那是解码器的契约。

nil 编码器或未提供写入器的编码器（`YAMLEncoder{}` 而非 `NewYAMLEncoder` 构造）返回 `*ValidationError` 而不是 panic；写入器 `Write` panic 同样被恢复为错误（SEC-003）。

**参数：**
- `v` - `map[string]string` 或结构体；nil 数据返回 `*ValidationError`（`Field` 为 `data`）

**返回：**
- `error` - 序列化错误（`*MarshalError`：键无法往返、嵌套超限等）或写入错误

---

## 解码器与一次性解析的选择

| 场景 | 推荐 |
|------|------|
| 流不大、一次全部拿到 | `UnmarshalYAMLDocuments`（或带配置版本） |
| 文档逐个处理、希望控制内存驻留 | `YAMLDecoder` 逐 `Decode` |
| 需要每文档映射到结构体 | `YAMLDecoder.DecodeInto` |
| 产出多文档 YAML 流 | `YAMLEncoder.Encode` |

`YAMLDecoder` 的行为与 `UnmarshalYAMLDocumentsWithConfig(DefaultConfig(), ...)` 逐文档等价（同样的展平、验证与限制管线）；差异在于消费方式（懒解析 vs 一次全部）与配置生效时机（构造时固定）。

## 相关文档

- [包函数](./functions) - UnmarshalInto 与结构体标签
- [Config API](./config) - 重复键策略与限制配置
- [多格式配置](../guides/multi-format) - 单文档 YAML 加载
- [序列化](../guides/serialization) - Marshal/Unmarshal 全家族
