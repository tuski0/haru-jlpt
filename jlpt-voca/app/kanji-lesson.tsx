import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Word } from '../lib/vocabulary';
import type { Mark } from '../lib/joyo';
import { finishKanjiGlyph, type KanjiLesson } from '../lib/joyo-lesson';
import { gradeKanjiReading, recallMark, type ReadingCard } from '../lib/joyo-recall';
import { QuizAnswerForm, useJapaneseQuizInput } from './japanese-quiz-input';
import { Meter, RailIcon } from './rail-design';
import styles from './kanji-lesson.module.css';

export function KanjiLessonScreen({ run, cards, label, studyCard, notices, update, saveMark, close }: {
  run: KanjiLesson; cards: readonly ReadingCard[]; label: string; studyCard: (examples?: ReactNode) => ReactNode; notices: ReactNode;
  update: (run: KanjiLesson) => boolean; saveMark: (glyph: string, mark: Mark) => Promise<boolean>; close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const outcome = useRef<HTMLDivElement>(null);
  const glyph = run.glyphs[run.index];
  const card = cards[run.question];
  const feedback = run.phase === 'feedback' && run.feedback?.word === card?.word ? run.feedback : undefined;
  const changed = !card || (run.phase === 'feedback' && !feedback);
  const showCard = run.phase === 'card' || (run.phase !== 'result' && changed);
  const question = !showCard && run.phase === 'question';
  const finished = run.phase === 'result';
  const answerWord: Word | undefined = card && { id: card.word, w: card.word, r: card.readings[0], readings: card.readings, ko: card.meaning, order: {}, levels: [], readingOnly: true };
  const answer = useJapaneseQuizInput(answerWord, question, busy, { phoneticOnly: true });

  useEffect(() => {
    if (feedback) outcome.current?.focus({ preventScroll: true });
    else if (question && window.matchMedia('(pointer: fine)').matches && !answer.showKana) answer.field.current?.focus({ preventScroll: true });
    else heading.current?.focus({ preventScroll: true });
  }, [glyph, run.phase, run.question, feedback, question, answer.field, answer.showKana]);

  useEffect(() => {
    if (busy) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing) close();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [busy, close]);

  function fromFeedback() {
    if (!feedback || saving.current) return;
    if (run.question + 1 < cards.length) {
      if (update({ ...run, phase: 'question', question: run.question + 1, feedback: undefined })) answer.reset();
    } else if (update(finishKanjiGlyph(run, run.missed))) answer.reset();
  }

  // Correct answers advance without requiring another click. Errors stay open
  // so the learner can inspect the reading and meaning at their own pace.
  useEffect(() => {
    if (!feedback?.correct) return;
    const timer = window.setTimeout(fromFeedback, 1400);
    return () => window.clearTimeout(timer);
    // Do not restart the feedback pause for unrelated save-status rerenders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedback, run.index, run.question]);

  async function submit(input?: string) {
    if (!card || !question || saving.current) return;
    saving.current = true;
    setBusy(true);
    const correct = input !== undefined && gradeKanjiReading(card, input, answer.romaji);
    const mark = recallMark(correct ? 'known' : 'miss', run.missed, run.question + 1 === cards.length);
    const saved = !mark || await saveMark(glyph, mark);
    if (saved) update({ ...run, phase: 'feedback', missed: !correct || run.missed,
      feedback: { word: card.word, correct, input: input ?? '' } });
    saving.current = false;
    setBusy(false);
  }

  async function rateCard(mark: Mark) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    if (await saveMark(glyph, mark)) update(finishKanjiGlyph(run, mark === 'review'));
    saving.current = false;
    setBusy(false);
  }

  return <section className={['lesson-screen', styles.screen, question && 'quiz-screen', question && answer.classNames].filter(Boolean).join(' ')}
    aria-label="한자 연속 학습" data-phase={finished ? 'result' : showCard ? 'card' : run.phase} data-glyph={glyph} style={question ? answer.style : undefined}>
    <header className="lesson-top">
      <button className="lesson-close" type="button" aria-label="한자 학습 잠시 멈추기" disabled={busy} onClick={close}><RailIcon name="close" /></button>
      <Meter value={finished ? run.glyphs.length : run.index} total={run.glyphs.length} />
      <strong>한자 {run.index + 1} / {run.glyphs.length}</strong>
    </header>
    {notices}
    {finished ? <>
      <div className={`lesson-content ${styles.result}`}>
        <span className="lesson-type"><RailIcon name="check" /> {label}</span>
        <h1 ref={heading} tabIndex={-1}>한자 학습 완료</h1>
        <p>{run.glyphs.length - run.startIndex - run.reviewCount}자 확인 · {run.reviewCount}자 다시 보기</p>
        {!!run.remaining && <p>이번 묶음 밖에 다시 볼 한자 {run.remaining}자가 남아 있어요.</p>}
      </div>
      <div className="lesson-dock"><div className="lesson-actions"><button className="app-primary" type="button" onClick={close}>한자 화면으로 돌아가기 <RailIcon name="arrow" /></button></div></div>
    </> : showCard ? <>
      <div className={`lesson-content ${styles.card}`}>
        <h1 ref={heading} className={styles.stageTitle} tabIndex={-1}>{label} <span>· 한자 카드</span></h1>
        {studyCard(cards.length ? <section className={styles.examples} aria-label="읽기 테스트 단어">
          <h2>읽기 테스트에 나오는 단어</h2>
          <ol>{cards.map(example => <li key={example.word}>
            <strong className={styles.exampleWord} lang="ja">{example.word}</strong>
            <span className={styles.exampleReading} lang="ja">{example.readings.join(' · ')}</span>
            <span className={styles.exampleMeaning}>{example.meaning}</span>
          </li>)}</ol>
        </section> : undefined)}
      </div>
      <div className="lesson-dock">
        {!cards.length && <p className={styles.noExample}>이 글자에 연결된 단어가 없어 카드로만 학습해요.</p>}
        <div className="lesson-actions">{cards.length ? <button className="app-primary" type="button" onClick={() => { if (update({ ...run, phase: 'question', question: cards[run.question] ? run.question : 0, feedback: undefined })) answer.reset(); }}>
          읽기 테스트 · {cards.length}문제 <RailIcon name="arrow" />
        </button> : <>
          <button className="app-secondary" type="button" disabled={busy} onClick={() => { void rateCard('review'); }}>다시 볼래요</button>
          <button className="app-primary" type="button" disabled={busy} onClick={() => { void rateCard('seen'); }}>
            {run.index + 1 === run.glyphs.length ? '확인했어요 · 결과 보기' : '확인했어요 · 다음 한자'} <RailIcon name="arrow" />
          </button>
        </>}</div>
      </div>
    </> : <>
      <div className={`lesson-content ${styles.prompt}`}>
        <div className="quiz-meta"><span className="lesson-type is-quiz"><RailIcon name="quiz" /> 단어 읽기</span><span className="queued-count">단어 {run.question + 1} / {cards.length}</span></div>
        <p className="lesson-instruction">이 단어의 읽기를 가나로 입력하세요.</p>
        <h1 ref={heading} className="joyo-recall-word" lang="ja" tabIndex={-1}>{[...card!.word].map((char, i) => char === glyph ? <strong key={i}>{char}</strong> : <span key={i}>{char}</span>)}</h1>
      </div>
      {feedback ? <div className={`lesson-dock dock-feedback ${feedback.correct ? 'answer-right' : 'answer-wrong'}`}>
        <div className={styles.feedback} ref={outcome} tabIndex={-1} role="status" onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); fromFeedback(); }
        }}>
          <h2>{feedback.correct ? '정답이에요!' : '읽기를 확인해 보세요.'}</h2>
          <p><span>정답</span> <strong lang="ja">{card!.readings.join(' · ')}</strong> · {card!.meaning}</p>
          {!feedback.correct && feedback.input && <p><span>내 답</span> <b>{feedback.input}</b></p>}
        </div>
        <div className="lesson-actions"><button className="app-primary" type="button" onClick={fromFeedback}>
          {run.question + 1 < cards.length ? '다음 단어' : run.index + 1 < run.glyphs.length ? '다음 한자' : '결과 보기'} <RailIcon name="arrow" />
        </button></div>
      </div> : <div className="lesson-dock"><QuizAnswerForm answer={answer} onGrade={value => { void submit(value); }} onSkip={() => { void submit(); }} /></div>}
    </>}
  </section>;
}
