export type GameId =
  | 'unanimous'
  | 'ng-word'
  | 'word-wolf'
  | 'draw-quiz'
  | 'werewolf'
  | 'daifugo';

export type PromptCategory =
  | 'all'
  | 'food'
  | 'animal'
  | 'daily'
  | 'entertainment'
  | 'whatif';

export type WordWolfCategory = 'all' | 'food' | 'daily' | 'entertainment';

export type DrawQuizCategory = 'all' | 'food' | 'animal' | 'object' | 'action';

export interface Player {
  id: string;
  name: string;
  avatar: string;
  color: string;
  isHost: boolean;
  connected: boolean;
}

/* ================= 全員一致ゲーム ================= */
export interface UnanimousSettings {
  category: PromptCategory;
  autoReveal: boolean;
}

export interface RevealedAnswer {
  playerId: string;
  playerName: string;
  avatar: string;
  color: string;
  text: string;
  groupIndex: number;
}

export interface AnswerGroup {
  normalized: string;
  displayAnswer: string;
  playerIds: string[];
}

export interface UnanimousHistoryItem {
  round: number;
  prompt: string;
  categoryLabel: string;
  matched: boolean;
  answers: {
    playerId: string;
    playerName: string;
    avatar: string;
    color: string;
    text: string;
  }[];
}

export interface UnanimousState {
  phase: 'answering' | 'revealed';
  round: number;
  streak: number;
  bestStreak: number;
  totalMatches: number;
  prompt: string;
  promptCategoryLabel: string;
  isCustomPrompt: boolean;
  promptAuthorName?: string;
  submittedPlayerIds: string[];
  myAnswer?: string;
  revealedAnswers?: RevealedAnswer[];
  groups?: AnswerGroup[];
  autoMatched?: boolean;
  verdict: 'pending' | 'matched' | 'mismatched';
  history: UnanimousHistoryItem[];
}

/* ================= NGワードゲーム ================= */
export type NgWordMode = 'auto' | 'custom';

export interface NgWordSettings {
  mode: NgWordMode;
}

export interface NgWordPlayerView {
  playerId: string;
  playerName: string;
  avatar: string;
  color: string;
  word: string | null;
  eliminated: boolean;
  eliminatedOrder?: number;
}

export interface NgWordState {
  phase: 'setup' | 'playing' | 'result';
  mode: NgWordMode;
  topic: string;
  assignTargetPlayerId?: string;
  assignTargetName?: string;
  assignTargetAvatar?: string;
  setupDonePlayerIds: string[];
  entries: NgWordPlayerView[];
  winnerIds: string[];
}

/* ================= ワードウルフ ================= */
export interface WordWolfSettings {
  category: WordWolfCategory;
  wolfCount: 1 | 2;
  durationSec: number;
}

export interface WordWolfVoteResult {
  targetId: string;
  targetName: string;
  targetAvatar: string;
  count: number;
  voterNames: string[];
}

export interface WordWolfState {
  phase: 'discussing' | 'voting' | 'result';
  myWord: string;
  categoryLabel: string;
  wolfCount: number;
  remainingSec: number;
  timerPaused: boolean;
  isRunoff: boolean;
  candidateIds: string[];
  votedPlayerIds: string[];
  myVoteTargetId?: string;
  citizenWord?: string;
  wolfWord?: string;
  wolfPlayerIds?: string[];
  eliminatedPlayerId?: string | null;
  winner?: 'citizens' | 'wolves';
  voteResults?: WordWolfVoteResult[];
  playerWords?: {
    playerId: string;
    playerName: string;
    avatar: string;
    color: string;
    word: string;
    isWolf: boolean;
  }[];
}

/* ================= お絵描きクイズ ================= */
export interface DrawQuizSettings {
  category: DrawQuizCategory;
  roundsPerPlayer: 1 | 2;
  drawTimeSec: 60 | 90 | 120;
}

export interface DrawStrokePoint {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
}

export interface DrawStroke {
  id: string;
  color: string;
  width: number; // relative to canvas width (e.g. 0.008)
  points: DrawStrokePoint[];
}

export interface DrawQuizGuessMessage {
  id: string;
  playerId: string;
  playerName: string;
  avatar: string;
  text: string;
  isCorrect: boolean;
  isSystem?: boolean;
}

export interface DrawQuizScoreEntry {
  playerId: string;
  playerName: string;
  avatar: string;
  color: string;
  score: number;
  lastGain: number;
  solvedThisRound: boolean;
}

export interface DrawQuizState {
  phase: 'choosing' | 'drawing' | 'roundResult' | 'finalResult';
  turnIndex: number;
  totalTurns: number;
  drawerId: string;
  drawerName: string;
  drawerAvatar: string;
  remainingSec: number;
  /** 描き手のみ、または roundResult 時に公開 */
  word?: string;
  /** 回答者向けヒント（例: "◯◯◯" → 終盤に1文字公開） */
  wordHint: string;
  wordLength: number;
  categoryLabel: string;
  /** choosing フェーズで描き手のみに見える候補 */
  choices?: { word: string; categoryLabel: string }[];
  strokes: DrawStroke[];
  messages: DrawQuizGuessMessage[];
  scores: DrawQuizScoreEntry[];
  solvedPlayerIds: string[];
}

/* ================= 人狼ゲーム ================= */
export type WerewolfRole = 'citizen' | 'werewolf' | 'seer' | 'knight' | 'madman';

export interface WerewolfSettings {
  werewolfCount: 1 | 2;
  includeSeer: boolean;
  includeKnight: boolean;
  includeMadman: boolean;
  dayDurationSec: 120 | 180 | 300;
}

export interface WerewolfSeerReport {
  day: number;
  targetId: string;
  targetName: string;
  isWerewolf: boolean;
}

export interface WerewolfPlayerView {
  playerId: string;
  playerName: string;
  avatar: string;
  color: string;
  alive: boolean;
  /** 結果フェーズのみ、または仲間の人狼同士のみ公開 */
  role?: WerewolfRole;
}

export interface WerewolfVoteResult {
  targetId: string;
  targetName: string;
  targetAvatar: string;
  count: number;
  voterNames: string[];
}

export interface WerewolfState {
  phase: 'night' | 'day' | 'voting' | 'result';
  dayNumber: number;
  myRole: WerewolfRole | 'spectator';
  myAlive: boolean;
  /** 仲間の人狼ID（人狼のみ見える） */
  fellowWolfIds?: string[];
  /** 占い師のみ見える占い結果履歴 */
  seerReports?: WerewolfSeerReport[];
  /** 夜フェーズ：行動済みプレイヤーID */
  nightDonePlayerIds: string[];
  myNightDone: boolean;
  myNightTargetId?: string;
  /** 朝のお知らせ（誰が襲撃されたか・平和だったか） */
  morningAnnouncement?: string;
  /** 昼のタイマー */
  remainingSec: number;
  timerPaused: boolean;
  /** 投票フェーズ */
  isRunoff: boolean;
  candidateIds: string[];
  votedPlayerIds: string[];
  myVoteTargetId?: string;
  lastExecutedName?: string;
  lastVoteResults?: WerewolfVoteResult[];
  /** 参加者一覧 */
  players: WerewolfPlayerView[];
  /** 結果フェーズ */
  winner?: 'citizens' | 'werewolves';
  logs: string[];
}

/* ================= 大富豪 ================= */
export type CardSuit = 'spades' | 'hearts' | 'diamonds' | 'clubs' | 'joker';

export interface PlayingCard {
  id: string;
  suit: CardSuit;
  /** 3..15 (11=J, 12=Q, 13=K, 14=A, 15=2, 16=Joker) */
  rank: number;
  label: string; // '3'..'A','2','JOKER'
}

export interface DaifugoSettings {
  enable8Cut: boolean;
  enableRevolution: boolean;
}

export interface DaifugoPlayerView {
  playerId: string;
  playerName: string;
  avatar: string;
  color: string;
  cardCount: number;
  passed: boolean;
  rankOrder?: number; // 1 = 大富豪 ...
  rankTitle?: string;
}

export interface DaifugoTablePlay {
  playerId: string;
  playerName: string;
  cards: PlayingCard[];
  effectiveRank: number;
  count: number;
  isSingleJoker: boolean;
}

export interface DaifugoState {
  phase: 'playing' | 'result';
  players: DaifugoPlayerView[];
  currentTurnPlayerId: string;
  myHand: PlayingCard[];
  table: DaifugoTablePlay | null;
  isRevolution: boolean;
  lastActionText: string;
  enable8Cut: boolean;
  enableRevolution: boolean;
}

/* ================= ルーム共通 ================= */
export interface RoomState {
  code: string;
  players: Player[];
  selectedGame: GameId;
  status: 'lobby' | 'playing';
  unanimousSettings: UnanimousSettings;
  ngWordSettings: NgWordSettings;
  wordWolfSettings: WordWolfSettings;
  drawQuizSettings: DrawQuizSettings;
  werewolfSettings: WerewolfSettings;
  daifugoSettings: DaifugoSettings;
  unanimous?: UnanimousState;
  ngWord?: NgWordState;
  wordWolf?: WordWolfState;
  drawQuiz?: DrawQuizState;
  werewolf?: WerewolfState;
  daifugo?: DaifugoState;
}

export interface ProfilePayload {
  sessionId: string;
  name: string;
  avatar: string;
  color: string;
}

export interface ActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

export const AVATAR_OPTIONS = [
  '🐶', '🐱', '🐰', '🐻', '🐼', '🦊', '🐧', '🐸',
  '🦁', '🐯', '🐨', '🐹', '🦄', '🐙', '🦖', '👻',
  '🤖', '👽', '🍕', '🍩', '🍓', '⭐', '🔥', '👑',
] as const;

export const COLOR_OPTIONS = [
  '#FF6B6B',
  '#FF9F43',
  '#FECA57',
  '#2ECC71',
  '#1DD1A1',
  '#48DBFB',
  '#54A0FF',
  '#9B59B6',
  '#FF78C4',
] as const;

export const PROMPT_CATEGORIES: {
  id: PromptCategory;
  label: string;
  emoji: string;
}[] = [
  { id: 'all', label: 'おまかせ（全部）', emoji: '🎲' },
  { id: 'food', label: '食べ物・飲み物', emoji: '🍙' },
  { id: 'animal', label: '動物・生き物', emoji: '🐾' },
  { id: 'daily', label: '学校・日常', emoji: '🏫' },
  { id: 'entertainment', label: 'エンタメ・キャラ', emoji: '🎮' },
  { id: 'whatif', label: '定番・もしも', emoji: '✨' },
];

export const WORD_WOLF_CATEGORIES: {
  id: WordWolfCategory;
  label: string;
  emoji: string;
}[] = [
  { id: 'all', label: 'おまかせ（全部）', emoji: '🎲' },
  { id: 'food', label: '食べ物・飲み物', emoji: '🍔' },
  { id: 'daily', label: '日常・生活', emoji: '🏠' },
  { id: 'entertainment', label: 'エンタメ・遊び', emoji: '🎬' },
];

export const DRAW_QUIZ_CATEGORIES: {
  id: DrawQuizCategory;
  label: string;
  emoji: string;
}[] = [
  { id: 'all', label: 'おまかせ（全部）', emoji: '🎲' },
  { id: 'food', label: '食べ物', emoji: '🍰' },
  { id: 'animal', label: '動物・生き物', emoji: '🐼' },
  { id: 'object', label: 'もの・乗り物', emoji: '🚀' },
  { id: 'action', label: 'キャラ・スポーツ・自然', emoji: '⚽' },
];

export const WEREWOLF_ROLE_INFO: Record<
  WerewolfRole,
  { name: string; emoji: string; team: 'citizens' | 'werewolves'; desc: string }
> = {
  citizen: {
    name: '市民',
    emoji: '😊',
    team: 'citizens',
    desc: '特別な能力はありません。話し合いと投票で人狼を見つけ出しましょう！',
  },
  werewolf: {
    name: '人狼',
    emoji: '🐺',
    team: 'werewolves',
    desc: '毎晩（2日目から）市民を1人襲撃します。正体を隠して人狼と同数以下まで減らせば勝利！',
  },
  seer: {
    name: '占い師',
    emoji: '🔮',
    team: 'citizens',
    desc: '毎晩1人を占い、「市民陣営（白）」か「人狼（黒）」かを知ることができます。',
  },
  knight: {
    name: '騎士',
    emoji: '🛡️',
    team: 'citizens',
    desc: '2日目の夜から毎晩1人（自分以外）を人狼の襲撃から守ることができます。',
  },
  madman: {
    name: '狂人',
    emoji: '🤡',
    team: 'werewolves',
    desc: '人狼陣営の味方！能力はありませんが、占い師には「白（市民）」と判定されます。',
  },
};
