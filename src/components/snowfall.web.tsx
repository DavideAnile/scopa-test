// Nevicata del tema di Natale, versione per il web: tutti i fiocchi su una sola tela <canvas>,
// ridisegnata a ogni fotogramma. Aggiornare 30 elementi della pagina a ogni fotogramma rallentava le
// animazioni delle carte; una tela costa quasi niente. Il movimento è lo stesso dell'app (game/snow.ts).

import { useEffect, useRef } from 'react';

import { flakeAt, snowflakes } from '@/game/snow';

/** Disegna un fiocco a sei bracci (con due rametti per braccio) su una tela piccola, una volta sola. */
function flakeSprite(size: number, scale: number): HTMLCanvasElement {
  const pad = 4;
  const side = Math.ceil((size + pad * 2) * scale);
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.translate(size / 2 + pad, size / 2 + pad);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(1, size * 0.09);
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255, 255, 255, 0.6)';
  ctx.shadowBlur = 3 * scale;
  const r = size / 2;
  for (let k = 0; k < 6; k++) {
    ctx.save();
    ctx.rotate((k * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -r);
    // rametti
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(-r * 0.28, -r * 0.8);
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(r * 0.28, -r * 0.8);
    ctx.stroke();
    ctx.restore();
  }
  return canvas;
}

/** Neve che cade senza fine dietro le carte. */
export function Snowfall({ width, height }: { width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.scale(scale, scale);

    const flakes = snowflakes();
    const sprites = flakes.map((f) => flakeSprite(f.size, scale));
    const start = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      ctx.clearRect(0, 0, width, height);
      flakes.forEach((f, i) => {
        const p = flakeAt(f, now - start, width, height);
        if (p.opacity <= 0) return;
        const sprite = sprites[i];
        const w = sprite.width / scale;
        ctx.globalAlpha = p.opacity;
        ctx.save();
        ctx.translate(p.x, p.y);
        if (p.rot) ctx.rotate((p.rot * Math.PI) / 180);
        ctx.drawImage(sprite, -w / 2, -w / 2, w, w);
        ctx.restore();
      });
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [width, height]);

  return <canvas ref={ref} aria-hidden style={{ position: 'absolute', left: 0, top: 0, width, height, pointerEvents: 'none' }} />;
}
