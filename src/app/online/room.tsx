import { Redirect, router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { type Bubble, type Heart } from '@/components/board';
import { ChatPanel } from '@/components/chat-panel';
import { SLEIGH_IMAGE } from '@/components/christmas';
import { GameTable } from '@/components/game-table';
import { LoveButton } from '@/components/love-button';
import { MenuButton } from '@/components/menu-button';
import { RoundSummary } from '@/components/round-summary';
import { SeriesHistory } from '@/components/series-history';
import { preloadImages, preloadStickers } from '@/constants/card-images';
import { TABLE_LOOKS } from '@/constants/table-themes';
import { Spacing, Table } from '@/constants/theme';
import { useTableScene } from '@/game/use-table-scene';
import { ERROR_TEXT, type OnlineState, inviteLink, online, useOnline } from '@/online/client';
import { useOpponentTyping } from '@/online/use-opponent-typing';
import { useWaitingText } from '@/online/use-waiting-text';
import { type Card, type Pair, type PlayerIndex, type PlayerView, other } from '@scopa';
import { type RoomInfo, matchScore, stickersAllowed } from '@server/protocol';

const INVITE_TEXT = 'Giochiamo a scopa! 🃏 Apri il link con Safari, scegli il tuo nome e tocca Entra.';

type InviteResult = 'shared' | 'copied' | 'manual';

/** Tutto quello che serve all'amico in un solo messaggio: si gioca da Safari, niente da installare. */
async function invite(code: string): Promise<InviteResult> {
  const link = inviteLink(code);
  const message = link ? `${INVITE_TEXT}\n${link}` : `Giochiamo a scopa! 🃏 Entra con il codice ${code}`;

  if (Platform.OS !== 'web') {
    try {
      // Su iOS il link passato come `url` diventa un link vero (cliccabile in WhatsApp/iMessage).
      if (Platform.OS === 'ios' && link) await Share.share({ message: INVITE_TEXT, url: link });
      else await Share.share({ message });
    } catch {
      // Condivisione annullata o non riuscita: il link resta comunque visibile sullo schermo.
    }
    return 'shared';
  }

  // Sul web il foglio di condivisione c'è solo su alcuni browser (Safari sì, Chrome per Mac spesso no):
  // altrimenti si copia il messaggio negli appunti.
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share(link ? { text: INVITE_TEXT, url: link } : { text: message });
      return 'shared';
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return 'shared';
    }
  }
  try {
    await navigator.clipboard.writeText(message);
    return 'copied';
  } catch {
    return 'manual';
  }
}

const leaveAndGoBack = () => {
  online.send({ t: 'leave' });
  router.back();
};

export default function RoomScreen() {
  const state = useOnline();
  const { room, view, error, closedByOpponent } = state;
  const waitingText = useWaitingText(state.waitingSince);

  if (closedByOpponent) {
    return (
      <Message title="Partita chiusa" text="Il tuo avversario ha lasciato la partita.">
        <MenuButton label="Indietro" onPress={() => router.back()} />
      </Message>
    );
  }

  if (!room) {
    // Creazione rifiutata dal server (password non valida): si torna al login.
    if (error?.code === 'not_authorized') return <Redirect href="/login" />;
    if (error) {
      return (
        <Message title="Ops" text={ERROR_TEXT[error.code] ?? 'Qualcosa è andato storto.'}>
          <MenuButton label="Indietro" onPress={() => router.back()} />
        </Message>
      );
    }
    return (
      <Message
        title="Un attimo…"
        text={state.status === 'online' ? 'Preparo la partita' : (waitingText ?? 'Connessione al server')}>
        <ActivityIndicator color={Table.accent} size="large" />
        <MenuButton label="Annulla" variant="outline" onPress={leaveAndGoBack} />
      </Message>
    );
  }

  if (!view) return <WaitingRoom room={room} />;

  return <OnlineGame room={room} view={view} state={state} />;
}

function WaitingRoom({ room }: { room: RoomInfo }) {
  const [result, setResult] = useState<InviteResult | null>(null);
  const link = inviteLink(room.code);

  return (
    <Message title="In attesa dell'amico" text="Mandagli l'invito: gli basta aprire il link con Safari. Il codice della partita è:">
      <Text style={styles.code}>{room.code}</Text>
      <MenuButton label="Invita un amico" onPress={() => invite(room.code).then(setResult)} />
      {result === 'copied' && <Text style={styles.feedback}>✓ Link copiato: incollalo in WhatsApp o nei messaggi</Text>}
      {result === 'manual' && <Text style={styles.feedback}>Copia il link qui sotto e mandalo al tuo amico</Text>}
      {link && (
        <Text selectable style={styles.link}>
          {link}
        </Text>
      )}
      <MenuButton label="Annulla" variant="outline" onPress={leaveAndGoBack} />
    </Message>
  );
}

function OnlineGame({ room, view, state }: { room: RoomInfo; view: PlayerView; state: OnlineState }) {
  const { scene, shown, busy } = useTableScene(view, { sleigh: room.theme === 'christmas' });
  const waitingText = useWaitingText(state.waitingSince);
  // Mossa inviata e non ancora confermata dal server: niente altri tocchi.
  const [sentFor, setSentFor] = useState<number | null>(null);
  const pending = sentFor === view.moveNo;

  // Nuvolette accanto ai nomi: solo i messaggi arrivati da quando il tavolo è aperto
  // (rientrando in partita i messaggi vecchi non ricompaiono).
  const [firstChatId] = useState(() => state.chat.at(-1)?.id ?? 0);
  const bubbleOf = (player: PlayerIndex): Bubble | null => {
    for (let i = state.chat.length - 1; i >= 0; i--) {
      const m = state.chat[i];
      if (m.id <= firstChatId) break;
      if (m.from === player && (m.text.length > 0 || m.sticker)) return { id: m.id, text: m.text, sticker: m.sticker };
    }
    return null;
  };
  const opponentTyping = useOpponentTyping(state.opponentTypingAt);
  // Cuori: come le nuvolette, solo quelli arrivati da quando il tavolo è aperto.
  const [firstLoveId] = useState(() => state.loves.at(-1)?.id ?? 0);
  const hearts: Heart[] = state.loves.filter((l) => l.id > firstLoveId);

  // Sticker (foto personali) solo se uno dei due si chiama Davide: solo allora si scaricano.
  // Il lasciapassare arriva dal login o dalla stanza (solo nelle partite con Davide).
  const stickerToken = stickersAllowed(room.names) ? state.stickerToken : null;
  useEffect(() => {
    if (stickerToken) preloadStickers(stickerToken);
  }, [stickerToken]);
  // La slitta deve essere già scaricata quando arriva la prima scopa.
  useEffect(() => {
    if (room.theme === 'christmas') preloadImages([TABLE_LOOKS.christmas.texture, SLEIGH_IMAGE]);
  }, [room.theme]);
  const bubbles: Pair<Bubble | null> = [bubbleOf(0), bubbleOf(1)];
  if (opponentTyping) bubbles[other(room.you)] = { id: -1, text: '', typing: true };

  const me = room.you;
  const opp = other(me);
  const names: Pair<string> = [room.names[0] ?? '…', room.names[1] ?? '…'];

  const play = (card: Card, capture: Card[]) => {
    setSentFor(view.moveNo);
    online.send({ t: 'play', card, capture, moveNo: view.moveNo });
  };

  const exit = () => {
    if (view.status === 'finished') return leaveAndGoBack();
    Alert.alert('Abbandonare la partita?', "La partita verrà chiusa anche per l'avversario.", [
      { text: 'Resta', style: 'cancel' },
      { text: 'Esci', style: 'destructive', onPress: leaveAndGoBack },
    ]);
  };

  let notice: string | null = null;
  if (state.status !== 'online') notice = waitingText ?? 'Connessione persa, mi riconnetto…';
  else if (!room.connected[opp]) notice = `${names[opp]} si è disconnesso, aspetta che torni…`;

  // A fine partita si riparte quando entrambi premono "Continua" (o "Rivincita" a fine serie).
  const votes = shown.status === 'finished' ? room.rematch : room.ready;
  let note: string | undefined;
  if (votes[me]) note = `In attesa di ${names[opp]}…`;
  else if (votes[opp]) note = shown.status === 'finished' ? `${names[opp]} vuole la rivincita!` : `${names[opp]} è pronto`;

  // Sfida al meglio delle 3. Il risultato della serie appena finita arriva con la stanza, prima
  // che le animazioni sul tavolo arrivino alla fine: fino ad allora non lo si mostra.
  const results = view.status === 'finished' && shown.status !== 'finished' ? room.results.slice(0, -1) : room.results;
  const score = matchScore(results);
  let match: { line: string; decided: boolean } | undefined;
  if (shown.status === 'finished') {
    const tally = `${score.won[me]}–${score.won[opp]}`;
    if (score.winner === null) match = { line: `Sfida al meglio delle 3: ${names[me]} ${tally} ${names[opp]}`, decided: false };
    else if (score.winner === me) match = { line: `🏆 Hai vinto la sfida! (${tally})`, decided: true };
    else match = { line: `🏆 ${names[score.winner]} vince la sfida! (${tally})`, decided: true };
  }

  return (
    <>
      <GameTable
        stickerToken={stickerToken}
        view={view}
        scene={scene}
        shown={shown}
        busy={busy || pending}
        names={names}
        onPlay={play}
        onExit={exit}
        notice={notice}
        bubbles={bubbles}
        typingName={opponentTyping ? (room.names[other(room.you)] ?? null) : null}
        hearts={hearts}
        theme={room.theme}
        headerRight={
          <>
            <SeriesHistory view={shown} names={names} results={results} />
            {/* Il cuore, come sticker e messaggi d'amore, solo nelle partite con Davide. */}
            {stickersAllowed(room.names) && <LoveButton onSend={() => online.send({ t: 'love' })} />}
            <ChatPanel
              messages={state.chat}
              you={me}
              onSend={(text) => online.send({ t: 'chat', text })}
              onSendSticker={(sticker) => online.send({ t: 'chat', sticker })}
              onReact={(id, emoji) => online.send({ t: 'react', id, emoji })}
              opponentReactions={state.opponentReaction?.n ?? 0}
              stickerToken={stickerToken}
              onTyping={(on) => online.setTyping(on)}
              typingName={opponentTyping ? names[opp] : null}
              onEdit={(id, text) => online.send({ t: 'edit', id, text })}
            />
          </>
        }
      />
      <RoundSummary
        visible={!busy && shown.status !== 'playing'}
        view={shown}
        names={names}
        onContinue={room.ready[me] ? undefined : () => online.send({ t: 'continue' })}
        onRematch={room.rematch[me] ? undefined : () => online.send({ t: 'rematch' })}
        onExit={leaveAndGoBack}
        note={note}
        match={match}
      />
    </>
  );
}

function Message({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <View style={styles.container}>
      <SafeAreaView style={styles.safe}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.text}>{text}</Text>
        <View style={styles.actions}>{children}</View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Table.felt },
  safe: { flex: 1, justifyContent: 'center', padding: Spacing.four, gap: Spacing.three },
  title: { color: Table.accent, fontSize: 30, fontWeight: 900, textAlign: 'center' },
  text: { color: Table.feltText, fontSize: 16, textAlign: 'center', lineHeight: 22 },
  code: {
    color: Table.feltText,
    fontSize: 64,
    fontWeight: 900,
    letterSpacing: 12,
    textAlign: 'center',
    marginVertical: Spacing.three,
  },
  actions: { gap: Spacing.two, alignItems: 'stretch' },
  feedback: { color: Table.accent, fontSize: 15, fontWeight: 700, textAlign: 'center' },
  link: { color: Table.feltTextMuted, fontSize: 13, textAlign: 'center', paddingVertical: Spacing.one },
});
