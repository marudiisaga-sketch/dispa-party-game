import type {
  CardSuit,
  DaifugoPlayerView,
  DaifugoSettings,
  DaifugoState,
  DaifugoTablePlay,
  Player,
  PlayingCard,
} from '../../../shared/types.js';
import { validateDaifugoPlay } from '../../../shared/daifugoRules.js';

export interface InternalDaifugoData {
  phase: 'playing' | 'result';
  settings: DaifugoSettings;
  seatOrder: string[];
  hands: Map<string, PlayingCard[]>;
  currentTurnIndex: number;
  table: DaifugoTablePlay | null;
  lastPlayedPlayerId: string | null;
  passedIds: Set<string>;
  finishedOrder: string[];
  isRevolution: boolean;
  lastActionText: string;
}

const SUITS: Exclude<CardSuit, 'joker'>[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const RANK_LABELS: Record<number, string> = {
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
  15: '2',
};

function createDeck(): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of SUITS) {
    for (let rank = 3; rank <= 15; rank++) {
      deck.push({
        id: `${suit}_${rank}`,
        suit,
        rank,
        label: RANK_LABELS[rank],
      });
    }
  }
  deck.push({ id: 'joker_1', suit: 'joker', rank: 16, label: 'JOKER' });
  deck.push({ id: 'joker_2', suit: 'joker', rank: 16, label: 'JOKER' });
  return deck;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sortHand(cards: PlayingCard[], isRevolution: boolean): PlayingCard[] {
  return [...cards].sort((a, b) => {
    if (a.rank === b.rank) return a.suit.localeCompare(b.suit);
    if (a.rank === 16) return 1;
    if (b.rank === 16) return -1;
    return isRevolution ? b.rank - a.rank : a.rank - b.rank;
  });
}

function getRankTitle(order: number, total: number): string {
  if (order === 1) return '👑 大富豪';
  if (order === total) return '🥔 大貧民';
  if (total >= 4 && order === 2) return '💎 富豪';
  if (total >= 4 && order === total - 1) return '🍃 貧民';
  return '🙂 平民';
}

export function createInitialDaifugoData(
  players: Player[],
  settings: DaifugoSettings
): InternalDaifugoData {
  const onlineIds = players.filter((p) => p.connected).map((p) => p.id).slice(0, 6);
  const seatOrder = shuffle(onlineIds);
  const deck = shuffle(createDeck());

  const hands = new Map<string, PlayingCard[]>();
  seatOrder.forEach((id) => hands.set(id, []));

  deck.forEach((card, idx) => {
    const pid = seatOrder[idx % seatOrder.length];
    hands.get(pid)!.push(card);
  });

  // ダイヤ3を持っている人から開始（なければ先頭）
  let startIdx = 0;
  seatOrder.forEach((pid, idx) => {
    const sorted = sortHand(hands.get(pid)!, false);
    hands.set(pid, sorted);
    if (sorted.some((c) => c.id === 'diamonds_3')) {
      startIdx = idx;
    }
  });

  const starterName =
    players.find((p) => p.id === seatOrder[startIdx])?.name ?? 'プレイヤー';

  return {
    phase: 'playing',
    settings,
    seatOrder,
    hands,
    currentTurnIndex: startIdx,
    table: null,
    lastPlayedPlayerId: null,
    passedIds: new Set(),
    finishedOrder: [],
    isRevolution: false,
    lastActionText: `🃏 ゲームスタート！${starterName} さんのターンです`,
  };
}

function getActiveSeats(data: InternalDaifugoData): string[] {
  return data.seatOrder.filter((id) => !data.finishedOrder.includes(id));
}

function findNextTurnIndex(
  data: InternalDaifugoData,
  fromIndex: number,
  skipPassed: boolean
): number {
  const len = data.seatOrder.length;
  for (let step = 1; step <= len; step++) {
    const idx = (fromIndex + step) % len;
    const pid = data.seatOrder[idx];
    if (data.finishedOrder.includes(pid)) continue;
    if (skipPassed && data.passedIds.has(pid)) continue;
    return idx;
  }
  return fromIndex;
}

export function playDaifugoCards(
  data: InternalDaifugoData,
  playerId: string,
  cardIds: string[],
  players: Player[]
): { error?: string } {
  if (data.phase !== 'playing') return { error: 'ゲームは終了しています。' };
  const currentPid = data.seatOrder[data.currentTurnIndex];
  if (currentPid !== playerId) return { error: '今はあなたのターンではありません。' };

  const hand = data.hands.get(playerId) ?? [];
  const selected: PlayingCard[] = [];
  const seen = new Set<string>();
  for (const cid of cardIds) {
    if (seen.has(cid)) continue;
    seen.add(cid);
    const card = hand.find((c) => c.id === cid);
    if (!card) return { error: '手札にないカードが含まれています。' };
    selected.push(card);
  }

  const check = validateDaifugoPlay(
    selected,
    data.table,
    data.isRevolution,
    data.settings.enable8Cut,
    data.settings.enableRevolution
  );
  if (!check.valid) {
    return { error: check.reason || 'そのカードは出せません。' };
  }

  const playerName = players.find((p) => p.id === playerId)?.name ?? 'プレイヤー';

  // 手札から削除
  const remainingHand = hand.filter((c) => !seen.has(c.id));
  data.hands.set(playerId, remainingHand);

  if (check.triggersRevolution) {
    data.isRevolution = !data.isRevolution;
    // 全員の手札を新しい強さ順でソートし直す
    for (const [pid, h] of data.hands.entries()) {
      data.hands.set(pid, sortHand(h, data.isRevolution));
    }
  }

  data.table = {
    playerId,
    playerName,
    cards: selected,
    effectiveRank: check.effectiveRank,
    count: selected.length,
    isSingleJoker: check.isSingleJoker,
  };
  data.lastPlayedPlayerId = playerId;
  data.passedIds.clear();

  const effects: string[] = [];
  if (check.triggersRevolution) {
    effects.push(data.isRevolution ? '⚡革命発生！' : '⚡革命返し！');
  }
  if (check.isSpade3Return) {
    effects.push('♠3返し！場が流れました！');
  } else if (check.triggers8Cut) {
    effects.push('🔥8切り！場が流れました！');
  }

  // 上がりチェック
  const justFinished = remainingHand.length === 0;
  if (justFinished) {
    data.finishedOrder.push(playerId);
    const title = getRankTitle(data.finishedOrder.length, data.seatOrder.length);
    effects.push(`🎉 ${playerName} さんが上がり！（${title}）`);
  }

  const active = getActiveSeats(data);
  if (active.length <= 1) {
    if (active.length === 1) {
      data.finishedOrder.push(active[0]);
    }
    data.phase = 'result';
    data.lastActionText =
      effects.join(' ') || `🎉 ${playerName} さんが上がって決着！`;
    return {};
  }

  if (check.triggers8Cut || check.isSpade3Return) {
    data.table = null;
    data.lastPlayedPlayerId = null;
    data.passedIds.clear();
    if (justFinished) {
      data.currentTurnIndex = findNextTurnIndex(data, data.currentTurnIndex, false);
    }
    // 上がっていなければもう一度自分のターン！
  } else {
    data.currentTurnIndex = findNextTurnIndex(data, data.currentTurnIndex, true);
  }

  const labels = selected.map((c) => c.label).join('・');
  data.lastActionText =
    effects.length > 0
      ? `${playerName} が [${labels}] を出しました！ ${effects.join(' ')}`
      : `${playerName} が [${labels}] を出しました`;

  return {};
}

export function passDaifugoTurn(
  data: InternalDaifugoData,
  playerId: string,
  players: Player[]
): { error?: string } {
  if (data.phase !== 'playing') return { error: 'ゲームは終了しています。' };
  const currentPid = data.seatOrder[data.currentTurnIndex];
  if (currentPid !== playerId) return { error: '今はあなたのターンではありません。' };
  if (!data.table) {
    return { error: '場にカードがないので好きなカードを出してください！' };
  }

  const playerName = players.find((p) => p.id === playerId)?.name ?? 'プレイヤー';
  data.passedIds.add(playerId);

  const active = getActiveSeats(data);
  // 最後に出した人（まだ残っている場合）以外の全員がパス、または全員がパスしたら場が流れる
  const remainingNotPassed = active.filter(
    (pid) => !data.passedIds.has(pid) && pid !== data.lastPlayedPlayerId
  );

  if (remainingNotPassed.length === 0) {
    // 場流し！
    const ownerId = data.lastPlayedPlayerId;
    data.table = null;
    data.passedIds.clear();
    data.lastPlayedPlayerId = null;

    if (ownerId && !data.finishedOrder.includes(ownerId)) {
      data.currentTurnIndex = data.seatOrder.indexOf(ownerId);
      const ownerName = players.find((p) => p.id === ownerId)?.name ?? 'プレイヤー';
      data.lastActionText = `💨 ${playerName} がパス → 場が流れて ${ownerName} の親番！`;
    } else {
      data.currentTurnIndex = findNextTurnIndex(data, data.currentTurnIndex, false);
      const nextPid = data.seatOrder[data.currentTurnIndex];
      const nextName = players.find((p) => p.id === nextPid)?.name ?? 'プレイヤー';
      data.lastActionText = `💨 ${playerName} がパス → 場が流れて ${nextName} の親番！`;
    }
  } else {
    data.currentTurnIndex = findNextTurnIndex(data, data.currentTurnIndex, true);
    data.lastActionText = `💨 ${playerName} はパスしました`;
  }

  return {};
}

export function serializeDaifugoForPlayer(
  data: InternalDaifugoData,
  players: Player[],
  viewerId: string
): DaifugoState {
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const total = data.seatOrder.length;

  const viewPlayers: DaifugoPlayerView[] = data.seatOrder.map((pid) => {
    const p = playerMap.get(pid);
    const finIdx = data.finishedOrder.indexOf(pid);
    const rankOrder = finIdx >= 0 ? finIdx + 1 : undefined;
    return {
      playerId: pid,
      playerName: p?.name ?? 'プレイヤー',
      avatar: p?.avatar ?? '🙂',
      color: p?.color ?? '#94A3B8',
      cardCount: data.hands.get(pid)?.length ?? 0,
      passed: data.passedIds.has(pid),
      rankOrder,
      rankTitle: rankOrder ? getRankTitle(rankOrder, total) : undefined,
    };
  });

  return {
    phase: data.phase,
    players: viewPlayers,
    currentTurnPlayerId: data.seatOrder[data.currentTurnIndex] ?? '',
    myHand: data.hands.get(viewerId) ?? [],
    table: data.table,
    isRevolution: data.isRevolution,
    lastActionText: data.lastActionText,
    enable8Cut: data.settings.enable8Cut,
    enableRevolution: data.settings.enableRevolution,
  };
}
