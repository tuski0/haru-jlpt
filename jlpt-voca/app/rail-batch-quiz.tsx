import { useEffect } from 'react';
import type { AnswerMode } from '../lib/japanese';
import RecallActions from './recall-actions';
import type { DailyCard } from '../lib/spacing';
import type { Grade } from '../lib/progress';
import type { Word } from '../lib/vocabulary';
import { QuizAnswerForm, QuizModePicker, useJapaneseQuizInput } from './japanese-quiz-input';
import KanjiDetails from './kanji-details';
import { Meter, RailIcon } from './rail-design';

export type BatchFeedback = {
  grade: Grade;
  word: Word;
  mode: AnswerMode;
  index: number;
  count: number;
  round: number;
};

export default function RailBatchQuiz({ word, feedback, card, index, count, round, hint, busy, onFocus, onPause, onSubmit, onNext }: {
  word?: Word | false | null;
  feedback?: BatchFeedback;
  card?: DailyCard;
  index: number;
  count: number;
  round: number;
  hint?: string | false | null;
  busy: boolean;
  onFocus: (active: boolean) => void;
  onPause: () => void;
  onSubmit: (input: string, mode: AnswerMode, skip?: boolean) => void;
  onNext: (remembered: boolean) => void;
}) {
  const prompt = feedback?.word ?? word;
  const answer = useJapaneseQuizInput(word, Boolean(word && !feedback), busy);
  const activeIndex = feedback?.index ?? index;
  const steps = feedback?.count ?? count;
  const activeRound = feedback?.round ?? round;

  useEffect(() => {
    onFocus(true);
    window.scrollTo(0, 0);
    return () => onFocus(false);
  }, [onFocus]);

  useEffect(() => {
    if (!word || feedback || !window.matchMedia('(min-width: 681px) and (pointer: fine)').matches) return;
    answer.field.current?.focus({ preventScroll: true });
  }, [answer.field, feedback, word]);

  useEffect(() => {
    if (busy) return;
    const exitOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing && !answer.composing.current) onPause();
    };
    window.addEventListener('keydown', exitOnEscape);
    return () => window.removeEventListener('keydown', exitOnEscape);
  }, [answer.composing, busy, onPause]);

  if (!prompt) return null;

  return <section className={['lesson-screen quiz-screen batch-quiz', answer.classNames].filter(Boolean).join(' ')} style={answer.style} aria-label="30개 묶음 입력 테스트">
    <div className="lesson-top">
      <button className="lesson-close" disabled={busy} aria-label="테스트를 잠시 멈추고 묶음으로 돌아가기" onClick={onPause}><RailIcon name="close" /></button>
      <Meter value={activeIndex + (feedback ? 1 : 0)} total={steps} />
      <strong>{activeIndex + 1} / {steps}</strong>
    </div>
    <div className="lesson-content">
      <div className="quiz-meta">
        <div className="lesson-type is-quiz"><RailIcon name="quiz" /> {activeRound ? '오답 다시 풀기' : '30개 묶음 입력 테스트'}</div>
        {!feedback && <QuizModePicker answer={answer} />}
      </div>
      <div className="lesson-prompt">
        {!feedback && <p className="lesson-instruction">{answer.mode === 'reading' ? '영문으로 읽기를 입력하면 가나로 바뀌어요.' : '뜻에 맞는 일본어 표기를 써 보세요.'}</p>}
        <h1 className="app-kr-word">{prompt.ko}</h1>
        {!feedback && hint && <p className="lesson-hint lesson-clue">힌트 · <strong>{hint}</strong></p>}
        {feedback && <KanjiDetails text={prompt.w} />}
      </div>
    </div>
    <div className={feedback ? `lesson-dock dock-feedback ${feedback.grade.correct ? 'answer-right' : 'answer-wrong'}` : 'lesson-dock'}>
      {feedback ? <>
        <div className="answer-note" role="status">
          <span className="answer-symbol"><RailIcon name={feedback.grade.correct ? 'check' : 'repeat'} /></span>
          <div><b>{feedback.grade.correct ? '정답이에요!' : '정답을 확인해 보세요.'}</b><p><strong lang="ja">{feedback.grade.answer}</strong>
            {feedback.mode === 'reading' && feedback.grade.answer !== prompt.w && <span lang="ja">{prompt.w}</span>}
          </p></div>
        </div>
        <RecallActions busy={busy} card={card} graded={feedback.grade.correct} onRate={remembered => {
          answer.reset();
          onNext(remembered);
        }} />
      </> : <QuizAnswerForm answer={answer} onGrade={onSubmit} onSkip={() => onSubmit('', answer.mode, true)} />}
    </div>
  </section>;
}
