# 图片建议对照与代码优化记录 · 2026-12-08

仓库：`D:\GZL1_Project`。开始时 HEAD 为 `e06e521`，工作区干净。
依据：用户提供的交接文档与长图（原图 342×8175，已分段放大核对）。
本次完成代码侧性能与正确性修复；图片中的资产重制、完整人群避让与真机体验验收仍未闭环。

## 1. 建议对照

| 图片建议 | 接手时核查 | 本次处理 |
|---|---|---|
| 跨场景复制碰撞高度、带半径/高度扫掠 | 已有 copyFrom、crosses 实现 | 增加复制与半径/高度回归测试 |
| 玩家撞墙滑动 | 已有分轴 move-and-slide | 保留；尚非任意墙面法向投影求解器 |
| 统一动态障碍 | StationWorld 已注册行人/车辆，但缺高度 | 补充 y0/y1，避免地面对象阻挡地下玩家 |
| 步幅跟随实际位移 | 街道主循环已修；普通行人、排队分支及站厅仍不一致 | 共享 syncWalkMotion，停止时步幅不再累加，排队移动时使用走路姿态 |
| 降低高画质开销 | high 已为 DPR 1.25 / MSAA 0 / 阴影 1536 | 保留既有参数 |
| 景深默认关闭 | 标志为 false，但 BokehPass 创建后默认 enabled，实际仍执行 | 默认不创建景深 pass 和专用目标；按需创建/释放 |
| 关闭后处理分项 | 开关在重建后丢失；关闭 Bloom 未同步合成强度 | SSAO/Bloom/DOF 设置跨重建保留；关闭 Bloom 同时归零合成强度 |
| 正确帧时间统计 | dt 被截断至 100ms；FPS 秒/毫秒单位混用；多 pass 只读到上一遍渲染 | 独立 PerformanceMonitor，真实间隔与模拟 dt 分离；整帧累计绘制次数 |
| CPU 统计 | 缺更新与渲染提交时间 | 添加 updateMs、renderMs、cpuMs、longFrames，按秒发布 |
| 动态分辨率 | 升档只看平均 FPS，与文档不符 | 升档要求 FPS>55 且 p95<18ms，连续约6秒；兼容60Hz屏幕；孤立加载长帧不算多个慢窗口 |
| NPC 动画 LOD | 街道远处每隔一帧更新；站厅只比较 X 轴距离 | 提取 CrowdAnimationSystem，按三维距离分档，路径移动仍逐帧执行 |
| 系统拆分 | 大场景混合多种职责 | 先提取性能监控和人群动画调度两个已接入模块 |
| 骨骼角色、六类动画、AnimationMixer、Foot IK | 仍为程序化角色 | 未重制资产，也未用空壳动画接口宣称已完成替换 |
| 人群空间哈希、NPC互相避让、交通共享调度 | 缺统一系统 | 后续工作；本次调度模块仅负责动画开销 |
| 近中远建筑模型LOD、统一美术 | 需要新资产和逐站视觉验收 | 后续工作；保留当前合批与灯光预算，未重新启用已测得更差的空间分块 |

## 2. 行为变化

### 渲染与统计

- `Engine` 每帧清零一次 renderer.info，在完整渲染后读取；包含阴影及后处理的绘制开销。
- `__gzl1Stats` 与 `__gzl1Frame` 每约一秒更新一次。FPS来自真实帧间隔，p50/p95/p99单位为毫秒。
- `updateMs` 为场景更新的平均CPU时间；`renderMs` 为提交渲染的平均CPU时间，**不是GPU耗时**；`cpuMs` 为两者之和。
- `calls`、`triangles` 是采样窗口最后一帧的总数，内存计数为当前值，不是窗口平均。
- governor维持0.6～1.0缩放范围，连续慢窗口降档、连续稳定窗口升档。旧文档的p95<14ms不适合60Hz屏幕，其正常间隔约16.7ms。
- 景深由用户显式启用后，静止1.2秒才开启；移动或转头关闭；静止计时使用实际模拟dt。
- 重建composer时释放所有pass，包含之前漏掉的OutputPass。

### 行人与碰撞

- 0～10m：每帧更新动画；10～30m：最高约30Hz；30～60m：最高约10Hz；60m之外：保持已有姿态。
- 动画降低频率时累计真实dt，避免直接使用`dt*2`造成速度偏差；返回近处时不会补算整段远处时间。
- 30m外角色关闭自身网格投影。该调整不替代建筑阴影和整体阴影策略。
- 场景中的路径移动仍逐帧执行；本次未将物理步长改成固定步长，也未实现NPC互相避让。
- 站厅保留原有路径速度与平滑转向，步幅和动画速度取实际位移。
- StationWorld动态人/车障碍增加竖直范围；尚未统一所有场景的动态障碍注册时序。

## 3. 验证结果

| 检查 | 结果 |
|---|---|
| 前端 typecheck | 通过 |
| 前端单测 | 20/20，通过；原8项，新增12项 |
| pipeline测试 | 10/10，通过；需将TEMP/TMP指向工作区临时目录 |
| 六站数据校验 | 通过；保留既有警告 `CJC-CK1 inside building 682114504` |
| 生产构建 | `npm --prefix web run build -- --configLoader native`通过，120模块 |
| 普通build命令 | 默认配置打包器访问pnpm依赖时触发沙箱`realpath EPERM`；使用native配置加载完成同一配置构建 |
| 服务端测试 | 2/20通过，18项因持久化密钥所需`linkSync`被沙箱拒绝；改动前后相同；未修改服务端代码或削弱密钥写入方式 |
| 浏览器自动化 | 已提供`web/scripts/optimization-smoke.mjs`；Edge启动时管道错误，未进入页面，不能算通过 |
| git diff --check | 通过 |

完整`npm run ci`尚未全绿，服务端权限问题未解除。没有推送、部署或声称RTX 4060真机达到60FPS。

## 4. 复跑与后续验收

在正常终端中，从项目根目录运行：

```powershell
npm run ci
# 若仍遇到默认Vite配置加载问题：
npm --prefix web run build -- --configLoader native
npm --prefix web run preview -- --configLoader native --port 5187 --host 127.0.0.1
```

另开终端运行：

```powershell
node web/scripts/optimization-smoke.mjs
```

脚本使用独立无头Edge，检查XMK街区、CJC站厅、XL→CJC车厢深链接、统计字段、后处理开关与重建。可用`BROWSER_PATH`指定兼容浏览器，`BASE_URL`指定预览地址。脚本检查不替代真机体验。

下一轮验收按以下顺序：

1. 正常终端跑完整CI并完成浏览器脚本；核对浏览器控制台报错。
2. 真机以固定分辨率、画质、机位记录改前/改后各30秒p95/p99、CPU时间与整帧draw calls。
3. 完整坐车：行驶→到站保持车内→按E下车；检查车厢uuid、车门横向对齐、扶梯/坡道高度连续。
4. 检查NPC在10/30/60m边界的动画过渡，以及站在地下时地面行人不再形成空气墙。
5. 准备三类人物与Idle/Walk/Run/Talk/Phone/Sit动作资产，再接入AnimationMixer和人群避让；随后制作建筑LOD与校准美术。

## 5. 改动位置

- `web/src/core/Engine.ts`
- `web/src/core/PerformanceMonitor.ts`（新增）
- `web/src/systems/CrowdAnimationSystem.ts`（新增）
- `web/src/scenes/StationWorld.ts`
- `web/src/scenes/ConcourseScene.ts`
- `web/src/__tests__/collision.test.ts`
- `web/src/__tests__/performance.test.ts`（新增）
- `web/src/__tests__/crowd-animation.test.ts`（新增）
- `web/scripts/optimization-smoke.mjs`（新增，浏览器验证受阻）

改动保留在工作区，可直接审查；未提交Git提交。
