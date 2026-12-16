"""«La barca vuota»: short animato 2D verticale (9:16, 50 s) tratto dalla parabola zen.

Il film e' descritto da funzioni del tempo t (secondi): ogni inquadratura disegna il proprio
mondo con Skia, e le inquadrature si fondono con dissolvenze morbide.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
import skia

from .grafica import (ITALIC_FONT, TITLE_FONT, clamp, color, draw_text, ellipse, fill, grain_image,
                      lerp, linear, mix, radial, ramp, smooth, smooth_path, stroke, window, wobble)

W, H = 1080, 1920
DURATA = 50.0
TITOLO = "La barca vuota"

# ------------------------------------------------------------------ sceneggiatura

@dataclass
class Scena:
    numero: int
    inizio: float
    fine: float
    voce: str
    voce_da: float               # quando parte la voce (secondi dall'inizio del film)
    testo: str = ""
    testo_da: float = 0.0
    testo_a: float = 0.0


SCENE = [
    Scena(1, 0.0, 6.0, "Un uomo navigava tranquillo, al calare della sera.", 1.0,
          TITOLO, 0.7, 5.4),
    Scena(2, 6.0, 13.0, "A un tratto, un'altra barca apparve dalla corrente. "
          "Veniva dritta verso di lui.", 6.6),
    Scena(3, 13.0, 21.0, "Gridò, agitò le braccia: «Attento! Spostati!»", 13.7,
          "Perché non ti sposti?", 15.4, 20.8),
    Scena(4, 21.0, 27.0, "La barca lo urtò. E la rabbia esplose.", 22.5),
    Scena(5, 27.0, 35.0, "Ma quando guardò meglio, vide che era vuota. Nessuno la guidava. "
          "Era solo la corrente.", 27.7),
    Scena(6, 35.0, 43.0, "La rabbia era ancora lì. Ma non aveva più dove andare. "
          "E così, guardandola, si dissolse.", 35.6,
          "A volte non c'è nessuno da incolpare.", 37.0, 42.9),
    Scena(7, 43.0, 50.0, "La barca può urtarti. Ma non sei obbligato a portartela dietro.", 43.8,
          "Svuota la tua barca.", 45.6, 50.0),
]

URTO = 21.8          # istante dell'urto tra le barche

# ------------------------------------------------------------------ palette (crepuscolo pastello)

def palette(t: float) -> dict:
    """Da tramonto pesca a crepuscolo viola e rosa, lentamente lungo tutto il film."""
    p = 0.08 + 0.27 * ramp(t, 0, 36) + 0.65 * ramp(t, 41, 49.5)
    return {
        "sky_top": mix("#B6A5DA", "#7563B0", p),
        "sky_mid": mix("#F2B8B5", "#D493C2", p),
        "sky_low": mix("#FFD9B6", "#F6B5C6", p),
        "sun": mix("#FFF2D8", "#FFE1E6", p),
        "water_top": mix("#F4C8BC", "#DDA4CB", p),
        "water_bot": mix("#8DA3D0", "#6763A6", p),
        "hill_far": mix("#C8B1D8", "#9B88C4", p),
        "hill_near": mix("#AC96CB", "#7F6DAF", p),
        "shine": mix("#FFF6EA", "#FFE9F1", p),
        "bank": mix("#B9D0B3", "#A9B4C9", p),
        "bank_dark": mix("#9DBB9E", "#8E9CB9", p),
        "p": p,
    }


WOOD = "#C99872"
WOOD_DARK = "#A3765A"
WOOD_LIGHT = "#E3BC94"
WOOD_EMPTY = "#BFA088"
SHIRT = "#86AFA6"
SHIRT_DARK = "#6E978F"
PANTS = "#7484AE"
SKIN = "#F2C7A5"
SKIN_DARK = "#DFA886"
HAIR = "#5B4757"
MOUTH = "#7A4552"
ANGER = "#E46E7C"

HZ = 880.0           # orizzonte nelle inquadrature laterali
WATERLINE = 1240.0   # linea di galleggiamento della barca dell'uomo
MAN_X0 = 380.0

_rng = np.random.default_rng(11)
CLOUDS = [(float(_rng.uniform(-600, 1800)), float(_rng.uniform(140, 700)),
           float(_rng.uniform(220, 460)), float(_rng.uniform(34, 70)),
           float(_rng.uniform(4, 10))) for _ in range(9)]
DASHES = [(float(_rng.uniform(0, 1)), float(_rng.uniform(-800, 2200)), float(_rng.uniform(0.6, 1.4)),
           float(_rng.uniform(0, 6.28))) for _ in range(150)]
STREAKS = [(float(_rng.uniform(170, 910)), float(_rng.uniform(0, 2400)), float(_rng.uniform(40, 150)),
            float(_rng.uniform(0.5, 1.2))) for _ in range(90)]
BUSHES = [(float(side), float(_rng.uniform(0, 2600)), float(_rng.uniform(40, 110)))
          for side in (-1, 1) for _ in range(14)]
LEAVES = [(float(_rng.uniform(260, 820)), float(_rng.uniform(0, 2400)), float(_rng.uniform(0, 6.28)))
          for _ in range(7)]
STARS = [(float(_rng.uniform(-300, 1500)), float(_rng.uniform(-200, 520)), float(_rng.uniform(1.5, 3.4)),
          float(_rng.uniform(0, 6.28))) for _ in range(40)]
SMOKE = [(float(_rng.uniform(35.4, 40.6)), float(_rng.uniform(-26, 26)), float(_rng.uniform(0, 6.28)),
          float(_rng.uniform(0.8, 1.25))) for _ in range(46)]
DROPS = [(float(_rng.uniform(-1, 1)), float(_rng.uniform(0.5, 1.0)), float(_rng.uniform(4, 9)))
         for _ in range(30)]


# ------------------------------------------------------------------ l'uomo: posa ed espressione

@dataclass
class Posa:
    lean: float = 0.0        # radianti: <0 sdraiato all'indietro, >0 in avanti
    arms: str = "rest"       # rest | wave | rim
    wave: float = 0.0        # intensita' del gesticolare (0-1)
    eyes: float = 1.0        # 0 chiusi, 1 aperti
    anger: float = 0.0
    surprise: float = 0.0
    smile: float = 0.0
    shout: float = 0.0       # bocca aperta che grida
    breath: float = 0.0      # respiro profondo (spalle)


def posa_laterale(t: float) -> Posa:
    p = Posa()
    up = ramp(t, 9.0, 10.6)
    p.lean = lerp(-0.42, 0.06, up)
    p.eyes = ramp(t, 8.9, 9.3)
    p.smile = 0.35 * (1 - ramp(t, 8.8, 9.6))
    wave_on = ramp(t, 13.6, 14.2) * (1 - ramp(t, 21.2, 21.9))
    if wave_on > 0:
        p.arms, p.wave = "wave", wave_on
    p.shout = wave_on * (0.55 + 0.45 * abs(math.sin(t * 5.3)))
    p.anger = 0.25 * ramp(t, 13.2, 14.5) + 0.5 * ramp(t, 15, 20.5) + 0.25 * ramp(t, URTO, URTO + 0.5)
    if t >= URTO:
        p.shout = 0.0
    # scena 6: la rabbia lo attraversa e svanisce
    if t >= 34.5:
        p.anger = 0.45 * (1 - ramp(t, 35.5, 40.5))
        p.eyes = lerp(0.75, 0.45, ramp(t, 37, 40))
        p.smile = 0.15 * ramp(t, 40, 42.5)
    # scena 7: sorride, mani sul bordo
    if t >= 42.6:
        p.arms = "rim"
        p.anger = 0.0
        p.eyes = lerp(0.45, 0.85, ramp(t, 43.0, 44.0))
        p.smile = lerp(0.15, 0.85, ramp(t, 43.2, 44.6))
    return p


def posa_primo_piano(t: float) -> Posa:
    p = Posa(eyes=1.0)
    if t < 29.5:     # scena 4: viso contratto
        p.anger = 1.0
        p.eyes = 0.75
    else:            # scena 5: la rabbia si scioglie in stupore
        p.anger = 0.75 * (1 - ramp(t, 30.8, 33.6))
        p.surprise = ramp(t, 30.6, 31.4) * (1 - 0.55 * ramp(t, 33.2, 35.6))
        p.eyes = 1.0
        p.smile = 0.12 * ramp(t, 34.2, 35.8)
        p.breath = math.sin(clamp((t - 33.9) / 1.9) * math.pi)
    return p


# ------------------------------------------------------------------ il mondo visto di lato

def draw_sky(c: skia.Canvas, pal: dict, t: float, x0=-800, x1=2000) -> None:
    c.drawRect(skia.Rect.MakeLTRB(x0, -1600, x1, HZ + 2),
               linear((0, -200), (0, HZ), [pal["sky_top"], pal["sky_mid"], pal["sky_low"]], [0, 0.62, 1]))
    # sole basso che scende
    sx, sy = 770.0, 790.0 + 150.0 * ramp(t, 4, 50)
    c.drawCircle(sx, sy, 520, radial((sx, sy), 520, [pal["sky_low"], pal["sky_low"]], [0.75, 0.0]))
    c.drawCircle(sx, sy, 150, fill(pal["sun"], 0.45, blur=40))
    c.drawCircle(sx, sy, 66, fill(pal["sun"], 0.95, blur=1.5))
    # stelle (solo verso la fine)
    star_a = ramp(t, 44.5, 49.5)
    if star_a > 0:
        for x, y, r, ph in STARS:
            c.drawCircle(x, y, r, fill("#FFF6FB", star_a * (0.45 + 0.35 * math.sin(t * 2 + ph)), blur=0.6))
    # nuvole morbide
    for x, y, w, h, sp in CLOUDS:
        cx = ((x + t * sp + 900) % 2600) - 900
        ca = mix(pal["sky_mid"], "#FFFFFF", 0.28)
        c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(cx, y, w, h), h / 2, h / 2), fill(ca, 0.5, blur=5))
        c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(cx + w * 0.18, y - h * 0.45, w * 0.5, h),
                                          h / 2, h / 2), fill(ca, 0.42, blur=5))
        c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(cx + w * 0.05, y + h * 0.55, w * 0.9, h * 0.35),
                                          h / 5, h / 5), fill(pal["sky_low"], 0.35, blur=4))


def draw_hills(c: skia.Canvas, pal: dict, x0=-800, x1=2000) -> None:
    for layer, (col_, amp, base, ph) in enumerate(((pal["hill_far"], 70, HZ - 30, 0.3),
                                                   (pal["hill_near"], 42, HZ - 4, 2.1))):
        pts = [(x0, HZ + 4)]
        for i in range(25):
            x = x0 + (x1 - x0) * i / 24
            y = base - amp * (0.55 + 0.45 * math.sin(x / 260 + ph) * math.sin(x / 610 + ph * 2))
            pts.append((x, y))
        pts.append((x1, HZ + 4))
        path = smooth_path(pts, closed=False)
        path.lineTo(x1, HZ + 6)
        path.lineTo(x0, HZ + 6)
        path.close()
        c.drawPath(path, fill(col_, 1.0))


def draw_water(c: skia.Canvas, pal: dict, t: float, agit: float, x0=-800, x1=2000) -> None:
    c.drawRect(skia.Rect.MakeLTRB(x0, HZ, x1, 3400),
               linear((0, HZ), (0, HZ + 1150), [pal["water_top"], pal["water_bot"]]))
    # bagliore del sole sull'acqua
    sx = 770.0
    for i in range(16):
        y = HZ + 10 + (i ** 1.55) * 9
        w = (70 - i * 3.2) * (0.7 + 0.3 * math.sin(t * 2.3 + i * 1.7))
        c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(sx - w / 2 + 8 * math.sin(t + i), y, w, 4 + i * 0.35),
                                          3, 3), fill(pal["shine"], 0.55 - i * 0.025, blur=1.2))
    # increspature: trattini chiari che scorrono con la corrente (da destra a sinistra)
    ink = mix(pal["water_top"], "#FFFFFF", 0.45)
    for depth, xx, length, ph in DASHES:
        y = HZ + 8 + (depth ** 1.7) * 1500
        persp = 0.25 + 1.6 * depth
        span = x1 - x0
        x = x0 + ((xx - x0 - t * 22 * persp) % span)
        amp = 2.0 + 6.0 * agit * persp
        yy = y + amp * math.sin(t * (1.6 + agit * 1.8) + ph)
        L = length * (18 + 55 * persp) * (0.8 + 0.5 * agit)
        c.drawLine(x, yy, x + L, yy, stroke(ink, 1.6 + 2.2 * persp, a=0.22 + 0.28 * agit))


def boat_hull_path() -> skia.Path:
    p = skia.Path()
    p.moveTo(-172, -42)
    p.quadTo(0, -34, 184, -68)
    p.cubicTo(172, -32, 142, 12, 82, 18)
    p.lineTo(-112, 18)
    p.cubicTo(-152, 16, -170, -6, -172, -42)
    p.close()
    return p


HULL = boat_hull_path()


def draw_ripples(c: skia.Canvas, x: float, y: float, s: float, t: float, strength: float, pal: dict,
                 seed: float = 0.0) -> None:
    ink = mix(pal["water_top"], "#FFFFFF", 0.55)
    for k in range(3):
        ph = ((t * 0.55 + k / 3 + seed) % 1.0)
        rx = (200 + 260 * ph) * s
        ry = (16 + 30 * ph) * s
        c.drawOval(ellipse(x, y + 10 * s, rx, ry), stroke(ink, 2.6 * s, a=strength * 0.5 * (1 - ph)))


def draw_man_side(c: skia.Canvas, p: Posa, t: float) -> None:
    """L'uomo seduto nella barca, di profilo verso destra (coordinate locali della barca)."""
    hip = (-34.0, -38.0)
    lean = p.lean + 0.03 * p.breath
    d = (math.sin(lean), -math.cos(lean))
    sh = (hip[0] + d[0] * 112, hip[1] + d[1] * 112)
    head = (sh[0] + d[0] * 44 + 6, sh[1] + d[1] * 44)

    def arm(near: bool):
        shade = SHIRT if near else SHIRT_DARK
        skin = SKIN if near else SKIN_DARK
        off = 0 if near else -8
        if p.arms == "wave":
            sw = math.sin(t * 8.5 + (0 if near else 1.9))
            elbow = (sh[0] + off + 44 + 10 * sw, sh[1] - 50)
            hand = (elbow[0] + 22 + 26 * sw * p.wave, elbow[1] - 56 - 8 * sw)
        elif p.arms == "rim":
            elbow = (sh[0] + 38 + off, sh[1] + 48)
            hand = (elbow[0] + 46, -46.0)
        else:
            elbow = (sh[0] + 30 + off, sh[1] + 56)
            hand = (elbow[0] + 46, elbow[1] + 4)
        c.drawLine(sh[0] + off, sh[1] + 6, *elbow, stroke(shade, 24))
        c.drawLine(*elbow, *hand, stroke(shade, 21))
        c.drawCircle(*hand, 11.5, fill(skin))

    arm(False)
    # coscia e ginocchio che spunta oltre il bordo
    knee = (hip[0] + 82, hip[1] - 22)
    c.drawLine(*hip, *knee, stroke(PANTS, 42))
    c.drawLine(*knee, knee[0] + 18, 10, stroke(PANTS, 36))
    # busto
    c.drawLine(hip[0], hip[1], sh[0], sh[1] + 8, stroke(SHIRT, 62))
    # collo e testa
    c.drawLine(sh[0] + 2, sh[1], head[0] - 4, head[1] + 12, stroke(SKIN_DARK, 22))
    c.drawCircle(head[0] - 7, head[1] - 7, 38, fill(HAIR))
    c.drawCircle(head[0] + 3, head[1] + 2, 35, fill(SKIN))
    c.drawCircle(head[0] + 3, head[1] - 22, 30, fill(HAIR))          # frangia/capelli sopra
    c.save()
    c.clipPath(_circle_path(head[0] + 3, head[1] + 2, 35), doAntiAlias=True)
    c.drawRect(skia.Rect.MakeLTRB(head[0] - 40, head[1] - 60, head[0] + 60, head[1] - 22), fill(HAIR))
    if p.anger > 0:
        c.drawCircle(head[0] + 14, head[1] + 10, 40, fill(ANGER, 0.35 * p.anger, blur=8))
    c.restore()
    c.drawOval(ellipse(head[0] - 8, head[1] + 4, 7, 10), fill(SKIN_DARK))              # orecchio
    c.drawCircle(head[0] + 37, head[1] + 4, 7, fill(SKIN))                              # naso
    # occhio
    ex, ey = head[0] + 20, head[1] - 4
    if p.eyes < 0.25:
        path = skia.Path()
        path.moveTo(ex - 7, ey)
        path.quadTo(ex, ey + 5, ex + 7, ey)
        c.drawPath(path, stroke(HAIR, 3))
    else:
        c.drawOval(ellipse(ex, ey, 4.5, 5.5 * p.eyes * (1 + 0.35 * p.surprise)), fill(HAIR))
    # sopracciglio
    by = ey - 13 - 5 * p.surprise
    c.drawLine(ex - 10, by - 4 * p.anger, ex + 9, by + 5 * p.anger, stroke(HAIR, 4))
    # bocca
    mx, my = head[0] + 26, head[1] + 19
    if p.shout > 0.05:
        c.drawOval(ellipse(mx, my, 7 + 2 * p.shout, 4 + 8 * p.shout), fill(MOUTH))
    else:
        curve = 6 * p.smile - 5 * p.anger
        path = skia.Path()
        path.moveTo(mx - 9, my - curve * 0.3)
        path.quadTo(mx - 1, my + curve, mx + 7, my - curve * 0.6)
        c.drawPath(path, stroke(MOUTH, 3.2))
    arm(True)


def _circle_path(x, y, r) -> skia.Path:
    p = skia.Path()
    p.addCircle(x, y, r)
    return p


def draw_boat_side(c: skia.Canvas, x: float, y: float, s: float, facing: int, tilt: float,
                   wood: str, pal: dict, t: float, man: Posa | None = None) -> None:
    c.save()
    c.translate(x, y)
    c.rotate(tilt)
    c.scale(s * facing, s)
    # riflesso
    c.save()
    c.clipRect(skia.Rect.MakeLTRB(-400, 6, 400, 400))
    c.scale(1, -0.75)
    c.translate(0, -26)
    c.drawPath(HULL, fill(mix(wood, pal["water_bot"], 0.55), 0.45, blur=5))
    c.restore()
    if man is not None:
        draw_man_side(c, man, t)
    # scafo (la parte sotto la linea d'acqua e' coperta dall'acqua)
    c.save()
    c.clipRect(skia.Rect.MakeLTRB(-400, -400, 400, 9))
    c.drawPath(HULL, linear((0, -60), (0, 20), [mix(wood, "#FFFFFF", 0.12), mix(wood, WOOD_DARK, 0.6)]))
    plank = skia.Path()
    plank.moveTo(-160, -12)
    plank.quadTo(0, -6, 168, -36)
    c.drawPath(plank, stroke(WOOD_DARK, 3.2, a=0.55))
    gun = skia.Path()
    gun.moveTo(-170, -41)
    gun.quadTo(0, -33, 183, -67)
    c.drawPath(gun, stroke(mix(wood, WOOD_DARK, 0.7), 9))
    c.restore()
    # schiuma alla linea d'acqua
    c.drawLine(-150, 9, 120, 9, stroke(mix(pal["water_top"], "#FFFFFF", 0.6), 4, a=0.5, blur=1.5))
    c.restore()


def empty_boat_state(t: float) -> tuple[float, float, float, float]:
    """(x, y, scala, inclinazione) della barca vuota lungo tutto il film."""
    if t < URTO:
        u = clamp((t - 6.2) / (URTO - 6.2)) ** 1.7       # sempre piu' veloce
        y = lerp(HZ + 22, WATERLINE, u)
        x = lerp(706, 746, u)
        s = (y - HZ) / (WATERLINE - HZ)
        return x, y, max(s, 0.06), 0.0
    k = t - URTO
    if t < 42.6:
        bounce = 34 * math.sin(clamp(k / 1.4) * math.pi) * math.exp(-k * 0.6)
        x = 746 + bounce + 30 * ramp(t, 23, 40)
        return x, WATERLINE + 4, 1.0, -2.2 * math.exp(-k * 0.9) * math.sin(k * 5) + 1.5 * ramp(t, 23, 30)
    # scena 7: la corrente la porta via, alle spalle dell'uomo
    u = ramp(t, 42.6, 50.5)
    y = lerp(WATERLINE + 4, HZ + 120, u)
    x = lerp(776, -80, u ** 1.2)
    s = 0.25 + 0.75 * (y - HZ) / (WATERLINE - HZ)
    return x, y, s, 1.5 * (1 - u)


def man_boat_x(t: float) -> float:
    return MAN_X0 + 230 * ramp(t, 43.6, 51.5) ** 1.1


def agitation(t: float) -> float:
    a = 0.25 + 0.75 * ramp(t, 13, 21.6) + 0.6 * window(t, URTO, URTO + 3.5, 0.2)
    return clamp(a * (1 - 0.85 * ramp(t, 35.5, 42)))


def draw_world_side(c: skia.Canvas, t: float, pal: dict, man: Posa, show_smoke: bool = False) -> None:
    agit = agitation(t)
    draw_sky(c, pal, t)
    draw_hills(c, pal)
    draw_water(c, pal, t, agit)

    ex, ey, es, etilt = empty_boat_state(t)
    mx = man_boat_x(t)
    jolt = 0.0
    if t >= URTO:
        k = t - URTO
        jolt = -4.5 * math.exp(-k * 1.8) * math.sin(k * 11)
    bob_m = 3 * math.sin(t * 1.3) * (1 + agit)
    bob_e = 3 * math.sin(t * 1.1 + 1.3) * (1 + agit)

    behind = ey < WATERLINE - 4
    if behind:   # la barca vuota e' piu' lontana: va disegnata prima
        draw_ripples(c, ex, ey + bob_e, es, t, 0.35 + 0.5 * agit, pal, 0.4)
        draw_boat_side(c, ex, ey + bob_e, es, -1, etilt, WOOD_EMPTY, pal, t)
    draw_ripples(c, mx, WATERLINE + bob_m, 1.0, t, 0.3 + 0.55 * agit, pal)
    draw_boat_side(c, mx, WATERLINE + bob_m, 1.0, 1, 0.8 * math.sin(t * 0.9) + jolt, WOOD, pal, t, man)
    if not behind:
        draw_ripples(c, ex, ey + bob_e, es, t, 0.35 + 0.5 * agit, pal, 0.4)
        draw_boat_side(c, ex, ey + bob_e, es, -1, etilt - jolt * 0.6, WOOD_EMPTY, pal, t)

    # spruzzi all'urto
    k = t - URTO
    if 0 <= k < 1.1:
        bx, by = MAN_X0 + 176, WATERLINE - 40
        for dx, up, r in DROPS:
            px = bx + dx * 260 * k
            py = by - up * 520 * k + 900 * k * k
            if py < WATERLINE + 20:
                c.drawCircle(px, py, r * (1 - k * 0.5), fill(mix(pal["water_top"], "#FFFFFF", 0.6), 0.8 * (1 - k)))

    if show_smoke:
        draw_smoke(c, t, mx, WATERLINE + bob_m, man)
    draw_foreground(c, t, pal)


PADS = [(90, 1600, 1.0), (930, 1720, 1.25), (250, 1860, 1.4), (760, 1520, 0.8), (1250, 1640, 1.0),
        (-260, 1700, 1.1)]
REEDS = [(-60, 0.0), (-20, 1.0), (30, 2.1), (75, 0.6), (1010, 1.7), (1060, 2.6), (1110, 0.3), (1160, 1.2)]


def draw_foreground(c: skia.Canvas, t: float, pal: dict) -> None:
    """Ninfee e canne vicine: riempiono il basso dell'inquadratura verticale."""
    leaf = mix("#9CC3A8", pal["water_bot"], 0.25)
    for x, y, s in PADS:
        x += 8 * math.sin(t * 0.5 + y)
        c.save()
        c.translate(x, y)
        c.scale(s, s)
        c.drawOval(ellipse(0, 8, 92, 26), fill(pal["water_bot"], 0.35, blur=6))
        pad = skia.Path()
        pad.addArc(ellipse(0, 0, 90, 28), 20, 320)
        pad.lineTo(0, 0)
        pad.close()
        c.drawPath(pad, fill(leaf))
        c.drawPath(pad, stroke(mix(leaf, "#FFFFFF", 0.3), 2.5, a=0.6))
        if s > 0.95:
            for k in range(5):
                ang = -math.pi / 2 + (k - 2) * 0.42
                c.drawOval(ellipse(math.cos(ang) * 14 - 20, -14 + math.sin(ang) * 14, 11, 16),
                           fill(mix("#F6C6D4", "#FFFFFF", 0.3 * (k % 2))))
            c.drawCircle(-20, -20, 7, fill("#FBE3A6"))
        c.restore()
    reed = mix(pal["hill_near"], "#4D5F6E", 0.35)
    for x, ph in REEDS:
        sway = 14 * wobble(ph, t, 0.35)
        top = (x + sway + 30 * math.sin(ph), 1380 + 90 * math.sin(ph * 3))
        p = skia.Path()
        p.moveTo(x, 2100)
        p.quadTo(x + 6, 1700, *top)
        c.drawPath(p, stroke(reed, 7, a=0.9))
        c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(top[0] - 9, top[1] + 30, 18, 70), 9, 9),
                    fill(mix(reed, "#7A5A4F", 0.5)))


def draw_smoke(c: skia.Canvas, t: float, bx: float, by: float, man: Posa) -> None:
    """La rabbia esce dall'uomo come fumo e si dissolve nell'aria."""
    fade = 1 - ramp(t, 40.5, 43.0)
    if fade <= 0:
        return
    ox, oy = bx - 20, by - 140
    for born, dx, ph, sz in SMOKE:
        age = (t - born) / 3.6
        if age <= 0 or age >= 1:
            continue
        a = math.sin(age * math.pi) ** 1.3 * fade * 0.55
        x = ox + dx + 36 * math.sin(age * 5 + ph) * age
        y = oy - 300 * age ** 0.85
        r = (16 + 70 * age) * sz
        col_ = mix(ANGER, "#C9B5E6", age ** 0.8)
        c.drawCircle(x, y, r, fill(col_, a, blur=10 + 18 * age))


# ------------------------------------------------------------------ scena 1: vista dall'alto

def draw_topdown(c: skia.Canvas, t: float) -> None:
    pal = palette(t)
    flow = t * 46.0       # la barca risale piano: il mondo scorre verso il basso
    c.drawRect(skia.Rect.MakeLTRB(-300, -300, W + 300, H + 300), fill(pal["bank"]))

    def edge(y, side):
        base = 210 if side < 0 else 870
        return base + side * (26 * math.sin((y - flow) / 330) + 14 * math.sin((y - flow) / 120 + 1.3))

    for side, y0, r in BUSHES:
        y = ((y0 + flow) % 2600) - 300
        x = edge(y, side) + side * (70 + r)
        for k, (ox, oy, rr) in enumerate(((0, 0, 1.0), (side * 0.55, -0.5, 0.75), (side * 0.35, 0.6, 0.7))):
            c.drawCircle(x + ox * r, y + oy * r, r * rr, fill(pal["bank_dark"], 0.85, blur=3))
        c.drawCircle(x - side * r * 0.2, y - r * 0.3, r * 0.45, fill(mix(pal["bank"], "#FFFFFF", 0.25), 0.5, blur=12))

    ys = [-300 + i * 80 for i in range(33)]
    pts = [(edge(y, -1), y) for y in ys] + [(edge(y, 1), y) for y in reversed(ys)]
    river = smooth_path(pts, closed=True)
    c.drawPath(river, linear((0, -100), (0, H + 100), [pal["water_top"], mix(pal["water_top"], pal["water_bot"], 0.55),
                                                       pal["water_bot"]], [0, 0.45, 1]))
    c.save()
    c.clipPath(river, doAntiAlias=True)
    # riflesso del cielo e del sole
    c.drawCircle(700, 520, 360, radial((700, 520), 360, [pal["shine"], pal["shine"]], [0.55, 0.0]))
    ink = mix(pal["water_top"], "#FFFFFF", 0.5)
    for x, y0, L, a in STREAKS:
        y = ((y0 + flow * 1.25) % 2400) - 250
        c.drawLine(x, y, x + 3 * math.sin(y / 90), y + L, stroke(ink, 3, a=0.28 * a))
    for x, y0, ph in LEAVES:
        y = ((y0 + flow * 1.2) % 2400) - 250
        c.save()
        c.translate(x + 20 * math.sin(t * 0.7 + ph), y)
        c.rotate(math.degrees(ph + t * 0.3))
        c.drawOval(ellipse(0, 0, 16, 7), fill("#9DBE97", 0.85))
        c.restore()
    c.restore()
    c.drawPath(river, stroke(mix(pal["bank"], "#FFFFFF", 0.35), 6, a=0.7))

    bx, by = 540.0, 1150.0 + 12 * math.sin(t * 0.8)
    # scia a V e cerchi d'acqua
    for k in range(7):
        ph = (t * 0.6 + k / 7) % 1.0
        spread = 40 + 330 * ph
        yy = by + 240 + 620 * ph
        a = 0.45 * (1 - ph)
        c.drawLine(bx - 60, by + 230, bx - spread, yy, stroke(ink, 4, a=a * 0.6))
        c.drawLine(bx + 60, by + 230, bx + spread, yy, stroke(ink, 4, a=a * 0.6))
    for k in range(3):
        ph = (t * 0.35 + k / 3) % 1.0
        c.drawOval(ellipse(bx, by + 20, 150 + 230 * ph, 300 + 210 * ph), stroke(ink, 3, a=0.35 * (1 - ph)))

    draw_boat_top(c, bx, by, 1.0, WOOD, pal, t, with_man=True)


def lens_path(cx, cy, half_len, half_w, stern=0.55) -> skia.Path:
    """Scafo visto dall'alto: punta in alto, poppa arrotondata in basso."""
    p = skia.Path()
    p.moveTo(cx, cy - half_len)
    p.cubicTo(cx + half_w * 0.95, cy - half_len * 0.55, cx + half_w * 1.02, cy + half_len * 0.35,
              cx + half_w * stern, cy + half_len * 0.92)
    p.quadTo(cx, cy + half_len * 1.04, cx - half_w * stern, cy + half_len * 0.92)
    p.cubicTo(cx - half_w * 1.02, cy + half_len * 0.35, cx - half_w * 0.95, cy - half_len * 0.55,
              cx, cy - half_len)
    p.close()
    return p


def draw_boat_top(c: skia.Canvas, cx: float, cy: float, s: float, wood: str, pal: dict, t: float,
                  with_man: bool = False, rope: bool = False) -> None:
    c.save()
    c.translate(cx, cy)
    c.scale(s, s)
    c.drawPath(lens_path(6, 14, 285, 112), fill("#3E3557", 0.25, blur=14))       # ombra sull'acqua
    c.drawPath(lens_path(0, 0, 285, 112), fill(mix(wood, WOOD_DARK, 0.25)))
    inner = lens_path(0, 8, 255, 92)
    c.drawPath(inner, linear((-90, 0), (90, 0), [mix(wood, WOOD_LIGHT, 0.6), WOOD_LIGHT,
                                                 mix(wood, WOOD_LIGHT, 0.5)]))
    c.save()
    c.clipPath(inner, doAntiAlias=True)
    for xx in (-46, -16, 14, 44):                                                 # assi del fondo
        c.drawLine(xx, -260, xx * 1.06, 270, stroke(mix(wood, WOOD_DARK, 0.3), 2.5, a=0.5))
    c.drawRect(skia.Rect.MakeLTRB(-100, -40, 100, 0), fill(mix(wood, WOOD_DARK, 0.15)))   # panca
    c.drawRect(skia.Rect.MakeLTRB(-100, 150, 100, 186), fill(mix(wood, WOOD_DARK, 0.15)))
    c.restore()
    c.drawPath(lens_path(0, 0, 285, 112), stroke(mix(wood, WOOD_DARK, 0.7), 7))
    if rope:
        # la cima slegata che pende in acqua: si era sciolta a monte
        c.drawCircle(0, -246, 9, stroke("#8E7B66", 5))
        rp = skia.Path()
        rp.moveTo(0, -246)
        for i in range(1, 9):
            rp.lineTo(14 * math.sin(i * 0.9 + t * 2.2) + i * 4, -246 - i * 26)
        c.drawPath(rp, stroke("#D9CBB4", 6, a=0.95))
    if with_man:
        # sdraiato: gambe verso prua, testa verso poppa, viso al cielo
        c.drawLine(-22, -40, -30, -180, stroke(PANTS, 40))
        c.drawLine(24, -40, 34, -176, stroke(PANTS, 40))
        c.drawOval(ellipse(-32, -196, 20, 26), fill("#8C6A5A"))
        c.drawOval(ellipse(36, -192, 20, 26), fill("#8C6A5A"))
        c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(-64, -50, 64, 140), 60, 60), fill(SHIRT))
        c.drawLine(-60, 110, -86, 20, stroke(SHIRT_DARK, 28))                     # braccia sui bordi
        c.drawLine(60, 110, 86, 20, stroke(SHIRT_DARK, 28))
        c.drawCircle(-90, 4, 15, fill(SKIN))
        c.drawCircle(90, 4, 15, fill(SKIN))
        hx, hy = 0, 190
        c.drawCircle(hx, hy + 12, 56, fill(HAIR))
        c.drawCircle(hx, hy - 4, 50, fill(SKIN))
        breath = 0.5 + 0.5 * math.sin(t * 1.4)
        for sx in (-1, 1):                                                        # occhi chiusi
            ep = skia.Path()
            ep.moveTo(hx + sx * 30, hy - 12)
            ep.quadTo(hx + sx * 19, hy - 4 - breath, hx + sx * 8, hy - 12)
            c.drawPath(ep, stroke(HAIR, 4))
        mp = skia.Path()
        mp.moveTo(hx - 13, hy + 18)
        mp.quadTo(hx, hy + 26, hx + 13, hy + 18)
        c.drawPath(mp, stroke(MOUTH, 4))
        c.drawCircle(hx - 30, hy + 8, 9, fill("#F2A3A3", 0.35, blur=4))
        c.drawCircle(hx + 30, hy + 8, 9, fill("#F2A3A3", 0.35, blur=4))
    c.restore()


# ------------------------------------------------------------------ primo piano

def draw_closeup(c: skia.Canvas, t: float, p: Posa, shake: float = 0.0) -> None:
    pal = palette(t)
    hz = 1360.0
    c.drawRect(skia.Rect.MakeLTRB(-100, -100, W + 100, hz + 2),
               linear((0, 0), (0, hz), [pal["sky_top"], pal["sky_mid"], pal["sky_low"]], [0, 0.6, 1]))
    c.drawCircle(250, hz - 80, 380, radial((250, hz - 80), 380, [pal["sun"], pal["sky_low"]], [0.6, 0.0]))
    c.drawRect(skia.Rect.MakeLTRB(-100, hz - 40, W + 100, hz + 4), fill(pal["hill_near"], 0.8, blur=10))
    c.drawRect(skia.Rect.MakeLTRB(-100, hz, W + 100, H + 100),
               linear((0, hz), (0, H), [pal["water_top"], pal["water_bot"]]))
    for i in range(18):
        y = hz + 14 + i * i * 2.2
        x = (i * 263 + t * 30) % 1300 - 110
        c.drawLine(x, y, x + 90 + i * 9, y, stroke(pal["shine"], 3 + i * 0.3, a=0.25, blur=2))

    jx = shake * math.sin(t * 47) * 9
    jy = shake * math.cos(t * 39) * 6
    br = p.breath
    c.save()
    c.translate(jx + 3 * math.sin(t * 0.7), jy - 14 * br)
    # spalle e collo
    body = skia.Path()
    body.moveTo(60, H + 60)
    body.cubicTo(90, 1500 - 20 * br, 300, 1440, 540, 1440)
    body.cubicTo(780, 1440, 990, 1500 - 20 * br, 1020, H + 60)
    body.close()
    c.drawPath(body, fill(SHIRT))
    c.drawPath(body, stroke(SHIRT_DARK, 6, a=0.4))
    c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(450, 1240, 630, 1470), 70, 70), fill(SKIN_DARK))
    # capelli dietro e orecchie
    c.drawOval(ellipse(540, 930, 262, 230), fill(HAIR))
    c.drawOval(ellipse(305, 1075, 34, 58), fill(SKIN_DARK))
    c.drawOval(ellipse(775, 1075, 34, 58), fill(SKIN_DARK))
    face = skia.Path()
    face.addOval(ellipse(540, 1060, 236, 280))
    c.drawPath(face, fill(SKIN))
    c.save()
    c.clipPath(face, doAntiAlias=True)
    hair = smooth_path([(270, 700), (810, 700), (800, 900), (660, 860), (540, 900), (420, 850), (280, 920)])
    c.drawPath(hair, fill(HAIR))
    c.drawOval(ellipse(540, 1120, 260, 260), fill(ANGER, 0.22 * p.anger, blur=40))
    c.restore()

    # sopracciglia
    for sx in (-1, 1):
        inner = (540 + sx * 40, 950 + 34 * p.anger - 26 * p.surprise)
        outer = (540 + sx * 150, 935 - 8 * p.anger - 34 * p.surprise)
        c.drawLine(*inner, *outer, stroke(HAIR, 17))
    # occhi
    open_ = p.eyes * (1 - 0.35 * p.anger) * (1 + 0.5 * p.surprise)
    for sx in (-1, 1):
        ex, ey = 540 + sx * 95, 1028
        if open_ < 0.2:
            ep = skia.Path()
            ep.moveTo(ex - 36, ey)
            ep.quadTo(ex, ey + 18, ex + 36, ey)
            c.drawPath(ep, stroke(HAIR, 7))
            continue
        c.drawOval(ellipse(ex, ey, 40 + 4 * p.surprise, 26 * open_), fill("#FFFAF4"))
        c.drawCircle(ex + sx * -3, ey + 2, 19 - 3 * p.surprise, fill("#4A3A4A"))
        c.drawCircle(ex + sx * -3 + 7, ey - 6, 5.5, fill("#FFFFFF", 0.9))
        if p.anger > 0.05:   # palpebra superiore abbassata
            lid = skia.Path()
            lid.moveTo(ex - 46, ey - 32)
            lid.lineTo(ex + 46, ey - 32)
            lid.lineTo(ex + 46, ey - 26 * open_ + 18 * p.anger * (1 if sx > 0 else 0.0) + 2)
            lid.lineTo(ex - 46, ey - 26 * open_ + 18 * p.anger * (1 if sx < 0 else 0.0) + 2)
            lid.close()
            c.drawPath(lid, fill(SKIN))
    # naso
    nose = skia.Path()
    nose.moveTo(548, 1060)
    nose.quadTo(574, 1128, 538, 1136)
    c.drawPath(nose, stroke(SKIN_DARK, 9))
    # guance
    c.drawCircle(398, 1150, 48, fill(ANGER if p.anger > 0.3 else "#F2A0A0", 0.22 + 0.4 * p.anger, blur=18))
    c.drawCircle(682, 1150, 48, fill(ANGER if p.anger > 0.3 else "#F2A0A0", 0.22 + 0.4 * p.anger, blur=18))
    # bocca
    mx, my = 540, 1218
    if p.anger > 0.55 and p.surprise < 0.3:            # denti stretti
        w, h = 120, 34
        c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(mx - w / 2, my - h / 2, mx + w / 2, my + h / 2), 14, 14),
                    fill("#FFF8F2"))
        for k in range(1, 5):
            xx = mx - w / 2 + k * w / 5
            c.drawLine(xx, my - h / 2 + 4, xx, my + h / 2 - 4, stroke("#D8C3C0", 3))
        c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(mx - w / 2, my - h / 2, mx + w / 2, my + h / 2), 14, 14),
                    stroke(MOUTH, 6))
    elif p.surprise > 0.25:                            # bocca a "o"
        r = 16 + 18 * p.surprise
        c.drawOval(ellipse(mx, my + 4, r * 0.85, r), fill(MOUTH))
    else:
        curve = 26 * p.smile - 20 * p.anger
        mp = skia.Path()
        mp.moveTo(mx - 62, my - curve * 0.3)
        mp.quadTo(mx, my + curve, mx + 62, my - curve * 0.3)
        c.drawPath(mp, stroke(MOUTH, 9))
    # segni di rabbia: sbuffi alle tempie
    if p.anger > 0.6:
        for sx in (-1, 1):
            for k in range(3):
                ph = (t * 1.6 + k / 3) % 1
                c.drawCircle(540 + sx * (270 + 60 * ph), 830 - 120 * ph, 18 + 22 * ph,
                             fill("#FFFFFF", 0.55 * (1 - ph) * (p.anger - 0.6) / 0.4, blur=5))
    c.restore()

    # bordo della barca vuota in primo piano (il suo punto di vista)
    c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(-60, 1790, W + 60, 2000), 40, 40),
                fill(mix(WOOD_EMPTY, WOOD_DARK, 0.3)))
    c.drawLine(-60, 1800, W + 60, 1800, stroke(WOOD_LIGHT, 8, a=0.6))


# ------------------------------------------------------------------ soggettiva: la barca e' vuota

def draw_pov_empty(c: skia.Canvas, t: float) -> None:
    pal = palette(t)
    c.drawRect(skia.Rect.MakeLTRB(-200, -200, W + 200, H + 200),
               linear((0, -100), (0, H), [pal["water_top"], pal["water_bot"]]))
    ink = mix(pal["water_top"], "#FFFFFF", 0.5)
    for x, y0, L, a in STREAKS:
        y = ((y0 + t * 30) % 2400) - 250
        c.drawLine(x * 1.1 - 60, y, x * 1.1 - 40, y + L * 0.5, stroke(ink, 3, a=0.18 * a))
    k = (t - 27.6) / 3.8
    z = 1.45 + 0.15 * smooth(k)
    c.save()
    c.translate(540, 900)
    c.scale(z, z * 0.82)
    c.rotate(8 + 4 * math.sin(t * 0.6))
    for i in range(3):
        ph = (t * 0.4 + i / 3) % 1
        c.drawOval(ellipse(0, 0, 200 + 280 * ph, 360 + 260 * ph), stroke(ink, 4, a=0.3 * (1 - ph)))
    draw_boat_top(c, 0, 0, 1.12, WOOD_EMPTY, pal, t, rope=True)
    c.restore()
    # la prua della barca dell'uomo e le sue mani, in basso
    bow = skia.Path()
    bow.moveTo(150, H + 80)
    bow.cubicTo(250, 1640, 420, 1560, 540, 1540)
    bow.cubicTo(660, 1560, 830, 1640, 930, H + 80)
    bow.close()
    c.drawPath(bow, fill(mix(WOOD, WOOD_DARK, 0.25)))
    c.drawPath(bow, stroke(mix(WOOD, WOOD_DARK, 0.75), 12))
    for sx in (-1, 1):
        hx = 540 + sx * 210
        c.drawLine(540 + sx * 330, H + 60, hx + sx * 20, 1720, stroke(SHIRT, 70))
        c.drawOval(ellipse(hx, 1680, 40, 30), fill(SKIN))
        for f in range(4):
            c.drawOval(ellipse(hx - sx * 26 + sx * f * 15, 1652, 9, 16), fill(SKIN))


# ------------------------------------------------------------------ montaggio

@dataclass
class Inquadratura:
    nome: str
    inizio: float
    fine: float
    draw: object


def _side(cam_fn, smoke=False):
    def draw(c, t):
        cx, cy, z, shake = cam_fn(t)
        c.save()
        c.translate(W / 2 + shake * 10 * math.sin(t * 53), H / 2 + shake * 7 * math.cos(t * 41))
        c.scale(z, z)
        c.translate(-cx, -cy)
        draw_world_side(c, t, palette(t), posa_laterale(t), show_smoke=smoke)
        c.restore()
    return draw


def cam_main(t: float):
    zin = ramp(t, 6.3, 13.0)          # scena 2: lento zoom-in sull'uomo
    zout = ramp(t, 13.2, 16.5)        # scena 3: si allarga per mostrare l'altra barca
    z = 1.0 + 0.4 * zin - 0.3 * zout
    cx = lerp(540, 430, zin) + 110 * zout
    cy = lerp(1000, 1130, zin) - 40 * zout
    shake = math.exp(-max(t - URTO, 0) * 2.2) if t >= URTO else 0.0
    push = ramp(t, URTO + 0.2, 23.6)  # scena 4: verso il viso
    return cx - 90 * push, cy - 60 * push, z + 0.5 * push, shake


def cam_smoke(t: float):
    z = 1.55 - 0.1 * ramp(t, 35, 43.6)
    return man_boat_x(t) + 10, 1060, z, 0.0


def cam_final(t: float):
    z = 1.08 - 0.12 * ramp(t, 43, 50)
    return man_boat_x(t) + 140, 1010, z, 0.0


def _closeup():
    def draw(c, tt):
        p = posa_primo_piano(tt)
        shake = math.exp(-(tt - 22.8) * 1.4) if tt < 26 else 0.0
        z = 1.0 + 0.05 * ramp(tt, 22.8, 28.4)
        c.save()
        c.translate(W / 2, H / 2)
        c.scale(z, z)
        c.translate(-W / 2, -H / 2)
        draw_closeup(c, tt, p, shake=shake + 0.35 * p.anger * (tt < 29.5))
        c.restore()
    return draw


SHOTS = [
    Inquadratura("alto", 0.0, 6.5, draw_topdown),
    Inquadratura("lato", 5.6, 23.8, _side(cam_main)),
    Inquadratura("viso_rabbia", 22.9, 28.5, _closeup()),
    Inquadratura("barca_vuota", 27.6, 31.5, draw_pov_empty),
    Inquadratura("viso_stupore", 30.6, 35.9, _closeup()),
    Inquadratura("fumo", 35.0, 43.9, _side(cam_smoke, smoke=True)),
    Inquadratura("finale", 43.0, 50.0, _side(cam_final)),
]


@dataclass
class Renderer:
    width: int = W
    height: int = H
    _grain: skia.Image | None = field(default=None, repr=False)

    def __post_init__(self):
        self.scale = self.width / W
        self._grain = grain_image(self.width + 64, self.height + 64)
        self._main = skia.Surface(self.width, self.height)
        self._aux = skia.Surface(self.width, self.height)

    def _draw_shot(self, surface: skia.Surface, shot: Inquadratura, t: float) -> None:
        c = surface.getCanvas()
        c.save()
        c.scale(self.scale, self.scale)
        shot.draw(c, t)
        c.restore()

    def frame(self, t: float) -> np.ndarray:
        active = [s for s in SHOTS if s.inizio <= t < s.fine] or [SHOTS[-1]]
        self._draw_shot(self._main, active[0], t)
        c = self._main.getCanvas()
        if len(active) > 1:
            nxt = active[1]
            a = ramp(t, nxt.inizio, active[0].fine)
            self._draw_shot(self._aux, nxt, t)
            p = skia.Paint(AntiAlias=True, Alpha=int(255 * a))
            c.drawImage(self._aux.makeImageSnapshot(), 0, 0, skia.SamplingOptions(), p)
        c.save()
        c.scale(self.scale, self.scale)
        self._overlay(c, t)
        c.restore()
        # grana di carta che "vibra" leggermente
        gx = -int(((t * 30 * 7919) % 64))
        gy = -int(((t * 30 * 104729) % 64))
        c.drawImage(self._grain, gx, gy, skia.SamplingOptions(), skia.Paint(Alpha=110))
        return self._main.makeImageSnapshot().toarray(colorType=skia.kRGBA_8888_ColorType)

    def _overlay(self, c: skia.Canvas, t: float) -> None:
        # vignettatura morbida
        c.drawRect(skia.Rect.MakeWH(W, H), radial((W / 2, H * 0.46), H * 0.78, ["#3A2C52", "#3A2C52"],
                                                  [0.0, 0.42], [0.45, 1.0]))
        # dissolvenza d'apertura e di chiusura
        fade_in = 1 - ramp(t, 0.0, 1.0)
        fade_out = ramp(t, 49.0, 50.0)
        veil = max(fade_in, fade_out * 0.8)
        if veil > 0:
            c.drawRect(skia.Rect.MakeWH(W, H), fill("#2B2340", veil))
        # testi a schermo (area sicura per Reels: lontani dai bordi alto/basso)
        for s in SCENE:
            if not s.testo:
                continue
            a = window(t, s.testo_da, s.testo_a, 0.9)
            if a <= 0:
                continue
            rise = 18 * (1 - ramp(t, s.testo_da, s.testo_da + 1.2))
            if s.numero == 1:
                draw_text(c, s.testo, W / 2, 560 + rise, 136, a, TITLE_FONT, tracking=3)
                draw_text(c, "una storia zen", W / 2, 690 + rise, 52, a * 0.85, ITALIC_FONT, tracking=2)
            elif s.numero == 7:
                draw_text(c, s.testo, W / 2, 600 + rise, 104, max(a, ramp(t, 49.0, 49.6)), TITLE_FONT, tracking=1.5,
                          max_width=1000)
            else:
                draw_text(c, s.testo, W / 2, 500 + rise, 92, a, ITALIC_FONT, max_width=860)
