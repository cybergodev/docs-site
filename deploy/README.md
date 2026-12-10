# deploy/ — nginx 响应头参考片段

`dist/` 由 `.github/workflows/deploy.yml`（FTPS）上传到自有服务器，nginx 对外服务。nginx 配置不在本仓库，这里交付**可直接 include 的参考片段** + 用法说明。

## nginx-geo.conf

三个 location 块：

| 匹配 | 来源 | 响应头 |
|------|------|--------|
| `*.md`（全站页面 Markdown 镜像，如 `/zh/json/index.md`） | `scripts/generate-md-mirror.ts` | `Content-Type: text/markdown; charset=utf-8` + `X-Robots-Tag: noindex` |
| `/llms.txt`、`/llms-full*.txt`（站点级 + 按项目全文） | `scripts/generate-llms.ts` | `text/plain; charset=utf-8` + noindex |
| `/search-index/` 下的 JSON（MiniSearch 按语言×项目分索引） | `scripts/generate-search-index.ts` | `application/json; charset=utf-8`（noindex 可选，可删） |

Content-Type 用 `default_type` + `charset` 设置（勿用 `add_header Content-Type`，会追加第二个 Content-Type 头）。

### include 方式

复制片段到服务器，从站点 server 块 include：

```nginx
server {
    listen 443 ssl;
    server_name www.cybergo.dev;
    root /var/www/cybergo;

    include /etc/nginx/snippets/cybergo-geo.conf;
}
```

**add_header 继承陷阱**（片段头部注释亦有全文）：nginx 的 `add_header` 父子不合并——若 server 块已有任意 `add_header`（如 HSTS/CSP），下面各 location 内声明的 `add_header` 会使继承的头部**整组失效**。处理：server 块无 add_header 则直接 include；已有则把那些指令复制进片段每个 location 内（或抽成共享 snippet 两处 include）。include 位置必须是 server 级，勿嵌进其他 location。

## 上线后验证

```bash
curl -sI https://www.cybergo.dev/zh/json/index.md | grep -iE 'content-type|x-robots-tag'
curl -sI https://www.cybergo.dev/llms.txt | grep -iE 'content-type|x-robots-tag'
curl -sI https://www.cybergo.dev/llms-full-json.txt | grep -iE 'content-type|x-robots-tag'
curl -sI https://www.cybergo.dev/search-index/zh/json.json | grep -i content-type
```

期望：md 镜像返回 `text/markdown; charset=utf-8` + `X-Robots-Tag: noindex`；llms 文件返回 `text/plain; charset=utf-8` + noindex；search-index 返回 `application/json; charset=utf-8`。
