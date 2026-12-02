import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Table } from '@/constants/theme';
import { type Pair, type PlayerView, decidedRounds, other } from '@scopa';
import { MATCH_WINS, type SeriesResult, matchScore } from '@server/protocol';

type Props = {
  /** La vista mostrata a schermo (così la cronologia non anticipa il risultato delle animazioni). */
  view: PlayerView;
  /** Nomi indicizzati per giocatore (0 e 1). */
  names: Pair<string>;
  /** Serie finite nella sfida al meglio delle 3; assente contro il computer (niente sfida). */
  results?: SeriesResult[];
};

type Row = { label: string; score: string; result: string; draw: boolean };

/** Tasto con l'orologio che apre la cronologia: sfida al meglio delle 3 e partite della serie. */
export function SeriesHistory({ view, names, results }: Props) {
  const [open, setOpen] = useState(false);
  const me = view.you;
  const opp = other(me);
  const wonBy = (p: number) => (p === me ? 'hai vinto tu' : `vince ${names[p]}`);

  // Le partite della serie: le decise numerate, i pareggi senza numero.
  let n = 0;
  const games: Row[] = view.rounds.map((r) => {
    const score = `${r.points[me]} – ${r.points[opp]}`;
    if (r.winner === null) return { label: 'Pareggio', score, result: 'non conta', draw: true };
    n++;
    return { label: `Partita ${n}`, score, result: wonBy(r.winner), draw: false };
  });

  const match = results ? matchScore(results) : null;
  const series: Row[] = (results ?? []).map((r, i) => ({
    label: `Serie ${i + 1}`,
    score: `${r.wins[me]} – ${r.wins[opp]}`,
    result: r.winner === null ? 'pareggio, non conta' : wonBy(r.winner),
    draw: r.winner === null,
  }));

  let seriesTitle = `Partita ${Math.min(decidedRounds(view) + 1, view.series)} di ${view.series}`;
  if (view.status === 'finished') seriesTitle = 'Serie finita';

  return (
    <>
      <Pressable onPress={() => setOpen(true)} hitSlop={10} accessibilityLabel="Cronologia">
        <SymbolView
          name={{ ios: 'clock.arrow.circlepath', android: 'history', web: 'history' }}
          tintColor={Table.feltText}
          size={26}
          fallback={<Text style={styles.fallback}>🕘</Text>}
        />
      </Pressable>

      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.sheet} edges={['bottom']}>
          <View style={styles.header}>
            <Text style={styles.title}>Cronologia</Text>
            <Pressable onPress={() => setOpen(false)} hitSlop={10}>
              <Text style={styles.done}>Fatto</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.content}>
            {match && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Sfida al meglio delle 3</Text>
                <Scoreboard names={[names[me], names[opp]]} score={[match.won[me], match.won[opp]]} />
                {match.winner !== null ? (
                  <Text style={styles.trophy}>
                    🏆 {match.winner === me ? 'Hai vinto la sfida!' : `${names[match.winner]} vince la sfida!`}
                  </Text>
                ) : (
                  <Text style={styles.muted}>Vince chi arriva a {MATCH_WINS} serie. Le serie in pareggio non contano.</Text>
                )}
                {series.map((r) => (
                  <HistoryRow key={r.label} row={r} />
                ))}
                {view.status !== 'finished' && (
                  <HistoryRow
                    row={{
                      label: `Serie ${series.length + 1}`,
                      score: `${view.wins[me]} – ${view.wins[opp]}`,
                      result: 'in corso',
                      draw: true,
                    }}
                  />
                )}
              </View>
            )}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Questa serie · {seriesTitle}</Text>
              <Scoreboard names={[names[me], names[opp]]} score={[view.wins[me], view.wins[opp]]} />
              {games.length === 0 && <Text style={styles.muted}>Nessuna partita finita, per ora.</Text>}
              {games.map((r, i) => (
                <HistoryRow key={i} row={r} />
              ))}
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

function Scoreboard({ names, score }: { names: Pair<string>; score: Pair<number> }) {
  return (
    <View style={styles.scoreboard}>
      <Text style={[styles.scoreName, styles.alignRight]} numberOfLines={1}>
        {names[0]}
      </Text>
      <Text style={styles.scoreNumbers}>
        {score[0]} – {score[1]}
      </Text>
      <Text style={styles.scoreName} numberOfLines={1}>
        {names[1]}
      </Text>
    </View>
  );
}

function HistoryRow({ row }: { row: Row }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, row.draw && styles.dim]}>{row.label}</Text>
      <Text style={[styles.rowScore, row.draw && styles.dim]}>{row.score}</Text>
      <Text style={[styles.rowResult, row.draw && styles.dim]} numberOfLines={1}>
        {row.result}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { fontSize: 22 },
  sheet: { flex: 1, backgroundColor: Table.feltDark },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#FFFFFF20',
  },
  title: { color: Table.feltText, fontSize: 20, fontWeight: 800 },
  done: { color: Table.accent, fontSize: 17, fontWeight: 700 },
  content: { padding: 16, gap: 24 },
  section: { gap: 8 },
  sectionTitle: { color: Table.accent, fontSize: 15, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.5 },
  scoreboard: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  scoreName: { flex: 1, minWidth: 0, color: Table.feltText, fontSize: 18, fontWeight: 700 },
  alignRight: { textAlign: 'right' },
  scoreNumbers: { color: Table.feltText, fontSize: 30, fontWeight: 900 },
  trophy: { color: Table.accent, fontSize: 18, fontWeight: 800, textAlign: 'center' },
  muted: { color: Table.feltTextMuted, fontSize: 14, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Table.felt,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  rowLabel: { width: 82, color: Table.feltText, fontSize: 15, fontWeight: 700 },
  rowScore: { width: 64, color: Table.feltText, fontSize: 16, fontWeight: 800, textAlign: 'center' },
  rowResult: { flex: 1, minWidth: 0, color: Table.feltText, fontSize: 15, textAlign: 'right' },
  dim: { color: Table.feltTextMuted, fontWeight: 400 },
});
