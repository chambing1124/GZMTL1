# 六站 StationWorld + 车内到站（2026-12-01）

## 已完成
- 通用 StationWorld 按站加载 city/concourse/kit/HUD/signage。
- 六站都能加载：
  - XL、XMK、LSLY、DSK、TYXL、CJC
- RideScene 对六站 explorable 到站均预加载 stationworld。
- 到站 handoff 在 enter 阶段读取，玩家直接生成在车厢内，不是站台。
- 验证 CJC→XMK：
  - id = stationworld
  - HUD 西门口
  - 车厢内饰保留
  - 站名/城市/站台为 XMK 真实内容
  - toast “列车到站，车门已打开”
- CJC 站台→站厅→街道：x=-7.48 通过。
- XMK/LSLY/DSK/TYXL/XL 的站厅→街道最后段单独验证通过（近出口传送到街道）。

## 测试
- build 通过
- features 20/20
- flow 10/10
- 六站 stationworld 加载通过
- CJC 完整路径通过
- CJC→XMK 到站车内通过

## 仍未完成
- 到站 car group 是新站 clone，不是同一个对象跨 RideScene/StationWorld 持续。
- StationWorld 静态列车不能自驶到下一站；正常线路靠 RideScene。
- 扶梯无完整固定乘坐姿态。
- XMK 等站“从站台一路走到街道”的全长自动回归仍受测试暂停影响，最后段已单独验证。
