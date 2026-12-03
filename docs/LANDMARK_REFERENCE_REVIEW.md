# 地标参考图 + Dream Loop 评审（2026-12-02）

## 参考图
- 小红书直接搜索被安全限制拦截（“当前网络存在风险/300012”），改用 Bing 图片索引的公开实景图。
- refs: .dream-loop/ref_CJC/XMK/LSLY/DSK/TYXL/XL.jpg
- 另查 threejs-scene-corpus：chinese temple pagoda courtyard / memorial hall / red brick villa / modern glass mall / industrial steelworks。

## 按参考修改
- XMK 光孝寺：木柱门廊、蓝绿坡屋顶、金脊宝珠、红灯笼、石狮、七层塔；删除飞出的蓝色檐板。
- LSLY：灰石四柱三间、红色通透栏杆门、橙色瓦顶压顶、圆形陶饰、整排台阶。
- TYXL：双穹顶加高、金色环肋、两层玻璃商业基座、下沉水景、缩小树球。
- DSK：红砖楼 + 灰石拱廊双体量，拱券、栏杆、女儿墙。
- XL：删除悬空斜梁，增加高炉塔架/平台/下降管、锯齿屋顶、锈色烟囱。
- CJC：门楼复用 photo/chenjiaciVista.buildChenjiaci()，正殿复用 SM_ChenHall.glb。

## Dream Loop 评审
- 独立评审子代理读取 6 张参考图 + 6 张截图，两轮打分。
- Round1：XMK5.0, LSLY4.5, TYXL4.0, DSK3.3, XL3.5, CJC3.0。
- Round2：XMK5.2, LSLY5.0, TYXL4.6, DSK3.8, XL3.7, CJC3.0（CJC 视角问题未重评）。
- 剩余最高杠杆：XMK 屋顶平面/檐口，LSLY 连续压顶与比例，TYXL 连续壳体/周圈，XL 高炉塔架，DSK 拱廊进深。

## 路线指引
- Guide culture 目标改为 landmarkAt，文案“前往人文地标 · 名称”，显示距离并在 6m 内到达。

## 验证
- build; features 20/20; flow 10/10.