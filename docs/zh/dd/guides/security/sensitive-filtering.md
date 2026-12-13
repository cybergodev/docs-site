---
sidebar_label: "敏感数据过滤"
title: "敏感数据过滤 - CyberGo DD | 自动脱敏配置指南"
description: "CyberGo DD 敏感数据过滤配置指南：内置过滤模式（密码、API Key、信用卡、SSN、JWT 等）、自定义正则模式与 ReDoS 防护、五个安全等级、行业合规预设（HIPAA、PCI-DSS、政府标准）及过滤统计监控，构建合规的日志脱敏方案。"
sidebar_position: 2
---

# 敏感数据过滤

> 📖 **使用教程** · 完整 API 签名见 [安全过滤 - SensitiveDataFilter](../../api-reference/security-audit/security)

DD 内置敏感数据自动过滤，在日志写入前将密码、API Key、信用卡号等敏感信息替换为 `[REDACTED]`，防止敏感数据泄露到日志中。

## 快速启用

```go
cfg := dd.DefaultConfig()
cfg.Security = dd.DefaultSecurityConfig() // 基础过滤（DefaultConfig 默认已含，此处显式强调）
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer logger.Close()

// password 字段自动脱敏
logger.InfoWith("用户登录",
    dd.String("username", "alice"),
    dd.String("password", "s3cr3t123"),    // 输出：password=[REDACTED]
)
```

## 内置过滤模式

`DefaultSecurityConfig()` 启用基础过滤，覆盖以下敏感信息：

| 类别 | 匹配目标 |
|------|----------|
| 密码 | `password`、`passwd`、`pwd` 等字段 |
| API Key | `api_key`、`apikey`、`access_token` 等 |
| 信用卡 | Visa、MasterCard 等卡号格式 |
| SSN | 美国社会安全号码格式 |
| 电话号码 | 全球电话号码格式（含国际格式） |

`SecurityConfigForLevel(dd.SecurityLevelStandard)` 使用**全量模式集**（含基础全部，再加以下常见类别）：

| 类别 | 匹配目标 |
|------|----------|
| 邮箱 | email 地址格式 |
| IP 地址 | IPv4/IPv6 地址 |
| JWT Token | 三段式 JWT（`eyJ…payload…签名`）格式 |
| 数据库连接 URL | `mysql://user:pass@host` 等连接串整体（含凭据） |

:::info 模式覆盖范围
上表仅列出常见类别示例，完整差异以源码 `internal/patterns.go` 中各模式的 Basic 标志位为准。`DefaultSecurityConfig()`（基础集）实际内置 **38** 条模式，涵盖 AWS 密钥、Stripe/GitHub/Slack 令牌、Log4Shell 等；行业预设更高：`HealthcareConfig()` 73 条、`FinancialConfig()` 74 条、`GovernmentConfig()` 75 条。注意：IBAN 与多国税务号（ABN/NZ-IRD/RUT/CPF/RFC）属于**全量集与行业预设**，不在基础集内。完整模式集见源码 `internal/patterns.go`。
:::

## 自定义过滤模式

### 添加自定义模式

```go
filter := dd.NewEmptySensitiveDataFilter()

// 添加自定义正则模式（内置 ReDoS 防护）
_ = filter.AddPattern(`(?i)credit_card\s*[:=]\s*\d+`)
_ = filter.AddPattern(`(?i)phone\s*[:=]\s*\d{11}`)

cfg := dd.DefaultConfig()
cfg.Security = &dd.SecurityConfig{
    SensitiveFilter: filter,
}
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer logger.Close()
```

### 从零创建自定义过滤器

```go
filter, err := dd.NewCustomSensitiveDataFilter(
    `(?i)secret_key\s*[:=]\s*\S+`,
    `(?i)private_token\s*[:=]\s*\S+`,
)
if err != nil {
    log.Fatal(err) // 正则表达式安全性验证失败
}
```

:::warning ReDoS 防护
`NewCustomSensitiveDataFilter` 内置 ReDoS 验证。避免嵌套量词模式（如 `(a{1,1000})+`）——`AddPattern` 会拒绝此类模式并返回错误。
:::

## 安全等级

DD 提供五个安全等级，每个等级有对应的预置配置：

```go
// 按等级获取配置
cfg := dd.SecurityConfigForLevel(dd.SecurityLevelStandard)
```

| 等级 | 说明 | 适用场景 |
|------|------|----------|
| `SecurityLevelDevelopment` | 最宽松 | 本地开发 |
| `SecurityLevelBasic` | 基础过滤 | 测试环境 |
| `SecurityLevelStandard` | 标准过滤 | 一般生产环境 |
| `SecurityLevelStrict` | 严格过滤 | 高安全要求 |
| `SecurityLevelParanoid` | 最严格 | 金融/医疗等敏感行业 |

## 行业合规预设

DD 提供三种行业合规配置。三者都以 `SecurityConfigForLevel(dd.SecurityLevelStandard)` 的全量模式集为基础，而 ICD-10、MRN、SWIFT、CVV、护照号、驾照号等类别模式**已包含在基础或全量集中**——行业预设的真实增强是以下三类：

1. **引号分隔变体** -- 基础/全量集的上下文模式匹配 `key: value`、`key=value` 等分隔形态，不匹配 JSON/YAML 中带引号的 `"mrn": "x"`；预设将相关模式扩展为同样匹配引号分隔形态
2. **新增上下文键** -- 覆盖行业特有的字段名（见下）
3. **无上下文变体** -- 个别模式放宽上下文要求（见下）

### HIPAA（医疗行业）

```go
cfg := dd.HealthcareConfig()
```

73 条模式（全量 69 + 附加 4）。附加部分：ICD-10 与 MRN 的引号分隔变体、`patient_identifier`/`patient_code` 上下文键模式（HICN 形态已由全量集覆盖）。

### PCI-DSS（金融支付）

```go
cfg := dd.FinancialConfig()
```

74 条模式（全量 69 + 附加 5）。附加部分：SWIFT 与 CVV/CVC 的引号分隔变体、`account_number`/`bank_account`/`acct_no` 与 `routing_number`/`aba` 上下文键模式（IBAN 已在全量集）。

### 政府标准

```go
cfg := dd.GovernmentConfig()
```

75 条模式（全量 69 + 附加 6）。附加部分：护照号与驾照号的引号分隔变体、无上下文纯数字 SIN 变体、`case_number`/`file_number`/`docket` 上下文键模式（EIN、英国国民保险号已在全量集）。

### 完整示例

```go
// 医疗系统：使用 HIPAA 合规配置
cfg := dd.DefaultConfig()
cfg.Format = dd.FormatJSON
cfg.Security = dd.HealthcareConfig()
cfg.Targets = []dd.OutputTarget{
    dd.FileOutput("logs/hipaa-audit.json"),
}
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer logger.Close()

// 含敏感信息的日志消息自动脱敏
logger.Info("患者记录 mrn=MRN123456 diagnosis=J18.9 已更新")
// 消息中的 MRN 和 ICD-10 编码匹配模式会被脱敏

// 结构化字段根据键名敏感度过滤
logger.InfoWith("用户登录",
    dd.String("password", "s3cr3t123"),    // → [REDACTED]（键名敏感）
    dd.String("department", "内科"),         // 正常输出
)
```

## 过滤统计

监控过滤器的运行状态：

```go
filter := dd.NewSensitiveDataFilter()
stats := filter.GetFilterStats()
fmt.Printf("活跃 goroutines: %d\n", stats.ActiveGoroutines)
fmt.Printf("过滤模式数：%d\n", stats.PatternCount)
fmt.Printf("总脱敏次数：%d\n", stats.TotalRedactions)
fmt.Printf("超时次数：%d\n", stats.TotalTimeouts)
```

## 禁用过滤

```go
// 使用 Development 安全等级（无敏感数据过滤）
cfg := dd.DefaultConfig()
cfg.Security = dd.SecurityConfigForLevel(dd.SecurityLevelDevelopment)
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}

// 或手动设置空的 SensitiveFilter
cfg = dd.DefaultConfig()
cfg.Security = &dd.SecurityConfig{
    SensitiveFilter: nil,
}
logger, err = dd.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer logger.Close()
```

:::warning 默认启用过滤
`DefaultConfig()` 默认启用基础敏感数据过滤（`DefaultSecurityConfig()`）。不设置 `Security` 字段时，也会使用默认安全配置。如需禁用过滤，必须显式设置 `SensitiveFilter` 为 `nil`。
:::

## 下一步

- [字段验证](./field-validation) -- 键名规范与注入防护
- [完整性签名](./integrity) -- HMAC 防篡改
- [行业合规配置](./compliance) -- HIPAA/PCI-DSS 详解
- [API 参考 - Security](../../api-reference/security-audit/security) -- 安全 API 完整文档
- [生产检查清单](./production-checklist) -- 上线前检查
