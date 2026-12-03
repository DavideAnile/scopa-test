import * as Haptics from 'expo-haptics';
import { type ReactNode, useEffect, useState } from 'react';
import { ImageBackground, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Board, type Bubble, type Heart } from '@/components/board';
import { CaptureChooser } from '@/components/capture-chooser';
import { TABLE_LOOKS } from '@/constants/table-themes';
import { Table } from '@/constants/theme';
import type { Scene } from '@/game/scene';
import { type Card, type Pair, type PlayerView, decidedRounds, legalCaptures, matchCapture, other } from '@scopa';
import type { TableTheme } from '@server/protocol';

type Props = {
  /** Stato reale e aggiornato (per decidere le mosse). */
  view: PlayerView;
  /** Quello che si vede: scena animata e punteggi "in ritardo" rispetto a `view`. */
  scene: Scene;
  shown: PlayerView;
  busy: boolean;
  /** Nomi indicizzati per giocatore (0 e 1), non per "tu/avversario". */
  names: Pair<string>;
  onPlay: (card: Card, capture: Card[]) => void;
  onExit: () => void;
  headerRight?: ReactNode;
  /** Avviso sotto la barra in alto (es. avversario disconnesso). */
  notice?: string | null;
  /** Messaggi della chat da mostrare per qualche secondo accanto ai nomi. */
  bubbles?: Pair<Bubble | null>;
  /** Nome dell'avversario se sta scrivendo in chat: lo si dice nella riga in basso. */
  typingName?: string | null;
  /** Lasciapassare per sticker e avatar. */
  stickerToken?: string | null;
  /** Cuori in volo tra gli avatar. */
  hearts?: readonly Heart[];
  /** Tema del tavolo (scelto da chi ha creato la partita online). */
  theme?: TableTheme;
};

export function GameTable({
  view,
  scene,
  shown,
  busy,
  names,
  onPlay,
  onExit,
  headerRight,
  notice,
  bubbles,
  typingName,
  stickerToken,
  hearts,
  theme = 'classic',
}: Props) {
  const look = TABLE_LOOKS[theme];
  const me = view.you;
  const opp = other(me);
  const myTurn = view.status === 'playing' && view.turn === me && !busy;

  // Carte del tavolo scelte in anticipo (serve solo se ci sono più prese possibili).
  // Valgono solo per il tavolo su cui sono state scelte: dopo una mossa si azzerano da sole.
  const [picked, setPicked] = useState<{ table: Card[]; cards: Card[] }>({ table: [], cards: [] });
  const chosen = picked.table === view.table ? picked.cards : [];
  // Riquadro "cosa vuoi prendere?" quando la carta può prendere in più modi.
  const [choice, setChoice] = useState<{ card: Card; options: Card[][] } | null>(null);

  const togglePick = (card: Card) => {
    const next = chosen.includes(card) ? chosen.filter((c) => c !== card) : [...chosen, card];
    setPicked({ table: view.table, cards: next });
  };

  const playCard = (card: Card) => {
    if (!myTurn || !view.hand.includes(card)) {
      if (view.table.includes(card) && myTurn) togglePick(card);
      return;
    }
    const options = legalCaptures(card, view.table);
    const preselected = chosen.length > 0 ? matchCapture(card, view.table, chosen) : null;
    // Più prese possibili e nessuna scelta fatta prima sul tavolo: si chiede quale.
    if (options.length > 1 && !preselected) {
      setChoice({ card, options });
      return;
    }
    play(card, preselected ?? options[0] ?? []);
  };

  const play = (card: Card, capture: Card[]) => {
    setChoice(null);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPlay(card, capture);
  };

  const bannerKey = scene.banner?.key;
  useEffect(() => {
    if (bannerKey) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [bannerKey]);

  let hint: string;
  if (view.status === 'finished') hint = 'Serie finita';
  else if (view.status === 'roundOver') hint = 'Fine partita';
  else if (busy) hint = ' ';
  else if (!myTurn) hint = `Tocca a ${names[opp]}…`;
  else if (chosen.length > 0) hint = 'Ora tocca la carta da giocare';
  else hint = 'Tocca a te';
  // Se l'avversario sta scrivendo lo si dice qui, così si può aspettare prima di giocare.
  const typing = view.status === 'playing' && !!typingName;
  if (typing) hint = `${typingName} sta scrivendo…`;

  return (
    <ImageBackground source={look.texture} resizeMode="repeat" style={[styles.felt, { backgroundColor: look.felt }]}>
      <SafeAreaView style={styles.safe}>
        <View style={styles.topBar}>
          <Pressable onPress={onExit} hitSlop={12}>
            <Text style={styles.exit}>‹ Esci</Text>
          </Pressable>
          <Text style={styles.score} numberOfLines={1}>
            {shown.wins[me]} – {shown.wins[opp]}
            <Text style={[styles.muted, { color: look.textMuted }]}>
              {'  '}partita {Math.min(decidedRounds(shown) + 1, shown.series)}/{shown.series}
            </Text>
          </Text>
          <View style={styles.topRight}>{headerRight}</View>
        </View>

        {notice && (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{notice}</Text>
          </View>
        )}

        <Board
          scene={scene}
          names={[names[0], names[1]]}
          onPressCard={playCard}
          highlighted={chosen}
          bubbles={bubbles}
          stickerToken={stickerToken}
          hearts={hearts}
          theme={theme}
        />

        <View style={styles.hintRow}>
          <Text style={[styles.hint, { color: look.textMuted }, (myTurn || typing) && styles.hintActive]}>{hint}</Text>
        </View>
      </SafeAreaView>
      <CaptureChooser
        card={myTurn ? (choice?.card ?? null) : null}
        options={choice?.options ?? []}
        onChoose={(capture) => choice && play(choice.card, capture)}
        onCancel={() => setChoice(null)}
      />
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  felt: { flex: 1, backgroundColor: Table.felt },
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  topRight: { minWidth: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 16 },
  exit: { color: Table.feltText, fontSize: 17, fontWeight: 600, minWidth: 60 },
  score: { color: Table.feltText, fontSize: 22, fontWeight: 800 },
  muted: { color: Table.feltTextMuted, fontSize: 14, fontWeight: 500 },
  notice: {
    marginHorizontal: 16,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#00000040',
  },
  noticeText: { color: Table.accent, fontSize: 14, fontWeight: 700, textAlign: 'center' },
  hintRow: { height: 36, alignItems: 'center', justifyContent: 'center' },
  hint: { color: Table.feltTextMuted, fontSize: 16, fontWeight: 600 },
  hintActive: { color: Table.accent, fontWeight: 800 },
});
