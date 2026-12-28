import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  Flame,
  History,
  Home,
  RefreshCw,
  Send,
  Trophy,
  Wand2,
  X,
  XCircle,
} from 'lucide-react';
import type { RoomState } from '../../shared/types';
import { Confetti } from './Confetti';
import { sfx } from '../utils/sound';

interface UnanimousGameProps {
  room: RoomState;
  myId: string;
  error: string | null;
  onSubmitAnswer: (text: string) => void;
  onCancelAnswer: () => void;
  onForceReveal: () => void;
  onSetVerdict: (verdict: 'matched' | 'mismatched') => void;
  onNextRound: (customPrompt?: string) => void;
  onSkipPrompt: (customPrompt?: string) => void;
  onReturnToLobby: () => void;
}

const GROUP_BG_COLORS = [
  '#DCFCE7', // ミント
  '#E0F2FE', // スカイ
  '#FEF3C7', // イエロー
  '#FCE7F3', // ピンク
  '#EDE9FE', // パープル
  '#FFEDD5', // オレンジ
  '#F1F5F9', // グレー
];

export function UnanimousGame({
  room,
  myId,
  error,
  onSubmitAnswer,
  onCancelAnswer,
  onForceReveal,
  onSetVerdict,
  onNextRound,
  onSkipPrompt,
  onReturnToLobby,
}: UnanimousGameProps) {
  const game = room.unanimous!;
  const me = room.players.find((p) => p.id === myId);
  const isHost = Boolean(me?.isHost);
  const onlinePlayers = room.players.filter((p) => p.connected);
  const hasSubmitted = game.submittedPlayerIds.includes(myId);

  const [answerInput, setAnswerInput] = useState(game.myAnswer ?? '');
  const [showCustomModal, setShowCustomModal] = useState<'next' | 'skip' | null>(null);
  const [customText, setCustomText] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  const prevPhaseRef = useRef(game.phase);
  const prevVerdictRef = useRef(game.verdict);
  const prevRoundRef = useRef(game.round);

  // 新しいお題になったら入力欄リセット
  useEffect(() => {
    if (prevRoundRef.current !== game.round || game.phase === 'answering') {
      if (!hasSubmitted) {
        setAnswerInput('');
      }
    }
    prevRoundRef.current = game.round;
  }, [game.round, game.prompt, game.phase, hasSubmitted]);

  // 効果音のトリガー
  useEffect(() => {
    const prevPhase = prevPhaseRef.current;
    const prevVerdict = prevVerdictRef.current;

    if (prevPhase === 'answering' && game.phase === 'revealed') {
      if (game.verdict === 'matched') {
        sfx.success();
      } else {
        sfx.reveal();
      }
    } else if (game.phase === 'revealed' && prevVerdict !== game.verdict) {
      if (game.verdict === 'matched') {
        sfx.success();
      } else if (game.verdict === 'mismatched') {
        sfx.miss();
      }
    }

    prevPhaseRef.current = game.phase;
    prevVerdictRef.current = game.verdict;
  }, [game.phase, game.verdict]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = answerInput.trim();
    if (!trimmed) return;
    sfx.submit();
    onSubmitAnswer(trimmed);
  };

  const handleCustomSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = customText.trim();
    if (!trimmed) return;
    if (showCustomModal === 'next') {
      onNextRound(trimmed);
    } else if (showCustomModal === 'skip') {
      onSkipPrompt(trimmed);
    }
    setCustomText('');
    setShowCustomModal(null);
  };

  const submittedCount = onlinePlayers.filter((p) =>
    game.submittedPlayerIds.includes(p.id)
  ).length;

  return (
    <div className="col-gap">
      <Confetti active={game.phase === 'revealed' && game.verdict === 'matched'} />

      {/* ステータスバー */}
      <div className="stats-strip">
        <div className="stat-box">
          <div className="stat-label">いまの問題</div>
          <div className="stat-value">第{game.round}問</div>
        </div>
        <div className={`stat-box ${game.streak > 0 ? 'streak-hot' : ''}`}>
          <div className="stat-label">
            <Flame size={12} style={{ verticalAlign: '-1px' }} /> 連続一致
          </div>
          <div className="stat-value" style={{ color: game.streak > 0 ? '#ea580c' : undefined }}>
            {game.streak}回
          </div>
        </div>
        <div className="stat-box">
          <div className="stat-label">
            <Trophy size={12} style={{ verticalAlign: '-1px' }} /> ベスト記録
          </div>
          <div className="stat-value">{game.bestStreak}回</div>
        </div>
      </div>

      {/* お題カード */}
      <section className="prompt-card">
        <div className={`prompt-tag ${game.isCustomPrompt ? 'custom' : ''}`}>
          {game.isCustomPrompt
            ? `✨ カスタムお題${game.promptAuthorName ? `（${game.promptAuthorName}）` : ''}`
            : `🎯 ${game.promptCategoryLabel}`}
        </div>
        <h2 className="prompt-text">{game.prompt}</h2>
      </section>

      {error && <div className="error-banner">{error}</div>}

      {/* フェーズ1：回答入力 */}
      {game.phase === 'answering' && (
        <>
          <section className="pop-card col-gap">
            {!hasSubmitted ? (
              <form className="col-gap" onSubmit={handleSubmit}>
                <div>
                  <label className="field-label" htmlFor="answer-input">
                    あなたの回答をこっそり入力しよう！
                  </label>
                  <input
                    id="answer-input"
                    className="pop-input"
                    type="text"
                    maxLength={40}
                    placeholder="みんなと被りそうな答えを入力..."
                    value={answerInput}
                    onChange={(e) => setAnswerInput(e.target.value)}
                    autoComplete="off"
                    autoFocus
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!answerInput.trim()}
                >
                  <Send size={18} />
                  回答をきめる！
                </button>
              </form>
            ) : (
              <div className="col-gap" style={{ textAlign: 'center' }}>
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
                  回答を送信しました！
                </div>
                <div
                  style={{
                    background: '#f0fdf4',
                    border: '2px solid var(--border)',
                    borderRadius: 16,
                    padding: '12px 16px',
                  }}
                >
                  <div className="field-label" style={{ marginBottom: 2 }}>
                    あなたの回答（他の人には見えません）
                  </div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 900 }}>
                    {game.myAnswer}
                  </div>
                </div>
                <div className="row-gap" style={{ justifyContent: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-white btn-sm"
                    onClick={() => {
                      setAnswerInput(game.myAnswer ?? '');
                      onCancelAnswer();
                    }}
                  >
                    <Edit3 size={15} />
                    回答をなおす
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* 回答状況 */}
          <section className="pop-card pop-card-tight">
            <div className="section-title">
              <span>
                みんなの状況（{submittedCount} / {onlinePlayers.length}人 回答済み）
              </span>
            </div>
            <div className="status-list">
              {onlinePlayers.map((player) => {
                const done = game.submittedPlayerIds.includes(player.id);
                return (
                  <div
                    key={player.id}
                    className={`status-pill ${done ? 'done' : ''}`}
                  >
                    <span>{player.avatar}</span>
                    <span>{player.name}</span>
                    <span>{done ? '✅' : '💭'}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* ホスト操作（回答フェーズ） */}
          {isHost && (
            <div className="col-gap" style={{ gap: 8 }}>
              <button
                type="button"
                className="btn btn-yellow"
                onClick={onForceReveal}
              >
                <Eye size={19} />
                {submittedCount === onlinePlayers.length
                  ? 'せーの！で一斉オープン！'
                  : `今すぐオープンする（${submittedCount}/${onlinePlayers.length}人）`}
              </button>
              <div className="row-gap">
                <button
                  type="button"
                  className="btn btn-white btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => onSkipPrompt()}
                >
                  <RefreshCw size={15} />
                  別のお題にかえる
                </button>
                <button
                  type="button"
                  className="btn btn-white btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => setShowCustomModal('skip')}
                >
                  <Wand2 size={15} />
                  カスタムお題にする
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* フェーズ2：一斉オープン＆判定 */}
      {game.phase === 'revealed' && (
        <>
          {/* 判定バナー */}
          <div className={`verdict-banner ${game.verdict}`}>
            {game.verdict === 'matched' && (
              <>
                <h3 className="verdict-title">🎉 全員一致！！すごい！！</h3>
                <p className="verdict-sub">
                  {game.streak >= 2
                    ? `ただいま ${game.streak}問連続で一致中！どこまで伸ばせる！？`
                    : 'みんなの心がひとつになりました！'}
                </p>
              </>
            )}
            {game.verdict === 'pending' && (
              <>
                <h3 className="verdict-title">👀 せーの！一斉オープン！</h3>
                <p className="verdict-sub">
                  表記ゆれや惜しい回答は、通話で相談して「一致OK！」にもできます
                </p>
              </>
            )}
            {game.verdict === 'mismatched' && (
              <>
                <h3 className="verdict-title">😂 残念…不一致！</h3>
                <p className="verdict-sub">
                  次のお題でリベンジしよう！（「一致OK！」に変更もできます）
                </p>
              </>
            )}
          </div>

          {/* 回答一覧カード */}
          <section className="pop-card pop-card-tight">
            {game.groups && game.groups.length > 0 && (
              <div className="group-summary">
                {game.groups.map((g, idx) => (
                  <span
                    key={`${g.normalized}-${idx}`}
                    className="group-chip"
                    style={{
                      backgroundColor: GROUP_BG_COLORS[idx % GROUP_BG_COLORS.length],
                    }}
                  >
                    <span>{g.displayAnswer}</span>
                    <span
                      style={{
                        background: '#ffffff',
                        borderRadius: 999,
                        padding: '1px 7px',
                        fontSize: '0.78rem',
                        border: '1.5px solid var(--border)',
                      }}
                    >
                      {g.playerIds.length}人
                    </span>
                  </span>
                ))}
              </div>
            )}

            <div className="answers-grid">
              {(game.revealedAnswers ?? []).map((ans, idx) => (
                <div
                  key={ans.playerId}
                  className="answer-card"
                  style={{
                    backgroundColor:
                      GROUP_BG_COLORS[ans.groupIndex % GROUP_BG_COLORS.length],
                    animationDelay: `${idx * 0.06}s`,
                  }}
                >
                  <div className="answer-card-player">
                    <span
                      className="avatar-circle"
                      style={{
                        width: 28,
                        height: 28,
                        backgroundColor: ans.color,
                        fontSize: '0.95rem',
                        borderWidth: 2,
                      }}
                    >
                      {ans.avatar}
                    </span>
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {ans.playerName}
                    </span>
                  </div>
                  <div className="answer-card-text">{ans.text}</div>
                </div>
              ))}
            </div>
          </section>

          {/* ホスト判定＆次へ */}
          {isHost ? (
            <div className="pop-card pop-card-tight col-gap">
              <div className="row-gap">
                <button
                  type="button"
                  className={`btn ${
                    game.verdict === 'matched' ? 'btn-mint' : 'btn-white'
                  }`}
                  onClick={() => onSetVerdict('matched')}
                >
                  <Check size={19} />
                  一致OKにする！
                </button>
                <button
                  type="button"
                  className={`btn ${
                    game.verdict === 'mismatched' ? 'btn-danger-soft' : 'btn-white'
                  }`}
                  onClick={() => onSetVerdict('mismatched')}
                >
                  <XCircle size={19} />
                  残念…不一致
                </button>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onNextRound()}
              >
                次のお題へ！
                <ArrowRight size={20} />
              </button>

              <div className="row-gap">
                <button
                  type="button"
                  className="btn btn-white btn-sm"
                  style={{ flex: 1 }}
                  onClick={() => setShowCustomModal('next')}
                >
                  <Wand2 size={15} />
                  カスタムお題で次へ
                </button>
                <button
                  type="button"
                  className="btn btn-white btn-sm"
                  style={{ flex: 1 }}
                  onClick={onReturnToLobby}
                >
                  <Home size={15} />
                  ロビーに戻る
                </button>
              </div>
            </div>
          ) : (
            <div className="pop-card pop-card-tight" style={{ textAlign: 'center' }}>
              <div style={{ fontWeight: 900 }}>
                ホストが判定・次のお題をえらんでいます...
              </div>
            </div>
          )}
        </>
      )}

      {/* 下部ユーティリティ（履歴・ロビー戻り） */}
      <div className="row-gap" style={{ justifyContent: 'center' }}>
        <button
          type="button"
          className="btn btn-white btn-sm"
          onClick={() => setShowHistory(true)}
        >
          <History size={16} />
          これまでの記録（{game.history.length}）
        </button>
        {isHost && game.phase === 'answering' && (
          <button
            type="button"
            className="btn btn-white btn-sm"
            onClick={onReturnToLobby}
          >
            <Home size={16} />
            ロビーに戻る
          </button>
        )}
      </div>

      {/* カスタムお題モーダル */}
      {showCustomModal && (
        <div
          className="modal-backdrop"
          onClick={() => setShowCustomModal(null)}
        >
          <div className="modal-box col-gap" onClick={(e) => e.stopPropagation()}>
            <div className="section-title" style={{ marginBottom: 0 }}>
              <span>✨ オリジナルお題を出す</span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowCustomModal(null)}
              >
                <X size={16} />
              </button>
            </div>
            <form className="col-gap" onSubmit={handleCustomSubmit}>
              <input
                className="pop-input"
                type="text"
                maxLength={80}
                placeholder="例：〇〇さんが好きそうな食べ物といえば？"
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                autoFocus
                required
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!customText.trim()}
              >
                このお題で出題する！
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 履歴モーダル */}
      {showHistory && (
        <div className="modal-backdrop" onClick={() => setShowHistory(false)}>
          <div className="modal-box col-gap" onClick={(e) => e.stopPropagation()}>
            <div className="section-title" style={{ marginBottom: 0 }}>
              <span>📜 これまでの記録（一致 {game.totalMatches}回）</span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowHistory(false)}
              >
                <X size={16} />
              </button>
            </div>

            {game.history.length === 0 ? (
              <p className="muted-note">まだ確定した記録はありません。</p>
            ) : (
              <div className="col-gap" style={{ gap: 10 }}>
                {game.history.map((item) => (
                  <div
                    key={item.round}
                    style={{
                      border: '2px solid var(--border)',
                      borderRadius: 14,
                      padding: 12,
                      background: item.matched ? '#f0fdf4' : '#fff7ed',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.78rem',
                        fontWeight: 900,
                        marginBottom: 4,
                      }}
                    >
                      <span>第{item.round}問</span>
                      <span>{item.matched ? '🎉 一致！' : '😢 不一致'}</span>
                    </div>
                    <div style={{ fontWeight: 900, marginBottom: 8 }}>
                      {item.prompt}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {item.answers.map((a) => (
                        <span
                          key={a.playerId}
                          style={{
                            background: '#ffffff',
                            border: '1.5px solid var(--border)',
                            borderRadius: 999,
                            padding: '2px 9px',
                            fontSize: '0.78rem',
                            fontWeight: 800,
                          }}
                        >
                          {a.avatar} {a.playerName}: {a.text}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
