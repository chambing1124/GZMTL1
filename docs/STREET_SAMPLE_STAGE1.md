# 街道样板 · 阶段1 光影（2026-12-01）

## 场景
- 1 栋楼，20m 街道，同一机位。
- URL：?scene=streetsample&variant=before / after
- 相机：x=20, z=18, yaw=1.05, pitch=-0.04。

## 阶段1 已完成
- ACESFilmic tone mapping + sRGB 输出（after）。
- 黄昏 HDRI：/env/qwantani_dusk_2_puresky_1k.hdr
  - PMREM 环境反射
  - HDRI 只作 environment，背景用自绘 dusk gradient，避免灰白
- 暖色低角度太阳：0xffb15e，2048 shadow map，PCFSoft，shadow radius 3
- SSAO：quality=high + setCityPost(true)，kernelRadius 16，maxDistance 1.6
- 路面：metalness=0，roughness=0.92，去掉刺眼反射带
- 薄雾：FogExp2 0x9b8174
- 冷暖分离 grade：暗部 [0.9,0.96,1.06]，高光 [1.08,1.0,0.9]
- 补光：冷蓝 fill、暖 bounce、低强度 hemisphere

## 改前/改后
- before：NeutralToneMapping、无 HDRI、无阴影、路面粗糙度 0.28（有反光）
- after：ACES + HDRI + 太阳阴影 + SSAO + 粗糙路面 + 暖雾

## 验证
- build；features 20/20；flow 10/10
- 同一机位 before/after 已渲染

## 等待确认
阶段1 只做光影；建筑开窗、店面、PBR 贴图等阶段2/3 未开始。
