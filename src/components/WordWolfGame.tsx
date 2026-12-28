import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Home,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Vote,
} from 'lucide-react';
import type { RoomState } from '../../shared/types';
import { Confetti } from './Confetti';
import { sfx } from '../utils/sound';

interface WordWolfGameProps {
  room: RoomState;
  myId: string;
  error: string | null;
  onExtendTimer: (addSec: number) => void;
  onTogglePause: () => void;
  onStartVoting: () => void;
  onCastVote: (targetPlayerId: string) => void;
  onForceTally: () => void;
  onRestart: () => void;
  onReturnToLobby: () => void;
}

function formatTime(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function WordWolfGame({
  room,
  myId,
  error,
  onExtendTimer,
  onTogglePause,
  onStartVoting,
  onCastVote,
  onForceTally,
  onRestart,
  onReturnToLobby,
}: WordWolfGameProps) {
  const game = room.wordWolf!;
  const me = room.players.find((p) => p.id === myId);
  const isHost = Boolean(me?.isHost);
  const [hideWord, setHideWord] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState<string | null>(null);

  const prevPhaseRef = useRef(game.phase);
  const prevRunoffRef = useRef(game.isRunoff);

  useEffect(() => {
    if (prevPhaseRef.current !== game.phase) {
      if (game.phase === 'voting') {
        sfx.reveal();
        setSelectedTarget(null);
      } else if (game.phase === 'result') {
        sfx.success();
      }
    } else if (game.phase === 'voting' && !prevRunoffRef.current && game.isRunoff) {
      sfx.reveal();
      setSelectedTarget(null);
    }
    prevPhaseRef.current = game.phase;
    prevRunoffRef.current = game.isRunoff;
  }, [game.phase, game.isRunoff]);

  const onlinePlayers = room.players.filter((p) => p.connected);
  const candidates = room.players.filter((p) => game.candidateIds.includes(p.id));
  const hasVoted = Boolean(game.myVoteTargetId);
  const eliminatedPlayer = game.eliminatedPlayerId
    ? room.players.find((p) => p.id === game.eliminatedPlayerId)
    : null;

  return (
    <div className="col-gap">
      <Confetti active={game.phase === 'result'} />

      {error && <div className="error-banner">{error}</div>}

      {/* フェーズ1：トーク（話し合い） */}
      {game.phase === 'discussing' && (
        <>
          {/* タイマー＆ウルフ人数 */}
          <div className="stats-strip" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div
              className={`stat-box ${
                game.remainingSec <= 15 ? 'streak-hot' : ''
              }`}
            >
              <div className="stat-label">
                <Clock size={12} style={{ verticalAlign: '-1px' }} /> のこり時間
                {game.timerPaused ? '（一時停止）' : ''}
              </div>
              <div
                className="stat-value"
                style={{
                  fontSize: '1.75rem',
                  color: game.remainingSec <= 15 ? '#dc2626' : undefined,
                }}
              >
                {formatTime(game.remainingSec)}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">🐺 ウルフの人数</div>
              <div className="stat-value" style={{ fontSize: '1.75rem' }}>
                {game.wolfCount}人
              </div>
            </div>
          </div>

          {/* 自分のお題カード */}
          <section className="prompt-card">
            <div className="prompt-tag">
              🐺 あなたのお題（{game.categoryLabel}）
            </div>
            <h2
              className="prompt-text"
              style={{
                fontSize: 'clamp(1.75rem, 6vw, 2.3rem)',
                margin: '6px 0 12px',
                letterSpacing: '0.04em',
              }}
            >
              {hideWord ? '●●●●●' : game.myWord}
            </h2>
            <p className="muted-note" style={{ margin: '0 0 12px' }}>
              このお題についてみんなで話し合おう！自分がウルフかもしれないよ…
            </p>
            <button
              type="button"
              className="btn btn-white btn-sm"
              onClick={() => setHideWord((v) => !v)}
            >
              {hideWord ? <Eye size={15} /> : <EyeOff size={15} />}
              {hideWord ? 'お題を表示する' : '画面をのぞき見防止で隠す'}
            </button>
          </section>

          {/* 参加者一覧 */}
          <section className="pop-card pop-card-tight">
            <div className="section-title">
              <span>🗣️ さんかメンバー（{onlinePlayers.length}人）</span>
            </div>
            <div className="status-list">
              {onlinePlayers.map((p) => (
                <div key={p.id} className="status-pill">
                  <span>{p.avatar}</span>
                  <span>{p.name}</span>
                  {p.id === myId && (
                    <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                      (あなた)
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* ホスト用タイマー操作 */}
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
                  {game.timerPaused ? 'タイマー再開' : '一時停止'}
                </button>
                <button
                  type="button"
                  className="btn btn-white btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => onExtendTimer(60)}
                >
                  <Plus size={15} />
                  1分延長する
                </button>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={onStartVoting}
              >
                <Vote size={19} />
                話し合い終了・投票へすすむ！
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

      {/* フェーズ2：投票 */}
      {game.phase === 'voting' && (
        <>
          <section className="prompt-card">
            <div className={`prompt-tag ${game.isRunoff ? 'custom' : ''}`}>
              {game.isRunoff ? '🔥 同票のため決選投票！' : '🗳️ 投票タイム'}
            </div>
            <h2 className="prompt-text">
              ウルフだと思う人を1人えらぼう！
            </h2>
            <p className="muted-note" style={{ margin: '6px 0 0' }}>
              あなたのお題：<strong>{hideWord ? '●●●●●' : game.myWord}</strong>
            </p>
          </section>

          <section className="pop-card col-gap">
            {!hasVoted ? (
              <>
                <div className="vote-grid">
                  {candidates.map((player) => {
                    const isSelf = player.id === myId && candidates.length > 1;
                    const isSelected = selectedTarget === player.id;
                    return (
                      <button
                        key={player.id}
                        type="button"
                        disabled={isSelf}
                        className={`vote-card ${isSelected ? 'selected' : ''}`}
                        onClick={() => {
                          sfx.pop();
                          setSelectedTarget(player.id);
                        }}
                      >
                        <span
                          className="avatar-circle"
                          style={{
                            width: 42,
                            height: 42,
                            backgroundColor: player.color,
                            fontSize: '1.35rem',
                          }}
                        >
                          {player.avatar}
                        </span>
                        <span style={{ fontWeight: 900, fontSize: '0.95rem' }}>
                          {player.name}
                        </span>
                        {isSelf && (
                          <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                            （自分には投票不可）
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!selectedTarget}
                  onClick={() => {
                    if (!selectedTarget) return;
                    sfx.submit();
                    onCastVote(selectedTarget);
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
                    fontSize: '1.05rem',
                  }}
                >
                  <CheckCircle2 size={22} />
                  投票が完了しました！
                </div>
                <div className="muted-note">
                  全員の投票が終わると自動で結果発表になります
                </div>
              </div>
            )}
          </section>

          <section className="pop-card pop-card-tight">
            <div className="section-title">
              <span>
                投票状況（{game.votedPlayerIds.length} / {onlinePlayers.length}人）
              </span>
            </div>
            <div className="status-list">
              {onlinePlayers.map((p) => {
                const voted = game.votedPlayerIds.includes(p.id);
                return (
                  <div
                    key={p.id}
                    className={`status-pill ${voted ? 'done' : ''}`}
                  >
                    <span>{p.avatar}</span>
                    <span>{p.name}</span>
                    <span>{voted ? '✅' : '🤔'}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {isHost && (
            <button
              type="button"
              className="btn btn-yellow"
              onClick={onForceTally}
            >
              今すぐ開票して結果を見る
            </button>
          )}
        </>
      )}

      {/* フェーズ3：結果発表 */}
      {game.phase === 'result' && (
        <>
          <div
            className={`verdict-banner ${
              game.winner === 'citizens' ? 'matched' : 'mismatched'
            }`}
          >
            <h3 className="verdict-title">
              {game.winner === 'citizens'
                ? '🎉 市民チームの勝利！！'
                : '🐺 ウルフの勝利！！'}
            </h3>
            <p className="verdict-sub">
              {eliminatedPlayer
                ? `最多得票で追放されたのは ${eliminatedPlayer.avatar} ${eliminatedPlayer.name} さん！`
                : '決選投票でも引き分け！ウルフが逃げ切りました！'}
            </p>
          </div>

          {/* 2つのお題を並べて表示 */}
          <div className="wolf-words-compare">
            <div className="wolf-word-box citizen">
              <div className="wolf-word-label">😊 市民のお題（多数派）</div>
              <div className="wolf-word-value">{game.citizenWord}</div>
            </div>
            <div className="wolf-word-box wolf">
              <div className="wolf-word-label">🐺 ウルフのお題（少数派）</div>
              <div className="wolf-word-value">{game.wolfWord}</div>
            </div>
          </div>

          {/* みんなの正体一覧 */}
          <section className="pop-card pop-card-tight">
            <div className="section-title">
              <span>🎭 みんなの正体とお題</span>
            </div>
            <div className="answers-grid">
              {(game.playerWords ?? []).map((pw) => (
                <div
                  key={pw.playerId}
                  className="answer-card"
                  style={{
                    backgroundColor: pw.isWolf ? '#FEE2E2' : '#DCFCE7',
                  }}
                >
                  <div className="answer-card-player">
                    <span
                      className="avatar-circle"
                      style={{
                        width: 28,
                        height: 28,
                        backgroundColor: pw.color,
                        fontSize: '0.95rem',
                        borderWidth: 2,
                      }}
                    >
                      {pw.avatar}
                    </span>
                    <span>{pw.playerName}</span>
                  </div>
                  <div
                    style={{
                      fontSize: '0.76rem',
                      fontWeight: 900,
                      padding: '2px 8px',
                      borderRadius: 999,
                      border: '1.5px solid var(--border)',
                      background: pw.isWolf ? '#FCA5A5' : '#86EFAC',
                    }}
                  >
                    {pw.isWolf ? '🐺 ウルフ' : '😊 市民'}
                  </div>
                  <div className="answer-card-text">{pw.word}</div>
                </div>
              ))}
            </div>
          </section>

          {/* 投票内訳 */}
          {game.voteResults && game.voteResults.length > 0 && (
            <section className="pop-card pop-card-tight">
              <div className="section-title">
                <span>🗳️ 投票結果</span>
              </div>
              <div className="col-gap" style={{ gap: 8 }}>
                {game.voteResults.map((r) => (
                  <div
                    key={r.targetId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 12px',
                      borderRadius: 12,
                      border: '2px solid var(--border)',
                      background:
                        r.targetId === game.eliminatedPlayerId
                          ? '#FEF3C7'
                          : '#F8FAFC',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 900 }}>
                        {r.targetAvatar} {r.targetName}
                      </div>
                      {r.voterNames.length > 0 && (
                        <div
                          style={{
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            color: 'var(--ink-muted)',
                          }}
                        >
                          投票した人：{r.voterNames.join('、')}
                        </div>
                      )}
                    </div>
                    <span
                      style={{
                        fontWeight: 900,
                        fontSize: '1.05rem',
                        background: '#ffffff',
                        border: '2px solid var(--border)',
                        borderRadius: 999,
                        padding: '2px 10px',
                      }}
                    >
                      {r.count}票
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {isHost ? (
            <div className="col-gap">
              <button
                type="button"
                className="btn btn-primary"
                onClick={onRestart}
              >
                <RotateCcw size={18} />
                もう1回あそぶ！
              </button>
              <button
                type="button"
                className="btn btn-white"
                onClick={onReturnToLobby}
              >
                <Home size={18} />
                ロビーに戻る（ゲームを変える）
              </button>
            </div>
          ) : (
            <div className="pop-card pop-card-tight" style={{ textAlign: 'center' }}>
              <div style={{ fontWeight: 900 }}>
                ホストが次の操作をえらんでいます...
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
