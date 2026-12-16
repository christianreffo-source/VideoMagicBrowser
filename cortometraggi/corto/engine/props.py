"""Oggetti di scena costruiti proceduralmente con bmesh: nessun asset esterno."""

from __future__ import annotations

import math
import random

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise

from . import materials as M


class MeshBuilder:
    """Accumula parti (cilindri, scatole, sfere...) in un'unica mesh con piu' materiali."""

    def __init__(self, name: str):
        self.name = name
        self.bm = bmesh.new()
        self.mats: list[bpy.types.Material] = []

    def _mat_index(self, mat) -> int:
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def _finish(self, verts, mat, smooth: bool):
        idx = self._mat_index(mat)
        faces = {f for v in verts for f in v.link_faces}
        for f in faces:
            f.material_index = idx
            f.smooth = smooth
        return verts

    @staticmethod
    def _matrix(loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
        return Matrix.LocRotScale(Vector(loc), Euler(rot), Vector(scale))

    def cylinder(self, mat, r1, r2, depth, loc=(0, 0, 0), rot=(0, 0, 0), segments=24, smooth=True, scale=(1, 1, 1)):
        res = bmesh.ops.create_cone(self.bm, cap_ends=True, segments=segments, radius1=r1, radius2=r2, depth=depth,
                                    matrix=self._matrix(loc, rot, scale))
        return self._finish(res["verts"], mat, smooth)

    def box(self, mat, size, loc=(0, 0, 0), rot=(0, 0, 0)):
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=self._matrix(loc, rot, size))
        return self._finish(res["verts"], mat, False)

    def sphere(self, mat, radius, loc=(0, 0, 0), scale=(1, 1, 1), subdiv=3, rot=(0, 0, 0)):
        res = bmesh.ops.create_icosphere(self.bm, subdivisions=subdiv, radius=radius, matrix=self._matrix(loc, rot, scale))
        return self._finish(res["verts"], mat, True)

    def displace(self, verts, amount: float, freq: float, seed: float = 0.0, center=None):
        for v in verts:
            n = noise.noise(v.co * freq + Vector((seed, seed * 0.7, seed * 1.3)))
            if center is not None:
                direction = (v.co - Vector(center)).normalized()
            else:
                direction = v.normal if v.normal.length > 0 else Vector((0, 0, 1))
            v.co += direction * n * amount

    def build(self, link: bool = True) -> bpy.types.Object:
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        obj = bpy.data.objects.new(self.name, me)
        if link:
            bpy.context.scene.collection.objects.link(obj)
        return obj


def _point_light(name, loc, color, energy, radius=0.1, parent=None):
    data = bpy.data.lights.new(name, "POINT")
    data.color = color
    data.energy = energy
    data.shadow_soft_size = radius
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    if parent is not None:
        obj.parent = parent
    return obj


# ---------------------------------------------------------------------------------------------
# Singoli oggetti. Ogni funzione restituisce l'oggetto radice con origine alla base.
# ctx: dict con "lights_on" (bool), "snow" (float), "wet" (bool), "fps" (int), "frames" (int)
# ---------------------------------------------------------------------------------------------

def lighthouse(ctx, rng):
    b = MeshBuilder("Lighthouse")
    stripes = M.striped()
    white = M.simple((0.75, 0.74, 0.7), 0.5, name="Paint")
    metal = M.simple((0.03, 0.03, 0.03), 0.35, metal=1.0, name="DarkMetal")
    b.cylinder(M.stone(), 4.2, 3.8, 1.6, loc=(0, 0, 0.8), segments=10, smooth=False)
    b.cylinder(stripes, 3.1, 2.2, 19.0, loc=(0, 0, 1.6 + 9.5), segments=40)
    b.cylinder(white, 3.0, 3.0, 0.35, loc=(0, 0, 20.75), segments=40)
    for i in range(24):  # ringhiera
        a = i / 24 * math.tau
        b.cylinder(metal, 0.04, 0.04, 1.0, loc=(2.85 * math.cos(a), 2.85 * math.sin(a), 21.4), segments=6)
    b.cylinder(metal, 2.9, 2.9, 0.06, loc=(0, 0, 21.9), segments=40)
    b.cylinder(M.glass(), 1.55, 1.55, 2.3, loc=(0, 0, 22.1), segments=16, smooth=False)
    b.cylinder(metal, 1.85, 0.15, 1.6, loc=(0, 0, 24.05), segments=16)
    b.box(white, (0.9, 0.08, 1.9), loc=(0, -2.62, 2.6))  # porta
    lamp_on = ctx["lights_on"]
    b.sphere(M.emissive((1.0, 0.9, 0.7), 60.0 if lamp_on else 0.0, name="LampGlow"), 0.55, loc=(0, 0, 22.1))
    obj = b.build()
    if lamp_on:
        # fascio rotante: spot visibile grazie al volume atmosferico
        pivot = bpy.data.objects.new("BeamPivot", None)
        bpy.context.scene.collection.objects.link(pivot)
        pivot.parent = obj
        pivot.location = (0, 0, 22.1)
        for k in range(2):
            data = bpy.data.lights.new(f"Beam{k}", "SPOT")
            data.energy = 2.5e6
            data.color = (1.0, 0.92, 0.75)
            data.spot_size = math.radians(9)
            data.spot_blend = 0.4
            data.shadow_soft_size = 0.3
            beam = bpy.data.objects.new(f"Beam{k}", data)
            bpy.context.scene.collection.objects.link(beam)
            beam.parent = pivot
            beam.rotation_euler = (math.radians(92), 0, k * math.pi)
        _point_light("LampFill", (0, 0, 0), (1.0, 0.85, 0.6), 1500, 0.5, parent=pivot)
        pivot.rotation_euler = (0, 0, 0)
        pivot.keyframe_insert("rotation_euler", index=2, frame=1)
        pivot.rotation_euler = (0, 0, math.tau * ctx["frames"] / (ctx["fps"] * 8))
        pivot.keyframe_insert("rotation_euler", index=2, frame=ctx["frames"] + 1)
        _linear(pivot)
    return obj


def sailboat(ctx, rng):
    b = MeshBuilder("Sailboat")
    hull = M.simple((0.7, 0.7, 0.68), 0.25, coat=1.0, name="Hull")
    deck = M.wood_planks((0.3, 0.2, 0.11), name="Deck")
    metal = M.simple((0.6, 0.6, 0.62), 0.25, metal=1.0, name="Steel")
    v = b.sphere(hull, 1.0, loc=(0, 0, 0.2), scale=(6.0, 1.7, 1.1), subdiv=4)
    for vert in v:  # taglia la parte superiore: scafo piatto in coperta
        if vert.co.z > 0.55:
            vert.co.z = 0.55
        if vert.co.x > 3.5:  # prua affilata
            vert.co.y *= max(0.15, 1 - (vert.co.x - 3.5) / 2.6)
    b.box(deck, (8.6, 2.6, 0.06), loc=(-0.4, 0, 0.58))
    b.box(deck, (2.4, 1.6, 0.7), loc=(-1.4, 0, 0.95))
    b.cylinder(metal, 0.08, 0.06, 12.5, loc=(0.6, 0, 6.8), segments=10)
    b.cylinder(metal, 0.05, 0.05, 4.6, loc=(-1.7, 0, 1.75), rot=(0, math.pi / 2, 0), segments=8)
    obj = b.build()
    # vela: triangolo suddiviso e leggermente gonfio
    sb = bmesh.new()
    rows = 12
    grid = []
    for i in range(rows + 1):
        t = i / rows
        z = 1.9 + t * 10.8
        width = 4.4 * (1 - t) + 0.05
        row = []
        for j in range(7):
            s = j / 6
            x = 0.55 - s * width
            belly = math.sin(s * math.pi) * 0.45 * (1 - t * 0.6)
            row.append(sb.verts.new((x, belly, z)))
        grid.append(row)
    for i in range(rows):
        for j in range(6):
            sb.faces.new((grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]))
    for f in sb.faces:
        f.smooth = True
    sme = bpy.data.meshes.new("Sail")
    sb.to_mesh(sme)
    sb.free()
    sme.materials.append(M.sailcloth())
    sail = bpy.data.objects.new("Sail", sme)
    bpy.context.scene.collection.objects.link(sail)
    sail.parent = obj
    sail.modifiers.new("Solid", "SOLIDIFY").thickness = 0.01
    # dondolio sulle onde
    obj["bob"] = True
    return obj


def cabin(ctx, rng):
    b = MeshBuilder("Cabin")
    wood = M.wood_planks()
    roof = M.simple((0.07, 0.06, 0.055), 0.7, name="RoofShingles")
    st = M.stone()
    lit = ctx["lights_on"]
    win = M.emissive((1.0, 0.62, 0.3), 12.0, name="WindowWarm") if lit else M.glass((0.2, 0.22, 0.25), 0.05, name="WindowGlass")
    W, D, H = 6.0, 5.0, 3.0
    b.box(st, (W + 0.4, D + 0.4, 0.6), loc=(0, 0, 0.3))
    b.box(wood, (W, D, H), loc=(0, 0, 0.6 + H / 2))
    pitch = math.radians(38)
    half = (D / 2 + 0.5) / math.cos(pitch)
    for sgn in (-1, 1):
        b.box(roof, (W + 0.9, half, 0.18),
              loc=(0, sgn * (D / 4 + 0.25), 0.6 + H + math.tan(pitch) * (D / 4 + 0.25)),
              rot=(-sgn * pitch, 0, 0))
    # timpani
    gb = b.bm
    for sx in (-W / 2, W / 2):
        verts = [gb.verts.new((sx, -D / 2, 0.6 + H)), gb.verts.new((sx, D / 2, 0.6 + H)),
                 gb.verts.new((sx, 0, 0.6 + H + math.tan(pitch) * D / 2))]
        f = gb.faces.new(verts)
        f.material_index = b._mat_index(wood)
    b.box(st, (0.7, 0.7, 2.4), loc=(-1.6, 1.2, 0.6 + H + 1.4))
    for x in (-1.6, 1.6):
        b.box(win, (1.0, 0.08, 1.0), loc=(x, -D / 2 - 0.02, 2.2))
    b.box(win, (0.08, 1.0, 1.0), loc=(W / 2 + 0.02, 0.8, 2.2))
    b.box(M.wood_planks((0.12, 0.07, 0.04), name="Door"), (1.0, 0.08, 2.0), loc=(0, -D / 2 - 0.03, 1.6))
    obj = b.build()
    if lit:
        _point_light("CabinInterior", (0, 0, 2.2), (1.0, 0.6, 0.3), 400, 1.0, parent=obj)
        _point_light("CabinPorch", (0, -D / 2 - 1.0, 2.8), (1.0, 0.65, 0.35), 120, 0.2, parent=obj)
    return obj


def monolith(ctx, rng):
    b = MeshBuilder("Monolith")
    b.box(M.simple((0.005, 0.005, 0.006), 0.08, coat=1.0, name="Obsidian"), (1.0, 4.0, 9.0), loc=(0, 0, 4.5))
    return b.build()


def rock(ctx, rng, size=None):
    b = MeshBuilder("Rock")
    size = size or rng.uniform(0.6, 2.8)
    v = b.sphere(M.rock(wet=ctx["wet"], snow=ctx["snow"]), 1.0, loc=(0, 0, 0),
                 scale=(rng.uniform(0.8, 1.4), rng.uniform(0.7, 1.2), rng.uniform(0.45, 0.8)), subdiv=4)
    seed = rng.uniform(0, 100)
    b.displace(v, 0.35, 1.1, seed, center=(0, 0, 0))
    b.displace(v, 0.08, 4.0, seed + 3, center=(0, 0, 0))
    obj = b.build()
    obj.scale = (size, size, size)
    return obj


def tree(ctx, rng):
    b = MeshBuilder("Tree")
    leaves = M.foliage((0.06, 0.13, 0.025), snow=ctx["snow"])
    brk = M.bark()
    h = rng.uniform(5.5, 7.5)
    b.cylinder(brk, 0.38, 0.22, h, loc=(0, 0, h / 2), segments=12)
    for k in range(3):
        a = rng.uniform(0, math.tau)
        tilt = rng.uniform(0.5, 0.9)
        L = rng.uniform(2.0, 3.2)
        base = Vector((0, 0, h * rng.uniform(0.55, 0.85)))
        dirv = Vector((math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt)))
        mid = base + dirv * L / 2
        rot = dirv.to_track_quat("Z", "Y").to_euler()
        b.cylinder(brk, 0.14, 0.07, L, loc=mid, rot=rot, segments=8)
    seed = rng.uniform(0, 100)
    for k in range(7):
        a = rng.uniform(0, math.tau)
        r = rng.uniform(0.6, 2.4)
        c = (math.cos(a) * r, math.sin(a) * r, h + rng.uniform(-0.8, 2.6))
        rad = rng.uniform(1.6, 2.6)
        v = b.sphere(leaves, rad, loc=c, scale=(1, 1, 0.8), subdiv=3)
        b.displace(v, rad * 0.35, 0.9, seed + k, center=c)
    return b.build()


def pine(ctx, rng):
    b = MeshBuilder("Pine")
    needles = M.foliage((0.02, 0.06, 0.025), variation=0.25, name="Needles", snow=ctx["snow"])
    brk = M.bark((0.07, 0.045, 0.03))
    h = rng.uniform(11, 17)
    b.cylinder(brk, 0.3, 0.05, h, loc=(0, 0, h / 2), segments=10)
    tiers = 7
    seed = rng.uniform(0, 100)
    for i in range(tiers):
        t = i / tiers
        z = h * (0.22 + 0.74 * t)
        rad = (1 - t) * h * 0.24 + 0.4
        depth = h * 0.24
        v = b.cylinder(needles, rad, 0.05, depth, loc=(0, 0, z + depth / 2 - depth * 0.15), segments=14)
        b.displace(v, rad * 0.25, 1.4, seed + i)
    return b.build()


def streetlamp(ctx, rng):
    b = MeshBuilder("StreetLamp")
    metal = M.simple((0.03, 0.035, 0.035), 0.4, metal=0.9, name="LampMetal")
    b.cylinder(metal, 0.12, 0.08, 6.0, loc=(0, 0, 3.0), segments=12)
    b.cylinder(metal, 0.05, 0.05, 1.4, loc=(0.6, 0, 5.95), rot=(0, math.pi / 2, 0), segments=8)
    b.box(metal, (0.7, 0.35, 0.18), loc=(1.25, 0, 5.85))
    on = ctx["lights_on"]
    b.box(M.emissive((1.0, 0.78, 0.5), 40.0 if on else 0.2, name="LampBulb"), (0.5, 0.25, 0.04), loc=(1.25, 0, 5.75))
    obj = b.build()
    if on:
        data = bpy.data.lights.new("StreetSpot", "SPOT")
        data.energy = 2500
        data.color = (1.0, 0.75, 0.45)
        data.spot_size = math.radians(110)
        data.spot_blend = 0.6
        data.shadow_soft_size = 0.25
        sp = bpy.data.objects.new("StreetSpot", data)
        bpy.context.scene.collection.objects.link(sp)
        sp.parent = obj
        sp.location = (1.25, 0, 5.7)
    return obj


def car(ctx, rng):
    b = MeshBuilder("Car")
    paint = M.car_paint(rng.choice([(0.35, 0.02, 0.02), (0.02, 0.05, 0.12), (0.5, 0.5, 0.52), (0.01, 0.01, 0.01)]))
    tyre = M.simple((0.015, 0.015, 0.015), 0.8, name="Tyre")
    rim = M.simple((0.6, 0.6, 0.62), 0.2, metal=1.0, name="Rim")
    glass = M.glass((0.15, 0.17, 0.2), 0.02, name="CarGlass")
    b.box(paint, (4.5, 1.84, 0.56), loc=(0, 0, 0.66))
    b.box(paint, (1.2, 1.8, 0.12), loc=(1.6, 0, 0.98), rot=(0, 0.06, 0))  # cofano inclinato
    # abitacolo a tronco di piramide: parabrezza e lunotto inclinati
    b.cylinder(glass, 1.0, 0.68, 0.5, loc=(-0.35, 0, 1.19), rot=(0, 0, math.pi / 4), segments=4,
               smooth=False, scale=(1.55, 0.86, 1.0))
    b.box(paint, (1.45, 1.2, 0.05), loc=(-0.35, 0, 1.45))
    for x in (1.35, -1.35):
        for y in (0.82, -0.82):
            b.cylinder(tyre, 0.36, 0.36, 0.26, loc=(x, y, 0.36), rot=(math.pi / 2, 0, 0), segments=24)
            b.cylinder(rim, 0.22, 0.22, 0.27, loc=(x, y, 0.36), rot=(math.pi / 2, 0, 0), segments=16)
    on = ctx["lights_on"]
    head = M.emissive((1.0, 0.95, 0.85), 30.0 if on else 0.5, name="Headlight")
    tail = M.emissive((1.0, 0.02, 0.01), 12.0 if on else 0.3, name="Taillight")
    for y in (0.65, -0.65):
        b.box(head, (0.05, 0.35, 0.14), loc=(2.21, y, 0.8))
        b.box(tail, (0.05, 0.35, 0.1), loc=(-2.21, y, 0.85))
    obj = b.build()
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.09
    bev.segments = 4
    bev.limit_method = "ANGLE"
    if on:
        for y in (0.65, -0.65):
            data = bpy.data.lights.new("Headbeam", "SPOT")
            data.energy = 1800
            data.spot_size = math.radians(45)
            data.spot_blend = 0.5
            data.shadow_soft_size = 0.05
            sp = bpy.data.objects.new("Headbeam", data)
            bpy.context.scene.collection.objects.link(sp)
            sp.parent = obj
            sp.location = (2.3, y, 0.8)
            sp.rotation_euler = (0, math.radians(95), 0)
    return obj


def tower(ctx, rng):
    b = MeshBuilder("Tower")
    st = M.stone((0.38, 0.35, 0.3))
    b.cylinder(st, 4.6, 3.9, 26, loc=(0, 0, 13), segments=32)
    b.cylinder(st, 4.4, 4.4, 1.2, loc=(0, 0, 26.6), segments=32)
    for i in range(10):
        a = i / 10 * math.tau
        b.box(st, (1.1, 0.9, 1.4), loc=(4.0 * math.cos(a), 4.0 * math.sin(a), 27.9), rot=(0, 0, a))
    dark = M.simple((0.01, 0.01, 0.01), 0.9, name="Opening")
    for z in (8, 15, 21):
        b.box(dark, (0.25, 0.7, 1.6), loc=(-4.25 + z * 0.012, 0, z), rot=(0, 0, 0))
    lit = ctx["lights_on"]
    if lit:
        b.box(M.emissive((1.0, 0.6, 0.3), 15.0, name="TowerWindow"), (0.2, 0.6, 1.4), loc=(-4.15, 0, 21))
    return b.build()


def ruins(ctx, rng):
    b = MeshBuilder("Ruins")
    st = M.stone((0.55, 0.5, 0.42), name="Marble")
    b.box(st, (16, 9, 0.6), loc=(0, 0, 0.3))
    b.box(st, (15, 8, 0.5), loc=(0, 0, 0.85))
    seed = rng.uniform(0, 50)
    for i in range(6):
        for y in (-3.2, 3.2):
            x = -6.5 + i * 2.6
            hgt = 7.5 if rng.random() > 0.35 else rng.uniform(1.5, 5.5)
            v = b.cylinder(st, 0.55, 0.48, hgt, loc=(x, y, 1.1 + hgt / 2), segments=20)
            if hgt < 7:
                b.displace([vv for vv in v if vv.co.z > 1.1 + hgt - 0.3], 0.35, 2.0, seed + i)
            else:
                b.box(st, (1.4, 1.4, 0.4), loc=(x, y, 1.1 + hgt + 0.2))
    b.box(st, (8.5, 1.3, 0.8), loc=(-2.5, 3.2, 9.05))
    b.cylinder(st, 0.5, 0.5, 6.0, loc=(4, -6.5, 0.5), rot=(0, math.pi / 2, 0.4), segments=20)
    return b.build()


def figure(ctx, rng):
    b = MeshBuilder("Figure")
    cl = M.cloth((0.05, 0.045, 0.04))
    skin = M.simple((0.4, 0.27, 0.2), 0.5, name="Skin")
    v = b.cylinder(cl, 0.36, 0.17, 1.42, loc=(0, 0, 0.71), segments=24)
    b.displace(v, 0.025, 5.0, rng.uniform(0, 10))
    b.sphere(skin, 0.11, loc=(0, -0.02, 1.58), scale=(0.9, 1.0, 1.15))
    b.sphere(cl, 0.15, loc=(0, 0.02, 1.62), scale=(1.0, 1.05, 1.15))
    b.cylinder(cl, 0.075, 0.055, 0.62, loc=(0.24, 0, 1.08), rot=(0, 0.25, 0), segments=10)
    b.cylinder(cl, 0.075, 0.055, 0.62, loc=(-0.24, 0, 1.08), rot=(0, -0.25, 0), segments=10)
    obj = b.build()
    obj["sway"] = True
    return obj


def bonfire(ctx, rng):
    b = MeshBuilder("Bonfire")
    brk = M.bark((0.05, 0.035, 0.025))
    for i in range(6):
        a = i / 6 * math.tau
        b.cylinder(brk, 0.09, 0.07, 1.4, loc=(0.3 * math.cos(a), 0.3 * math.sin(a), 0.35),
                   rot=(math.cos(a + 1.57) * 0.9, math.sin(a + 1.57) * 0.9, 0), segments=8)
    for i in range(10):
        a = rng.uniform(0, math.tau)
        b.sphere(M.rock(), 0.18, loc=(0.85 * math.cos(a), 0.85 * math.sin(a), 0.08), scale=(1, 1, 0.6), subdiv=2)
    flame_mat = M.fire()
    for k in range(4):
        b.sphere(flame_mat, 0.35, loc=(rng.uniform(-0.1, 0.1), rng.uniform(-0.1, 0.1), 0.65 + k * 0.05),
                 scale=(0.8 - k * 0.12, 0.8 - k * 0.12, 1.8 + k * 0.3), subdiv=3)
    obj = b.build()
    light = _point_light("FireLight", (0, 0, 0.9), (1.0, 0.45, 0.12), 900, 0.4, parent=obj)
    light.data.keyframe_insert("energy", frame=1)
    fc = _fcurve(light.data, "energy")
    if fc is not None:
        mod = fc.modifiers.new("NOISE")
        mod.scale = 3.0
        mod.strength = 700
    return obj


def duck(ctx, rng):
    """Germano reale maschio, lungo circa 55 cm, rivolto verso +X, linea di galleggiamento a z=0."""
    b = MeshBuilder("Duck")
    body_m = M.feathers((0.2, 0.2, 0.19), 0.2, name="DuckBody")
    chest_m = M.feathers((0.12, 0.045, 0.02), 0.25, name="DuckChest")
    head_m = M.feathers((0.01, 0.09, 0.03), 0.3, iridescent=True, name="DuckHead")
    wing_m = M.feathers((0.12, 0.1, 0.075), 0.3, name="DuckWing")
    tail_m = M.feathers((0.03, 0.03, 0.03), 0.2, name="DuckTail")
    ring_m = M.feathers((0.85, 0.85, 0.82), 0.05, name="DuckRing")
    beak_m = M.simple((0.75, 0.6, 0.08), 0.35, coat=0.6, name="Beak")
    eye_m = M.simple((0.003, 0.002, 0.002), 0.05, coat=1.0, name="Eye")
    v = b.sphere(body_m, 1.0, loc=(-0.02, 0, 0.035), scale=(0.27, 0.13, 0.1), subdiv=4)
    for vert in v:  # coda leggermente rialzata, ventre piatto sotto l'acqua
        if vert.co.x < -0.12:
            vert.co.z += (-0.12 - vert.co.x) * 0.45
        if vert.co.z < -0.03:
            vert.co.z = -0.03 + (vert.co.z + 0.03) * 0.4
    b.sphere(chest_m, 1.0, loc=(0.15, 0, 0.065), scale=(0.12, 0.115, 0.1), subdiv=4)
    for sgn in (-1, 1):
        b.sphere(wing_m, 1.0, loc=(-0.05, sgn * 0.085, 0.085), scale=(0.17, 0.05, 0.065), subdiv=3, rot=(sgn * 0.25, -0.12, 0))
    b.cylinder(tail_m, 0.04, 0.005, 0.12, loc=(-0.31, 0, 0.11), rot=(0, -math.radians(70), 0), segments=12, scale=(1, 1.4, 1))
    b.cylinder(chest_m, 0.05, 0.04, 0.16, loc=(0.205, 0, 0.17), rot=(0, math.radians(12), 0), segments=16)
    b.cylinder(ring_m, 0.045, 0.045, 0.012, loc=(0.205, 0, 0.165), rot=(0, math.radians(12), 0), segments=20)
    b.cylinder(head_m, 0.042, 0.048, 0.08, loc=(0.22, 0, 0.225), rot=(0, math.radians(12), 0), segments=16)
    b.sphere(head_m, 0.058, loc=(0.235, 0, 0.285), scale=(1.25, 0.82, 0.92), subdiv=3)
    bk = b.cylinder(beak_m, 0.024, 0.014, 0.075, loc=(0.32, 0, 0.272), rot=(0, math.radians(97), 0), segments=14, scale=(0.55, 1.0, 1.0))
    for vert in bk:
        vert.co.z -= max(0.0, vert.co.x - 0.33) * 0.25
    for sgn in (-1, 1):
        b.sphere(eye_m, 0.008, loc=(0.262, sgn * 0.043, 0.297), subdiv=2)
    obj = b.build()
    obj["bob_small"] = True
    return obj


def _fish_mesh(rng):
    b = MeshBuilder("Fish")
    m = M.fish_scales(rng.choice([(0.9, 0.25, 0.02), (0.85, 0.4, 0.05), (0.8, 0.12, 0.02)]))
    L = rng.uniform(0.16, 0.3)
    v = b.sphere(m, 1.0, scale=(L / 2, L * 0.11, L * 0.2), subdiv=3)
    for vert in v:  # corpo affusolato verso la coda
        if vert.co.x < 0:
            k = 1 + vert.co.x / (L / 2) * 0.6
            vert.co.y *= k
            vert.co.z *= k
    tail = b.bm
    t0 = -L / 2
    verts = [tail.verts.new((t0 + 0.01, 0, 0)), tail.verts.new((t0 - L * 0.28, 0, L * 0.16)), tail.verts.new((t0 - L * 0.22, 0, 0)),
             tail.verts.new((t0 - L * 0.28, 0, -L * 0.14))]
    f = tail.faces.new(verts)
    f.material_index = b._mat_index(m)
    obj = b.build()
    obj.modifiers.new("Solid", "SOLIDIFY").thickness = 0.003
    return obj


def fish_school(ctx, rng, terr, count, cx, cy, spread, avoid=None):
    """Pesci che nuotano in cerchi sotto la superficie, ognuno con il suo raggio e la sua velocita'."""
    frames = ctx["frames"]
    fps = ctx["fps"]
    placed = 0
    tries = 0
    while placed < count and tries < count * 40:
        tries += 1
        r = spread * math.sqrt(rng.random())
        a = rng.uniform(0, math.tau)
        x, y = cx + r * math.cos(a), cy + r * math.sin(a)
        h = terr.height(x, y)
        if terr.water_level is None or h > terr.water_level - 0.55:
            continue
        z = max(h + 0.18, -rng.uniform(0.25, 0.55))
        pivot = bpy.data.objects.new("FishPivot", None)
        bpy.context.scene.collection.objects.link(pivot)
        pivot.location = (x, y, z)
        fish = _fish_mesh(rng)
        radius = rng.uniform(0.5, 1.8)
        fish.parent = pivot
        fish.location = (radius, 0, 0)
        direction = rng.choice((-1, 1))
        fish.rotation_euler = (0, 0, direction * math.pi / 2)
        speed = rng.uniform(0.15, 0.45) / radius  # rad/s
        a0 = rng.uniform(0, math.tau)
        pivot.rotation_euler = (0, 0, a0)
        pivot.keyframe_insert("rotation_euler", index=2, frame=1)
        pivot.rotation_euler = (0, 0, a0 + direction * speed * frames / fps)
        pivot.keyframe_insert("rotation_euler", index=2, frame=frames + 1)
        _linear(pivot)
        add_noise_motion(fish, "rotation_euler", 2, 0.12, 6)  # colpi di coda
        add_noise_motion(fish, "location", 2, 0.05, 30)
        placed += 1


def reed(ctx, rng):
    b = MeshBuilder("Reeds")
    blade = M.foliage((0.12, 0.17, 0.05), variation=0.3, name="ReedBlade")
    head = M.simple((0.12, 0.06, 0.025), 0.8, name="Cattail")
    for i in range(rng.randint(10, 18)):
        a = rng.uniform(0, math.tau)
        r = rng.uniform(0, 0.35)
        h = rng.uniform(0.9, 1.9)
        lean = rng.uniform(0.0, 0.18)
        x, y = r * math.cos(a), r * math.sin(a)
        rot = (math.cos(a) * lean, math.sin(a) * lean, 0)
        b.cylinder(blade, 0.008, 0.0015, h, loc=(x, y, h / 2), rot=(rot[1], -rot[0], 0), segments=5)
        if rng.random() < 0.3:
            top = (x + math.sin(lean) * h * math.cos(a) * 0.5, y + math.sin(lean) * h * math.sin(a) * 0.5, h * 0.85)
            b.cylinder(head, 0.016, 0.016, 0.16, loc=top, rot=(rot[1], -rot[0], 0), segments=10)
    obj = b.build()
    obj["sway"] = True
    return obj


def lilypad_obj(ctx, rng):
    b = MeshBuilder("LilyPad")
    r = rng.uniform(0.12, 0.26)
    res = bmesh.ops.create_circle(b.bm, cap_ends=True, segments=28, radius=r)
    notch = rng.uniform(0, math.tau)
    for v in res["verts"]:
        ang = math.atan2(v.co.y, v.co.x)
        d = abs((ang - notch + math.pi) % math.tau - math.pi)
        if d < 0.25 and v.co.length > 0.01:
            v.co *= 0.25
    b._finish(res["verts"], M.lilypad(), True)
    if rng.random() < 0.18:  # qualche fiore
        petal = M.simple((0.9, 0.75, 0.8), 0.5, name="LilyPetal")
        for k in range(8):
            a = k / 8 * math.tau
            b.sphere(petal, 0.03, loc=(0.03 * math.cos(a), 0.03 * math.sin(a), 0.025), scale=(1.6, 0.6, 0.5), rot=(0, -0.6, a), subdiv=2)
        b.sphere(M.simple((0.9, 0.7, 0.1), 0.6, name="LilyCenter"), 0.015, loc=(0, 0, 0.035), subdiv=2)
    obj = b.build()
    obj.modifiers.new("Solid", "SOLIDIFY").thickness = 0.004
    return obj


def fireflies(ctx, rng, terr, count, cx, cy, spread):
    """Insetti luminosi: volo erratico (rumore sulle tre coordinate) e luce che pulsa."""
    mat = M.glow_bug()
    me_b = MeshBuilder("Firefly")
    me_b.sphere(mat, 0.006, subdiv=2)
    proto = me_b.build(link=False)
    for i in range(count):
        r = spread * math.sqrt(rng.random())
        a = rng.uniform(0, math.tau)
        x, y = cx + r * math.cos(a), cy + r * math.sin(a)
        z = terr.surface(x, y) + rng.uniform(0.15, 1.6)
        o = proto.copy()
        bpy.context.scene.collection.objects.link(o)
        o.location = (x, y, z)
        for axis, amp in ((0, 0.5), (1, 0.5), (2, 0.25)):
            add_noise_motion(o, "location", axis, amp, rng.uniform(40, 90))
        o.color = (0.5, 1, 1, 1)
        o.keyframe_insert("color", index=0, frame=1)
        fc = _fcurve(o, "color", 0)
        if fc is not None:
            mod = fc.modifiers.new("NOISE")
            mod.strength = 1.6
            mod.scale = rng.uniform(8, 20)
            mod.phase = rng.uniform(0, 500)


BUILDERS = {
    "lighthouse": lighthouse, "sailboat": sailboat, "cabin": cabin, "monolith": monolith, "rock": rock,
    "tree": tree, "pine": pine, "streetlamp": streetlamp, "car": car, "tower": tower, "ruins": ruins,
    "figure": figure, "bonfire": bonfire, "duck": duck, "reed": reed, "lilypad": lilypad_obj,
}


def _fcurve(id_data, path, index=0):
    """FCurve compatibile con le animazioni "layered" di Blender 4.4+ e con quelle classiche."""
    ad = id_data.animation_data
    if ad is None or ad.action is None:
        return None
    action = ad.action
    fcurves = getattr(action, "fcurves", None)
    if fcurves is not None and len(fcurves) > 0:
        return fcurves.find(path, index=index)
    try:
        slot = ad.action_slot
        for layer in action.layers:
            for strip in layer.strips:
                bag = strip.channelbag(slot)
                if bag is not None:
                    fc = bag.fcurves.find(path, index=index)
                    if fc is not None:
                        return fc
    except AttributeError:
        pass
    return None


def all_fcurves(id_data):
    ad = id_data.animation_data
    if ad is None or ad.action is None:
        return []
    action = ad.action
    fcurves = getattr(action, "fcurves", None)
    if fcurves is not None and len(fcurves) > 0:
        return list(fcurves)
    out = []
    try:
        slot = ad.action_slot
        for layer in action.layers:
            for strip in layer.strips:
                bag = strip.channelbag(slot)
                if bag is not None:
                    out.extend(bag.fcurves)
    except AttributeError:
        pass
    return out


def _linear(obj):
    for fc in all_fcurves(obj):
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"


def add_noise_motion(obj, path, index, strength, scale):
    obj.keyframe_insert(path, index=index, frame=1)
    fc = _fcurve(obj, path, index)
    if fc is not None:
        mod = fc.modifiers.new("NOISE")
        mod.strength = strength
        mod.scale = scale
        mod.phase = random.uniform(0, 100)


def instance_copies(proto: bpy.types.Object, count: int):
    """Copie che condividono la stessa mesh (istanze: memoria e tempo di rendering contenuti)."""
    copies = []
    for _ in range(count):
        o = proto.copy()
        bpy.context.scene.collection.objects.link(o)
        copies.append(o)
    return copies
