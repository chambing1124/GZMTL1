# CJC 低模 + 游戏场景接入（2026-12-02）

## LOD 方案
- 不再加载完整模块 GLB（3厅+4侧厅+门楼+庭院，约4975 mesh，WebGL context lost）。
- 新增 `web/src/world/chenjiaciLOD.ts`，用程序化低模生成完整院落：
  - 共享砖/瓦/木/石/草材质。
  - 屋顶只用2–4块坡板，无逐根瓦垄。
  - 厅堂保留门洞、前/后门、室内地面/天花/红柱/展柜/条案/长凳。
  - 门楼开3.4m拱门，侧厅四坡顶。
  - 中轴三门+两院+侧厅+围墙。

## 游戏接入
- CJCWorldScene 已用 LOD 替换原 `buildChenjiaci + SM_ChenHall`。
- 院落放在 z=36、rotation.y=π，门楼朝街。
- 碰撞：门楼门洞、厅堂前后门、侧墙全部接入 CollisionWorld。
- heightAt：厅内0.55m，庭院0。

## 实测
- 场景 mesh：1219（原完整GLB方案4975）。
- WebGL context：lost=false。
- 从街道进入：z=22 → 门楼36 → 前厅46 → 中进71 → 后进98。
- 后进内位置 y=0.55，说明台基高度生效。

## 当前限制
- LOD 室内比 Blender 精模简化很多，天花偏暗。
- 侧厅/耳房尚未逐个步行验证。
- 门楼拱券为简化石环。

## 文件
- web/src/world/chenjiaciLOD.ts
- web/src/scenes/CJCWorldScene.ts
- .dream-loop/cjc_game_lod2.png
- .dream-loop/cjc_game_lod_inside4.png