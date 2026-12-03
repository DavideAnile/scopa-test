import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  ZoomIn,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { CardBack, CardFace, cardBox } from '@/components/playing-card';
import { ChristmasTable, SantaSleigh } from '@/components/christmas';
import { FlyingHeart, Sparkles, SweepingBroom } from '@/components/table-effects';
import { TABLE_LOOKS } from '@/constants/table-themes';
import { CARD_ASPECT } from '@/constants/card-images';
import { stickerUri } from '@/online/stickers';
import { Table } from '@/constants/theme';
import type { PileInfo, Scene, Spot, Sprite } from '@/game/scene';
import { type Card, type Pair, type PlayerIndex, SETTEBELLO, other } from '@scopa';
import { type TableTheme, avatarFor } from '@server/protocol';

const OPP_SCALE = 0.62;
const PILE_SCALE = 0.6;
const DECK_SCALE = 0.6;
const PAD = 12;
const GAP = 8;
const EASING = Easing.bezier(0.25, 0.8, 0.25, 1);
/** Quanto resta visibile il messaggio della chat accanto al nome. */
const BUBBLE_MS = 3000;

export interface Bubble {
  id: number;
  text: string;
  /** "sta scrivendo…": resta finché dura, senza scadenza di 3 secondi. */
  typing?: boolean;
  /** Sticker al posto del testo. */
  sticker?: string;
}

/** Un cuore mandato da `from` all'altro giocatore. */
export interface Heart {
  id: number;
  from: PlayerIndex;
}

interface Place {
  x: number; // centro
  y: number;
  rot: number;
  scale: number;
}

interface Layout {
  w: number;
  h: number;
  cardW: number;
  cardH: number;
  oppY: number;
  handY: number;
  pileX: number;
  deckX: number;
  handLeft: number;
  table: { x: number; y: number; w: number; h: number };
}

function computeLayout(w: number, h: number): Layout {
  const cardW = Math.round(Math.min(Math.max(w * 0.18, 52), 96, (h / 6.2) / CARD_ASPECT));
  const cardH = Math.round(cardW * CARD_ASPECT);
  const pileHalf = (cardH * PILE_SCALE) / 2;
  const oppY = PAD + (cardH * OPP_SCALE) / 2;
  const handY = h - PAD - cardH / 2;
  const pileX = PAD + pileHalf + 4;
  const deckX = w - PAD - (cardW * DECK_SCALE) / 2 - 4;
  const tableTop = oppY + (cardH * OPP_SCALE) / 2 + 18;
  const tableBottom = handY - cardH / 2 - 18;
  return {
    w,
    h,
    cardW,
    cardH,
    oppY,
    handY,
    pileX,
    deckX,
    handLeft: pileX + pileHalf + 10,
    table: { x: PAD, y: tableTop, w: w - PAD * 2, h: Math.max(tableBottom - tableTop, cardH) },
  };
}

function tablePlace(L: Layout, index: number, count: number): Place {
  const { table, cardW, cardH } = L;
  const maxRows = Math.max(1, Math.floor((table.h + GAP) / (cardH + GAP)));
  let cols = Math.max(1, Math.floor((table.w + GAP) / (cardW + GAP)));
  if (Math.ceil(count / cols) > maxRows) cols = Math.ceil(count / maxRows);
  const stepX = cols > 1 ? Math.min(cardW + GAP, (table.w - cardW) / (cols - 1)) : 0;
  const rows = Math.ceil(count / cols);
  const r = Math.floor(index / cols);
  const c = index % cols;
  const inRow = Math.min(cols, count - r * cols);
  const rowW = (inRow - 1) * stepX + cardW;
  const totalH = rows * cardH + (rows - 1) * GAP;
  return {
    x: table.x + (table.w - rowW) / 2 + c * stepX + cardW / 2,
    y: table.y + (table.h - totalH) / 2 + r * (cardH + GAP) + cardH / 2,
    rot: 0,
    scale: 1,
  };
}

function pilePlace(L: Layout, mine: boolean): Place {
  return { x: L.pileX, y: mine ? L.handY : L.oppY, rot: 0, scale: PILE_SCALE };
}

// Etichetta del mazzetto (vedi Pile): avatar da 30, poi il conteggio delle carte sotto.
const AVATAR = 30;
const LABEL_H = AVATAR + 1 + 15;

/** Centro dell'avatar accanto al nome: sopra il proprio mazzetto, sotto quello dell'avversario. */
function avatarPlace(L: Layout, mine: boolean): { x: number; y: number } {
  const p = pilePlace(L, mine);
  const w = L.cardW * PILE_SCALE;
  const h = w * CARD_ASPECT;
  const x = p.x - w / 2 - 8 + AVATAR / 2;
  return mine ? { x, y: p.y - h / 2 - 6 - LABEL_H + AVATAR / 2 } : { x, y: p.y + h / 2 + 6 + AVATAR / 2 };
}

function scopaPlace(L: Layout, mine: boolean, k: number): Place {
  const p = pilePlace(L, mine);
  return { ...p, y: p.y + (mine ? -1 : 1) * (6 + k * 7), rot: 90 };
}

/** Il mazzo sta a destra, dalla parte del mazziere. */
const deckY = (L: Layout, dealerIsMe: boolean) => (dealerIsMe ? L.handY : L.oppY);

function spotPlace(L: Layout, spot: Spot, you: PlayerIndex, dealer: PlayerIndex): Place {
  switch (spot.kind) {
    case 'hand': {
      // Centrata sullo schermo, ma senza finire sopra il mazzetto a sinistra.
      const right = L.w - PAD;
      let step = L.cardW + 10;
      if (spot.count > 1) step = Math.min(step, (right - L.handLeft - L.cardW) / (spot.count - 1));
      const width = (spot.count - 1) * step + L.cardW;
      const start = Math.min(Math.max((L.w - width) / 2, L.handLeft), right - width);
      return { x: start + spot.index * step + L.cardW / 2, y: L.handY, rot: 0, scale: 1 };
    }
    case 'opp': {
      const step = L.cardW * OPP_SCALE * 0.75;
      const x0 = L.w / 2 - ((spot.count - 1) * step) / 2;
      const tilt = (spot.index - (spot.count - 1) / 2) * 6;
      return { x: x0 + spot.index * step, y: L.oppY, rot: tilt, scale: OPP_SCALE };
    }
    case 'table':
      return tablePlace(L, spot.index, spot.count);
    case 'stack': {
      const p = tablePlace(L, spot.index, spot.count);
      return { ...p, x: p.x + spot.offset * 4, y: p.y + spot.offset * 5, rot: spot.offset * 2 };
    }
    case 'pile': {
      const mine = spot.owner === you;
      return spot.scopa !== undefined ? scopaPlace(L, mine, spot.scopa) : pilePlace(L, mine);
    }
    case 'deck':
      return { x: L.deckX, y: deckY(L, dealer === you), rot: 0, scale: DECK_SCALE };
    case 'center':
      return {
        x: L.table.x + L.table.w / 2 + spot.dx * L.cardW,
        y: L.table.y + L.table.h / 2 + spot.dy * L.cardW,
        rot: spot.rot,
        scale: 1,
      };
  }
}

type Props = {
  scene: Scene;
  onPressCard?: (card: Card) => void;
  highlighted?: readonly Card[];
  names: [string, string];
  /** Ultimo messaggio della chat di ciascun giocatore (indicizzato per giocatore). */
  bubbles?: Pair<Bubble | null>;
  /** Lasciapassare per sticker e avatar; senza, non si mostrano. */
  stickerToken?: string | null;
  /** Cuori in volo da un avatar all'altro. */
  hearts?: readonly Heart[];
  theme?: TableTheme;
};

export function Board({ scene, onPressCard, highlighted, names, bubbles, stickerToken, hearts, theme = 'classic' }: Props) {
  const stickerSrc = (id: string | null | undefined) => {
    const uri = id && stickerToken ? stickerUri(id, stickerToken) : null;
    return uri ? { uri } : null;
  };
  const [layout, setLayout] = useState<Layout | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!layout || layout.w !== width || layout.h !== height) setLayout(computeLayout(width, height));
  };
  const me = scene.you;
  const opp = other(me);
  // A Natale i nomi stanno in un'etichetta scura: altrimenti sulla neve del bordo non si leggono.
  const framedNames = theme === 'christmas';
  // Dove si trova il 7 di denari in questa scena (per le scintille del settebello).
  const sevenSprite = scene.sprites.find((s) => s.card === SETTEBELLO);
  const settebello = layout && sevenSprite ? spotPlace(layout, sevenSprite.spot, me, scene.dealer) : null;

  return (
    <View style={styles.board} onLayout={onLayout}>
      {layout && (
        <>
          <View
            style={[
              styles.tableFelt,
              {
                left: layout.table.x,
                top: layout.table.y,
                width: layout.table.w,
                height: layout.table.h,
                backgroundColor: TABLE_LOOKS[theme].table,
              },
            ]}
          />
          {theme === 'christmas' && <ChristmasTable area={layout.table} width={layout.w} height={layout.h} />}
          <Deck layout={layout} count={scene.deckCount} mine={scene.dealer === me} />
          <Pile
            layout={layout}
            pile={scene.piles[opp]}
            mine={false}
            name={names[opp]}
            avatar={stickerSrc(avatarFor(names[opp], names[me]))}
            framed={framedNames}
          />
          <Pile
            layout={layout}
            pile={scene.piles[me]}
            mine
            name={names[me]}
            avatar={stickerSrc(avatarFor(names[me], names[opp]))}
            framed={framedNames}
          />
          {scene.sprites.map((sprite) => (
            <SpriteView
              key={sprite.id}
              sprite={sprite}
              layout={layout}
              you={me}
              dealer={scene.dealer}
              highlighted={sprite.card !== null && !!highlighted?.includes(sprite.card)}
              onPress={sprite.card && onPressCard ? () => onPressCard(sprite.card!) : undefined}
            />
          ))}
          {([opp, me] as const).map((p) => {
            const bubble = bubbles?.[p];
            return bubble ? (
              <PileBubble
                framed={framedNames}
                key={p}
                layout={layout}
                mine={p === me}
                name={names[p]}
                bubble={bubble}
                avatar={!!stickerSrc(avatarFor(names[p], names[p === me ? opp : me]))}
                sticker={stickerSrc(bubble.sticker)}
              />
            ) : null;
          })}
          {/* Effetti delle prese speciali: la scopa che spazza, le scintille attorno al settebello. */}
          {theme !== 'christmas' && scene.banner && scene.banner.kind !== 'settebello' && (
            <SweepingBroom key={`broom-${scene.banner.key}`} area={layout.table} />
          )}
          {scene.sleigh && (
            <SantaSleigh
              key={scene.sleigh.key}
              at={spotPlace(layout, scene.sleigh.at, me, scene.dealer)}
              cards={scene.sleigh.cards}
              fromLeft={scene.sleigh.fromLeft}
              width={layout.w}
              cardW={layout.cardW}
            />
          )}
          {scene.banner && scene.banner.kind !== 'scopa' && settebello && (
            <Sparkles key={`sparkles-${scene.banner.key}`} x={settebello.x} y={settebello.y} size={layout.cardW} />
          )}
          {scene.banner && (
            <Animated.View
              key={scene.banner.key}
              entering={ZoomIn.springify().damping(12)}
              exiting={FadeOut.duration(250)}
              pointerEvents="none"
              style={[
                styles.bannerWrap,
                // A Natale la scritta sta in alto, così la slitta all'altezza delle carte si vede tutta.
                { top: layout.table.y, height: theme === 'christmas' ? layout.table.h * 0.4 : layout.table.h, width: layout.w },
              ]}>
              {scene.banner.kind !== 'scopa' && <SettebelloBanner width={layout.w} />}
              {scene.banner.kind !== 'settebello' && <Text style={styles.banner}>SCOPA!</Text>}
            </Animated.View>
          )}
          {hearts?.map((h) => (
            <FlyingHeart
              key={`love-${h.id}`}
              from={avatarPlace(layout, h.from === me)}
              to={avatarPlace(layout, h.from !== me)}
              width={layout.w}
              textBelow={h.from === me}
              haptic={h.from !== me}
            />
          ))}
        </>
      )}
    </View>
  );
}

function SpriteView({
  sprite,
  layout,
  you,
  dealer,
  highlighted,
  onPress,
}: {
  sprite: Sprite;
  layout: Layout;
  you: PlayerIndex;
  dealer: PlayerIndex;
  highlighted: boolean;
  onPress?: () => void;
}) {
  const target = spotPlace(layout, sprite.spot, you, dealer);
  const [initial] = useState(() => ({
    place: sprite.from ? spotPlace(layout, sprite.from, you, dealer) : target,
    face: (sprite.from ? sprite.fromFaceUp ?? sprite.faceUp : sprite.faceUp) ? 1 : 0,
  }));

  const x = useSharedValue(initial.place.x);
  const y = useSharedValue(initial.place.y);
  const rot = useSharedValue(initial.place.rot);
  const scale = useSharedValue(initial.place.scale);
  const face = useSharedValue(initial.face);

  const duration = sprite.duration ?? 320;
  const delay = sprite.delay ?? 0;
  const faceTarget = sprite.faceUp ? 1 : 0;

  useEffect(() => {
    const cfg = { duration, easing: EASING };
    x.set(withDelay(delay, withTiming(target.x, cfg)));
    y.set(withDelay(delay, withTiming(target.y, cfg)));
    rot.set(withDelay(delay, withTiming(target.rot, cfg)));
    scale.set(withDelay(delay, withTiming(target.scale, cfg)));
    face.set(withDelay(delay, withTiming(faceTarget, cfg)));
  }, [target.x, target.y, target.rot, target.scale, faceTarget, duration, delay, x, y, rot, scale, face]);

  const { width, height } = cardBox(layout.cardW);

  const moveStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() - width / 2 },
      { translateY: y.get() - height / 2 },
      { rotate: `${rot.get()}deg` },
      { scale: scale.get() },
      // Giro della carta: si "assottiglia" a metà e cambia faccia.
      { scaleX: Math.max(0.001, Math.abs(interpolate(face.get(), [0, 0.5, 1], [1, 0, 1]))) },
    ],
  }));
  const frontStyle = useAnimatedStyle(() => ({ opacity: face.get() >= 0.5 ? 1 : 0 }));
  const backStyle = useAnimatedStyle(() => ({ opacity: face.get() >= 0.5 ? 0 : 1 }));

  return (
    <Animated.View
      style={[
        styles.sprite,
        sprite.z >= 500 ? styles.shadowLifted : styles.shadow,
        { width, height, zIndex: sprite.z, borderRadius: cardBox(layout.cardW).borderRadius },
        moveStyle,
      ]}>
      <Pressable onPress={onPress} disabled={!onPress} style={StyleSheet.absoluteFill}>
        {sprite.card && (
          <Animated.View style={[StyleSheet.absoluteFill, frontStyle]}>
            <CardFace card={sprite.card} width={layout.cardW} highlighted={highlighted} />
          </Animated.View>
        )}
        <Animated.View style={[StyleSheet.absoluteFill, backStyle]} pointerEvents="none">
          <CardBack width={layout.cardW} />
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

function Deck({ layout, count, mine }: { layout: Layout; count: number; mine: boolean }) {
  if (count === 0) return null;
  const w = layout.cardW * DECK_SCALE;
  const h = w * CARD_ASPECT;
  // Lo spessore segue le carte rimaste: si assottiglia mentre si distribuisce.
  const layers = Math.min(8, Math.ceil(count / 4));
  return (
    <View style={[styles.static, { left: layout.deckX - w / 2, top: deckY(layout, mine) - h / 2 }]} pointerEvents="none">
      {Array.from({ length: layers }, (_, i) => (
        <View key={i} style={{ position: 'absolute', left: -i * 1.5, top: -i * 1.5 }}>
          <CardBack width={w} />
        </View>
      ))}
      <Text style={[styles.countLabel, { top: h + 4, width: w }]}>{count}</Text>
    </View>
  );
}

function Pile({
  layout,
  pile,
  mine,
  name,
  avatar,
  framed,
}: {
  layout: Layout;
  pile: PileInfo;
  mine: boolean;
  name: string;
  avatar: { uri: string } | null;
  /** Nome in un'etichetta scura (tema di Natale). */
  framed: boolean;
}) {
  const p = pilePlace(layout, mine);
  const w = layout.cardW * PILE_SCALE;
  const h = w * CARD_ASPECT;
  // Lo spessore cresce davvero: uno strato ogni 3 carte prese (fino a 12), sfalsati di 1 px.
  const layers = pile.count === 0 ? 0 : Math.min(12, Math.ceil(pile.count / 3));
  return (
    <View style={[styles.static, { left: p.x - w / 2, top: p.y - h / 2, width: w, height: h }]} pointerEvents="none">
      {pile.scope.map((card, k) => {
        const s = scopaPlace(layout, mine, k);
        return (
          <View
            key={card}
            style={{ position: 'absolute', left: 0, top: s.y - p.y, transform: [{ rotate: '90deg' }] }}>
            <CardFace card={card} width={w} />
          </View>
        );
      })}
      {Array.from({ length: layers }, (_, i) => (
        <View key={i} style={[styles.pileLayer, { left: -i, top: -i }]}>
          <CardBack width={w} />
        </View>
      ))}
      {pile.count === 0 && <View style={[styles.emptyPile, cardBox(w)]} />}
      <View style={[styles.pileLabel, mine ? { bottom: h + 6 } : { top: h + 6 }]}>
        <View style={styles.nameRow}>
          {avatar && <Image source={avatar} style={styles.avatar} contentFit="cover" />}
          <Text style={[styles.pileName, framed && styles.pileNameFramed]} numberOfLines={1}>
            {name}
          </Text>
        </View>
        <Text style={styles.pileCount}>
          {pile.count}
          {pile.scope.length > 0 ? `  ★${pile.scope.length}` : ''}
        </Text>
      </View>
    </View>
  );
}

/**
 * Messaggio della chat accanto al nome, sopra le carte. Ricalca la posizione dell'etichetta del
 * mazzetto: il nome invisibile fa da segnaposto, così la nuvoletta parte subito dopo il nome.
 */
function PileBubble({
  layout,
  mine,
  name,
  bubble,
  avatar,
  sticker,
  framed,
}: {
  layout: Layout;
  mine: boolean;
  name: string;
  bubble: Bubble;
  avatar: boolean;
  sticker: { uri: string } | null;
  /** Come l'etichetta del nome nel mazzetto, perché la nuvoletta parta subito dopo. */
  framed: boolean;
}) {
  const p = pilePlace(layout, mine);
  const w = layout.cardW * PILE_SCALE;
  const h = w * CARD_ASPECT;
  const left = p.x - w / 2 - 8;
  return (
    <View style={[styles.static, styles.bubbleLayer, { left: p.x - w / 2, top: p.y - h / 2, width: w, height: h }]} pointerEvents="none">
      {/* Larghezza esplicita: senza, la riga prenderebbe quella del mazzetto e il testo andrebbe a capo. */}
      <View style={[styles.bubbleRow, mine ? { bottom: h + 6 } : { top: h + 6 }, { width: layout.w - left - PAD }]}>
        <View style={styles.spacer}>
          <View style={styles.nameRow}>
            {avatar && <View style={styles.avatar} />}
            <Text style={[styles.pileName, framed && styles.pileNameFramed]} numberOfLines={1}>
              {name}
            </Text>
          </View>
          <Text style={styles.pileCount}>0</Text>
        </View>
        {bubble.typing ? <TypingBubble /> : <SpeechBubble key={bubble.id} text={bubble.text} sticker={sticker} />}
      </View>
    </View>
  );
}

function SpeechBubble({ text, sticker }: { text: string; sticker: { uri: string } | null }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), BUBBLE_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return (
    <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(300)} style={sticker ? null : styles.bubble}>
      {sticker ? (
        <Image source={sticker} style={styles.bubbleSticker} contentFit="contain" />
      ) : (
        <Text style={styles.bubbleText} numberOfLines={3}>
          {text || '[sticker]'}
        </Text>
      )}
    </Animated.View>
  );
}

/** "SETTEBELLO!" dorato che pulsa un paio di volte. La grandezza segue la larghezza dello schermo. */
function SettebelloBanner({ width }: { width: number }) {
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.set(
      withRepeat(withSequence(withTiming(1.15, { duration: 320 }), withTiming(1, { duration: 320 })), 2),
    );
  }, [pulse]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: pulse.get() }] }));
  return (
    <Animated.View style={[styles.settebelloWrap, style]}>
      <Text style={styles.settebelloCoin}>🪙</Text>
      <Text style={[styles.settebello, { fontSize: Math.min(44, width / 8.5) }]}>SETTEBELLO!</Text>
    </Animated.View>
  );
}

function TypingBubble() {
  const [dots, setDots] = useState(1);
  useEffect(() => {
    const timer = setInterval(() => setDots((d) => (d % 3) + 1), 400);
    return () => clearInterval(timer);
  }, []);
  return (
    <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(200)} style={styles.bubble}>
      <Text style={[styles.bubbleText, styles.typingText]}>sta scrivendo{'.'.repeat(dots)}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  board: { flex: 1 },
  tableFelt: {
    position: 'absolute',
    borderRadius: 22,
    // Area di gioco un po' più scura del panno (colore dal tema), con l'ombra ai bordi per dare profondità.
    borderWidth: 1,
    borderColor: '#FFFFFF14',
    boxShadow: 'inset 0 0 36px rgba(0, 0, 0, 0.5)',
  },
  sprite: { position: 'absolute', left: 0, top: 0 },
  // Ombre morbide: più marcate per le carte in volo (sollevate dal tavolo).
  shadow: { boxShadow: '0 3px 8px rgba(0, 0, 0, 0.3)' },
  shadowLifted: { boxShadow: '0 10px 20px rgba(0, 0, 0, 0.45)' },
  static: { position: 'absolute' },
  countLabel: { position: 'absolute', textAlign: 'center', color: Table.feltTextMuted, fontSize: 12, fontWeight: 700 },
  pileLayer: { position: 'absolute', boxShadow: '1px 1px 2px rgba(0, 0, 0, 0.35)', borderRadius: 4 },
  emptyPile: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#FFFFFF40', backgroundColor: 'transparent' },
  pileLabel: { position: 'absolute', left: -8, width: 130, gap: 1 },
  pileNameFramed: { backgroundColor: 'rgba(70, 4, 16, 0.75)', paddingHorizontal: 5, borderRadius: 6, overflow: 'hidden' },
  pileName: {
    color: Table.feltText,
    fontSize: 12,
    fontWeight: 700,
    flexShrink: 1,
    // Leggibile anche sopra la neve del tema di Natale.
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, borderWidth: 1.5, borderColor: Table.cardFace, backgroundColor: Table.feltDark },
  pileCount: { color: Table.accent, fontSize: 12, fontWeight: 800 },
  bubbleLayer: { zIndex: 950 },
  bubbleRow: { position: 'absolute', left: -8, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  spacer: { opacity: 0, gap: 1 },
  bubble: {
    flexShrink: 1,
    maxWidth: 220,
    backgroundColor: Table.cardFace,
    borderRadius: 14,
    borderTopLeftRadius: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  bubbleText: { color: '#2B2100', fontSize: 14, fontWeight: 600 },
  bubbleSticker: { width: 56, height: 56 },
  typingText: { fontStyle: 'italic', color: '#6B5E3A', minWidth: 100 },
  bannerWrap: { position: 'absolute', left: 0, alignItems: 'center', justifyContent: 'center', zIndex: 1000, gap: 4 },
  settebelloWrap: { alignItems: 'center' },
  settebelloCoin: { fontSize: 34 },
  settebello: {
    color: '#FFD54A',
    fontSize: 44,
    fontWeight: 900,
    letterSpacing: 1,
    textShadowColor: '#7A4A00',
    textShadowRadius: 12,
    textShadowOffset: { width: 0, height: 3 },
  },
  banner: {
    color: Table.accent,
    fontSize: 56,
    fontWeight: 900,
    letterSpacing: 2,
    textShadowColor: '#000000C0',
    textShadowRadius: 10,
    textShadowOffset: { width: 0, height: 2 },
  },
});
