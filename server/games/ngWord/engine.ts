import type {
  NgWordMode,
  NgWordPlayerView,
  NgWordSettings,
  NgWordState,
  Player,
} from '../../../shared/types.js';
import { pickRandomNgWords, pickRandomTopic } from './words.js';

export interface InternalNgWordData {
  phase: 'setup' | 'playing' | 'result';
  mode: NgWordMode;
  topic: string;
  /** 対象プレイヤーIDの順序 */
  participantIds: string[];
  /** custom モード用: authorPlayerId -> targetPlayerId */
  assignMap: Map<string, string>;
  /** custom モード用: authorPlayerId -> 入力完了 */
  setupDoneIds: Set<string>;
  /** targetPlayerId -> NGワード */
  words: Map<string, string>;
  /** targetPlayerId -> アウトになった順番 (1, 2, ...) */
  eliminatedOrder: Map<string, number>;
  eliminationCounter: number;
  winnerIds: string[];
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createInitialNgWordData(
  players: Player[],
  settings: NgWordSettings
): InternalNgWordData {
  const onlinePlayers = players.filter((p) => p.connected);
  const participantIds = onlinePlayers.map((p) => p.id);
  const topic = pickRandomTopic();

  if (settings.mode === 'custom') {
    // ランダムな円環を作って「必ず自分以外の誰か」を担当する
    const ring = shuffle(participantIds);
    const assignMap = new Map<string, string>();
    for (let i = 0; i < ring.length; i++) {
      const author = ring[i];
      const target = ring[(i + 1) % ring.length];
      assignMap.set(author, target);
    }

    return {
      phase: 'setup',
      mode: 'custom',
      topic,
      participantIds,
      assignMap,
      setupDoneIds: new Set(),
      words: new Map(),
      eliminatedOrder: new Map(),
      eliminationCounter: 0,
      winnerIds: [],
    };
  }

  // auto モード：全員にランダムなNGワードを配布してすぐ開始
  const picked = pickRandomNgWords(participantIds.length);
  const words = new Map<string, string>();
  participantIds.forEach((pid, idx) => {
    words.set(pid, picked[idx]);
  });

  return {
    phase: 'playing',
    mode: 'auto',
    topic,
    participantIds,
    assignMap: new Map(),
    setupDoneIds: new Set(),
    words,
    eliminatedOrder: new Map(),
    eliminationCounter: 0,
    winnerIds: [],
  };
}

export function submitCustomNgWord(
  data: InternalNgWordData,
  authorId: string,
  rawWord: string
): { error?: string } {
  if (data.phase !== 'setup') {
    return { error: 'すでに入力フェーズは終了しています。' };
  }
  const targetId = data.assignMap.get(authorId);
  if (!targetId) {
    return { error: 'あなたは今回の参加者ではありません。' };
  }
  const word = rawWord.trim().slice(0, 20);
  if (!word) {
    return { error: 'NGワードを入力してください。' };
  }

  data.words.set(targetId, word);
  data.setupDoneIds.add(authorId);

  // 全員分が揃ったらプレイ開始
  if (data.setupDoneIds.size >= data.assignMap.size) {
    data.phase = 'playing';
  }
  return {};
}

export function forceStartFromSetup(data: InternalNgWordData): void {
  if (data.phase !== 'setup') return;
  const fallbackWords = pickRandomNgWords(data.participantIds.length);
  data.participantIds.forEach((pid, idx) => {
    if (!data.words.has(pid)) {
      data.words.set(pid, fallbackWords[idx]);
    }
  });
  data.phase = 'playing';
}

export function togglePlayerElimination(
  data: InternalNgWordData,
  targetPlayerId: string
): void {
  if (data.phase !== 'playing') return;
  if (!data.participantIds.includes(targetPlayerId)) return;

  if (data.eliminatedOrder.has(targetPlayerId)) {
    data.eliminatedOrder.delete(targetPlayerId);
  } else {
    data.eliminationCounter += 1;
    data.eliminatedOrder.set(targetPlayerId, data.eliminationCounter);
  }

  const survivors = data.participantIds.filter(
    (pid) => !data.eliminatedOrder.has(pid)
  );
  // 参加者が2人以上いて、生き残りが1人以下になったら自動決着
  if (data.participantIds.length >= 2 && survivors.length <= 1) {
    finishNgWordGame(data);
  }
}

export function finishNgWordGame(data: InternalNgWordData): void {
  if (data.phase === 'result') return;
  const survivors = data.participantIds.filter(
    (pid) => !data.eliminatedOrder.has(pid)
  );
  data.winnerIds = survivors;
  data.phase = 'result';
}

export function changeNgTopic(data: InternalNgWordData): void {
  data.topic = pickRandomTopic(data.topic);
}

export function serializeNgWordForPlayer(
  data: InternalNgWordData,
  players: Player[],
  viewerId: string
): NgWordState {
  const playerMap = new Map(players.map((p) => [p.id, p]));

  const targetId = data.assignMap.get(viewerId);
  const targetPlayer = targetId ? playerMap.get(targetId) : undefined;

  const entries: NgWordPlayerView[] = data.participantIds.map((pid) => {
    const p = playerMap.get(pid);
    const eliminated = data.eliminatedOrder.has(pid);
    const order = data.eliminatedOrder.get(pid);

    // 重要：自分のNGワードは「生存中のプレイフェーズ」は絶対に送らない！
    const canSeeWord =
      data.phase === 'result' || pid !== viewerId || eliminated;

    return {
      playerId: pid,
      playerName: p?.name ?? 'プレイヤー',
      avatar: p?.avatar ?? '🙂',
      color: p?.color ?? '#94A3B8',
      word: canSeeWord ? (data.words.get(pid) ?? null) : null,
      eliminated,
      eliminatedOrder: order,
    };
  });

  return {
    phase: data.phase,
    mode: data.mode,
    topic: data.topic,
    assignTargetPlayerId: targetId,
    assignTargetName: targetPlayer?.name,
    assignTargetAvatar: targetPlayer?.avatar,
    setupDonePlayerIds: Array.from(data.setupDoneIds),
    entries,
    winnerIds: data.winnerIds,
  };
}
