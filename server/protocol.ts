// Messaggi scambiati fra app e server di gioco (JSON su WebSocket).
// Solo tipi e validazione: lo importano sia il server sia l'app.

import { type Card, type Pair, type PlayerIndex, type PlayerView, type SeriesLength, isCard } from '../supabase/functions/_shared/scopa/index.ts';

export const MAX_CHAT_LENGTH = 500;
/** Tema del tavolo, scelto da chi crea la partita. */
export const TABLE_THEMES = ['classic', 'christmas'] as const;
export type TableTheme = (typeof TABLE_THEMES)[number];
/** Reazioni possibili ai messaggi della chat (una per giocatore e per messaggio). */
export const REACTIONS = ['❤️', '😂', '😮', '😢', '👍', '🔥'] as const;
const STICKER_ID = /^[a-z0-9-]{1,60}$/;

/** Foto profilo (uno sticker) per nome, confrontato senza maiuscole né spazi. */
const AVATARS: Record<string, string> = { davide: 'sticker-15', giorgia: 'sticker-12' };
const isDavide = (name: string | null | undefined) => name?.trim().toLowerCase() === 'davide';

/** Nome dell'avversario nelle partite contro il computer (lui non prende avatar). */
export const COMPUTER_NAME = 'Computer';

/** Chi gioca contro Davide è Giorgia, qualunque nome usi ("Gio", "gio"…): prende il suo avatar. */
export function avatarFor(name: string | null | undefined, opponent?: string | null): string | null {
  const own = AVATARS[name?.trim().toLowerCase() ?? ''];
  if (own) return own;
  return name && name !== COMPUTER_NAME && isDavide(opponent) ? AVATARS.giorgia : null;
}

/** Gli sticker (foto personali) sono disponibili solo nelle partite in cui uno dei due si chiama Davide. */
export function stickersAllowed(names: readonly (string | null | undefined)[]): boolean {
  return names.some(isDavide);
}

export type ClientMsg =
  /** `password` (se l'utente ha fatto il login) serve per creare partite; il nome può essere ancora vuoto. */
  | { t: 'hello'; playerId: string; name: string; password?: string }
  | { t: 'create'; series: SeriesLength; theme?: TableTheme }
  | { t: 'join'; code: string }
  | { t: 'play'; card: Card; capture: Card[]; moveNo: number }
  /** Un messaggio di testo oppure uno sticker (id del pacchetto incluso nell'app). */
  | { t: 'chat'; text: string; sticker?: undefined }
  | { t: 'chat'; sticker: string; text?: undefined }
  /** Reazione a un messaggio della chat; null la toglie. */
  | { t: 'react'; id: number; emoji: string | null }
  /** Nuovo testo per un proprio messaggio di testo. */
  | { t: 'edit'; id: number; text: string }
  /** Manda un cuore all'avversario (solo nelle partite con Davide). */
  | { t: 'love' }
  /** Sto scrivendo in chat (on) / ho smesso (off). Non viene salvato. */
  | { t: 'typing'; on: boolean }
  | { t: 'continue' }
  | { t: 'rematch' }
  | { t: 'leave' }
  | { t: 'history' };

export interface ChatMessage {
  id: number;
  from: PlayerIndex;
  name: string;
  /** Vuoto per gli sticker. */
  text: string;
  sticker?: string;
  /** Reazione di ciascun giocatore (indicizzata per giocatore). */
  reactions?: Pair<string | null>;
  /** Il mittente ha cambiato il testo dopo averlo mandato. */
  edited?: boolean;
  at: number;
}

/** Com'è finita una serie (indici dei giocatori come nella stanza). */
export interface SeriesResult {
  wins: Pair<number>;
  /** null = serie in pareggio (non conta per la sfida). */
  winner: PlayerIndex | null;
}

/** Serie da vincere per aggiudicarsi la sfida al meglio delle 3. */
export const MATCH_WINS = 2;

/** Serie vinte da ciascuno nella sfida (i pareggi non contano) e chi l'ha vinta, se è decisa. */
export function matchScore(results: readonly SeriesResult[]): { won: Pair<number>; winner: PlayerIndex | null } {
  const won: Pair<number> = [0, 0];
  for (const r of results) if (r.winner !== null) won[r.winner]++;
  const winner = won[0] >= MATCH_WINS ? 0 : won[1] >= MATCH_WINS ? 1 : null;
  return { won, winner };
}

export interface RoomInfo {
  code: string;
  series: SeriesLength;
  theme: TableTheme;
  you: PlayerIndex;
  names: Pair<string | null>;
  connected: Pair<boolean>;
  /** Chi ha premuto "Continua" a fine partita (si riparte quando sono tutti e due). */
  ready: Pair<boolean>;
  /** Chi ha chiesto la rivincita a serie finita. */
  rematch: Pair<boolean>;
  /** Serie già finite nella sfida al meglio delle 3 in corso. */
  results: SeriesResult[];
  /** Lasciapassare per scaricare gli sticker: solo nelle partite con Davide. */
  stickerToken?: string;
}

export interface HistoryEntry {
  id: string;
  finishedAt: number;
  series: SeriesLength;
  players: Pair<{ id: string; name: string }>;
  /** Partite vinte nella serie. */
  wins: Pair<number>;
  /** null = serie finita in pareggio. */
  winner: PlayerIndex | null;
  /** Punti fatti in ogni smazzata. */
  rounds: Pair<number>[];
}

export type ErrorCode =
  | 'bad_message'
  | 'not_ready'
  | 'room_not_found'
  | 'room_full'
  | 'not_in_room'
  | 'no_game'
  | 'stale_move'
  | 'game_over'
  | 'not_your_turn'
  | 'card_not_in_hand'
  | 'illegal_capture'
  | 'not_authorized';

export type ServerMsg =
  | { t: 'room'; room: RoomInfo }
  | { t: 'view'; view: PlayerView }
  | { t: 'chatLog'; messages: ChatMessage[] }
  | { t: 'chat'; message: ChatMessage }
  | { t: 'typing'; from: PlayerIndex; on: boolean }
  | { t: 'reaction'; id: number; reactions: Pair<string | null> }
  | { t: 'edited'; id: number; text: string }
  /** Un cuore che vola dall'avatar di `from` a quello dell'altro. Non viene salvato. */
  | { t: 'love'; id: number; from: PlayerIndex }
  | { t: 'history'; games: HistoryEntry[] }
  /** La stanza non esiste più (sei uscito tu o è uscito l'avversario). */
  | { t: 'closed'; byOpponent: boolean }
  | { t: 'error'; code: ErrorCode };

const isString = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

/** Testo di un messaggio della chat senza spazi ai lati; null se vuoto o troppo lungo. */
function chatText(v: unknown): string | null {
  const text = typeof v === 'string' ? v.trim() : '';
  return text.length > 0 && text.length <= MAX_CHAT_LENGTH ? text : null;
}

/** Valida un messaggio arrivato dalla rete; null se non è valido. */
export function parseClientMsg(raw: unknown): ClientMsg | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const m = raw as Record<string, unknown>;
  switch (m.t) {
    case 'hello': {
      const name = typeof m.name === 'string' && m.name.length <= 40 ? m.name.trim() : null;
      if (!isString(m.playerId, 64) || name === null) return null;
      return isString(m.password, 200) ? { t: 'hello', playerId: m.playerId, name, password: m.password } : { t: 'hello', playerId: m.playerId, name };
    }
    case 'create': {
      if (m.series !== 10) return null;
      if (m.theme === undefined) return { t: 'create', series: m.series };
      return (TABLE_THEMES as readonly unknown[]).includes(m.theme) ? { t: 'create', series: m.series, theme: m.theme as TableTheme } : null;
    }
    case 'join':
      return isString(m.code, 8) ? { t: 'join', code: m.code.trim().toUpperCase() } : null;
    case 'play':
      return isCard(m.card) && Array.isArray(m.capture) && m.capture.every(isCard) && Number.isInteger(m.moveNo)
        ? { t: 'play', card: m.card, capture: m.capture, moveNo: m.moveNo as number }
        : null;
    case 'chat': {
      // Esattamente uno tra testo e sticker.
      if (m.sticker !== undefined) {
        return m.text === undefined && typeof m.sticker === 'string' && STICKER_ID.test(m.sticker)
          ? { t: 'chat', sticker: m.sticker }
          : null;
      }
      const text = chatText(m.text);
      return text ? { t: 'chat', text } : null;
    }
    case 'edit': {
      const text = chatText(m.text);
      return Number.isInteger(m.id) && text ? { t: 'edit', id: m.id as number, text } : null;
    }
    case 'typing':
      return typeof m.on === 'boolean' ? { t: 'typing', on: m.on } : null;
    case 'react':
      return Number.isInteger(m.id) && (m.emoji === null || (REACTIONS as readonly unknown[]).includes(m.emoji))
        ? { t: 'react', id: m.id as number, emoji: m.emoji as string | null }
        : null;
    case 'continue':
    case 'love':
    case 'rematch':
    case 'leave':
    case 'history':
      return { t: m.t };
    default:
      return null;
  }
}
