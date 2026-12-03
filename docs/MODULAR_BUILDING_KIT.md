# 原创模块化建筑套件 + 六站资产包（2026-12-01）

## 套件
文件：web/src/world/modularKit.ts

组件：
- 墙板 wallPanel
- 窗洞 windowUnit（背板后退 24cm、窗框、窗台）
- 店面 storefront（三橱窗、暖光、玻璃门）
- 雨棚 awning
- 招牌 shopSign（textBoard）
- 女儿墙 parapet
- 楼层线 floorBand
- 雨水管 downpipe
- 空调外机 acUnit
- 屋顶设备 roofUnit
- 人行道 sidewalk（含路缘）
- 井盖 manhole

## 六站资产包
STATION_PACKS：CJC/XMK/LSLY/DSK/TYXL/XL
- 每站独立：
  - 墙面色、装饰色、窗框色、玻璃色、暖光色
  - 楼层数、开间数
  - 店名/副标
  - 雨棚颜色
  - 人行道/路缘颜色
  - 空调数量/屋顶设备
- 示例：
  - CJC 岭南骑楼：4 层，陈记凉茶
  - XMK 老城商住：5 层，西关百货
  - LSLY 八十年代住宅：6 层，陵园五金
  - DSK 民国红砖：3 层，东山咖啡
  - TYXL 现代商业：7 层，天河运动
  - XL 工业宿舍：4 层，西塱士多

## 集成
- StationWorld 街道近景两侧各 3 栋，使用对应站资产包。
- 预览：?scene=streetsample&variant=after&pack=CJC|XMK|LSLY|DSK|TYXL|XL
- 单栋预览图已生成。

## 验证
- build；features 20/20；flow 10/10
- XMK 街道包预览通过。

## 仍未完成
- 街道远景 18 组建筑仍是低模程序化；未全部替换为资产包实例。
- 中景/接缝仍有程序化补块。
- 下一阶段可把远景替换为 instanced 低模版本，并补斑马线/井盖/树/车/行人。
