#!/usr/bin/env python3
"""Panno rosso di Natale (assets/table/felt-xmas.png) con la stessa grana del panno verde.

Uso:  python3 scripts/xmas-felt.py
Serve Python 3 con numpy e Pillow.
"""

from pathlib import Path

import numpy as np
from PIL import Image

ASSETS = Path(__file__).resolve().parent.parent / 'assets' / 'table'
RED = np.array([150, 24, 38], dtype=float)  # rosso Natale, al centro della grana


def main():
    green = np.asarray(Image.open(ASSETS / 'felt.png').convert('RGB'), dtype=float)
    # Luminosità di ogni pixel rispetto alla media: è la grana del panno.
    lum = green @ np.array([0.299, 0.587, 0.114])
    grain = lum / lum.mean()
    red = np.clip(RED[None, None, :] * grain[..., None], 0, 255).round().astype(np.uint8)
    out = ASSETS / 'felt-xmas.png'
    Image.fromarray(red, 'RGB').save(out, optimize=True)
    print(f'{out.name}: {out.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
