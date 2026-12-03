#!/usr/bin/env python3
"""Disegna il cuore 3D che vola tra gli avatar (assets/love/heart-3d.webp).

Superficie del cuore di Taubin, (x² + 9/4 y² + z² − 1)³ − x² z³ − 9/80 y² z³ = 0, disegnata con
il ray marching: un fotogramma per ogni posizione di un giro completo attorno all'asse verticale,
con luce principale, riflesso e luce di contorno. I fotogrammi diventano un WebP animato in loop.

Uso:  python3 scripts/render-heart.py [cartella-anteprima]
Serve Python 3 con numpy e Pillow.
"""

import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 320  # lato del fotogramma finale, in pixel
SUPER = 2  # sovracampionamento per bordi morbidi
FRAMES = 30
FRAME_MS = 40  # 30 × 40 ms = un giro in 1,2 s
TILT = math.radians(12)  # leggermente inclinato in avanti: si vedono i lobi dall'alto
OUT = Path(__file__).resolve().parent.parent / 'assets' / 'love' / 'heart-3d.webp'

BASE = np.array([0.88, 0.05, 0.17])  # rosso del cuore
SHADOW = np.array([0.35, 0.0, 0.08])
RIM = np.array([1.0, 0.55, 0.7])  # luce di contorno rosa
LIGHT = np.array([-0.55, -0.75, 0.65])  # dall'alto a sinistra, davanti
LIGHT = LIGHT / np.linalg.norm(LIGHT)
VIEW = np.array([0.0, -1.0, 0.0])  # la camera guarda verso +y
HALF = (LIGHT + VIEW) / np.linalg.norm(LIGHT + VIEW)


def field(x, y, z):
    a = x * x + 2.25 * y * y + z * z - 1
    return a * a * a - x * x * z**3 - 0.1125 * y * y * z**3


def gradient(x, y, z):
    a = x * x + 2.25 * y * y + z * z - 1
    a2 = 3 * a * a
    gx = a2 * 2 * x - 2 * x * z**3
    gy = a2 * 4.5 * y - 0.225 * y * z**3
    gz = a2 * 2 * z - 3 * x * x * z * z - 0.3375 * y * y * z * z
    return gx, gy, gz


def to_object(px, py, pz, spin):
    """Dal mondo all'oggetto: toglie l'inclinazione (asse x) e poi la rotazione (asse verticale)."""
    ct, st = math.cos(TILT), math.sin(TILT)
    y1 = ct * py + st * pz
    z1 = -st * py + ct * pz
    c, s = math.cos(-spin), math.sin(-spin)
    return c * px - s * y1, s * px + c * y1, z1


def to_world(nx, ny, nz, spin):
    c, s = math.cos(spin), math.sin(spin)
    x1 = c * nx - s * ny
    y1 = s * nx + c * ny
    ct, st = math.cos(TILT), math.sin(TILT)
    return x1, ct * y1 - st * nz, st * y1 + ct * nz


def render(spin):
    n = SIZE * SUPER
    # Il cuore sta in [-1.2, 1.2] in orizzontale e in [-1.05, 1.35] in verticale.
    u = np.linspace(-1.3, 1.3, n)
    v = np.linspace(1.4, -1.2, n)
    px, pz = np.meshgrid(u, v)
    steps = np.linspace(-1.6, 1.6, 220)
    hit_t = np.full(px.shape, np.nan)
    for t in steps:
        ox, oy, oz = to_object(px, t, pz, spin)
        inside = (field(ox, oy, oz) < 0) & np.isnan(hit_t)
        hit_t[inside] = t
    mask = ~np.isnan(hit_t)
    # Rifinitura del punto di contatto per bisezione, tra il passo precedente e quello dentro.
    step = steps[1] - steps[0]
    lo = np.where(mask, hit_t - step, 0)
    hi = np.where(mask, hit_t, 0)
    for _ in range(8):
        mid = (lo + hi) / 2
        ox, oy, oz = to_object(px, mid, pz, spin)
        inside = field(ox, oy, oz) < 0
        hi = np.where(inside, mid, hi)
        lo = np.where(inside, lo, mid)
    ox, oy, oz = to_object(px, hi, pz, spin)
    gx, gy, gz = gradient(ox, oy, oz)
    nx, ny, nz = to_world(gx, gy, gz, spin)
    length = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12
    nx, ny, nz = nx / length, ny / length, nz / length
    # Dove il gradiente esatto quasi si annulla (davanti al centro del cuore) la direzione si ricava
    # dalla profondità dei punti vicini: la superficie è y = d(u, v), normale ∝ (∂d/∂u, −1, ∂d/∂v).
    d_row, d_col = np.gradient(np.where(mask, hi, 0))
    du = d_col / (u[1] - u[0])
    dv = d_row / (v[1] - v[0])
    flat = np.sqrt(du * du + 1 + dv * dv)
    weak = mask & (length < 1e-3)
    nx = np.where(weak, du / flat, nx)
    ny = np.where(weak, -1 / flat, ny)
    nz = np.where(weak, dv / flat, nz)

    diffuse = np.clip(nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2], 0, 1)
    spec = np.clip(nx * HALF[0] + ny * HALF[1] + nz * HALF[2], 0, 1) ** 60
    facing = np.clip(-(ny), 0, 1)  # 1 = verso la camera
    rim = (1 - facing) ** 3
    shade = 0.25 + 0.75 * diffuse
    color = (
        SHADOW[None, None, :] * (1 - shade[..., None])
        + BASE[None, None, :] * shade[..., None]
        + RIM[None, None, :] * (0.55 * rim)[..., None]
        + np.array([1.0, 1.0, 1.0])[None, None, :] * (0.9 * spec)[..., None]
    )
    color = np.clip(color, 0, 1)
    rgba = np.zeros((n, n, 4))
    rgba[..., :3] = np.where(mask[..., None], color, 0)
    rgba[..., 3] = mask.astype(float)
    # Sovracampionamento: media dei blocchi SUPER×SUPER (colore premoltiplicato per l'alfa).
    rgba[..., :3] *= rgba[..., 3:4]
    small = rgba.reshape(SIZE, SUPER, SIZE, SUPER, 4).mean(axis=(1, 3))
    alpha = small[..., 3:4]
    small[..., :3] = np.where(alpha > 0, small[..., :3] / np.maximum(alpha, 1e-6), 0)
    return Image.fromarray((small * 255).round().astype(np.uint8), 'RGBA')


def main():
    frames = [render(2 * math.pi * i / FRAMES) for i in range(FRAMES)]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    frames[0].save(
        OUT,
        save_all=True,
        append_images=frames[1:],
        duration=FRAME_MS,
        loop=0,
        quality=82,
        method=6,
    )
    print(f'{OUT.name}: {FRAMES} fotogrammi, {OUT.stat().st_size // 1024} KB')
    if len(sys.argv) > 1:
        # Anteprima: 10 fotogrammi affiancati su sfondo verde come il tavolo.
        preview = Image.new('RGBA', (SIZE * 10, SIZE), (22, 74, 45, 255))
        for k in range(10):
            frame = frames[k * FRAMES // 10]
            preview.alpha_composite(frame, (k * SIZE, 0))
        dest = Path(sys.argv[1]) / 'heart-preview.png'
        preview.convert('RGB').save(dest)
        print(f'anteprima: {dest}')


if __name__ == '__main__':
    main()
