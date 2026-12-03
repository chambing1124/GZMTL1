# 街道样板 · 阶段3 PBR/街道设施（2026-12-01）

## PBR
- 沥青：
  - asphalt_02_diffuse_2k.webp
  - asphalt_02_nor_gl_2k.webp
  - asphalt_02_rough_2k.webp
  - metalness=0，roughness 0.92
  - repeat 48×3
- 人行道：T_Ground_Paving.png
- 建筑墙面按站：
  - CJC T_Fac_Lingnan
  - XMK T_Fac_OldRes
  - LSLY T_Fac_ResTile
  - DSK T_Fac_BrickRed
  - TYXL T_Fac_Commercial
  - XL T_Fac_Concrete
  - 每站 + Rough 贴图

## 街道设施
- 人行道抬高 15cm，路缘石
- 斑马线 7 道（InstancedMesh）
- 井盖 8 个（InstancedMesh）
- 树 28 棵（树干/树冠各一个 InstancedMesh）
- 停放车辆 4 台
- 行人 3 名，带行走循环，沿人行道往返
- 路灯 9 组：灯杆/悬臂/灯头同一 Group，位置在 z+7.2

## 六站
每站使用自己的建筑资产包 + 自己的 PBR 立面贴图；街道设施统一标准。
截图：
- stage3_CJC / XMK / LSLY / DSK / TYXL / XL

## 验证
- build；features 20/20；flow 10/10
- 六站街景截图无 pageerror

## 仍未完成
- 远景 18 组仍为低模程序化，没有全部资产包实例化。
- 建筑窗洞模型仍是装饰性 24cm 假进深（非真实开洞）。
- 树/车/行人数量仍少于真实街区。
