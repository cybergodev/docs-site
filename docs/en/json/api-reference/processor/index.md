---
sidebar_label: "Overview"
title: "Processor - CyberGo JSON | Chaining & Lifecycle"
description: "Processor is a JSON processor instance with config, cache and hooks: Get/Set/Delete, Foreach iteration, Encode encoding, result caching and the Close lifecycle."
sidebar_position: 10
---

# Processor

`Processor` is a JSON processor instance that owns the configuration, the cache and the hooks. Method calls take a JSON string as input just like the package-level functions, but security validation, encoding options and the result cache are governed by that single instance.

## Characteristics

- **Cache**: a result-cache hit skips both parsing and path evaluation
- **Configurable**: `New(cfg)` fixes security validation, encoding and cache parameters
- **Immutable returns**: modification methods return a new string, so they chain
- **Explicit lifecycle**: `Close` releases the cache, validator and hook references

## Creating a Processor

### New

Signature: `func New(cfg ...Config) (*Processor, error)`

Creates a Processor instance. Without `cfg` it uses `DefaultConfig()`; a supplied config is validated and clamped by `Validate` first.

```go
// With the default configuration
processor, err := json.New()
if err != nil {
    panic(err)
}
defer processor.Close()

// With a custom configuration: full security scan enabled
cfg := json.DefaultConfig()
cfg.FullSecurityScan = true
secureProcessor, err := json.New(cfg)
if err != nil {
    panic(err)
}
defer secureProcessor.Close()

// With the security configuration preset
hardenedProcessor, err := json.New(json.SecurityConfig())
if err != nil {
    panic(err)
}
defer hardenedProcessor.Close()
```

## Chaining

Modification and deletion methods return a new JSON string, so each result can feed the next call:

```go
processor, err := json.New()
if err != nil {
    panic(err)
}
defer processor.Close()

data := `{"user":{"name":"Alice","temporary":"x"}}`

// Set multiple values, each step building on the previous result
result1, err := processor.Set(data, "user.name", "CyberGo")
if err != nil {
    panic(err)
}
result2, err := processor.Set(result1, "user.version", "1.0.0")
if err != nil {
    panic(err)
}
finalResult, err := processor.Delete(result2, "user.temporary")
if err != nil {
    panic(err)
}
fmt.Println(finalResult)
// Output: {"user":{"name":"CyberGo","version":"1.0.0"}}
```

## API Directory

| Category | Description |
|----------|-------------|
| [Query & Get](./query) | GetString/Int/Float/Bool/Get/GetWithContext/SafeGet/GetArray/GetObject/GetMultiple/CompilePath/GetCompiled/PreParse/GetFromParsed |
| [Modification Operations](./modify) | Set/SetMultiple/SetCreate/SetMultipleCreate/MergeJSON/MergeMany/CompareJSON |
| [Delete Operations](./delete) | Delete/DeleteClean |
| [Encoding Output](./output) | Encode/EncodePretty/EncodeWithConfig (deprecated)/MarshalIndent/Marshal/Unmarshal/Prettify/Compact/CompactString/CompactBuffer/Indent/HTMLEscape/EncodeBatch/EncodeFields/EncodeStream/ValidateSchema |
| [Parse & Validate](./parse) | Parse/ParseAny/Valid/ValidBytes |
| [Batch Operations](./batch) | ProcessBatch/WarmupCache |
| [JSONL](./jsonl) | StreamJSONL/StreamJSONLParallel/StreamJSONLParallelWithContext/StreamJSONLChunked/StreamJSONLFile/StreamJSONLFileSegmented/StreamJSONLParallelFileSegmented/ForeachJSONL/MapJSONL/ReduceJSONL/FilterJSONL/CollectJSONL/FirstJSONL/ParseJSONL/ToJSONL/ToJSONLString |
| [File I/O](./file-io) | LoadFromFile/LoadFromReader/SaveToFile/MarshalToFile/SaveToWriter/UnmarshalFromFile/ForeachFile family |
| [Iteration Methods](./iterate) | Foreach/ForeachWithPath/ForeachNested/ForeachReturn/ForeachWithError/ForeachNestedWithError/ForeachWithPathAndIterator/ForeachWithPathAndControl/ForeachFile/ForeachFileWithPath/ForeachFileChunked/ForeachFileNested |
| [Lifecycle](./lifecycle) | Close/IsClosed/GetConfig/AddHook/SetLogger/ClearCache/WarmupCache/GetStats/GetHealthStatus/SetGlobalProcessor/ShutdownGlobalProcessor |

---

## Global Processor Management

Package-level functions use an internal global processor. It can be managed through these functions:

### SetGlobalProcessor

Signature: `func SetGlobalProcessor(processor *Processor)`

Sets a custom global processor. All package-level functions (`Get`, `Set`, `Marshal`, and so on) use that instance instead.

**Parameters**

| Name | Type | Description |
|------|------|-------------|
| `processor` | `*Processor` | Custom processor instance |

```go
package main

import (
	"github.com/cybergodev/json"
)

func main() {
	// Create a processor with a custom configuration
	cfg := json.SecurityConfig()
	processor, err := json.New(cfg)
	if err != nil {
		panic(err)
	}

	// Set it as the global processor
	json.SetGlobalProcessor(processor)

	// All package-level functions now use the security configuration
	data, err := json.Get(`{"name":"Alice"}`, "name")
	_ = data
}
```

:::warning
- Passing `nil` does nothing
- The previous global processor is closed automatically
- This function is thread-safe
:::

### ShutdownGlobalProcessor

Signature: `func ShutdownGlobalProcessor()`

Shuts down and removes the global processor and clears its cache. Subsequent package-level operations create a new default processor.

```go
package main

import (
	"github.com/cybergodev/json"
)

func main() {
	// Use the global processor
	data, _ := json.Get(`{"key":"value"}`, "key")
	_ = data

	// Clean up when the application shuts down
	json.ShutdownGlobalProcessor()

	// Later operations create a new default processor
	data2, _ := json.Get(`{"key":"value2"}`, "key")
	_ = data2
}
```

:::tip Use cases
- Long-running services releasing resources at shutdown
- Resetting the processor configuration
- Isolating test cases in test environments
:::

---

## See Also

- [Package Functions](../functions/) - Package-level function reference
- [Config](../config) - Configuration options
- [Interface Definitions](../interfaces) - Hook interfaces
- [Hook System](../../extensions/hooks) - Detailed hook usage guide
