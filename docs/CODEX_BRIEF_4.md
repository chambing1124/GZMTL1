# Codex 任务书 · 第 4 轮（接续第 3 轮收尾）

第 3 轮（`docs/CODEX_BRIEF_3.md`）在最后阶段因网关 429 中断。已经落盘的内容：
- `server/test/e2e-content.test.js`（真实内容端到端测试）
- `server/scripts/start-local.mjs`、`scripts/start.ps1`、`scripts/start.sh`（一键运行，含 `--dev`、`GZL1_VITE_PORT`）
- `pipeline/build.mjs` 的 `.collision.json` 伴随文件复制、`--factory-startup`；`pipeline/blender-jobs.json` 已登记 platform / xl / train / chen 四个任务

**先核对上述文件是否完整可用**（读代码 + 跑测试），有残缺就补齐。然后完成剩余部分：

1. `npm --prefix server test`、`npm --prefix pipeline test` 全部通过（含 e2e）。e2e 测试若因内容不满足断言失败，写清失败详情，不要改 `data/content`。
2. `node pipeline/build.mjs --skip-blender` 跑通（只处理 `assets/export/raw` 下已存在的文件）。
3. 在一个临时端口（如 18787 / 15173，不要占用 8787 与 5173，那是 Claude 正在用的开发服务）验证 `scripts/start.sh` 与 `scripts/start.sh --dev` 能启动并能 Ctrl+C / 结束进程后干净退出。
4. 运行根目录 `npm run ci`，把每一步结果如实写进 `docs/RUN.md` 的“CI 状态”一节。`web` 的 typecheck / build 如果失败，只报告，不修改 `web/`（Claude 同时在改 `web/src`，若失败可能是正在编辑中，稍后重跑一次再下结论）。
5. 写 `docs/RUN.md`（中文）：环境要求；一键运行；开发模式；如何在后台 `/admin` 填写商品真实购买链接（国内/海外）与编辑站点内容；如何重新导出 Blender 资产（`pipeline/build.mjs` + `pipeline/blender-jobs.json`，说明伴随文件）；部署（Docker）；常见问题（端口占用、离线模式、额度）。
6. `docs/SERVER.md` 更新到 v1.1，末尾写“与契约的偏差”。

## 范围
只改：`server/`、`pipeline/`、根目录 `package.json`、`scripts/start.ps1`、`scripts/start.sh`、`Dockerfile`、`.dockerignore`、`docs/SERVER.md`、`docs/PIPELINE.md`、`docs/RUN.md`。
不改：`web/`、`data/`、`assets/`、`textures/`、`scripts/` 下的 Python 与 Blender 脚本。不要停止或重启 8787 / 5173 上已在运行的服务。

## 最后一条消息
实现清单、测试结果原文摘要、CI 各步骤结果、偏差与未完成项。
