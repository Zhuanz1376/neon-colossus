import argparse
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_input(node, candidates, value):
    for name in candidates:
        socket = node.inputs.get(name)
        if socket is not None:
            socket.default_value = value
            return


def make_material(name, color, metallic=0.78, roughness=0.34, emit=None, emit_strength=0.0, alpha=1.0):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    node = material.node_tree.nodes["Principled BSDF"]
    set_input(node, ["Base Color"], (*color, 1.0))
    set_input(node, ["Metallic"], metallic)
    set_input(node, ["Roughness"], roughness)
    if emit is not None:
        set_input(node, ["Emission Color", "Emission"], (*emit, 1.0))
        set_input(node, ["Emission Strength"], emit_strength)
    if alpha < 1.0:
        set_input(node, ["Alpha"], alpha)
        material.blend_method = "BLEND"
    return material


def world_offset(parent, local):
    point = Vector(local)
    node = parent
    while node is not None:
        point = point + node.location
        node = node.parent
    return point


def finalize(obj, name, rot, material, parent, smooth=False):
    obj.name = name
    obj.data.name = name
    obj.rotation_euler = rot
    if material is not None:
        obj.data.materials.append(material)
    if parent is not None:
        parent_world = world_offset(parent, (0, 0, 0))
        obj.parent = parent
        obj.matrix_parent_inverse = Matrix.Translation(-parent_world)
    if smooth:
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
    return obj


def add_bevel(obj, width=0.018, segments=2):
    modifier = obj.modifiers.new("bevel", "BEVEL")
    modifier.width = width
    modifier.segments = segments
    modifier.limit_method = "ANGLE"
    modifier.angle_limit = math.radians(55)
    return obj


def box(name, size, location, material, parent=None, bevel=0.02, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=world_offset(parent, location))
    obj = bpy.context.active_object
    obj.scale = size
    finalize(obj, name, rot, material, parent)
    if bevel > 0:
        add_bevel(obj, bevel)
    return obj


def cylinder(name, radius_top, radius_bottom, depth, location, material, parent=None,
             verts=24, rot=(0, 0, 0), smooth=True, bevel=0.012):
    bpy.ops.mesh.primitive_cone_add(
        vertices=verts, radius1=radius_bottom, radius2=radius_top,
        depth=depth, location=world_offset(parent, location))
    obj = bpy.context.active_object
    finalize(obj, name, rot, material, parent, smooth=smooth)
    if bevel > 0:
        add_bevel(obj, bevel)
    return obj


def sphere(name, radius, location, material, parent=None, segments=24, rings=12, smooth=True):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=segments, ring_count=rings, radius=radius, location=world_offset(parent, location))
    obj = bpy.context.active_object
    finalize(obj, name, rot=(0, 0, 0), material=material, parent=parent, smooth=smooth)
    return obj


def torus(name, radius, tube, location, material, parent=None, major=36, minor=10, rot=(0, 0, 0), smooth=True):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=major, minor_segments=minor, major_radius=radius, minor_radius=tube,
        location=world_offset(parent, location))
    obj = bpy.context.active_object
    finalize(obj, name, rot, material, parent, smooth=smooth)
    return obj


def cone(name, radius, depth, location, material, parent=None, verts=16, rot=(0, 0, 0), smooth=True):
    return cylinder(name, 0.0, radius, depth, location, material, parent, verts, rot, smooth, bevel=0)


def joint(name, location=(0, 0, 0), parent=None):
    empty = bpy.data.objects.new(name, None)
    empty.location = location
    if parent is not None:
        empty.parent = parent
    bpy.context.scene.collection.objects.link(empty)
    return empty


def hex_prism(name, radius, depth, location, material, parent=None, rot=(0, 0, 0)):
    return cylinder(name, radius, radius, depth, location, material, parent, verts=6, rot=rot, smooth=False)


CHARACTERS = {
    "azure": {
        "body": (0.604, 0.675, 0.722), "dark": (0.09, 0.14, 0.19), "accent": (0.21, 0.902, 1.0),
        "glow": (0.21, 0.902, 1.0), "bulk": 1.0, "head": "visor",
    },
    "ember": {
        "body": (0.718, 0.643, 0.608), "dark": (0.227, 0.145, 0.133), "accent": (1.0, 0.604, 0.302),
        "glow": (1.0, 0.82, 0.4), "bulk": 0.88, "head": "fins",
    },
    "bastion": {
        "body": (0.498, 0.561, 0.6), "dark": (0.153, 0.2, 0.231), "accent": (1.0, 0.42, 0.208),
        "glow": (1.0, 0.42, 0.208), "bulk": 1.16, "head": "bulwark",
    },
}

WEAPONS = {
    "pulse": {"color": (0.21, 0.902, 1.0), "dark": (0.09, 0.14, 0.19)},
    "blade": {"color": (1.0, 0.82, 0.4), "dark": (0.16, 0.14, 0.09)},
    "hammer": {"color": (1.0, 0.42, 0.208), "dark": (0.13, 0.1, 0.09)},
}

ARENAS = {
    "ufo": {
        "hull": (0.09, 0.153, 0.2), "floor": (0.063, 0.125, 0.169), "panel": (0.078, 0.16, 0.21),
        "accent": (0.21, 0.902, 1.0), "under": (0.14, 0.78, 0.91), "wall": 0.05,
    },
    "reactor": {
        "hull": (0.17, 0.137, 0.133), "floor": (0.165, 0.098, 0.09), "panel": (0.19, 0.12, 0.1),
        "accent": (1.0, 0.42, 0.208), "under": (1.0, 0.23, 0.094), "wall": 0.08,
    },
    "glacier": {
        "hull": (0.137, 0.224, 0.263), "floor": (0.094, 0.192, 0.239), "panel": (0.11, 0.23, 0.28),
        "accent": (0.549, 0.925, 1.0), "under": (0.275, 0.85, 1.0), "wall": 0.06,
    },
}


def build_mech(character_id):
    spec = CHARACTERS[character_id]
    bulk = spec["bulk"]
    body_mat = make_material("body", spec["body"], metallic=0.72, roughness=0.36)
    dark_mat = make_material("dark", spec["dark"], metallic=0.85, roughness=0.3)
    accent_mat = make_material("accent", spec["accent"], metallic=0.5, roughness=0.3)
    glow_mat = make_material("glow_accent", spec["accent"], metallic=0.2, roughness=0.25,
                             emit=spec["glow"], emit_strength=2.6)
    thruster_mat = make_material("glow_thruster", spec["glow"], metallic=0.0, roughness=0.4,
                                 emit=spec["glow"], emit_strength=4.0, alpha=0.7)
    shield_mat = make_material("shield", spec["accent"], metallic=0.0, roughness=0.5,
                               emit=spec["glow"], emit_strength=0.5, alpha=0.16)

    root = joint("mech")

    # pelvis
    box("pelvis", (0.78 * bulk, 0.62, 0.44), (0, 0, 1.32), body_mat, root, bevel=0.05)
    box("pelvis_belt", (0.84 * bulk, 0.68, 0.16), (0, 0, 1.5), dark_mat, root, bevel=0.03)

    torso = joint("torso", (0, 0, 1.62), root)
    box("torso_core", (1.05 * bulk, 0.78, 1.05), (0, 0.02, 0.55), body_mat, torso, bevel=0.07)
    chest = box("torso_chest", (0.86 * bulk, 0.2, 0.62), (0, -0.42, 0.72), dark_mat, torso, bevel=0.04)
    chest.rotation_euler = (0.06, 0, 0)
    box("torso_vent", (0.5, 0.06, 0.12), (0, -0.53, 0.85), glow_mat, torso)
    box("torso_stripe", (0.14, 0.06, 0.4), (0, -0.53, 0.45), glow_mat, torso)
    box("torso_backpack", (0.8 * bulk, 0.34, 0.8), (0, 0.5, 0.58), dark_mat, torso, bevel=0.05)
    box("torso_collar", (0.6, 0.5, 0.18), (0, 0.02, 1.06), dark_mat, torso, bevel=0.04)
    for side in (-1, 1):
        box(f"shoulder_pad_{side}", (0.3, 0.5, 0.5), (side * 0.62 * bulk, 0, 0.86), body_mat, torso, bevel=0.05)
        box(f"spine_{side}", (0.1, 0.3, 0.7), (side * 0.44 * bulk, 0.5, 0.55), accent_mat, torso, bevel=0.02)
    box("waist_ring", (0.9 * bulk, 0.7, 0.12), (0, 0, 0.12), accent_mat, torso, bevel=0.02)

    thruster_l = cone("thrusterL", 0.17, 0.75, (-0.3, 0.62, -0.28), thruster_mat, torso, rot=(math.pi, 0, 0))
    thruster_r = cone("thrusterR", 0.17, 0.75, (0.3, 0.62, -0.28), thruster_mat, torso, rot=(math.pi, 0, 0))
    cylinder("thruster_case_l", 0.21, 0.24, 0.5, (-0.3, 0.58, -0.02), dark_mat, torso, rot=(math.pi / 2, 0, 0))
    cylinder("thruster_case_r", 0.21, 0.24, 0.5, (0.3, 0.58, -0.02), dark_mat, torso, rot=(math.pi / 2, 0, 0))

    head = joint("head", (0, 0, 1.16), torso)
    head_style = spec["head"]
    head_size = 1.15 if head_style == "bulwark" else 1.0
    dome = sphere("head_dome", 0.26 * head_size, (0, 0, 0.18), body_mat, head, segments=20, rings=10)
    dome.scale = (1.0, 1.25, 0.9)
    box("head_visor", (0.4 * head_size, 0.1, 0.12), (0, -0.24 * head_size, 0.16), glow_mat, head, bevel=0.015)
    box("head_crest", (0.08, 0.34, 0.2), (0, 0.14, 0.32), accent_mat, head, bevel=0.015)
    if head_style == "fins":
        for side in (-1, 1):
            fin = box(f"head_fin_{side}", (0.06, 0.3, 0.34), (side * 0.26, 0.05, 0.34), dark_mat, head, bevel=0.02)
            fin.rotation_euler = (0, side * 0.3, 0)
    elif head_style == "bulwark":
        box("head_brow", (0.52, 0.36, 0.14), (0, -0.02, 0.36), dark_mat, head, bevel=0.03)
        box("head_antenna", (0.06, 0.06, 0.3), (0, 0.1, 0.55), accent_mat, head)
    else:
        box("head_antenna", (0.05, 0.05, 0.26), (0.16, 0.08, 0.46), accent_mat, head)

    for side, arm_name, fore_name in ((-1, "leftArm", "leftForearm"), (1, "rightArm", "rightForearm")):
        shoulder = joint(arm_name, (side * 0.72 * bulk, 0, 0.78), torso)
        box(f"upper_arm_{side}", (0.3, 0.34, 0.52), (0, 0, -0.26), body_mat, shoulder, bevel=0.04)
        box(f"shoulder_cap_{side}", (0.42, 0.44, 0.24), (side * 0.08, 0, 0.1), dark_mat, shoulder, bevel=0.05)
        elbow = joint(fore_name, (0, 0, -0.56), shoulder)
        box(f"forearm_{side}", (0.26, 0.3, 0.46), (0, 0, -0.22), body_mat, elbow, bevel=0.04)
        box(f"forearm_stripe_{side}", (0.14, 0.1, 0.3), (0, -0.16, -0.2), glow_mat, elbow)
        if side == -1:
            box("left_fist", (0.24, 0.26, 0.2), (0, 0, -0.5), dark_mat, elbow, bevel=0.03)
        else:
            joint("weaponSocket", (0, 0, -0.5), elbow)

    for side, leg_name in ((-1, "leftLeg"), (1, "rightLeg")):
        hip = joint(leg_name, (side * 0.34 * bulk, 0, 1.24), root)
        box(f"thigh_{side}", (0.34, 0.36, 0.5), (0, 0, -0.28), body_mat, hip, bevel=0.05)
        cylinder(f"knee_{side}", 0.17, 0.17, 0.3, (0, 0, -0.6), dark_mat, hip, rot=(0, math.pi / 2, 0))
        box(f"shin_{side}", (0.3, 0.32, 0.52), (0, 0.02, -0.9), dark_mat, hip, bevel=0.04)
        box(f"shin_stripe_{side}", (0.12, 0.08, 0.36), (0, -0.18, -0.9), glow_mat, hip)
        foot = box(f"foot_{side}", (0.36, 0.62, 0.2), (0, -0.08, -1.24), body_mat, hip, bevel=0.04)
        foot.rotation_euler = (0, 0, 0)
        box(f"toe_{side}", (0.3, 0.2, 0.14), (0, -0.36, -1.22), dark_mat, hip, bevel=0.03)

    hex_prism("shield", 1.45, 2.6, (0, 0, 1.75), shield_mat, root, rot=(0, 0, math.pi / 6))
    return root


def build_weapon(weapon_id):
    spec = WEAPONS[weapon_id]
    frame_mat = make_material("weapon_frame", spec["dark"], metallic=0.85, roughness=0.28)
    body_mat = make_material("weapon_body", (0.5, 0.54, 0.58), metallic=0.7, roughness=0.35)
    glow_mat = make_material("glow_weapon", spec["color"], metallic=0.2, roughness=0.2,
                             emit=spec["color"], emit_strength=3.2)

    root = joint("weapon")
    if weapon_id == "pulse":
        box("fist", (0.3, 0.34, 0.4), (0, 0, -0.16), body_mat, root, bevel=0.05)
        box("fist_top", (0.34, 0.3, 0.14), (0, 0, 0.1), frame_mat, root, bevel=0.03)
        for index in range(3):
            x = -0.09 + index * 0.09
            cylinder(f"knuckle_{index}", 0.055, 0.055, 0.14, (x, -0.16, -0.02), frame_mat, root,
                     verts=12, rot=(math.pi / 2, 0, 0))
        box("vent", (0.2, 0.06, 0.1), (0, -0.18, -0.3), glow_mat, root)
        cylinder("barrel", 0.06, 0.06, 0.4, (0, 0, -0.45), frame_mat, root, verts=14, rot=(math.pi / 2, 0, 0))
        cylinder("barrel_tip", 0.085, 0.085, 0.1, (0, 0, -0.66), glow_mat, root, verts=14, rot=(math.pi / 2, 0, 0))
    elif weapon_id == "blade":
        cylinder("hilt", 0.07, 0.08, 0.34, (0, 0, -0.1), frame_mat, root, verts=14, rot=(math.pi / 2, 0, 0))
        box("guard", (0.3, 0.16, 0.1), (0, 0, -0.28), frame_mat, root, bevel=0.02)
        core = box("blade_core", (0.07, 1.7, 0.05), (0, -1.0, -0.1), glow_mat, root, bevel=0.008)
        core.rotation_euler = (0.05, 0, 0)
        edge = box("blade_edge", (0.035, 1.7, 0.1), (0, -1.0, -0.1), glow_mat, root, bevel=0.005)
        edge.rotation_euler = (0.05, 0, math.pi / 4)
        box("blade_base", (0.14, 0.3, 0.1), (0, -0.36, -0.1), frame_mat, root, bevel=0.02)
    else:
        cylinder("shaft", 0.07, 0.08, 0.6, (0, 0, -0.3), frame_mat, root, verts=14, rot=(math.pi / 2, 0, 0))
        box("head_core", (0.5, 0.44, 0.42), (0, -0.72, -0.1), body_mat, root, bevel=0.06)
        box("head_top", (0.54, 0.5, 0.1), (0, -0.72, 0.16), frame_mat, root, bevel=0.03)
        box("head_band", (0.56, 0.1, 0.46), (0, -0.72, -0.1), glow_mat, root)
        box("head_rear", (0.3, 0.2, 0.3), (0, -0.42, -0.1), frame_mat, root, bevel=0.04)
    return root


def build_arena(theme_id):
    spec = ARENAS[theme_id]
    hull_mat = make_material("hull", spec["hull"], metallic=0.85, roughness=0.32)
    floor_mat = make_material("floor", spec["floor"], metallic=0.62, roughness=0.5)
    panel_mat = make_material("panel", spec["panel"], metallic=0.7, roughness=0.42)
    dark_mat = make_material("dark", (0.03, 0.05, 0.07), metallic=0.8, roughness=0.4)
    accent_mat = make_material("accent", spec["accent"], metallic=0.5, roughness=0.3)
    wall_mat = make_material("glow_wall", spec["accent"], metallic=0.0, roughness=0.4,
                             emit=spec["accent"], emit_strength=1.2, alpha=spec["wall"])
    under_mat = make_material("glow_under", spec["under"], metallic=0.0, roughness=0.4,
                              emit=spec["under"], emit_strength=2.4)

    root = joint("arena")

    hull = cylinder("hull_main", 12.4, 8.4, 1.8, (0, 0, -1.36), hull_mat, root, verts=64)
    cylinder("deck_ring", 12.8, 12.4, 0.5, (0, 0, -0.4), hull_mat, root, verts=64)
    floor_disc = cylinder("floor_main", 12.35, 12.35, 0.12, (0, 0, -0.02), floor_mat, root, verts=64)

    panel_mat_two = make_material("panel_b", spec["panel"], metallic=0.7, roughness=0.55)
    for index in range(12):
        angle = (index / 12) * math.tau + math.tau / 24
        wedge = box(f"floor_panel_{index}", (5.0, 4.6, 0.05), (
            math.sin(angle) * 7.0, math.cos(angle) * 7.0, 0.045), panel_mat if index % 2 == 0 else panel_mat_two, root)
        wedge.rotation_euler = (0, 0, -angle)

    for radius in (4.2, 6.6, 10.6):
        torus(f"floor_groove_{radius}", radius, 0.022, (0, 0, 0.082), dark_mat, root, major=96, rot=(math.pi / 2, 0, 0))
    for index in range(24):
        angle = index / 24 * math.tau
        strip = box(f"deck_strip_{index}", (0.055, 1.15, 0.025), (
            math.sin(angle) * 11.55, math.cos(angle) * 11.55, 0.086), under_mat, root, bevel=0)
        strip.rotation_euler = (0, 0, -angle)
    for index in range(16):
        angle = index / 16 * math.tau
        cylinder(f"deck_bolt_{index}", 0.065, 0.065, 0.035, (
            math.sin(angle) * 12.05, math.cos(angle) * 12.05, 0.09), accent_mat, root, verts=6, bevel=0)

    wall = cylinder("energyWall", 12.85, 12.85, 1.9, (0, 0, 0.95), wall_mat, root, verts=96, smooth=True, bevel=0)
    torus("energyWallTop", 12.85, 0.04, (0, 0, 1.88), wall_mat, root, major=96, rot=(math.pi / 2, 0, 0))

    ring_spin = torus("ringSpin", 8.4, 0.05, (0, 0, 0.08), hull_mat, root, major=96, rot=(math.pi / 2, 0, 0))
    torus("ringOuter", 12.55, 0.12, (0, 0, 0.02), hull_mat, root, major=96, rot=(math.pi / 2, 0, 0))
    torus("ringInner", 2.15, 0.045, (0, 0, 0.08), hull_mat, root, major=48, rot=(math.pi / 2, 0, 0))
    under_ring = torus("underRing", 9.4, 0.18, (0, 0, -2.2), under_mat, root, major=96, rot=(math.pi / 2, 0, 0))

    hex_prism("center_pad", 1.55, 0.08, (0, 0, 0.08), dark_mat, root)
    torus("center_ring", 1.25, 0.045, (0, 0, 0.14), under_mat, root, major=6, rot=(math.pi / 2, 0, 0))

    for index in range(32):
        angle = (index / 32) * math.tau
        mat = under_mat if index % 4 == 0 else hull_mat
        lamp = box(f"lamp_{index}", (0.32, 0.14, 0.18), (
            math.sin(angle) * 12.6, math.cos(angle) * 12.6, 0.12), mat, root)
        lamp.rotation_euler = (0, 0, angle)

    for index in range(8):
        angle = (index / 8) * math.tau + math.tau / 16
        px, py = math.sin(angle) * 12.5, math.cos(angle) * 12.5
        box(f"pylon_base_{index}", (0.7, 0.7, 0.5), (px, py, 0.25), hull_mat, root)
        box(f"pylon_stem_{index}", (0.22, 0.22, 1.5), (px, py, 1.05), hull_mat, root)
        cap = sphere(f"pylon_cap_{index}", 0.2, (px, py, 1.9), under_mat, root, segments=12, rings=6)
        add_bevel(cap, 0.01)

    for player in (1, 2):
        pad_color = (0.21, 0.902, 1.0) if player == 1 else (1.0, 0.42, 0.208)
        pad_glow = make_material(f"glow_pad{player}", pad_color, metallic=0.3, roughness=0.3,
                                 emit=pad_color, emit_strength=1.8)
        pad = joint(f"pad{player}", (0, 5.2 if player == 1 else -5.2, 0.1), root)
        torus(f"pad{player}_ring_a", 1.2, 0.035, (0, 0, 0), pad_glow, pad, major=48, rot=(math.pi / 2, 0, 0))
        torus(f"pad{player}_ring_b", 1.55, 0.035, (0, 0, 0), pad_glow, pad, major=48, rot=(math.pi / 2, 0, 0))
        for marker in range(5):
            side = -1 if marker % 2 == 0 else 1
            box(f"pad{player}_marker_{marker}", (0.12, 0.42, 0.018), (
                side * (0.38 + marker * 0.12), 0, 0.015), pad_glow, pad, bevel=0)

    for index in range(12):
        angle = index / 12 * math.tau
        fin = box(f"underside_fin_{index}", (0.16, 2.2, 1.4), (
            math.sin(angle) * 8.9, math.cos(angle) * 8.9, -1.45), hull_mat, root, bevel=0.02)
        fin.rotation_euler = (0, 0, -angle)

    if theme_id == "reactor":
        for index in range(6):
            angle = index / 6 * math.tau
            px, py = math.sin(angle) * 14.1, math.cos(angle) * 14.1
            cylinder(f"reactor_stack_{index}", 0.34, 0.48, 2.4, (px, py, 0.6), dark_mat, root, verts=12)
            cylinder(f"reactor_stack_glow_{index}", 0.36, 0.36, 0.12, (px, py, 1.86), under_mat, root, verts=12)
    elif theme_id == "glacier":
        for index in range(12):
            angle = index / 12 * math.tau + 0.12
            radius = 14.2 + (index % 3) * 0.5
            crystal = cone(f"ice_beacon_{index}", 0.22 + (index % 2) * 0.1, 1.4 + (index % 4) * 0.25, (
                math.sin(angle) * radius, math.cos(angle) * radius, 0.45), under_mat, root, verts=5)
            crystal.rotation_euler = (0.08 * math.sin(index), 0.08 * math.cos(index), 0)
    else:
        for index in range(4):
            angle = index / 4 * math.tau + math.pi / 4
            px, py = math.sin(angle) * 13.6, math.cos(angle) * 13.6
            cylinder(f"ufo_antenna_{index}", 0.035, 0.055, 2.2, (px, py, 1.1), accent_mat, root, verts=8)
            sphere(f"ufo_antenna_tip_{index}", 0.11, (px, py, 2.24), under_mat, root, segments=10, rings=6)

    cone("underside_glow", 8.2, 0.6, (0, 0, -2.35), make_material(
        "glow_underside", spec["under"], metallic=0.0, roughness=0.5,
        emit=spec["under"], emit_strength=0.7, alpha=0.12), root, verts=48, rot=(0, 0, 0))
    return root


def export_glb(root, out_path):
    bpy.context.view_layer.objects.active = root
    bpy.context.view_layer.update()
    for obj in bpy.data.objects:
        if obj.type != "MESH" or not obj.modifiers:
            continue
        bpy.context.view_layer.objects.active = obj
        try:
            bpy.ops.object.modifier_apply(modifier=obj.modifiers[0].name)
        except RuntimeError:
            pass
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
    )
    triangles = 0
    for obj in bpy.data.objects:
        if obj.type == "MESH" and obj.data.polygons:
            triangles += sum(len(p.vertices) - 2 for p in obj.data.polygons)
    print(f"[exported] {out_path}  tris≈{triangles}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--asset", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--blend-out")
    argv = parser.parse_args(sys_args())

    builders = {
        **{f"mech_{key}": lambda key=key: build_mech(key) for key in CHARACTERS},
        **{f"weapon_{key}": lambda key=key: build_weapon(key) for key in WEAPONS},
        **{f"arena_{key}": lambda key=key: build_arena(key) for key in ARENAS},
    }
    reset_scene()
    root = builders[argv.asset]()
    if argv.blend_out:
        blend_path = bpy.path.abspath(argv.blend_out)
        os.makedirs(os.path.dirname(blend_path), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    export_glb(root, argv.out)


def sys_args():
    if "--" not in sys_argv():
        return []
    return sys_argv()[sys_argv().index("--") + 1:]


def sys_argv():
    import sys
    return sys.argv


main()
