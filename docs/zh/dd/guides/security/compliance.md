---
sidebar_label: "行业合规配置"
title: "行业合规配置 - CyberGo DD | HIPAA PCI-DSS 政府标准"
description: "CyberGo DD 行业合规日志配置专题：HIPAA 医疗、PCI-DSS 金融支付与政府安全标准的额外敏感数据过滤规则（ICD-10、SWIFT、护照号等）、审计日志与完整性签名要求、日志保留与轮换策略，附完整 Go 配置示例与三行业合规维度对比。"
sidebar_position: 6
---

# 行业合规配置

DD 提供三种行业合规预置配置，覆盖医疗、金融和政府领域的敏感数据保护要求。

## HIPAA 医疗合规

### 适用场景

- 电子健康记录（EHR）系统
- 医院信息管理系统
- 远程医疗平台
- 医疗数据研究平台

### 过滤规则

`HealthcareConfig()` 以全量模式集为基础，附加 4 条模式：ICD-10 与 MRN 的 JSON/YAML 引号分隔变体、`patient_identifier`/`patient_code` 上下文键模式。各行业预设的**真实增量**（引号变体 / 新增上下文键 / 无上下文变体）统一记录在 [敏感数据过滤 · 行业合规预设](./sensitive-filtering#行业合规预设)，此处不再重复维护清单，避免双源漂移。

### 配置示例

```go
func NewHIPAACompliantLogger() (*dd.Logger, error) {
    cfg := dd.DefaultConfig()
    cfg.Level = dd.LevelInfo
    cfg.Format = dd.FormatJSON
    cfg.Security = dd.HealthcareConfig()
    cfg.Targets = []dd.OutputTarget{
        dd.FileOutput("logs/hipaa-audit.json"),
    }
    return dd.New(cfg)
}
```

### 审计要求

```go
// HIPAA 要求：安全事件审计 + 完整性保护
integrityCfg, _ := dd.DefaultIntegrityConfigSafe()
signer, _ := dd.NewIntegritySigner(integrityCfg)

auditFile, _ := os.OpenFile("logs/hipaa-audit.json", os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0600)
auditLogger, _ := dd.NewAuditLogger(dd.AuditConfig{
    Enabled:          true,
    Output:           auditFile,
    JSONFormat:       true,
    IncludeTimestamp: true,
    BufferSize:       2000,
    MinimumSeverity:  dd.AuditSeverityInfo,
    IntegritySigner:  signer,
})
```

## PCI-DSS 金融合规

### 适用场景

- 在线支付系统
- 信用卡处理服务
- 银行核心系统
- 电商交易平台

### 过滤规则

`FinancialConfig()` 以全量模式集为基础，附加 5 条模式：SWIFT 与 CVV/CVC 的引号分隔变体、`account_number`/`bank_account`/`acct_no` 与 `routing_number`/`aba` 上下文键模式（IBAN 已在全量集）。模式明细统一见 [敏感数据过滤 · 行业合规预设](./sensitive-filtering#行业合规预设)。

### 配置示例

```go
func NewPCICompliantLogger() (*dd.Logger, error) {
    cfg := dd.DefaultConfig()
    cfg.Level = dd.LevelInfo
    cfg.Format = dd.FormatJSON
    cfg.Security = dd.FinancialConfig()
    cfg.Targets = []dd.OutputTarget{
        dd.FileOutput("logs/pci-audit.json"),
    }
    return dd.New(cfg)
}
```

### 日志保留策略

```go
fwCfg := dd.DefaultFileWriterConfig()
fwCfg.MaxSizeMB = 100    // 单文件 100MB
fwCfg.MaxAge = 365 * 24 * time.Hour // 保留 1 年（PCI-DSS 要求）
fwCfg.MaxBackups = 50    // 按实际日志量核算 MaxBackups×MaxSizeMB 是否覆盖保留期
fwCfg.Compress = true    // 压缩旧文件节省空间

fw, _ := dd.NewFileWriter("logs/pci-audit.json", fwCfg)

cfg := dd.DefaultConfig()
cfg.Level = dd.LevelInfo
cfg.Format = dd.FormatJSON
cfg.Security = dd.FinancialConfig()
cfg.Targets = []dd.OutputTarget{dd.CustomOutput(fw)}
logger, _ := dd.New(cfg)
```

## 政府标准

### 适用场景

- 政务信息系统
- 公共服务平台
- 社保管理系统
- 税务处理系统

### 过滤规则

`GovernmentConfig()` 以全量模式集为基础，附加 6 条模式：护照号与驾照号的引号分隔变体、无上下文纯数字 SIN 变体、`case_number`/`file_number`/`docket` 上下文键模式（EIN、英国国民保险号已在全量集）。模式明细统一见 [敏感数据过滤 · 行业合规预设](./sensitive-filtering#行业合规预设)。

### 配置示例

```go
func NewGovernmentLogger() (*dd.Logger, error) {
    cfg := dd.DefaultConfig()
    cfg.Level = dd.LevelInfo
    cfg.Format = dd.FormatJSON
    cfg.Security = dd.GovernmentConfig()
    cfg.Targets = []dd.OutputTarget{
        dd.FileOutput("logs/gov-audit.json"),
    }
    return dd.New(cfg)
}
```

## 合规对比

下表中「额外过滤模式数」是库能力；日志保留、加密传输、审计制度属于**合规流程要求**，需在存储与传输层另行实现，本库不提供。

| 维度 | HIPAA | PCI-DSS | Government |
|------|-------|---------|------------|
| 额外过滤模式数 | +4 | +5 | +6 |
| 日志保留 | 6 年 | 1 年 | 按规定 |
| 完整性签名 | 推荐 | 必须 | 必须 |
| 审计日志 | 必须 | 必须 | 必须 |
| 加密传输 | 必须 | 必须 | 推荐 |

## 自定义合规配置

当预置配置不完全满足需求时，可以组合自定义：

```go
// 添加自定义模式
filter, err := dd.NewCustomSensitiveDataFilter(
    // 自定义医疗系统特有模式
    `(?i)insurance_id\s*[:=]\s*\S+`,
    `(?i)prescription\s*[:=]\s*\S+`,
)
if err != nil {
    log.Fatal(err) // 正则表达式安全性验证失败
}

cfg := dd.DefaultConfig()
cfg.Format = dd.FormatJSON
cfg.Security = &dd.SecurityConfig{
    SensitiveFilter: filter,
}
cfg.Targets = []dd.OutputTarget{dd.FileOutput("logs/custom.json")}
logger, _ := dd.New(cfg)
```

## 下一步

- [敏感数据过滤](./sensitive-filtering) -- 过滤功能详解
- [审计日志](./audit-logging) -- 安全审计集成
- [生产检查清单](./production-checklist) -- 上线前检查
- [API 参考 - Security](../../api-reference/security-audit/security) -- 安全 API 文档
