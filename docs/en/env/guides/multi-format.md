---
sidebar_label: "Multi-format Config"
title: "Multi-format Config - CyberGo env | .env/JSON/YAML"
description: "CyberGo env multi-format guide: extension-based .env/JSON/YAML detection, mixed loading, nested-key flattening, load order and RegisterParser."
sidebar_position: 1
---

# Multi-format Config

The env library loads configuration in three formats — `.env`, JSON, and YAML — selecting the parser automatically by extension, and formats can be mixed within a single load.

## Format Detection

### Auto-Detection Rules

| Extension | Format | Constant |
|--------|------|------|
| `.env` | .env format | `FormatEnv` |
| `.json` | JSON | `FormatJSON` |
| `.yaml`, `.yml` | YAML | `FormatYAML` |
| Other | Undetermined | `FormatAuto` (falls back to the `.env` parser when no parser is registered for it) |

### DetectFormat Function

```go
format := env.DetectFormat("config.json")   // FormatJSON
format = env.DetectFormat("settings.yaml")  // FormatYAML
format = env.DetectFormat("app.yml")        // FormatYAML
format = env.DetectFormat(".env")           // FormatEnv
format = env.DetectFormat("unknown")        // FormatAuto

fmt.Println(format.String())  // "json", "yaml", "dotenv", "auto"
```

## Loading Multi-format Files

### Single Format

```go
loader.LoadFiles("config.env")
loader.LoadFiles("settings.json")
loader.LoadFiles("secrets.yaml")
```

### Mixed Formats

```go
// Each file's parser is selected from its own extension
loader.LoadFiles("config.env", "settings.json", "secrets.yaml")
```

### Override Order

Under the default configuration (`OverwriteExisting = false`), **the first file loaded wins**: same-named keys in later files are skipped, and each key keeps the value from the file that set it first. With `OverwriteExisting = true` it is the other way around: later files overwrite earlier ones.

```go
// Default first-wins: same-named keys keep the .env value
loader.LoadFiles(
    ".env",           // base configuration (same-named keys resolve here)
    "config.json",    // adds only keys missing from .env
    "secrets.yaml",   // adds only keys missing from both earlier files
)

// For contrast: when you need last-wins (later files override earlier
// ones), enable OverwriteExisting
cfg := env.DefaultConfig()
cfg.OverwriteExisting = true
loader2, _ := env.New(cfg)
loader2.LoadFiles(".env", "config.json", "secrets.yaml")
// Same-named keys now resolve to secrets.yaml: secrets.yaml > config.json > .env
```

:::tip
The `DevelopmentConfig()` and `TestingConfig()` presets already set `OverwriteExisting = true` (later loads override earlier ones). The package-level `env.Load()` uses `DefaultConfig`; when you need last-wins, switch to `env.Overload()` (which also overwrites same-named process-environment variables with file values), or use `env.LoadWithConfig` with the option set.
:::

## JSON Format

### File Structure

```json
{
    "APP_NAME": "myapp",
    "APP_PORT": "8080",
    "DEBUG": "true",
    "DATABASE": {
        "HOST": "localhost",
        "PORT": "5432"
    }
}
```

:::tip
Nested objects are flattened into underscore keys like `DATABASE_HOST` and `DATABASE_PORT`.
:::

### Key Resolution

Nested JSON/YAML structures are flattened into storage at load time. The same value can be read three ways:

```go
loader.LoadFiles("config.json")

// JSON: {"database": {"host": "localhost", "port": 5432}}
// Stored as: DATABASE_HOST=localhost, DATABASE_PORT=5432

// Method 1: flat key (recommended)
hostFlat := loader.GetString("DATABASE_HOST")  // localhost
portFlat := loader.GetInt("DATABASE_PORT")     // 5432

// Method 2: dot path (auto-converted)
hostDot := loader.GetString("database.host")   // localhost
portDot := loader.GetInt("database.port")      // 5432

// Method 3: uppercase dot path
hostUpper := loader.GetString("DATABASE.HOST") // localhost
```

**Resolution rules:**

| Input Key | Converted to |
|----------|--------|
| `"DATABASE_HOST"` | `"DATABASE_HOST"` (exact match) |
| `"database.host"` | `"DATABASE_HOST"` (dots to underscores) |
| `"app.config.name"` | `"APP_CONFIG_NAME"` |
| `"servers.0.host"` | `"SERVERS_0_HOST"` (array index) |

:::tip Recommended usage
- **Use flat keys in code**: `GetString("DATABASE_HOST")` needs no conversion and hits the stored key directly
- **Keep natural nesting in config files**: JSON/YAML stay readable with structures like `database.host`
:::

Flattening in the file-loading direction follows the same joining rule: nested path segments are joined with underscores layer by layer and upper-cased, with array indexes appended to the end of the key. For the conversion details of null, numbers, and booleans, see [JSON/YAML Flattening Rules](#json-yaml-flattening-rules) below.

### Array Access

JSON arrays are flattened into indexed keys:

```json
{
    "servers": [
        { "host": "server1.example.com", "port": 8080 },
        { "host": "server2.example.com", "port": 8081 }
    ],
    "hosts": ["server1.example.com", "server2.example.com"]
}
```

```go
// Array of objects: read elements by index using flat keys
host0 := loader.GetString("SERVERS_0_HOST")  // server1.example.com
port0 := loader.GetInt("SERVERS_0_PORT")     // 8080
host1 := loader.GetString("SERVERS_1_HOST")  // server2.example.com

// Array of strings: aggregate the whole list with GetSliceFrom (HOSTS_0, HOSTS_1 → slice)
hosts := env.GetSliceFrom[string](loader, "HOSTS")
// hosts = ["server1.example.com", "server2.example.com"]
```

Arrays of objects (the `SERVERS_N_HOST` shape) have no whole-column aggregation function; read them one index at a time as shown above. Do not write a "stop at the first empty string" loop: an empty value and a missing key both return `""`, and a loop cannot tell the two apart. For string arrays, always use `GetSliceFrom` (indexed keys first, comma-separated fallback).

### JSON Parsing Configuration

```go
cfg := env.DefaultConfig()

// null values become empty strings (default true)
cfg.JSONNullAsEmpty = true

// numbers render as canonical decimal strings (default true, e.g. "8080", "0.5";
// when off, Go's default float formatting applies, e.g. 1e21 → "1e+21")
cfg.JSONNumberAsString = true

// kept only for symmetry with YAML; no effect on JSON output (default false,
// marked Deprecated): a decoded JSON bool has no source text to preserve and
// always renders "true"/"false"
cfg.JSONBoolAsString = false

// max nesting depth (default 16, allowed range 1–100)
cfg.JSONMaxDepth = 20
```

### Type Conversion Example

```json
{
    "PORT": 8080,
    "DEBUG": true,
    "TIMEOUT": 30,
    "RATES": [0.1, 0.2, 0.3]
}
```

```go
// JSONNumberAsString = true (default)
portStr := loader.GetString("PORT") // "8080" (string)
portInt := loader.GetInt("PORT")    // 8080 (integer)

// JSON booleans always render the canonical "true"/"false"; JSONBoolAsString is not consulted
debugStr := loader.GetString("DEBUG") // "true" (string)
debugBool := loader.GetBool("DEBUG")  // true (boolean)
```

## YAML Format

### File Structure

```yaml
# Application configuration
APP_NAME: myapp
APP_PORT: "8080"
DEBUG: true

# Database configuration
DATABASE:
  HOST: localhost
  PORT: "5432"
  USER: postgres
  PASSWORD: secret

# List values
ALLOWED_HOSTS:
  - localhost
  - example.com
```

### Key Resolution

YAML nested structures follow the same flattening rules as JSON:

```go
loader.LoadFiles("config.yaml")

// Access using flat keys
host := loader.GetString("DATABASE_HOST")        // localhost
user := loader.GetString("DATABASE_USER")        // postgres
```

### Array Access

YAML lists are flattened into indexed keys:

```yaml
servers:
  - host: server1.example.com
    port: 8080
  - host: server2.example.com
    port: 8081
```

```go
// Access using flat keys
host0 := loader.GetString("SERVERS_0_HOST")  // server1.example.com
port0 := loader.GetInt("SERVERS_0_PORT")     // 8080
host1 := loader.GetString("SERVERS_1_HOST")  // server2.example.com

// Get the entire list
hosts := env.GetSliceFrom[string](loader, "ALLOWED_HOSTS") // ["localhost", "example.com"]
```

### YAML Parsing Configuration

```go
cfg := env.DefaultConfig()

// null/~ values become empty strings (default true)
cfg.YAMLNullAsEmpty = true

// number scalars are canonicalized (default true, e.g. "007" → "7");
// when off, the written form is kept as-is
cfg.YAMLNumberAsString = true

// booleans render as canonical "true"/"false" (default true); when off,
// the YAML spelling (e.g. False) is kept
cfg.YAMLBoolAsString = true

// max nesting depth (default 16, allowed range 1–100)
cfg.YAMLMaxDepth = 15
```

### Type Conversion Example

```yaml
PORT: 8080
DEBUG: true
TIMEOUT: 30
RATES:
  - 0.1
  - 0.2
  - 0.3
```

```go
// YAMLNumberAsString = true (default)
portStr := loader.GetString("PORT") // "8080" (string)
portInt := loader.GetInt("PORT")    // 8080 (integer)

// YAMLBoolAsString = true (default)
debugStr := loader.GetString("DEBUG") // "true" (string)
debugBool := loader.GetBool("DEBUG")  // true (boolean)

// List access
rates := env.GetSliceFrom[float64](loader, "RATES")  // [0.1, 0.2, 0.3]
```

## .env Format

### File Structure

```bash
# Comments
APP_NAME=myapp
APP_PORT=8080
DEBUG=true

# Quoting
MESSAGE="Hello World"

# Literal $ is escaped with $$; single-quoted values are not expanded
PRICE=100$$
LITERAL='literal ${noexpand}'

# Variable expansion
BASE_URL=https://api.example.com
API_URL=${BASE_URL}/v1

# Log level
LOG_LEVEL=info
```

### Variable Expansion

Expansion applies only to values in `.env` files; `$` inside JSON and YAML documents stays literal. For `$$` escaping, `${VAR:-default}`, expansion scope, and other rules, see the [Variable Expansion](./variable-expansion) guide; here is the minimal example first:

```go
cfg := env.DefaultConfig()
cfg.ExpandVariables = true  // optional; DefaultConfig already enables it

loader, _ := env.New(cfg)
loader.LoadFiles(".env")

// .env content:
// BASE_URL=https://api.example.com
// API_URL=${BASE_URL}/v1

apiURL := loader.GetString("API_URL")
// Output: https://api.example.com/v1
```

### Expansion Syntax

| Syntax | Description |
|------|------|
| `${VAR}` | Reference a variable |
| `${VAR:-default}` | Use the default when the variable is undefined |

```bash
# Expansion examples
HOST=localhost
PORT=8080

# Reference other variables
URL=http://${HOST}:${PORT}

# Defaults (reference other variables; use the default when undefined)
TIMEOUT_VALUE=${TIMEOUT:-30s}
DEBUG_VALUE=${DEBUG:-false}
```

### export Syntax

```bash
# export prefix supported (when AllowExportPrefix = true)
export DATABASE_HOST=localhost
export DATABASE_PORT=5432
```

### YAML-style Syntax

By default (`AllowYamlSyntax = false` in `DefaultConfig()`), **only `=` is the key-value separator**. A line like `KEY: value` has no `=`, is treated as a separator-less line, and is skipped; when auditing is enabled, each skipped line records one parse audit event.

Set `AllowYamlSyntax = true` and `:` becomes a separator too, with values parsed under YAML scalar semantics (`null`, `~` → empty string; numbers and booleans keep their written text):

```go
cfg := env.DefaultConfig()
cfg.AllowYamlSyntax = true  // ':' separates only when enabled; values follow YAML scalar semantics
```

```bash
# Effective only when AllowYamlSyntax = true
KEY: value
ANOTHER_KEY: "quoted value"
```

The `DevelopmentConfig()` preset enables `AllowYamlSyntax`; `DefaultConfig()`, `TestingConfig()`, and `ProductionConfig()` all leave it off.

## Mixed Configuration Modes

### Development/Production Separation

```text
config/
├── base.json          # Base configuration
├── development.env    # Development configuration
├── production.yaml    # Production configuration
└── local.env          # Local configuration (not committed)
```

```go
func loadConfig(loader *env.Loader) error {
    // 1. Base configuration
    if err := loader.LoadFiles("config/base.json"); err != nil {
        return err
    }

    // 2. Environment configuration
    appEnv := os.Getenv("APP_ENV")
    if appEnv == "" {
        appEnv = "development"
    }

    switch appEnv {
    case "production":
        if err := loader.LoadFiles("config/production.yaml"); err != nil {
            return err
        }
    default:
        if err := loader.LoadFiles("config/development.env"); err != nil {
            return err
        }
    }

    // 3. Local configuration (optional)
    if _, err := os.Stat("config/local.env"); err == nil {
        if err := loader.LoadFiles("config/local.env"); err != nil {
            return err
        }
    }

    return nil
}
```

:::tip
By default (`OverwriteExisting = false`) loading is first-wins (see [Override Order](#override-order)): the environment and local files loaded later only **fill in** keys missing from base.json. To let them override the base configuration, set `cfg.OverwriteExisting = true` (the `DevelopmentConfig()` preset enables it by default).
:::

### Separation by Function

```text
config/
├── app.json       # Application configuration
├── database.yaml  # Database configuration
├── redis.env      # Redis configuration
└── secrets.json   # Secrets configuration
```

```go
loader.LoadFiles(
    "config/app.json",
    "config/database.yaml",
    "config/redis.env",
    "config/secrets.json",
)
```

### Configuration Priority

With the default (`OverwriteExisting = false`), the first file loaded wins (see [Override Order](#override-order)), and same-named keys keep the value that appears first:

```text
Command-line args > Environment variables > base config > environment config > local config
```

With `OverwriteExisting = true` enabled (the `DevelopmentConfig()` preset, for example), later-loaded files win and the priority order among files reverses:

```text
Command-line args > Environment variables > local config > environment config > base config
```

## Serialization

`env.Marshal` exports a map or struct as `.env` / JSON / YAML text; `env.UnmarshalMap` / `env.UnmarshalStruct` parse it back. When deserialization receives `env.FormatAuto`, the format is detected from content; `Marshal` performs no content detection — `FormatAuto` behaves the same as omitting the argument and outputs `.env`.

Both structured outputs rewrite keys and values. Marshaling to JSON splits underscore keys (such as `DATABASE_HOST`) back into nested objects and infers `"8080"`, `"true"`, and the like back to number / bool; spellings that cannot be written back verbatim (`"007"`, `"1e3"`, `"null"`) stay strings. Marshaling to YAML keeps keys flat but automatically quotes scalars that would be force-converted when read back (such as `PORT: "8080"`), so they are still strings after a round trip.

For the full function family and output-shape examples, see the [Serialization](./serialization) guide.

## Custom Formats

Beyond the three built-in formats, you can implement the `EnvParser` interface and register a custom format with `RegisterParser`. The built-in `.env` / JSON / YAML cannot be overridden by `RegisterParser`; replacing a built-in parser requires `ForceRegisterParser`.

`LoadFiles` routes by extension and recognizes only `.env` / `.json` / `.yaml` / `.yml`; custom format numbers are never matched automatically. Three usable loading paths exist: override `FormatEnv` with `ForceRegisterParser` and name the file `*.env`; register for `FormatAuto`; or call the parser manually and `Set` entries one by one. For a complete example, see the [Custom Parser](./custom-parser) guide.

## Complete Example

```go
package main

import (
	"fmt"
	"log"

	"github.com/cybergodev/env"
)

func main() {
	// Create the loader
	cfg := env.DefaultConfig()
	cfg.ExpandVariables = true

	loader, err := env.New(cfg)
	if err != nil {
		log.Fatal(err)
	}
	defer loader.Close()

	// Load mixed-format configuration (same-named keys keep the first-loaded
	// file's value by default; see the "Override Order" section)
	err = loader.LoadFiles(
		"config/base.json",     // JSON base configuration
		"config/database.yaml", // YAML database configuration
		"config/app.env",       // .env application configuration
	)
	if err != nil {
		log.Fatal(err)
	}

	// Read the configuration
	fmt.Printf("App: %s\n", loader.GetString("APP_NAME"))
	fmt.Printf("DB Host: %s\n", loader.GetString("DATABASE_HOST"))
	fmt.Printf("DB Port: %d\n", loader.GetInt("DATABASE_PORT"))

	// Export the current configuration
	all := loader.All()
	exported, err := env.Marshal(all, env.FormatEnv)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println("\nExported config:")
	fmt.Println(exported)
}
```

## Structured Parsing Details and Prefix Filtering

### JSON/YAML Flattening Rules

Nested structures are flattened into environment variable keys at load time, with these default rules:

| Rule | Example |
|------|------|
| Nested keys joined with underscores | `{"database": {"host": "..."}}` → `DATABASE_HOST` |
| Array elements use `key_index` | `{"hosts": ["a", "b"]}` → `HOSTS_0`, `HOSTS_1` |
| `null` becomes an empty string | `{"name": null}` → `NAME=""` |
| Numbers and booleans become strings | `{"port": 5432}` → `PORT="5432"` |
| Nesting depth cap defaults to 16 | Controlled by `JSONMaxDepth`/`YAMLMaxDepth` (1–100) |

During file loading, conversion behavior is controlled by the `JSONConfig` / `YAMLConfig` of `Config` (such as `JSONNullAsEmpty`, `JSONNumberAsString`). The string-parsing path of `UnmarshalMap` / `UnmarshalStruct` uses the built-in default rules and does not read these settings; to customize it, use `UnmarshalMapWithConfig` / `UnmarshalStructWithConfig` instead.

### Prefix Filtering (Prefix)

`ComponentConfig.Prefix` restricts file loads to variables whose key starts with the given prefix (case-insensitive; `Set`/`Delete` are unaffected), so an application can take only its own part from a shared configuration file:

<!-- check-code: skip -->
```go
cfg := env.DefaultConfig()
cfg.Prefix = "MYAPP_" // load only keys starting with MYAPP_
loader, _ := env.New(cfg)
```

Prefix filtering runs before the `OverwriteExisting` policy is decided: filtered-out keys neither overwrite existing values nor enter storage.

### Unknown-Extension Fallback

`DetectFormat` returns `FormatAuto` for unknown extensions. When the parser table has no `FormatAuto` entry, the loader falls back to the `.env` parser and parses line by line; if a parser was registered with `RegisterParser(env.FormatAuto, ...)`, that parser is used instead. Files like `config.conf` or `config.txt` whose content is `KEY=value` therefore load fine when no custom parser is registered.

## Related Documentation

- [Serialization](./serialization) - serialization/deserialization in detail
- [ComponentFactory API](../api-reference/factory) - format detection and parser registration
- [Custom Parser](./custom-parser) - adding custom formats
- [Config API](../api-reference/config) - JSON/YAML parsing configuration
