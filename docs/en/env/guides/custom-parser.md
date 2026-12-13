---
sidebar_label: "Custom Parser"
title: "Custom Parser - CyberGo env | Extending File Formats"
description: "CyberGo env custom parser guide: implement EnvParser, register via RegisterParser, Validator/Auditor from ComponentFactory, with TOML, INI, and XML examples."
sidebar_position: 8
---

# Custom Parser

The `EnvParser` interface turns one file format into `map[string]string`. Implement the interface and register the implementation with `RegisterParser`, and the env library can parse file formats beyond the three built-in ones.

## Parser Interface

### EnvParser

Each parser needs to implement a single method:

```go
type EnvParser interface {
    Parse(r io.Reader, filename string) (map[string]string, error)
}
```

**Parameters:**
- `r` - reader over the file content
- `filename` - file name, used only in error messages and audit descriptions

**Returns:**
- `map[string]string` - the parsed key-value pairs; keys must pass `KeyValidator.ValidateKey`
- `error` - a parse error; a non-nil return fails the whole load

---

## Creating a Custom Parser

### Basic Structure

```go
package myparser

import (
	"io"
	"strings"

	"github.com/cybergodev/env"
)

// Custom parser
type CustomParser struct {
	cfg       env.Config
	validator env.Validator
	auditor   env.FullAuditLogger
}

// Implement the EnvParser interface
func (p *CustomParser) Parse(r io.Reader, filename string) (map[string]string, error) {
	result := make(map[string]string)

	// 1. Read the content. LimitReader hard-truncates the length to MaxFileSize
	//    (the excess is silently dropped; for an explicit error, see the +1
	//    read pattern in the TOML example below)
	content, err := io.ReadAll(io.LimitReader(r, p.cfg.MaxFileSize))
	if err != nil {
		return nil, err
	}

	// 2. Parse the content into key-value pairs
	for _, line := range strings.Split(string(content), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		idx := strings.Index(line, "=")
		if idx <= 0 {
			continue
		}
		result[strings.TrimSpace(line[:idx])] = strings.TrimSpace(line[idx+1:])
	}

	// 3. Validate the result
	for key := range result {
		if err := p.validator.ValidateKey(key); err != nil {
			return nil, err
		}
	}

	// 4. Return the result
	return result, nil
}
```

### TOML Parser Example

```go
package tomlparser

import (
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/cybergodev/env"
)

// TOMLParser parses the TOML format
type TOMLParser struct {
	cfg       env.Config
	validator env.Validator
	auditor   env.FullAuditLogger
}

func (p *TOMLParser) Parse(r io.Reader, filename string) (map[string]string, error) {
	start := time.Now()

	// Limit the read size
	content, err := io.ReadAll(io.LimitReader(r, p.cfg.MaxFileSize+1))
	if err != nil {
		return nil, err
	}
	if int64(len(content)) > p.cfg.MaxFileSize {
		return nil, fmt.Errorf("file exceeds size limit")
	}

	result := make(map[string]string)
	lines := strings.Split(string(content), "\n")

	var currentSection string

	for lineNum, line := range lines {
		line = strings.TrimSpace(line)

		// Skip empty lines and comments
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}

		// Parse a section [section]
		if strings.HasPrefix(line, "[") && strings.HasSuffix(line, "]") {
			currentSection = strings.Trim(line, "[]")
			continue
		}

		// Parse key = value
		parts := strings.SplitN(line, "=", 2)
		if len(parts) != 2 {
			continue // lines without '=' (e.g. TOML array-table syntax) are skipped and excluded from the result
		}

		key := strings.TrimSpace(parts[0])
		value := strings.TrimSpace(parts[1])

		// Add the section prefix
		if currentSection != "" {
			key = currentSection + "_" + key
		}

		// Strip quotes
		value = strings.Trim(value, "\"'")

		// Uppercase
		key = strings.ToUpper(key)

		// Validate the key
		if err := p.validator.ValidateKey(key); err != nil {
			_ = p.auditor.LogError(env.ActionParse, key, err.Error())
			return nil, fmt.Errorf("line %d: %w", lineNum+1, err)
		}

		result[key] = value
	}

	// Check the variable count
	if len(result) > p.cfg.MaxVariables {
		return nil, fmt.Errorf("exceeds max variables: %d > %d", len(result), p.cfg.MaxVariables)
	}

	_ = p.auditor.LogWithDuration(env.ActionParse, "", "parsed TOML: "+filename, true, time.Since(start))
	return result, nil
}
```

### INI Parser Example

```go
package iniparser

import (
	"fmt"
	"io"
	"strings"

	"github.com/cybergodev/env"
)

// INIParser parses the INI format
type INIParser struct {
	cfg       env.Config
	validator env.Validator
	auditor   env.FullAuditLogger
}

func (p *INIParser) Parse(r io.Reader, filename string) (map[string]string, error) {
	// Limit the read size and reject oversized input (consistent with the TOML/XML examples)
	content, err := io.ReadAll(io.LimitReader(r, p.cfg.MaxFileSize+1))
	if err != nil {
		return nil, err
	}
	if int64(len(content)) > p.cfg.MaxFileSize {
		return nil, env.ErrFileTooLarge
	}

	result := make(map[string]string)
	lines := strings.Split(string(content), "\n")

	var currentSection string

	for lineNum, line := range lines {
		line = strings.TrimSpace(line)

		// Skip empty lines and comments
		if line == "" || strings.HasPrefix(line, ";") || strings.HasPrefix(line, "#") {
			continue
		}

		// Section
		if strings.HasPrefix(line, "[") && strings.HasSuffix(line, "]") {
			currentSection = strings.Trim(line, "[]")
			continue
		}

		// Key=Value
		if idx := strings.Index(line, "="); idx > 0 {
			key := strings.TrimSpace(line[:idx])
			value := strings.TrimSpace(line[idx+1:])

			if currentSection != "" {
				key = currentSection + "_" + key
			}

			// Validate
			if err := p.validator.ValidateKey(strings.ToUpper(key)); err != nil {
				return nil, fmt.Errorf("line %d: %w", lineNum+1, err)
			}

			result[strings.ToUpper(key)] = value
		}
	}

	return result, nil
}
```

---

## Registering a Parser

### ParserFactory Type

```go
type ParserFactory func(cfg Config, factory *ComponentFactory) (EnvParser, error)
```

The factory function receives `Config` and `ComponentFactory` and returns a parser instance. `New()` calls every registered factory with the current Config and the factory it built itself; a factory returning an error fails `New()` directly, and a panic inside a factory is recovered and converted into a creation error.

**Parameters:**
- `cfg` - the configuration object, containing all limits and security settings
- `factory` - the component factory, from which the Validator, Auditor, and other components can be obtained

### RegisterParser Function

```go
func RegisterParser(format FileFormat, factory ParserFactory) error
```

Registers a parser for a custom format.

**Parameters:**
- `format` - file format constant (`FileFormat` is an `int` alias; custom format numbers should be 100 or above to stay clear of the built-in 0–3; note that such a number is never matched by extension in `LoadFiles` — see the "LoadFiles routing restriction" below)
- `factory` - the parser factory function

**Returns:**
- `error` - non-nil when registration fails

**Error cases:**
- `format` is one of `FormatEnv`, `FormatJSON`, `FormatYAML`: overriding a built-in parser is refused
- the format number is already registered
- `factory` is nil

**Registration timing and conflict rules:**
- A Loader snapshots the parser registry at `New()` time, so registration must happen before calling `env.New()`; already-created Loaders are unaffected by later registrations
- Registering from an `init()` function guarantees this
- `ForceRegisterParser` is not bound by the already-registered restriction; it is for replacing a built-in parser or registering the same format again

### Using ComponentFactory

`*ComponentFactory` provides `Validator()` and `Auditor()`. A parser should fetch them inside its factory function and store them as fields — do not construct your own:

```go
type SecureParser struct {
    cfg       env.Config
    validator env.Validator
    auditor   env.FullAuditLogger
}

func NewSecureParser(cfg env.Config, factory *env.ComponentFactory) (env.EnvParser, error) {
    return &SecureParser{
        cfg:       cfg,
        validator: factory.Validator(),
        auditor:   factory.Auditor(),
    }, nil
}

func (p *SecureParser) Parse(r io.Reader, filename string) (map[string]string, error) {
    result := make(map[string]string)

    // ... parsing logic

    // Use the validator to validate key names
    for key := range result {
        if err := p.validator.ValidateKey(key); err != nil {
            _ = p.auditor.Log(env.ActionParse, key, "invalid key", false)
            return nil, err
        }
    }

    _ = p.auditor.Log(env.ActionParse, "", "parse completed", true)
    return result, nil
}
```

### Complete Registration Example

<!-- check-code: skip -->
```go
package main

import (
    "github.com/cybergodev/env"
)

// Register from init.
//
// Key point: register on FormatAuto, not on a private 100+ format number.
// DetectFormat recognizes only .env/.json/.yaml/.yml; every other extension
// (including .toml) returns FormatAuto. Only when a parser is registered on
// FormatAuto will LoadFiles hand a .toml file to TOMLParser. A private
// format number is never matched by extension.
func init() {
    err := env.RegisterParser(env.FormatAuto, func(cfg env.Config, f *env.ComponentFactory) (env.EnvParser, error) {
        return &TOMLParser{
            cfg:       cfg,
            validator: f.Validator(),
            auditor:   f.Auditor(),
        }, nil
    })
    if err != nil {
        panic(err) // format already registered, or another error
    }
}

func main() {
    // Registration must be complete before New (init already did it).
    cfg := env.DefaultConfig()
    loader, err := env.New(cfg)
    if err != nil {
        panic(err)
    }
    defer loader.Close()

    // config.toml has an unknown extension -> DetectFormat returns FormatAuto
    // -> the TOMLParser registered above is hit, so the file name can stay .toml
    if err := loader.LoadFiles("config.toml"); err != nil {
        panic(err)
    }
}
```

`FormatAuto` has a single slot: once registered, every unknown extension goes through that one parser. To run several custom formats side by side, use `ForceRegisterParser` to override the built-in format numbers individually (one slot per format number, for example `FormatEnv` for `*.env` and `FormatJSON` for `*.json`), or call the parsers manually. The private-format-number style below is shown for demonstration only — note that it **is never matched by `LoadFiles`**:

```go
const FormatTOML env.FileFormat = 100 // demo private format number only; never matched by extension in LoadFiles
```

The INI parser works the same way: used alone, register `INIParser` on `FormatAuto` in place of `TOMLParser` (the two cannot share the same slot).

:::warning LoadFiles routing restriction
A custom format number registered through `RegisterParser` (such as `FormatTOML = 100`) is **never matched by file extension in `LoadFiles`**. `LoadFiles` looks up the parser table by the result of `DetectFormat(filename)`, and `DetectFormat` knows only the four extensions `.env` / `.json` / `.yaml` / `.yml`, returning `FormatAuto` for everything else. With only the number-100 parser registered, a `.toml` file resolves to the `FormatAuto` entry; that entry is unregistered, so the loader falls back to the built-in dotenv parser and parses line by line.

There are three paths to load a custom-format file:

1. **`.env` extension + `ForceRegisterParser`** (recommended): name the custom-format file `*.env` and override the built-in dotenv parser with `env.ForceRegisterParser(env.FormatEnv, ...)`. Keep the security checks — key names, values, size — in the implementation, or you bypass the library's default protections.
2. **Register on `FormatAuto`** (the Complete Registration Example above takes this path): after `env.RegisterParser(env.FormatAuto, factory)`, every file with an unknown extension goes through that parser, so names like `.toml` or `.conf` can stay as they are.
3. **Call the parser manually**: open the file yourself to get an `io.Reader`, construct a parser instance and call `parser.Parse(reader, filename)` to get the `map[string]string`, then write the entries one by one with `loader.Set`. A parser's internal `validator`/`auditor` come from `*ComponentFactory`, which has no public constructor, so on the manual path you can only use an implementation that does not depend on them.
:::

---

## Best Practices

### 1. Respect Configuration Limits

```go
func (p *CustomParser) checkLimits(result map[string]string) error {
    // Check the variable count
    if len(result) > p.cfg.MaxVariables {
        return fmt.Errorf("exceeds max variables: %d > %d", len(result), p.cfg.MaxVariables)
    }

    // Check key and value lengths
    for key, value := range result {
        if len(key) > p.cfg.MaxKeyLength {
            return fmt.Errorf("key too long: %s", key)
        }
        if len(value) > p.cfg.MaxValueLength {
            return fmt.Errorf("value too long for: %s", key)
        }
    }

    return nil
}
```

### 2. Use the Validator

```go
func (p *CustomParser) Parse(r io.Reader, filename string) (map[string]string, error) {
    result := make(map[string]string)

    // ... parsing logic

    // Validate all keys
    for key := range result {
        if err := p.validator.ValidateKey(key); err != nil {
            return nil, fmt.Errorf("invalid key %q: %w", key, err)
        }
    }

    // Validate all values. The built-in parsers always run the baseline value
    // checks; a custom parser should match that, so this is not skipped based
    // on the ValidateValues switch
    for key, value := range result {
        if err := p.validator.ValidateValue(value); err != nil {
            return nil, fmt.Errorf("invalid value for %q: %w", key, err)
        }
    }

    return result, nil
}
```

### 3. Provide Meaningful Errors

Error messages end up in logs and in callers' hands, so do not echo the raw line back in full: run lines that may contain sensitive values through `env.MaskSensitiveInString` first, then put the result into `Content`.

```go
type CustomParseError struct {
    File    string
    Line    int
    Content string // sanitized line content, no plaintext secrets
    Err     error
}

func (e *CustomParseError) Error() string {
    if e.Line > 0 {
        return fmt.Sprintf("%s:%d: %s: %v", e.File, e.Line, e.Content, e.Err)
    }
    return fmt.Sprintf("%s: %s: %v", e.File, e.Content, e.Err)
}

func (e *CustomParseError) Unwrap() error {
    return e.Err
}
```

### 4. Record Audit Logs

```go
func (p *CustomParser) Parse(r io.Reader, filename string) (map[string]string, error) {
    start := time.Now()
    result := make(map[string]string)

    // ... parsing logic

    // Record success
    _ = p.auditor.LogWithDuration(
        env.ActionParse,
        "",
        fmt.Sprintf("parsed %d variables", len(result)),
        true,
        time.Since(start),
    )

    return result, nil
}
```

---

## Complete Example

### Implementing an XML Parser

```go
package main

import (
	"encoding/xml"
	"fmt"
	"io"
	"strings"
	"time"

	"github.com/cybergodev/env"
)

// XML configuration structure
type XMLConfig struct {
	XMLName xml.Name   `xml:"config"`
	Entries []XMLEntry `xml:"entry"`
}

type XMLEntry struct {
	Key   string `xml:"key,attr"`
	Value string `xml:",chardata"`
}

// XMLParser parses the XML format
type XMLParser struct {
	cfg       env.Config
	validator env.Validator
	auditor   env.FullAuditLogger
}

func (p *XMLParser) Parse(r io.Reader, filename string) (map[string]string, error) {
	start := time.Now()

	// Limit the read size
	content, err := io.ReadAll(io.LimitReader(r, p.cfg.MaxFileSize+1))
	if err != nil {
		return nil, err
	}
	if int64(len(content)) > p.cfg.MaxFileSize {
		_ = p.auditor.LogError(env.ActionParse, "", "file exceeds size limit")
		return nil, fmt.Errorf("file exceeds size limit: %d > %d", len(content), p.cfg.MaxFileSize)
	}

	var xmlConfig XMLConfig
	if err := xml.Unmarshal(content, &xmlConfig); err != nil {
		_ = p.auditor.LogError(env.ActionParse, "", "xml parse error: "+err.Error())
		return nil, fmt.Errorf("xml parse error: %w", err)
	}

	result := make(map[string]string)

	for _, entry := range xmlConfig.Entries {
		key := strings.ToUpper(entry.Key)

		// Validate the key length
		if len(key) > p.cfg.MaxKeyLength {
			return nil, fmt.Errorf("key too long: %s", key)
		}

		// Validate the key format
		if err := p.validator.ValidateKey(key); err != nil {
			return nil, fmt.Errorf("invalid key %q: %w", key, err)
		}

		// Validate the value length
		if len(entry.Value) > p.cfg.MaxValueLength {
			return nil, fmt.Errorf("value too long for key: %s", key)
		}

		result[key] = entry.Value
	}

	// Check the variable count
	if len(result) > p.cfg.MaxVariables {
		return nil, fmt.Errorf("too many variables: %d > %d", len(result), p.cfg.MaxVariables)
	}

	_ = p.auditor.LogWithDuration(env.ActionParse, "", "parsed XML: "+filename, true, time.Since(start))
	return result, nil
}

// Define an XML format constant (a private format number, for demonstration
// only; LoadFiles never matches it by extension)
const FormatXML env.FileFormat = 102

func init() {
	// Register the XML parser (number 102 is never matched by LoadFiles;
	// the override in main below is what actually takes effect)
	env.RegisterParser(FormatXML, func(cfg env.Config, f *env.ComponentFactory) (env.EnvParser, error) {
		return &XMLParser{
			cfg:       cfg,
			validator: f.Validator(),
			auditor:   f.Auditor(),
		}, nil
	})
}

func main() {
	// LoadFiles does not auto-route .xml files to the XML parser by extension:
	// DetectFormat recognizes only .env/.json/.yaml/.yml. This example uses
	// ForceRegisterParser to override FormatEnv, and loads the file with a
	// .env extension (content in XML format):
	err := env.ForceRegisterParser(env.FormatEnv, func(cfg env.Config, f *env.ComponentFactory) (env.EnvParser, error) {
		return &XMLParser{
			cfg:       cfg,
			validator: f.Validator(),
			auditor:   f.Auditor(),
		}, nil
	})
	if err != nil {
		panic(err)
	}

	cfg := env.DefaultConfig()
	loader, err := env.New(cfg)
	if err != nil {
		panic(err)
	}
	defer loader.Close()

	/*
	   config.env file content (XML format):
	   <?xml version="1.0"?>
	   <config>
	       <entry key="DATABASE_HOST">localhost</entry>
	       <entry key="DATABASE_PORT">5432</entry>
	   </config>
	*/
	if err := loader.LoadFiles("config.env"); err != nil {
		panic(err)
	}

	fmt.Println(loader.GetString("DATABASE_HOST")) // localhost
	fmt.Println(loader.GetInt("DATABASE_PORT"))    // 5432
}
```

---

## Overriding Built-in Parsers (ForceRegisterParser)

For security reasons `RegisterParser` **refuses** to override the three built-in formats (`FormatEnv`, `FormatJSON`, `FormatYAML`), and registering the same custom format twice also returns an error. Use `ForceRegisterParser` to replace a built-in parser; common scenarios are adding multi-line value syntax extensions to `.env`, attaching custom security checks, or injecting a mock parser in tests:

<!-- check-code: skip -->
```go
err := env.ForceRegisterParser(env.FormatEnv, func(cfg env.Config, factory *env.ComponentFactory) (env.EnvParser, error) {
    return &MyCustomEnvParser{
        validator: factory.Validator(),
        auditor:   factory.Auditor(),
    }, nil
})
```

:::warning Security warning
If the replacement lacks security checks such as key-name validation, value validation, and size limits, the library's default protections are lost entirely. Use `ForceRegisterParser` only when the custom parser implements equivalent checks.
:::

**Registration timing**: same as `RegisterParser` — it must complete before `env.New()` (the registry is snapshotted at `New()`).

## Related Documentation

- [ComponentFactory API](../api-reference/factory) - ComponentFactory and RegisterParser
- [Interfaces](../api-reference/interfaces) - the EnvParser interface definition
- [Config API](../api-reference/config) - configuration options in detail
- [Multi-format Config](./multi-format) - JSON/YAML formats in detail
