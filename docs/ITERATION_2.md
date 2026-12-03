# 第二轮迭代：全局指引、陈家祠、经济系统与商场

状态：2026-11-27。对应反馈第 5、6、7、11、13 条；第 1–4、8–10、12、14 条在此前已完成。

## 第 5 条 全局悬浮指引与路线箭头（收尾）

- 共享模块 `web/src/world/guide.ts`：
  - `NavGrid` 从碰撞墙栅格化可行走网格，Dijkstra 计算到目标的行走距离场，按距离场下坡取路，再用直线可见性做 string pulling，路线尽量直、不穿墙。
  - 屏幕顶部常驻条：目标文字、随视角转动的箭头、剩余步行距离；桌面按 G、触屏点右侧按钮切换目标。
  - 地面箭头按离目标的固定距离摆放，玩家沿箭头走时箭头不跳动；`floorY` 处理站厅台阶、站台、陈家祠抬升地面。
- 已接入站厅（出口/进站/下行扶梯）、站台（出站/候车）、列车（下车/下一站）、街区（打卡点/资料点/商店/返回车站）、店铺（店内目标）。
- 性能（无头 Edge，1600×900）：DSK 街区网格 48.4 万格，首次距离场约 42.6 ms、单次寻路约 1.7 ms；目标不变时距离场缓存，每 2 秒才完整重算路线。

## 第 6 条 体育西路 B 口出站街区

- 街区来自 OSM 瓦片（`data/tiles/urban` + `web/src/world/city/TileBuilder.ts`），B 口出生点由 `scripts/03_author_content.py` 的 `place_exit` 求解：雨棚不压楼、不压主路、前方视野 ≥25 m。
- 当前 B 口出生点为 (116, −19)、朝向 90°，最近建筑中心约 23 m，出站正前方是街道，不再正对一堵墙。
- 新增天环广场、天河城入口门廊（石柱、玻璃门、雨棚、灯、招牌）与门前打卡点，出站后按指引可直达。

## 第 7 条 陈家祠打卡点重做

- 打卡点 `CJC-CK1` 移到聚贤堂内：内容坐标 (−128.7, 115.1)，半径 4 m（必须走上聚贤堂平台才够得着）；运行时按 `floorAt` 放到抬升地面（约 1.16 m），不再在门外空地。
- `CityScene.addNpcs()`：读取内容中 `scene: "city"` 的 NPC，按内容坐标放到地标地面高度，带对话气泡与「按 E 交谈」。
- 陈家祠新增 3 个城市 NPC：
  - 讲解员（游客服务台后）：陈家祠历史、屋脊陶塑、三雕两塑一铸一画；对话可直接打开文创面板。
  - 两名游客（聚贤堂、侧廊）：闲聊与打卡提示。
- 文创面板复用 `openShop`，列出广绣书签、屋脊陶塑冰箱贴、广彩小碟；国内/海外购买按钮已预留，链接未提供时显示「链接即将上线」。
- 游客服务牌移到服务台旁的立牌上，不再挡住讲解员。

## 第 11 条 游戏币与街边餐饮/商店

- 新增 `web/src/app/wallet.ts`：开局 300 游戏币，保存在本机 `gzl1.wallet.v1`；首次进入提示，之后在菜单里显示余额。
- `web/src/ui/panels/menu.ts`：菜单显示余额与合计；余额不足时不能下单；下单成功才扣币，小票显示「游戏币 −¥x，余额 ¥y」。
- `ShopScene` 餐厅流程：
  1. 和老板对话/看菜单，点菜下单；
  2. 点「入座等餐」坐到空桌（第一视角降低视高、切坐姿、不能走动，可转头）；
  3. 托盘从柜台沿弧线送到桌上（约 1.6 s），提示「上菜了」；
  4. 「慢慢享用」后餐具收起，提示「食得开心」；
  5. 「起身」恢复站立与视高。
- 每个可出站站点都有 1 家饭店 + 1 家特色店（XL、CJC、XMK、LSLY、DSK、TYXL）；DSK 东山茶室为示范餐厅，菜单含白切鸡、深井烧鹅、虾饺、叉烧包、干炒牛河、双皮奶、老火例汤、茶位。
- 特色店商品面板均含「实体店地址 / 推广 / 国内购买 / 海外直购」，真实链接补入 `scripts/03_author_content.py` 的 `P(..., links)` 即可。
- 服务端内容校验扩展 NPC 角色：`guide`、`tourist`、`owner`、`chef`。

## 第 13 条 天环广场 / 天河城

- 内容新增 `TYXL-S3` 天环广场、`TYXL-S4` 天河城，`Shop.kind = "mall"`；服务端校验同步允许 `mall`。
- `ShopScene.buildMall()`：30 × 20 m 室内中庭，三面 7 个店铺立面（招牌、玻璃、柜台）、长椅、花池、导览牌、天窗灯带；每座商场 3 个商家 NPC，可对话、可打开礼品面板。
- 新增打卡点 `TYXL-CK2` 天环广场、`TYXL-CK3` 天河城（入口前广场，半径 8 m），街区块的指引会依次引导到两个入口；两处入口另有石柱玻璃门廊。
- 商场内对应商品：天环穹顶明信片 / 帆布袋 / 城市香薰；天河城明信片 / 广州塔冰箱贴 / 广彩茶杯礼盒。

## 需要改动的文件

| 模块 | 文件 |
| --- | --- |
| 指引 | `web/src/world/guide.ts`、各 `scenes/*.ts` 的 guide 接入 |
| 玩家坐姿 | `web/src/core/FPController.ts`、`web/src/world/playerBody.ts` |
| 钱包/菜单 | `web/src/app/wallet.ts`、`web/src/ui/panels/menu.ts`、`web/src/app/App.ts` |
| 餐厅/商场 | `web/src/scenes/ShopScene.ts` |
| 街区 NPC/入口 | `web/src/scenes/CityScene.ts`、`web/src/world/city/chenInterior.ts` |
| 类型/文案 | `web/src/api/types.ts`、`web/src/core/i18n.ts` |
| 内容 | `scripts/03_author_content.py` 及生成的 `data/content/**` |
| 服务端校验 | `server/src/content-validation.js` |
| 测试 | `web/scripts/features.mjs`、`web/scripts/regress.mjs` |

## 功能测试清单

自动化：

1. `cd web && npm run build`：同步资源、TypeScript 检查、Vite 打包。
2. `node scripts/flow.mjs`：10 项主流程（标题→站台→出口→闸机→街区打卡→商店→餐厅→列车）。
3. `node scripts/regress.mjs`：37 项回归（场景回访、到站侧、扶梯、护照、列车交接、继续游戏、UI 布局等）。
4. `node scripts/features.mjs`：18 项本轮验收（指引 4、B 口 1、陈家祠 3、经济/餐饮 5、商场/打卡 5）。

手动：

- 陈家祠：E 口出站，跟随指引进聚贤堂，按 E 盖章；与讲解员对话看历史，点「看看文创商品」检查三件商品与链接占位；两名游客可交谈。
- 餐饮：DSK 东山茶室点白切鸡与烧鹅，确认扣币、入座、上菜、享用、起身；余额不足时下单被拦。
- 商场：TYXL B 口出站，G 切到天环/天河城，跟随箭头到门廊，进门后与 3 位商家对话，导览牌打开礼品面板；两处入口均可打卡。
- 站点覆盖：XL/CJC/XMK/LSLY/DSK 各有一家饭店与一家特色店，门头、店内 NPC、菜单/商品面板可用。
- 回归：G 切换指引不卡顿；M 线路图、P 护照、出口信息、列车到站/开门、扶梯上下楼不受影响。

## 已知限制

- 商场是单层轻量室内场景，未做二层/扶梯；商家 NPC 每店 3 位，后续可加铺位。
- 餐食是低模示意（盘、鸡/鹅块、青菜、饭），不是照片级模型。
- 商品购买链接仍为占位，需在 `03_author_content.py` 的产品 `links` 中补真实地址。
- 游戏币只存本机，不跨设备同步；订单仍是演示订单，不产生真实支付。
- 第 6 条依据 OSM 街区与出生点求解，门廊/商铺为轻量补充，不是手工测绘级还原。


## 效果图

D:/UserData/Desktop/GZL1_效果图确认/第5-7-11-13条/（11 张）：陈家祠讲解员、聚贤堂打卡、文创面板、街区指引、饭店点单/小票/上菜、天环广场与天河城中庭、体育西路 B 口、天环入口门廊。


## 验证结果（2026-11-27 03:10）

- `npm run build`：通过（TypeScript + Vite，0 error）。
- `node scripts/flow.mjs`：10/10 PASS，no page errors。
- `node scripts/regress.mjs`：37/37 PASS，no page errors（日志 `.tmp/regress_clean.log`）。
- `node scripts/features.mjs`：18/18 PASS，no page errors（日志 `.tmp/features_final.log`）。
- 另测：CJC-CK1 与 TYXL-CK2/CK3 均能通过服务端打卡接口返回「打卡成功」。
