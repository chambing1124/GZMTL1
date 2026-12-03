# XL 真正的单 Scene 合并（2026-12-02）

## 做法
- 保留原 PlatformScene，不改站台/列车/扶梯。
- 仅 XL：PlatformScene.load 时实例化 ConcourseScene，
  把它的 children 加入 PlatformScene，group.position.y = RISE+0.05。
- 不再执行 PlatformScene→ConcourseScene handoff；climb 直接返回。
- 玩家从扶梯顶继续在同一 Scene 走进站厅。

## 碰撞/交互
- 合并 concourse collision，但跳过开口区 x<7.55,z±2.5，避免扶梯被挡。
- 合并 concourse items，position.y 加 RISE+0.05，出口/闸机仍可交互。

## 高度/HUD
- heightAt：x>7.15 返回 RISE+0.05。
- 进站厅后 HUD 切“站厅”，Guide 改为出口/返回扶梯。

## 视觉
- 扶梯 step texture offset.y，不再横向移动。
- 顶部直接看到站厅，无黄色井道、无黑幕、无场景切换。

## 验证
- 全程 id=platform：platform→concourse 不再切场景。
- 扶梯 frame7 已能看到站厅，frame9 在站厅地面。
- build；features 20/20；flow 10/10。