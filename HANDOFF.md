# 2026-12-14 六站街区第 12 轮

当前工作以本节为准。基于 86aadfe。改了站口、前后街坊、树冠叶簇与分区陈设，增加路边设施、广钢外围 19 栋楼的碰撞，远楼等地标清场后才绑定碰撞和屋顶。保留西朗厂房门洞的低台基裁剪。不要把广钢地基、西门口低台阶的投影当作通高墙。不要把公交亭整个包成盒子。
验收目录在 C:/Users/18312/Documents/Codex/2026-12-08/fen/outputs/。realism12.html 是 36 视图报告，real12 是截图，solo12 单跑复测陈家祠和体育西路，walk12 是逐帧步行，probe12 为可见面与实际碰撞差异。CI 64 项通过。六站步行主路线共约 1718 米通过，西朗外楼 228 点通过。浏览器探针现在包含实例几何，四高度，站口和地标各 48 方向，以 resolve 判别可触达位置。仍需复核陈家祠距脚 1.66m 装饰面、西朗 0.47m 构件、西门口 0.23m 台阶。探针只在固定水平面模拟，不等同完整控制器。
Dream Loop 独立评审 6.67 → 6.77 → 6.83，未达到 9。目标图与对照图仅用于本地验收，勿上传。瓶颈是重复的窗格立面、近景树枝、玻璃反射、真实软阴影。下一步建议替换近景材质与站点专属楼体模型，复测碰撞与核显。现有楼体构图和低成本色调微调已趋于停滞。

# 2026-12-14 六站街区和地标回归

以此节为准。项目在 D:/GZL1_Project。六站主路线通过 Edge 逐帧步行测试，覆盖三个店铺焦点、进地标、室内讲解员或店员焦点、出地标和回站。西门口台阶调整后已单独复测。npm run ci 通过，web 34、server 20、pipeline 10，六站校验无警告。
运行 API 和 Vite 后设置 BASE_URL、SMOKE_DIR，以 node web/scripts/district-walk.mjs 验主路，district-probe.mjs 检测站口与室内各 48 方向的三高度可见面和碰撞差异。探针差异需要现场复核，角色碰撞、花坛和入口防跌落边界可能触发，主路通过不代表所有墙面无漏洞。
不要把墙投影到长轴后跨门洞合并，也不要忽略楼层高度。活动门单独处理。西门口 minHeight 保持 0.65 避免把低台阶当墙。调整 GLB 后重跑两项检查。
已补拱窗、设备遮檐、立面雨痕、站口细节和远景建筑。用 PANORAMA=1 运行 web/scripts/street-smoke.mjs 复查三视角。下一步逐项复核西朗和陈家祠的探针差异，提升树冠层次和侧墙细节，尚未确认六站达到 9 分。用户参考图与本地浏览器报告不入库。

# 六站街景重构 · 本地续作

本轮基于 GitHub main 的 cb33aa9，代码位于 D:/GZL1_Project，版本请以 git log -1 为准。新增 web/src/world/districtFacade.ts 为必需源码。以工作区 outputs/realism.html 和 outputs/real-final 为准。公开发布时不要把用户参考图打包进游戏。
建筑按实际楼层数生成重复窗格与粗糙度、凹凸，同一场景复用材质。天环周边楼群、沿街商铺、灰墙与红砖街坊及树冠已改。站台和通勤流程本轮未动。不要用合批中心距关闭长街的近景投影，也不要在体育西路 kx+81、kz-16 再种树，第三店到天环的路径会被卡住。
验收使用本机 Edge / Iris Xe。npm run ci 通过 62 项测试，站点校验零警告。启动 API 和 Vite，设置 BASE_URL、SMOKE_DIR，运行 node web/scripts/district-walk.mjs 逐帧走三店、进馆和回程。最后仅微调外观，最终版以 PANORAMA=1 执行 node web/scripts/street-smoke.mjs 采集三个角度和定点帧耗时，P95 为 7.7 至 11.6 ms。步行记录见 outputs/district-walk4。
下一轮重点检查斜看街角露出的白墙、商铺重复、树叶边缘、光孝寺与陵园外围材质和沿街动态性能。尚未达到照片级效果。

# 2026-12-14 六站街区复测

D:/GZL1_Project 为仓库根目录，GitHub chambing1124/GZMTL1 的 main。旧条目中“未提交”仅针对当时状态，以 git log 和远端为准。
本轮加入地标双展台、植被分层、路面与入口细节。修复烈士陵园地面误吸附站厅、西门口离馆落点、路径穿墙回退、圆形障碍寻路和贴墙移动。树干、灯杆及停车位车辆与渲染同步注册碰撞。
启动前后端后将 BASE_URL 指向 Vite 根地址，设置 SMOKE_DIR 输出目录，运行 node web/scripts/district-walk.mjs。用 FPController 逐步走三店、地标、核验讲解员或店员焦点、出馆回站。六站均通过，约 1.71 km。不要用直接传送替代该回归。另用 node web/scripts/street-smoke.mjs 拍照和测帧。npm run ci 通过，陈家祠打卡点已移至建筑外，六站校验无警告。最新 CI 20 + 10 + 32 项全部通过。
Dream Loop 三轮后仍未达到 9 分。新截图见工作区 outputs/final-audit，步行记录见 outputs/walk-tint 和 outputs/release-walk。不要把树冠卡片的 U 拉到 1，0.93 以后为树皮。bakeStatic 要保留实例色，否则整排窗户变白。展柜不可挡住室内落脚点，光孝寺尤其需要复拍，单看坐标会误判。

待做：继续排查主线外小巷及建筑足迹与门洞，排查未登记的实体墙，重点复核天环展柜和西门口地坪。街景尚未确认达到参考图 9 分，重点对照树冠、建筑立面、远景及投影。不要把定点帧时间当全程实测。

# HANDOFF · 2026-12-13

项目为 D:/GZL1_Project 下的 Three.js 广州地铁一号线通勤探索游戏。工作区另在 C:/Users/18312/Documents/Codex/2026-12-08/fen。未提交或推送。优先看 outputs/line1-review.md、line1.html 和 interiors-v2.html，下面 12 月 12 日版本的分数和部分进站说明已过时。

## 本轮

- 续做 Dream Loop 三轮场景整改，参考图、前版和本版图在 .dream-loop/six-stations 及工作区 outputs/interiors-v2。最终采样前缀 line1。排除人物和 HUD 后同机位人工评审六站站厅 9.0、站台 9.1、共用车厢 9.0。车窗仍用近似反射。图像复核不是算法打分。
- 参考 ZZHTool/gz-metro-simulator 公开源码。上游没有录音包。docs/LINE1_AUDIO.md 解释三语合成音、可替换 WAV、离线生成和验证。web/public/audio/line1 的 18 段文件要随游戏分发。trainLed.ts 用同一个编组、合并网格与 UV 滚动。RideScene 预载目的站并播下一站和接近。StationService 在停稳时播本站。保留 enter 中取车，不能在 prepare 阶段取。实测进站 149.96 m 时原车与 LED 标识均保留。快速跳站时预载可能迟到，禁止在真实站台就绪前放行。
- 街区用青色檐口、红钢柱、石材、树冠贴片、斑马线和干湿路面。隐藏 OSM 不继承碰撞。bakeStatic 跳过不可见父节点。CollisionWorld 重新建索引须保留门闸引用和 enabled 标志，禁止用全局大矩形穿透所有楼层清路。东山洋楼 A 的 Band 网格曾横贯室内 12 m，烈士陵园曾把 LOD 代理合入近景且叠加两次平移。不得在合批后按包围盒重新隐藏整个园区，否则讲解员会消失。光孝寺导航目标应为外山门。
- 地标用 E 从入口到预载导览位，回站复用原场景。站厅标高 −5 m，站台 −8.6 m。不要仅改一个常量迁移到地面。天环柜台调用 TYXL-S3 交易面板。端点无下一可探索站的一侧按终点不载客处理。

## 验证与后续

npm run ci 全绿，服务端 20、管线 10、Web 31。内容验证原有 CJC-CK1 inside building 682114504 警告。服务 8787 和前端 5193。设置 BASE_URL=http://127.0.0.1:5193/ 后运行 web/scripts/indoor-smoke.mjs、street-smoke.mjs、line1-smoke.mjs。街区设置 SMOKE_DIR 保存结果。六站 54 个通道、36 条导航路径和地标及回站回调通过，非全程真人键盘漫游。没有逐店购买。Iris Xe 站内街区 4.2 秒定点 p95 最大 11.7 ms。西朗站台首测 p99 65.4 ms，延长 10 秒后 11.7 ms，但末帧 552 次绘制。下一轮检查西朗列车接近时提交量、全街区墙体和入口动线，重点改善远景楼群、树冠过渡和地标室内展陈。上游原声需由权利方提供获授权音源，不能绕过站点验证。

---

# HANDOFF · 2026-12-12

本轮新增站厅参考，六站站厅、站台及共用车厢均要求 9/10，忽略人物和 HUD。三轮 Dream Loop 已完成，目视分别 8.4、8.6、8.4，未达标。请先看 C:/Users/18312/Documents/Codex/2026-12-08/fen/outputs/station-review.html 与同目录 station-scores.md。实拍存于 .dream-loop/six-stations/nine-final-*，前两轮仅复拍西门口与共用车厢。参考图为 target-hall.webp、target.png、target-car.png。

- 站厅保持现有 −5 m 标高。增加闸机读卡和指示、玻璃门、墙柱分缝和局部 AO、调整导视位置。StationWorld 保留已合批的 concourseGroup，二次全局合批会冻结闸机门并破坏局部坐标。地标半球光进站归零。湿地仅取站台第 6 层和站厅第 7 层的指定物体，低档关闭。
- scripts/make_metro_surfaces.py 重新生成六套贴图。改 cabinFittings.ts 后务必按 web/scripts/export-cabin-fittings.mjs 文件头命令重导出并压缩 GLB。原车直杆与弧形扶手重复，RideScene 从克隆钢材索引去掉旧侧杆，原资产不改。
- npm run ci 通过。用 BASE_URL 指向本地服务运行 node web/scripts/indoor-smoke.mjs，检查六站 54 通道、扶梯和门扇。原车步行上下和再次发车已通过。工作区 work/nine.mjs 以 DREAM_MS=4200、DREAM_STATIONS=XMK,XL,CJC,LSLY,DSK,TYXL 运行，传新的文件名前缀，固定端口 5193，测试期间别触发 HMR。
- 下一步优先重做站厅侧墙设备和墙脚、屏蔽门警示条与灯箱、车窗对侧座椅反射和座椅曲面。西门口首测站厅 p95 27.1 ms，另两次开倒影复测 11.7、11.6 ms。长时转视角慢帧待查。旧版记录如下。

# HANDOFF · 2026-12-11

## 当前任务

项目位于 D:/GZL1_Project，是 Three.js、TypeScript、Vite 的广州地铁 1 号线游戏。用户要求用 Dream Loop 将西朗、陈家祠、西门口、烈士陵园、东山口、体育西路站台和共用车厢对照两张参考图，每处目视达到 7/10，人物和 HUD 排除。人物之后由用户用 Tripo3D 处理。站厅和扶梯没有对应参考图，所以单独检查连贯性。用户补充要求表面微观磨损、柔和冷暖光、明确暗部、局部湿地实时倒影和微暗角、胶片颗粒。

## 已完成

- 已保存用户参考图、改造前后游戏实拍和五项评分表，见 .dream-loop/six-stations。评分用相同机位和 1344×756、中画质，排除人物。
- scripts/make_metro_surfaces.py 生成站台石材、车厢地胶、搪瓷、刷纹钢和掉漆钢。掉漆、锈和划痕共享遮罩，影响颜色、切线法线和打包的绿色粗糙度、蓝色金属度通道。原有 Cycles 地板光照与 AO 保留。
- web/src/world/metroInterior.ts 设置深色屏蔽门、门楣发光和独立室内反射。web/src/world/wetPlatform.ts 用 Three.js Reflector 渲染局部湿地，只画指定室内层，320×160、无 MSAA，低画质关闭，中高档分别节流。近处画面已看到灯带倒影。
- StationWorld.ts 在站内将街区太阳、天空半球光和全场环境反射强度降为零，使用室内冷暖定向光、室内 PMREM 和烘焙光照。进出站有曝光、雾色过渡。地上只清理城市构件，修复烈士陵园清理公园时挖掉站台门楣的问题。
- cabinFittings.ts 增加顶部横杆、吊杆、盖板和座椅细部，使用 web/scripts/export-cabin-fittings.mjs 导出，再经 glTF Transform meshopt 生成 web/public/assets/export/kit/SM_Train_Fittings.glb。保留既有车厢和人物资产。
- npm run ci 已通过，服务端 20 项、管线 10 项、前端 29 项。陈家祠 CJC-CK1 的已有位置警告仍在。

## 验收结果与后续

- 六站站台目视均为 7.6/10，共用车厢 7.2/10。六站同场景扶梯双向通过，陈家祠至西门口步行上下原车和再次发车通过。最终中画质定点 p95 站台 11.7–15.3 ms，车厢 7.8 ms。相关截图和数据在 .dream-loop/six-stations/accepted-*.png、accepted.json。用户的对照报告位于 C:/Users/18312/Documents/Codex/2026-12-08/fen/outputs/metro-dreamloop-compare.html。
- 主要视觉差距是参考图里更细的石材、圆角和玻璃反光。完整站内步行和转视角长时性能仍需实机抽查。
- 本地启动用 npm --prefix web run dev -- --host 127.0.0.1 --port 5193，另开 npm --prefix server start 监听 8787。两个会话在新聊天可能需要重启。

## 别再踩的坑

- 仓库有既有未提交改动。保留工作区，别 reset 或覆盖用户改动。
- 列车同一组实例应在 enter() 时 takeCar()。准备时读不到。保留整列、门扇动态节点和车内标高。站台是 −8.6 m，站厅当前是 −5 m，旧脚本写死的 0.45 m 已过期。
- GLB 里的 COL_ 网格是碰撞代理，不能渲染。别重新合并活动屏蔽门或把扶梯入口封起来。烈士陵园地面清理必须限制在地面高度以上。
- 材质合批必须保留贴图使用的 uv1、光照贴图和环境反射。非索引几何要按 group 范围取顶点，整份克隆会重复渲染。
- 保留静态场景按楼层合批。64m 网格合批曾大幅增加绘制调用。实时灯保持常驻，切换强度，避免移动时变更灯具数量触发 shader 重编译。
- 不要把整站场景交给倒影相机，保留专用层、近距门限和更新节流。切换着色器前测 Iris Xe。上一轮 N8AO 在高档半分辨率也测到 p95 38.5ms，未进入默认管线。
- 发车、站台和扶梯回归期间不要同时修改 Vite 源码。HMR 全页刷新会令测试脚本拿不到 window.gzl1，造成假失败。

## 旧记录

以下为早期光孝寺接入期记录。当前任务优先以本文顶部为准。旧交接也可查 docs/HANDOFF_2026-12-08.md。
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
