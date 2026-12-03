# 陈家祠室内打通进度（2026-12-02）

## 已完成
### 1. 中进厅
- 实体 Hall_Body 改为六面墙体，门洞净宽3.4m。
- 室内地面0.5m、天花5.55m、木梁/红柱/祭台/屏风/展柜/长凳/灯笼。
- GLB：CJC_Hall_Interior_Module.glb（1.15MB）。
- 碰撞：庭院(0,8.8)→室内(0,1.24)，y=0.5；侧墙(5,8)→挡在z=4.32。

### 2. 侧厅
- SideBody 改为六面墙体，前门净宽2.4m。
- 室内地面0.48m、天花5.02m、梁/柱/展柜/条案/长凳/灯笼。
- GLB：CJC_SideHall_Interior_Module.glb（0.58MB）。

### 3. 门楼
- 删除 GateLeaf/GateBar 和布尔 cutter，保留拱门通道。
- 加门道石地面、两盏门道灯。
- GLB：CJC_WallGate_Interior_Module.glb（0.80MB）。

## 下一步
- 中央厅/侧厅加后门，形成前后院穿行。
- 侧厅碰撞测试与门楼通道测试。
- 耳房复用侧厅室内模块，按0.6缩放放置。
- 全部连通后组装进 CJCWorldScene，替换旧 gate + SM_ChenHall。