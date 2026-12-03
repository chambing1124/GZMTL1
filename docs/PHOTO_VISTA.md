# 陈家祠站写实取景（2026-11-30）

## 技能
本机 three.js skills：threejs-fundamentals、threejs-lighting、threejs-materials、threejs-postprocessing。

## 入口
CJC 站外按 V；Esc/按钮关闭。

## 场景
- 独立 WebGLRenderer + 35mm 固定机位，写实取景覆盖层。
- 陈家祠：灰砖墙、石基座、石门框、匾额、绿瓦坡顶、脊饰、檐口瓦当、石狮、红灯笼、侧墙。
- 地铁出口：搪瓷雨棚、不锈钢柱、玻璃栏板、站名、花岗岩台阶。
- 广场、树冠、7 个写实行人/游客（Character），行走更新。
- 暖白侧阳光、冷天光、PCFSoft 阴影、SSAO、轻 Bloom、ACES、薄雾。

## 实际结果
当前只是**程序化几何 + Canvas 贴图**的取景原型，不是照片级：
- 屋面仍像黑色大板，瓦面/瓦当细节在低机位不可见。
- 砖墙纹理尺度偏大，材质发黑。
- 地铁雨棚标识占比大，画面右侧被裁。
- 人物/树木仍偏低模，地面过于平整。
- 与参考图（陈家祠青砖/麻石/灰塑/陶塑瓦脊/现代地铁设施同框）差距明显。

## 测试
build 通过；features 20/20；flow 10/10；regress 37/37（地标版）。
