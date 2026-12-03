# Codex 任务书 · 第 2 轮（资产管线 + 后端扩展 + CI/部署）

依据用户规划文档《地铁漫游项目.docx》的分工：Codex 负责后端服务、API、鉴权、构建/CI、资产管线脚本、部署。Claude 负责 Blender 建模与导出、Three.js 前端、内容文案。

必读：`docs/PLAN.md`、`docs/API.md`（v1，已实现）、`docs/CONTENT.md`、**`docs/ASSETS.md`（v2，资产规范）**、`docs/SERVER.md`（你上一轮写的）。

## 范围

只改：`pipeline/`（新建，Node 工程）、`server/`、根目录 `package.json`（新建，见 C）、`Dockerfile`、`.dockerignore`、`docs/SERVER.md`、`docs/PIPELINE.md`（新建）、`docs/API.md` 末尾追加 **v1.1** 一节（只追加，不改 v1 已有内容）。
不改：`web/`、`scripts/`（Blender 构建脚本）、`data/`、`assets/`（只读；pipeline 运行时会写 `assets/export/`，但不要提交测试产物以外的东西）、`textures/`。
`pipeline/fetch_exits.py` 是 Claude 写的调研脚本，不要动。

## A. 资产管线 `pipeline/`

Node 24 ESM，依赖 `@gltf-transform/core`、`@gltf-transform/extensions`、`@gltf-transform/functions`、`meshoptimizer`（以及你判断需要的最少依赖）。Windows 环境，避免需要本地编译的原生模块；`sharp` 有预编译包可以用。

1. `pipeline/optimize.mjs <in.glb> <out.glb> [--ktx2|--webp] [--no-instance]`
   dedup → `instance`（把共享 mesh 的节点转成 `EXT_mesh_gpu_instancing`；名字匹配 `^(PSD_._Door|DOOR_|SPAWN_|ANCHOR_|TRAIN_|PED_|NPC_|COL_)` 的节点不参与实例化）→ weld → meshopt 压缩 → 纹理压缩。
   KTX2 需要 KTX-Software 的 `ktx`/`toktx` CLI：先检测；不存在时自动回退 WebP（调用 `textureCompress` + sharp），并在输出 JSON 报告中写明 `textureCodec`。不要自动下载安装二进制。
   输出报告（stdout 一行 JSON + `<out>.report.json`）：输入/输出字节数、三角面数、draw call 估计（mesh primitive × 实例化后节点）、材质数、纹理列表与尺寸、使用的扩展。
2. `pipeline/validate-asset.mjs <file.glb> --kind station|street|train|npc|kit [--station KEY]`
   按 ASSETS.md §2 检查：面数上限（按 kind）、纹理 ≤ 2048 且为 2 的幂、无 `KHR_lights_punctual`、命名前缀（mesh 节点名以 `SM_`/`SK_` 开头，或是 §2/§4 列出的功能节点前缀，或是 `Platform_`/`Column_`/`PSD_` 等组节点——把允许的模式写成配置常量）、+Y up 合理性（包围盒高度 < 宽度×10 之类的粗检）、station kind 必须含 §4 列出的必需节点和可替换材质名。输出 JSON：`{ok, errors[], warnings[], stats}`，有 error 时退出码 1。
3. `pipeline/validate-station.mjs --key KEY` ：用 `server` 的内容校验逻辑（复用，不要复制粘贴一份新的）校验 `data/content/stations/KEY.json` 与 `data/content/npcs/KEY.json`（见 B1），再交叉检查：每个 `exits[].spawn`、`infoPoints`、`checkinSpots`、`shops` 的坐标在 `data/tiles/KEY.json` 的 ±half 范围内，且不落在建筑轮廓内部（点在多边形内即报 warning）。通过后复制到 `assets/export/KEY/station.json`。
4. `pipeline/build.mjs [--only platform,train,xl,chen,KEY...] [--skip-blender]`：编排整条管线——（可选）调用 Blender 无界面运行 `scripts/` 中的构建/导出脚本（命令行在 `pipeline/blender-jobs.json` 中配置，Claude 会往里加条目；你先按 ASSETS.md 写出结构和 1–2 个示例条目，示例脚本不存在时跳过并告警）→ `assets/export/raw/*.glb` → optimize → validate → 写 `assets/export/kit/` 或 `assets/export/<KEY>/`。最后打印汇总表。
5. 测试：`pipeline/test/*.test.mjs`（node:test），用代码生成的小 glb（gltf-transform `Document` 现场构造）测试 instance 排除规则、校验器的各类错误、WebP 回退路径。

## B. 后端扩展（API v1.1，写进 docs/API.md 末尾）

1. **NPC 对话内容**：新内容文件 `data/content/npcs/<KEY>.json`：
   ```json
   { "stationKey": "DSK",
     "npcs": [ { "id": "DSK-N1", "role": "staff|clerk|waiter|passerby", "name": L10n,
                 "scene": "platform|concourse|city|shop", "shopId": "DSK-S1"|null,
                 "x": 0, "y": 0, "heading": 0,
                 "dialog": { "start": "greet",
                   "nodes": { "greet": { "text": L10n,
                     "options": [ { "label": L10n, "next": "nodeId"|null,
                                    "action": "open_exit_board|open_line_map|open_shop|open_menu|open_passport|close"|null } ] } } } } ] }
   ```
   校验：节点引用存在、start 存在、无不可达节点（warning）、passerby 不能有 dialog（规划文档：路人不交互）、shopId 存在于该站 shops。
   接口：`GET /api/v1/stations/:key/npcs` → 该文件内容（缺文件返回 `{"stationKey": KEY, "npcs": []}`）。
2. **饭店点菜（演示订单）**：`commerce.json` 的商品新增可选字段 `kind: "goods" | "dish"`（缺省 goods）；`stations/<KEY>.json` 的 shop 新增可选 `kind: "shop" | "restaurant"`（缺省 shop）。
   - `POST /api/v1/orders`（可选鉴权）Body `{ "shopId": "...", "items": [{ "productId": "...", "qty": 1..20 }], "note"?: "≤120 字符" }`：items 1–30 条；所有商品必须属于该店且 status 不为 hidden；restaurant 只能下 dish。→ `201 { "id": "o_<uuid>", "orderNo": "GZL1-YYYYMMDD-0001"（按日自增）, "shopId", "items": [{ "productId", "name": L10n, "qty", "unitPrice": {amount, currency} }], "total": {amount, currency}, "status": "demo_placed", "createdAt", "message": {"zh": "这是演示订单，不会真实下单或扣款。", "en": "This is a demo order. Nothing is charged or delivered."} }`。限流 20/分钟。
   - `GET /api/v1/orders/:id`：带 token 且为下单者 → 订单；否则 404。
   - 后台 stats 增加 `orders`（按店计数）。
3. **内容 CMS（后台）**：
   - `GET /api/v1/admin/content/:type/:key`（type = `stations` | `npcs`），`PUT` 同路径 Body 为整份 JSON：先在内存里与其余内容组合做**完整**校验（交叉引用），通过后原子写入（临时文件 + rename）`data/content/<type>/<KEY>.json`，旧文件备份到 `data/content/.history/<type>-<KEY>-<UTC 时间戳>.json`（最多保留 20 份/文件），然后热重载。失败返回 400 及错误列表，不写文件。
   - `GET /api/v1/admin/content/history/:type/:key` → 备份列表；`POST .../restore` Body `{ "file": "<备份名>" }` 恢复（同样校验）。
   - `/admin` 页面加“内容”标签页：选择站点 → 文本框编辑 JSON → 校验 → 保存 → 历史与恢复。
   - 测试一律用临时目录里的 fixtures 副本，**不要写真实的 `data/content`**。
4. 现有 v1 行为保持兼容，v1 全部测试继续通过。

## C. CI 与部署

- 根目录 `package.json`（private，无依赖），scripts：`ci` = 依次执行 `npm --prefix server test`、`npm --prefix pipeline test`、`node pipeline/validate-station.mjs --all`（`--all` 校验 data/content 下所有站，缺内容时给出 warning 而不是失败）、`npm --prefix web run typecheck`、`npm --prefix web run build`。`web` 的命令可能因 Claude 正在改前端而失败——这时如实报告，不要去改 web。
- `Dockerfile`（多阶段：构建 web → 生产镜像只含 server + web/dist + data/content + assets/export；`node:24-slim`；非 root 用户；`PORT=8787`；`server/var` 挂卷）与 `.dockerignore`。本机没有 Docker 就只写文件，不需要构建验证，在报告里说明。
- `docs/PIPELINE.md`：管线用法、blender-jobs.json 格式、KTX2/WebP 说明、每个校验项。`docs/SERVER.md` 更新 v1.1。

## 完成标准

`npm --prefix server test` 与 `npm --prefix pipeline test` 全部通过；`node pipeline/optimize.mjs assets/export/raw/chen_hall_user_v0.glb assets/export/kit/chen_hall_test.glb --webp` 能跑通并打印报告（这是用户提供的陈家祠模型，879 个节点各自一个 mesh，用来验证管线；输出文件可以保留）；`node pipeline/validate-asset.mjs assets/export/kit/chen_hall_test.glb --kind street` 能输出报告（有 warning 正常）。
最后一条消息：实现清单、测试结果原文摘要、两条示例命令的输出摘要、与任务书的偏差、未完成项。
