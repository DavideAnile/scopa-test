// Nevicata del tema di Natale: dove si trova ogni fiocco in un dato istante. La usano sia la versione
// per l'app (Reanimated, sul thread grafico) sia quella per il web (una sola tela <canvas>).

/** Tre profondità, dalla più lontana (piccola, lenta, chiara) alla più vicina. */
const SNOW_LAYERS = [
  { count: 12, size: [6, 9], fall: [16000, 20000], opacity: 0.35, sway: 6, spin: false },
  { count: 11, size: [10, 13], fall: [12000, 15000], opacity: 0.55, sway: 12, spin: false },
  { count: 7, size: [14, 18], fall: [9000, 11000], opacity: 0.75, sway: 18, spin: true },
] as const;

export interface FlakeSpec {
  seed: number;
  size: number;
  /** Tempo per attraversare lo schermo dall'alto in basso (ms). */
  fall: number;
  /** Sfasamento iniziale: all'avvio i fiocchi sono già sparsi su tutta l'altezza. */
  offset: number;
  opacity: number;
  sway: number;
  /** Periodo dell'ondeggiamento (ms). */
  swayPeriod: number;
  spin: boolean;
}

export interface FlakePlace {
  x: number;
  y: number;
  opacity: number;
  /** Rotazione in gradi. */
  rot: number;
}

/** Numero pseudo-casuale fisso (0–1) per `seed` e `cycle`: si può calcolare anche sul thread grafico. */
export function hash(seed: number, cycle: number) {
  'worklet';
  const s = Math.sin(seed * 127.1 + cycle * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** I fiocchi della nevicata (sempre gli stessi: le posizioni cambiano solo col tempo). */
export function snowflakes(): FlakeSpec[] {
  const out: FlakeSpec[] = [];
  let seed = 0;
  for (const layer of SNOW_LAYERS) {
    for (let k = 0; k < layer.count; k++, seed++) {
      const fall = layer.fall[0] + hash(seed, 400) * (layer.fall[1] - layer.fall[0]);
      out.push({
        seed,
        size: layer.size[0] + hash(seed, 300) * (layer.size[1] - layer.size[0]),
        fall,
        offset: ((k + hash(seed, 500) * 0.8) / layer.count) * fall,
        opacity: layer.opacity,
        sway: layer.sway * (0.6 + hash(seed, 600) * 0.4),
        swayPeriod: 3500 + hash(seed, 700) * 3000,
        spin: layer.spin,
      });
    }
  }
  return out;
}

/**
 * Dove si trova il fiocco all'istante `time` (ms) in un'area `width`×`height`. Scende dritto e
 * ondeggia; quando esce in basso rinasce in alto in un punto diverso (nuovo giro, nuovo numero
 * casuale), così sembrano sempre fiocchi nuovi. Compare e svanisce sfumando, appena fuori dai bordi.
 */
export function flakeAt(f: FlakeSpec, time: number, width: number, height: number): FlakePlace {
  'worklet';
  const t = time + f.offset;
  const cycle = Math.floor(t / f.fall);
  const p = (t - cycle * f.fall) / f.fall;
  const r = hash(f.seed, cycle);
  const fade = Math.max(0, Math.min(1, p / 0.06, (1 - p) / 0.1));
  return {
    x: r * width + Math.sin((t / f.swayPeriod) * 2 * Math.PI + r * 6.28) * f.sway,
    y: -f.size * 2 + p * (height + f.size * 4),
    opacity: f.opacity * fade,
    rot: f.spin ? (t / 70) % 360 : 0,
  };
}
