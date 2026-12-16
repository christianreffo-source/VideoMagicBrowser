"""Primitive in stile anime: volti con occhi grandi e riflessi, ciocche di capelli, contorni a china,
ombre a due toni (cel shading), sudore, segni di rabbia, linee cinetiche e scritte da manga."""

from __future__ import annotations

import math
from dataclasses import dataclass, field

import skia

from .grafica import clamp, color, ellipse, fill, linear, mix, radial, smooth_path, stroke, typeface

LINE = "#24192A"          # inchiostro dei contorni


def ink(w: float, a: float = 1.0) -> skia.Paint:
    return stroke(LINE, w, a)


def shape(c: skia.Canvas, path: skia.Path, col, lw: float = 5.0, a: float = 1.0) -> None:
    """Forma piena con contorno a china."""
    c.drawPath(path, fill(col, a))
    if lw > 0:
        c.drawPath(path, ink(lw, a))


def limb(c: skia.Canvas, pts, width: float, col, lw: float = 5.0) -> None:
    """Arto/oggetto a tratto spesso con contorno (prima il nero piu' largo, poi il colore)."""
    p = skia.Path()
    p.moveTo(*pts[0])
    if len(pts) == 3:
        p.quadTo(*pts[1], *pts[2])
    else:
        for q in pts[1:]:
            p.lineTo(*q)
    c.drawPath(p, stroke(LINE, width + 2 * lw))
    c.drawPath(p, stroke(col, width))


def poly(points, closed=True) -> skia.Path:
    p = skia.Path()
    p.moveTo(*points[0])
    for q in points[1:]:
        p.lineTo(*q)
    if closed:
        p.close()
    return p


# ------------------------------------------------------------------ personaggi

@dataclass
class Personaggio:
    pelle: str = "#F4CFB4"
    pelle_ombra: str = "#DDA488"
    capelli: str = "#2B2333"
    capelli_luce: str = "#5A4A6E"
    iride: str = "#7A4E2A"
    fascia: str | None = "#C8383D"
    stile: str = "spettinato"         # spettinato | codino | corti
    armatura: str = "#7B2F33"
    armatura_luce: str = "#A8494C"
    veste: str = "#ECE4D6"
    mascella: float = 0.0             # 0 ragazzo, 1 uomo adulto (mento piu' squadrato)
    barba: bool = False
    seed: int = 1


CAPITANO = Personaggio(capelli="#1F1A26", capelli_luce="#4B4260", iride="#5E3B22", fascia="#B8282F",
                       stile="codino", armatura="#6C2A2E", armatura_luce="#9C4146", mascella=1.0,
                       barba=True, seed=3)
GUERRIERO = Personaggio(capelli="#5B3A2A", capelli_luce="#8D6248", iride="#3E6A7A", fascia="#2F5D8C",
                        stile="corti", armatura="#3E4C63", armatura_luce="#5E7090", mascella=0.6, seed=5)
GIOVANE = Personaggio(capelli="#1D1B2B", capelli_luce="#4D5178", iride="#3B4E86", fascia=None,
                      stile="spettinato", armatura="#5C6B7E", armatura_luce="#7D8EA3", veste="#E6E9EE",
                      mascella=0.0, seed=8)


@dataclass
class Espr:
    occhi: float = 1.0        # apertura (0 chiusi)
    stretti: float = 0.0      # occhi socchiusi/strizzati
    rabbia: float = 0.0
    paura: float = 0.0        # sopracciglia preoccupate
    grido: float = 0.0        # bocca spalancata
    stupore: float = 0.0
    sorriso: float = 0.0
    sudore: float = 0.0
    sguardo: tuple = (0.0, 0.0)
    girato: float = 0.0       # -1..1: volto girato verso sinistra/destra
    rossore: float = 0.0


# ------------------------------------------------------------------ capelli

def _back_hair(p: Personaggio, t: float) -> skia.Path:
    import random
    rnd = random.Random(p.seed)
    cx, cy, R = 0.0, -95.0, 214.0
    n = 9 if p.stile != "corti" else 12
    a0, span = math.radians(160), math.radians(220)
    path = skia.Path()
    path.moveTo(cx + math.cos(a0) * R, cy + 150)
    path.lineTo(cx + math.cos(a0) * R, cy + math.sin(a0) * R)
    for i in range(n):
        ab = a0 + span * i / n
        an = a0 + span * (i + 1) / n
        at = ab + (an - ab) * rnd.uniform(0.55, 0.85)
        L = rnd.uniform(55, 115) if p.stile == "spettinato" else rnd.uniform(22, 45)
        sway = 5 * math.sin(t * 1.3 + i)
        tip = (cx + math.cos(at) * (R + L) + sway, cy + math.sin(at) * (R + L))
        nb = (cx + math.cos(an) * R, cy + math.sin(an) * R)
        bulge = R + L * 0.55
        c1 = (cx + math.cos(ab + (at - ab) * 0.4) * bulge, cy + math.sin(ab + (at - ab) * 0.4) * bulge)
        c2 = (cx + math.cos(at + (an - at) * 0.3) * (R + L * 0.2), cy + math.sin(at + (an - at) * 0.3) * (R + L * 0.2))
        path.quadTo(*c1, *tip)
        path.quadTo(*c2, *nb)
    path.lineTo(cx + math.cos(a0 + span) * R, cy + 150)
    path.close()
    return path


def _fringe(p: Personaggio, t: float, e: Espr) -> skia.Path:
    import random
    rnd = random.Random(p.seed * 7 + 1)
    n = 7 if p.stile == "spettinato" else 6
    shift = e.girato * 30
    path = skia.Path()
    path.moveTo(-212 + shift, -40)
    xs = [-205 + 410 * (i + 0.5) / n + shift for i in range(n)]
    for i, x in enumerate(xs):
        tip_y = rnd.uniform(-70, -15) if p.stile == "spettinato" else rnd.uniform(-115, -80)
        lean = rnd.uniform(-28, 28) + 4 * math.sin(t * 1.7 + i)
        notch_y = -125 if p.stile != "codino" else -150
        nx = x + 205 / n
        path.quadTo(x - 18 + lean, (tip_y + notch_y) / 2, x + lean, tip_y)
        path.quadTo(x + 14 + lean * 0.5, (tip_y + notch_y) / 2, nx, notch_y)
    path.lineTo(214 + shift, -40)
    path.lineTo(222, -150)
    path.cubicTo(200, -330, -200, -330, -222, -150)
    path.close()
    return path


def draw_hair_back(c, p: Personaggio, t: float) -> None:
    hp = _back_hair(p, t)
    shape(c, hp, p.capelli, 5)
    if p.stile == "codino":   # crocchia del capitano
        c.drawCircle(0, -330, 62, fill(p.capelli))
        c.drawCircle(0, -330, 62, ink(5))
        c.drawRect(skia.Rect.MakeLTRB(-40, -290, 40, -270), fill("#C9A243"))
        c.drawRect(skia.Rect.MakeLTRB(-40, -290, 40, -270), ink(4))


def draw_hair_front(c, p: Personaggio, t: float, e: Espr) -> None:
    fp = _fringe(p, t, e)
    c.drawPath(fp, fill(p.capelli))
    c.save()
    c.clipPath(fp, doAntiAlias=True)
    # anello di luce tipico degli anime
    ring = skia.Path()
    ring.addArc(ellipse(e.girato * 30, -150, 170, 95), 200, 140)
    c.drawPath(ring, stroke(p.capelli_luce, 26, a=0.85))
    c.drawPath(ring, stroke(mix(p.capelli_luce, "#FFFFFF", 0.4), 7, a=0.6))
    c.restore()
    c.drawPath(fp, ink(5))
    if p.fascia:
        band = skia.Path()
        band.moveTo(-218, -168)
        band.quadTo(0, -206, 218, -168)
        band.lineTo(214, -132)
        band.quadTo(0, -170, -214, -132)
        band.close()
        shape(c, band, p.fascia, 4.5)
        c.drawLine(-190, -160, 190, -160, stroke(mix(p.fascia, "#FFFFFF", 0.35), 5, a=0.7))


def draw_headband_tails(c, p: Personaggio, t: float) -> None:
    if not p.fascia:
        return
    for k in (0, 1):
        tail = skia.Path()
        x0, y0 = 205, -150
        w1 = 16 * math.sin(t * 6 + k)
        w2 = 26 * math.sin(t * 6 + 1.2 + k)
        tail.moveTo(x0, y0 - 10)
        tail.quadTo(x0 + 70, y0 - 30 + w1 + k * 30, x0 + 150, y0 - 10 + w2 + k * 40)
        tail.lineTo(x0 + 140, y0 + 18 + w2 + k * 40)
        tail.quadTo(x0 + 60, y0 + w1 + k * 30, x0, y0 + 14)
        tail.close()
        shape(c, tail, mix(p.fascia, "#000000", 0.12 * k), 4)


# ------------------------------------------------------------------ volto

def face_path(p: Personaggio, e: Espr) -> skia.Path:
    j = p.mascella
    g = e.girato * 18
    pts = [(-196 + g, -130), (-200 + g, 10), (-180 + g, 120 + 15 * j), (-110 + g * 1.4, 225 + 10 * j),
           (-30 * j + g * 2, 268 + 6 * j), (30 * j + g * 2, 268 + 6 * j), (110 + g * 1.4, 225 + 10 * j),
           (180 + g, 120 + 15 * j), (200 + g, 10), (196 + g, -130), (0 + g, -230)]
    return smooth_path(pts, closed=True)


def _eye(c, p: Personaggio, e: Espr, sx: int, t: float) -> None:
    g = e.girato * 42
    ex, ey = sx * 94 + g, 18.0
    far = 1 - 0.22 * abs(e.girato) * (1 if sx * e.girato < 0 else 0)
    open_ = e.occhi * (1 - 0.6 * e.stretti) * (1 + 0.25 * e.stupore)
    if open_ < 0.12:
        lid = skia.Path()
        lid.moveTo(ex - sx * 58, ey)
        lid.quadTo(ex, ey + 22, ex + sx * 62, ey - 6)
        c.drawPath(lid, ink(9))
        return
    Hh = 64 * open_ * far
    inner = (ex - sx * 60 * far, ey + 6)
    outer = (ex + sx * 70 * far, ey - 8 - 8 * e.paura)
    top_in = ey - Hh * (1 - 0.6 * e.rabbia) + 10 * e.rabbia
    top_out = ey - Hh * 1.05
    low = ey + 40 * open_ * (1 - 0.35 * e.stretti)
    eye = skia.Path()
    eye.moveTo(*inner)
    eye.cubicTo(ex - sx * 40, top_in, ex + sx * 34, top_out, *outer)
    eye.cubicTo(ex + sx * 44, low, ex - sx * 28, low, *inner)
    eye.close()
    c.drawPath(eye, fill("#FFFDF7"))
    c.save()
    c.clipPath(eye, doAntiAlias=True)
    shrink = 1 - 0.35 * max(e.stupore, e.paura * 0.6)
    ix = ex + e.sguardo[0] * 18 + g * 0.15
    iy = ey + 6 + e.sguardo[1] * 10
    rx, ry = 39 * shrink * far, 54 * shrink
    c.drawOval(ellipse(ix, iy, rx, ry),
               linear((0, iy - ry), (0, iy + ry), [mix(p.iride, "#000000", 0.55), p.iride,
                                                     mix(p.iride, "#FFE9B0", 0.45)], [0, 0.55, 1]))
    c.drawOval(ellipse(ix, iy, rx, ry), stroke(mix(p.iride, "#000000", 0.6), 3))
    c.drawOval(ellipse(ix, iy + 6, rx * 0.7, ry * 0.55), stroke(mix(p.iride, "#FFE9B0", 0.6), 3, a=0.7))
    c.drawOval(ellipse(ix, iy + 2, rx * 0.42, ry * 0.46), fill("#140E18"))
    # ombra della palpebra
    c.drawRect(skia.Rect.MakeLTRB(ex - 80, ey - 80, ex + 80, top_out + 16), fill("#6A5A78", 0.28))
    # riflessi
    c.drawOval(ellipse(ix - sx * 13, iy - 20, 14 * shrink, 17 * shrink), fill("#FFFFFF"))
    c.drawCircle(ix + sx * 14, iy + 22, 6.5 * shrink, fill("#FFFFFF", 0.9))
    c.restore()
    # palpebra superiore spessa + ciglia esterne
    up = skia.Path()
    up.moveTo(*inner)
    up.cubicTo(ex - sx * 40, top_in, ex + sx * 34, top_out, *outer)
    c.drawPath(up, ink(11))
    lash = poly([(outer[0] - sx * 6, outer[1] - 4), (outer[0] + sx * 20, outer[1] - 16),
                 (outer[0] + sx * 4, outer[1] + 6)])
    c.drawPath(lash, fill(LINE))
    lowp = skia.Path()
    lowp.moveTo(ex + sx * 40, low - 8)
    lowp.quadTo(ex + sx * 10, low + 2, ex - sx * 20, low - 4)
    c.drawPath(lowp, ink(3.5))


def _brow(c, p: Personaggio, e: Espr, sx: int) -> None:
    g = e.girato * 40
    ex = sx * 94 + g
    yi = -66 + 32 * e.rabbia - 24 * e.stupore - 20 * e.paura
    yo = -84 - 8 * e.rabbia - 28 * e.stupore + 10 * e.paura
    thick = 15 + 6 * p.mascella
    br = poly([(ex - sx * 54, yi), (ex + sx * 70, yo), (ex + sx * 66, yo + thick * 0.45),
               (ex - sx * 50, yi + thick)])
    c.drawPath(br, fill(p.capelli))
    c.drawPath(br, ink(3))


def _mouth(c, p: Personaggio, e: Espr) -> None:
    g = e.girato * 48
    mx, my = g, 180.0
    if e.grido > 0.08:
        w = 50 + 85 * e.grido
        h = 34 + 105 * e.grido
        m = skia.Path()
        m.moveTo(mx - w / 2, my - h * 0.25)
        m.quadTo(mx, my - h * 0.42, mx + w / 2, my - h * 0.25)
        m.quadTo(mx + w * 0.42, my + h * 0.7, mx, my + h * 0.75)
        m.quadTo(mx - w * 0.42, my + h * 0.7, mx - w / 2, my - h * 0.25)
        m.close()
        c.drawPath(m, fill("#5B2533"))
        c.save()
        c.clipPath(m, doAntiAlias=True)
        c.drawRect(skia.Rect.MakeLTRB(mx - w, my - h, mx + w, my - h * 0.18), fill("#FFFBF4"))
        c.drawOval(ellipse(mx, my + h * 0.68, w * 0.36, h * 0.24), fill("#D86B78"))
        c.restore()
        c.drawPath(m, ink(5))
        return
    if e.stupore > 0.3:
        r = 14 + 16 * e.stupore
        c.drawOval(ellipse(mx, my + 8, r * 0.8, r), fill("#5B2533"))
        c.drawOval(ellipse(mx, my + 8, r * 0.8, r), ink(4))
        return
    curve = 20 * e.sorriso - 16 * e.rabbia - 10 * e.paura
    w = 64 - 14 * e.rabbia
    m = skia.Path()
    m.moveTo(mx - w / 2, my - curve * 0.35)
    m.quadTo(mx, my + curve, mx + w / 2, my - curve * 0.35 - 6 * e.rabbia)
    c.drawPath(m, ink(6))


def _sweat(c, e: Espr, t: float) -> None:
    if e.sudore <= 0.02:
        return
    for k, (x, y0, s) in enumerate(((170, -70, 1.0), (-176, -20, 0.8), (130, 40, 0.65))):
        if e.sudore < 0.35 * k:
            continue
        y = y0 + ((t * 40 + k * 23) % 60)
        d = skia.Path()
        d.moveTo(x, y - 34 * s)
        d.cubicTo(x + 22 * s, y, x + 20 * s, y + 26 * s, x, y + 26 * s)
        d.cubicTo(x - 20 * s, y + 26 * s, x - 22 * s, y, x, y - 34 * s)
        d.close()
        c.drawPath(d, fill("#CFEAF8", 0.95))
        c.drawPath(d, stroke("#4F7DA6", 3.5))
        c.drawCircle(x - 6 * s, y + 8 * s, 5 * s, fill("#FFFFFF"))


def _anger_mark(c, e: Espr, t: float) -> None:
    if e.rabbia < 0.6:
        return
    s = 1 + 0.12 * math.sin(t * 14)
    x, y = 150, -215
    for ang in (45, 135, 225, 315):
        a = math.radians(ang)
        p = skia.Path()
        p.moveTo(x + math.cos(a) * 10 * s, y + math.sin(a) * 10 * s)
        p.quadTo(x + math.cos(a + 0.5) * 30 * s, y + math.sin(a + 0.5) * 30 * s,
                 x + math.cos(a) * 36 * s, y + math.sin(a) * 36 * s)
        c.drawPath(p, stroke("#D7263D", 9 * s, a=(e.rabbia - 0.6) / 0.4))


def draw_head(c: skia.Canvas, p: Personaggio, e: Espr, t: float) -> None:
    """Testa completa in coordinate locali (larghezza del viso ~400)."""
    draw_headband_tails(c, p, t)
    draw_hair_back(c, p, t)
    # collo
    neck = poly([(-62, 190), (62, 190), (70, 340), (-70, 340)])
    shape(c, neck, p.pelle, 5)
    c.drawPath(poly([(-62, 190), (62, 190), (66, 270), (-66, 250)]), fill(p.pelle_ombra))
    # orecchie
    for sx in (-1, 1):
        c.drawOval(ellipse(sx * 196 + e.girato * 14, 40, 26, 46), fill(p.pelle))
        c.drawOval(ellipse(sx * 196 + e.girato * 14, 40, 26, 46), ink(4.5))
    fp = face_path(p, e)
    c.drawPath(fp, fill(p.pelle))
    c.save()
    c.clipPath(fp, doAntiAlias=True)
    # ombra a due toni: lato in ombra e sotto la frangia
    side = -1 if e.girato >= 0 else 1
    c.drawPath(smooth_path([(side * 210, -150), (side * 150, -30), (side * 160, 120), (side * 80, 280),
                            (side * 260, 300), (side * 260, -150)]), fill(p.pelle_ombra, 0.85))
    c.drawOval(ellipse(e.girato * 30, -120, 240, 70), fill(p.pelle_ombra, 0.8))
    if p.barba:
        c.drawPath(smooth_path([(-120, 210), (-60, 196), (0, 230), (60, 196), (120, 210), (60, 286),
                                (-60, 286)]), fill(mix(p.capelli, p.pelle, 0.55), 0.7))
    # rossore (rabbia o fatica): tratteggio sulle guance
    blush = max(e.rossore, e.rabbia * 0.7)
    if blush > 0.02:
        for sx in (-1, 1):
            c.drawOval(ellipse(sx * 120 + e.girato * 30, 105, 62, 26), fill("#F08A8A", 0.45 * blush, blur=6))
            for k in range(3):
                xx = sx * 100 + k * 16 + e.girato * 30
                c.drawLine(xx, 112, xx + 12, 96, stroke("#D9535F", 3, a=0.7 * blush))
    if e.rabbia > 0.2:
        c.drawRect(skia.Rect.MakeLTRB(-260, -260, 260, -60), fill("#3B2A6B", 0.22 * e.rabbia))
    c.restore()
    c.drawPath(fp, ink(5.5))
    for sx in (-1, 1):
        _eye(c, p, e, sx, t)
        _brow(c, p, e, sx)
    nx = 10 + e.girato * 55
    nose = skia.Path()
    nose.moveTo(nx, 92)
    nose.lineTo(nx + 10, 124)
    nose.lineTo(nx - 6, 126)
    c.drawPath(nose, ink(4))
    _mouth(c, p, e)
    draw_hair_front(c, p, t, e)
    _sweat(c, e, t)
    _anger_mark(c, e, t)


def draw_bust(c: skia.Canvas, p: Personaggio, e: Espr, t: float, armor: bool = True) -> None:
    """Spalle e busto (veste incrociata + spallacci), sotto la testa. Coordinate come draw_head."""
    torso = smooth_path([(-90, 300), (-330, 400), (-430, 620), (-470, 1100), (470, 1100), (430, 620),
                         (330, 400), (90, 300)], closed=True)
    shape(c, torso, p.veste, 6)
    c.save()
    c.clipPath(torso, doAntiAlias=True)
    c.drawRect(skia.Rect.MakeLTRB(120, 300, 600, 1200), fill(mix(p.veste, "#5A5470", 0.25)))
    # colletto incrociato
    collar = poly([(-80, 300), (0, 470), (80, 300), (130, 320), (0, 560), (-130, 320)])
    shape(c, collar, mix(p.veste, "#000000", 0.18), 4)
    if armor:
        for sx in (-1, 1):
            plate = smooth_path([(sx * 140, 330), (sx * 360, 360), (sx * 470, 520), (sx * 430, 640),
                                 (sx * 250, 560), (sx * 150, 450)])
            shape(c, plate, p.armatura, 5)
            for k in range(3):
                y = 420 + k * 60
                c.drawLine(sx * 200, y, sx * 420, y + 30, stroke(p.armatura_luce, 6, a=0.9))
                c.drawLine(sx * 200, y + 8, sx * 420, y + 38, ink(3))
        vest = poly([(-260, 600), (-130, 520), (0, 600), (130, 520), (260, 600), (300, 1200), (-300, 1200)])
        shape(c, vest, p.armatura, 5)
        for row in range(6):
            for col_ in range(-4, 5):
                x = col_ * 60 + (row % 2) * 30
                y = 640 + row * 70
                sc = skia.Path()
                sc.addArc(ellipse(x, y, 30, 30), 0, 180)
                c.drawPath(sc, stroke(p.armatura_luce, 5, a=0.8))
    c.restore()


# ------------------------------------------------------------------ figure intere stilizzate

@dataclass
class Figura:
    """Guerriero a figura intera, piccolo (sfondo e scene d'azione)."""
    pers: Personaggio
    arma: str = "spada"       # spada | lancia | arco | remo | nessuna


def draw_small_warrior(c, x: float, y: float, s: float, f: Figura, t: float, pose: str = "stand",
                       face: Espr | None = None, facing: int = 1, phase: float = 0.0) -> None:
    """Guerriero di fronte/tre quarti alto circa 520*s, piedi in (x, y)."""
    p = f.pers
    c.save()
    c.translate(x, y)
    c.scale(s * facing, s)
    lw = 5 / max(s, 0.3) * 0.7
    # gambe
    for sx in (-1, 1):
        limb(c, [(sx * 34, -230), (sx * 52, -120), (sx * 46, -10)], 50, mix(p.veste, "#4B4560", 0.35), lw)
        c.drawOval(ellipse(sx * 50, -6, 34, 16), fill("#2E2633"))
    # busto
    torso = smooth_path([(-70, -400), (70, -400), (88, -300), (76, -210), (-76, -210), (-88, -300)])
    shape(c, torso, p.armatura, lw)
    c.drawLine(-60, -230, 60, -230, stroke("#C9A243", 12))
    c.drawPath(poly([(-30, -400), (0, -340), (30, -400)]), fill(p.veste))
    # braccia + arma
    sh_l, sh_r = (-84, -385), (84, -385)
    if f.arma == "spada" and pose == "raise":
        swing = 0.25 * math.sin(t * 3 + phase)
        hand = (110, -560 + 20 * swing)
        limb(c, [sh_r, (140, -470), hand], 34, p.veste, lw)
        tip = (hand[0] + 40 + 120 * swing, hand[1] - 300)
        limb(c, [hand, tip], 16, "#DCE3EA", lw * 0.8)
        c.drawLine(hand[0] - 30, hand[1] + 8, hand[0] + 30, hand[1] - 8, stroke("#C9A243", 12))
        limb(c, [sh_l, (-120, -300), (-90, -240)], 34, p.veste, lw)
    elif f.arma == "lancia":
        limb(c, [sh_r, (120, -300), (60, -250)], 34, p.veste, lw)
        limb(c, [sh_l, (-80, -290), (-20, -280)], 34, p.veste, lw)
        limb(c, [(-200, -200), (380, -360)], 12, "#8A5A3A", lw * 0.8)
        c.drawPath(poly([(380, -360), (460, -395), (395, -330)]), fill("#DCE3EA"))
        c.drawPath(poly([(380, -360), (460, -395), (395, -330)]), ink(lw * 0.7))
    elif f.arma == "arco":
        pull = 0.5 + 0.5 * math.sin(t * 1.2 + phase)
        limb(c, [sh_l, (-180, -420), (-250, -430)], 32, p.veste, lw)
        bow = skia.Path()
        bow.moveTo(-250, -600)
        bow.quadTo(-330, -430, -250, -260)
        c.drawPath(bow, stroke(LINE, 18 + 2 * lw))
        c.drawPath(bow, stroke("#7A4A2A", 18))
        hx = -60 + 30 * pull
        c.drawLine(-250, -600, hx, -430, ink(3))
        c.drawLine(-250, -260, hx, -430, ink(3))
        limb(c, [sh_r, (40, -410), (hx, -430)], 32, p.veste, lw)
        c.drawLine(hx, -430, -330, -430, stroke("#5A3A22", 6))
    else:
        limb(c, [sh_r, (120, -300), (100, -230)], 34, p.veste, lw)
        limb(c, [sh_l, (-120, -300), (-100, -230)], 34, p.veste, lw)
    for sx in (-1, 1):
        c.drawPath(smooth_path([(sx * 60, -410), (sx * 130, -400), (sx * 125, -350), (sx * 70, -360)]),
                   fill(p.armatura_luce))
    # testa
    c.save()
    c.translate(0, -520)
    c.scale(0.33, 0.33)
    draw_head(c, p, face or Espr(rabbia=0.7, stretti=0.4), t)
    c.restore()
    c.restore()


def draw_rower(c, x: float, y: float, s: float, p: Personaggio, phase: float) -> None:
    """Rematore di profilo (verso destra) in sincronia: phase in radianti."""
    lean = 0.35 * math.sin(phase)
    c.save()
    c.translate(x, y)
    c.scale(s, s)
    hip = (0, 0)
    shl = (hip[0] + 90 * math.sin(lean), -90 * math.cos(lean))
    limb(c, [hip, shl], 46, p.armatura, 3.5)
    c.drawCircle(shl[0] + 14, shl[1] - 46, 30, fill(p.pelle))
    c.drawCircle(shl[0] + 14, shl[1] - 46, 30, ink(3.5))
    c.drawPath(smooth_path([(shl[0] - 20, shl[1] - 60), (shl[0] + 14, shl[1] - 84), (shl[0] + 44, shl[1] - 60),
                            (shl[0] + 20, shl[1] - 62), (shl[0] - 4, shl[1] - 30)]), fill(p.capelli))
    if p.fascia:
        c.drawLine(shl[0] - 12, shl[1] - 60, shl[0] + 42, shl[1] - 60, stroke(p.fascia, 8))
    c.drawCircle(shl[0] + 32, shl[1] - 48, 3.5, fill(LINE))
    hands = (shl[0] + 60 + 40 * math.sin(phase), shl[1] + 40)
    limb(c, [shl, hands], 22, p.veste, 3)
    c.restore()


# ------------------------------------------------------------------ effetti manga

def speed_lines(c, cx: float, cy: float, t: float, strength: float, r0: float = 380, n: int = 70,
                col: str = "#FFFFFF", seed: int = 0) -> None:
    if strength <= 0:
        return
    import random
    rnd = random.Random(seed + int(t * 12))
    for i in range(n):
        a = rnd.uniform(0, 2 * math.pi)
        r1 = r0 * rnd.uniform(0.9, 1.6)
        r2 = 2200
        w = rnd.uniform(3, 14)
        p = poly([(cx + math.cos(a) * r1, cy + math.sin(a) * r1),
                  (cx + math.cos(a + w / r2) * r2, cy + math.sin(a + w / r2) * r2),
                  (cx + math.cos(a - w / r2) * r2, cy + math.sin(a - w / r2) * r2)])
        c.drawPath(p, fill(col, 0.75 * strength))


def sfx_text(c, text: str, cx: float, cy: float, size: float, alpha: float, angle: float = -6.0,
             fill_col: str = "#FFE45C", edge: str = "#24192A", glow: str | None = "#FF6A3D",
             shake: float = 0.0, t: float = 0.0) -> None:
    """Scritta da fumetto: lettere spesse con bordo nero e alone colorato."""
    if alpha <= 0.01:
        return
    f = skia.Font(typeface("Bangers-Regular.ttf"), size)
    w = f.measureText(text)
    c.save()
    c.translate(cx + shake * math.sin(t * 61) * 8, cy + shake * math.cos(t * 47) * 8)
    c.rotate(angle)
    x, y = -w / 2, size * 0.35
    blob = skia.TextBlob.MakeFromString(text, f)
    if glow:
        c.drawTextBlob(blob, x, y, stroke(glow, size * 0.22, a=0.7 * alpha, blur=size * 0.06))
    c.drawTextBlob(blob, x + size * 0.05, y + size * 0.06, fill(edge, alpha))
    c.drawTextBlob(blob, x, y, stroke(edge, size * 0.12, a=alpha))
    c.drawTextBlob(blob, x, y, linear((0, y - size), (0, y), [mix(fill_col, "#FFFFFF", 0.5), fill_col],
                                      alpha=alpha))
    c.restore()


def god_rays(c, cx: float, cy: float, t: float, col: str, alpha: float, n: int = 14, length: float = 2600) -> None:
    for i in range(n):
        a = math.radians(200 + 140 * i / (n - 1) + 2 * math.sin(t * 0.3 + i))
        w = math.radians(2.2 + 1.6 * math.sin(i * 1.7))
        p = poly([(cx, cy), (cx + math.cos(a - w) * length, cy + math.sin(a - w) * length),
                  (cx + math.cos(a + w) * length, cy + math.sin(a + w) * length)])
        c.drawPath(p, fill(col, alpha * (0.5 + 0.5 * math.sin(i * 2.3 + t * 0.5) ** 2), blur=18))
