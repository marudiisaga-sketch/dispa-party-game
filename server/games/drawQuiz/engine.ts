import type {
  DrawQuizGuessMessage,
  DrawQuizScoreEntry,
  DrawQuizSettings,
  DrawQuizState,
  DrawStroke,
  Player,
} from '../../../shared/types.js';
import { normalizeAnswer } from '../unanimous/engine.js';
import { pickDrawChoices, type DrawWordItem } from './words.js';

export interface InternalDrawQuizData {
  phase: 'choosing' | 'drawing' | 'roundResult' | 'finalResult';
  settings: DrawQuizSettings;
  turnOrder: string[]; // drawer playerId per turn
  turnIndex: number;
  remainingSec: number;
  choices: DrawWordItem[];
  currentWord?: DrawWordItem;
  strokes: DrawStroke[];
  messages: DrawQuizGuessMessage[];
  scores: Map<string, number>;
  roundGains: Map<string, number>;
  solvedPlayerIds: string[];
  usedWords: Set<string>;
  msgSeq: number;
}

const CHOOSE_SEC = 15;
const RESULT_WAIT_SEC = 7;

export function createInitialDrawQuizData(
  players: Player[],
  settings: DrawQuizSettings
): InternalDrawQuizData {
  const onlineIds = players.filter((p) => p.connected).map((p) => p.id);
  const turnOrder: string[] = [];
  for (let r = 0; r < settings.roundsPerPlayer; r++) {
    turnOrder.push(...onlineIds);
  }

  const scores = new Map<string, number>();
  onlineIds.forEach((id) => scores.set(id, 0));

  const usedWords = new Set<string>();
  const choices = pickDrawChoices(settings.category, usedWords, 3);

  return {
    phase: 'choosing',
    settings,
    turnOrder,
    turnIndex: 0,
    remainingSec: CHOOSE_SEC,
    choices,
    strokes: [],
    messages: [],
    scores,
    roundGains: new Map(),
    solvedPlayerIds: [],
    usedWords,
    msgSeq: 1,
  };
}

export function selectDrawWord(
  data: InternalDrawQuizData,
  playerId: string,
  wordText: string
): { error?: string } {
  if (data.phase !== 'choosing') return {};
  const drawerId = data.turnOrder[data.turnIndex];
  if (drawerId !== playerId) {
    return { error: '描き手のみお題を選べます。' };
  }
  const found =
    data.choices.find((c) => c.word === wordText) ?? data.choices[0];
  if (!found) return { error: 'お題候補が見つかりません。' };

  beginDrawing(data, found);
  return {};
}

function beginDrawing(data: InternalDrawQuizData, chosen: DrawWordItem): void {
  data.currentWord = chosen;
  data.usedWords.add(chosen.word);
  data.phase = 'drawing';
  data.remainingSec = data.settings.drawTimeSec;
  data.strokes = [];
  data.messages = [];
  data.roundGains = new Map();
  data.solvedPlayerIds = [];
}

export function addStroke(
  data: InternalDrawQuizData,
  playerId: string,
  stroke: DrawStroke
): boolean {
  if (data.phase !== 'drawing') return false;
  if (data.turnOrder[data.turnIndex] !== playerId) return false;
  if (!stroke?.points?.length) return false;

  const cleanPoints = stroke.points.slice(0, 600).map((pt) => ({
    x: Math.max(0, Math.min(1, Number(pt.x) || 0)),
    y: Math.max(0, Math.min(1, Number(pt.y) || 0)),
  }));

  const existingIdx = data.strokes.findIndex((s) => s.id === stroke.id);
  const cleanStroke: DrawStroke = {
    id: String(stroke.id || `s_${Date.now()}`).slice(0, 64),
    color: /^#[0-9a-fA-F]{6}$/.test(stroke.color) ? stroke.color : '#1E293B',
    width: Math.max(0.002, Math.min(0.06, Number(stroke.width) || 0.01)),
    points: cleanPoints,
  };

  if (existingIdx >= 0) {
    data.strokes[existingIdx] = cleanStroke;
  } else {
    data.strokes.push(cleanStroke);
    if (data.strokes.length > 250) {
      data.strokes = data.strokes.slice(-250);
    }
  }
  return true;
}

export function undoStroke(data: InternalDrawQuizData, playerId: string): boolean {
  if (data.phase !== 'drawing') return false;
  if (data.turnOrder[data.turnIndex] !== playerId) return false;
  if (data.strokes.length === 0) return false;
  data.strokes.pop();
  return true;
}

export function clearCanvas(data: InternalDrawQuizData, playerId: string): boolean {
  if (data.phase !== 'drawing') return false;
  if (data.turnOrder[data.turnIndex] !== playerId) return false;
  data.strokes = [];
  return true;
}

export function submitGuess(
  data: InternalDrawQuizData,
  player: Player,
  rawText: string,
  allPlayers: Player[]
): { error?: string; correct?: boolean } {
  if (data.phase !== 'drawing' || !data.currentWord) {
    return { error: '今は回答できません。' };
  }
  const drawerId = data.turnOrder[data.turnIndex];
  if (player.id === drawerId) {
    return { error: '描き手は回答できません。' };
  }
  if (data.solvedPlayerIds.includes(player.id)) {
    return { error: 'すでに正解済みです！' };
  }

  const text = rawText.trim().slice(0, 40);
  if (!text) return {};

  const normGuess = normalizeAnswer(text);
  const validAnswers = [
    data.currentWord.word,
    ...(data.currentWord.aliases ?? []),
  ].map(normalizeAnswer);

  const isCorrect = validAnswers.includes(normGuess);

  if (isCorrect) {
    data.solvedPlayerIds.push(player.id);

    // 早いほど高得点 (最大100pt, 最低30pt) + 1位ボーナス
    const timeRatio = data.remainingSec / Math.max(1, data.settings.drawTimeSec);
    const speedBonus = Math.round(timeRatio * 50);
    const firstBonus = data.solvedPlayerIds.length === 1 ? 20 : 0;
    const gain = 30 + speedBonus + firstBonus;

    data.scores.set(player.id, (data.scores.get(player.id) ?? 0) + gain);
    data.roundGains.set(player.id, (data.roundGains.get(player.id) ?? 0) + gain);

    // 描き手にも正解が出るたび +25pt
    const drawerGain = 25;
    data.scores.set(drawerId, (data.scores.get(drawerId) ?? 0) + drawerGain);
    data.roundGains.set(
      drawerId,
      (data.roundGains.get(drawerId) ?? 0) + drawerGain
    );

    data.messages.push({
      id: `m_${data.msgSeq++}`,
      playerId: player.id,
      playerName: player.name,
      avatar: player.avatar,
      text: `🎉 正解しました！（+${gain}pt）`,
      isCorrect: true,
      isSystem: true,
    });

    // 全回答者が正解したらラウンド終了
    const guessers = allPlayers.filter(
      (p) => p.connected && p.id !== drawerId && data.scores.has(p.id)
    );
    const allSolved =
      guessers.length > 0 &&
      guessers.every((p) => data.solvedPlayerIds.includes(p.id));
    if (allSolved) {
      finishDrawTurn(data);
    }
  } else {
    data.messages.push({
      id: `m_${data.msgSeq++}`,
      playerId: player.id,
      playerName: player.name,
      avatar: player.avatar,
      text,
      isCorrect: false,
    });
  }

  if (data.messages.length > 40) {
    data.messages = data.messages.slice(-40);
  }
  return { correct: isCorrect };
}

export function finishDrawTurn(data: InternalDrawQuizData): void {
  if (data.phase !== 'drawing') return;
  data.phase = 'roundResult';
  data.remainingSec = RESULT_WAIT_SEC;
}

export function advanceDrawTurn(data: InternalDrawQuizData): void {
  if (data.phase === 'finalResult') return;

  if (data.turnIndex + 1 >= data.turnOrder.length) {
    data.phase = 'finalResult';
    data.remainingSec = 0;
    return;
  }

  data.turnIndex += 1;
  data.phase = 'choosing';
  data.remainingSec = CHOOSE_SEC;
  data.choices = pickDrawChoices(data.settings.category, data.usedWords, 3);
  data.currentWord = undefined;
  data.strokes = [];
  data.messages = [];
  data.roundGains = new Map();
  data.solvedPlayerIds = [];
}

export function tickDrawQuizTimer(data: InternalDrawQuizData): boolean {
  if (data.phase === 'finalResult') return false;
  if (data.remainingSec > 0) {
    data.remainingSec -= 1;
    if (data.remainingSec === 0) {
      if (data.phase === 'choosing') {
        const autoChoice = data.choices[0];
        if (autoChoice) beginDrawing(data, autoChoice);
      } else if (data.phase === 'drawing') {
        finishDrawTurn(data);
      } else if (data.phase === 'roundResult') {
        advanceDrawTurn(data);
      }
    }
    return true;
  }
  return false;
}

function buildHint(word: string, remainingSec: number, totalSec: number): string {
  const chars = Array.from(word);
  if (chars.length <= 1) return '◯';
  // 残り時間が1/3を切ったら1文字目だけヒント公開
  const revealFirst = remainingSec <= Math.min(30, Math.floor(totalSec / 3));
  return chars
    .map((ch, idx) => (revealFirst && idx === 0 ? ch : '◯'))
    .join('');
}

export function serializeDrawQuizForPlayer(
  data: InternalDrawQuizData,
  players: Player[],
  viewerId: string
): DrawQuizState {
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const drawerId = data.turnOrder[data.turnIndex] ?? '';
  const drawer = playerMap.get(drawerId);
  const isDrawer = viewerId === drawerId;
  const wordText = data.currentWord?.word ?? '';

  const canSeeWord =
    isDrawer ||
    data.phase === 'roundResult' ||
    data.phase === 'finalResult' ||
    data.solvedPlayerIds.includes(viewerId);

  const scores: DrawQuizScoreEntry[] = Array.from(data.scores.entries())
    .map(([pid, score]) => {
      const p = playerMap.get(pid);
      return {
        playerId: pid,
        playerName: p?.name ?? 'プレイヤー',
        avatar: p?.avatar ?? '🙂',
        color: p?.color ?? '#94A3B8',
        score,
        lastGain: data.roundGains.get(pid) ?? 0,
        solvedThisRound: data.solvedPlayerIds.includes(pid),
      };
    })
    .sort((a, b) => b.score - a.score);

  return {
    phase: data.phase,
    turnIndex: data.turnIndex,
    totalTurns: data.turnOrder.length,
    drawerId,
    drawerName: drawer?.name ?? 'プレイヤー',
    drawerAvatar: drawer?.avatar ?? '🎨',
    remainingSec: data.remainingSec,
    word: canSeeWord ? wordText : undefined,
    wordHint: wordText
      ? buildHint(wordText, data.remainingSec, data.settings.drawTimeSec)
      : '',
    wordLength: Array.from(wordText).length,
    categoryLabel: data.currentWord?.categoryLabel ?? '',
    choices:
      data.phase === 'choosing' && isDrawer
        ? data.choices.map((c) => ({
            word: c.word,
            categoryLabel: c.categoryLabel,
          }))
        : undefined,
    strokes: data.strokes,
    messages: data.messages,
    scores,
    solvedPlayerIds: data.solvedPlayerIds,
  };
}
