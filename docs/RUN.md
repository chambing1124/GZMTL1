# GZL1 运行手册

以下命令从项目根目录执行。运行漫游需要 Node.js **24 或更高版本**和 npm。仓库已有可用的导出资产，启动网站无需安装 Blender。重新导出模型或渲染静帧时才用 Blender 5.3；重新生成文字内容使用系统 Python 3。

## 一键运行与开发模式

| 环境 | 生产模式 | 开发模式 |
| --- | --- | --- |
| Windows PowerShell | `.\scripts\start.ps1` | `.\scripts\start.ps1 --dev` |
| Bash（含 Git Bash） | `bash scripts/start.sh` | `bash scripts/start.sh --dev` |

启动器检查 `server/`、`web/`、`pipeline/` 的依赖，缺失或检查失败时执行 `npm ci --include=dev`。第一次安装需要能访问 npm 源。

- **生产模式**先同步静态资源、检查 TypeScript 并构建 `web/dist/`，再用后端同源提供页面和 API。默认访问地址为 `http://localhost:8787/`，后台在 `http://localhost:8787/admin`。
- **开发模式**先同步资源，再在同一进程中启动后端与 Vite。前端默认 `http://localhost:5173/`，API 请求经 Vite 代理到后端。`PORT` 控制后端端口，`GZL1_VITE_PORT` 控制 Vite 端口。终端中的 `Open` 和 `Admin` 给出实际地址。
- **管理口令**可通过环境变量或 `server/.env` 设置 `ADMIN_TOKEN`，进程环境优先。两个模式都在口令为空时生成 32 字节随机值，监听成功后仅打印一次 `ADMIN_TOKEN=…`，下次启动会重新生成。预设口令时启动器不回显。`PUBLIC_BASE_URL` 未设置时，分享链接使用该模式的前端地址。

## 后台与商品

打开终端给出的 `/admin`，输入管理口令。页面把口令保存在当前标签页的 `sessionStorage`，每次管理请求都带 `X-Admin-Token` 请求头。

1. 在“统计与商品”找到商品，在“国内链接”（`cn`）和“海外链接”（`global`）分别填写商家提供的真实购买地址。接受 HTTP 或 HTTPS，每条最多 2048 字符；留空并保存会清除该渠道。
2. 填写非负价格和三位大写币种（如 `CNY`），选择 `live`（上线）、`placeholder`（占位）或 `hidden`（隐藏），点击“保存修改”。覆盖值写入 SQLite，在线商品立即生效。公开页面的购买按钮通过 `/go/:productId` 跳转。
3. 在“内容”选择站点和“站点”或“NPC 对话”，编辑完整 JSON，点击“校验”，通过后“保存”。保存即更新后端缓存；“历史版本”按站点、文件类型分别保留最近 20 份旧文件。选择版本后点击“恢复所选版本”，恢复也会重新校验。

## 修改内容与发布

版本库中的内容源是 `scripts/03_author_content.py`。它读取 `data/tiles/` 和 `data/research/exits_official.json`，重写 `data/content/` 中的线路、站点、NPC 与商品文件。若要保留 CMS 编辑，先把这些变更合入生成脚本，再重新生成。

```sh
python -I scripts/03_author_content.py
node server/scripts/validate-content.mjs
node web/scripts/sync-assets.mjs
```

同步将内容复制到 `web/public/content/`，供前端从 `/content` 读取，也会复制瓦片、纹理和已导出的模型。生产站点使用已构建的 `web/dist/`，需执行 `npm --prefix web run build` 并发布新产物，离线副本才会更新。只做了 CMS 编辑时可直接从同步步骤开始。后台商品的数据库覆盖仅对在线 API 生效。

磁盘文件更新后，向运行中的后端发送 `POST /api/v1/admin/reload-content`。以下 Bash 示例使用当前实例的口令（先在调用终端设置 `ADMIN_TOKEN`）。若更换了 `PORT`，同时调整 URL。

```sh
curl -fsS -X POST -H "X-Admin-Token: $ADMIN_TOKEN" http://localhost:8787/api/v1/admin/reload-content
```

成功返回 `ok: true` 和新的 `contentVersion`。整套内容校验失败时返回 HTTP 400，后端继续提供上次通过校验的内容。

## 重新导出 Blender 资产

`pipeline/blender-jobs.json` 的 `blender` 指定可执行文件，当前为 `D:/Blender5.3/blender.exe`；换机器可用环境变量 `BLENDER_BIN` 指向本机 Blender。`jobs` 给出脚本、参数、原始文件和发布路径。

| 任务 ID | 资产 | 发布到 `assets/export/kit/` 的模型 |
| --- | --- | --- |
| `platform` | 东山口地下站台 | `SM_platform_underground.glb` |
| `xl` | 西塱地面站台 | `SM_platform_xl.glb` |
| `train` | 一号线列车 | `SM_Train_L1.glb` |
| `chen` | 陈家祠，使用 `chen_hall_user_v0.glb` 输入 | `SM_ChenHall.glb` |

```sh
node pipeline/build.mjs
node pipeline/build.mjs --only platform,xl
node pipeline/build.mjs --skip-blender
```

语法为 `node pipeline/build.mjs [--only id,...] [--skip-blender]`。默认逐项导出，再优化和校验；`--skip-blender` 复用 `assets/export/raw/` 中的 GLB 和已有碰撞文件，缺少原始 GLB 的任务会标为 `skipped`。每个成功任务发布优化后的 GLB 和 `.glb.report.json`；有碰撞数据的任务还会发布同名 `.collision.json`，`chen` 必须有此伴随文件。

**两个站台任务必须顺序执行。** `platform` 与 `xl` 都把本次碰撞数据写到 `docs/collision_platform.json`。管线在每个任务的 Blender 进程结束后立即将其复制到本任务的 `raw/<模型名>.collision.json`，再随该模型发布。要同时更新两个站台，使用上述单次 `--only platform,xl` 命令；并行启动两个构建进程可能让地下站台拿到地面站台的碰撞数据。导出后按上一节同步资源，生产环境再构建前端。

## 高清静帧

用 Blender 5.3 后台打开含相机的场景。以下命令假设 `blender` 在 PATH 中；也可用本机 Blender 可执行文件的路径。脚本参数放在分隔符 `--` 之后。

```sh
blender -b assets/blender/GZL1_Platform.blend -P scripts/30_render.py -- --cams all --w 3840 --h 2160 --samples 160 --out renders --prefix DSK_
```

| 参数 | 默认值与含义 |
| --- | --- |
| `--cams` | `all` 选择当前场景全部相机；也可传逗号分隔的名称前缀，如 `CAM_P01,CAM_P02` |
| `--w`、`--h` | 默认 1920 × 1080 像素 |
| `--engine` | 默认 `CYCLES`，使用 CPU 并降噪；可传 `EEVEE` 使用 Eevee |
| `--samples`、`--threshold` | Cycles 采样数与自适应阈值，默认 160 和 0.015 |
| `--exposure` | 曝光值，省略时沿用场景设置 |
| `--out`、`--prefix` | 默认写入项目根目录的 `renders/`，前缀默认为空 |

每台选中的相机输出一张 PNG，文件名为前缀加去掉 `CAM_` 的相机名。例如加上 `DSK_` 前缀后，`CAM_P01` 将输出为 `renders/DSK_P01.png`。

## Docker 部署

从项目根目录构建镜像。在宿主机环境中设置 `ADMIN_TOKEN` 和访客可访问的 `PUBLIC_BASE_URL`（本机示例为 `http://localhost:8787`），再将两者传给容器。

```sh
docker build -t gzl1 .
docker run --rm -p 8787:8787 -e ADMIN_TOKEN -e PUBLIC_BASE_URL -v gzl1-var:/app/server/var -v gzl1-content:/app/data/content gzl1
```

Dockerfile 的两个阶段都基于 `node:24-slim`。第一阶段构建前端，运行镜像只装服务端生产依赖，以 `node` 用户监听 8787，同源提供前端、API 与 `/assets/export/`。容器直接运行 `node src/index.js`，管理口令须显式传入；为空时管理 API 返回 403。

`gzl1-var` 保存 SQLite、分享卡片与自动生成的密钥；`gzl1-content` 保存可编辑的内容及 `.history/`。首次挂载空命名卷会从镜像填充内容。已有内容卷在更换镜像后继续生效，发布新版时应同时核对卷内内容与镜像内前端的离线副本。

## 常见问题

- **端口占用。** 启动器遇到占用会报错，Vite 启用 `strictPort`。可保留现有服务，另开终端改用空闲端口。例如在 `server/.env` 分两行填写 `PORT=8788` 和 `GZL1_VITE_PORT=5174`，再以 `--dev` 启动；启动器会将开发代理指向新的后端端口。
- **后端不可用。** 只要静态前端仍可访问，漫游就能读取 `/content/` 下的离线副本。离线打卡写入当前浏览器、当前站点来源的 `localStorage`（`gzl1.localStamps`）；本地印章没有服务器分享链接，清理站点数据会清除它们。
- **模型额度耗尽。** AI 工具的模型额度影响辅助创作。已有内容、GLB、网站启动和本地测试可直接使用；需要复用原始模型做优化、校验时运行 `node pipeline/build.mjs --skip-blender`。

## CI 状态

以下为 **2026-11-25** 已核对的运行记录，来源为第 5 轮任务书。

| 命令 | 结果 |
| --- | --- |
| `npm --prefix server test` | 20/20 通过，包含使用真实内容的 `e2e-content.test.js` |
| `npm --prefix pipeline test` | 10/10 通过 |
| `npm run ci`（根目录） | 退出码 0。依次完成后端测试、管线测试、`validate-station --all`（6 站全部导出，0 错误、0 警告）、前端类型检查和前端构建 |
| `node pipeline/build.mjs --skip-blender` | 4 个任务均为 `ok` |
| `node pipeline/build.mjs --only xl` | 实际调用 Blender，结果为 `ok`。西塱地面站仅有 `M_PSD_Header_A`、`M_PSD_Header_B` 两条预期警告，半高站台门没有门头 |
