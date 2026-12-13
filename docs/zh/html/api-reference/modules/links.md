---
sidebar_label: "链接提取"
title: "链接提取 - CyberGo HTML | 资源链接提取 API"
description: "CyberGo html 链接提取 API 参考：ExtractAllLinks 与 GroupLinksByType 的签名，八类资源链接、内外链判定规则、Include 字段过滤、相对 URL 解析、BaseURL 自动检测与结果排序去重。"
sidebar_position: 20
---

# 链接提取

`ExtractAllLinks` 枚举 HTML 文档引用的全部资源链接，每条记录带类型标签，可用 `GroupLinksByType` 分组。它与 `Extract` 的正文提取互不影响，也不受 HTML 清洗约束。

## 与 Extract 的关键区别

`ExtractAllLinks` **不应用 HTML 清洗**（`EnableSanitization` 在此无效），因此 `<script src>`、`<link rel="stylesheet">`、`<iframe>`、`<embed>` 中的资源链接都会完整提取。其中 `<script>`、`<iframe>`、`<embed>`、`<object>` 是清洗的移除标签，在 `Extract` 路径中开启清洗（默认）即被整体移除，永远不会进入 `Result`；`<link>` 虽不被移除，但它没有可见内容，对 `Extract` 的文本与链接输出同样没有贡献。

## 结果排序与去重

返回结果**按 URL 升序排列**，并按 URL 去重。对相同输入多次调用会得到完全一致的输出，便于结果比较与缓存复用。同一 URL 出现在多个标签中时只保留一条记录。

## 包函数

```go
func ExtractAllLinks(htmlBytes []byte, cfg ...Config) ([]LinkResource, error)
func ExtractAllLinksFromFile(filePath string, cfg ...Config) ([]LinkResource, error)
func ExtractAllLinksWithContext(ctx context.Context, htmlBytes []byte, cfg ...Config) ([]LinkResource, error)
func ExtractAllLinksFromFileWithContext(ctx context.Context, filePath string, cfg ...Config) ([]LinkResource, error)
```

## Processor 方法

```go
func (p *Processor) ExtractAllLinks(htmlBytes []byte) ([]LinkResource, error)
func (p *Processor) ExtractAllLinksFromFile(filePath string) ([]LinkResource, error)
func (p *Processor) ExtractAllLinksWithContext(ctx context.Context, htmlBytes []byte) ([]LinkResource, error)
func (p *Processor) ExtractAllLinksFromFileWithContext(ctx context.Context, filePath string) ([]LinkResource, error)
```

## 分组工具

### GroupLinksByType

按链接类型分组；`Type` 为空的链接归入 `unknown` 组。

```go
func GroupLinksByType(links []LinkResource) map[string][]LinkResource
```

```go
links, err := html.ExtractAllLinks(data)
if err != nil {
	log.Fatal(err)
}
groups := html.GroupLinksByType(links)

for typ, items := range groups {
	fmt.Printf("类型 %s: %d 个\n", typ, len(items))
}
```

## LinkResource

```go
type LinkResource struct {
	URL   string // 链接地址
	Title string // 链接标题
	Type  string // 链接类型（link, image, video, audio, media, css, js, icon）
}
```

只报告可解析的引用：仅锚点（`#top`）或仅查询串（`?page=2`）的 href 属于页内导航，不产生 `LinkResource`；通不过 URL 校验的 href 同样被跳过。此规则与 `Extract` 路径的 `LinkInfo` 一致。

`Title` 是人类可读标签，各类型有固定回退顺序：`<a>` 依次取 `title` 属性、链接文本，兜底 `"Link"`；图片依次取 `title`、`alt`、URL 末段，兜底 `"Image"`；`<video>`/`<audio>` 依次取 `title`、URL 末段，兜底 `"Video"`/`"Audio"`；`<source>` 与 `<script src>` 取 URL 末段，兜底 `"Media"`/`"Script"`；`<link>` 依次取 `title`、URL 末段，兜底类型名原形（`"css"`/`"icon"`）；`<iframe>`/`<embed>`/`<object>` 的视频链接依次取 `title` 属性、按 URL 平台名拼出的 `"YouTube Video"`/`"Vimeo Video"`/`"Dailymotion Video"`，无法识别平台时兜底 `"Embedded Video"`。

## 链接类型详解

每种 `Type` 对应特定的 HTML 标签来源：

| Type 值 | 来源 HTML 标签 | 控制开关 |
|---------|---------------|----------|
| `link` | `<a href>` | `IncludeContentLinks` / `IncludeExternalLinks` |
| `image` | `<img src>` | `IncludeImages` |
| `video` | `<video src>`、`<source type="video/*">`、`<iframe>`/`<embed>`/`<object>`（视频 URL） | `IncludeVideos` |
| `audio` | `<audio src>`、`<source type="audio/*">` | `IncludeAudios` |
| `media` | `<source>` 无法判定 video/audio 时 | `IncludeVideos` / `IncludeAudios` |
| `css` | `<link rel="stylesheet">` | `IncludeCSS` |
| `js` | `<script src>` | `IncludeJS` |
| `icon` | `<link rel="icon">`、`<link rel="apple-touch-icon">` 等 | `IncludeIcons` |

:::info embed 链接的收录条件
`<iframe>`、`<embed>`、`<object>` 的 `src`/`data` 只有在判定为**视频 URL** 时才被提取——可识别的视频扩展名，或命中 YouTube、Vimeo、Dailymotion 等嵌入模式，两者满足其一即可。命中时类型记为 `video`，非视频 URL 不会被收录。
:::

:::info `<link>` 标签的 type 属性回退
`rel` 令牌未产生收录时（未命中任何已知令牌，或命中但对应开关关闭），若 `type` 属性值包含 `css` 归入 `css`（受 `IncludeCSS` 控制）、包含 `javascript` 归入 `js`（受 `IncludeJS` 控制）；两者都不满足则该 `<link>` 不被收录。`rel` 令牌与 `type` 值的匹配均不区分大小写。
:::

## 配置

链接提取行为可通过 `Config` 的链接过滤字段控制：

```go
cfg := html.DefaultConfig()
cfg.IncludeImages = true
cfg.IncludeCSS = true
cfg.IncludeJS = true
cfg.IncludeExternalLinks = true
cfg.ResolveRelativeURLs = true
cfg.BaseURL = "https://example.com"
```

### 相对 URL 解析

当 `ResolveRelativeURLs=true`（默认）时，相对 URL 会基于 `BaseURL` 解析为绝对 URL：

- 解析逻辑由库内部统一处理（不导出），对内容链接、图片、媒体、source、script、embed、link 标签**一视同仁**
- 协议相对 URL（`//host/path`）原样保留，不解析、也不继承 `BaseURL` 的协议
- 显式设置 `BaseURL` 会跳过自动检测，直接使用你提供的值
- `BaseURL` 为空时从文档自动推导（见「BaseURL 自动检测」）

### 内部与外部链接

内容链接（`<a href>`）由两个开关分别控制内部与外部链接。判定只看**原始 href 的写法**，不比较域名：

| 开关 | 控制范围 | 判定方式 |
|------|----------|----------|
| `IncludeContentLinks` | 内部链接 | 原始 href 是相对路径（如 `/about`、`page.html`） |
| `IncludeExternalLinks` | 外部链接 | 原始 href 以 `http://`、`https://`（不区分大小写）或协议相对 `//` 开头 |

若你把 `BaseURL` 设为 `https://example.com`，同域的绝对链接 `<a href="https://example.com/about">` 仍由 `IncludeExternalLinks` 控制；要计入内部链接，需写成 `<a href="/about">`。

默认两者均为 `true`（提取全部内容链接）。图片、CSS、JS 等其余资源类型不区分内/外，只由各自的 `Include*` 开关控制。

### preload / prefetch 处理

`<link rel="preload" as="...">` 与 `rel="prefetch"` 会根据 `as` 属性路由到不同类型：

| `as` 属性值 | 归入类型 | 控制开关 |
|-------------|----------|----------|
| `style` | `css` | `IncludeCSS` |
| `script` | `js` | `IncludeJS` |
| `image` | `image` | `IncludeImages` |
| `video` | `video` | `IncludeVideos` |
| `audio` | `audio` | `IncludeAudios` |

`dns-prefetch`、`preconnect` 与 preload/prefetch 走同一 `as` 路由；这两个 rel 按规范不携带 `as` 属性，因此不会被收录（`type` 回退仍适用）。

### BaseURL 自动检测

当 `ResolveRelativeURLs=true` 且 `BaseURL` **为空**时，库会从 HTML 文档本身推导 BaseURL，按以下顺序逐项尝试，命中即返回：

1. `<base href>` 标签；
2. `<link rel="canonical" href>`；
3. `<meta property="og:url">` 或非标准的 `<meta property="canonical">` 的 `content`；
4. 文档中出现的首个绝对 URL（从其 `href`/`src` 提取 base）。

该优先级与元数据 `CanonicalURL` 的来源优先级（`<link rel="canonical">` > `og:url`）一致，保证 `Extract` 与 `ExtractAllLinks` 对同一文档报告同一个规范位置。每一层候选都必须能规范化为可用的 base URL——`data:`、`about:blank` 等规范化后为空的声明会被跳过，落到下一层。

## 示例

```go
package main

import (
	"fmt"
	"log"

	"github.com/cybergodev/html"
)

func main() {
	data := []byte(`<html><head>
<link rel="stylesheet" href="/css/main.css">
<link rel="icon" href="/favicon.ico">
<script src="/js/app.js"></script>
</head><body>
<a href="/about">关于我们</a>
<img src="/img/logo.png" alt="Logo">
<video src="/media/intro.mp4"></video>
</body></html>`)

	cfg := html.DefaultConfig()
	cfg.BaseURL = "https://example.com"
	links, err := html.ExtractAllLinks(data, cfg)
	if err != nil {
		log.Fatal(err)
	}

	// 按类型分组后遍历输出
	groups := html.GroupLinksByType(links)
	for typ, items := range groups {
		fmt.Printf("%s（%d 个）:\n", typ, len(items))
		for _, l := range items {
			fmt.Printf("  - %s [%s]\n", l.URL, l.Title)
		}
	}
	// 输出：共 6 个链接（link、image、video、css、js、icon 各 1 个）；
	//       组间顺序不确定（map 遍历）；URL 均已解析为 https://example.com/...
	//       link 组是 /about 解析后的 https://example.com/about，
	//       video 组的 Title 取自最后一段路径 intro.mp4
}
```

## 错误返回

错误返回与 [`Extract`](../core/processor#错误返回) 相同：`ErrProcessorClosed`、`ErrInputTooLarge`、`ErrInvalidHTML`、`ErrMaxDepthExceeded`、`ErrProcessingTimeout`、`ErrInternalPanic`、`ErrTooManyConcurrentOps`。

`*WithContext` 变体还会原样返回 `context.Canceled` / `context.DeadlineExceeded`。

包函数另有两种错误：`ErrMultipleConfigs`（传入 ≥2 个 `Config`）与包裹在 `*ConfigError` 中的 `ErrInvalidConfig`。

`*FromFile` 版本额外返回 `*FileError`，其 `FileErr` 包裹 `ErrFileNotFound`、`ErrNotRegularFile`（FIFO、设备、socket 在打开前即被拒绝）或 `ErrInvalidFilePath`（路径遍历拒绝也包装后者，可用 `errors.Is` 命中）；`AllowedBaseDir` 越界时 `FileErr` 为 `path outside allowed directory`，不匹配任何哨兵。

## 相关文档

- [链接提取实战](../../guides/core-features/link-extraction) — 链接提取的场景化用法
- [配置](../core/config) — `Include*`/`BaseURL` 等链接过滤字段
