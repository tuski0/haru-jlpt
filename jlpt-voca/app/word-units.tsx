import { useState } from 'react';
import type { DailyProgress } from '../lib/daily';
import { beginUnit, dismissUnitFeedback, gradeUnit, rateUnit, unitSummary, type Unit, type UnitMode } from '../lib/word-units';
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
  const PAGE = 15;
  const cards = mode === 'cards';
  const groups = Math.ceil(a.units.length / PAGE);
  const [group, setGroup] = useState(() => Math.floor(Math.max(0,(a.progress.units?.last[mode] ?? 1)-1)/PAGE));
  const current = Math.min(group, Math.max(0,groups-1));
  const eligible = (id:string) => a.hints.get(id)?.eligible === true;
  const rows = a.units.map(unit => ({ unit, ...unitSummary(a.progress,unit,mode,eligible) }));
  if (!rows.length) return null;
  const total = rows.reduce((sum,r)=>sum+r.count,0);
  const completed = cards ? rows.reduce((sum,r)=>sum+r.seen,0) : rows.filter(r=>r.done).length;
  const max = cards ? total : rows.length;
  const label = cards ? '학습' : '테스트';
  return <section className={'app-sheet '+styles.picker} aria-label={'회차별 '+label}>
    <div className={styles.head}><div><span className="view-kicker">{a.level} · {rows.length}회차</span>
      <h2>{cards ? '학습 진도' : '테스트 진도'}</h2></div>
      <strong className={styles.total}>{completed.toLocaleString('ko-KR')}<small> / {max.toLocaleString('ko-KR')}{cards?'개':'회'}</small></strong></div>
    <progress className={styles.progress} value={completed} max={max} aria-label={cards?'전체 단어 학습 진도':'전체 회차 응시 진도'}/>
    <button type="button" className={styles.shortcut} onClick={()=>{
      const target=document.getElementById(cards?'word-search-section':'other-test-section');
      target?.focus({preventScroll:true});
      target?.scrollIntoView({block:'start',behavior:'auto'});
    }}><RailIcon name={cards?'search':'type'}/>{cards?'단어 검색 및 목록':'오늘 배운 단어 · 자유 테스트'}<RailIcon name="arrow"/></button>
    {groups > 1 && <nav className={styles.groups} aria-label="회차 범위">
      {Array.from({length:groups},(_,i)=><button key={i} type="button" aria-pressed={i===current} onClick={()=>setGroup(i)}>
        {i*PAGE+1}–{Math.min((i+1)*PAGE,rows.length)}회
      </button>)}
    </nav>}
    <ul className={styles.rows} aria-label={label+' 회차 목록'}>
      {rows.slice(current*PAGE,(current+1)*PAGE).map(({unit,count,active,done,cursor,seen,best})=>{
        const status = !count ? '출제 제외' : active ? `${cursor}/${count} 진행 중` : cards
          ? done ? '학습 완료' : seen ? `${seen}/${count} 학습` : '미학습'
          : best ? `최고 ${best.correct}/${best.total}` : '미응시';
        return <li key={unit.number}><button type="button" className={styles.row} data-status={active?'active':done?'done':'idle'}
          disabled={a.busy || !count}
          aria-label={`${unit.number}회차 ${label} ${active?'이어서':done?'다시 시작':'시작'} · ${count}${cards?'개':'문항'}`}
          onClick={async()=>{
            if(await a.mutate(()=>beginUnit(a.progress,unit,mode,eligible))) open(unit.number);
          }}>
          <span className={styles.number}>{String(unit.number).padStart(2,'0')}</span>
          <span className={styles.info}><strong>{unit.number}회차</strong><small>{unit.start}–{unit.end}번{!cards&&count!==unit.ids.length?` · ${count}문항`:''}</small></span>
          <span className={styles.status}>{status}{active&&!cards&&best&&<small>최고 {best.correct}/{best.total}</small>}</span>
          <RailIcon name={done&&!active?'check':'arrow'}/>
        </button></li>;
      })}
    </ul>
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
