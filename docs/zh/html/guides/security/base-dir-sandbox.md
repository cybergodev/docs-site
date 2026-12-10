---
sidebar_label: "路径沙箱实战"
title: "路径沙箱实战 - CyberGo html | AllowedBaseDir 文件安全"
description: "AllowedBaseDir 把文件读取限制在指定目录及其子目录内：OS 文件句柄解析真实路径对抗 symlink 与 junction 逃逸、跨平台路径归一、四道独立防护检查，并以校验与读取共用句柄关闭 TOCTOU 窗口；文件路径来自用户输入时必须显式设置。"
sidebar_position: 12
---

# 路径沙箱实战

本页深入 `AllowedBaseDir` 沙箱：为什么必须用 OS 文件句柄解析真实路径、四道叠加的防护检查，以及校验与读取共用同一句柄如何关闭 TOCTOU 窗口；沙箱在纵深防御中的位置见[安全概述](./index#深度防御架构)。

通过 `ExtractFromFile` 处理来自不可信来源的文件路径时，`AllowedBaseDir` 把可读范围限制在指定目录内。实现位于 `processor.go` 的 `readContained` / `realPath` / `pathWithin`。

### 为什么需要 OS 文件句柄解析

`filepath.EvalSymlinks` **无法**解析 Windows 目录 junction 与 reparse points——这两者无需任何特权即可创建，是 Windows 上绕过路径限制的主要手段。库的做法是：

1. `os.Open()` 打开目标文件，拿到 OS 文件句柄
2. `realPath(f)` 从**已打开的句柄**解析真实磁盘路径
3. `pathWithin(realBase, realTarget)` 判定真实路径是否落在允许目录内
4. 从**同一个已验证句柄** `io.ReadAll` 读取内容

校验与读取共用同一句柄，关闭了 TOCTOU（time-of-check to time-of-use）窗口：校验之后、读取之前把路径替换成符号链接已不可能影响结果，读的是当初校验的那个 inode。

### 跨平台真实路径解析

| 平台 | 解析方式 | 覆盖的重定向类型 |
|------|----------|------------------|
| Linux | 读 `/proc/self/fd/<fd>` 的 link | 符号链接（race-free） |
| macOS / BSD | 读 `/dev/fd/<fd>` 的 link | 符号链接（race-free） |
| 其他 Unix | 回退 `filepath.EvalSymlinks` | 符号链接（残留轻微 TOCTOU） |
| Windows | `GetFinalPathNameByHandleW` | 符号链接 + junction + 所有 reparse points |

Windows 路径返回后剥除 `\\?\` 扩展长度前缀并 `filepath.Clean`，与 `filepath.Abs` 的输出形式一致，后续包含性比较才精确。

### 防护层次

`AllowedBaseDir` 模式下的文件读取叠加四道独立检查：

1. **路径遍历检测**：`filepath.Clean` 后检查是否含 `..` 组件
2. **OS 句柄沙箱**：`realPath` 解析真实路径，`pathWithin` 判定包含关系
3. **大小预检查**：在已验证句柄上 `os.Stat` 检查大小，超 `MaxInputSize` 在 `io.ReadAll` 前拒绝
4. **字节级上限**：读取后仍由 `validateInput` 复检字节数

`AllowedBaseDir` 约束「能读哪个文件」，`MaxInputSize` 约束「文件能多大」，两者正交、互不替代。

:::warning AllowedBaseDir 留空 = 不启用沙箱
`AllowedBaseDir` 默认为空字符串，表示**不做目录限制**（仅保留 `..` 组件检测）。文件路径来自用户输入时必须显式设置。
:::

### 配置示例

```go
cfg := html.DefaultConfig()
// 只允许读取 /var/app/uploads 及其子目录下的文件
cfg.AllowedBaseDir = "/var/app/uploads"

p, err := html.New(cfg)
if err != nil {
	log.Fatal(err)
}
defer p.Close()

// 正常：文件在允许目录内
_, err = p.ExtractFromFile("/var/app/uploads/page.html")

// 被拒绝：通过 symlink/junction 指向外部
_, err = p.ExtractFromFile("/var/app/uploads/escape.txt") // 若它是 junction → /etc
```

越界访问会记录 `AuditEventPathTraversal` 审计事件，并返回包装了「path outside allowed directory」的 `*FileError`；错误中**不包含**解析出的真实路径（避免泄露文件系统布局）。这条错误不匹配任何哨兵，只能按 `FileErr` 的消息判断；路径遍历拒绝则包装 `ErrInvalidFilePath`，可直接用 `errors.Is` 命中。
