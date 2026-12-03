import * as Haptics from 'expo-haptics';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { HEART_TOTAL_MS } from '@/components/table-effects';

const PINK = '#FF4D7D';

/** Tasto del cuore: lo manda all'avversario. Resta spento finché il proprio cuore è in volo. */
export function LoveButton({ onSend }: { onSend: () => void }) {
  const [flying, setFlying] = useState(false);
  useEffect(() => {
    if (!flying) return;
    const timer = setTimeout(() => setFlying(false), HEART_TOTAL_MS);
    return () => clearTimeout(timer);
  }, [flying]);

  const send = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setFlying(true);
    onSend();
  };

  return (
    <Pressable
      onPress={send}
      disabled={flying}
      hitSlop={10}
      accessibilityLabel="Manda un cuore"
      style={({ pressed }) => (flying || pressed) && styles.off}>
      {/* Sul web i simboli Material hanno solo il contorno: lì si usa il cuore pieno ❤️. */}
      <SymbolView
        name={{ ios: 'heart.fill', android: 'favorite' }}
        tintColor={PINK}
        size={26}
        fallback={<Text style={styles.fallback}>❤️</Text>}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  off: { opacity: 0.4 },
  fallback: { fontSize: 22 },
});
