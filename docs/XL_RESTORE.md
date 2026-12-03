# XL 恢复原路径（2026-12-02）

## 恢复
- 删除 App.platform 的 XL→stationworld 重定向。
- RideScene 对 XL 恢复 PlatformScene 到站（useWorld=false）。
- 不再用 StationWorld 重建 XL 站台/站厅。

## 只修黄色块
- 根因：PlatformScene 在 x=1.2 处 handoff 到 ConcourseScene；
  ConcourseScene 用 x,z 重算高度，玩家落在站厅楼板以下（y≈-1.5），
  看到扶梯井道/楼板底面。
- 修复：ConcourseScene 收到 escalator handoff 时，把落点夹到顶部平台
  x = max(handoff.x, VOID.x1-0.35)=7.15，y=0。
- 保留原 PlatformScene、原扶梯、原 ConcourseScene，不做同层重排。

## 标题
- App.stationworld 的加载标题改为按 station 动态生成，不再固定“陈家祠”。

## 验证
- ?scene=platform&station=XL 恢复 id=platform。
- 乘坐扶梯 6 帧：platform x0.64,y3.14 → concourse x7.40,y0，直接站厅，无黄色块/黑洞。
- build；features 20/20；flow 10/10。