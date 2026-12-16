"""Movimenti di macchina: traiettorie con easing, fuoco sul soggetto e leggero "camera a mano"."""

from __future__ import annotations

import math
import random

import bpy
from mathutils import Vector

from ..schema import Shot
from .props import _fcurve, all_fcurves
from .terrain import Terrain


def _ease(t: float) -> float:
    return t * t * (3 - 2 * t)


def path_points(shot: Shot, terrain: Terrain, target_base: float, samples: int = 7):
    """Restituisce [(pos_camera, pos_target)] campionati lungo l'inquadratura (t in 0..1)."""
    c = shot.camera
    k = c.intensity
    pts = []
    for i in range(samples):
        t = _ease(i / (samples - 1))
        ang, dist, hgt = c.angle_deg, c.distance, c.height
        tx_off, tz = 0.0, c.target_height
        lateral = 0.0
        m = c.movement
        if m == "dolly_in":
            dist *= 1 - 0.45 * k * t
        elif m == "dolly_out":
            dist *= 1 + 0.9 * k * t
        elif m == "orbit_left":
            ang -= 70 * k * t
        elif m == "orbit_right":
            ang += 70 * k * t
        elif m in ("pan_left", "pan_right"):
            sgn = -1 if m == "pan_left" else 1
            tx_off = sgn * dist * 0.35 * k * (t - 0.5) * 2
        elif m == "crane_up":
            hgt += dist * 0.55 * k * t
            tz += dist * 0.08 * k * t
        elif m == "crane_down":
            hgt += dist * 0.55 * k * (1 - t)
            tz += dist * 0.08 * k * (1 - t)
        elif m == "flyover":
            dist *= 1 - 0.5 * k * t
            hgt *= 1 - 0.45 * k * t
            ang += 12 * k * t
        elif m == "tracking":
            lateral = dist * 0.5 * k * (t - 0.5) * 2
            tx_off = lateral * 0.45
        a = math.radians(ang)
        fwd = Vector((-math.sin(a), math.cos(a), 0.0))  # dalla camera verso il soggetto
        right = Vector((math.cos(a), math.sin(a), 0.0))
        cam_xy = -fwd * dist + right * lateral
        tgt_xy = right * tx_off
        ground = terrain.surface(cam_xy.x, cam_xy.y)
        cam = Vector((cam_xy.x, cam_xy.y, ground + hgt))
        # evita che la camera entri nel terreno lungo la traiettoria
        for f in (0.25, 0.5, 0.75):
            p = cam_xy.lerp(tgt_xy, f)
            g = terrain.surface(p.x, p.y)
            cam.z = max(cam.z, g + 0.6)
        tgt = Vector((tgt_xy.x, tgt_xy.y, target_base + tz))
        pts.append((t, cam, tgt))
    return pts


def make_camera(shot: Shot, index: int, frame_start: int, frame_end: int, terrain: Terrain, target_base: float, aspect_wide: bool):
    scene = bpy.context.scene
    data = bpy.data.cameras.new(f"Cam{index:02d}")
    data.lens = shot.camera.lens_mm
    data.sensor_width = 36.0
    data.clip_start = 0.1
    data.clip_end = 30000.0
    cam = bpy.data.objects.new(f"Shot{index:02d}", data)
    scene.collection.objects.link(cam)
    target = bpy.data.objects.new(f"Target{index:02d}", None)
    scene.collection.objects.link(target)

    pts = path_points(shot, terrain, target_base)
    span = frame_end - frame_start
    for i, (_, p, g) in enumerate(pts):
        frame = frame_start + round(span * i / (len(pts) - 1))
        cam.location = p
        cam.keyframe_insert("location", frame=frame)
        target.location = g
        target.keyframe_insert("location", frame=frame)
    # estende il movimento oltre i bordi (per il motion blur dei fotogrammi estremi)
    for obj in (cam, target):
        for fc in all_fcurves(obj):
            fc.extrapolation = "LINEAR"
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"
                kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"

    con = cam.constraints.new("TRACK_TO")
    con.target = target
    con.track_axis = "TRACK_NEGATIVE_Z"
    con.up_axis = "UP_Y"

    # profondita' di campo: fuoco sul punto inquadrato
    data.dof.use_dof = True
    data.dof.focus_object = target
    data.dof.aperture_fstop = shot.camera.fstop
    data.dof.aperture_blades = 7

    # camera a mano: micro-movimenti organici, piu' marcati con le focali lunghe
    rng = random.Random(index * 13 + 1)
    amp = 0.0025 * (shot.camera.lens_mm / 35.0) ** 0.5
    # il vincolo TRACK_TO governa la rotazione: il tremolio si applica al punto inquadrato
    for axis in range(3):
        fc = _fcurve(target, "location", axis)
        if fc is not None:
            mod = fc.modifiers.new("NOISE")
            mod.strength = (pts[0][1] - pts[0][2]).length * amp * 1.4
            mod.scale = 30.0 + axis * 7
            mod.phase = rng.uniform(0, 1000)

    marker = scene.timeline_markers.new(f"S{index:02d}", frame=frame_start)
    marker.camera = cam
    return cam, pts
