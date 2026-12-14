"""Bake the repeatable train floor and platform bay with Blender Cycles.
Run with blender --background --factory-startup --python scripts/bake_metro_light.py.
"""
from pathlib import Path
import bpy
import numpy as np

OUTPUT = Path(__file__).resolve().parents[1] / "web/public/assets/textures/metro"


def block(name, location, size, value):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.scale = size
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (value, value, value, 1)
    obj.data.materials.append(mat)


def area(x, y, z, length, width, power):
    light = bpy.data.lights.new("Overhead strip", "AREA")
    light.shape = "RECTANGLE"
    light.size = length
    light.size_y = width
    light.energy = power
    obj = bpy.data.objects.new(light.name, light)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = (x, y, z)


def bake(kind, length, width, height, size):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 40
    scene.cycles.max_bounces = 5
    scene.world = bpy.data.worlds.new("Dark interior")
    scene.world.color = (0.015, 0.015, 0.015)

    # Simple diffuse proxies use the original GLB dimensions in metres.
    block("Ceiling", (0, 0, height + 0.04), (length + 1, width, 0.08), 0.62)
    block("Floor below the receiver", (0, 0, -0.04), (length, width, 0.06), 0.35)
    for sign in (-1, 1):
        block("Side walls", (0, sign * (width / 2 + 0.04), height / 2), (length, 0.08, height), 0.50)
        if kind == "train":
            area(0, sign * 0.55, 2.03, 21.8, 0.15, 430)
            doors = [-9.2, -4.6, 0, 4.6, 9.2]
            for left, right in zip(doors, doors[1:]):
                block("Bench and pedestal", ((left + right) / 2, sign * 1.22, 0.23), (right - left - 1.65, 0.4, 0.46), 0.40)
        else:
            # Neighboring bays give matching light on both sides of the atlas seam.
            for x in (-9, 0, 9):
                area(x, sign * 2.05, 3.12, 8.9, 0.12, 480)
            bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.41, depth=height, location=(0, sign * 2.7, height / 2))
            bpy.context.object.name = "Column"

    bpy.ops.mesh.primitive_plane_add(size=1)
    floor = bpy.context.object
    floor.name = "Floor irradiance UV"
    # Blender +Y maps to three.js -Z. These proxies are symmetric along Y.
    floor.scale = (length, width, 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    mat = bpy.data.materials.new("White diffuse bake receiver")
    mat.use_nodes = True
    floor.data.materials.append(mat)
    image = bpy.data.images.new(kind, width=size[0], height=size[1], alpha=False, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = image
    mat.node_tree.nodes.active = tex
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, margin=4)

    pixels = np.empty(size[0] * size[1] * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    rgba = pixels.reshape(-1, 4)
    reference = float(np.percentile(rgba[:, :3], 98))
    if reference <= 0.001:
        raise RuntimeError(f"{kind} bake is empty")
    rgba[:, :3] = np.minimum(0.98, rgba[:, :3] * (0.90 / reference))
    rgba[:, 3] = 1
    image.pixels.foreach_set(pixels)
    image.filepath_raw = str(OUTPUT / f"{kind}_light.png")
    image.file_format = "PNG"
    image.save()
    print(f"{kind}: {size[0]} x {size[1]}, irradiance p98 {reference:.3f}")


OUTPUT.mkdir(parents=True, exist_ok=True)
bake("train", 22.8, 3.0, 2.12, (512, 64))
bake("platform", 9.0, 11.52, 3.2, (192, 256))
