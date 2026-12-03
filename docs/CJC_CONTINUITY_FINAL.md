# CJC 车厢/门楼/连续度最终打磨（2026-11-30）

## 车厢
- 长椅：银色拉丝 CanvasTexture（400 条随机拉丝线），低靠背、座面朝过道，两侧对向。
- 车窗：透明玻璃 opacity 0.24 / transmission 0.55；窗外新增真实隧道壳（侧墙、顶底、周期灯带）。
- 隧道灯带在 update 中沿 z 以 5.5 m/s 循环，产生窗外视差。
- 车门：每侧两片滑门，按 E 上车时 carDoorsOpen=true，门片沿 z 滑开；下车关闭。
- 黄色吊环、立柱、白色顶板、广告、下一站屏保留。

## 门楼
- SM_ChenHall.glb：scale (0.47,0.95,0.47)，position (0,1.9,58)。
- 横向约 32m，高度约 7.25m；两侧留出机位余量。
- NPC 1.7m 约门楼 23%。

## 连续度测试
脚本：web/scripts/continuity.mjs
- id = world，start = platform
- scene children = 521（单 Scene）
- 高度采样 z -23..18，y -10..0
- 最大相邻高度差 0.325m（无跳变/无场景切换）
- 关键点：z=-23/-18/-10 => -10；-9 => -9.4；-6 => -7.6；-2/0/4/8 => -5.2；12 => -2.6；16/18 => 0

## 测试
build 通过；features 20/20；flow 10/10；regress 37/37（旧场景）。
