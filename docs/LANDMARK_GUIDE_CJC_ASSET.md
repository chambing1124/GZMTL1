# 地标路线指引 + CJC 资产复用（2026-12-02）

## 指引
- StationWorld.setGuideGoals 的 culture 目标改为 this.landmarkAt。
- 文案：`前往人文地标 · 陈氏书院`，显示距离与地面箭头。
- 到达 near=6 后显示“已到达 …”。

## CJC 复用
- 门楼：复用 photo/chenjiaciVista.buildChenjiaci()，scale 0.85。
- 正殿：复用 /assets/export/kit/SM_ChenHall.glb，scale 0.42/0.85/0.42，置于门楼后 14m。
- 不再使用 cartoonLandmarks.makeChenjiaci 作为主地标。

## 其他站
- XMK makeGuangxiao、LSLY makeMemorial、DSK makeVilla、TYXL makeTianhuan、XL makeXilangSteel。

## 验证
- CJC 街区 HUD 显示“前往人文地标 · 陈氏书院”，箭头指向门楼。
- build；features 20/20；flow 10/10。