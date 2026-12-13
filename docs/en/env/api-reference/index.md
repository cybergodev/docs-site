---
sidebar_label: "API Overview"
title: "API Reference - CyberGo env | Complete Interface Docs"
description: "API reference for CyberGo env: package functions, Config, Loader, SecureValue, interfaces, ComponentFactory, and constants with a linked symbol index."
sidebar_position: 1
---

# API Reference

Complete reference for the public API of the `env` library, organized by functional module, with a cross-page symbol index at the end.

## Core API

- [Package Functions](./functions) - Complete list of package-level convenience functions
- [Loader API](./loader) - Loader type and methods
- [Config API](./config) - Configuration options and presets
- [SecureValue API](./secure-value) - Secure value handling
- [YAML Streaming](./yaml-streaming) - Multi-document YAML decoder, encoder, and one-shot parsing

## Types and Interfaces

- [Interfaces](./interfaces) - All interface type definitions
- [Constants & Errors](./constants) - Constants, sentinel errors, and error types
- [Component Factory](./factory) - ComponentFactory and extension points

## Symbol Index

The main symbols from each API page, grouped by function. Same-named methods and package functions (e.g. `GetString`) each get their own row under "Package-Level Functions" and "Loader Methods"; symbols marked (unexported) are internal library names that cannot be referenced through the `env` package.

### Package-Level Functions

| Symbol | Description | Page |
|--------|-------------|------|
| `Load` | Initialize the default loader | [Package Functions](./functions#load) |
| `LoadWithConfig` | Initialize with a Config | [Package Functions](./functions#loadwithconfig) |
| `Overload` | Last-file-wins initializer | [Package Functions](./functions#overload) |
| `ResetDefaultLoader` | Reset the default loader | [Package Functions](./functions#resetdefaultloader) |
| `ClearInternCache` | Release the key-interning cache | [Package Functions](./functions#clearinterncache) |
| `GetString` | Read a string | [Package Functions](./functions#getstring) |
| `GetInt` | Read an int64 | [Package Functions](./functions#getint) |
| `GetBool` | Read a bool | [Package Functions](./functions#getbool) |
| `GetUint64` | Read a uint64 | [Package Functions](./functions#getuint64) |
| `GetFloat64` | Read a float64 | [Package Functions](./functions#getfloat64) |
| `GetDuration` | Read a duration | [Package Functions](./functions#getduration) |
| `GetSlice` | Generic slice read | [Package Functions](./functions#getslice-t) |
| `GetSliceFrom` | Slice read from an instance | [Package Functions](./functions#getslicefrom-t) |
| `GetSecure` | Read a secret | [Package Functions](./functions#getsecure) |
| `Lookup` | Key existence lookup | [Package Functions](./functions#lookup) |
| `Keys` | All key names | [Package Functions](./functions#keys) |
| `All` | All key/value pairs | [Package Functions](./functions#all) |
| `Len` | Variable count | [Package Functions](./functions#len) |
| `Set` | Set a variable | [Package Functions](./functions#set) |
| `Delete` | Delete a variable | [Package Functions](./functions#delete) |
| `Validate` | Check required keys | [Package Functions](./functions#validate) |
| `ParseInto` | Map to a struct | [Package Functions](./functions#parseinto) |
| `Marshal` | Serialize to a string | [Package Functions](./functions#marshal) |
| `UnmarshalMap` | Parse to a map | [Package Functions](./functions#unmarshalmap) |
| `UnmarshalStruct` | Parse into a struct | [Package Functions](./functions#unmarshalstruct) |
| `UnmarshalMapWithConfig` | Parse to a map with a Config | [Package Functions](./functions#unmarshalmapwithconfig) |
| `UnmarshalStructWithConfig` | Parse into a struct with a Config | [Package Functions](./functions#unmarshalstructwithconfig) |
| `UnmarshalInto` | Fill a struct from a map | [Package Functions](./functions#unmarshalinto) |
| `MarshalStruct` | Struct to map | [Package Functions](./functions#marshalstruct) |
| `IsMarshalError` | Test for a marshal error | [Package Functions](./functions#ismarshalerror) |
| `IsTypeError` | Test for the field-level error aggregate | [Package Functions](./functions#istypeerror) |

### Loader Methods

| Symbol | Description | Page |
|--------|-------------|------|
| `New` | Create a loader instance | [Loader](./loader#new) |
| `LoadFiles` | Load multi-format files | [Loader](./loader#loadfiles) |
| `GetString` | Read a string | [Loader](./loader#getstring) |
| `GetInt` | Read an int64 | [Loader](./loader#getint) |
| `GetBool` | Read a bool | [Loader](./loader#getbool) |
| `GetUint64` | Read a uint64 | [Loader](./loader#getuint64) |
| `GetFloat64` | Read a float64 | [Loader](./loader#getfloat64) |
| `GetDuration` | Read a duration | [Loader](./loader#getduration) |
| `GetSecure` | Read a defensive copy of a secret | [Loader](./loader#getsecure) |
| `Lookup` | Key existence lookup | [Loader](./loader#lookup) |
| `Set` | Set a variable | [Loader](./loader#set) |
| `Delete` | Delete a variable | [Loader](./loader#delete) |
| `Keys` | All key names | [Loader](./loader#keys) |
| `All` | All key/value pairs | [Loader](./loader#all) |
| `Len` | Variable count | [Loader](./loader#len) |
| `Apply` | Apply to the process environment | [Loader](./loader#apply) |
| `IsApplied` | Whether values have been applied | [Loader](./loader#isapplied) |
| `LoadTime` | Time of the last load | [Loader](./loader#loadtime) |
| `Config` | Read-only copy of the config | [Loader](./loader#config) |
| `Validate` | Check required keys | [Loader](./loader#validate) |
| `ParseInto` | Map to a struct | [Loader](./loader#parseinto) |
| `Close` | Close and zero memory | [Loader](./loader#close) |
| `IsClosed` | Whether the loader is closed | [Loader](./loader#isclosed) |

### Config

| Symbol | Description | Page |
|--------|-------------|------|
| `Config` | The configuration struct | [Config](./config#struct-definition) |
| `FileConfig`, `ValidationConfig`, `LimitsConfig`, `JSONConfig`, `YAMLConfig`, `ParsingConfig`, `ComponentConfig` | The seven nested config sections | [Config](./config#nested-structs) |
| `Filenames`, `OverwriteExisting`, `MaxFileSize`, `KeyPattern`, `AuditEnabled`, etc. | All configuration fields | [Config](./config#configuration-fields) |
| `Validate` | Validate the configuration itself | [Config](./config#validate) |
| `IsZero` | Whether the config is the zero value | [Config](./config#iszero) |
| `ExpansionScope` | Expansion scope enum | [Config](./config#expansionscope) |
| `ExpansionFileThenProcess`, `ExpansionFileOnly` | Scope constants | [Config](./config#expansionscope) |
| `DuplicateKeyPolicy` | Duplicate-key enum for a single document | [Config](./config#duplicatekeypolicy-duplicate-keys-within-one-document) |
| `DuplicateKeyInherit`, `DuplicateKeyFirstWins`, `DuplicateKeyLastWins`, `DuplicateKeyError` | Duplicate-key policy constants | [Config](./config#duplicatekeypolicy-duplicate-keys-within-one-document) |
| `AuditFailClosed` | Fail-closed audit switch | [Config](./config#auditfailclosed-bool) |

### Presets, Factory, and Formats

| Symbol | Description | Page |
|--------|-------------|------|
| `DefaultConfig` | Safe default configuration | [Config](./config#defaultconfig) |
| `DevelopmentConfig` | Relaxed development preset | [Config](./config#developmentconfig) |
| `TestingConfig` | Isolated testing preset | [Config](./config#testingconfig) |
| `ProductionConfig` | Strict production preset | [Config](./config#productionconfig) |
| `ComponentFactory` | Component factory type | [Component Factory](./factory#type-definition) |
| `Validator` | Get the validator component | [Component Factory](./factory#validator) |
| `Auditor` | Get the auditor component | [Component Factory](./factory#auditor) |
| `Expander` | Get the expander component | [Component Factory](./factory#expander) |
| `Close` | Close factory resources | [Component Factory](./factory#close) |
| `IsClosed` | Whether the factory is closed | [Component Factory](./factory#isclosed) |
| `RegisterParser` | Register a custom parser | [Component Factory](./factory#registerparser) |
| `ForceRegisterParser` | Forced override registration | [Component Factory](./factory#forceregisterparser) |
| `ParserFactory` | Parser factory signature | [Component Factory](./factory#parserfactory-type) |
| `DetectFormat` | Detect the file format | [Component Factory](./factory#detectformat) |
| `FileFormat` | File format enum | [Component Factory](./factory#fileformat-constants) |
| `FormatAuto`, `FormatEnv`, `FormatJSON`, `FormatYAML` | Built-in format constants | [Component Factory](./factory#fileformat-constants) |
| `String` (`FileFormat` method) | Return the format name | [Component Factory](./factory#fileformat-string) |
| `OSFileSystem` | Operating system implementation | [Component Factory](./factory#osfilesystem) |
| `DefaultFileSystem` | Default instance variable | [Component Factory](./factory#defaultfilesystem) |

### SecureValue and Memory Locking

| Symbol | Description | Page |
|--------|-------------|------|
| `SecureValue` | Secure value type | [SecureValue](./secure-value) |
| `NewSecureValue` | Create a secure value | [SecureValue](./secure-value#newsecurevalue) |
| `NewSecureValueStrict` | Create and report lock failure as an error | [SecureValue](./secure-value#newsecurevaluestrict) |
| `String` | Masked string form | [SecureValue](./secure-value#string) |
| `Reveal` | Read the plaintext | [SecureValue](./secure-value#reveal) |
| `Bytes` | Byte copy | [SecureValue](./secure-value#bytes) |
| `Length` | Value length | [SecureValue](./secure-value#length) |
| `Masked` | Masked representation | [SecureValue](./secure-value#masked) |
| `MarshalJSON` | Masked JSON output | [SecureValue](./secure-value#marshaljson) |
| `MarshalText` | Masked text output | [SecureValue](./secure-value#marshaltext) |
| `Close` | Zero without returning to the pool | [SecureValue](./secure-value#close) |
| `Release` | Zero and return to the pool | [SecureValue](./secure-value#release) |
| `IsClosed` | Whether the value is closed | [SecureValue](./secure-value#isclosed) |
| `IsMemoryLocked` | Whether memory is locked | [SecureValue](./secure-value#ismemorylocked) |
| `MemoryLockError` | Lock failure error | [SecureValue](./secure-value#memorylockerror) |
| `SetMemoryLockEnabled` | Enable memory locking globally | [SecureValue](./secure-value#setmemorylockenabled) |
| `IsMemoryLockEnabled` | Query the global switch | [SecureValue](./secure-value#ismemorylockenabled) |
| `SetMemoryLockStrict` | Strict-mode warnings | [SecureValue](./secure-value#setmemorylockstrict) |
| `IsMemoryLockStrict` | Query strict mode | [SecureValue](./secure-value#ismemorylockstrict) |
| `IsMemoryLockSupported` | Whether the platform supports locking | [SecureValue](./secure-value#ismemorylocksupported) |

### Security Utility Functions

| Symbol | Description | Page |
|--------|-------------|------|
| `ClearBytes` | Zero a byte slice | [SecureValue](./secure-value#clearbytes) |
| `IsSensitiveKey` | Whether a key name is sensitive | [SecureValue](./secure-value#issensitivekey) |
| `MaskValue` | Mask a value based on the key | [SecureValue](./secure-value#maskvalue) |
| `MaskKey` | Mask a key name | [SecureValue](./secure-value#maskkey) |
| `SanitizeForLog` | Sanitize a string for logs | [SecureValue](./secure-value#sanitizeforlog) |
| `MaskSensitiveInString` | Truncate and mask long strings | [SecureValue](./secure-value#masksensitiveinstring) |

### YAML Streaming

| Symbol | Description | Page |
|--------|-------------|------|
| `UnmarshalYAMLDocuments` | Parse multi-document YAML in one call | [YAML Streaming](./yaml-streaming#unmarshalyamldocuments) |
| `UnmarshalYAMLDocumentsWithConfig` | Config-driven multi-document parsing | [YAML Streaming](./yaml-streaming#unmarshalyamldocumentswithconfig) |
| `YAMLDecoder` | Streaming decoder type | [YAML Streaming](./yaml-streaming#yamldecoder) |
| `NewYAMLDecoder` | Create a streaming decoder | [YAML Streaming](./yaml-streaming#newyamldecoder) |
| `YAMLDecoder.Decode` | Read the next document | [YAML Streaming](./yaml-streaming#decode) |
| `YAMLDecoder.DecodeInto` | Map the next document into a struct | [YAML Streaming](./yaml-streaming#decodeinto) |
| `YAMLDecoder.Close` | Release decoder resources | [YAML Streaming](./yaml-streaming#close) |
| `YAMLEncoder` | Streaming encoder type | [YAML Streaming](./yaml-streaming#yamlencoder) |
| `NewYAMLEncoder` | Create a streaming encoder | [YAML Streaming](./yaml-streaming#newyamlencoder) |
| `YAMLEncoder.Encode` | Append one document | [YAML Streaming](./yaml-streaming#encode) |

### Auditing

| Symbol | Description | Page |
|--------|-------------|------|
| `AuditLogger` | Minimal audit interface | [Interfaces](./interfaces#auditlogger) |
| `FullAuditLogger` | Full audit interface | [Interfaces](./interfaces#fullauditlogger) |
| `AuditHandler` | Handler interface | [Interfaces](./interfaces#audithandler) |
| `AuditEvent` | Audit event struct | [Interfaces](./interfaces#auditevent) |
| `AuditAction` | Action type | [Interfaces](./interfaces#auditaction) |
| `ActionLoad`, `ActionParse`, `ActionGet`, `ActionSet`, `ActionDelete`, `ActionValidate`, `ActionExpand`, `ActionSecurity`, `ActionError`, `ActionFileAccess` | The ten action constants | [Interfaces](./interfaces#auditaction) |
| `NewJSONAuditHandler` | JSON handler | [Component Factory](./factory#newjsonaudithandler) |
| `NewLogAuditHandler` | Standard log handler | [Component Factory](./factory#newlogaudithandler) |
| `NewChannelAuditHandler` | Channel handler | [Component Factory](./factory#newchannelaudithandler) |
| `NewNopAuditHandler` | No-op handler | [Component Factory](./factory#newnopaudithandler) |
| `NewCloseableChannelHandler`, `CloseableChannelHandler` | Self-owned channel handler | [Component Factory](./factory#newcloseablechannelhandler) |
| `JSONAuditHandler`, `LogAuditHandler`, `ChannelAuditHandler`, `NopAuditHandler` | Handler implementation types | [Interfaces](./interfaces#jsonaudithandler) |

### Errors and Sentinels

| Symbol | Description | Page |
|--------|-------------|------|
| `ErrFileNotFound`, `ErrFileTooLarge` | File sentinels | [Constants & Errors](./constants#file-errors) |
| `ErrLineTooLong`, `ErrInvalidKey`, `ErrDuplicateKey` | Parse sentinels | [Constants & Errors](./constants#parse-errors) |
| `ErrForbiddenKey`, `ErrSecurityViolation`, `ErrInvalidValue` | Security sentinels | [Constants & Errors](./constants#security-errors) |
| `ErrExpansionDepth` | Expansion sentinel | [Constants & Errors](./constants#expansion-errors) |
| `ErrMaxVariables` | Limit sentinel | [Constants & Errors](./constants#limit-errors) |
| `ErrClosed`, `ErrInvalidConfig`, `ErrAlreadyInitialized`, `ErrNotInitialized`, `ErrMissingRequired` | State sentinels | [Constants & Errors](./constants#state-errors) |
| `ErrAuditFailed` | Audit failure sentinel | [Constants & Errors](./constants#state-errors) |
| `ErrValidateRequiredUnsupported` | Adapter sentinel | [Constants & Errors](./constants#adapter-errors) |
| `ParseError` | Parse error type | [Constants & Errors](./constants#parseerror) |
| `ValidationError` | Validation error type | [Constants & Errors](./constants#validationerror) |
| `SecurityError` | Security error type | [Constants & Errors](./constants#securityerror) |
| `FileError` | File error type | [Constants & Errors](./constants#fileerror) |
| `ExpansionError` | Expansion error type | [Constants & Errors](./constants#expansionerror) |
| `ExpansionErrorKind`, `ExpansionDepthKind`, `ExpansionRequiredKind` | Error kind type and constants | [Constants & Errors](./constants#expansionerror) |
| `JSONError` | JSON parse error | [Constants & Errors](./constants#jsonerror) |
| `YAMLError` | YAML parse error | [Constants & Errors](./constants#yamlerror) |
| `MarshalError` | Marshal error type | [Constants & Errors](./constants#marshalerror) |
| `TypeError` | Field-level error aggregate type | [Constants & Errors](./constants#typeerror) |

### Constants and Limits

| Symbol | Description | Page |
|--------|-------------|------|
| `DefaultMaxFileSize`, `DefaultMaxLineLength`, `DefaultMaxKeyLength`, `DefaultMaxValueLength`, `DefaultMaxVariables`, `DefaultMaxExpansionDepth` | Default limit constants | [Constants & Errors](./constants#default-limits) |
| `DefaultKeyPattern` | Default key-name pattern | [Constants & Errors](./constants#defaultkeypattern) |
| `defaultForbiddenKeysSlice` (unexported) | Built-in forbidden keys | [Constants & Errors](./constants#defaultforbiddenkeys) |
| `internal.Patterns` (unexported) | Sensitive key patterns | [Constants & Errors](./constants#sensitivekeypatterns) |
| Hard limits (unexported) | 100 MB, 64 KB, etc. | [Constants & Errors](./constants#hard-limits) |

### Interfaces

| Symbol | Description | Page |
|--------|-------------|------|
| `EnvLoader` | Composite loader interface | [Interfaces](./interfaces#envloader) |
| `EnvFileLoader` | File loading interface | [Interfaces](./interfaces#envfileloader) |
| `EnvGetter` | Read-only access interface | [Interfaces](./interfaces#envgetter) |
| `EnvSetter` | Write access interface | [Interfaces](./interfaces#envsetter) |
| `EnvApplicator` | Apply to the process environment | [Interfaces](./interfaces#envapplicator) |
| `EnvCloser` | Resource release interface | [Interfaces](./interfaces#envcloser) |
| `Validator` | Composite validation interface | [Interfaces](./interfaces#validator) |
| `KeyValidator` | Key validation interface | [Interfaces](./interfaces#keyvalidator) |
| `ValueValidator` | Value validation interface | [Interfaces](./interfaces#valuevalidator) |
| `RequiredValidator` | Required-key validation interface | [Interfaces](./interfaces#requiredvalidator) |
| `VariableExpander` | Variable expansion interface | [Interfaces](./interfaces#variableexpander) |
| `EnvParser` | Parser interface | [Interfaces](./interfaces#envparser) |
| `EnvStorage` | Storage backend interface | [Interfaces](./interfaces#envstorage) |
| `Marshaler` | Custom serialization | [Interfaces](./interfaces#marshaler) |
| `Unmarshaler` | Custom deserialization | [Interfaces](./interfaces#unmarshaler) |
| `FileSystem` | File system abstraction | [Interfaces](./interfaces#filesystem) |
| `File` | File operations interface | [Interfaces](./interfaces#file) |
