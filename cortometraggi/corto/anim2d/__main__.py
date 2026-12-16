"""python -m corto.anim2d  ->  crea «La barca vuota», short animato 2D verticale per Instagram Reels."""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import time
from pathlib import Path

from . import barca_vuota as film
from .suono import SR, colonna_sonora, scrivi_wav
from .voce import VOCI, traccia_voce


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m corto.anim2d", description=__doc__)
    ap.add_argument("-o", "--uscita", default="film/barca_vuota", help="cartella di uscita")
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--anteprima", action="store_true", help="meta' risoluzione (540x960), veloce")
    ap.add_argument("--voce", default="riccardo", choices=sorted(VOCI), help="voce narrante")
    ap.add_argument("--lentezza", type=float, default=1.25, help="lentezza della voce (1 = normale)")
    ap.add_argument("--senza-voce", action="store_true")
    ap.add_argument("--senza-musica", action="store_true")
    ap.add_argument("--fotogrammi", type=str, default="",
                    help="solo immagini di prova ai secondi indicati, es. 3,17,38")
    a = ap.parse_args(argv)

    out = Path(a.uscita)
    out.mkdir(parents=True, exist_ok=True)
    w, h = (540, 960) if a.anteprima else (1080, 1920)
    r = film.Renderer(w, h)

    if a.fotogrammi:
        from PIL import Image
        for s in a.fotogrammi.split(","):
            t = float(s)
            p = out / f"fotogramma_{t:05.1f}.png"
            Image.fromarray(r.frame(t)[..., :3]).save(p)
            print(p)
        return 0

    if shutil.which("ffmpeg") is None:
        print("manca ffmpeg: sudo apt install ffmpeg", file=sys.stderr)
        return 1

    # 1) audio: voce narrante + pianoforte + acqua
    voce, parlato = (None, []) if a.senza_voce else traccia_voce(film.SCENE, film.DURATA, SR, a.voce,
                                                               a.lentezza)
    if voce is None and not a.senza_voce:
        print("[voce] proseguo senza voce narrante")
    audio = colonna_sonora(film.DURATA, voce, parlato, musica=not a.senza_musica)
    wav = out / "colonna_sonora.wav"
    scrivi_wav(audio, wav)
    print(f"[audio] {wav}")

    # 2) video: fotogrammi disegnati al volo e passati a ffmpeg
    mp4 = out / ("la_barca_vuota_anteprima.mp4" if a.anteprima else "la_barca_vuota.mp4")
    cmd = ["ffmpeg", "-y", "-loglevel", "error",
           "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{w}x{h}", "-r", str(a.fps), "-i", "-",
           "-i", str(wav),
           "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-tune", "animation", "-pix_fmt", "yuv420p",
           "-profile:v", "high", "-c:a", "aac", "-b:a", "192k", "-ar", str(SR),
           "-movflags", "+faststart", "-shortest", str(mp4)]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    total = int(film.DURATA * a.fps)
    t0 = time.time()
    try:
        for i in range(total):
            proc.stdin.write(r.frame(i / a.fps).tobytes())
            if i % a.fps == 0 or i == total - 1:
                el = time.time() - t0
                eta = el / (i + 1) * (total - i - 1)
                print(f"\r[video] {i + 1}/{total} fotogrammi  (mancano ~{eta:.0f}s)   ", end="", flush=True)
    finally:
        proc.stdin.close()
        proc.wait()
    print()
    if proc.returncode != 0:
        print("ffmpeg ha dato errore", file=sys.stderr)
        return proc.returncode
    print(f"Fatto: {mp4}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
