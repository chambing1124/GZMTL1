# XL 黄块最终根因：upper shaft（2026-12-02）

## 真根因
- PlayerBody ride 姿态也会穿模，已隐藏。
- 但截图里的大面积黄褐色是 PlatformScene.enter 创建的 `upper shaft`：
  - PlaneGeometry(14,7)
  - 颜色 0x9b8a78
  - y=5.1，正好在扶梯上方
  - 原两场景用来遮井道的天花板
- 合并后它变成镜头正上方的巨大黄板。

## 修复
- XL 不再创建 `upper shaft`。
- 顶部改用 Concourse 的纹理铝条吊顶/灯带。
- Concourse 合并进 PlatformScene：y=RISE+0.05，climb return，id=platform。
- 墙面开洞、隐藏白顶、曝光 .84。
- 顶边碰撞删除，W 实测 x=6.8→20.92。
- 补 48×28m 楼板；exit→stationworld street 城市。

## 验证
- frame4 扶梯中段无黄板；frame7 已见站厅；frame9 站厅。
- build；features 20/20；flow 10/10。