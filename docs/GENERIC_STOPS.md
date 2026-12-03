# 通用站台停靠 + 正式资产现状（2026-12-01）

## 通用站台停靠（已完成）
- 新增 StopScene：通用地下站台，无城市/站厅，列车停靠 6s。
- StationWorld 发车时路线改为：
  - 取下一 explorable 站
  - 把中间所有非 explorable 站排成 remaining 队列
  - 先 handoff 到 StopScene(第一站)
  - StopScene 每站停靠后预加载下一站
  - 最后一站停靠后 handoff 到目标 StationWorld
- 同一 car group 全程携带。
- 验证 XMK→LSLY：
  - 经过公园前、农讲所两个通用停靠
  - 到 LSLY，uuid 相同，id=stationworld。

## 正式资产包（未完成）
- 现状：站台主资产、站厅、OSM 城市为正式数据；街道局部/远景/接缝仍是程序化。
- 需要每站正式 GLB/PBR 资产包，当前仓库没有。
- 参考：
  - 小红书 GTA5 洛杉矶打卡：https://www.xiaohongshu.com/discovery/item/640561f40000000012031b3f
  - GTA5 洛圣都地标盘点：https://game.3loumao.org/99127
- GTA5 资产本身受版权保护，只能参考比例、开窗、店面、屋顶设备等设计语言，不能直接复制模型/贴图。
- 下一步应建立原创模块化建筑套件（墙板/窗洞/店面/女儿墙/雨水管/空调），再按站组合。

## 验证
- build；features 20/20；flow 10/10
- XMK→LSLY 通用停靠链通过
