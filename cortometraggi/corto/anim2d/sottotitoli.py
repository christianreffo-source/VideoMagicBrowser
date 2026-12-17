"""Sottotitoli della voce narrante: divisi in battute brevi, sincronizzati con il parlato reale."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

import skia

from .grafica import TITLE_FONT, fill, ramp, typeface

MAX_CARATTERI = 46        # oltre, la battuta viene spezzata (al massimo due righe sullo schermo)


@dataclass
class Battuta:
    inizio: float
    fine: float
    testo: str


def _spezza(frase: str) -> list[str]:
    """Spezza una frase lunga alle virgole o ai due punti, poi a meta' tra le parole."""
    if len(frase) <= MAX_CARATTERI:
        return [frase]
    for sep in (": ", ", "):
        if sep in frase:
            i = min((m.start() for m in re.finditer(re.escape(sep), frase)),
                    key=lambda k: abs(k - len(frase) / 2))
            a, b = frase[: i + 1].strip(), frase[i + 2:].strip()
            if min(len(a), len(b)) >= 12:
                return _spezza(a) + _spezza(b)
    parole = frase.split()
    meta = len(frase) / 2
    acc, i = 0, 0
    for i, p in enumerate(parole):
        acc += len(p) + 1
        if acc >= meta:
            break
    return _spezza(" ".join(parole[: i + 1])) + _spezza(" ".join(parole[i + 1:]))


def crea(scene, parlato) -> list[Battuta]:
    """Una battuta per frase (o mezza frase); i tempi seguono quanto la voce dice davvero."""
    out: list[Battuta] = []
    for s, (a, b) in zip(scene, parlato):
        frasi = [f.strip() for f in re.split(r"(?<=[.!?])\s+", s.voce) if f.strip()]
        pezzi = [p for f in frasi for p in _spezza(f)]
        peso = [len(p) + 6 for p in pezzi]          # +6: le pause tra le frasi
        tot = sum(peso)
        t = a
        for p, w in zip(pezzi, peso):
            d = (b - a) * w / tot
            out.append(Battuta(t, t + d, p))
            t += d
    # ogni battuta resta un attimo in piu', senza sovrapporsi alla successiva
    for i, bt in enumerate(out):
        limite = out[i + 1].inizio if i + 1 < len(out) else bt.fine + 0.6
        bt.fine = min(bt.fine + 0.35, limite)
    return out


def scrivi_srt(battute: list[Battuta], path: Path) -> None:
    def ts(x: float) -> str:
        ms = int(round(x * 1000))
        return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"
    righe = []
    for i, b in enumerate(battute, 1):
        righe += [str(i), f"{ts(b.inizio)} --> {ts(b.fine)}", b.testo, ""]
    path.write_text("\n".join(righe), encoding="utf-8")


def disegna(c, t: float, battute: list[Battuta], W: float = 1080, y: float = 1490, size: float = 58) -> None:
    """Sottotitolo centrato su una fascia scura morbida, sopra la zona coperta dall'interfaccia di Instagram."""
    for b in battute:
        if not (b.inizio - 0.05 <= t <= b.fine + 0.05):
            continue
        a = ramp(t, b.inizio - 0.05, b.inizio + 0.12) * (1 - ramp(t, b.fine - 0.12, b.fine + 0.05))
        if a <= 0:
            continue
        f = skia.Font(typeface(TITLE_FONT), size)
        f.setSubpixel(True)
        parole = b.testo.split()
        if f.measureText(b.testo) <= 900 or len(parole) < 2:
            righe = [b.testo]
        else:   # due righe di lunghezza simile, niente parole orfane
            k = min(range(1, len(parole)), key=lambda i: max(f.measureText(" ".join(parole[:i])),
                                                              f.measureText(" ".join(parole[i:]))))
            righe = [" ".join(parole[:k]), " ".join(parole[k:])]
        step = size * 1.2
        larg = max(f.measureText(r) for r in righe)
        h = step * len(righe)
        box = skia.Rect.MakeXYWH(W / 2 - larg / 2 - 34, y - h / 2 - 18, larg + 68, h + 36)
        c.drawRRect(skia.RRect.MakeRectXY(box, 26, 26), fill("#0C0814", 0.55 * a, blur=6))
        y0 = y - step * (len(righe) - 1) / 2 + size * 0.32
        for i, r in enumerate(righe):
            x = W / 2 - f.measureText(r) / 2
            c.drawString(r, x, y0 + i * step + 2, f, fill("#000000", 0.6 * a, blur=4))
            c.drawString(r, x, y0 + i * step, f, fill("#FFF8EC", a))
