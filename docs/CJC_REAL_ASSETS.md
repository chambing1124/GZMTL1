# CJC 真实资产门/扶梯 + 物理上车（2026-11-30）

## 已接入真实资产
- PSD：SM_platform_underground.glb → PSD_N_Door_3-3，两套模块置于站台 z=-23，替换程序化玻璃门中心。
- 扶梯：同文件 SM_Escalator_Up / SM_Escalator_Down，缩放置于上下坡道，替换原来平板+黄条。
- 车门叶：SM_Train_L1.glb → DOOR_C4_3_a/b，置于车厢入口 z=-21.46。
- PSD 门叶与车门叶在接近/上车时沿 x 滑开。
- 门机构仍是简化滑轨，不是真实门机导轨。

## 物理上车
- 站台 PSD 中间门洞 → 车厢前门，玩家直接走进去。
- boarding：z -18 → -31.1，y -10，ok=true。
- 车尾碰撞/端门。

## 人物
- 街面 walk/idle/phone/talk，两组对向对话。

## 细节
- 站台墙板/海报/墙裙/踢脚、坡道下实体楼板消除白边。
- 车厢拉丝长椅、透明窗、隧道灯带/肋条、广告、吊环。
- SSAO/阴影/路灯/花坛。

## 测试
- continuity：680 children，z -16.66→35.86，maxStep .325，ok=true
- boarding：ok=true
- build；features 20/20；flow 10/10；regress 37/37（旧场景）

## 未完成
- 站台主体/车厢壳体仍是程序化，不是整套正式资产。
- 门机构：真实门叶 + 简化滑轨，没有门机/导轨/防夹。
- 只有 CJC。
