import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { advanceDailyNew, beginDaily, dailyPlan, gradeDaily, localDay, type DailyAnswer, type DailyProgress } from '../lib/daily';
import { questionHint, type Word } from '../lib/vocabulary';
import type { Grade } from '../lib/progress';
import { Meter, RailIcon } from './rail-design';
import { editKana, expectedAnswer, previewReading, readingOptions, type AnswerMode, type KanaEdit } from '../lib/japanese';
import KanaPad from './kana-pad';
import KanjiDetails from './kanji-details';
import { useQuizKeyboard } from './use-quiz-keyboard';
import './kana-pad.css';

type DailyProps = {
  level: string;
  words: Word[];
  progress: DailyProgress;
  busy: boolean;
  canReview: (id: string) => boolean;
  mutate: (getNext: () => Promise<DailyProgress> | DailyProgress) => Promise<boolean>;
  checkAnswer: (word: Word, input: string, mode?: AnswerMode) => Promise<Grade>;
  onFocus: (open: boolean) => void;
};

const dateLabel = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' });

function RouteStamp({ complete = false }: { complete?: boolean }) {
  return <span className={complete ? 'route-stamp arrived' : 'route-stamp'} aria-hidden="true">
    <svg viewBox="0 0 122 102" fill="none">
      <path d="M15 83h89M32 94h51" stroke="#ddcffb" strokeWidth="3" strokeLinecap="round"/>
      <path d="m41 78-6 10m45-10 7 10M34 78h54" stroke="#242735" strokeWidth="3.5" strokeLinecap="round"/>
      <path d="M28 35Q28 26 38 24L61 20l23 4q10 2 10 11v30q0 13-13 13H41q-13 0-13-13Z" fill="#e0f48d" stroke="#252736" strokeWidth="3.5" strokeLinejoin="round"/>
      <path d="M39 31h44q4 0 4 5v17H35V36q0-5 4-5Z" fill="#282a46"/>
      <path d="M45 42q4-6 8 0m16 0q4-6 8 0" stroke="#ddd5ff" strokeWidth="3" strokeLinecap="round"/>
      <path d="M52 61h18" stroke="#454253" strokeWidth="2.5" strokeLinecap="round"/>
      <circle cx="40" cy="64" r="4" fill="#ef816a"/><circle cx="82" cy="64" r="4" fill="#ef816a"/>
      <path d="M95 20h17m-8.5-8.5v17M14 40h13m-6.5-6.5v13" stroke="#6857b2" strokeWidth="2.4" strokeLinecap="round"/>
      {complete && <path d="m101 54 5 5 9-11M10 63l6 3m77-55 3-7" stroke="#fe927c" strokeWidth="4" strokeLinecap="round"/>}
    </svg>
  </span>;
}

export default function RailDaily({ level, words, progress, busy, canReview, mutate, checkAnswer, onFocus }: DailyProps) {
  const [open, setOpen] = useState(false);
  const [showMisses, setShowMisses] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<AnswerMode>('reading');
  const composing = useRef(false);
  const [isComposing, setIsComposing] = useState(false);
  const [kanaOpen, setKanaOpen] = useState(false);
  const answerField = useRef<HTMLInputElement>(null);
  const caret = useRef({ start: 0, end: 0 });
  const [feedback, setFeedback] = useState<DailyAnswer>();
  const day = localDay();
  const active = progress.daily?.session;
  const plan = dailyPlan(progress, words, day, canReview);
  const wordsById = useMemo(() => new Map(words.map(word => [word.id, word])), [words]);
  const total = plan.newIds.length + plan.reviewIds.length;
  const done = plan.newIndex + plan.reviewIndex;
  const newWord = active && wordsById.get(active.newIds[active.newIndex]);
  const quiz = active && !newWord && wordsById.get(feedback?.id ?? active.reviewIds[active.reviewIndex]);
  const readingAvailable = Boolean(quiz && readingOptions(quiz).length);
  const quizMode = readingAvailable ? mode : 'spelling';
  const draft = quizMode === 'reading' ? previewReading(input) : undefined;
  const readyToCheck = !isComposing && Boolean(input.trim()) && (draft?.complete ?? true);
  const showKana = Boolean(open && quiz && !feedback && quizMode === 'reading' && kanaOpen);
  const keyboardViewport = useQuizKeyboard(Boolean(open && quiz && !feedback && !showKana), answerField);
  const keyboardStyle = keyboardViewport ? {
    '--rail-visible-height': `${keyboardViewport.height}px`,
    '--rail-visual-gap': `${keyboardViewport.gap}px`,
  } as CSSProperties : undefined;
  const revisit = Boolean(plan.finished && total);
  const oldSession = plan.day < day && !plan.finished;
  const openSession = !!active && !active.finished;
  const nextKind = plan.newIndex < plan.newIds.length ? '새 단어 카드' : '복습 퀴즈';
  const lessonTitle = !total ? '오늘은 여기까지' : revisit ? '오늘 학습 완료!' : openSession ? '풀던 단어부터' : plan.newIds.length > 0 ? '새 단어 익히기' : '복습할 단어 확인';

  useEffect(() => {
    if (!open || busy) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      setOpen(false);
      setShowMisses(false);
      onFocus(false);
      window.scrollTo(0, 0);
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [busy, open, onFocus]);

  function leave() {
    setOpen(false);
    setShowMisses(false);
    onFocus(false);
    window.scrollTo(0, 0);
  }

  async function board() {
    if (busy || !total) return;
    if (plan === active || await mutate(() => beginDaily(progress, words, day, canReview))) {
      setFeedback(undefined);
      setInput('');
      composing.current = false;
      setIsComposing(false);
      caret.current = { start: 0, end: 0 };
      setRevealed(false);
      setOpen(true);
      onFocus(true);
      window.scrollTo(0, 0);
    }
  }

  async function advance(mark: boolean) {
    if (!newWord || busy) return;
    if (await mutate(() => advanceDailyNew(progress, localDay(), mark))) setRevealed(false);
  }

  function chooseAnswerMode(next: AnswerMode) {
    if (mode === next || busy) return;
    answerField.current?.blur();
    setMode(next);
    setKanaOpen(false);
    composing.current = false;
    setIsComposing(false);
    setInput('');
    caret.current = { start: 0, end: 0 };
  }

  function toggleKana() {
    if (busy) return;
    answerField.current?.blur();
    setKanaOpen(!kanaOpen);
  }

  function updateCaret(field: HTMLInputElement) {
    caret.current = { start: field.selectionStart ?? field.value.length, end: field.selectionEnd ?? field.value.length };
  }

  function tapKana(operation: KanaEdit) {
    const { start, end } = caret.current;
    const next = editKana(input, start, end, operation);
    setInput(next.text);
    caret.current = { start: next.caret, end: next.caret };
    requestAnimationFrame(() => {
      const field = answerField.current;
      if (field && field.value === next.text) field.setSelectionRange(next.caret, next.caret);
    });
  }

  async function grade(skip = false) {
    if (!quiz || composing.current || (!skip && !readyToCheck) || feedback || busy) return;
    const submitted = skip ? '' : input.trim();
    let answer: DailyAnswer | undefined;
    if (await mutate(async () => {
      const result = skip ? { correct: false, answer: expectedAnswer(quiz, quizMode) } : await checkAnswer(quiz, submitted, quizMode);
      const next = gradeDaily(progress, submitted, result, localDay(), quizMode);
      if (next === progress) throw new Error('복습 날짜 또는 진행 상태가 달라졌어요. 다시 불러와 주세요.');
      answer = { ...result, input: submitted, id: quiz.id, mode: quizMode };
      return next;
    })) {
      setFeedback(answer);
      setInput('');
      caret.current = { start: 0, end: 0 };
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void grade();
  }

  if (!open || !active) {
    return <section className="learn-screen">
      <div className="view-intro learn-intro">
        <p className="view-kicker">{dateLabel.format(new Date())}</p>
        <h1>오늘의 학습</h1>
        <p>급수에 맞는 단어부터 차근차근.</p>
      </div>
      <section className="mission-card" aria-labelledby="mission-title">
        <div className="mission-top">
          <div>
            <span className={revisit ? 'mission-status is-complete' : 'mission-status'}>{revisit ? <RailIcon name="check" /> : <span className="status-dot" />}{revisit ? '완료' : openSession ? '진행 중' : `${level} · 일일 학습`}</span>
            <h2 id="mission-title">{lessonTitle}</h2>
            <p>{oldSession ? '지난 학습에서 멈춘 곳부터 이어져요.' : !total ? '복습할 때가 되면 여기에 표시돼요.' : revisit ? '새 단어와 복습 결과를 확인해 보세요.' : openSession ? `다음 순서: ${nextKind}` : '읽기와 뜻을 익히고, 때가 된 단어를 복습해요.'}</p>
          </div>
          <RouteStamp complete={revisit} />
        </div>
        {total > 0 && <>
          <div className="mission-progress">
            <div className="mission-breakdown">
              <span>새 단어 <b>{plan.newIds.length ? `${plan.newIndex}/${plan.newIds.length}` : '없음'}</b></span>
              <span>복습 <b>{plan.reviewIds.length ? `${plan.reviewIndex}/${plan.reviewIds.length}` : '없음'}</b></span>
            </div>
            <Meter value={done} total={total} />
          </div>
          <button className="app-primary mission-action" onClick={board} disabled={busy}>
            {revisit ? '학습 결과 보기' : openSession ? '이어서 학습' : '학습 시작'}<RailIcon name="arrow" />
          </button>
        </>}
      </section>
      <p className="learn-note"><RailIcon name="repeat" /> 새 단어는 다음 날부터 복습해요.</p>
    </section>;
  }

  const score = active.answers.filter(a => a.correct).length;
  const misses = active.answers.filter(a => !a.correct);
  const showResult = active.finished && !feedback;
  const index = active.newIndex + active.reviewIndex;
  const count = active.newIds.length + active.reviewIds.length;
  const hint = quiz && !feedback && questionHint(quiz, words).hint;
  const due = feedback && progress.daily?.cards[feedback.id]?.due;
  const daysUntilReview = due ? Math.round((Date.parse(due) - Date.parse(day)) / 86_400_000) : 0;
  const wordClass = newWord && Array.from(newWord.w).length > 6 ? 'app-jp-word long-word' : 'app-jp-word';

  if (showResult) return <section className="lesson-screen lesson-complete">
    <div className="lesson-top complete-top"><span>학습 결과</span><span>{level}</span></div>
    <div className="complete-content">
      <RouteStamp complete />
      <p className="view-kicker">오늘의 학습 완료</p>
      <h1>한 역 더 도착!</h1>
      <p>오늘 익힌 단어가 다음 복습으로 이어져요.</p>
      <dl className="complete-score">
        <div><dt>새 단어</dt><dd>{active.newIds.length}개</dd></div>
        <div><dt>복습 정답</dt><dd>{active.reviewIds.length ? `${score} / ${active.reviewIds.length}` : '복습 없음'}</dd></div>
        <div><dt>복습 오답</dt><dd>{misses.length}개</dd></div>
      </dl>
      {misses.length > 0 && <div className="lesson-misses">
        <button className="app-text-btn" onClick={() => setShowMisses(!showMisses)} aria-expanded={showMisses}>{showMisses ? '오답 접기' : '오답 보기'}</button>
        {showMisses && <ul>{misses.map(a => <li key={a.id}><b lang="ja">{a.answer}</b><span>{wordsById.get(a.id)?.ko}</span></li>)}</ul>}
      </div>}
    </div>
    <div className="lesson-dock"><div className="lesson-actions"><button className="app-primary" onClick={leave}>학습으로 돌아가기 <RailIcon name="arrow" /></button></div></div>
  </section>;

  return <section className={[
    'lesson-screen', quiz && 'quiz-screen', showKana && 'use-kana-pad', keyboardViewport && 'has-os-keyboard',
  ].filter(Boolean).join(' ')} style={keyboardStyle} aria-label="일일 학습">
    <div className="lesson-top">
      <button className="lesson-close" disabled={busy} aria-label="학습을 잠시 멈추고 홈으로 돌아가기" onClick={leave}><RailIcon name="close" /></button>
      <Meter value={index} total={count} />
      <strong>{Math.min(count, index + (feedback ? 0 : 1))} / {count}</strong>
    </div>
    <div className="lesson-content">
      <div className="quiz-meta">
        <div className={quiz ? 'lesson-type is-quiz' : 'lesson-type'}><RailIcon name={quiz ? 'quiz' : 'card'} /> {quiz ? '복습 퀴즈' : '새 단어 카드'}</div>
        {quiz && !feedback && <div className="quiz-modes" role="group" aria-label="복습 채점 방식">
          <button type="button" disabled={busy || !readingAvailable} aria-pressed={quizMode === 'reading'} onClick={() => chooseAnswerMode('reading')}>읽기</button>
          <button type="button" disabled={busy} aria-label="표기 · 한자 포함" aria-pressed={quizMode === 'spelling'} onClick={() => chooseAnswerMode('spelling')}>표기</button>
        </div>}
      </div>
      {newWord ? <div className="lesson-prompt">
        <h1 lang="ja" className={wordClass}>{newWord.w}</h1>
        {revealed ? <div className="lesson-reading-result" aria-live="polite">
          {newWord.r !== newWord.w && <p className="lesson-kana" lang="ja">{newWord.r}</p>}
          <p className="lesson-meaning">{newWord.ko}</p>
          {newWord.note && <p className="lesson-hint">{newWord.note}</p>}
          <KanjiDetails text={newWord.w} />
        </div> : <p className="lesson-hint">읽기와 뜻을 먼저 떠올려 보세요.</p>}
      </div> : quiz ? <div className="lesson-prompt">
        <p className="lesson-instruction">{quizMode === 'reading' ? '영문으로 읽기를 입력하면 가나로 바뀌어요.' : '뜻에 맞는 일본어 표기를 써 보세요.'}</p>
        <h1 className="app-kr-word">{quiz.ko}</h1>
        {hint && <p className="lesson-hint lesson-clue">힌트 · <strong>{hint}</strong></p>}
        {feedback && <KanjiDetails text={quiz.w} />}
      </div> : <p role="alert">이 학습에서 단어를 찾지 못했어요.</p>}
    </div>
    <div className={feedback ? `lesson-dock dock-feedback ${feedback.correct ? 'answer-right' : 'answer-wrong'}` : 'lesson-dock'}>
      {newWord ? <div className="lesson-actions">
        {!revealed ? <button className="app-primary" onClick={() => setRevealed(true)}>읽기·뜻 보기 <RailIcon name="arrow" /></button> : <>
          <button className="app-secondary" disabled={busy} onClick={() => advance(true)}>다시 볼래요</button>
          <button className="app-primary" disabled={busy} onClick={() => advance(false)}>{active.newIndex + 1 === active.newIds.length
            ? (active.reviewIds.length ? '복습 시작' : '학습 마치기') : '다음 단어'} <RailIcon name="arrow" /></button>
        </>}
      </div> : quiz ? feedback ? <>
        <div className="answer-note" role="status">
          <span className="answer-symbol"><RailIcon name={feedback.correct ? 'check' : 'repeat'} /></span>
          <div><b>{feedback.correct ? '정답이에요!' : '다음 복습 때 다시 볼게요.'}</b><p><strong lang="ja">{feedback.answer}</strong>{(feedback.mode === 'reading' ? quiz.w !== feedback.answer : quiz.r !== feedback.answer) && <span lang="ja">{feedback.mode === 'reading' ? quiz.w : quiz.r}</span>}</p></div>
          {daysUntilReview > 0 && <span className="next-review">{daysUntilReview === 1 ? '내일 다시 복습' : `${daysUntilReview}일 뒤 복습`}</span>}
        </div>
        <div className="lesson-actions"><button className="app-primary" onClick={() => setFeedback(undefined)}>{active.finished ? '학습 결과 보기' : '다음 문제'} <RailIcon name="arrow" /></button></div>
      </> : <form id="rail-quiz-form" className="lesson-answer" onSubmit={submit} onKeyDown={event => {
        if (event.key === 'Enter' && (composing.current || event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault();
      }}>
        <div className="answer-input-head">
          <label htmlFor="rail-answer">{quizMode === 'reading' ? '일본어 읽기 답안' : '일본어 답안'}</label>
          {quizMode === 'reading' && <button type="button" disabled={busy} aria-expanded={showKana} onClick={toggleKana}>{showKana ? '기기 키보드 쓰기' : '앱 키보드 열기'}</button>}
        </div>
        <input ref={answerField} id="rail-answer" lang={quizMode === 'reading' && !showKana ? 'en' : 'ja'} maxLength={200}
          placeholder={quizMode === 'reading' ? '영문 또는 가나 입력' : '일본어 표기 입력'}
          inputMode={showKana ? 'none' : 'text'} readOnly={showKana} value={input}
          onCompositionStart={() => { composing.current = true; setIsComposing(true); }}
          onCompositionEnd={event => {
            composing.current = false;
            setIsComposing(false);
            setInput(event.currentTarget.value);
            updateCaret(event.currentTarget);
          }}
          onChange={event => { setInput(event.target.value); updateCaret(event.target); }}
          onSelect={event => updateCaret(event.currentTarget)}
          autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        {draft && input.trim() && !isComposing && <div className={draft.complete ? 'kana-preview' : 'kana-preview unfinished'}>
          <span>가나 미리보기</span><output htmlFor="rail-answer" lang="ja">{draft.kana}</output>
          {!draft.complete && <small>아직 바뀌지 않은 글자가 있어요.</small>}
        </div>}
        {showKana && <KanaPad disabled={busy} onKey={tapKana} />}
        {quizMode === 'spelling' && <p className="native-key-hint">한자 표기는 기기 일본어 키보드를 써요.</p>}
        <div className="lesson-actions">
          <button className="app-secondary" type="button" disabled={busy || isComposing} onClick={() => grade(true)}>모르겠어요</button>
          <button className="app-primary" form="rail-quiz-form" type="submit" disabled={busy || !readyToCheck}>정답 확인 <RailIcon name="arrow" /></button>
        </div>
      </form> : <div className="lesson-actions"><button className="app-primary" onClick={leave}>학습으로 돌아가기</button></div>}
    </div>
  </section>;
}
