"""«La barca vuota: i guerrieri» — versione con illustrazioni anime generate dall'IA.

Le 15 illustrazioni (9:16, 1080x1920) in immagini/guerrieri/ diventano inquadrature animate:
movimenti di camera lenti (zoom e panoramiche), nebbia che scorre, raggi di luce, scosse,
linee cinetiche, schegge e spruzzi allo schianto, fotogramma d'impatto in negativo.
Voce, musica, testi a schermo e logo sono gli stessi della versione disegnata (guerrieri.py),
con gli stessi tempi.
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

import numpy as np
import skia

from . import guerrieri as base
from .anime import god_rays, speed_lines
from .grafica import TITLE_FONT, clamp, fill, lerp, radial, ramp, smooth, typeface
from .guerrieri import DURATA, SCENE, TESTI, URTO, Logo, carica_logo, shot_logo, trova_logo  # noqa: F401

W, H = base.W, base.H
IMMAGINI = Path(__file__).parent / "immagini" / "guerrieri"
SAMPLING = skia.SamplingOptions(skia.FilterMode.kLinear, skia.MipmapMode.kLinear)


@lru_cache(maxsize=None)
def immagine(nome: str) -> skia.Image:
    for ext in (".jpg", ".png", ".webp"):
        p = IMMAGINI / f"{nome}{ext}"
        if p.exists():
            img = skia.Image.MakeFromEncoded(skia.Data.MakeWithCopy(p.read_bytes()))
            return img.withDefaultMipmaps() if img is not None else img
    raise FileNotFoundError(f"manca l'illustrazione {nome} in {IMMAGINI}")


# ------------------------------------------------------------------ filtri colore

def _matrix(m) -> skia.ColorFilter:
    return skia.ColorFilters.Matrix([float(v) for v in m])


def desatura(k: float, scuro: float = 0.0) -> skia.ColorFilter:
    """k = 0 colori pieni, 1 grigio; scuro abbassa la luminosita'."""
    lr, lg, lb = 0.2126, 0.7152, 0.0722
    g = 1 - scuro
    rows = []
    for i in range(3):
        row = [lerp(1.0 if j == i else 0.0, (lr, lg, lb)[j], k) * g for j in range(3)]
        rows += row + [0.0, 0.0]
    return _matrix(rows + [0, 0, 0, 1, 0])


def negativo_manga() -> skia.ColorFilter:
    """Fotogramma d'impatto: bianco e nero invertito, molto contrastato."""
    a, b = -2.2, 1.55
    lr, lg, lb = 0.2126, 0.7152, 0.0722
    row = [a * lr, a * lg, a * lb, 0, b]
    return _matrix(row + row + row + [0, 0, 0, 1, 0])


# ------------------------------------------------------------------ nebbia: trama periodica che scorre

def _noise(w: int, h: int, seed: int, scala: float) -> np.ndarray:
    rng = np.random.default_rng(seed)
    f = np.fft.fft2(rng.standard_normal((h, w)))
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.fftfreq(w)[None, :]
    f *= np.exp(-((fx * w / scala * 2.4) ** 2 + (fy * h / scala) ** 2))   # banchi allungati in orizzontale
    n = np.real(np.fft.ifft2(f))
    return (n - n.mean()) / (n.std() + 1e-9)


@lru_cache(maxsize=None)
def trama_nebbia(seed: int = 3) -> skia.Image:
    w, h = 540, 960                       # meta' risoluzione: viene ingrandita con filtro lineare
    n = 0.65 * _noise(w, h, seed, 5) + 0.35 * _noise(w, h, seed + 1, 13)
    a = np.clip((n + 0.2) * 0.9, 0, 1) ** 1.6
    y = np.linspace(0, 1, h)[:, None]
    a *= 0.35 + 0.65 * np.exp(-((y - 0.62) / 0.28) ** 2)
    rgba = np.empty((h, w, 4), np.uint8)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = 246, 238, 250
    rgba[..., 3] = (a * 255).astype(np.uint8)
    return skia.Image.fromarray(rgba, colorType=skia.kRGBA_8888_ColorType, alphaType=skia.kUnpremul_AlphaType)


def nebbia(c, t: float, alpha: float, velocita: float = 18.0, seed: int = 3, dy: float = 0.0) -> None:
    if alpha <= 0:
        return
    img = trama_nebbia(seed)
    ox = -((t * velocita) % W)
    p = skia.Paint(Alpha=int(255 * clamp(alpha)))
    for k in (0, 1):
        c.drawImageRect(img, skia.Rect.MakeXYWH(ox + k * W, dy, W, H), SAMPLING, p)


# ------------------------------------------------------------------ particelle

_rng = random.Random(8)
SCHEGGE = [(_rng.uniform(-math.pi, 0.15), _rng.uniform(500, 1500), _rng.uniform(-9, 9),
            _rng.uniform(14, 52), _rng.uniform(5, 13), _rng.choice(["#5A3A2A", "#7A5038", "#A32C2E", "#3B2A22"]))
           for _ in range(70)]
GOCCE = [(_rng.uniform(-math.pi * 0.95, -math.pi * 0.05), _rng.uniform(400, 1300), _rng.uniform(4, 15))
         for _ in range(140)]
PULVISCOLO = [(_rng.uniform(0, W), _rng.uniform(0, H), _rng.uniform(1.5, 4.5), _rng.uniform(0, 6.28))
              for _ in range(60)]


def schegge(c, t: float, t0: float, cx: float, cy: float) -> None:
    dt = t - t0
    if dt < 0 or dt > 3.2:
        return
    g = 1400.0
    for ang, v, rot, lung, larg, col in SCHEGGE:
        x = cx + math.cos(ang) * v * dt
        y = cy + math.sin(ang) * v * dt + 0.5 * g * dt * dt
        if y > H + 100:
            continue
        a = 1 - ramp(dt, 2.2, 3.2)
        c.save()
        c.translate(x, y)
        c.rotate(math.degrees(rot * dt) + ang * 40)
        r = skia.Rect.MakeXYWH(-lung / 2, -larg / 2, lung, larg)
        c.drawRect(r, fill(col, a))
        c.drawRect(skia.Rect.MakeXYWH(-lung / 2, -larg / 2, lung, larg * 0.35), fill("#D8B48A", 0.5 * a))
        c.restore()


def spruzzi(c, t: float, t0: float, cx: float, cy: float) -> None:
    dt = t - t0
    if dt < 0 or dt > 2.6:
        return
    g = 1100.0
    a = 1 - ramp(dt, 1.4, 2.6)
    for ang, v, r in GOCCE:
        x = cx + math.cos(ang) * v * dt * 1.2
        y = cy + math.sin(ang) * v * dt + 0.5 * g * dt * dt
        c.drawCircle(x, y, r * (1 + dt), fill("#FFFFFF", 0.75 * a, blur=r * 0.6))
    # velo d'acqua iniziale
    c.drawCircle(cx, cy, 300 + 900 * dt, fill("#FFFFFF", 0.55 * (1 - ramp(dt, 0.0, 0.7)), blur=80))


def pulviscolo(c, t: float, alpha: float, col: str = "#FFE6B0") -> None:
    """granelli di luce che salgono piano (scene calme)."""
    if alpha <= 0:
        return
    for x, y, r, ph in PULVISCOLO:
        yy = (y - t * 22) % H
        xx = x + 18 * math.sin(t * 0.6 + ph)
        tw = 0.5 + 0.5 * math.sin(t * 2.1 + ph * 3)
        c.drawCircle(xx, yy, r, fill(col, alpha * tw, blur=r * 0.8))


def bagliore(c, x: float, y: float, k: float, size: float = 160) -> None:
    """stella di luce sulla lama."""
    if k <= 0:
        return
    c.drawCircle(x, y, size * 0.5, fill("#FFF6D8", 0.8 * k, blur=size * 0.25))
    for ang, ln in ((0, 1.0), (90, 1.0), (45, 0.45), (135, 0.45)):
        c.save()
        c.translate(x, y)
        c.rotate(ang)
        c.drawRect(skia.Rect.MakeXYWH(-size * ln, -2.5, 2 * size * ln, 5), fill("#FFFFFF", k, blur=3))
        c.restore()
    c.drawCircle(x, y, 10, fill("#FFFFFF", k))


def letterbox(c, k: float, h: float = 330) -> None:
    if k <= 0:
        return
    c.drawRect(skia.Rect.MakeXYWH(0, 0, W, h * k), fill("#000000"))
    c.drawRect(skia.Rect.MakeXYWH(0, H - h * k, W, h * k), fill("#000000"))


# ------------------------------------------------------------------ inquadratura animata

@dataclass
class Moto:
    """Movimento di camera sull'illustrazione (coordinate dell'immagine 1080x1920)."""
    z0: float = 1.0
    z1: float = 1.1
    p0: tuple = (W / 2, H / 2)
    p1: tuple = (W / 2, H / 2)
    scossa: float = 0.0          # ampiezza in px
    scossa_da: float = -1.0      # dal secondo... (la scossa si smorza in 1,8 s)
    dondolio: float = 0.0        # gradi di rollio (barca che dondola)
    curva: str = "morbida"       # morbida | lineare | accelera


def _k(t, t0, t1, curva):
    x = clamp((t - t0) / max(t1 - t0, 1e-6))
    if curva == "lineare":
        return x
    if curva == "accelera":
        return x * x
    return smooth(x) * 0.5 + x * 0.5      # morbida ma senza fermarsi del tutto


@dataclass
class Quadro:
    inizio: float
    fine: float
    nome: str
    moto: Moto = field(default_factory=Moto)
    entra: str = "taglio"
    filtro: object = None                 # funzione t -> ColorFilter | None
    sopra_img: object = None              # effetti agganciati all'immagine (si muovono con la camera)
    sopra: object = None                  # effetti a schermo

    def draw(self, c, t: float) -> None:
        m = self.moto
        k = _k(t, self.inizio, self.fine, m.curva)
        z = lerp(m.z0, m.z1, k)
        cx, cy = lerp(m.p0[0], m.p1[0], k), lerp(m.p0[1], m.p1[1], k)
        sx = sy = 0.0
        if m.scossa > 0:
            amp = m.scossa
            if m.scossa_da >= 0:
                amp *= 0.0 if t < m.scossa_da else math.exp(-(t - m.scossa_da) * 1.6)
            sx = amp * (math.sin(t * 61) + 0.6 * math.sin(t * 97 + 1.3))
            sy = amp * (math.cos(t * 53) + 0.6 * math.sin(t * 89 + 0.4))
        rot = m.dondolio * math.sin(t * 0.9)
        # margine: la camera non deve mai mostrare il bordo dell'immagine
        need = 1 + 2 * (abs(sx) + abs(sy)) / W + abs(math.radians(rot)) * 1.2
        z = max(z, need)
        hw, hh = W / (2 * z), H / (2 * z)
        cx, cy = clamp(cx, hw, W - hw), clamp(cy, hh, H - hh)
        c.save()
        c.translate(W / 2 + sx, H / 2 + sy)
        c.rotate(rot)
        c.scale(z, z)
        c.translate(-cx, -cy)
        p = skia.Paint()
        if self.filtro is not None:
            cf = self.filtro(t)
            if cf is not None:
                p.setColorFilter(cf)
        c.drawImageRect(immagine(self.nome), skia.Rect.MakeWH(W, H), SAMPLING, p)
        if self.sopra_img:
            self.sopra_img(c, t)
        c.restore()
        if self.sopra:
            self.sopra(c, t)


# ------------------------------------------------------------------ effetti per scena

def fx_fiume(c, t):
    nebbia(c, t, 0.32, 14)
    pulviscolo(c, t, 0.5)


def fx_apparizione(c, t):
    k = ramp(t, 7.0, 13.5)
    nebbia(c, t, 0.35 + 0.35 * k, 10, seed=5, dy=-120)
    c.drawRect(skia.Rect.MakeWH(W, H), fill("#1A1630", 0.28 * k))


def fx_grido(c, t):
    nebbia(c, t, 0.18, 20, seed=7)
    speed_lines(c, 470, 600, t, 0.35 * (ramp(t, 15.1, 15.4) - ramp(t, 19.4, 20.0)), r0=520, n=40, seed=3)


def fx_occhi(c, t):
    letterbox(c, ramp(t, 20.0, 20.5), 420)


def fx_prua(c, t):
    nebbia(c, t, 0.4, 30, seed=9)


def fx_guerriero(c, t):
    speed_lines(c, 450, 320, t, 0.75, r0=470, n=60, seed=11)


def fx_spada_img(c, t):
    # il riflesso corre lungo la lama, dall'elsa alla punta
    k = ramp(t, 27.9, 28.8)
    x, y = lerp(490, 170, k), lerp(910, 1420, k)
    bagliore(c, x, y, math.sin(math.pi * clamp((t - 27.9) / 0.9)), 190)


def fx_armi(c, t):
    nebbia(c, t, 0.15, 22, seed=2)


def fx_arrivo(c, t):
    nebbia(c, t, 0.4, 8, seed=4, dy=-60)
    c.drawRect(skia.Rect.MakeWH(W, H), radial((W / 2, H * 0.4), H * 0.75, ["#000000", "#000000"], [0.0, 0.65]))


def fx_schianto(c, t):
    speed_lines(c, 600, 840, t, 0.9 * (1 - ramp(t, URTO + 0.3, URTO + 2.2)), r0=300, n=80, seed=21)
    spruzzi(c, t, URTO + 0.05, 600, 840)
    schegge(c, t, URTO + 0.05, 600, 840)
    fl = 1 - ramp(t, URTO + 0.3, URTO + 0.6)
    if fl > 0:
        c.drawRect(skia.Rect.MakeWH(W, H), fill("#FFFFFF", 0.8 * fl))


def fx_impatto(c, t):
    speed_lines(c, 600, 840, t, 1.0, r0=220, n=110, col="#000000", seed=31)


def fx_vuoto(c, t):
    nebbia(c, t, 0.3, 9, seed=6)


def fx_timone(c, t):
    nebbia(c, t, 0.38, 7, seed=12)
    pulviscolo(c, t, 0.35)


def fx_luce(c, t):
    god_rays(c, 540, 690, t, "#FFE9B8", 0.10 + 0.06 * math.sin(t * 0.7))
    nebbia(c, t, 0.28, 10, seed=14)
    pulviscolo(c, t, 0.7)


VOCI_SCURE = [("«E se sbagli?»", 330, 380, 53.3, 54.6), ("«Non sei pronto»", 720, 560, 53.8, 55.1),
              ("«Fermati»", 790, 1290, 54.3, 55.6)]


def fx_giovane(c, t):
    paura = 1 - ramp(t, 54.6, 56.3)
    c.drawRect(skia.Rect.MakeWH(W, H), fill("#1E1734", 0.42 * paura))
    f = skia.Font(typeface(TITLE_FONT), 96)
    for txt, x, y, t0, via in VOCI_SCURE:
        a = ramp(t, t0, t0 + 0.6) * (1 - ramp(t, via, via + 0.8))
        if a <= 0:
            continue
        g = ramp(t, via, via + 0.8)
        w = f.measureText(txt)
        jit = 3 * (1 - g) * math.sin(t * 40 + x)
        c.drawString(txt, x - w / 2 + jit, y - 70 * g, f, fill("#F4ECFF", 0.55 * a, blur=22 + 30 * g))
        c.drawString(txt, x - w / 2 + jit, y - 70 * g, f, fill("#000000", 0.6 * a, blur=6 + 30 * g))
        c.drawString(txt, x - w / 2 + jit, y - 70 * g, f, fill("#140A1E", a, blur=12 * g))
    pulviscolo(c, t, 0.5 * (1 - paura))


def fx_calmo(c, t):
    c.drawCircle(760, 520, 900, radial((760, 520), 900, ["#FFE2A8", "#FFE2A8"], [0.22 * ramp(t, 55.6, 57.5), 0.0]))
    pulviscolo(c, t, 0.7)


# ------------------------------------------------------------------ montaggio (stessi tempi della versione disegnata)

def _scuro_arrivo(t):
    return desatura(0.75 * ramp(t, 35.0, 37.2), 0.25 * ramp(t, 35.0, 37.6))


def _freddo_apparizione(t):
    return desatura(0.35 * ramp(t, 9.0, 13.5))


def _paura_giovane(t):
    return desatura(0.45 * (1 - ramp(t, 54.6, 56.3)))


def shots(logo: Logo):
    return [
        Quadro(0.0, 7.6, "01_fiume", Moto(1.0, 1.16, (540, 1150), (600, 1330)), "dissolvenza", sopra=fx_fiume),
        Quadro(7.0, 14.0, "02_apparizione", Moto(1.0, 1.32, (540, 1100), (540, 760)), "dissolvenza",
               filtro=_freddo_apparizione, sopra=fx_apparizione),
        Quadro(14.0, 20.0, "03_capitano", Moto(1.06, 1.18, (520, 900), (470, 760), scossa=4.0), sopra=fx_grido),
        Quadro(20.0, 22.4, "04a_occhi", Moto(1.08, 1.3, (540, 1120), (540, 1170), curva="lineare"), sopra=fx_occhi),
        Quadro(22.4, 24.6, "04b_prua", Moto(1.0, 1.42, (540, 900), (540, 480), curva="accelera"), sopra=fx_prua),
        Quadro(24.6, 27.0, "04c_grida", Moto(1.12, 1.22, (460, 700), (440, 560), scossa=9.0), sopra=fx_guerriero),
        Quadro(27.0, 30.0, "05a_spada", Moto(1.3, 1.12, (330, 1350), (500, 960)), "lampo",
               sopra_img=fx_spada_img),
        Quadro(30.0, 35.0, "05b_armi", Moto(1.28, 1.04, (560, 820), (540, 1000), scossa=2.5), sopra=fx_armi),
        Quadro(35.0, URTO, "04b_prua", Moto(1.45, 2.05, (540, 620), (540, 430), curva="lineare"),
               "dissolvenza_rapida", filtro=_scuro_arrivo, sopra=fx_arrivo),
        Quadro(URTO, URTO + 0.3, "06_schianto", Moto(1.2, 1.24, (600, 840), (600, 840)), filtro=lambda t: negativo_manga(),
               sopra=fx_impatto),
        Quadro(URTO + 0.3, 41.4, "06_schianto", Moto(1.24, 1.04, (600, 840), (560, 900), scossa=26.0, scossa_da=URTO + 0.3),
               sopra=fx_schianto),
        Quadro(41.0, 43.6, "07a_salto", Moto(1.0, 1.12, (540, 1000), (540, 900), dondolio=0.5),
               "dissolvenza_rapida", sopra=fx_vuoto),
        # il ponte e' vuoto: solo assi bagnate e una cima arrotolata
        Quadro(43.6, 46.4, "07a_salto", Moto(2.4, 2.55, (430, 1560), (480, 1600), dondolio=0.6),
               "dissolvenza_rapida", filtro=lambda t: desatura(0.3), sopra=fx_timone),
        # la barca vuota, sola sull'acqua; la camera si allontana verso la luce (scene 7 -> 8)
        Quadro(46.4, 53.6, "08a_luce", Moto(1.75, 1.0, (520, 1400), (540, 960)), "dissolvenza", sopra_img=fx_luce),
        # il giovane: le voci scure svaniscono, la camera si avvicina al suo volto sereno
        Quadro(53.0, 58.6, "08b_giovane", Moto(1.0, 1.42, (540, 960), (540, 860)), "dissolvenza",
               filtro=_paura_giovane, sopra=lambda c, t: (fx_giovane(c, t), fx_calmo(c, t))),
        base.Inq(58.0, 62.0, lambda c, t: shot_logo(c, t, logo), "dissolvenza"),
    ]


class Renderer(base.Renderer):
    def __init__(self, width: int = W, height: int = H, logo: Logo | None = None):
        super().__init__(width, height, logo)
        self.shots = shots(logo or Logo())
