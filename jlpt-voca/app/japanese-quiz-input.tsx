import { useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { editKana, isKanaReading, previewReading, readingOptions, type AnswerMode, type KanaEdit } from '../lib/japanese';
import type { Word } from '../lib/vocabulary';
import KanaPad from './kana-pad';
import { RailIcon } from './rail-design';
import { useStudySettings } from './study-settings';
import { useQuizKeyboard } from './use-quiz-keyboard';
import './kana-pad.css';

export function useJapaneseQuizInput(word: Word | undefined | null | false, active: boolean, busy: boolean) {
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<AnswerMode>('reading');
  const { prefs } = useStudySettings();
  const composing = useRef(false);
  const [isComposing, setIsComposing] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const caret = useRef({ start: 0, end: 0 });
  const readingAvailable = Boolean(word && readingOptions(word).length);
  const spellingAvailable = !word || !word.readingOnly;
  const modeInUse = !spellingAvailable && readingAvailable ? 'reading' : readingAvailable ? mode : 'spelling';
  const draft = modeInUse === 'reading' && prefs.romaji ? previewReading(input) : undefined;
  const ready = !isComposing && Boolean(input.trim()) && (draft?.complete ?? (modeInUse !== 'reading' || isKanaReading(input)));
  const showKana = active && modeInUse === 'reading' && prefs.appKana;
  const keyboardViewport = useQuizKeyboard(active && !showKana, field);
  const style = keyboardViewport ? {
    '--rail-visible-height': `${keyboardViewport.height}px`,
    '--rail-visual-gap': `${keyboardViewport.gap}px`,
  } as CSSProperties : undefined;

  function reset() {
    setInput('');
    composing.current = false;
    setIsComposing(false);
    caret.current = { start: 0, end: 0 };
  }
  function choose(next: AnswerMode) {
    if (modeInUse === next || busy || (next === 'spelling' && !spellingAvailable)) return;
    field.current?.blur();
    setMode(next);
    reset();
  }
  function updateCaret(inputField: HTMLInputElement) {
    caret.current = { start: inputField.selectionStart ?? inputField.value.length, end: inputField.selectionEnd ?? inputField.value.length };
  }
  function tapKana(operation: KanaEdit) {
    const { start, end } = caret.current;
    const next = editKana(input, start, end, operation);
    setInput(next.text);
    caret.current = { start: next.caret, end: next.caret };
    requestAnimationFrame(() => {
      const current = field.current;
      if (current && current.value === next.text) current.setSelectionRange(next.caret, next.caret);
    });
  }

  return {
    input, setInput, mode: modeInUse, readingAvailable, spellingAvailable, busy, choose, showKana, romaji: prefs.romaji, reset, composing, isComposing, setIsComposing,
    ready, draft, field, updateCaret, tapKana, style,
    classNames: [showKana && 'use-kana-pad', keyboardViewport && 'has-os-keyboard'].filter(Boolean).join(' '),
  };
}

type AnswerInput = ReturnType<typeof useJapaneseQuizInput>;
export function QuizModePicker({ answer }: { answer: AnswerInput }) {
  return <div className="quiz-modes" role="group" aria-label="복습 채점 방식">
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
    if (!answer.busy && !answer.composing.current && answer.ready) onGrade(answer.input.trim(), answer.mode);
  }

  const reading = answer.mode === 'reading';
  return <form id="rail-quiz-form" className="lesson-answer" onSubmit={submit} onKeyDown={event => {
    if (event.key === 'Enter' && (answer.composing.current || event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault();
  }}>
    <div className="answer-input-head">
      <label htmlFor="rail-answer">{reading ? '일본어 읽기 답안' : '일본어 답안'}</label>
    </div>
    <input ref={answer.field} id="rail-answer" lang={reading && answer.romaji && !answer.showKana ? 'en' : 'ja'} maxLength={200}
      placeholder={reading ? (answer.romaji ? '영문 또는 가나 입력' : '히라가나 또는 가타카나 입력') : '일본어 표기 입력'}
      inputMode={answer.showKana ? 'none' : 'text'} value={answer.input}
      onCompositionStart={() => { answer.composing.current = true; answer.setIsComposing(true); }}
      onCompositionEnd={event => {
        answer.composing.current = false;
        answer.setIsComposing(false);
        answer.setInput(event.currentTarget.value);
        answer.updateCaret(event.currentTarget);
      }}
      onChange={event => { answer.setInput(event.target.value); answer.updateCaret(event.target); }}
      onSelect={event => answer.updateCaret(event.currentTarget)}
      autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
    {answer.draft && answer.input.trim() && !answer.isComposing && <div className={answer.draft.complete ? 'kana-preview' : 'kana-preview unfinished'}>
      <span>가나 미리보기</span><output htmlFor="rail-answer" lang="ja">{answer.draft.kana}</output>
      {!answer.draft.complete && <small>아직 바뀌지 않은 글자가 있어요.</small>}
    </div>}
    {reading && !answer.romaji && answer.input.trim() && !answer.isComposing && !answer.ready && <p className="native-key-hint">자동 변환이 꺼져 있어요. 가나로 입력해 주세요.</p>}
    {answer.showKana && <KanaPad disabled={answer.busy} onKey={answer.tapKana} />}
    {!reading && <p className="native-key-hint">한자 표기는 기기 일본어 키보드를 써요.</p>}
    <div className="lesson-actions">
      {onSkip && <button className="app-secondary" type="button" disabled={answer.busy || answer.isComposing} onClick={onSkip}>모르겠어요</button>}
      <button className="app-primary" form="rail-quiz-form" type="submit" disabled={answer.busy || !answer.ready}>정답 확인 <RailIcon name="arrow" /></button>
    </div>
  </form>;
}
