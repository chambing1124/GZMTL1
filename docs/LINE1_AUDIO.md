# 一号线报站与车载屏幕

参考 [ZZHTool/gz-metro-simulator](https://github.com/ZZHTool/gz-metro-simulator/tree/453d431731e8fac4cd2f27eb11a73748d8dd07ad) 的线路方向、分阶段提示、音频复用和滚动显示思路。上游 [sim.js](https://github.com/ZZHTool/gz-metro-simulator/blob/453d431731e8fac4cd2f27eb11a73748d8dd07ad/sim.js) 使用站点授权请求，公开仓库没有广州一号线录音。录音许可见上游 README。本项目自行实现 Three.js 与 HTMLAudioElement 版本，不调用上游受保护接口，未打包原录音。

## 音源

web/public/audio/line1 下的 18 个 WAV 使用 eSpeak NG 离线生成。每段依次为粤语、普通话、英语，英语采用近似读音。生成脚本是 scripts/make_line1_voice.py，在项目根目录执行，需要 Python 包 espeakng-loader 0.2.4。游戏运行时不加载语音引擎。

用获授权的录音替换同名 PCM WAV 即可。站码为 XL、CJC、XMK、LSLY、DSK、TYXL。每站包含三个文件，例如 XMK-next.wav、XMK-approach.wav、XMK-arrived.wav。音频仅报真实停靠点。开往方向由 LED 显示。若日后需要两个方向不同的换乘说明，应按方向扩展文件名和缓存键。

## 运行逻辑

进入列车时预加载本次停靠站的三段音频。缓存最多保留九个媒体元素，命中后更新使用顺序。播放新段时暂停旧段并重置播放位置。异步播放失败时只允许当前段尝试系统语音，粤语依赖系统粤语声线。浏览器可能要求先点击游戏才能播放声音。

行车时由 RideScene 触发下一站、距站 450 米的即将到达。场景预载成功后在最后 150 米将原编组移入真实站台。StationService 只为乘客所在列车播报停稳消息。开门通行需要车门和屏蔽门同步移动到位。多块 LED 使用同一张画布与一份合并几何，滚动时只修改 UV 偏移。

## 回归

先启动 API 和 Vite。BASE_URL 默认为 http://127.0.0.1:5173/，可用 BROWSER_PATH 指向 Chromium。运行 node web/scripts/line1-smoke.mjs 检查陈家祠至西门口的播放顺序、进站剩余距离、同一列车与屏幕标识。该脚本打开测试用自动播放并缩短途中等待。运行 node web/scripts/indoor-smoke.mjs 检查扶梯与闸机。运行 node web/scripts/street-smoke.mjs 验证地标和店铺导航、地标导览落点及回站，设置 SMOKE_DIR 可保存图片与测量结果。街区回归调用真实交互回调，不模拟全程步行。
