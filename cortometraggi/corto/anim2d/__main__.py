"""python -m corto.anim2d [film]  ->  short animati 2D verticali per Instagram Reels.

Film disponibili:
  barca_vuota   «La barca vuota» (pastello, 50 s)
  guerrieri     «La barca vuota: i guerrieri» (anime, ~62 s, con il logo della scuola)
  guerrieri_ia  la stessa storia animata sulle illustrazioni anime generate con l'IA
  piantine      «Le piantine tirate troppo» (favola anime sulla pazienza, ~60 s)
  tigre         «La tigre del passo Jingyang» (anime drammatico sulla paura, ~3 min)
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import time
from pathlib import Path

from .suono import SR, scrivi_wav
from .voce import VOCI, traccia_voce

FILM = {
    "barca_vuota": dict(voce="paola", lentezza=1.25, nome="la_barca_vuota"),
    "guerrieri": dict(voce="isabella", lentezza=1.12, nome="la_barca_vuota_guerrieri"),
    "guerrieri_ia": dict(voce="isabella", lentezza=1.12, nome="la_barca_vuota_guerrieri_ia"),
    "piantine": dict(voce="isabella", lentezza=1.04, nome="le_piantine_tirate_troppo"),
    "tigre": dict(voce="paola", lentezza=1.12, enfasi=0.25, nome="la_tigre_del_passo_jingyang"),
}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m corto.anim2d", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("film", nargs="?", default="barca_vuota", choices=sorted(FILM))
    ap.add_argument("-o", "--uscita", default=None, help="cartella di uscita (predefinita: film/<film>)")
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--anteprima", action="store_true", help="meta' risoluzione (540x960), veloce")
    ap.add_argument("--voce", default=None, choices=sorted(VOCI), help="voce narrante")
    ap.add_argument("--lentezza", type=float, default=None, help="lentezza della voce (1 = normale)")
    ap.add_argument("--logo", default=None, help="file del logo (altrimenti lo cerco tra i tuoi file)")
    ap.add_argument("--senza-voce", action="store_true")
    ap.add_argument("--senza-musica", action="store_true")
    ap.add_argument("--senza-sottotitoli", action="store_true")
    ap.add_argument("--fotogrammi", type=str, default="",
                    help="solo immagini di prova ai secondi indicati, es. 3,17,38")
    a = ap.parse_args(argv)
    cfg = FILM[a.film]
    voce_nome = a.voce or cfg["voce"]
    lentezza = a.lentezza or cfg["lentezza"]

    out = Path(a.uscita or f"film/{a.film}")
    out.mkdir(parents=True, exist_ok=True)
    w, h = (540, 960) if a.anteprima else (1080, 1920)

    if a.film in ("guerrieri", "guerrieri_ia", "piantine", "tigre"):
        if a.film == "guerrieri":
            from . import guerrieri as film
        elif a.film == "guerrieri_ia":
            from . import guerrieri_ia as film
        elif a.film == "tigre":
            from . import tigre as film
        else:
            from . import piantine as film
        if a.film == "piantine":
            from .suono_piantine import colonna_sonora
        elif a.film == "tigre":
            from .suono_tigre import colonna_sonora
        else:
            from .suono_guerrieri import colonna_sonora
        logo_path = film.trova_logo(a.logo)
        if logo_path:
            print(f"[logo] uso {logo_path}")
        else:
            print("[logo] nessun logo trovato: metto il nome della scuola in caratteri eleganti "
                  "(per usarne uno:  --logo /percorso/logo.png)")
        r = film.Renderer(w, h, film.carica_logo(logo_path))
    else:
        from . import barca_vuota as film
        from .suono import colonna_sonora
        r = film.Renderer(w, h)

    voce = parlato = None
    if a.fotogrammi and hasattr(r, "sottotitoli") and not a.senza_sottotitoli:
        # anteprima veloce: tempi stimati dalle scene, senza sintetizzare la voce
        from .sottotitoli import crea
        r.sottotitoli = crea(film.SCENE, [(s.voce_da, s.fine - 0.4) for s in film.SCENE])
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

    # 1) audio: voce narrante + musica + ambiente
    voce, parlato = (None, []) if a.senza_voce else traccia_voce(film.SCENE, film.DURATA, SR, voce_nome, lentezza,
                                                                    cfg.get("enfasi", 0.0))
    if voce is None and not a.senza_voce:
        print("[voce] proseguo senza voce narrante")
    if parlato and hasattr(r, "sottotitoli") and not a.senza_sottotitoli:
        from .sottotitoli import crea, scrivi_srt
        r.sottotitoli = crea(film.SCENE, parlato)
        srt = out / f"{cfg['nome']}.srt"
        scrivi_srt(r.sottotitoli, srt)
        print(f"[sottotitoli] {len(r.sottotitoli)} battute  ({srt})")
    audio = colonna_sonora(film.DURATA, voce, parlato, musica=not a.senza_musica)
    wav = out / "colonna_sonora.wav"
    scrivi_wav(audio, wav)
    print(f"[audio] {wav}")

    # 2) video: fotogrammi disegnati al volo e passati a ffmpeg
    mp4 = out / (f"{cfg['nome']}_anteprima.mp4" if a.anteprima else f"{cfg['nome']}.mp4")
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
