---
sidebar_label: "Serialization"
title: "Serialization - CyberGo env | Multi-format Conversion"
description: "CyberGo env serialization guide: map and struct conversion across .env/JSON/YAML, Marshal/Unmarshal, custom Marshaler, quoting rules and FormatAuto detection."
sidebar_position: 4
---

# Serialization

`env.Marshal` exports a map or struct as `.env`, JSON, or YAML text; `env.UnmarshalMap` / `env.UnmarshalStruct` parse that text back.

## Basic Serialization

### Map Serialization

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

func main() {
	data := map[string]string{
		"APP_NAME":    "my-app",
		"APP_VERSION": "1.0.0",
		"DEBUG":       "true",
	}

	// Serialize to .env format
	result, err := env.Marshal(data, env.FormatEnv)
	if err != nil {
		panic(err)
	}

	fmt.Println(result)
	// Output:
	// APP_NAME=my-app
	// APP_VERSION=1.0.0
	// DEBUG=true
}
```

### JSON Format

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

func main() {
	data := map[string]string{
		"HOST": "localhost",
		"PORT": "8080",
	}

	// Serialize to JSON
	result, err := env.Marshal(data, env.FormatJSON)
	if err != nil {
		panic(err)
	}

	fmt.Println(result)
	// Output:
	// {
	//   "HOST": "localhost",
	//   "PORT": 8080
	// }
}
```

### YAML Format

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

func main() {
	data := map[string]string{
		"DATABASE_HOST": "localhost",
		"DATABASE_PORT": "5432",
		"DATABASE_NAME": "myapp",
	}

	// Serialize to YAML
	result, err := env.Marshal(data, env.FormatYAML)
	if err != nil {
		panic(err)
	}

	fmt.Println(result)
	// Output:
	// DATABASE_HOST: localhost
	// DATABASE_NAME: myapp
	// DATABASE_PORT: "5432"
}
```

## Output Shape

Marshal output is not a verbatim write-back of flat keys: both structured formats rewrite keys and values.

### JSON: underscore keys rebuild nested objects

When marshaling to JSON, keys containing underscores are split on `_` and rebuilt as nested objects (`DATABASE_HOST` → `{"DATABASE": {"HOST": ...}}`); leaf values go through type inference to restore their types, so `"8080"` becomes a number again and `"true"` a bool. The inference accepts only canonical spellings that can be written back verbatim: `"007"`, `"1.50"`, and `"1e3"` stay strings, and `"null"` stays a string too (JSON null would reload as an empty string, so typing it as null would actually change the value).

```go
package main

import (
	"fmt"

	"github.com/cybergodev/env"
)

func main() {
	data := map[string]string{
		"DATABASE_HOST": "localhost",
		"DATABASE_PORT": "5432",
		"DEBUG":         "true",
	}

	result, err := env.Marshal(data, env.FormatJSON)
	if err != nil {
		panic(err)
	}

	fmt.Println(result)
	// Output (keys sorted lexicographically):
	// {
	//   "DATABASE": {
	//     "HOST": "localhost",
	//     "PORT": 5432
	//   },
	//   "DEBUG": true
	// }
}
```

This is symmetric with the loading direction: loading JSON flattens nested objects into `DATABASE_HOST`, and marshaling back to JSON splits them on `_` into nested structure again, so the structure is identical after a round trip.

### YAML: quoted scalars preserve round trips

When marshaling to YAML, keys stay flat, but scalars that YAML would force-convert when read back (numbers, `true`/`false`, `null`/`~`, and similar) are double-quoted automatically, so the value is still a string after a Marshal → Unmarshal round trip:

```go
package main

import (
	"fmt"

	"github.com/cybergodev/env"
)

func main() {
	data := map[string]string{
		"HOST":  "localhost",
		"PORT":  "8080",
		"DEBUG": "true",
	}

	result, err := env.Marshal(data, env.FormatYAML)
	if err != nil {
		panic(err)
	}

	fmt.Println(result)
	// Output (keys sorted lexicographically):
	// DEBUG: "true"
	// HOST: localhost
	// PORT: "8080"
}
```

This behavior applies since v1.2.3: before that, `PORT: 8080` was emitted unquoted and YAML parsed it back as a number on reload, causing the type to drift across round trips.

## Struct Serialization

### Basic Serialization

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

type Config struct {
	Host  string `env:"HOST"`
	Port  int64  `env:"PORT"`
	Debug bool   `env:"DEBUG"`
}

func main() {
	cfg := Config{
		Host:  "localhost",
		Port:  8080,
		Debug: true,
	}

	// Serialize the struct to .env format
	result, err := env.Marshal(cfg, env.FormatEnv)
	if err != nil {
		panic(err)
	}

	fmt.Println(result)
	// Output:
	// DEBUG=true
	// HOST=localhost
	// PORT=8080
}
```

### Nested Structs

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

type DatabaseConfig struct {
	Host string `env:"DB_HOST"`
	Port int64  `env:"DB_PORT"`
}

type AppConfig struct {
	Name     string `env:"APP_NAME"`
	Database DatabaseConfig
}

func main() {
	cfg := AppConfig{
		Name: "my-app",
		Database: DatabaseConfig{
			Host: "localhost",
			Port: 5432,
		},
	}

	result, err := env.Marshal(cfg, env.FormatEnv)
	if err != nil {
		panic(err)
	}

	fmt.Println(result)
}
```

### MarshalStruct Function

Converts a struct to `map[string]string`:

```go
func MarshalStruct(v any) (map[string]string, error)
```

**Parameters:**
- `v` - struct pointer or value

**Returns:**
- `map[string]string` - environment variable map
- `error` - serialization error

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

type Config struct {
	Host  string `env:"HOST"`
	Port  int64  `env:"PORT"`
	Debug bool   `env:"DEBUG"`
}

func main() {
	cfg := Config{
		Host:  "localhost",
		Port:  8080,
		Debug: true,
	}

	// Convert to a map
	data, err := env.MarshalStruct(cfg)
	if err != nil {
		panic(err)
	}

	fmt.Printf("%+v\n", data)
	// Output: map[DEBUG:true HOST:localhost PORT:8080]

	// Can be used to export to a file
	content, err := env.Marshal(data, env.FormatEnv)
	if err != nil {
		panic(err)
	}
	fmt.Println(content)
}
```

## Deserialization

### Map Deserialization

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

func main() {
	// .env-format string
	data := `
HOST=localhost
PORT=8080
DEBUG=true
`

	// Deserialize to a map
	result, err := env.UnmarshalMap(data, env.FormatEnv)
	if err != nil {
		panic(err)
	}

	fmt.Printf("%+v\n", result)
	// Output: map[DEBUG:true HOST:localhost PORT:8080]
}
```

### JSON Deserialization

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

func main() {
	jsonData := `{
        "API_KEY": "secret123",
        "API_URL": "https://api.example.com",
        "TIMEOUT": "30"
    }`

	result, err := env.UnmarshalMap(jsonData, env.FormatJSON)
	if err != nil {
		panic(err)
	}

	fmt.Printf("%+v\n", result)
	// Output: map[API_KEY:secret123 API_URL:https://api.example.com TIMEOUT:30]
}
```

### YAML Deserialization

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

func main() {
	yamlData := `
DATABASE_HOST: localhost
DATABASE_PORT: "5432"
DATABASE_USER: postgres
`

	result, err := env.UnmarshalMap(yamlData, env.FormatYAML)
	if err != nil {
		panic(err)
	}

	fmt.Printf("%+v\n", result)
	// Output: map[DATABASE_HOST:localhost DATABASE_PORT:5432 DATABASE_USER:postgres]
}
```

## Struct Deserialization

### Deserialize from Map

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

type Config struct {
	Host string `env:"HOST"`
	Port int64  `env:"PORT"`
}

func main() {
	data := map[string]string{
		"HOST": "example.com",
		"PORT": "443",
	}

	var cfg Config
	err := env.UnmarshalInto(data, &cfg)
	if err != nil {
		panic(err)
	}

	fmt.Printf("%+v\n", cfg)
	// Output: {Host:example.com Port:443}
}
```

### Deserialize from String

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

type ServerConfig struct {
	Host    string `env:"SERVER_HOST"`
	Port    int64  `env:"SERVER_PORT"`
	Enabled bool   `env:"ENABLED"`
}

func main() {
	envData := `
SERVER_HOST=0.0.0.0
SERVER_PORT=8080
ENABLED=true
`

	var cfg ServerConfig
	err := env.UnmarshalStruct(envData, &cfg, env.FormatEnv)
	if err != nil {
		panic(err)
	}

	fmt.Printf("%+v\n", cfg)
	// Output: {Host:0.0.0.0 Port:8080 Enabled:true}
}
```

## Custom Serialization

:::tip Scope of the two custom interfaces
- **Field level**: custom encoding and decoding of struct fields via the standard library `encoding.TextMarshaler` / `encoding.TextUnmarshaler` (`MarshalText()` / `UnmarshalText([]byte)`). When a struct is processed by `env.Marshal` / `env.UnmarshalInto`, the field-by-field logic recognizes these two interfaces (the Marshal side also recognizes `json.Marshaler`).
- **Top level**: the `env.Marshaler` (`MarshalEnv()`) and `env.Unmarshaler` (`UnmarshalEnv(map[string]string)`) interfaces take effect **only on the top-level value passed directly to `env.Marshal` / `env.MarshalStruct` / `env.UnmarshalInto`**; when the value passed in is an outer struct containing a field of that type, they are not called.
:::

### Field level: Implement encoding.TextMarshaler

```go
package main

import (
	"fmt"
	"strings"

	"github.com/cybergodev/env"
)

type LogLevel string

// Implement encoding.TextMarshaler — called when the value is serialized as a struct field
func (l LogLevel) MarshalText() ([]byte, error) {
	return []byte(strings.ToUpper(string(l))), nil
}

type LogConfig struct {
	Level LogLevel `env:"LOG_LEVEL"`
}

func main() {
	cfg := LogConfig{
		Level: LogLevel("debug"),
	}

	result, err := env.Marshal(cfg, env.FormatEnv)
	if err != nil {
		panic(err)
	}

	fmt.Println(result)
	// Output: LOG_LEVEL=DEBUG
}
```

### Field level: Implement encoding.TextUnmarshaler

```go
package main

import (
	"fmt"

	"github.com/cybergodev/env"
)

type LogLevel string

// Implement encoding.TextUnmarshaler — called when the value is deserialized as a struct field
func (l *LogLevel) UnmarshalText(text []byte) error {
	switch string(text) {
	case "debug", "info", "warn", "error":
		*l = LogLevel(text)
		return nil
	default:
		return fmt.Errorf("invalid log level: %s", string(text))
	}
}

type LogConfig struct {
	Level LogLevel `env:"LOG_LEVEL"`
}

func main() {
	data := map[string]string{
		"LOG_LEVEL": "info",
	}

	var cfg LogConfig
	err := env.UnmarshalInto(data, &cfg)
	if err != nil {
		panic(err)
	}

	fmt.Printf("Level: %s\n", cfg.Level)
	// Output: Level: info
}
```

### Top level: Implement env.Marshaler / env.Unmarshaler

The example below passes the value of `EnvBlob` directly to `env.Marshal` (rather than as a field of an outer struct), so `MarshalEnv()` takes effect on the top-level value:

```go
package main

import (
	"fmt"

	"github.com/cybergodev/env"
)

// Top-level type implementing env.Marshaler directly
type EnvBlob string

func (e EnvBlob) MarshalEnv() ([]byte, error) {
	// Custom serialization output for the whole value
	return []byte("APP_NAME=custom\nAPP_VERSION=2.0.0"), nil
}

func main() {
	// Serialize the top-level value directly (not a field of an outer struct)
	result, err := env.Marshal(EnvBlob(""), env.FormatEnv)
	if err != nil {
		panic(err)
	}

	fmt.Println(result)
	// Output:
	// APP_NAME=custom
	// APP_VERSION=2.0.0
}
```

## Format Detection

### Auto-detect Format

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
)

func main() {
	// DetectFormat looks only at the extension: .json / .yaml / .yml / .env;
	// anything else returns FormatAuto
	format := env.DetectFormat("config.json")
	fmt.Println(format.String()) // json

	format = env.DetectFormat("settings.yaml")
	fmt.Println(format.String()) // yaml

	format = env.DetectFormat(".env")
	fmt.Println(format.String()) // dotenv

	// UnmarshalMap detects the format from content when given FormatAuto;
	// see the rules table below
	data := `{"KEY": "value"}`
	result, err := env.UnmarshalMap(data, env.FormatAuto)
	if err != nil {
		panic(err)
	}
	fmt.Println(result)
}
```

## Practical Scenarios

### Save Configuration to File

```go
package main

import (
	"github.com/cybergodev/env"
	"os"
)

func main() {
	cfg := map[string]string{
		"HOST": "localhost",
		"PORT": "8080",
	}

	// Serialize
	content, err := env.Marshal(cfg, env.FormatEnv)
	if err != nil {
		panic(err)
	}

	// Write to a file
	err = os.WriteFile(".env", []byte(content), 0600)
	if err != nil {
		panic(err)
	}
}
```

### Export Current Environment

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
	"os"
)

func main() {
	if err := env.Load(".env"); err != nil {
		panic(err)
	}

	// Get all environment variables
	all := env.All()

	// Export as JSON
	content, err := env.Marshal(all, env.FormatJSON)
	if err != nil {
		panic(err)
	}

	fmt.Println(content)

	// Or write to a file; the export is a configuration snapshot that may
	// contain secrets, so use 0600
	if err := os.WriteFile("env-export.json", []byte(content), 0600); err != nil {
		panic(err)
	}
}
```

### Configuration Migration

```go
package main

import (
	"fmt"
	"github.com/cybergodev/env"
	"os"
)

func main() {
	// Read the JSON configuration
	jsonContent, err := os.ReadFile("config.json")
	if err != nil {
		panic(err)
	}

	// Parse the JSON
	data, err := env.UnmarshalMap(string(jsonContent), env.FormatJSON)
	if err != nil {
		panic(err)
	}

	// Convert to .env format
	envContent, err := env.Marshal(data, env.FormatEnv)
	if err != nil {
		panic(err)
	}

	// Save as a .env file (contains secrets, so use 0600)
	if err := os.WriteFile(".env", []byte(envContent), 0600); err != nil {
		panic(err)
	}

	fmt.Println("Config migrated from JSON to .env")
}
```

## Round-trip Behavior and Format Auto-Detection

### `.env` Output Escapes `$`

When `Marshal` writes `.env` (`FormatEnv`), values containing `$` are double-quoted as a whole and each `$` is written as `\$`. On reload the parser sees a literal `$` and does not expand it as a variable reference, so the Marshal → load round trip is safe (since v1.3.0, SEC-009):

```go
package main

import (
	"fmt"

	"github.com/cybergodev/env"
)

func main() {
	data := map[string]string{"PRICE": "100$USD"}

	out, err := env.Marshal(data, env.FormatEnv)
	if err != nil {
		panic(err)
	}
	fmt.Println(out)
	// Output: PRICE="100\$USD"
}
```

Values containing a space, `#`, a single quote, a newline, or a tab are quoted as well, as are the literals `null`/`~`; an empty value is written as `""`. Inside quotes, `"`, `\`, and control characters are escaped as `\"`, `\\`, `\n`, and so on; a value whose only special character is a backslash (such as `path\to\file`) is emitted unquoted, as-is. `.env` text assembled by hand, without Marshal, has no such protection: with the default `ExpandVariables = true`, a `$VAR` written into the file is expanded at load time.

### MarshalStruct Field Selection

When marshaling a struct, **fields that marshal to an empty string are omitted** (empty strings, nil pointers, empty slices); scalar zero values (`0`, `false`) are **kept**, because they do not marshal to an empty string. On the reading side, `envDefault` tags supply defaults to line the values back up.

### Sorted-key Guarantee

The output keys of `Marshal` are **always sorted lexicographically**, regardless of input map order or struct field order. Output for the same configuration is therefore stable, which suits diffing and caching.

### FormatAuto Content-Detection Rules

When `UnmarshalMap`/`UnmarshalStruct` receives `FormatAuto`, the format is detected from **content** (not the extension), examining only the first effective line (blank lines and lines starting with `#` are skipped):

| Signal (in check order) | Verdict |
|------|------|
| Entirely blank | `.env` |
| First character is `{` or `[` | JSON |
| First effective line starts with `- ` | YAML |
| First effective line contains `": "`, and it appears before any `=` (or the line has no `=`) | YAML |
| First effective line contains `=` | `.env` |
| First effective line is shaped like `KEY:` (only whitespace after the colon) | YAML |
| None of the above | `.env` |

The verdict is based on **which separator appears first in the same line**, not a blanket preference for `: `: in `GREETING=hello: world` the `=` is at index 8 (the 9th character) with `": "` after it, so the verdict is `.env`; in `connection: host=db port=5432` the `": "` comes first, so the verdict is YAML.

### IsMarshalError Helper

<!-- check-code: skip -->
```go
if _, err := env.Marshal(data); err != nil {
	if env.IsMarshalError(err) {
		// Serialization error: unsupported input type or field conversion failure
	}
}
```

## Related Documentation

- [Package Functions](../api-reference/functions) - Marshal, UnmarshalMap, and other function references
- [Multi-format Config](./multi-format) - multi-format loading guide
- [Struct Mapping](./struct-mapping) - struct mapping guide
