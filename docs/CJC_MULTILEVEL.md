# CJC StationWorld：站台+站厅+街道同 Scene（2026-12-01）

## 结构
- 完整 144m `SM_platform_underground.glb` 在城市下方 y=-8.6，直接接入同一个 Scene。
- 原 `ConcourseScene` 几何从 `ConcourseScene.scene` 展平进同一个 Scene，放在 y=0.45，形成站厅层。
- 站台东端楼梯/扶梯井接入站厅；站厅东端出口接街道。
- 同一 collision：CityScene.collisionWorld + ConcourseScene.collisionWorld + 楼梯/站台墙。
- 城市仍为 OSM；出口道路走廊内的城市实例树/高层已清理。

## 扶梯
- ConcourseScene 的台阶纹理接入 `animate(dt)`，持续滚动。
- 平台 GLB 的 Escalator_Step 材质纹理也持续滚动。
- 楼梯段加入自动向上运送（站在 x 范围内自动前进）。
- 尚未做“完整自动扶梯乘坐姿态/扶手带同步”。

## 街道
- 出口道路走廊清树：InstancedMesh 逐实例缩放为 0，不再有树穿马路。
- 出口方向沿街实体建筑、路灯、车道线保留。

## 验证
- stationworld：spawn [-114,-8.6,12] → 街道 x=-14.20，HUD 真实街区，id 不变。
- stationworld_ridewalk：ride→stationworld→站台→站厅→街道 x=-19.04。
- FPS 45（整段站台 GLB + 站厅 + 城市）。
- build；features 20/20；flow 10/10。

## 仍未完成
- 列车仍静态，未接上下车。
- 自动扶梯只是纹理滚动+楼梯自动前进，不是完整 Escalator 逻辑。
- 站厅/站台/城市仍有程序化补充几何。
