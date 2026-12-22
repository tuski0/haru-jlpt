import { useState } from 'react';
import type { DailyProgress } from '../lib/daily';
import { beginUnit, dismissUnitFeedback, gradeUnit, rateUnit, type Unit, type UnitMode } from '../lib/word-units';
import { localDay } from '../lib/spacing';
import { expectedAnswer, type AnswerMode } from '../lib/japanese';
import type { Grade } from '../lib/progress';
import type { Level, Word } from '../lib/vocabulary';
import FocusSession from './focus-session';
import { Meter, RailIcon } from './rail-design';
import RailBatchQuiz, { type BatchFeedback } from './rail-batch-quiz';
import VocabRecallCard from './vocab-recall-card';
import styles from './word-units.module.css';

export type UnitActions = {
  level: Level; units: Unit[]; progress: DailyProgress; words: ReadonlyMap<string, Word>;
  hints: ReadonlyMap<string, { eligible: boolean; hint: string }>;
  busy: boolean; onFocus: (active:boolean) => void;
  mutate: (fn: () => DailyProgress | Promise<DailyProgress>) => Promise<boolean>;
  check: (w:Word, input:string, mode:AnswerMode) => Promise<Grade>;
};
export function UnitPicker({ actions: a, mode, open }: { actions: UnitActions; mode: UnitMode; open: (n:number) => void }) {
  const [selected, setSelected] = useState(a.progress.units?.last[mode] ?? 1);
  const unit = a.units[selected - 1] ?? a.units[0];
  if (!unit) return null;
  const cards = mode === 'cards';
  const state = a.progress.units?.rounds[unit.number];
  const count = cards ? unit.ids.length : unit.ids.filter(id => a.hints.get(id)?.eligible).length;
  const active = cards ? !!state?.cards && state.cards.index < state.cards.ids.length : !!state?.test?.quiz || !!state?.test?.explanation;
  const done = cards ? !!state?.cards && !active : !!state?.test?.result && !active;
  const label = cards ? '학습' : '테스트';
  const portion = cards ? state?.cards?.index : state?.test?.quiz?.index;
  return <section className={'app-sheet '+styles.picker} aria-label={'회차별 '+label}>
    <div className={styles.head}><div><span className="view-kicker">{a.level} · 총 {a.units.length}회차</span>
      <h2>회차별 {label}</h2></div><RailIcon name={cards ? 'book' : 'quiz'} /></div>
    <label className={styles.selectLabel}><span>{label}할 회차</span><select value={unit.number} onChange={e => setSelected(Number(e.target.value))}>
      {a.units.map(u => <option value={u.number} key={u.number}>{u.number}회차 · {u.start}–{u.end}번</option>)}
    </select></label>
    <p>{cards ? '원하는 회차부터 카드로 외워요.' : '같은 회차의 단어장 순서로 풀어요.'}
      {' '}{active ? `진행 중 · ${portion ?? count}/${count}` : done ? '완료한 회차예요. 다시 할 수 있어요.' : '오늘의 학습과 별개로 시작할 수 있어요.'}</p>
    {!cards && count < unit.ids.length && <small>정답을 하나로 채점하기 어려운 단어 {unit.ids.length-count}개는 제외해요.</small>}
    <button className="app-primary" type="button" disabled={a.busy || !count} onClick={async () => {
      if (await a.mutate(() => beginUnit(a.progress,unit,mode,id => a.hints.get(id)?.eligible === true))) open(unit.number);
    }}>{unit.number}회차 {label} {active ? '이어서' : done ? '다시 시작' : '시작'} · {count}{cards ? '개' : '문항'} <RailIcon name="arrow" /></button>
  </section>;
}

export function UnitLesson({ actions: a, number, mode, close }: { actions: UnitActions; number:number; mode:UnitMode; close:()=>void }) {
  const [success, setSuccess] = useState<BatchFeedback>();
  const s = a.progress.units?.rounds[number];
  const title = a.level+' '+number+'회차 '+(mode === 'cards' ? '학습' : '테스트');
  const cards = s?.cards;
  const quiz = s?.test?.quiz;
  const id = mode === 'cards' ? cards?.ids[cards.index] : quiz?.ids[quiz.index];
  const word = id ? a.words.get(id) : undefined;
  const exp = s?.test?.explanation;
  const expWord = exp && a.words.get(exp.id);
  const feedback = exp && expWord ? { ...exp, word: expWord, title } : success;
  if (mode === 'test' && (word || feedback)) return <RailBatchQuiz word={word} feedback={feedback} guided={false}
    title={title} index={quiz?.index ?? 0} count={quiz?.ids.length ?? 0} round={0} hint={id && a.hints.get(id)?.hint}
    busy={a.busy} onFocus={a.onFocus} onPause={close}
    onNext={async () => { if (!exp || await a.mutate(() => dismissUnitFeedback(a.progress,number))) setSuccess(undefined); }}
    onSubmit={async (input,answerMode,skip) => {
      if (!word || !quiz || feedback) return;
      let grade: Grade | undefined;
      // Capture the learner's local date at submission, not after a network grade.
      const day = localDay();
      if (await a.mutate(async () => {
        grade = skip ? { correct:false, answer:expectedAnswer(word,answerMode) } : await a.check(word,input,answerMode);
        return gradeUnit(a.progress,number,word.id,input,answerMode,grade,day);
      }) && grade?.correct) setSuccess({ title,word,input,mode:answerMode,grade,index:quiz.index,count:quiz.ids.length,round:0,guided:false });
    }} />;
  const result = s?.test?.result;
  return <FocusSession onFocus={a.onFocus} onPause={close} busy={a.busy}>
    {mode === 'cards' && cards && word ? <section className="lesson-screen" aria-label={title}>
      <div className="lesson-top"><button type="button" className="lesson-close" aria-label="회차 학습 잠시 멈추기" onClick={close} disabled={a.busy}><RailIcon name="close" /></button>
        <Meter value={cards.index} total={cards.ids.length} /><strong>{cards.index+1} / {cards.ids.length}</strong></div>
      <VocabRecallCard key={word.id} word={word} label={<div className="lesson-type"><RailIcon name="book" /> {title}</div>} busy={a.busy}
        onRate={known => { void a.mutate(() => rateUnit(a.progress,number,word.id,known,localDay())); }} />
    </section> : <section className="lesson-screen lesson-complete" aria-label="회차 결과">
      <div className="lesson-top complete-top"><span>{title}</span></div>
      <div className="complete-content"><p className="view-kicker">회차 완료</p>
        <h1>{mode === 'cards' ? `${cards?.ids.length ?? 0}개 단어를 봤어요` : '테스트를 마쳤어요'}</h1>
        <p>{mode === 'cards' ? `아는 단어 ${cards?.known ?? 0}개 · 모르는 단어 ${(cards?.ids.length ?? 0) - (cards?.known ?? 0)}개` : `${result?.total ?? 0}문항 중 ${result?.correct ?? 0}개 정답`}</p>
      </div>
      <div className="lesson-dock"><button className="app-primary" type="button" onClick={close}>{mode === 'cards' ? '단어장' : '테스트'} 회차 선택으로 <RailIcon name="arrow" /></button></div>
    </section>}
  </FocusSession>;
}
