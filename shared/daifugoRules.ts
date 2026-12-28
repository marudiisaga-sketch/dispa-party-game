import type { DaifugoTablePlay, PlayingCard } from './types.js';

export interface PlayValidationResult {
  valid: boolean;
  reason?: string;
  effectiveRank: number;
  isSingleJoker: boolean;
  isSpade3Return: boolean;
  triggers8Cut: boolean;
  triggersRevolution: boolean;
}

export function validateDaifugoPlay(
  cards: PlayingCard[],
  table: DaifugoTablePlay | null,
  isRevolution: boolean,
  enable8Cut: boolean,
  enableRevolution: boolean
): PlayValidationResult {
  const invalid = (reason: string): PlayValidationResult => ({
    valid: false,
    reason,
    effectiveRank: 0,
    isSingleJoker: false,
    isSpade3Return: false,
    triggers8Cut: false,
    triggersRevolution: false,
  });

  if (cards.length === 0) return invalid('カードを選んでください。');

  const nonJokers = cards.filter((c) => c.suit !== 'joker');
  const uniqueRanks = new Set(nonJokers.map((c) => c.rank));
  if (uniqueRanks.size > 1) {
    return invalid('同じ数字のカード（またはジョーカーとの組み合わせ）で出してください。');
  }

  const effectiveRank = nonJokers.length > 0 ? nonJokers[0].rank : 16;
  const isSingleJoker = cards.length === 1 && cards[0].suit === 'joker';
  const isSpade3 =
    cards.length === 1 && cards[0].suit === 'spades' && cards[0].rank === 3;

  // スペ3返しチェック
  const isSpade3Return = Boolean(table?.isSingleJoker && isSpade3);

  if (table && !isSpade3Return) {
    if (cards.length !== table.count) {
      return invalid(`場と同じ ${table.count}枚 で出してください。`);
    }
    if (!isStrongerRank(effectiveRank, table.effectiveRank, isRevolution)) {
      return invalid(
        isRevolution
          ? '革命中です！場より弱い数字（またはジョーカー）を出してください。'
          : '場より強いカードを出してください。'
      );
    }
  }

  const triggers8Cut =
    isSpade3Return || (enable8Cut && nonJokers.some((c) => c.rank === 8));
  const triggersRevolution = enableRevolution && cards.length >= 4;

  return {
    valid: true,
    effectiveRank,
    isSingleJoker,
    isSpade3Return,
    triggers8Cut,
    triggersRevolution,
  };
}

function isStrongerRank(
  newRank: number,
  tableRank: number,
  isRevolution: boolean
): boolean {
  if (newRank === 16) return tableRank !== 16;
  if (tableRank === 16) return false;
  return isRevolution ? newRank < tableRank : newRank > tableRank;
}
