"""Pipeline completa: descrizione -> sceneggiatura -> scena 3D -> rendering -> audio -> montaggio."""

from __future__ import annotations

import json
import time
from pathlib import Path

from .schema import Film


def _fmt(seconds: float) -> str:
    m, s = divmod(int(seconds), 60)
    h, m = divmod(m, 60)
    return f"{h}h{m:02d}m" if h else f"{m}m{s:02d}s"


def render(film: Film, out_dir: Path, quality: str = "bozza", aspect: str = "2.39", fps: int = 24,
           storyboard_only: bool = False, music: bool = True, seed: int = 1) -> dict:
    import bpy  # Blender come modulo Python

    from . import audio, editor
    from .engine.scene import build_scene

    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "sceneggiatura.json").write_text(film.model_dump_json(indent=2), encoding="utf-8")

    t0 = time.time()
    info = build_scene(film, quality=quality, aspect=aspect, fps=fps, seed=seed)
    scene = bpy.context.scene
    print(f"[scena] costruita in {time.time() - t0:.1f}s - {len(film.shots)} inquadrature, {info.total_frames} fotogrammi, "
          f"{scene.render.resolution_x}x{scene.render.resolution_y}, {scene.cycles.samples} campioni")
    bpy.ops.wm.save_as_mainfile(filepath=str((out_dir / "scena.blend").resolve()))

    cams = [bpy.data.objects[f"Shot{i:02d}"] for i in range(len(film.shots))]
    result: dict = {"scene": str(out_dir / "scena.blend")}

    # storyboard: un fotogramma chiave per inquadratura
    sb_dir = out_dir / "storyboard"
    sb_dir.mkdir(exist_ok=True)
    stills = []
    for i, (f0, f1) in enumerate(info.shot_ranges):
        path = sb_dir / f"piano_{i + 1:02d}.png"
        if not path.exists():
            scene.camera = cams[i]
            scene.frame_set((f0 + f1) // 2)
            scene.render.filepath = str(path)
            t = time.time()
            bpy.ops.render.render(write_still=True)
            print(f"[storyboard] piano {i + 1}/{len(cams)} in {time.time() - t:.1f}s - {film.shots[i].description}")
        stills.append(path)
    sheet = editor.contact_sheet(stills, out_dir / "storyboard.png")
    result["storyboard"] = str(sheet) if sheet else None
    if storyboard_only:
        return result

    frames_dir = out_dir / "fotogrammi"
    frames_dir.mkdir(exist_ok=True)
    total = info.total_frames
    done_t = []
    for i, (f0, f1) in enumerate(info.shot_ranges):
        scene.camera = cams[i]
        for f in range(f0, f1 + 1):
            path = frames_dir / f"{f:04d}.png"
            if path.exists() and path.stat().st_size > 0:
                continue
            t = time.time()
            scene.frame_set(f)
            scene.render.filepath = str(path)
            bpy.ops.render.render(write_still=True)
            done_t.append(time.time() - t)
            avg = sum(done_t[-20:]) / len(done_t[-20:])
            remaining = sum(1 for k in range(f + 1, total + 1) if not (frames_dir / f"{k:04d}.png").exists())
            print(f"[render] fotogramma {f}/{total} (piano {i + 1}) {done_t[-1]:.1f}s - restano ~{_fmt(avg * remaining)}", flush=True)

    seconds = total / fps
    wav = out_dir / "colonna_sonora.wav"
    audio.write_soundtrack(film, seconds, str(wav), seed=seed, with_music=music)
    movie = editor.assemble(film, frames_dir, wav, out_dir / "cortometraggio.mp4", fps, total,
                            scene.render.resolution_x, scene.render.resolution_y)
    result["video"] = str(movie)
    print(f"[fine] {movie} pronto in {_fmt(time.time() - t0)}")
    return result


def load_film(path: Path) -> Film:
    return Film.model_validate(json.loads(path.read_text(encoding="utf-8")))
