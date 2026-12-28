import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FastForward,
  Home,
  RotateCcw,
  Send,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { CardSuit, PlayingCard, RoomState } from '../../shared/types';
import { validateDaifugoPlay } from '../../shared/daifugoRules';
import { Confetti } from './Confetti';
import { sfx } from '../utils/sound';

interface DaifugoGameProps {
  room: RoomState;
  myId: string;
  error: string | null;
  onPlayCards: (cardIds: string[]) => void;
  onPass: () => void;
  onRestart: () => void;
  onReturnToLobby: () => void;
}

const SUIT_SYMBOL: Record<CardSuit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
  joker: '🃏',
};

function isRedSuit(suit: CardSuit): boolean {
  return suit === 'hearts' || suit === 'diamonds';
}

function CardFace({
  card,
  selected,
  small,
  onClick,
}: {
  card: PlayingCard;
  selected?: boolean;
  small?: boolean;
  onClick?: () => void;
}) {
  const isJoker = card.suit === 'joker';
  const red = isRedSuit(card.suit);
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`playing-card ${selected ? 'selected' : ''} ${
        isJoker ? 'joker' : red ? 'red' : 'black'
      } ${small ? 'small' : ''}`}
    >
      <span className="card-corner">
        {isJoker ? '★' : card.label}
      </span>
      <span className="card-center">
        {isJoker ? '🃏' : SUIT_SYMBOL[card.suit]}
      </span>
      <span className="card-bottom">
        {isJoker ? 'JOKER' : `${SUIT_SYMBOL[card.suit]}${card.label}`}
      </span>
    </button>
  );
}

export function DaifugoGame({
  room,
  myId,
  error,
  onPlayCards,
  onPass,
  onRestart,
  onReturnToLobby,
}: DaifugoGameProps) {
  const game = room.daifugo!;
  const me = room.players.find((p) => p.id === myId);
  const isHost = Boolean(me?.isHost);
  const isMyTurn = game.phase === 'playing' && game.currentTurnPlayerId === myId;

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const prevActionRef = useRef(game.lastActionText);

  useEffect(() => {
    // 自分の手札にない選択IDをクリーンアップ
    const handSet = new Set(game.myHand.map((c) => c.id));
    setSelectedIds((prev) => prev.filter((id) => handSet.has(id)));
  }, [game.myHand]);

  useEffect(() => {
    if (prevActionRef.current !== game.lastActionText) {
      if (game.phase === 'result') sfx.success();
      else if (game.lastActionText.includes('革命') || game.lastActionText.includes('8切り')) {
        sfx.reveal();
      } else {
        sfx.pop();
      }
      prevActionRef.current = game.lastActionText;
    }
  }, [game.lastActionText, game.phase]);

  const selectedCards = useMemo(
    () => game.myHand.filter((c) => selectedIds.includes(c.id)),
    [game.myHand, selectedIds]
  );

  const validation = useMemo(
    () =>
      validateDaifugoPlay(
        selectedCards,
        game.table,
        game.isRevolution,
        game.enable8Cut,
        game.enableRevolution
      ),
    [selectedCards, game.table, game.isRevolution, game.enable8Cut, game.enableRevolution]
  );

  const toggleSelect = (cardId: string) => {
    if (!isMyTurn) return;
    sfx.pop();
    setSelectedIds((prev) =>
      prev.includes(cardId) ? prev.filter((id) => id !== cardId) : [...prev, cardId]
    );
  };

  const handlePlay = () => {
    if (!isMyTurn || !validation.valid) return;
    sfx.submit();
    onPlayCards(selectedIds);
    setSelectedIds([]);
  };

  const handlePass = () => {
    if (!isMyTurn || !game.table) return;
    setSelectedIds([]);
    onPass();
  };

  const sortedResults = [...game.players].sort(
    (a, b) => (a.rankOrder ?? 99) - (b.rankOrder ?? 99)
  );

  return (
    <div className="col-gap">
      <Confetti active={game.phase === 'result'} />

      {/* 革命バナー */}
      {game.isRevolution && game.phase === 'playing' && (
        <div className="revolution-banner">
          <Zap size={18} />
          ⚡ 革命中！3が最強・2が最弱（ジョーカーは最強のまま）
        </div>
      )}

      {/* プレイヤー状況 */}
      <section className="pop-card pop-card-tight">
        <div className="daifugo-players">
          {game.players.map((p) => {
            const isTurn =
              game.phase === 'playing' && game.currentTurnPlayerId === p.playerId;
            return (
              <div
                key={p.playerId}
                className={`daifugo-seat ${isTurn ? 'active-turn' : ''} ${
                  p.rankOrder ? 'finished' : ''
                }`}
              >
                <span
                  className="avatar-circle"
                  style={{
                    width: 30,
                    height: 30,
                    backgroundColor: p.color,
                    fontSize: '1rem',
                    borderWidth: 2,
                  }}
                >
                  {p.avatar}
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="player-chip-name">{p.playerName}</div>
                  <div className="player-chip-meta">
                    {p.rankTitle ? (
                      <strong style={{ color: '#b45309' }}>{p.rankTitle}</strong>
                    ) : p.passed ? (
                      'パス済み'
                    ) : (
                      `残り ${p.cardCount} 枚`
                    )}
                  </div>
                </div>
                {isTurn && <span className="turn-dot">▶</span>}
              </div>
            );
          })}
        </div>
      </section>

      {error && <div className="error-banner">{error}</div>}

      {/* プレイ中 */}
      {game.phase === 'playing' && (
        <>
          {/* テーブル（場） */}
          <section className="daifugo-table">
            <div className="daifugo-action-banner">{game.lastActionText}</div>

            {game.table ? (
              <div className="col-gap" style={{ alignItems: 'center', gap: 10 }}>
                <div className="table-cards-row">
                  {game.table.cards.map((card) => (
                    <CardFace key={card.id} card={card} />
                  ))}
                </div>
                <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#ecfdf5' }}>
                  {game.table.playerName} さんが出したカード（{game.table.count}枚）
                </div>
              </div>
            ) : (
              <div className="table-empty">
                <Sparkles size={22} />
                <div>場にカードはありません</div>
                <div style={{ fontSize: '0.8rem', opacity: 0.85 }}>
                  親番の人は好きなカードを出せます！
                </div>
              </div>
            )}
          </section>

          {/* 自分の手札と操作 */}
          <section
            className={`pop-card pop-card-tight col-gap ${
              isMyTurn ? 'my-turn-glow' : ''
            }`}
          >
            <div className="section-title" style={{ marginBottom: 0 }}>
              <span>
                {isMyTurn
                  ? '🌟 あなたのターン！カードを選んでね'
                  : game.myHand.length === 0
                  ? '🎉 あなたは上がりました！'
                  : '🃏 あなたの手札（相手のターン中）'}
              </span>
              {selectedIds.length > 0 && (
                <button
                  type="button"
                  className="btn btn-white btn-sm"
                  style={{ minHeight: 30, padding: '2px 10px', fontSize: '0.76rem' }}
                  onClick={() => setSelectedIds([])}
                >
                  選択解除
                </button>
              )}
            </div>

            {game.myHand.length > 0 && (
              <div className="hand-row">
                {game.myHand.map((card) => (
                  <CardFace
                    key={card.id}
                    card={card}
                    small
                    selected={selectedIds.includes(card.id)}
                    onClick={isMyTurn ? () => toggleSelect(card.id) : undefined}
                  />
                ))}
              </div>
            )}

            {isMyTurn && (
              <>
                {selectedIds.length > 0 && !validation.valid && (
                  <div className="muted-note" style={{ color: '#dc2626' }}>
                    {validation.reason}
                  </div>
                )}
                <div className="row-gap">
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ flex: 2 }}
                    disabled={!validation.valid}
                    onClick={handlePlay}
                  >
                    <Send size={18} />
                    {selectedIds.length > 0
                      ? `出す！（${selectedIds.length}枚）`
                      : 'カードを選んでね'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-white"
                    style={{ flex: 1 }}
                    disabled={!game.table}
                    onClick={handlePass}
                  >
                    <FastForward size={18} />
                    パス
                  </button>
                </div>
              </>
            )}
          </section>

          {isHost && (
            <button
              type="button"
              className="btn btn-white btn-sm"
              style={{ alignSelf: 'center' }}
              onClick={onReturnToLobby}
            >
              <Home size={15} />
              ロビーに戻る
            </button>
          )}
        </>
      )}

      {/* 結果発表 */}
      {game.phase === 'result' && (
        <>
          <div className="verdict-banner matched">
            <h3 className="verdict-title">👑 大富豪 順位決定！！</h3>
            {sortedResults[0] && (
              <p className="verdict-sub">
                大富豪：{sortedResults[0].avatar} {sortedResults[0].playerName} さん！
              </p>
            )}
          </div>

          <section className="pop-card col-gap">
            {sortedResults.map((p) => (
              <div
                key={p.playerId}
                className="score-row"
                style={{
                  background: p.rankOrder === 1 ? '#FEF3C7' : '#F8FAFC',
                }}
              >
                <span>
                  <strong>{p.rankTitle}</strong>　{p.avatar} {p.playerName}
                </span>
                <span style={{ fontWeight: 900 }}>{p.rankOrder}位</span>
              </div>
            ))}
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
