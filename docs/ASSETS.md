# 3D 资产规范 v2（Blender → glb → Three.js）

依据《地铁漫游项目.docx》。Blender 5.3：`D:\Blender5.3\blender.exe`，构建脚本在 `scripts/`（Claude 维护），导出/压缩/校验脚本在 `pipeline/`（Codex 维护）。

## 1. 目录

```
assets/blender/            .blend 源文件（Claude）
assets/export/raw/         Blender 直接导出的未压缩 glb（构建脚本写这里）
assets/export/kit/         车站 kit、列车、人物（压缩后）
assets/export/<KEY>/       每站：<KEY>.glb（站台/站厅布置 + 站外 diorama 的 Blender 部分）、station.json
web/public/assets/export/  由 web/scripts/sync-assets.mjs 从 assets/export 同步（不要手改）
```
`station.json` = `data/content/stations/<KEY>.json`（内容单一来源，格式见 docs/CONTENT.md），由 pipeline 校验后复制到 `assets/export/<KEY>/station.json`。

## 2. 通用规范

- 单位 1 m；glb 为 +Y 向上（Blender Z 向上，导出时转换）；单件资产原点在底面中心；按 0.6 m 网格对齐（柱跨 9.0 m = 15 格）。
- 命名：静态网格 `SM_`，骨骼网格 `SK_`，贴图 `T_`，材质 `M_`；全部 ASCII。交互/定位用空节点：`SPAWN_*`、`ANCHOR_*`、`TRAIN_*`、`PED_*`、`NPC_*`；碰撞代理 `COL_*`（网页隐藏，只取 XZ 投影）；LOD 用后缀 `_LOD0/_LOD1/_LOD2`。
- 面数上限：车站单件 2–10k；整站 < 150k；街区 < 250k；列车 30k（6 节，内饰只做 1 节）；NPC < 3k。
- 贴图：1k/2k，按材质合并图集；最终 KTX2（压缩不可用时回退 WebP，并在报告里注明）。
- 不导出灯光；灯带/灯箱/屏幕用 emissive。重复件用 linked duplicate，压缩阶段转换为 `EXT_mesh_gpu_instancing`（Three.js GLTFLoader 会直接生成 InstancedMesh）。
- 压缩：`gltf-transform` dedup → instance → weld → meshopt → ktx2（etc1s 用于 baseColor，uastc 用于法线），由 `pipeline/optimize.mjs` 执行。
- 烘焙：AO / lightmap 存到 `TEXCOORD_1`，材质名后缀 `_LM` 表示带 lightmap（网页把它接到 `lightMap`/`aoMap`）。

## 3. 坐标

- 站台局部坐标：原点 = 站台中心、站台完成面（站台地面 Blender Z = 0）。线路沿 Blender **X**（+X 往广州东站）。
  - −Y（Blender）一侧轨道：开往广州东站（A 方向，`PSD_S_*`、`Header A`），列车沿 +X。
  - +Y 一侧：开往西塱（B 方向，`PSD_N_*`、`Header B`），列车沿 −X。
  - 轨顶 Z = −1.08；轨道中心 Y = ±7.60；屏蔽门中心面 Y = ±5.88。
- 导出到 Three.js 后：x = X，y = Z，z = −Y。
- 列车局部坐标：原点 = 列车中心、轨顶（Z = 0），车头朝 +X，车厢地板 Z = 1.13。
- 街区 diorama：与 `data/tiles/<KEY>.json` 一致（Blender X 东、Y 北；原点为该站 OSM 车站节点）。

## 4. 必需节点（站台）

`SPAWN_TrainDoor_S`（A 方向停站列车第 3 节某门内 1 m）、`ANCHOR_ExitBoard`、`ANCHOR_Escalator`、`ANCHOR_Board_S` / `ANCHOR_Board_N`、`TRAIN_S` / `TRAIN_N`（停站列车原点）、`NPC_Staff_01`（站务员站位）。
屏蔽门活动门扇：`PSD_<S|N>_Door_<车>-<门>_<L|R>`，沿 ±X 平移开门；`COL_PSD_S` / `COL_PSD_N` 为屏蔽门线碰撞体。
列车门扇：`DOOR_C<n>_<S|N>_<k>_<L|R>`。

可替换材质（网页按站换 `T_*_<KEY>.png`）：`M_Sign_StationName`、`M_PSD_Header_A`、`M_PSD_Header_B`、`M_Sign_Dir_AL/AR/BL/BR`、`M_PIS`、`M_LineMap`、`M_Sign_Exit`。

## 5. 静帧

第一人称 1.60 m 人眼高，22–35 mm 镜头，竖直线不倾斜；Cycles、AgX Medium Low Contrast、饱和度约 0.82；远处行人为灰色低模，只作尺度参照，不出现在近景。≥ 2560×1440 PNG，输出到 `renders/`。

## 6. 环境贴图（室外黄昏）

`web/public/env/qwantani_dusk_2_puresky_1k.hdr`：Poly Haven「Qwantani Dusk 2 (Pure Sky)」1K，CC0（https://polyhaven.com/a/qwantani_dusk_2_puresky ），1.1 MB。只在室外街景、地面站台和列车地面段使用，见 `web/src/world/dusk.ts`。载入时绕竖直轴旋转，让太阳落在 `DUSK_SUN.heading`（西南偏西 255°）；地平线以下换成暗暖色地面反光，太阳亮度做软压缩。换 HDRI 时保持 1K、puresky（无地面）版本，再按 dusk.ts 顶部的调参说明重新核对曝光和泛光阈值。

## 7. 街区白天风格（GLB 分层、树、材质）

- `textures/surfaces/T_Leaf_Card.png`：512×512 RGBA，由 `scripts/06_leaf_card.py`（Pillow）程序生成，无外部素材。u 0..0.9 是树冠（叶片椭圆叠加，枝杈在叶片后面），u 0.93..0.99 是不透明树皮条；透明像素里填了叶色，mipmap 不发黑边。
- 街区 GLB（`scripts/21_station_districts.py`）的集合名固定为 `glass / concrete / road / water / green / tree_close / tree_billboard / props / entrance`，场景里父节点叫 `{站名}_{集合}`。单位米，不烘焙光照。
- 材质命名 `<类>_<面材小写>`（如 `glass_glass_teal`、`road_asphalt_surface`、`concrete_facade_res`），树为 `tree_close / tree_billboard / tree_bark`。网页端 `web/src/world/city/cityMaterials.ts` 按名字前缀批量设置粗糙度和反射。
- 近景树 `Tree_Close_0..2`：3 种，4-5 个椭球团冠 + 主干两枝，约 640-780 三角面，顶点色 `Pigment`。远景/公园树 `Tree_Card`：两张十字面片 + 6 边树干，24 三角面，运行时在顶点着色器里转向相机（`web/src/world/city/cityTrees.ts`）。全部是 GPU 实例。
