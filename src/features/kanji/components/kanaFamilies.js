const youon = (base, voiced, maru) => ({
  plain: base,
  tenten: voiced,
  maru,
});

const ROWS = [
  {
    id: 'a',
    name: 'Nguyên âm',
    hira: ['あ', 'い', 'う', 'え', 'お'],
    kata: ['ア', 'イ', 'ウ', 'エ', 'オ'],
    romaji: ['a', 'i', 'u', 'e', 'o'],
    kataExtras: [{ kana: 'ヴ', romaji: 'vu', baseChar: 'ウ', variantType: 'tenten' }],
  },
  {
    id: 'k',
    name: 'Hàng K',
    hira: ['か', 'き', 'く', 'け', 'こ'],
    kata: ['カ', 'キ', 'ク', 'ケ', 'コ'],
    romaji: ['ka', 'ki', 'ku', 'ke', 'ko'],
    tenten: {
      hira: ['が', 'ぎ', 'ぐ', 'げ', 'ご'],
      kata: ['ガ', 'ギ', 'グ', 'ゲ', 'ゴ'],
      romaji: ['ga', 'gi', 'gu', 'ge', 'go'],
    },
    youon: youon(
      [['きゃ', 'キャ', 'kya'], ['きゅ', 'キュ', 'kyu'], ['きょ', 'キョ', 'kyo']],
      [['ぎゃ', 'ギャ', 'gya'], ['ぎゅ', 'ギュ', 'gyu'], ['ぎょ', 'ギョ', 'gyo']],
    ),
  },
  {
    id: 's',
    name: 'Hàng S',
    hira: ['さ', 'し', 'す', 'せ', 'そ'],
    kata: ['サ', 'シ', 'ス', 'セ', 'ソ'],
    romaji: ['sa', 'shi', 'su', 'se', 'so'],
    tenten: {
      hira: ['ざ', 'じ', 'ず', 'ぜ', 'ぞ'],
      kata: ['ザ', 'ジ', 'ズ', 'ゼ', 'ゾ'],
      romaji: ['za', 'ji', 'zu', 'ze', 'zo'],
    },
    youon: youon(
      [['しゃ', 'シャ', 'sha'], ['しゅ', 'シュ', 'shu'], ['しょ', 'ショ', 'sho']],
      [['じゃ', 'ジャ', 'ja'], ['じゅ', 'ジュ', 'ju'], ['じょ', 'ジョ', 'jo']],
    ),
  },
  {
    id: 't',
    name: 'Hàng T',
    hira: ['た', 'ち', 'つ', 'て', 'と'],
    kata: ['タ', 'チ', 'ツ', 'テ', 'ト'],
    romaji: ['ta', 'chi', 'tsu', 'te', 'to'],
    tenten: {
      hira: ['だ', 'ぢ', 'づ', 'で', 'ど'],
      kata: ['ダ', 'ヂ', 'ヅ', 'デ', 'ド'],
      romaji: ['da', 'di', 'du', 'de', 'do'],
    },
    youon: youon(
      [['ちゃ', 'チャ', 'cha'], ['ちゅ', 'チュ', 'chu'], ['ちょ', 'チョ', 'cho']],
    ),
  },
  {
    id: 'n',
    name: 'Hàng N',
    hira: ['な', 'に', 'ぬ', 'ね', 'の'],
    kata: ['ナ', 'ニ', 'ヌ', 'ネ', 'ノ'],
    romaji: ['na', 'ni', 'nu', 'ne', 'no'],
    youon: youon(
      [['にゃ', 'ニャ', 'nya'], ['にゅ', 'ニュ', 'nyu'], ['にょ', 'ニョ', 'nyo']],
    ),
  },
  {
    id: 'h',
    name: 'Hàng H',
    hira: ['は', 'ひ', 'ふ', 'へ', 'ほ'],
    kata: ['ハ', 'ヒ', 'フ', 'ヘ', 'ホ'],
    romaji: ['ha', 'hi', 'fu', 'he', 'ho'],
    tenten: {
      hira: ['ば', 'び', 'ぶ', 'べ', 'ぼ'],
      kata: ['バ', 'ビ', 'ブ', 'ベ', 'ボ'],
      romaji: ['ba', 'bi', 'bu', 'be', 'bo'],
    },
    maru: {
      hira: ['ぱ', 'ぴ', 'ぷ', 'ぺ', 'ぽ'],
      kata: ['パ', 'ピ', 'プ', 'ペ', 'ポ'],
      romaji: ['pa', 'pi', 'pu', 'pe', 'po'],
    },
    youon: youon(
      [['ひゃ', 'ヒャ', 'hya'], ['ひゅ', 'ヒュ', 'hyu'], ['ひょ', 'ヒョ', 'hyo']],
      [['びゃ', 'ビャ', 'bya'], ['びゅ', 'ビュ', 'byu'], ['びょ', 'ビョ', 'byo']],
      [['ぴゃ', 'ピャ', 'pya'], ['ぴゅ', 'ピュ', 'pyu'], ['ぴょ', 'ピョ', 'pyo']],
    ),
  },
  {
    id: 'm',
    name: 'Hàng M',
    hira: ['ま', 'み', 'む', 'め', 'も'],
    kata: ['マ', 'ミ', 'ム', 'メ', 'モ'],
    romaji: ['ma', 'mi', 'mu', 'me', 'mo'],
    youon: youon(
      [['みゃ', 'ミャ', 'mya'], ['みゅ', 'ミュ', 'myu'], ['みょ', 'ミョ', 'myo']],
    ),
  },
  {
    id: 'y',
    name: 'Hàng Y',
    hira: ['や', null, 'ゆ', null, 'よ'],
    kata: ['ヤ', null, 'ユ', null, 'ヨ'],
    romaji: ['ya', null, 'yu', null, 'yo'],
  },
  {
    id: 'r',
    name: 'Hàng R',
    hira: ['ら', 'り', 'る', 'れ', 'ろ'],
    kata: ['ラ', 'リ', 'ル', 'レ', 'ロ'],
    romaji: ['ra', 'ri', 'ru', 're', 'ro'],
    youon: youon(
      [['りゃ', 'リャ', 'rya'], ['りゅ', 'リュ', 'ryu'], ['りょ', 'リョ', 'ryo']],
    ),
  },
  {
    id: 'w',
    name: 'Hàng W',
    hira: ['わ', null, null, null, 'を'],
    kata: ['ワ', null, null, null, 'ヲ'],
    romaji: ['wa', null, null, null, 'o'],
  },
  {
    id: 'nn',
    name: 'Âm mũi N',
    hira: ['ん', null, null, null, null],
    kata: ['ン', null, null, null, null],
    romaji: ['n', null, null, null, null],
  },
];

function compactGlyphs(row, script) {
  const letters = script === 'kata' ? row.kata : row.hira;
  const out = [];
  letters.forEach((kana, index) => {
    if (kana) out.push({ kana, romaji: row.romaji[index] });
  });
  return out;
}

function comboGlyphs(list, script) {
  if (!list) return [];
  return list.map(([hira, kata, romaji]) => ({ kana: script === 'kata' ? kata : hira, romaji }));
}

export const GOJUON_COLUMNS = ['a', 'i', 'u', 'e', 'o'];

/**
 * Canonical 11×5 Gojūon rows preserving empty positions (`null`) so y-row (`や _ ゆ _ よ`),
 * w-row (`わ _ _ _ を`), and `ん` (`ん _ _ _ _`) never shift columns.
 */
export function getGojuonRows(script) {
  const normalized = script === 'katakana' || script === 'kata' ? 'kata' : 'hira';
  return ROWS.map((row) => ({
    id: row.id,
    name: row.name,
    cells: row[normalized].map((kana, colIndex) => (
      kana ? { character: kana, romaji: row.romaji[colIndex], rowId: row.id, rowName: row.name } : null
    )),
  }));
}

export const KANA_META_BY_CHAR = (() => {
  const map = new Map();
  for (const row of ROWS) {
    row.hira.forEach((kana, idx) => {
      if (!kana) return;
      map.set(kana, {
        character: kana,
        script: 'hiragana',
        romaji: row.romaji[idx],
        rowId: row.id,
        rowName: row.name,
        baseChar: kana,
        variantType: 'basic',
      });
    });
    row.kata.forEach((kana, idx) => {
      if (!kana) return;
      map.set(kana, {
        character: kana,
        script: 'katakana',
        romaji: row.romaji[idx],
        rowId: row.id,
        rowName: row.name,
        baseChar: kana,
        variantType: 'basic',
      });
    });
    if (row.tenten) {
      row.tenten.hira.forEach((kana, idx) => {
        map.set(kana, {
          character: kana,
          script: 'hiragana',
          romaji: row.tenten.romaji[idx],
          rowId: row.id,
          rowName: row.name,
          baseChar: row.hira[idx],
          variantType: 'tenten',
        });
      });
      row.tenten.kata.forEach((kana, idx) => {
        map.set(kana, {
          character: kana,
          script: 'katakana',
          romaji: row.tenten.romaji[idx],
          rowId: row.id,
          rowName: row.name,
          baseChar: row.kata[idx],
          variantType: 'tenten',
        });
      });
    }
    if (row.maru) {
      row.maru.hira.forEach((kana, idx) => {
        map.set(kana, {
          character: kana,
          script: 'hiragana',
          romaji: row.maru.romaji[idx],
          rowId: row.id,
          rowName: row.name,
          baseChar: row.hira[idx],
          variantType: 'maru',
        });
      });
      row.maru.kata.forEach((kana, idx) => {
        map.set(kana, {
          character: kana,
          script: 'katakana',
          romaji: row.maru.romaji[idx],
          rowId: row.id,
          rowName: row.name,
          baseChar: row.kata[idx],
          variantType: 'maru',
        });
      });
    }
    if (row.kataExtras) {
      row.kataExtras.forEach((extra) => {
        map.set(extra.kana, {
          character: extra.kana,
          script: 'katakana',
          romaji: extra.romaji,
          rowId: row.id,
          rowName: row.name,
          baseChar: extra.baseChar,
          variantType: extra.variantType,
        });
      });
    }
  }
  return map;
})();

export function getKanaMeta(character) {
  return KANA_META_BY_CHAR.get(character) || null;
}

export function getAllKanaVariants(script) {
  const target = script === 'katakana' || script === 'kata' ? 'katakana' : 'hiragana';
  return [...KANA_META_BY_CHAR.values()].filter((item) => item.script === target);
}

export function kanaFamily(character, script) {
  const normalized = script === 'katakana' || script === 'kata' ? 'kata' : 'hira';
  const meta = getKanaMeta(character);
  const row = meta
    ? ROWS.find((entry) => entry.id === meta.rowId)
    : ROWS.find((entry) => {
        const letters = [
          ...entry.hira.filter(Boolean),
          ...entry.kata.filter(Boolean),
          ...(entry.tenten?.hira || []),
          ...(entry.tenten?.kata || []),
          ...(entry.maru?.hira || []),
          ...(entry.maru?.kata || []),
          ...(entry.kataExtras?.map((e) => e.kana) || []),
        ];
        return letters.includes(character);
      });
  if (!row) return null;

  const sections = [
    { title: 'Nhóm chữ gốc', items: compactGlyphs(row, normalized), clickable: true },
  ];
  if (row.tenten) {
    sections.push({
      title: 'Âm đục (Dakuten / tenten)',
      hint: 'Thêm dấu ゛',
      items: compactGlyphs(row.tenten, normalized),
      clickable: true,
    });
  } else if (normalized === 'kata' && row.kataExtras?.length) {
    sections.push({
      title: 'Âm đục mở rộng',
      hint: 'Thêm dấu ゛',
      items: row.kataExtras.map((e) => ({ kana: e.kana, romaji: e.romaji })),
      clickable: true,
    });
  }
  if (row.maru) {
    sections.push({
      title: 'Âm bán đục (Handakuten / maru)',
      hint: 'Thêm dấu ゜',
      items: compactGlyphs(row.maru, normalized),
      clickable: true,
    });
  }
  if (row.youon?.plain) {
    sections.push({
      title: 'Âm ghép (Yōon)',
      hint: normalized === 'kata' ? 'Ghép với ャ ュ ョ' : 'Ghép với ゃ ゅ ょ',
      items: comboGlyphs(row.youon.plain, normalized),
      clickable: false,
    });
  }
  if (row.youon?.tenten) {
    sections.push({
      title: 'Âm đục ghép (Yōon)',
      items: comboGlyphs(row.youon.tenten, normalized),
      clickable: false,
    });
  }
  if (row.youon?.maru) {
    sections.push({
      title: 'Âm bán đục ghép (Yōon)',
      items: comboGlyphs(row.youon.maru, normalized),
      clickable: false,
    });
  }
  return { name: row.name, sections };
}
