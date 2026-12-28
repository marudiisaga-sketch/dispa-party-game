import type { WordWolfCategory } from '../../../shared/types.js';

export interface WordPair {
  a: string;
  b: string;
  category: Exclude<WordWolfCategory, 'all'>;
  categoryLabel: string;
}

const RAW_PAIRS: Record<
  Exclude<WordWolfCategory, 'all'>,
  { label: string; pairs: [string, string][] }
> = {
  food: {
    label: '食べ物・飲み物',
    pairs: [
      ['うどん', 'そば'],
      ['ラーメン', 'つけ麺'],
      ['カレーライス', 'ハヤシライス'],
      ['ハンバーグ', 'ハンバーガー'],
      ['焼きそば', '焼きうどん'],
      ['お寿司', '海鮮丼'],
      ['焼肉', 'しゃぶしゃぶ'],
      ['おにぎり', 'サンドイッチ'],
      ['りんご', 'なし'],
      ['みかん', 'オレンジ'],
      ['いちご', 'さくらんぼ'],
      ['スイカ', 'メロン'],
      ['コーラ', 'サイダー'],
      ['コーヒー', '紅茶'],
      ['緑茶', '麦茶'],
      ['ビール', 'ハイボール'],
      ['ショートケーキ', 'チーズケーキ'],
      ['シュークリーム', 'エクレア'],
      ['たこ焼き', 'お好み焼き'],
      ['餃子', '焼売'],
      ['唐揚げ', 'フライドチキン'],
      ['ポテトチップス', 'じゃがりこ'],
      ['プリン', 'ゼリー'],
      ['ソフトクリーム', 'かき氷'],
      ['オムライス', 'チャーハン'],
    ],
  },
  daily: {
    label: '日常・生活',
    pairs: [
      ['犬', '猫'],
      ['動物園', '水族館'],
      ['夏休み', '冬休み'],
      ['朝ごはん', '夜ごはん'],
      ['お風呂', 'シャワー'],
      ['布団', 'ベッド'],
      ['スニーカー', 'サンダル'],
      ['リュック', 'トートバッグ'],
      ['メガネ', 'コンタクト'],
      ['スマホ', 'パソコン'],
      ['LINE', 'Discord'],
      ['電車', 'バス'],
      ['自転車', 'バイク'],
      ['コンビニ', 'スーパー'],
      ['美容院', '床屋'],
      ['海', 'プール'],
      ['キャンプ', 'バーベキュー'],
      ['クリスマス', 'ハロウィン'],
      ['お正月', 'お盆'],
      ['温泉', '銭湯'],
      ['シャープペンシル', 'ボールペン'],
      ['傘', 'レインコート'],
      ['エアコン', '扇風機'],
    ],
  },
  entertainment: {
    label: 'エンタメ・遊び',
    pairs: [
      ['ディズニーランド', 'USJ'],
      ['カラオケ', 'ボウリング'],
      ['映画館', 'ライブ'],
      ['YouTube', 'TikTok'],
      ['テレビ', 'ラジオ'],
      ['漫画', '小説'],
      ['アニメ', 'ドラマ'],
      ['サッカー', 'フットサル'],
      ['野球', 'ソフトボール'],
      ['テニス', 'バドミントン'],
      ['スキー', 'スノーボード'],
      ['トランプ', 'UNO'],
      ['将棋', 'チェス'],
      ['オセロ', '囲碁'],
      ['ピアノ', 'ギター'],
      ['マリオ', 'カービィ'],
      ['ポケモン', 'モンハン'],
      ['マイクラ', 'あつ森'],
      ['ジェットコースター', '観覧車'],
      ['お化け屋敷', '脱出ゲーム'],
      ['人狼ゲーム', 'ワードウルフ'],
      ['ガチャガチャ', 'UFOキャッチャー'],
    ],
  },
};

export const ALL_WORD_PAIRS: WordPair[] = (
  Object.entries(RAW_PAIRS) as [
    Exclude<WordWolfCategory, 'all'>,
    { label: string; pairs: [string, string][] },
  ][]
).flatMap(([category, group]) =>
  group.pairs.map(([a, b]) => ({
    a,
    b,
    category,
    categoryLabel: group.label,
  }))
);

export function pickRandomWordPair(
  category: WordWolfCategory,
  usedKeys: Set<string>
): { citizenWord: string; wolfWord: string; categoryLabel: string } {
  const pool =
    category === 'all'
      ? ALL_WORD_PAIRS
      : ALL_WORD_PAIRS.filter((p) => p.category === category);

  const unused = pool.filter((p) => !usedKeys.has(`${p.a}|${p.b}`));
  const candidates = unused.length > 0 ? unused : pool;
  if (unused.length === 0) {
    for (const item of pool) {
      usedKeys.delete(`${item.a}|${item.b}`);
    }
  }

  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  usedKeys.add(`${chosen.a}|${chosen.b}`);

  // 50% の確率で市民側とウルフ側を反転
  const flip = Math.random() < 0.5;
  return {
    citizenWord: flip ? chosen.b : chosen.a,
    wolfWord: flip ? chosen.a : chosen.b,
    categoryLabel: chosen.categoryLabel,
  };
}
