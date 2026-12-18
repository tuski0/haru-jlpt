import { useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { editKana, isKanaReading, previewReading, readingOptions, requiresKanjiSpelling, type AnswerMode, type KanaEdit } from '../lib/japanese';
import catalog from '../jlpt-words.json';
import { buildSpellingIndex, lookupSpellings } from '../lib/spelling-candidates';
import type { Word } from '../lib/vocabulary';
import SpellingChoices from './spelling-choices';
import KanaPad from './kana-pad';
import { RailIcon } from './rail-design';
import { useStudySettings } from './study-settings';
import { useQuizKeyboard } from './use-quiz-keyboard';
import './kana-pad.css';

const latin = /[a-z]/i;
const hasLatin = (value: string) => latin.test(value.normalize('NFKC'));
let spellingIndex: ReturnType<typeof buildSpellingIndex> | undefined;

export function useJapaneseQuizInput(word: Word | undefined | null | false, active: boolean, busy: boolean, options: { phoneticOnly?: boolean } = {}) {
  const [input, setInput] = useState('');
  const [selectedReading, setSelectedReading] = useState<string>();
  const [mode, setMode] = useState<AnswerMode>('reading');
  const { prefs } = useStudySettings();
  const composing = useRef(false);
  const [isComposing, setIsComposing] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const caret = useRef({ start: 0, end: 0 });
  const readingAvailable = Boolean(word && readingOptions(word).length);
  const spellingAvailable = !word || !word.readingOnly;
  const modeInUse = !spellingAvailable && readingAvailable ? 'reading' : readingAvailable ? mode : 'spelling';
  const reading = modeInUse === 'reading';
  const strict = Boolean(word && requiresKanjiSpelling(word));
  const phoneticInput = reading && selectedReading !== undefined ? selectedReading : input;
  const submittedInput = (strict ? input : phoneticInput).trim();
  const roman = hasLatin(input);
  const draft = prefs.romaji && (reading || (selectedReading === undefined && roman)) ? previewReading(phoneticInput) : undefined;
  const kana = draft?.complete ? draft.kana : !roman && isKanaReading(input) ? input : '';
  const offer = !options.phoneticOnly && active && !isComposing && selectedReading === undefined && Boolean(kana);
  const spellings = offer ? lookupSpellings(spellingIndex ??= buildSpellingIndex(catalog.words), kana)
    .filter(form => form !== kana && form !== input) : [];
  const ready = !isComposing && Boolean(input.trim()) &&
    (reading ? (strict && /\p{Script=Han}/u.test(input) ? true : (draft?.complete ?? isKanaReading(phoneticInput)))
      : (!prefs.romaji || !roman || selectedReading !== undefined));
  const showKana = active && prefs.appKana;
  const keyboardViewport = useQuizKeyboard(active && !showKana, field);
  const style = keyboardViewport ? {
    '--rail-visible-height': `${keyboardViewport.height}px`,
    '--rail-visual-gap': `${keyboardViewport.gap}px`,
  } as CSSProperties : undefined;

  function reset() {
    setInput('');
    setSelectedReading(undefined);
    composing.current = false;
    setIsComposing(false);
    caret.current = { start: 0, end: 0 };
  }
  function choose(next: AnswerMode) {
    if (modeInUse === next || busy || (next === 'spelling' && !spellingAvailable)) return;
    setMode(next);
    reset();
  }
  function changeInput(value: string) {
    setSelectedReading(undefined);
    setInput(value);
  }
  function selectSpelling(form: string) {
    if (busy || composing.current) return;
    setSelectedReading(input);
    setInput(form);
    caret.current = { start: form.length, end: form.length };
    if (field.current && document.activeElement !== field.current) field.current.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (field.current?.value === form) field.current.setSelectionRange(form.length, form.length);
    });
  }
  function updateCaret(inputField: HTMLInputElement) {
    caret.current = { start: inputField.selectionStart ?? inputField.value.length, end: inputField.selectionEnd ?? inputField.value.length };
  }
  function tapKana(operation: KanaEdit) {
    const { start, end } = caret.current;
    const next = editKana(input, start, end, operation);
    changeInput(next.text);
    caret.current = { start: next.caret, end: next.caret };
    requestAnimationFrame(() => {
      const current = field.current;
      if (current && current.value === next.text) current.setSelectionRange(next.caret, next.caret);
    });
  }

  return {
    input, submittedInput, changeInput, selectSpelling, spellings, plainKana: offer && roman && !reading ? kana : '', mode: modeInUse, readingAvailable, spellingAvailable, busy, choose, showKana, romaji: prefs.romaji, reset, composing, isComposing, setIsComposing,
    ready, draft, strict, field, updateCaret, tapKana, style,
    classNames: [showKana && 'use-kana-pad', keyboardViewport && 'has-os-keyboard'].filter(Boolean).join(' '),
  };
}

type AnswerInput = ReturnType<typeof useJapaneseQuizInput>;
export function QuizModePicker({ answer }: { answer: AnswerInput }) {
  return <div className="quiz-modes" role="group" aria-label="복습 채점 방식"
    onPointerDown={event => { if (document.activeElement === answer.field.current) event.preventDefault(); }}>
    <button type="button" disabled={answer.busy || !answer.readingAvailable} aria-pressed={answer.mode === 'reading'} onClick={() => answer.choose('reading')}>읽기</button>
    <button type="button" disabled={answer.busy || !answer.spellingAvailable} title={answer.spellingAvailable ? undefined : "이 단어는 읽기만 연습해요."} aria-label="표기 · 한자 포함" aria-pressed={answer.mode === 'spelling'} onClick={() => answer.choose('spelling')}>표기</button>
  </div>;
}
export function QuizAnswerForm({ answer, onGrade, onSkip }: {
  answer: AnswerInput;
  onGrade: (input: string, mode: AnswerMode) => void;
  onSkip?: () => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!answer.busy && !answer.composing.current && answer.ready) onGrade(answer.submittedInput, answer.mode);
  }

  const reading = answer.mode === 'reading';
  return <form id="rail-quiz-form" className="lesson-answer" onSubmit={submit} onKeyDown={event => {
    if (event.key === 'Enter' && (answer.composing.current || event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault();
  }}>
    <div className="answer-input-head">
      <label htmlFor="rail-answer">{reading && !answer.strict ? '일본어 읽기 답안' : '일본어 답안'}</label>
    </div>
    <input ref={answer.field} id="rail-answer" lang={answer.romaji && !answer.showKana ? 'en' : 'ja'} maxLength={200}
      placeholder={reading ? (answer.romaji ? '영문 또는 가나 입력' : '히라가나 또는 가타카나 입력') : (answer.romaji ? '발음을 영문으로 입력하거나 일본어 표기 입력' : '일본어 표기 입력')}
      inputMode={answer.showKana ? 'none' : 'text'} value={answer.input}
      onCompositionStart={() => { answer.composing.current = true; answer.setIsComposing(true); }}
      onCompositionEnd={event => {
        answer.composing.current = false;
        answer.setIsComposing(false);
        answer.changeInput(event.currentTarget.value);
        answer.updateCaret(event.currentTarget);
      }}
      onChange={event => { answer.changeInput(event.target.value); answer.updateCaret(event.target); }}
      onSelect={event => answer.updateCaret(event.currentTarget)}
      autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
    <div className={answer.showKana ? 'answer-conversion fixed-conversion' : 'answer-conversion'}>
      <div className="answer-preview-slot">
        {answer.draft && answer.input.trim() && !answer.isComposing &&
          (!answer.showKana || hasLatin(answer.input) || answer.input !== answer.draft.kana) && <div className={answer.draft.complete ? 'kana-preview' : 'kana-preview unfinished'}>
          <span>가나 미리보기</span><output htmlFor="rail-answer" lang="ja">{answer.draft.kana}</output>
          {!answer.draft.complete && <small>아직 바뀌지 않은 글자가 있어요.</small>}
        </div>}
        {reading && !answer.romaji && answer.input.trim() && !answer.isComposing && !answer.ready && <p className="native-key-hint">자동 변환이 꺼져 있어요. 가나로 입력해 주세요.</p>}
      </div>
      <div className="answer-candidate-slot">
        <SpellingChoices forms={answer.spellings} plainKana={answer.plainKana} select={answer.selectSpelling} disabled={answer.busy} />
      </div>
    </div>
    {answer.showKana && <KanaPad disabled={answer.busy} onKey={answer.tapKana} />}
    {!reading && !answer.input.trim() && <p className="native-key-hint">{answer.romaji
      ? '발음을 치고 후보를 고르거나 일본어 표기를 직접 입력해요.'
      : '한자 표기는 기기 일본어 키보드를 써요.'}</p>}
    <div className="lesson-actions">
      {onSkip && <button className="app-secondary" type="button" disabled={answer.busy || answer.isComposing} onClick={onSkip}>모르겠어요</button>}
      <button className="app-primary" form="rail-quiz-form" type="submit" disabled={answer.busy || !answer.ready}>정답 확인 <RailIcon name="arrow" /></button>
    </div>
  </form>;
}
