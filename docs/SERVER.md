# GZL1 后端运行说明（API v1.1）

后端入口位于 `server/src/index.js`。默认监听 8787，开发前端使用 5173。以下命令从项目根目录开始，需要 Node.js 24 或更高版本及 npm。一键启动、离线资源更新和部署步骤见 [运行手册](RUN.md)。

## 启动与验收

```bash
cd server
npm ci
npm test
node scripts/validate-content.mjs --dir test/fixtures/content
npm start
```

在另一个终端执行 `curl -i http://localhost:8787/api/v1/health`，成功时为 HTTP 200，响应含 `ok`、`version`、UTC 时间和 `contentVersion`。开发时可用 `npm run dev` 监听代码变更。服务监听所有 IPv4 接口。

正式内容位于 `data/content/`。从 `server/` 运行 `node scripts/validate-content.mjs` 校验默认内容，也可用 `--dir <目录>` 指定路径。CLI 首次遇到错误即输出诊断并以非零状态退出。内容尚未交付时，可以运行 `CONTENT_DIR=test/fixtures/content npm start` 体验测试线路。测试文件中的商品链接指向示例域名。

初次启动遇到内容缺失或校验失败时，服务打印警告，站点和店铺列表返回空数组，单项查询返回 404。内容补齐后，带 `X-Admin-Token` 向 `/api/v1/admin/reload-content` 发起 POST 即可发布。只有整套文件通过校验才会替换缓存。重载失败返回 400，继续使用上一次有效内容。版本号由已加载文件的相对路径和纳秒修改时间计算。后台商品修改存入数据库并立即生效。

## 环境变量

可将 `server/.env.example` 复制为 `server/.env` 后填写。`npm start`、`npm run dev` 和本地一键启动器会读取该文件，进程中已设置的变量优先。下表为直接启动后端时的默认配置。两个目录变量的相对路径均以 `server/` 为基准，CLI 的 `--dir` 以当前工作目录为基准。

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `PORT` | `8787` | HTTP 监听端口 |
| `PUBLIC_BASE_URL` | `http://localhost:5173` | 访客可访问的站点地址，用于分享页、卡片和进入漫游按钮的绝对 URL |
| `ADMIN_TOKEN` | 空 | 后台口令。为空时后台 API 均返回 403，管理登录页仍可打开 |
| `TOKEN_SECRET` | 自动生成 | 出站凭证 HMAC 密钥，也是限流散列的盐。未设置时从 `var/secret` 读取或首次生成 |
| `CONTENT_DIR` | `../data/content` | 线路、站点、商品 JSON 根目录 |
| `WEB_DIST` | `../web/dist` | 启动时存在则托管静态前端，前端深链接回退到 `index.html` |
| `CORS_ORIGINS` | `http://localhost:5173` | 允许跨域请求的源，以逗号分隔 |

通过 `/admin` 输入管理口令，可查看累计统计，编辑两个购买渠道、价格和状态。口令保存在当前标签页的 `sessionStorage` 中。PATCH 支持逐渠道覆盖，显式传入 `null` 会清除该渠道。重载时，未覆盖字段随内容文件更新。

## 持久化

数据库文件为 `server/var/gzl1.db`，卡片在 `server/var/cards/`。SQLite 使用外键、WAL 和写事务。首次启动自动建库，已有 v1 数据库在同一写事务内迁移至版本 2。停服备份整个 `var/` 可保留数据库、卡片和自动生成的密钥。手动设置的密钥需随部署配置保存。

| 表 | 字段与约束 |
| --- | --- |
| `schema_version` | `version` 主键，`appliedAt` 为迁移时间。第一次迁移时间用作累计统计的 `since` |
| `visitors` | `visitorId` 主键，`tokenHash` 唯一，另有 `nickname, lang, createdAt`。签发的随机 token 仅在创建响应中明文出现 |
| `station_serials` | `stationKey` 主键，`lastSerial` 记录该站已分配的最大序号 |
| `checkins` | `id` 主键，`visitorId` 外键，另有 `stationKey, spotId, serial, createdAt, shareCode, cardUrl`。`serial` 和 `shareCode` 分别唯一，`(visitorId, spotId)` 联合唯一 |
| `product_overrides` | `productId` 主键，`patch` 为覆盖字段的 JSON |
| `clicks` | `productId, visitorId, channel, src, createdAt`，匿名访问的访客外键为空 |
| `events` | `type, visitorId, stationKey, ref, id, t, createdAt`。`t` 保留客户端毫秒时间戳，`createdAt` 记录服务端 UTC 时间 |
| `order_serials` | `day` 为 UTC 日期（YYYYMMDD）主键，`lastSerial` 为当日最后分配的订单序号 |
| `orders` | `id` 主键，`orderNo` 唯一，`visitorId` 可空，另有 `shopId, note, snapshot`；`snapshot` 保存创建时的订单 JSON |

首次打卡在同一事务内检查已有记录、分配本站序号、写入打卡记录。有效重复请求返回原记录与 `created: false`。上传卡片先写临时文件再替换，切换格式后旧地址返回 404。分享页支持中英文、HTML 转义和 Open Graph，后端自带 `/share-default.jpg` 兜底图。

## NPC 与演示订单

`GET /api/v1/stations/:key/npcs` 按线路站点代码读取 `CONTENT_DIR/npcs/<KEY>.json`。已知站缺文件时返回 200 和 `{"stationKey":"DSK","npcs":[]}`（以 DSK 为例）；未知站返回 404。每个 NPC 有全局唯一 ID、双语名称、坐标、朝向、角色、场景以及本站店铺 ID 或 `null`。站务员、店员和服务员必须有对话图；路人（`passerby`）省略 `dialog`。`start` 和选项的非空 `next` 须指向已有节点，可以循环。不可达节点产生警告，可在内容 CLI、重载日志或 CMS 校验结果中查看。

店铺 `kind` 默认为 `shop`，餐厅使用 `restaurant`；商品 `kind` 默认为 `goods`，菜品使用 `dish`。演示订单记录选择的商品和价格，不产生扣款或配送。

| 操作 | 请求与结果 |
| --- | --- |
| `POST /api/v1/orders` | 可匿名，也可携带访客 Bearer。提供 `shopId`、1–30 行 `items`（每行含 `productId` 和 1–20 的整数 `qty`），可选 `note` 最多 120 字符。商品须属于该店、可见且币种一致，餐厅只接受菜品。店铺不存在返回 404，商品或数量无效、混币返回 400。 |
| 成功创建 | 返回 201，含 `id`、`orderNo`（`GZL1-YYYYMMDD-0001` 起，UTC 按日计数）、`shopId`、`items`、`total`、`status: "demo_placed"`、`createdAt` 和双语 `message`。商品名、数量与有效单价和合计在创建时固定；分配序号和写入订单在同一事务内完成。 |
| `GET /api/v1/orders/:id` | 仅持下单访客有效 Bearer 的请求可读到原快照。缺失或无效 token、其他访客、匿名订单或未知 ID 均返回 404。匿名访客只能在创建响应中取得订单。 |
| `GET /api/v1/admin/stats` | 返回累计访客数、各站打卡数、分商品与渠道的点击数、分类型的事件数和统计起点 `since`。`orders` 按店铺 ID 计数，尚无订单时为 `{}`。 |

使用仓库内容时，向 `POST /api/v1/orders` 提交下面的 JSON，可在东山口餐厅点两份虾饺。

```json
{"shopId":"DSK-S2","items":[{"productId":"DSK-D1","qty":2}],"note":"少盐"}
```

## 内容 CMS

`/admin` 的“内容”页支持站点和 NPC 整份 JSON 的预检、保存、历史查看与恢复。下表路径以 `/api/v1/admin` 为前缀，均需 `X-Admin-Token`。`:type` 取 `stations` 或 `npcs`，`:key` 是站点代码。

| 方法与相对路径 | 行为 |
| --- | --- |
| `GET /content` | 返回 `{stations:[…]}`，列出可探索站点代码 |
| `GET /content/:type/:key` | 读取原始 JSON，站点保留出口出生点和店铺商品 ID |
| `POST /content/:type/:key/validate` | 将整份候选 JSON 与磁盘其余内容联合校验；成功返回 `ok` 和 `warnings`，磁盘与缓存保持原版本 |
| `PUT /content/:type/:key` | 校验并发布整份 JSON，返回 `ok`、`contentVersion`、`warnings` |
| `GET /content/history/:type/:key` | `files` 按新到旧列出该文件最多 20 份备份 |
| `POST /content/history/:type/:key/restore` | 提交 `{"file":"列表中的文件名"}`，复用校验与发布流程；备份不存在返回 404 |
| `POST /reload-content` | 直接改磁盘或运行生成脚本后，重新加载整套内容；成功返回 `ok` 和 `contentVersion` |

CMS 校验失败返回 400，内容诊断在 `errors` 数组中。成功保存时先写临时文件，将已有版本备份到 `CONTENT_DIR/.history/`，再重命名并切换内存快照。历史按类型与站点分别保留；恢复前的当前版本也会进入历史。后端用户需要内容目录写权限，同一文件以最后一次成功保存为准。备份 CMS 数据时应包含内容目录和历史。生成源与前端离线副本的发布步骤见 [运行手册](RUN.md)。

## 限流与请求大小

每个进程按对端 IP 的加盐散列和路由组分别计数，固定的一分钟窗口从该组首个请求开始。超限返回 HTTP 429、`error.code = rate_limited` 和以秒为单位的 `Retry-After`。反向代理后的访客可能共用代理地址的额度；重启会重置计数。

| 组 | 请求 | 每 IP 每分钟 |
| --- | --- | ---: |
| `visitors` | `POST /api/v1/visitors` | 10 |
| `checkins` | `POST /api/v1/checkins` | 30 |
| `events` | `POST /api/v1/events`（每批最多 50 条） | 60 |
| `card` | `PUT /api/v1/checkins/:id/card` | 10 |
| `orders` | `POST /api/v1/orders` | 20 |
| `general` | 其他请求，含读取订单及后台 CMS | 300 |

JSON 请求体上限 64 KiB，卡片上传上限 2 MiB，超出返回 413；卡片 MIME 类型或文件头不符返回 415。

## 测试覆盖

`npm test` 使用 `node --test`。除真实内容端到端测试外，其余用例从 `test/fixtures/content/` 复制数据，在 `var/tests/` 下创建独立目录、数据库和密钥，结束后清理。基础线路共 16 站，陈家祠和西门口可探索。东山徽章用例在自己的副本中增加两站。

| 范围 | 验证内容 |
| --- | --- |
| 内容 | 完整线路、字段类型、全局 ID、相邻区间、出口与出生点、店铺商品引用、非法 URL、CLI 失败退出、缺失启动、重载回滚 |
| 访客与出站 | 昵称清理、语言、鉴权、token 哈希、各类出口及正确字母提示、匿名出站、六小时过期、篡改、串站和串访客 |
| 打卡与护照 | 距离边界、并发重复打卡、分站计数、重启续用、进度和四种徽章的获得时间 |
| 卡片与分享 | 所有权、三种图片魔数、2 MiB 边界、覆盖、缓存头、文件名白名单、分享页双语和转义、默认图与自定义卡片、HTML 404 |
| 商品与统计 | 渠道可用性、隐藏商品、302、原有 UTM 与片段保留、无链接页、访客归因、埋点过滤及 50 条上限、统计汇总 |
| 后台与服务 | 管理鉴权、链接和字段校验、覆盖跨重启保留、JSON 64 KiB 上限、六组限流与恢复、安全头、CORS、静态文件、SPA 回退 |
| NPC、CMS 与订单 | 对话图、全局 ID、整套预检、20 份历史及恢复、订单归属、菜单校验、价格快照、创建额度和并发订单号 |

## 真实内容端到端测试

`test/e2e-content.test.js` 用真实 `../data/content` 启动 `buildApp`，将数据库、密钥和卡片放在系统临时目录，结束后关闭连接并清理。测试覆盖 16 站线路、6 个可探索站、东山口四种出口结果、打卡距离、单枚护照章、站务员和服务员，以及餐厅的两道菜订单和混入商品后的拒单。可从根目录运行 `node --test server/test/e2e-content.test.js`。

## 已知限制

- 打卡距离依据客户端上报的场景坐标。出站凭证绑定访客和站点，有效期为六小时。更换 HMAC 密钥会使先前签发的出站凭证失效。
- 卡片按契约验证 MIME、魔数和大小，图片内容未做完整解码。相同格式的替换沿用原 URL，客户端可能在一天的缓存期内显示旧图。
- 后端直连和生产同源托管均可提供默认分享图。使用独立前端域名时，该域名也需要提供或代理 `/share-default.jpg`，API.md 所列开发代理前缀未包含此路径。


## 容器部署

从项目根运行。镜像使用 Node 24 slim，前端在构建阶段生成，服务以 node 用户监听 8787。命名卷持久化 SQLite、卡片和自动生成的密钥。第二个卷保存 CMS 内容及历史，初次挂载空命名卷时由镜像内容初始化。

~~~sh
docker build -t gzl1 .
docker run --rm -p 8787:8787 -e ADMIN_TOKEN -e PUBLIC_BASE_URL -v gzl1-var:/app/server/var -v gzl1-content:/app/data/content gzl1
~~~

在宿主环境设置 ADMIN_TOKEN 和对外可访问的 PUBLIC_BASE_URL。替换镜像后，已有内容卷继续使用卷内数据。备份时同时保存两个卷与手动配置的密钥。生产导出文件通过 `/assets/export/` 提供，构建输入的 raw 模型和测试 GLB 由 .dockerignore 排除。

## 与契约的偏差

以下对照 [API 契约](API.md) 的通用约定、分路由说明和 v1.1 附录。

| 契约位置 | 实际行为与联调口径 |
| --- | --- |
| 第 2 节（出口编号） | `ref` 同时写有“1–8 字符”和 1–3 位正则。实现接受 1–3 位字母或数字，忽略大小写，响应使用大写。 |
| 第 1、4 节（商品字段） | 公开商品使用 `buy.cn/global`；站点详情中展开的商品还带同值的布尔 `links`，以兼容两处字段名。后台商品的 `links` 返回 URL 或 `null`。 |
| 第 0、3 节（错误格式与分享页） | 分享码无效或不存在时，`/s/:shareCode` 按分享页约定返回 404 HTML；客户端应按路由区分它和 API 的 JSON 错误。 |
| 第 7 节（开发代理） | 契约简写为 `/s`，Vite 实际匹配 `/s/`；正常分享链接可代理。`/share-default.jpg` 由前端静态文件提供，后端也提供同名路径。 |
| v1.1 版本与限流 | 健康检查继续报告契约第 1 节的 `version: "1.0.0"`。功能沿用 `/api/v1`。第 0 节的五组限流加上 v1.1 附录的创建订单组，实际共六组。 |
| 环境变量与启动方式 | 直接启动后端符合契约默认值。一键启动器对空 `ADMIN_TOKEN` 生成临时口令；未设置 `PUBLIC_BASE_URL` 时取实际前端地址（生产默认 8787，开发默认 5173），同时固定托管 `web/dist/`。 |
| v1.1 订单示例与正式数据 | 契约示例把 `DSK-P2` 放进 `DSK-S2` 的订单。实际 `DSK-P2` 是 `DSK-S1` 的商品，在 `DSK-S2` 下单返回 400。使用 `DSK-D1` 等该餐厅的菜品即可得到 201。 |
