import type {
  AnswerGroup,
  Player,
  PromptCategory,
  RevealedAnswer,
  UnanimousHistoryItem,
  UnanimousSettings,
  UnanimousState,
} from '../../../shared/types.js';
import { pickRandomPrompt } from './prompts.js';

export interface InternalUnanimousData {
  phase: 'answering' | 'revealed';
  round: number;
  streak: number;
  bestStreak: number;
  totalMatches: number;
  prompt: string;
  promptCategoryLabel: string;
  isCustomPrompt: boolean;
  promptAuthorName?: string;
  answers: Map<string, string>; // playerId -> text
  revealedAnswers?: RevealedAnswer[];
  groups?: AnswerGroup[];
  autoMatched?: boolean;
  verdict: 'pending' | 'matched' | 'mismatched';
  history: UnanimousHistoryItem[];
  usedPrompts: Set<string>;
}

/**
 * 日本語の表記ゆれをある程度吸収して比較するための正規化
 * - 全角英数・スペース → 半角
 * - カタカナ → ひらがな
 * - 前後・中間の空白や記号を削除、小文字化
 */
export function normalizeAnswer(input: string): string {
  const trimmed = input.trim();
  // 全角英数字・記号を半角に
  const half = trimmed.replace(/[！-～]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
  );
  // カタカナをひらがなに
  const hiragana = half.replace(/[\u30a1-\u30f6]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
  // 空白・句読点・長音以外の軽い記号を除去して小文字化
  return hiragana
    .replace(/[\s　・、。,.!！?？「」『』()（）]/g, '')
    .toLowerCase();
}

export function createInitialUnanimousData(
  settings: UnanimousSettings,
  customPrompt?: { text: string; authorName: string }
): InternalUnanimousData {
  const usedPrompts = new Set<string>();
  const firstPrompt = customPrompt
    ? { text: customPrompt.text.trim(), categoryLabel: 'カスタムお題' }
    : pickRandomPrompt(settings.category, usedPrompts);

  return {
    phase: 'answering',
    round: 1,
    streak: 0,
    bestStreak: 0,
    totalMatches: 0,
    prompt: firstPrompt.text,
    promptCategoryLabel: firstPrompt.categoryLabel,
    isCustomPrompt: Boolean(customPrompt),
    promptAuthorName: customPrompt?.authorName,
    answers: new Map(),
    verdict: 'pending',
    history: [],
    usedPrompts,
  };
}

export function revealRound(
  data: InternalUnanimousData,
  players: Player[]
): void {
  if (data.phase === 'revealed') return;

  const activePlayers = players.filter((p) => p.connected || data.answers.has(p.id));
  const groupMap = new Map<string, AnswerGroup>();
  const rawEntries: {
    player: Player;
    text: string;
    normalized: string;
  }[] = [];

  for (const player of activePlayers) {
    const rawText = (data.answers.get(player.id) ?? '').trim();
    const displayText = rawText.length > 0 ? rawText : '（未回答）';
    const normalized = rawText.length > 0 ? normalizeAnswer(rawText) : '__empty__';
    rawEntries.push({ player, text: displayText, normalized });

    const existing = groupMap.get(normalized);
    if (existing) {
      existing.playerIds.push(player.id);
    } else {
      groupMap.set(normalized, {
        normalized,
        displayAnswer: displayText,
        playerIds: [player.id],
      });
    }
  }

  // 人数が多い順にグループを並べる
  const groups = Array.from(groupMap.values()).sort(
    (a, b) => b.playerIds.length - a.playerIds.length
  );

  const groupIndexMap = new Map<string, number>();
  groups.forEach((g, idx) => groupIndexMap.set(g.normalized, idx));

  const revealedAnswers: RevealedAnswer[] = rawEntries
    .map(({ player, text, normalized }) => ({
      playerId: player.id,
      playerName: player.name,
      avatar: player.avatar,
      color: player.color,
      text,
      groupIndex: groupIndexMap.get(normalized) ?? 0,
    }))
    .sort((a, b) => a.groupIndex - b.groupIndex);

  const nonEmptyEntries = rawEntries.filter((e) => e.normalized !== '__empty__');
  const allAnswered = nonEmptyEntries.length === rawEntries.length && rawEntries.length > 0;
  const autoMatched = allAnswered && groups.length === 1;

  data.phase = 'revealed';
  data.revealedAnswers = revealedAnswers;
  data.groups = groups;
  data.autoMatched = autoMatched;

  if (autoMatched) {
    applyVerdict(data, 'matched');
  } else {
    data.verdict = 'pending';
  }
}

export function applyVerdict(
  data: InternalUnanimousData,
  verdict: 'matched' | 'mismatched'
): void {
  if (data.phase !== 'revealed') return;
  if (data.verdict === verdict) return;

  // すでにこのラウンドの履歴が確定済みだった場合は上書き更新する
  const existingIdx = data.history.findIndex((h) => h.round === data.round);
  if (existingIdx !== -1) {
    // 一旦巻き戻して再計算する代わりに履歴の matched を更新し、全履歴から連続数を再集計
    data.history[existingIdx].matched = verdict === 'matched';
  } else {
    data.history.unshift({
      round: data.round,
      prompt: data.prompt,
      categoryLabel: data.promptCategoryLabel,
      matched: verdict === 'matched',
      answers: (data.revealedAnswers ?? []).map((a) => ({
        playerId: a.playerId,
        playerName: a.playerName,
        avatar: a.avatar,
        color: a.color,
        text: a.text,
      })),
    });
    if (data.history.length > 30) {
      data.history = data.history.slice(0, 30);
    }
  }

  data.verdict = verdict;
  recalculateStats(data);
}

function recalculateStats(data: InternalUnanimousData): void {
  // history は新しい順 (unshift) なので古い順にたどる
  const ordered = [...data.history].reverse();
  let currentStreak = 0;
  let best = 0;
  let total = 0;
  for (const item of ordered) {
    if (item.matched) {
      currentStreak += 1;
      total += 1;
      if (currentStreak > best) best = currentStreak;
    } else {
      currentStreak = 0;
    }
  }
  data.streak = currentStreak;
  data.bestStreak = Math.max(data.bestStreak, best);
  data.totalMatches = total;
}

export function startNextRound(
  data: InternalUnanimousData,
  category: PromptCategory,
  customPrompt?: { text: string; authorName: string }
): void {
  // まだ pending のまま次へ進む場合は不一致として確定しておく
  if (data.phase === 'revealed' && data.verdict === 'pending') {
    applyVerdict(data, 'mismatched');
  }

  const nextPrompt = customPrompt
    ? { text: customPrompt.text.trim(), categoryLabel: 'カスタムお題' }
    : pickRandomPrompt(category, data.usedPrompts);

  data.round += 1;
  data.phase = 'answering';
  data.prompt = nextPrompt.text;
  data.promptCategoryLabel = nextPrompt.categoryLabel;
  data.isCustomPrompt = Boolean(customPrompt);
  data.promptAuthorName = customPrompt?.authorName;
  data.answers = new Map();
  data.revealedAnswers = undefined;
  data.groups = undefined;
  data.autoMatched = undefined;
  data.verdict = 'pending';
}

export function skipPrompt(
  data: InternalUnanimousData,
  category: PromptCategory,
  customPrompt?: { text: string; authorName: string }
): void {
  if (data.phase !== 'answering') return;

  const nextPrompt = customPrompt
    ? { text: customPrompt.text.trim(), categoryLabel: 'カスタムお題' }
    : pickRandomPrompt(category, data.usedPrompts);

  data.prompt = nextPrompt.text;
  data.promptCategoryLabel = nextPrompt.categoryLabel;
  data.isCustomPrompt = Boolean(customPrompt);
  data.promptAuthorName = customPrompt?.authorName;
  data.answers = new Map();
}

export function serializeUnanimousForPlayer(
  data: InternalUnanimousData,
  playerId: string
): UnanimousState {
  return {
    phase: data.phase,
    round: data.round,
    streak: data.streak,
    bestStreak: data.bestStreak,
    totalMatches: data.totalMatches,
    prompt: data.prompt,
    promptCategoryLabel: data.promptCategoryLabel,
    isCustomPrompt: data.isCustomPrompt,
    promptAuthorName: data.promptAuthorName,
    submittedPlayerIds: Array.from(data.answers.keys()),
    myAnswer: data.answers.get(playerId),
    revealedAnswers: data.phase === 'revealed' ? data.revealedAnswers : undefined,
    groups: data.phase === 'revealed' ? data.groups : undefined,
    autoMatched: data.phase === 'revealed' ? data.autoMatched : undefined,
    verdict: data.verdict,
    history: data.history,
  };
}
