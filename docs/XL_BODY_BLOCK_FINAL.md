# XL 黄色块真正根因 + 单 Scene 最终（2026-12-02）

## 根因
- 大面积“黄色色块”不是墙，也不是顶板。
- Raycast 命中 `player_body`，距离 0.025m：第一人称身体在 `posture=ride` 时抬起的胸部/手臂穿过近裁剪面。
- 所以越修几何越乱。

## 修复
- PlayerBody.update：posture=ride 时 `char.visible=false`，站姿恢复显示。
- 扶梯中段画面立即干净，无黄色块。

## 单 Scene
- ConcourseScene children 并入 PlatformScene，y=RISE+0.05。
- climb 直接 return，无 handoff，id 始终 platform。
- 墙面开门洞、隐藏白顶、纹理铝条吊顶/灯带、曝光 0.84。
- 扶梯顶边封口碰撞删除，W 实测 x=6.8→20.9。
- 出口补 48×28m 楼板；exit 交互进入 stationworld(XL,street) 模块化街区。

## 验证
- frame4 扶梯中段无黄色；frame7 已见站厅；frame9 站厅。
- build；features 20/20；flow 10/10。