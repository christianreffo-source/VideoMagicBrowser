"""Montaggio finale con ffmpeg: titolo, color grading, grana pellicola, vignettatura, dissolvenze e audio."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

from .schema import Film

GRADE = {  # (colorbalance ombre/luci, saturazione)
    "serene": ("rs=0.0:bs=0.02:rh=0.02:bh=-0.01", 1.04),
    "melancholic": ("rs=-0.02:bs=0.05:rh=-0.01:bh=0.02", 0.82),
    "tense": ("rs=0.0:gs=0.03:bs=0.04:rh=0.03:bh=-0.03", 0.9),
    "epic": ("rs=-0.02:bs=0.05:rh=0.05:bh=-0.04", 1.08),
    "mysterious": ("rs=0.0:gs=0.02:bs=0.06:rh=0.0:bh=0.02", 0.88),
    "hopeful": ("rs=0.01:bs=-0.01:rh=0.04:bh=-0.03", 1.1),
}


def _font() -> str | None:
    for name in ("DejaVu Serif", "Liberation Serif", "FreeSerif", "Inter"):
        try:
            out = subprocess.run(["fc-match", "-f", "%{file}", name], capture_output=True, text=True, check=True).stdout
            if out and Path(out).exists():
                return out
        except (OSError, subprocess.CalledProcessError):
            break
    return None


def _esc(text: str) -> str:
    return text.replace("\\", "\\\\").replace(":", "\\:").replace("'", "’").replace("%", "\\%")


def assemble(film: Film, frames_dir: Path, audio_path: Path | None, out_path: Path, fps: int,
             total_frames: int, width: int, height: int, title_card: bool = True) -> Path:
    if shutil.which("ffmpeg") is None:
        raise RuntimeError("ffmpeg non trovato: installalo per montare il film (i fotogrammi sono in " + str(frames_dir) + ").")
    duration = total_frames / fps
    shadows_highlights, sat = GRADE.get(film.mood, GRADE["serene"])
    title_len = 3.5 if title_card else 0.0
    font = _font()

    vf = [
        f"colorbalance={shadows_highlights}",
        f"eq=saturation={sat}:contrast=1.03",
        "vignette=angle=PI/5:mode=forward",
        "noise=alls=5:allf=t",  # grana pellicola
        "fade=t=in:st=0:d=1.2",
        f"fade=t=out:st={max(0.0, duration - 1.5):.3f}:d=1.5",
        "format=yuv420p",
    ]
    chain = "[0:v]" + ",".join(vf) + "[film]"
    if title_card and font:
        size = max(18, height // 11)
        sub = max(12, height // 30)
        title = _esc(film.title)
        logline = _esc(film.logline[:110] + ("…" if len(film.logline) > 110 else ""))
        card = (
            f"color=c=black:s={width}x{height}:r={fps}:d={title_len},"
            f"drawtext=fontfile='{font}':text='{title}':fontcolor=white:fontsize={size}:x=(w-text_w)/2:y=(h-text_h)/2-{sub}:"
            f"alpha='if(lt(t,0.6),t/0.6,if(gt(t,{title_len - 0.8}),({title_len}-t)/0.8,1))',"
            f"drawtext=fontfile='{font}':text='{logline}':fontcolor=0xBBBBBB:fontsize={sub}:x=(w-text_w)/2:y=(h/2)+{size}:"
            f"alpha='if(lt(t,1.0),0,if(lt(t,1.6),(t-1.0)/0.6,if(gt(t,{title_len - 0.8}),({title_len}-t)/0.8,1)))',"
            "format=yuv420p[card]"
        )
        chain += ";" + card + ";[card][film]concat=n=2:v=1:a=0[v]"
    else:
        title_len = 0.0
        chain = chain.replace("[film]", "[v]")

    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
           "-framerate", str(fps), "-start_number", "1", "-i", str(frames_dir / "%04d.png")]
    if audio_path is not None and audio_path.exists():
        cmd += ["-i", str(audio_path)]
        delay_ms = int(title_len * 1000)
        chain += f";[1:a]adelay={delay_ms}|{delay_ms},apad,atrim=0:{duration + title_len:.3f}[a]"
    cmd += ["-filter_complex", chain, "-map", "[v]"]
    if audio_path is not None and audio_path.exists():
        cmd += ["-map", "[a]", "-c:a", "aac", "-b:a", "192k"]
    cmd += ["-c:v", "libx264", "-preset", "slow", "-crf", "17", "-movflags", "+faststart", str(out_path)]
    subprocess.run(cmd, check=True)
    return out_path


def contact_sheet(stills: list[Path], out_path: Path, columns: int = 3) -> Path | None:
    """Storyboard: mette in griglia le immagini chiave di ogni inquadratura."""
    if not stills or shutil.which("ffmpeg") is None:
        return None
    n = len(stills)
    inputs = []
    for p in stills:
        inputs += ["-i", str(p)]
    cells = []
    for i in range(n):
        c, r = i % columns, i // columns
        x = "+".join(["w0"] * c) or "0"
        y = "+".join(["h0"] * r) or "0"
        cells.append(f"{x}_{y}")
    if n == 1:
        shutil.copy(stills[0], out_path)
        return out_path
    fc = "".join(f"[{i}:v]" for i in range(n)) + f"xstack=inputs={n}:layout={'|'.join(cells)}:fill=black[out]"
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *inputs, "-filter_complex", fc, "-map", "[out]", str(out_path)], check=True)
    return out_path


def _duration(path: Path) -> float:
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True, check=True).stdout
    return float(out.strip())


def concat_crossfade(clips: list[Path], out_path: Path, fade: float = 1.0) -> Path:
    """Unisce le scene con dissolvenze incrociate di video e audio."""
    if len(clips) == 1:
        shutil.copy(clips[0], out_path)
        return out_path
    inputs = []
    for c in clips:
        inputs += ["-i", str(c)]
    vf, af = [], []
    offset = 0.0
    prev_v, prev_a = "[0:v]", "[0:a]"
    for i in range(1, len(clips)):
        offset += _duration(clips[i - 1]) - fade
        v, a = f"[v{i}]", f"[a{i}]"
        vf.append(f"{prev_v}[{i}:v]xfade=transition=fade:duration={fade}:offset={offset:.3f}{v}")
        af.append(f"{prev_a}[{i}:a]acrossfade=d={fade}{a}")
        prev_v, prev_a = v, a
    chain = ";".join(vf + af)
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *inputs, "-filter_complex", chain,
                    "-map", prev_v, "-map", prev_a, "-c:v", "libx264", "-preset", "slow", "-crf", "17",
                    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out_path)], check=True)
    return out_path
