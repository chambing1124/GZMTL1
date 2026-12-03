# XL 单 Scene 最终修复（2026-12-02）

## 真合并
- PlatformScene.load 对 XL 实例化 ConcourseScene，children 加入同一个 Scene，y=RISE+0.05。
- climb 直接 return；不再 PlatformScene→ConcourseScene handoff。
- 全程 id=platform。

## 黄色/白色大色块
- 站厅合并墙不再整面隐藏：在墙材质上切 x5..10,y<3.6,z±2.6 的真实门洞。
- 隐藏 baked_M_Concourse_Ceiling 和 y>9 的白色顶板。
- 增加深灰 ceiling cap + 低一点深灰 soffit，遮住原平台顶部天空/白板。
- 曝光进入站厅后 0.84，避免过亮。

## 卡住
- 删掉上扶梯顶边 x=7.4,z0.95..1.95 的碰撞段（原两场景用来封口）。
- 实测按住 W 从 x6.8 走到 x20.94，能进入站厅。

## HUD
- x>7.35 后 HUD 从“站台”切“站厅”，Guide 指出口/返回扶梯。

## 验证
- frame7 在扶梯上已能看到站厅，frame9 站厅地面；无黄块、无黑幕、无切场景。
- build；features 20/20；flow 10/10。