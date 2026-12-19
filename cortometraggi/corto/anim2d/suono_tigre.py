"""Colonna sonora di «La tigre del passo Jingyang»: guzheng, archi, flauto, taiko, vento, battito del cuore.

Tutto sintetizzato: niente campioni, niente diritti. La musica segue le sequenze:
dubbio (guzheng solo e archi gravi) · villaggio al tramonto (minore, grilli) · allenamento (taiko serrati)
· passo nella nebbia (vento, bordone che sale, cuore che accelera, la tigre e' solo un respiro grave)
· sfida (colpo di taiko sul balzo, silenzio, poi gli archi si aprono in maggiore quando la tigre svanisce)
· ritorno (melodia pentatonica calda, gong sul logo).
"""

from __future__ import annotations

import numpy as np

from .suono import SR, _norm, _reverb, _shape, piano_note
from .suono_guerrieri import _add, flute, gong, strings, taiko
from .suono_piantine import _env, _noise_burst, koto

PENTA_MIN = [57, 60, 62, 64, 67, 69, 72, 74, 76]     # la minore pentatonica
PENTA_MAG = [62, 64, 66, 69, 71, 74, 76, 78, 81]     # re maggiore pentatonica


def _frase(rng, t0, scala, n, passo, vel, out_note, dur=2.6, discendente=False):
    gradi = sorted(rng.choice(scala, n, replace=False), reverse=discendente)
    for k, m in enumerate(gradi):
        out_note.append((t0 + k * passo, "koto", int(m), vel, dur))


def _seq(seconds: float, rng):
    note = []
    # 1 · il dubbio: guzheng solo, archi gravi
    note.append((0.4, "archi", [45, 52, 57], 0.45, 9.0))
    for t0 in (1.5, 5.6, 12.0, 17.5, 23.5):
        _frase(rng, t0, PENTA_MIN[:6], 3, 0.55, 0.42, note, discendente=True)
    note.append((9.4, "archi", [41, 48, 57], 0.5, 6.0))
    note.append((15.0, "archi", [43, 50, 59], 0.45, 8.0))
    # si rialza: gli archi salgono
    note.append((23.0, "archi", [45, 52, 60, 64], 0.55, 7.0))
    note.append((26.0, "flauto", 69, 0.35, 3.0))
    # 2 · il villaggio al tramonto: minore, sospeso
    note.append((31.0, "archi", [45, 52, 57, 60], 0.45, 8.0))
    note.append((39.0, "archi", [44, 51, 56], 0.4, 8.0))
    note.append((46.6, "archi", [40, 47, 55], 0.5, 6.0))
    note.append((52.4, "archi", [41, 48, 57, 60], 0.45, 9.5))
    for t0 in (33.0, 54.5, 58.5):
        _frase(rng, t0, PENTA_MIN, 4, 0.5, 0.36, note)
    note.append((56.0, "flauto", 72, 0.32, 4.0))
    # 3 · l'allenamento: taiko serrati (100 bpm), archi ostinati, flauto
    beat = 0.6
    t = 62.0
    while t < 92.0:
        i = int(round((t - 62.0) / beat))
        if i % 4 == 0:
            note.append((t, "taiko", 0, 0.9, 0))
        elif i % 4 == 2:
            note.append((t, "taiko", 0, 0.55, 0))
        if i % 8 in (3, 7):
            note.append((t + beat / 2, "taiko", 0, 0.4, 0))
        if i % 8 == 0:
            note.append((t, "archi", [45, 52, 57] if (i // 8) % 2 == 0 else [43, 50, 55], 0.5, beat * 8))
        t += beat
    for t0, m in ((66.0, 69), (70.8, 72), (75.6, 74), (80.4, 76), (85.2, 72), (88.8, 76)):
        note.append((t0, "flauto", m, 0.38, 2.6))
    # 4 · il passo: bordone grave che sale lentamente
    note.append((92.0, "archi", [38, 45], 0.45, 14.0))
    note.append((106.0, "archi", [39, 46, 51], 0.55, 8.0))
    note.append((113.4, "archi", [40, 47, 52, 55], 0.6, 6.0))
    note.append((122.4, "archi", [57, 64, 69], 0.3, 4.0))        # flashback: luce
    for t0 in (122.6, 123.4):
        _frase(rng, t0, PENTA_MAG[:5], 2, 0.4, 0.3, note)
    # 5 · la sfida
    note.append((129.0, "archi", [45, 52, 57], 0.5, 9.0))
    note.append((138.0, "taiko", 0, 1.0, 0))
    note.append((138.0, "archi", [38, 45, 50, 53], 0.7, 7.0))
    note.append((145.0, "archi", [43, 50, 55, 59], 0.35, 7.0))
    # «Ho paura. Ma resto.» → gli archi si aprono in re maggiore
    note.append((152.6, "archi", [50, 57, 62, 66, 69], 0.55, 10.0))
    for t0 in (156.4, 158.6, 160.6):
        _frase(rng, t0, PENTA_MAG, 4, 0.42, 0.42, note)
    # 6 · il ritorno: melodia calda
    note.append((162.0, "archi", [50, 57, 62, 66], 0.45, 8.0))
    note.append((168.0, "archi", [47, 54, 59, 62], 0.42, 8.0))
    note.append((176.0, "archi", [50, 57, 62, 66, 69, 74], 0.6, 10.0))
    for t0 in (163.0, 166.4, 170.0, 173.4, 177.0, 179.6):
        _frase(rng, t0, PENTA_MAG, 4, 0.45, 0.45, note)
    note.append((176.4, "flauto", 74, 0.4, 4.5))
    note.append((182.0, "gong", 0, 0.6, 0))
    for k, m in enumerate((38, 50, 57, 62, 66, 69, 74)):
        note.append((182.1 + k * 0.08, "piano", m, 0.45, 3.5))
    return [n for n in note if n[0] < seconds - 0.5]


def music(seconds: float, rng) -> np.ndarray:
    out = np.zeros(int(seconds * SR) + SR * 12)
    for t, tipo, m, vel, dur in _seq(seconds, rng):
        if tipo == "koto":
            _add(out, koto(int(m), vel, rng, dur), t)
        elif tipo == "archi":
            _add(out, strings(m, dur, vel, rng, attack=1.6), t)
        elif tipo == "flauto":
            _add(out, flute(int(m), dur, vel, rng), t)
        elif tipo == "taiko":
            _add(out, taiko(vel, rng), t)
        elif tipo == "gong":
            _add(out, gong(rng, 5.0) * vel, t)
        else:
            _add(out, piano_note(int(m), vel, dur, rng), t)
    return _reverb(out[: int(seconds * SR)], 3.0, 0.3, rng, bright=4800)


# ------------------------------------------------------------------ ambiente

def ambience(seconds: float, rng) -> np.ndarray:
    n = int(seconds * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    wind = _shape(rng.standard_normal(n), lo=120, hi=1300)
    gust = 0.55 + 0.45 * np.sin(2 * np.pi * t / 6.1) * np.sin(2 * np.pi * t / 2.7 + 1)
    forza = (0.35 * _env(t, -1, 31, 1.5) + 0.25 * _env(t, 31, 62, 1.5) + 1.0 * _env(t, 92, 129, 2.0)
             + 0.6 * _env(t, 129, 157, 1.5) + 0.25 * _env(t, 157, seconds + 1, 2.0))
    out += wind * gust * forza * 0.6
    # fischio del vento sul passo
    fis = _shape(rng.standard_normal(n), lo=900, hi=1500)
    out += fis * (0.5 + 0.5 * np.sin(2 * np.pi * t / 4.3)) * _env(t, 92, 128, 2.0) * 0.18
    # grilli al tramonto
    cr = np.zeros(n)
    for f0, ph in ((4400, 0.0), (4700, 0.37), (4150, 0.71)):
        puls = (np.sin(2 * np.pi * (t * 3.2 + ph)) > 0.55) * (np.sin(2 * np.pi * t * 48) > 0)
        cr += np.sin(2 * np.pi * f0 * t) * puls
    out += _shape(cr, lo=3000, hi=7000) * (_env(t, 33, 62, 1.0) * 0.12 + _env(t, 62, 92, 1.0) * 0.05)
    # uccelli di giorno (cortile)
    for a, b in ((0.5, 29.0), (162.0, seconds - 4)):
        tt = a + rng.uniform(0.3, 1.2)
        while tt < b:
            ln = rng.uniform(0.06, 0.14)
            k = np.arange(int(ln * SR)) / SR
            f = rng.uniform(2600, 4000) * (1 + 0.3 * np.sin(2 * np.pi * k / ln * rng.uniform(1, 3)))
            chirp = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.sin(np.pi * k / ln) ** 2
            for r in range(rng.integers(1, 4)):
                _add(out, chirp * rng.uniform(0.05, 0.11), tt + r * ln * 1.3)
            tt += rng.uniform(0.9, 2.8)
    return out


def _cuore(rng):
    m = int(0.22 * SR)
    k = np.arange(m) / SR
    return np.sin(2 * np.pi * 52 * k) * np.exp(-k / 0.05) + 0.5 * np.sin(2 * np.pi * 85 * k) * np.exp(-k / 0.03)


def effects(seconds: float, rng) -> np.ndarray:
    out = np.zeros(int(seconds * SR) + SR * 4)
    # caduta nel cortile
    _add(out, taiko(0.6, rng) * 0.6, 2.6)
    _add(out, _noise_burst(rng, 0.8, 200, 3000, 1.2) * 0.45, 2.62)
    # respiro affannato a terra
    for k in range(5):
        _add(out, _noise_burst(rng, 0.55, 300, 2400, 2.0) * 0.22, 9.6 + k * 0.95)
    # si rialza: la terra sotto le mani
    _add(out, _noise_burst(rng, 1.2, 200, 2600, 1.5) * 0.3, 24.2)
    # porte che si chiudono al tramonto
    for tt in (34.0, 36.2, 37.8):
        _add(out, taiko(0.25, rng) * 0.5, tt)
        _add(out, _noise_burst(rng, 0.25, 300, 2000, 1.0) * 0.2, tt)
    # battito del cuore: dietro la colonna, poi sul passo sempre piu' veloce
    for a, b, bpm0, bpm1, vol in ((46.6, 52.4, 92, 100, 0.55), (101.0, 128.0, 90, 128, 0.7),
                                  (129.0, 152.6, 110, 80, 0.55)):
        tt = a
        while tt < b:
            k = (tt - a) / (b - a)
            bpm = bpm0 + (bpm1 - bpm0) * k
            _add(out, _cuore(rng) * vol, tt)
            _add(out, _cuore(rng) * vol * 0.6, tt + 0.22 * 60 / bpm)
            tt += 60 / bpm
    # allenamento: pugni sul sacco, cadute, fasce
    for tt in (62.9, 64.0, 65.1):
        _add(out, taiko(0.5, rng) * 0.7, tt)
        _add(out, _noise_burst(rng, 0.18, 200, 2500, 1.0) * 0.5, tt)
    _add(out, taiko(0.8, rng) * 0.8, 66.1)
    _add(out, _noise_burst(rng, 0.6, 150, 2000, 1.2) * 0.4, 66.12)
    for tt in (69.6, 89.0):
        _add(out, _noise_burst(rng, 0.25, 600, 6000, 1.5) * 0.35, tt)     # colpo nell'aria
    for k in range(3):
        _add(out, _noise_burst(rng, 0.7, 1200, 7000, 1.5) * 0.12, 73.6 + k * 1.0)   # stoffa
    # passi sul passo e pietre che rotolano
    for k in range(14):
        _add(out, _noise_burst(rng, 0.12, 80, 900, 1.0) * 0.45, 92.6 + k * 0.62)
    for tt in (95.4, 98.8):
        for j in range(6):
            _add(out, _noise_burst(rng, 0.05, 1200, 5000, 1.0) * rng.uniform(0.1, 0.25), tt + j * rng.uniform(0.08, 0.2))
    # la tigre: nessun ruggito, solo un respiro grave e profondo
    n_resp = int(2.4 * SR)
    k = np.arange(n_resp) / SR
    respiro_tigre = _shape(rng.standard_normal(n_resp), lo=30, hi=220) * np.sin(np.pi * k / 2.4) ** 2
    for tt in (104.0, 107.6, 111.2, 134.4, 147.0):
        _add(out, respiro_tigre * 0.9, tt)
    # il balzo: soffio lento (slow motion) e colpo nel vuoto
    whoosh = _noise_burst(rng, 3.0, 80, 1400, 1.2)
    _add(out, whoosh * 0.7, 138.2)
    _add(out, _noise_burst(rng, 0.4, 500, 6000, 1.2) * 0.4, 143.0)
    # la tigre svanisce: scintillio
    for j in range(40):
        f = rng.uniform(2400, 5200)
        m = int(0.8 * SR)
        kk = np.arange(m) / SR
        _add(out, np.sin(2 * np.pi * f * kk) * np.exp(-kk / 0.25) * 0.03, 156.2 + j * 0.12)
    # il ritorno: passi nel cortile, la ciotola
    for k in range(8):
        _add(out, _noise_burst(rng, 0.09, 90, 1000, 1.0) * 0.35, 162.4 + k * 0.6)
    m = int(0.9 * SR)
    kk = np.arange(m) / SR
    _add(out, sum(np.sin(2 * np.pi * f * kk) * np.exp(-kk / d) for f, d in ((420, 0.3), (980, 0.15))) * 0.12,
         169.0)
    # la forma finale: colpi nitidi nell'aria
    for tt in (176.8, 178.4, 180.0):
        _add(out, _noise_burst(rng, 0.22, 600, 6000, 1.5) * 0.3, tt)
    return out[: int(seconds * SR)]


def colonna_sonora(seconds: float, voce: np.ndarray | None, parlato, seed: int = 9, musica: bool = True):
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    mix = np.zeros(n)
    if musica:
        m = _norm(music(seconds, rng), 0.6)
        # silenzio sospeso dopo la schivata, prima che il maestro parli
        m *= 1 - 0.7 * _env(t, 144.4, 145.8, 0.4)
        mix += m
    mix += _norm(ambience(seconds, rng), 0.2)
    mix += _norm(effects(seconds, rng), 0.42)
    if voce is not None:
        duck = np.zeros(n)
        for a, b in parlato:
            duck = np.maximum(duck, np.clip(np.minimum((t - a + 0.3) / 0.3, (b + 0.5 - t) / 0.5), 0, 1))
        mix *= 1 - 0.75 * duck
        # voce asciutta, appena un'ombra di stanza: con piu' riverbero le parole si impastano
        v = _reverb(voce[:n].astype(np.float64), 0.35, 0.04, rng, bright=7000)
        mix += _norm(v, 0.9)
    mix *= np.clip(t / 0.6, 0, 1) * np.clip((seconds - t) / 1.5, 0, 1)
    return (np.tanh(mix * 1.15) / np.tanh(1.15)).astype(np.float32)
