import { useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Link2,
  Play,
  Sparkles,
  Users,
  Wand2,
} from 'lucide-react';
import {
  DRAW_QUIZ_CATEGORIES,
  PROMPT_CATEGORIES,
  WORD_WOLF_CATEGORIES,
  type DaifugoSettings,
  type DrawQuizSettings,
  type GameId,
  type NgWordMode,
  type PromptCategory,
  type RoomState,
  type WerewolfSettings,
  type WordWolfCategory,
} from '../../shared/types';

interface LobbyScreenProps {
  room: RoomState;
  myId: string;
  error: string | null;
  onCopyInvite: () => void;
  onCopyCode: () => void;
  copiedType: 'link' | 'code' | null;
  onSelectGame: (gameId: GameId) => void;
  onUpdateUnanimousSettings: (patch: {
    category?: PromptCategory;
    autoReveal?: boolean;
  }) => void;
  onUpdateNgWordSettings: (patch: { mode?: NgWordMode }) => void;
  onUpdateWordWolfSettings: (patch: {
    category?: WordWolfCategory;
    wolfCount?: 1 | 2;
    durationSec?: number;
  }) => void;
  onUpdateDrawQuizSettings: (patch: Partial<DrawQuizSettings>) => void;
  onUpdateWerewolfSettings: (patch: Partial<WerewolfSettings>) => void;
  onUpdateDaifugoSettings: (patch: Partial<DaifugoSettings>) => void;
  onStartGame: (customPrompt?: string) => void;
  onTransferHost: (playerId: string) => void;
}

const DURATION_OPTIONS = [
  { sec: 60, label: '1分' },
  { sec: 120, label: '2分' },
  { sec: 180, label: '3分' },
  { sec: 300, label: '5分' },
];

const GAME_CATALOG: {
  id: GameId;
  emoji: string;
  title: string;
  desc: string;
  req: string;
}[] = [
  {
    id: 'unanimous',
    emoji: '🤝',
    title: '全員一致ゲーム',
    desc: 'お題に全員同じ答えを目指そう！',
    req: '2人〜',
  },
  {
    id: 'ng-word',
    emoji: '🚫',
    title: 'NGワードゲーム',
    desc: '自分のNGワードを言ったらアウト！',
    req: '2人〜',
  },
  {
    id: 'word-wolf',
    emoji: '🐺',
    title: 'ワードウルフ',
    desc: '少数派のお題を持つウルフを探せ！',
    req: '3人〜',
  },
  {
    id: 'draw-quiz',
    emoji: '🖍️',
    title: 'お絵描きクイズ',
    desc: 'リアルタイム描画＆早押し当てっこ！',
    req: '2人〜',
  },
  {
    id: 'werewolf',
    emoji: '🌕',
    title: '人狼ゲーム',
    desc: '司会不要！役職＆昼夜を自動進行！',
    req: '4人〜',
  },
  {
    id: 'daifugo',
    emoji: '🃏',
    title: '大富豪',
    desc: '8切り・革命・スペ3返し対応！',
    req: '2〜6人',
  },
];

export function LobbyScreen({
  room,
  myId,
  error,
  onCopyInvite,
  onCopyCode,
  copiedType,
  onSelectGame,
  onUpdateUnanimousSettings,
  onUpdateNgWordSettings,
  onUpdateWordWolfSettings,
  onUpdateDrawQuizSettings,
  onUpdateWerewolfSettings,
  onUpdateDaifugoSettings,
  onStartGame,
  onTransferHost,
}: LobbyScreenProps) {
  const me = room.players.find((p) => p.id === myId);
  const isHost = Boolean(me?.isHost);
  const onlinePlayers = room.players.filter((p) => p.connected);
  const minPlayers =
    room.selectedGame === 'werewolf'
      ? 4
      : room.selectedGame === 'word-wolf'
      ? 3
      : 2;
  const canStart = onlinePlayers.length >= minPlayers;
  const missingCount = Math.max(0, minPlayers - onlinePlayers.length);

  const [useCustomStart, setUseCustomStart] = useState(false);
  const [customPrompt, setCustomPrompt] = useState('');

  return (
    <div className="col-gap">
      {/* ルーム番号＆招待リンク */}
      <div className="room-code-banner">
        <div>
          <div className="room-code-label">ルーム番号（Discordで共有しよう）</div>
          <div className="room-code-value">{room.code}</div>
        </div>
        <div className="share-actions">
          <button type="button" className="btn btn-white btn-sm" onClick={onCopyInvite}>
            {copiedType === 'link' ? <Check size={16} /> : <Link2 size={16} />}
            {copiedType === 'link' ? 'コピー済み！' : '招待URLをコピー'}
          </button>
          <button type="button" className="btn btn-white btn-sm" onClick={onCopyCode}>
            {copiedType === 'code' ? <Check size={16} /> : <Copy size={16} />}
            {copiedType === 'code' ? 'OK' : '番号コピー'}
          </button>
        </div>
      </div>

      {/* 参加者一覧 */}
      <section className="pop-card pop-card-tight">
        <div className="section-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Users size={18} />
            さんかメンバー（{onlinePlayers.length}人）
          </span>
          {isHost && (
            <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
              あなたはホスト 👑
            </span>
          )}
        </div>

        <div className="player-grid">
          {room.players.map((player) => (
            <div
              key={player.id}
              className={`player-chip ${player.id === myId ? 'is-me' : ''} ${
                player.connected ? '' : 'offline'
              }`}
            >
              <div
                className="avatar-circle"
                style={{
                  width: 38,
                  height: 38,
                  backgroundColor: player.color,
                  fontSize: '1.25rem',
                }}
              >
                {player.avatar}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="player-chip-name">{player.name}</div>
                <div className="player-chip-meta">
                  {player.isHost && (
                    <>
                      <Crown size={12} className="host-crown" />
                      ホスト
                    </>
                  )}
                  {!player.isHost && player.id === myId && 'あなた'}
                  {!player.connected && '（再接続まち）'}
                </div>
              </div>
              {isHost && !player.isHost && player.connected && (
                <button
                  type="button"
                  title="この人にホストをわたす"
                  onClick={() => onTransferHost(player.id)}
                  style={{
                    border: 'none',
                    background: 'transparent',
                    cursor: 'pointer',
                    padding: 4,
                    opacity: 0.45,
                  }}
                >
                  <Crown size={15} />
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* ゲーム選択（6タイトル！） */}
      <section className="pop-card pop-card-tight">
        <div className="section-title">
          <span>🎮 あそぶゲームをえらぶ（6種類）</span>
          {!isHost && (
            <span style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
              ホストが選択します
            </span>
          )}
        </div>

        <div className="game-cards">
          {GAME_CATALOG.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`game-card ${room.selectedGame === g.id ? 'selected' : ''}`}
              onClick={() => isHost && onSelectGame(g.id)}
            >
              <span className="player-req-badge">{g.req}</span>
              <div className="game-card-emoji">{g.emoji}</div>
              <div className="game-card-title">{g.title}</div>
              <div className="game-card-desc">{g.desc}</div>
            </button>
          ))}
        </div>
      </section>

      {/* 各ゲームごとのルール設定 */}
      {room.selectedGame === 'unanimous' && (
        <section className="pop-card pop-card-tight col-gap">
          <div className="section-title" style={{ marginBottom: 0 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={18} />
              全員一致ゲームのせってい
            </span>
          </div>

          <div className="category-pills">
            {PROMPT_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                disabled={!isHost}
                className={`category-pill ${
                  room.unanimousSettings.category === cat.id ? 'active' : ''
                }`}
                onClick={() => onUpdateUnanimousSettings({ category: cat.id })}
              >
                {cat.emoji} {cat.label}
              </button>
            ))}
          </div>

          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 900, fontSize: '0.9rem' }}>
                全員回答したら自動で一斉オープン
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', fontWeight: 700 }}>
                OFFにするとホストが「せーの！」で開きます
              </div>
            </div>
            <button
              type="button"
              disabled={!isHost}
              className={`switch-btn ${room.unanimousSettings.autoReveal ? 'on' : ''}`}
              onClick={() =>
                isHost &&
                onUpdateUnanimousSettings({
                  autoReveal: !room.unanimousSettings.autoReveal,
                })
              }
            >
              <span className="switch-knob" />
            </button>
          </div>

          {isHost && (
            <div className="col-gap" style={{ gap: 8 }}>
              <button
                type="button"
                className="btn btn-white btn-sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={() => setUseCustomStart((v) => !v)}
              >
                <Wand2 size={16} />
                {useCustomStart ? 'おまかせお題にもどす' : '1問目をオリジナルお題にする'}
              </button>

              {useCustomStart && (
                <input
                  className="pop-input"
                  type="text"
                  maxLength={80}
                  placeholder="例：このサーバーで一番おもしろい人といえば？"
                  value={customPrompt}
                  onChange={(e) => setCustomPrompt(e.target.value)}
                />
              )}
            </div>
          )}
        </section>
      )}

      {room.selectedGame === 'ng-word' && (
        <section className="pop-card pop-card-tight col-gap">
          <div className="section-title" style={{ marginBottom: 0 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={18} />
              NGワードの決め方
            </span>
          </div>

          <div className="tab-switch">
            <button
              type="button"
              disabled={!isHost}
              className={`tab-btn ${room.ngWordSettings.mode === 'auto' ? 'active' : ''}`}
              onClick={() => isHost && onUpdateNgWordSettings({ mode: 'auto' })}
            >
              🎲 おまかせ自動配布
            </button>
            <button
              type="button"
              disabled={!isHost}
              className={`tab-btn ${room.ngWordSettings.mode === 'custom' ? 'active' : ''}`}
              onClick={() => isHost && onUpdateNgWordSettings({ mode: 'custom' })}
            >
              ✍️ みんなで決め合う
            </button>
          </div>
        </section>
      )}

      {room.selectedGame === 'word-wolf' && (
        <section className="pop-card pop-card-tight col-gap">
          <div className="section-title" style={{ marginBottom: 0 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={18} />
              ワードウルフのせってい
            </span>
          </div>

          <div>
            <span className="field-label">お題カテゴリ</span>
            <div className="category-pills">
              {WORD_WOLF_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  disabled={!isHost}
                  className={`category-pill ${
                    room.wordWolfSettings.category === cat.id ? 'active' : ''
                  }`}
                  onClick={() => onUpdateWordWolfSettings({ category: cat.id })}
                >
                  {cat.emoji} {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="field-label">話し合い時間</span>
            <div className="category-pills">
              {DURATION_OPTIONS.map((opt) => (
                <button
                  key={opt.sec}
                  type="button"
                  disabled={!isHost}
                  className={`category-pill ${
                    room.wordWolfSettings.durationSec === opt.sec ? 'active' : ''
                  }`}
                  onClick={() => onUpdateWordWolfSettings({ durationSec: opt.sec })}
                >
                  ⏱️ {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="field-label">ウルフの人数</span>
            <div className="category-pills">
              {([1, 2] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  disabled={!isHost || (cnt === 2 && onlinePlayers.length < 5)}
                  className={`category-pill ${
                    room.wordWolfSettings.wolfCount === cnt ? 'active' : ''
                  }`}
                  onClick={() => onUpdateWordWolfSettings({ wolfCount: cnt })}
                >
                  🐺 {cnt}人{cnt === 2 ? '（5人〜）' : ''}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {room.selectedGame === 'draw-quiz' && (
        <section className="pop-card pop-card-tight col-gap">
          <div className="section-title" style={{ marginBottom: 0 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={18} />
              お絵描きクイズのせってい
            </span>
          </div>

          <div>
            <span className="field-label">お題カテゴリ</span>
            <div className="category-pills">
              {DRAW_QUIZ_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  disabled={!isHost}
                  className={`category-pill ${
                    room.drawQuizSettings.category === cat.id ? 'active' : ''
                  }`}
                  onClick={() => onUpdateDrawQuizSettings({ category: cat.id })}
                >
                  {cat.emoji} {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="row-gap" style={{ flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 150 }}>
              <span className="field-label">1人あたりの出題回数</span>
              <div className="category-pills">
                {([1, 2] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    disabled={!isHost}
                    className={`category-pill ${
                      room.drawQuizSettings.roundsPerPlayer === r ? 'active' : ''
                    }`}
                    onClick={() => onUpdateDrawQuizSettings({ roundsPerPlayer: r })}
                  >
                    {r}周
                  </button>
                ))}
              </div>
            </div>
            <div style={{ flex: 1, minWidth: 180 }}>
              <span className="field-label">制限時間</span>
              <div className="category-pills">
                {([60, 90, 120] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={!isHost}
                    className={`category-pill ${
                      room.drawQuizSettings.drawTimeSec === sec ? 'active' : ''
                    }`}
                    onClick={() => onUpdateDrawQuizSettings({ drawTimeSec: sec })}
                  >
                    {sec}秒
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {room.selectedGame === 'werewolf' && (
        <section className="pop-card pop-card-tight col-gap">
          <div className="section-title" style={{ marginBottom: 0 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={18} />
              人狼ゲームのせってい（4人〜）
            </span>
          </div>

          <div>
            <span className="field-label">人狼の数</span>
            <div className="category-pills">
              {([1, 2] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  disabled={!isHost || (cnt === 2 && onlinePlayers.length < 6)}
                  className={`category-pill ${
                    room.werewolfSettings.werewolfCount === cnt ? 'active' : ''
                  }`}
                  onClick={() => onUpdateWerewolfSettings({ werewolfCount: cnt })}
                >
                  🐺 {cnt}人{cnt === 2 ? '（6人〜）' : ''}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="field-label">入れる役職（残りは自動で市民になります）</span>
            <div className="category-pills">
              <button
                type="button"
                disabled={!isHost}
                className={`category-pill ${room.werewolfSettings.includeSeer ? 'active' : ''}`}
                onClick={() =>
                  onUpdateWerewolfSettings({
                    includeSeer: !room.werewolfSettings.includeSeer,
                  })
                }
              >
                🔮 占い師 {room.werewolfSettings.includeSeer ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                disabled={!isHost || onlinePlayers.length < 5}
                className={`category-pill ${room.werewolfSettings.includeKnight ? 'active' : ''}`}
                onClick={() =>
                  onUpdateWerewolfSettings({
                    includeKnight: !room.werewolfSettings.includeKnight,
                  })
                }
              >
                🛡️ 騎士（5人〜） {room.werewolfSettings.includeKnight ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                disabled={!isHost || onlinePlayers.length < 5}
                className={`category-pill ${room.werewolfSettings.includeMadman ? 'active' : ''}`}
                onClick={() =>
                  onUpdateWerewolfSettings({
                    includeMadman: !room.werewolfSettings.includeMadman,
                  })
                }
              >
                🤡 狂人（5人〜） {room.werewolfSettings.includeMadman ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <div>
            <span className="field-label">昼の話し合い時間</span>
            <div className="category-pills">
              {([120, 180, 300] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={!isHost}
                  className={`category-pill ${
                    room.werewolfSettings.dayDurationSec === sec ? 'active' : ''
                  }`}
                  onClick={() => onUpdateWerewolfSettings({ dayDurationSec: sec })}
                >
                  ⏱️ {sec / 60}分
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {room.selectedGame === 'daifugo' && (
        <section className="pop-card pop-card-tight col-gap">
          <div className="section-title" style={{ marginBottom: 0 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={18} />
              大富豪のルールせってい（2〜6人）
            </span>
          </div>

          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 900, fontSize: '0.9rem' }}>🔥 8切り（8を出したら場が流れる）</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', fontWeight: 700 }}>
                スペード3単体でのジョーカー返しも自動対応！
              </div>
            </div>
            <button
              type="button"
              disabled={!isHost}
              className={`switch-btn ${room.daifugoSettings.enable8Cut ? 'on' : ''}`}
              onClick={() =>
                isHost &&
                onUpdateDaifugoSettings({ enable8Cut: !room.daifugoSettings.enable8Cut })
              }
            >
              <span className="switch-knob" />
            </button>
          </div>

          <div className="toggle-row">
            <div>
              <div style={{ fontWeight: 900, fontSize: '0.9rem' }}>⚡ 革命（4枚同時出しで強さ逆転）</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', fontWeight: 700 }}>
                3が最強、2が最弱にひっくり返ります！
              </div>
            </div>
            <button
              type="button"
              disabled={!isHost}
              className={`switch-btn ${room.daifugoSettings.enableRevolution ? 'on' : ''}`}
              onClick={() =>
                isHost &&
                onUpdateDaifugoSettings({
                  enableRevolution: !room.daifugoSettings.enableRevolution,
                })
              }
            >
              <span className="switch-knob" />
            </button>
          </div>
        </section>
      )}

      {error && <div className="error-banner">{error}</div>}

      {/* スタートボタン */}
      {isHost ? (
        <div className="col-gap" style={{ gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!canStart}
            onClick={() =>
              onStartGame(
                room.selectedGame === 'unanimous' && useCustomStart
                  ? customPrompt.trim() || undefined
                  : undefined
              )
            }
          >
            <Play size={20} fill="currentColor" />
            {canStart
              ? 'ゲームスタート！'
              : `あと${missingCount}人参加するとスタートできます（${minPlayers}人〜）`}
          </button>
          {!canStart && (
            <p className="muted-note">
              上の「招待URLをコピー」を押してDiscordに貼ってメンバーを呼ぼう！
            </p>
          )}
        </div>
      ) : (
        <div className="pop-card pop-card-tight" style={{ textAlign: 'center' }}>
          <div style={{ fontWeight: 900, fontSize: '0.98rem' }}>
            ホストがゲームを開始するのを待っています...
          </div>
          <div className="muted-note" style={{ marginTop: 4 }}>
            通話しながら少し待っていてね！
          </div>
        </div>
      )}
    </div>
  );
}
