# 广州地铁1号线 · 城市记忆漫游（GZL1）总体规划

> 分工：Claude（总体规划、前端与视觉、3D 资产管线、内容编排）· Codex / GPT-6.2 Astra（后端服务 `server/`）
> 接口契约以 `docs/API.md` 为唯一准绳，内容数据格式见 `docs/CONTENT.md`。

## 1. 产品定位

以 1 号线为线索的第一视角网页 3D 漫游。用户乘坐 1 号线列车，在 6 个文化代表站下车，**只有选对真实出口**才会加载站外街区场景。场景内有人文信息弹窗、线上打卡（集章护照 + 分享卡片）、本土店铺商品链接（海外直购）。

首批站点（data key）：

| key | 站名 | 场景主题 |
|---|---|---|
| XL | 西塱 Xilang | 地面段 · 30 年记忆 · 芳村花地 |
| CJC | 陈家祠 Chen Clan Academy | 西关 · 岭南工艺 · 陈氏书院 |
| XMK | 西门口 Ximenkou | 古城西门 · 瓮城遗址 · 骑楼 |
| LSLY | 烈士陵园 Martyrs' Park | 广州起义 · 中山三路 · 东园 |
| DSK | 东山口 Dongshankou | 东山洋楼 · 新河浦 · 小店街区 |
| TYXL | 体育西路 Tiyu Xilu | 天河 CBD · 天河城 · 体育中心 |

## 2. 体验流程（前端状态机）

```
Title(选语言/开始) → Ride(车厢内，线路图选目的站，途中记忆卡片)
   → Platform(到站，第一人称走出车门；站台：老式屏蔽门/不锈钢长椅/立柱/导向牌/轨道)
   → ExitBoard(走到扶梯口的出口导向牌，选择出口)
        ├─ 正确出口 → (扶梯上行转场) → City(站外街区：信息点/打卡点/店铺)
        └─ 其他出口 → 提示“该出口外部场景暂未开放”，并给出该出口真实通往信息
   City → 回到出口 → Platform → 上车 → Ride ...
任意时刻：护照（打卡记录）、线路图、语言切换、画质切换
```

规则：出口判定以后端 `POST /api/v1/stations/:key/exit` 为准（离线时前端用同一份内容数据判定）。正确出站后后端签发 `visitToken`，打卡必须携带该站有效 `visitToken`（“必须真的从出口走到打卡点”）。

## 3. 技术架构

```
GZL1_Project/
  data/osm_raw, data/tiles   OSM 原始与切片数据（本地米制坐标 x=东 y=北，原点=车站节点）
  data/research/             调研结果（站点核查 JSON、规格/历史/UX 文档）
  data/content/              ★ 内容单一来源：line.json / stations/<KEY>.json / commerce.json
  textures/                  程序生成贴图（无第三方图像）
  scripts/                   Python + Blender 5.3 无界面资产管线（Claude）
  blend/                     .blend 源文件
  renders/                   高清演示静帧（Cycles）
  web/                       前端 Vite + TypeScript + Three.js（Claude）
  server/                    后端 Node 24 + Fastify + node:sqlite（Codex）
  docs/                      PLAN / API / CONTENT / 设计说明
```

- 前端开发端口 5173，Vite 代理 `/api`、`/go`、`/s`、`/cards` 到后端 8787。生产环境由后端托管 `web/dist`。
- 前端离线兜底：后端不可用时读取 `web/public/content/`（由 `data/content` 同步），打卡存 localStorage，提示“离线模式”。
- 3D 资产：站台、列车在 Blender 中按真实尺寸建模 → Cycles 渲染静帧 + 导出 GLB（meshopt 压缩）给 Three.js；街区由前端在运行时读取 OSM 切片挤出生成（体积小、可按站切换）。
- 性能目标：Intel Iris Xe 级核显 1080p ≥ 40fps（站台 < 250k 三角面、< 120 draw call，贴图 ≤ 2K）。

## 4. 视觉规范

- 3D：低饱和度写实，AgX 色调映射，整体饱和度约 0.8；远处行人为低模灰色剪影，只作尺度参照。
- 站台形制：1 号线老式屏蔽门（门头含线路图条与站名）、不锈钢候车长椅、立柱、悬挂导向牌、PIS 屏、灯箱广告、整体道床 + 60kg/m 钢轨 + 架空刚性接触网。尺寸以 `data/research/line1_platform_train_spec.md` 为准。
- UI：地铁导向系统语言。石墨深灰面板 `#2C2F32`，1 号线黄 `#F3D03E` 作强调色（少量），文化内容卡片用米白纸色 `#EDEAE3` + 宋体标题，印章红 `#B5473A`。字体使用系统字体栈（国内可访问，不依赖外网 CDN）。
- 双语：中文 / English 全量，默认跟随浏览器语言。

## 5. 里程碑

1. 调研与内容（站点出口、地标、人文、店铺；站台/列车规格）→ `data/research`、`data/content`
2. 接口契约 + 后端（Codex）
3. 前端骨架：引擎、第一人称控制、状态机、API 客户端、UI 外壳
4. 站台/列车 Blender 资产 → 高清静帧 + GLB
5. 乘车场景、站台场景、出口导向、街区场景、信息点/打卡/店铺
6. 联调、性能与视觉验收、审查

## 6. 待用户提供

- 店铺商品真实购买链接（国内 / 海外），在 `data/content/commerce.json` 或后台 `/admin` 填写，未填时前端显示“链接即将上线”。
