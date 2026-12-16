"""Libreria di materiali fisici (PBR) interamente procedurali: nessuna texture esterna da scaricare."""

from __future__ import annotations

import bpy

from .nodes import Nodes, material_nodes

_cache: dict[str, bpy.types.Material] = {}


def reset_cache():
    _cache.clear()


def _new(name: str):
    mat = bpy.data.materials.new(name)
    nb = material_nodes(mat)
    out = nb.new("ShaderNodeOutputMaterial")
    return mat, nb, out


def _principled(nb: Nodes, **inputs):
    names = {
        "color": "Base Color", "rough": "Roughness", "metal": "Metallic", "normal": "Normal",
        "transmission": "Transmission Weight", "ior": "IOR", "sss": "Subsurface Weight",
        "sss_radius": "Subsurface Radius", "coat": "Coat Weight", "coat_rough": "Coat Roughness",
        "sheen": "Sheen Weight", "emit_color": "Emission Color", "emit": "Emission Strength",
        "alpha": "Alpha", "spec": "Specular IOR Level",
    }
    return nb.new("ShaderNodeBsdfPrincipled", inputs={names[k]: v for k, v in inputs.items() if v is not None})


def cached(fn):
    def wrapper(*args, **kwargs):
        key = fn.__name__ + repr(args) + repr(sorted(kwargs.items()))
        if key not in _cache:
            _cache[key] = fn(*args, **kwargs)
        return _cache[key]
    wrapper.__name__ = fn.__name__
    return wrapper


@cached
def simple(color, rough=0.5, metal=0.0, coat=0.0, name="Simple"):
    mat, nb, out = _new(name)
    nb.link(_principled(nb, color=color, rough=rough, metal=metal, coat=coat).outputs[0], out.inputs[0])
    return mat


@cached
def emissive(color=(1.0, 0.75, 0.45), strength=8.0, name="Emissive"):
    mat, nb, out = _new(name)
    em = nb.new("ShaderNodeEmission", inputs={"Color": color, "Strength": strength})
    nb.link(em.outputs[0], out.inputs[0])
    return mat


@cached
def glass(tint=(0.9, 0.95, 1.0), rough=0.02, name="Glass"):
    mat, nb, out = _new(name)
    nb.link(_principled(nb, color=tint, rough=rough, transmission=1.0, ior=1.45).outputs[0], out.inputs[0])
    return mat


@cached
def rock(base=(0.22, 0.2, 0.18), name="Rock", wet=False, snow=0.0):
    mat, nb, out = _new(name)
    tc = nb.texcoord().outputs["Object"]
    big = nb.noise(tc, scale=1.2, detail=8, roughness=0.62)
    cracks = nb.voronoi(tc, scale=3.5, feature="DISTANCE_TO_EDGE")
    crack_mask = nb.math("POWER", nb.math("MINIMUM", nb.math("MULTIPLY", cracks.outputs["Distance"], 12.0), 1.0), 0.6)
    col = nb.ramp(big.outputs["Fac"], [(0.3, tuple(c * 0.6 for c in base)), (0.55, base), (0.8, tuple(min(1, c * 1.6) for c in base))])
    col = nb.mix(nb.math("SUBTRACT", 1.0, crack_mask), col, (0.05, 0.045, 0.04), blend="MULTIPLY")
    height = nb.math("ADD", nb.math("MULTIPLY", big.outputs["Fac"], 1.0), nb.math("MULTIPLY", crack_mask, 0.4))
    normal = nb.bump(height, strength=0.8, distance=0.15)
    rough = 0.25 if wet else 0.82
    if snow > 0:
        geo = nb.geometry()
        up = nb.separate(geo.outputs["Normal"])[2]
        snow_mask = nb.math("GREATER_THAN", nb.math("ADD", up, nb.math("MULTIPLY", big.outputs["Fac"], 0.3)), 1.05 - snow * 0.5)
        col = nb.mix(snow_mask, col, (0.92, 0.94, 0.97))
    bsdf = _principled(nb, color=col, rough=rough, normal=normal)
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def ground(kind: str, wet: bool = False, snow: float = 0.0, name="Ground"):
    """Materiale del terreno, miscelato per pendenza e quota (Position/Normal in coordinate mondo)."""
    mat, nb, out = _new(name + "_" + kind)
    geo = nb.geometry()
    pos = geo.outputs["Position"]
    up = nb.separate(geo.outputs["Normal"])[2]
    z = nb.separate(pos)[2]
    n_large = nb.noise(pos, scale=0.02, detail=6, roughness=0.6)
    n_mid = nb.noise(pos, scale=0.35, detail=6, roughness=0.55)
    n_fine = nb.noise(pos, scale=6.0, detail=4, roughness=0.6)

    if kind in ("meadow", "forest", "lake", "ocean", "pond"):
        grass = nb.ramp(n_large.outputs["Fac"], [(0.35, (0.05, 0.09, 0.02)), (0.5, (0.11, 0.16, 0.04)), (0.68, (0.24, 0.24, 0.08))])
        grass = nb.mix(nb.math("MULTIPLY", n_mid.outputs["Fac"], 0.5), grass, (0.16, 0.12, 0.06))
        dirt = nb.ramp(n_mid.outputs["Fac"], [(0.3, (0.09, 0.07, 0.05)), (0.7, (0.2, 0.16, 0.11))])
        rock_lo, rock_hi = ((0.03, 0.03, 0.03), (0.11, 0.1, 0.095)) if kind == "ocean" else ((0.12, 0.115, 0.11), (0.3, 0.29, 0.27))
        rockc = nb.ramp(n_fine.outputs["Fac"], [(0.3, rock_lo), (0.7, rock_hi)])
        slope = nb.math("SUBTRACT", 1.0, up)
        dirt_t, rock_t = (0.12, 0.2) if kind == "ocean" else (0.32, 0.5)
        dirt_mask = nb.math("GREATER_THAN", nb.math("ADD", slope, nb.math("MULTIPLY", n_mid.outputs["Fac"], 0.25)), dirt_t)
        rock_mask = nb.math("GREATER_THAN", nb.math("ADD", slope, nb.math("MULTIPLY", n_mid.outputs["Fac"], 0.2)), rock_t)
        col = nb.mix(dirt_mask, grass, dirt)
        col = nb.mix(rock_mask, col, rockc)
        if kind in ("lake", "ocean", "pond"):  # sabbia/ghiaia/fango vicino all'acqua
            limit = 0.45 if kind == "pond" else 1.3
            shore = nb.math("LESS_THAN", nb.math("ADD", z, nb.math("MULTIPLY", n_mid.outputs["Fac"], 0.5 if kind == "pond" else 1.2)), limit)
            mud = nb.ramp(n_fine.outputs["Fac"], [(0.3, (0.05, 0.04, 0.025)), (0.7, (0.14, 0.11, 0.07))])
            col = nb.mix(shore, col, mud if kind == "pond" else (0.17, 0.15, 0.12) if kind == "lake" else (0.1, 0.095, 0.09))
        rough = 0.9
        height = nb.math("ADD", nb.math("MULTIPLY", n_fine.outputs["Fac"], 0.6), n_mid.outputs["Fac"])
        strength = 0.35
    elif kind == "desert":
        wave = nb.new("ShaderNodeTexWave", wave_type="BANDS", bands_direction="X")
        nb.set(wave.inputs["Vector"], pos)
        nb.set(wave.inputs["Scale"], 1.6)
        nb.set(wave.inputs["Distortion"], 6.0)
        nb.set(wave.inputs["Detail"], 2.0)
        col = nb.ramp(n_large.outputs["Fac"], [(0.3, (0.48, 0.3, 0.15)), (0.55, (0.62, 0.42, 0.22)), (0.75, (0.72, 0.52, 0.3))])
        col = nb.mix(nb.math("MULTIPLY", n_fine.outputs["Fac"], 0.25), col, (0.35, 0.22, 0.12))
        rough = 0.95
        height = nb.math("ADD", nb.math("MULTIPLY", wave.outputs["Fac"], 0.25), nb.math("MULTIPLY", n_fine.outputs["Fac"], 0.08))
        strength = 0.25
    elif kind == "mountains":
        rockc = nb.ramp(n_mid.outputs["Fac"], [(0.3, (0.1, 0.095, 0.09)), (0.5, (0.2, 0.19, 0.17)), (0.75, (0.34, 0.32, 0.29))])
        grass = nb.ramp(n_large.outputs["Fac"], [(0.4, (0.06, 0.08, 0.03)), (0.65, (0.16, 0.15, 0.07))])
        slope = nb.math("SUBTRACT", 1.0, up)
        grass_mask = nb.math("LESS_THAN", nb.math("ADD", slope, nb.math("MULTIPLY", n_mid.outputs["Fac"], 0.3)), 0.45)
        grass_mask = nb.math("MULTIPLY", grass_mask, nb.math("LESS_THAN", nb.math("ADD", z, nb.math("MULTIPLY", n_large.outputs["Fac"], 120)), 260))
        col = nb.mix(grass_mask, rockc, grass)
        snowline = 520 - snow * 480
        snow_mask = nb.math("MULTIPLY",
                            nb.math("GREATER_THAN", nb.math("ADD", z, nb.math("MULTIPLY", n_large.outputs["Fac"], 160)), snowline),
                            nb.math("GREATER_THAN", nb.math("ADD", up, nb.math("MULTIPLY", n_mid.outputs["Fac"], 0.2)), 0.72))
        col = nb.mix(snow_mask, col, (0.85, 0.88, 0.93))
        rough = 0.85
        height = nb.math("ADD", n_mid.outputs["Fac"], nb.math("MULTIPLY", n_fine.outputs["Fac"], 0.5))
        strength = 0.6
    else:  # city: asfalto
        vor = nb.voronoi(pos, scale=8.0)
        col = nb.ramp(n_mid.outputs["Fac"], [(0.3, (0.035, 0.035, 0.037)), (0.7, (0.075, 0.073, 0.07))])
        col = nb.mix(nb.math("MULTIPLY", vor.outputs["Distance"], 0.4), col, (0.11, 0.11, 0.105))
        rough = 0.75
        height = nb.math("ADD", nb.math("MULTIPLY", vor.outputs["Distance"], 0.3), nb.math("MULTIPLY", n_fine.outputs["Fac"], 0.5))
        strength = 0.3
        # strisce della carreggiata lungo Y
        x = nb.separate(pos)[0]
        y = nb.separate(pos)[1]
        lane = nb.math("LESS_THAN", nb.math("ABSOLUTE", x), 0.08)
        dashes = nb.math("GREATER_THAN", nb.math("FRACT", nb.math("DIVIDE", y, 6.0)), 0.5)
        stripe = nb.math("MULTIPLY", lane, dashes)
        col = nb.mix(stripe, col, (0.6, 0.58, 0.5))

    rough_socket = rough
    if wet:  # pozzanghere: zone lucide
        puddles = nb.math("GREATER_THAN", n_large.outputs["Fac"], 0.52)
        rough_socket = nb.mix(puddles, rough * 0.55, 0.04, data_type="FLOAT")
        col = nb.mix(0.35, col, (0.0, 0.0, 0.0), blend="MULTIPLY")
    if snow > 0 and kind != "mountains":
        cover = nb.math("GREATER_THAN", nb.math("ADD", up, nb.math("MULTIPLY", n_mid.outputs["Fac"], 0.4)), 1.15 - snow * 0.5)
        col = nb.mix(cover, col, (0.88, 0.9, 0.95))

    normal = nb.bump(height, strength=strength, distance=0.2)
    bsdf = _principled(nb, color=col, rough=rough_socket, normal=normal)
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def water(kind: str = "sea", name="Water"):
    mat, nb, out = _new(name + "_" + kind)
    geo = nb.geometry()
    pos = geo.outputs["Position"]
    ripples = nb.noise(pos, scale={"lake": 0.9, "pond": 2.2}.get(kind, 0.4), detail=8, roughness=0.6)
    fine = nb.noise(pos, scale=4.0, detail=4)
    height = nb.math("ADD", ripples.outputs["Fac"], nb.math("MULTIPLY", fine.outputs["Fac"], 0.3))
    normal = nb.bump(height, strength={"lake": 0.12, "pond": 0.05}.get(kind, 0.25), distance=0.1)
    deep = {"sea": (0.005, 0.03, 0.045), "lake": (0.01, 0.035, 0.035), "pond": (0.8, 0.85, 0.8)}[kind]
    transmission = {"sea": 0.0, "lake": 0.6, "pond": 1.0}[kind]
    bsdf = _principled(nb, color=deep, rough=0.02, ior=1.333, normal=normal, transmission=transmission)
    shader = bsdf.outputs[0]
    if kind == "sea":
        foam_attr = nb.new("ShaderNodeAttribute", attribute_name="foam")
        foam_noise = nb.noise(pos, scale=1.8, detail=6)
        foam = nb.math("MULTIPLY", nb.math("POWER", foam_attr.outputs["Fac"], 2.2),
                       nb.math("GREATER_THAN", foam_noise.outputs["Fac"], 0.5))
        foam = nb.math("MINIMUM", nb.math("MULTIPLY", foam, 0.9), 1.0)
        foam_bsdf = _principled(nb, color=(0.8, 0.84, 0.86), rough=0.6, sss=0.3)
        mixs = nb.new("ShaderNodeMixShader")
        nb.set(mixs.inputs[0], foam)
        nb.link(shader, mixs.inputs[1])
        nb.link(foam_bsdf.outputs[0], mixs.inputs[2])
        shader = mixs.outputs[0]
    else:
        absorb = nb.new("ShaderNodeVolumeAbsorption", inputs={"Color": (0.25, 0.45, 0.4) if kind == "lake" else (0.45, 0.55, 0.3),
                                                               "Density": 0.35 if kind == "lake" else 0.7})
        nb.link(absorb.outputs[0], out.inputs["Volume"])
    nb.link(shader, out.inputs[0])
    return mat


@cached
def bark(base=(0.09, 0.065, 0.045), name="Bark"):
    mat, nb, out = _new(name)
    tc = nb.texcoord().outputs["Object"]
    stretched = nb.vmath("MULTIPLY", tc, (6.0, 6.0, 0.8))
    n = nb.noise(stretched, scale=4.0, detail=8, roughness=0.65)
    col = nb.ramp(n.outputs["Fac"], [(0.35, tuple(c * 0.5 for c in base)), (0.65, base)])
    bsdf = _principled(nb, color=col, rough=0.9, normal=nb.bump(n.outputs["Fac"], strength=0.9, distance=0.05))
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def foliage(base=(0.05, 0.12, 0.02), variation=0.4, name="Foliage", snow=0.0):
    """Fogliame: colore variabile, subsurface per la luce che filtra e bump a "ciuffi"."""
    mat, nb, out = _new(name)
    tc = nb.texcoord().outputs["Object"]
    vor = nb.voronoi(tc, scale=7.0)
    n = nb.noise(tc, scale=2.0, detail=4)
    obj_rand = nb.new("ShaderNodeObjectInfo").outputs["Random"]
    hue_shift = nb.math("MULTIPLY", nb.math("SUBTRACT", obj_rand, 0.5), variation)
    col = nb.ramp(n.outputs["Fac"], [(0.3, tuple(c * 0.55 for c in base)), (0.7, tuple(min(1, c * 1.5) for c in base))])
    hsv = nb.new("ShaderNodeHueSaturation", inputs={"Hue": nb.math("ADD", 0.5, nb.math("MULTIPLY", hue_shift, 0.12)), "Color": col})
    col = hsv.outputs[0]
    gaps = nb.math("GREATER_THAN", vor.outputs["Distance"], 0.42)
    col = nb.mix(gaps, col, tuple(c * 0.25 for c in base))
    if snow > 0:
        up = nb.separate(nb.geometry().outputs["Normal"])[2]
        cover = nb.math("GREATER_THAN", nb.math("ADD", up, nb.math("MULTIPLY", n.outputs["Fac"], 0.3)), 1.05 - snow * 0.45)
        col = nb.mix(cover, col, (0.85, 0.88, 0.92))
    height = nb.math("SUBTRACT", 1.0, vor.outputs["Distance"])
    bsdf = _principled(nb, color=col, rough=0.6, sss=0.35, sss_radius=(0.1, 0.2, 0.05),
                       normal=nb.bump(height, strength=1.0, distance=0.25), sheen=0.3)
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def grass_hair(name="GrassHair", dry=0.0):
    mat, nb, out = _new(name)
    hair = nb.new("ShaderNodeHairInfo")
    rand = hair.outputs["Random"]
    root = (0.03, 0.05, 0.01)
    tip_green = (0.16, 0.22, 0.05)
    tip_dry = (0.42, 0.33, 0.14)
    tip = nb.mix(nb.math("ADD", dry, nb.math("MULTIPLY", rand, 0.35)), tip_green, tip_dry)
    col = nb.mix(hair.outputs["Intercept"], root, tip)
    bsdf = _principled(nb, color=col, rough=0.55, sss=0.25, sss_radius=(0.1, 0.2, 0.05))
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def striped(color_a=(0.75, 0.73, 0.7), color_b=(0.45, 0.04, 0.03), band=4.0, name="Stripes"):
    mat, nb, out = _new(name)
    tc = nb.texcoord().outputs["Object"]
    z = nb.separate(tc)[2]
    stripe = nb.math("GREATER_THAN", nb.math("FRACT", nb.math("DIVIDE", z, band)), 0.5)
    dirt = nb.noise(tc, scale=3.0, detail=8)
    col = nb.mix(stripe, color_a, color_b)
    col = nb.mix(nb.math("MULTIPLY", nb.math("POWER", dirt.outputs["Fac"], 3.0), 0.8), col, (0.1, 0.08, 0.06), blend="MULTIPLY")
    bsdf = _principled(nb, color=col, rough=nb.math("ADD", 0.45, nb.math("MULTIPLY", dirt.outputs["Fac"], 0.3)),
                       normal=nb.bump(dirt.outputs["Fac"], strength=0.15, distance=0.05))
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def wood_planks(base=(0.22, 0.13, 0.07), name="Wood"):
    mat, nb, out = _new(name)
    tc = nb.texcoord().outputs["Object"]
    z = nb.separate(tc)[2]
    planks = nb.math("FRACT", nb.math("DIVIDE", z, 0.22))
    seam = nb.math("LESS_THAN", planks, 0.06)
    grain = nb.noise(nb.vmath("MULTIPLY", tc, (0.6, 0.6, 14.0)), scale=3.0, detail=6, distortion=1.5)
    col = nb.ramp(grain.outputs["Fac"], [(0.3, tuple(c * 0.55 for c in base)), (0.7, base)])
    col = nb.mix(seam, col, (0.02, 0.015, 0.01))
    height = nb.math("SUBTRACT", grain.outputs["Fac"], nb.math("MULTIPLY", seam, 0.8))
    bsdf = _principled(nb, color=col, rough=0.75, normal=nb.bump(height, strength=0.5, distance=0.03))
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def stone(base=(0.42, 0.39, 0.34), name="Stone"):
    mat, nb, out = _new(name)
    tc = nb.texcoord().outputs["Object"]
    n = nb.noise(tc, scale=1.5, detail=10, roughness=0.65)
    stains = nb.noise(tc, scale=0.4, detail=3)
    col = nb.ramp(n.outputs["Fac"], [(0.35, tuple(c * 0.7 for c in base)), (0.65, base)])
    col = nb.mix(nb.math("MULTIPLY", nb.math("POWER", stains.outputs["Fac"], 2.0), 0.7), col, (0.12, 0.12, 0.08), blend="MULTIPLY")
    bsdf = _principled(nb, color=col, rough=0.85, normal=nb.bump(n.outputs["Fac"], strength=0.6, distance=0.08))
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def car_paint(color=(0.35, 0.02, 0.02), name="CarPaint"):
    mat, nb, out = _new(name)
    bsdf = _principled(nb, color=color, rough=0.35, metal=0.6, coat=1.0, coat_rough=0.03)
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def cloth(color=(0.06, 0.055, 0.05), name="Cloth"):
    mat, nb, out = _new(name)
    tc = nb.texcoord().outputs["Object"]
    n = nb.noise(tc, scale=30.0, detail=3)
    bsdf = _principled(nb, color=color, rough=0.95, sheen=0.8, normal=nb.bump(n.outputs["Fac"], strength=0.2, distance=0.01))
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def sailcloth(name="Sail"):
    mat, nb, out = _new(name)
    bsdf = _principled(nb, color=(0.82, 0.8, 0.74), rough=0.7, sss=0.4, sss_radius=(0.5, 0.5, 0.4), sheen=0.5)
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def facade(lit: bool, seed: float = 0.0, name="Facade"):
    """Facciata di palazzo: griglia di finestre (Brick Texture) con luci accese casuali di notte."""
    mat, nb, out = _new(name)
    tc = nb.texcoord().outputs["Object"]
    x, y, z = nb.separate(tc)
    u = nb.math("ADD", x, y)  # le facce verticali usano x o y
    coord = nb.combine(u, z, 0.0)
    brick = nb.new("ShaderNodeTexBrick", offset=0.0, squash=1.0)
    nb.set(brick.inputs["Vector"], coord)
    nb.set(brick.inputs["Scale"], 1.0)
    nb.set(brick.inputs["Mortar Size"], 0.9)
    nb.set(brick.inputs["Brick Width"], 3.2)
    nb.set(brick.inputs["Row Height"], 3.4)
    nb.set(brick.inputs["Mortar Smooth"], 0.0)
    nb.set(brick.inputs["Color1"], (1, 1, 1))
    nb.set(brick.inputs["Color2"], (0, 0, 0))
    window = nb.math("SUBTRACT", 1.0, brick.outputs["Fac"])  # 1 = vetro
    wall_noise = nb.noise(tc, scale=1.5, detail=8, roughness=0.45)
    wall = nb.ramp(wall_noise.outputs["Fac"], [(0.3, (0.07, 0.065, 0.06)), (0.7, (0.16, 0.15, 0.14))])
    wall_bsdf = _principled(nb, color=wall, rough=0.8)
    glass_bsdf = _principled(nb, color=(0.02, 0.025, 0.03), rough=0.05, metal=0.6)
    mixs = nb.new("ShaderNodeMixShader")
    nb.set(mixs.inputs[0], window)
    nb.link(wall_bsdf.outputs[0], mixs.inputs[1])
    nb.link(glass_bsdf.outputs[0], mixs.inputs[2])
    shader = mixs.outputs[0]
    if lit:
        cell = nb.new("ShaderNodeTexWhiteNoise", noise_dimensions="3D")
        cell_coord = nb.combine(nb.math("FLOOR", nb.math("DIVIDE", u, 3.2)), nb.math("FLOOR", nb.math("DIVIDE", z, 3.4)), seed)
        nb.set(cell.inputs["Vector"], cell_coord)
        on = nb.math("GREATER_THAN", cell.outputs["Value"], 0.62)
        warm = nb.ramp(cell.outputs["Color"], [(0.0, (1.0, 0.55, 0.25)), (0.6, (1.0, 0.8, 0.55)), (1.0, (0.7, 0.85, 1.0))])
        em = nb.new("ShaderNodeEmission", inputs={"Color": warm, "Strength": nb.math("MULTIPLY", nb.math("MULTIPLY", on, window), 2.5)})
        add = nb.new("ShaderNodeAddShader")
        nb.link(shader, add.inputs[0])
        nb.link(em.outputs[0], add.inputs[1])
        shader = add.outputs[0]
    nb.link(shader, out.inputs[0])
    return mat


@cached
def fire(name="Fire"):
    mat, nb, out = _new(name)
    tc = nb.texcoord().outputs["Generated"]
    z = nb.separate(tc)[2]
    n = nb.noise(tc, scale=6.0, detail=4)
    col = nb.ramp(nb.math("SUBTRACT", n.outputs["Fac"], nb.math("MULTIPLY", z, 0.4)),
                  [(0.1, (0.6, 0.08, 0.0)), (0.4, (1.0, 0.35, 0.05)), (0.7, (1.0, 0.8, 0.4))])
    em = nb.new("ShaderNodeEmission", inputs={"Color": col, "Strength": 25.0})
    transp = nb.new("ShaderNodeBsdfTransparent")
    mixs = nb.new("ShaderNodeMixShader")
    nb.set(mixs.inputs[0], nb.math("GREATER_THAN", n.outputs["Fac"], nb.math("ADD", 0.35, nb.math("MULTIPLY", z, 0.3))))
    nb.link(transp.outputs[0], mixs.inputs[1])
    nb.link(em.outputs[0], mixs.inputs[2])
    nb.link(mixs.outputs[0], out.inputs[0])
    return mat


@cached
def raindrop(name="Rain"):
    mat, nb, out = _new(name)
    bsdf = _principled(nb, color=(0.9, 0.95, 1.0), rough=0.1, transmission=1.0, ior=1.33, alpha=0.35)
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def snowflake(name="Snow"):
    mat, nb, out = _new(name)
    bsdf = _principled(nb, color=(0.95, 0.96, 1.0), rough=0.6, sss=0.5)
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def feathers(color=(0.3, 0.3, 0.28), variation=0.25, iridescent=False, name="Feathers"):
    """Piumaggio: colore a chiazze, riflesso morbido (sheen) e, per la testa del germano, iridescenza (thin film)."""
    mat, nb, out = _new(name)
    tc = nb.texcoord().outputs["Object"]
    streaks = nb.noise(nb.vmath("MULTIPLY", tc, (8.0, 30.0, 30.0)), scale=4.0, detail=6)
    n = nb.noise(tc, scale=12.0, detail=4)
    col = nb.ramp(streaks.outputs["Fac"], [(0.35, tuple(c * (1 - variation) for c in color)), (0.65, tuple(min(1, c * (1 + variation)) for c in color))])
    bsdf = _principled(nb, color=col, rough=0.45 if iridescent else 0.7, sheen=0.6, coat=0.4 if iridescent else 0.0,
                       normal=nb.bump(n.outputs["Fac"], strength=0.25, distance=0.005))
    if iridescent:
        nb.set(bsdf.inputs["Thin Film Thickness"], 420.0)
        nb.set(bsdf.inputs["Thin Film IOR"], 1.6)
        nb.set(bsdf.inputs["Specular IOR Level"], 0.9)
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def fish_scales(base=(0.9, 0.25, 0.02), name="Fish"):
    mat, nb, out = _new(name)
    tc = nb.texcoord().outputs["Object"]
    vor = nb.voronoi(nb.vmath("MULTIPLY", tc, (1.0, 2.0, 2.0)), scale=60.0)
    patches = nb.noise(tc, scale=4.0, detail=3)
    obj_rand = nb.new("ShaderNodeObjectInfo").outputs["Random"]
    white = nb.math("GREATER_THAN", nb.math("ADD", patches.outputs["Fac"], nb.math("MULTIPLY", obj_rand, 0.3)), 0.62)
    col = nb.mix(white, base, (0.85, 0.82, 0.78))
    bsdf = _principled(nb, color=col, rough=0.3, metal=0.25, coat=0.6,
                       normal=nb.bump(vor.outputs["Distance"], strength=0.3, distance=0.002))
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def lilypad(name="LilyPad"):
    mat, nb, out = _new(name)
    tc = nb.texcoord().outputs["Object"]
    veins = nb.new("ShaderNodeTexWave", wave_type="RINGS", wave_profile="SAW")
    nb.set(veins.inputs["Vector"], tc)
    nb.set(veins.inputs["Scale"], 4.0)
    nb.set(veins.inputs["Distortion"], 2.0)
    n = nb.noise(tc, scale=6.0, detail=4)
    col = nb.ramp(n.outputs["Fac"], [(0.3, (0.04, 0.1, 0.02)), (0.7, (0.12, 0.2, 0.04))])
    col = nb.mix(nb.math("MULTIPLY", nb.math("POWER", n.outputs["Fac"], 4.0), 1.5), col, (0.3, 0.12, 0.05))
    bsdf = _principled(nb, color=col, rough=0.25, sss=0.2, coat=0.5,
                       normal=nb.bump(veins.outputs["Fac"], strength=0.15, distance=0.002))
    nb.link(bsdf.outputs[0], out.inputs[0])
    return mat


@cached
def glow_bug(name="Firefly"):
    """Emissione modulata dal colore dell'oggetto (animato): ogni insetto pulsa con il suo ritmo."""
    mat, nb, out = _new(name)
    info = nb.new("ShaderNodeObjectInfo")
    r = nb.separate(info.outputs["Color"])[0]
    strength = nb.math("MULTIPLY", nb.math("MAXIMUM", nb.math("SUBTRACT", r, 0.35), 0.0), 220.0)
    em = nb.new("ShaderNodeEmission", inputs={"Color": (1.0, 0.85, 0.35), "Strength": strength})
    nb.link(em.outputs[0], out.inputs[0])
    return mat
