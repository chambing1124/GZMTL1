# CJC StationWorld：整段站台 + 街道清理（2026-12-01）

## 整段站台
- 完整 144m `SM_platform_underground.glb` 接入同一个 Scene，位于城市下方 y=-8.6。
- 站台板、格栅吊顶、圆柱、PSD、长椅、垃圾桶、广告灯箱、线路图、站名、PIS、扶梯节点全部来自原 GLB。
- 东端 11m 楼梯井通向街道；楼梯有侧墙、顶棚、灯带。
- RideScene CJC 到站仍直接交接 stationworld，不加载 PlatformScene。

## 街道修复
- 清除出口道路范围内的所有 OSM 树木实例，树不再长在马路中间。
- 出口方向实体沿街建筑、商铺、路灯、车道线保留。
- 街道走廊内高于 2m 的城市物体隐藏，避免穿路。

## 验证
- stationworld：spawn [-114,-8.6,12] → 街道 x=-71.83，HUD 真实街区，id 不变。
- stationworld_ridewalk：ride→stationworld→楼梯→街道，HUD 真实街区，无 pageerror。
- FPS 约 53。
- build；features 20/20；flow 10/10。

## 仍未完成
- 图二那种独立“站厅层”还未作为原 ConcourseScene 资产接入；目前是站台 GLB + 自定义楼梯井。
- 扶梯仍未接自动扶梯逻辑。
- 列车静态，不能上下车。
