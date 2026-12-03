# CJC 车厢：RideScene car group + 双侧座椅（2026-12-01）

## 复用
- 直接克隆 RideScene 的 `car` group 到 StationWorld，同一个 Scene。
- 站台 signage 通过 CJC texture swap 改为陈家祠。
- 进入车厢时隐藏 SM_Train_L1 外壳。

## 双侧座椅
- RideScene 原 car group 本身有右侧纵向座椅/车窗/广告。
- 当前截图左侧原先看起来是空白墙，因此额外在 car group 左侧补了一条纵向不锈钢长椅：
  - 15m 长座面
  - 靠背
  - 深灰金属材质
  - 橙色腰线
- 现在左右两侧都有连续座椅，中间保留过道。

## 验证
- 车厢截图：左右均有长椅，陈家祠站名。
- stationworld：站台→站厅→街道 x=-14.2。
- build；features 20/20；flow 10/10。

## 仍未完成
- 列车仍不会行驶。
- 车厢 boarding 的碰撞/暂停测试路径还没修好。
