# StationWorld → 下一站 StationWorld（2026-12-01）

## 实现
- depart 交互器：
  - 根据 line 取下一站
  - 若下一站 explorable，`nav.prepare('stationworld', {station: next.key})`
  - 列车/car/玩家一起移动 5 秒
  - 设置 next.params.handoff=true
  - carryCar 后 nav.handoff 到下一站 StationWorld
- 下一站 enter 读取 handoff，生成在车厢内，并 takeCar 同一 car group。
- 不再经过 RideScene。

## 验证 CJC → XMK
- before uuid = after uuid
- id 仍为 stationworld
- HUD 西门口
- 玩家在 XMK 车厢内
- toast “列车到站，车门已打开”
- 双侧长座椅保留

## 测试
- build；features 20/20；flow 10/10
- CJC→XMK 同 car uuid
- CJC 站台→街道通过

## 仍未完成
- 下一站非 explorable（如 XMK→公园前）会回退 RideScene。
- XMK 站台一路到街道的全长自动回归仍受测试暂停影响；末段已验证。
- 扶梯固定姿态已加，但没有长扶手带物理同步。
