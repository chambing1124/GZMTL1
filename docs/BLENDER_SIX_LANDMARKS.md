# Blender 六地标完整基础（2026-12-02）

## 方式
- 启动 Blender 5.3 + MCP addon。
- `web/scripts/build_landmarks.py` 通过 Blender Python 建六个完整建筑群。
- 每个模型导出 GLB 到 `web/public/assets/export/landmarks/`。
- Three.js StationWorld 直接加载 GLB，按包围盒缩放到街宽、落地、朝向街道；失败才回退到旧程序化模型。

## 模型
- Chenjiaci.glb：三进院落、门楼、中殿、后殿、东西厢房、侧门、围墙。
- Guangxiao.glb：院墙、山门、主殿、侧殿、后殿、七层塔、庭院。
- Martyrs.glb：石牌坊、纪念堂、三角山花、方尖碑、水池、主轴、绿化。
- Tianhuan.glb：四组商业体、白色曲面穹盖、金肋、中央下沉广场。
- Steel.glb：高炉+四柱塔架、双烟囱、热风炉、砖厂房、输送廊、铁路高架。
- Dongshan.glb：红砖楼+灰石拱廊双体量、庭院墙、门窗。

## 预览
- .dream-loop/blender_*.png（Blender 3/4 预览）。

## 验证
- build；features 20/20；flow 10/10。