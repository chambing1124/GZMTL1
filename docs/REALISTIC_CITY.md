# 写实城市恢复 / 连续场景评估（2026-11-30）

## 已完成
- 停用卡通城市管线（cartoon blocks / cute shops / cartoon materials / 地面彩砖 / chibi crowd）。
- 恢复 realistic CityScene 基线：OSM 建筑、真实 PBR 城市、真实天空 DaySky 备份。
- 站内取消卡通调色/ chibi 替换；恢复 NpcFigure 写实人物、冷灰站厅观感。
- 商场/寺院里的 chibi 已隐藏。
- CJC 站外移除卡通“陈氏书院”，加入写实陈家祠门楼（灰砖/石基/匾额/绿瓦/石狮/树），并加 3D 打卡 Beacon。
- 城市场景不再用粉彩镇屋环。

## 未完成 / 必须说明
- 图一“真正陈家祠”的照片级资产仍未达到：新门楼仍是程序化低模，屋面有黑带、上部白墙仍露出，需要正式 Blender/贴图建模。
- 6 个站点的“景点地图标记”只做了 CJC 的 3D Beacon；没有做完整 6 站 UI 地图 pin。
- 连续世界未实现：站台/站厅/街道仍是独立 Scene，handoff 只是无 blink 瞬切。合并成同一场景是架构级重写，本轮没有完成。
- NPC 只恢复站内写实；城市 props 中仍有少量卡通元素/残留。

## 测试
build 通过；features 20/20；flow 10/10；regress 37/37（地标版，改动后未重跑全量）。
