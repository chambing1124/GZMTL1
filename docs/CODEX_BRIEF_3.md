# Codex 任务书 · 第 3 轮（收尾：端到端测试、一键运行、CI 验证、文档）

第 2 轮在你运行根目录 CI 时因网关额度中断。Claude 已核对：`server` 19/19、`pipeline` 9/9 测试通过，`optimize` / `validate-asset` 可用，Dockerfile 与 `docs/PIPELINE.md`、`docs/API.md` v1.1 已写好。本轮完成剩余部分。

必读：`docs/PLAN.md`、`docs/API.md`（含 v1.1）、`docs/CONTENT.md`、`docs/ASSETS.md`、`docs/SERVER.md`、`docs/PIPELINE.md`。

## 范围
只改：`server/`、`pipeline/`、根目录 `package.json`、`scripts/start.ps1` 与 `scripts/start.sh`（新建）、`Dockerfile`、`.dockerignore`、`docs/SERVER.md`、`docs/PIPELINE.md`、`docs/RUN.md`（新建）。
不改：`web/`、`data/`、`assets/`、`textures/`、`scripts/` 下已有的 Python 与 Blender 脚本。

## 任务
1. **真实内容端到端测试** `server/test/e2e-content.test.js`：用 `CONTENT_DIR=../data/content`（只读，不写入）启动 `buildApp`，跑通用户完整路径：
   创建访客 → `GET /api/v1/line`（16 站，6 个 explorable）→ `GET /api/v1/stations/DSK` → `POST .../DSK/exit` 选 `B`（不存在，应 404）、选 `A`（closed，消息里带出正确出口 E/F）、选 `C`（no_scene）、选 `F`（open，拿到 spawn 与 visitToken）→ 在 `DSK-CK1` 打卡点坐标处 `POST /api/v1/checkins` 成功、离打卡点 30 m 处失败 → `GET /api/v1/passport` 有 1 枚章 → `GET /api/v1/stations/DSK/npcs` 至少含 1 个 staff 与 1 个 waiter → `POST /api/v1/orders` 在 `DSK-S2` 下两道 dish 成功、混入 goods 失败。
   数据库与卡片目录用临时目录。测试只读 `data/content`，若内容不满足断言，把失败详情写清楚，不要去改内容文件。
2. **根 CI 验证**：运行根目录 `npm run ci`，把每一步的结果如实写进 `docs/RUN.md` 的“CI 状态”一节。`web` 构建如果失败，只报告不修改 web。
3. **一键本地运行**：`scripts/start.ps1`（Windows PowerShell）与 `scripts/start.sh`（Git Bash）：检查 Node ≥ 24 → 依次 `npm ci`（server、web、pipeline，已安装则跳过）→ `web` 的 `npm run build` → 以生产模式启动后端（`WEB_DIST=../web/dist`，`PUBLIC_BASE_URL` 默认 `http://localhost:8787`，`ADMIN_TOKEN` 若未设置则随机生成并打印一次到控制台，不写入文件）→ 打印访问地址 `http://localhost:8787/` 与后台地址 `/admin`。另提供 `--dev` 参数：同时启动后端与 Vite（5173），Ctrl+C 一起退出。
4. **`docs/RUN.md`**（中文）：环境要求；一键运行；开发模式；如何在后台 `/admin` 填写商品真实购买链接（国内/海外）与编辑站点内容；如何重新导出 Blender 资产（引用 `pipeline/build.mjs` 与 `pipeline/blender-jobs.json`，在 jobs 中登记这些已存在的脚本：`scripts/10_build_platform.py`（DSK 地下站：`--station DSK --nosave --export assets/export/raw/SM_platform_underground.glb`；西塱地面站：`--station XL --ground --nosave --export assets/export/raw/SM_platform_xl.glb`）、`scripts/11_build_train.py`、`scripts/20_chen_hall.py --build`，每个导出后还需把同名 `.collision.json` 原样复制到 `assets/export/kit/`——请在 build.mjs 里支持“伴随文件”复制）；部署（Docker）；常见问题（端口占用、离线模式、额度）。
5. `docs/SERVER.md` 更新到 v1.1，并在末尾写“与契约的偏差”。

## 完成标准
`npm --prefix server test`、`npm --prefix pipeline test` 全部通过（含新 e2e 测试）；`node pipeline/build.mjs --skip-blender` 能跑通（只处理已存在的 raw 文件）；`docs/RUN.md` 写好。
最后一条消息：实现清单、测试结果原文摘要、CI 各步骤结果、偏差与未完成项。
