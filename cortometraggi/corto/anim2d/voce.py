"""Voce narrante italiana.

- Piper (riccardo, paola, serena): sintesi neurale che gira in locale; la prima volta scarica il
  modello della voce (30-110 MB) in ~/.cache/corto/voci.
- Isabella: voce neurale Microsoft (it-IT-IsabellaNeural) tramite edge-tts; serve internet.
  Se non risponde, si passa da soli a Serena (Piper, alta qualita').
"""

from __future__ import annotations

import asyncio
import logging
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

VOCI = {
    "riccardo": "it_IT-riccardo-x_low",   # maschile, calda (qualita' "x_low", 16 kHz)
    "paola": "it_IT-paola-medium",        # femminile, piu' nitida
    "serena": "it_IT-serena-high",        # femminile, alta qualita'
    "isabella": "edge:it-IT-IsabellaNeural",
}
RISERVA = {"isabella": "serena"}
CACHE = Path.home() / ".cache" / "corto" / "voci"


class EdgeVoce:
    """Voce Microsoft via edge-tts (online)."""

    def __init__(self, voice: str):
        import edge_tts  # noqa: F401  (errore subito se il pacchetto manca)
        self.voice = voice

    def pronuncia(self, testo: str, sr: int, lentezza: float, pausa: float = 0.38, tono: str = "") -> np.ndarray:
        import edge_tts
        rate = int(round((1 / lentezza - 1) * 100))
        # le virgolette non si leggono (con «...» la voce puo' leggere la punteggiatura)
        testo = testo.replace("«", "").replace("»", "").replace("“", "").replace("”", "")
        pitch = tono or "+0Hz"
        with tempfile.TemporaryDirectory() as d:
            mp3 = Path(d) / "v.mp3"
            proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
            asyncio.run(edge_tts.Communicate(testo, self.voice, rate=f"{rate:+d}%", pitch=pitch, proxy=proxy).save(str(mp3)))
            raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(mp3), "-f", "f32le", "-ac", "1",
                                  "-ar", str(sr), "-"], capture_output=True, check=True).stdout
        return _trim(np.frombuffer(raw, np.float32).copy(), sr)


class PiperVoce:
    def __init__(self, voice):
        self.voice = voice

    enfasi = 0.0      # 0 = calma, 1 = molto espressiva (piu' variazione di intonazione e ritmo)

    def pronuncia(self, testo: str, sr: int, lentezza: float, pausa: float = 0.38, tono: str = "") -> np.ndarray:
        audio = pronuncia(self.voice, testo.replace("«", "").replace("»", ""), sr, lentezza, pausa, self.enfasi)
        if tono.endswith("st") and float(tono[:-2]) != 0:
            audio = sposta_tono(audio, sr, float(tono[:-2]))
        return audio


def sposta_tono(audio: np.ndarray, sr: int, semitoni: float) -> np.ndarray:
    """Alza/abbassa la voce di qualche semitono senza cambiarne la durata (ffmpeg rubberband)."""
    r = 2 ** (semitoni / 12)
    p = subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(sr), "-ac", "1", "-i", "-",
                        "-af", f"rubberband=pitch={r:.5f}:formant=preserved", "-f", "f32le", "-"],
                       input=audio.astype(np.float32).tobytes(), capture_output=True)
    if p.returncode != 0 or not p.stdout:
        return audio
    return np.frombuffer(p.stdout, np.float32).copy()


def effetto_voce(audio: np.ndarray, sr: int, effetto: str) -> np.ndarray:
    """interiore: piu' piano, lontana, con eco · sussurro: piu' piano e soffiata."""
    if not effetto:
        return audio
    x = audio.astype(np.float64)
    if effetto == "interiore":
        coda = np.zeros(len(x) + int(0.9 * sr))
        coda[: len(x)] += x
        for d, g in ((0.16, 0.22), (0.32, 0.12), (0.5, 0.06)):
            i = int(d * sr)
            coda[i: i + len(x)] += x * g
        return (coda * 0.8).astype(np.float32)
    if effetto == "sussurro":
        rng = np.random.default_rng(1)
        env = np.convolve(np.abs(x), np.ones(400) / 400, mode="same")
        return (x * 0.7 + rng.standard_normal(len(x)) * env * 0.16).astype(np.float32)
    return audio


def _trim(audio: np.ndarray, sr: int) -> np.ndarray:
    if audio.size == 0:
        return audio
    soglia = 0.01 * np.abs(audio).max()
    idx = np.flatnonzero(np.abs(audio) > soglia)
    if idx.size:
        audio = audio[max(idx[0] - int(0.02 * sr), 0): idx[-1] + int(0.08 * sr)]
    return audio


def carica_voce(nome: str = "paola"):
    """Restituisce la voce pronta (Piper o Edge). None se non disponibile."""
    codice = VOCI.get(nome, nome)
    if codice.startswith("edge:"):
        try:
            return EdgeVoce(codice[5:])
        except ImportError:
            print("[voce] manca il pacchetto edge-tts: installa con  uv pip install edge-tts", file=sys.stderr)
            return None
    v = carica_piper(codice)
    return PiperVoce(v) if v is not None else None


def carica_piper(codice: str):
    """Restituisce la voce Piper pronta, scaricandola se manca. None se non disponibile."""
    try:
        import piper_tts
        from piper_tts.download_voices import download_voice
    except ImportError:
        print("[voce] manca il pacchetto piper-tts: installa con  uv pip install piper-tts", file=sys.stderr)
        return None
    CACHE.mkdir(parents=True, exist_ok=True)
    modello = CACHE / f"{codice}.onnx"
    if not modello.exists() or not Path(f"{modello}.json").exists():
        print(f"[voce] scarico la voce {codice} (solo la prima volta)...")
        logging.getLogger("piper_tts").setLevel(logging.WARNING)
        try:
            download_voice(codice, CACHE)
        except Exception as e:  # rete assente o sito non raggiungibile
            print(f"[voce] non riesco a scaricare la voce: {e}", file=sys.stderr)
            return None
    return piper_tts.PiperVoice.load(str(modello))


def _resample(x: np.ndarray, sr_in: int, sr_out: int) -> np.ndarray:
    if sr_in == sr_out:
        return x
    n_out = int(round(len(x) * sr_out / sr_in))
    # ricampionamento nel dominio della frequenza (niente aliasing, nessuna dipendenza extra)
    spec = np.fft.rfft(x)
    n_bins = n_out // 2 + 1
    out = np.zeros(n_bins, dtype=complex)
    k = min(n_bins, len(spec))
    out[:k] = spec[:k]
    return np.fft.irfft(out, n_out) * (n_out / len(x))


def pronuncia(voce, testo: str, sr: int, lentezza: float = 1.15, pausa: float = 0.38,
              enfasi: float = 0.0) -> np.ndarray:
    """Sintetizza una battuta; tra una frase e l'altra lascia una pausa calma."""
    import piper_tts
    cfg = piper_tts.SynthesisConfig(length_scale=lentezza, noise_scale=0.6 + 0.35 * enfasi,
                                    noise_w_scale=0.7 + 0.45 * enfasi)
    pezzi = []
    sr_v = voce.config.sample_rate
    for chunk in voce.synthesize(testo, syn_config=cfg):
        a = chunk.audio_float_array.astype(np.float32)
        if pezzi:
            pezzi.append(np.zeros(int(pausa * sr_v), np.float32))
        pezzi.append(a)
    if not pezzi:
        return np.zeros(0, np.float32)
    audio = _trim(np.concatenate(pezzi), sr_v)
    return _resample(audio, sr_v, sr).astype(np.float32)


def traccia_voce(scene, durata: float, sr: int, nome: str = "paola", lentezza: float = 1.25, enfasi: float = 0.0):
    """Costruisce la traccia della voce narrante sincronizzata ai tempi delle scene.

    Se una battuta non entra nella sua scena, viene detta un poco piu' svelta (mai sotto 0.9).
    Restituisce (audio, lista di intervalli parlati) oppure (None, []) se la voce non c'e'.
    """
    voce = carica_voce(nome)
    if voce is not None:
        try:
            voce.pronuncia(scene[0].voce, sr, lentezza)
        except Exception as e:
            print(f"[voce] {nome} non risponde ({e.__class__.__name__}: {e})", file=sys.stderr)
            voce = None
    if voce is None and nome in RISERVA:
        print(f"[voce] uso la voce di riserva: {RISERVA[nome]}")
        voce = carica_voce(RISERVA[nome])
    if voce is None:
        return None, []
    if hasattr(voce, "enfasi"):
        voce.enfasi = enfasi
    out = np.zeros(int(durata * sr) + sr, np.float32)
    parlato = []
    for s in scene:
        spazio = s.fine - s.voce_da - 0.3
        # una scena puo' avere un testo da dire diverso da quello scritto nei sottotitoli,
        # una lentezza e un tono (altezza della voce, es. "+8Hz") tutti suoi
        testo = getattr(s, "parlato", "") or s.voce
        ls = getattr(s, "lentezza", 0.0) or lentezza
        tono = getattr(s, "tono", "")
        audio = voce.pronuncia(testo, sr, ls, tono=tono)
        while len(audio) / sr > spazio and ls > 0.9:
            ls = max(0.9, ls * spazio / (len(audio) / sr) * 0.98)
            audio = voce.pronuncia(testo, sr, ls, pausa=0.3, tono=tono)
        audio = effetto_voce(audio, sr, getattr(s, "effetto", ""))
        audio = audio * getattr(s, "volume", 1.0)
        i0 = int(s.voce_da * sr)
        audio = audio[: max(len(out) - i0, 0)]
        out[i0:i0 + len(audio)] += audio
        parlato.append((s.voce_da, s.voce_da + len(audio) / sr))
        print(f"[voce] scena {s.numero}: {len(audio) / sr:.1f}s (spazio {spazio:.1f}s)")
    return out[: int(durata * sr)], parlato
