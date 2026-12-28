import type { DrawQuizCategory } from '../../../shared/types.js';

export interface DrawWordItem {
  word: string;
  aliases?: string[];
  category: Exclude<DrawQuizCategory, 'all'>;
  categoryLabel: string;
}

const RAW_WORDS: Record<
  Exclude<DrawQuizCategory, 'all'>,
  { label: string; items: (string | [string, ...string[]])[] }
> = {
  food: {
    label: '食べ物',
    items: [
      ['りんご', '林檎'],
      ['バナナ'],
      ['いちご', '苺'],
      ['スイカ', '西瓜'],
      ['ぶどう', '葡萄'],
      ['おにぎり', 'おむすび'],
      ['ラーメン', 'らーめん'],
      ['ハンバーガー', 'バーガー'],
      ['ピザ'],
      ['カレーライス', 'カレー'],
      ['お寿司', 'すし', '寿司'],
      ['目玉焼き', 'めだまやき'],
      ['たこ焼き', 'たこやき'],
      ['ショートケーキ', 'ケーキ'],
      ['ドーナツ'],
      ['ソフトクリーム', 'アイスクリーム', 'アイス'],
      ['プリン'],
      ['えびフライ', 'エビフライ'],
      ['オムライス'],
      ['フライドポテト', 'ポテト'],
      ['ホットドッグ'],
      ['メロンパン'],
      ['たい焼き', 'たいやき'],
      ['かき氷', 'かきごおり'],
      ['焼き鳥', 'やきとり'],
    ],
  },
  animal: {
    label: '動物・生き物',
    items: [
      ['いぬ', '犬'],
      ['ねこ', '猫'],
      ['うさぎ', '兎'],
      ['パンダ'],
      ['ぞう', '象'],
      ['キリン', 'きりん'],
      ['ライオン'],
      ['ペンギン'],
      ['かえる', '蛙'],
      ['さる', '猿'],
      ['くま', '熊'],
      ['コアラ'],
      ['いるか', 'イルカ'],
      ['くじら', 'クジラ'],
      ['サメ', 'さめ', '鮫'],
      ['たこ', 'タコ', '蛸'],
      ['いか', 'イカ'],
      ['かに', 'カニ', '蟹'],
      ['かめ', 'カメ', '亀'],
      ['ふくろう', 'フクロウ'],
      ['フラミンゴ'],
      ['カンガルー'],
      ['ハリネズミ', 'はりねずみ'],
      ['カブトムシ', 'かぶとむし'],
      ['恐竜', 'きょうりゅう', 'ティラノサウルス'],
    ],
  },
  object: {
    label: 'もの・乗り物',
    items: [
      ['スマホ', 'スマートフォン', '携帯'],
      ['パソコン', 'PC', 'ノートパソコン'],
      ['自転車', 'じてんしゃ'],
      ['新幹線', 'しんかんせん', '電車'],
      ['飛行機', 'ひこうき'],
      ['ロケット'],
      ['パトカー'],
      ['消防車', 'しょうぼうしゃ'],
      ['傘', 'かさ'],
      ['メガネ', 'めがね', '眼鏡'],
      ['ヘッドホン', 'ヘッドフォン'],
      ['カメラ'],
      ['ギター'],
      ['ピアノ'],
      ['時計', 'とけい', '腕時計'],
      ['はさみ', 'ハサミ'],
      ['歯ブラシ', 'はぶらし'],
      ['テレビ'],
      ['冷蔵庫', 'れいぞうこ'],
      ['信号機', 'しんごうき', '信号'],
      ['東京タワー', 'タワー'],
      ['富士山', 'ふじさん'],
      ['風船', 'ふうせん'],
      ['宝箱', 'たからばこ'],
      ['王冠', 'おうかん'],
    ],
  },
  action: {
    label: 'キャラ・スポーツ・自然',
    items: [
      ['サッカー'],
      ['野球', 'やきゅう'],
      ['バスケットボール', 'バスケ'],
      ['テニス'],
      ['ボウリング', 'ボーリング'],
      ['スキー'],
      ['サーフィン'],
      ['キャンプ'],
      ['花火', 'はなび'],
      ['雪だるま', 'ゆきだるま'],
      ['虹', 'にじ'],
      ['太陽', 'たいよう'],
      ['三日月', 'みかづき', '月'],
      ['おばけ', 'オバケ', '幽霊'],
      ['ロボット'],
      ['宇宙人', 'うちゅうじん', 'エイリアン'],
      ['忍者', 'にんじゃ'],
      ['サンタクロース', 'サンタ'],
      ['海賊', 'かいぞく'],
      ['ドラキュラ', '吸血鬼'],
      ['人魚', 'にんぎょ', 'マーメイド'],
      ['カッパ', '河童'],
      ['自由の女神', 'じゆうのめがみ'],
      ['ピラミッド'],
      ['UFO', 'ユーフォー'],
    ],
  },
};

export const ALL_DRAW_WORDS: DrawWordItem[] = (
  Object.entries(RAW_WORDS) as [
    Exclude<DrawQuizCategory, 'all'>,
    { label: string; items: (string | [string, ...string[]])[] },
  ][]
).flatMap(([category, group]) =>
  group.items.map((entry) => {
    if (typeof entry === 'string') {
      return { word: entry, category, categoryLabel: group.label };
    }
    const [word, ...aliases] = entry;
    return { word, aliases, category, categoryLabel: group.label };
  })
);

export function pickDrawChoices(
  category: DrawQuizCategory,
  usedWords: Set<string>,
  count = 3
): DrawWordItem[] {
  const pool =
    category === 'all'
      ? ALL_DRAW_WORDS
      : ALL_DRAW_WORDS.filter((w) => w.category === category);

  let available = pool.filter((w) => !usedWords.has(w.word));
  if (available.length < count) {
    for (const w of pool) usedWords.delete(w.word);
    available = [...pool];
  }

  const shuffled = [...available];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count);
}
