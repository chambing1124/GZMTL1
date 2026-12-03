# GZL1 资产管线

从项目根目录使用 Node 24。首次运行分别执行 `npm --prefix pipeline ci`、`npm --prefix server ci` 和 `npm --prefix web ci`。根目录 `npm run ci` 会依次运行服务端测试、管线测试、全站内容校验、前端类型检查和生产构建。

## 优化和检查 GLB

~~~sh
node pipeline/optimize.mjs assets/export/raw/chen_hall_user_v0.glb assets/export/kit/chen_hall_test.glb --webp
node pipeline/validate-asset.mjs assets/export/kit/chen_hall_test.glb --kind street
~~~

先合并相同网格和资源，再将可共享的静态网格转换为 GPU 实例，焊接顶点、重排索引并写入 meshopt 压缩。具有不同名称的材质分别保留，局部坐标和门扇旋转中心保留。受保护节点及其子树通过 `^(PSD_._Door|DOOR_|SPAWN_|ANCHOR_|TRAIN_|PED_|NPC_|COL_)` 识别。`--no-instance` 跳过新实例合并。

默认或 `--ktx2` 从 PATH 探测现有 ktx 或 toktx，颜色贴图使用 ETC1S，法线使用 UASTC。找不到 CLI 时使用 sharp 和 textureCompress 编为 WebP，报告的 fallback 为 true。已安装的编码器运行失败会终止。显式 `--webp` 直接编码。常规源图的两边分别缩放到最近的 2 次幂，上限 2048，使用原 UV 映射。

stdout 的单行 JSON 和 `<out>.report.json` 给出输入、输出字节数、textureCodec、fallback、压缩前统计 before 和成品统计。drawCalls 按每个绘制节点的 primitive 数累加，一个实例批次绘制一次；triangles 包含所有实例的几何面数。输出还列出实例批次、实例数量、材质数、每张贴图的名称、尺寸、MIME 和扩展名。

## 资产校验

`node pipeline/validate-asset.mjs <file.glb> --kind station|street|train|npc|kit [--station KEY]` 输出 `{ok,errors,warnings,stats}`。错误退出 1，仅有告警时退出 0。

| 检查项 | 判定 |
| --- | --- |
| 三角面 | 整站 < 150,000，街区 < 250,000，列车 ≤ 30,000，NPC < 3,000，车站单件 kit ≤ 10,000 |
| 贴图与灯光 | 两边均为正的 2 次幂且 ≤ 2048；禁止 KHR_lights_punctual |
| 网格节点名 | ASCII，允许 SM_、SK_、功能前缀以及 Platform_、Column_、PSD_。街区外部模型命名异常汇总为告警，其他 kind 作为错误 |
| 坐标轴 | 检查世界空间包围盒（还原实例变换）。Y 高度超过水平最大跨度十倍时告警，无场景几何为错误 |
| 站台绑定 | 检查 ASSETS §4 的出生点、扶梯、出口牌、双向站牌、列车、站务员、两侧碰撞线、每侧左右门扇和全部十种可替换材质 |

## 站点内容

`node pipeline/validate-station.mjs --key DSK` 复用后端字段、对话和引用校验，以 tile 的 half 检查出口出生点、信息点、打卡点和店铺。超出边界会阻止发布；位于建筑轮廓内会告警，建筑内院按空地处理。通过后将源文件逐字节发布到 `assets/export/DSK/station.json`。NPC 文件可暂缺。

`--all` 检查可用站点并逐站输出。缺失内容以告警列出，未完整的站点跳过发布；已有字段类型错误、无效引用或越界会导致退出 1。单站模式指定未交付站点会失败。

## 构建编排

从项目根目录执行。省略 `--only` 会依次处理全部任务。

```sh
node pipeline/build.mjs --only platform,xl,train,chen
node pipeline/build.mjs --skip-blender
```

`pipeline/blender-jobs.json` 中的 `blender` 指定可执行文件，环境变量 `BLENDER_BIN` 可覆盖。每个任务指定 `id`、`script`、`args`、`raw`、`output` 和 `kind`。`raw` 相对于 `assets/export/raw/`，`output` 相对于 `assets/export/`。登记在 `inputs` 中的 GLB 是脚本的建模输入，例如陈家祠原稿，自动发现会跳过这些输入。未登记的其他 raw GLB 仍按名称推断任务。整站任务可用 `station` 同时发布验证后的 `station.json`。

| 任务 | 调用的脚本与参数 | 发布到 `assets/export/kit/` |
| --- | --- | --- |
| `platform` | `scripts/10_build_platform.py --station DSK --nosave --export assets/export/raw/SM_platform_underground.glb` | `SM_platform_underground.glb` 和碰撞文件 |
| `xl` | `scripts/10_build_platform.py --station XL --ground --nosave --export assets/export/raw/SM_platform_xl.glb` | `SM_platform_xl.glb` 和碰撞文件 |
| `train` | `scripts/11_build_train.py` | `SM_Train_L1.glb`，有同名碰撞文件时一并复制 |
| `chen` | `scripts/20_chen_hall.py --build` | `SM_ChenHall.glb` 和碰撞文件 |

构建器执行 `blender --background --factory-startup --python-exit-code 1 --python <script> -- <args...>`。两个站台脚本共用 `docs/collision_platform.json`，构建器在每次 Blender 成功退出后立即将 `collisionSource` 指定的文件复制到该站台的 raw GLB 旁，扩展名为 `.collision.json`。陈家祠脚本直接生成同名文件，任务以 `requireCollision` 声明其为必需。列车脚本目前只生成 GLB 和 Blender 源文件。

`--skip-blender` 只处理已有 raw，未导出的任务标为 `skipped`。两种模式均先优化并校验模型，再逐字节复制同名 `.collision.json`，与 GLB、报告一起发布。必需文件缺失或校验失败会以非零状态退出，并保留该任务上一次成功发布的文件。

站台导出的静态比例人物 `Human_数字` 在优化时加上 `SM_` 前缀。西塱使用半高安全门和雨棚立柱，地面站任务指定 `ground: true`，对应 CLI 参数为 `--kind station --ground`。该模式将缺少站名牌、两侧全高门楣和线路图这四个材质的诊断列为告警。其余材质、门扇、定位节点、面数和贴图照常校验。地下站仍要求全部十个材质。
