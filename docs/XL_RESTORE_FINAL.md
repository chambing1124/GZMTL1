# XL 恢复原始路径 + 消除色块（2026-12-02 最终）

## 恢复
- 删除 StationWorld XL 重定向；App.platform 和 RideScene XL 都恢复 PlatformScene。
- 继续/深链/标题进入 XL 都回原平台场景。
- stationworld(station=XL) 守卫回 platform，避免旧存档再进坏场景。
- 加载标题按站动态，不再陈家祠。

## 只做一件事
- PlatformScene→ConcourseScene 原 handoff 时，玩家原来被放在站厅楼板下 y≈-1.5。
- 现在 ConcourseScene 收到 escalator handoff 时：
  - x = max(handoff.x, 7.15)
  - y = 0（站厅地面）
- 不再看到扶梯井道/楼板底面的黄色大块。
- handoff 改为 blink:true，切场景由短淡入覆盖，不是硬跳。

## 未做
- 没有把两个 Scene 物理合并；仍是原 PlatformScene → ConcourseScene 架构。
- 如必须一个 Scene，需要把 ConcourseScene 几何/交互整体并入 PlatformScene，是下一轮重构。

## 验证
- ?scene=platform&station=XL → id=platform。
- 扶梯 handoff 后直接在站厅地面，无黄色块。
- build；features 20/20；flow 10/10。