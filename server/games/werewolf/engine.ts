import type {
  Player,
  WerewolfPlayerView,
  WerewolfRole,
  WerewolfSeerReport,
  WerewolfSettings,
  WerewolfState,
  WerewolfVoteResult,
} from '../../../shared/types.js';

export interface InternalWerewolfData {
  phase: 'night' | 'day' | 'voting' | 'result';
  dayNumber: number;
  settings: WerewolfSettings;
  participantIds: string[];
  roles: Map<string, WerewolfRole>;
  aliveIds: Set<string>;
  /** 夜の行動 */
  nightDoneIds: Set<string>;
  wolfAttackTargetId?: string;
  knightGuardTargetId?: string;
  seerTargetByDay: Map<number, string>;
  seerReports: WerewolfSeerReport[];
  nightTargetsByPlayer: Map<string, string>; // 自分が今夜選んだ対象表示用
  /** 昼のタイマー */
  remainingSec: number;
  timerPaused: boolean;
  morningAnnouncement?: string;
  /** 投票 */
  isRunoff: boolean;
  candidateIds: string[];
  votes: Map<string, string>;
  lastExecutedName?: string;
  lastVoteResults?: WerewolfVoteResult[];
  /** 結果・ログ */
  winner?: 'citizens' | 'werewolves';
  logs: string[];
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createInitialWerewolfData(
  players: Player[],
  settings: WerewolfSettings
): InternalWerewolfData {
  const onlineIds = players.filter((p) => p.connected).map((p) => p.id);
  const total = onlineIds.length;

  // 役職リストを人数に合わせて安全に構築
  const rolePool: WerewolfRole[] = [];
  const maxWolves = total >= 6 ? Math.min(settings.werewolfCount, 2) : 1;
  for (let i = 0; i < maxWolves; i++) rolePool.push('werewolf');

  if (settings.includeSeer && rolePool.length < total) {
    rolePool.push('seer');
  }
  if (settings.includeKnight && total >= 5 && rolePool.length < total) {
    rolePool.push('knight');
  }
  if (settings.includeMadman && total >= 5 && rolePool.length < total) {
    rolePool.push('madman');
  }
  while (rolePool.length < total) {
    rolePool.push('citizen');
  }

  const shuffledRoles = shuffle(rolePool);
  const roles = new Map<string, WerewolfRole>();
  onlineIds.forEach((pid, idx) => roles.set(pid, shuffledRoles[idx]));

  return {
    phase: 'night',
    dayNumber: 1,
    settings,
    participantIds: onlineIds,
    roles,
    aliveIds: new Set(onlineIds),
    nightDoneIds: new Set(),
    seerTargetByDay: new Map(),
    seerReports: [],
    nightTargetsByPlayer: new Map(),
    remainingSec: settings.dayDurationSec,
    timerPaused: false,
    isRunoff: false,
    candidateIds: [...onlineIds],
    votes: new Map(),
    logs: ['🌙 1日目の夜が始まりました（役職を確認してください）'],
  };
}

export function submitWerewolfNightAction(
  data: InternalWerewolfData,
  playerId: string,
  targetId: string | undefined,
  players: Player[]
): { error?: string } {
  if (data.phase !== 'night') {
    return { error: '現在は夜フェーズではありません。' };
  }
  if (!data.aliveIds.has(playerId)) {
    return { error: '生存プレイヤーのみ行動できます。' };
  }

  const role = data.roles.get(playerId);
  const playerMap = new Map(players.map((p) => [p.id, p]));

  if (role === 'seer') {
    if (!targetId || !data.aliveIds.has(targetId) || targetId === playerId) {
      return { error: '占う相手を1人選んでください。' };
    }
    if (!data.seerTargetByDay.has(data.dayNumber)) {
      const targetRole = data.roles.get(targetId);
      const isWerewolf = targetRole === 'werewolf'; // 狂人は白判定
      data.seerTargetByDay.set(data.dayNumber, targetId);
      data.seerReports.push({
        day: data.dayNumber,
        targetId,
        targetName: playerMap.get(targetId)?.name ?? 'プレイヤー',
        isWerewolf,
      });
      data.nightTargetsByPlayer.set(playerId, targetId);
    }
  } else if (role === 'werewolf' && data.dayNumber >= 2) {
    if (
      !targetId ||
      !data.aliveIds.has(targetId) ||
      data.roles.get(targetId) === 'werewolf'
    ) {
      return { error: '襲撃する市民を1人選んでください。' };
    }
    data.wolfAttackTargetId = targetId;
    data.nightTargetsByPlayer.set(playerId, targetId);
  } else if (role === 'knight' && data.dayNumber >= 2) {
    if (!targetId || !data.aliveIds.has(targetId) || targetId === playerId) {
      return { error: '護衛する相手（自分以外）を1人選んでください。' };
    }
    data.knightGuardTargetId = targetId;
    data.nightTargetsByPlayer.set(playerId, targetId);
  }

  data.nightDoneIds.add(playerId);

  const onlineAlive = players.filter(
    (p) => p.connected && data.aliveIds.has(p.id)
  );
  if (
    onlineAlive.length > 0 &&
    onlineAlive.every((p) => data.nightDoneIds.has(p.id))
  ) {
    resolveNight(data, players);
  }
  return {};
}

export function resolveNight(
  data: InternalWerewolfData,
  players: Player[]
): void {
  if (data.phase !== 'night') return;
  const playerMap = new Map(players.map((p) => [p.id, p]));

  if (data.dayNumber === 1) {
    data.morningAnnouncement =
      '☀️ 1日目の朝になりました！みんなで話し合って人狼を見つけよう！';
    data.logs.push('☀️ 1日目の朝：話し合いスタート');
  } else {
    let victimId = data.wolfAttackTargetId;
    // 人狼が未選択でホストが強制進行した場合はランダム非人狼
    if (!victimId || !data.aliveIds.has(victimId)) {
      const candidates = Array.from(data.aliveIds).filter(
        (id) => data.roles.get(id) !== 'werewolf'
      );
      if (candidates.length > 0) {
        victimId = candidates[Math.floor(Math.random() * candidates.length)];
      }
    }

    if (victimId && victimId === data.knightGuardTargetId) {
      data.morningAnnouncement =
        '☀️ 昨晩は誰も襲撃されませんでした！（騎士の護衛が成功したかも…！）';
      data.logs.push(`☀️ ${data.dayNumber}日目の朝：犠牲者なし（平和な朝）`);
    } else if (victimId && data.aliveIds.has(victimId)) {
      data.aliveIds.delete(victimId);
      const victimName = playerMap.get(victimId)?.name ?? 'プレイヤー';
      data.morningAnnouncement = `😱 昨晩、${victimName} さんが人狼に襲撃されました…`;
      data.logs.push(`💀 ${data.dayNumber}日目の朝：${victimName} さんが襲撃された`);
    } else {
      data.morningAnnouncement = '☀️ 昨晩は誰も襲撃されませんでした！';
    }
  }

  data.wolfAttackTargetId = undefined;
  data.knightGuardTargetId = undefined;
  data.nightDoneIds.clear();
  data.nightTargetsByPlayer.clear();

  if (checkWerewolfWinner(data)) return;

  data.phase = 'day';
  data.remainingSec = data.settings.dayDurationSec;
  data.timerPaused = false;
  data.lastExecutedName = undefined;
  data.lastVoteResults = undefined;
}

export function tickWerewolfTimer(data: InternalWerewolfData): boolean {
  if (data.phase !== 'day' || data.timerPaused) return false;
  if (data.remainingSec > 0) {
    data.remainingSec -= 1;
    if (data.remainingSec === 0) {
      startWerewolfVoting(data);
    }
    return true;
  }
  return false;
}

export function extendWerewolfTimer(data: InternalWerewolfData, addSec: number): void {
  if (data.phase !== 'day') return;
  data.remainingSec = Math.min(900, data.remainingSec + addSec);
}

export function toggleWerewolfPause(data: InternalWerewolfData): void {
  if (data.phase !== 'day') return;
  data.timerPaused = !data.timerPaused;
}

export function startWerewolfVoting(data: InternalWerewolfData): void {
  if (data.phase !== 'day') return;
  data.phase = 'voting';
  data.isRunoff = false;
  data.candidateIds = Array.from(data.aliveIds);
  data.votes.clear();
}

export function castWerewolfVote(
  data: InternalWerewolfData,
  voterId: string,
  targetId: string,
  players: Player[]
): { error?: string } {
  if (data.phase !== 'voting') {
    return { error: '現在は投票フェーズではありません。' };
  }
  if (!data.aliveIds.has(voterId)) {
    return { error: '生存プレイヤーのみ投票できます。' };
  }
  if (!data.candidateIds.includes(targetId)) {
    return { error: '投票対象が正しくありません。' };
  }
  if (voterId === targetId && data.candidateIds.length > 1) {
    return { error: '自分自身には投票できません。' };
  }

  data.votes.set(voterId, targetId);

  const onlineAlive = players.filter(
    (p) => p.connected && data.aliveIds.has(p.id)
  );
  if (
    onlineAlive.length > 0 &&
    onlineAlive.every((p) => data.votes.has(p.id))
  ) {
    tallyWerewolfVotes(data, players);
  }
  return {};
}

export function tallyWerewolfVotes(
  data: InternalWerewolfData,
  players: Player[]
): void {
  if (data.phase !== 'voting') return;
  const playerMap = new Map(players.map((p) => [p.id, p]));

  const countMap = new Map<string, string[]>();
  for (const cid of data.candidateIds) countMap.set(cid, []);
  for (const [voterId, targetId] of data.votes.entries()) {
    countMap.get(targetId)?.push(voterId);
  }

  const results: WerewolfVoteResult[] = Array.from(countMap.entries())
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

  if (!data.isRunoff && topCandidates.length > 1) {
    data.isRunoff = true;
    data.candidateIds = topCandidates.map((c) => c.targetId);
    data.votes.clear();
    return;
  }

  data.lastVoteResults = results;

  const chosen =
    topCandidates.length > 0
      ? topCandidates[Math.floor(Math.random() * topCandidates.length)]
      : results[0];

  if (chosen && data.aliveIds.has(chosen.targetId)) {
    data.aliveIds.delete(chosen.targetId);
    data.lastExecutedName = chosen.targetName;
    data.logs.push(
      `⚖️ ${data.dayNumber}日目の投票：${chosen.targetName} さんが追放された`
    );
  }

  if (checkWerewolfWinner(data)) return;

  // 次の夜へ
  data.dayNumber += 1;
  data.phase = 'night';
  data.nightDoneIds.clear();
  data.nightTargetsByPlayer.clear();
  data.wolfAttackTargetId = undefined;
  data.knightGuardTargetId = undefined;
  data.logs.push(`🌙 ${data.dayNumber}日目の夜が始まりました`);
}

function checkWerewolfWinner(data: InternalWerewolfData): boolean {
  let aliveWolves = 0;
  let aliveNonWolves = 0;
  for (const pid of data.aliveIds) {
    if (data.roles.get(pid) === 'werewolf') aliveWolves += 1;
    else aliveNonWolves += 1;
  }

  if (aliveWolves === 0) {
    data.winner = 'citizens';
    data.phase = 'result';
    data.logs.push('🎉 人狼が全員追放され、市民陣営の勝利！');
    return true;
  }
  if (aliveWolves >= aliveNonWolves) {
    data.winner = 'werewolves';
    data.phase = 'result';
    data.logs.push('🐺 人狼が村を支配し、人狼陣営の勝利！');
    return true;
  }
  return false;
}

export function serializeWerewolfForPlayer(
  data: InternalWerewolfData,
  players: Player[],
  viewerId: string
): WerewolfState {
  const playerMap = new Map(players.map((p) => [p.id, p]));
  const myRole = data.roles.get(viewerId) ?? 'spectator';
  const isWolfViewer = myRole === 'werewolf';
  const isResult = data.phase === 'result';

  const fellowWolfIds = isWolfViewer
    ? data.participantIds.filter((pid) => data.roles.get(pid) === 'werewolf')
    : undefined;

  const viewPlayers: WerewolfPlayerView[] = data.participantIds.map((pid) => {
    const p = playerMap.get(pid);
    const role = data.roles.get(pid);
    const revealRole =
      isResult ||
      pid === viewerId ||
      (isWolfViewer && role === 'werewolf');

    return {
      playerId: pid,
      playerName: p?.name ?? 'プレイヤー',
      avatar: p?.avatar ?? '🙂',
      color: p?.color ?? '#94A3B8',
      alive: data.aliveIds.has(pid),
      role: revealRole ? role : undefined,
    };
  });

  return {
    phase: data.phase,
    dayNumber: data.dayNumber,
    myRole,
    myAlive: data.aliveIds.has(viewerId),
    fellowWolfIds,
    seerReports: myRole === 'seer' || isResult ? data.seerReports : undefined,
    nightDonePlayerIds: Array.from(data.nightDoneIds),
    myNightDone: data.nightDoneIds.has(viewerId),
    myNightTargetId: data.nightTargetsByPlayer.get(viewerId),
    morningAnnouncement: data.morningAnnouncement,
    remainingSec: data.remainingSec,
    timerPaused: data.timerPaused,
    isRunoff: data.isRunoff,
    candidateIds: data.candidateIds,
    votedPlayerIds: Array.from(data.votes.keys()),
    myVoteTargetId: data.votes.get(viewerId),
    lastExecutedName: data.lastExecutedName,
    lastVoteResults: data.lastVoteResults,
    players: viewPlayers,
    winner: data.winner,
    logs: data.logs,
  };
}
