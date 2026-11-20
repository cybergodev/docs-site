---
sidebar_label: "高级示例"
title: "高级功能示例 - CyberGo JSON | 批量编码与缓存预热"
description: "CyberGo JSON 高级示例：EncodeBatch 批量编码、EncodeFields 字段过滤、PreParse 预解析、CompilePath 与 WarmupCache 用法。"
sidebar_position: 50
---

# 高级功能示例

以下示例覆盖批量编码、字段筛选、预解析、路径预编译、安全获取、缓存预热与批量操作，均为可独立运行的 `main` 包。

## 批量编码

### EncodeBatch

`EncodeBatch` 把一组键值对编码为一个 JSON 对象（键按字典序输出）：

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	// 从分散数据构建 JSON
	pairs := map[string]any{
		"id":      1001,
		"name":    "Alice",
		"email":   "alice@example.com",
		"active":  true,
		"tags":    []string{"admin", "user"},
		"balance": 1250.50,
	}

	// 使用 EncodeBatch 批量编码为 JSON 对象
	result, err := json.EncodeBatch(pairs)
	if err != nil {
		panic(err)
	}
	fmt.Println(result)

	// 使用 EncodeBatch 搭配 PrettyConfig 格式化输出
	pretty, err := json.EncodeBatch(pairs, json.PrettyConfig())
	if err != nil {
		panic(err)
	}
	fmt.Println(pretty)
}
```

## 选择字段编码

### EncodeFields

`EncodeFields` 只编码结构体的指定字段，用于在 API 响应中剔除敏感信息：

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

type User struct {
	ID       int    `json:"id"`
	Name     string `json:"name"`
	Email    string `json:"email"`
	Password string `json:"password"`
	Salt     string `json:"salt"`
}

func main() {
	user := User{
		ID:       1,
		Name:     "Alice",
		Email:    "alice@example.com",
		Password: "secret123",
		Salt:     "randomsalt",
	}

	// 只编码公开字段（排除敏感信息）
	publicFields := []string{"id", "name", "email"}
	result, err := json.EncodeFields(user, publicFields)
	if err != nil {
		panic(err)
	}
	fmt.Println(result)
	// {"id":1,"name":"Alice","email":"alice@example.com"}
}
```

## 预解析优化

### PreParse

`PreParse` 把 JSON 解析一次，多次查询复用同一解析树：

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	// 大型 JSON 数据
	largeJSON := `{
        "users": [
            {"id": 1, "name": "Alice", "email": "alice@example.com"},
            {"id": 2, "name": "Bob", "email": "bob@example.com"},
            {"id": 3, "name": "Charlie", "email": "charlie@example.com"}
        ],
        "metadata": {
            "total": 3,
            "page": 1,
            "perPage": 10
        }
    }`

	p, err := json.New()
	if err != nil {
		panic(err)
	}
	defer p.Close()

	// 预解析（只解析一次）；用完 Release 释放对解析树的引用
	parsed, err := p.PreParse(largeJSON)
	if err != nil {
		panic(err)
	}
	defer parsed.Release()

	// 多次查询复用预解析结果
	total, _ := p.GetFromParsed(parsed, "metadata.total")
	page, _ := p.GetFromParsed(parsed, "metadata.page")

	// 遍历用户
	for i := 0; i < 3; i++ {
		path := fmt.Sprintf("users.%d.name", i)
		name, _ := p.GetFromParsed(parsed, path)
		fmt.Printf("User %d: %v\n", i, name)
	}

	fmt.Printf("Total: %v, Page: %v\n", total, page)
}
```

## 预编译高频路径

### CompilePath + GetCompiled

`PreParse` 优化的是「同一份 JSON 查多个路径」；反过来，**同一路径**要查询大量不同 JSON（如每条请求都取 `user.name`）时，用 `CompilePath` 把路径解析结果预编译复用，省掉每次的路径解析开销：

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

	// 模拟持续到达的不同 JSON 文档
	docs := []string{
		`{"user":{"name":"Alice","age":28}}`,
		`{"user":{"name":"Bob","age":34}}`,
		`{"user":{"name":"Carol","age":25}}`,
	}

	// 预编译一次；路径解析结果进入全局编译缓存，用完 Release 归还
	cp, err := p.CompilePath("user.name")
	if err != nil {
		panic(err)
	}
	defer cp.Release()

	for _, doc := range docs {
		name, err := p.GetCompiled(doc, cp)
		if err != nil {
			panic(err)
		}
		fmt.Println("name =", name)
	}
}

// 输出：
// name = Alice
// name = Bob
// name = Carol
```

:::tip 与 PreParse 的分工
`GetCompiled` 每次调用仍执行输入安全校验与 JSON 解析，**省掉的只是路径解析**环节。两者按热点方向选择：重复查询同一文档 → `PreParse`；重复使用同一路径 → `CompilePath`。目前 `Set`/`Delete` 暂无 Compiled 变体，预编译路径仅用于查询。
:::

## 安全获取

### SafeGet

`SafeGet` 返回 `AccessResult`，不会 panic，转换方法按需调用：

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	data := `{
        "user": {
            "id": 1001,
            "name": "Alice",
            "age": 28,
            "active": true,
            "balance": 1250.50
        }
    }`

	p, err := json.New()
	if err != nil {
		panic(err)
	}
	defer p.Close()

	// 安全获取单个字段
	nameResult := p.SafeGet(data, "user.name")
	if nameResult.Ok() {
		name, _ := nameResult.AsString()
		fmt.Println("Name:", name)
	}

	// 安全获取并转换类型
	ageResult := p.SafeGet(data, "user.age")
	if ageResult.Ok() {
		age, _ := ageResult.AsInt()
		fmt.Println("Age:", age)
	}

	// 安全获取布尔值
	activeResult := p.SafeGet(data, "user.active")
	if activeResult.Ok() {
		active, _ := activeResult.AsBool()
		fmt.Println("Active:", active)
	}

	// 不存在的路径不会 panic
	emailResult := p.SafeGet(data, "user.email")
	fmt.Println("Email exists:", emailResult.Ok()) // false

	// 使用默认值
	email := emailResult.UnwrapOr("N/A")
	fmt.Println("Email:", email)
}
```

## 缓存预热

### WarmupCache

`WarmupCache` 在业务查询前把高频路径填入缓存，免去首批请求的冷启动：

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	// 大型 JSON 数据（模拟）
	largeJSON := `{
        "products": [
            {"id": 1, "name": "Product A", "price": 100},
            {"id": 2, "name": "Product B", "price": 200},
            {"id": 3, "name": "Product C", "price": 300}
        ],
        "categories": ["electronics", "books", "clothing"],
        "settings": {"currency": "USD", "taxRate": 0.1}
    }`

	p, err := json.New()
	if err != nil {
		panic(err)
	}
	defer p.Close()

	// 定义常用路径
	commonPaths := []string{
		"products",
		"products.0.id",
		"products.0.name",
		"products.1.id",
		"products.1.name",
		"categories",
		"settings.currency",
	}

	// 预热缓存
	result, err := p.WarmupCache(largeJSON, commonPaths)
	if err != nil {
		panic(err)
	}

	fmt.Printf("预热完成：%d/%d 成功\n", result.Successful, result.TotalPaths)
	if len(result.FailedPaths) > 0 {
		fmt.Printf("失败路径：%v\n", result.FailedPaths)
	}

	// 后续查询将使用缓存
	for i := 0; i < 3; i++ {
		path := fmt.Sprintf("products.%d.name", i)
		name := p.GetString(largeJSON, path)
		fmt.Printf("Product %d: %s\n", i, name)
	}
}
```

## 批量操作

### ProcessBatch

`ProcessBatch` 按顺序执行全部操作，单条失败只写入该条结果的 `Error`：

```go
package main

import (
	"fmt"
	"github.com/cybergodev/json"
)

func main() {
	data := `{"users": [{"id": 1, "name": "Alice"}, {"id": 2, "name": "Bob"}]}`

	// 定义批量操作（ID 用于在结果中标识每条操作）
	operations := []json.BatchOperation{
		{ID: "get-name", Type: "get", Path: "users.0.name", JSONStr: data},
		{ID: "get-users", Type: "get", Path: "users", JSONStr: data},
		{ID: "set-name", Type: "set", Path: "users.0.name", Value: "Updated", JSONStr: data},
		{ID: "del-id", Type: "delete", Path: "users.0.id", JSONStr: data},
	}

	// 执行批量操作
	results, err := json.ProcessBatch(operations)
	if err != nil {
		panic(err)
	}

	// 查看结果
	for _, r := range results {
		fmt.Printf("ID: %s\n", r.ID)
		if r.Error != nil {
			fmt.Printf("  错误：%v\n", r.Error)
		} else if r.Result != nil {
			fmt.Printf("  值：%v\n", r.Result)
		}
	}
}
```

## 批量编码的内存行为

`Marshal` 把 map、切片与基础值交给 FastEncoder（不走反射），输出缓冲从编码器池取用并在用完后归还。没有需要手动管理的开关或池。

```go
package main

import (
	"fmt"

	"github.com/cybergodev/json"
)

func main() {
	// 一万条同构记录，键名重复
	records := make([]map[string]any, 10000)
	for i := range records {
		records[i] = map[string]any{
			"status": "active",
			"type":   "user",
			"role":   "member",
		}
	}

	// 编码单条记录；map 键名不会在库内驻留或跨文档复用
	result, err := json.Marshal(records[0])
	if err != nil {
		panic(err)
	}

	fmt.Println("Sample:", string(result))
	// 输出：Sample: {"role":"member","status":"active","type":"user"}
	// 对象键按字典序输出（与 encoding/json 一致）
}
```

::: warning 字符串驻留未启用
源码 `internal/string_intern.go` 的 StringIntern 与 KeyIntern 未接入任何解析或编码路径（文件头注释标注 D-002/R8 M5），库不会跨文档复用重复键名。降低重复键的内存占用靠复用同一份 JSON 并开启缓存，而非驻留。
:::

## 下一步
- [路径表达式语法](../getting-started/path-syntax) — 完整路径语法参考
- [大文件处理](../streaming/large-files) — 流式处理指南
- [API 文档](../api-reference/) — 完整 API 参考
