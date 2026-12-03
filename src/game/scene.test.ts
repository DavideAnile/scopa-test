import { describe, expect, it } from 'vitest';

import { type Card, type GameState, applyMove, chooseBotMove, newGame, nextRound, playerView } from '@scopa';

import { type Scene, TIMING, dealRoundSteps, moveSteps, restScene } from './scene';

function checkScene(scene: Scene) {
  const ids = scene.sprites.map((s) => s.id);
  expect(new Set(ids).size).toBe(ids.length);
}

describe('scene', () => {
  it('ogni mossa produce scene coerenti, dal punto di vista di entrambi i giocatori', () => {
    for (let seed = 1; seed <= 6; seed++) {
      let s: GameState = newGame({ seed, series: 10 });
      while (s.status !== 'finished') {
        if (s.status === 'roundOver') {
          s = nextRound(s);
          for (const you of [0, 1] as const) dealRoundSteps(playerView(s, you)).forEach((st) => checkScene(st.scene));
        }
        const m = chooseBotMove(playerView(s, s.turn));
        const next = applyMove(s, s.turn, m.card, m.capture);
        for (const [you, sleigh] of [[0, false], [1, false], [0, true], [1, true]] as const) {
          const steps = moveSteps(playerView(s, you), playerView(next, you), { sleigh });
          for (const st of steps) checkScene(st.scene);

          const last = steps.at(-1)!;
          expect(last.view?.moveNo).toBe(next.moveNo);
          if (next.lastMove!.roundEnded) {
            // A fine partita: tavolo vuoto e i due mazzetti contengono tutte le 40 carte.
            expect(last.scene.sprites).toHaveLength(0);
            expect(last.scene.piles[0].count + last.scene.piles[1].count).toBe(40);
            expect(next.status).not.toBe('playing');
          } else {
            expect(last.scene).toEqual(restScene(playerView(next, you)));
          }
        }
        s = next;
      }
    }
  });

  it("la carta dell'avversario parte coperta dalla sua mano", () => {
    const s = newGame({ seed: 3, series: 10, dealer: 0 }); // inizia il giocatore 1
    const m = chooseBotMove(playerView(s, 1));
    const next = applyMove(s, 1, m.card, m.capture);
    const [first] = moveSteps(playerView(s, 0), playerView(next, 0));
    const played = first.scene.sprites.find((sp) => sp.id === m.card);
    expect(played).toMatchObject({ from: { kind: 'opp' }, fromFaceUp: false, faceUp: true });
  });
});

describe('banner di scopa e settebello', () => {
  const base = (over: Partial<GameState>): GameState => ({ ...newGame({ seed: 1, series: 10, dealer: 1 }), turn: 0, ...over });
  const bannerOf = (s: GameState, card: Card, capture: Card[]) => {
    const next = applyMove(s, 0, card, capture);
    return moveSteps(playerView(s, 0), playerView(next, 0)).find((st) => st.scene.banner)?.scene.banner?.kind ?? null;
  };

  it('settebello preso dal tavolo o giocato', () => {
    expect(bannerOf(base({ hands: [['7C', '2C', '3C'], ['1S', '2S', '3S']], table: ['7D', '1B'] }), '7C', ['7D'])).toBe('settebello');
    expect(bannerOf(base({ hands: [['7D', '2C', '3C'], ['1S', '2S', '3S']], table: ['3B', '4B', '1B'] }), '7D', ['3B', '4B'])).toBe('settebello');
  });

  it('settebello e scopa insieme; solo scopa; presa normale senza banner', () => {
    expect(bannerOf(base({ hands: [['7D', '2C', '3C'], ['1S', '2S', '3S']], table: ['3B', '4B'] }), '7D', ['3B', '4B'])).toBe('both');
    expect(bannerOf(base({ hands: [['7C', '2C', '3C'], ['1S', '2S', '3S']], table: ['3B', '4B'] }), '7C', ['3B', '4B'])).toBe('scopa');
    expect(bannerOf(base({ hands: [['7C', '2C', '3C'], ['1S', '2S', '3S']], table: ['3B', '4B', '1B'] }), '7C', ['3B', '4B'])).toBeNull();
  });

  it('il settebello rimasto in tavola a fine smazzata non fa banner', () => {
    const s = base({ turn: 1, deck: [], hands: [[], ['9S']], table: ['7D'], captured: [['1D'], []], lastCapturer: 0 });
    const next = applyMove(s, 1, '9S', []);
    expect(next.lastMove?.leftover).toContain('7D');
    expect(moveSteps(playerView(s, 0), playerView(next, 0)).some((st) => st.scene.banner)).toBe(false);
  });
});

describe('slitta di Babbo Natale (tema di Natale)', () => {
  const s: GameState = { ...newGame({ seed: 1, series: 10, dealer: 1 }), turn: 0, hands: [['7C', '2C', '3C'], ['1S', '2S', '3S']], table: ['3B', '4B'] };
  const next = applyMove(s, 0, '7C', ['3B', '4B']);
  const total = (steps: { hold: number }[]) => steps.reduce((t, st) => t + st.hold, 0);

  it('con la scopa arriva, si prende le carte e le lascia nel mazzetto', () => {
    const steps = moveSteps(playerView(s, 0), playerView(next, 0), { sleigh: true });
    const withSleigh = steps.filter((st) => st.scene.sleigh);
    expect(withSleigh).toHaveLength(2);
    expect(withSleigh[0].scene.sleigh).toEqual(withSleigh[1].scene.sleigh);
    expect(withSleigh[0].scene.sleigh).toMatchObject({ cards: ['7C', '3B', '4B'], at: { kind: 'stack' } });
    // Arrivo: le carte sono ancora sul tavolo; partenza: le porta la slitta.
    const ids = (i: number) => withSleigh[i].scene.sprites.map((sp) => sp.id);
    expect(ids(0)).toEqual(expect.arrayContaining(['7C', '3B', '4B']));
    expect(ids(1)).not.toEqual(expect.arrayContaining(['7C']));
    expect(ids(1).filter((id) => ['7C', '3B', '4B'].includes(id))).toEqual([]);
    expect(withSleigh[0].hold + withSleigh[1].hold).toBe(TIMING.sleighIn + TIMING.sleighPick + TIMING.sleighOut);
    // Dopo: nel mazzetto, la carta giocata di traverso e senza rivolare dalla mano.
    const after = steps[steps.indexOf(withSleigh[1]) + 1].scene.sprites;
    expect(after.find((sp) => sp.id === '7C')).toMatchObject({ spot: { kind: 'pile', owner: 0, scopa: 0 }, from: undefined });
    expect(after.find((sp) => sp.id === '3B')).toMatchObject({ spot: { kind: 'pile', owner: 0 } });
    // 3,6 s di slitta al posto della pausa e del volo nel mazzetto della scopa classica.
    expect(total(steps) - total(moveSteps(playerView(s, 0), playerView(next, 0)))).toBeGreaterThan(2500);
  });

  it('senza tema di Natale, o senza scopa, niente slitta', () => {
    expect(moveSteps(playerView(s, 0), playerView(next, 0)).some((st) => st.scene.sleigh)).toBe(false);
    const plain = { ...s, table: ['3B', '4B', '1B'] as Card[] };
    const take = applyMove(plain, 0, '7C', ['3B', '4B']);
    expect(moveSteps(playerView(plain, 0), playerView(take, 0), { sleigh: true }).some((st) => st.scene.sleigh)).toBe(false);
  });
});

describe('mescolata e distribuzione da mazziere', () => {
  it('a inizio smazzata: mescolata al centro, poi distribuzione dal mazzo del mazziere', () => {
    for (const dealer of [0, 1] as const) {
      const s = newGame({ seed: 4, series: 10, dealer });
      const steps = dealRoundSteps(playerView(s, 0));
      const shuffle = steps.filter((st) => st.scene.sprites.some((sp) => sp.id.startsWith('shuffle-')));
      expect(shuffle.length).toBeGreaterThanOrEqual(5);
      // durante la mescolata solo carte coperte "di scena", niente carte vere
      for (const st of shuffle) expect(st.scene.sprites.every((sp) => sp.card === null && !sp.faceUp)).toBe(true);
      expect(shuffle.some((st) => st.scene.sprites.some((sp) => sp.spot.kind === 'center'))).toBe(true);
      // poi le carte vere partono una alla volta dal mazzo, prima il non-mazziere
      const deal = steps[shuffle.length];
      expect(deal.scene.sprites.every((sp) => sp.from?.kind === 'deck')).toBe(true);
      const firstSpot = deal.scene.sprites[0].spot.kind;
      expect(firstSpot).toBe(dealer === 0 ? 'opp' : 'hand');
      expect(steps.at(-1)!.scene.dealer).toBe(dealer);
    }
  });
});
