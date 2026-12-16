"""Strumenti di disegno 2D (Skia): colori pastello, forme morbide, sfumature, testi eleganti."""

from __future__ import annotations

import math
from functools import lru_cache
from pathlib import Path

import numpy as np
import skia

FONT_DIR = Path(__file__).parent / "fonts"


# ---------------------------------------------------------------- tempo e curve

def clamp(x: float, a: float = 0.0, b: float = 1.0) -> float:
    return a if x < a else b if x > b else x


def smooth(x: float) -> float:
    x = clamp(x)
    return x * x * (3 - 2 * x)


def ramp(t: float, t0: float, t1: float) -> float:
    """0 prima di t0, 1 dopo t1, transizione morbida in mezzo."""
    if t1 <= t0:
        return 1.0 if t >= t0 else 0.0
    return smooth((t - t0) / (t1 - t0))


def window(t: float, t0: float, t1: float, fade: float = 0.6) -> float:
    """1 tra t0 e t1, con dissolvenza in entrata e in uscita."""
    return ramp(t, t0, t0 + fade) * (1 - ramp(t, t1 - fade, t1))


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


# ---------------------------------------------------------------- colori

def hexc(h: str) -> tuple[float, float, float]:
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def mix(a, b, t: float):
    a = hexc(a) if isinstance(a, str) else a
    b = hexc(b) if isinstance(b, str) else b
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def color(c, a: float = 1.0) -> int:
    c = hexc(c) if isinstance(c, str) else c
    return skia.Color4f(c[0], c[1], c[2], clamp(a)).toColor()


# ---------------------------------------------------------------- pennelli

def fill(c, a: float = 1.0, blur: float = 0.0) -> skia.Paint:
    p = skia.Paint(AntiAlias=True, Color=color(c, a))
    if blur > 0:
        p.setMaskFilter(skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, blur))
    return p


def stroke(c, width: float, a: float = 1.0, blur: float = 0.0) -> skia.Paint:
    p = fill(c, a, blur)
    p.setStyle(skia.Paint.kStroke_Style)
    p.setStrokeWidth(width)
    p.setStrokeCap(skia.Paint.kRound_Cap)
    p.setStrokeJoin(skia.Paint.kRound_Join)
    return p


def linear(p0, p1, colors, pos=None, alpha: float = 1.0) -> skia.Paint:
    p = skia.Paint(AntiAlias=True)
    p.setShader(skia.GradientShader.MakeLinear(
        points=[skia.Point(*p0), skia.Point(*p1)],
        colors=[color(c, alpha) for c in colors],
        positions=pos))
    return p


def radial(center, r, colors, alphas=None, pos=None) -> skia.Paint:
    alphas = alphas or [1.0] * len(colors)
    p = skia.Paint(AntiAlias=True)
    p.setShader(skia.GradientShader.MakeRadial(
        center=skia.Point(*center), radius=max(r, 1e-3),
        colors=[color(c, a) for c, a in zip(colors, alphas)],
        positions=pos))
    return p


# ---------------------------------------------------------------- forme

def smooth_path(points, closed: bool = True) -> skia.Path:
    """Curva morbida (Catmull-Rom) che passa per tutti i punti."""
    pts = [tuple(p) for p in points]
    n = len(pts)
    path = skia.Path()
    if n < 2:
        return path
    path.moveTo(*pts[0])
    last = n if closed else n - 1
    for i in range(last):
        p0 = pts[(i - 1) % n] if (closed or i > 0) else pts[0]
        p1 = pts[i]
        p2 = pts[(i + 1) % n]
        p3 = pts[(i + 2) % n] if (closed or i + 2 < n) else p2
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)
        c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        path.cubicTo(*c1, *c2, *p2)
    if closed:
        path.close()
    return path


def ellipse(cx, cy, rx, ry) -> skia.Rect:
    return skia.Rect.MakeLTRB(cx - rx, cy - ry, cx + rx, cy + ry)


# ---------------------------------------------------------------- testi

@lru_cache(maxsize=None)
def typeface(name: str) -> skia.Typeface:
    path = FONT_DIR / name
    tf = skia.Typeface.MakeFromFile(str(path))
    if tf is None:
        raise FileNotFoundError(f"font non trovato: {path}")
    return tf


TITLE_FONT = "CormorantGaramond-SemiBold.ttf"
ITALIC_FONT = "CormorantGaramond-MediumItalic.ttf"


def draw_text(canvas: skia.Canvas, text: str, cx: float, cy: float, size: float,
              alpha: float, font: str = TITLE_FONT, ink="#FFF8F0", shadow="#4B3B5C",
              tracking: float = 0.0, line_gap: float = 1.18, max_width: float = 900) -> None:
    """Testo centrato, su piu' righe se serve, con ombra morbida (leggibile su mobile)."""
    if alpha <= 0.002 or not text:
        return
    f = skia.Font(typeface(font), size)
    f.setSubpixel(True)
    f.setEdging(skia.Font.Edging.kSubpixelAntiAlias)

    def width(s: str) -> float:
        return f.measureText(s) + tracking * max(len(s) - 1, 0)

    lines: list[str] = []
    for para in text.split("\n"):
        cur = ""
        for word in para.split():
            trial = f"{cur} {word}".strip()
            if cur and width(trial) > max_width:
                lines.append(cur)
                cur = word
            else:
                cur = trial
        lines.append(cur)

    step = size * line_gap
    y0 = cy - step * (len(lines) - 1) / 2 + size * 0.32
    glow = fill(shadow, 0.55 * alpha, blur=size * 0.22)
    ink_p = fill(ink, alpha)
    for i, line in enumerate(lines):
        x = cx - width(line) / 2
        y = y0 + i * step
        if tracking == 0:
            canvas.drawString(line, x, y + size * 0.04, f, glow)
            canvas.drawString(line, x, y, f, ink_p)
        else:
            for ch in line:
                canvas.drawString(ch, x, y + size * 0.04, f, glow)
                canvas.drawString(ch, x, y, f, ink_p)
                x += f.measureText(ch) + tracking


# ---------------------------------------------------------------- texture

def grain_image(w: int, h: int, seed: int = 7) -> skia.Image:
    """Grana di carta: rumore chiaro/scuro molto leggero."""
    rng = np.random.default_rng(seed)
    n = rng.normal(0.0, 1.0, (h, w)).astype(np.float32)
    # un filo di correlazione per una grana "morbida"
    n = (n + np.roll(n, 1, 0) + np.roll(n, 1, 1)) / 3
    a = np.clip(np.abs(n) * 26, 0, 255).astype(np.uint8)
    v = np.where(n > 0, 255, 40).astype(np.uint8)
    rgba = np.dstack([v, v, v, a])
    # alpha premoltiplicato
    pm = rgba.astype(np.uint16)
    for c in range(3):
        pm[..., c] = pm[..., c] * pm[..., 3] // 255
    return skia.Image.fromarray(pm.astype(np.uint8), colorType=skia.kRGBA_8888_ColorType,
                                alphaType=skia.kPremul_AlphaType)


def wobble(seed: float, t: float, freq: float = 0.5) -> float:
    """Oscillazione organica in [-1, 1] (somma di seni a frequenze non multiple)."""
    return (math.sin(t * freq * 2.1 + seed * 1.7) * 0.6
            + math.sin(t * freq * 3.7 + seed * 4.3) * 0.3
            + math.sin(t * freq * 6.1 + seed * 2.9) * 0.1)
