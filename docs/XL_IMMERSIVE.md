# XL 沉浸式单场景路线（2026-12-02）

## 路线
- App.platform：station=XL 一律进入 StationWorld，不再进 PlatformScene。
- RideScene：六站 explorable 到站全部 StationWorld（XL 不再例外）。
- Continue / 深链 / 站台直连 → 同一 StationWorld。
- 加载标题按 station 动态生成。

## 单场景范围
- 列车到站 handoff 后：
  - 站台
  - 下车
  - 扶梯
  - 站厅
  - 出站/街道
  全部在同一个 StationWorld Scene。
- 不再有 PlatformScene→ConcourseScene 的扶梯中段切换。

## 视觉
- 地面站 deckY=0.15，heightAt 按 deckY。
- 站厅外围合并墙用 shader discard 切真实门洞，不隐藏整墙、不用黑幕。
- 扶梯踏步贴图 offset.y。

## 验证
- ?scene=platform&station=XL → id=stationworld。
- 实际步行：8s 透门洞见站厅，10s 进入站厅，无黄色块/黑屏。
- build；features 20/20；flow 10/10。