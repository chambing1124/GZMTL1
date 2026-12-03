# 光孝寺 · 交接文档

> 更新时间：2026-12-03 15:20 · 项目：C:\Users\18312\GZL1_Project

## 一、当前状态

| 环节 | 状态 | 产物 |
|---|---|---|
| 建模（Blender） | ✅ 12 栋 + 内外墙 + 路网 + 草坪 + 树，5.2 万面 | 场景 `GX_SITE`（临时，脚本可重建） |
| 材质 | ✅ 程序化 PBR（Noise→ColorRamp→Base/Roughness） | 材质名 `GX_*` / `S_*` |
| 导出 GLB | ✅ 4.23 MB（join + quantize） | `web/public/assets/export/landmarks/Guangxiao.glb` |
| 场景接入 | ✅ `XMK: 76`，缩放 76/136 = 0.56 | `StationWorld.ts` XMK 分支 |
| 墙体碰撞 | ✅ 65 段（12 栋南面留门洞 + 外墙山门洞 + 喇叭口） | 同上 |
| 台基地面 | ✅ 12 块 pad + 1.4m 斜坡过渡 | 同上 |
| 编译 | ✅ typecheck / build 全绿 | — |

## 二、脚本地图（web/scripts/）

```
gx_lib.py      核心库：load() / init() / hall() / join_hall() / place() / wall() / build()
gx_roof.py     M1 屋顶：hall(roof_only, eave_z, gable_inset, eave_drop, eave_over, lower_rise)
gx_podium.py   M3 台基：podium(W, D, h, steps, apron)
gx_frame.py    M4 柱架：frame(W, D, bays, h) + bracket()
gx_wall.py     M5 立面：facade(W, bays, D, door_bays, label, top, y) + plaster_mat/lattice_mat
gx_site.py     总装入口（当前版本已内联在会话里，未落盘最新版）
```

**重建方式**：清场 → `init(clear=True)` → 场地/墙/路/草 → 12 次 `build(...)` → 相机 → 渲染。
每栋约 280 物体，**必须 join**（`join_hall`），否则 MCP 单次调用 120s 上限会超时。
**分段执行**：每次 4~6 栋，分 2~3 次调用。

## 三、关键参数

| 建筑 | 面阔×进深 | 台基高 | 屋檐 | 备注 |
|---|---|---|---|---|
| 山门 | 14×9 | 0.95 | 5.90 单檐 | 嵌在南墙 y=-42 |
| 大雄宝殿 | 24×14 | 1.20 | 7.83 重檐 | 带月台 13×4.8 |
| 钟楼/鼓楼 | 9×7 | 0.75 | 重檐 | ±38, -24/-6 |
| 观音/地藏 | 9×7 | 0.75 | 单檐 | ±38, -24/-6 |
| 北排四殿 | 8×6 | 0.65 | 单檐 | y=30 |
| 祖师/斋堂 | 8×6 | 0.65 | 单檐 | ±56, y=0 |

场地 130×90（墙 ±65/±45）；导出的 bbox 实为 135.9×95.1×17.5。

## 四、未完成（按优先级）

### 1. 图 1：扶梯黄色块 + 切场景卡顿
- **现象**：乘扶梯上升时画面出现一大片黄色渐变，同时切场景卡一下。
- **定位**：寺院广场板 `this.box(cw*2+6, 0.42, cd*2+6, ccx, 0.18-0.21, ccz, plaza, false)` 尺寸过大，穿进了车站体块；且广场是地面透明材质，参与排序。
- **改法**：广场收到寺院 bbox 内（不加 6m），并用 `renderOrder = -1` + `depthWrite = true` 固定排序。

### 2. 图 2：比例 / 空旷（比例已修，空旷未修）
- 比例已修（去掉 420×340 地面板 + targetW 76）。
- **空旷**：寺院周边没有街区建筑。需要在 XMK 分支补一圈低层街区体块（沿 `x < ox-70` 和 `x > ox+70`），或者缩小场地到 90×62 让它更紧凑。

### 3. 图 3：马路空气墙 + 杂乱
- **杂乱**：只清了碰撞没清几何 —— `filterSegments` 之后，街区体块 `buildStationBlock` 仍生成在寺院占地内。
- **空气墙**：路面/人行道边界的 `addBox` 未被过滤。
- **改法**：在 XMK 分支里，把 `for (const side of [-1,1]) { ... buildStationBlock ... }` 循环中，跳过与寺院 bbox 相交的 i。

### 4. 图 4：没有回地铁站的通道
- **改法**：在广场南侧（`ccz + cd`）加一个交互点：
  `interactor.add({ id:'back-xmk', kind:'info', position: new THREE.Vector3(ccx, 0.2, ccz+cd-2), radius: 3, label: () => '返回西门口站', onActivate: () => this.ctx.go('XMK') })`
  具体 API 参照现有 `landmark` 交互点（`StationWorld.ts:1382`）。

## 五、踩过的坑（别再踩）

1. **MCP 单次调用 120s 硬上限** —— 12 栋必须分 2~3 段；失败后场景会膨胀到几千物体，越跑越慢，**必须重启 Blender**。
2. **`place()` 要用 bbox 中心对齐** —— 合并后物体原点不在建筑中心，直接设 location 会整体偏移。
3. **带旋转的对象不能用顶点平移** —— FONT 转的网格局部 z ≠ 世界 z，要用 `ob.location.z += dz`。
4. **装饰件必须放在墙体外皮之外** —— 否则被墙挡住看不见（侧墙窗踩过）。
5. **导出前删掉大地面板** —— 否则 bbox 被撑大，缩放比例全错（本次最大的 bug）。
6. **立面墙的 y 方向** —— `-D/2+0.6+0.46`（正号），写成负号会把墙放到柱子前面。
7. **join 必须在 place 之前** —— 否则 transform_apply 要对几百个物体逐个执行。

## 六、验证清单（改完必跑）

```
cd C:\Users\18312\GZL1_Project\web
npm run typecheck   # 必须 exit 0
npm run build       # 必须 exit 0
npm run dev -- --port 5178 --host 127.0.0.1   # http://127.0.0.1:5178/
```

进游戏路径：西门口站（XMK）→ 下车 → 扶梯 → 站厅 → 出站 → 过街 → 寺院广场 → 山门 → 主殿。
