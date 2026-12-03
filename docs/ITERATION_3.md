# 深化迭代记录：材质、水面、西门口光孝寺、商场深度与金币闭环

状态：2026-11-27。承接第 5/6/7/11/13 条之后，按反馈继续做“画面和内容深度”。

## 1. 小红书参考

已用本机 Playwright 专用 profile 登录小红书，按关键词采集：

- 光孝寺：8 篇笔记，确认“山门—天王殿—大雄宝殿—瘗发塔—菩提树—六祖殿/东西铁塔”的轴线，以及“未有羊城，先有光孝”“六祖惠能落发受戒、瘗发塔、菩提树孙枝”等讲解点。
- 天环广场：L1/B1/L3 三层，L1 中庭、B1 入口、L3 天台花园，玻璃穹顶/音乐盒装置。
- 天河城：A/B 区、负一层、L1 南中庭、四楼空中花园、层间扶梯和中庭挑空。

参考只用于布局和内容，不复制笔记图片或商家资产。

## 2. 游戏币闭环

- 新增奖励：打卡 +50、首次到站 +100、每日签到 +30。
- 钱包仍然存本机；开局 300，奖励会累计。菜单扣币、余额不足拦截不变。
- 首次到站奖励在进入街区块时发放；每日奖励在启动时自动发放（同一天只发一次）。

## 3. 西门口：光孝寺可进入场景

- 新增 XMK-S3“光孝寺（示例寺院）”，kind = temple；内容坐标为 C 口外广场（40, 47），朝西，避开建筑和主路。
- 新增 XMK-CK2“光孝寺 · 山门”打卡点（入口前 4.5 m）。
- 室内场景 44 × 34 m：山门红柱/灰瓦、放生池轴线、香炉、石灯笼、大雄宝殿（低平台、红柱、匾额、金色佛像、烛台）、七级瘗发塔、菩提树、法物流通柜台。
- 三个 NPC：法师（讲解大雄宝殿/瘗发塔/菩提树）、香客、游客；法物流通面板列出菩提叶书签、香囊、六祖偈语笔记本。
- 外部入口另做红色寺门（不是普通店铺招牌），门口有打卡环，指引可带到山门。

## 4. 商场深度

- 天环广场、天河城都加了一层夹层（mezzanine）：两侧与后部楼板、玻璃栏板、金属扶手、L2 店面招牌、中央吊环与天窗灯带。
- 把石阶换成扶梯：斜向梯级、玻璃栏板、金属扶手、黄色梯级边；夹层东侧楼板留出洞口，扶梯上/下端各有 E 交互，可直接上/下二层。ShopScene.mallHeight 提供 4.7 m 楼板高度与顶部平台。
- 保留 7 个首层店面、3 个商家 NPC、导览牌和礼品面板。

## 5. 城市场景材质与光影

- 2K PBR（CC0 Poly Haven）：
  - 混凝土 concrete_wall_006：浅灰、风化裂纹、粗糙度 0.6-0.8。
  - 砖墙 brick_wall_04：红褐旧砖，砖缝法线。
  - 沥青 asphalt_02：深灰颗粒、裂纹法线。
  - 贴图保留 2048×2048，转 WebP（约 11.9 MB，全部城市共用一套），maps 在 three.js 中按材质类批量挂载。
- 新增 cityPbr.ts：按 material 类/名称前缀分配 albedo、normal、roughness；有窗贴图的立面保留原窗贴图，只补法线和粗糙度，避免把窗户盖掉。
- 玻璃：MeshPhysicalMaterial，淡蓝 tint、roughness 0.14、clearcoat、程序化微扭曲法线、环境反射。
- 沥青：MeshStandardMaterial + 2K albedo/normal/roughness；道路标线保持原材质。
- HDR IBL：新增 kloofendal 48d partly cloudy 2K HDR，预过滤成 PMREM，白天作为 scene.environment（0.75 强度）；黄昏仍用原 qwantani HDR。
- Water.js：用 OSM 河道多边形生成 Water 网格（512×512 反射、distortion 3.4、waterColor 0x2f6fa7、fog），逐帧更新时间。
- 后期：高画质城市开启 SSAO + Bokeh DOF；中等/流畅不启用，避免移动端掉帧。Bloom/ACES/调色沿用原管线。体积光/神光与远景分层尚未实现。
- Blender 验证：用同一组 2K 贴图在 Blender 5.3 建混凝土/砖墙/沥青材质球，EEVEE + AgX 渲染对比图（.tmp/blender_pbr.png），确认贴图通道和法线方向正确。

## 6. 其他打磨

- 指引：在街区加载时预热首个打卡点的距离场，把首次 42.6 ms 计算放到加载画面里。
- 餐厅：6 个站老板的话术改为各站特色（芳村艇仔粥/西关虾饺/光孝素斋/陵园茶餐厅/东山白切鸡烧鹅/天河茶室）。
- 天河城 CK3 从贴墙位置外移到入口前广场。
- 奖励提示与开局提示错开，减少同时叠三条 toast。

## 7. 涉及文件

- 素材：textures/pbr/*.webp、web/public/assets/textures/water/waternormals.jpg、web/public/env/kloofendal_48d_partly_cloudy_2k.hdr
- 代码：web/src/world/city/cityPbr.ts、web/src/world/daySky.ts、web/src/scenes/CityScene.ts、web/src/world/city/cityMaterials.ts、web/src/scenes/ShopScene.ts、web/src/app/wallet.ts、web/src/app/App.ts、web/src/core/Engine.ts
- 内容/服务端：scripts/03_author_content.py、server/src/content-validation.js、data/content/**
- 测试：web/scripts/features.mjs（现 20 项）

## 8. 验证与已知限制

- 自动化：build、flow、regress、features 的结果见交付说明末尾（以最后一次运行日志为准）。
- 性能：1600×900 高画质、PBR + SSAO + DOF 的无头 Edge 约 32 fps；中画质不启用 SSAO/DOF。2K 贴图首次加载约 6-8 s（之后走缓存），后续可做 KTX2/1K 降级。
- 商场二层可以乘扶梯或走楼梯上去；中庭边缘没有实体栏杆碰撞，走出楼板会落回首层。
- 新增批量立面细节：空调外机、落水管、屋顶水箱（InstancedMesh，三种 draw call）。
- 新增街道细节：井盖、落叶（InstancedMesh）、28 块立面广告牌、260 个漂浮尘埃粒子。
- 新增墙面污渍/锈迹/苔藓 decal（约 90 个实例）、远景低对比建筑层（90 个实例）、5 片柔和太阳光柱、路面水洼（34 个）；体积光仍是屏幕/雾近似，不是真正的体积散射。
- 光孝寺是低模示意场景，不是测绘级复原；佛像/塔/树为几何概括。
- 玻璃没有单独的 2K 玻璃污渍贴图，使用程序化微法线；已加批量空调外机、落水管、屋顶水箱（InstancedMesh），广告牌/井盖/落叶/污渍 decal 尚未加。
- 商品/商家仍是示例数据，真实链接和品牌资料待补。
- three.js r187 已移除 physicallyCorrectLights 开关；项目使用物理光照单位与 PBR 材质，未再设该旧参数。


## 9. 最终验证（2026-11-27 04:52）

- npm run build：通过。
- features.mjs：20/20 PASS，no page errors。
- flow.mjs：10/10 PASS，no page errors。
- regress.mjs：37/37 PASS，no page errors。
- 日志：.tmp/features_final3.log、.tmp/flow_final3.log、.tmp/regress_final3.log。
- 效果图：D:/UserData/Desktop/GZL1_效果图确认/第5-7-11-13条-深化/。


## 10. 本轮（按顺序完善）结果

- 1 水面：Water.js 平面镜像在 2.8 km 河面上不稳定，已换成同法线贴图的 PBR 水面；远景观感仍偏平，未完全达到参考图的碎光层次。
- 2 真实瑕疵：空调外机、落水管、屋顶水箱、井盖、落叶、28 块广告牌、尘埃粒子、90 个墙面污渍 decal 已批量加入；玻璃污渍/金属锈迹/苔藓 decal 未做。
- 3 商场深度：夹层可乘扶梯上/下（E 交互 + 顶部平台 + 4.7 m 楼板），中庭边缘仍无实体栏杆碰撞。
- 4 体积光/远景分层：已加 5 片柔和太阳光柱、90 个远景低对比建筑体块、90 个墙面污渍 decal、260 个尘埃粒子；仍是近似，不是真正的体积散射，远景层次已比之前多一层。
- 最终验证（final8）：build 通过；features 20/20；flow 10/10；regress 37/37；无 page errors。
- 日志：.tmp/features_final8.log、.tmp/flow_final8.log、.tmp/regress_final8.log。
