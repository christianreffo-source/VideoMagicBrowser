"""«La barca vuota: i guerrieri» — short anime verticale (9:16, ~62 s) con il logo della scuola.

Otto scene montate come un anime: tagli netti nelle scene d'azione, dissolvenze in quelle lente,
linee cinetiche, scritte da manga, fotogramma d'impatto allo schianto.
"""

from __future__ import annotations

import math
import os
import random
import sys
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import skia

from .anime import (CAPITANO, GIOVANE, GUERRIERO, LINE, Espr, Figura, Personaggio, draw_bust, draw_head,
                    draw_rower, draw_small_warrior, god_rays, ink, limb, poly, sfx_text, shape, speed_lines)
from .grafica import (ITALIC_FONT, TITLE_FONT, clamp, color, draw_text, ellipse, fill, grain_image, lerp,
                      linear, mix, radial, ramp, smooth, smooth_path, stroke, typeface, window, wobble)

W, H = 1080, 1920
DURATA = 62.0
TITOLO = "La barca vuota"
URTO = 37.95


@dataclass
class Scena:
    numero: int
    inizio: float
    fine: float
    voce: str
    voce_da: float


SCENE = [
    Scena(1, 0.0, 7.0, "Un gruppo di guerrieri risaliva il fiume, sulla loro barca da guerra.", 1.0),
    Scena(2, 7.0, 14.0, "D'un tratto, davanti a loro, apparve una barca come la loro. Scendeva con la corrente.", 7.5),
    Scena(3, 14.0, 20.0, "Gridarono di spostarsi. Ma la barca avanzava, imperterrita.", 14.6),
    Scena(4, 20.0, 27.0, "Si preoccuparono. Gridarono più forte. Niente.", 20.6),
    Scena(5, 27.0, 35.0, "Arrivò la paura. E con la paura, le armi: chi la guidava avrebbe avuto una lezione.", 27.5),
    Scena(6, 35.0, 41.0, "La barca, silenziosa, li prese in pieno.", 35.3),
    Scena(7, 41.0, 49.0, "Solo allora videro che la barca era vuota. E la loro rabbia, senza un colpevole, si spense.", 42.0),
    Scena(8, 49.0, 58.0, "Se vuoi andare avanti senza paura, impara a essere come la barca vuota. "
          "Fai tacere le voci che ti bloccano.", 49.4),
]

# testi a schermo: (testo, da, a, stile)
TESTI = [
    ("La barca vuota", 0.9, 6.4, "titolo"),
    ("ATTENTO! SPOSTATI!", 15.2, 19.8, "grido"),
    ("SPOSTATI!!!", 24.8, 26.9, "grido_forte"),
    ("SBAMM!", URTO, 40.4, "impatto"),
    ("Non c'era nessuno.", 45.6, 48.9, "frase"),
    ("Fai tacere le voci.", 56.0, 57.95, "frase"),
    ("Sii come la barca vuota.", 58.9, 62.0, "chiusura"),
]

ROW_PERIOD = 1.8      # una remata ogni 1,8 s (il tamburo batte insieme)

_rng = random.Random(21)
MIST = [(_rng.uniform(-600, 1700), _rng.uniform(0, 1), _rng.uniform(500, 1100), _rng.uniform(8, 22))
        for _ in range(16)]
SPLINTERS = [(_rng.uniform(-1, 1), _rng.uniform(0.3, 1.0), _rng.uniform(-14, 14), _rng.uniform(16, 46),
              _rng.uniform(5, 11)) for _ in range(46)]
SPRAY = [(_rng.uniform(-1, 1), _rng.uniform(0.4, 1.0), _rng.uniform(6, 16)) for _ in range(60)]
STREAKS = [(_rng.uniform(0, 1), _rng.uniform(-200, 1300), _rng.uniform(0.5, 1.5), _rng.uniform(0, 6.28))
           for _ in range(110)]


# ------------------------------------------------------------------ paesaggio: alba tra montagne e nebbia

def sky_colors(t: float, rosso: float = 0.0, grigio: float = 0.0) -> dict:
    day = ramp(t, 0, 62)
    top = mix("#2C3567", "#4F6AA8", day)
    mid = mix("#9A7BB0", "#B9A6CF", day)
    low = mix("#F3A27C", "#F9C29A", day)
    hor = mix("#FFD79A", "#FFE6B8", day)
    if rosso:
        top, mid, low, hor = (mix(x, y, rosso) for x, y in ((top, "#3B1830"), (mid, "#9B3446"),
                                                             (low, "#E8564A"), (hor, "#FF9A5A")))
    if grigio:
        top, mid, low, hor = (mix(x, y, grigio) for x, y in ((top, "#3A3F52"), (mid, "#7A7E91"),
                                                              (low, "#A8A9B4"), (hor, "#C9C8CC")))
    return {"top": top, "mid": mid, "low": low, "hor": hor}


HZ = 1060.0
LAYERS = [  # (colore, base, picchi [(x, altezza, larghezza)])
    ("#C3B6D8", HZ - 80, [(-300, 360, 140), (40, 300, 120), (380, 430, 150), (760, 330, 130), (1150, 400, 160),
                         (1500, 300, 140)]),
    ("#9C8FC2", HZ - 40, [(-200, 280, 120), (200, 360, 110), (560, 250, 120), (900, 330, 120), (1300, 280, 140)]),
    ("#71699E", HZ - 10, [(-100, 210, 110), (330, 160, 130), (700, 230, 100), (1060, 180, 120), (1450, 220, 130)]),
    ("#4A4878", HZ + 6, [(-250, 140, 160), (120, 90, 200), (980, 120, 180), (1350, 150, 160)]),
]


def draw_landscape(c, t: float, rosso: float = 0.0, grigio: float = 0.0, mist: float = 0.6,
                   sun: float = 1.0, x0=-900, x1=2000) -> None:
    col = sky_colors(t, rosso, grigio)
    c.drawRect(skia.Rect.MakeLTRB(x0, -2000, x1, HZ + 4),
               linear((0, -300), (0, HZ), [col["top"], col["mid"], col["low"], col["hor"]], [0, 0.45, 0.8, 1]))
    sx, sy = 600.0, 1000.0 - 170.0 * ramp(t, 0, 62)
    c.drawCircle(sx, sy, 700, radial((sx, sy), 700, [col["hor"], col["hor"]], [0.85 * sun, 0.0]))
    god_rays(c, sx, sy, t, "#FFF1C8", 0.16 * sun)
    c.drawCircle(sx, sy, 80, fill("#FFF7E2", 0.95 * sun, blur=3))
    for i, (cl, base, peaks) in enumerate(LAYERS):
        g = 0.3 * grigio
        cl = mix(mix(cl, col["mid"], 0.25 * (3 - i) / 3), "#6E7080", g)
        if rosso:
            cl = mix(cl, "#5A2233", 0.35 * rosso)
        pts = [(x0, HZ + 10)]
        for k in range(60):
            x = x0 + (x1 - x0) * k / 59
            h = sum(hh * math.exp(-((x - px) / ww) ** 2) for px, hh, ww in peaks)
            pts.append((x, base - h))
        pts.append((x1, HZ + 10))
        c.drawPath(smooth_path(pts, closed=True), fill(cl))
        # bordo illuminato dal sole
        c.drawPath(smooth_path(pts[1:-1], closed=False), stroke(col["hor"], 3, a=0.35 * sun))
        # nebbia tra uno strato e l'altro
        if mist > 0:
            yb = base - 40
            for mx, depth, w, sp in MIST:
                if int(depth * 4) != i:
                    continue
                xx = ((mx + t * sp + 900) % 2600) - 900
                c.drawOval(ellipse(xx, yb + 10, w, 55), fill(mix("#FFF4F2", col["low"], 0.25), 0.33 * mist, blur=30))
    draw_river(c, t, col, x0, x1, grigio)
    if mist > 0:
        c.drawRect(skia.Rect.MakeLTRB(x0, HZ - 120, x1, HZ + 90), fill("#FBEFF0", 0.42 * mist, blur=40))


def draw_river(c, t: float, col: dict, x0=-900, x1=2000, grigio: float = 0.0) -> None:
    deep = mix("#33406E", "#4A4E60", grigio)
    c.drawRect(skia.Rect.MakeLTRB(x0, HZ, x1, 4000),
               linear((0, HZ), (0, HZ + 1000), [col["hor"], mix(col["low"], deep, 0.5), deep], [0, 0.35, 1]))
    sx = 600.0
    for i in range(18):
        y = HZ + 8 + i ** 1.6 * 8
        w = (130 - i * 6) * (0.7 + 0.3 * math.sin(t * 2.1 + i * 1.3))
        c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(sx - w / 2 + 10 * math.sin(t + i), y, w, 5 + i * 0.4), 3, 3),
                    fill("#FFF2D2", 0.6 - i * 0.03, blur=1.5))
    ink_c = mix(col["hor"], "#FFFFFF", 0.4)
    for depth, xx, length, ph in STREAKS:
        y = HZ + 6 + depth ** 1.8 * 900
        persp = 0.3 + 1.7 * depth
        x = x0 + ((xx - x0 - t * 26 * persp) % (x1 - x0))
        c.drawLine(x, y, x + length * (30 + 70 * persp), y, stroke(ink_c, 1.5 + 2.4 * persp, a=0.3))


# ------------------------------------------------------------------ barca da guerra a testa di drago

RED = "#A32C2E"
RED_DARK = "#6E1E24"
GOLD = "#D9A93E"
WOOD_OLD = "#7C6A62"


def _palette_boat(dark: float, vecchia: bool):
    hull = WOOD_OLD if vecchia else RED
    hull_d = "#55463F" if vecchia else RED_DARK
    gold = "#A8956A" if vecchia else GOLD
    sil = "#2A2638"
    return mix(hull, sil, dark), mix(hull_d, sil, dark), mix(gold, sil, dark)


def draw_dragon_head_side(c, hull, hull_d, gold, t: float, lw: float) -> None:
    neck = skia.Path()
    neck.moveTo(380, -40)
    neck.cubicTo(470, -60, 500, -200, 470, -300)
    neck.lineTo(420, -300)
    neck.cubicTo(440, -200, 420, -110, 340, -50)
    neck.close()
    shape(c, neck, hull, lw)
    for k in range(6):   # criniera
        y = -90 - k * 36
        x = 440 - k * 2 - (8 if k > 3 else 0)
        c.drawPath(poly([(x - 30, y), (x - 80, y - 30 - 6 * math.sin(t * 3 + k)), (x - 26, y - 34)]), fill(gold))
        c.drawPath(poly([(x - 30, y), (x - 80, y - 30 - 6 * math.sin(t * 3 + k)), (x - 26, y - 34)]), ink(lw * 0.6))
    head = smooth_path([(410, -300), (470, -350), (560, -345), (640, -320), (650, -295), (580, -290),
                        (600, -262), (520, -250), (450, -258)])
    shape(c, head, hull, lw)
    jaw = poly([(470, -268), (600, -262), (560, -232), (480, -240)])
    shape(c, jaw, hull_d, lw)
    for k in range(5):
        x = 500 + k * 20
        c.drawPath(poly([(x, -268), (x + 8, -252), (x + 16, -267)]), fill("#FFF6E8"))
    c.drawCircle(520, -322, 15, fill("#FFD24A"))
    c.drawCircle(520, -322, 15, ink(lw * 0.6))
    c.drawOval(ellipse(522, -322, 4, 11), fill(LINE))
    for k in (0, 1):     # corna
        horn = skia.Path()
        horn.moveTo(460 + k * 22, -340)
        horn.quadTo(400 + k * 30, -420, 340 + k * 40, -430)
        horn.quadTo(420 + k * 20, -390, 478 + k * 22, -336)
        shape(c, horn, gold, lw * 0.7)
    wh = skia.Path()
    wh.moveTo(640, -300)
    wh.cubicTo(700, -290 + 20 * math.sin(t * 2), 720, -240, 690 + 20 * math.sin(t * 2 + 1), -200)
    c.drawPath(wh, stroke(gold, 5))


def draw_dragon_boat(c, x: float, y: float, s: float, t: float, facing: int = 1, crew: bool = True,
                     dark: float = 0.0, vecchia: bool = False, rowing: bool = True, tilt: float = 0.0,
                     flags: bool = True) -> None:
    hull, hull_d, gold = _palette_boat(dark, vecchia)
    lw = 5.0
    c.save()
    c.translate(x, y)
    c.rotate(tilt)
    c.scale(s * facing, s)
    phase = 2 * math.pi * t / ROW_PERIOD
    if flags and not vecchia:
        for k, px in enumerate((-380, -120, 140)):
            c.drawLine(px, -40, px, -420, stroke(mix("#3B2A22", "#2A2638", dark), 9))
            wav = [(px, -420), (px - 150, -400 + 14 * math.sin(t * 5 + k)), (px - 260, -380 + 24 * math.sin(t * 5 + 1 + k)),
                   (px - 150, -360 + 14 * math.sin(t * 5 + 2 + k)), (px, -330)]
            fl = smooth_path(wav, closed=True)
            shape(c, fl, mix(GOLD if k != 1 else RED, "#2A2638", dark), lw * 0.7)
    if crew and not vecchia:
        for k in range(7):
            rx = -330 + k * 95
            pers = (GUERRIERO, CAPITANO, GIOVANE)[k % 3] if dark < 0.5 else Personaggio(
                pelle="#2A2638", capelli="#1E1B2A", armatura="#2A2638", veste="#2A2638", fascia=None)
            draw_rower(c, rx, -60, 0.85, pers, phase if rowing else 0.0)
            if rowing:
                ang = 0.55 * math.sin(phase)
                ox = rx + 70
                c.drawLine(ox, -70, ox + 170 * math.sin(0.3 + ang) - 60, 120, stroke(mix("#6B4A2E", "#2A2638", dark), 8))
                ent = math.sin(phase) > 0.92
                if ent and dark < 0.5:
                    c.drawOval(ellipse(ox + 40, 110, 40, 10), fill("#FFFFFF", 0.6, blur=3))
    hull_p = skia.Path()
    hull_p.moveTo(-520, -110)
    hull_p.quadTo(-470, -40, -400, -40)
    hull_p.lineTo(380, -40)
    hull_p.quadTo(440, -46, 470, -90)
    hull_p.cubicTo(450, 10, 380, 70, 300, 80)
    hull_p.lineTo(-360, 80)
    hull_p.cubicTo(-430, 70, -490, 0, -520, -110)
    hull_p.close()
    shape(c, hull_p, hull, lw)
    c.save()
    c.clipPath(hull_p, doAntiAlias=True)
    c.drawRect(skia.Rect.MakeLTRB(-600, 20, 600, 120), fill(hull_d))
    for row in range(2):     # squame dorate dipinte
        for k in range(-10, 10):
            sc = skia.Path()
            sc.addArc(ellipse(k * 46 + row * 23, -6 + row * 30, 22, 18), 0, 180)
            c.drawPath(sc, stroke(gold, 4, a=0.85 if not vecchia else 0.35))
    c.restore()
    c.drawLine(-400, -40, 380, -40, stroke(gold, 10))
    c.drawLine(-400, -40, 380, -40, ink(2))
    # coda a ricciolo
    tail = skia.Path()
    tail.moveTo(-500, -100)
    tail.cubicTo(-560, -200, -470, -260, -430, -210)
    tail.cubicTo(-460, -230, -510, -190, -470, -120)
    tail.close()
    shape(c, tail, gold, lw * 0.8)
    draw_dragon_head_side(c, hull, hull_d, gold, t, lw)
    if crew and not vecchia and dark < 0.5:
        # il capitano in piedi a prua
        draw_small_warrior(c, 330, -40, 0.42, Figura(CAPITANO, "nessuna"), t, face=Espr())
    c.restore()


def draw_dragon_front(c, x: float, y: float, s: float, t: float, dark: float = 0.0, vecchia: bool = False,
                      mist: float = 0.0) -> None:
    """La barca vista di fronte, con la testa di drago verso di noi."""
    hull, hull_d, gold = _palette_boat(dark, vecchia)
    lw = 6.0
    c.save()
    c.translate(x, y)
    c.scale(s, s)
    bow = poly([(-330, -40), (330, -40), (120, 160), (0, 210), (-120, 160)])
    shape(c, bow, hull, lw)
    c.drawPath(poly([(0, -40), (330, -40), (120, 160), (0, 210)]), fill(hull_d, 0.6))
    c.drawLine(-330, -40, 330, -40, stroke(gold, 14))
    c.drawLine(-330, -40, 330, -40, ink(3))
    for row in range(2):
        for k in range(-5, 6):
            sc = skia.Path()
            sc.addArc(ellipse(k * 52 + row * 26, 0 + row * 40, 24, 20), 0, 180)
            c.drawPath(sc, stroke(gold, 4, a=0.8 if not vecchia else 0.35))
    neck = smooth_path([(-120, -40), (-110, -130), (-80, -180), (80, -180), (110, -130), (120, -40)])
    shape(c, neck, hull_d, lw)
    for sx in (-1, 1):     # corna e criniera a ventaglio
        horn = skia.Path()
        horn.moveTo(sx * 90, -330)
        horn.quadTo(sx * 200, -400, sx * 250, -520)
        horn.quadTo(sx * 170, -420, sx * 60, -360)
        shape(c, horn, gold, lw * 0.8)
        for k in range(6):
            ang = math.radians(-160 + k * 24) if sx < 0 else math.radians(-20 - k * 24)
            r0, r1 = 150, 230 + 14 * math.sin(t * 3 + k)
            cx0, cy0 = 0, -250
            sp = poly([(cx0 + math.cos(ang - 0.12) * r0, cy0 + math.sin(ang - 0.12) * r0 * 0.8 + 60),
                       (cx0 + math.cos(ang) * r1, cy0 + math.sin(ang) * r1 * 0.8 + 60),
                       (cx0 + math.cos(ang + 0.12) * r0, cy0 + math.sin(ang + 0.12) * r0 * 0.8 + 60)])
            shape(c, sp, gold, lw * 0.6)
    head = smooth_path([(-150, -170), (-175, -270), (-130, -360), (0, -395), (130, -360), (175, -270),
                        (150, -170), (0, -140)])
    shape(c, head, hull, lw)
    snout = smooth_path([(-100, -230), (-95, -180), (-60, -130), (60, -130), (95, -180), (100, -230), (0, -250)])
    shape(c, snout, hull_d, lw * 0.8)
    for sx in (-1, 1):
        c.drawOval(ellipse(sx * 85, -300, 36, 26), fill("#FFD24A"))
        c.drawOval(ellipse(sx * 85, -300, 36, 26), ink(lw * 0.6))
        c.drawOval(ellipse(sx * 85, -300, 7, 21), fill(LINE))
        c.drawLine(sx * 40, -340, sx * 130, -335, ink(lw))      # arcate sopraccigliari aggrottate
        c.drawOval(ellipse(sx * 34, -205, 12, 8), fill(LINE))
    mouth = smooth_path([(-90, -165), (90, -165), (60, -120), (-60, -120)])
    shape(c, mouth, "#4A1420" if not vecchia else "#3B302C", lw * 0.7)
    for k in range(-3, 4):
        c.drawPath(poly([(k * 24 - 10, -165), (k * 24, -146), (k * 24 + 10, -165)]), fill("#FFF6E8"))
    # onda di prua
    for k in range(5):
        ph = (t * 1.5 + k / 5) % 1
        c.drawOval(ellipse(0, 200, 150 + 300 * ph, 26 + 30 * ph), stroke("#FFFFFF", 6, a=0.55 * (1 - ph)))
    c.restore()
    if mist > 0:
        r = 1100 * max(s, 0.4)
        c.drawCircle(x, y - 150 * s, r, radial((x, y - 150 * s), r, ["#E8E3EE", "#E8E3EE"], [min(mist * 1.3, 1.0), 0.0],
                                               [0.35, 1.0]))


# ------------------------------------------------------------------ inquadrature

def cam(c, cx, cy, z, shake=0.0, t=0.0):
    c.translate(W / 2 + shake * 14 * math.sin(t * 57), H / 2 + shake * 10 * math.cos(t * 43))
    c.scale(z, z)
    c.translate(-cx, -cy)


def shot_fiume(c, t):
    """1 · Alba tra montagne e nebbia: la barca da guerra risale il fiume."""
    c.save()
    k = ramp(t, 0, 7.6)
    cam(c, 560 + 60 * k, 1060, 1.0 + 0.12 * k)
    draw_landscape(c, t, mist=0.9)
    bx = 420 + 40 * t
    draw_dragon_boat(c, bx, 1330 + 6 * math.sin(t * 1.2), 0.78, t)
    c.restore()


def shot_apparizione(c, t):
    """2 · Dalla nebbia esce una sagoma scura: dalla prua, vediamo l'altra barca."""
    k = ramp(t, 7.0, 14.4)
    c.save()
    cam(c, 540, 980, 1.05)
    draw_landscape(c, t, mist=1.0, sun=0.8)
    # l'altra barca: lontana nella nebbia, poi sempre piu' grande
    s = lerp(0.14, 0.55, k ** 1.6)
    yy = lerp(HZ + 30, HZ + 210, k ** 1.6)
    draw_dragon_front(c, 560, yy, s, t, dark=0.85 - 0.2 * k, mist=0.55 * (1 - k) ** 1.5)
    c.restore()
    # la nostra testa di drago di spalle, in primo piano
    c.save()
    c.translate(540, 1980 + 8 * math.sin(t * 1.3))
    c.scale(1.25, 1.25)
    neck = smooth_path([(-150, 200), (-120, -120), (-90, -250), (90, -250), (120, -120), (150, 200)])
    shape(c, neck, RED_DARK, 6)
    for sx in (-1, 1):
        for j in range(5):       # criniera ai lati del collo
            yy = -40 - j * 50
            sp = poly([(sx * 105, yy), (sx * (215 + 12 * math.sin(t * 3 + j)), yy - 40), (sx * 98, yy - 52)])
            shape(c, sp, GOLD, 4)
        horn = skia.Path()
        horn.moveTo(sx * 60, -360)
        horn.quadTo(sx * 160, -440, sx * 190, -560)
        horn.quadTo(sx * 130, -450, sx * 30, -380)
        shape(c, horn, GOLD, 5)
    skull = smooth_path([(-130, -240), (-150, -330), (-80, -400), (80, -400), (150, -330), (130, -240), (0, -210)])
    shape(c, skull, RED, 6)
    rim = skia.Path()
    rim.addArc(ellipse(0, -310, 140, 90), 200, 140)
    c.drawPath(rim, stroke("#FFB27A", 10, a=0.8))
    for k in range(3):
        sc = skia.Path()
        sc.addArc(ellipse(0, -120 + k * 70, 60, 34), 0, 180)
        c.drawPath(sc, stroke(GOLD, 5))
    c.restore()


def _arm_wave(c, sh, t, col, lw=6):
    a = -2.2 + 0.45 * math.sin(t * 7.5)
    el = (sh[0] + 210 * math.cos(a + 0.6), sh[1] + 210 * math.sin(a + 0.6))
    hand = (el[0] + 190 * math.cos(a - 0.2), el[1] + 190 * math.sin(a - 0.2))
    limb(c, [sh, el], 110, col, lw)
    limb(c, [el, hand], 95, col, lw)
    c.drawCircle(*hand, 62, fill(CAPITANO.pelle))
    c.drawCircle(*hand, 62, ink(lw))
    for f in range(4):
        fa = a - 0.2 + (f - 1.5) * 0.28
        tip = (hand[0] + 95 * math.cos(fa), hand[1] + 95 * math.sin(fa))
        limb(c, [hand, tip], 26, CAPITANO.pelle, 4)
    return hand


def shot_grido(c, t):
    """3 · Il capitano a prua agita il braccio e grida."""
    c.save()
    cam(c, 560, 1000, 1.3)
    draw_landscape(c, t, mist=0.6)
    k = ramp(t, 14, 20)
    draw_dragon_boat(c, lerp(470, 360, k), HZ + 90, lerp(0.2, 0.3, k), t, facing=-1, crew=False,
                     dark=0.75, flags=False)
    c.restore()
    c.save()
    c.translate(520, 1060 + 10 * math.sin(t * 9))
    c.scale(1.05, 1.05)
    e = Espr(rabbia=0.55, grido=0.6 + 0.4 * abs(math.sin(t * 5.5)), sudore=0.3, girato=0.25,
             sguardo=(0.5, -0.1))
    draw_bust(c, CAPITANO, e, t)
    draw_head(c, CAPITANO, e, t)
    _arm_wave(c, (300, 440), t, CAPITANO.armatura)
    c.restore()


def shot_occhi(c, t):
    """4a · Primissimo piano: occhi stretti, fronte sudata (bande nere da cinema)."""
    c.drawRect(skia.Rect.MakeWH(W, H), fill("#0E0B14"))
    band = skia.Rect.MakeLTRB(0, 620, W, 1300)
    c.save()
    c.clipRect(band)
    draw_landscape(c, t, mist=0.4, rosso=0.2)
    c.translate(540 + 6 * math.sin(t * 40), 900)
    c.scale(2.5, 2.5)
    draw_head(c, CAPITANO, Espr(stretti=0.75, rabbia=0.5, sudore=1.0, paura=0.3, sguardo=(0, 0.1)), t)
    c.restore()
    c.drawRect(band, ink(4))


def shot_prua_nemica(c, t):
    """4b · La prua dell'altra barca, sempre piu' grande."""
    k = ramp(t, 22.4, 24.6)
    c.save()
    cam(c, 540, 1000, 1.0)
    draw_landscape(c, t, mist=0.7, grigio=0.3)
    draw_dragon_front(c, 540, 1300, lerp(0.8, 1.35, k), t, dark=0.55, mist=0.1)
    c.restore()
    speed_lines(c, 540, 900, t, 0.35, r0=600, col="#FFFFFF", seed=4)


def shot_guerriero_grida(c, t):
    """4c · Un guerriero, sudato, grida piu' forte."""
    c.drawRect(skia.Rect.MakeWH(W, H), linear((0, 0), (0, H), ["#3A2C5E", "#C4566A"]))
    speed_lines(c, 540, 860, t, 1.0, r0=520, col="#FFFFFF", seed=7)
    c.save()
    c.translate(540 + 10 * math.sin(t * 50), 900)
    c.scale(1.35, 1.35)
    e = Espr(grido=0.85 + 0.15 * math.sin(t * 9), rabbia=0.7, sudore=1.0, paura=0.4, stretti=0.4)
    draw_bust(c, GUERRIERO, e, t)
    draw_head(c, GUERRIERO, e, t)
    c.restore()


def shot_spada(c, t):
    """5a · La spada sguainata: la lama esce dal fodero, un lampo la percorre."""
    k = ramp(t, 27.2, 28.6)
    c.drawRect(skia.Rect.MakeWH(W, H), linear((0, 0), (W, H), ["#2A1730", "#7A2638", "#E2624A"], [0, 0.6, 1]))
    speed_lines(c, 900, 300, t, 0.4, r0=300, col="#FFB08A", seed=2)
    c.save()
    c.translate(260, 1560)
    c.rotate(-58)
    # fodero
    sc = skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(-900, -46, 120, 46), 40, 40)
    c.drawRRect(sc, fill("#2B1A22"))
    c.drawRRect(sc, ink(6))
    c.drawRect(skia.Rect.MakeLTRB(60, -50, 120, 50), fill(GOLD))
    c.drawRect(skia.Rect.MakeLTRB(60, -50, 120, 50), ink(5))
    out = lerp(0, 620, k)
    blade = poly([(120, -30), (120 + out, -24), (150 + out, 0), (120 + out, 24), (120, 30)])
    c.drawPath(blade, linear((0, -30), (0, 30), ["#FFFFFF", "#AFC1D1", "#E9F1F7"]))
    c.drawPath(blade, ink(5))
    gx = 120 + out * ramp(t, 28.2, 29.3)
    c.drawRect(skia.Rect.MakeLTRB(gx - 40, -30, gx + 40, 30), fill("#FFFFFF", 0.9 * window(t, 28.2, 29.4, 0.3), blur=10))
    # elsa e guardia, mano che stringe
    hx = 120 + out
    c.drawRect(skia.Rect.MakeLTRB(hx - 10, -70, hx + 18, 70), fill(GOLD))
    c.drawRect(skia.Rect.MakeLTRB(hx - 10, -70, hx + 18, 70), ink(5))
    grip = skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(hx + 18, -34, hx + 230, 34), 16, 16)
    c.drawRRect(grip, fill("#3A2020"))
    c.drawRRect(grip, ink(5))
    for f in range(4):
        fr = skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(hx + 40 + f * 44, -70, hx + 82 + f * 44, 66), 20, 20)
        c.drawRRect(fr, fill(CAPITANO.pelle))
        c.drawRRect(fr, ink(5))
    c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(hx + 200, -110, hx + 700, 110), 60, 60), fill(CAPITANO.armatura))
    c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(hx + 200, -110, hx + 700, 110), 60, 60), ink(6))
    c.restore()
    # scintilla all'uscita della lama
    sp = window(t, 28.4, 29.0, 0.2)
    if sp > 0:
        c.drawCircle(260 + 0.53 * 140, 1560 - 0.85 * 140, 90 * sp, fill("#FFFFFF", sp, blur=12))


def shot_armi(c, t):
    """5b · Lance abbassate, archi tesi, spade alzate: la paura diventa rabbia."""
    rosso = ramp(t, 30.0, 33.5)
    c.save()
    cam(c, 540, 980, 1.0)
    draw_landscape(c, t, rosso=0.55 * rosso, mist=0.3)
    c.restore()
    # ponte della loro barca
    c.drawRect(skia.Rect.MakeLTRB(0, 1450, W, H), linear((0, 1450), (0, H), ["#6B3A2C", "#3A1E1A"]))
    for k in range(7):
        y = 1470 + k * 70
        c.drawLine(0, y, W, y, stroke("#2A1512", 4, a=0.6))
    z = 1.0 + 0.06 * ramp(t, 30, 35)
    c.save()
    c.translate(540, 960)
    c.scale(z, z)
    c.translate(-540, -960)
    fe = Espr(rabbia=0.6 + 0.4 * rosso, stretti=0.4, grido=0.4 * rosso * abs(math.sin(t * 4)))
    draw_small_warrior(c, 210, 1700, 1.25, Figura(GIOVANE, "arco"), t, face=fe, phase=0.0)
    draw_small_warrior(c, 870, 1700, 1.25, Figura(GUERRIERO, "lancia"), t, face=fe, facing=-1)
    draw_small_warrior(c, 540, 1780, 1.45, Figura(CAPITANO, "spada"), t, "raise", face=fe)
    c.restore()
    speed_lines(c, 540, 900, t, 0.45 * rosso, r0=700, col="#FFD0B0", seed=9)
    c.drawRect(skia.Rect.MakeWH(W, H), radial((540, 900), 1300, ["#000000", "#2A0A12"], [0.0, 0.55 * rosso],
                                              [0.45, 1.0]))


def shot_arrivo_muto(c, t):
    """6a · La barca arriva muta: tutto si fa grigio, silenzioso."""
    k = ramp(t, 35.0, URTO)
    c.save()
    cam(c, 540, 1000, 1.0 + 0.1 * k)
    draw_landscape(c, t, grigio=0.7, mist=0.8, sun=0.4)
    draw_dragon_front(c, 540, lerp(1350, 1500, k), lerp(1.2, 2.3, k ** 1.4), t, dark=0.25, vecchia=False)
    c.restore()
    c.drawRect(skia.Rect.MakeWH(W, H), fill("#14111C", 0.15 + 0.25 * k))


def shot_impatto(c, t):
    """6b · Fotogramma d'impatto: bianco e nero, linee cinetiche."""
    c.drawRect(skia.Rect.MakeWH(W, H), fill("#FFFFFF"))
    speed_lines(c, 540, 1000, t, 1.0, r0=260, n=110, col="#0E0B14", seed=12)
    p = skia.Paint()
    p.setColorFilter(skia.ColorFilters.Blend(color("#0E0B14"), skia.BlendMode.kSrcIn))
    c.save()
    c.translate(540, 1300)
    c.scale(2.2, 2.2)
    c.saveLayer(None, p)
    draw_dragon_front(c, 0, 0, 1.0, t)
    c.restore()
    c.restore()


def shot_schianto(c, t):
    """6c · Lo schianto: schegge, spruzzi, uomini a terra."""
    k = t - URTO
    shake = math.exp(-k * 2.0)
    c.save()
    cam(c, 590, 1240, 1.55, shake, t)
    draw_landscape(c, t, mist=0.5)
    draw_dragon_boat(c, 300, 1350, 0.62, t, crew=True, rowing=False, tilt=-6 * shake)
    draw_dragon_boat(c, 830, 1330, 0.62, t, facing=-1, crew=False, vecchia=True, flags=False, tilt=5 * shake)
    bx, by = 600, 1250
    for dx, up, rot, L, w in SPLINTERS:
        px = bx + dx * 700 * k
        py = by - up * 900 * k + 1100 * k * k
        if py > 1500:
            continue
        c.save()
        c.translate(px, py)
        c.rotate(rot * k * 60)
        r = skia.Rect.MakeLTRB(-L / 2, -w / 2, L / 2, w / 2)
        c.drawRect(r, fill("#8A5A3A"))
        c.drawRect(r, ink(2.5))
        c.restore()
    for dx, up, r in SPRAY:
        px = bx + dx * 500 * k
        py = by + 40 - up * 700 * k + 900 * k * k
        if py < 1500:
            c.drawCircle(px, py, r * (1 + k), fill("#FFFFFF", clamp(0.85 - k * 0.3)))
    # uomini sbalzati
    for j, (sx, sy, rot0) in enumerate(((380, 1180, 1), (250, 1200, -1), (470, 1160, 1))):
        px = sx - 120 * k * (1 + j * 0.3)
        py = sy - 200 * k + 400 * k * k
        if py > 1330:
            py = 1330
        c.save()
        c.translate(px, py)
        c.rotate(rot0 * 80 * min(k, 1.0))
        draw_small_warrior(c, 0, 0, 0.3, Figura((GUERRIERO, GIOVANE, CAPITANO)[j], "nessuna"), t,
                           face=Espr(stupore=1.0))
        c.restore()
    c.restore()


def shot_salto(c, t):
    """7a · I guerrieri saltano a bordo con le armi alzate (sagome contro il cielo)."""
    k = ramp(t, 41.0, 43.6)
    c.save()
    cam(c, 540, 900, 1.1)
    draw_landscape(c, t, mist=0.5)
    c.restore()
    p = skia.Paint()
    p.setColorFilter(skia.ColorFilters.Blend(color("#1A1426"), skia.BlendMode.kSrcIn))
    for j, (x0, delay, arma) in enumerate(((100, 0.0, "spada"), (380, 0.25, "lancia"), (-120, 0.45, "spada"))):
        u = clamp((t - 41.1 - delay) / 1.6)
        x = x0 + 700 * u
        y = 1900 - 1000 * math.sin(u * math.pi) - 200 * u
        c.save()
        c.translate(x, y)
        c.rotate(-15 + 30 * u)
        c.saveLayer(None, p)
        draw_small_warrior(c, 0, 0, 1.0, Figura((CAPITANO, GUERRIERO, GIOVANE)[j], arma), t, "raise",
                           face=Espr(rabbia=1))
        c.restore()
        c.restore()
        for m in range(4):
            c.drawLine(x - 120 - m * 40, y - 300 + m * 50, x - 260 - m * 40, y - 200 + m * 50,
                       stroke("#FFFFFF", 5, a=0.5))


def shot_timone(c, t):
    """7b · Il ponte deserto: il timone gira da solo."""
    c.drawRect(skia.Rect.MakeWH(W, H), linear((0, 0), (0, H), ["#8B7468", "#5E4C45"]))
    for k in range(13):
        y = k * 150
        c.drawRect(skia.Rect.MakeLTRB(0, y, W, y + 146), fill(mix(WOOD_OLD, "#9B8679", (k % 3) / 3)))
        c.drawLine(0, y, W, y, ink(4))
        for j in range(3):
            xx = (k * 337 + j * 401) % W
            c.drawCircle(xx, y + 74, 5, fill("#3A2E2A"))
    # ombre lunghe dei guerrieri appena saliti
    for j, x in enumerate((180, 420, 700)):
        sh = smooth_path([(x, -40), (x + 120, -40), (x + 230, 900), (x + 120, 980), (x + 30, 900)])
        c.drawPath(sh, fill("#1A1222", 0.35, blur=6))
    # corda arrotolata
    for r in range(5):
        c.drawCircle(820, 1520, 120 - r * 18, stroke("#C9B593", 16))
        c.drawCircle(820, 1520, 120 - r * 18, ink(2))
    # timone (barra) che oscilla da solo attorno al perno
    ang = 25 * math.sin((t - 43.6) * 1.4) + 8 * math.sin(t * 3.1)
    c.save()
    c.translate(460, 1250)
    c.rotate(ang - 90)
    bar = skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(-30, -40, 720, 40), 30, 30)
    c.drawRRect(bar, fill("#6A4A32"))
    c.drawRRect(bar, ink(6))
    c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(560, -48, 720, 48), 30, 30), fill("#4A3324"))
    c.restore()
    c.drawCircle(460, 1250, 70, fill(GOLD))
    c.drawCircle(460, 1250, 70, ink(6))
    c.drawCircle(460, 1250, 22, fill(LINE))
    c.drawRect(skia.Rect.MakeWH(W, H), radial((460, 1250), 1200, ["#000000", "#000000"], [0.0, 0.45], [0.4, 1.0]))


def shot_armi_giu(c, t):
    """7c · Le armi si abbassano: la rabbia, senza un colpevole, si spegne."""
    k = ramp(t, 46.4, 48.6)
    c.save()
    cam(c, 540, 1000, 1.25)
    draw_landscape(c, t, mist=0.6)
    c.restore()
    c.save()
    c.translate(540, 1100)
    c.scale(1.05, 1.05)
    e = Espr(rabbia=0.6 * (1 - k), stupore=0.8 * (1 - ramp(t, 47.8, 49.2)), sguardo=(-0.3 * (1 - k), 0.4 * k),
             girato=-0.15, occhi=lerp(1.0, 0.7, ramp(t, 48, 49.2)))
    draw_bust(c, CAPITANO, e, t)
    draw_head(c, CAPITANO, e, t)
    c.restore()
    # la spada che si abbassa ed esce dall'inquadratura
    c.save()
    c.translate(900, lerp(1150, 2200, k))
    c.rotate(lerp(-20, 25, k))
    blade = poly([(-16, 0), (16, 0), (10, -700), (0, -760), (-10, -700)])
    c.drawPath(blade, linear((-16, 0), (16, 0), ["#FFFFFF", "#AFC1D1"]))
    c.drawPath(blade, ink(5))
    c.drawRect(skia.Rect.MakeLTRB(-70, 0, 70, 26), fill(GOLD))
    c.drawRect(skia.Rect.MakeLTRB(-70, 0, 70, 26), ink(5))
    c.restore()


def shot_verso_luce(c, t):
    """8a · La barca vuota prosegue serena verso la luce."""
    k = ramp(t, 49.0, 53.6)
    c.save()
    cam(c, 560, 1000, 1.0)
    draw_landscape(c, t, mist=0.7, sun=1.3)
    draw_dragon_boat(c, lerp(700, 610, k), lerp(1210, 1110, k), lerp(0.4, 0.22, k), t, facing=-1,
                     crew=False, vecchia=True, flags=False)
    c.restore()
    # la loro prua di spalle e due sagome che guardano
    sil = "#1E1828"
    c.drawPath(smooth_path([(-60, H + 40), (60, 1640), (330, 1560), (520, 1600), (640, 1720), (700, H + 40)]),
               fill(sil))
    for x, hgt in ((220, 1360), (420, 1400)):
        c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(x - 55, hgt + 70, x + 55, 1640), 40, 40), fill(sil))
        c.drawCircle(x, hgt + 30, 52, fill(sil))
    c.drawRect(skia.Rect.MakeWH(W, H), fill("#FFF2D8", 0.12 * k))


VOCI_SCURE = [("«E se sbagli?»", 350, 470, 53.2), ("«Non sei pronto»", 700, 660, 53.8), ("«Fermati»", 330, 850, 54.4)]


def shot_giovane(c, t):
    """8b · Il giovane guerriero guarda; le voci scure intorno a lui svaniscono una a una."""
    calma = ramp(t, 55.0, 57.0)
    c.save()
    cam(c, 600, 1020, 1.2)
    draw_landscape(c, t, mist=0.6, sun=1.4)
    c.restore()
    c.drawRect(skia.Rect.MakeWH(W, H), fill("#2A2140", 0.35 * (1 - calma)))
    c.save()
    c.translate(500, 1180)
    c.scale(1.1, 1.1)
    e = Espr(paura=0.6 * (1 - calma), girato=0.35, sguardo=(0.6, -0.3), sorriso=0.35 * ramp(t, 56.4, 57.6),
             occhi=1.0)
    draw_bust(c, GIOVANE, e, t, armor=False)
    draw_head(c, GIOVANE, e, t)
    c.restore()
    f = skia.Font(typeface(TITLE_FONT), 92)
    for k, (txt, x, y, t0) in enumerate(VOCI_SCURE):
        gone = 55.0 + k * 0.75
        a = ramp(t, t0, t0 + 0.6) * (1 - ramp(t, gone, gone + 0.7))
        if a <= 0:
            continue
        rise = 60 * ramp(t, gone, gone + 0.7)
        w = f.measureText(txt)
        blur = 30 * ramp(t, gone, gone + 0.7)
        c.drawString(txt, x - w / 2, y - rise, f, fill("#05020A", 0.75 * a, blur=14 + blur))
        c.drawString(txt, x - w / 2, y - rise, f, fill("#2A1638", a, blur=blur * 0.4))


@dataclass
class Logo:
    image: skia.Image | None = None
    svg: object | None = None


def shot_logo(c, t, logo: Logo):
    """58-62 s · Logo della scuola e «Sii come la barca vuota.»"""
    c.drawRect(skia.Rect.MakeWH(W, H), linear((0, 0), (0, H), ["#2C2546", "#6B4A6E", "#E8A57E"], [0, 0.6, 1]))
    c.drawCircle(540, 820, 760, radial((540, 820), 760, ["#FFE7C2", "#FFE7C2"], [0.45, 0.0]))
    a = ramp(t, 58.2, 59.0)
    sz = 700 * (0.94 + 0.06 * ramp(t, 58.2, 61.5))
    if logo.image is not None:
        iw, ih = logo.image.width(), logo.image.height()
        sc = sz / max(iw, ih)
        dw, dh = iw * sc, ih * sc
        r = skia.Rect.MakeXYWH(540 - dw / 2, 820 - dh / 2, dw, dh)
        rr = skia.RRect.MakeRectXY(r, 44, 44)
        c.drawRRect(skia.RRect.MakeRectXY(r.makeOutset(6, 10), 48, 48), fill("#1A1028", 0.45 * a, blur=34))
        c.save()
        c.clipRRect(rr, skia.ClipOp.kIntersect, True)
        c.drawRect(r, fill("#FFFFFF", a))
        c.drawImageRect(logo.image, r, skia.SamplingOptions(skia.FilterMode.kLinear, skia.MipmapMode.kLinear),
                        skia.Paint(Alpha=int(255 * a)))
        c.restore()
    elif logo.svg is not None:
        c.save()
        c.translate(540 - sz / 2, 820 - sz / 2)
        logo.svg.setContainerSize(skia.Size(sz, sz))
        c.saveLayerAlpha(None, int(255 * a))
        logo.svg.render(c)
        c.restore()
        c.restore()
    else:  # nessun logo trovato: marchio tipografico
        draw_text(c, "KUNG FU", 540, 720, 150, a, TITLE_FONT, tracking=12)
        draw_text(c, "XIN DAO", 540, 880, 110, a, TITLE_FONT, tracking=18)
        draw_text(c, "Lainate", 540, 1010, 70, a * 0.9, ITALIC_FONT, tracking=4)


# ------------------------------------------------------------------ logo: ricerca tra i file del PC

LOGO_EXT = {".png", ".jpg", ".jpeg", ".webp", ".svg"}
LOGO_SCUOLA = Path(__file__).parent / "immagini" / "logo_xin_dao.png"   # dal design «XIN DAO» su Canva


def trova_logo(esplicito: str | None = None) -> Path | None:
    """Cerca il logo della scuola: prima il file indicato, poi tra le cartelle dell'utente
    (preferendo quelle che parlano di kung fu / Xin Dao / Lainate)."""
    if esplicito:
        p = Path(esplicito).expanduser()
        return p if p.exists() else None
    if LOGO_SCUOLA.exists():
        return LOGO_SCUOLA
    home = Path.home()
    best, best_score = None, -1.0
    skip = {"node_modules", ".venv", "venv", "snap", ".cache", ".local", "site-packages", "__pycache__"}
    for root, dirs, files in os.walk(home):
        depth = len(Path(root).relative_to(home).parts)
        dirs[:] = [d for d in dirs if not d.startswith(".") and d not in skip] if depth < 5 else []
        rl = root.lower()
        for f in files:
            ext = os.path.splitext(f)[1].lower()
            fl = f.lower()
            if ext not in LOGO_EXT or "logo" not in fl:
                continue
            score = 1.0
            for kw in ("kung", "xin", "dao", "lainate", "scuola", "wushu"):
                if kw in fl or kw in rl:
                    score += 3.0
            if ext == ".png":
                score += 1.0
            if ext == ".svg":
                score += 0.8
            try:
                score += min(os.path.getsize(os.path.join(root, f)) / 2e6, 1.0)
            except OSError:
                continue
            if score > best_score:
                best, best_score = Path(root) / f, score
    return best if best_score >= 4.0 else best   # anche un "logo" generico va bene, meglio di niente


def carica_logo(path: Path | None) -> Logo:
    if path is None:
        return Logo()
    data = path.read_bytes()
    if path.suffix.lower() == ".svg":
        dom = skia.SVGDOM.MakeFromStream(skia.MemoryStream(data))
        return Logo(svg=dom)
    img = skia.Image.MakeFromEncoded(skia.Data.MakeWithCopy(data))
    return Logo(image=img)


# ------------------------------------------------------------------ montaggio

@dataclass
class Inq:
    inizio: float
    fine: float
    draw: object
    entra: str = "taglio"     # taglio | dissolvenza | lampo


def shots(logo: Logo):
    return [
        Inq(0.0, 7.6, shot_fiume, "dissolvenza"),
        Inq(7.0, 14.0, shot_apparizione, "dissolvenza"),
        Inq(14.0, 20.0, shot_grido),
        Inq(20.0, 22.4, shot_occhi),
        Inq(22.4, 24.6, shot_prua_nemica),
        Inq(24.6, 27.0, shot_guerriero_grida),
        Inq(27.0, 30.0, shot_spada, "lampo"),
        Inq(30.0, 35.0, shot_armi),
        Inq(35.0, URTO, shot_arrivo_muto, "dissolvenza_rapida"),
        Inq(URTO, URTO + 0.3, shot_impatto),
        Inq(URTO + 0.3, 41.4, shot_schianto),
        Inq(41.0, 43.6, shot_salto, "dissolvenza_rapida"),
        Inq(43.6, 46.4, shot_timone),
        Inq(46.4, 49.6, shot_armi_giu),
        Inq(49.0, 53.6, shot_verso_luce, "dissolvenza"),
        Inq(53.0, 58.6, shot_giovane, "dissolvenza"),
        Inq(58.0, 62.0, lambda c, t: shot_logo(c, t, logo), "dissolvenza"),
    ]


class Renderer:
    def __init__(self, width: int = W, height: int = H, logo: Logo | None = None):
        self.width, self.height = width, height
        self.scale = width / W
        self.shots = shots(logo or Logo())
        self.sottotitoli = []          # battute della voce narrante (sottotitoli.crea)
        self._grain = grain_image(width + 64, height + 64, seed=5)
        self._main = skia.Surface(width, height)
        self._aux = skia.Surface(width, height)

    def _draw(self, surface, shot, t):
        c = surface.getCanvas()
        c.clear(skia.ColorBLACK)
        c.save()
        c.scale(self.scale, self.scale)
        shot.draw(c, t)
        c.restore()

    def frame(self, t: float) -> np.ndarray:
        active = [s for s in self.shots if s.inizio <= t < s.fine] or [self.shots[-1]]
        cur = active[-1]
        prev = active[0] if len(active) > 1 else None
        fade = {"dissolvenza": 0.6, "dissolvenza_rapida": 0.3}.get(cur.entra, 0.0)
        if prev is not None and fade > 0 and t < cur.inizio + max(fade, prev.fine - cur.inizio):
            span = max(prev.fine - cur.inizio, 0.05)
            a = ramp(t, cur.inizio, cur.inizio + span)
            self._draw(self._main, prev, t)
            self._draw(self._aux, cur, t)
            self._main.getCanvas().drawImage(self._aux.makeImageSnapshot(), 0, 0, skia.SamplingOptions(),
                                             skia.Paint(Alpha=int(255 * a)))
        else:
            self._draw(self._main, cur, t)
        c = self._main.getCanvas()
        c.save()
        c.scale(self.scale, self.scale)
        if cur.entra == "lampo":
            fl = 1 - ramp(t, cur.inizio, cur.inizio + 0.25)
            if fl > 0:
                c.drawRect(skia.Rect.MakeWH(W, H), fill("#FFFFFF", fl))
        self._overlay(c, t)
        c.restore()
        gx = -int((t * 30 * 7919) % 64)
        gy = -int((t * 30 * 104729) % 64)
        c.drawImage(self._grain, gx, gy, skia.SamplingOptions(), skia.Paint(Alpha=70))
        return self._main.makeImageSnapshot().toarray(colorType=skia.kRGBA_8888_ColorType)

    def _overlay(self, c, t: float) -> None:
        c.drawRect(skia.Rect.MakeWH(W, H), radial((W / 2, H * 0.47), H * 0.8, ["#1C1430", "#1C1430"],
                                                  [0.0, 0.38], [0.5, 1.0]))
        veil = max(1 - ramp(t, 0.0, 1.0), ramp(t, 61.3, 62.0))
        if veil > 0:
            c.drawRect(skia.Rect.MakeWH(W, H), fill("#0E0B14", veil))
        for txt, a0, a1, stile in TESTI:
            if not (a0 - 0.1 <= t <= a1 + 0.1):
                continue
            if stile == "titolo":
                a = window(t, a0, a1, 0.9)
                draw_text(c, txt, W / 2, 520 + 16 * (1 - ramp(t, a0, a0 + 1.2)), 140, a, TITLE_FONT, tracking=4)
                draw_text(c, "i guerrieri", W / 2, 650, 60, a * 0.9, ITALIC_FONT, tracking=3)
            elif stile == "grido":
                pop = 1 + 0.25 * (1 - ramp(t, a0, a0 + 0.2))
                a = window(t, a0, a1, 0.2)
                sfx_text(c, "ATTENTO!", W / 2 - 40, 330, 150 * pop, a, angle=-7, shake=0.4, t=t)
                if t > a0 + 0.5:
                    sfx_text(c, "SPOSTATI!", W / 2 + 60, 500, 150 * (1 + 0.25 * (1 - ramp(t, a0 + 0.5, a0 + 0.7))),
                             window(t, a0 + 0.5, a1, 0.2), angle=5, shake=0.4, t=t)
            elif stile == "grido_forte":
                a = window(t, a0, a1, 0.12)
                sfx_text(c, txt, W / 2, 300, 210 * (1 + 0.3 * (1 - ramp(t, a0, a0 + 0.2))), a, angle=-4,
                         shake=1.0, t=t, fill_col="#FFFFFF", glow="#E8364A")
            elif stile == "impatto":
                a = window(t, a0, a1, 0.15)
                sfx_text(c, txt, W / 2, 560, 300 * (1 + 0.5 * (1 - ramp(t, a0, a0 + 0.15))), a, angle=-10,
                         shake=1.4 * (1 - ramp(t, a0, a0 + 1.5)), t=t)
            elif stile == "frase":
                a = window(t, a0, a1, 0.6)
                draw_text(c, txt, W / 2, 470, 96, a, ITALIC_FONT, max_width=900)
            elif stile == "chiusura":
                a = ramp(t, a0, a0 + 0.8)
                draw_text(c, txt, W / 2, 1360, 92, a, ITALIC_FONT, max_width=940)
        if self.sottotitoli:
            from .sottotitoli import disegna
            disegna(c, t, self.sottotitoli, W)
