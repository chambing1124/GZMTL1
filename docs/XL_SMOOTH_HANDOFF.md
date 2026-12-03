# XL 保留 PlatformScene + 平滑扶梯交接（2026-12-02）

## 不变
- 继续使用原 PlatformScene 站台 / 原扶梯 / 原 ConcourseScene 站厅。
- 不改站台几何、不改列车、不重建 StationWorld。

## 只改交接
- HANDOVER_UP_X：1.2 → 5.45（接近扶梯顶部，不再在井道中段切）。
- ConcourseScene 落点夹到 x=7.15,y=0（顶部站厅地面）。
- handoff blink:true，用短淡入覆盖 0.15–1.7m 的落点差。

## 效果
- 玩家先完整看到扶梯上段；
- 接近顶部时淡入；
- 到站厅直接在地面，不再出现楼板下黄色/黑色井道。

## 说明
- 仍是原 PlatformScene→ConcourseScene 两场景；不是单 Scene 重构。
- 但过程从“井道中段硬切到楼板下”改成“顶部淡入到站厅地面”。

## 验证
- platform→concourse：x4.1,y5.16（platform）→ x7.25,y0（concourse）
- build；features 20/20；flow 10/10。