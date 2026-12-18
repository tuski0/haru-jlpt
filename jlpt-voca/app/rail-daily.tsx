import { useCorrectAdvance } from './use-correct-advance';
import { useEffect, useMemo, useState } from 'react';
import { advanceDailyNew, advanceReviewCard, beginDaily, beginExtraReview, DAILY_REVIEW_LIMIT, dailyPlan, dueReviews, gradeDaily, localDay, streakFromDays, type DailyAnswer, type DailyProgress } from '../lib/daily';
import { questionHint, type Level, type Word } from '../lib/vocabulary';
import type { Grade } from '../lib/progress';
import { Meter, RailIcon } from './rail-design';
import { expectedAnswer, requiresKanjiSpelling, type AnswerMode } from '../lib/japanese';
import { QuizAnswerForm, QuizModePicker, useJapaneseQuizInput } from './japanese-quiz-input';
import AnswerFeedback from './answer-feedback';
import KanjiDetails from './kanji-details';
import RecallActions from './recall-actions';
import RailLandscape, { trainRoute } from './rail-landscape';
import styles from './rail-home.module.css';
import { offset } from '../lib/spacing';
import { useStudySettings } from './study-settings';

type DailyProps = {
  level: Level;
  words: Word[];
  archivedWords?: Word[];
  progress: DailyProgress;
  busy: boolean;
  canReview: (id: string) => boolean;
  mutate: (getNext: () => Promise<DailyProgress> | DailyProgress) => Promise<boolean>;
  checkAnswer: (word: Word, input: string, mode?: AnswerMode) => Promise<Grade>;
  onFocus: (open: boolean) => void;
  studyDays: readonly string[];
  day: string;
  onTodayTest?: () => void;
  onCourse: () => void;
  resumeExplanation: boolean;
  clearResume: (value: boolean) => void;
};

const dateLabel = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' });
const weekdayLabel = new Intl.DateTimeFormat('ko-KR', { weekday: 'short', timeZone: 'UTC' });

function StreakWeek({ days, today }: { days: readonly string[]; today: string }) {
  const completed = new Set(days);
  const week = Array.from({ length: 7 }, (_, index) => offset(today, index - 6));
  return <section className={styles.weekBlock} aria-labelledby="streak-week-title">
    <div className={styles.weekCaption}><h2 id="streak-week-title">최근 7일</h2><span>{week.filter(day => completed.has(day)).length}일 학습</span></div>
    <ol className={styles.week} aria-label="최근 7일 학습 기록" role="list">
      {week.map(day => {
        const date = new Date(day + 'T00:00:00Z');
        const done = completed.has(day);
        return <li key={day} aria-current={day === today ? 'date' : undefined} data-completed={done} aria-label={`${day} 학습 ${done ? '완료' : '미완료'}`}>
          <span aria-hidden="true">{day === today ? '오늘' : weekdayLabel.format(date)}</span>
          <span className={styles.weekMark} aria-hidden="true">{done ? <RailIcon name="check" /> : <time dateTime={day}>{date.getUTCDate()}</time>}</span>
        </li>;
      })}
    </ol>
  </section>;
}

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

export default function RailDaily({ level, words, archivedWords, progress, busy, canReview, mutate, checkAnswer, onFocus, studyDays, day, onTodayTest, onCourse, resumeExplanation, clearResume }: DailyProps) {
  const [open, setOpen] = useState(false);
  const [showMisses, setShowMisses] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [shortFeedback, setFeedback] = useState<DailyAnswer>();
  const { prefs } = useStudySettings();
  const active = progress.daily?.session;
  const feedback = active?.explanation ?? shortFeedback;
  const course = progress.courses?.daily;
  const waitingTest = Boolean(course?.quiz || course?.explanation);
  const ownCourse = Boolean(course && active?.finished && !active.extra && course.day === active.day);
  const plan = dailyPlan(progress, words, day, prefs.dailySize);
  const wordsById = useMemo(() => new Map([...(archivedWords ?? []), ...words].map(word => [word.id, word])), [words, archivedWords]);
  const total = plan.newIds.length + plan.reviewIds.length;
  const onNew = !waitingTest && plan.newIndex < plan.newIds.length;
  const newWord = active && wordsById.get(active.newIds[active.newIndex]);
  const review = active && !newWord && wordsById.get(feedback?.id ?? active.reviewIds[active.reviewIndex]);
  const card = newWord || (review && !canReview(review.id) && !feedback ? review : undefined);
  const quiz = !card && review;
  const answerInput = useJapaneseQuizInput(quiz, Boolean(open && quiz && !feedback), busy);
  const quizMode = answerInput.mode;
  const revisit = Boolean(plan.finished && total);
  const oldSession = plan.day < day && !plan.finished || Boolean(waitingTest && course && course.day < day);
  const openSession = !!active && !active.finished;
  const remaining = revisit ? dueReviews(progress, words, day).length : 0;
  const lessonTitle = waitingTest ? '배운 단어 테스트' : !total ? '오늘은 여기까지' : revisit ? '오늘 학습 완료!' : onNew
    ? `새 단어 ${plan.newIds.length - plan.newIndex}개` : `복습 ${plan.reviewIds.length - plan.reviewIndex}개`;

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

  useEffect(() => {
    if (!resumeExplanation) return;
    clearResume(false);
    if (!active?.explanation) return;
    setOpen(true);
    onFocus(true);
    window.scrollTo(0, 0);
  }, [active?.explanation, resumeExplanation, clearResume, onFocus]);

  function leave() {
    setOpen(false);
    setShowMisses(false);
    onFocus(false);
    window.scrollTo(0, 0);
  }

  async function board(extra = false) {
    if (busy) return;
    if (!extra && !active?.explanation && (waitingTest || (revisit && ownCourse))) { onCourse(); return; }
    if (!total && !active?.explanation) return;
    if ((!extra && (plan === active || active?.explanation)) || await mutate(() => extra
      ? beginExtraReview(progress, words, localDay())
      : beginDaily(progress, words, localDay(), prefs.dailySize))) {
      setFeedback(undefined);
      answerInput.reset();
      setRevealed(false);
      setOpen(true);
      onFocus(true);
      window.scrollTo(0, 0);
    }
  }

  async function advance(remembered: boolean) {
    if (busy) return;
    let finished = false;
    if (card && !feedback && await mutate(() => {
      const next = newWord ? advanceDailyNew(progress, localDay(), !remembered) : advanceReviewCard(progress, localDay(), remembered);
      finished = Boolean(next.daily?.session?.finished && !next.daily.session.extra);
      return next;
    })) {
      setRevealed(false);
      if (finished) onCourse();
    }
  }

  async function grade(skip = false) {
    if (!quiz || answerInput.composing.current || (!skip && !answerInput.ready) || feedback || busy) return;
    const submitted = skip ? '' : answerInput.submittedInput;
    let answer: DailyAnswer | undefined;
    if (await mutate(async () => {
      const result = skip ? { correct: false, answer: expectedAnswer(quiz, quizMode) } : await checkAnswer(quiz, submitted, quizMode);
      const next = gradeDaily(progress, submitted, result, localDay(), quizMode);
      if (next === progress) throw new Error('복습 날짜 또는 진행 상태가 달라졌어요. 다시 불러와 주세요.');
      answer = { ...result, input: submitted, id: quiz.id, mode: quizMode };
      if (!result.correct) return { ...next, daily: { ...next.daily!, session: { ...next.daily!.session!, explanation: answer } } };
      return next;
    })) {
      setFeedback(answer?.correct ? answer : undefined);
      answerInput.reset();
    }
  }

  async function nextFeedback() {
    if (!feedback || busy) return;
    if (active?.explanation && !await mutate(() => {
      const { explanation: _, ...session } = active;
      return { ...progress, daily: { ...progress.daily!, session } };
    })) return;
    setFeedback(undefined);
    if (ownCourse) onCourse();
  }
  useCorrectAdvance(feedback, Boolean(open && feedback?.correct && !busy), () => void nextFeedback());

  if (!open || !active) {
    const route = trainRoute(level);
    const streak = streakFromDays(studyDays, day);
    return <section className="learn-screen">
      <div className={`view-intro learn-intro ${styles.intro}`}>
        <div><p className="view-kicker">{dateLabel.format(new Date())}</p><h1>오늘의 학습</h1></div>
        <div className={styles.streak} data-completed={studyDays.includes(day)}>
          <span className={styles.flame}><RailIcon name="flame" /></span>
          <span><b>{streak}</b>일 연속 학습</span>
        </div>
      </div>
      <StreakWeek days={studyDays} today={day} />
      <section className="mission-card" aria-labelledby="mission-title">
        <div className={`route-hero ${styles.hero}`} style={{ backgroundColor: route.sky }}>
          <RailLandscape level={level} />
          <div className={styles.heroCopy}>
            <div className={styles.routeLabel} style={{ color: route.ink }}>
              <strong className={styles.grade}>{level}</strong>
              <span><small>오늘의 노선</small>{route.name}</span>
            </div>
            <h2 id="mission-title">{lessonTitle}</h2>
            {(revisit || openSession) && <span className={styles.status}>{waitingTest ? '테스트 진행 중' : revisit ? '도착' : '진행 중'}</span>}
          </div>
        </div>
        <div className="mission-body">
          <ol className={`lesson-stops ${styles.stops}`} aria-label="오늘의 학습 순서">
            {waitingTest && course ? <>
              <li data-stop="1" className="reached"><div><strong>카드 · 복습</strong><span>완료</span></div></li>
              <li data-stop="2" aria-current="step"><div><strong>타이핑 테스트</strong><span>{course.quiz?.index ?? course.result?.total ?? 0}/{course.quiz?.ids.length ?? course.result?.total ?? 0}</span></div></li>
            </> : <>
            {!!plan.newIds.length && <li data-stop="1" aria-current={onNew ? 'step' : undefined} className={onNew ? '' : 'reached'}>
              <div><strong>카드로 익히기</strong><span>{plan.newIndex}/{plan.newIds.length}</span></div>
              {onNew && <Meter value={plan.newIndex} total={plan.newIds.length} />}
            </li>}
            <li data-stop={plan.newIds.length ? 2 : 1} aria-current={!onNew && !revisit && total ? 'step' : undefined} className={revisit ? 'reached' : ''}>
              <div><strong>모른 단어 복습</strong><span>{plan.reviewIds.length ? `${plan.reviewIndex}/${plan.reviewIds.length}` : onNew ? '모르는 단어만' : '없음'}</span></div>
              {!onNew && !revisit && !!plan.reviewIds.length && <Meter value={plan.reviewIndex} total={plan.reviewIds.length} />}
            </li>
            </>}
          </ol>
          {(total > 0 || waitingTest) && <>
          <button className="app-primary mission-action" onClick={() => board()} disabled={busy}>
            {waitingTest ? '이어서 학습' : revisit ? '학습 결과 보기' : openSession ? '이어서 학습' : '학습 시작'}<RailIcon name="arrow" />
          </button>
          {revisit && !waitingTest && !ownCourse && onTodayTest && <button type="button" className="app-secondary recall-more" disabled={busy} onClick={onTodayTest}>오늘 배운 단어 테스트 <RailIcon name="arrow" /></button>}
          {!waitingTest && remaining > 0 && <button className="app-secondary recall-more" onClick={() => board(true)} disabled={busy}>
            {remaining > DAILY_REVIEW_LIMIT ? `남은 복습 ${remaining}개 중 ${DAILY_REVIEW_LIMIT}개 더 풀기` : `남은 복습 ${remaining}개 더 풀기`}
          </button>}
          </>}
        </div>
      </section>
      <p className="learn-note"><RailIcon name="repeat" />{oldSession ? '지난 학습에서 멈춘 곳부터 이어져요.' : waitingTest ? '풀던 테스트 문항부터 이어져요.' : !total ? '복습할 때가 되면 여기에 표시돼요.' : revisit ? '이번 학습 기록을 저장했어요.' : onNew ? '모른 단어만 복습한 뒤, 배운 순서대로 타이핑해요.' : '복습 뒤에는 배운 순서대로 타이핑해요.'}</p>
    </section>;
  }

  const score = active.answers.filter(a => a.correct).length;
  const misses = active.answers.filter(a => !a.correct);
  const showResult = active.finished && !feedback;
  // A miss adds a review, not another new card. Never move the current goalpost.
  const index = newWord ? active.newIndex : active.reviewIndex;
  const count = newWord ? active.newIds.length : active.reviewIds.length;
  const hint = quiz && !feedback && questionHint(quiz, words).hint;
  const wordClass = card && Array.from(card.w).length > 6 ? 'app-jp-word long-word' : 'app-jp-word';
  const feedbackAlt = quiz && feedback && (requiresKanjiSpelling(quiz) || feedback.mode !== 'reading' ? quiz.r : quiz.w);
  const cardReviews = active.reviewIndex - active.answers.length;

  if (showResult) return <section className="lesson-screen lesson-complete">
    <div className="lesson-top complete-top"><span>학습 결과</span><span>{level}</span></div>
    <div className="complete-content">
      <RouteStamp complete />
      <p className="view-kicker">오늘의 학습 완료</p>
      <h1>한 역 더 도착!</h1>
      <p>이번 학습 기록을 저장했어요.</p>
      <dl className="complete-score">
        <div><dt>새 단어</dt><dd>{active.newIds.length}개</dd></div>
        <div><dt>복습 정답</dt><dd>{active.answers.length ? `${score} / ${active.answers.length}` : '퀴즈 없음'}</dd></div>
        <div><dt>복습 오답</dt><dd>{misses.length}개</dd></div>
      </dl>
      {cardReviews > 0 && <p>복습 카드 {cardReviews}개도 확인했어요.</p>}
      {misses.length > 0 && <div className="lesson-misses">
        <button className="app-text-btn" onClick={() => setShowMisses(!showMisses)} aria-expanded={showMisses}>{showMisses ? '오답 접기' : '오답 보기'}</button>
        {showMisses && <ul>{misses.map(a => <li key={a.id}><b lang="ja">{a.answer}</b><span>{wordsById.get(a.id)?.ko}</span></li>)}</ul>}
      </div>}
    </div>
    <div className="lesson-dock"><div className="lesson-actions">{onTodayTest && <button className="app-secondary" type="button" onClick={() => { leave(); onTodayTest(); }}>오늘 배운 단어 테스트</button>}<button className="app-primary" onClick={leave}>학습으로 돌아가기 <RailIcon name="arrow" /></button></div></div>
  </section>;

  return <section className={[
    'lesson-screen', quiz && 'quiz-screen', answerInput.classNames,
  ].filter(Boolean).join(' ')} style={answerInput.style} aria-label="일일 학습">
    <div className="lesson-top">
      <button className="lesson-close" disabled={busy} aria-label="학습을 잠시 멈추고 홈으로 돌아가기" onClick={leave}><RailIcon name="close" /></button>
      <Meter value={index} total={count} />
      <strong>{Math.min(count, index + (feedback ? 0 : 1))} / {count}</strong>
    </div>
    <div className="lesson-content">
      <div className="quiz-meta">
        <div className={quiz ? 'lesson-type is-quiz' : 'lesson-type'}><RailIcon name={quiz ? 'quiz' : 'card'} /> {quiz ? '복습 퀴즈' : newWord ? '새 단어 카드' : '복습 카드'}</div>
        {newWord && !!active.reviewIds.length && <span className="queued-count">복습 대기 {active.reviewIds.length}개</span>}
        {quiz && !feedback && <QuizModePicker answer={answerInput} />}
      </div>
      {card ? <div className="lesson-prompt">
        <h1 lang="ja" className={wordClass}>{card.w}</h1>
        {revealed ? <div className="lesson-reading-result" aria-live="polite">
          {card.r !== card.w && <p className="lesson-kana" lang="ja">{card.r}</p>}
          <p className="lesson-meaning">{card.ko}</p>
          {card.note && <p className="lesson-hint">{card.note}</p>}
          {!newWord && <KanjiDetails key={card.id} text={card.w} />}
        </div> : <p className="lesson-hint">읽기와 뜻을 먼저 떠올려 보세요.</p>}
      </div> : quiz ? <div className="lesson-prompt">
        {!feedback && <p className="lesson-instruction">{answerInput.strict ? '한자가 들어가는 단어는 한자 표기로 답하세요.' : quizMode === 'reading' ? (answerInput.romaji ? '영문으로 읽기를 입력하면 가나로 바뀌어요.' : '히라가나나 가타카나로 읽기를 입력하세요.') : (answerInput.romaji ? '발음을 입력하고 뜻에 맞는 표기를 고르세요.' : '뜻에 맞는 일본어 표기를 써 보세요.')}</p>}
        <h1 className="app-kr-word">{quiz.ko}</h1>
        {hint && <p className="lesson-hint lesson-clue">힌트 · <strong>{hint}</strong></p>}
        {feedback && <KanjiDetails key={quiz.id} text={quiz.w} />}
      </div> : <p role="alert">이 학습에서 단어를 찾지 못했어요.</p>}
    </div>
    <div className={feedback ? `lesson-dock dock-feedback ${feedback.correct ? 'answer-right' : 'answer-wrong'}` : 'lesson-dock'}>
      {card ? !revealed ? <div className="lesson-actions">
        <button className="app-primary" onClick={() => setRevealed(true)}>읽기·뜻 보기 <RailIcon name="arrow" /></button>
      </div> : <RecallActions busy={busy} onRate={advance} /> : quiz ? feedback ? <>
        <AnswerFeedback word={quiz} grade={feedback} input={feedback.input} alternate={feedbackAlt} />
        <div className="lesson-actions"><button type="button" autoFocus className="app-primary" disabled={busy} onClick={() => void nextFeedback()}>다음 <RailIcon name="arrow" /></button></div>
      </> : <QuizAnswerForm answer={answerInput} onGrade={() => { void grade(); }} onSkip={() => { void grade(true); }} /> : <div className="lesson-actions">{onTodayTest && <button className="app-secondary" type="button" onClick={() => { leave(); onTodayTest(); }}>오늘 배운 단어 테스트</button>}<button className="app-primary" onClick={leave}>학습으로 돌아가기</button></div>}
    </div>
  </section>;
}
