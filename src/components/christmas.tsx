// Tema di Natale: tappetino con Babbo Natale e renne, neve sui bordi, nevicata leggera e la slitta
// che passa a prendersi le carte quando si fa scopa.

import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  type SharedValue,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { CardFace, cardBox } from '@/components/playing-card';
import { TIMING } from '@/game/scene';
import type { Card } from '@scopa';

export const SLEIGH_IMAGE: number = require('@/assets/xmas/sleigh.png');

interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Numero pseudo-casuale fisso (0–1) per l'indice `i`: le decorazioni non cambiano a ogni disegno. */
const noise = (i: number) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const MOTIFS = ['🎅🏻', '🦌', '🎄', '❄️', '⭐', '🎁'];

/** Sotto le carte: disegni stampati sul panno, neve lungo i bordi e qualche fiocco che cade. */
export function ChristmasTable({ area, width, height }: { area: Area; width: number; height: number }) {
  // Disegni a griglia irregolare, come stampati sul tappetino.
  const cols = 3;
  const rows = Math.max(2, Math.round(area.h / 120));
  const motifs = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const offset = r % 2 ? 0.5 : 0;
      motifs.push({
        glyph: MOTIFS[(i + r) % MOTIFS.length],
        x: area.x + ((c + 0.25 + offset * 0.5 + noise(i) * 0.3) / cols) * area.w - 18,
        y: area.y + ((r + 0.3 + noise(i + 50) * 0.4) / rows) * area.h - 18,
        rot: (noise(i + 100) - 0.5) * 34,
      });
    }
  }

  // Cumuli di neve: cerchi sovrapposti lungo i bordi, tagliati dal bordo arrotondato del tavolo.
  const drifts: { x: number; y: number; r: number }[] = [];
  for (let x = 0, i = 0; x <= area.w; x += 14, i++) {
    const corner = x < 30 || x > area.w - 30;
    drifts.push({ x, y: -3, r: corner ? 24 + noise(i) * 6 : 11 + noise(i) * 9 });
    drifts.push({ x, y: area.h + 4, r: corner ? 18 + noise(i + 7) * 5 : 7 + noise(i + 7) * 6 });
  }

  return (
    <>
      <View style={[styles.tableClip, { left: area.x, top: area.y, width: area.w, height: area.h }]} pointerEvents="none">
        {motifs.map((m, i) => (
          <Text
            key={i}
            style={[styles.motif, { left: m.x - area.x, top: m.y - area.y, transform: [{ rotate: `${m.rot}deg` }] }]}>
            {m.glyph}
          </Text>
        ))}
        {drifts.map((d, i) => (
          <View
            key={i}
            style={[styles.snow, { left: d.x - d.r, top: d.y - d.r, width: d.r * 2, height: d.r * 2, borderRadius: d.r }]}
          />
        ))}
      </View>
      <Snowfall width={width} height={height} />
    </>
  );
}

const FLAKES = 14;

function Snowfall({ width, height }: { width: number; height: number }) {
  const [flakes] = useState(() =>
    Array.from({ length: FLAKES }, (_, i) => ({
      x: noise(i + 200) * width,
      size: 9 + noise(i + 300) * 9,
      duration: 7000 + noise(i + 400) * 5000,
      delay: noise(i + 500) * 6000,
      sway: 10 + noise(i + 600) * 20,
    })),
  );
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {flakes.map((f, i) => (
        <Flake key={i} {...f} height={height} />
      ))}
    </View>
  );
}

function Flake({ x, size, duration, delay, sway, height }: { x: number; size: number; duration: number; delay: number; sway: number; height: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(delay, withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false)));
  }, [t, delay, duration]);
  const style = useAnimatedStyle(() => {
    const v = t.get();
    return {
      opacity: v === 0 ? 0 : interpolate(v, [0, 0.1, 0.85, 1], [0, 0.7, 0.7, 0]),
      transform: [{ translateX: x + Math.sin(v * Math.PI * 3) * sway }, { translateY: -20 + v * (height + 40) }],
    };
  });
  return (
    <Animated.View style={[styles.anchor, style]}>
      <Text style={[styles.flake, { fontSize: size }]}>❄</Text>
    </Animated.View>
  );
}

// Slitta: misure del disegno (assets/xmas/sleigh.png, 5:3) e del gruppo con le renne.
const SLEIGH_W = 170;
const SLEIGH_H = 102;
const GROUP_W = 300;
const GROUP_H = 140;
const SLEIGH_TOP = 40;
/** Dove stanno le carte nella slitta (dietro Babbo Natale), nelle coordinate del gruppo. */
const CARGO = { x: 46, y: 70 };
const CARD_IN_SLEIGH = 0.55;

/**
 * La slitta di Babbo Natale tirata da due renne: arriva da un lato, si ferma sopra le carte della
 * scopa, le carte ci saltano dentro, poi riparte prendendo il volo ed esce dall'altro lato.
 * I tempi sono quelli della scena (TIMING.sleigh*): le carte spariscono dal tavolo quando arriva.
 */
export function SantaSleigh({
  at,
  cards,
  fromLeft,
  width,
  cardW,
}: {
  /** Centro delle carte riunite sul tavolo. */
  at: { x: number; y: number };
  cards: Card[];
  fromLeft: boolean;
  width: number;
  cardW: number;
}) {
  // Il gruppo è disegnato verso destra; verso sinistra si specchia (le carte no).
  const dir = fromLeft ? 1 : -1;
  const cargoX = fromLeft ? CARGO.x : GROUP_W - CARGO.x;
  const [path] = useState(() => ({
    start: fromLeft ? -GROUP_W - 30 : width + 30,
    stop: at.x - cargoX,
    end: fromLeft ? width + 40 : -GROUP_W - 40,
    top: at.y - CARGO.y,
  }));
  const x = useSharedValue(path.start);
  const lift = useSharedValue(0);
  const bob = useSharedValue(0);
  const pick = useSharedValue(0);

  useEffect(() => {
    x.set(
      withSequence(
        withTiming(path.stop, { duration: TIMING.sleighIn, easing: Easing.out(Easing.cubic) }),
        withDelay(TIMING.sleighPick, withTiming(path.end, { duration: TIMING.sleighOut, easing: Easing.in(Easing.quad) })),
      ),
    );
    lift.set(withDelay(TIMING.sleighIn + TIMING.sleighPick, withTiming(1, { duration: TIMING.sleighOut, easing: Easing.in(Easing.quad) })));
    bob.set(withRepeat(withTiming(1, { duration: 520, easing: Easing.inOut(Easing.sin) }), -1, true));
    pick.set(withDelay(TIMING.sleighIn, withTiming(1, { duration: TIMING.sleighPick, easing: Easing.out(Easing.back(1.4)) })));
  }, [x, lift, bob, pick, path]);

  const groupStyle = useAnimatedStyle(() => {
    const l = lift.get();
    return {
      transform: [
        { translateX: x.get() },
        { translateY: path.top - l * 90 + (bob.get() - 0.5) * 8 },
        // In partenza punta il muso verso l'alto.
        { rotate: `${-dir * l * 12}deg` },
        { scaleX: dir },
      ],
    };
  });

  return (
    <View style={[StyleSheet.absoluteFill, styles.sleighLayer]} pointerEvents="none">
      <Animated.View style={[styles.anchor, { width: GROUP_W, height: GROUP_H }, groupStyle]}>
        <Trail />
        {cards.map((card, k) => (
          <CargoCard key={card} card={card} index={k} count={cards.length} cardW={cardW} mirrored={!fromLeft} pick={pick} />
        ))}
        <Text style={styles.santa}>🎅🏻</Text>
        <Image source={SLEIGH_IMAGE} style={styles.sleigh} contentFit="contain" />
        <Harness from={{ x: 148, y: 76 }} to={{ x: 204, y: 84 }} />
        <Harness from={{ x: 148, y: 76 }} to={{ x: 258, y: 62 }} />
        <Text style={[styles.reindeer, styles.reindeerBack]}>🦌</Text>
        <Text style={[styles.reindeer, styles.reindeerFront]}>🦌</Text>
      </Animated.View>
    </View>
  );
}

/** Carta che salta dal tavolo nella slitta: parte grande dov'era, finisce piccola a ventaglio. */
function CargoCard({
  card,
  index,
  count,
  cardW,
  mirrored,
  pick,
}: {
  card: Card;
  index: number;
  count: number;
  cardW: number;
  mirrored: boolean;
  pick: SharedValue<number>;
}) {
  const { width, height } = cardBox(cardW);
  const spread = index - (count - 1) / 2;
  const style = useAnimatedStyle(() => {
    const p = pick.get();
    const scale = 1 + (CARD_IN_SLEIGH - 1) * p;
    return {
      opacity: p === 0 ? 0 : 1,
      transform: [
        { translateX: CARGO.x - width / 2 + spread * 12 * p },
        // Dal centro del tavolo a dentro la slitta, con un piccolo salto.
        { translateY: CARGO.y - height / 2 + p * height * 0.12 - Math.sin(p * Math.PI) * 26 },
        { rotate: `${spread * 13 * p}deg` },
        { scale },
        // Il gruppo è specchiato verso sinistra: le carte si rigirano per restare leggibili.
        { scaleX: mirrored ? -1 : 1 },
      ],
    };
  });
  return (
    <Animated.View style={[styles.anchor, { width, height }, style]}>
      <CardFace card={card} width={width} />
    </Animated.View>
  );
}

/** Finimento dorato tra la punta della slitta e una renna. */
function Harness({ from, to }: { from: { x: number; y: number }; to: { x: number; y: number } }) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  return (
    <View
      style={[
        styles.harness,
        {
          left: (from.x + to.x) / 2 - length / 2,
          top: (from.y + to.y) / 2 - 1,
          width: length,
          transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
        },
      ]}
    />
  );
}

const TRAIL = [
  { x: -12, y: 104, glyph: '✨', size: 18 },
  { x: -34, y: 90, glyph: '❄', size: 14 },
  { x: -52, y: 112, glyph: '✨', size: 14 },
  { x: -70, y: 96, glyph: '✨', size: 20 },
  { x: -92, y: 108, glyph: '❄', size: 12 },
  { x: -110, y: 94, glyph: '✨', size: 12 },
];

/** Polvere magica che la slitta si lascia dietro: brilla a intermittenza. */
function Trail() {
  return (
    <>
      {TRAIL.map((s, i) => (
        <Twinkle key={i} {...s} delay={i * 110} />
      ))}
    </>
  );
}

function Twinkle({ x, y, glyph, size, delay }: { x: number; y: number; glyph: string; size: number; delay: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 260 }), withTiming(0.2, { duration: 260 })), -1, false)));
  }, [t, delay]);
  const style = useAnimatedStyle(() => ({ opacity: t.get(), transform: [{ scale: 0.7 + t.get() * 0.5 }] }));
  return (
    <Animated.View style={[styles.anchor, { left: x, top: y }, style]}>
      <Text style={[styles.twinkle, { fontSize: size }]}>{glyph}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', left: 0, top: 0 },
  tableClip: { position: 'absolute', overflow: 'hidden', borderRadius: 22 },
  motif: { position: 'absolute', fontSize: 34, opacity: 0.2 },
  snow: {
    position: 'absolute',
    backgroundColor: '#FFFFFF',
    boxShadow: '0 2px 4px rgba(40, 0, 10, 0.35), inset 0 -3px 4px rgba(170, 200, 230, 0.7)',
  },
  flake: { color: '#FFFFFF' },
  sleighLayer: { zIndex: 1000 },
  sleigh: { position: 'absolute', left: 0, top: SLEIGH_TOP, width: SLEIGH_W, height: SLEIGH_H },
  santa: { position: 'absolute', left: 72, top: SLEIGH_TOP, fontSize: 52 },
  harness: { position: 'absolute', height: 2, backgroundColor: '#E8B931', borderRadius: 1 },
  // L'emoji della renna guarda a sinistra: girata, tira la slitta verso destra.
  reindeer: { position: 'absolute', fontSize: 48, transform: [{ scaleX: -1 }] },
  reindeerBack: { left: 186, top: 54 },
  reindeerFront: { left: 240, top: 30 },
  twinkle: { color: '#FFF6C8' },
});
