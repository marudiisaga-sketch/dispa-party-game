import type {
  DaifugoSettings,
  DrawQuizSettings,
  DrawStroke,
  GameId,
  NgWordSettings,
  Player,
  ProfilePayload,
  RoomState,
  UnanimousSettings,
  WerewolfSettings,
  WordWolfSettings,
} from '../shared/types.js';
import {
  applyVerdict,
  createInitialUnanimousData,
  type InternalUnanimousData,
  revealRound,
  serializeUnanimousForPlayer,
  skipPrompt,
  startNextRound,
} from './games/unanimous/engine.js';
import {
  changeNgTopic,
  createInitialNgWordData,
  finishNgWordGame,
  forceStartFromSetup,
  type InternalNgWordData,
  serializeNgWordForPlayer,
  submitCustomNgWord,
  togglePlayerElimination,
} from './games/ngWord/engine.js';
import {
  castWordWolfVote,
  createInitialWordWolfData,
  extendWordWolfTimer,
  type InternalWordWolfData,
  moveToVoting,
  serializeWordWolfForPlayer,
  tallyVotes,
  tickWordWolfTimer,
  toggleWordWolfPause,
} from './games/wordWolf/engine.js';
import {
  addStroke,
  advanceDrawTurn,
  clearCanvas,
  createInitialDrawQuizData,
  finishDrawTurn,
  type InternalDrawQuizData,
  selectDrawWord,
  serializeDrawQuizForPlayer,
  submitGuess,
  tickDrawQuizTimer,
  undoStroke,
} from './games/drawQuiz/engine.js';
import {
  castWerewolfVote,
  createInitialWerewolfData,
  extendWerewolfTimer,
  type InternalWerewolfData,
  resolveNight,
  serializeWerewolfForPlayer,
  startWerewolfVoting,
  submitWerewolfNightAction,
  tallyWerewolfVotes,
  tickWerewolfTimer,
  toggleWerewolfPause,
} from './games/werewolf/engine.js';
import {
  createInitialDaifugoData,
  type InternalDaifugoData,
  passDaifugoTurn,
  playDaifugoCards,
  serializeDaifugoForPlayer,
} from './games/daifugo/engine.js';

export interface InternalPlayer extends Player {
  socketId: string | null;
  disconnectedAt?: number;
}

export interface InternalRoom {
  code: string;
  players: InternalPlayer[];
  selectedGame: GameId;
  status: 'lobby' | 'playing';
  unanimousSettings: UnanimousSettings;
  ngWordSettings: NgWordSettings;
  wordWolfSettings: WordWolfSettings;
  drawQuizSettings: DrawQuizSettings;
  werewolfSettings: WerewolfSettings;
  daifugoSettings: DaifugoSettings;
  unanimous?: InternalUnanimousData;
  ngWord?: InternalNgWordData;
  wordWolf?: InternalWordWolfData;
  drawQuiz?: InternalDrawQuizData;
  werewolf?: InternalWerewolfData;
  daifugo?: InternalDaifugoData;
  wordWolfUsedKeys: Set<string>;
  createdAt: number;
  lastActivityAt: number;
}

const ALL_GAMES: GameId[] = [
  'unanimous',
  'ng-word',
  'word-wolf',
  'draw-quiz',
  'werewolf',
  'daifugo',
];

const DISCONNECT_GRACE_MS = 5 * 60 * 1000;
const HOST_TRANSFER_MS = 30 * 1000;
const ROOM_IDLE_MS = 2 * 60 * 60 * 1000;

export class RoomManager {
  private rooms = new Map<string, InternalRoom>();
  private socketToSession = new Map<string, { roomCode: string; playerId: string }>();

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 200; attempt++) {
      const code = String(Math.floor(1000 + Math.random() * 9000));
      if (!this.rooms.has(code)) return code;
    }
    return String(Math.floor(10000 + Math.random() * 90000));
  }

  private sanitizeProfile(profile: ProfilePayload) {
    const id = String(profile.sessionId || '').trim().slice(0, 64);
    const name = String(profile.name || '').trim().slice(0, 16) || 'ゲスト';
    const avatar = String(profile.avatar || '🐶').trim().slice(0, 8);
    const color = /^#[0-9a-fA-F]{6}$/.test(profile.color || '')
      ? profile.color
      : '#FF6B6B';
    return { id, name, avatar, color };
  }

  createRoom(socketId: string, rawProfile: ProfilePayload): InternalRoom {
    const profile = this.sanitizeProfile(rawProfile);
    this.leaveBySocket(socketId);

    const code = this.generateRoomCode();
    const hostPlayer: InternalPlayer = {
      id: profile.id,
      name: profile.name,
      avatar: profile.avatar,
      color: profile.color,
      isHost: true,
      connected: true,
      socketId,
    };

    const now = Date.now();
    const room: InternalRoom = {
      code,
      players: [hostPlayer],
      selectedGame: 'unanimous',
      status: 'lobby',
      unanimousSettings: { category: 'all', autoReveal: true },
      ngWordSettings: { mode: 'auto' },
      wordWolfSettings: { category: 'all', wolfCount: 1, durationSec: 180 },
      drawQuizSettings: { category: 'all', roundsPerPlayer: 1, drawTimeSec: 90 },
      werewolfSettings: {
        werewolfCount: 1,
        includeSeer: true,
        includeKnight: true,
        includeMadman: false,
        dayDurationSec: 180,
      },
      daifugoSettings: { enable8Cut: true, enableRevolution: true },
      wordWolfUsedKeys: new Set(),
      createdAt: now,
      lastActivityAt: now,
    };

    this.rooms.set(code, room);
    this.socketToSession.set(socketId, { roomCode: code, playerId: profile.id });
    return room;
  }

  joinRoom(
    socketId: string,
    rawCode: string,
    rawProfile: ProfilePayload
  ): { room?: InternalRoom; error?: string } {
    const code = String(rawCode || '').trim();
    const room = this.rooms.get(code);
    if (!room) {
      return { error: 'そのルーム番号は見つかりませんでした。番号を確認してください。' };
    }

    const profile = this.sanitizeProfile(rawProfile);

    const currentSession = this.socketToSession.get(socketId);
    if (currentSession && currentSession.roomCode !== code) {
      this.leaveBySocket(socketId);
    }

    const existing = room.players.find((p) => p.id === profile.id);
    if (existing) {
      existing.name = profile.name;
      existing.avatar = profile.avatar;
      existing.color = profile.color;
      existing.connected = true;
      existing.socketId = socketId;
      existing.disconnectedAt = undefined;
    } else {
      if (room.players.length >= 30) {
        return { error: 'このルームは満員です（最大30人）。' };
      }
      const hasHost = room.players.some((p) => p.isHost && p.connected);
      room.players.push({
        id: profile.id,
        name: profile.name,
        avatar: profile.avatar,
        color: profile.color,
        isHost: !hasHost && room.players.length === 0,
        connected: true,
        socketId,
      });
    }

    this.ensureHost(room);
    room.lastActivityAt = Date.now();
    this.socketToSession.set(socketId, { roomCode: code, playerId: profile.id });
    return { room };
  }

  rejoinRoom(
    socketId: string,
    roomCode: string,
    sessionId: string
  ): { room?: InternalRoom; player?: InternalPlayer } {
    const room = this.rooms.get(roomCode);
    if (!room) return {};
    const player = room.players.find((p) => p.id === sessionId);
    if (!player) return {};

    player.connected = true;
    player.socketId = socketId;
    player.disconnectedAt = undefined;
    room.lastActivityAt = Date.now();
    this.socketToSession.set(socketId, { roomCode, playerId: sessionId });
    return { room, player };
  }

  getRoomBySocket(socketId: string): { room: InternalRoom; player: InternalPlayer } | null {
    const session = this.socketToSession.get(socketId);
    if (!session) return null;
    const room = this.rooms.get(session.roomCode);
    if (!room) return null;
    const player = room.players.find((p) => p.id === session.playerId);
    if (!player) return null;
    return { room, player };
  }

  handleDisconnect(socketId: string): InternalRoom | null {
    const session = this.socketToSession.get(socketId);
    if (!session) return null;
    this.socketToSession.delete(socketId);

    const room = this.rooms.get(session.roomCode);
    if (!room) return null;

    const player = room.players.find((p) => p.id === session.playerId);
    if (!player || player.socketId !== socketId) return null;

    player.connected = false;
    player.socketId = null;
    player.disconnectedAt = Date.now();
    room.lastActivityAt = Date.now();

    this.checkAutoReveal(room);
    return room;
  }

  leaveBySocket(socketId: string): InternalRoom | null {
    const session = this.socketToSession.get(socketId);
    if (!session) return null;
    this.socketToSession.delete(socketId);

    const room = this.rooms.get(session.roomCode);
    if (!room) return null;

    room.players = room.players.filter((p) => p.id !== session.playerId);
    if (room.unanimous) room.unanimous.answers.delete(session.playerId);

    if (room.players.length === 0) {
      this.rooms.delete(room.code);
      return null;
    }

    this.ensureHost(room);
    this.checkAutoReveal(room);
    room.lastActivityAt = Date.now();
    return room;
  }

  updateProfile(socketId: string, rawProfile: ProfilePayload): InternalRoom | null {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx) return null;
    const profile = this.sanitizeProfile(rawProfile);
    ctx.player.name = profile.name;
    ctx.player.avatar = profile.avatar;
    ctx.player.color = profile.color;
    ctx.room.lastActivityAt = Date.now();
    return ctx.room;
  }

  selectGame(socketId: string, gameId: GameId): { room?: InternalRoom; error?: string } {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx) return { error: 'ルームに参加していません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみゲームを変更できます。' };
    if (!ALL_GAMES.includes(gameId)) return { error: '不明なゲームです。' };
    ctx.room.selectedGame = gameId;
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  /* ---------- 設定更新 ---------- */
  updateUnanimousSettings(
    socketId: string,
    patch: Partial<UnanimousSettings>
  ): { room?: InternalRoom; error?: string } {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx) return { error: 'ルームに参加していません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ設定を変更できます。' };
    if (patch.category) ctx.room.unanimousSettings.category = patch.category;
    if (typeof patch.autoReveal === 'boolean') {
      ctx.room.unanimousSettings.autoReveal = patch.autoReveal;
    }
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  updateNgWordSettings(
    socketId: string,
    patch: Partial<NgWordSettings>
  ): { room?: InternalRoom; error?: string } {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx) return { error: 'ルームに参加していません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ設定を変更できます。' };
    if (patch.mode === 'auto' || patch.mode === 'custom') {
      ctx.room.ngWordSettings.mode = patch.mode;
    }
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  updateWordWolfSettings(
    socketId: string,
    patch: Partial<WordWolfSettings>
  ): { room?: InternalRoom; error?: string } {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx) return { error: 'ルームに参加していません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ設定を変更できます。' };
    if (patch.category) ctx.room.wordWolfSettings.category = patch.category;
    if (patch.wolfCount === 1 || patch.wolfCount === 2) {
      ctx.room.wordWolfSettings.wolfCount = patch.wolfCount;
    }
    if (typeof patch.durationSec === 'number' && patch.durationSec >= 30 && patch.durationSec <= 600) {
      ctx.room.wordWolfSettings.durationSec = patch.durationSec;
    }
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  updateDrawQuizSettings(
    socketId: string,
    patch: Partial<DrawQuizSettings>
  ): { room?: InternalRoom; error?: string } {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx) return { error: 'ルームに参加していません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ設定を変更できます。' };
    if (patch.category) ctx.room.drawQuizSettings.category = patch.category;
    if (patch.roundsPerPlayer === 1 || patch.roundsPerPlayer === 2) {
      ctx.room.drawQuizSettings.roundsPerPlayer = patch.roundsPerPlayer;
    }
    if (patch.drawTimeSec === 60 || patch.drawTimeSec === 90 || patch.drawTimeSec === 120) {
      ctx.room.drawQuizSettings.drawTimeSec = patch.drawTimeSec;
    }
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  updateWerewolfSettings(
    socketId: string,
    patch: Partial<WerewolfSettings>
  ): { room?: InternalRoom; error?: string } {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx) return { error: 'ルームに参加していません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ設定を変更できます。' };
    if (patch.werewolfCount === 1 || patch.werewolfCount === 2) {
      ctx.room.werewolfSettings.werewolfCount = patch.werewolfCount;
    }
    if (typeof patch.includeSeer === 'boolean') {
      ctx.room.werewolfSettings.includeSeer = patch.includeSeer;
    }
    if (typeof patch.includeKnight === 'boolean') {
      ctx.room.werewolfSettings.includeKnight = patch.includeKnight;
    }
    if (typeof patch.includeMadman === 'boolean') {
      ctx.room.werewolfSettings.includeMadman = patch.includeMadman;
    }
    if (patch.dayDurationSec === 120 || patch.dayDurationSec === 180 || patch.dayDurationSec === 300) {
      ctx.room.werewolfSettings.dayDurationSec = patch.dayDurationSec;
    }
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  updateDaifugoSettings(
    socketId: string,
    patch: Partial<DaifugoSettings>
  ): { room?: InternalRoom; error?: string } {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx) return { error: 'ルームに参加していません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ設定を変更できます。' };
    if (typeof patch.enable8Cut === 'boolean') {
      ctx.room.daifugoSettings.enable8Cut = patch.enable8Cut;
    }
    if (typeof patch.enableRevolution === 'boolean') {
      ctx.room.daifugoSettings.enableRevolution = patch.enableRevolution;
    }
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  /* ---------- ゲーム開始 ---------- */
  startGame(
    socketId: string,
    customPromptText?: string
  ): { room?: InternalRoom; error?: string } {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx) return { error: 'ルームに参加していません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみゲームを開始できます。' };

    const onlineCount = ctx.room.players.filter((p) => p.connected).length;
    const minPlayers =
      ctx.room.selectedGame === 'werewolf'
        ? 4
        : ctx.room.selectedGame === 'word-wolf'
        ? 3
        : 2;

    if (onlineCount < minPlayers) {
      return { error: `${minPlayers}人以上そろったらスタートできます！` };
    }

    ctx.room.unanimous = undefined;
    ctx.room.ngWord = undefined;
    ctx.room.wordWolf = undefined;
    ctx.room.drawQuiz = undefined;
    ctx.room.werewolf = undefined;
    ctx.room.daifugo = undefined;
    ctx.room.status = 'playing';

    switch (ctx.room.selectedGame) {
      case 'unanimous': {
        const trimmedCustom = customPromptText?.trim();
        const customPrompt = trimmedCustom
          ? { text: trimmedCustom.slice(0, 80), authorName: ctx.player.name }
          : undefined;
        ctx.room.unanimous = createInitialUnanimousData(
          ctx.room.unanimousSettings,
          customPrompt
        );
        break;
      }
      case 'ng-word':
        ctx.room.ngWord = createInitialNgWordData(
          ctx.room.players,
          ctx.room.ngWordSettings
        );
        break;
      case 'word-wolf':
        ctx.room.wordWolf = createInitialWordWolfData(
          ctx.room.players,
          ctx.room.wordWolfSettings,
          ctx.room.wordWolfUsedKeys
        );
        break;
      case 'draw-quiz':
        ctx.room.drawQuiz = createInitialDrawQuizData(
          ctx.room.players,
          ctx.room.drawQuizSettings
        );
        break;
      case 'werewolf':
        ctx.room.werewolf = createInitialWerewolfData(
          ctx.room.players,
          ctx.room.werewolfSettings
        );
        break;
      case 'daifugo':
        ctx.room.daifugo = createInitialDaifugoData(
          ctx.room.players,
          ctx.room.daifugoSettings
        );
        break;
    }

    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  /* ---------- 全員一致ゲーム ---------- */
  submitAnswer(socketId: string, rawText: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.unanimous) return { error: 'ゲーム中ではありません。' };
    if (ctx.room.unanimous.phase !== 'answering') return { error: 'すでにオープン済みです。' };
    const text = String(rawText || '').trim().slice(0, 40);
    if (!text) return { error: '回答を入力してください。' };
    ctx.room.unanimous.answers.set(ctx.player.id, text);
    ctx.room.lastActivityAt = Date.now();
    this.checkAutoReveal(ctx.room);
    return { room: ctx.room };
  }

  cancelAnswer(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.unanimous) return { error: 'ゲーム中ではありません。' };
    if (ctx.room.unanimous.phase !== 'answering') return { error: 'すでにオープン済みです。' };
    ctx.room.unanimous.answers.delete(ctx.player.id);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  forceReveal(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.unanimous) return { error: 'ゲーム中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみオープンできます。' };
    if (ctx.room.unanimous.phase === 'answering') {
      revealRound(ctx.room.unanimous, ctx.room.players);
    }
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  setVerdict(socketId: string, verdict: 'matched' | 'mismatched') {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.unanimous) return { error: 'ゲーム中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ判定を変更できます。' };
    applyVerdict(ctx.room.unanimous, verdict);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  nextRound(socketId: string, customPromptText?: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.unanimous) return { error: 'ゲーム中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ進めます。' };
    const trimmedCustom = customPromptText?.trim();
    const customPrompt = trimmedCustom
      ? { text: trimmedCustom.slice(0, 80), authorName: ctx.player.name }
      : undefined;
    startNextRound(ctx.room.unanimous, ctx.room.unanimousSettings.category, customPrompt);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  skipCurrentPrompt(socketId: string, customPromptText?: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.unanimous) return { error: 'ゲーム中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみお題を変更できます。' };
    const trimmedCustom = customPromptText?.trim();
    const customPrompt = trimmedCustom
      ? { text: trimmedCustom.slice(0, 80), authorName: ctx.player.name }
      : undefined;
    skipPrompt(ctx.room.unanimous, ctx.room.unanimousSettings.category, customPrompt);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  /* ---------- NGワードゲーム ---------- */
  submitNgWordCustom(socketId: string, word: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.ngWord) return { error: 'NGワードゲーム中ではありません。' };
    const res = submitCustomNgWord(ctx.room.ngWord, ctx.player.id, word);
    if (res.error) return { error: res.error };
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  forceStartNgWord(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.ngWord) return { error: 'NGワードゲーム中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ操作できます。' };
    forceStartFromSetup(ctx.room.ngWord);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  toggleNgEliminate(socketId: string, targetPlayerId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.ngWord) return { error: 'NGワードゲーム中ではありません。' };
    togglePlayerElimination(ctx.room.ngWord, targetPlayerId);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  changeNgWordTopic(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.ngWord) return { error: 'NGワードゲーム中ではありません。' };
    changeNgTopic(ctx.room.ngWord);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  finishNgWord(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.ngWord) return { error: 'NGワードゲーム中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ終了できます。' };
    finishNgWordGame(ctx.room.ngWord);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  /* ---------- ワードウルフ ---------- */
  extendWordWolf(socketId: string, addSec: number) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.wordWolf) return { error: 'ワードウルフ中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ延長できます。' };
    extendWordWolfTimer(ctx.room.wordWolf, addSec);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  toggleWordWolfPause(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.wordWolf) return { error: 'ワードウルフ中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ操作できます。' };
    toggleWordWolfPause(ctx.room.wordWolf);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  startWordWolfVoting(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.wordWolf) return { error: 'ワードウルフ中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ操作できます。' };
    moveToVoting(ctx.room.wordWolf);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  voteWordWolf(socketId: string, targetPlayerId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.wordWolf) return { error: 'ワードウルフ中ではありません。' };
    const res = castWordWolfVote(
      ctx.room.wordWolf,
      ctx.player.id,
      targetPlayerId,
      ctx.room.players
    );
    if (res.error) return { error: res.error };
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  forceTallyWordWolf(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.wordWolf) return { error: 'ワードウルフ中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ開票できます。' };
    tallyVotes(ctx.room.wordWolf, ctx.room.players);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  /* ---------- お絵描きクイズ ---------- */
  selectDrawQuizWord(socketId: string, word: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.drawQuiz) return { error: 'お絵描きクイズ中ではありません。' };
    const res = selectDrawWord(ctx.room.drawQuiz, ctx.player.id, word);
    if (res.error) return { error: res.error };
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  addDrawQuizStroke(socketId: string, stroke: DrawStroke) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.drawQuiz) return null;
    if (!addStroke(ctx.room.drawQuiz, ctx.player.id, stroke)) return null;
    ctx.room.lastActivityAt = Date.now();
    return ctx.room;
  }

  undoDrawQuizStroke(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.drawQuiz) return { error: 'お絵描きクイズ中ではありません。' };
    undoStroke(ctx.room.drawQuiz, ctx.player.id);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  clearDrawQuizCanvas(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.drawQuiz) return { error: 'お絵描きクイズ中ではありません。' };
    clearCanvas(ctx.room.drawQuiz, ctx.player.id);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  submitDrawQuizGuess(socketId: string, text: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.drawQuiz) return { error: 'お絵描きクイズ中ではありません。' };
    const res = submitGuess(ctx.room.drawQuiz, ctx.player, text, ctx.room.players);
    if (res.error) return { error: res.error };
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  skipDrawQuizTurn(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.drawQuiz) return { error: 'お絵描きクイズ中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ操作できます。' };
    finishDrawTurn(ctx.room.drawQuiz);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  nextDrawQuizTurn(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.drawQuiz) return { error: 'お絵描きクイズ中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ操作できます。' };
    advanceDrawTurn(ctx.room.drawQuiz);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  /* ---------- 人狼ゲーム ---------- */
  submitWerewolfNight(socketId: string, targetId?: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.werewolf) return { error: '人狼ゲーム中ではありません。' };
    const res = submitWerewolfNightAction(
      ctx.room.werewolf,
      ctx.player.id,
      targetId,
      ctx.room.players
    );
    if (res.error) return { error: res.error };
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  forceResolveWerewolfNight(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.werewolf) return { error: '人狼ゲーム中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ操作できます。' };
    resolveNight(ctx.room.werewolf, ctx.room.players);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  extendWerewolf(socketId: string, addSec: number) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.werewolf) return { error: '人狼ゲーム中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ操作できます。' };
    extendWerewolfTimer(ctx.room.werewolf, addSec);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  toggleWerewolfPause(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.werewolf) return { error: '人狼ゲーム中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ操作できます。' };
    toggleWerewolfPause(ctx.room.werewolf);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  startWerewolfVote(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.werewolf) return { error: '人狼ゲーム中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ操作できます。' };
    startWerewolfVoting(ctx.room.werewolf);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  voteWerewolf(socketId: string, targetId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.werewolf) return { error: '人狼ゲーム中ではありません。' };
    const res = castWerewolfVote(
      ctx.room.werewolf,
      ctx.player.id,
      targetId,
      ctx.room.players
    );
    if (res.error) return { error: res.error };
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  forceTallyWerewolf(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.werewolf) return { error: '人狼ゲーム中ではありません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ開票できます。' };
    tallyWerewolfVotes(ctx.room.werewolf, ctx.room.players);
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  /* ---------- 大富豪 ---------- */
  playDaifugo(socketId: string, cardIds: string[]) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.daifugo) return { error: '大富豪中ではありません。' };
    const res = playDaifugoCards(
      ctx.room.daifugo,
      ctx.player.id,
      Array.isArray(cardIds) ? cardIds : [],
      ctx.room.players
    );
    if (res.error) return { error: res.error };
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  passDaifugo(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx || !ctx.room.daifugo) return { error: '大富豪中ではありません。' };
    const res = passDaifugoTurn(ctx.room.daifugo, ctx.player.id, ctx.room.players);
    if (res.error) return { error: res.error };
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  /* ---------- 共通 ---------- */
  returnToLobby(socketId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx) return { error: 'ルームに参加していません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみロビーに戻せます。' };
    ctx.room.status = 'lobby';
    ctx.room.unanimous = undefined;
    ctx.room.ngWord = undefined;
    ctx.room.wordWolf = undefined;
    ctx.room.drawQuiz = undefined;
    ctx.room.werewolf = undefined;
    ctx.room.daifugo = undefined;
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  transferHost(socketId: string, targetPlayerId: string) {
    const ctx = this.getRoomBySocket(socketId);
    if (!ctx) return { error: 'ルームに参加していません。' };
    if (!ctx.player.isHost) return { error: 'ホストのみ移譲できます。' };
    const target = ctx.room.players.find((p) => p.id === targetPlayerId && p.connected);
    if (!target) return { error: '対象のプレイヤーが見つかりません。' };
    ctx.room.players.forEach((p) => {
      p.isHost = p.id === target.id;
    });
    ctx.room.lastActivityAt = Date.now();
    return { room: ctx.room };
  }

  tickTimers(): InternalRoom[] {
    const changed: InternalRoom[] = [];
    for (const room of this.rooms.values()) {
      if (room.status !== 'playing') continue;
      let updated = false;
      if (room.wordWolf && tickWordWolfTimer(room.wordWolf)) updated = true;
      if (room.drawQuiz && tickDrawQuizTimer(room.drawQuiz)) updated = true;
      if (room.werewolf && tickWerewolfTimer(room.werewolf)) updated = true;
      if (updated) changed.push(room);
    }
    return changed;
  }

  private checkAutoReveal(room: InternalRoom): boolean {
    if (
      room.status !== 'playing' ||
      !room.unanimous ||
      room.unanimous.phase !== 'answering' ||
      !room.unanimousSettings.autoReveal
    ) {
      return false;
    }
    const onlinePlayers = room.players.filter((p) => p.connected);
    if (onlinePlayers.length === 0) return false;
    if (onlinePlayers.every((p) => room.unanimous!.answers.has(p.id))) {
      revealRound(room.unanimous, room.players);
      return true;
    }
    return false;
  }

  private ensureHost(room: InternalRoom): void {
    const currentHost = room.players.find((p) => p.isHost);
    if (currentHost && currentHost.connected) return;
    const firstOnline = room.players.find((p) => p.connected);
    if (firstOnline && !currentHost) firstOnline.isHost = true;
  }

  serializeRoomForPlayer(room: InternalRoom, playerId: string): RoomState {
    return {
      code: room.code,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        color: p.color,
        isHost: p.isHost,
        connected: p.connected,
      })),
      selectedGame: room.selectedGame,
      status: room.status,
      unanimousSettings: room.unanimousSettings,
      ngWordSettings: room.ngWordSettings,
      wordWolfSettings: room.wordWolfSettings,
      drawQuizSettings: room.drawQuizSettings,
      werewolfSettings: room.werewolfSettings,
      daifugoSettings: room.daifugoSettings,
      unanimous: room.unanimous
        ? serializeUnanimousForPlayer(room.unanimous, playerId)
        : undefined,
      ngWord: room.ngWord
        ? serializeNgWordForPlayer(room.ngWord, room.players, playerId)
        : undefined,
      wordWolf: room.wordWolf
        ? serializeWordWolfForPlayer(room.wordWolf, room.players, playerId)
        : undefined,
      drawQuiz: room.drawQuiz
        ? serializeDrawQuizForPlayer(room.drawQuiz, room.players, playerId)
        : undefined,
      werewolf: room.werewolf
        ? serializeWerewolfForPlayer(room.werewolf, room.players, playerId)
        : undefined,
      daifugo: room.daifugo
        ? serializeDaifugoForPlayer(room.daifugo, room.players, playerId)
        : undefined,
    };
  }

  sweep(): InternalRoom[] {
    const now = Date.now();
    const updatedRooms: InternalRoom[] = [];
    for (const [code, room] of this.rooms.entries()) {
      let changed = false;
      const beforeLen = room.players.length;
      room.players = room.players.filter((p) => {
        if (p.connected || !p.disconnectedAt) return true;
        return now - p.disconnectedAt < DISCONNECT_GRACE_MS;
      });
      if (room.players.length !== beforeLen) changed = true;

      const host = room.players.find((p) => p.isHost);
      if (
        host &&
        !host.connected &&
        host.disconnectedAt &&
        now - host.disconnectedAt > HOST_TRANSFER_MS
      ) {
        const nextHost = room.players.find((p) => p.connected);
        if (nextHost) {
          host.isHost = false;
          nextHost.isHost = true;
          changed = true;
        }
      } else if (!host && room.players.length > 0) {
        const nextHost = room.players.find((p) => p.connected) ?? room.players[0];
        nextHost.isHost = true;
        changed = true;
      }

      const anyConnected = room.players.some((p) => p.connected);
      if (
        room.players.length === 0 ||
        (!anyConnected && now - room.lastActivityAt > DISCONNECT_GRACE_MS) ||
        now - room.lastActivityAt > ROOM_IDLE_MS
      ) {
        this.rooms.delete(code);
        continue;
      }
      if (changed) {
        this.checkAutoReveal(room);
        updatedRooms.push(room);
      }
    }
    return updatedRooms;
  }
}
