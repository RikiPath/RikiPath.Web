/**
 * Demo content for the Kanji passage-practice MVP (try flow).
 * Replace with Practice Exercise / CMS content when PE Kanji is seeded.
 */
export const KANJI_PASSAGE_DEMOS = [
  {
    id: 'n5-minh-asobi',
    level: 'N5',
    title: 'Ngày nghỉ của Minh',
    description: 'Đọc đoạn ngắn có Kanji N5 cơ bản, trả lời câu hỏi rồi xem chữ đã thành thạo.',
    estimatedMinutes: 8,
    targetKanji: [
      { id: '日', character: '日', meaning: 'ngày; mặt trời', reading: 'にち / ひ' },
      { id: '月', character: '月', meaning: 'tháng; mặt trăng', reading: 'げつ / つき' },
      { id: '木', character: '木', meaning: 'cây; gỗ', reading: 'もく / き' },
      { id: '本', character: '本', meaning: 'sách; gốc', reading: 'ほん' },
      { id: '水', character: '水', meaning: 'nước', reading: 'すい / みず' },
      { id: '火', character: '火', meaning: 'lửa', reading: 'か / ひ' },
    ],
    passage: [
      { text: '今日は', kanji: null },
      { text: '日', kanji: '日' },
      { text: '曜日です。ミンさんは', kanji: null },
      { text: '木', kanji: '木' },
      { text: 'の下で', kanji: null },
      { text: '本', kanji: '本' },
      { text: 'を読みます。それから', kanji: null },
      { text: '水', kanji: '水' },
      { text: 'を飲みます。夜、空に', kanji: null },
      { text: '月', kanji: '月' },
      { text: 'が見えます。家では', kanji: null },
      { text: '火', kanji: '火' },
      { text: 'で料理をします。', kanji: null },
    ],
    passagePlain: '今日は日曜日です。ミンさんは木の下で本を読みます。それから水を飲みます。夜、空に月が見えます。家では火で料理をします。',
    meaningVi: 'Hôm nay là Chủ nhật. Minh đọc sách dưới gốc cây. Sau đó uống nước. Ban đêm thấy mặt trăng trên trời. Ở nhà nấu ăn bằng lửa.',
    questions: [
      {
        id: 'q1',
        prompt: 'Trong đoạn, Minh đọc gì dưới gốc cây?',
        options: ['本（sách）', '月（mặt trăng）', '火（lửa）', '水（nước）'],
        correctIndex: 0,
        kanjiIds: ['本', '木'],
      },
      {
        id: 'q2',
        prompt: 'Chữ 日 trong「日曜日」nghĩa gần nhất là gì?',
        options: ['Ngày / mặt trời', 'Nước', 'Cây', 'Lửa'],
        correctIndex: 0,
        kanjiIds: ['日'],
      },
      {
        id: 'q3',
        prompt: 'Minh nhìn thấy gì trên trời vào ban đêm?',
        options: ['月', '火', '木', '本'],
        correctIndex: 0,
        kanjiIds: ['月'],
      },
      {
        id: 'q4',
        prompt: 'Chữ nào chỉ「nước」trong đoạn?',
        options: ['水', '火', '木', '日'],
        correctIndex: 0,
        kanjiIds: ['水'],
      },
      {
        id: 'q5',
        prompt: 'Ở nhà, Minh dùng gì để nấu ăn?',
        options: ['火', '水', '月', '本'],
        correctIndex: 0,
        kanjiIds: ['火'],
      },
      {
        id: 'q6',
        prompt: 'Chữ 木 trong đoạn gắn với hành động nào?',
        options: ['Đọc sách dưới gốc cây', 'Uống nước', 'Nhìn mặt trăng', 'Nấu ăn'],
        correctIndex: 0,
        kanjiIds: ['木'],
      },
    ],
  },
  {
    id: 'n5-gakkou',
    level: 'N5',
    title: 'Đến trường',
    description: 'Đoạn về đến trường — luyện nhận diện Kanji trong ngữ cảnh.',
    estimatedMinutes: 7,
    targetKanji: [
      { id: '学', character: '学', meaning: 'học', reading: 'がく' },
      { id: '校', character: '校', meaning: 'trường', reading: 'こう' },
      { id: '先', character: '先', meaning: 'trước; thầy', reading: 'せん' },
      { id: '生', character: '生', meaning: 'sống; học sinh', reading: 'せい / いき' },
      { id: '友', character: '友', meaning: 'bạn', reading: 'ゆう / とも' },
      { id: '行', character: '行', meaning: 'đi', reading: 'こう / い' },
    ],
    passage: [
      { text: '朝、私は', kanji: null },
      { text: '学', kanji: '学' },
      { text: '校', kanji: '校' },
      { text: 'へ', kanji: null },
      { text: '行', kanji: '行' },
      { text: 'きます。', kanji: null },
      { text: '先', kanji: '先' },
      { text: '生', kanji: '生' },
      { text: 'と', kanji: null },
      { text: '友', kanji: '友' },
      { text: 'だちに会います。教室で日本語を勉強します。', kanji: null },
    ],
    passagePlain: '朝、私は学校へ行きます。先生と友だちに会います。教室で日本語を勉強します。',
    meaningVi: 'Buổi sáng tôi đến trường. Gặp thầy cô và bạn bè. Học tiếng Nhật trong lớp.',
    questions: [
      {
        id: 'q1',
        prompt: '「学校」nghĩa là gì?',
        options: ['Trường học', 'Bạn bè', 'Thầy giáo', 'Lớp học'],
        correctIndex: 0,
        kanjiIds: ['学', '校'],
      },
      {
        id: 'q2',
        prompt: 'Chữ nào trong「行きます」mang nghĩa「đi」?',
        options: ['行', '学', '友', '生'],
        correctIndex: 0,
        kanjiIds: ['行'],
      },
      {
        id: 'q3',
        prompt: '「先生」chỉ ai?',
        options: ['Thầy / cô giáo', 'Bạn học', 'Hiệu trưởng', 'Phụ huynh'],
        correctIndex: 0,
        kanjiIds: ['先', '生'],
      },
      {
        id: 'q4',
        prompt: 'Chữ 友 trong đoạn gắn với từ nào?',
        options: ['友だち (bạn)', '学校', '先生', '教室'],
        correctIndex: 0,
        kanjiIds: ['友'],
      },
      {
        id: 'q5',
        prompt: 'Người kể chuyện đi đâu vào buổi sáng?',
        options: ['学校', '病院', '駅', '店'],
        correctIndex: 0,
        kanjiIds: ['学', '校', '行'],
      },
    ],
  },
];

export function getKanjiPassageDemo(id) {
  return KANJI_PASSAGE_DEMOS.find((item) => item.id === id) || null;
}

/** Grade answers → per-kanji mastery for the result screen. */
export function gradeKanjiPassageAttempt(passage, answersByQuestionId = {}) {
  const questionResults = (passage.questions || []).map((q) => {
    const selected = answersByQuestionId[q.id];
    const correct = selected === q.correctIndex;
    return { questionId: q.id, correct, kanjiIds: q.kanjiIds || [] };
  });

  const kanjiStats = new Map();
  for (const target of passage.targetKanji || []) {
    kanjiStats.set(target.id, {
      ...target,
      correct: 0,
      total: 0,
    });
  }

  for (const result of questionResults) {
    for (const kanjiId of result.kanjiIds) {
      const row = kanjiStats.get(kanjiId);
      if (!row) continue;
      row.total += 1;
      if (result.correct) row.correct += 1;
    }
  }

  const mastered = [];
  const needsWork = [];
  for (const row of kanjiStats.values()) {
    const ratio = row.total > 0 ? row.correct / row.total : 0;
    const entry = {
      character: row.character,
      meaning: row.meaning,
      reading: row.reading,
      correct: row.correct,
      total: row.total,
      ratio,
    };
    if (row.total > 0 && ratio >= 1) mastered.push(entry);
    else needsWork.push(entry);
  }

  const correctCount = questionResults.filter((r) => r.correct).length;
  const totalQuestions = questionResults.length;

  return {
    questionResults,
    mastered,
    needsWork,
    correctCount,
    totalQuestions,
    percent: totalQuestions ? Math.round((correctCount / totalQuestions) * 100) : 0,
  };
}
