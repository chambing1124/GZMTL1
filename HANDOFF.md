# HANDOFF

> **本文档已过期**（光孝寺接入期）。当前交接见 [docs/HANDOFF_2026-12-08.md](docs/HANDOFF_2026-12-08.md)。

## 项目一句话
GZL1 —— 浏览器里的广州地铁站 + 站外城市街景 3D 游戏（Three.js/TS）。当前阶段：**光孝寺地标已建模、导出、接入西门口站（XMK）**，正在做接入层的体验修复（扶梯穿插、周边空旷、空气墙、返程通道）。

## 技术栈与命令
- 引擎/语言：TypeScript + Three.js + Vite 8
- 启动：`cd web && npm run dev -- --port 5178 --host 127.0.0.1` → http://127.0.0.1:5178/
- 构建：`npm run build`（必须 exit 0）
- 测试：`npm run typecheck`（tsc --noEmit，必须 exit 0；无单元测试）
- 关键目录：`web/src/scenes/`（场景）、`web/src/core/`（Engine/Collision）、`web/scripts/`（Blender 生成脚本）、`web/public/assets/export/landmarks/`（GLB）

## 当前目标
1. 修掉"下车→扶梯→站厅"过程中的黄色色块与切场景卡顿
2. 让光孝寺周边不空旷（比例已修好），补齐街区背景
3. 清掉马路空气墙与寺院占地内的残留体块，并加"返回地铁站"通道

## 已完成
- **建模**：12 栋（主殿 24×14 重檐、山门 14×9、钟鼓楼 9×7 重檐、观音/地藏 9×7、北排四殿 8×6、东西末殿 8×6），含须弥座台基、斗拱两跳+下昂、瓦垄、山花悬鱼翘角；外圈墙 + 8 道内墙 + 5 条路网 + 15 块草坪 + 11 棵树；**5.2 万面**
- **材质**：程序化 PBR（Noise→ColorRamp→Base/Roughness），材质名 `GX_Tile/GX_Wall/GX_Red/GX_Stone/GX_Beam/GX_Ridge/S_Road/S_Grass/S_Lawn/S_WallStone`
- **导出**：删掉地面板后 bbox **135.9×95.1×17.5**；`gltf-transform join` + `optimize --compress quantize` → **Guangxiao.glb 4.23 MB**（294 Mesh → 按材质合并）
- **接入**：`StationWorld.ts` XMK 分支，`targetW.XMK = 76`（缩放 76/136 ≈ 0.56，主殿约 13.4m 面阔）
- **碰撞**：12 栋 × 5 段（南面留 **1.7m** 门洞 + 0.35m 喇叭口）+ 外墙 5 段 = **65 段**；`filterSegments` 已清掉寺院占地内的旧街区碰撞
- **地面**：12 块台基采样板（`xmkPads`）+ **1.4m 斜坡插值**，`player.heightAt` 优先查 pads，多块重叠取最大值
- **广场**：寺院占地外扩 6m 的铺装板，顶面 0.18 与街面齐平（防悬空）
- **画质**：`Engine.ts` 核显探测，Intel/UHD/Iris/Mali/Adreno/PowerVR/SwiftShader → 自动 `low`（关阴影、像素比 0.85、关后处理）；光孝寺 `castShadow=false`
- **编译**：typecheck / build 均 exit 0

## 进行中/未完成
- 文件：`web/src/scenes/StationWorld.ts`（XMK 分支，约 1160~1215 行）
- 现象与卡点：
  1. **扶梯黄色块 + 切场景卡顿**：广场板 `this.box(cw*2+6, 0.42, cd*2+6, ccx, 0.18-0.21, ccz, plaza, false)` 尺寸过大，穿进车站体块；地面材质参与透明排序
  2. **周边空旷**：寺院周围没有低层街区体块，只有草地
  3. **空气墙 + 杂乱**：`filterSegments` 只清了碰撞，`buildStationBlock` 的**几何**仍生成在寺院占地内，路面边界 `addBox` 也没过滤
  4. **无法返回地铁站**：广场南侧无交互点

## 关键文件
- `web/src/scenes/StationWorld.ts`：全部改动集中在此文件的 XMK 分支
- `web/scripts/gx_lib.py`：模型生成核心库（init/hall/join_hall/place/wall/build）
- `web/scripts/gx_roof.py`：歇山/重檐屋顶（`roof_only, eave_z, gable_inset, eave_drop, eave_over, lower_rise`）
- `web/scripts/gx_podium.py`：须弥座台基 + 踏步 + 垂带 + 抱鼓石
- `web/scripts/gx_frame.py`：柱网 + 斗拱 + 梁架
- `web/scripts/gx_wall.py`：立面（门/窗/匾/抹灰/棂条纹理）
- `web/src/core/Engine.ts`：画质三档 + 核显自动降档
- `web/src/core/Collision.ts`：`addSegment/addBox/addDisc/filterSegments`
- `web/public/assets/export/landmarks/Guangxiao.glb`：4.23 MB，改动前先备份

## 已知bug/失败尝试
- **MCP 单次 120s 上限**：12 栋一次建必超时；失败后场景膨胀到 3000 物体越跑越慢，**必须重启 Blender**
- **导出带了大地面板**：`S_Ground`(420×340) 进 GLB → bbox 420 → 缩放 0.114，建筑小得离谱。**导出前必须删 S_Ground/S_Court**
- **place() 直接设 location**：合并后原点不在建筑中心 → 整体偏移，必须按 bbox 中心对齐
- **带旋转对象改顶点 z**：FONT 网格局部 z ≠ 世界 z，文字会飞到门面上，要用 `ob.location.z`
- **装饰件放墙内皮**：侧墙窗被墙吞掉，必须放外皮之外
- **立面墙 y 符号写反**：墙跑到柱子前面遮住整排柱（M2 踩过）
- **join 放在 place 之后**：对几百物体逐个 transform_apply，极慢

## 关键决策/约束
- 单位**米**、Y 轴向上、模块原点在底面中心；导出 `export_yup=True`
- 材质名统一 `GX_*` / `S_*`，换材质只改定义不动调用
- **join 必须在 place 之前**；每栋建完立刻 join（280 → 6 个物体）
- 光孝寺 `castShadow=false`（核显优化），只接收阴影
- 碰撞按**殿身墙体**（不是台基外沿），门洞可通行
- 台基高度用 pads 查询，多块重叠取最大值

## 下一步
1. 广场板收到寺院 bbox 内（去掉 +6 外扩）+ `renderOrder=-1`，消除扶梯黄色块
2. `buildStationBlock` 循环内按寺院 bbox 跳过相交的 i；路面边界 `addBox` 同样过滤（清空气墙）
3. 寺院周边补一圈低层街区体块；广场南侧加交互点 `onActivate: () => this.ctx.go('XMK')`（API 参考 `StationWorld.ts:1382`）
4. 跑 `typecheck` + `build`，进游戏走完整路径验证

## 验收标准
- 可运行命令：`cd web && npm run typecheck && npm run build`
- 预期结果：两条命令 exit 0；`npm run dev` 后从西门口站下车→扶梯→站厅无黄色块、无卡顿；过街进寺院无空气墙；能走回站厅

## 禁止事项
- 不要重构 `StationWorld.ts` 整体结构（承载全部站点）
- 不要动 CJC（陈家祠）分支，那边已稳定
- 不要全仓库扫描，只看 `web/src/scenes/StationWorld.ts` 的 XMK 分支与 `web/scripts/`
- 不要为 UI/碰撞问题重做模型（几何已定稿）

## 当前git状态/最近commit
该目录**未使用 git**（无版本控制）。改动前手动备份：
`Copy-Item web\src\scenes\StationWorld.ts web\src\scenes\StationWorld.ts.bak`
