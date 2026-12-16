"""Colonna sonora procedurale: ambiente (vento, mare, pioggia, citta', grilli, fuoco) + tappeto musicale per mood."""

from __future__ import annotations

import wave

import numpy as np

from .schema import Film

SR = 44100


def _lp(x: np.ndarray, cutoff: float) -> np.ndarray:
    """Passa-basso a fase zero nel dominio della frequenza (risposta tipo Butterworth del 2o ordine)."""
    spec = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    spec *= 1.0 / np.sqrt(1.0 + (f / cutoff) ** 4)
    return np.fft.irfft(spec, n=len(x))


def _noise(n, rng):
    return rng.standard_normal(n)


def _slow(n, rng, rate=0.2):
    """Modulazione lenta e casuale tra 0 e 1."""
    pts = max(4, int(n / SR * rate) + 4)
    ctrl = rng.random(pts)
    return np.interp(np.linspace(0, pts - 1, n), np.arange(pts), ctrl)


def ambience(film: Film, seconds: float, rng) -> np.ndarray:
    n = int(seconds * SR)
    w = film.world
    out = np.zeros(n)
    wind_amt = 0.15 + 0.6 * w.wind
    wind = _lp(_noise(n, rng), 400 + 500 * w.wind) * (0.4 + 0.6 * _slow(n, rng, 0.3))
    out += wind * wind_amt * 0.6
    if w.environment in ("ocean",):
        t = np.arange(n) / SR
        swell = 0.5 + 0.5 * np.sin(2 * np.pi * t / (7 - 3 * w.wind) + rng.random() * 6)
        surf = _lp(_noise(n, rng), 900) * swell ** 2.5
        out += surf * (0.6 + 0.6 * w.wind)
    if w.environment == "lake":
        out += _lp(_noise(n, rng), 1500) * 0.06 * _slow(n, rng, 1.0)
    if w.weather in ("rain", "storm"):
        rain = _noise(n, rng)
        rain = rain - _lp(rain, 1200)
        out += rain * (0.25 if w.weather == "rain" else 0.4)
    if w.weather == "storm":
        for start in np.arange(2.0, seconds - 2, rng.uniform(4, 7)):
            idx = int(start * SR)
            length = int(SR * 3.5)
            seg = _lp(_noise(min(length, n - idx), rng), 120)
            env = np.exp(-np.linspace(0, 4, len(seg)))
            out[idx:idx + len(seg)] += seg * env * 2.5
    if w.environment == "city":
        hum = _lp(_noise(n, rng), 180) * 0.5
        t = np.arange(n) / SR
        hum += 0.03 * np.sin(2 * np.pi * 55 * t)
        out += hum * 0.5
    if w.time_of_day in ("dusk", "night") and w.environment in ("meadow", "forest", "lake", "mountains") and w.weather in ("clear", "cloudy"):
        t = np.arange(n) / SR
        chirp = np.sin(2 * np.pi * 4300 * t) * (np.sin(2 * np.pi * 28 * t) > 0.6) * (np.sin(2 * np.pi * 0.7 * t) > 0)
        out += chirp * 0.025
    if film.subject.kind == "bonfire" or any(p.kind == "bonfire" for p in film.props):
        crack = (rng.random(n) > 0.9993) * rng.standard_normal(n) * 3
        out += _lp(crack, 3000) + _lp(_noise(n, rng), 300) * 0.15
    return out


CHORDS = {  # semitoni rispetto a La2 (110 Hz)
    "serene": [[0, 7, 16], [5, 12, 21], [-3, 4, 12], [7, 14, 19]],
    "melancholic": [[0, 7, 15], [-4, 3, 12], [-7, 0, 8], [-5, 2, 10]],
    "tense": [[0, 6, 13], [1, 7, 12], [0, 3, 6], [-1, 5, 11]],
    "epic": [[0, 7, 12, 19], [-4, 3, 8, 15], [-7, 0, 5, 12], [-2, 5, 10, 17]],
    "mysterious": [[0, 7, 14], [3, 10, 14], [-2, 5, 13], [1, 8, 15]],
    "hopeful": [[0, 7, 16], [7, 14, 23], [9, 16, 24], [5, 12, 21]],
}


def music(film: Film, seconds: float, rng) -> np.ndarray:
    n = int(seconds * SR)
    t = np.arange(n) / SR
    chords = CHORDS[film.mood]
    seg = seconds / max(2, round(seconds / 6))
    out = np.zeros(n)
    for i, start in enumerate(np.arange(0, seconds, seg)):
        chord = chords[i % len(chords)]
        a, b = int(start * SR), min(n, int((start + seg + 2.0) * SR))
        tt = t[a:b] - start
        env = np.minimum(1, tt / 2.0) * np.clip((seg + 2.0 - tt) / 2.0, 0, 1)
        for semi in chord:
            f = 110 * 2 ** (semi / 12)
            for det in (-0.12, 0.0, 0.13):
                ph = rng.random() * 6.28
                out[a:b] += env * (np.sin(2 * np.pi * f * (1 + det / 100) * tt + ph) * 0.5
                                   + np.sin(2 * np.pi * 2 * f * (1 + det / 100) * tt + ph) * 0.12)
    out = _lp(out, 1400 if film.mood != "tense" else 900)
    out *= 0.5 + 0.5 * np.minimum(1, t / (seconds * 0.4))  # crescendo
    return out


def write_soundtrack(film: Film, seconds: float, path: str, seed: int = 1, with_music: bool = True):
    rng = np.random.default_rng(seed)
    amb = ambience(film, seconds, rng)
    mix = amb / (np.abs(amb).max() + 1e-9) * 0.5
    if with_music:
        mus = music(film, seconds, rng)
        mix += mus / (np.abs(mus).max() + 1e-9) * 0.32
    # stereo: piccole differenze tra i canali per ampiezza
    delay = int(0.011 * SR)
    left = mix
    right = np.concatenate([np.zeros(delay), mix[:-delay]]) * 0.92 + mix * 0.08
    fade = int(1.5 * SR)
    for ch in (left, right):
        ch[:fade] *= np.linspace(0, 1, fade)
        ch[-fade:] *= np.linspace(1, 0, fade)
    stereo = np.stack([left, right], axis=1)
    stereo = np.clip(stereo / (np.abs(stereo).max() + 1e-9) * 0.85, -1, 1)
    data = (stereo * 32767).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(data.tobytes())
