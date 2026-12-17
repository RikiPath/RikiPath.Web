const ROLE_LINE = /^(?:(?:vai\s*)?([ABabＡＢ]))\s*[:：.．]\s*(.+)$/u;
const HAS_JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/;

function normalizeRole(raw) {
  const ch = String(raw || '').trim().toUpperCase();
  if (ch === 'A' || ch === 'Ａ') return 'A';
  if (ch === 'B' || ch === 'Ｂ') return 'B';
  return null;
}

/**
 * Parse sample dialogue lines labeled A:/B: from a speaking prompt body.
 * Returns null when the text is not a two-role dialogue (free prompt stays as-is).
 */
export function parseSpeakingDialogue(text) {
  const source = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (!source) return null;

  const turns = [];
  for (const rawLine of source.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = ROLE_LINE.exec(line);
    if (!match) continue;
    const role = normalizeRole(match[1]);
    const utterance = String(match[2] || '').trim();
    if (!role || !utterance) continue;
    turns.push({ role, text: utterance });
  }

  const roles = [...new Set(turns.map((turn) => turn.role))];
  if (turns.length < 2 || roles.length < 2) return null;

  return {
    turns,
    roles,
    fullText: turns.map((turn) => `${turn.role}: ${turn.text}`).join('\n'),
  };
}

export function linesForRole(dialogue, role) {
  if (!dialogue || !role) return [];
  return dialogue.turns.filter((turn) => turn.role === role).map((turn) => turn.text);
}

export function roleScriptText(dialogue, role) {
  const lines = linesForRole(dialogue, role);
  return lines.join('\n');
}

/** Prefer the first role that speaks Japanese and usually starts the exchange (A). */
export function defaultSpeakingRole(dialogue) {
  if (!dialogue?.roles?.length) return null;
  if (dialogue.roles.includes('A')) return 'A';
  return dialogue.roles[0];
}

export function looksLikeJapanesePrompt(text) {
  return HAS_JAPANESE.test(String(text ?? ''));
}
