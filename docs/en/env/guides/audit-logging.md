---
sidebar_label: "Audit Logging"
title: "Audit Logging - CyberGo env | Security Audit Configuration"
description: "CyberGo env audit logging: JSONAuditHandler, LogAuditHandler, ChannelAuditHandler and custom handlers record variable operations for security and compliance."
sidebar_position: 6
---

# Audit Logging

Audit logging records the loading, modification, and deletion of configuration, along with parsing, validation, security-interception, and file-access events, for security auditing, compliance checks, and troubleshooting. Normal reads produce no events; see [Security Considerations](#security-considerations) for details.

## Enabling Audit

### Configuration

```go
cfg := env.ProductionConfig()
cfg.AuditEnabled = true

auditFile, err := os.OpenFile("audit.log", os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
if err != nil {
    log.Fatal(err)
}
cfg.AuditHandler = env.NewJSONAuditHandler(auditFile)

loader, err := env.New(cfg)
if err != nil {
    auditFile.Close() // validation failed: the file is not yet owned by the handler, close it yourself
    log.Fatal(err)
}
```

### Configuration Presets

| Preset | Audit Status |
|--------|-------------|
| `DefaultConfig()` | Disabled |
| `DevelopmentConfig()` | Disabled |
| `TestingConfig()` | Disabled |
| `ProductionConfig()` | Enabled |

---

## Audit Handlers

Handlers are closed by `loader.Close()`, and `JSONAuditHandler` additionally closes the underlying writer (an `os.File` or anything else implementing `io.Closer`). Therefore do not pass `os.Stdout` or a writer shared with other components to a handler, or `loader.Close()` will close it along with the loader.

When writing to a file, open the `os.File` yourself (mode `0600`); from then on the file is closed by the handler. The ownership boundary sits at the configuration validation in `env.New()`: if validation fails, the handler has not taken over the file yet and you must close it yourself; failures after validation passes (parser creation, auto-loading) close the handler and the file on the way out, and a later `auditFile.Close()` call only returns an ignorable "already closed" error.

### JSONAuditHandler

Outputs logs in JSON format:

```go
import (
    "log"
    "os"
    "github.com/cybergodev/env"
)

auditFile, err := os.OpenFile("audit.log", os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
if err != nil {
    log.Fatal(err)
}

cfg := env.ProductionConfig()
cfg.AuditEnabled = true
cfg.AuditHandler = env.NewJSONAuditHandler(auditFile)
```

**Output example** (excerpt; the `reason` field and the per-key `ActionSet` events are omitted):

```json
{"timestamp":"2024-01-15T10:30:00Z","action":"load","success":true,"duration_ns":1234567}
{"timestamp":"2024-01-15T10:30:01Z","action":"set","key":"[MASKED]","success":true,"masked":true}
{"timestamp":"2024-01-15T10:30:02Z","action":"set","key":"CUSTOM_VAR","success":true}
```

The `key` field of a sensitive key (such as `API_KEY`) is automatically masked as `[MASKED]`; non-sensitive keys (such as `CUSTOM_VAR`) are shown as-is.

---

### LogAuditHandler

Outputs through the standard log package:

```go
import (
    "log"
    "os"
    "github.com/cybergodev/env"
)

logger := log.New(os.Stderr, "[AUDIT] ", log.LstdFlags)
cfg.AuditHandler = env.NewLogAuditHandler(logger)
```

**Output example:**

```text
[AUDIT] 2024/01/15 10:30:00 action=load success=true reason="" duration=1.23ms
[AUDIT] 2024/01/15 10:30:01 action=set key=[MASKED] success=true reason=""
[AUDIT] 2024/01/15 10:30:02 action=set key=CUSTOM_VAR success=true reason=""
```

---

### ChannelAuditHandler

Sends events to a channel for asynchronous processing:

```go
ch := make(chan env.AuditEvent, 100)
cfg.AuditHandler = env.NewChannelAuditHandler(ch)

// Process audit events asynchronously
go func() {
    for event := range ch {
        processAuditEvent(event)
    }
}()
```

**Use cases:**
- Send to a remote logging service
- Write to a database
- Real-time monitoring and alerting

---

### NopAuditHandler

A no-op handler that discards all events:

<!-- check-code: skip -->
```go
cfg := env.DefaultConfig()
cfg.AuditEnabled = true
cfg.AuditHandler = env.NewNopAuditHandler()
```

**Use cases:**
- Temporarily disable auditing
- Test environments

---

## Audit Events

### AuditEvent Structure

```go
type AuditEvent struct {
    Timestamp time.Time   // Timestamp
    Action    AuditAction // Action type
    Key       string      // Key name
    File      string      // File name
    Reason    string      // Reason
    Success   bool        // Whether it succeeded
    Masked    bool        // Whether masked
    Details   string      // Details
    Duration  int64       // Duration (nanoseconds)
}
```

### AuditAction Types

There are 10 action-type constants in total; for the full list (string values and the semantics of each action), see [Audit Actions](#audit-actions).

---

## Custom Handlers

### Implementing the FullAuditLogger Interface

`FullAuditLogger` is the complete audit logging interface, extending the minimal `AuditLogger` interface (which contains only the `LogError` method):

```go
type FullAuditLogger interface {
    AuditLogger  // Embeds the minimal interface (LogError)
    Log(action AuditAction, key, reason string, success bool) error
    LogWithFile(action AuditAction, key, file, reason string, success bool) error
    LogWithDuration(action AuditAction, key, reason string, success bool, duration time.Duration) error
    Close() error
}
```

### Example: Database Audit Handler

```go
package myhandler

import (
	"database/sql"
	"github.com/cybergodev/env"
	"time"
)

type DatabaseAuditHandler struct {
	db *sql.DB
}

func NewDatabaseAuditHandler(db *sql.DB) *DatabaseAuditHandler {
	return &DatabaseAuditHandler{db: db}
}

func (h *DatabaseAuditHandler) Log(action env.AuditAction, key, reason string, success bool) error {
	_, err := h.db.Exec(`
        INSERT INTO audit_log (timestamp, action, key, reason, success)
        VALUES (?, ?, ?, ?, ?)
    `, time.Now(), string(action), key, reason, success)
	return err
}

func (h *DatabaseAuditHandler) LogError(action env.AuditAction, key, errMsg string) error {
	return h.Log(action, key, errMsg, false)
}

func (h *DatabaseAuditHandler) LogWithFile(action env.AuditAction, key, file, reason string, success bool) error {
	_, err := h.db.Exec(`
        INSERT INTO audit_log (timestamp, action, key, file, reason, success)
        VALUES (?, ?, ?, ?, ?, ?)
    `, time.Now(), string(action), key, file, reason, success)
	return err
}

func (h *DatabaseAuditHandler) LogWithDuration(action env.AuditAction, key, reason string, success bool, duration time.Duration) error {
	_, err := h.db.Exec(`
        INSERT INTO audit_log (timestamp, action, key, reason, success, duration_ms)
        VALUES (?, ?, ?, ?, ?, ?)
    `, time.Now(), string(action), key, reason, success, duration.Milliseconds())
	return err
}

func (h *DatabaseAuditHandler) Close() error {
	return nil
}
```

---

## Complete Example

### Production Configuration

```go
package main

import (
	"github.com/cybergodev/env"
	"log"
	"os"
)

func main() {
	// Create the audit log file
	auditFile, err := os.OpenFile("/var/log/app/env-audit.log",
		os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
	if err != nil {
		log.Fatal(err)
	}

	// Configuration (clear Filenames and load explicitly below; otherwise
	// New auto-loads first and validates the required keys itself)
	cfg := env.ProductionConfig()
	cfg.Filenames = nil
	cfg.AuditEnabled = true
	cfg.AuditHandler = env.NewJSONAuditHandler(auditFile)
	cfg.RequiredKeys = []string{"DB_HOST", "API_KEY"}

	// Create the loader (a validation-stage failure leaves the file unowned,
	// so close it here as a fallback; later failures already close it)
	loader, err := env.New(cfg)
	if err != nil {
		auditFile.Close()
		log.Fatal(err)
	}
	defer loader.Close() // closes the handler, which closes auditFile via JSONAuditHandler

	// Load configuration
	err = loader.LoadFiles(".env")
	if err != nil {
		log.Fatal(err)
	}

	// Validate (required keys were checked once at load time;
	// this re-checks against the current store)
	err = loader.Validate()
	if err != nil {
		log.Fatal(err)
	}

	// Use the configuration
	log.Println("Configuration loaded successfully")
}
```

### Asynchronous Audit Processing

```go
package main

import (
	"encoding/json"
	"github.com/cybergodev/env"
	"log"
	"os"
)

func main() {
	// Create the audit event channel
	auditChan := make(chan env.AuditEvent, 1000)

	// Start the async processor; done is closed when the consumer goroutine exits
	done := make(chan struct{})
	go func() {
		defer close(done)
		processAuditEvents(auditChan)
	}()

	// Configuration
	cfg := env.ProductionConfig()
	cfg.AuditEnabled = true
	cfg.AuditHandler = env.NewChannelAuditHandler(auditChan)

	loader, err := env.New(cfg)
	if err != nil {
		close(auditChan) // tell the consumer goroutine to exit
		<-done
		log.Fatal(err)
	}

	// Normal usage...

	// ChannelAuditHandler does not own the channel: loader.Close() does not
	// close auditChan — the caller must close it for the consumer's
	// for range loop to end
	loader.Close()
	close(auditChan)

	// Wait for the consumer goroutine to drain the remaining events and exit
	<-done
}

func processAuditEvents(ch chan env.AuditEvent) {
	file, err := os.OpenFile("/var/log/app/audit.log",
		os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
	if err != nil {
		// Keep draining the channel even when the log file cannot be opened,
		// or senders will block
		log.Printf("open audit log: %v", err)
		for range ch {
		}
		return
	}
	defer file.Close()

	encoder := json.NewEncoder(file)

	for event := range ch {
		// Filtering, aggregation, and similar logic can be added here
		if event.Action == env.ActionError {
			log.Printf("Audit error: %+v", event)
		}

		if err := encoder.Encode(event); err != nil {
			log.Printf("write audit event: %v", err)
		}
	}
}
```

`ChannelAuditHandler` **does not own the channel**: its `Close()` is a no-op, and the caller must `close(auditChan)` for the consumer's `for range` loop to end. Sends block when the buffer is full, and a blocked send also stalls `loader.Close()`, so the consumer goroutine must keep draining events until the channel is closed. The shutdown order must be `loader.Close()` first and `close(auditChan)` second: closing the channel while a send is still in flight triggers a send on closed channel panic. When you need a handler that manages the channel lifecycle itself (`Close()` closes the channel and consumers receive via `Channel()`), use `CloseableChannelHandler` from [More Built-in Handlers](#more-built-in-handlers) below instead.

---

## Security Considerations

### Audit Recording and Masking

Audit logs automatically mask the `key` field of sensitive keys (`[MASKED]` by default; non-sensitive keys are shown as-is). **The write path records audit events**: `Set` / `Delete` / `LoadFiles` trigger `ActionSet` / `ActionDelete` / `ActionLoad` respectively, and the events record the masked key name.

The read path produces no audit: normal reads such as `Get` / `GetString` / `GetInt` / `GetSecure` are not logged. `ActionGet` fires only on the error path where type conversion **parsing fails** (`success=false`), for example:

```go
// Write operation: records an audit event (sensitive keys recorded after masking)
_ = loader.Set("API_KEY", "sk-1234567890")
// Audit record: {"action":"set","key":"[MASKED]","success":true,"masked":true}

// Read operation: normal reads produce no audit
secret := loader.GetSecure("API_KEY") // no audit log produced
_ = loader.GetInt("PORT")             // parses fine, no audit log produced
_ = loader.GetInt("API_KEY")          // produces an ActionGet event on parse failure (success=false)
```

By default `AuditFailClosed = false` (fail-open): problems in the audit pipeline do not affect the outcome of business operations. When set to `true`, a lost event — a handler error, a panic, or a full channel — makes the operation that produced it (`LoadFiles` / `Apply` / `Set` / `Delete`) return an error matching `ErrAuditFailed`. Under concurrent operations, the latched error is carried back by whichever operation checks first (best-effort notification, not guaranteed exactly once).

### Audit Log Permissions

```bash
# Set audit log file permissions
chmod 600 /var/log/app/env-audit.log

# Ensure only the application user can read/write
chown app:app /var/log/app/env-audit.log
```

### Log Rotation

logrotate is recommended for managing audit logs:

```bash
# /etc/logrotate.d/app-env-audit
/var/log/app/env-audit.log {
    daily
    rotate 30
    compress
    delaycompress
    missingok
    notifempty
    create 0600 app app
}
```

---

## More Built-in Handlers

Besides the JSON / Log / Channel handlers, the library ships two more implementations: `CloseableChannelHandler` (self-managed channel) and `NopAuditHandler` (discards events).

### CloseableChannelHandler (self-managed channel)

Unlike `ChannelAuditHandler`, which receives an external channel, `CloseableChannelHandler` creates and owns its own buffered channel with full lifecycle management: `Close()` shuts down the handler and closes the channel, and consumers receive events via `Channel()`. A full buffer does not block: the event is dropped with an error returned, and the cumulative drop count is available through `DroppedEvents()` (the counter never resets):

```go
package main

import (
	"fmt"

	"github.com/cybergodev/env"
)

func main() {
	handler := env.NewCloseableChannelHandler(64)

	done := make(chan struct{})
	go func() {
		defer close(done)
		for event := range handler.Channel() {
			fmt.Printf("%+v\n", event)
		}
	}()

	cfg := env.ProductionConfig()
	cfg.AuditHandler = handler
	loader, err := env.New(cfg)
	if err != nil {
		panic(err)
	}
	_ = loader.Set("CUSTOM_VAR", "value")

	loader.Close()
	handler.Close()
	<-done
}
```

### NopAuditHandler (no-op)

Discards all audit events. Use it for tests or to silence audit output temporarily; see [NopAuditHandler above](#nopaudithandler) for usage.

## Audit Actions

Audit events are categorized by action (of type `AuditAction`). A custom handler can filter on these constants to select the event types it cares about:

| Constant | Value | Meaning |
|----------|-------|---------|
| `ActionLoad` | `load` | File loading |
| `ActionParse` | `parse` | env/JSON/YAML file parsing |
| `ActionGet` | `get` | Variable reads (including type parse-failure records) |
| `ActionSet` | `set` | Variable set, applied to the process environment, or skipped by policy |
| `ActionDelete` | `delete` | Variable deletion |
| `ActionValidate` | `validate` | Validation operations |
| `ActionExpand` | `expand` | Variable expansion |
| `ActionSecurity` | `security` | Security events (path validation failures, forbidden keys, etc.) |
| `ActionError` | `error` | Error conditions |
| `ActionFileAccess` | `file_access` | File system access |

`AuditEvent` is a structured event carrying a timestamp, action, key, reason, success flag, duration, and other fields.

## Related Documentation

- [Security Overview](../security/) - security architecture and core features
- [Production Checklist](../security/production-checklist) - audit configuration checks
- [Interfaces](../api-reference/interfaces) - the AuditLogger interface
- [Component Factory](../api-reference/factory) - audit handler factories
