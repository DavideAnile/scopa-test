// Effetti sul tavolo: la scopa che spazza, le scintille sul settebello e il cuore che vola tra gli avatar.

import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { HEART_3D } from '@/constants/card-images';

interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

const SWEEP_MS = 900;
const DUST = 7;

/** Una scopa che attraversa il tavolo dondolando e lascia dietro di sé sbuffi di polvere. */
export function SweepingBroom({ area }: { area: Area }) {
  const progress = useSharedValue(0);
  const swing = useSharedValue(0);
  useEffect(() => {
    progress.set(withTiming(1, { duration: SWEEP_MS, easing: Easing.inOut(Easing.quad) }));
    swing.set(withRepeat(withSequence(withTiming(15, { duration: 150 }), withTiming(-15, { duration: 150 })), 3, true));
  }, [progress, swing]);

  // Passa appena sotto la scritta "SCOPA!", all'altezza delle carte.
  const startX = area.x - 100;
  const endX = area.x + area.w;
  const y = area.y + area.h / 2 + 20;
  const broomStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.08, 0.9, 1], [0, 1, 1, 0]),
    transform: [
      { translateX: startX + progress.get() * (endX - startX) },
      { translateY: y },
      { rotate: `${swing.get() - 25}deg` },
    ],
  }));

  return (
    <View style={[StyleSheet.absoluteFill, styles.layer]} pointerEvents="none">
      {Array.from({ length: DUST }, (_, i) => (
        <DustPuff key={i} x={startX + ((i + 0.6) / DUST) * (endX - startX) + 10} y={y + 70} delay={(i / DUST) * SWEEP_MS} />
      ))}
      <Animated.View style={[styles.anchor, broomStyle]}>
        <Text style={styles.broom}>🧹</Text>
      </Animated.View>
    </View>
  );
}

function DustPuff({ x, y, delay }: { x: number; y: number; delay: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(delay, withTiming(1, { duration: 700, easing: Easing.out(Easing.quad) })));
  }, [t, delay]);
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.get(), [0, 0.2, 1], [0, 0.8, 0]),
    transform: [{ translateX: x }, { translateY: y - t.get() * 34 }, { scale: 0.6 + t.get() * 0.8 }],
  }));
  return (
    <Animated.View style={[styles.anchor, style]}>
      <Text style={styles.dust}>💨</Text>
    </Animated.View>
  );
}

const STARS = 12;

/** Stelline dorate che partono dal 7 di denari, in due ondate, con una luce che pulsa sotto. */
export function Sparkles({ x, y, size }: { x: number; y: number; size: number }) {
  // Posizione fissata alla comparsa: le scintille restano lì anche quando la presa va nel mazzetto.
  const [at] = useState({ x, y });
  const glow = useSharedValue(0);
  useEffect(() => {
    glow.set(withRepeat(withSequence(withTiming(1, { duration: 280 }), withTiming(0.3, { duration: 280 })), 2, false));
  }, [glow]);
  const glowSize = size * 1.7;
  const glowStyle = useAnimatedStyle(() => ({
    opacity: glow.get() * 0.85,
    transform: [{ translateX: at.x - glowSize / 2 }, { translateY: at.y - glowSize / 2 }, { scale: 0.8 + glow.get() * 0.3 }],
  }));

  return (
    <View style={[StyleSheet.absoluteFill, styles.layer]} pointerEvents="none">
      <Animated.View style={[styles.anchor, styles.glow, { width: glowSize, height: glowSize, borderRadius: glowSize / 2 }, glowStyle]} />
      {Array.from({ length: STARS * 2 }, (_, i) => (
        <Star key={i} cx={at.x} cy={at.y} angle={(i % STARS) * (360 / STARS) + (i >= STARS ? 15 : 0)} distance={size * (i >= STARS ? 1.3 : 0.95)} delay={i >= STARS ? 420 : 0} big={i % 3 === 0} />
      ))}
    </View>
  );
}

function Star({ cx, cy, angle, distance, delay, big }: { cx: number; cy: number; angle: number; distance: number; delay: number; big: boolean }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(delay, withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic) })));
  }, [t, delay]);
  const rad = (angle * Math.PI) / 180;
  const style = useAnimatedStyle(() => {
    const v = t.get();
    return {
      opacity: interpolate(v, [0, 0.15, 0.7, 1], [0, 1, 1, 0]),
      transform: [
        { translateX: cx - 8 + Math.cos(rad) * distance * v },
        { translateY: cy - 10 + Math.sin(rad) * distance * v },
        { rotate: `${v * 180}deg` },
        { scale: 0.4 + v * (big ? 1.1 : 0.7) },
      ],
    };
  });
  return (
    <Animated.View style={[styles.anchor, style]}>
      <Text style={[styles.star, big && styles.starBig]}>{big ? '✨' : '✦'}</Text>
    </Animated.View>
  );
}

interface Point {
  x: number;
  y: number;
}

const HEART_FLIGHT_MS = 3200;
const LOVE_TEXT_MS = 1900;
/** Durata di tutto l'effetto del cuore: volo, esplosione e scritta. */
export const HEART_TOTAL_MS = HEART_FLIGHT_MS + LOVE_TEXT_MS + 400;
const HEART_SIZE = 64;
const TRAIL = 10;
const BURST = 16;
const BURST_GLYPHS = ['❤️', '💖', '💕', '💗'];

/** Punto della curva (Bézier quadratica) tra partenza, controllo e arrivo. */
function bezier(a: Point, c: Point, b: Point, t: number): Point {
  'worklet';
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * c.x + t * t * b.x, y: u * u * a.y + 2 * u * t * c.y + t * t * b.y };
}

/** Il volo usa Easing.inOut(sin): istante (0–1) in cui il cuore arriva al punto `p` della curva. */
const timeAt = (p: number) => Math.acos(1 - 2 * p) / Math.PI;

/**
 * Un cuore 3D parte dall'avatar di chi lo manda e, girando su se stesso, vola ad arco fino a quello
 * dell'altro: si avvicina (si ingrandisce) a metà strada, lascia una scia di cuoricini, atterra,
 * esplode e fa uscire la scritta "TI AMO ❤️". Poi sparisce da solo.
 */
export function FlyingHeart({
  from,
  to,
  width,
  textBelow,
  haptic,
}: {
  from: Point;
  to: Point;
  /** Larghezza del tavolo, per centrare la scritta. */
  width: number;
  /** La scritta va sotto l'avatar d'arrivo (avatar in alto) invece che sopra. */
  textBelow: boolean;
  /** Vibrazione all'atterraggio (per chi lo riceve). */
  haptic: boolean;
}) {
  const [done, setDone] = useState(false);
  // Posizioni fissate alla partenza, come per le scintille.
  const [path] = useState(() => ({ from, to, control: { x: width * 0.8, y: (from.y + to.y) / 2 } }));
  const flight = useSharedValue(0);
  const pop = useSharedValue(0);
  const glow = useSharedValue(0.4);

  useEffect(() => {
    flight.set(withTiming(1, { duration: HEART_FLIGHT_MS, easing: Easing.inOut(Easing.sin) }));
    pop.set(withDelay(HEART_FLIGHT_MS, withTiming(1, { duration: 280, easing: Easing.out(Easing.quad) })));
    glow.set(withRepeat(withSequence(withTiming(1, { duration: 400 }), withTiming(0.4, { duration: 400 })), -1, false));
    const landed = setTimeout(() => {
      if (haptic && Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }, HEART_FLIGHT_MS);
    const end = setTimeout(() => setDone(true), HEART_TOTAL_MS);
    return () => {
      clearTimeout(landed);
      clearTimeout(end);
    };
  }, [flight, pop, glow, haptic]);

  const heartStyle = useAnimatedStyle(() => {
    const t = flight.get();
    const p = bezier(path.from, path.control, path.to, t);
    // Più grande a metà strada, come se passasse vicino a chi guarda; poi "pop" all'atterraggio.
    const depth = interpolate(t, [0, 0.12, 0.5, 0.88, 1], [0.35, 0.9, 2.2, 1.1, 0.8]);
    const burst = pop.get();
    return {
      opacity: interpolate(t, [0, 0.04], [0, 1]) * (1 - burst),
      transform: [
        { translateX: p.x - HEART_SIZE / 2 },
        { translateY: p.y - HEART_SIZE / 2 },
        { rotate: `${Math.sin(t * Math.PI * 4) * 10}deg` },
        { scale: depth * (1 + burst * 0.9) },
      ],
    };
  });
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.get() * 0.8, transform: [{ scale: 0.8 + glow.get() * 0.4 }] }));

  if (done) return null;
  const textY = path.to.y + (textBelow ? 78 : -78);
  return (
    <View style={[StyleSheet.absoluteFill, styles.loveLayer]} pointerEvents="none">
      {Array.from({ length: TRAIL }, (_, i) => {
        const at = (i + 1) / (TRAIL + 1);
        return <TrailHeart key={i} at={bezier(path.from, path.control, path.to, at)} delay={timeAt(at) * HEART_FLIGHT_MS} />;
      })}
      <Animated.View style={[styles.anchor, heartStyle]}>
        <Animated.View style={[styles.heartGlow, glowStyle]} />
        <Image source={HEART_3D} style={styles.heart} contentFit="contain" autoplay />
      </Animated.View>
      <Shockwave at={path.to} />
      {Array.from({ length: BURST }, (_, i) => (
        <BurstHeart
          key={i}
          at={path.to}
          angle={(i * 360) / BURST + (i % 2) * 11}
          distance={i % 2 ? 120 : 85}
          spin={i % 2 ? 240 : -240}
          glyph={BURST_GLYPHS[i % BURST_GLYPHS.length]}
        />
      ))}
      <LoveText from={path.to} y={textY} width={width} />
    </View>
  );
}

/** Cuoricino della scia: compare dove passa il cuore, scende un po' e svanisce. */
function TrailHeart({ at, delay }: { at: Point; delay: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(delay, withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) })));
  }, [t, delay]);
  const style = useAnimatedStyle(() => {
    const v = t.get();
    return {
      opacity: interpolate(v, [0, 0.1, 0.6, 1], [0, 1, 0.8, 0]),
      transform: [{ translateX: at.x - 13 }, { translateY: at.y - 15 + v * 30 }, { scale: 1.1 - v * 0.6 }],
    };
  });
  return (
    <Animated.View style={[styles.anchor, style]}>
      <Text style={styles.trail}>💖</Text>
    </Animated.View>
  );
}

/** Onda rosa che si allarga dall'avatar quando il cuore esplode. */
function Shockwave({ at }: { at: Point }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(HEART_FLIGHT_MS, withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) })));
  }, [t]);
  const size = 70;
  const style = useAnimatedStyle(() => {
    const v = t.get();
    return {
      opacity: v === 0 ? 0 : 1 - v,
      transform: [{ translateX: at.x - size / 2 }, { translateY: at.y - size / 2 }, { scale: 0.3 + v * 3 }],
    };
  });
  return <Animated.View style={[styles.anchor, styles.shockwave, { width: size, height: size, borderRadius: size / 2 }, style]} />;
}

/** Cuoricino dell'esplosione: schizza via dall'avatar ruotando e svanisce. */
function BurstHeart({ at, angle, distance, spin, glyph }: { at: Point; angle: number; distance: number; spin: number; glyph: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(HEART_FLIGHT_MS, withTiming(1, { duration: 1000, easing: Easing.out(Easing.cubic) })));
  }, [t]);
  const rad = (angle * Math.PI) / 180;
  const style = useAnimatedStyle(() => {
    const v = t.get();
    return {
      opacity: interpolate(v, [0, 0.05, 0.7, 1], [0, 1, 1, 0]),
      transform: [
        { translateX: at.x - 12 + Math.cos(rad) * distance * v },
        { translateY: at.y - 14 + Math.sin(rad) * distance * v },
        { rotate: `${v * spin}deg` },
        { scale: 0.4 + v * 0.9 },
      ],
    };
  });
  return (
    <Animated.View style={[styles.anchor, style]}>
      <Text style={styles.burst}>{glyph}</Text>
    </Animated.View>
  );
}

/** "TI AMO ❤️": esce dall'esplosione con una molla, si sposta verso il tavolo, resta e svanisce. */
function LoveText({ from, y, width }: { from: Point; y: number; width: number }) {
  const grow = useSharedValue(0);
  const move = useSharedValue(0);
  const fade = useSharedValue(0);
  useEffect(() => {
    grow.set(withDelay(HEART_FLIGHT_MS, withSpring(1, { damping: 8, stiffness: 140 })));
    move.set(withDelay(HEART_FLIGHT_MS, withTiming(1, { duration: 450, easing: Easing.out(Easing.back(1.6)) })));
    fade.set(
      withDelay(
        HEART_FLIGHT_MS,
        withSequence(withTiming(1, { duration: 120 }), withDelay(LOVE_TEXT_MS, withTiming(0, { duration: 400 }))),
      ),
    );
  }, [grow, move, fade]);
  const height = 60;
  const style = useAnimatedStyle(() => {
    const m = move.get();
    return {
      opacity: fade.get(),
      transform: [
        { translateX: (from.x - width / 2) * (1 - m) },
        { translateY: from.y + (y - from.y) * m - height / 2 },
        { scale: 0.2 + grow.get() * 0.8 },
      ],
    };
  });
  return (
    <Animated.View style={[styles.anchor, styles.loveTextWrap, { width, height }, style]}>
      <Text style={styles.loveText} numberOfLines={1}>
        TI AMO ❤️
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { zIndex: 900 },
  loveLayer: { zIndex: 1000 },
  heart: { width: HEART_SIZE, height: HEART_SIZE },
  heartGlow: {
    position: 'absolute',
    left: 6,
    top: 8,
    width: HEART_SIZE - 12,
    height: HEART_SIZE - 12,
    borderRadius: HEART_SIZE / 2,
    backgroundColor: 'rgba(255, 92, 140, 0.35)',
    boxShadow: '0 0 28px rgba(255, 60, 120, 0.95)',
  },
  trail: { fontSize: 24 },
  burst: { fontSize: 24 },
  shockwave: { borderWidth: 4, borderColor: 'rgba(255, 120, 170, 0.9)', boxShadow: '0 0 18px rgba(255, 60, 120, 0.8)' },
  loveTextWrap: { alignItems: 'center', justifyContent: 'center' },
  loveText: {
    color: '#FFFFFF',
    fontSize: 44,
    fontWeight: 900,
    letterSpacing: 1,
    textShadowColor: '#FF2D6F',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 14,
  },
  anchor: { position: 'absolute', left: 0, top: 0 },
  broom: { fontSize: 96 },
  dust: { fontSize: 28, opacity: 0.9 },
  glow: { backgroundColor: 'rgba(255, 213, 74, 0.45)', boxShadow: '0 0 24px rgba(255, 213, 74, 0.9)' },
  star: { color: '#FFD54A', fontSize: 20, fontWeight: 900, textShadowColor: '#7A4A00', textShadowRadius: 4 },
  starBig: { fontSize: 28 },
});
