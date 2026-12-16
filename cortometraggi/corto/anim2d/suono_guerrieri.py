"""Colonna sonora dei «Guerrieri»: tamburo da guerra, remi, grida, metallo, schianto, flauto e archi."""

from __future__ import annotations

import numpy as np

from .guerrieri import DURATA, ROW_PERIOD, URTO
from .suono import SR, _norm, _reverb, _shape, piano_note

# scala pentatonica di re (sapore orientale)
PENTA = [62, 64, 66, 69, 71, 74, 76, 78, 81, 83]


def _hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def _add(out, sig, t0, gain=1.0):
    i0 = int(t0 * SR)
    if i0 >= len(out) or i0 < 0:
        return
    j = min(len(out), i0 + len(sig))
    out[i0:j] += sig[: j - i0] * gain


# ------------------------------------------------------------------ strumenti

def taiko(vel: float, rng) -> np.ndarray:
    n = int(1.6 * SR)
    k = np.arange(n) / SR
    body = np.sin(2 * np.pi * (62 * k - 9 * k * k)) * np.exp(-k / 0.35)
    over = np.sin(2 * np.pi * 138 * k) * np.exp(-k / 0.08) * 0.35
    skin = _shape(rng.standard_normal(n), lo=200, hi=1800) * np.exp(-k / 0.03) * 0.5
    return (body + over + skin) * vel


def small_drum(vel: float, rng) -> np.ndarray:
    n = int(0.5 * SR)
    k = np.arange(n) / SR
    return (np.sin(2 * np.pi * 180 * k) * np.exp(-k / 0.07)
            + _shape(rng.standard_normal(n), lo=600, hi=5000) * np.exp(-k / 0.025) * 0.6) * vel


def oar_splash(rng) -> np.ndarray:
    n = int(0.7 * SR)
    k = np.arange(n) / SR
    env = np.minimum(k / 0.03, 1) * np.exp(-k / 0.18)
    return _shape(rng.standard_normal(n), lo=300, hi=3500) * env


def flute(midi: int, dur: float, vel: float, rng) -> np.ndarray:
    n = int((dur + 0.6) * SR)
    k = np.arange(n) / SR
    f = _hz(midi) * (1 + 0.006 * np.sin(2 * np.pi * 5.2 * k) * np.minimum(k / 0.5, 1))
    ph = 2 * np.pi * np.cumsum(f) / SR
    tone = np.sin(ph) + 0.18 * np.sin(2 * ph) + 0.06 * np.sin(3 * ph)
    breath = _shape(rng.standard_normal(n), lo=1500, hi=7000) * 0.05
    env = np.minimum(k / 0.12, 1) * np.where(k < dur, 1.0, np.exp(-(k - dur) / 0.18))
    return (tone + breath) * env * vel


def strings(midis, dur: float, vel: float, rng, attack: float = 0.9) -> np.ndarray:
    n = int((dur + 1.5) * SR)
    k = np.arange(n) / SR
    out = np.zeros(n)
    for m in midis:
        for det in (-0.004, 0.0, 0.005):
            f = _hz(m) * (1 + det)
            ph = rng.uniform(0, 2 * np.pi)
            for h in range(1, 9):
                out += np.sin(2 * np.pi * f * h * k + ph * h) / h ** 1.3
    env = np.minimum(k / attack, 1) * np.where(k < dur, 1.0, np.exp(-(k - dur) / 0.6))
    out = _shape(out, hi=2600) * env
    return out / max(len(midis), 1) * vel * 0.12


def gong(rng, dur: float = 5.0) -> np.ndarray:
    n = int(dur * SR)
    k = np.arange(n) / SR
    out = np.zeros(n)
    for f, a, tau in ((92, 1.0, 2.5), (151, 0.6, 1.8), (233, 0.5, 1.4), (318, 0.35, 1.0), (447, 0.25, 0.7)):
        out += a * np.sin(2 * np.pi * f * k * (1 + 0.002 * np.sin(2 * np.pi * 0.7 * k))) * np.exp(-k / tau)
    return out * np.minimum(k / 0.05, 1)


def shout(rng, vowel: str, f0: float, dur: float) -> np.ndarray:
    """Grido umano lontano: impulsi glottali filtrati da formanti vocaliche."""
    n = int(dur * SR)
    k = np.arange(n) / SR
    f = f0 * (1 + 0.08 * np.sin(np.pi * k / dur)) * (1 + 0.01 * rng.standard_normal(n).cumsum() / np.sqrt(n))
    ph = np.cumsum(f) / SR
    src = 2 * (ph % 1.0) - 1.0
    src += 0.3 * _shape(rng.standard_normal(n), lo=1000, hi=6000)
    formants = {"a": (750, 1200, 2600), "o": (480, 820, 2800), "e": (500, 1800, 2600)}[vowel]
    spec = np.fft.rfft(src)
    fr = np.fft.rfftfreq(n, 1 / SR)
    g = np.zeros_like(fr)
    for i, F in enumerate(formants):
        bw = 90 + 50 * i
        g += (1.0 / (1 + ((fr - F) / bw) ** 2)) * (1.0, 0.6, 0.25)[i]
    out = np.fft.irfft(spec * g, n)
    env = np.minimum(k / 0.06, 1) * np.minimum((dur - k) / 0.18, 1).clip(0, 1)
    return out * env


def metal_shing(rng, dur: float = 1.4) -> np.ndarray:
    n = int(dur * SR)
    k = np.arange(n) / SR
    scrape = _shape(rng.standard_normal(n), lo=3000, hi=9000) * np.exp(-k / 0.18) * np.minimum(k / 0.02, 1)
    ring = sum(a * np.sin(2 * np.pi * f * k) * np.exp(-k / tau)
               for f, a, tau in ((2730, 0.5, 0.9), (4180, 0.35, 0.6), (6210, 0.25, 0.4), (7790, 0.15, 0.3)))
    return scrape * 0.6 + ring * np.minimum(k / 0.05, 1)


def crash(rng) -> np.ndarray:
    n = int(3.0 * SR)
    k = np.arange(n) / SR
    boom = np.sin(2 * np.pi * (55 * k - 6 * k * k)) * np.exp(-k / 0.45)
    out = boom * 1.2
    # legno che si spacca: tanti scricchiolii brevi
    for _ in range(70):
        t0 = abs(rng.normal(0, 0.25))
        m = int(rng.uniform(0.01, 0.05) * SR)
        kk = np.arange(m) / SR
        cr = _shape(rng.standard_normal(m), lo=rng.uniform(400, 1500), hi=rng.uniform(3000, 8000))
        cr *= np.exp(-kk / 0.012) * rng.uniform(0.3, 1.0)
        _add(out, cr, t0)
    splash = _shape(rng.standard_normal(n), lo=500, hi=8000) * np.exp(-k / 0.6) * np.minimum(k / 0.05, 1)
    return out + splash * 0.5


# ------------------------------------------------------------------ composizione

def music(seconds: float, rng) -> np.ndarray:
    out = np.zeros(int((seconds + 6) * SR))
    # 1-2: tamburo lento a tempo con i remi; archi gravi che si tendono
    t = 0.5
    while t < 14.0:
        _add(out, taiko(0.8, rng), t)
        _add(out, small_drum(0.25, rng), t + ROW_PERIOD / 2)
        t += ROW_PERIOD
    _add(out, strings([50, 57], 6.5, 0.6, rng, attack=2.0), 0.4)
    _add(out, strings([50, 57, 62], 7.2, 0.8, rng, attack=3.0), 7.0)
    _add(out, strings([51, 58], 6.0, 0.9, rng, attack=1.5), 14.0)        # semitono sopra: tensione
    # flauto all'alba
    for t0, m, d in ((1.8, 74, 1.2), (3.2, 76, 0.8), (4.2, 78, 1.6), (6.2, 81, 0.8)):
        _add(out, flute(m, d, 0.18, rng), t0)
    # 3: tamburo piu' insistente
    t = 14.0
    while t < 20.0:
        _add(out, taiko(0.85, rng), t)
        t += 0.9
    # 4: tamburo veloce
    t = 20.0
    while t < 27.0:
        _add(out, taiko(0.9, rng), t)
        _add(out, small_drum(0.4, rng), t + 0.22)
        t += 0.45
    _add(out, strings([51, 58, 63], 7.0, 1.0, rng, attack=0.6), 20.0)
    # 5: le armi — tamburi pieni
    t = 27.0
    while t < 35.0:
        _add(out, taiko(1.0, rng), t)
        _add(out, small_drum(0.5, rng), t + 0.2)
        _add(out, small_drum(0.35, rng), t + 0.3)
        t += 0.4
    _add(out, strings([46, 53, 58, 61], 8.0, 1.1, rng, attack=0.4), 27.0)
    # 6: silenzio prima dell'urto (solo acqua)
    # 8: flauto e archi, la luce
    _add(out, strings([50, 57, 62, 66], 9.5, 0.7, rng, attack=2.5), 49.0)
    mel = [(49.8, 74, 1.4), (51.4, 76, 0.7), (52.2, 78, 1.8), (54.4, 81, 1.2), (55.8, 78, 0.7),
           (56.6, 76, 0.7), (57.4, 74, 2.2)]
    for t0, m, d in mel:
        _add(out, flute(m, d, 0.22, rng), t0)
    # logo: gong morbido e accordo finale
    _add(out, gong(rng), 58.1, 0.35)
    _add(out, strings([50, 57, 62, 66, 69], 3.6, 0.8, rng, attack=0.8), 58.1)
    for m in (62, 66, 69, 74):
        _add(out, piano_note(m, 0.3, 3.0, rng), 58.2 + 0.05 * (m - 62))
    out = _reverb(out, 3.2, 0.32, rng)
    return out[: int(seconds * SR)]


def ambience(seconds: float, rng) -> np.ndarray:
    n = int(seconds * SR)
    t = np.arange(n) / SR
    water = _shape(rng.standard_normal(n), lo=60, hi=600) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.17 * t))
    out = water * 0.5
    # remi in sincronia (scene 1-2)
    tt = 0.5 + ROW_PERIOD * 0.25
    while tt < 14:
        _add(out, oar_splash(rng), tt, 0.9)
        tt += ROW_PERIOD
    return out


def effects(seconds: float, rng) -> np.ndarray:
    n = int(seconds * SR)
    out = np.zeros(n)
    # grida confuse di uomini (scene 3-4)
    for t0, t1, dens in ((14.6, 19.8, 2.2), (20.2, 26.9, 3.4)):
        tt = t0
        while tt < t1:
            v = rng.choice(["a", "o", "e"])
            _add(out, shout(rng, v, rng.uniform(105, 190), rng.uniform(0.35, 0.9)), tt, rng.uniform(0.25, 0.6))
            tt += rng.exponential(1 / dens)
    # metallo: la spada sguainata e altre armi
    _add(out, metal_shing(rng), 27.3, 0.9)
    for t0 in (30.2, 30.9, 31.6, 32.8):
        _add(out, metal_shing(rng, 0.8), t0, 0.35)
    # schianto
    _add(out, crash(rng), URTO, 1.0)
    # salto a bordo: tonfi sul ponte
    for t0 in (42.3, 42.6, 42.9):
        _add(out, small_drum(0.6, rng), t0)
    # timone che cigola
    for t0 in (43.9, 45.1):
        m = int(0.8 * SR)
        k = np.arange(m) / SR
        creak = np.sin(2 * np.pi * (320 + 60 * np.sin(2 * np.pi * 1.3 * k)) * k) * np.sign(np.sin(2 * np.pi * 33 * k))
        _add(out, _shape(creak, lo=200, hi=2500) * np.sin(np.pi * k / 0.8) * 0.25, t0)
    return out


def colonna_sonora(seconds: float, voce: np.ndarray | None, parlato, seed: int = 4, musica: bool = True):
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    mix = np.zeros(n)
    if musica:
        m = _norm(music(seconds, rng), 0.6)
        # silenzio sospeso prima dello schianto e poi solo acqua (scene 6-7)
        hush = 1 - 0.92 * np.clip((t - 35.0) / 0.6, 0, 1) * np.clip((49.0 - t) / 0.8, 0, 1)
        mix += m * hush
    # scena 7 "solo acqua": l'acqua sale quando tutto il resto tace
    water_up = 1 + 2.2 * np.clip((t - 38.6) / 1.0, 0, 1) * np.clip((49.5 - t) / 1.0, 0, 1)
    mix += _norm(ambience(seconds, rng), 0.14) * water_up
    mix += _norm(effects(seconds, rng), 0.75)
    if voce is not None:
        duck = np.zeros(n)
        for a, b in parlato:
            duck = np.maximum(duck, np.clip(np.minimum((t - a + 0.3) / 0.3, (b + 0.5 - t) / 0.5), 0, 1))
        mix *= 1 - 0.45 * duck
        v = _reverb(voce[:n].astype(np.float64), 1.0, 0.1, rng, bright=7000)
        mix += _norm(v, 0.8)
    mix *= np.clip(t / 0.5, 0, 1) * np.clip((seconds - t) / 1.2, 0, 1)
    return (np.tanh(mix * 1.15) / np.tanh(1.15)).astype(np.float32)
