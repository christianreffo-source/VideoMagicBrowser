"""Cielo fisico (scattering multiplo), sole, nuvole, foschia volumetrica, pioggia, neve e fulmini."""

from __future__ import annotations

import math
import random

import bpy

from ..schema import World
from . import materials as M
from .nodes import material_nodes, world_nodes
from .props import MeshBuilder, _fcurve

SUN_ELEVATION = {
    "dawn": 3.0, "morning": 22.0, "noon": 62.0, "afternoon": 34.0,
    "golden_hour": 9.0, "sunset": 2.0, "dusk": -3.5, "night": -25.0,
}
CLOUD_COVER = {"clear": 0.12, "cloudy": 0.5, "overcast": 0.95, "fog": 0.8, "rain": 0.97, "snow": 0.95, "storm": 1.0}


def lights_on(world: World) -> bool:
    return world.time_of_day in ("dusk", "night") or world.weather in ("storm", "fog") or (
        world.weather in ("rain", "snow") and world.time_of_day in ("dawn", "sunset", "golden_hour"))


def _sun_tint(elev: float) -> tuple[float, float, float]:
    t = max(0.0, min(1.0, elev / 25.0))
    low = (1.0, 0.42, 0.18)
    high = (1.0, 0.96, 0.9)
    return tuple(l + (h - l) * t for l, h in zip(low, high))


def build_sky(world: World, total_frames: int, fps: int) -> dict:
    scene = bpy.context.scene
    elev = SUN_ELEVATION[world.time_of_day]
    cover = CLOUD_COVER[world.weather]
    overcast = cover > 0.85
    # convenzione: la camera principale (angle 0) e' a sud e guarda a nord (+Y).
    # sun_azimuth 0 => sole a nord, dietro al soggetto (controluce).
    rot = math.radians(-world.sun_azimuth_deg)
    night = elev < -8

    w = bpy.data.worlds.new("Sky")
    scene.world = w
    nb = world_nodes(w)
    out = nb.new("ShaderNodeOutputWorld")
    bg = nb.new("ShaderNodeBackground")
    nb.link(bg.outputs[0], out.inputs["Surface"])

    coord = nb.texcoord().outputs["Generated"]
    dx, dy, dz = nb.separate(coord)

    if night:
        # notte: gradiente blu profondo, stelle e alone lunare
        horizon = nb.ramp(dz, [(0.0, (0.012, 0.016, 0.03)), (0.25, (0.003, 0.005, 0.012)), (1.0, (0.0008, 0.0012, 0.004))])
        star = nb.voronoi(coord, scale=420.0)
        star_mask = nb.math("LESS_THAN", star.outputs["Distance"], 0.045)
        twinkle = nb.math("MULTIPLY", star_mask, nb.math("POWER", nb.noise(coord, scale=300).outputs["Fac"], 4.0))
        stars = nb.math("MULTIPLY", twinkle, nb.math("GREATER_THAN", dz, 0.05))
        sky_col = nb.mix(nb.math("MULTIPLY", stars, 0.6 * (1 - cover)), horizon, (1.0, 1.0, 1.0), blend="ADD")
        sun_strength = 0.12
        sun_color = (0.55, 0.65, 1.0)
        light_elev = 28.0
        exposure = 0.8 if world.environment != "city" else -0.2
    else:
        sky = nb.new("ShaderNodeTexSky", sky_type="MULTIPLE_SCATTERING")
        sky.sun_elevation = math.radians(max(elev, -6.0))
        sky.sun_rotation = rot
        sky.sun_disc = not overcast
        sky.altitude = 120.0
        sky.air_density = 1.0
        sky.aerosol_density = 1.0 + world.fog * 2.0 + (0.6 if world.time_of_day in ("dawn", "golden_hour", "sunset") else 0.0)
        sky.ozone_density = 1.0
        sky_col = sky.outputs[0]
        sun_strength = 4.2 if elev > 20 else 2.0 + elev * 0.11
        sun_strength = max(sun_strength, 0.2)
        sun_color = _sun_tint(elev)
        light_elev = max(elev, 0.6)
        exposure = {"noon": -1.1, "afternoon": -1.0, "morning": -0.9, "golden_hour": -0.8,
                    "dawn": -0.6, "sunset": -0.7}.get(world.time_of_day, -0.5)
        if elev < 0:
            exposure = 2.3
            sun_strength = 0.05
        if overcast:
            gray_level = 0.35 if elev > 15 else 0.12 if elev > 0 else 0.03
            if world.weather == "storm":
                gray_level *= 0.45
            sky_col = nb.mix(0.85, sky_col, (gray_level * 0.9, gray_level * 0.95, gray_level), blend="MIX")
            sun_strength *= 0.06
            exposure += 0.6

    # nuvole proiettate su un piano a quota fissa: economiche e convincenti
    safe_z = nb.math("MAXIMUM", dz, 0.02)
    u = nb.math("DIVIDE", dx, safe_z)
    v = nb.math("DIVIDE", dy, safe_z)
    drift = nb.new("ShaderNodeValue")
    drift.outputs[0].default_value = 0.0
    drift.outputs[0].keyframe_insert("default_value", frame=1)
    drift.outputs[0].default_value = 0.02 * (0.5 + world.wind) * total_frames / fps
    drift.outputs[0].keyframe_insert("default_value", frame=total_frames + 1)
    cloud_uv = nb.combine(nb.math("ADD", u, drift.outputs[0]), v, 0.0)
    cn = nb.noise(cloud_uv, scale=1.4, detail=12, roughness=0.62, distortion=0.25, dims="4D", w=nb.math("MULTIPLY", drift.outputs[0], 0.6))
    thresh = 0.68 - cover * 0.34
    dens = nb.math("MULTIPLY", nb.math("SUBTRACT", cn.outputs["Fac"], thresh), 6.0, clamp=True)
    horizon_fade = nb.math("MULTIPLY", nb.math("SUBTRACT", dz, 0.01), 8.0, clamp=True)
    dens = nb.math("MULTIPLY", dens, horizon_fade)
    if night:
        cloud_col = (0.006, 0.007, 0.011)
    elif overcast:
        cloud_col = (0.06, 0.065, 0.07) if world.weather == "storm" else (0.22, 0.23, 0.25)
    else:
        lit = _sun_tint(elev)
        bright = 0.9 if elev > 10 else 0.35 + max(elev, 0) * 0.05
        cloud_col = tuple(c * bright for c in lit)
    shade = nb.math("SUBTRACT", 1.0, nb.math("MULTIPLY", nb.math("POWER", cn.outputs["Fac"], 2.0), 0.7))
    cloud_rgb = nb.mix(shade, (cloud_col[0] * 0.35, cloud_col[1] * 0.35, cloud_col[2] * 0.4), cloud_col)
    final = nb.mix(dens, sky_col, cloud_rgb)
    nb.link(final, bg.inputs["Color"])
    nb.set(bg.inputs["Strength"], 1.0)

    # luce del sole (o della luna)
    sun_data = bpy.data.lights.new("Sun", "SUN")
    sun_data.energy = sun_strength
    sun_data.color = sun_color
    sun_data.angle = math.radians(0.6 if not overcast else 8.0)
    sun = bpy.data.objects.new("Sun", sun_data)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (-(math.pi / 2 - math.radians(light_elev)), 0.0, rot)

    if world.weather == "storm":
        _lightning(scene, total_frames, fps)

    return {"exposure": exposure, "sun_elev": elev, "night": night, "overcast": overcast}


def _lightning(scene, total_frames: int, fps: int):
    data = bpy.data.lights.new("Lightning", "SUN")
    data.color = (0.75, 0.8, 1.0)
    data.angle = math.radians(15)
    obj = bpy.data.objects.new("Lightning", data)
    scene.collection.objects.link(obj)
    obj.rotation_euler = (math.radians(-35), 0, math.radians(140))
    rng = random.Random(3)
    data.energy = 0.0
    data.keyframe_insert("energy", frame=1)
    f = int(fps * 1.8)
    while f < total_frames - 6:
        for off, e in ((0, 0.0), (1, 9.0), (2, 1.0), (3, 7.0), (5, 0.0)):
            data.energy = e
            data.keyframe_insert("energy", frame=f + off)
        f += int(fps * rng.uniform(2.5, 6.0))
    fc = _fcurve(data, "energy")
    if fc:
        for kp in fc.keyframe_points:
            kp.interpolation = "CONSTANT"


def needs_volume(world: World, beams: bool) -> bool:
    """Il volume costa circa il doppio del tempo di rendering: lo usiamo solo quando si vede davvero."""
    return (world.fog >= 0.2 or world.weather in ("fog", "rain", "storm", "snow")
            or world.environment in ("mountains", "lake") or beams)


def _volume_box(name: str, density: float, size: float, z0: float, height: float, center, color=(0.85, 0.9, 1.0)):
    mat = bpy.data.materials.new(name + "Volume")
    nb = material_nodes(mat)
    out = nb.new("ShaderNodeOutputMaterial")
    vol = nb.new("ShaderNodeVolumePrincipled", inputs={"Density": density, "Anisotropy": 0.5, "Color": color})
    nb.link(vol.outputs[0], out.inputs["Volume"])
    b = MeshBuilder(name)
    b.box(mat, (size, size, height), loc=(center[0], center[1], z0 + height / 2))
    return b.build()


def build_fog(world: World, base_z: float = 0.0, center=(0.0, 0.0)):
    """Due strati omogenei: foschia alta e rada (prospettiva aerea) + nebbia bassa al suolo.

    Uno strato unico e spesso assorbirebbe la luce del cielo prima che arrivi a terra: la nebbia vera
    e' bassa, mentre in quota l'aria e' quasi trasparente.
    """
    env = world.environment
    size = {"city": 1200.0, "mountains": 9000.0, "lake": 9000.0, "pond": 1500.0}.get(env, 5000.0)
    haze_h = {"mountains": 1200.0, "lake": 900.0, "city": 150.0}.get(env, 300.0)
    haze = 0.00012 + 0.0004 * world.fog
    objs = [_volume_box("Haze", haze, size, base_z - 30, haze_h, center)]
    ground = world.fog ** 1.5 * 0.02
    if world.weather in ("rain", "storm", "snow"):
        ground += 0.0025
    if ground > 0.0005:
        thick = 3.0 + 6.0 * world.fog if env == "pond" else 25.0 + 35.0 * world.fog  # bruma bassa sullo stagno
        objs.append(_volume_box("GroundFog", ground, min(size, 2500.0), base_z - 15, thick, center))
    return objs


def build_precipitation(world: World, total_frames: int, fps: int, center=(0.0, 0.0, 0.0), extent: float = 140.0):
    if world.weather not in ("rain", "storm", "snow"):
        return None
    scene = bpy.context.scene
    snow = world.weather == "snow"
    # oggetto da istanziare
    b = MeshBuilder("Drop")
    if snow:
        b.sphere(M.snowflake(), 0.012, subdiv=1)
    else:
        b.cylinder(M.raindrop(), 0.007, 0.007, 0.55, segments=5)
    drop = b.build()
    drop.hide_render = True
    drop.location = (0, 0, -1000)

    emitter_mesh = MeshBuilder("PrecipEmitter")
    emitter_mesh.box(M.simple((0, 0, 0), name="Invisible"), (extent, extent, 0.1))
    emitter = emitter_mesh.build()
    emitter.location = (center[0], center[1], center[2] + 45)
    emitter.hide_render = False
    emitter.visible_camera = False
    emitter.visible_shadow = False
    emitter.visible_diffuse = False
    emitter.visible_glossy = False
    emitter.visible_transmission = False

    mod = emitter.modifiers.new("Precip", "PARTICLE_SYSTEM")
    ps = mod.particle_system.settings
    fall_time = 45 / (1.2 if snow else 9.0)
    preroll = int(fall_time * fps) + 5
    ps.frame_start = -preroll
    ps.frame_end = total_frames + 1
    ps.lifetime = preroll + 30
    rate = (2500 if snow else 9000) * (0.5 + world.wind)
    ps.count = int(rate * (total_frames + preroll) / fps)
    ps.count = min(ps.count, 400000)
    ps.emit_from = "FACE"
    ps.normal_factor = 0.0
    ps.object_align_factor = (world.wind * (1.5 if snow else 3.0), 0.0, -(1.2 if snow else 9.0))
    ps.factor_random = 0.3
    ps.effector_weights.gravity = 0.0
    ps.render_type = "OBJECT"
    ps.instance_object = drop
    ps.particle_size = 1.0
    ps.size_random = 0.5
    if snow:
        ps.brownian_factor = 0.6
    scene.render.use_motion_blur = True
    # la scena non rende l'emettitore stesso
    emitter.show_instancer_for_render = False
    return emitter
