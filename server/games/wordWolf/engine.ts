import type {
  Player,
  WordWolfSettings,
  WordWolfState,
  WordWolfVoteResult,
} from '../../../shared/types.js';
import { pickRandomWordPair } from './pairs.js';

export interface InternalWordWolfData {
  phase: 'discussing' | 'voting' | 'result';
  participantIds: string[];
  citizenWord: string;
  wolfWord: string;
  categoryLabel: string;
  wolfPlayerIds: Set<string>;
  /** 残り秒数とタイマー管理 */
  remainingSec: number;
  timerPaused: boolean;
  /** 投票管理 */
  isRunoff: boolean;
  candidateIds: string[];
  votes: Map<string, string>; // voterId -> targetId
  /** 結果 */
  eliminatedPlayerId: string | null;
  winner?: 'citizens' | 'wolves';
  voteResults?: WordWolfVoteResult[];
  usedKeys: Set<string>;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createInitialWordWolfData(
  players: Player[],
  settings: WordWolfSettings,
  prevUsedKeys?: Set<string>
): InternalWordWolfData {
  const onlinePlayers = players.filter((p) => p.connected);
  const participantIds = onlinePlayers.map((p) => p.id);

  const usedKeys = prevUsedKeys ?? new Set<string>();
  const pair = pickRandomWordPair(settings.category, usedKeys);

  // ウルフの人数は必ず全体の半数未満にする
  const maxWolves = Math.max(1, Math.floor((participantIds.length - 1) / 2));
  const actualWolfCount = Math.min(settings.wolfCount, maxWolves);

  const shuffledIds = shuffle(participantIds);
  const wolfPlayerIds = new Set(shuffledIds.slice(0, actualWolfCount));

  return {
    phase: 'discussing',
    participantIds,
    citizenWord: pair.citizenWord,
    wolfWord: pair.wolfWord,
    categoryLabel: pair.categoryLabel,
    wolfPlayerIds,
    remainingSec: settings.durationSec,
    timerPaused: false,
    isRunoff: false,
    candidateIds: [...participantIds],
    votes: new Map(),
    eliminatedPlayerId: null,
    usedKeys,
  };
}

export function tickWordWolfTimer(data: InternalWordWolfData): boolean {
  if (data.phase !== 'discussing' || data.timerPaused) return false;
  if (data.remainingSec > 0) {
    data.remainingSec -= 1;
    if (data.remainingSec === 0) {
      data.phase = 'voting';
      data.isRunoff = false;
      data.candidateIds = [...data.participantIds];
      data.votes.clear();
    }
    return true;
  }
  return false;
}

export function extendWordWolfTimer(data: InternalWordWolfData, addSec: number): void {
  if (data.phase !== 'discussing') return;
  data.remainingSec = Math.min(900, data.remainingSec + addSec);
}

export function toggleWordWolfPause(data: InternalWordWolfData): void {
  if (data.phase !== 'discussing') return;
  data.timerPaused = !data.timerPaused;
}

export function moveToVoting(data: InternalWordWolfData): void {
  if (data.phase !== 'discussing') return;
  data.phase = 'voting';
  data.isRunoff = false;
  data.candidateIds = [...data.participantIds];
  data.votes.clear();
}

export function castWordWolfVote(
  data: InternalWordWolfData,
  voterId: string,
  targetId: string,
  players: Player[]
): { error?: string } {
  if (data.phase !== 'voting') {
    return { error: '現在は投票フェーズではありません。' };
  }
  if (!data.participantIds.includes(voterId)) {
    return { error: '今回の参加者ではないため投票できません。' };
  }
  if (!data.candidateIds.includes(targetId)) {
    return { error: '投票対象が正しくありません。' };
  }
  if (voterId === targetId && data.candidateIds.length > 1) {
    return { error: '自分自身には投票できません。' };
  }

  data.votes.set(voterId, targetId);

  const onlineParticipants = players.filter(
    (p) => p.connected && data.participantIds.includes(p.id)
  );
  const allVoted =
    onlineParticipants.length > 0 &&
    onlineParticipants.every((p) => data.votes.has(p.id));

  if (allVoted) {
    tallyVotes(data, players);
  }
  return {};
}

export function tallyVotes(data: InternalWordWolfData, players: Player[]): void {
  if (data.phase !== 'voting') return;
  const playerMap = new Map(players.map((p) => [p.id, p]));

  const countMap = new Map<string, string[]>();
  for (const cid of data.candidateIds) {
    countMap.set(cid, []);
  }
  for (const [voterId, targetId] of data.votes.entries()) {
    const list = countMap.get(targetId);
    if (list) list.push(voterId);
  }

  const results: WordWolfVoteResult[] = Array.from(countMap.entries())
    .map(([targetId, voterIds]) => {
      const target = playerMap.get(targetId);
      return {
        targetId,
        targetName: target?.name ?? 'プレイヤー',
        targetAvatar: target?.avatar ?? '🙂',
        count: voterIds.length,
        voterNames: voterIds.map((vid) => playerMap.get(vid)?.name ?? 'プレイヤー'),
      };
    })
    .sort((a, b) => b.count - a.count);

  const topCount = results[0]?.count ?? 0;
  const topCandidates = results.filter((r) => r.count === topCount && topCount > 0);

  // 同票かつ初回投票なら決選投票へ
  if (!data.isRunoff && topCandidates.length > 1) {
    data.isRunoff = true;
    data.candidateIds = topCandidates.map((c) => c.targetId);
    data.votes.clear();
    return;
  }

  data.voteResults = results;

  if (topCandidates.length === 1) {
    const eliminatedId = topCandidates[0].targetId;
    data.eliminatedPlayerId = eliminatedId;
    data.winner = data.wolfPlayerIds.has(eliminatedId) ? 'citizens' : 'wolves';
  } else {
    // 決選投票でも引き分け or 0票 → ウルフの逃げ切り勝利
    data.eliminatedPlayerId = null;
    data.winner = 'wolves';
  }

  data.phase = 'result';
}

export function serializeWordWolfForPlayer(
  data: InternalWordWolfData,
  players: Player[],
  viewerId: string
): WordWolfState {
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const isParticipant = data.participantIds.includes(viewerId);
  const myWord = isParticipant
    ? data.wolfPlayerIds.has(viewerId)
      ? data.wolfWord
      : data.citizenWord
    : '（観戦中）';

  const base: WordWolfState = {
    phase: data.phase,
    myWord,
    categoryLabel: data.categoryLabel,
    wolfCount: data.wolfPlayerIds.size,
    remainingSec: data.remainingSec,
    timerPaused: data.timerPaused,
    isRunoff: data.isRunoff,
    candidateIds: data.candidateIds,
    votedPlayerIds: Array.from(data.votes.keys()),
    myVoteTargetId: data.votes.get(viewerId),
  };

  if (data.phase === 'result') {
    base.citizenWord = data.citizenWord;
    base.wolfWord = data.wolfWord;
    base.wolfPlayerIds = Array.from(data.wolfPlayerIds);
    base.eliminatedPlayerId = data.eliminatedPlayerId;
    base.winner = data.winner;
    base.voteResults = data.voteResults;
    base.playerWords = data.participantIds.map((pid) => {
      const p = playerMap.get(pid);
      const isWolf = data.wolfPlayerIds.has(pid);
      return {
        playerId: pid,
        playerName: p?.name ?? 'プレイヤー',
        avatar: p?.avatar ?? '🙂',
        color: p?.color ?? '#94A3B8',
        word: isWolf ? data.wolfWord : data.citizenWord,
        isWolf,
      };
    });
  }

  return base;
}
