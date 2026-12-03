# CJC 中进厅室内 + 碰撞测试（2026-12-02）

## 关键修正
- 原 `Hall_Body` 是实体挤出块，不是空腔；布尔开洞不会产生室内。
- 室内版把 Hall_Body 替换成六面墙体：前墙左右段 + 门头 + 东西墙 + 后墙。
- 门洞净宽 3.4m（半宽1.7），门扇/门闩/布尔 cutter 全部删除。
- 前墙石带 StoneBand 删除，避免门口被 1.15m 石带堵住。

## 室内
- 地面 z=0.50m，天花板 z=5.55m。
- 5 道木梁、2 道墙枋、6 根室内红柱。
- 后部祭台+条案+屏风，两侧 6 个展柜，4 条长凳，2 盏灯笼。
- 室内暖光：2 个面光 + 1 个点光。

## 碰撞测试
- 测试页：web/interior-test.html
- 从庭院 (0, 8.8) 按 W：到 (0, 1.24)，y=0.50，inside=true。
- 从墙前 (5, 8.0) 按 W：被前墙挡在 z=4.32，inside=false。
- 碰撞墙：前墙门洞两侧、后墙、东西墙；门洞半宽1.7。

## 文件
- web/public/assets/export/landmarks/CJC_Hall_Interior_Module.glb（1.15MB）
- .dream-loop/cjc_hall_interior_r3.png
- .dream-loop/cjc_interior_test_inside_v9.png
- .dream-loop/cjc_interior_test_start.png

## 下一步
- 侧厅、门楼、耳房逐个补室内，再统一接游戏场景。