# GZL1 最终状态（2026-11-27）

## 可交付功能

- 地铁 1 号线 6 个可探索车站：西塱、陈家祠、西门口、烈士陵园、东山口、体育西路。
- 街景：OSM 街区、地标、店铺/餐厅、打卡、指引、NPC、天气/昼夜（现统一白天）。
- 六站统一资产层：2K PBR、窗模块、空调/落水管/水箱、围挡、井盖、落叶、广告牌、污渍、水洼、长椅/花箱/护柱/树、雨棚、停放车辆、远景层。
- 天环/天河城：可进入商场、夹层可走、扶梯上下、商家与礼品。
- 西门口光孝寺：可进入寺院；山门/大雄宝殿/八角塔为 Blender GLB 资产（guangxiao_gate/hall/pagoda），带瓦片贴图、椽板、石狮、佛像、供桌。
- 游戏币：打卡 +50、首次到站 +100、每日 +30。
- 高画质城市 SSAO + DOF + PBR/HDR/Water.js 后期。

## 测试

- build：通过
- features：20/20
- flow：10/10
- regress：37/37（.tmp/regress_final_temple.log，no page errors）
- 六站截图：无 page errors

## 视觉现状

- dream-loop 独立评委最近评分：街道 4.5 / 商场 2.0 / 总 3.3（满分 10，目标 8）。
- 光孝寺已从程序化盒子升级为 Blender GLB 山门/大殿/塔，但屋顶檐口、斗拱、瓦当、塔砖雕、庭院道具仍不够；地面视角只能看到大殿檐线。
- 商场走廊有 9.6m 宽、coffer、柱列、Reflector 地面，但 GI/SSR 和店铺内景仍缺。
- 水洼为暗色物理湿面 + 波纹法线，仍无建筑平面反射。

## 未达标原因

当前资产是程序化几何 + 快速 Blender 资产，无法达到参考宣传渲染的 8 分。继续调参会在“屋顶/相机/比例”之间反复，需专门资产制作：
1. 正式 Blender 山门/大殿/塔：曲面举折、瓦当/滴水、斗拱、砖雕、UV 贴图。
2. 商场：烘焙 GI/平面反射、石灰岩/店铺内景/人物。
3. 街道：模块化立面、真实窗/空调/围挡/落叶、街道家具。

## 关键文件

- docs/SIX_STATIONS_ASSET.md
- docs/TEMPLE_REFERENCE.md
- docs/DREAM_LOOP.md
- web/public/assets/export/guangxiao/*.glb
- web/src/world/templeRoof.ts
- 效果图：D:/UserData/Desktop/GZL1_效果图确认/六站资产统一、光孝寺参考
