---
sidebar_label: "方案对比"
title: "方案对比 - CyberGo HTML | 与 goquery、colly 的选型指南"
description: "CyberGo html 与 goquery、colly 的选型对比指南：内容提取与清洗、CSS 选择器 DOM 查询、爬虫框架三种工具定位的差异，正文识别、元数据提取与编码检测等能力的开箱程度，以及抓取与提取两层如何组合的典型管道与适用场景。"
sidebar_position: 5
---

# 方案对比

CyberGo html 是 Go 的 HTML 内容提取与清洗库：识别页面正文、提取结构化元数据、自动检测编码，并提供整页阅读模式。Go 生态中常见的另两类工具是 goquery（CSS 选择器 DOM 查询库）与 colly（爬虫框架）。三者解决的问题不同，本页说明各自的定位与组合用法。

## 三个工具分别解决什么问题

- **CyberGo html** — 「拿到 HTML 之后」的内容提取：文章识别评分器定位正文、结构化元数据（作者/发布时间/摘要等）、30+ 编码自动检测，`ReadPage` 阅读模式输出可喂给 LLM 的分区 Markdown。
- **goquery** — 「在 DOM 里查询」：基于 `golang.org/x/net/html` 与 CSS 选择器引擎，提供 jQuery 风格的 `Find`/`Each` 遍历 API。选哪个节点、取哪个属性，由你自己写选择器。
- **colly** — 「怎么把页面抓下来」：爬虫框架，覆盖请求调度、并发与限速、URL 规则与回调管线。页面下载完成后，通常还需要一层解析与提取。

## 对比一览

| 维度 | CyberGo html | goquery | colly |
|------|--------------|---------|-------|
| 类型 | 内容提取与清洗库 | CSS 选择器 DOM 查询库 | 爬虫框架 |
| 解决的核心问题 | 正文识别、元数据、编码、阅读模式 | DOM 遍历与选择器查询 | 请求调度、限速、爬取规则 |
| 解析基础 | `golang.org/x/net/html` | `golang.org/x/net/html` + cascadia | 自带下载与解析层 |
| 正文/文章识别 | 内置评分算法 | 自行实现 | 不在职责范围 |
| 元数据提取 | 内置（作者/时间/摘要等） | 自行实现 | 不在职责范围 |
| 编码自动检测 | 内置 30+ 编码 | 自行处理 | 自行处理 |
| 输出 | 纯文本/Markdown/JSON/阅读模式 | DOM 对象（自行组装输出） | 回调中自行处理 |
| 安全防护 | 内容清洗、路径沙箱、审计管道 | 不涉及 | 框架级配置（延迟、robots 等） |

## 选型建议

**何时选 CyberGo html**

- 目标是「把网页变成干净的内容」：新闻聚合、全文检索索引、喂给 LLM/RAG 的语料管道；
- 页面来源编码混杂（GBK、Shift_JIS、Windows-1252 等），需要自动检测；
- 需要作者、发布时间等元数据，而不想手写选择器。

**何时选 goquery**

- 清楚页面结构，需要用 CSS 选择器精确定位节点做自定义解析；
- 需要在 DOM 层做复杂遍历与改写。

**何时选 colly**

- 需要「抓取」这一层：多页面调度、并发限速、URL 过滤；
- 与 CyberGo html 是互补而非竞争：colly 负责把页面抓回来，html 负责把内容提干净。

:::tip 典型组合
colly（或 HTTPC）抓取页面 → CyberGo html 提取正文与元数据 → 交给下游索引或 LLM。需要 CSS 选择器级控制时，在两者之间用 goquery 处理结构化片段。
:::

## 相关指南

- [内容提取实战](./core-features/content-extraction) — Extract 全家族与质量信号
- [阅读模式实战](./core-features/reader-mode) — ReadPage 分区输出给 LLM
- [编码检测实战](./core-features/encoding-detection) — 30+ 编码自动检测的边界
- [批量处理实战](./performance/batch-processing) — 并发批量提取与失败隔离
