import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Home,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  Sun,
  Vote,
} from 'lucide-react';
import { WEREWOLF_ROLE_INFO, type RoomState } from '../../shared/types';
import { Confetti } from './Confetti';
import { sfx } from '../utils/sound';

interface WerewolfGameProps {
  room: RoomState;
  myId: string;
  error: string | null;
  onNightAction: (targetId?: string) => void;
  onForceResolveNight: () => void;
  onExtendTimer: (addSec: number) => void;
  onTogglePause: () => void;
  onStartVoting: () => void;
  onCastVote: (targetId: string) => void;
  onForceTally: () => void;
  onRestart: () => void;
  onReturnToLobby: () => void;
}

function formatTime(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function WerewolfGame({
  room,
  myId,
  error,
  onNightAction,
  onForceResolveNight,
  onExtendTimer,
  onTogglePause,
  onStartVoting,
  onCastVote,
  onForceTally,
  onRestart,
  onReturnToLobby,
}: WerewolfGameProps) {
  const game = room.werewolf!;
  const me = room.players.find((p) => p.id === myId);
  const isHost = Boolean(me?.isHost);

  const [hideRole, setHideRole] = useState(false);
  const [selectedNightTarget, setSelectedNightTarget] = useState<string | null>(null);
  const [selectedVoteTarget, setSelectedVoteTarget] = useState<string | null>(null);

  const prevPhaseRef = useRef(`${game.phase}-${game.dayNumber}-${game.isRunoff}`);

  useEffect(() => {
    const key = `${game.phase}-${game.dayNumber}-${game.isRunoff}`;
    if (prevPhaseRef.current !== key) {
      setSelectedNightTarget(null);
      setSelectedVoteTarget(null);
      if (game.phase === 'day' || game.phase === 'voting') sfx.reveal();
      if (game.phase === 'result') sfx.success();
    }
    prevPhaseRef.current = key;
  }, [game.phase, game.dayNumber, game.isRunoff]);

  const roleInfo =
    game.myRole !== 'spectator' ? WEREWOLF_ROLE_INFO[game.myRole] : null;
  const alivePlayers = game.players.filter((p) => p.alive);
  const fellowWolves = game.players.filter(
    (p) => p.playerId !== myId && game.fellowWolfIds?.includes(p.playerId)
  );

  // 夜に対象を選ぶ必要があるかどうか
  const needsNightTarget =
    game.myAlive &&
    ((game.myRole === 'seer') ||
      (game.myRole === 'werewolf' && game.dayNumber >= 2) ||
      (game.myRole === 'knight' && game.dayNumber >= 2));

  const nightTargetCandidates = alivePlayers.filter((p) => {
    if (p.playerId === myId) return false;
    if (game.myRole === 'werewolf' && game.fellowWolfIds?.includes(p.playerId)) {
      return false;
    }
    return true;
  });

  const latestSeerReport =
    game.seerReports && game.seerReports.length > 0
      ? game.seerReports[game.seerReports.length - 1]
      : null;

  return (
    <div className="col-gap">
      <Confetti active={game.phase === 'result'} />

      {/* 自分の役職カード（結果前までいつでも確認・隠し可能） */}
      {game.phase !== 'result' && roleInfo && (
        <section
          className={`werewolf-role-bar ${
            roleInfo.team === 'werewolves' ? 'wolf-team' : 'citizen-team'
          }`}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: '1.8rem' }}>
                {hideRole ? '🙈' : roleInfo.emoji}
              </span>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 900, opacity: 0.75 }}>
                  あなたの役職 {!game.myAlive && '（脱落・観戦中）'}
                </div>
                <div style={{ fontSize: '1.15rem', fontWeight: 900 }}>
                  {hideRole ? '●●●●' : `${roleInfo.name}（${roleInfo.team === 'werewolves' ? '人狼陣営' : '市民陣営'}）`}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-white btn-sm"
              onClick={() => setHideRole((v) => !v)}
            >
              {hideRole ? <Eye size={15} /> : <EyeOff size={15} />}
              {hideRole ? '表示' : '隠す'}
            </button>
          </div>
          {!hideRole && (
            <>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, marginTop: 6 }}>
                {roleInfo.desc}
              </div>
              {fellowWolves.length > 0 && (
                <div style={{ fontSize: '0.82rem', fontWeight: 900, marginTop: 6, color: '#b91c1c' }}>
                  🐺 仲間の人狼：{fellowWolves.map((w) => `${w.avatar}${w.playerName}`).join('、')}
                </div>
              )}
              {game.seerReports && game.seerReports.length > 0 && (
                <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {game.seerReports.map((rep) => (
                    <span
                      key={`${rep.day}-${rep.targetId}`}
                      style={{
                        background: rep.isWerewolf ? '#fee2e2' : '#dcfce7',
                        border: '1.5px solid var(--border)',
                        borderRadius: 999,
                        padding: '2px 9px',
                        fontSize: '0.78rem',
                        fontWeight: 900,
                      }}
                    >
                      🔮 {rep.day}日目 {rep.targetName} → {rep.isWerewolf ? '🐺 人狼(黒)' : '😊 市民(白)'}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {error && <div className="error-banner">{error}</div>}

      {/* フェーズ1：夜 */}
      {game.phase === 'night' && (
        <>
          <section className="prompt-card werewolf-night-card">
            <div className="prompt-tag" style={{ background: '#312e81', color: '#ffffff' }}>
              <Moon size={13} /> {game.dayNumber}日目の夜
            </div>
            <h2 className="prompt-text" style={{ color: '#ffffff' }}>
              {game.dayNumber === 1
                ? '役職を確認して夜を過ごそう'
                : 'それぞれの能力を使おう'}
            </h2>
            {game.lastExecutedName && (
              <p style={{ color: '#fde68a', fontWeight: 800, fontSize: '0.88rem', margin: '8px 0 0' }}>
                ⚖️ 昼の投票で {game.lastExecutedName} さんが追放されました
              </p>
            )}
          </section>

          <section className="pop-card col-gap">
            {!game.myAlive ? (
              <div style={{ textAlign: 'center', fontWeight: 800 }}>
                👻 あなたは脱落しています。生存者の夜の行動が終わるのを待ちましょう…
              </div>
            ) : !game.myNightDone ? (
              needsNightTarget ? (
                <>
                  <div style={{ fontWeight: 900, textAlign: 'center' }}>
                    {game.myRole === 'seer' && '🔮 占いたい人を1人えらんでください'}
                    {game.myRole === 'werewolf' && '🐺 今夜、襲撃する相手を1人えらんでください'}
                    {game.myRole === 'knight' && '🛡️ 今夜、人狼から護衛する相手を1人えらんでください'}
                  </div>
                  <div className="vote-grid">
                    {nightTargetCandidates.map((p) => (
                      <button
                        key={p.playerId}
                        type="button"
                        className={`vote-card ${selectedNightTarget === p.playerId ? 'selected' : ''}`}
                        onClick={() => {
                          sfx.pop();
                          setSelectedNightTarget(p.playerId);
                        }}
                      >
                        <span
                          className="avatar-circle"
                          style={{
                            width: 40,
                            height: 40,
                            backgroundColor: p.color,
                            fontSize: '1.3rem',
                          }}
                        >
                          {p.avatar}
                        </span>
                        <span style={{ fontWeight: 900, fontSize: '0.92rem' }}>
                          {p.playerName}
                        </span>
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!selectedNightTarget}
                    onClick={() => {
                      if (!selectedNightTarget) return;
                      sfx.submit();
                      onNightAction(selectedNightTarget);
                    }}
                  >
                    <Shield size={18} />
                    この相手に決定する！
                  </button>
                </>
              ) : (
                <div className="col-gap" style={{ textAlign: 'center' }}>
                  <div style={{ fontWeight: 800 }}>
                    {game.dayNumber === 1 && game.myRole === 'werewolf'
                      ? '1日目の夜は襲撃がありません。仲間の人狼と自分の役職を確認したら次へ進もう！'
                      : '今夜あなたが使う能力はありません。朝を待ちましょう！'}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      sfx.submit();
                      onNightAction(undefined);
                    }}
                  >
                    <Moon size={18} />
                    準備OK（夜を過ごす）
                  </button>
                </div>
              )
            ) : (
              <div style={{ textAlign: 'center' }} className="col-gap">
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    color: '#16a34a',
                    fontWeight: 900,
                  }}
                >
                  <CheckCircle2 size={22} />
                  夜の行動が完了しました！
                </div>
                {game.myRole === 'seer' && latestSeerReport?.day === game.dayNumber && (
                  <div
                    style={{
                      background: latestSeerReport.isWerewolf ? '#fee2e2' : '#dcfce7',
                      border: '2px solid var(--border)',
                      borderRadius: 14,
                      padding: 12,
                      fontWeight: 900,
                    }}
                  >
                    🔮 占い結果：{latestSeerReport.targetName} さんは{' '}
                    {latestSeerReport.isWerewolf ? '🐺【人狼（黒）】' : '😊【市民陣営（白）】'} でした！
                  </div>
                )}
                <div className="muted-note">
                  全員の行動が終わると自動で朝になります…
                </div>
              </div>
            )}
          </section>

          <section className="pop-card pop-card-tight">
            <div className="section-title">
              <span>
                夜の進行状況（{game.nightDonePlayerIds.length} / {alivePlayers.length}人）
              </span>
            </div>
            <div className="status-list">
              {alivePlayers.map((p) => {
                const done = game.nightDonePlayerIds.includes(p.playerId);
                return (
                  <div key={p.playerId} className={`status-pill ${done ? 'done' : ''}`}>
                    <span>{p.avatar}</span>
                    <span>{p.playerName}</span>
                    <span>{done ? '✅' : '🌙'}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {isHost && (
            <div className="row-gap">
              <button
                type="button"
                className="btn btn-yellow btn-sm"
                style={{ flex: 1 }}
                onClick={onForceResolveNight}
              >
                強制的に朝へすすめる
              </button>
              <button
                type="button"
                className="btn btn-white btn-sm"
                onClick={onReturnToLobby}
              >
                <Home size={15} />
                ロビー
              </button>
            </div>
          )}
        </>
      )}

      {/* フェーズ2：昼の議論 */}
      {game.phase === 'day' && (
        <>
          <div className="stats-strip" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div className="stat-box">
              <div className="stat-label">
                <Sun size={12} style={{ verticalAlign: '-1px' }} /> じかん
              </div>
              <div className="stat-value">{game.dayNumber}日目の昼</div>
            </div>
            <div className={`stat-box ${game.remainingSec <= 20 ? 'streak-hot' : ''}`}>
              <div className="stat-label">
                <Clock size={12} style={{ verticalAlign: '-1px' }} /> のこり議論時間
                {game.timerPaused ? '（停止）' : ''}
              </div>
              <div
                className="stat-value"
                style={{ color: game.remainingSec <= 20 ? '#dc2626' : undefined }}
              >
                {formatTime(game.remainingSec)}
              </div>
            </div>
          </div>

          {game.morningAnnouncement && (
            <div className="verdict-banner pending">
              <h3 className="verdict-title" style={{ fontSize: '1.18rem' }}>
                {game.morningAnnouncement}
              </h3>
            </div>
          )}

          <section className="pop-card pop-card-tight">
            <div className="section-title">
              <span>🗣️ 生存メンバー（{alivePlayers.length} / {game.players.length}人）</span>
            </div>
            <div className="player-grid">
              {game.players.map((p) => (
                <div
                  key={p.playerId}
                  className={`player-chip ${p.alive ? '' : 'offline'}`}
                >
                  <span
                    className="avatar-circle"
                    style={{
                      width: 34,
                      height: 34,
                      backgroundColor: p.color,
                      fontSize: '1.15rem',
                    }}
                  >
                    {p.alive ? p.avatar : '👻'}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div className="player-chip-name">{p.playerName}</div>
                    <div className="player-chip-meta">
                      {p.alive ? '生存' : '脱落'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {isHost && (
            <div className="col-gap" style={{ gap: 8 }}>
              <div className="row-gap">
                <button
                  type="button"
                  className="btn btn-white btn-sm"
                  style={{ flex: 1 }}
                  onClick={onTogglePause}
                >
                  {game.timerPaused ? <Play size={15} /> : <Pause size={15} />}
                  {game.timerPaused ? '再開' : '一時停止'}
                </button>
                <button
                  type="button"
                  className="btn btn-white btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => onExtendTimer(60)}
                >
                  <Plus size={15} />
                  1分延長
                </button>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onStartVoting}
              >
                <Vote size={19} />
                話し合い終了・追放投票へ！
              </button>
              <button
                type="button"
                className="btn btn-white btn-sm"
                style={{ alignSelf: 'center' }}
                onClick={onReturnToLobby}
              >
                <Home size={15} />
                ロビーに戻る
              </button>
            </div>
          )}
        </>
      )}

      {/* フェーズ3：投票 */}
      {game.phase === 'voting' && (
        <>
          <section className="prompt-card">
            <div className={`prompt-tag ${game.isRunoff ? 'custom' : ''}`}>
              {game.isRunoff ? '🔥 決選投票！' : `🗳️ ${game.dayNumber}日目の追放投票`}
            </div>
            <h2 className="prompt-text">人狼だと思う人を1人えらぼう！</h2>
          </section>

          <section className="pop-card col-gap">
            {!game.myAlive ? (
              <div style={{ textAlign: 'center', fontWeight: 800 }}>
                👻 脱落しているため投票を見守っています…
              </div>
            ) : !game.myVoteTargetId ? (
              <>
                <div className="vote-grid">
                  {game.players
                    .filter((p) => game.candidateIds.includes(p.playerId))
                    .map((p) => {
                      const isSelf = p.playerId === myId && game.candidateIds.length > 1;
                      return (
                        <button
                          key={p.playerId}
                          type="button"
                          disabled={isSelf}
                          className={`vote-card ${selectedVoteTarget === p.playerId ? 'selected' : ''}`}
                          onClick={() => {
                            sfx.pop();
                            setSelectedVoteTarget(p.playerId);
                          }}
                        >
                          <span
                            className="avatar-circle"
                            style={{
                              width: 40,
                              height: 40,
                              backgroundColor: p.color,
                              fontSize: '1.3rem',
                            }}
                          >
                            {p.avatar}
                          </span>
                          <span style={{ fontWeight: 900 }}>{p.playerName}</span>
                        </button>
                      );
                    })}
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!selectedVoteTarget}
                  onClick={() => {
                    if (!selectedVoteTarget) return;
                    sfx.submit();
                    onCastVote(selectedVoteTarget);
                  }}
                >
                  <Vote size={18} />
                  この人に投票する！
                </button>
              </>
            ) : (
              <div style={{ textAlign: 'center' }} className="col-gap">
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    color: '#16a34a',
                    fontWeight: 900,
                  }}
                >
                  <CheckCircle2 size={22} />
                  投票完了！他のメンバーを待っています…
                </div>
              </div>
            )}
          </section>

          <section className="pop-card pop-card-tight">
            <div className="section-title">
              <span>
                投票状況（{game.votedPlayerIds.length} / {alivePlayers.length}人）
              </span>
            </div>
            <div className="status-list">
              {alivePlayers.map((p) => {
                const done = game.votedPlayerIds.includes(p.playerId);
                return (
                  <div key={p.playerId} className={`status-pill ${done ? 'done' : ''}`}>
                    <span>{p.avatar}</span>
                    <span>{p.playerName}</span>
                    <span>{done ? '✅' : '🤔'}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {isHost && (
            <button type="button" className="btn btn-yellow" onClick={onForceTally}>
              今すぐ開票する
            </button>
          )}
        </>
      )}

      {/* フェーズ4：結果発表 */}
      {game.phase === 'result' && (
        <>
          <div
            className={`verdict-banner ${
              game.winner === 'citizens' ? 'matched' : 'mismatched'
            }`}
          >
            <h3 className="verdict-title">
              {game.winner === 'citizens'
                ? '🎉 市民陣営の勝利！！'
                : '🐺 人狼陣営の勝利！！'}
            </h3>
            <p className="verdict-sub">
              {game.winner === 'citizens'
                ? 'すべての人狼を追放し、村に平和が戻りました！'
                : '人狼たちが村を支配しました…！'}
            </p>
          </div>

          <section className="pop-card pop-card-tight">
            <div className="section-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={18} />
                全員の役職ネタばらし
              </span>
            </div>
            <div className="answers-grid">
              {game.players.map((p) => {
                const info = p.role ? WEREWOLF_ROLE_INFO[p.role] : null;
                const isWolfTeam = info?.team === 'werewolves';
                return (
                  <div
                    key={p.playerId}
                    className="answer-card"
                    style={{
                      backgroundColor: isWolfTeam ? '#FEE2E2' : '#DCFCE7',
                    }}
                  >
                    <div className="answer-card-player">
                      <span
                        className="avatar-circle"
                        style={{
                          width: 28,
                          height: 28,
                          backgroundColor: p.color,
                          fontSize: '0.95rem',
                          borderWidth: 2,
                        }}
                      >
                        {p.avatar}
                      </span>
                      <span>{p.playerName}</span>
                    </div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 900 }}>
                      {info?.emoji} {info?.name}
                    </div>
                    <div style={{ fontSize: '0.74rem', fontWeight: 800, opacity: 0.75 }}>
                      {p.alive ? '生存' : '脱落'}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 試合ログ */}
          <section className="pop-card pop-card-tight">
            <div className="section-title">
              <span>📜 試合のあゆみ</span>
            </div>
            <div className="col-gap" style={{ gap: 6 }}>
              {game.logs.map((line, idx) => (
                <div
                  key={idx}
                  style={{
                    fontSize: '0.84rem',
                    fontWeight: 800,
                    background: '#f8fafc',
                    borderRadius: 10,
                    padding: '6px 10px',
                    border: '1.5px solid #e2e8f0',
                  }}
                >
                  {line}
                </div>
              ))}
            </div>
          </section>

          {isHost ? (
            <div className="col-gap">
              <button type="button" className="btn btn-primary" onClick={onRestart}>
                <RotateCcw size={18} />
                もう1回あそぶ！
              </button>
              <button type="button" className="btn btn-white" onClick={onReturnToLobby}>
                <Home size={18} />
                ロビーに戻る
              </button>
            </div>
          ) : (
            <div className="pop-card pop-card-tight" style={{ textAlign: 'center' }}>
              <div style={{ fontWeight: 900 }}>ホストの操作を待っています...</div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
