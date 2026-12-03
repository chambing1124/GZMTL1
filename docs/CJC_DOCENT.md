# CJC 讲解员 NPC（2026-12-02）

## 位置/朝向
- 前厅室内：世界坐标 (-6, 0.55, 44.5)。
- 面朝东侧主入口，站在台基上，不沉地。
- outfit=guide，activity=idle，speed=0。

## 交互
- interactor id: cjc-docent。
- 范围：2.8m。
- 提示：E 听讲解 · 陈氏书院。
- 激活 toast：三进两院/前厅聚贤堂后座/东厅西厅/青云巷连廊。

## 其他修复
- 街道NPC改为按 cjcFloorAt 设 y；原z38/41/43的3个移到30/32/34门外。
- 前厅长凳增加4条腿，不再漂浮。

## 验证
- mesh 1621；context lost=false。
- 讲解员 y=0.55。
- 靠近2.8m内出现 E 提示。