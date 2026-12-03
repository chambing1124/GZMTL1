# Blender Skill 完善六地标（2026-12-02）

## 使用技能
- blender-modeler：完整建筑群 blockout + 实体坡屋顶 + 体量。
- blender-texturing：PBR 基色/粗糙度/金属度材质分层（低模色块阶段）。
- blender-asset-qa：qa_check.py 自动检查 + Blender 3/4 预览。

## 修正
- 屋顶从单面 mesh 改为实体双坡 + 脊，解决法线/破面。
- 所有对象 apply scale、merge by distance、recalc normals。
- 每件 mesh 生成 box-projection UV。
- 亚厘米级 de-coplanar offset，消除叠面 z-fighting。
- CJC/Guangxiao 打开前墙，露出山门与院落。
- 模型导出 GLB；Three.js 按 bbox 缩放、落地、朝向街道。

## QA 结果（profile=game）
- Chenjiaci PASS
- Guangxiao PASS
- Martyrs PASS
- Tianhuan PASS
- Steel PASS
- Dongshan PASS

## 预览
- .dream-loop/blender_*.png

## 验证
- build；features 20/20；flow 10/10。