"""«Le piantine tirate troppo» — favola anime verticale (9:16, ~60 s) sulla pazienza.

Stesso sistema della barca vuota con illustrazioni IA: le illustrazioni in immagini/piantine/
diventano inquadrature animate (movimenti di camera, vento, luce, lucciole, gocce di rugiada,
time-lapse finale), con voce narrante, sottotitoli, testi a schermo e logo della scuola.
Se un'illustrazione manca, la scena usa la piu' vicina per contenuto (vedi SOSTITUTI).
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import skia

from . import guerrieri as base
from .anime import god_rays, sfx_text
from .grafica import ITALIC_FONT, TITLE_FONT, clamp, draw_text, fill, lerp, radial, ramp, window
from .guerrieri import Logo, carica_logo, shot_logo, trova_logo  # noqa: F401
from .guerrieri_ia import Moto, Quadro, desatura, letterbox, nebbia, pulviscolo
from . import guerrieri_ia as ia

W, H = base.W, base.H
DURATA = 60.0
IMMAGINI = Path(__file__).parent / "immagini" / "piantine"


@dataclass
class Scena:
    numero: int
    inizio: float
    fine: float
    voce: str
    voce_da: float
    parlato: str = ""        # cosa dice la voce, se diverso dal sottotitolo (piu' espressivo)
    tono: str = ""           # altezza della voce per la scena, es. "+8Hz"
    lentezza: float = 0.0    # 0 = quella del film


SCENE = [   # le virgolette «» compaiono nei sottotitoli, la voce non le legge
    Scena(1, 0.0, 7.0, "Il contadino Song aveva piantato il suo riso. Ma le piantine... erano ancora piccole!", 0.8, tono="+6Hz"),
    Scena(2, 7.0, 14.0, "Ogni giorno le guardava. E ogni giorno... gli sembravano sempre uguali!", 7.4, tono="+4Hz"),
    Scena(3, 14.0, 22.0, "Così, una sera, ebbe un'idea! Le tirò su un pochino, una per una, "
          "per farle sembrare più alte.", 14.6, tono="+10Hz"),
    Scena(4, 22.0, 30.0, "Lavorò fino a notte fonda. E quando finì, era stanco... ma felice!", 22.6, tono="+5Hz"),
    Scena(5, 30.0, 37.0, "«Ho aiutato le piantine a crescere!» disse, tutto orgoglioso.", 30.5, tono="+14Hz"),
    Scena(6, 37.0, 45.0, "Ma la mattina dopo, il bambino corse al campo... e trovò le piantine tutte piegate!", 37.4,
          tono="+2Hz"),
    Scena(7, 45.0, 52.0, "«Le piante crescono da sole», disse la nonna. «Se le tiri le spezzi.»", 45.4, tono="-6Hz"),
    Scena(8, 52.0, 56.5, "E da quel giorno, Song imparò ad aspettare.", 52.3, lentezza=1.12),
]

TESTI = [
    ("Le piantine tirate troppo", 0.9, 6.2, "titolo"),
    ("Un po' più su...", 18.2, 21.6, "frase"),
    ("Ce l'ho fatta!", 27.4, 29.8, "gioia"),
    ("Oh no...", 42.0, 44.8, "frase"),
    ("Non tirare. Accompagna.", 48.8, 51.9, "frase"),
    ("Dai tempo alle cose.", 55.2, 60.0, "chiusura"),
]

# se un'illustrazione manca, la scena usa quella piu' vicina per contenuto
SOSTITUTI = {"02a_piantina": "01_alba", "02b_song": "01_alba", "03_tramonto": "01_alba", "04_luna": "01_alba",
             "05_casa": "04_luna", "06a_corsa": "01_alba", "06b_occhi": "06a_corsa", "06c_piegate": "02a_piantina",
             "07_vicina": "02b_song", "08a_insieme": "07_vicina", "08b_cresciuto": "01_alba"}


@lru_cache(maxsize=None)
def immagine(nome: str) -> skia.Image:
    for ext in (".jpg", ".png", ".webp"):
        p = IMMAGINI / f"{nome}{ext}"
        if p.exists():
            img = skia.Image.MakeFromEncoded(skia.Data.MakeWithCopy(p.read_bytes()))
            return img.withDefaultMipmaps()
    if nome in SOSTITUTI:
        print(f"[immagini] manca {nome}: uso {SOSTITUTI[nome]}")
        return immagine(SOSTITUTI[nome])
    raise FileNotFoundError(f"manca l'illustrazione {nome} in {IMMAGINI}")


class QuadroP(Quadro):
    """Come Quadro, ma prende le illustrazioni di questo film."""

    def draw(self, c, t):
        vecchio = ia.immagine
        ia.immagine = immagine
        try:
            super().draw(c, t)
        finally:
            ia.immagine = vecchio


# ------------------------------------------------------------------ effetti

_rng = random.Random(4)
LUCCIOLE = [(_rng.uniform(0, W), _rng.uniform(700, 1800), _rng.uniform(0, 6.28), _rng.uniform(0.4, 1.1))
            for _ in range(38)]
STELLE = [(_rng.uniform(0, W), _rng.uniform(0, 700), _rng.uniform(1.2, 3.2), _rng.uniform(0, 6.28))
          for _ in range(90)]
PETALI = [(_rng.uniform(-200, W), _rng.uniform(0, H), _rng.uniform(0.6, 1.4), _rng.uniform(0, 6.28))
          for _ in range(26)]


def lucciole(c, t, a):
    for x, y, ph, sp in LUCCIOLE:
        xx = x + 40 * math.sin(t * 0.4 * sp + ph)
        yy = y + 30 * math.sin(t * 0.55 * sp + ph * 2)
        k = max(0.0, math.sin(t * 1.7 * sp + ph)) ** 3
        c.drawCircle(xx, yy, 14, fill("#E8FF9A", 0.35 * k * a, blur=10))
        c.drawCircle(xx, yy, 3.5, fill("#FAFFD8", 0.9 * k * a))


def stelle(c, t, a):
    for x, y, r, ph in STELLE:
        tw = 0.55 + 0.45 * math.sin(t * 2.3 + ph)
        c.drawCircle(x, y, r, fill("#FFFFFF", 0.5 * tw * a, blur=r * 0.5))


def foglie_al_vento(c, t, a, col="#CFE9A0"):
    """piccole foglie/semi portati dal vento (danno vita alle scene diurne)."""
    for x, y, sp, ph in PETALI:
        xx = (x + t * 90 * sp) % (W + 300) - 150
        yy = y + 60 * math.sin(t * 0.8 * sp + ph)
        c.save()
        c.translate(xx, yy)
        c.rotate(math.degrees(t * sp + ph) % 360)
        c.drawOval(skia.Rect.MakeXYWH(-9, -3.5, 18, 7), fill(col, 0.55 * a))
        c.restore()


def goccia(c, t, t0, t1, x0, y0, x1, y1, r=16):
    """goccia di rugiada che scivola lungo la foglia."""
    if not (t0 <= t <= t1 + 0.4):
        return
    k = ramp(t, t0, t1)
    x, y = lerp(x0, x1, k), lerp(y0, y1, k * k)
    a = 1 - ramp(t, t1, t1 + 0.4)
    c.drawOval(skia.Rect.MakeXYWH(x - r * 0.8, y - r, r * 1.6, r * 2.1), fill("#E8FFF6", 0.35 * a))
    c.drawOval(skia.Rect.MakeXYWH(x - r * 0.8, y - r, r * 1.6, r * 2.1),
               skia.Paint(AntiAlias=True, Style=skia.Paint.kStroke_Style, StrokeWidth=2,
                          Color=skia.Color4f(1, 1, 1, 0.7 * a)))
    c.drawCircle(x - r * 0.3, y - r * 0.4, r * 0.28, fill("#FFFFFF", 0.95 * a))


def luce_lanterna(c, t):
    fl = 0.8 + 0.1 * math.sin(t * 13) + 0.07 * math.sin(t * 7.3 + 1) + 0.05 * math.sin(t * 23)
    c.drawRect(skia.Rect.MakeWH(W, H), fill("#FFB45A", 0.07 * fl))
    c.drawCircle(W * 0.5, H * 0.4, 900, radial((W * 0.5, H * 0.4), 900, ["#FFD9A0", "#FFD9A0"], [0.10 * fl, 0.0]))


def fx_alba(c, t):
    nebbia(c, t, 0.12, 10, seed=21, dy=200)
    foglie_al_vento(c, t, 0.7)
    pulviscolo(c, t, 0.45)


def fx_piantina_img(c, t):
    goccia(c, t, 8.0, 10.3, 610, 800, 635, 1120)


def fx_tramonto(c, t):
    foglie_al_vento(c, t, 0.5, "#F3B48A")
    pulviscolo(c, t, 0.4, "#FFC59A")


def fx_luna(c, t):
    stelle(c, t, 0.7)
    lucciole(c, t, 1.0)


def fx_casa(c, t):
    luce_lanterna(c, t)
    pulviscolo(c, t, 0.35, "#FFD8A0")


def fx_corsa(c, t):
    foglie_al_vento(c, t * 1.6, 0.6)


def fx_occhi(c, t):
    letterbox(c, ramp(t, 40.6, 40.9), 420)


def fx_piegate(c, t):
    nebbia(c, t, 0.16, 26, seed=23, dy=150)
    foglie_al_vento(c, t * 1.3, 0.4, "#B9C49A")


def fx_vicina(c, t):
    pulviscolo(c, t, 0.55)
    god_rays(c, 760, 120, t, "#FFF1C8", 0.06 * ramp(t, 47.0, 50.0))


def fx_insieme(c, t):
    pulviscolo(c, t, 0.5)


def fx_timelapse(c, t):
    # time-lapse: il cielo passa veloce dal giorno alla notte e di nuovo al giorno
    k = clamp((t - 53.8) / 2.4)
    ciclo = math.sin(k * math.pi * 3) ** 2 * (1 - k)
    c.drawRect(skia.Rect.MakeWH(W, H), fill("#1C2350", 0.45 * ciclo))
    pulviscolo(c, t, 0.6)
    foglie_al_vento(c, t * 2.5, 0.6)


def _triste(t):
    return desatura(0.4 * ramp(t, 42.0, 43.5) * (1 - ramp(t, 45.0, 47.0)))


def shots(logo: Logo):
    return [
        QuadroP(0.0, 7.4, "01_alba", Moto(1.0, 1.42, (540, 960), (660, 1120)), "dissolvenza", sopra=fx_alba),
        QuadroP(7.0, 10.8, "02a_piantina", Moto(1.05, 1.2, (540, 980), (560, 1000)), "dissolvenza",
                sopra_img=fx_piantina_img, sopra=lambda c, t: pulviscolo(c, t, 0.5)),
        QuadroP(10.8, 14.4, "02b_song", Moto(1.04, 1.18, (540, 900), (540, 820))),
        QuadroP(14.0, 22.4, "03_tramonto", Moto(1.2, 1.02, (540, 1000), (540, 940)), "dissolvenza",
                sopra=fx_tramonto),
        QuadroP(22.0, 30.4, "04_luna", Moto(1.0, 1.1, (540, 900), (600, 860)), "dissolvenza", sopra=fx_luna),
        QuadroP(30.0, 37.4, "05_casa", Moto(1.12, 1.0, (540, 900), (540, 960)), "dissolvenza", sopra=fx_casa),
        QuadroP(37.0, 40.6, "06a_corsa", Moto(1.08, 1.3, (540, 1000), (540, 900), scossa=5.0), "dissolvenza_rapida",
                sopra=fx_corsa),
        QuadroP(40.6, 42.0, "06b_occhi", Moto(1.1, 1.35, (540, 900), (540, 900), curva="lineare"), sopra=fx_occhi),
        QuadroP(42.0, 45.4, "06c_piegate", Moto(1.25, 1.05, (540, 1100), (540, 1000)), filtro=_triste,
                sopra=fx_piegate),
        QuadroP(45.0, 52.4, "07_vicina", Moto(1.3, 1.0, (560, 560), (540, 960)), "dissolvenza", sopra=fx_vicina),
        QuadroP(52.0, 54.4, "08a_insieme", Moto(1.0, 1.1, (540, 1000), (540, 940)), "dissolvenza", sopra=fx_insieme),
        QuadroP(53.8, 56.8, "08b_cresciuto", Moto(1.25, 1.0, (540, 1100), (540, 960), curva="lineare"),
                "dissolvenza", sopra=fx_timelapse),
        base.Inq(56.2, DURATA, lambda c, t: shot_logo_p(c, t, logo), "dissolvenza"),
    ]


def shot_logo_p(c, t, logo):
    """Finale: logo della scuola su cielo d'alba, sotto «Dai tempo alle cose.»"""
    sposta = DURATA - 62.0          # shot_logo e' tarato sui tempi della barca vuota (58-62 s)
    shot_logo(c, t - sposta, logo)


class Renderer(base.Renderer):
    def __init__(self, width: int = W, height: int = H, logo: Logo | None = None):
        super().__init__(width, height, logo)
        self.shots = shots(logo or Logo())

    def _overlay(self, c, t: float) -> None:
        c.drawRect(skia.Rect.MakeWH(W, H), radial((W / 2, H * 0.47), H * 0.8, ["#1C1430", "#1C1430"],
                                                  [0.0, 0.32], [0.5, 1.0]))
        veil = max(1 - ramp(t, 0.0, 1.0), ramp(t, DURATA - 0.7, DURATA))
        if veil > 0:
            c.drawRect(skia.Rect.MakeWH(W, H), fill("#0E0B14", veil))
        for txt, a0, a1, stile in TESTI:
            if not (a0 - 0.1 <= t <= a1 + 0.1):
                continue
            if stile == "titolo":
                a = window(t, a0, a1, 0.9)
                draw_text(c, "Le piantine", W / 2, 470 + 16 * (1 - ramp(t, a0, a0 + 1.2)), 136, a, TITLE_FONT,
                          tracking=3)
                draw_text(c, "tirate troppo", W / 2, 610, 84, a * 0.95, ITALIC_FONT, tracking=2)
            elif stile == "frase":
                a = window(t, a0, a1, 0.6)
                draw_text(c, txt, W / 2, 470, 96, a, ITALIC_FONT, max_width=900)
            elif stile == "gioia":
                a = window(t, a0, a1, 0.2)
                sfx_text(c, txt, W / 2, 420, 150 * (1 + 0.2 * (1 - ramp(t, a0, a0 + 0.25))), a, angle=-5,
                         shake=0.15, t=t, fill_col="#FFF6D0", glow="#F2A93B")
            elif stile == "chiusura":
                a = ramp(t, a0, a0 + 0.8)
                draw_text(c, txt, W / 2, 1360, 92, a, ITALIC_FONT, max_width=940)
        if self.sottotitoli:
            from .sottotitoli import disegna
            disegna(c, t, self.sottotitoli, W)
