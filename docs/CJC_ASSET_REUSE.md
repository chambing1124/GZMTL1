# CJC StationWorld 复用 PlatformScene 资产（2026-12-01）

## 已复用
从 `/assets/export/kit/SM_platform_underground.glb` 加载并抽取以下节点，放入同一个 StationWorld Scene：
- 站台板 `KIT_PlatformSlab_Bay9`（3 段）
- 圆柱 `KIT_Column_D800`（6 根）
- PSD 固定门/滑动门 `KIT_PSD_Fixed_2700`、`KIT_PSD_SlidingDoor_B`
- 长椅 `KIT_Bench_Stainless_4Seat`
- 垃圾桶 `KIT_Bin_Stainless`
- 广告灯箱 `SM_Wall_AdBox_1`
- 线路图 `SM_PSD_LineMapPoster`
- 站名 `SM_Wall_StationName`
- 扶梯 `SM_Escalator_Down`

## 架构
- 仍然只有 `stationworld` 一个 Scene。
- 城市 OSM children 仍展平进同一个 Scene。
- collision 仍为 CityScene.collisionWorld + 站厅墙体。
- RideScene CJC 到站仍直接交接 stationworld，不加载 PlatformScene。

## 验证
- stationworld：z30 → z1.54，id 不变，HUD 真实街区。
- stationworld_ridewalk：ride→stationworld→街道 z6.46。
- FPS 75。
- build；features 20/20；flow 10/10。

## 说明
- 目前是“抽取节点复用”，不是把整个 144m 站台 GLB 无差别铺进 28m 站厅；整壳直接铺会穿模/遮挡。
- 站厅仍是 y=0 地面简化，不是真实地下站台。
- 扶梯为装饰节点，未接自动扶梯/场景切换。
