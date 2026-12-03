# 站房地标优化（2026-11-29）

## 参考
小红书：广州陈家祠建筑、广州东山口红砖洋楼、广州烈士陵园正门、广州天河城外观。
缩略图：D:/UserData/Desktop/GZL1_效果图确认/六站卡通/参考/

## 新增
web/src/world/cartoonLandmarks.ts
- makeChenjiaci：灰砖门楼、绿色琉璃瓦、彩塑脊、石狮、陈氏书院匾、红灯笼。
- makeVilla：东山口红砖洋楼、奶油柱廊、阳台、拱窗、陶瓦屋顶、院墙。
- makeMemorial：白色纪念堂、三角山花、四柱门廊、台阶/石桥栏杆、树。
- makeTianhe：天河城玻璃塔、商业裙楼、波浪雨棚、TEEMALL 招牌。

接入 CityScene.addStationLandmark()：出生点前方 12m、缩放 0.55。
CJC/DSK/LSLY/TYXL 各有地标；XMK 保留光孝寺山门；XL 通用街。

## 当前问题
- 陈家祠背后仍露出旧白墙；部分店铺残片悬浮。
- 地标是低模简化，石狮/山花/波浪棚可继续细化。
- 商场/寺院内景、chibi 走路循环未完成。

## 测试
build 通过；features 20/20；flow 10/10；regress 37/37（.tmp/regress_landmarks_final.log，no page errors）。

