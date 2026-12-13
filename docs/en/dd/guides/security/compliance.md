---
sidebar_label: "Industry Compliance"
title: "Industry Compliance - CyberGo DD | HIPAA PCI-DSS Government"
description: "CyberGo DD compliance logging: extra HIPAA, PCI-DSS, and government filters (ICD-10, SWIFT, passports), audit and integrity requirements, retention policies."
sidebar_position: 6
---

# Industry Compliance Configuration

DD provides three industry-compliance preset configurations covering medical, financial, and government sensitive-data protection requirements.

## HIPAA Medical Compliance

### Applicable Scenarios

- Electronic Health Record (EHR) systems
- Hospital information management systems
- Telemedicine platforms
- Medical data research platforms

### Filtering Rules

`HealthcareConfig()` builds on the full pattern set and adds 4 patterns: quoted-delimiter variants of ICD-10 and MRN, plus `patient_identifier`/`patient_code` context-key patterns. The **real increments** of each industry preset (quoted variants / new context keys / context-free variants) are documented in one place — [Sensitive Data Filtering · Industry-Compliance Presets](./sensitive-filtering#industry-compliance-presets) — and are not duplicated here, to avoid dual-source drift.

### Configuration Example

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

### Audit Requirements

```go
// HIPAA requirements: security-event audit + integrity protection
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

## PCI-DSS Financial Compliance

### Applicable Scenarios

- Online payment systems
- Credit-card processing services
- Core banking systems
- E-commerce transaction platforms

### Filtering Rules

`FinancialConfig()` builds on the full pattern set and adds 5 patterns: quoted-delimiter variants of SWIFT and CVV/CVC, plus `account_number`/`bank_account`/`acct_no` and `routing_number`/`aba` context-key patterns (IBAN is already in the full set). See [Sensitive Data Filtering · Industry-Compliance Presets](./sensitive-filtering#industry-compliance-presets) for the pattern details.

### Configuration Example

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

### Log Retention Policy

```go
fwCfg := dd.DefaultFileWriterConfig()
fwCfg.MaxSizeMB = 100    // 100MB per file
fwCfg.MaxAge = 365 * 24 * time.Hour // Keep 1 year (PCI-DSS requirement)
fwCfg.MaxBackups = 50    // Verify MaxBackups × MaxSizeMB covers the retention period at your actual log volume
fwCfg.Compress = true    // Compress old files to save space

fw, _ := dd.NewFileWriter("logs/pci-audit.json", fwCfg)

cfg := dd.DefaultConfig()
cfg.Level = dd.LevelInfo
cfg.Format = dd.FormatJSON
cfg.Security = dd.FinancialConfig()
cfg.Targets = []dd.OutputTarget{dd.CustomOutput(fw)}
logger, _ := dd.New(cfg)
```

## Government Standard

### Applicable Scenarios

- Government information systems
- Public service platforms
- Social-security management systems
- Tax processing systems

### Filtering Rules

`GovernmentConfig()` builds on the full pattern set and adds 6 patterns: quoted-delimiter variants of passport and driver's license numbers, a context-free digit-only SIN variant, and `case_number`/`file_number`/`docket` context-key patterns (EIN and UK National Insurance numbers are already in the full set). See [Sensitive Data Filtering · Industry-Compliance Presets](./sensitive-filtering#industry-compliance-presets) for the pattern details.

### Configuration Example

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

## Compliance Comparison

In the table below, "extra filter patterns" is a library capability; log retention, encrypted transmission, and audit regimes are **compliance process requirements** that must be implemented separately at the storage and transport layers — the library does not provide them.

| Dimension | HIPAA | PCI-DSS | Government |
|-----------|-------|---------|------------|
| Extra filter patterns | +4 | +5 | +6 |
| Log retention | 6 years | 1 year | As required |
| Integrity signing | Recommended | Required | Required |
| Audit logging | Required | Required | Required |
| Encrypted transmission | Required | Required | Recommended |

## Custom Compliance Configuration

When a preset does not fully meet the requirements, custom configurations can be composed:

```go
// Add custom patterns
filter, err := dd.NewCustomSensitiveDataFilter(
    // Custom medical-system-specific patterns
    `(?i)insurance_id\s*[:=]\s*\S+`,
    `(?i)prescription\s*[:=]\s*\S+`,
)
if err != nil {
    log.Fatal(err) // Regex safety validation failed
}

cfg := dd.DefaultConfig()
cfg.Format = dd.FormatJSON
cfg.Security = &dd.SecurityConfig{
    SensitiveFilter: filter,
}
cfg.Targets = []dd.OutputTarget{dd.FileOutput("logs/custom.json")}
logger, _ := dd.New(cfg)
```

## Next Steps

- [Sensitive Data Filtering](./sensitive-filtering) -- Filtering in depth
- [Audit Logging](./audit-logging) -- Security audit integration
- [Production Checklist](./production-checklist) -- Pre-launch checks
- [API Reference - Security](../../api-reference/security-audit/security) -- Security API documentation
