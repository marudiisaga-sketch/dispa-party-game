import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowRight,
  Clock,
  Eraser,
  Home,
  Palette,
  RotateCcw,
  Send,
  Trash2,
  Trophy,
  Undo2,
} from 'lucide-react';
import type { DrawStroke, DrawStrokePoint, RoomState } from '../../shared/types';
import { Confetti } from './Confetti';
import { sfx } from '../utils/sound';

interface DrawQuizGameProps {
  room: RoomState;
  myId: string;
  error: string | null;
  onSelectWord: (word: string) => void;
  onSendStroke: (stroke: DrawStroke) => void;
  onUndo: () => void;
  onClear: () => void;
  onSubmitGuess: (text: string) => void;
  onSkipTurn: () => void;
  onNextTurn: () => void;
  onRestart: () => void;
  onReturnToLobby: () => void;
}

const PEN_COLORS = [
  '#1E293B', // 黒
  '#EF4444', // 赤
  '#F97316', // オレンジ
  '#EAB308', // 黄
  '#22C55E', // 緑
  '#3B82F6', // 青
  '#8B59B6', // 紫
  '#92400E', // 茶
  '#FFFFFF', // 消しゴム（白）
];

const PEN_WIDTHS = [
  { label: '細', value: 0.006 },
  { label: '中', value: 0.014 },
  { label: '太', value: 0.028 },
];

export function DrawQuizGame({
  room,
  myId,
  error,
  onSelectWord,
  onSendStroke,
  onUndo,
  onClear,
  onSubmitGuess,
  onSkipTurn,
  onNextTurn,
  onRestart,
  onReturnToLobby,
}: DrawQuizGameProps) {
  const game = room.drawQuiz!;
  const me = room.players.find((p) => p.id === myId);
  const isHost = Boolean(me?.isHost);
  const isDrawer = game.drawerId === myId;
  const hasSolved = game.solvedPlayerIds.includes(myId);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<DrawStroke | null>(null);
  const lastEmitRef = useRef<number>(0);

  const [penColor, setPenColor] = useState('#1E293B');
  const [penWidth, setPenWidth] = useState(0.014);
  const [guessInput, setGuessInput] = useState('');

  const prevPhaseRef = useRef(game.phase);
  const prevSolvedCountRef = useRef(game.solvedPlayerIds.length);

  useEffect(() => {
    if (prevPhaseRef.current !== game.phase) {
      if (game.phase === 'drawing') sfx.pop();
      if (game.phase === 'roundResult') sfx.reveal();
      if (game.phase === 'finalResult') sfx.success();
    } else if (game.solvedPlayerIds.length > prevSolvedCountRef.current) {
      sfx.success();
    }
    prevPhaseRef.current = game.phase;
    prevSolvedCountRef.current = game.solvedPlayerIds.length;
  }, [game.phase, game.solvedPlayerIds.length]);

  // キャンバス描画
  const redrawCanvas = (strokes: DrawStroke[], activeStroke?: DrawStroke | null) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);

    const drawOne = (stroke: DrawStroke) => {
      if (stroke.points.length === 0) return;
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = Math.max(2, stroke.width * w);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (stroke.points.length === 1) {
        const pt = stroke.points[0];
        ctx.beginPath();
        ctx.arc(pt.x * w, pt.y * h, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x * w, stroke.points[0].y * h);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x * w, stroke.points[i].y * h);
      }
      ctx.stroke();
    };

    strokes.forEach(drawOne);
    if (activeStroke && !strokes.some((s) => s.id === activeStroke.id)) {
      drawOne(activeStroke);
    } else if (activeStroke) {
      drawOne(activeStroke);
    }
  };

  useEffect(() => {
    redrawCanvas(game.strokes, activeStrokeRef.current);
  }, [game.strokes, game.phase]);

  const getNormalizedPoint = (
    e: ReactPointerEvent<HTMLCanvasElement>
  ): DrawStrokePoint => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDrawer || game.phase !== 'drawing') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormalizedPoint(e);
    const stroke: DrawStroke = {
      id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      color: penColor,
      width: penColor === '#FFFFFF' ? Math.max(penWidth, 0.028) : penWidth,
      points: [pt],
    };
    activeStrokeRef.current = stroke;
    lastEmitRef.current = Date.now();
    redrawCanvas(game.strokes, stroke);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!activeStrokeRef.current || !isDrawer || game.phase !== 'drawing') return;
    const pt = getNormalizedPoint(e);
    const pts = activeStrokeRef.current.points;
    const prev = pts[pts.length - 1];
    const dist = Math.hypot(pt.x - prev.x, pt.y - prev.y);
    if (dist < 0.004) return;

    pts.push(pt);
    redrawCanvas(game.strokes, activeStrokeRef.current);

    // 90ms ごとに描き途中をリアルタイム同期
    const now = Date.now();
    if (now - lastEmitRef.current > 90) {
      lastEmitRef.current = now;
      onSendStroke({ ...activeStrokeRef.current, points: [...pts] });
    }
  };

  const finishStroke = () => {
    if (!activeStrokeRef.current) return;
    const done = {
      ...activeStrokeRef.current,
      points: [...activeStrokeRef.current.points],
    };
    activeStrokeRef.current = null;
    onSendStroke(done);
  };

  const handleGuessSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = guessInput.trim();
    if (!trimmed) return;
    onSubmitGuess(trimmed);
    setGuessInput('');
  };

  return (
    <div className="col-gap">
      <Confetti active={game.phase === 'finalResult'} />

      {/* 上部バー */}
      {game.phase !== 'finalResult' && (
        <div className="stats-strip">
          <div className="stat-box">
            <div className="stat-label">ターン</div>
            <div className="stat-value">
              {game.turnIndex + 1} / {game.totalTurns}
            </div>
          </div>
          <div className="stat-box">
            <div className="stat-label">🎨 描き手</div>
            <div
              className="stat-value"
              style={{
                fontSize: '1.05rem',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {game.drawerAvatar} {game.drawerName}
            </div>
          </div>
          <div className={`stat-box ${game.remainingSec <= 15 ? 'streak-hot' : ''}`}>
            <div className="stat-label">
              <Clock size={12} style={{ verticalAlign: '-1px' }} /> のこり
            </div>
            <div
              className="stat-value"
              style={{ color: game.remainingSec <= 15 ? '#dc2626' : undefined }}
            >
              {game.remainingSec}秒
            </div>
          </div>
        </div>
      )}

      {error && <div className="error-banner">{error}</div>}

      {/* フェーズ1：お題えらび */}
      {game.phase === 'choosing' && (
        <section className="prompt-card col-gap">
          <div className="prompt-tag">🎨 お題えらび</div>
          {isDrawer && game.choices ? (
            <>
              <h2 className="prompt-text">描くお題を1つえらぼう！</h2>
              <div className="col-gap" style={{ gap: 10 }}>
                {game.choices.map((c) => (
                  <button
                    key={c.word}
                    type="button"
                    className="btn btn-yellow"
                    onClick={() => {
                      sfx.pop();
                      onSelectWord(c.word);
                    }}
                  >
                    <span>{c.word}</span>
                    <span
                      style={{
                        fontSize: '0.78rem',
                        background: '#ffffff',
                        borderRadius: 999,
                        padding: '2px 8px',
                        border: '1.5px solid var(--border)',
                      }}
                    >
                      {c.categoryLabel}
                    </span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <h2 className="prompt-text">
                {game.drawerAvatar} {game.drawerName} さんが
                <br />
                お題をえらんでいます...
              </h2>
              <p className="muted-note" style={{ margin: 0 }}>
                もうすぐお絵描きがスタートします！早押しで当てよう！
              </p>
            </>
          )}
        </section>
      )}

      {/* フェーズ2：お絵描き＆早押し回答 */}
      {(game.phase === 'drawing' || game.phase === 'roundResult') && (
        <>
          {/* お題 / ヒントバー */}
          <div className="draw-word-bar">
            {game.phase === 'roundResult' ? (
              <div>
                <span style={{ fontSize: '0.8rem', fontWeight: 800 }}>正解は… </span>
                <strong style={{ fontSize: '1.35rem' }}>{game.word}</strong>
              </div>
            ) : isDrawer ? (
              <div>
                <span style={{ fontSize: '0.8rem', fontWeight: 800 }}>あなたのお題：</span>
                <strong style={{ fontSize: '1.3rem', color: '#ea580c' }}>
                  {game.word}
                </strong>
              </div>
            ) : hasSolved ? (
              <div style={{ color: '#16a34a', fontWeight: 900 }}>
                🎉 正解済み！（答え：{game.word}）
              </div>
            ) : (
              <div>
                <span style={{ fontSize: '0.78rem', fontWeight: 800, marginRight: 6 }}>
                  ヒント（{game.categoryLabel}・{game.wordLength}文字）：
                </span>
                <strong style={{ fontSize: '1.25rem', letterSpacing: '0.18em' }}>
                  {game.wordHint}
                </strong>
              </div>
            )}
          </div>

          {/* キャンバス */}
          <div className="canvas-frame">
            <canvas
              ref={canvasRef}
              width={800}
              height={540}
              className={`draw-canvas ${isDrawer && game.phase === 'drawing' ? 'can-draw' : ''}`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={finishStroke}
              onPointerCancel={finishStroke}
            />
          </div>

          {/* 描き手ツールバー */}
          {isDrawer && game.phase === 'drawing' && (
            <section className="pop-card pop-card-tight col-gap" style={{ gap: 10 }}>
              <div className="draw-palette">
                {PEN_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`palette-dot ${penColor === hex ? 'selected' : ''}`}
                    style={{ backgroundColor: hex }}
                    onClick={() => setPenColor(hex)}
                    title={hex === '#FFFFFF' ? '消しゴム' : hex}
                  >
                    {hex === '#FFFFFF' && <Eraser size={14} color="#1E293B" />}
                  </button>
                ))}
              </div>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div className="row-gap" style={{ gap: 6 }}>
                  {PEN_WIDTHS.map((w) => (
                    <button
                      key={w.label}
                      type="button"
                      className={`category-pill ${penWidth === w.value ? 'active' : ''}`}
                      onClick={() => setPenWidth(w.value)}
                    >
                      <Palette size={13} style={{ verticalAlign: '-2px' }} /> {w.label}
                    </button>
                  ))}
                </div>
                <div className="row-gap" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-white btn-sm"
                    onClick={onUndo}
                  >
                    <Undo2 size={15} />
                    戻す
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-soft btn-sm"
                    onClick={onClear}
                  >
                    <Trash2 size={15} />
                    全消し
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* 回答フォーム（回答者のみ） */}
          {!isDrawer && game.phase === 'drawing' && !hasSolved && (
            <form className="row-gap" onSubmit={handleGuessSubmit}>
              <input
                className="pop-input"
                type="text"
                maxLength={40}
                placeholder="わかったら答えを入力！（ひらがなOK）"
                value={guessInput}
                onChange={(e) => setGuessInput(e.target.value)}
                autoComplete="off"
              />
              <button
                type="submit"
                className="btn btn-primary"
                style={{ width: 'auto', minWidth: 96 }}
                disabled={!guessInput.trim()}
              >
                <Send size={18} />
                回答
              </button>
            </form>
          )}

          {/* 回答ログ */}
          {game.messages.length > 0 && (
            <section className="pop-card pop-card-tight">
              <div className="guess-log">
                {game.messages.slice(-8).map((msg) => (
                  <div
                    key={msg.id}
                    className={`guess-item ${msg.isCorrect ? 'correct' : ''}`}
                  >
                    <span>
                      {msg.avatar} <strong>{msg.playerName}</strong>：
                    </span>
                    <span>{msg.text}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* ラウンド結果＆スコア */}
          {game.phase === 'roundResult' && (
            <section className="pop-card pop-card-tight col-gap">
              <div className="section-title" style={{ marginBottom: 0 }}>
                <span>📊 現在のスコア</span>
                <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                  {game.remainingSec}秒後に次へ
                </span>
              </div>
              <div className="col-gap" style={{ gap: 6 }}>
                {game.scores.map((s, idx) => (
                  <div key={s.playerId} className="score-row">
                    <span>
                      <strong>{idx + 1}位</strong> {s.avatar} {s.playerName}
                    </span>
                    <span>
                      {s.lastGain > 0 && (
                        <span style={{ color: '#16a34a', marginRight: 8, fontSize: '0.85rem' }}>
                          +{s.lastGain}
                        </span>
                      )}
                      <strong>{s.score} pt</strong>
                    </span>
                  </div>
                ))}
              </div>
              {isHost && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={onNextTurn}
                >
                  次の描き手へ！
                  <ArrowRight size={18} />
                </button>
              )}
            </section>
          )}

          {/* ホスト補助 */}
          {isHost && game.phase === 'drawing' && (
            <div className="row-gap" style={{ justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-white btn-sm"
                onClick={onSkipTurn}
              >
                答えを表示して次へ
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

      {/* フェーズ4：最終結果 */}
      {game.phase === 'finalResult' && (
        <>
          <div className="verdict-banner matched">
            <h3 className="verdict-title">🏆 お絵描きクイズ 結果発表！</h3>
            {game.scores[0] && (
              <p className="verdict-sub">
                優勝：{game.scores[0].avatar} {game.scores[0].playerName} さん（
                {game.scores[0].score} pt）
              </p>
            )}
          </div>

          <section className="pop-card col-gap">
            <div className="section-title" style={{ marginBottom: 0 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Trophy size={18} />
                総合ランキング
              </span>
            </div>
            <div className="col-gap" style={{ gap: 8 }}>
              {game.scores.map((s, idx) => (
                <div
                  key={s.playerId}
                  className="score-row"
                  style={{
                    background: idx === 0 ? '#FEF3C7' : '#F8FAFC',
                  }}
                >
                  <span>
                    <strong>
                      {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}位`}
                    </strong>{' '}
                    {s.avatar} {s.playerName}
                  </span>
                  <strong>{s.score} pt</strong>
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
