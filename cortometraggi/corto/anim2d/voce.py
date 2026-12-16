"""Voce narrante italiana con Piper (sintesi vocale neurale, gira in locale sul PC).

La prima volta scarica il modello della voce (circa 30-60 MB) in ~/.cache/corto/voci.
"""

from __future__ import annotations

import logging
import sys
from pathlib import Path

import numpy as np

VOCI = {
    "riccardo": "it_IT-riccardo-x_low",   # maschile, calda (qualita' "x_low", 16 kHz)
    "paola": "it_IT-paola-medium",        # femminile, piu' nitida
}
CACHE = Path.home() / ".cache" / "corto" / "voci"


def carica_voce(nome: str = "riccardo"):
    """Restituisce la voce Piper pronta, scaricandola se manca. None se non disponibile."""
    try:
        import piper_tts
        from piper_tts.download_voices import download_voice
    except ImportError:
        print("[voce] manca il pacchetto piper-tts: installa con  uv pip install piper-tts", file=sys.stderr)
        return None
    codice = VOCI.get(nome, nome)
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


def pronuncia(voce, testo: str, sr: int, lentezza: float = 1.15, pausa: float = 0.38) -> np.ndarray:
    """Sintetizza una battuta; tra una frase e l'altra lascia una pausa calma."""
    import piper_tts
    cfg = piper_tts.SynthesisConfig(length_scale=lentezza, noise_scale=0.6, noise_w_scale=0.7)
    pezzi = []
    sr_v = voce.config.sample_rate
    for chunk in voce.synthesize(testo, syn_config=cfg):
        a = chunk.audio_float_array.astype(np.float32)
        if pezzi:
            pezzi.append(np.zeros(int(pausa * sr_v), np.float32))
        pezzi.append(a)
    if not pezzi:
        return np.zeros(0, np.float32)
    audio = np.concatenate(pezzi)
    # taglia i silenzi all'inizio e alla fine
    soglia = 0.01 * np.abs(audio).max()
    idx = np.flatnonzero(np.abs(audio) > soglia)
    if idx.size:
        audio = audio[max(idx[0] - int(0.02 * sr_v), 0): idx[-1] + int(0.08 * sr_v)]
    return _resample(audio, sr_v, sr).astype(np.float32)


def traccia_voce(scene, durata: float, sr: int, nome: str = "riccardo", lentezza: float = 1.25):
    """Costruisce la traccia della voce narrante sincronizzata ai tempi delle scene.

    Se una battuta non entra nella sua scena, viene detta un poco piu' svelta (mai sotto 0.9).
    Restituisce (audio, lista di intervalli parlati) oppure (None, []) se la voce non c'e'.
    """
    voce = carica_voce(nome)
    if voce is None:
        return None, []
    out = np.zeros(int(durata * sr) + sr, np.float32)
    parlato = []
    for s in scene:
        spazio = s.fine - s.voce_da - 0.3
        ls = lentezza
        audio = pronuncia(voce, s.voce, sr, ls)
        while len(audio) / sr > spazio and ls > 0.9:
            ls = max(0.9, ls * spazio / (len(audio) / sr) * 0.98)
            audio = pronuncia(voce, s.voce, sr, ls, pausa=0.3)
        i0 = int(s.voce_da * sr)
        audio = audio[: max(len(out) - i0, 0)]
        out[i0:i0 + len(audio)] += audio
        parlato.append((s.voce_da, s.voce_da + len(audio) / sr))
        print(f"[voce] scena {s.numero}: {len(audio) / sr:.1f}s (spazio {spazio:.1f}s)")
    return out[: int(durata * sr)], parlato
