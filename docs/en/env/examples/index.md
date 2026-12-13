---
sidebar_label: "Examples Overview"
title: "Examples - CyberGo env | Runnable Go Config Examples"
description: "CyberGo env examples: 14 runnable Go programs covering quick start, presets, SecureValue, auditing, multi-format conversion, YAML streaming, extensibility."
sidebar_position: 1
---

# Examples

The env library ships 14 runnable examples under `examples/` in its source repository. Each example is a self-contained `main` program, and all of them take part in the regular build (`go build ./...`).

## Running the Examples

After cloning the source repository [github.com/cybergodev/env](https://github.com/cybergodev/env), run `go run` from the **project root**:

```bash
git clone https://github.com/cybergodev/env.git
cd env
go run ./examples/01_quickstart/
```

Examples 01–06, 08, and 10–12 read shared configuration files from `examples/data/` via relative paths, so `go run` must be executed from the project root; running from any other directory leaves the data files unread — most examples degrade to default values in their output, while examples 02 and 11 fail outright. Examples 07, 09, 13, and 14 inline their sample data and run from any directory.

### Shared Data Files

| File | Format | Purpose |
|------|--------|---------|
| `config.env` | dotenv | Flat KEY=value pairs, with variable expansion demos |
| `config.json` | JSON | Nested structure (app/db/cache/features) |
| `config.yaml` | YAML | Same structure as JSON, used by the struct mapping example |

## Example Index

| # | Directory | What It Demonstrates | Related Docs |
|---|-----------|----------------------|--------------|
| 01 | `01_quickstart/` | Global-mode basics: `Load` initialization, typed reads with `GetString`/`GetInt`/`GetBool`/`GetDuration`, `Lookup` existence checks, runtime `Set` | [Quick Start](../getting-started/) |
| 02 | `02_loader_config/` | Instance mode with the four config presets (Default/Development/Production/Testing), custom configs, and explicit lifecycle control | [Config](../api-reference/config), [Loader](../api-reference/loader) |
| 03 | `03_type_access/` | Every typed read method: string, int, bool, duration, float, uint, slice, and `Lookup`, including dot-path access | [Quick Start](../getting-started/) |
| 04 | `04_struct_mapping/` | Struct mapping with `env` tags: nested structs, `envDefault` defaults, and serialization | [Struct Mapping](../guides/struct-mapping) |
| 05 | `05_secure_values/` | The `SecureValue` lifecycle: `Close` vs `Release`, memory zeroing, and mlock memory locking | [Memory Locking](../security/memory-locking), [SecureValue](../api-reference/secure-value) |
| 06 | `06_audit_logging/` | The JSON, Channel, and Log audit handlers, automatically recording load, set, and delete events | [Audit Logging](../guides/audit-logging) |
| 07 | `07_marshal_unmarshal/` | Format conversion: map ↔ string, struct ↔ map, multi-format output, and round trips | [Serialization](../guides/serialization) |
| 08 | `08_utilities/` | Utility functions: introspection (`Len`/`Keys`/`All`), key deletion, masking, and format detection | [Multi-format Config](../guides/multi-format) |
| 09 | `09_error_handling/` | Sentinel errors (`errors.Is`) and typed errors (`errors.As`), covering the missing-file and closed-loader scenarios | [Error Handling](../guides/error-handling) |
| 10 | `10_concurrency/` | Concurrent reads, concurrent writes, and mixed read/write access, demonstrating the concurrency safety guaranteed by shard locks | [Concurrency](../guides/concurrency) |
| 11 | `11_advanced/` | Variable expansion (`$VAR` and `${VAR}`), multi-file loading with override, and prefix filtering | [Variable Expansion](../guides/variable-expansion) |
| 12 | `12_extensibility/` | Registering a custom parser with `RegisterParser`, interface-based consumption via `EnvGetter` (dependency injection and test doubles), and custom components (a `CustomAuditor` audit counter) | [Custom Parser](../guides/custom-parser), [Interfaces](../api-reference/interfaces) |
| 13 | `13_customization/` | Custom Validator/Expander/FileSystem, fail-closed auditing (`ErrAuditFailed`), custom Marshaler/Unmarshaler, and brace operators | [Interfaces](../api-reference/interfaces), [Audit Logging](../guides/audit-logging), [Serialization](../guides/serialization) |
| 14 | `14_yaml_streaming/` | Multi-document YAML streaming: one-shot parsing with `UnmarshalYAMLDocuments`, lazy per-document reads with `YAMLDecoder`, writing and round trips with `YAMLEncoder`, and duplicate-key policies | [YAML Streaming](../api-reference/yaml-streaming) |

## Reading Order

Reading the examples in numeric order is recommended. 01–03 cover the global and instance usage modes plus typed reads; 04–07 move into production features such as struct mapping, sensitive-value protection, and auditing; 08–14 advance to utility functions, error handling, advanced features, extensibility, and multi-document YAML streaming. Every example can be verified with `go run` — read it alongside its linked documentation page above.
