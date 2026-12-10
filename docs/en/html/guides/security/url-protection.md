---
sidebar_label: "URL Protection"
title: "URL Protection - CyberGo html | Sanitization and Allowlists"
description: "URI attribute validation: the nine-step normalization pipeline, dangerous scheme detection, the data URL whitelist, and the paths that bypass the sanitizer."
sidebar_position: 11
---

# URL Protection

This page is the deep dive into URI attribute validation: the nine-step normalization and dangerous scheme detection, the data URL whitelist's allow and reject rules, and how the paths that bypass the sanitizer enforce the same scheme policy; see [Security Overview](./index#inspected-uri-attributes) for which attributes enter the pipeline.

URI attribute values pass through a fixed pipeline in `isSafeURIWithAudit`. The pipeline exists for one reason: browsers parse URLs far more leniently than `strings.HasPrefix`, and each step below mirrors a normalization a browser performs but a naive string comparison does not.

```text
Raw URI
  │
  ├─ 1. NFC normalization
  ├─ 2. TrimSpace
  ├─ 3. Strip C0 controls and spaces
  ├─ 4. Strip tab/LF/CR
  ├─ 5. ToLower
  ├─ 6. Length limit (non-data URLs ≤ 2000)
  ├─ 7. Dangerous scheme detection
  ├─ 8. Protocol-relative URL detection
  └─ 9. data URL whitelist
```

1. **NFC normalization**: folds fullwidth and composing characters so variants such as `ｊａｖａｓｃｒｉｐｔ：` cannot disguise a scheme.
2. **Leading/trailing whitespace**: removes Unicode whitespace so a leading space cannot defeat the prefix comparison.
3. **C0 controls and spaces**: browsers strip U+0000–U+001F before scheme resolution; without the same step, `\x01javascript:` slips past detection.
4. **tab / LF / CR**: browsers reassemble `java\tscript:` into `javascript:` before executing it.
5. **Case normalization**: schemes are case-insensitive, so `JavaScript:` equals `javascript:`.
6. **Length limit**: non-data URLs longer than 2000 characters are rejected; data URLs have a separate 100KB ceiling.
7. **Dangerous scheme detection**: `javascript:`, `vbscript:`, `file:`, plus a second ASCII fold for fullwidth Latin characters (U+FF01–U+FF5E).
8. **Protocol-relative forms**: `//javascript:` drops the `//` and leading whitespace, then runs the scheme check; the blacklist on this path additionally includes `data:` — there is no safe protocol-relative data URL.
9. **data URL whitelist**: only explicit image, font, and PDF MIME types pass.

The order is what makes this work: every strip and normalization happens before scheme detection, so detection sees what the browser will eventually see. Plain printable-ASCII URIs take a fast path of direct scheme prefix checks; only URIs containing whitespace, control characters, or non-ASCII bytes run the full pipeline — the only place disguise techniques can appear.

### data URL Whitelist

Only three MIME categories are allowed for data URLs:

| Category | Allowed MIME types |
|----------|--------------------|
| Images | `image/gif`, `image/jpeg`, `image/jpg`, `image/png`, `image/webp`, `image/bmp`, `image/x-icon`, `image/vnd.microsoft.icon`, `image/avif`, `image/apng` |
| Fonts | `font/woff`, `font/woff2`, `font/ttf`, `font/otf`, `application/font-woff`, `application/font-woff2` |
| Documents | `application/pdf` |

Everything else is rejected:

- **`image/svg+xml`**: SVG can embed JavaScript; this is a patch on top of removing the `<svg>` tag.
- **Empty media type**: forms such as `data:;base64,<payload>` or `data:;,...` that declare no MIME type.
- **Oversized data URLs**: bounded by an internal 100KB ceiling so a large base64 blob cannot exhaust memory; the ceiling is not configurable.
- **Invalid base64 characters**: the base64 portion is validated byte by byte against the character set.

:::tip Audit logs truncate data URLs to 256 characters
A data URL may carry a large base64 payload; writing it in full wastes space and can leak embedded content, so `truncateAuditURL` cuts it before recording.
:::

### Paths That Bypass the Sanitizer

`ExtractAllLinks` and the raw-HTML video/audio scan read **unsanitized** text, so both are guarded by `containsDangerousScheme`: it reuses the sanitizer's normalization pipeline (NFC, trim, C0 stripping, tab/LF/CR stripping, fullwidth folding), so both paths enforce one scheme policy. A payload such as `javascript:alert(1).mp4`, disguised as a media URL, is blocked there.
