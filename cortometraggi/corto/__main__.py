"""Riga di comando.

Esempi:
  python -m corto "Un faro al tramonto su un mare in tempesta, 20 secondi"
  python -m corto "Una baita tra i pini sotto la neve, di notte" --qualita standard
  python -m corto --solo-sceneggiatura "Un monolite nero nel deserto all'alba" -o film/monolite
  python -m corto --sceneggiatura film/monolite/sceneggiatura.json --qualita alta
  python -m corto --storia storia.txt --formato 9:16 --qualita alta     # Reel Instagram 1080x1920
"""

from __future__ import annotations

import argparse
import re
import sys
import unicodedata
from pathlib import Path


def _slug(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:40] or "film"


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="corto", description="Genera un cortometraggio fotorealistico da una descrizione.")
    p.add_argument("descrizione", nargs="?", help="Descrizione libera del cortometraggio.")
    p.add_argument("--sceneggiatura", type=Path, help="Usa una sceneggiatura JSON gia' pronta (anche modificata a mano).")
    p.add_argument("--storia", type=Path, help="File di testo con una storia: scene separate da una riga vuota, titolo opzionale '# Titolo'.")
    p.add_argument("-o", "--output", type=Path, help="Cartella di output (default: film/<titolo>).")
    p.add_argument("--durata", type=float, help="Durata in secondi (altrimenti dedotta dalla descrizione, default 20).")
    p.add_argument("--qualita", choices=["bozza", "standard", "alta"], default="bozza")
    p.add_argument("--formato", choices=["2.39", "16:9", "9:16", "4:5", "1:1"], default="2.39",
                   help="Rapporto d'aspetto. Instagram: 9:16 per Reel e Storie, 4:5 o 1:1 per il feed.")
    p.add_argument("--fps", type=int, default=24)
    p.add_argument("--regista", choices=["auto", "claude", "regole"], default="auto",
                   help="auto: usa Claude se ci sono credenziali, altrimenti il regista a regole.")
    p.add_argument("--solo-sceneggiatura", action="store_true", help="Scrive solo la sceneggiatura JSON, senza rendering.")
    p.add_argument("--storyboard", action="store_true", help="Rende solo un fotogramma per inquadratura (veloce).")
    p.add_argument("--senza-musica", action="store_true")
    p.add_argument("--gpu", action="store_true", help="Usa la scheda video (NVIDIA, AMD, Intel Arc, Apple) se Cycles la supporta.")
    p.add_argument("--seed", type=int, default=1)
    args = p.parse_args(argv)

    from .director import make_film
    from .pipeline import load_film, render

    if args.storia:
        from .pipeline import render_story
        use_ai = {"auto": None, "claude": True, "regole": False}[args.regista]
        out = args.output or Path("film") / _slug(args.storia.stem)
        result = render_story(args.storia.read_text(encoding="utf-8"), out, scene_seconds=args.durata, use_ai=use_ai,
                              quality=args.qualita, aspect=args.formato, fps=args.fps, storyboard_only=args.storyboard,
                              music=not args.senza_musica, seed=args.seed, gpu=args.gpu)
        for k, v in result.items():
            print(f"[ok] {k}: {v}")
        return 0

    if args.sceneggiatura:
        film = load_film(args.sceneggiatura)
        who = "file"
    elif args.descrizione:
        use_ai = {"auto": None, "claude": True, "regole": False}[args.regista]
        film, who = make_film(args.descrizione, args.durata, use_ai=use_ai, seed=args.seed)
    else:
        p.error("serve una descrizione oppure --sceneggiatura")
        return 2

    out = args.output or Path("film") / _slug(film.title)
    print(f"[regia:{who}] \"{film.title}\" - {film.world.environment}, {film.world.time_of_day}, {film.world.weather}, "
          f"mood {film.mood}, soggetto {film.subject.kind}, {len(film.shots)} inquadrature, {film.duration:.1f}s")
    for i, s in enumerate(film.shots, 1):
        c = s.camera
        print(f"   {i}. {s.duration_s:4.1f}s  {c.movement:<11} {c.lens_mm:>4.0f}mm  {s.description}")

    if args.solo_sceneggiatura:
        out.mkdir(parents=True, exist_ok=True)
        path = out / "sceneggiatura.json"
        path.write_text(film.model_dump_json(indent=2), encoding="utf-8")
        print(f"[ok] {path}")
        return 0

    result = render(film, out, quality=args.qualita, aspect=args.formato, fps=args.fps,
                    storyboard_only=args.storyboard, music=not args.senza_musica, seed=args.seed, gpu=args.gpu)
    for k, v in result.items():
        if v:
            print(f"[ok] {k}: {v}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
