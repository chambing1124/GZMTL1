# XL 扶梯/指引/店铺门修复（2026-12-02）

## XL 黄色井壁根因
- XL level=ground，却沿用地下站 -8.6m。
- 站厅 concourse 外围墙是合并 BufferGeometry，没有门洞，正好横在楼梯顶。
- 之前用隐藏整面墙/黑幕，导致城市穿透或黑墙。

## 现在
- deckY：地面 0.15m / 地下 -8.6m；heightAt 按 deckY。
- 地面站不再生成 8.8m 地下楼梯井墙和顶。
- 在 concourse 大墙材质上做 onBeforeCompile：局部 x[-9.5,3.5]、y[0,3.5]、z[-3.8,3.8] discard，切出真实门洞。
- 不再隐藏整面墙，也不再需要黑幕；从楼梯能直接看到站厅，过渡连续。
- 扶梯踏步贴图 offset.x → offset.y。

## 出站指引
- StationWorld 站内隐藏 Guide；到 street 后显示：人文打卡 / 店铺 / 返回站厅。
- 出站口实体导向牌。

## 店铺门
- ShopScene：双扇玻璃门、门框、横档、门梃、把手、门槛、天空背景。
- CityScene 普通店铺：实体店面背板、玻璃橱窗、门框、玻璃门、把手、门槛，招牌/雨棚固定在背板。

## 验证
- build；features 20/20；flow 10/10
- XL 实际步行 8s：透过门洞看到站厅；10s 进入站厅，无黄色墙、无突然黑幕。