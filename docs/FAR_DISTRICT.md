# 远景实例化 + 阶段3完成确认（2026-12-01）

## 远景替换
- 原 18×2 组程序化盒子已移除。
- 新增 addFarDistrict：
  - 36 栋远楼，全部 InstancedMesh
  - body / parapet / window band 共 3 个 draw call
  - 每栋独立宽度/高度/深度/颜色
  - 颜色取自该站资产包 palette
- 仍是低模（远景用途），但已从“逐个 box”改成实例化低模资产包。

## 阶段3已接入
- 沥青 PBR diffuse/normal/rough
- 六站立面 PBR
- 人行道 paving
- 斑马线 7 道 InstancedMesh
- 井盖 8 个 InstancedMesh
- 树 28 棵（两个 InstancedMesh）
- 4 台车
- 3 个行人，往返行走
- 9 组路灯（杆/臂/灯头同组）

## 验证
- build；features 20/20；flow 10/10
- 六站街景截图此前已生成
