# Codex 任务书 · 第 5 轮（只剩文档）

第 4 轮因额度不足一开始就退出了。Claude 已在 2026-11-25 核对并运行：
- `npm --prefix server test`：20/20 通过（含 `e2e-content.test.js` 真实内容端到端测试）
- `npm --prefix pipeline test`：10/10 通过
- 根目录 `npm run ci`：退出码 0（server test → pipeline test → `validate-station --all`（6 站全部导出，0 错误 0 警告）→ web typecheck → web build）
- `node pipeline/build.mjs --skip-blender`：4 个任务全部 ok；`node pipeline/build.mjs --only xl`（真实调用 Blender）ok。XL 地面站只剩 `M_PSD_Header_A/B` 两条警告：半高站台门没有门头，属预期。
- `scripts/start.ps1`、`scripts/start.sh`、`server/scripts/start-local.mjs` 已存在。

本轮只写文档，不要再跑耗时的 Blender 任务。可以运行 `npm --prefix server test` 做快速核对。

1. 写 `docs/RUN.md`（中文）：
   - 环境要求（Node ≥ 24；Blender 5.3 只在重新导出资产时需要，路径见 `pipeline/blender-jobs.json`）
   - 一键运行（`scripts/start.ps1` / `scripts/start.sh`，生产模式，ADMIN_TOKEN 随机生成并只打印一次）与开发模式（`--dev`，`GZL1_VITE_PORT`）。请读 `server/scripts/start-local.mjs`，按实际行为写
   - 后台 `/admin`：用 `X-Admin-Token` 登录；填写商品真实购买链接（国内 `cn` / 海外 `global`）、价格、状态；编辑站点内容与 NPC（CMS，20 个历史版本）；`POST /api/v1/admin/reload-content` 热重载
   - 内容修改流程：内容源是 `scripts/03_author_content.py`（`python -I scripts/03_author_content.py` 生成 `data/content/`），然后运行 `node web/scripts/sync-assets.mjs` 同步到前端离线副本，再热重载后端
   - 重新导出 Blender 资产：`node pipeline/build.mjs [--only id,...] [--skip-blender]`，说明 jobs、伴随文件 `.collision.json`，以及 `platform` 和 `xl` 共用 `docs/collision_platform.json`（每个任务跑完 Blender 后立即复制，所以必须顺序执行）
   - 高清静帧：`scripts/30_render.py` 的用法（读脚本参数），输出到 `renders/`
   - 部署（Docker，读 `Dockerfile`）
   - 常见问题：端口占用、离线模式（后端不可用时前端读 `/content`，打卡存 localStorage）、模型额度
   - “CI 状态”一节：写上面列出的结果，并注明日期 2026-11-25
2. `docs/SERVER.md` 更新到 v1.1（NPC、演示订单、内容 CMS、限流分组等，以代码为准），末尾写“与契约的偏差”（对照 `docs/API.md`）。

## 范围
只改 `docs/RUN.md`、`docs/SERVER.md`。不要改代码，也不要停止 8787 / 5173 上正在运行的服务。

## 最后一条消息
改了哪些文件、各节要点、发现的契约偏差。
