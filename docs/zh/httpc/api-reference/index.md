---
sidebar_label: "概览"
title: "API 参考 - CyberGo HTTPC | API 总索引"
description: "HTTPC API 参考总索引：包级函数与客户端方法、36 个 WithXxx 请求选项、Result 响应类型、Config 配置与五种预设、七个内置中间件、SessionManager 会话管理、Digest 认证、文件下载与错误类型的完整模块导航与符号地图。"
sidebar_position: 10
---

# API 参考

API 参考是 `github.com/cybergodev/httpc` 全部导出符号的逐项参考，按模块组织为 14 个详情页：36 个请求选项函数、五种配置预设、7 个内置中间件、Digest 认证辅助函数、完整下载支持、会话管理与错误分类。

## 核心架构

HTTPC 采用双层设计：Layer 1 的方法 API 是轻量封装，实际执行请求的是 Layer 2 的内部引擎；配置了中间件时，请求先经过 `MiddlewareFunc` 洋葱链，再由链尾的终端处理器交给引擎。

```text
HTTPC 双层架构
├── Layer 1  方法 API（轻量封装）
│     包级函数 httpc.Get/Post/... + Client 方法 + 请求选项 → Result
│
└── Layer 2  Handler 管线 + 内部引擎
      MiddlewareFunc(Handler) 洋葱链（New() 时经 Chain 一次性组装）
      → 每个请求执行这条链 → 终端处理器转发给内部引擎
      → 未配置中间件时直连引擎（快速路径）
```

## 模块导航

### 核心

| 模块 | 说明 |
|------|------|
| [包级函数与客户端方法](./core/functions) | Get/Post/Put/Patch/Delete 等包级函数、客户端方法和辅助函数 |
| [配置](./client-config/config) | Config 结构体、五种预设配置、验证函数和 Cookie 安全 |
| [接口](./types/interfaces) | Client、Doer、DomainClienter、RetryPolicy 等核心接口 |
| [Result](./core/result) | Result、RequestInfo、ResponseInfo、RequestMeta 类型和所有方法 |
| [处理器](./handler/handler-chain) | Handler 管线、MiddlewareFunc 洋葱链、Chain 组合器与 Mutator 契约 |
| [变更器](./handler/mutators) | RequestMutator/ResponseMutator 的读写方法与类型断言 |

### 请求与响应

| 模块 | 说明 |
|------|------|
| [请求选项](./core/options) | 36 个 WithXxx 请求选项函数（请求头、请求体、认证、Cookie、回调、包级路由等） |
| [内置中间件](./client-config/middleware) | Chain 组合、7 个内置中间件工厂和审计事件类型 |
| [错误类型](./types/errors) | ClientError、12 种 ErrorType 枚举和 32 个错误变量 |

### 进阶功能

| 模块 | 说明 |
|------|------|
| [域名客户端](./client-config/domain-client) | DomainClient 创建、HTTP 方法、下载方法和 URL 拼接规则 |
| [会话管理](./client-config/session) | SessionManager 的 Cookie/请求头管理和安全验证 |
| [Digest 认证](./client-config/digest-auth) | RFC 7616 无状态辅助函数：解析挑战、计算 Authorization、生成 cnonce |
| [文件下载](./client-config/download) | 下载函数、DownloadConfig、断点续传和安全保护 |
| [常量与类型](./types/constants) | BodyKind 枚举、FormData/FileData/StreamFileData 和审计上下文键 |

## API 地图

按符号类型分组的索引，覆盖 `github.com/cybergodev/httpc` 包的全部导出符号：类型、函数、常量与错误变量逐项列出（成组的枚举与 `Default*Config()` 构造函数按类聚拢在一行），逐项说明见链接的详情页。

### 客户端与包级函数

| 符号 | 说明 |
|------|------|
| [`New`](./core/functions#new) / [`NewDefault`](./core/functions#newdefault) | 创建客户端（自定义 / 默认配置） |
| [`Get`](./core/functions#get) / `Post` / `Put` / `Patch` / `Delete` / `Head` / `Options` / [`Request`](./core/functions#request) | 包级 HTTP 方法（共享内部默认客户端） |
| [`Download`](./core/functions#download) | 统一文件下载入口（包级函数 / Client / DomainClient 同名同签名） |
| [`SetDefaultClient`](./core/functions#setdefaultclient) / [`CloseDefaultClient`](./core/functions#closedefaultclient) | 默认客户端替换与关闭 |
| [`CloseRoutedClients`](./core/functions#closeroutedclients) | 关闭全部包级路由客户端（由 `WithProxy`/`WithSystemProxy`/`WithTLSFingerprint` 创建并缓存） |
| [`NewDomain`](./core/functions#newdomain) / [`NewDomainDefault`](./core/functions#newdomaindefault) | 创建域名客户端 |
| [`SetSecurityWarnOutput`](./core/functions#setsecuritywarnoutput) | 安全警告输出重定向 |
| [`FormatBytes`](./core/functions#formatbytes) / [`FormatSpeed`](./core/functions#formatspeed) | 字节数 / 速率格式化 |

### 请求选项（36 个）

| 分组 | 选项 |
|------|------|
| 请求头（3） | `WithHeader`、`WithHeaderMap`、`WithUserAgent` |
| 认证（3） | `WithBasicAuth`、`WithBearerToken`、`WithAuthFunc` |
| 请求体（9） | `WithJSON`、`WithXML`、`WithForm`、`WithFormData`、`WithFile`、`WithFileStream`、`WithFileFromPath`、`WithBinary`、`WithBody` |
| 查询参数（3） | `WithQuery`、`WithQueryMap`、`WithQueryValues` |
| Cookie（4） | `WithCookies`、`WithCookieMap`、`WithCookieString`、`WithSecureCookie` |
| 请求控制（9） | `WithContext`、`WithTimeout`、`WithNoTimeout`、`WithMaxRetries`、`WithRetryNonIdempotent`、`WithFollowRedirects`、`WithMaxRedirects`、`WithAllowPrivateIPs`、`WithStreamBody` |
| 包级路由（3） | `WithProxy`、`WithSystemProxy`、`WithTLSFingerprint` |
| 回调（2） | `WithOnRequest`、`WithOnResponse` |

全部选项的签名、校验规则，以及各选项覆盖的 Config 默认值，见[请求选项](./core/options)。

### Result 家族

| 分类 | 符号 |
|------|------|
| 类型 | `Result`（17 个 nil 安全方法） |
| 状态与协议 | `StatusCode`、`Proto`、`IsSuccess`、`IsRedirect`、`IsClientError`、`IsServerError` |
| 请求体访问 | `Body`、`RawBody` |
| 解析与保存 | `Unmarshal`、`SaveToFile`、`String` |
| Cookie | `ResponseCookies`、`GetCookie`、`HasCookie`、`RequestCookies`、`GetRequestCookie`、`HasRequestCookie` |
| 子类型 | `RequestInfo`、`ResponseInfo`、`RequestMeta`（含 `ProxyURL` 代理字段） |

详见 [Result](./core/result)。

### 配置

| 分类 | 符号 |
|------|------|
| 主类型 | `Config`（含 `Timeouts` / `Connection` / `Security` / `Retry` / `Middleware` / `Defaults` 六组，及 `MaxRoutedClients` 路由缓存容量） |
| 子配置类型 | `TimeoutConfig`、`ConnectionConfig`、`SecurityConfig`、`RetryConfig`、`MiddlewareConfig`、`RequestDefaults` |
| 预设（5 个） | `DefaultConfig`、`SecureConfig`、`PerformanceConfig`、`TestingConfig`、`MinimalConfig` |
| 校验与输出 | `ValidateConfig`、`Config.String` |
| 路由缓存 | `Config.MaxRoutedClients`、`DefaultMaxRoutedClients` |
| Cookie 安全 | `CookieSecurityConfig`、`DefaultCookieSecurityConfig`、`StrictCookieSecurityConfig` |
| 下载配置 | `DownloadConfig`、`DefaultDownloadConfig`、`DownloadResult`、`DownloadProgressCallback`、`ChecksumAlgorithm` |
| 会话配置 | `SessionConfig`、`DefaultSessionConfig`、`NewSessionManager`、`NewSessionManagerDefault` |

详见 [配置](./client-config/config)、[文件下载](./client-config/download)、[会话管理](./client-config/session)。

### Handler、中间件与变更器

| 分类 | 符号 |
|------|------|
| 管线类型 | `Handler`、`MiddlewareFunc`、`Chain` |
| 中间件工厂（7 个） | `LoggingMiddleware`、`RecoveryMiddleware`、`RequestIDMiddleware`、`TimeoutMiddleware`、`HeaderMiddleware`、`MetricsMiddleware`、`AuditMiddleware` |
| 中间件配置 | `LoggingConfig`、`RequestIDConfig`、`TimeoutMiddlewareConfig`、`HeaderConfig`、`MetricsConfig`、`AuditConfig`，以及各自的 `DefaultLoggingConfig`、`DefaultRequestIDConfig`、`DefaultTimeoutMiddlewareConfig`、`DefaultHeaderConfig`、`DefaultMetricsConfig`、`DefaultAuditConfig` |
| 变更器 | `RequestMutator`、`ResponseMutator`（中间件读写接口），以及只读/只写分体别名 `RequestReader`、`RequestWriter`、`ResponseReader`、`ResponseWriter` |

详见 [处理器](./handler/handler-chain)、[内置中间件](./client-config/middleware)、[变更器](./handler/mutators)。

### 接口与类型

| 分类 | 符号 |
|------|------|
| 核心接口 | `Client`、`Doer`、`DomainClienter`、`RetryPolicy`、`DrainCloser`（优雅关闭能力接口） |
| 选项类型 | `RequestOption`（接口）、`RequestOptionFunc`（函数适配器） |
| 类型别名 | `ClientError`、`ErrorType`、`CertificatePinner`、`ProxyStrategy` |
| 证书固定 | `NewSPKIHashPinner`、`NewPublicKeyPinner`、`NewCertificatePinnerChain` |
| 会话与域名 | `SessionManager`、`DomainClient`（建议通过 `DomainClienter` 接口使用） |
| 认证辅助 | `DigestChallenge`、`ParseWWWAuthenticate`、`BuildDigestAuthorization`、`NewDigestCNonce` |
| 数据类型 | `FormData`、`FileData`、`StreamFileData`、`AuditEvent` |

详见 [接口](./types/interfaces)、[域名客户端](./client-config/domain-client)、[会话管理](./client-config/session)、[常量与类型](./types/constants)。

### 错误与常量

| 分类 | 符号 |
|------|------|
| 错误类型 | `ClientError`、`ErrorType`（12 种错误类别枚举：`ErrorTypeUnknown`、`ErrorTypeNetwork`、`ErrorTypeTimeout`、`ErrorTypeContextCanceled`、`ErrorTypeResponseRead`、`ErrorTypeTransport`、`ErrorTypeRetryExhausted`、`ErrorTypeTLS`、`ErrorTypeCertificate`、`ErrorTypeDNS`、`ErrorTypeValidation`、`ErrorTypeHTTP`） |
| 哨兵错误（32 个） | `ErrClientClosed`、`ErrNilConfig`、`ErrInvalidHeader`、`ErrInvalidTimeout`、`ErrInvalidRetry`、`ErrInvalidMaxRedirects`、`ErrInvalidCredentials`、`ErrInvalidConnection`、`ErrInvalidSecurity`、`ErrInvalidMiddleware`、`ErrInvalidUserAgent`、`ErrInvalidMaxRoutedClients`、`ErrEmptyFilePath`、`ErrFileExists`、`ErrResponseBodyEmpty`、`ErrResponseBodyTooLarge`、`ErrStreamBodyRequiresDownload`、`ErrDownloadInProgress`、`ErrNilDownloadConfig`、`ErrProxyConnectionFailed`、`ErrNilClient`、`ErrForeignClient`、`ErrRoutingOptionScope`、`ErrNilSessionManager`、`ErrMiddlewareContract`、`ErrNilBody`、`ErrInvalidBodyKind`、`ErrInvalidQuery`、`ErrInvalidCookie`、`ErrNilAuthFunc`、`ErrInvalidDigestChallenge`、`ErrInvalidDigestInput` |
| BodyKind（6 常量） | `BodyAuto`、`BodyJSON`、`BodyXML`、`BodyForm`、`BodyBinary`、`BodyMultipart` |
| 其他常量 | `ProxyStrategyRoundRobin` / `ProxyStrategyRandom`、`DefaultMaxRoutedClients`、校验和 `ChecksumSHA256` / `ChecksumSHA1` / `ChecksumSHA512` / `ChecksumMD5`、审计上下文键 `SourceIPKey` / `UserIDKey` |

详见 [错误类型](./types/errors)、[常量与类型](./types/constants)。

## 快速参考

### 创建客户端

```go
client, err := httpc.NewDefault()             // 默认配置
client, err := httpc.New(httpc.SecureConfig()) // 安全预设
client, err := httpc.New(customConfig)         // 自定义配置
```

### 发送请求

```go
// 包级函数
result, err := httpc.Get(url, options...)

// 客户端方法
result, err := client.Get(url, options...)

// 带上下文
result, err := client.Request(ctx, "GET", url, options...)
```

### 处理响应

```go
result.StatusCode()           // 状态码
result.Body()                 // 响应体（字符串）
result.RawBody()              // 响应体（字节）
result.Unmarshal(&data)       // JSON 解析
result.IsSuccess()            // 是否 2xx
result.Meta.Duration          // 请求耗时
result.Meta.Attempts          // 总尝试次数（含首次）
```

## 版本兼容性

- **Go 版本**：要求 Go 1.27 及以上（`go.mod` 声明 `go 1.27`）。
- **导入路径**：`github.com/cybergodev/httpc`（包名 `httpc`，无需别名）。
- **直接依赖**：7 个直接模块，均无条件参与编译（不存在按功能裁剪的构建标签；平台差异经 `GOOS` 选择文件，如 `internal/engine/errors_unix.go`）。`golang.org/x/net` 与 `golang.org/x/sys` 服务标准路径；brotli / compress / uTLS / tls-client / fhttp 服务于传输层指纹路径——导入本包即会把它们编译进依赖图，未启用 `Security.TLSFingerprint` 时只是不参与运行。
- **API 状态**：当前全部导出符号均无 `Deprecated` 标记，处于活跃维护状态。
