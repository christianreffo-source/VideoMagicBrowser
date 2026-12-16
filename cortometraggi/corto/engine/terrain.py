"""Terreni procedurali: una funzione d'altezza per ambiente, usata sia per la mesh sia per posare oggetti e camere."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Callable

import bpy
import numpy as np
from mathutils import Vector, noise

from . import materials


def _smooth(e0: float, e1: float, x: float) -> float:
    t = min(max((x - e0) / (e1 - e0), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def fbm(x: float, y: float, octaves: int = 5, seed: float = 0.0) -> float:
    v, amp, freq = 0.0, 0.5, 1.0
    for _ in range(octaves):
        v += amp * noise.noise(Vector((x * freq, y * freq, seed)))
        amp *= 0.5
        freq *= 2.03
    return v


def ridged(x: float, y: float, octaves: int = 6, seed: float = 0.0) -> float:
    v, amp, freq, weight = 0.0, 0.5, 1.0, 1.0
    for _ in range(octaves):
        n = 1.0 - abs(noise.noise(Vector((x * freq, y * freq, seed + 11.0))))
        n = n * n * weight
        weight = min(max(n * 1.6, 0.0), 1.0)
        v += amp * n
        amp *= 0.5
        freq *= 2.1
    return v


@dataclass
class Terrain:
    env: str
    raw: Callable[[float, float], float]
    radius: float
    water_level: float | None
    pad: float = 9.0

    def __post_init__(self):
        self.h0 = self.raw(0.0, 0.0)

    def height(self, x: float, y: float) -> float:
        h = self.raw(x, y)
        if self.pad <= 0:
            return h
        r = math.hypot(x, y)
        t = _smooth(self.pad, self.pad * 2.6, r)
        return self.h0 + (h - self.h0) * t

    def surface(self, x: float, y: float) -> float:
        """Altezza della superficie calpestabile/visibile (terreno o acqua)."""
        h = self.height(x, y)
        if self.water_level is not None:
            return max(h, self.water_level)
        return h

    def slope(self, x: float, y: float, eps: float = 1.5) -> float:
        dx = self.height(x + eps, y) - self.height(x - eps, y)
        dy = self.height(x, y + eps) - self.height(x, y - eps)
        return math.hypot(dx, dy) / (2 * eps)


LAKE_CENTER = (0.0, 330.0)


def make_terrain(env: str, seed: int = 0) -> Terrain:
    s = float(seed) * 3.17
    if env == "meadow":
        def raw(x, y):
            return 30 * fbm(x / 420, y / 420, 4, s) + 4 * fbm(x / 70, y / 70, 3, s + 5)
        return Terrain(env, raw, 3500, None)
    if env == "forest":
        def raw(x, y):
            return 22 * fbm(x / 380, y / 380, 4, s) + 3 * fbm(x / 55, y / 55, 3, s + 5)
        return Terrain(env, raw, 3500, None)
    if env == "desert":
        def raw(x, y):
            wx = x + 60 * fbm(x / 500, y / 500, 2, s + 2)
            d = ridged(wx / 330, y / 150, 3, s)
            return 38 * d * d + 10 * fbm(x / 700, y / 700, 3, s + 7)
        return Terrain(env, raw, 4500, None, pad=7.0)
    if env == "mountains":
        def raw(x, y):
            r = math.hypot(x, y)
            m = ridged(x / 900, y / 900, 7, s) * 1100 * _smooth(160, 1500, r)
            return m + 18 * fbm(x / 160, y / 160, 4, s + 3)
        return Terrain(env, raw, 6000, None, pad=12.0)
    if env == "lake":
        def raw(x, y):
            r = math.hypot(x, y)
            base = 3 + 9 * fbm(x / 220, y / 220, 4, s)
            mtn = ridged(x / 800, y / 800, 6, s) * 850 * _smooth(550, 1800, r)
            dl = math.hypot(x - LAKE_CENTER[0], y - LAKE_CENTER[1])
            basin = _smooth(170, 250, dl)
            return -7 + (base + mtn + 7) * basin
        return Terrain(env, raw, 6000, 0.0, pad=9.0)
    if env == "pond":
        def raw(x, y):
            r = math.hypot(x, y) * (1 + 0.18 * fbm(x / 9, y / 9, 3, s + 4))
            meadow = 0.35 + 7 * fbm(x / 160, y / 160, 4, s) * _smooth(25, 90, r) + 0.5 * fbm(x / 25, y / 25, 3, s + 5)
            bottom = -1.25 + 0.25 * fbm(x / 3.5, y / 3.5, 3, s + 8)
            shore = _smooth(12.0, 19.0, r)
            return bottom + (meadow - bottom) * shore
        return Terrain(env, raw, 1600, 0.0, pad=0.0)
    if env == "ocean":
        def raw(x, y):
            r = math.hypot(x, y)
            rr = r * (1 + 0.35 * fbm(x / 25, y / 25, 3, s + 9))
            core = 1.0 / (1.0 + (rr / 26.0) ** 6)  # pianoro con scogliere ripide
            bumps = 6.0 * ridged(x / 11, y / 11, 5, s) * math.exp(-(r / 45.0) ** 2)
            return -7 + 15 * core * (1 + 0.2 * fbm(x / 18, y / 18, 3, s)) + bumps
        return Terrain(env, raw, 260, 0.0, pad=7.0)
    # city
    return Terrain(env, lambda x, y: 0.0, 1500, None, pad=1.0)


def build_mesh(terrain: Terrain, resolution: int, wet: bool, snow: float) -> bpy.types.Object:
    """Griglia con densita' crescente verso il centro, cosi' il soggetto ha dettaglio e l'orizzonte e' lontano."""
    n = resolution
    u = np.linspace(-1.0, 1.0, n)
    a = 0.045 if terrain.radius > 1000 else 0.35
    warp = terrain.radius * (a * u + (1 - a) * u ** 3)
    xs, ys = np.meshgrid(warp, warp)
    hs = np.empty_like(xs)
    for i in range(n):
        for j in range(n):
            hs[i, j] = terrain.height(float(xs[i, j]), float(ys[i, j]))
    verts = np.stack([xs.ravel(), ys.ravel(), hs.ravel()], axis=1)
    idx = np.arange(n * n).reshape(n, n)
    quads = np.stack([idx[:-1, :-1].ravel(), idx[:-1, 1:].ravel(), idx[1:, 1:].ravel(), idx[1:, :-1].ravel()], axis=1)

    me = bpy.data.meshes.new("Terrain")
    me.vertices.add(len(verts))
    me.vertices.foreach_set("co", verts.astype(np.float32).ravel())
    me.loops.add(quads.size)
    me.loops.foreach_set("vertex_index", quads.astype(np.int32).ravel())
    me.polygons.add(len(quads))
    me.polygons.foreach_set("loop_start", (np.arange(len(quads)) * 4).astype(np.int32))
    me.update(calc_edges=True)
    me.validate()
    me.shade_smooth()
    obj = bpy.data.objects.new("Terrain", me)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(materials.ground(terrain.env, wet=wet, snow=snow))
    return obj


def add_grass(terrain_obj: bpy.types.Object, terrain: Terrain, density: float, radius: float, dry: float):
    """Erba vera (curve "hair") vicino al soggetto, dove la camera la vede da vicino."""
    me = terrain_obj.data
    vg = terrain_obj.vertex_groups.new(name="grass")
    co = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    r = np.hypot(co[:, 0], co[:, 1])
    weights = np.clip(1.0 - (r - radius * 0.6) / (radius * 0.4), 0.0, 1.0)
    if terrain.water_level is not None:
        weights *= (co[:, 2] > terrain.water_level + 0.6)
    for i in np.nonzero(weights > 0.01)[0]:
        vg.add([int(i)], float(weights[i]), "REPLACE")
    mod = terrain_obj.modifiers.new("Grass", "PARTICLE_SYSTEM")
    psys = mod.particle_system
    psys.vertex_group_density = "grass"
    ps = psys.settings
    ps.type = "HAIR"
    ps.use_advanced_hair = True
    area = math.pi * radius * radius
    ps.count = int(min(120000, area * density))
    ps.hair_length = 0.35
    ps.child_type = "INTERPOLATED"
    ps.child_percent = 6
    ps.rendered_child_count = 6
    ps.child_radius = 0.12
    ps.roughness_1 = 0.08
    ps.roughness_endpoint = 0.12
    ps.length_random = 0.6
    ps.use_rotations = True
    ps.normal_factor = 1.0
    ps.factor_random = 0.25
    ps.brownian_factor = 0.0
    ps.root_radius = 0.004
    ps.tip_radius = 0.0
    ps.radius_scale = 1.0
    ps.display_step = 3
    ps.render_step = 3
    terrain_obj.data.materials.append(materials.grass_hair(dry=dry))
    ps.material = len(terrain_obj.data.materials)
    ps.hair_step = 4
    return mod
