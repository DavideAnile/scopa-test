import { describe, expect, it } from 'vitest';

import { flakeAt, snowflakes } from './snow';

const W = 393;
const H = 700;

describe('nevicata', () => {
  const flakes = snowflakes();

  it('30 fiocchi, già sparsi su tutta l’altezza dal primo istante', () => {
    expect(flakes).toHaveLength(30);
    const ys = flakes.map((f) => flakeAt(f, 0, W, H).y);
    for (let q = 0; q < 4; q++) {
      const inQuarter = ys.filter((y) => y >= (q * H) / 4 && y < ((q + 1) * H) / 4);
      expect(inQuarter.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('scendono lentamente, senza mai uscire dai lati né diventare troppo opachi', () => {
    for (const f of flakes) {
      for (let t = 0; t < 60_000; t += 250) {
        const p = flakeAt(f, t, W, H);
        expect(p.x).toBeGreaterThanOrEqual(-f.sway);
        expect(p.x).toBeLessThanOrEqual(W + f.sway);
        expect(p.opacity).toBeGreaterThanOrEqual(0);
        expect(p.opacity).toBeLessThanOrEqual(0.75);
      }
      // In un secondo scende di poco (lontano più piano, vicino un po' più svelto).
      const a = flakeAt(f, f.fall - f.offset + 2000, W, H);
      const b = flakeAt(f, f.fall - f.offset + 3000, W, H);
      expect(b.y - a.y).toBeGreaterThan(20);
      expect(b.y - a.y).toBeLessThan(110);
    }
  });

  it('quando esce in basso rinasce in alto, sfumando, in un punto diverso', () => {
    let moved = 0;
    for (const f of flakes) {
      const end = f.fall - f.offset; // inizio del giro successivo
      const last = flakeAt(f, end - 1, W, H);
      const first = flakeAt(f, end + 1, W, H);
      expect(last.y).toBeGreaterThan(H);
      expect(first.y).toBeLessThan(0);
      expect(last.opacity).toBeLessThan(0.01);
      expect(first.opacity).toBeLessThan(0.01);
      if (Math.abs(flakeAt(f, end + f.fall / 2, W, H).x - flakeAt(f, end - f.fall / 2, W, H).x) > 40) moved++;
    }
    expect(moved).toBeGreaterThan(20);
  });
});
