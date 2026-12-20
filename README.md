# PR 之路 · 安大略移民打分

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

推送到 `main` 后，GitHub Actions 会自动部署到 GitHub Pages（需要在仓库 Settings → Pages 里把 Source 设为 “GitHub Actions”）。Vercel 项目也连着这个仓库，会同时部署到 howlongpr.site。

## 访问统计

`index.html` 里加载了 Vercel Web Analytics 的纯 HTML 脚本（`/_vercel/insights/script.js`）。这个路径只在 Vercel 部署上存在，所以脚本在 `*.github.io`、`localhost` 上不会加载，统计只来自 Vercel 上的访问。需要在 Vercel 项目的 Analytics 页面里启用 Web Analytics，启用后重新部署一次才生效。

## 数据来源

- [IRCC: CRS criteria](https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry/check-score/crs-criteria.html)
- [Ontario Workforce Priority stream](https://www.ontario.ca/page/ontario-workforce-priority-stream)
- [2026 OINP updates](https://www.ontario.ca/page/2026-ontario-immigrant-nominee-program-updates)
