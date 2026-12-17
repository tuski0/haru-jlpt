import { useMemo, useState, type FormEvent } from 'react';
import { advanceDailyNew, beginDaily, dailyPlan, dailyStreak, gradeDaily, localDay, MASTERY_STEP, type DailyAnswer, type DailyProgress } from '../lib/daily';
import { questionHint, type Word } from '../lib/vocabulary';
import type { Grade } from '../lib/progress';
import { Meter, RailIcon, StationHero } from './rail-design';

type DailyProps = {
  level: string;
  words: Word[];
  progress: DailyProgress;
  busy: boolean;
  canReview: (id: string) => boolean;
  mutate: (getNext: () => Promise<DailyProgress> | DailyProgress) => Promise<boolean>;
  checkAnswer: (word: Word, input: string) => Promise<Grade>;
};

const format = new Intl.NumberFormat('ko-KR');
export default function RailDaily({ level, words, progress, busy, canReview, mutate, checkAnswer }: DailyProps) {
  const [open, setOpen] = useState(false);
  const [showMisses, setShowMisses] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [input, setInput] = useState('');
  const [feedback, setFeedback] = useState<DailyAnswer>();
  const day = localDay();
  const active = progress.daily?.session;
  const plan = dailyPlan(progress, words, day, canReview);
  const wordsById = useMemo(() => new Map(words.map(word => [word.id, word])), [words]);
  const total = plan.newIds.length + plan.reviewIds.length;
  const done = plan.newIndex + plan.reviewIndex;
  const newWord = active && wordsById.get(active.newIds[active.newIndex]);
  const quiz = active && !newWord && wordsById.get(feedback?.id ?? active.reviewIds[active.reviewIndex]);
  const cards = Object.values(progress.daily?.cards ?? {});
  const mastered = cards.filter(card => card.step >= MASTERY_STEP).length;
  const streak = dailyStreak(progress, day);
  const history = [...(progress.daily?.history ?? [])].reverse().slice(0, 3);
  const revisit = Boolean(plan.finished && total);
  const oldSession = plan.day < day && !plan.finished;
  const subtitle = revisit
    ? <>학습 결과에서 오늘 지나온 역을 확인해 보세요.</>
    : !total
      ? <>지금 바로 학습하거나 복습할 단어가 없어요.</>
      : oldSession
        ? <>지난번 열차가 기다리고 있어요. 풀던 곳에서 다시 출발해요.</>
        : <>오늘은 새 단어 <strong>{plan.newIds.length}개</strong>와 복습 <strong>{plan.reviewIds.length}개</strong>를 만나봐요.</>;

  async function board() {
    if (busy || !total) return;
    if (plan === active || await mutate(() => beginDaily(progress, words, day, canReview))) {
      setFeedback(undefined);
      setInput('');
      setRevealed(false);
      setOpen(true);
    }
  }

  async function advance(mark: boolean) {
    if (!newWord || busy) return;
    if (await mutate(() => advanceDailyNew(progress, localDay(), mark))) setRevealed(false);
  }

  async function grade(skip = false) {
    if (!quiz || (!skip && !input.trim()) || feedback || busy) return;
    const submitted = skip ? '' : input.trim();
    let answer: DailyAnswer | undefined;
    if (await mutate(async () => {
      const result = skip ? { correct: false, answer: quiz.w } : await checkAnswer(quiz, submitted);
      const next = gradeDaily(progress, submitted, result, localDay());
      if (next === progress) throw new Error('복습 날짜 또는 진행 상태가 달라졌어요. 다시 불러와 주세요.');
      answer = { ...result, input: submitted, id: quiz.id };
      return next;
    })) {
      setFeedback(answer);
      setInput('');
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void grade();
  }

  if (!open || !active) {
    return <>
      <StationHero level={level} title={revisit ? '오늘의 열차 도착!' : '오늘의 단어 열차'}>
        <p>{subtitle}</p>
        <button className="rail-primary" onClick={board} disabled={busy || !total}>
          {revisit ? '학습 결과 보기' : active === plan ? '이어서 학습' : '학습 시작'}
          {total > 0 && <small>{done} / {total}</small>}<RailIcon name="arrow" />
        </button>
      </StationHero>
      <div className="rail-dash">
        <section className="rail-panel">
          <div className="row"><h2>오늘의 진도</h2><strong>{total ? Math.round(done / total * 100) : 0}%</strong></div>
          <Meter value={done} total={total} />
          <div className="rail-task"><span className="rail-task-icon"><RailIcon name="card" /></span><div><b>새 단어 카드</b><p>표기, 읽기와 뜻을 익혀요.</p></div><strong>{plan.newIndex} / {plan.newIds.length}</strong></div>
          <div className="rail-task"><span className="rail-task-icon rail-quiz-icon"><RailIcon name="quiz" /></span><div><b>복습 퀴즈</b><p>{plan.reviewIds.length ? '복습할 때가 된 단어예요.' : '아직 복습할 단어가 없어요.'}</p></div><strong>{plan.reviewIndex} / {plan.reviewIds.length}</strong></div>
        </section>
        <section className="rail-panel rail-record">
          <div className="row"><h2>{level} 여행 기록</h2><span className="rail-ticket"><RailIcon name="train" /> {streak ? `${streak}일 연속` : '첫 탑승 전'}</span></div>
          <dl className="rail-record-stats">
            <div><dt>열차를 끝낸 날</dt><dd>{new Set((progress.daily?.history ?? []).map(entry => entry.day)).size}일</dd></div>
            <div><dt>복습을 통과한 단어</dt><dd>{mastered} / {format.format(words.length)}</dd></div>
          </dl>
          {history.length ? <p className="rail-note">최근 {history[0].day} · 새 단어 {history[0].fresh}개 · 복습 {history[0].correct}/{history[0].reviewed} 정답</p>
            : <p className="rail-note">시간을 두고 세 번 맞힌 단어를 여기에 기록해요.</p>}
        </section>
      </div>
    </>;
  }

  const score = active.answers.filter(a => a.correct).length;
  const misses = active.answers.filter(a => !a.correct);
  const wasRevealed = revealed;
  const showResult = active.finished && !feedback;
  const index = active.newIndex + active.reviewIndex;
  const count = active.newIds.length + active.reviewIds.length;

  return <div className="rail-lesson">
    {!showResult && <div className="rail-lesson-head">
      <button className="rail-close" onClick={() => setOpen(false)} disabled={busy} aria-label="학습을 잠시 멈추고 역으로 돌아가기"><RailIcon name="close" /></button>
      <Meter value={index} total={count} />
      <strong>{Math.min(count,index + (feedback ? 0 : 1))} / {count}</strong>
    </div>}
    {showResult ? <>
      <section className="rail-panel rail-finish">
        <div className="rail-reward">
          <img src="/train/conductor.svg" alt="" width={114} height={121} />
          <h1>오늘의 열차 도착!</h1>
          <span className="rail-ticket">오늘의 학습 완료</span>
        </div>
        <dl className="rail-record-stats">
          <div><dt>배운 단어</dt><dd>{active.newIds.length}개</dd></div>
          <div><dt>복습 정답</dt><dd>{active.reviewIds.length ? `${score} / ${active.reviewIds.length}` : '복습 없음'}</dd></div>
          <div><dt>복습 오답</dt><dd>{misses.length}개</dd></div>
        </dl>
        <p className="rail-note">복습할 단어는 기억한 정도에 따라 다음 학습에 다시 나와요.</p>
        {misses.length > 0 && <div className="rail-misses"><button className="secondary" onClick={() => setShowMisses(!showMisses)} aria-expanded={showMisses}>{showMisses ? '오답 접기' : '오답 보기'}</button>
          {showMisses && <ul>{misses.map(a => <li key={a.id}><b lang="ja">{a.answer}</b><span>{wordsById.get(a.id)?.ko}</span></li>)}</ul>}
        </div>}
      </section>
      <div className="rail-lesson-actions"><button className="rail-primary" onClick={() => { setOpen(false); setShowMisses(false); }}>역으로 돌아가기 <RailIcon name="arrow" /></button></div>
    </> : newWord ? <>
      <section className="rail-panel rail-card">
        <div className="row rail-card-head"><span className="rail-card-type"><RailIcon name="card" /> 새 단어</span><strong>{active.newIndex + 1} / {active.newIds.length}</strong></div>
        <div className="rail-word">
          <h1 lang="ja">{newWord.w}</h1>
          {wasRevealed ? <div aria-live="polite"><div className="rail-reading" lang="ja">{newWord.r}</div><p>{newWord.ko}</p>{newWord.note && <p className="rail-note">{newWord.note}</p>}</div>
            : <p>읽기와 뜻을 먼저 떠올려 보세요.</p>}
        </div>
      </section>
      <div className="rail-lesson-actions">
        {!wasRevealed ? <button className="rail-primary" onClick={() => setRevealed(true)}>읽기·뜻 보기 <RailIcon name="arrow" /></button> : <>
          <button className="secondary" disabled={busy} onClick={() => advance(true)}><RailIcon name="repeat" /> 다시 볼래요</button>
          <button className="rail-primary" disabled={busy} onClick={() => advance(false)}>{active.newIndex + 1 === active.newIds.length
            ? (active.reviewIds.length ? '복습 시작' : '학습 마치기')
            : '다음 단어'} <RailIcon name="arrow" /></button>
        </>}
      </div>
    </> : quiz ? <>
      <section className="rail-panel rail-card">
        <div className="row rail-card-head"><span className="rail-card-type quiz-type"><RailIcon name="quiz" /> 복습 퀴즈</span><strong>{active.reviewIndex + (feedback ? 0 : 1)} / {active.reviewIds.length}</strong></div>
        <div className="rail-word">
          <p>한국어 뜻을 보고 일본어 표기를 입력해 주세요.</p>
          <h1 className="rail-quiz-word">{quiz.ko}</h1>
          {!feedback && questionHint(quiz, words).hint && <p>힌트 · {questionHint(quiz, words).hint}</p>}
          {feedback && <div className={feedback.correct ? 'rail-feedback is-correct' : 'rail-feedback'} role="status">
            <b>{feedback.correct ? '정답이에요!' : '다음 복습 때 다시 볼게요.'}</b>
            <b lang="ja">{feedback.answer}</b><span lang="ja">{quiz.r}</span>
          </div>}
        </div>
        {!feedback && <form id="rail-quiz-form" className="rail-quiz-form" onSubmit={submit} onKeyDown={event => {
          if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault();
        }}>
          <label htmlFor="rail-answer">일본어 답안</label>
          <input id="rail-answer" maxLength={200} value={input} onChange={event => setInput(event.target.value)} autoComplete="off" spellCheck={false} />
        </form>}
      </section>
      <div className="rail-lesson-actions">{feedback
        ? <button className="rail-primary" onClick={() => setFeedback(undefined)}>{active.finished ? '학습 결과 보기' : '다음 문제'} <RailIcon name="arrow" /></button>
        : <>
          <button className="secondary" type="button" disabled={busy} onClick={() => grade(true)}>모르겠어요</button>
          <button className="rail-primary" form="rail-quiz-form" type="submit" disabled={busy || !input.trim()}>정답 확인 <RailIcon name="arrow" /></button>
        </>}
      </div>
    </> : <p role="alert">이 학습에서 단어를 찾지 못했어요. <button className="link" onClick={() => setOpen(false)}>역으로 돌아가기</button></p>}
  </div>;
}
