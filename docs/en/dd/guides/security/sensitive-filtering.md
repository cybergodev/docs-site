---
sidebar_label: "Sensitive Data Filtering"
title: "Sensitive Data Filtering - CyberGo DD | Auto-Redaction Guide"
description: "CyberGo DD sensitive-data filtering: built-in patterns, custom regex with ReDoS protection, five security levels, compliance presets, and filter statistics."
sidebar_position: 2
---

# Sensitive Data Filtering

DD has built-in automatic sensitive-data filtering that replaces passwords, API keys, credit card numbers, and other sensitive information with `[REDACTED]` before logs are written, preventing leakage into logs.

## Quick Enable

```go
cfg := dd.DefaultConfig()
cfg.Security = dd.DefaultSecurityConfig() // Basic filtering (already the DefaultConfig default; made explicit here)
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}
defer logger.Close()

// The password field is redacted automatically
logger.InfoWith("user login",
    dd.String("username", "alice"),
    dd.String("password", "s3cr3t123"),    // Output: password=[REDACTED]
)
```

## Built-in Filter Patterns

`DefaultSecurityConfig()` enables basic filtering, covering the following sensitive information:

| Category | Matched Targets |
|----------|-----------------|
| Passwords | `password`, `passwd`, `pwd`, etc. fields |
| API Keys | `api_key`, `apikey`, `access_token`, etc. |
| Credit cards | Visa, MasterCard, and other card-number formats |
| SSN | US Social Security Number format |
| Phone numbers | Global phone-number formats (including international) |

`SecurityConfigForLevel(dd.SecurityLevelStandard)` uses the **full pattern set** (all of basic plus the following common categories):

| Category | Matched Targets |
|----------|-----------------|
| Emails | email address format |
| IP addresses | IPv4/IPv6 addresses |
| JWT tokens | Three-segment JWT format (`eyJ…payload…signature`) |
| Database connection URLs | Connection strings as a whole, including credentials (`mysql://user:pass@host` and similar) |

:::info Pattern Coverage
The table above only lists common-category examples; the complete differences are defined by each pattern's Basic flag in the source `internal/patterns.go`. `DefaultSecurityConfig()` (the basic set) actually ships **38** patterns, covering AWS keys, Stripe/GitHub/Slack tokens, Log4Shell, and more; industry presets go higher: `HealthcareConfig()` 73, `FinancialConfig()` 74, `GovernmentConfig()` 75. Note that IBAN and multi-country tax IDs (ABN/NZ-IRD/RUT/CPF/RFC) belong to the **full set and industry presets only**, not the basic set.
:::

## Custom Filter Patterns

### Adding Custom Patterns

```go
filter := dd.NewEmptySensitiveDataFilter()

// Add custom regex patterns (with built-in ReDoS protection)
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

### Creating a Custom Filter From Scratch

```go
filter, err := dd.NewCustomSensitiveDataFilter(
    `(?i)secret_key\s*[:=]\s*\S+`,
    `(?i)private_token\s*[:=]\s*\S+`,
)
if err != nil {
    log.Fatal(err) // Regex safety validation failed
}
```

:::warning ReDoS Protection
`NewCustomSensitiveDataFilter` has built-in ReDoS validation. Avoid nested-quantifier patterns (such as `(a{1,1000})+`) — `AddPattern` rejects them and returns an error.
:::

## Security Levels

DD provides five security levels, each with a corresponding preset configuration:

```go
// Get config by level
cfg := dd.SecurityConfigForLevel(dd.SecurityLevelStandard)
```

| Level | Description | Use Case |
|-------|-------------|----------|
| `SecurityLevelDevelopment` | Most permissive | Local development |
| `SecurityLevelBasic` | Basic filtering | Test environments |
| `SecurityLevelStandard` | Standard filtering | General production |
| `SecurityLevelStrict` | Strict filtering | High-security requirements |
| `SecurityLevelParanoid` | Most strict | Sensitive industries (finance/medical) |

## Industry-Compliance Presets

DD provides three industry-compliance configurations. All three build on the full pattern set of `SecurityConfigForLevel(dd.SecurityLevelStandard)`, and category patterns such as ICD-10, MRN, SWIFT, CVV, passport numbers, and driver's license numbers are **already included in the basic or full set** — the real additions of the industry presets fall into three groups:

1. **Quoted-delimiter variants** -- The context patterns in the basic/full sets match `key: value` and `key=value` forms but not quoted JSON/YAML pairs like `"mrn": "x"`; the presets extend the relevant patterns to also match quoted delimiters
2. **New context keys** -- Industry-specific field names (see below)
3. **Context-free variants** -- A few patterns drop their context requirement (see below)

### HIPAA (Medical)

```go
cfg := dd.HealthcareConfig()
```

73 patterns (69 full + 4 extra). The extras: quoted-delimiter variants of ICD-10 and MRN, and `patient_identifier`/`patient_code` context-key patterns (the HICN shape is already covered by the full set).

### PCI-DSS (Financial Payments)

```go
cfg := dd.FinancialConfig()
```

74 patterns (69 full + 5 extra). The extras: quoted-delimiter variants of SWIFT and CVV/CVC, and `account_number`/`bank_account`/`acct_no` plus `routing_number`/`aba` context-key patterns (IBAN is already in the full set).

### Government Standard

```go
cfg := dd.GovernmentConfig()
```

75 patterns (69 full + 6 extra). The extras: quoted-delimiter variants of passport and driver's license numbers, a context-free digit-only SIN variant, and `case_number`/`file_number`/`docket` context-key patterns (EIN and UK National Insurance numbers are already in the full set).

### Complete Example

```go
// Medical system: HIPAA-compliant config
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

// Log messages with sensitive info are auto-redacted
logger.Info("patient record mrn=MRN123456 diagnosis=J18.9 updated")
// MRN and ICD-10 codes in the message match patterns and are redacted

// Structured fields are filtered by key-name sensitivity
logger.InfoWith("user login",
    dd.String("password", "s3cr3t123"),    // -> [REDACTED] (key name is sensitive)
    dd.String("department", "internal"),   // Normal output
)
```

## Filter Statistics

Monitor filter runtime state:

```go
filter := dd.NewSensitiveDataFilter()
stats := filter.GetFilterStats()
fmt.Printf("active goroutines: %d\n", stats.ActiveGoroutines)
fmt.Printf("filter pattern count: %d\n", stats.PatternCount)
fmt.Printf("total redactions: %d\n", stats.TotalRedactions)
fmt.Printf("timeout count: %d\n", stats.TotalTimeouts)
```

## Disabling Filtering

```go
// Use the Development security level (no sensitive-data filtering)
cfg := dd.DefaultConfig()
cfg.Security = dd.SecurityConfigForLevel(dd.SecurityLevelDevelopment)
logger, err := dd.New(cfg)
if err != nil {
    log.Fatal(err)
}

// Or manually set an empty SensitiveFilter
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

:::warning Filtering Is Enabled by Default
`DefaultConfig()` enables basic sensitive-data filtering by default (`DefaultSecurityConfig()`). Even when the `Security` field is not set, the default security config is used. To disable filtering, `SensitiveFilter` must be explicitly set to `nil`.
:::

## Next Steps

- [Field Validation](./field-validation) -- Key-name conventions and injection protection
- [Integrity](./integrity) -- Tamper-proofing with HMAC
- [Industry Compliance Configuration](./compliance) -- HIPAA/PCI-DSS in depth
- [API Reference - Security](../../api-reference/security-audit/security) -- Complete security API documentation
- [Production Checklist](./production-checklist) -- Pre-launch checks
