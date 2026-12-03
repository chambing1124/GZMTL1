# XL 单 Scene 最终（2026-12-02）

## 同一 Scene
- PlatformScene 加载时把 ConcourseScene children 合并进来，y=RISE+0.05。
- climb 直接 return，不再 handoff；全程 id=platform。
- 站厅 HUD / Guide 在 x>7.35 切换。

## 黄/白色块
- 合并墙面用 shader 切门洞，不隐藏整墙。
- 隐藏白色 baked_M_Concourse_Ceiling 和 y>9 白板。
- 顶部换纹理铝条吊顶 + 灯带，不再纯黑/纯白。
- 曝光 0.84，站厅灯光压到 45%。

## 卡住
- 删除上扶梯顶边 x=7.4 / opening 附近碰撞段。
- 按住 W 实测 x=6.8 → x=20.88。

## 出口空缺 / 城市
- 站厅补 57×28m 楼板，覆盖出口空隙。
- exit 交互改为 stationworld(XL, street)，离开站厅后进入图五式模块化街区。
- 实测 exit → id=stationworld，街景与图五一致。

## 验证
- build；features 20/20；flow 10/10。