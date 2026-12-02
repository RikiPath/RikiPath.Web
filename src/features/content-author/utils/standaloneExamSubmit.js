export function buildStandalonePracticeSetPayload({
  mode,
  question,
  group,
  levels = [],
  skills = [],
  sectionsForLevel,
  defaultTitle = 'Học liệu mới',
}) {
  const isPassage = mode === 'passage';
  const rawLevelCode = isPassage ? group?.passage?.certificateLevelCode : question?.certificateLevelCode;
  const levelObj =
    levels.find((l) => String(l.code || '').toUpperCase() === String(rawLevelCode || '').toUpperCase()) || levels[0];
  if (!levelObj) {
    throw new Error('Không xác định được cấp độ JLPT hợp lệ.');
  }

  const rawSkillName = isPassage ? group?.passage?.skillName : question?.skillName;
  const skillObj =
    skills.find((s) => String(s.name || '').toLowerCase() === String(rawSkillName || '').toLowerCase()) || skills[0];
  if (!skillObj) {
    throw new Error('Không xác định được kỹ năng hợp lệ.');
  }

  const levelSections = sectionsForLevel ? sectionsForLevel(levelObj.id) : [];
  const lowerSkill = String(skillObj.name || '').toLowerCase();
  const preferredSection =
    levelSections.find((sec) => {
      const text = `${sec.code || ''} ${sec.name || ''}`.toLowerCase();
      if (lowerSkill.includes('listen') || lowerSkill.includes('nghe')) {
        return /listen|nghe|choukai/.test(text);
      }
      if (lowerSkill.includes('read') || lowerSkill.includes('đọc')) {
        return /read|đọc|dokkai/.test(text);
      }
      return /vocab|grammar|kanji|từ vựng|ngữ pháp|kiến thức|mochi/.test(text);
    }) || levelSections[0];

  if (!preferredSection) {
    throw new Error(`Cấp độ ${levelObj.code} chưa có phần thi được Quản trị viên cấu hình.`);
  }

  let title = defaultTitle;
  let slots = [];

  if (isPassage && group) {
    title = group.passage?.title?.trim() || `${defaultTitle} (${levelObj.code})`;
    const passageCopy = {
      ...group.passage,
      id: null,
      certificateLevelId: levelObj.id,
      certificateLevelCode: levelObj.code,
      languageSkillId: skillObj.id,
      skillName: skillObj.name,
      passageCode: group.passage?.passageCode || `P-${Date.now()}`,
    };
    slots = (group.questions || []).map((q, idx) => ({
      questionBankItemId: null,
      sortOrder: idx + 1,
      inlineQuestion: {
        ...q,
        id: null,
        certificateLevelId: levelObj.id,
        certificateLevelCode: levelObj.code,
        languageSkillId: skillObj.id,
        skillName: skillObj.name,
        passageCode: passageCopy.passageCode,
        passage: passageCopy,
        audioUrl: q.audioUrl || passageCopy.audioUrl || null,
        audioTranscript: q.audioTranscript || passageCopy.audioTranscript || null,
        imageUrl: q.imageUrl || passageCopy.imageUrl || null,
      },
    }));
  } else if (question) {
    const snippet = String(question.questionText || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 72);
    title = snippet || `${defaultTitle} (${levelObj.code})`;
    slots = [
      {
        questionBankItemId: null,
        sortOrder: 1,
        inlineQuestion: {
          ...question,
          id: null,
          certificateLevelId: levelObj.id,
          certificateLevelCode: levelObj.code,
          languageSkillId: skillObj.id,
          skillName: skillObj.name,
        },
      },
    ];
  }

  return {
    id: null,
    parentExamId: null,
    examKind: 'PracticeSet',
    publishStatus: 'Draft',
    version: 1,
    title,
    description: '',
    certificateLevelId: levelObj.id,
    certificateLevelCode: levelObj.code,
    timeLimitMinutes: 20,
    focusSkillId: skillObj.id,
    sourceType: 'Manual',
    sourceReference: '',
    rightsStatus: 'Owned',
    blueprintPolicy: {
      scoringPolicy: 'Standard',
      showAnswersAfterSubmit: true,
      showExplanationsAfterSubmit: true,
      passingScore: 60,
    },
    sections: [
      {
        sortOrder: 1,
        title: title.slice(0, 100),
        languageSkillId: skillObj.id,
        certificateSectionId: preferredSection.id,
        certificateSectionCode: preferredSection.code || '',
        durationMinutes: 20,
        instructions: '',
        questions: slots,
      },
    ],
  };
}
