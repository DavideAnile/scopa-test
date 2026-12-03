// Nevicata del tema di Natale, versione per l'app: un solo orologio aggiornato a ogni fotogramma sul
// thread grafico (senza re-render), e ogni fiocco ne ricava la sua posizione. Sul web c'è snowfall.web.tsx.

import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle, useFrameCallback, useSharedValue } from 'react-native-reanimated';

import { type FlakeSpec, flakeAt, snowflakes } from '@/game/snow';

/** Neve che cade senza fine dietro le carte. Non è un'animazione: continua anche con "Riduci movimento". */
export function Snowfall({ width, height }: { width: number; height: number }) {
  const clock = useSharedValue(0);
  useFrameCallback((frame) => {
    'worklet';
    clock.set(frame.timeSinceFirstFrame);
  });
  const [flakes] = useState(snowflakes);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {flakes.map((f) => (
        <Flake key={f.seed} flake={f} clock={clock} width={width} height={height} />
      ))}
    </View>
  );
}

function Flake({ flake, clock, width, height }: { flake: FlakeSpec; clock: SharedValue<number>; width: number; height: number }) {
  const style = useAnimatedStyle(() => {
    const f = flakeAt(flake, clock.get(), width, height);
    return {
      opacity: f.opacity,
      transform: [{ translateX: f.x - flake.size / 2 }, { translateY: f.y - flake.size / 2 }, { rotate: `${f.rot}deg` }],
    };
  });
  return (
    <Animated.View style={[styles.anchor, style]}>
      {/* Variante testo del simbolo: su iPhone altrimenti diventa l'emoji azzurra. */}
      <Text style={[styles.flake, { fontSize: flake.size, lineHeight: flake.size * 1.2 }]}>{'❄︎'}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', left: 0, top: 0 },
  flake: { color: '#FFFFFF', textShadowColor: 'rgba(255, 255, 255, 0.55)', textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 4 },
});
