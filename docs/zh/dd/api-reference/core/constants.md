---
sidebar_label: "常量与错误"
title: "常量与错误 - CyberGo DD | LogLevel、Format、SentinelErrors"
description: "CyberGo DD 常量定义与错误类型 API 文档：LogLevel 日志级别常量（Debug/Info/Warn/Error/Fatal）、Format 输出格式常量与 SentinelErrors 哨兵错误定义，用于精确控制日志行为与错误处理。"
sidebar_position: 8
---

# 常量与错误

> 🔧 **API 参考** · 使用教程见 [错误处理](../../guides/operations/error-handling)

DD 定义了日志级别、输出格式、字段校验等常量与一组哨兵错误，用于日志行为控制和错误处理。

## 日志级别

```go
type LogLevel int8 // 日志级别类型
```

| 常量 | 值 | 说明 |
|------|----|------|
| `LevelDebug` | 0 | 调试级别 |
| `LevelInfo` | 1 | 信息级别（默认） |
| `LevelWarn` | 2 | 警告级别 |
| `LevelError` | 3 | 错误级别 |
| `LevelFatal` | 4 | 致命级别 |

`LogLevel` 实现了 `String() string` 方法（返回 `"DEBUG"`/`"INFO"`/`"WARN"`/`"ERROR"`/`"FATAL"`，未知值返回 `"UNKNOWN"`）与 `IsValid() bool` 方法（判断级别是否在 `LevelDebug`~`LevelFatal` 有效范围内）。

## 日志格式

```go
type LogFormat int8 // 输出格式类型
```

| 常量 | 值 | 说明 |
|------|----|------|
| `FormatText` | 0 | 文本格式 |
| `FormatJSON` | 1 | JSON 格式 |

`LogFormat` 实现了 `String() string` 方法（返回 `"text"`/`"json"`，未知值返回 `"unknown"`）。

## 字段验证模式

```go
type FieldValidationMode int // 字段键验证模式
```

| 常量 | 值 | 说明 |
|------|----|------|
| `FieldValidationNone` | 0 | 禁用验证（默认） |
| `FieldValidationWarn` | 1 | 验证失败时向 stderr 输出警告诊断（字段仍接受并记录） |
| `FieldValidationStrict` | 2 | 严格模式，验证失败时向 stderr 输出错误诊断（日志条目仍正常写入） |

## 字段命名约定

```go
type FieldNamingConvention int // 字段键命名约定
```

| 常量 | 值 | 说明 |
|------|----|------|
| `NamingConventionAny` | 0 | 接受任何格式（默认） |
| `NamingConventionSnakeCase` | 1 | snake_case（如 user_id） |
| `NamingConventionCamelCase` | 2 | camelCase（如 userId） |
| `NamingConventionPascalCase` | 3 | PascalCase（如 UserId） |
| `NamingConventionKebabCase` | 4 | kebab-case（如 user-id） |

## 哈希算法

```go
type HashAlgorithm int // 完整性签名哈希算法
```

| 常量 | 值 | 说明 |
|------|----|------|
| `HashAlgorithmSHA256` | 0 | SHA-256 算法（用于[完整性签名](../security-audit/integrity)） |

`HashAlgorithm` 实现了 `String() string` 方法（返回 `"SHA256"`，未知值返回 `"Unknown"`）。

## 默认值

| 常量 | 值 | 说明 |
|------|----|------|
| `DefaultTimeFormat` | `"2006-01-02T15:04:05Z07:00"` | ISO 8601 时间格式 |
| `DefaultLogPath` | `"logs/app.log"` | 默认日志文件路径 |
| `DefaultMaxSizeMB` | `100` | 默认文件大小限制（MB） |
| `DefaultMaxBackups` | `10` | 默认备份数量 |
| `DefaultMaxAge` | `30 * 24 * time.Hour` | 默认保留天数（30 天） |

## 上下文键

| 常量 | 类型 | 值 |
|------|------|----|
| `ContextKeyTraceID` | `ContextKey` | `"trace_id"` |
| `ContextKeySpanID` | `ContextKey` | `"span_id"` |
| `ContextKeyRequestID` | `ContextKey` | `"request_id"` |

## 错误码

`LoggerError.Code` 字段包含机器可读的错误码字符串，用于精细匹配错误类型。错误码为内部实现细节，建议使用哨兵错误进行匹配。

## 哨兵错误

每个错误码对应一个哨兵错误变量：

```go
var (
    ErrNilConfig          = errors.New("config cannot be nil")
    ErrNilWriter          = errors.New("writer cannot be nil")
    ErrNilFilter          = errors.New("filter cannot be nil")
    ErrNilLogger          = errors.New("logger cannot be nil")
    ErrNilHook            = errors.New("hook cannot be nil")
    ErrNilExtractor       = errors.New("context extractor cannot be nil")
    ErrLoggerClosed       = errors.New("logger is closed")
    ErrWriterNotFound     = errors.New("writer not found")
    ErrInvalidLevel       = errors.New("invalid log level")
    ErrInvalidFormat      = errors.New("invalid log format")
    ErrMaxWritersExceeded = errors.New("maximum writer count exceeded")
    ErrEmptyFilePath      = errors.New("file path cannot be empty")
    ErrPathTooLong        = errors.New("file path too long")
    ErrPathTraversal      = errors.New("path traversal detected")
    ErrNullByte           = errors.New("null byte in input")
    ErrInvalidPath        = errors.New("invalid file path")
    ErrSymlinkNotAllowed  = errors.New("symlinks not allowed")
    ErrHardlinkNotAllowed = errors.New("hardlinks not allowed")
    ErrOverlongEncoding   = errors.New("UTF-8 overlong encoding detected")
    ErrMaxSizeExceeded    = errors.New("maximum size exceeded")
    ErrMaxBackupsExceeded = errors.New("maximum backup count exceeded")
    ErrBufferSizeTooLarge = errors.New("buffer size too large")
    ErrInvalidPattern     = errors.New("invalid regex pattern")
    ErrEmptyPattern       = errors.New("pattern cannot be empty")
    ErrPatternTooLong     = errors.New("pattern length exceeds maximum")
    ErrReDoSPattern       = errors.New("pattern contains dangerous nested quantifiers that may cause ReDoS")
    ErrPatternFailed      = errors.New("failed to add pattern")
    ErrConfigValidation   = errors.New("configuration validation failed")
    ErrWriterAdd          = errors.New("failed to add writer")
    ErrMultipleConfigs    = errors.New("multiple configs provided, expected 0 or 1")
    ErrNilMultiWriter     = errors.New("multiwriter is nil")
)
```

### 配置与记录器错误

以下哨兵错误由记录器配置方法与配置校验返回：

| 错误 | 触发条件 |
|------|----------|
| `ErrNilLogger` | 在 `nil` 记录器上调用配置方法（如 `SetLevel`、`AddWriter`、`AddHook`） |
| `ErrNilHook` | `AddHook` 传入 `nil` 钩子 |
| `ErrNilExtractor` | `AddContextExtractor` 传入 `nil` 提取器 |
| `ErrInvalidLevel` | 级别超出有效范围 `[LevelDebug, LevelFatal]`（如 `SetLevel`、配置校验） |
| `ErrInvalidFormat` | `Config.Format` 不是 `FormatText` 或 `FormatJSON`（配置校验） |
| `ErrConfigValidation` | 配置校验失败时返回（如 `OutputTarget.Type` 不是受支持的输出类型） |

### 错误检查

其中 `ErrNilConfig` 与 `ErrWriterAdd` 为兼容保留的哨兵错误：当前 API 不会直接返回它们，但仍可通过 `errors.Is` 匹配携带对应错误码（`NIL_CONFIG`/`WRITER_ADD`）的 `LoggerError`。

```go
if errors.Is(err, dd.ErrLoggerClosed) {
    // 日志记录器已关闭
}

if errors.Is(err, dd.ErrPathTraversal) {
    // 检测到路径遍历攻击
}
```

## 错误类型

### LoggerError

`LoggerError` 是 DD 内部错误的标准承载类型，包含机器可读错误码、消息、原因与上下文。

```go
type LoggerError struct {
    Code    string
    Message string
    Cause   error
    Context map[string]any
}
```

| 方法 | 签名 | 说明 |
|------|------|------|
| `Error` | `() string` | 格式化为 `[Code] Message: Cause`（无 Cause 时省略后段） |
| `Unwrap` | `() error` | 返回 `Cause`，供 `errors.Is`/`errors.As` 链式匹配 |
| `Is` | `(target error) bool` | 按 `Code` 匹配对应哨兵错误（如 `ErrLoggerClosed`），支持 `errors.Is` |
| `WithContext` | `(key string, value any) *LoggerError` | 返回附加上下文键值的副本（不改原错误） |
| `WithField` | `(key string, value any) *LoggerError` | `WithContext` 的别名（日志字段语义） |

```go
// LoggerError 包含错误码、消息、原因和上下文
// 通过 errors.Is 检查哨兵错误
if errors.Is(err, dd.ErrLoggerClosed) {
    // 日志记录器已关闭
}
```

### WriterError

`WriterError` 表示单个 Writer 的写入错误，标记出错 Writer 在 [MultiWriter](../output-integration/writers) 中的下标。

```go
type WriterError struct {
    Index  int
    Writer io.Writer
    Err    error
}
```

| 方法 | 签名 | 说明 |
|------|------|------|
| `Error` | `() string` | 形如 `writer[i]: <err>` |
| `Unwrap` | `() error` | 返回 `Err`，供 `errors.Is` 链式匹配 |

### MultiWriterError

`MultiWriterError` 聚合一次 `Write` 中多个 Writer 的错误。

```go
type MultiWriterError struct {
    Errors []WriterError
}
```

| 方法 | 签名 | 说明 |
|------|------|------|
| `Error` | `() string` | 单条错误直接返回；多条拼接为 `multiple writer errors: [...]` |
| `Unwrap` | `() []error` | 返回全部底层错误，供 `errors.As`/`errors.Is` 匹配 |
| `HasErrors` | `() bool` | 是否收集到错误 |
| `ErrorCount` | `() int` | 错误数量 |
| `FirstError` | `() error` | 第一条错误（`*WriterError`），无则 `nil` |

## 下一步

- [包函数](./functions) -- 错误处理函数
- [安全过滤](../security-audit/security) -- 路径安全验证
- [钩子系统](../core/hooks) -- OnError 钩子
