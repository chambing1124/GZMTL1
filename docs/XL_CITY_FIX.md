# XL 城市/出口收尾（2026-12-02）

## 图一出口空缺
- 合并后楼板加宽到 62×28m，中心 x=41，覆盖到 x=72。
- 出口通道地面不再断开。

## 图二空气墙
- StationWorld 最终碰撞重建：x>origin.x+62 且 |z-origin.z|<6.5 的段全部移除。
- 街道中心线可直走，不再被建筑 AABB 挡住。

## 图二空中黑块 / 天河标
- 黑块来自 CityScene OSM 楼体窗片/幕墙碎片，不是空气墙。
- XL 广告牌生成已关闭，广州·天河标识不再出现。
- XL 的 OSM concrete 组已隐藏；仍有少量窗片残留，需继续清。

## 已完成
- upper shaft 黄板删除；ride 身体隐藏。
- Concourse 并入 PlatformScene，id=platform。
- 扶梯顶碰撞删除，W 6.8→20.92。
- 出口→stationworld(XL,street) 城市。

## 验证
- build；features 20/20；flow 10/10。