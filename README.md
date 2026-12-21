# PR 之路 · 安大略移民打分

**👉 在线使用 / Try it online：[howlongpr.site](https://howlongpr.site/)**

按 2026 年现行政策计算两种分数的静态网站，“水位线”设计（分数是水面，抽签分数线刻在水位尺上），支持深色模式和中英双语（默认中文）。数字和拉丁文字用 Nunito 圆体，字体文件放在 `fonts/`，按 SIL Open Font License 1.1 授权（见 `fonts/OFL.txt`）。

- **Express Entry CRS**：按 IRCC 2026-11-03 版打分标准，包含新的“劳动力市场融入”因子，以及省提名 +600 的联动估算。
- **安省 OINP**：Ontario Workforce Priority 类别 EOI 打分（满分 132）。2026 年 6 月起，这是安省唯一开放的类别。

结果仅供参考，不构成移民或法律建议。

## 本地运行

纯静态文件，不需要构建：

```sh
python3 -m http.server 8000
# 打开 http://localhost:8000
```

## 测试

```sh
node --test tests/*.test.mjs
```

## 更新数据

- 打分规则：`js/scoring.js`
- Express Entry 抽签历史：运行 `node scripts/update-ee-history.mjs`，从 IRCC 官方数据重新生成 `js/ee-history.js`（保留近 400 天）
- 自动更新：`.github/workflows/update-draws.yml` 每天 UTC 14:17（多伦多冬令时上午 9:17）运行一次，也可以在 Actions 页面手动触发。有新的 Express Entry 抽签就自动开一个 PR，没有变化就什么也不做。需要在 Settings → Actions → General → Workflow permissions 里勾选“Allow GitHub Actions to create and approve pull requests”。
- 安省 OWP 抽签：手动更新 `js/data.js` 里的 `OWP_DRAWS`（来源：ontario.ca「Invitations to apply to the OINP」），同时更新 `DATA_UPDATED`
- 文案（中/英）：`js/i18n.js`
- 安全响应头：在 `vercel.json` 里。改了 `index.html` 里的内联 `<script>` 后，要把新的哈希更新到 CSP 的 `script-src`（`node --test tests/security.test.mjs` 会打印出新哈希）。不要用 `onclick=` 这类内联事件，CSP 会拦掉。

推送到 `main` 后，GitHub Actions 会自动部署到 GitHub Pages（需要在仓库 Settings → Pages 里把 Source 设为 “GitHub Actions”）。Vercel 项目也连着这个仓库，会同时部署到 howlongpr.site。

## 搜索引擎收录

每个页面都有自己的网址，搜索引擎可以分别收录：

| 页面 | 中文 | 英文 |
| --- | --- | --- |
| 首页 | `/` | `/en/` |
| CRS 计算器 | `/crs/` | `/en/crs/` |
| OINP 计算器 | `/oinp/` | `/en/oinp/` |

- 各页的标题、描述、canonical（统一指向 `https://howlongpr.site/`）、hreflang、Open Graph 和结构化数据写在 `js/seo.js`。
- `crs/`、`oinp/`、`en/` 下的页面、`sitemap.xml`、`robots.txt` 和 `index.html` 里 `seo:start` 到 `seo:end` 之间的标签都由脚本生成。改了 `index.html` 或 `js/seo.js` 之后运行 `node scripts/build-pages.mjs`；测试和 CI 会检查生成的文件是不是最新的。
- 站内切换页面用真实网址（`history.pushState`），旧的 `#/crs`、`#/oinp` 链接仍然能打开，并会换成新网址。`/en/` 开头的网址总是英文；其他网址按用户上次选的语言，没选过就是中文。
- 分享预览图在 `og/`，用 `node scripts/make-og-images.mjs` 重新生成（需要 Playwright 和中文字体）。
- `vercel.json` 让 `/crs` 这类不带斜杠的网址 308 跳转到 `/crs/`。

## 访问统计

`index.html` 里加载了 Vercel Web Analytics 的纯 HTML 脚本（`/_vercel/insights/script.js`）。这个路径只在 Vercel 部署上存在，所以脚本在 `*.github.io`、`localhost` 上不会加载，统计只来自 Vercel 上的访问。需要在 Vercel 项目的 Analytics 页面里启用 Web Analytics，启用后重新部署一次才生效。

## 数据来源

- [IRCC: CRS criteria](https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/check-score/crs-criteria.html)
- [Ontario Workforce Priority stream](https://www.ontario.ca/page/ontario-workforce-priority-stream)
- [2026 OINP updates](https://www.ontario.ca/page/2026-ontario-immigrant-nominee-program-updates)
