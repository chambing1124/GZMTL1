# 审查意见响应（代码侧）

> 2026-12-08后续核查：发现旧结论中的DOF默认关闭、帧统计、部分行人步幅仍有实现缺口，已修正。最新范围和验证结果见[图片建议对照与优化记录](OPTIMIZATION_2026-12-08.md)。旧表中的性能观测不能作为本轮真机验收结果。

> 对应审查报告：碰撞高度丢失 / crosses 不区分半径与高度 / 撞墙急停 / NPC 步幅与位移不一致 /
> 4060 画质过激 / 动态分辨率不灵敏 / 缺帧时间统计。

## 已修复

| 项 | 做法 | 验证 |
|---|---|---|
| 碰撞复制丢高度 | `CollisionWorld.copyFrom()`；StationWorld / PlatformScene / CJCStationWorld 的复制循环全部带 `y0,y1` | 单测 `cutRect 保留竖直范围`、`竖直范围分层` |
| `crosses()` 无半径/高度 | 增加 `radius`、`feetY`、`bodyH` 参数，墙段用「线段-胶囊」最近距离判定 | 站台边墙实测停在半径 0.3 处 |
| 撞墙急停 | `move and slide`：分轴试探，能走的方向保留 | 斜向撞墙：沿墙位移 5.0m、法向只进 0.2m |
| 行人步幅与位移不一致 | `stride` 改为按实际位移累加（停止时脚也停） | — |
| 4060 画质过激 | high：DPR 1.5→1.25、MSAA 4→0、阴影 2048→1536；DOF 默认关闭（`setPostFX({dof})` 可开） | 无回退，draw call 不变 |
| 动态分辨率不灵敏 | governor 改用 **p95 帧时间**（>33ms 降档、<14ms 且连续 6s 升档），每秒采样一次 | `window.__gzl1Frame` |
| 缺帧统计 | `window.__gzl1Stats`（fps/calls/triangles/geometries/textures/programs）、`__gzl1Frame`（p50/p95/p99/scale） | 实机可读 |

## 未在代码层解决（需要资产或更大重构）

1. **人物模型与动画**：审查建议改用 Blender/Mixamo 骨骼角色 + AnimationMixer + 6 组动画（Idle/Walk/Run/Talk/Phone/Sit）。
   这是资产工作，不能由代码生成；当前程序化角色仍是单骨骼刚性绑定。
2. **建筑立面具象化**：近景完整立面、中景简化、远景 billboard 的分级需要新建模与 LOD 资产。
3. **统一美术方向**：`docs/ART_STYLE.md` 已给出参数区间与 `style.ts` 的夹紧实现，但色调映射/曝光在全项目统一需要逐场景核对（各场景仍各自设置）。
4. **场景系统拆分（engine/systems/characters/world）**：架构级重构，建议在资产替换后一起做。

## 建议的下一步（按收益/风险排序）

1. 用 `__gzl1Stats` 在真机跑一遍，确认 p95 帧时间落在哪一档（决定继续降画质还是换资产）。
2. 角色资产替换（3 类人物 × 6 段动画），同时接 AnimationMixer。
3. 近景建筑立面模块化（复用 `modularKit`）。
