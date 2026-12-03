# CJC 连续度 / 沉浸测试（2026-11-30）

## 关键修复
- CJCWorldScene.update 之前没有调用 player.update(dt)：玩家实际上没法走。已补上。
- 自动测试从站台一路走到街面，不再靠 teleport。

## 沉浸优化
- 步行速度 2.1 m/s，跑步 4.2 m/s（离开场景恢复原值）。
- HUD 位置随区域切换：站台 → 站厅 → 街面。
- 街面增加陈家祠前碰撞边界，避免穿模进建筑。
- 隧道灯带 5.5 m/s 循环，车窗视差。
- 闸机靠近自动开、列车长椅/车窗/车门动画。

## 自动化连续度测试
脚本：web/scripts/continuity.mjs
- 启动引擎，按住 W 从站台走到街面。
- 结果：
  - ok = true
  - id = world，children = 521
  - start = (0,-10,-16.7)
  - end = (0,0,35.4)
  - HUD = 陈家祠站 · 街面
  - 高度 min -10 / max 0，最大相邻高度差 0.325m
  - 无场景切换

## 测试
build 通过；features 20/20；flow 10/10；regress 37/37（旧场景）。
