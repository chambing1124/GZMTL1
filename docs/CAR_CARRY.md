# 发车动画 + 扶梯姿态 + 同一车厢（2026-12-01）

## 发车
- StationWorld 的 depart 交互器不再瞬间切场景：
  - 车门关闭提示
  - 列车/car group/玩家一起沿 x 移动 2.2s
  - 然后 carryCar + nav.ride
- 验证 XMK depart：
  - 车厢 uuid before/after 相同
  - id 变为 ride
- 列车模型本身会动了，不再是完全静态。

## 扶梯
- 站上扶梯后固定姿态：
  - yaw 对齐上行/下行
  - pitch=0
  - eyeHeight=1.55
  - z 自动对齐扶梯中心
- 到端点自动停止（离开 x 范围）。
- 扶手标记与运送速度同步。

## 六站
- 六站 StationWorld 加载通过。
- RideScene 六站到站预加载 StationWorld，进入时生成车厢内。
- CJC 站台→站厅→街道通过。
- 六站站厅→街道末段验证通过。
- XMK 全长自动回归仍受测试暂停影响。

## 验证
- build；features 20/20；flow 10/10
- CJC 路径通过
- 到站/发车 uuid 相同
