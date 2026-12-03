# CJC StationWorld：电影级街道 + 原站厅层（2026-12-01）

## 色调
- Engine Grade 新增冷暖分离：
  - 暗部：冷蓝 `shadowTint [0.78,0.88,1.12]`
  - 高光：暖金 `highlightTint [1.14,1.04,0.88]`
  - 对比 1.12、饱和 1.08、暗角 0.16
- 不是单纯 LUT，按亮度 smoothstep 混合冷暖。

## 街道光照
- 主光：暖金 DirectionalLight，1024 阴影贴图，覆盖出口街道。
- 补光：冷蓝 DirectionalLight + 暖色轮廓光 + 环境光。
- 路灯发光体 + 出口暖点光。
- 建筑材质改为 roughness 0.58 / metalness 0.18；窗玻璃 roughness 0.12 / metalness 0.65，并加窗内微亮。
- 沥青 roughness 0.38 / metalness 0.18，出现高光。
- scene.environmentIntensity 0.85。

## 站厅
- 原 `ConcourseScene` 几何展平进同一 Scene，y=0.45。
- 黑格栅吊顶、白柱、售票/客服中心、出口灯箱、闸机。
- 玩家在站台时隐藏站厅层，进入站厅后再显示，减少无效绘制。

## 树/道路
- InstancedMesh 树木逐实例缩放为 0，清掉道路内树木。
- 出口走廊内城市大型合并网格隐藏，避免墙体横穿马路。

## 验证
- stationworld：spawn [-114,-8.6,12] → 街道 x=-14.2，HUD 真实街区。
- stationworld_ridewalk：ride→stationworld→站台→站厅→街道 x=-14.2。
- FPS 43（平台视角，站厅隐藏）。
- build；features 20/20；flow 10/10。

## 仍未完成
- 自动扶梯：台阶纹理滚动+楼梯自动前进，没有扶手带同步/上下行选择/完整乘坐姿态。
- 列车仍静态，不能上下车。
- 仍有程序化补充几何。
