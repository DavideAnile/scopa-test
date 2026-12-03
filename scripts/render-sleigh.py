#!/usr/bin/env python3
"""Disegna la slitta di Babbo Natale vista di lato, con il davanti a destra (assets/xmas/sleigh.png).

Corpo rosso sfumato con contorno scuro, bordo e ricciolo dorati, pattini dorati arricciati davanti.
Babbo Natale e le renne non sono qui: nell'app sono emoji, messe dentro e davanti alla slitta.

Uso:  python3 scripts/render-sleigh.py [cartella-anteprima]
Serve Python 3 con numpy e Pillow.
"""

import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, H = 300, 180  # spazio di disegno; l'immagine finale è grande il doppio (per gli schermi retina)
OUT_SCALE = 2
SUPER = 4  # sovracampionamento per bordi morbidi
S = OUT_SCALE * SUPER
OUT = Path(__file__).resolve().parent.parent / 'assets' / 'xmas' / 'sleigh.png'

RED_TOP = np.array([232, 40, 58])
RED_BOTTOM = np.array([130, 12, 28])
OUTLINE = (70, 6, 16, 255)
GOLD = (236, 186, 52, 255)
GOLD_DARK = (150, 100, 16, 255)
GOLD_LIGHT = (255, 236, 150, 255)


def catmull_rom(points, closed=False, samples=24):
    """Curva morbida che passa per tutti i punti."""
    pts = list(points)
    if closed:
        pts = [pts[-1], *pts, pts[0], pts[1]]
    else:
        pts = [pts[0], *pts, pts[-1]]
    out = []
    for i in range(1, len(pts) - 2):
        p0, p1, p2, p3 = (np.array(p, dtype=float) for p in pts[i - 1 : i + 3])
        for k in range(samples):
            t = k / samples
            t2, t3 = t * t, t * t * t
            out.append(
                0.5
                * (
                    2 * p1
                    + (-p0 + p2) * t
                    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                    + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
                )
            )
    if not closed:
        out.append(np.array(pts[-2], dtype=float))
    return [(float(x) * S, float(y) * S) for x, y in out]


def spiral(cx, cy, r0, r1, turns, start, clockwise=True, samples=80):
    """Ricciolo: spirale dal raggio r0 al raggio r1."""
    sign = 1 if clockwise else -1
    pts = []
    for k in range(samples + 1):
        t = k / samples
        a = start + sign * t * turns * 2 * math.pi
        r = r0 + (r1 - r0) * t
        pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def stroke(draw, pts, width, color):
    """Linea spessa con estremi e giunture tonde."""
    w = width * S
    draw.line(pts, fill=color, width=round(w), joint='curve')
    for x, y in (pts[0], pts[-1]):
        draw.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill=color)


def gold_stroke(draw, pts, width):
    stroke(draw, pts, width + 2.2, GOLD_DARK)
    stroke(draw, pts, width, GOLD)
    # filo di luce sopra
    stroke(draw, [(x, y - width * S * 0.22) for x, y in pts], width * 0.3, GOLD_LIGHT)


def main():
    size = (W * S, H * S)
    img = Image.new('RGBA', size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Pattini: dritti sotto, poi salgono davanti e finiscono in un ricciolo.
    runner = catmull_rom([(18, 160), (60, 163), (150, 163), (225, 160), (262, 148), (284, 122), (282, 98)])
    curl = spiral(270, 104, 12, 3, 1.1, 0.0, clockwise=False)
    runner += [(x * S, y * S) for x, y in curl]
    # Supporti tra pattini e corpo.
    for x in (62, 120, 178):
        gold_stroke(draw, [(x * S, 162 * S), ((x + 4) * S, 132 * S)], 5)
    gold_stroke(draw, runner, 6)

    # Corpo: schienale alto dietro (a sinistra), sedile, punta alta e arricciata davanti.
    body_pts = [
        (34, 136), (30, 96), (26, 52), (34, 30), (52, 26), (60, 40), (66, 70), (90, 84),
        (150, 86), (196, 80), (226, 58), (240, 36), (258, 30), (268, 42), (262, 60),
        (250, 96), (236, 128), (216, 140), (120, 142), (52, 141),
    ]
    body = catmull_rom(body_pts, closed=True)
    mask = Image.new('L', size, 0)
    ImageDraw.Draw(mask).polygon(body, fill=255)
    # Sfumatura verticale dal rosso acceso al rosso scuro, più una luce morbida in alto a sinistra.
    ys = np.linspace(0, 1, size[1])[:, None]
    xs = np.linspace(0, 1, size[0])[None, :]
    grad = (RED_TOP[None, None, :] * (1 - ys[..., None]) + RED_BOTTOM[None, None, :] * ys[..., None])
    glow = np.exp(-(((xs - 0.3) / 0.25) ** 2 + ((ys - 0.35) / 0.25) ** 2))[..., None]
    color = np.clip(grad + glow * 40, 0, 255)
    fill = np.zeros((size[1], size[0], 4), dtype=np.uint8)
    fill[..., :3] = np.broadcast_to(color, (size[1], size[0], 3)).astype(np.uint8)
    fill[..., 3] = np.asarray(mask)
    img.alpha_composite(Image.fromarray(fill, 'RGBA'))
    draw = ImageDraw.Draw(img)
    stroke(draw, body + [body[0]], 2.4, OUTLINE)

    # Bordo dorato lungo il profilo superiore, dalla punta allo schienale.
    top_edge = catmull_rom([(262, 60), (268, 42), (258, 30), (240, 36), (226, 58), (196, 80), (150, 86), (90, 84), (66, 70), (60, 40), (52, 26), (34, 30), (26, 52)])
    gold_stroke(draw, top_edge, 4)
    # Riccioli dorati: in punta e sulla fiancata.
    gold_stroke(draw, [(x * S, y * S) for x, y in spiral(252, 44, 11, 2, 1.0, math.pi * 0.2)], 3.2)
    gold_stroke(draw, [(x * S, y * S) for x, y in spiral(150, 114, 16, 3, 1.4, math.pi, clockwise=False)], 3)
    gold_stroke(draw, catmull_rom([(70, 128), (100, 120), (128, 118)]), 2.4)
    gold_stroke(draw, catmull_rom([(172, 118), (200, 116), (226, 106)]), 2.4)
    # Fascia dorata in basso.
    gold_stroke(draw, catmull_rom([(42, 134), (120, 138), (214, 136)]), 3)

    # Ombra morbida sotto la slitta, per staccarla dal tavolo.
    shadow = Image.new('RGBA', size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).ellipse((40 * S, 160 * S, 250 * S, 176 * S), fill=(0, 0, 0, 70))
    shadow = shadow.filter(ImageFilter.GaussianBlur(6 * S))
    final = Image.alpha_composite(shadow, img)

    final = final.resize((W * OUT_SCALE, H * OUT_SCALE), Image.LANCZOS)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    final.save(OUT, optimize=True)
    print(f'{OUT.name}: {final.size[0]}×{final.size[1]}, {OUT.stat().st_size // 1024} KB')
    if len(sys.argv) > 1:
        bg = Image.new('RGBA', final.size, (130, 20, 34, 255))
        bg.alpha_composite(final)
        dest = Path(sys.argv[1]) / 'sleigh-preview.png'
        bg.convert('RGB').save(dest)
        print(f'anteprima: {dest}')


if __name__ == '__main__':
    main()
