---
sidebar_label: "生产检查清单"
title: "生产检查清单 - CyberGo DD | 安全上线检查"
description: "CyberGo DD 生产环境部署前的安全检查清单：基础配置验证、敏感数据过滤启用与测试、文件权限与轮换策略、审计日志与 HMAC 完整性签名、采样与缓冲写入等性能检查项、优雅关闭与生命周期、HIPAA/PCI-DSS 合规检查与监控告警配置。"
sidebar_position: 7
---

# 生产检查清单

上线前请逐项检查以下安全配置，确保日志系统安全可靠。

## 基础配置

- [ ] **日志级别** -- 生产环境设置为 `LevelInfo` 或更高
- [ ] **输出格式** -- 使用 `FormatJSON` 便于日志采集和分析
- [ ] **文件轮换** -- 配置合理的大小限制和保留策略
- [ ] **缓冲刷新** -- 确保程序退出前调用 `Flush()` 或 `Close()`

```go
cfg := dd.DefaultConfig()
cfg.Level = dd.LevelInfo
cfg.Format = dd.FormatJSON
logger, _ := dd.New(cfg)
defer logger.Close()
```

## 安全过滤

- [ ] **启用敏感数据过滤** -- 使用 `DefaultSecurityConfig()` 或更高
- [ ] **自定义模式** -- 根据业务添加特定敏感字段模式
- [ ] **过滤统计监控** -- 定期检查过滤统计，发现异常

```go
logger.SetSecurityConfig(dd.DefaultSecurityConfig())
```

## 文件安全

- [ ] **日志权限** -- 文件权限 `0600`、目录权限 `0700`（库默认值；目录需执行位才能进入）
- [ ] **路径验证** -- 确保日志路径不可被用户输入控制
- [ ] **符号链接** -- 生产环境禁止符号链接
- [ ] **磁盘空间** -- 配置轮换策略防止磁盘写满

## 审计与完整性

- [ ] **审计日志** -- 启用审计日志记录安全事件
- [ ] **完整性签名** -- 启用 HMAC 签名确保日志不可篡改
- [ ] **审计日志独立存储** -- 审计日志与业务日志分开存储

```go
audit, err := dd.NewAuditLogger(dd.DefaultAuditConfig())
if err != nil {
    log.Fatal(err)
}
defer audit.Close()

integrityCfg, err := dd.DefaultIntegrityConfigSafe()
if err != nil {
    log.Fatal(err)
}
signer, err := dd.NewIntegritySigner(integrityCfg)
if err != nil {
    log.Fatal(err)
}
```

## 性能

- [ ] **采样策略** -- 高吞吐场景考虑启用日志采样
- [ ] **缓冲写入** -- 使用 `BufferedWriter` 减少 I/O 次数
- [ ] **同步写入感知** -- 默认写入路径为同步；高吞吐场景使用 `BufferedWriter` 减少系统调用
- [ ] **内存监控** -- 监控日志相关内存使用

## 生命周期

- [ ] **优雅关闭** -- 使用 `Shutdown(ctx)` 而非 `Close()`
- [ ] **超时设置** -- 设置合理的关闭超时（推荐 5-10 秒）
- [ ] **全局日志记录器** -- 通过 `SetDefault()` 替换而非重复创建

```go
ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
defer cancel()
logger.Shutdown(ctx)
```

`Close` 与 `Shutdown` 共用同一关闭序列，都会先等待过滤 goroutine 完成（约 200ms，内置 `WaitForFilterGoroutines`）再关闭 writer，因此不存在「只有 `Close` 才等待」的差异。真正的区别在于：`Shutdown` 在 ctx 到期时提前返回，等待与 writer 清理仍在后台继续完成。若需有界确定的等待（例如关闭前确信没有在途过滤），可先显式调用 `logger.WaitForFilterGoroutines(timeout)` 再关闭。

## 合规检查

- [ ] **HIPAA** -- 医疗行业使用 `HealthcareConfig()`
- [ ] **PCI-DSS** -- 金融行业使用 `FinancialConfig()`
- [ ] **GDPR** -- 确保不记录个人身份信息（PII）
- [ ] **数据保留** -- 配置符合法规的日志保留期限

## 监控告警

- [ ] **写入错误** -- 配置 `SetWriteErrorHandler` 监控写入失败
- [ ] **过滤协程** -- 监控 `ActiveFilterGoroutines()` 数量
- [ ] **审计统计** -- 定期检查审计事件统计
- [ ] **错误码告警** -- 对 `PATH_TRAVERSAL`、`REDOS_PATTERN` 等安全错误码告警

```go
logger.SetWriteErrorHandler(func(w io.Writer, err error) {
    metrics.WriteErrors.Inc()
    alert("日志写入失败：" + err.Error())
})
```

## 下一步

- [安全概述](./) -- 安全特性总览
- [安全过滤 API](../../api-reference/security-audit/security) -- 配置参考
- [性能优化](../../advanced/performance) -- 性能调优
