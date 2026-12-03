# XL 黄色墙真正原因与修复（2026-12-02）

## 真正原因
- 用户截图 HUD 是“西塱站·站台”，Guide 文案是“出站：经闸机前往 E 出口…”，
  这是 PlatformScene，不是 StationWorld。
- XL 直接进入/继续存档仍走 PlatformScene → ConcourseScene 的旧交接。
- StationWorld 的扶梯/站厅修复对这条路径不生效。

## 修复
- App.platform：XL 且非 escalator/handoff 时，直接 route 到 stationworld。
- StationWorld 地面站 deckY=0.15，heightAt 正确，无地下楼梯井。
- 站厅外围合并墙用 shader discard 切真实门洞；不再隐藏整墙、不再黑幕。
- 扶梯踏步贴图 offset.y。

## 出站指引
- 站内隐藏 Guide；street 后显示人文打卡/店铺/返回。
- 出站口实体导向牌。

## 店铺门
- ShopScene 双扇玻璃门+框/把手/门槛/天空。
- CityScene 店铺背板/橱窗/门框/玻璃门/招牌固定。

## 验证
- 直接 ?scene=platform&station=XL → id=stationworld。
- 实际步行 8s 透过门洞看到站厅，10s 进入站厅，无黄色墙。
- build；features 20/20；flow 10/10。