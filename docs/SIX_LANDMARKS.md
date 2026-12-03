# 六站人文地标（2026-12-02）

## 地标
- CJC 陈氏书院：原 cartoonLandmarks.makeChenjiaci，灰塑门楼/绿瓦/石狮。
- XMK 光孝寺：新增 makeGuangxiao，红墙三门、主殿、七层塔、榕树。
- LSLY 烈士陵园纪念堂：makeMemorial，白柱山花/台阶。
- DSK 东山洋楼：makeVilla，红砖/奶油柱廊/阳台。
- TYXL 天环广场：新增 makeTianhuan，双玻璃穹顶/下沉水景/天环广场招牌。
- XL 广钢遗址：新增 makeXilangSteel，红砖厂房/双烟囱/高炉。

## 放置
- 每站街道左侧保留连续两跨作为地标前场，移除原有模块化 block。
- 地标 scale 0.86，正面朝街。
- 地标前添加 interactor：`参观 · 名称`，靠近显示介绍。

## 城市清理
- StationWorld 所有站隐藏 CityScene 直属 OSM 子节点，只留模块化街区。
- 空中黑窗片消失，模块化窗恢复。

## 验证
- build；features 20/20；flow 10/10。