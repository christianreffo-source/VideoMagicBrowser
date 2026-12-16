"""Colonna sonora della «Barca vuota»: pianoforte dolce sintetizzato, acqua, effetti, mix con la voce."""

from __future__ import annotations

import wave
from pathlib import Path

import numpy as np

from .barca_vuota import URTO, agitation

SR = 48000


# ------------------------------------------------------------------ filtri (nel dominio della frequenza)

def _shape(x: np.ndarray, lo: float | None = None, hi: float | None = None) -> np.ndarray:
    spec = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    g = np.ones_like(f)
    if hi:
        g *= 1 / np.sqrt(1 + (f / hi) ** 4)
    if lo:
        g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** 4)
    return np.fft.irfft(spec * g, n=len(x))


def _reverb(x: np.ndarray, seconds: float, wet: float, rng, bright: float = 4500) -> np.ndarray:
    n_ir = int(seconds * SR)
    t = np.arange(n_ir) / SR
    ir = rng.standard_normal(n_ir) * np.exp(-t / (seconds / 6.5))
    ir = _shape(ir, lo=180, hi=bright)
    ir[: int(0.012 * SR)] = 0            # piccolo pre-delay
    ir /= np.sqrt((ir ** 2).sum())
    n = len(x) + n_ir
    size = 1 << (n - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[: len(x)]
    return x * (1 - wet) + y * wet * 2.2


# ------------------------------------------------------------------ pianoforte

def _hz(midi: float) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)


def piano_note(midi: int, vel: float, dur: float, rng) -> np.ndarray:
    """Nota di pianoforte morbido: parziali leggermente inarmoniche, due corde, martelletto feltrato."""
    f0 = _hz(midi)
    length = dur + 2.8
    n = int(length * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    B = 0.00035
    t60 = np.clip(9.0 - (midi - 36) * 0.11, 2.2, 9.0)          # le note basse suonano piu' a lungo
    brightness = 0.55 + 0.6 * vel
    for k in range(1, 11):
        fk = f0 * k * np.sqrt(1 + B * k * k)
        if fk > 9000:
            break
        amp = (1 / k ** 1.25) * brightness ** (k - 1)
        tau = t60 / 6.9 / (1 + 0.35 * (k - 1))
        env = 0.6 * np.exp(-t / (tau * 0.22)) + 0.4 * np.exp(-t / tau)   # doppio decadimento
        det = 1 + rng.uniform(0.0002, 0.0007)                              # due corde -> battimenti
        ph = rng.uniform(0, 2 * np.pi)
        out += amp * env * (np.sin(2 * np.pi * fk * t + ph) + 0.8 * np.sin(2 * np.pi * fk * det * t + ph))
    # attacco morbido e rilascio quando si alza il tasto (pedale semi-premuto)
    att = np.minimum(t / 0.004, 1.0)
    rel = np.where(t < dur, 1.0, np.exp(-(t - dur) / 0.9))
    out *= att * rel
    hammer = rng.standard_normal(int(0.012 * SR)) * np.exp(-np.arange(int(0.012 * SR)) / (0.002 * SR))
    out[: len(hammer)] += _shape(hammer, hi=2500)[: len(hammer)] * 0.25
    return out * vel * 0.16


CH = {
    "Dmaj9": [50, 57, 64, 66, 69, 73],
    "Bm7": [47, 54, 62, 66, 69, 73],
    "Gmaj7": [43, 50, 59, 62, 66, 71],
    "Asus": [45, 52, 62, 64, 69, 74],
    "Em9": [40, 47, 55, 62, 66, 71],
    "F#7": [42, 49, 58, 64, 66, 70],
    "D/F#": [42, 50, 57, 62, 66, 69],
    "Gadd9": [43, 50, 57, 59, 62, 69],
}


def score() -> list[tuple[float, int, float, float]]:
    """La partitura: (tempo, nota midi, intensita', durata)."""
    ev: list[tuple[float, int, float, float]] = []

    def arpeggio(t0, chord, span, step, vel, up=True):
        notes = CH[chord]
        ev.append((t0, notes[0], vel * 1.1, span))
        upper = notes[1:]
        seq = upper + upper[-2:0:-1] if up else upper
        k = 0
        t = t0 + step
        while t < t0 + span - 0.05:
            ev.append((t, seq[k % len(seq)], vel * (0.75 + 0.2 * ((k + 1) % 2)), step * 2.5))
            k += 1
            t += step

    # scena 1-2: quiete
    for i, ch in enumerate(["Dmaj9", "Bm7", "Gmaj7", "Asus"]):
        arpeggio(0.6 + i * 3.1, ch, 3.1, 0.62, 0.34 + 0.03 * i)
    ev += [(2.5, 78, 0.2, 1.5), (5.6, 76, 0.2, 1.5), (8.7, 74, 0.2, 1.5), (11.6, 73, 0.22, 1.6)]
    # scena 3: crescendo, arpeggi piu' fitti e piu' gravi
    for i, ch in enumerate(["Bm7", "Gmaj7", "Em9", "F#7"]):
        t0 = 13.0 + i * 2.2
        arpeggio(t0, ch, 2.2, 0.36 - 0.05 * i, 0.38 + 0.12 * i)
    ev += [(20.5, 42, 0.7, 1.2), (20.9, 49, 0.6, 0.9), (21.3, 46, 0.65, 0.6)]
    # urto: un accordo grave che resta sospeso
    ev += [(URTO + 0.05, 35, 0.55, 3.5), (URTO + 0.05, 42, 0.45, 3.5)]
    # scena 4: poche note sospese, tese
    ev += [(24.0, 59, 0.22, 1.4), (24.0, 65, 0.18, 1.4), (25.6, 58, 0.2, 1.4), (25.6, 64, 0.16, 1.4)]
    # scena 5: la musica si alleggerisce
    arpeggio(27.4, "Gadd9", 4.0, 0.8, 0.24)
    arpeggio(31.4, "D/F#", 3.8, 0.8, 0.24)
    ev += [(28.2, 81, 0.17, 1.2), (29.8, 79, 0.16, 1.2), (31.4, 78, 0.16, 1.2), (33.0, 76, 0.15, 1.6)]
    # scena 6: respiro lento
    for i, ch in enumerate(["Em9", "Gmaj7", "D/F#"]):
        arpeggio(35.2 + i * 2.65, ch, 2.65, 0.66, 0.28)
    # scena 7: cadenza finale che si chiude
    arpeggio(43.1, "Gmaj7", 2.0, 0.66, 0.3)
    arpeggio(45.1, "Asus", 1.9, 0.63, 0.3)
    for n_ in CH["Dmaj9"]:
        ev.append((47.0 + 0.04 * CH["Dmaj9"].index(n_), n_, 0.3, 3.0))
    ev += [(47.9, 78, 0.2, 2.0), (48.6, 81, 0.16, 1.4), (49.2, 86, 0.12, 0.8)]
    return ev


def piano_track(seconds: float, rng) -> np.ndarray:
    out = np.zeros(int((seconds + 4) * SR))
    for t0, midi, vel, dur in score():
        note = piano_note(midi, vel, dur, rng)
        i0 = int(t0 * SR)
        j = min(len(out), i0 + len(note))
        out[i0:j] += note[: j - i0]
    out = _reverb(out, 3.6, 0.42, rng)
    # crescendo della scena 3 e silenzio dopo l'urto
    t = np.arange(len(out)) / SR
    g = 1.0 + 0.5 * np.clip((t - 13) / 8.6, 0, 1) * (t < URTO)
    return (out * g)[: int(seconds * SR)]


# ------------------------------------------------------------------ acqua ed effetti

def water_track(seconds: float, rng) -> np.ndarray:
    n = int(seconds * SR)
    t = np.arange(n) / SR
    agit = np.interp(t, np.arange(0, seconds + 0.5, 0.25),
                     [agitation(x) for x in np.arange(0, seconds + 0.5, 0.25)])
    # scorrere lento: rumore scuro con onde che sciabordano
    base = _shape(rng.standard_normal(n), lo=60, hi=520)
    lap = 0.55 + 0.45 * np.sin(2 * np.pi * 0.21 * t + 1.2) * np.sin(2 * np.pi * 0.13 * t)
    trickle = _shape(rng.standard_normal(n), lo=1800, hi=6000)
    trickle *= 0.4 + 0.6 * np.clip(np.sin(2 * np.pi * 0.37 * t) + np.sin(2 * np.pi * 0.61 * t + 2), 0, 1)
    out = base * lap * (0.9 + 1.6 * agit) * 0.5 + trickle * 0.05 * (0.6 + agit)
    # gocce e piccoli "plop"
    tt = 0.3
    while tt < seconds - 0.3:
        m = int(0.05 * SR)
        k = np.arange(m) / SR
        f = rng.uniform(700, 1400)
        drop = np.sin(2 * np.pi * (f * k + f * 6 * k * k)) * np.exp(-k / 0.012)
        i0 = int(tt * SR)
        out[i0:i0 + m] += drop * rng.uniform(0.02, 0.06)
        tt += rng.uniform(0.35, 1.3)
    return out


def sfx_track(seconds: float, rng) -> np.ndarray:
    n = int(seconds * SR)
    out = np.zeros(n)
    # urto: tonfo sordo di legno + schizzo d'acqua
    m = int(1.4 * SR)
    k = np.arange(m) / SR
    thud = np.sin(2 * np.pi * (78 * k - 18 * k * k)) * np.exp(-k / 0.16)
    knock = (np.sin(2 * np.pi * 182 * k) * 0.6 + np.sin(2 * np.pi * 417 * k) * 0.35) * np.exp(-k / 0.05)
    splash = _shape(rng.standard_normal(m), lo=600, hi=7000) * np.exp(-k / 0.28) * np.minimum(k / 0.02, 1)
    hit = thud * 0.75 + knock * 0.4 + splash * 0.22
    i0 = int(URTO * SR)
    out[i0:i0 + m] += hit[: n - i0]
    # respiro profondo (scena 5): inspira ed espira
    for start, dur, peak, lo, hi in ((33.9, 1.3, 0.05, 500, 2600), (35.25, 1.9, 0.06, 300, 1800)):
        m = int(dur * SR)
        k = np.arange(m) / SR
        env = np.sin(np.pi * k / dur) ** 1.5
        br = _shape(rng.standard_normal(m), lo=lo, hi=hi) * env * peak
        i0 = int(start * SR)
        out[i0:i0 + m] += br[: n - i0]
    return out


# ------------------------------------------------------------------ mix

def _norm(x: np.ndarray, peak: float) -> np.ndarray:
    m = np.abs(x).max()
    return x * (peak / m) if m > 0 else x


def colonna_sonora(seconds: float, voce: np.ndarray | None, parlato, seed: int = 3,
                   musica: bool = True) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    mix = np.zeros(n)
    if musica:
        mix += _norm(piano_track(seconds, rng), 0.62)
    mix += _norm(water_track(seconds, rng), 0.16)
    mix += _norm(sfx_track(seconds, rng), 0.5)
    if voce is not None:
        # la musica si abbassa con morbidezza mentre parla il narratore
        duck = np.zeros(n)
        for a, b in parlato:
            duck = np.maximum(duck, np.clip(np.minimum((t - a + 0.35) / 0.35, (b + 0.6 - t) / 0.6), 0, 1))
        mix *= 1 - 0.4 * duck
        v = _reverb(voce[:n].astype(np.float64), 1.2, 0.12, rng, bright=6000)
        mix += _norm(v, 0.78)
    # dissolvenza in entrata e in uscita
    mix *= np.clip(t / 0.8, 0, 1) * np.clip((seconds - t) / 1.6, 0, 1)
    # limitatore morbido
    mix = np.tanh(mix * 1.1) / np.tanh(1.1)
    return mix.astype(np.float32)


def scrivi_wav(audio: np.ndarray, path: Path) -> None:
    pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2")
    stereo = np.repeat(pcm[:, None], 2, axis=1)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(stereo.tobytes())
