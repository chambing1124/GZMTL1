# 玩家移速调整（2026-11-30）

- 默认移动：1.6 → 2.3 m/s；跑步 3.6 → 4.6 m/s。
- CJC/西塱连续世界：3.0 m/s；跑步 6.0 m/s（离开场景恢复默认）。
- 无头显/后坐/镜头速度参数改动，仅地面移动速度。
- 验证：
  - CJC continuity：实际走完 z=-16.1 → 46.7，EXIT 0
  - XL continuity：z=-16.39 → 44.24，EXIT 0
  - CJC boarding：仍停在车厢 z=-31.1，EXIT 0
  - features 20/20；flow 10/10；build 通过

注意：continuity 报告里的 maxStep 是 0.7s 采样间隔的水平位移（约2.1–2.6m），不是传送/垂直跳变；垂直地面差仍是 0.325m。
