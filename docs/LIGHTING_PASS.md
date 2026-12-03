# 光影/地标/角色优化（2026-11-29 晚）

## 光影
- 重新启用轻量 SSAO（kernelRadius 8，maxDistance 0.16），保留软阴影。
- 太阳高度 52° -> 38°，阴影更长；环境光降低、太阳强度提高。
- 建筑/地标补接触阴影（径向渐变贴地），增强落地感。
- 店铺/楼体开 castShadow，地面 receiveShadow。

## 地标
- 陈家祠加后殿墙/绿瓦/檐下暗窗，遮住背后的旧白墙（仍有上缘露出）。
- 石狮/山花/波浪棚仍是低模。
- 四站地标使用小红书参考（陈家祠/东山口/陵园/天河城）。

## 角色
- chibi 四肢记录到 userData，增加 leg/arm 摆动与身体轻晃。
- 商场/寺院 chibi 同步。

## 商场
- 商场/寺院启用 cityPost（轻 SSAO + 轻 DOF）。

## 测试
build 通过；features 20/20；flow 10/10；regress 37/37（landmark final，改动后未重跑全量）。
