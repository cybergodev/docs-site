---
sidebar_label: "错误处理"
title: "错误处理 - CyberGo JSON | 错误类型与判断实践"
description: "CyberGo JSON 错误处理：errors.Is 匹配 ErrPathNotFound 等哨兵错误分类，errors.As 从 JsonsError 取 Op 与 Path 定位失败点，并覆盖默认值兜底、重试降级与 SafeError 脱敏模式。"
sidebar_position: 10
---

# 错误处理

JSON 操作的错误分为哨兵错误（可用 `errors.Is` 判定）与带上下文的 `JsonsError`（可用 `errors.As` 取 `Op`/`Path`）。

## 错误类型

### 标准错误

```go
var (
    ErrPathNotFound       = errors.New("path not found")
    ErrInvalidPath        = errors.New("invalid path format")
    ErrTypeMismatch       = errors.New("type mismatch")
    ErrInvalidJSON        = errors.New("invalid JSON format")
    ErrDepthLimit         = errors.New("depth limit exceeded")
    ErrSizeLimit          = errors.New("size limit exceeded")
    ErrSecurityViolation  = errors.New("security violation detected")
    ErrProcessorClosed    = errors.New("processor is closed")
    ErrConcurrencyLimit   = errors.New("concurrency limit exceeded")
    ErrRateLimit          = errors.New("rate limit exceeded")
    ErrDuplicateKey       = errors.New("duplicate object key")
    ErrUnsupportedPath    = errors.New("unsupported path operation")   // Deprecated
    ErrOperationTimeout   = errors.New("operation timeout")           // Deprecated
    ErrResourceExhausted  = errors.New("system resources exhausted")  // Deprecated
)
```

### 哨兵错误分类表

14 个导出哨兵错误按**处理方式**分为五类：

| 错误 | 含义 / 典型触发 | 分类 | 处理建议 |
|------|-----------------|------|----------|
| `ErrInvalidJSON` | 输入不是合法 JSON（语法错误、非法 UTF-8） | 用户输入 | 返回友好提示，要求修正数据 |
| `ErrPathNotFound` | 路径不存在（嵌套键缺失、数组下标越界） | 用户输入 | 回退默认值或按业务语义处理 |
| `ErrTypeMismatch` | 值类型与期望不符（`AsString` 转换失败、`GetCompiled` 路径中途类型不符、`EncodeFields` 传入非对象、`ForeachFileChunked` 根不是数组） | 用户输入 | 提示字段类型错误；`GetTyped[T]` 内部同样会构造该哨兵，但只返回值、不返回错误，调用方无法据此分支 |
| `ErrInvalidPath` | 索引段内容非法（`a[b]`、`a[]`、`a[-]`、`a[0:2:x]`），或路径长度超过 5000 字节 | 用户输入 | 提示路径格式错误 |
| `ErrUnsupportedPath` | ——（保留兼容，已废弃） | 已废弃 | 当前无操作返回它，勿据此分支 |
| `ErrDuplicateKey` | `Config.DetectDuplicateKeys` 开启时输入对象含重复键 | 用户输入 | 拒绝输入；默认关闭时后出现的键胜出，与 `encoding/json` 一致 |
| `ErrSizeLimit` | 输入超过 `Config.MaxJSONSize` | 安全限制 | 拒绝并按限流策略处理 |
| `ErrDepthLimit` | 嵌套深度超过 `MaxNestingDepthSecurity` | 安全限制 | 拒绝（深嵌套常见于恶意输入） |
| `ErrSecurityViolation` | 检出危险模式（原型污染等） | 安全限制 | 记录并拒绝，不回显详情 |
| `ErrConcurrencyLimit` | 在途操作数达到 `MaxConcurrency`（软上限，立即拒绝不阻塞） | 系统暂时性 | **可重试**——稍候重试或提高上限 |
| `ErrRateLimit` | 操作到达速率超过 `MaxOperationsPerSecond`（默认 0 即不启用限流） | 系统暂时性 | **可重试**——稍候重试，或调低/关闭限流 |
| `ErrProcessorClosed` | 处理器已 Close 后继续调用 | 系统状态 | 重建 `Processor` 或检查生命周期 |
| `ErrOperationTimeout` | ——（保留兼容，已废弃） | 已废弃 | 当前无操作返回它，勿据此分支 |
| `ErrResourceExhausted` | ——（保留兼容，已废弃） | 已废弃 | 当前无操作返回它，勿据此分支 |

### 错误检查

`Get` 失败时通常只需对 `ErrPathNotFound`、`ErrInvalidJSON` 等输入类错误分支；类型问题不出现在 `Get` 上——`Get` 返回 `any`，由调用方决定如何解释。要拿到带类型语义的错误，用 `SafeGet` 的 `AsString`（包了 `ErrTypeMismatch`）或 `GetCompiled`：

```go
// 路径缺失：Get 返回 (nil, ErrPathNotFound)
_, err := json.Get(data, "user.name")
if err != nil {
    if errors.Is(err, json.ErrPathNotFound) {
        return defaultName
    }
    return "", err
}

// 类型不符：SafeGet + AsString 会包 ErrTypeMismatch
if _, err := json.SafeGet(data, "user.name").AsString(); err != nil {
    if errors.Is(err, json.ErrTypeMismatch) {
        return "", fmt.Errorf("字段类型错误：%w", err)
    }
    return "", err
}
```

注意区分两种失败：路径不存在时所有 `As*` 方法都返回 `ErrPathNotFound`；路径存在但类型不符时，`AsString`/`AsInt`/`AsFloat64`/`AsBool` 都会包 `ErrTypeMismatch`，`errors.Is(err, ErrTypeMismatch)` 判定成立。

## JsonsError

### 结构

`JsonsError` 是库的主要错误类型，包含操作上下文信息：

```go
type JsonsError struct {
    Op      string `json:"op"`      // 操作类型："get", "set", "delete", "marshal" 等
    Path    string `json:"path"`    // JSON 路径（如有）
    Message string `json:"message"` // 人类可读的错误消息
    Err     error  `json:"err"`     // 底层错误
}

func (e *JsonsError) Error() string
func (e *JsonsError) Unwrap() error
func (e *JsonsError) Is(target error) bool
```

| 成员 | 签名 | 说明 |
|------|------|------|
| `JsonsError.Op` | 字段 `string` | 失败的操作（`get`/`set`/`delete`/`get_multiple`/`warmup_cache`；解析失败统一记为 `parse`） |
| `JsonsError.Path` | 字段 `string` | 出错的 JSON 路径（可能为空） |
| `JsonsError.Message` | 字段 `string` | 人类可读的错误消息 |
| `JsonsError.Err` | 字段 `error` | 底层错误（如有） |
| `JsonsError.Error` | `func (e *JsonsError) Error() string` | 返回人类可读的错误描述 |
| `JsonsError.Is` | `func (e *JsonsError) Is(target error) bool` | 实现错误匹配，支持 Go 1.13+ 的 `errors.Is` |
| `JsonsError.Unwrap` | `func (e *JsonsError) Unwrap() error` | 返回底层错误，支持错误链（`errors.Is`/`errors.As` 依赖它） |

### 使用

```go
val, err := json.Get(data, "user.name")
if err != nil {
    // errors.Is：判定哨兵类别
    if errors.Is(err, json.ErrPathNotFound) {
        // 路径不存在
    }
    if errors.Is(err, json.ErrInvalidJSON) {
        // 输入不是合法 JSON
    }

    // errors.As：取出带上下文的 JsonsError
    var jsonErr *json.JsonsError
    if errors.As(err, &jsonErr) {
        fmt.Printf("操作：%s\n", jsonErr.Op)
        fmt.Printf("路径：%s\n", jsonErr.Path)
        fmt.Printf("消息：%s\n", jsonErr.Message)
    }
}
```

### 用 Op / Path 定位失败点

`Op`（失败操作）与 `Path`（失败路径）组合即可精确定位问题，无需解析错误字符串：

```go
package main

import (
	"errors"
	"fmt"

	"github.com/cybergodev/json"
)

func main() {
	data := `{"user":{"name":"Alice"},"perms":["read"]}`

	// 两个典型失败：路径不存在 / JSON 非法
	for _, tc := range []struct {
		jsonStr, path string
	}{
		{data, "user.email"},  // 路径不存在
		{`{"broken"`, "user"}, // JSON 非法
	} {
		_, err := json.Get(tc.jsonStr, tc.path)
		var jsonErr *json.JsonsError
		if errors.As(err, &jsonErr) {
			fmt.Printf("op=%s path=%q 原因=%v\n", jsonErr.Op, jsonErr.Path, json.SafeError(err))
		}
	}
}

// 输出：
// op=get path="user.email" 原因=path not found
// op=parse path="" 原因=invalid JSON format
```

:::tip 定位法
`Op` 回答「哪个操作失败」，`Path` 回答「失败在哪条路径」（取值见上文成员表）。日志中输出这两个字段（而非整个 `Error()` 字符串）既能定位问题，又避免把路径中的敏感键名写进日志——需要输出路径时配合 [`RedactedPath`](#redactedpath-日志脱敏) 掩码。
:::

## 错误处理模式

### 提供默认值

```go
// 类型安全获取函数内置默认值支持
name := json.GetString(data, "user.name", "匿名")
age := json.GetInt(data, "user.age", 0)
active := json.GetBool(data, "user.active", false)
```

### 收集多个错误

```go
type MultiError struct {
    Errors []error
}

func (e *MultiError) Add(err error) {
    e.Errors = append(e.Errors, err)
}

func (e *MultiError) HasError() bool {
    return len(e.Errors) > 0
}

func (e *MultiError) Error() string {
    msgs := make([]string, len(e.Errors))
    for i, err := range e.Errors {
        msgs[i] = err.Error()
    }
    return strings.Join(msgs, "; ")
}

// 使用
var multiErr MultiError
for _, path := range requiredPaths {
    if _, err := json.Get(data, path); err != nil {
        multiErr.Add(fmt.Errorf("%s: %w", path, err))
    }
}
if multiErr.HasError() {
    return multiErr.Error()
}
```

### 错误包装

```go
val, err := json.Get(data, "config.api_key")
if err != nil {
    return fmt.Errorf("读取 API 密钥失败：%w", err)
}
```

## 自定义错误

### 业务错误

```go
type ValidationError struct {
    Field   string
    Message string
}

func (e *ValidationError) Error() string {
    return fmt.Sprintf("验证失败 %s: %s", e.Field, e.Message)
}

// 使用
func validateUser(data string) error {
    name := json.GetString(data, "name")
    if name == "" {
        return &ValidationError{Field: "name", Message: "必填"}
    }
    if len(name) < 2 {
        return &ValidationError{Field: "name", Message: "长度至少 2 个字符"}
    }
    return nil
}
```

## 日志记录

### 结构化日志

```go
val, err := json.Get(data, path)
if err != nil {
    log.Error("JSON 操作失败",
        "path", path,
        "error", err,
        "error_type", fmt.Sprintf("%T", err),
    )
    return err
}
```

### 审计日志

```go
func auditLog(op string, path string, err error) {
    if err != nil {
        log.Warn("操作失败",
            "operation", op,
            "path", path,
            "error", err,
        )
    } else {
        log.Info("操作成功",
            "operation", op,
            "path", path,
        )
    }
}
```

## 恢复策略

### SafeError 安全输出

`SafeError` 返回客户端安全的错误消息，去除内部上下文（操作、路径、结构细节），适合 HTTP/API 响应（CWE-209）：

```go
// 签名：func SafeError(err error) string

val, err := json.Get(untrustedInput, "data")
if err != nil {
    // 完整 Error() 会包含 "JSON get failed at path '...': ..."，不要直接外发
    // SafeError 只返回底层哨兵错误消息，如 "path not found"
    safeMsg := json.SafeError(err)
    _ = safeMsg // http.Error(w, safeMsg, http.StatusBadRequest)
    _ = val
    return
}
```

### RedactedPath 日志脱敏

路径本身携带敏感键名时（如 `user.password`、`token`），写日志前用 `RedactedPath` 掩码——非空路径一律替换为 `***`，不泄露任何片段：

```go
// 签名：func RedactedPath(path string) string

var jsonErr *json.JsonsError
if errors.As(err, &jsonErr) {
    // 日志中只记录被掩码的路径，避免敏感键名进入日志系统
    log.Warn("JSON 操作失败",
        "op", jsonErr.Op,
        "path", json.RedactedPath(jsonErr.Path), // ***
    )
}
```

### 重试

```go
func withRetry(fn func() error, maxRetries int) error {
    var err error
    for i := 0; i < maxRetries; i++ {
        if err = fn(); err == nil {
            return nil
        }
        time.Sleep(time.Second * time.Duration(i+1))
    }
    return err
}

// 使用
err := withRetry(func() error {
    return processData(data)
}, 3)
```

### 降级

```go
func getConfig(data string) Config {
    cfg := json.DefaultConfig()

    // 使用类型安全获取函数，内置默认值
    cfg.EnableMetrics = json.GetBool(data, "config.metrics", true)

    return cfg
}
```

## 错误分类

### 用户输入错误

由用户提供的 JSON 数据或路径引起：

```go
val, err := json.Get(data, "user.name")
if err != nil {
    switch {
    case errors.Is(err, json.ErrInvalidJSON):
        // JSON 格式错误
        return fmt.Errorf("数据格式错误：%w", err)
    case errors.Is(err, json.ErrPathNotFound):
        // 路径不存在（含数组下标越界）
        return fmt.Errorf("字段不存在：%w", err)
    case errors.Is(err, json.ErrInvalidPath):
        // 路径语法错误
        return fmt.Errorf("路径语法错误：%w", err)
    }
}
```

`Get` 还可能返回 `ErrInvalidJSON`、`ErrPathNotFound`、`ErrInvalidPath`、`ErrSizeLimit`、`ErrDepthLimit`、`ErrSecurityViolation`、`ErrConcurrencyLimit`、`ErrRateLimit`、`ErrProcessorClosed`。`ErrTypeMismatch` 不在 `Get` 的错误分支内出现——若需要按类型判定，改用 `SafeGet(...).AsString()` 或 `GetCompiled`（见[错误检查](#错误检查)）。`ErrUnsupportedPath` <Badge type="danger" text="已废弃" /> 当前无操作返回，无需为其写分支。

### 安全相关错误

检测到潜在的安全威胁：

```go
val, err := json.Get(untrustedInput, "data")
if err != nil {
    if errors.Is(err, json.ErrSecurityViolation) {
        // 安全违规，记录并拒绝
        log.Warn("安全违规", "error", err)
        return errors.New("输入不合法")
    }
    if errors.Is(err, json.ErrSizeLimit) {
        return fmt.Errorf("数据超过大小限制：%w", err)
    }
    if errors.Is(err, json.ErrDepthLimit) {
        return fmt.Errorf("嵌套深度超限：%w", err)
    }
    return err
}
```

### 系统错误

系统级别的暂时性错误：

```go
val, err := json.Get(data, "user.name")
if err != nil {
    if errors.Is(err, json.ErrConcurrencyLimit) {
        // 并发限制（达到 MaxConcurrency 时返回，可重试）
        return fmt.Errorf("系统繁忙，请稍后：%w", err)
    }
    if errors.Is(err, json.ErrRateLimit) {
        // 速率限制（达到 MaxOperationsPerSecond 时返回，可重试）
        return fmt.Errorf("请求过于频繁，请稍后：%w", err)
    }
    if errors.Is(err, json.ErrProcessorClosed) {
        // 处理器已关闭
        return fmt.Errorf("处理器不可用：%w", err)
    }
    return err
}
```

`ErrOperationTimeout` 与 `ErrResourceExhausted` <Badge type="danger" text="已废弃" /> 当前无操作返回它们，错误分支不应包含这两个哨兵；出现于历史代码时按通用错误处理即可。

## 错误处理最佳实践

### 1. 区分错误类型

```go
func processJSON(data string) error {
    val, err := json.Get(data, "user.name")
    if err != nil {
        // 使用 errors.Is 区分错误类型
        switch {
        case errors.Is(err, json.ErrInvalidJSON),
            errors.Is(err, json.ErrPathNotFound),
            errors.Is(err, json.ErrInvalidPath):
            // 用户输入错误，返回友好提示
            return fmt.Errorf("数据格式错误：%w", err)
        case errors.Is(err, json.ErrSecurityViolation), errors.Is(err, json.ErrSizeLimit):
            // 安全限制，记录并拒绝
            log.Warn("安全违规", "error", err)
            return errors.New("输入不合法")
        case errors.Is(err, json.ErrConcurrencyLimit):
            // 并发上限，可稍后重试
            return fmt.Errorf("系统繁忙，请稍后重试：%w", err)
        default:
            // 系统错误
            log.Error("系统错误", "error", err)
            return errors.New("内部错误")
        }
    }
    return nil
}
```

### 2. 使用 errors.As 获取上下文

```go
func handleWithDetail(data string, path string) error {
    val, err := json.Get(data, path)
    if err != nil {
        var jsonErr *json.JsonsError
        if errors.As(err, &jsonErr) {
            return fmt.Errorf("操作 %s 失败 (路径: %s): %w",
                jsonErr.Op, jsonErr.Path, jsonErr.Err)
        }
        return fmt.Errorf("操作失败：%w", err)
    }
    return nil
}
```

### 3. 错误链追踪

```go
func deepProcess(data string) error {
    if err := processLevel1(data); err != nil {
        return fmt.Errorf("深度处理失败：%w", err)
    }
    return nil
}

func processLevel1(data string) error {
    if err := processLevel2(data); err != nil {
        return fmt.Errorf("一级处理失败 (路径 data.field): %w", err)
    }
    return nil
}

func processLevel2(data string) error {
    _, err := json.Get(data, "data.field")
    return err
}

// 错误链示例（JsonsError 携带 Op/Path，fmt.Errorf 的 %w 层层保留底层原因）：
// 深度处理失败：一级处理失败 (路径 data.field): JSON get failed at path 'data.field': ... (caused by: path not found)
```

## 相关

- [常量与错误](../api-reference/constants)
- [安全概述](../security/)
- [性能优化](./performance)
