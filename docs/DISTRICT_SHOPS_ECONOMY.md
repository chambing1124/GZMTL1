# 六街区特色商店/饭店 + 经济闭环（2026-12-02）

## 世界内摊位
- 每站按 API shops 自动选择 1 家 restaurant + 1 家 shop/mall/temple。
- 摊位放在街道右侧 x=ex+50 / ex+61，含柜台、雨棚、招牌、食物/手信陈列。
- 店主 NPC：restaurant=waiter，shop=owner；站在柜台后，activity=talk。
- 交互提示：`和店主聊聊 · 点单` / `和店主聊聊 · 非遗手作`。

## 现有系统复用
- 餐厅：ui/panels/menu.openMenu，真实调用订单 API + wallet.spend。
- 商店：ui/panels/shop.openShop，购物车/商品/支付。
- 付款成功后餐厅生成一碗热食 + 蒸汽；店主 toast 致谢。
- 打开面板前店主先招呼：本地招牌 / 广府非遗手作。

## 经济闭环
- 打卡/到访 earn 游戏币 -> 摊位 spend -> 订单 receipt -> 余额减少。
- 实测 CJC 西关茶楼：余额 330 -> 322，订单号 GZL1-20261202-0034，收据正常。
- 商店广彩广绣坊面板正常打开，商品支付走同一 wallet。

## 六站内容
- CJC 广彩广绣坊 / 西关茶楼
- XMK 骑楼手信 / 光孝素斋
- LSLY 红花文创 / 陵园茶餐厅
- DSK 红砖手信 / 东山茶室
- TYXL 天河手信 / 天河茶室
- XL 花地手信 / 芳村茶居

## 验证
- build；features 20/20；flow 10/10。