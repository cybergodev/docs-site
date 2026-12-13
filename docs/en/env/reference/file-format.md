---
sidebar_label: "File Format"
title: "File Format - CyberGo env | .env/JSON/YAML Syntax"
description: "File format reference for CyberGo env: .env, JSON and YAML syntax, quoting, ${VAR} expansion, block scalars, key flattening and DetectFormat auto-detection."
sidebar_position: 1
---

# File Format

env supports three configuration file formats: `.env`, JSON, and YAML. All three end up parsed into the same flat `KEY=value` pairs; the formats differ in syntax and in how nested structures are handled.

## .env Format

### Basic Syntax

```bash
# Comment
KEY=value

# Equals sign inside the value
URL=https://example.com?foo=bar

# Blank lines are ignored

# Invalid: keys cannot contain spaces
# MY KEY=value
```

### Quoting

```bash
# Double quotes: preserve spaces, support escapes
MESSAGE="Hello World"
APP_PATH="/usr/local/bin"

# Single quotes: no escape processing (backslash sequences stay literal); variables inside the value are not expanded either
LITERAL='no escaping here: \n stays literal'
# In the example above, LITERAL is exactly this literal text; even '${HOME}' would not be expanded

# Unquoted
SIMPLE=value

# Empty values
EMPTY=
EMPTY=""
EMPTY=''
```

### Escape Sequences

Escapes are supported inside double quotes:

```bash
# Newline
MULTILINE="line1\nline2"

# Tab
TABBED="col1\tcol2"

# Quotes
QUOTED="He said \"Hello\""

# Backslash
APP_PATH="C:\\Users\\name"

# Dollar sign
PRICE="Price: \$100"
```

### Variable Expansion

`ExpandVariables` is on by default (`true` in `DefaultConfig`; disable with `cfg.ExpandVariables = false`) and supports:

```bash
# Reference other variables
BASE_URL=https://api.example.com
API_URL=${BASE_URL}/v1

# Simple syntax
URL=$BASE_URL/path

# Default values (may reference any key in the same file, regardless of definition order; referencing itself fails with a cycle error)
HOST=example.com
PRIMARY_HOST=${HOST:-localhost}
TIMEOUT=${TIMEOUT_SECONDS:-30s}

# Nested expansion
SERVICE=${CLUSTER:-default}-${REGION:-us-east}
```

### export Syntax

`AllowExportPrefix` is on by default (`true`) and supports:

```bash
# Bash-style export
export KEY=value
export ANOTHER="quoted value"
```

### YAML-Style Syntax

By default the `.env` line parser treats only `=` as the separator. When `AllowYamlSyntax` is `false` (the `DefaultConfig` default), a line like `KEY: value` has no separator and the whole line is skipped; with auditing enabled, each skipped line produces one audit event, with the line content masked first.

```bash
# Default (AllowYamlSyntax = false): this line has no '=', so it is skipped entirely
KEY: value
```

With `AllowYamlSyntax` set to `true`, `:` becomes a separator and value parsing switches to YAML scalar semantics: `null`/`~` are treated as empty strings, and YAML boolean and number literals are recognized by their rules. Of the four presets, only `DevelopmentConfig()` sets this switch to `true`; `DefaultConfig()`, `TestingConfig()`, and `ProductionConfig()` all leave it `false`.

```go
cfg := env.DefaultConfig()
cfg.AllowYamlSyntax = true
```

```bash
# With AllowYamlSyntax = true: colon separation takes effect
KEY: value
ANOTHER: "quoted value"
```

### Multi-line Values

The `.env` parser scans line by line and parses each line independently — **quoted strings spanning multiple lines are not supported**: a double-quoted value must close on the same line, otherwise parsing fails with `ErrInvalidValue`. For newlines use the `\n` escape (valid only inside double quotes; single quotes do no escape processing):

```bash
# \n inside double quotes is parsed as a newline
LINES="line1\nline2\nline3"
# The actual value is three lines of text: line1 / line2 / line3

# Multi-line certificates such as PRIVATE_KEY are joined with \n
PRIVATE_KEY="-----BEGIN KEY-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA...\n-----END KEY-----"
```

When you need genuine multi-line strings, use [JSON](#json-format) or [YAML](#yaml-format) instead, or extend the parser with multi-line support via a custom parser.

### Duplicate Keys

Duplicate keys within the same file follow `DuplicateKeyPolicy`; the default `DuplicateKeyInherit` (zero value) preserves each format's historical behavior:

| Format | Default (Inherit) behavior |
|--------|----------------------------|
| `.env` | Follows `OverwriteExisting`: with `false` (the default) the first occurrence wins, with `true` the last wins |
| YAML | The last occurrence wins (independent of `OverwriteExisting`) |
| JSON | The last occurrence wins (independent of `OverwriteExisting`) |

You can also set the policy explicitly:

- `DuplicateKeyFirstWins`: keep the first occurrence (JSON documents with duplicate keys switch to an error instead)
- `DuplicateKeyLastWins`: the last occurrence always wins
- `DuplicateKeyError`: duplicate keys fail immediately with `ErrDuplicateKey`

This policy applies only to duplicate keys **within a single file**; the override order across multiple files is governed by `OverwriteExisting` (see [Quick Start · Multi-file Loading](../getting-started/#multi-file-loading)).

```go
cfg := env.DefaultConfig()
cfg.DuplicateKeyPolicy = env.DuplicateKeyError // duplicate keys within the same file fail immediately
```

## JSON Format

### Basic Structure

```json
{
    "APP_NAME": "my-app",
    "APP_VERSION": "1.0.0",
    "DEBUG": true,
    "PORT": 8080
}
```

### Nested Objects

Nested objects are flattened:

```json
{
    "database": {
        "host": "localhost",
        "port": 5432
    }
}
```

Result:

```text
DATABASE_HOST=localhost
DATABASE_PORT=5432
```

### Arrays

Arrays are flattened into indexed keys:

```json
{
    "ALLOWED_HOSTS": ["localhost", "example.com"],
    "PORTS": [80, 443, 8080]
}
```

Result:

```text
ALLOWED_HOSTS_0=localhost
ALLOWED_HOSTS_1=example.com
PORTS_0=80
PORTS_1=443
PORTS_2=8080
```

:::tip Accessing array elements
Read indexed keys with `GetSlice[T]` or dot paths:
```go
hosts := env.GetSlice[string]("ALLOWED_HOSTS")
port0 := env.GetInt("PORTS_0")  // 80
```
Full rules: the [GetSlice documentation](../api-reference/functions#getslice-t).
:::

### Type Conversion Options

`JSONNullAsEmpty` and `JSONNumberAsString` are **`true` by default** in `DefaultConfig`; `JSONBoolAsString` defaults to `false` and has no effect on JSON output (marked Deprecated: JSON booleans always render as canonical `true`/`false`, and there is no replacement switch; boolean stringification on the YAML side is controlled by `YAMLBoolAsString`). The first two need no manual assignment; explicitly set one to `false` only when you want to turn that conversion off:

```go
cfg := env.DefaultConfig()

// Example: disable "number to string" so JSON numbers keep their original type semantics
cfg.JSONNumberAsString = false
```

### Depth Limit

```go
cfg.JSONMaxDepth = 10  // maximum nesting depth (default 16)
```

## YAML Format

### Basic Structure

```yaml
APP_NAME: my-app
APP_VERSION: "1.0.0"
DEBUG: true
PORT: 8080
```

### Nested Structures

```yaml
database:
  host: localhost
  port: 5432
  credentials:
    user: admin
    password: secret
```

Flattened result:

```text
DATABASE_HOST=localhost
DATABASE_PORT=5432
DATABASE_CREDENTIALS_USER=admin
DATABASE_CREDENTIALS_PASSWORD=secret
```

### Lists

Lists are flattened into indexed keys:

```yaml
allowed_hosts:
  - localhost
  - example.com
  - api.example.com
```

Result:

```text
ALLOWED_HOSTS_0=localhost
ALLOWED_HOSTS_1=example.com
ALLOWED_HOSTS_2=api.example.com
```

### Multi-line Strings

YAML supports block scalars: the literal block `|` keeps content and newlines line by line, while the folded block `>` folds the newlines between adjacent lines into spaces (empty lines fold into newlines). The block content is every line after the header that is indented deeper than the key's level; multi-line values (certificates, keys, etc.) are stored verbatim, with no null/boolean/number type conversion:

```yaml
private_key: |
  -----BEGIN PRIVATE KEY-----
  MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA...
  -----END PRIVATE KEY-----

description: >
  folded-block adjacent lines
  are joined with spaces in the result
```

The header may carry a chomping indicator to control trailing newlines: `-` (strip) removes all trailing newlines, `+` (keep) preserves them all, and the default (clip) keeps one. It may also carry an explicit indentation indicator (e.g. `|2` means the block content is indented 2 spaces relative to the parent). If the header line has other content on it (e.g. `| text`), it is not a block scalar and `|`/`>` are treated as ordinary scalar characters.

For newlines on a single line, double quotes with `\n` escapes also work:

```yaml
description: "Line1\nLine2\nLine3"
```

### Type Conversion Options

`YAMLNullAsEmpty` / `YAMLNumberAsString` / `YAMLBoolAsString` likewise **all default to `true`**; explicitly set `false` to turn one off. `YAMLMaxDepth` defaults to 16 — adjust it only for deeper nesting:

```go
cfg := env.DefaultConfig()

// Example: disable "boolean to string"
cfg.YAMLBoolAsString = false

// Example: relax the nesting depth
cfg.YAMLMaxDepth = 20
```

## Format Detection

### Auto-Detection

```go
// Detect by file extension
format := env.DetectFormat("config.json")   // FormatJSON
format = env.DetectFormat("settings.yaml")  // FormatYAML
format = env.DetectFormat(".env")           // FormatEnv

// With no matching extension, FormatAuto is returned (the loader falls back to the .env parser when no parser is registered for that format)
format = env.DetectFormat("config")  // FormatAuto
```

### Format Constants

```go
const (
    FormatAuto  FileFormat = iota  // auto-detect
    FormatEnv                      // .env format
    FormatJSON                     // JSON format
    FormatYAML                     // YAML format
)
```

### Format Strings

```go
format := env.FormatJSON
fmt.Println(format.String())  // Output: json
```

## Best Practices

### Choosing a Format

| Scenario | Recommended format |
|----------|--------------------|
| Simple configuration | `.env` |
| Complex nested configuration | JSON or YAML |
| Sharing with other tools | JSON |
| Human readability first | YAML |
| Docker/K8s environments | `.env` |

### File Naming

```bash
.env              # default configuration
.env.local        # local overrides (not committed)
.env.development  # development environment
.env.staging      # staging environment
.env.production   # production environment
.env.test         # test environment
```

### Mixing Formats

```go
// Formats can be mixed freely
loader.LoadFiles(
    "base.env",           // base configuration
    "database.json",      // database configuration
    "secrets.yaml",       // sensitive configuration
    ".env.local",         // local overrides
)
```

### Git Ignore

```bash
# Ignore sensitive configuration
.env.local
.env.*.local
.env.production
secrets.yaml

# Keep the template
!.env.example
```

## Related Documentation

- [Multi-format Configuration](../guides/multi-format) - multi-format loading guide
- [ComponentFactory API](../api-reference/factory) - DetectFormat function reference
- [Config API](../api-reference/config) - JSON/YAML parsing options
