# 六站模块化街区接入（2026-12-02）

## 路由
- App.tryExit 统一改为 stationworld(station, street)，不再进 CityScene。
- XL 仍由 PlatformScene 合并站厅，出口同样进 stationworld(XL,street)。
- 其他站站厅/出口也走同一入口；StationWorld 按 station 选 STATION_PACKS。

## 六套街区
- XL 西塱：工业宿舍 / 西塱士多
- XMK 西门口：老城商住 / 西关百货
- LSLY 烈士陵园：八十年代住宅 / 陵园五金
- DSK 东山口：民国红砖 / 东山咖啡
- TYXL 体育西路：现代商业 / 天河运动
- CJC 陈家祠：岭南骑楼 / 陈记凉茶

## 黑块/空气墙
- 空中黑块是 addFarDistrict 的实例化窗带，在远处读成悬浮方块；已关闭该远层。
- 街道中心碰撞清除：x>origin.x+62, |z-origin.z|<6.5。
- XL 天河广告牌关闭；OSM concrete 隐藏。

## 验证
- TYXL/XMK/CJC street 截图均无黑块。
- build；features 20/20；flow 10/10（flow 已改 stationworld）。