# 多站 StationWorld 模板（2026-12-01）

## 已完成
- 把 CJCStationWorld 泛化为 StationWorld：
  - 按 `station` 参数加载对应 content/city/concourse。
  - HUD/站名动态。
  - 站台 kit 按 level 选择 underground/xl。
  - station signage texture 按站 key 替换。
  - CJC 的牌坊/岭南广告只在 CJC 出现。
- App registry 的 stationworld 已指向通用 StationWorld。
- CJC 路径验证通过：站台→站厅→街道 x=-14.2。
- XMK 可加载：HUD 显示“西门口 · 站城一体”，不报错。

## 未完成
- XMK 的站台→楼梯→站厅→街道路径未打通：测试在站台 x=15.6 处被挡，HUD 仍站内。
- 六站只泛化了模板，没有逐站验证站台/站厅/街道出口。
- TrainRide 状态（车厢常驻、隧道预加载、到站换真实世界）尚未实现。
- 列车仍静态。
- 程序化补充几何仍在。

## 下一步
1. 按每站 exit heading 旋转/对齐站台与楼梯，修 XMK 路径。
2. 逐站验证 XL/XMK/LSLY/DSK/TYXL。
3. 新建 TrainRide：车厢常驻，隧道中预加载下一站 StationWorld，到站开门。
