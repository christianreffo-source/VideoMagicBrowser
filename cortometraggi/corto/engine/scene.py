"""Assembla la scena completa a partire dalla sceneggiatura e configura il path tracer Cycles."""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field

import bpy
from mathutils import Vector

from ..director import FLOATING, subject_height
from ..schema import Film, Prop
from . import atmosphere, camera, materials, props, terrain as T

QUALITY = {
    #           larghezza  campioni  griglia terreno  risoluzione oceano  raggio erba  densita' erba
    "bozza":    dict(width=854, samples=16, grid=280, ocean=10, grass_r=18, grass_d=14),
    "standard": dict(width=1280, samples=64, grid=420, ocean=11, grass_r=26, grass_d=24),
    "alta":     dict(width=1920, samples=160, grid=600, ocean=12, grass_r=34, grass_d=34),
}
ASPECTS = {"2.39": 2.39, "16:9": 16 / 9, "9:16": 9 / 16, "4:5": 4 / 5, "1:1": 1.0}

LOOK_BY_MOOD = {
    "serene": "AgX - Medium High Contrast", "melancholic": "AgX - Base Contrast", "tense": "AgX - High Contrast",
    "epic": "AgX - High Contrast", "mysterious": "AgX - High Contrast", "hopeful": "AgX - Punchy",
}


@dataclass
class SceneInfo:
    film: Film
    fps: int
    total_frames: int
    shot_ranges: list[tuple[int, int]] = field(default_factory=list)
    terrain: T.Terrain | None = None


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials.reset_cache()


def _place(obj, x, y, z, rot_deg=0.0, scale=1.0):
    obj.location = (x, y, z)
    obj.rotation_euler = (0, 0, math.radians(rot_deg))
    obj.scale = (scale, scale, scale)


def _segment_distance(p: Vector, a: Vector, b: Vector) -> float:
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-6)))
    return (a + ab * t - p).length


def _on_land(terr: T.Terrain, x: float, y: float) -> tuple[float, float]:
    """Riporta verso il centro un oggetto finito in acqua."""
    if terr.water_level is None:
        return x, y
    for _ in range(40):
        if terr.height(x, y) > terr.water_level + 0.4:
            return x, y
        x *= 0.85
        y *= 0.85
    return 0.0, 0.0


def _build_city(ctx, rng: random.Random):
    lit = ctx["lights_on"]
    walk = materials.simple((0.12, 0.115, 0.11), 0.7, name="Sidewalk")
    side = props.MeshBuilder("Sidewalks")
    for sx in (-1, 1):
        side.box(walk, (4.0, 1600.0, 0.18), loc=(sx * 9.0, 0, 0.09))
    side.build()
    facades = [materials.facade(lit, seed=float(i), name=f"Facade{i}") for i in range(3)]
    for row, (x0, x1) in enumerate(((11.0, 11.0), (55.0, 140.0), (160.0, 420.0))):
        for sx in (-1, 1):
            y = -700.0
            while y < 700.0:
                w = rng.uniform(14, 30) if row == 0 else rng.uniform(20, 45)
                d = rng.uniform(16, 26)
                h = rng.uniform(14, 48) if row == 0 else rng.uniform(25, 140 if row == 2 else 90)
                x = sx * (rng.uniform(x0, x1) + d / 2)
                b = props.MeshBuilder("Building")
                b.box(rng.choice(facades), (d, w, h), loc=(0, 0, h / 2))
                if rng.random() < 0.4:
                    b.box(materials.simple((0.08, 0.08, 0.08), 0.6, name="Roof"), (d * 0.4, w * 0.3, 3), loc=(0, 0, h + 1.5))
                obj = b.build()
                obj.location = (x, y + w / 2, 0)
                y += w + (rng.uniform(0.0, 2.0) if row == 0 else rng.uniform(4, 25))
                if row == 0 and rng.random() < 0.12:
                    y += 14  # incrocio


def _water(film: Film, info: SceneInfo, q: dict):
    env = film.world.environment
    if env == "ocean":
        grid = props.MeshBuilder("OceanBase")
        grid.box(materials.water("sea"), (1, 1, 0.01))
        ocean = grid.build()
        mod = ocean.modifiers.new("Ocean", "OCEAN")
        mod.geometry_mode = "GENERATE"
        mod.resolution = q["ocean"]
        tile = 230
        mod.spatial_size = tile
        mod.repeat_x = mod.repeat_y = 8
        w = film.world.wind
        mod.wave_scale = 0.35 + 2.4 * w * w
        mod.wind_velocity = 6 + 22 * w
        mod.choppiness = 0.9 + 0.7 * w
        mod.wave_alignment = 0.3
        mod.use_foam = True
        mod.foam_layer_name = "foam"
        mod.foam_coverage = 0.05 + 0.3 * w * w
        mod.use_normals = True
        mod.time = 1.0
        mod.keyframe_insert("time", frame=1)
        mod.time = 1.0 + info.total_frames / info.fps
        mod.keyframe_insert("time", frame=info.total_frames + 1)
        for fc in props.all_fcurves(ocean):
            for kp in fc.keyframe_points:
                kp.interpolation = "LINEAR"
            fc.extrapolation = "LINEAR"
        span = tile * 8
        ocean.location = (-span / 2 + tile / 2, -span / 2 + tile / 2, 0.0)
        far = props.MeshBuilder("OceanFar")
        far.box(materials.water("sea"), (60000, 60000, 0.01))
        far_obj = far.build()
        far_obj.location = (0, 0, -0.6)
    elif env == "pond":
        pond = props.MeshBuilder("Pond")
        pond.box(materials.water("pond"), (80, 80, 0.01))
        pond.build().location = (0, 0, -0.005)
    elif env == "lake":
        lake = props.MeshBuilder("Lake")
        lake.box(materials.water("lake"), (1300, 1300, 0.02))
        obj = lake.build()
        obj.location = (T.LAKE_CENTER[0], T.LAKE_CENTER[1], 0.0)


def build_scene(film: Film, quality: str = "bozza", aspect: str = "2.39", fps: int = 24, seed: int = 1,
                gpu: bool = False) -> SceneInfo:
    reset()
    q = QUALITY[quality]
    rng = random.Random(seed)
    scene = bpy.context.scene
    world = film.world

    shot_frames = [max(2, round(s.duration_s * fps)) for s in film.shots]
    total = sum(shot_frames)
    info = SceneInfo(film=film, fps=fps, total_frames=total)
    start = 1
    for n in shot_frames:
        info.shot_ranges.append((start, start + n - 1))
        start += n

    snow = 1.0 if world.weather == "snow" else (0.25 if world.environment == "mountains" and world.time_of_day in ("dawn", "morning") else 0.0)
    wet = world.weather in ("rain", "storm")
    ctx = {"lights_on": atmosphere.lights_on(world), "snow": snow, "wet": wet, "fps": fps, "frames": total}

    # --- terreno
    env = world.environment
    terrain_env = env
    if env == "ocean" and film.subject.kind == "sailboat":
        terrain_env = "ocean_open"
    terr = _make_terrain(terrain_env, seed)
    info.terrain = terr
    if env != "city":
        tobj = T.build_mesh(terr, q["grid"], wet, snow)
        if env in ("meadow", "forest", "lake", "mountains", "ocean", "pond") and snow < 0.5 and terrain_env != "ocean_open":
            dry = 0.55 if world.time_of_day in ("golden_hour", "sunset") else 0.15
            radius = {"ocean": min(q["grass_r"], 22), "pond": q["grass_r"] + 14}.get(env, q["grass_r"])
            T.add_grass(tobj, terr, q["grass_d"], radius, dry)
    else:
        g = props.MeshBuilder("Street")
        g.box(materials.ground("city", wet=wet, snow=snow), (3000, 3000, 0.02))
        g.build().location = (0, 0, -0.01)
        _build_city(ctx, rng)

    _water(film, info, q)

    # --- soggetto
    subj = film.subject
    sz = subj.scale
    base_z = terr.surface(0.0, 0.0)
    if subj.kind in FLOATING and terr.water_level is not None:
        base_z = terr.water_level
    sobj = props.BUILDERS[subj.kind](ctx, rng)
    _place(sobj, 0.0, 0.0, base_z, subj.rotation_deg, sz)
    if subj.kind == "rock":
        sobj.scale = (sz * 2.5,) * 3
    _animate_special(sobj)
    target_base = base_z

    # --- camere (prima degli oggetti sparsi, cosi' li teniamo fuori dalle linee di vista)
    sightlines = []
    for i, (shot, (f0, f1)) in enumerate(zip(film.shots, info.shot_ranges)):
        _, pts = camera.make_camera(shot, i, f0, f1, terr, target_base, aspect)
        for _, p, g in pts:
            sightlines.append((p, g))
    scene.camera = bpy.data.objects[f"Shot00"]

    # --- soggetto in movimento: soggetto, camere e punti inquadrati seguono lo stesso percorso
    path = film.subject_path_m
    if path > 0:
        follow = bpy.data.objects.new("Follow", None)
        scene.collection.objects.link(follow)
        a = math.radians(subj.rotation_deg)
        d = Vector((math.cos(a), math.sin(a), 0.0))
        follow.location = -d * path / 2
        follow.keyframe_insert("location", frame=1)
        follow.location = d * path / 2
        follow.keyframe_insert("location", frame=total)
        props._linear(follow)
        for fc in props.all_fcurves(follow):
            fc.extrapolation = "LINEAR"
        movers = [sobj] + [o for o in scene.objects if o.name.startswith(("Shot", "Target"))]
        for o in movers:
            o.parent = follow

    # --- oggetti di contorno
    h_subj = subject_height(subj.kind, sz)
    subj_r = (max(7.0, h_subj * 0.5) if h_subj > 3 else max(1.2, h_subj * 3)) + path / 2
    for prop in film.props:
        _place_prop(prop, ctx, rng, terr, sightlines, subj_r)

    # --- atmosfera
    sky = atmosphere.build_sky(world, total, fps)
    beams = ctx["lights_on"] and ("lighthouse" in [subj.kind] + [p.kind for p in film.props] or env == "city")
    if atmosphere.needs_volume(world, beams):
        atmosphere.build_fog(world, base_z)
    atmosphere.build_precipitation(world, total, fps, center=(0, 0, base_z), extent=170.0)

    _render_settings(scene, film, q, aspect, fps, total, sky, gpu)
    return info


def _make_terrain(env: str, seed: int) -> T.Terrain:
    if env == "ocean_open":
        base = T.make_terrain("ocean", seed)
        off = (-190.0, 430.0)
        raw = base.raw
        t = T.Terrain("ocean", lambda x, y: raw(x - off[0], y - off[1]), 700, 0.0, pad=0.5)
        return t
    return T.make_terrain(env, seed)


def _animate_special(obj):
    if obj.get("bob"):
        props.add_noise_motion(obj, "location", 2, 0.18, 22)
        props.add_noise_motion(obj, "rotation_euler", 0, 0.035, 18)
        props.add_noise_motion(obj, "rotation_euler", 1, 0.02, 25)
    if obj.get("bob_small"):
        props.add_noise_motion(obj, "location", 2, 0.006, 20)
        props.add_noise_motion(obj, "rotation_euler", 0, 0.02, 16)
        props.add_noise_motion(obj, "rotation_euler", 2, 0.05, 45)
    if obj.get("sway"):
        props.add_noise_motion(obj, "rotation_euler", 1, 0.01, 40)


def _place_prop(prop: Prop, ctx, rng: random.Random, terr: T.Terrain, sightlines, subj_r: float):
    if prop.kind == "fish":
        props.fish_school(ctx, rng, terr, prop.count, prop.x, prop.y, max(prop.spread, 3.0))
        return
    if prop.kind == "fireflies":
        props.fireflies(ctx, rng, terr, prop.count, prop.x, prop.y, max(prop.spread, 3.0))
        return
    builder = props.BUILDERS[prop.kind]
    if prop.count <= 1:
        x, y = prop.x, prop.y
        if prop.kind in FLOATING:
            z = terr.water_level if terr.water_level is not None else terr.surface(x, y)
        else:
            x, y = _on_land(terr, x, y)
            z = terr.surface(x, y)
        obj = builder(ctx, rng)
        _place(obj, x, y, z, prop.rotation_deg, prop.scale)
        _animate_special(obj)
        return

    if prop.kind == "streetlamp" and terr.env == "city":
        n = prop.count
        for i in range(n):
            side = -1 if i % 2 else 1
            y = (i // 2 - n // 4) * 26.0 + 6
            obj = builder(ctx, rng)
            _place(obj, side * 8.2, y, 0.18, 180 if side > 0 else 0, prop.scale)
        return

    variants = [builder(ctx, random.Random(rng.random())) for _ in range(3 if prop.kind in ("tree", "pine", "rock") else 1)]
    for v in variants:
        v.location = (0, 0, -5000)  # i prototipi restano nascosti sotto il terreno
        v.hide_render = True
    placed = 0
    tries = 0
    clearance = {"tree": 6.0, "pine": 5.0, "rock": 2.5, "reed": 0.6, "lilypad": 0.3}.get(prop.kind, 4.0)
    while placed < prop.count and tries < prop.count * 30:
        tries += 1
        r = prop.spread * math.sqrt(rng.random())
        a = rng.uniform(0, math.tau)
        x, y = prop.x + r * math.cos(a), prop.y + r * math.sin(a)
        if math.hypot(x, y) < subj_r + clearance:
            continue
        h = terr.height(x, y)
        wl = terr.water_level
        if prop.kind == "lilypad":  # sull'acqua, non troppo vicino alla riva
            if wl is None or h > wl - 0.35:
                continue
            h = wl + 0.002
        elif prop.kind == "reed":  # fascia della riva, anche con i piedi nell'acqua
            if wl is None or not (wl - 0.4 < h < wl + 0.6):
                continue
        elif wl is not None and h < wl + 0.5:
            continue
        if prop.kind in ("tree", "pine") and (terr.slope(x, y) > 0.75 or h > 420):
            continue
        p = Vector((x, y, h + 2))
        if any(_segment_distance(p, c, g) < clearance + 1.5 for c, g in sightlines if (p - c).length < (g - c).length + 2):
            continue
        src = rng.choice(variants)
        obj = src.copy()
        bpy.context.scene.collection.objects.link(obj)
        obj.hide_render = False
        s = prop.scale * rng.uniform(0.7, 1.3)
        sink = {"rock": 0.4 * s, "lilypad": 0.0, "reed": 0.05}.get(prop.kind, 0.3)
        _place(obj, x, y, h - sink, rng.uniform(0, 360), s)
        if prop.kind != "lilypad":
            obj.rotation_euler.x = rng.uniform(-0.04, 0.04)
            obj.rotation_euler.y = rng.uniform(-0.04, 0.04)
        _animate_special(obj)
        placed += 1


def enable_gpu() -> str | None:
    """Attiva la GPU per Cycles se ce n'e' una supportata. Restituisce il backend usato oppure None (CPU)."""
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
    except KeyError:
        return None
    for backend in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL"):
        try:
            prefs.compute_device_type = backend
        except TypeError:
            continue
        prefs.refresh_devices()
        gpus = [d for d in prefs.devices if d.type == backend]
        if gpus:
            for d in prefs.devices:
                d.use = d.type == backend
            return f"{backend}: " + ", ".join(d.name for d in gpus)
    return None


def _render_settings(scene, film: Film, q: dict, aspect: str, fps: int, total: int, sky: dict, gpu: bool = False):
    scene.render.engine = "CYCLES"
    cy = scene.cycles
    cy.device = "CPU"
    if gpu:
        used = enable_gpu()
        if used:
            cy.device = "GPU"
            print(f"[gpu] rendering su {used}")
        else:
            print("[gpu] nessuna GPU compatibile con Cycles trovata: uso la CPU")
    cy.samples = q["samples"]
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = 0.04
    cy.use_denoising = True
    if hasattr(cy, "use_light_tree"):
        cy.use_light_tree = True
    cy.denoiser = "OPENIMAGEDENOISE"
    try:
        cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
        cy.denoising_prefilter = "ACCURATE"
    except (AttributeError, TypeError):
        pass
    cy.max_bounces = 8
    cy.diffuse_bounces = 3
    cy.glossy_bounces = 4
    cy.transmission_bounces = 8
    cy.volume_bounces = 1
    cy.transparent_max_bounces = 16
    cy.sample_clamp_indirect = 6.0
    cy.caustics_reflective = False
    cy.caustics_refractive = False
    cy.blur_glossy = 1.0
    scene.render.use_persistent_data = True

    ratio = ASPECTS.get(aspect, 2.39)
    # formati verticali/quadrati (Instagram): in qualita' alta 1080x1920, 1080x1350, 1080x1080
    width = q["width"] if ratio > 1 else round(q["width"] * 9 / 16)
    height = round(width / ratio)
    scene.render.resolution_x = width - width % 2
    scene.render.resolution_y = height - height % 2
    scene.render.resolution_percentage = 100
    scene.render.fps = fps
    scene.frame_start = 1
    scene.frame_end = total
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = 0.5

    vs = scene.view_settings
    vs.view_transform = "AgX"
    try:
        vs.look = LOOK_BY_MOOD.get(film.mood, "AgX - Base Contrast")
    except TypeError:
        vs.look = "None"
    vs.exposure = sky["exposure"]
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_depth = "8"
    scene.render.use_overwrite = False
    scene.render.use_placeholder = True
