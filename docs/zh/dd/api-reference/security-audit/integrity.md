---
sidebar_label: "完整性签名"
title: "完整性签名 - CyberGo DD | IntegritySigner"
description: "CyberGo DD 完整性签名完整 API 文档，支持 HMAC-SHA256 算法签名、序列号递增追踪与完整性校验机制，检测日志条目是否被篡改，提供 IntegritySigner 签名器与 Verify 验证器，适用于安全审计与日志防篡改场景。"
sidebar_position: 4
---

# 完整性签名

DD 提供基于 HMAC 的日志完整性签名机制，可验证日志条目未被篡改。

## IntegritySigner

日志条目签名器，支持 HMAC 签名和单调序列号追踪（用于事后检测条目丢失/重放，调用方需自行比对序列号）。

### 创建

```go
func NewIntegritySigner(cfg IntegrityConfig) (*IntegritySigner, error)
```

使用传入的 `IntegrityConfig` 创建签名器。可用 `DefaultIntegrityConfigSafe()` 生成密码学安全的随机密钥。

返回错误的情况：`SecretKey` 少于 32 字节，或 `HashAlgorithm` 不受支持。

::: warning 密钥安全
`NewIntegritySigner` 会**复制**传入的 `SecretKey` 并立即将原 `cfg.SecretKey` 清零（防止密钥材料残留在两处内存），因此传入的配置无法复用创建第二个签名器——需要多个签名器时对配置调用 `IntegrityConfig.Clone()` 或重新生成密钥。调用方仍应避免在日志或序列化中暴露原始密钥。
:::

```go
// 安全创建（推荐用于生产）
cfg, err := dd.DefaultIntegrityConfigSafe()
if err != nil {
    log.Fatal(err)
}
signer, err := dd.NewIntegritySigner(cfg)
if err != nil {
    log.Fatal(err)
}

// 自定义配置（复用上方变量时用赋值而非短声明）
cfg = dd.IntegrityConfig{
    SecretKey:        []byte("my-secret-key-that-is-at-least-32b!"),
    HashAlgorithm:    dd.HashAlgorithmSHA256,
    IncludeTimestamp: true,
    IncludeSequence:  true,
}
signer, err = dd.NewIntegritySigner(cfg)
if err != nil {
    log.Fatal(err)
}
```

### 签名方法

#### Sign

```go
func (s *IntegritySigner) Sign(message string) string
```

为日志消息生成 HMAC 签名。线程安全，可并发调用。

```go
sig := signer.Sign("用户登录 admin 192.168.1.1")
// → "[SIG:1713456789000000000:1:base64signature...]"
```

#### SignFields

```go
func (s *IntegritySigner) SignFields(message string, fields []Field) string
```

为带字段的消息生成签名，签名包含消息和所有字段值。线程安全，可并发调用。

```go
sig := signer.SignFields("用户登录", []dd.Field{
    dd.String("user", "admin"),
    dd.String("ip", "192.168.1.1"),
})
```

:::warning SignFields 与 Verify 的配合条件
`SignFields` 对 `message|key=value|...` 整体签名，而 `Verify` 用条目中签名前的**整行文本**重建负载。因此 `SignFields` 的输出只有在外发行恰好等于被签名负载（消息后直接跟 `|key=value`，无额外时间戳/级别等格式化前缀）时才能通过 `Verify`。需要验证的场景，推荐先把整行格式化好再调用 `Sign`；`SignFields` 仅用于验证方按相同方式重建负载的场合。
:::

### 验证方法

#### Verify

```go
func (s *IntegritySigner) Verify(entry string) (*LogIntegrity, error)
```

验证日志条目的完整性。线程安全，可并发调用。条目中找不到签名时返回 `Valid=false`（`Message` 为整个条目，不返回错误）；另兼容仅含 base64 签名、无时间戳/序列号元数据的旧版签名格式。

```go
integrity, err := signer.Verify(signedEntry)
if err != nil {
    // 验证出错（如 signer 为 nil）
}
if !integrity.Valid {
    // 签名无效：签名不匹配或格式错误
}
if integrity.Sequence != expectedSeq {
    // 序列号不连续：可能有条目被删除
}
```

### 其他方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `GetSequence` | `() uint64` | 当前序列号 |
| `ResetSequence` | `()` | 重置序列号 |
| `Stats` | `() IntegrityStats` | 签名统计 |

## IntegrityConfig

签名配置。

```go
type IntegrityConfig struct {
    SecretKey        []byte        // HMAC 密钥（SHA-256 要求 ≥ 32 字节；务必妥善保管并定期轮换）
    HashAlgorithm    HashAlgorithm // 哈希算法（默认 SHA256）
    IncludeTimestamp bool          // 签名包含时间戳
    IncludeSequence  bool          // 签名包含单调递增的序列号（Verify 结果携带该序列号，调用方需自行追踪以检测重放/重排）
    SignaturePrefix  string        // 签名前缀（默认 "[SIG:"；为空时由 NewIntegritySigner 填充默认值）
}
```

### 安全创建

```go
func DefaultIntegrityConfigSafe() (IntegrityConfig, error)
```

安全创建默认配置（自动生成 32 字节密码学安全随机密钥，默认启用时间戳与序列号）。密钥生成失败时返回错误而非 panic。推荐生产使用。

### 方法

| 方法 | 签名 | 说明 |
|------|------|------|
| `Validate` | `() error` | 验证配置合法性（`SecretKey` 须 ≥ 32 字节；`HashAlgorithm` 须为支持的算法） |
| `Clone` | `() IntegrityConfig` | 深拷贝配置（`SecretKey` 复制为新切片） |
| `MarshalJSON` | `() ([]byte, error)` | JSON 序列化（密钥本身**不**参与序列化，仅输出 `secretKeyLength`） |

```go
cfg, err := dd.DefaultIntegrityConfigSafe()
if err != nil {
    log.Fatal(err)
}
signer, err := dd.NewIntegritySigner(cfg)
if err != nil {
    log.Fatal(err)
}
```

## LogIntegrity

`LogIntegrity` 是日志完整性验证结果，由 `Verify` 方法返回。

```go
type LogIntegrity struct {
    Valid     bool       // 签名是否有效
    Timestamp time.Time  // 签名时间戳
    Sequence  uint64     // 序列号
    Message   string     // 原始消息
}
```

## IntegrityStats

`IntegrityStats` 是签名统计数据，由 `Stats` 方法返回。

```go
type IntegrityStats struct {
    Sequence         uint64 // 当前序列号
    Algorithm        string // 算法名称
    IncludeTimestamp bool   // 是否包含时间戳
    IncludeSequence  bool   // 是否包含序列号
}
```

## HashAlgorithm

| 常量 | 说明 |
|------|------|
| `HashAlgorithmSHA256` | SHA-256 算法 |

实现了 `String()` 方法，返回算法名称。

## 完整示例

### 日志签名流程

```go
cfg, err := dd.DefaultIntegrityConfigSafe()
if err != nil {
    log.Fatal(err)
}
signer, err := dd.NewIntegritySigner(cfg)
if err != nil {
    log.Fatal(err)
}

// 签名日志
message := "用户登录"
signature := signer.Sign(message)

// 存储带签名的日志条目
logEntry := message + signature

// 验证日志
result, err := signer.Verify(logEntry)
if err != nil {
    fmt.Println("完整性验证失败：", err)
} else if result.Valid {
    fmt.Printf("验证通过 - 序列号：%d\n", result.Sequence)
}
```

### 审计集成

```go
cfg, err := dd.DefaultIntegrityConfigSafe()
if err != nil {
    log.Fatal(err)
}
signer, err := dd.NewIntegritySigner(cfg)
if err != nil {
    log.Fatal(err)
}

auditCfg := dd.DefaultAuditConfig()
auditCfg.IntegritySigner = signer
audit, _ := dd.NewAuditLogger(auditCfg)
defer audit.Close()

// 审计日志自动签名
audit.Log(dd.AuditEvent{
    Type:     dd.AuditEventSecurityViolation,
    Message:  "SQL 注入尝试",
    Severity: dd.AuditSeverityCritical,
    Metadata: map[string]any{"input": "' OR 1=1"},
})

// 验证审计日志
stats := signer.Stats()
fmt.Printf("算法：%s, 序列号：%d\n", stats.Algorithm, stats.Sequence)
```

## 下一步

- [审计日志](./audit) -- AuditLogger 详解
- [安全过滤](./security) -- 敏感数据过滤
- [常量与错误](../core/constants) -- 错误码
