# CJC 真实车门/站台门资产 + 连贯（2026-11-30）

## 上车
- 物理走进去，不再 teleport：站台 PSD 中间门洞 → 车厢前门。
- boarding.mjs：z -18 → -31.1，y 恒 -10，ok=true。

## 资产级门（本轮实际接入）
- 从 SM_platform_underground.glb 取 PSD_N_Door_3-3 两套真实 PSD 门模块，放到站台边缘 z=-23，替换程序化玻璃门中心。
- 从 SM_Train_L1.glb 取 DOOR_C4_3_a/b 真实车门叶片，放到车厢入口 z=-21.46。
- 开门时 PSD 叶片与真实车门叶片分别沿 x 滑开。
- 但站台主体/车厢壳体仍是程序化，不是完整资产。

## 人物
- 街面 walk/idle/phone/talk；两组对向谈话。
- 行走人物沿 z 循环，其他原地。

## 细节
- 坡道下实体楼板消除白边。
- 站台墙板/海报/墙裙/踢脚/18 级踏步。
- 车厢拉丝长椅、透明窗、隧道灯带/肋条视差、双片滑门。
- SSAO/阴影、路灯/花坛。

## 测试
- continuity：678 children，z -16.68→35.75，maxStep .325，ok=true
- boarding：ok=true
- build；features 20/20；flow 10/10；regress 37/37（旧场景）

## 未完成
- 站台壳体、车厢壳体仍未换成完整正式资产。
- 车门只用了真实门叶，门机构仍是简化滑轨。
- 只有 CJC。
