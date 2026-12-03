# 城市空中窗片清理（2026-12-02）

## 根因
- 黑块不是模块化街区的窗，也不是 addFarDistrict。
- 是 CityScene 的直接子节点（OSM 天际线/窗片），不在 `City XL` 组下；之前只清组内，所以一直残留。

## 修复
- XL：`city.scene.children` 全部隐藏，只保留模块化街区自己的地面/建筑/道具。
- 恢复模块化窗（之前误把 modular glass/frame 隐藏了）。
- addFarDistrict 远层仍关闭，避免悬浮窗带。
- 六站出口统一 stationworld(station,street)。

## 结果
- XL 街道抬头无黑窗片，建筑窗正常。
- TYXL/DSK 同样干净。
- 六站街区颜色/店招不同。

## 验证
- build；features 20/20；flow 10/10。