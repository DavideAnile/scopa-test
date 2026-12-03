import { describe, expect, it } from 'vitest';

import { type PlayerView, chooseBotMove, rng } from '../supabase/functions/_shared/scopa/index.ts';

import type { HistoryEntry, RoomInfo, ServerMsg } from './protocol.ts';
import { matchScore, parseClientMsg } from './protocol.ts';
import { IDLE_ROOM_MS, LOVE_INTERVAL_MS, Lobby, type Outgoing } from './rooms.ts';

function setup() {
  let now = 1_000;
  const finished: HistoryEntry[] = [];
  const lobby = new Lobby({
    random: rng(42),
    now: () => now,
    onGameFinished: (e) => finished.push(e),
    history: (id) => finished.filter((e) => e.players.some((p) => p.id === id)),
  });
  lobby.connect('anna', 'Anna');
  lobby.connect('bruno', 'Bruno');
  return { lobby, finished, tick: (ms: number) => (now += ms) };
}

const pick = <T extends ServerMsg['t']>(out: Outgoing[], to: string, t: T) =>
  out.filter((o) => o.to === to && o.msg.t === t).map((o) => o.msg as Extract<ServerMsg, { t: T }>);
const roomOf = (out: Outgoing[], to: string): RoomInfo => pick(out, to, 'room').at(-1)!.room;
const viewOf = (out: Outgoing[], to: string): PlayerView => pick(out, to, 'view').at(-1)!.view;

function startGame(lobby: Lobby) {
  const code = roomOf(lobby.handle('anna', { t: 'create', series: 10 }), 'anna').code;
  const out = lobby.handle('bruno', { t: 'join', code });
  return { code, out };
}

/** Gioca una serie intera (premendo "Continua" per entrambi) a partire dalle ultime viste in `out`. */
function playSeries(lobby: Lobby, start: Outgoing[]) {
  let out = start;
  const views: Record<string, PlayerView> = { anna: viewOf(out, 'anna'), bruno: viewOf(out, 'bruno') };
  while (views.anna.status !== 'finished') {
    if (views.anna.status === 'roundOver') {
      lobby.handle('anna', { t: 'continue' });
      out = lobby.handle('bruno', { t: 'continue' });
    } else {
      const id = views.anna.turn === 0 ? 'anna' : 'bruno';
      out = lobby.handle(id, { t: 'play', ...chooseBotMove(views[id]), moveNo: views[id].moveNo });
    }
    views.anna = viewOf(out, 'anna');
    views.bruno = viewOf(out, 'bruno');
  }
  return { out, views };
}

describe('stanze', () => {
  it('crea, entra e ognuno vede solo le proprie carte', () => {
    const { lobby } = setup();
    const created = lobby.handle('anna', { t: 'create', series: 10 });
    const room = roomOf(created, 'anna');
    expect(room.code).toMatch(/^[A-Z]{4}$/);
    expect(room.names).toEqual(['Anna', null]);
    expect(pick(created, 'anna', 'view')).toHaveLength(0);

    const joined = lobby.handle('bruno', { t: 'join', code: room.code });
    const va = viewOf(joined, 'anna');
    const vb = viewOf(joined, 'bruno');
    expect(va.you).toBe(0);
    expect(vb.you).toBe(1);
    expect(va.series).toBe(10);
    expect(va.hand.some((c) => vb.hand.includes(c))).toBe(false);
    expect(JSON.stringify(va)).not.toContain('"deck"');
    expect(roomOf(joined, 'bruno').names).toEqual(['Anna', 'Bruno']);
  });

  it('rifiuta il terzo giocatore e i codici sbagliati', () => {
    const { lobby } = setup();
    const { code } = startGame(lobby);
    lobby.connect('carlo', 'Carlo');
    expect(pick(lobby.handle('carlo', { t: 'join', code }), 'carlo', 'error')[0].code).toBe('room_full');
    expect(pick(lobby.handle('carlo', { t: 'join', code: 'ZZZZ' }), 'carlo', 'error')[0].code).toBe('room_not_found');
  });

  it('rifiuta mosse fuori turno o con moveNo vecchio', () => {
    const { lobby } = setup();
    const { out } = startGame(lobby);
    const va = viewOf(out, 'anna');
    const turnId = va.turn === 0 ? 'anna' : 'bruno';
    const waitId = turnId === 'anna' ? 'bruno' : 'anna';
    const waitView = viewOf(out, waitId);

    const wrong = lobby.handle(waitId, { t: 'play', card: waitView.hand[0], capture: [], moveNo: 0 });
    expect(pick(wrong, waitId, 'error')[0].code).toBe('not_your_turn');

    const view = viewOf(out, turnId);
    const move = chooseBotMove(view);
    const ok = lobby.handle(turnId, { t: 'play', ...move, moveNo: 0 });
    expect(viewOf(ok, waitId).moveNo).toBe(1);

    const again = lobby.handle(turnId, { t: 'play', ...move, moveNo: 0 });
    expect(pick(again, turnId, 'error')[0].code).toBe('stale_move');
  });

  it('"sta scrivendo" arriva solo all\'avversario e non finisce nella chat', () => {
    const { lobby } = setup();
    startGame(lobby);
    const out = lobby.handle('bruno', { t: 'typing', on: true });
    expect(out).toEqual([{ to: 'anna', msg: { t: 'typing', from: 1, on: true } }]);
    const back = lobby.connect('anna', 'Anna');
    expect(pick(back, 'anna', 'chatLog')[0].messages).toHaveLength(0);
  });

  it('sticker: arriva a entrambi, con testo vuoto (se c\'è Davide)', () => {
    const { lobby } = setup();
    lobby.connect('anna', 'Davide');
    startGame(lobby);
    const out = lobby.handle('anna', { t: 'chat', sticker: 'sticker-03' });
    expect(pick(out, 'bruno', 'chat')[0].message).toMatchObject({ from: 0, sticker: 'sticker-03', text: '' });
    expect(pick(out, 'anna', 'chat')).toHaveLength(1);
    // gli sticker non si modificano
    const id = pick(out, 'anna', 'chat')[0].message.id;
    expect(lobby.handle('anna', { t: 'edit', id, text: 'ciao' })).toEqual([]);
  });

  it('cuore: arriva a entrambi, solo con Davide, al massimo uno ogni 3 secondi', () => {
    const { lobby, tick } = setup();
    lobby.connect('anna', 'Davide');
    const code = roomOf(lobby.handle('anna', { t: 'create', series: 10 }), 'anna').code;
    // da solo nella stanza: nessuno a cui mandarlo
    expect(lobby.handle('anna', { t: 'love' })).toEqual([]);
    lobby.handle('bruno', { t: 'join', code });
    const out = lobby.handle('bruno', { t: 'love' });
    expect(pick(out, 'anna', 'love')[0]).toMatchObject({ t: 'love', from: 1 });
    expect(pick(out, 'bruno', 'love')).toHaveLength(1);
    // raffica: ignorato; dopo 3 secondi passa, e l'altro può mandarlo subito
    expect(lobby.handle('bruno', { t: 'love' })).toEqual([]);
    expect(pick(lobby.handle('anna', { t: 'love' }), 'bruno', 'love')[0].from).toBe(0);
    tick(LOVE_INTERVAL_MS);
    const again = pick(lobby.handle('bruno', { t: 'love' }), 'anna', 'love')[0];
    expect(again.id).toBeGreaterThan(pick(out, 'anna', 'love')[0].id);
  });

  it('tema del tavolo: scelto alla creazione, lo vedono entrambi; senza tema è quello classico', () => {
    const { lobby } = setup();
    const code = roomOf(lobby.handle('anna', { t: 'create', series: 10, theme: 'christmas' }), 'anna').code;
    expect(roomOf(lobby.handle('bruno', { t: 'join', code }), 'bruno').theme).toBe('christmas');
    expect(roomOf(lobby.handle('anna', { t: 'create', series: 10 }), 'anna').theme).toBe('classic');
  });

  it('cuore rifiutato nelle partite senza nessun Davide', () => {
    const { lobby } = setup();
    startGame(lobby);
    expect(pick(lobby.handle('anna', { t: 'love' }), 'anna', 'error')[0].code).toBe('bad_message');
  });

  it('il lasciapassare degli sticker arriva solo nelle partite con Davide', () => {
    const withToken = new Lobby({ random: rng(3), stickerToken: () => 'gettone' });
    withToken.connect('d', 'Davide');
    withToken.connect('g', 'Giorgia');
    const code = roomOf(withToken.handle('d', { t: 'create', series: 10 }), 'd').code;
    expect(roomOf(withToken.handle('g', { t: 'join', code }), 'g').stickerToken).toBe('gettone');

    const without = new Lobby({ random: rng(4), stickerToken: () => 'gettone' });
    without.connect('a', 'Danilo');
    without.connect('b', 'Claudia');
    const code2 = roomOf(without.handle('a', { t: 'create', series: 10 }), 'a').code;
    expect(roomOf(without.handle('b', { t: 'join', code: code2 }), 'b').stickerToken).toBeUndefined();
  });

  it('sticker rifiutati nelle partite senza nessun Davide', () => {
    const { lobby } = setup();
    startGame(lobby);
    const out = lobby.handle('anna', { t: 'chat', sticker: 'sticker-03' });
    expect(out).toEqual([{ to: 'anna', msg: { t: 'error', code: 'bad_message' } }]);
  });

  it('reazioni: messa, cambiata, tolta; arriva a entrambi e resta nella chat', () => {
    const { lobby } = setup();
    startGame(lobby);
    const id = pick(lobby.handle('anna', { t: 'chat', text: 'Ti amo' }), 'anna', 'chat')[0].message.id;
    let out = lobby.handle('bruno', { t: 'react', id, emoji: '❤️' });
    expect(pick(out, 'anna', 'reaction')[0]).toEqual({ t: 'reaction', id, reactions: [null, '❤️'] });
    expect(pick(out, 'bruno', 'reaction')).toHaveLength(1);
    out = lobby.handle('anna', { t: 'react', id, emoji: '😂' });
    expect(pick(out, 'bruno', 'reaction')[0].reactions).toEqual(['😂', '❤️']);
    out = lobby.handle('bruno', { t: 'react', id, emoji: null });
    expect(pick(out, 'anna', 'reaction')[0].reactions).toEqual(['😂', null]);
    expect(lobby.handle('bruno', { t: 'react', id: 9999, emoji: '❤️' })).toEqual([]);
    const back = lobby.connect('bruno', 'Bruno');
    expect(pick(back, 'bruno', 'chatLog')[0].messages[0].reactions).toEqual(['😂', null]);
  });

  it('chat: arriva a entrambi', () => {
    const { lobby } = setup();
    startGame(lobby);
    const out = lobby.handle('bruno', { t: 'chat', text: 'Ciao!' });
    expect(pick(out, 'anna', 'chat')[0].message).toMatchObject({ from: 1, name: 'Bruno', text: 'Ciao!' });
    expect(pick(out, 'bruno', 'chat')).toHaveLength(1);
  });

  it('"Continua": la partita successiva parte solo quando lo premono entrambi', () => {
    const { lobby } = setup();
    let { out } = startGame(lobby);
    const views: Record<string, PlayerView> = { anna: viewOf(out, 'anna'), bruno: viewOf(out, 'bruno') };
    while (views.anna.status === 'playing') {
      const id = views.anna.turn === 0 ? 'anna' : 'bruno';
      out = lobby.handle(id, { t: 'play', ...chooseBotMove(views[id]), moveNo: views[id].moveNo });
      views.anna = viewOf(out, 'anna');
      views.bruno = viewOf(out, 'bruno');
    }
    expect(views.anna).toMatchObject({ status: 'roundOver', roundNo: 1 });

    const first = lobby.handle('bruno', { t: 'continue' });
    expect(roomOf(first, 'anna').ready).toEqual([false, true]);
    expect(pick(first, 'anna', 'view')).toHaveLength(0);

    const both = lobby.handle('anna', { t: 'continue' });
    expect(viewOf(both, 'bruno')).toMatchObject({ status: 'playing', roundNo: 2 });
    expect(roomOf(both, 'bruno').ready).toEqual([false, false]);
    expect(pick(lobby.handle('anna', { t: 'continue' }), 'anna', 'error')[0].code).toBe('no_game');
  });

  it('serie intera, storico e rivincita con due voti', () => {
    const { lobby, finished } = setup();
    const { out, views } = playSeries(lobby, startGame(lobby).out);
    // il risultato della serie arriva nella stanza insieme alla fine della serie
    expect(roomOf(out, 'bruno').results).toEqual([{ wins: views.anna.wins, winner: views.anna.winner }]);
    // pareggi esclusi e chiusura anticipata: al massimo 10 partite decise
    expect(views.anna.wins[0] + views.anna.wins[1]).toBeLessThanOrEqual(10);
    expect(finished).toHaveLength(1);
    expect(finished[0].players.map((p) => p.name)).toEqual(['Anna', 'Bruno']);
    expect(finished[0].series).toBe(10);
    expect(finished[0].rounds).toHaveLength(views.anna.rounds.length);
    expect(finished[0].wins).toEqual(views.anna.wins);
    expect(pick(lobby.handle('anna', { t: 'history' }), 'anna', 'history')[0].games).toHaveLength(1);

    const vote = lobby.handle('anna', { t: 'rematch' });
    expect(roomOf(vote, 'bruno').rematch).toEqual([true, false]);
    expect(pick(vote, 'bruno', 'view')).toHaveLength(0);

    const both = lobby.handle('bruno', { t: 'rematch' });
    expect(viewOf(both, 'anna')).toMatchObject({ moveNo: 0, status: 'playing', wins: [0, 0], roundNo: 1 });
    expect(roomOf(both, 'anna').rematch).toEqual([false, false]);
    // sfida non ancora decisa: il risultato resta
    expect(roomOf(both, 'anna').results).toHaveLength(1);
  });

  it('sfida al meglio delle 3: dopo che qualcuno vince 2 serie, la rivincita riparte da 0–0', () => {
    const { lobby } = setup();
    let { out } = startGame(lobby);
    let results = roomOf(out, 'anna').results;
    expect(results).toEqual([]);
    while (matchScore(results).winner === null) {
      out = playSeries(lobby, out).out;
      results = roomOf(out, 'anna').results;
      lobby.handle('anna', { t: 'rematch' });
      out = lobby.handle('bruno', { t: 'rematch' });
    }
    expect(Math.max(...matchScore(results).won)).toBe(2);
    expect(roomOf(out, 'anna').results).toEqual([]);
  });

  it('modifica: solo i propri messaggi di testo, arriva a entrambi e resta nella chat', () => {
    const { lobby } = setup();
    startGame(lobby);
    const id = pick(lobby.handle('anna', { t: 'chat', text: 'Ti amp' }), 'anna', 'chat')[0].message.id;
    const out = lobby.handle('anna', { t: 'edit', id, text: 'Ti amo' });
    expect(pick(out, 'bruno', 'edited')[0]).toEqual({ t: 'edited', id, text: 'Ti amo' });
    expect(pick(out, 'anna', 'edited')).toHaveLength(1);
    // quello dell'altro, uno sticker o un id inesistente: niente
    expect(lobby.handle('bruno', { t: 'edit', id, text: 'Hackerato' })).toEqual([]);
    expect(lobby.handle('anna', { t: 'edit', id: 9999, text: 'x' })).toEqual([]);
    const back = lobby.connect('bruno', 'Bruno');
    expect(pick(back, 'bruno', 'chatLog')[0].messages[0]).toMatchObject({ text: 'Ti amo', edited: true });
  });

  it('riconnessione: rimanda stanza, vista e chat', () => {
    const { lobby } = setup();
    startGame(lobby);
    lobby.handle('anna', { t: 'chat', text: 'torno subito' });
    const gone = lobby.disconnect('bruno');
    expect(roomOf(gone, 'anna').connected).toEqual([true, false]);

    const back = lobby.connect('bruno', 'Bruno');
    expect(viewOf(back, 'bruno').you).toBe(1);
    expect(pick(back, 'bruno', 'chatLog')[0].messages[0].text).toBe('torno subito');
    expect(roomOf(back, 'anna').connected).toEqual([true, true]);
  });

  it("uscire chiude la stanza e avvisa l'avversario", () => {
    const { lobby } = setup();
    startGame(lobby);
    const out = lobby.handle('anna', { t: 'leave' });
    expect(pick(out, 'bruno', 'closed')[0].byOpponent).toBe(true);
    expect(pick(out, 'anna', 'closed')[0].byOpponent).toBe(false);
    expect(lobby.roomCount).toBe(0);
  });

  it('elimina le stanze abbandonate', () => {
    const { lobby, tick } = setup();
    startGame(lobby);
    lobby.disconnect('anna');
    lobby.disconnect('bruno');
    tick(IDLE_ROOM_MS - 1);
    lobby.sweep();
    expect(lobby.roomCount).toBe(1);
    tick(2);
    lobby.sweep();
    expect(lobby.roomCount).toBe(0);
  });
});

describe('password', () => {
  it('serve la password per creare, non per entrare con il codice', () => {
    const lobby = new Lobby({ random: rng(1), password: 'segreta' });
    lobby.connect('ospite', 'Giorgia');
    lobby.connect('ladro', 'Tizio', 'sbagliata');
    expect(pick(lobby.handle('ospite', { t: 'create', series: 10 }), 'ospite', 'error')[0].code).toBe('not_authorized');
    expect(pick(lobby.handle('ladro', { t: 'create', series: 10 }), 'ladro', 'error')[0].code).toBe('not_authorized');

    lobby.handle('davide', { t: 'hello', playerId: 'davide', name: 'Davide', password: 'segreta' });
    const code = roomOf(lobby.handle('davide', { t: 'create', series: 10 }), 'davide').code;
    const joined = lobby.handle('ospite', { t: 'join', code });
    expect(viewOf(joined, 'ospite').you).toBe(1);
  });
});

describe('protocollo', () => {
  it('sfida al meglio delle 3: i pareggi non contano, vince chi arriva a 2', () => {
    const r = (winner: 0 | 1 | null) => ({ wins: [0, 0] as [number, number], winner });
    expect(matchScore([])).toEqual({ won: [0, 0], winner: null });
    expect(matchScore([r(0), r(null), r(1)])).toEqual({ won: [1, 1], winner: null });
    expect(matchScore([r(1), r(null), r(1)])).toEqual({ won: [0, 2], winner: 1 });
    expect(matchScore([r(0), r(1), r(null), r(0)])).toEqual({ won: [2, 1], winner: 0 });
  });

  it('scarta messaggi non validi', () => {
    expect(parseClientMsg(null)).toBeNull();
    expect(parseClientMsg({ t: 'create', series: 11 })).toBeNull();
    expect(parseClientMsg({ t: 'create', series: 15 })).toBeNull();
    expect(parseClientMsg({ t: 'create', series: 10, theme: 'christmas' })).toEqual({ t: 'create', series: 10, theme: 'christmas' });
    expect(parseClientMsg({ t: 'create', series: 10, theme: 'halloween' })).toBeNull();
    expect(parseClientMsg({ t: 'typing', on: true })).toEqual({ t: 'typing', on: true });
    expect(parseClientMsg({ t: 'typing', on: 'si' })).toBeNull();
    expect(parseClientMsg({ t: 'react', id: 3, emoji: '❤️' })).toEqual({ t: 'react', id: 3, emoji: '❤️' });
    expect(parseClientMsg({ t: 'react', id: 3, emoji: null })).toEqual({ t: 'react', id: 3, emoji: null });
    expect(parseClientMsg({ t: 'react', id: 3, emoji: '💩' })).toBeNull();
    expect(parseClientMsg({ t: 'react', id: 'x', emoji: '❤️' })).toBeNull();
    expect(parseClientMsg({ t: 'hello', playerId: 'p1', name: '' })).toEqual({ t: 'hello', playerId: 'p1', name: '' });
    expect(parseClientMsg({ t: 'hello', playerId: 'p1', name: 'Davide', password: 'x' })).toEqual({ t: 'hello', playerId: 'p1', name: 'Davide', password: 'x' });
    expect(parseClientMsg({ t: 'continue' })).toEqual({ t: 'continue' });
    expect(parseClientMsg({ t: 'love' })).toEqual({ t: 'love' });
    expect(parseClientMsg({ t: 'play', card: '11D', capture: [], moveNo: 0 })).toBeNull();
    expect(parseClientMsg({ t: 'chat', text: '   ' })).toBeNull();
    expect(parseClientMsg({ t: 'chat', text: 'x'.repeat(501) })).toBeNull();
    expect(parseClientMsg({ t: 'chat', sticker: 'sticker-01' })).toEqual({ t: 'chat', sticker: 'sticker-01' });
    expect(parseClientMsg({ t: 'chat', sticker: '../../etc' })).toBeNull();
    expect(parseClientMsg({ t: 'chat', sticker: 'sticker-01', text: 'ciao' })).toBeNull();
    expect(parseClientMsg({ t: 'chat', sticker: 42 })).toBeNull();
    expect(parseClientMsg({ t: 'chat' })).toBeNull();
    expect(parseClientMsg({ t: 'edit', id: 2, text: ' ciao ' })).toEqual({ t: 'edit', id: 2, text: 'ciao' });
    expect(parseClientMsg({ t: 'edit', id: 2, text: '  ' })).toBeNull();
    expect(parseClientMsg({ t: 'edit', id: 'x', text: 'ciao' })).toBeNull();
    expect(parseClientMsg({ t: 'join', code: ' abcd ' })).toEqual({ t: 'join', code: 'ABCD' });
    expect(parseClientMsg({ t: 'play', card: '7D', capture: ['3B', '4B'], moveNo: 3 })).toEqual({
      t: 'play',
      card: '7D',
      capture: ['3B', '4B'],
      moveNo: 3,
    });
  });
});
