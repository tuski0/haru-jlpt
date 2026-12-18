import { useEffect } from 'react';
import { requiresKanjiSpelling, type AnswerMode } from '../lib/japanese';
import type { Grade } from '../lib/progress';
import type { Word } from '../lib/vocabulary';
import { QuizAnswerForm, QuizModePicker, useJapaneseQuizInput } from './japanese-quiz-input';
import KanjiDetails from './kanji-details';
import { Meter, RailIcon } from './rail-design';

export type BatchFeedback = {
  guided: boolean;
  title: string;
  grade: Grade;
  word: Word;
  mode: AnswerMode;
  index: number;
  count: number;
  round: number;
};

export default function RailBatchQuiz({ guided, title, word, feedback, index, count, round, hint, busy, onFocus, onPause, onSubmit, onNext }: {
  title: string;
  guided: boolean;
  word?: Word | false | null;
  feedback?: BatchFeedback;
  index: number;
  count: number;
  round: number;
  hint?: string | false | null;
  busy: boolean;
  onFocus: (active: boolean) => void;
  onPause: () => void;
  onSubmit: (input: string, mode: AnswerMode, skip?: boolean) => void;
  onNext: () => void;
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
  const feedbackAlt = requiresKanjiSpelling(prompt) || feedback?.mode !== 'reading' ? prompt.r : prompt.w;

  return <section className={['lesson-screen quiz-screen batch-quiz', answer.classNames].filter(Boolean).join(' ')} style={answer.style} aria-label={title}>
    <div className="lesson-top">
      <button className="lesson-close" disabled={busy} aria-label="테스트를 잠시 멈추고 메뉴로 돌아가기" onClick={onPause}><RailIcon name="close" /></button>
      <Meter value={activeIndex + (feedback ? 1 : 0)} total={steps} />
      <strong>{activeIndex + 1} / {steps}</strong>
    </div>
    <div className="lesson-content">
      <div className="quiz-meta">
        <div className="lesson-type is-quiz"><RailIcon name="quiz" /> {activeRound ? '오답 다시 풀기' : guided ? '가리고 쓰기' : title}</div>
        {!feedback && <QuizModePicker answer={answer} />}
      </div>
      <div className="lesson-prompt">
        {!feedback && <p className="lesson-instruction">{answer.strict ? '한자가 들어가는 단어는 한자 표기로 답하세요.' : answer.mode === 'reading' ? (answer.romaji ? '영문으로 읽기를 입력하면 가나로 바뀌어요.' : '히라가나나 가타카나로 읽기를 입력하세요.') : (answer.romaji ? '발음을 입력하고 뜻에 맞는 표기를 고르세요.' : '뜻에 맞는 일본어 표기를 써 보세요.')}</p>}
        <h1 className="app-kr-word">{prompt.ko}</h1>
        {!feedback && hint && <p className="lesson-hint lesson-clue">힌트 · <strong>{hint}</strong></p>}
        {feedback && (!guided || !!activeRound) && <KanjiDetails key={prompt.id} text={prompt.w} />}
      </div>
    </div>
    <div className={feedback ? `lesson-dock dock-feedback ${feedback.grade.correct ? 'answer-right' : 'answer-wrong'}` : 'lesson-dock'}>
      {feedback ? <>
        <div className="answer-note" role="status">
          <span className="answer-symbol"><RailIcon name={feedback.grade.correct ? 'check' : 'repeat'} /></span>
          <div><b>{feedback.grade.correct ? '정답이에요!' : guided && !activeRound ? '이 단어는 한 번 더 써 봐요.' : '정답을 확인해 보세요.'}</b><p><strong lang="ja">{feedback.grade.answer}</strong>
            {feedback.grade.answer !== feedbackAlt && <span lang="ja">{feedbackAlt}</span>}
            {feedback.mode === 'spelling' && feedback.grade.answer !== prompt.r && <span lang="ja">{prompt.r}</span>}
          </p></div>
        </div>
        <div className="lesson-actions"><button type="button" autoFocus className="app-primary" disabled={busy} onClick={() => {
          answer.reset();
          onNext();
        }}>다음 <RailIcon name="arrow" /></button></div>
      </> : <QuizAnswerForm answer={answer} onGrade={onSubmit} onSkip={() => onSubmit('', answer.mode, true)} />}
    </div>
  </section>;
}
