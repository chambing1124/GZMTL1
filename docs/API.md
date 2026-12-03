# GZL1 后端接口契约（v1）

前后端唯一约定。字段名一律 camelCase。时间一律 ISO-8601 UTC 字符串。双语文本统一为 `{"zh": "...", "en": "..."}`（下称 `L10n`）。

- 服务：Node 24 + Fastify 5，ESM，监听 `PORT`（默认 8787）。
- 存储：`node:sqlite`（DatabaseSync），文件 `server/var/gzl1.db`；分享卡片图片 `server/var/cards/`。
- 内容来源：启动时读取 `data/content/`（格式见 `docs/CONTENT.md`），内存缓存；`POST /api/v1/admin/reload-content` 热重载。商品的后台修改存数据库，覆盖 `commerce.json` 中的同 id 字段。
- 环境变量：`PORT`、`PUBLIC_BASE_URL`（默认 `http://localhost:5173`，用于分享链接）、`ADMIN_TOKEN`（未设置则后台接口全部 403）、`TOKEN_SECRET`（HMAC 密钥，未设置时启动生成随机值并写入 `server/var/secret`）、`CONTENT_DIR`（默认 `../data/content`）、`WEB_DIST`（默认 `../web/dist`，存在则托管静态前端）、`CORS_ORIGINS`（逗号分隔，默认 `http://localhost:5173`）。

## 0. 通用

错误格式（所有 4xx/5xx）：
```json
{ "error": { "code": "not_found", "message": "station not found" } }
```
code 取值：`bad_request` `unauthorized` `forbidden` `not_found` `conflict` `payload_too_large` `unsupported_media_type` `rate_limited` `internal`。

鉴权（访客）：`Authorization: Bearer <token>`。token 由 `POST /api/v1/visitors` 签发，库中只存 SHA-256 哈希。
鉴权（后台）：`X-Admin-Token: <ADMIN_TOKEN>`，常量时间比较。

限流（内存，按 IP + 路由组）：visitors 创建 10/分钟；checkins 30/分钟；events 60/分钟；card 上传 10/分钟；其余 300/分钟。超限 429 `rate_limited`。不存原始 IP（如需记录用 `sha256(ip + TOKEN_SECRET)` 截断）。

安全头：`X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`X-Frame-Options: SAMEORIGIN`。请求体 JSON 上限 64KB（卡片上传单独 2MB）。所有入参用 Fastify JSON Schema 校验，SQL 全部参数化。

## 1. 健康与内容

### GET /api/v1/health
`200 {"ok": true, "version": "1.0.0", "time": "...", "contentVersion": "<内容文件 mtime 哈希>"}`

### GET /api/v1/line
返回 `data/content/line.json` 原样（见 CONTENT.md），附加 `"contentVersion"`。

### GET /api/v1/stations
`200 {"stations": [StationSummary]}`，仅 `explorable: true` 的站：
```json
{ "key": "DSK", "name": L10n, "level": "underground", "platformType": "island",
  "transfers": ["6"], "intro": L10n, "sceneExitCount": 1, "infoPointCount": 5, "checkinSpotCount": 1, "shopCount": 3 }
```

### GET /api/v1/stations/:key
`200` 返回 `stations/<KEY>.json` 全量，但**每个 shop 的 `products` 由 id 数组展开为 Product 对象数组**（Product 见 §4，含后台覆盖；`links` 字段不下发原始 URL，只下发 `{"cn": boolean, "global": boolean}` 表示是否可购买）。另外每个 exit 去掉 `spawn` 字段（出生点只在正确出站后下发）。未知 key → 404。

## 2. 出站判定

### POST /api/v1/stations/:key/exit
Body：`{"ref": "B"}`（1–8 字符，`^[A-Z0-9]{1,3}$` 不区分大小写，服务端转大写）。可选鉴权（带 token 时签发 visitToken）。

`200`：
```json
{ "ref": "B", "open": true, "reason": "scene",
  "leadsTo": L10n,
  "message": L10n,
  "spawn": { "x": 12.3, "y": -40.1, "heading": 135 },
  "sceneId": "DSK",
  "visitToken": "<仅当 open 且请求带有效访客 token 时返回>",
  "visitTokenExpiresAt": "..." }
```
`open=false` 时 `reason` ∈ `no_scene`（真实存在但未开放外部场景）| `closed` | `under_construction` | `planned`，不含 `spawn`/`visitToken`，`message` 为对应提示（如“B 出口通往……，该出口外部场景暂未开放，请选择 X 出口”——提示中给出正确出口字母）。
出口字母不存在 → 404 `not_found`。

判定规则：exit `status == "open"` 且 `scene == true` → open。

visitToken：`base64url(JSON{v:visitorId,s:stationKey,e:expUnixSec}) + "." + base64url(HMAC-SHA256(TOKEN_SECRET, payload))`，有效期 6 小时。

## 3. 访客、打卡、护照、分享

### POST /api/v1/visitors
Body（可选）：`{"nickname": "≤24 字符，去除控制字符", "lang": "zh" | "en"}`
`201 {"visitorId": "v_<uuid>", "token": "<43 字符随机 base64url>", "nickname": "...", "lang": "zh", "createdAt": "..."}`

### GET /api/v1/me（鉴权）
`200 {"visitorId", "nickname", "lang", "createdAt", "checkinCount"}`；token 无效 401。

### PATCH /api/v1/me（鉴权）
Body：`{"nickname"?, "lang"?}` → 同 GET /me。

### POST /api/v1/checkins（鉴权）
Body：
```json
{ "stationKey": "DSK", "spotId": "DSK-CK1", "visitToken": "...", "position": { "x": 10.2, "y": -33.0 } }
```
校验：站点与打卡点存在；visitToken 有效、未过期、visitorId 与 stationKey 匹配；`position` 与打卡点 `(x, y)` 距离 ≤ 打卡点 `radius`（米）。失败分别返回 404 / 403 `forbidden`（message 说明原因）/ 400。
幂等：同一访客同一 spotId 已打过卡 → `200` 返回原记录，`created: false`；首次 → `201`，`created: true`。
```json
{ "id": "c_<uuid>", "serial": "L1-DSK-000042", "stationKey": "DSK", "spotId": "DSK-CK1",
  "createdAt": "...", "shareCode": "<10 位 base62>", "shareUrl": "<PUBLIC_BASE_URL>/s/<shareCode>",
  "cardUrl": null, "created": true }
```
serial：按站自增计数（事务内），6 位补零。

### PUT /api/v1/checkins/:id/card（鉴权，仅记录所有者）
Body：原始图片字节，`Content-Type: image/jpeg | image/png | image/webp`，≤ 2MB，校验文件头魔数与 Content-Type 一致，否则 415。保存为 `server/var/cards/<id>.<ext>`（覆盖旧图）。
`200 {"cardUrl": "/cards/<id>.<ext>"}`

### GET /cards/:file
静态返回卡片图片，`Cache-Control: public, max-age=86400`。文件名必须匹配 `^c_[0-9a-f-]{36}\.(jpg|png|webp)$`。

### GET /api/v1/passport（鉴权）
```json
{ "visitor": { "visitorId", "nickname", "lang" },
  "stamps": [ { "id", "serial", "stationKey", "spotId", "createdAt", "shareCode", "shareUrl", "cardUrl" } ],
  "progress": { "visited": 3, "total": 6, "stations": { "XL": true, "CJC": false } },
  "badges": [ { "id": "first_stamp" | "xiguan_walker" | "dongshan_dreamer" | "line1_complete", "name": L10n, "earnedAt": "..." } ] }
```
徽章规则：`first_stamp` 任意 1 枚；`xiguan_walker` CJC+XMK 都有；`dongshan_dreamer` LSLY+DSK 都有；`line1_complete` 6 站全部（以 line.json 中 explorable 站数为准）。

### GET /s/:shareCode
返回 HTML 分享落地页（服务端模板，所有插值 HTML 转义）：`<title>`、`og:title`（“我在广州地铁1号线·东山口打卡”/英文按访客 lang）、`og:description`、`og:image`（卡片绝对 URL，无卡片时用 `/share-default.jpg`）、`og:url`、`twitter:card=summary_large_image`；页面内显示卡片图、序列号、站名，按钮“进入漫游 / Start exploring”链接到 `<PUBLIC_BASE_URL>/?station=<KEY>&from=share`。shareCode 不存在 → 404 HTML 页面。

## 4. 店铺与商品

Product（下发给前端的形态）：
```json
{ "id": "DSK-P1", "shopId": "DSK-S1", "name": L10n, "desc": L10n,
  "price": { "amount": 88, "currency": "CNY" },
  "images": ["/assets/products/DSK-P1.jpg"],
  "tags": ["handmade"], "status": "live" | "placeholder" | "hidden",
  "buy": { "cn": true, "global": false } }
```
`status == "hidden"` 的商品不下发。`buy.cn/global` 表示对应渠道是否有链接。

### GET /api/v1/shops?station=DSK
`200 {"shops": [Shop + products: Product[]]}`；不带 station 返回全部。

### GET /api/v1/products/:id
`200 Product`；不存在或 hidden → 404。

### GET /go/:productId?ch=cn|global&src=scene|modal|share
记录点击（productId、visitorId(可选，读 `v` 查询参数中的 visitorId 或 Bearer)、channel、src、时间），然后：
- 有链接：`302 Location: <存储的 URL 追加 utm_source=gzl1&utm_medium=virtual_tour&utm_campaign=<stationKey>&utm_content=<productId>>`（已有同名参数不覆盖）。
- 无链接：`200` 返回一个简洁 HTML 页“商品链接即将上线 / Link coming soon”，带返回按钮。
只会重定向到数据库/内容文件中存储的 URL，且必须是 `https:`/`http:` 协议；绝不从查询参数读取目标地址。

## 5. 埋点

### POST /api/v1/events（可选鉴权）
Body：`{"events": [{"type": "...", "stationKey"?: "DSK", "ref"?: "B", "id"?: "...", "t": 1732300000000}]}`，最多 50 条。
type 允许值：`session_start` `ride_start` `arrive` `exit_attempt` `scene_enter` `info_open` `checkin` `share` `shop_open` `product_view` `buy_click` `lang_switch`。未知 type 丢弃。`204`。

## 6. 后台（X-Admin-Token）

- `GET /api/v1/admin/stats` → `{"visitors": n, "checkins": {"DSK": n, ...}, "clicks": {"DSK-P1": {"cn": n, "global": n}}, "events": {"scene_enter": n, ...}, "since": "..."}`
- `GET /api/v1/admin/products` → `{"products": [Product + "links": {"cn": url|null, "global": url|null}]}`（后台可见原始 URL）
- `PATCH /api/v1/admin/products/:id` Body 任选：`{"links": {"cn": url|null, "global": url|null}, "price": {...}, "status": "...", "name": L10n, "desc": L10n, "images": [...]}`；URL 必须 http/https 且 ≤ 2048 字符。→ 更新后的 Product（含 links）。
- `POST /api/v1/admin/reload-content` → `{"ok": true, "contentVersion": "..."}`
- `GET /admin` → 单页管理界面（纯 HTML + 原生 JS，无外部 CDN）：输入 ADMIN_TOKEN（存 sessionStorage）、查看统计、编辑商品链接/价格/状态。

## 7. 前端开发代理

Vite 将 `/api`、`/go`、`/s`、`/cards`、`/admin` 代理到 `http://localhost:8787`。生产模式后端托管 `WEB_DIST`，并对非 API 路径回退 `index.html`。

## v1.1 · NPC、演示订单与内容编辑

以下扩展使用原有的 `/api/v1` 路径和鉴权。旧商品的 `kind` 默认为 `goods`，可选 `dish`。旧店铺默认为 `shop`，可选 `restaurant`。公开商品和展开的店铺均返回有效类型。

### NPC 对话

`GET /api/v1/stations/:key/npcs` 返回 `data/content/npcs/<KEY>.json`。线路中已知的站点缺少该文件时返回 200 和 `{"stationKey":"DSK","npcs":[]}`；未知站点返回 404。每个 NPC 有全局唯一的 `id`、双语 `name`、有限数值 `x/y/heading`、`role`（staff、clerk、waiter、passerby）、`scene`（platform、concourse、city、shop）及本站 `shopId` 或 null。

交互角色的 `dialog` 包含起点 ID `start` 和按节点 ID 索引的 `nodes`。每节点含双语 `text` 和 `options[]`。选项含双语 `label`、后继节点 ID 或 null 的 `next`，以及 `action`（open_exit_board、open_line_map、open_shop、open_menu、open_passport、close 或 null）。起点和所有引用都须存在。循环有效，不可达节点产生警告。路人省略 dialog。

### 演示订单

`POST /api/v1/orders` 可匿名或携带访客 Bearer，每 IP 每分钟 20 次。请求示例为 `{"shopId":"DSK-S2","items":[{"productId":"DSK-D1","qty":2}],"note":"少糖"}`。items 为 1–30 行，每行数量为 1–20 的整数，note 可省略，最多 120 字符。所有商品须在该店商品列表中并可见，餐厅只接受 dish。同单商品使用同一币种，混币返回 400。

成功返回 201。字段包括 `id`（o_ 加 UUID）、`orderNo`（GZL1-YYYYMMDD-0001，UTC 按日递增）、`shopId`、`items`（productId、下单时的双语 name、qty、unitPrice）、`total`、`status: "demo_placed"`、UTC `createdAt` 和双语 `message`。unitPrice 和 total 都含 amount、currency。提示为“这是演示订单，不会真实下单或扣款。”和“This is a demo order. Nothing is charged or delivered.”。

`GET /api/v1/orders/:id` 仅向带有效 token 的下单访客返回原订单，否则返回 404。匿名订单仅在创建时返回。`GET /api/v1/admin/stats` 的新增字段 `orders` 为按 shopId 统计的对象，初始值为 `{}`。

### 后台内容 CMS

以下路径均位于 `/api/v1/admin`，使用 X-Admin-Token。type 取 stations 或 npcs，key 取站点代码。

| 方法与路径 | 请求和响应 |
| --- | --- |
| GET /content | 返回可编辑线路站点代码 `{stations:[KEY,...]}` |
| GET /content/:type/:key | 原始编辑 JSON，含站点出生点，商品为 ID |
| POST /content/:type/:key/validate | Body 为整份候选 JSON。与磁盘其余内容联合校验后返回 `{ok:true,warnings:[]}` |
| PUT /content/:type/:key | 同样校验后保存并更新缓存。返回 `{ok:true,contentVersion,warnings:[]}` |
| GET /content/history/:type/:key | 返回 `{files:[...]}`，最近版本在前，最多 20 项 |
| POST /content/history/:type/:key/restore | Body 为 `{"file":"列表中的备份文件名"}`。恢复执行同一完整校验和发布流程 |

内容校验错误返回 400，含标准 error 对象及 `errors` 诊断列表。修正首个阻断错误后可再次预检。校验失败保留当前磁盘版本和内存内容。
