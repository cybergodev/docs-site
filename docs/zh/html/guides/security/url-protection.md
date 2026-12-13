---
sidebar_label: "URL 安全防护实战"
title: "URL 安全防护实战 - CyberGo HTML | URL 清洗与白名单"
description: "CyberGo html URL 安全防护：URI 属性值经九步归一化管道校验，含 NFC 规范化、控制符与空白剥离、危险协议检测与 data URL 白名单；绕过清洗器的读取路径执行同一套协议策略。"
sidebar_position: 20
---

# URL 安全防护实战

本页深入 URI 属性校验管道：九步归一化与危险协议检测、data URL 白名单的放行与拒绝规则，以及绕过清洗器的读取路径如何执行同一套协议策略；哪些属性会进入该管道，见[安全概述](./index#受检的-uri-属性)。

URI 属性的值经 `isSafeURIWithAudit` 的固定管道校验。管道存在的理由只有一个：浏览器的 URL 解析比 `strings.HasPrefix` 宽松得多，下面每一步都对应一种浏览器会做、而朴素字符串比较不会做的归一化。

```text
原始 URI
  │
  ├─ 1. NFC 规范化
  ├─ 2. TrimSpace
  ├─ 3. 剥离 C0 控制符与空格
  ├─ 4. 剥离 tab/LF/CR
  ├─ 5. ToLower
  ├─ 6. 长度上限（非 data URL ≤ 2000）
  ├─ 7. 危险协议检测
  ├─ 8. 协议相对 URL 检测
  └─ 9. data URL 白名单
```

1. **NFC 规范化**：把全角与组合字符归一，`ｊａｖａｓｃｒｉｐｔ：` 这类变形无法伪装协议。
2. **首尾空白**：去掉 Unicode 空白，避免前导空格让前缀比较失效。
3. **C0 控制符与空格**：浏览器在 scheme 解析前剥掉 U+0000–U+001F，不模拟就能用 `\x01javascript:` 骗过检测。
4. **tab / LF / CR**：浏览器会把 `java\tscript:` 拼回 `javascript:` 再执行。
5. **大小写归一**：scheme 不区分大小写，`JavaScript:` 与 `javascript:` 等价。
6. **长度上限**：非 data URL 超过 2000 字符即拒绝，data URL 另有 100KB 上限。
7. **危险协议检测**：`javascript:`、`vbscript:`、`file:`，并对全角拉丁字符（U+FF01–U+FF5E）再做一次 ASCII 折叠。
8. **协议相对形式**：`//javascript:` 这类写法先去掉 `//` 与前导空白再做协议判定；该路径的黑名单额外包含 `data:`——不存在安全的协议相对 data URL。
9. **data URL 白名单**：只放行图片、字体、PDF 的显式 MIME。

顺序是这套设计的关键：所有剥离与归一都发生在协议检测之前，检测对象必须是浏览器最终会看到的形式。纯可打印 ASCII 的 URI 走快速路径，直接做协议前缀比较；含空白、控制符或非 ASCII 字节的 URI 才进入完整管道——伪装手法只可能出现在后者。

## data URL 白名单

data URL 只放行三类 MIME：

| 类别 | 允许的 MIME 类型 |
|------|------------------|
| 图片 | `image/gif`、`image/jpeg`、`image/jpg`、`image/png`、`image/webp`、`image/bmp`、`image/x-icon`、`image/vnd.microsoft.icon`、`image/avif`、`image/apng` |
| 字体 | `font/woff`、`font/woff2`、`font/ttf`、`font/otf`、`application/font-woff`、`application/font-woff2` |
| 文档 | `application/pdf` |

其余情况一律拒绝：

- **`image/svg+xml`**：SVG 可内嵌 JavaScript，是标签移除之外的补丁。
- **空媒体类型**：`data:;base64,<payload>`、`data:;,...` 这类没有声明 MIME 的形式。
- **超长 data URL**：受内部上限 100KB 约束，防止大段 base64 耗尽内存；该上限不可配置。
- **非法 base64 字符**：base64 部分逐字节校验字符集合法性。

:::tip 审计日志把 data URL 截断到 256 字符
data URL 可能含大段 base64，完整写入日志既占空间又可能泄露嵌入内容，`truncateAuditURL` 会在记录前截断。
:::

## 绕过清洗器的路径

`ExtractAllLinks` 与原始 HTML 中的 video/audio 扫描读取**未清洗**的文本，因此同样用 `containsDangerousScheme` 守卫。该守卫复用与清洗器相同的归一管道（NFC、trim、C0 剥离、tab/LF/CR 剥离、全角折叠），两条路径执行同一套协议策略。`javascript:alert(1).mp4` 这类伪装成媒体 URL 的载荷因此被拦下。
