// Aspetto del tavolo per ciascun tema (scelto da chi crea la partita online).

import type { TableTheme } from '@server/protocol';

import { Table } from './theme';

export interface TableLook {
  /** Trama del panno, ripetuta su tutto lo schermo (require di un'immagine). */
  texture: number;
  /** Colore del panno sotto la trama, mentre si carica. */
  felt: string;
  /** Area di gioco, un po' più scura del panno. */
  table: string;
  /** Testi secondari sul panno (riga in basso, "partita 1/10"). */
  textMuted: string;
}

export const TABLE_LOOKS: Record<TableTheme, TableLook> = {
  classic: {
    texture: require('@/assets/table/felt.png'),
    felt: Table.felt,
    table: 'rgba(10, 45, 27, 0.55)',
    textMuted: Table.feltTextMuted,
  },
  christmas: {
    texture: require('@/assets/table/felt-xmas.png'),
    felt: '#96182A',
    table: 'rgba(70, 4, 16, 0.5)',
    textMuted: '#F6D2D8',
  },
};

/** Nome e descrizione per la scelta del tema. */
export const THEME_LABELS: Record<TableTheme, string> = {
  classic: 'Classico',
  christmas: 'Natale 🎄',
};
