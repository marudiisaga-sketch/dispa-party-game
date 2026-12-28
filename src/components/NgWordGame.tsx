import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Flag,
  Home,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  Skull,
  Sparkles,
  Undo2,
} from 'lucide-react';
import type { RoomState } from '../../shared/types';
import { Confetti } from './Confetti';
import { sfx } from '../utils/sound';

interface NgWordGameProps {
  room: RoomState;
  myId: string;
  error: string | null;
  onSubmitCustomWord: (word: string) => void;
  onForceStart: () => void;
  onToggleEliminate: (targetPlayerId: string) => void;
  onChangeTopic: () => void;
  onFinishGame: () => void;
  onRestart: () => void;
  onReturnToLobby: () => void;
}

export function NgWordGame({
  room,
  myId,
  error,
  onSubmitCustomWord,
  onForceStart,
  onToggleEliminate,
  onChangeTopic,
  onFinishGame,
  onRestart,
  onReturnToLobby,
}: NgWordGameProps) {
  const game = room.ngWord!;
  const me = room.players.find((p) => p.id === myId);
  const isHost = Boolean(me?.isHost);

  const [wordInput, setWordInput] = useState('');
  const prevPhaseRef = useRef(game.phase);
  const prevOutCountRef = useRef(
    game.entries.filter((e) => e.eliminated).length
  );

  useEffect(() => {
    const outCount = game.entries.filter((e) => e.eliminated).length;
    if (prevPhaseRef.current !== game.phase) {
      if (game.phase === 'playing') sfx.reveal();
      if (game.phase === 'result') sfx.success();
    } else if (outCount > prevOutCountRef.current) {
      sfx.miss();
    }
    prevPhaseRef.current = game.phase;
    prevOutCountRef.current = outCount;
  }, [game.phase, game.entries]);

  const myEntry = game.entries.find((e) => e.playerId === myId);
  const otherEntries = game.entries.filter((e) => e.playerId !== myId);
  const aliveCount = game.entries.filter((e) => !e.eliminated).length;
  const setupDone = game.setupDonePlayerIds.includes(myId);

  const handleSubmitWord = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = wordInput.trim();
    if (!trimmed) return;
    sfx.submit();
    onSubmitCustomWord(trimmed);
    setWordInput('');
  };

  return (
    <div className="col-gap">
      <Confetti active={game.phase === 'result' && game.winnerIds.length > 0} />

      {error && <div className="error-banner">{error}</div>}

      {/* フェーズ1：カスタムNGワード設定 */}
      {game.phase === 'setup' && (
        <>
          <section className="prompt-card">
            <div className="prompt-tag custom">🚫 NGワードをきめよう</div>
            {game.assignTargetPlayerId ? (
              <>
                <h2 className="prompt-text" style={{ marginBottom: 8 }}>
                  {game.assignTargetAvatar} {game.assignTargetName} さんの
                  <br />
                  NGワードを考えよう！
                </h2>
                <p className="muted-note" style={{ margin: 0 }}>
                  本人にバレないように、つい言ってしまいそうな言葉をこっそり入力！
                </p>
              </>
            ) : (
              <h2 className="prompt-text">
                参加メンバーがNGワードを考えています...
              </h2>
            )}
          </section>

          {game.assignTargetPlayerId && (
            <section className="pop-card col-gap">
              {!setupDone ? (
                <form className="col-gap" onSubmit={handleSubmitWord}>
                  <div>
                    <label className="field-label" htmlFor="ng-word-input">
                      {game.assignTargetName} さんに仕掛けるNGワード
                    </label>
                    <input
                      id="ng-word-input"
                      className="pop-input"
                      type="text"
                      maxLength={20}
                      placeholder="例：まじ、たしかに、えっと..."
                      value={wordInput}
                      onChange={(e) => setWordInput(e.target.value)}
                      autoComplete="off"
                      autoFocus
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={!wordInput.trim()}
                  >
                    <Send size={18} />
                    このNGワードに決定！
                  </button>
                </form>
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
                    NGワードをセットしました！
                  </div>
                  <div className="muted-note">
                    全員の入力が終わると自動でゲームが始まります
                  </div>
                </div>
              )}
            </section>
          )}

          <section className="pop-card pop-card-tight">
            <div className="section-title">
              <span>
                入力状況（{game.setupDonePlayerIds.length} / {game.entries.length}人）
              </span>
            </div>
            <div className="status-list">
              {game.entries.map((entry) => {
                const done = game.setupDonePlayerIds.includes(entry.playerId);
                return (
                  <div
                    key={entry.playerId}
                    className={`status-pill ${done ? 'done' : ''}`}
                  >
                    <span>{entry.avatar}</span>
                    <span>{entry.playerName}</span>
                    <span>{done ? '✅' : '✍️'}</span>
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
                onClick={onForceStart}
              >
                未入力をおまかせで埋めて開始
              </button>
              <button
                type="button"
                className="btn btn-white btn-sm"
                onClick={onReturnToLobby}
              >
                <Home size={15} />
                ロビーへ
              </button>
            </div>
          )}
        </>
      )}

      {/* フェーズ2：トーク＆アウト判定 */}
      {game.phase === 'playing' && (
        <>
          {/* トークテーマ */}
          <section className="pop-card pop-card-tight pop-card-accent">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: '0.76rem',
                    fontWeight: 900,
                    color: '#9a3412',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <MessageCircle size={14} />
                  トークテーマ（フリートークでもOK！）
                </div>
                <div style={{ fontWeight: 900, fontSize: '1.05rem', marginTop: 2 }}>
                  {game.topic}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-white btn-sm"
                onClick={onChangeTopic}
              >
                <RefreshCw size={14} />
                テーマ変更
              </button>
            </div>
          </section>

          {/* 自分のNGワードカード（生存中は完全にヒミツ） */}
          {myEntry && (
            <section
              className={`ng-self-card ${myEntry.eliminated ? 'is-out' : ''}`}
            >
              <div className="ng-self-badge">
                {myEntry.eliminated ? '💥 あなたはアウト！' : '🤫 あなたのNGワード（ヒミツ）'}
              </div>
              <div className="ng-self-word">
                {myEntry.eliminated ? myEntry.word : '？？？'}
              </div>
              <div className="muted-note" style={{ marginTop: 4 }}>
                {myEntry.eliminated
                  ? '残念！他の人のトークを見守ろう！'
                  : `生き残り ${aliveCount} / ${game.entries.length} 人 ・ 言わないように気をつけて！`}
              </div>
            </section>
          )}

          {/* 他の全員のNGワード一覧 */}
          <section className="pop-card pop-card-tight">
            <div className="section-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ShieldAlert size={18} />
                みんなのNGワード（言わせよう！）
              </span>
            </div>

            <div className="ng-grid">
              {otherEntries.map((entry) => (
                <div
                  key={entry.playerId}
                  className={`ng-card ${entry.eliminated ? 'eliminated' : ''}`}
                >
                  <div className="ng-card-header">
                    <span
                      className="avatar-circle"
                      style={{
                        width: 32,
                        height: 32,
                        backgroundColor: entry.color,
                        fontSize: '1.05rem',
                        borderWidth: 2,
                      }}
                    >
                      {entry.avatar}
                    </span>
                    <span className="ng-card-name">{entry.playerName}</span>
                    {entry.eliminated && (
                      <span className="ng-out-tag">OUT</span>
                    )}
                  </div>

                  <div className="ng-card-word">{entry.word}</div>

                  <button
                    type="button"
                    className={`btn btn-sm ${
                      entry.eliminated ? 'btn-white' : 'btn-danger-soft'
                    }`}
                    style={{ width: '100%' }}
                    onClick={() => onToggleEliminate(entry.playerId)}
                  >
                    {entry.eliminated ? (
                      <>
                        <Undo2 size={15} />
                        復活させる
                      </>
                    ) : (
                      <>
                        <Skull size={15} />
                        言った！アウト！
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* 自分がアウトになったときの自己申告ボタン */}
          {myEntry && !myEntry.eliminated && (
            <button
              type="button"
              className="btn btn-white btn-sm"
              style={{ alignSelf: 'center' }}
              onClick={() => onToggleEliminate(myId)}
            >
              🙋 自分でアウト申告する（降参）
            </button>
          )}

          {/* ホスト操作 */}
          {isHost && (
            <div className="row-gap">
              <button
                type="button"
                className="btn btn-yellow"
                style={{ flex: 1 }}
                onClick={onFinishGame}
              >
                <Flag size={18} />
                ゲーム終了・ネタばらし！
              </button>
              <button
                type="button"
                className="btn btn-white btn-sm"
                onClick={onReturnToLobby}
              >
                <Home size={16} />
                ロビー
              </button>
            </div>
          )}
        </>
      )}

      {/* フェーズ3：結果発表・ネタばらし */}
      {game.phase === 'result' && (
        <>
          <div className="verdict-banner matched">
            <h3 className="verdict-title">
              {game.winnerIds.length > 0 ? '🏆 ゲーム終了！勝者決定！' : '💥 全員アウト！'}
            </h3>
            <p className="verdict-sub">
              {game.winnerIds.length > 0
                ? `生き残り：${game.entries
                    .filter((e) => game.winnerIds.includes(e.playerId))
                    .map((e) => `${e.avatar}${e.playerName}`)
                    .join(' / ')}`
                : '全員NGワードを言ってしまいました！'}
            </p>
          </div>

          <section className="pop-card pop-card-tight">
            <div className="section-title">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={18} />
                全員のNGワード ネタばらし
              </span>
            </div>
            <div className="ng-grid">
              {game.entries.map((entry) => {
                const isWinner = game.winnerIds.includes(entry.playerId);
                return (
                  <div
                    key={entry.playerId}
                    className={`ng-card ${entry.eliminated ? 'eliminated' : 'winner'}`}
                  >
                    <div className="ng-card-header">
                      <span
                        className="avatar-circle"
                        style={{
                          width: 32,
                          height: 32,
                          backgroundColor: entry.color,
                          fontSize: '1.05rem',
                          borderWidth: 2,
                        }}
                      >
                        {entry.avatar}
                      </span>
                      <span className="ng-card-name">{entry.playerName}</span>
                      <span
                        className={isWinner ? 'ng-win-tag' : 'ng-out-tag'}
                      >
                        {isWinner ? '👑 勝利' : `${entry.eliminatedOrder ?? ''}番目OUT`}
                      </span>
                    </div>
                    <div className="ng-card-word">{entry.word}</div>
                  </div>
                );
              })}
            </div>
          </section>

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
