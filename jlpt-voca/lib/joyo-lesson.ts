export type KanjiMode = 'study' | 'review' | 'single';
export type KanjiPhase = 'card' | 'question' | 'feedback' | 'result';
export type KanjiLesson = {
  mode: KanjiMode;
  stage: number;
  page: number;
  size: number;
  glyphs: string[];
  index: number;
  startIndex: number;
  phase: KanjiPhase;
  question: number;
  missed: boolean;
  reviewCount: number;
  feedback?: { word: string; correct: boolean; input: string };
  remaining?: number;
};

export function startKanjiLesson(options: Pick<KanjiLesson, 'mode' | 'stage' | 'page' | 'size' | 'glyphs' | 'remaining'>, index = 0, phase: 'card' | 'question' = 'card'): KanjiLesson {
  return { ...options, index, startIndex: index, phase, question: 0, missed: false, reviewCount: 0 };
}

export function readKanjiLesson(text: string | null, mode: KanjiMode, allowed: ReadonlySet<string>): KanjiLesson | undefined {
  if (!text) return;
  try {
    const row = JSON.parse(text) as KanjiLesson | null;
    const inRange = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;
    if (!row || row.mode !== mode || !inRange(row.stage, 0, 6) || !inRange(row.page, 0, 2136)
      || ![1, 10, 20, 30, 50].includes(row.size) || !Array.isArray(row.glyphs) || !inRange(row.glyphs.length, 1, row.size)
      || row.glyphs.some(glyph => !allowed.has(glyph)) || new Set(row.glyphs).size !== row.glyphs.length
      || !inRange(row.index, 0, row.glyphs.length - 1) || !inRange(row.startIndex, 0, row.index) || !['card', 'question', 'feedback', 'result'].includes(row.phase)
      || !inRange(row.question, 0, 1) || typeof row.missed !== 'boolean' || !inRange(row.reviewCount, 0, row.index - row.startIndex + 1)
      || (row.remaining !== undefined && !inRange(row.remaining, 0, 2136))) return;
    if (row.phase === 'feedback' && (!row.feedback || typeof row.feedback.correct !== 'boolean'
      || typeof row.feedback.word !== 'string' || typeof row.feedback.input !== 'string' || row.feedback.input.length > 200)) return;
    return row;
  } catch { /* A damaged local draft must never block the regular catalog. */ }
}

export function finishKanjiGlyph(run: KanjiLesson, missed: boolean): KanjiLesson {
  const reviewCount = run.reviewCount + Number(missed);
  if (run.index === run.glyphs.length - 1) return { ...run, phase: 'result', reviewCount, feedback: undefined };
  return { ...run, index: run.index + 1, phase: 'card', question: 0, missed: false, reviewCount, feedback: undefined };
}
