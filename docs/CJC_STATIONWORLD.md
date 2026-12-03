# CJC StationWorld 试点（2026-12-01）

## 目标
列车到站 → 同一 Scene 下车 → 站台 → 站厅 → 出闸机 → 真实街区，全程不加载 PlatformScene、不切场景。

## 实现
- 新场景 stationworld（CJCStationWorld.ts）。
- CityScene 的 OSM 城市 children 展平进同一个 THREE.Scene；运行时无嵌套 city Scene。
- 同一 collision：CityScene.collisionWorld + 站厅墙体。
- 站厅/站台/闸机/售票机/便利店/长椅/静态列车/PSD 屏蔽门/出站门架全在同一场景。
- RideScene 目的地 CJC 时直接准备/交接 stationworld；fallback 同样。
- 出站后是真实 OSM 建筑、商铺、沥青路、斑马线、陈家祠牌坊。

## 站内视觉补强
- 深色金属天花 + 连续灯带，替换原来的白色大平顶。
- 灰色地砖 + 分缝；站厅侧墙浅色瓷砖、蓝灰墙裙。
- 墙面灯箱广告、1号线线路牌、站厅/站台门牌。
- PSD 玻璃屏蔽门 + 不锈钢立柱 + “1号站台 · 往广州东站”。
- 静态列车车门/车窗/腰线；出站门架。
- 降低站内点光强度，保留暖色站内光。

## 验证
- stationworld_ridewalk：ride 到站后 id=stationworld；W 走到 end z=5.39；HUD 真实街区；无 pageerror。
- stationworld：spawn [-96,0.29,30] → end [-98.49,0.18,1.59]；id 不变；HUD 真实街区。
- FPS 81（headless 1280×720）。
- build；features 20/20；flow 10/10。

## 已知限制
- 站厅仍是 y=0 地面站厅，不是真实地下站台；下一步做垂直分层。
- 列车静态，不能上车。
- OSM 城市近站 34m 内清空，保留道路/低层/树；站外道路/牌坊为补充。
- 只完成 CJC。

## 2026-12-01 站内样式回调
- 用户反馈原站内/车厢样式更好；RideScene 车厢内饰未改动，保持原样式。
- StationWorld 站内改为更接近原风格：暖色吊顶、白色圆柱、灰色地砖、木色长椅、灯箱广告、站厅/站台门牌、PSD 屏蔽门、列车门窗/腰线。
- 曝光从 1.0 收到 0.9，减少白场。
- 最新测试：stationworld spawn z30→z1.51；ridewalk→z5.34；HUD 真实街区；id 不变；build/features 20/20/flow 10/10。
- 仍不是原 PlatformScene 的正式资产；下一步优先复用原站台 GLB/PSD/扶梯，而不是继续程序化。
