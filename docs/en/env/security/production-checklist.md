---
sidebar_label: "Production Checklist"
title: "Production Checklist - CyberGo env | Security Launch Check"
description: "Pre-launch security checklist for CyberGo env: .env 600 permissions, .gitignore, RequiredKeys/AllowedKeys, audit logging, SecureValue handling, file limits."
sidebar_position: 4
---

# Production Checklist

Work through the following checks before deploying to production. Each item corresponds to a known launch risk; resolve any failed items before release.

## Pre-deployment Checks

### File Security

- [ ] The `.env.production` file exists
- [ ] File permissions are `600` or stricter
- [ ] Sensitive files are listed in `.gitignore`
- [ ] The config file contains no placeholders (such as `change-me`, `xxx`)

```bash
# Check permissions
ls -la .env.production
# Should show: -rw------- (600)

# Fix permissions
chmod 600 .env.production
```

### Configuration Validation

- [ ] All required keys are set
- [ ] Sensitive values are not empty
- [ ] Value formats are correct (URLs, ports, etc.)
- [ ] No hardcoded secrets

```go
cfg := env.ProductionConfig()
cfg.RequiredKeys = []string{
    "DB_HOST", "DB_PORT", "DB_USER", "DB_PASSWORD",
    "API_KEY", "API_URL",
}
cfg.FailOnMissingFile = true
```

## Security Configuration Checks

### Audit Logging

- [ ] Audit logging is enabled
- [ ] The log directory is writable
- [ ] Log file permissions are correct

```go
auditFile, err := os.OpenFile("/var/log/app/audit.log",
    os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
if err != nil {
    log.Fatalf("failed to open audit log: %v", err)
}
cfg.AuditEnabled = true
cfg.AuditHandler = env.NewJSONAuditHandler(auditFile)
```

:::warning Audit enabled does not mean persisted
`ProductionConfig()` sets `AuditEnabled = true` by default, but without an `AuditHandler` configured, audit events only go to the `[AUDIT]` standard log on stderr. After launch, confirm the audit log file is actually growing.
:::

### Sensitive Data Handling

- [ ] Sensitive values are read with `GetSecure`
- [ ] `Release()` is called when done: it zeroes, unlocks, and returns the object to the pool (`Close()` does not return it to the pool; see [Memory Locking](./memory-locking#prefer-release-over-close) for the trade-off)
- [ ] Logs never print raw sensitive values

```go
secret := loader.GetSecure("DB_PASSWORD")
defer secret.Release()
log.Printf("Password length: %d", secret.Length())
```

### Access Control

- [ ] An `AllowedKeys` allowlist is set (recommended)
- [ ] Value validation is in place: the built-in validator's length and control-character checks are always active; if you swap in a custom validator, confirm it implements equivalent checks — otherwise `ValidateValues = true` must stay on
- [ ] Size limits are checked: `ProductionConfig()` sets `MaxFileSize` to 64 KB and `MaxVariables` to 50; raise them as needed if your configuration exceeds that
- [ ] Config file paths are all **relative paths**: `Filenames` rejects absolute paths, UNC paths, paths containing a URL-encoded `%`, and `..` directory traversal
- [ ] When the config source is untrusted, set `ExpansionScope: ExpansionFileOnly` to stop .env expansion from reading process-environment secrets (SEC-03)
- [ ] Do not attach audit handlers to `os.Stdout` or a shared writer: `loader.Close()` closes the handler; `JSONAuditHandler` also closes the underlying writer, `LogAuditHandler` does not

```go
cfg.AllowedKeys = []string{"APP_NAME", "DB_HOST", "API_KEY"}
cfg.ValidateValues = true
cfg.MaxVariables = 50 // raise only if you have more keys
```

## Deployment-time Checks

- [ ] Config files are loaded from a secure location
- [ ] The app validates configuration at startup
- [ ] The app refuses to start on configuration errors
- [ ] No sensitive information is written to logs

## Post-deployment Checks

- [ ] The app runs normally
- [ ] Audit logs are being written
- [ ] No sensitive information leaks
- [ ] Configuration-related errors are monitored

```bash
# Health check: confirm the app is alive
curl -fsS http://localhost:8080/healthz > /dev/null && echo "OK: health check passed"

# Confirm the audit log is actually persisted (not just the stderr [AUDIT] fallback)
tail -n 5 /var/log/app/audit.log
```

## Quick Check Script

```bash
#!/bin/bash
# pre-deploy-check.sh

set -e

echo "=== Pre-deployment Config Check ==="

# Check that the file exists
[ -f ".env.production" ] || { echo "ERROR: .env.production not found"; exit 1; }

# Check permissions
PERMS=$(stat -c %a .env.production 2>/dev/null || stat -f %Lp .env.production)
[ "$PERMS" = "600" ] || [ "$PERMS" = "400" ] || echo "WARNING: permissions are $PERMS"

# Check for placeholders
grep -qE "(change-?me|placeholder|xxx|YOUR_)" .env.production && \
    { echo "ERROR: Found placeholder values"; exit 1; }

# Check required keys
for key in DB_HOST DB_PORT DB_USER DB_PASSWORD API_KEY; do
    grep -q "^$key=" .env.production || { echo "ERROR: Missing $key"; exit 1; }
done

echo "=== All checks passed ==="
```

## Related Documentation

- [Security Overview](./) - security architecture and core features
- [Data Masking](./data-masking) - handling sensitive values in log and error output
- [Memory Locking](./memory-locking) - mlock memory protection and the `Release()` lifecycle
- [SecureValue API](../api-reference/secure-value) - secure value handling
- [Constants & Errors](../api-reference/constants) - forbidden-key list and default limits
