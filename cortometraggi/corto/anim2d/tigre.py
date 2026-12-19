"""«La tigre del passo Jingyang» — cortometraggio anime verticale (9:16, ~3 minuti).

Un giovane allievo di kung fu (la forma che studia e' il Wu Bu Quan, i «cinque passi») affronta
la tigre che terrorizza il villaggio e scopre che la tigre e' la sua paura. La tigre non e' mai un
mostro reale: e' fatta di nebbia, cresce e si fa piu' nitida quando l'allievo ha paura, e svanisce
quando lui dice «Ho paura. Ma resto.»

Stesso sistema dei film con illustrazioni IA: le illustrazioni in immagini/tigre/ diventano
inquadrature animate, con voce (Paola, enfatica, un tono diverso per personaggio), sottotitoli,
testi a schermo, musica e logo della scuola. Se un'illustrazione manca, la scena usa la piu'
vicina per contenuto (vedi SOSTITUTI).
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import skia

from . import guerrieri as base
from . import guerrieri_ia as ia
from .anime import god_rays
from .grafica import ITALIC_FONT, TITLE_FONT, clamp, draw_text, fill, lerp, radial, ramp, window
from .guerrieri import Logo, carica_logo, shot_logo, trova_logo  # noqa: F401
from .guerrieri_ia import Moto, Quadro, _matrix, desatura, letterbox, nebbia, pulviscolo

W, H = base.W, base.H
DURATA = 186.0
IMMAGINI = Path(__file__).parent / "immagini" / "tigre"

# battute: M = maestro (voce piu' bassa e lenta), A = allievo, V = vecchio del villaggio
MAESTRO = dict(lentezza=1.25)
ALLIEVO = dict()
VECCHIO = dict(lentezza=1.2, volume=1.25)


@dataclass
class Scena:
    numero: int
    inizio: float
    fine: float
    voce: str
    voce_da: float
    tono: str = ""            # es. "-3st" (semitoni)
    lentezza: float = 0.0     # 0 = quella del film
    effetto: str = ""         # "" | interiore | sussurro
    volume: float = 1.0
    parlato: str = ""         # come lo dice la voce, se diverso dal testo (per farlo capire bene)


SCENE = [
    # 1 · Il dubbio
    Scena(1, 6.0, 9.4, "Alzati.", 6.8, **MAESTRO),
    Scena(2, 9.4, 14.4, "Non sono abbastanza forte.", 10.6, **ALLIEVO),
    Scena(3, 14.4, 23.0, "Non ti ho chiesto di essere forte. Ti ho chiesto di alzarti.", 15.6, **MAESTRO),
    # 2 · La tigre
    Scena(4, 39.0, 46.6, "La tigre è tornata. Ha preso un altro capretto.", 40.0, **VECCHIO,
          parlato="La tìgre... è tornata. Ha preso un altro capretto."),
    Scena(5, 46.6, 52.4, "E se non fossi mai pronto?", 47.3, effetto="interiore"),
    Scena(6, 52.4, 62.0, "La paura non si aspetta che tu sia pronto. Si affronta mentre ti alleni.", 53.0, **MAESTRO),
    # 3 · L'allenamento
    Scena(7, 77.0, 83.0, "Non diventi perfetto. Diventi costante.", 77.6, lentezza=1.25,
          effetto="interiore"),
    Scena(8, 84.4, 88.4, "Ancora una volta.", 85.0, effetto="sussurro", volume=1.3),
    # 4 · Il passo
    Scena(9, 113.4, 119.4, "È qui, dentro di me.", 114.0, effetto="interiore"),
    Scena(10, 122.4, 127.0, "Non scappare davanti alla tua paura.", 122.8, lentezza=1.25,
          effetto="interiore"),
    # 5 · La sfida
    Scena(11, 129.0, 134.0, "Non scapperò.", 129.6, **ALLIEVO),
    Scena(12, 145.0, 152.0, "La tigre non è fuori di te. È la paura che ti ferma.", 145.6,
          lentezza=1.32, effetto="interiore",
          parlato="La tìgre non è fuori di te. È la paura che ti ferma."),
    Scena(13, 152.0, 156.4, "Ho paura. Ma resto.", 152.6, lentezza=1.4, parlato="Ho paura... ma io resto."),
    # 6 · Il ritorno
    Scena(14, 168.0, 170.9, "E allora?", 168.8, **MAESTRO),
    Scena(15, 170.9, 175.8, "Sono caduto! Mi sono rialzato.", 171.3, **ALLIEVO),
]

TESTI = [
    ("La tigre", 1.0, 6.0, "titolo"),
    ("Ancora una volta.", 85.2, 88.2, "sussurro"),
    ("Ho paura. Ma resto.", 152.8, 156.2, "frase"),
    ("Wu Bu Quan · i cinque passi", 176.4, 181.0, "didascalia"),
    ("La tenacia non è non cadere mai.\nÈ rialzarsi sempre.", 176.8, DURATA, "chiusura"),
]

# se un'illustrazione manca, la scena usa quella piu' vicina per contenuto
SOSTITUTI = {
    "02_occhi": "01_cortile", "03_maestro": "01_cortile", "04_pugni": "01_cortile",
    "05_villaggio": "01_cortile", "06_vecchio": "05_villaggio", "07_mani": "06_vecchio", "08_spalle": "06_vecchio",
    "09_sacco": "11_gongbu", "10_caduto": "01_cortile", "11_gongbu": "01_cortile", "12_fasce": "04_pugni",
    "13_osserva": "03_maestro", "14_gambe": "11_gongbu", "15_passo": "05_villaggio", "16_occhi_tigre": "15_passo",
    "17_tigre": "16_occhi_tigre", "17b_tigre_fumo": "17_tigre", "18_paura": "02_occhi", "27_ombra": "15_passo",
    "19_guardia": "18_paura", "20_balzo": "17_tigre", "21_schivata": "19_guardia", "22_resta": "19_guardia",
    "23_dissolve": "15_passo", "24_ritorno": "01_cortile", "25_ciotola": "03_maestro", "26_forma": "11_gongbu",
}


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


class QuadroT(Quadro):
    """Come Quadro, ma prende le illustrazioni di questo film."""

    def draw(self, c, t):
        vecchio = ia.immagine
        ia.immagine = immagine
        try:
            super().draw(c, t)
        finally:
            ia.immagine = vecchio


def _spirito() -> skia.ColorFilter:
    """la tigre diventa luce d'ambra pallida: conta solo la luminosita' (per la fusione 'schiarisci')."""
    lr, lg, lb = 0.30, 0.59, 0.11
    return _matrix([lr * 1.15, lg * 1.15, lb * 1.15, 0, 0.02,
                    lr * 0.86, lg * 0.86, lb * 0.86, 0, 0.0,
                    lr * 0.55, lg * 0.55, lb * 0.55, 0, 0.0,
                    0, 0, 0, 1, 0])


@dataclass
class Spettro(QuadroT):
    """La tigre come presenza di nebbia: lo sfondo nebbioso, e sopra la tigre fusa in modo 'schiarisci'
    (le parti scure spariscono, resta un bagliore d'ambra). alfa(t) e' quanto si vede: segue la paura;
    solido(t) quanto prende corpo (0 = solo spirito). fino_a (frazione dell'altezza) sfuma la tigre
    verso il basso, per non velare chi le sta davanti; desat e' il filtro dello sfondo."""
    sfondo: str = "16_occhi_tigre"
    alfa: object = None
    solido: object = None
    fino_a: float = 0.0
    desat: tuple = (0.35, 0.25)

    def draw(self, c, t):
        m = self.moto
        k = ia._k(t, self.inizio, self.fine, m.curva)
        z = lerp(m.z0, m.z1, k)
        cx, cy = lerp(m.p0[0], m.p1[0], k), lerp(m.p0[1], m.p1[1], k)
        hw, hh = W / (2 * z), H / (2 * z)
        cx, cy = clamp(cx, hw, W - hw), clamp(cy, hh, H - hh)
        # la tigre «respira» con la paura: un lieve gonfiarsi a ritmo lento
        resp = 1 + 0.012 * math.sin(t * 1.6)
        c.save()
        c.translate(W / 2, H / 2)
        c.scale(z, z)
        c.translate(-cx, -cy)
        c.drawImageRect(immagine(self.sfondo), skia.Rect.MakeWH(W, H), ia.SAMPLING,
                        skia.Paint(ColorFilter=desatura(*self.desat)))
        a = clamp(self.alfa(t) if self.alfa else 1.0)
        sol = clamp(self.solido(t) if self.solido else 0.0)
        c.save()
        c.translate(W / 2, H * 0.6)
        c.scale(resp, resp)
        c.translate(-W / 2, -H * 0.6)
        tig = immagine(self.nome)
        if self.fino_a:
            c.saveLayer(None, None)
        if sol > 0:
            c.drawImageRect(tig, skia.Rect.MakeWH(W, H), ia.SAMPLING,
                            skia.Paint(Alpha=int(255 * a * sol), ColorFilter=desatura(0.55, 0.1)))
        c.drawImageRect(tig, skia.Rect.MakeWH(W, H), ia.SAMPLING,
                        skia.Paint(Alpha=int(255 * a), BlendMode=skia.BlendMode.kScreen, ColorFilter=_spirito()))
        if self.fino_a:
            # maschera: la tigre resta in alto e svanisce prima della figura del ragazzo
            sfuma = skia.GradientShader.MakeLinear(
                [skia.Point(0, H * self.fino_a * 0.55), skia.Point(0, H * self.fino_a)],
                [skia.ColorBLACK, skia.ColorTRANSPARENT])
            c.drawRect(skia.Rect.MakeWH(W, H), skia.Paint(Shader=sfuma, BlendMode=skia.BlendMode.kDstIn))
            c.restore()
        c.restore()
        if self.sopra_img:
            self.sopra_img(c, t)
        c.restore()
        if self.sopra:
            self.sopra(c, t)


# ------------------------------------------------------------------ effetti

_rng = random.Random(11)
FOGLIE = [(_rng.uniform(-200, W), _rng.uniform(0, H), _rng.uniform(0.7, 1.6), _rng.uniform(0, 6.28),
           _rng.choice(["#8A5A2B", "#6E7A3A", "#A8742F", "#4F5B2A"])) for _ in range(30)]
SCINTILLE = [(_rng.uniform(0, W), _rng.uniform(0, H), _rng.uniform(2, 6), _rng.uniform(0, 6.28),
              _rng.uniform(0.5, 1.5)) for _ in range(90)]
SUDORE = [(_rng.uniform(-1.2, -0.2), _rng.uniform(380, 900), _rng.uniform(3, 7)) for _ in range(26)]


def battito(t: float, bpm: float) -> float:
    """impulso del cuore (0..1): doppio colpo lub-dub."""
    ph = (t * bpm / 60.0) % 1.0
    return math.exp(-((ph - 0.05) / 0.04) ** 2) + 0.6 * math.exp(-((ph - 0.22) / 0.05) ** 2)


def paura(c, t: float, k: float, bpm: float = 80, col: str = "#2A0E06") -> None:
    """la paura stringe lo schermo: vignetta scura che pulsa col battito del cuore."""
    if k <= 0:
        return
    b = battito(t, bpm)
    r = H * (0.62 - 0.08 * k - 0.03 * b * k)
    c.drawRect(skia.Rect.MakeWH(W, H), radial((W / 2, H * 0.48), r * 1.6, [col, col],
                                              [0.0, min(0.92, 0.55 * k + 0.2 * b * k)], [0.45, 1.0]))


def occhi_ambra(c, t: float, punti, k: float, size: float = 46) -> None:
    """due occhi d'ambra che si accendono nella nebbia (coordinate dell'immagine)."""
    if k <= 0:
        return
    fl = 0.85 + 0.15 * math.sin(t * 3.1)
    for x, y in punti:
        c.drawCircle(x, y, size * 3.2, fill("#FF9A1F", 0.18 * k * fl, blur=size * 1.6))
        c.drawCircle(x, y, size * 1.1, fill("#FFB640", 0.8 * k * fl, blur=size * 0.5))
        c.drawCircle(x, y, size * 0.38, fill("#FFF1C2", 0.9 * k))


def foglie_vento(c, t, a, forza=1.0):
    for x, y, sp, ph, col in FOGLIE:
        xx = (x + t * 160 * sp * forza) % (W + 300) - 150
        yy = (y + t * 40 * sp + 70 * math.sin(t * 1.3 * sp + ph)) % (H + 100) - 50
        c.save()
        c.translate(xx, yy)
        c.rotate(math.degrees(t * 2.2 * sp + ph) % 360)
        c.drawOval(skia.Rect.MakeXYWH(-11, -4, 22, 8), fill(col, 0.75 * a))
        c.restore()


def scintille(c, t, a, col="#FFE2A0", sale=40.0):
    """particelle di luce che salgono (finale, tigre che svanisce)."""
    if a <= 0:
        return
    for x, y, r, ph, sp in SCINTILLE:
        yy = (y - t * sale * sp) % H
        xx = x + 26 * math.sin(t * 0.7 * sp + ph)
        tw = 0.5 + 0.5 * math.sin(t * 2.6 * sp + ph * 3)
        c.drawCircle(xx, yy, r * 2.4, fill(col, 0.25 * a * tw, blur=r * 1.5))
        c.drawCircle(xx, yy, r * 0.7, fill("#FFFFFF", 0.8 * a * tw))


def sudore(c, t, t0, cx, cy):
    """gocce di sudore che schizzano all'impatto del pugno."""
    dt = (t - t0) % 1.1
    if t < t0:
        return
    a = 1 - ramp(dt, 0.4, 0.9)
    for ang, v, r in SUDORE:
        x = cx + math.cos(ang) * v * dt
        y = cy + math.sin(ang) * v * dt + 0.5 * 1500 * dt * dt
        c.drawCircle(x, y, r, fill("#E8F4FF", 0.8 * a, blur=1))


def lanterne(c, t, k=1.0, col="#FF6A2A"):
    fl = 0.8 + 0.1 * math.sin(t * 11) + 0.07 * math.sin(t * 6.1 + 1) + 0.05 * math.sin(t * 19)
    c.drawRect(skia.Rect.MakeWH(W, H), fill(col, 0.06 * fl * k))


def respiro(c, t, x, y, t0, periodo=2.4):
    """fiato che si condensa nel freddo del passo."""
    if t < t0:
        return
    ph = ((t - t0) % periodo) / periodo
    if ph > 0.55:
        return
    k = ph / 0.55
    a = math.sin(math.pi * k) * 0.35
    c.drawOval(skia.Rect.MakeXYWH(x + 120 * k - 60 * (0.4 + k), y - 30 * (0.4 + k) - 40 * k,
                                  120 * (0.4 + k), 60 * (0.4 + k)), fill("#FFFFFF", a, blur=26))


def velocita(c, t, a, col="#FFFFFF"):
    """linee di velocita' per lo slow motion."""
    if a <= 0:
        return
    r = random.Random(int(t * 12))
    for _ in range(26):
        y = r.uniform(0, H)
        ln = r.uniform(300, 900)
        x = r.uniform(-200, W)
        c.drawRect(skia.Rect.MakeXYWH(x, y, ln, r.uniform(2, 5)), fill(col, a * r.uniform(0.15, 0.4), blur=2))


def seppia(t):
    return _matrix([0.393 * 0.8 + 0.2, 0.769 * 0.8, 0.189 * 0.8, 0, 0,
                    0.349 * 0.8, 0.686 * 0.8 + 0.2, 0.168 * 0.8, 0, 0,
                    0.272 * 0.8, 0.534 * 0.8, 0.131 * 0.8 + 0.2, 0, 0,
                    0, 0, 0, 1, 0])


# effetti di ciascuna inquadratura (sopra = a schermo, img = agganciati all'immagine)

def fx_cortile(c, t):
    pulviscolo(c, t, 0.55)
    nebbia(c, t, 0.10, 8, seed=31, dy=300)


def fx_occhi(c, t):
    pulviscolo(c, t, 0.4)
    paura(c, t, 0.45 * ramp(t, 9.6, 11.0), 92)


def fx_maestro(c, t):
    pulviscolo(c, t, 0.5)
    god_rays(c, 860, 40, t, "#FFE3A8", 0.07 * ramp(t, 15, 19))


def fx_pugni(c, t):
    pulviscolo(c, t, 0.75, "#F4C27A")


def fx_villaggio(c, t):
    lanterne(c, t, ramp(t, 31.0, 36.0))
    nebbia(c, t, 0.12, 10, seed=32, dy=-200)


def fx_vecchio(c, t):
    lanterne(c, t)


def fx_mani(c, t):
    lanterne(c, t)
    paura(c, t, 0.6, 100)


def fx_spalle(c, t):
    lanterne(c, t, 0.8)
    paura(c, t, 0.5 * (1 - ramp(t, 53.0, 58.0)), 90)


def fx_notte(c, t):
    lanterne(c, t, 1.2, "#FF9A40")
    pulviscolo(c, t, 0.35, "#FFC88A")


def fx_sacco(c, t):
    fx_notte(c, t)
    for t0 in (62.9, 64.0, 65.1):
        sudore(c, t, t0, 620, 760) if t0 <= t < t0 + 1.0 else None


def fx_gambe(c, t):
    fx_notte(c, t)


def fx_passo(c, t):
    nebbia(c, t, 0.34, 30, seed=33, dy=120)
    nebbia(c, t, 0.22, 52, seed=34, dy=-300)
    foglie_vento(c, t, 0.8, 1.3)


def fx_occhi_tigre_img(c, t):
    occhi_ambra(c, t, OCCHI_16, ramp(t, 102.0, 104.0), 40)


def fx_occhi_tigre(c, t):
    nebbia(c, t, 0.4, 26, seed=35, dy=60)
    paura(c, t, 0.4 + 0.2 * ramp(t, 102, 106), 96)


def fx_tigre(c, t):
    # la tigre e' fatta della nebbia: piu' l'allievo ha paura, piu' la nebbia si dirada e lei si fa nitida
    nebbia(c, t, 0.46 * (1 - ramp(t, 106.5, 111.0)) + 0.14, 18, seed=36, dy=0)
    paura(c, t, 0.55, 104)


def fx_paura(c, t):
    nebbia(c, t, 0.2, 20, seed=37, dy=0)
    paura(c, t, 0.75, 112)
    # gli occhi della tigre riflessi nei suoi
    c.drawRect(skia.Rect.MakeWH(W, H), fill("#FF9A1F", 0.06 + 0.05 * battito(t, 112)))


def fx_ombra(c, t):
    nebbia(c, t, 0.42, 16, seed=38, dy=0)
    paura(c, t, 0.7, 116)


def fx_flashback(c, t):
    c.drawRect(skia.Rect.MakeWH(W, H), radial((W / 2, H / 2), H * 0.75, ["#FFF6E0", "#FFF6E0"],
                                              [0.0, 0.55], [0.4, 1.0]))
    pulviscolo(c, t, 0.6, "#FFF2D0")


def fx_buio(c, t):
    # occhi chiusi: buio, solo il respiro
    c.drawRect(skia.Rect.MakeWH(W, H), fill("#000000", 0.55 + 0.25 * ramp(t, 126.0, 127.4)))


def fx_guardia(c, t):
    nebbia(c, t, 0.24, 22, seed=39, dy=0)
    paura(c, t, 0.45 * (1 - ramp(t, 129.6, 133.0)) + 0.15, 96)


def fx_tigre_fumo(c, t):
    nebbia(c, t, 0.26, 30, seed=40, dy=0)
    paura(c, t, 0.5, 110)


def fx_balzo(c, t):
    letterbox(c, ramp(t, 138.0, 138.4), 300)
    velocita(c, t, 0.7)
    nebbia(c, t, 0.2, 60, seed=41, dy=0)


def fx_schivata(c, t):
    letterbox(c, 1 - ramp(t, 144.0, 145.0), 90)
    velocita(c, t, 0.5 * (1 - ramp(t, 142.5, 144.5)))
    nebbia(c, t, 0.22, 40, seed=42, dy=0)


def fx_resta(c, t):
    # mentre accetta la paura la tigre si scolorisce e si perde nella nebbia, e arriva la luce dell'alba
    nebbia(c, t, 0.12 + 0.4 * ramp(t, 152.6, 156.4), 14, seed=43, dy=0)
    paura(c, t, 0.35 * (1 - ramp(t, 151.0, 155.0)), 84)
    god_rays(c, 760, 60, t, "#FFE6B0", 0.1 * ramp(t, 152.0, 156.0))


def fx_dissolve(c, t):
    scintille(c, t, ramp(t, 156.0, 158.0), "#FFD58A", 60)
    god_rays(c, 600, 40, t, "#FFF0C8", 0.12)


def fx_ritorno(c, t):
    pulviscolo(c, t, 0.6)


def fx_ciotola(c, t):
    pulviscolo(c, t, 0.5)
    god_rays(c, 860, 40, t, "#FFE8B8", 0.06)


def fx_forma(c, t):
    scintille(c, t, 0.7 * ramp(t, 175.5, 178.0), "#FFE2A0", 30)
    god_rays(c, 800, 30, t, "#FFF0C8", 0.09)


# coordinate degli occhi nell'illustrazione 16 (immagine 1080x1920)
OCCHI_16 = [(480, 900), (600, 900)]


def _freddo(t):
    return desatura(0.35, 0.05)


def _triste_dubbio(t):
    return desatura(0.25 * ramp(t, 9.4, 10.6))


def _slow(t):
    return desatura(0.45)


def _caldo(t):
    return None


def _resta(t):
    return desatura(0.15 + 0.6 * ramp(t, 152.6, 156.4))


def shots(logo: Logo):
    Q = QuadroT
    return [
        # 1 · Il dubbio (0-31)
        Q(0.0, 9.6, "01_cortile", Moto(1.0, 1.28, (540, 980), (480, 1180)), "dissolvenza", sopra=fx_cortile),
        Q(9.4, 14.6, "02_occhi", Moto(1.05, 1.22, (540, 900), (540, 900)), "dissolvenza_rapida",
          filtro=_triste_dubbio, sopra=fx_occhi),
        Q(14.4, 23.2, "03_maestro", Moto(1.2, 1.02, (540, 820), (540, 960)), "dissolvenza", sopra=fx_maestro),
        Q(23.0, 30.4, "04_pugni", Moto(1.0, 1.2, (540, 1000), (540, 860)), "dissolvenza", sopra=fx_pugni),
        base.Inq(30.0, 31.0, lambda c, t: c.drawRect(skia.Rect.MakeWH(W, H), fill("#000000"))),
        # 2 · La tigre (31-62)
        Q(31.0, 39.4, "05_villaggio", Moto(1.22, 1.0, (540, 900), (540, 960)), "dissolvenza", sopra=fx_villaggio),
        Q(39.0, 46.8, "06_vecchio", Moto(1.04, 1.2, (540, 900), (600, 860)), "dissolvenza", sopra=fx_vecchio),
        Q(46.6, 52.6, "07_mani", Moto(1.1, 1.3, (540, 960), (540, 960), scossa=2.0), "dissolvenza_rapida",
          sopra=fx_mani),
        Q(52.4, 62.2, "08_spalle", Moto(1.25, 1.05, (540, 820), (540, 960)), "dissolvenza", sopra=fx_spalle),
        # 3 · L'allenamento (62-92): montaggio serrato
        Q(62.0, 66.0, "09_sacco", Moto(1.1, 1.25, (540, 900), (560, 860), scossa=7.0, scossa_da=62.9), "lampo",
          sopra=fx_sacco),
        Q(66.0, 69.0, "10_caduto", Moto(1.15, 1.05, (540, 1000), (540, 1000), scossa=9.0, scossa_da=66.0),
          sopra=fx_notte),
        Q(69.0, 73.0, "11_gongbu", Moto(1.2, 1.05, (540, 900), (540, 960), scossa=6.0, scossa_da=69.6), "lampo",
          sopra=fx_notte),
        Q(73.0, 77.0, "12_fasce", Moto(1.05, 1.22, (540, 960), (540, 960)), "dissolvenza_rapida", sopra=fx_notte),
        Q(77.0, 82.4, "13_osserva", Moto(1.0, 1.15, (540, 900), (540, 820)), "dissolvenza", sopra=fx_notte),
        Q(82.2, 88.4, "14_gambe", Moto(1.08, 1.2, (540, 1100), (540, 1100), scossa=8.0, scossa_da=82.2),
          "dissolvenza_rapida", sopra=fx_gambe),
        Q(88.4, 92.4, "11_gongbu", Moto(1.0, 1.12, (540, 960), (540, 900), scossa=5.0, scossa_da=88.6), "lampo",
          sopra=fx_notte),
        # 4 · Il passo (92-128)
        Q(92.0, 101.4, "15_passo", Moto(1.0, 1.3, (540, 1100), (540, 900)), "dissolvenza", filtro=_freddo,
          sopra=fx_passo),
        Q(101.0, 106.4, "16_occhi_tigre", Moto(1.1, 1.3, (540, 900), (540, 880)), "dissolvenza",
          sopra_img=fx_occhi_tigre_img, sopra=fx_occhi_tigre),
        Spettro(106.0, 113.6, "17_tigre", Moto(1.2, 1.0, (540, 860), (540, 960), curva="lineare"), "dissolvenza",
                sopra=fx_tigre, sfondo="16_occhi_tigre", alfa=lambda t: 0.2 + 0.7 * ramp(t, 106.0, 111.5),
                solido=lambda t: 0.4 * ramp(t, 108.0, 112.5)),
        Q(113.4, 119.4, "18_paura", Moto(1.08, 1.3, (540, 860), (540, 840)), "dissolvenza_rapida", sopra=fx_paura),
        # la paura alle sue spalle: il ragazzo solo sul passo, e sopra la tigre di nebbia appena accennata
        Spettro(119.2, 122.6, "17b_tigre_fumo", Moto(1.0, 1.15, (540, 960), (540, 900)), "dissolvenza",
                sopra=fx_ombra, sfondo="27_ombra", alfa=lambda t: 0.3 + 0.35 * ramp(t, 119.4, 121.8), fino_a=0.62),
        Q(122.4, 126.2, "03_maestro", Moto(1.1, 1.2, (540, 900), (540, 900)), "lampo", filtro=seppia,
          sopra=fx_flashback),
        Q(126.0, 129.2, "18_paura", Moto(1.3, 1.36, (540, 840), (540, 840)), "dissolvenza", sopra=fx_buio),
        # 5 · La sfida (129-162)
        Q(129.0, 134.2, "19_guardia", Moto(1.2, 1.0, (560, 900), (540, 960)), "dissolvenza", sopra=fx_guardia),
        Spettro(134.0, 138.2, "17b_tigre_fumo", Moto(1.0, 1.2, (540, 960), (540, 900)), "dissolvenza_rapida",
                sopra=fx_tigre_fumo, sfondo="16_occhi_tigre", alfa=lambda t: 0.95, solido=lambda t: 0.45),
        Spettro(138.0, 141.8, "20_balzo", Moto(1.05, 1.2, (540, 960), (540, 920), curva="lineare"), "lampo",
                sopra=fx_balzo, sfondo="15_passo", alfa=lambda t: 1.0, solido=lambda t: 0.35),
        Q(141.6, 145.2, "21_schivata", Moto(1.06, 1.0, (600, 1000), (480, 960), curva="lineare"), "dissolvenza_rapida",
          filtro=_slow, sopra=fx_schivata),
        Q(145.0, 156.4, "22_resta", Moto(1.0, 1.18, (540, 1000), (540, 920)), "dissolvenza", filtro=_resta,
          sopra=fx_resta),
        # la tigre svanisce nella nebbia: resta solo il passo, illuminato dall'alba
        Spettro(156.0, 162.4, "17_tigre", Moto(1.15, 1.0, (540, 960), (540, 900)), "dissolvenza",
                sopra=fx_dissolve, sfondo="23_dissolve", desat=(0.1, 0.05), alfa=lambda t: 1 - ramp(t, 156.6, 160.8),
                solido=lambda t: 0.5 * (1 - ramp(t, 156.4, 158.6))),
        # 6 · Il ritorno (162-186)
        Q(162.0, 168.4, "24_ritorno", Moto(1.2, 1.02, (540, 960), (540, 960)), "dissolvenza", sopra=fx_ritorno),
        Q(168.0, 176.2, "25_ciotola", Moto(1.0, 1.15, (540, 900), (540, 860)), "dissolvenza", sopra=fx_ciotola),
        Q(176.0, 182.4, "26_forma", Moto(1.25, 1.0, (540, 900), (540, 960)), "dissolvenza", sopra=fx_forma),
        base.Inq(182.0, DURATA, lambda c, t: shot_logo_t(c, t, logo), "dissolvenza"),
    ]


def shot_logo_t(c, t, logo):
    """Finale: logo della scuola, sotto la frase sulla tenacia."""
    sposta = DURATA - 62.0          # shot_logo e' tarato sui tempi della barca vuota (58-62 s)
    shot_logo(c, t - sposta, logo)


class Renderer(base.Renderer):
    def __init__(self, width: int = W, height: int = H, logo: Logo | None = None):
        super().__init__(width, height, logo)
        self.shots = shots(logo or Logo())

    def _overlay(self, c, t: float) -> None:
        c.drawRect(skia.Rect.MakeWH(W, H), radial((W / 2, H * 0.47), H * 0.8, ["#1A0E08", "#1A0E08"],
                                                  [0.0, 0.34], [0.5, 1.0]))
        # dissolvenza al nero a fine sequenza 1, inizio e fine film
        veil = max(1 - ramp(t, 0.0, 1.0), ramp(t, 29.0, 30.0) * (1 - ramp(t, 31.0, 32.0)),
                   ramp(t, DURATA - 0.8, DURATA))
        if veil > 0:
            c.drawRect(skia.Rect.MakeWH(W, H), fill("#000000", veil))
        for txt, a0, a1, stile in TESTI:
            if not (a0 - 0.1 <= t <= a1 + 0.1):
                continue
            if stile == "titolo":
                a = window(t, a0, a1, 0.9)
                draw_text(c, "La tigre", W / 2, 520 + 16 * (1 - ramp(t, a0, a0 + 1.2)), 150, a, TITLE_FONT,
                          tracking=4)
                draw_text(c, "del passo Jingyang", W / 2, 650, 70, a * 0.95, ITALIC_FONT, tracking=3)
            elif stile == "frase":
                a = window(t, a0, a1, 0.5)
                draw_text(c, txt, W / 2, 470, 100, a, ITALIC_FONT, max_width=920)
            elif stile == "sussurro":
                a = window(t, a0, a1, 0.4) * 0.85
                draw_text(c, txt, W / 2, 560, 76, a, ITALIC_FONT, max_width=900)
            elif stile == "didascalia":
                a = window(t, a0, a1, 0.6)
                draw_text(c, txt, W / 2, 1580, 50, a * 0.9, ITALIC_FONT, tracking=4)
            elif stile == "chiusura":
                a = ramp(t, a0, a0 + 0.9)
                for i, riga in enumerate(txt.split("\n")):
                    draw_text(c, riga, W / 2, 1330 + i * 96, 72, a, ITALIC_FONT, max_width=980)
        if self.sottotitoli:
            from .sottotitoli import disegna
            # i sottotitoli si spengono sul finale, quando c'e' la frase della tenacia
            # e non ripetono le battute che compaiono gia' in grande sullo schermo
            a_schermo = {"Ancora una volta.", "Ho paura.", "Ma resto.", "Ho paura. Ma resto."}
            disegna(c, t, [b for b in self.sottotitoli if b.fine < 176.5 and b.testo not in a_schermo], W)
