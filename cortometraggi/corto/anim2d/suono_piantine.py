"""Colonna sonora di «Le piantine tirate troppo»: piano dolce, archi leggeri, koto, vento, uccellini, grilli.

Tutto sintetizzato: niente campioni, niente diritti. La musica si incrina quando il bambino trova le
piantine piegate (scena 6) e torna dolce con la vicina (scena 7).
"""

from __future__ import annotations

import numpy as np

from .suono import SR, _norm, _reverb, _shape, piano_note
from .suono_guerrieri import _add, strings

BPM = 66.0
BEAT = 60.0 / BPM
D = 62  # re4

# accordi (radice in midi, intervalli); una battuta = 4 battiti
DOLCE = [(50, (0, 7, 12, 16, 19)), (47, (0, 7, 12, 15, 19)), (43, (0, 7, 12, 16, 19)), (45, (0, 7, 12, 16, 19))]
TRISTE = [(47, (0, 7, 12, 15, 19)), (40, (0, 7, 12, 15, 19)), (42, (0, 7, 12, 15, 18)), (43, (0, 7, 11, 16, 19))]
PENTA = [62, 64, 66, 69, 71, 74, 76, 78, 81]


def koto(midi: int, vel: float, rng, dur: float = 2.4) -> np.ndarray:
    """Corda pizzicata (Karplus-Strong) con un leggero 'bend' iniziale, come un koto."""
    f = 440.0 * 2 ** ((midi - 69) / 12)
    n = int(dur * SR)
    p = int(SR / f)
    buf = rng.uniform(-1, 1, p) * np.hanning(p)
    out = np.zeros(n)
    decay = 0.996
    for i in range(n):
        j = i % p
        nxt = buf[(j + 1) % p]
        buf[j] = decay * 0.5 * (buf[j] + nxt)
        out[i] = buf[j]
    k = np.arange(n) / SR
    out = _shape(out, lo=120, hi=6000) * np.exp(-k / 1.1)
    return out * vel * 0.5


def _seq(seconds: float, rng):
    """Restituisce le note (t, tipo, midi, vel, dur) seguendo l'umore delle scene."""
    note = []
    bar = 4 * BEAT
    t = 0.6
    i = 0
    while t < seconds - 3.5:
        triste = 37.4 <= t < 45.0
        prog = TRISTE if triste else DOLCE
        root, iv = prog[i % 4]
        vel = 0.42 if not triste else 0.34
        if 22.0 <= t < 30.0:      # notte: piu' piano
            vel *= 0.8
        # arpeggio di piano lento (crome)
        for k, step in enumerate((0, 1, 2, 3, 4, 3, 2, 1)):
            tt = t + k * BEAT / 2
            if tt < seconds - 3.5:
                note.append((tt, "piano", root + iv[step], vel * (1.0 if k == 0 else 0.7), BEAT * 1.6))
        note.append((t, "archi", [root + 12, root + 12 + iv[3] - 12, root + 24], 0.55 if triste else 0.42, bar))
        # koto: una frase pentatonica a fine battuta (non nella scena triste)
        if not triste and i % 2 == 1:
            frase = rng.choice(PENTA, 3, replace=False)
            for k, m in enumerate(sorted(frase, reverse=bool(i % 4 == 3))):
                note.append((t + 2.5 * BEAT + k * BEAT * 0.5, "koto", int(m), 0.5, 2.4))
        t += bar
        i += 1
    # la musica si incrina: una nota stonata e sospesa quando il bambino vede il campo
    note.append((41.9, "piano", 75, 0.5, 2.5))
    note.append((41.92, "piano", 76, 0.45, 2.5))
    # finale: accordo di re pieno che si apre sul logo
    for k, m in enumerate((38, 50, 57, 62, 66, 69, 74, 78)):
        note.append((seconds - 3.6 + k * 0.07, "piano", m, 0.5, 3.0))
    note.append((seconds - 3.6, "archi", [62, 66, 69, 74], 0.6, 3.0))
    note.append((seconds - 3.2, "koto", 81, 0.5, 3.0))
    return note


def music(seconds: float, rng) -> np.ndarray:
    out = np.zeros(int(seconds * SR) + SR * 6)
    for t, tipo, m, vel, dur in _seq(seconds, rng):
        if tipo == "piano":
            _add(out, piano_note(int(m), vel, dur, rng), t)
        elif tipo == "archi":
            _add(out, strings(m, dur, vel, rng, attack=1.4), t)
        else:
            _add(out, koto(int(m), vel, rng, dur), t)
    return _reverb(out[: int(seconds * SR)], 2.6, 0.32, rng, bright=5200)


# ------------------------------------------------------------------ ambiente

def _env(t, a, b, fade=1.0):
    return np.clip((t - a) / fade, 0, 1) * np.clip((b - t) / fade, 0, 1)


def ambience(seconds: float, rng) -> np.ndarray:
    n = int(seconds * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    # vento tra le foglie: rumore filtrato con raffiche lente (piu' forte all'alba del campo piegato)
    wind = _shape(rng.standard_normal(n), lo=150, hi=1400)
    gust = 0.55 + 0.45 * np.sin(2 * np.pi * t / 7.3) * np.sin(2 * np.pi * t / 3.1 + 1)
    giorno = _env(t, -1, 30.0, 1.5) + _env(t, 37.0, seconds + 1, 1.5) * (1 + 0.8 * _env(t, 41.5, 45.5, 1.0))
    out += wind * gust * giorno * 0.5
    # fruscio d'erba quando Song lavora nel campo
    rustle = _shape(rng.standard_normal(n), lo=1800, hi=7000)
    mod = np.clip(np.sin(2 * np.pi * t / 1.3) * np.sin(2 * np.pi * t / 0.37), 0, 1)
    out += rustle * mod * _env(t, 14.6, 22.5, 0.8) * 0.35
    # uccellini all'alba (scene 1-2 e 6 e 8)
    for a, b in ((0.5, 14.0), (37.0, 41.5), (45.5, seconds - 2)):
        tt = a + rng.uniform(0.3, 1.2)
        while tt < b:
            ln = rng.uniform(0.06, 0.14)
            k = np.arange(int(ln * SR)) / SR
            f = rng.uniform(2800, 4200) * (1 + 0.35 * np.sin(2 * np.pi * k / ln * rng.uniform(1, 3)))
            chirp = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * k / ln) ** 2
            for r in range(rng.integers(1, 4)):
                _add(out, chirp * rng.uniform(0.08, 0.16), tt + r * ln * 1.3)
            tt += rng.uniform(0.6, 2.2)
    # grilli di notte (scena 4) e lontani dentro casa (scena 5)
    cr = np.zeros(n)
    for f0, ph in ((4400, 0.0), (4700, 0.37), (4150, 0.71)):
        puls = (np.sin(2 * np.pi * (t * 3.2 + ph)) > 0.55) * (np.sin(2 * np.pi * t * 48) > 0)
        cr += np.sin(2 * np.pi * f0 * t) * puls
    out += _shape(cr, lo=3000, hi=7000) * (_env(t, 21.6, 30.6, 0.8) * 0.18 + _env(t, 30.0, 37.4, 0.6) * 0.05)
    return out


def _noise_burst(rng, dur, lo, hi, curve=2.0):
    m = int(dur * SR)
    k = np.arange(m) / m
    return _shape(rng.standard_normal(m), lo=lo, hi=hi) * np.sin(np.pi * k) ** curve


def effects(seconds: float, rng) -> np.ndarray:
    out = np.zeros(int(seconds * SR) + SR * 2)
    # sospiro di Song (scena 2)
    _add(out, _noise_burst(rng, 1.4, 250, 1600, 1.5) * 0.35, 11.6)
    # passi leggeri sul sentiero (scena 3)
    for k in range(5):
        _add(out, _noise_burst(rng, 0.09, 80, 900, 1.0) * 0.35, 14.2 + k * 0.55)
    # respiro stanco (scena 4)
    for k in range(6):
        _add(out, _noise_burst(rng, 0.7, 300, 2200, 2.0) * 0.18, 23.0 + k * 1.15)
    # tazze di te' (scena 5)
    for tt in (31.0, 33.6, 35.9):
        m = int(0.9 * SR)
        k = np.arange(m) / SR
        clink = sum(np.sin(2 * np.pi * f * k) * np.exp(-k / d) for f, d in ((2930, 0.25), (4410, 0.15), (6120, 0.08)))
        _add(out, clink * 0.06, tt)
    # corsa del bambino (scena 6): passi veloci
    for k in range(10):
        _add(out, _noise_burst(rng, 0.07, 90, 1100, 1.0) * 0.4, 37.4 + k * 0.32)
    return out[: int(seconds * SR)]


def colonna_sonora(seconds: float, voce: np.ndarray | None, parlato, seed: int = 7, musica: bool = True):
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    mix = np.zeros(n)
    if musica:
        m = _norm(music(seconds, rng), 0.55)
        crepa = 1 - 0.55 * _env(t, 41.6, 44.8, 0.4)          # la musica quasi si ferma sul campo piegato
        mix += m * crepa
    mix += _norm(ambience(seconds, rng), 0.16)
    mix += _norm(effects(seconds, rng), 0.35)
    if voce is not None:
        duck = np.zeros(n)
        for a, b in parlato:
            duck = np.maximum(duck, np.clip(np.minimum((t - a + 0.3) / 0.3, (b + 0.5 - t) / 0.5), 0, 1))
        mix *= 1 - 0.4 * duck
        v = _reverb(voce[:n].astype(np.float64), 1.0, 0.1, rng, bright=7000)
        mix += _norm(v, 0.8)
    mix *= np.clip(t / 0.6, 0, 1) * np.clip((seconds - t) / 1.5, 0, 1)
    return (np.tanh(mix * 1.15) / np.tanh(1.15)).astype(np.float32)
