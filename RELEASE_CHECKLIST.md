# XIU 新版本发布文档更新清单 (Release Checklist)

每次 XIU 发布新版本（`vX.Y.Z`）时，请按以下清单同步更新本仓库（`harlanc.github.io`）：

## 1. 必改版本号与顶部公告栏（每次发版必改）

- [ ] **`docusaurus.config.js` -> `themeConfig.announcementBar`**
  - 更新 `id`（例如 `xiu_v0_18_0` -> `xiu_v0_19_0`，**必须修改 `id`**，否则之前点过关闭公告的访客看不到新版本公告）。
  - 更新 `content` 中的 Release 链接（`https://github.com/harlanc/xiu/releases/tag/vX.Y.Z`）以及新版本核心亮点文案。
- [ ] **`src/hooks/useLatestRelease.js` -> `FALLBACK_RELEASE`**
  - 更新 `version` 为 `'vX.Y.Z'`。
  - 更新 `url` 为 `'https://github.com/harlanc/xiu/releases/tag/vX.Y.Z'`。
- [ ] **`i18n/zh-cn/docusaurus-plugin-content-docs/current.json`**
  - 更新 `"version.label".message` 为 `"vX.Y.Z"`。

## 2. 按新特性同步中英文文档

如本版本包含新增配置项、协议能力、CLI 参数或管理 API，需同步更新英文（`docs/docs/`）与中文（`i18n/zh-cn/docusaurus-plugin-content-docs/current/docs/`）两套文档：

- [ ] **文档首页特性列表**：`docs/readme.mdx`
- [ ] **配置文件与 CLI**：`docs/configurations/config-file.md`、`docs/configurations/cli.md`
- [ ] **HTTP 管理 API / 监控指标**：`docs/httpapi/http-api.md`
- [ ] **协议场景说明**：`docs/scenarios/{rtmp,rtsp,webrtc,srt,moq,httpflv,hls}.md`
- [ ] **站点摘要**：`static/llms.txt`

## 3. 快速排查命令

发版更新完后，可用以下命令确认无遗漏的旧版本号：

```bash
grep -rn '0\.18\|releases/tag' \
  --exclude-dir=node_modules --exclude-dir=.docusaurus --exclude-dir=.git \
  --exclude-dir=build --exclude-dir=packages --exclude-dir=fonts \
  --exclude='yarn.lock' .
```
