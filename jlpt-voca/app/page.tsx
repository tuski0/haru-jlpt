'use client';

import { RATING_UNDO_MS, RatingUndoContext, type Rating } from './rating-undo';
import { googleEnabled } from '../lib/google-login';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { useEffect, useMemo, useRef, useState } from 'react';
import data from '../jlpt-words.json';
import archive from '../archived-words.json';
import catalogHistory from '../catalog-history.json';
import { catalogBatchIds, catalogDailyWords, carryCatalogAliases } from '../lib/catalog';
import { activeQuizIds, classifyWord, emptyProgress, type Grade } from '../lib/progress';
import { spellingQuestionHint, wordsForLevel, type Level, type Word } from '../lib/vocabulary';

import { acknowledgeExplanation, explanationFrom, finishDailyLesson, finishWordbookLesson, keepWrittenQuestions, questionSet, recordQuizAnswer, quizFor, type Scope } from '../lib/study-cycle';
import { makeUnits, type UnitMode } from '../lib/word-units';
import { UnitLesson, UnitPicker } from './word-units';
import VocabOutcome from './vocab-outcome';
import FocusSession from './focus-session';
import RailDaily from './rail-daily';
import RailKanji from './rail-kanji';
import { RailBrand, RailIcon } from './rail-design';
import { RailHistory, RailLibrary } from './rail-library';
import RailTest from './rail-test';
import { RailProfile } from './rail-profile';
import RailBatchQuiz, { type BatchFeedback } from './rail-batch-quiz';
import { completedLessonTest, completedStudyDays, type DailyProgress } from '../lib/daily';
import { localDay } from '../lib/spacing';
import VocabRecallCard from './vocab-recall-card';
import { expectedAnswer, gradeJapanese, type AnswerMode } from '../lib/japanese';
import { defaults, parsePreferences, SettingsButton, StudySettings, useStudySettings, type StudyPreferences } from './study-settings';
import { recordServerSave } from '../lib/sync-receipt';
import { SyncInfo } from './sync-info';
import syncStyles from './sync-status.module.css';
import { localProgressKey, readLocalProgress, writeLocalProgress } from '../lib/local-train';

type Tab = 'daily' | 'test' | 'library' | 'profile' | 'history' | 'batch' | 'kanji';
const tabs = [
  { id: 'daily', label: '학습', icon: 'home' },
  { id: 'test', label: '테스트', icon: 'quiz' },
  { id: 'library', label: '단어장', icon: 'book' },
  { id: 'kanji', label: '한자', icon: 'kanji' },
  { id: 'profile', label: '마이페이지', icon: 'profile' },
] as const;
const levels: Level[] = ['N5', 'N4', 'N3', 'N2', 'N1'];
const levelLabels: Record<Level, string> = { N5: '입문', N4: '기초', N3: '중급', N2: '중상급', N1: '고급' };
const archivedWords: Word[] = archive.words;
const wordsById = new Map<string, Word>([...archivedWords, ...data.words].map(word => [word.id, word]));
const activeIds: ReadonlySet<string> = new Set(data.words.map(word => word.id));
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const client = url && key ? createClient(url, key, { auth: { flowType: 'pkce' } }) : null;

function shuffle<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
  }
  return shuffled;
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [guest, setGuest] = useState(false);
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountMessage, setAccountMessage] = useState('');

  useEffect(() => {
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((_event, current) => setSession(current));
    const params = new URLSearchParams(window.location.search);
    if (params.has('error') || new URLSearchParams(window.location.hash.slice(1)).has('error')) {
      setAccountMessage('Google 로그인에 연결하지 못했어요. 이 기기의 학습은 계속할 수 있어요.');
    }
    return () => data.subscription.unsubscribe();
  }, []);

  async function google() {
    if (!client || accountBusy) return;
    setAccountBusy(true);
    setAccountMessage('');
    try {
      if (!await googleEnabled(url!, key!)) {
        setAccountMessage('Google 로그인은 아직 준비 중이에요. 지금 학습한 기록은 이 기기에 그대로 남아요.');
        setAccountBusy(false);
        return;
      }
      const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin + '/', skipBrowserRedirect: true },
      });
      if (error || !data.url) throw new Error('Google unavailable');
      // Supabase builds the provider authorization URL from the linked project.
      const next = new URL(data.url);
      if (next.origin !== new URL(url!).origin) throw new Error('Unexpected authorization origin');
      window.location.assign(next.href);
    } catch {
      setAccountMessage('Google 로그인이 아직 준비되지 않았거나 연결에 실패했어요. 이 기기에서 계속 공부할 수 있어요.');
      setAccountBusy(false);
    }
  }

  async function signOut() {
    if (!client || accountBusy) return;
    setAccountBusy(true);
    setAccountMessage('');
    try {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
      setSession(null);
      setGuest(false);
    } catch {
      setGuest(true);
      setAccountMessage('서버에서 로그아웃을 확인하지 못해 이 기기 모드로 전환했어요.');
    } finally { setAccountBusy(false); }
  }

  const current = guest ? null : session;
  const accountPanel = client && <section className="app-sheet profile-account" aria-label="계정 및 진도 동기화">
    <h2>기기 간 진도 동기화</h2>
    <p>{current ? '같은 Google 계정으로 로그인하면 다른 기기에서 이어서 공부할 수 있어요.' :
      '이 기기 모드의 기록은 이 브라우저에만 남아요. 계정에 자동으로 올라가지 않아요.'}</p>
    {current ? <>
      <button className="app-text-btn" type="button" disabled={accountBusy} onClick={() => setGuest(true)}>이 기기 기록으로 공부하기</button>
      <button className="app-text-btn" type="button" disabled={accountBusy} onClick={() => void signOut()}>로그아웃</button>
    </> : guest && session ?
      <button className="app-primary" type="button" onClick={() => setGuest(false)}>계정 기록으로 돌아가기</button> :
      <button className="app-primary" type="button" disabled={accountBusy} onClick={() => void google()}>Google로 계속하기</button>}
    {current && <SyncInfo account={current.user.id} />}
    {accountMessage && <p role="status">{accountMessage}</p>}
  </section>;
  return <StudyHome key={current?.user.id ?? 'local'} client={current ? client ?? undefined : undefined} session={current ?? undefined}
    accountPanel={accountPanel} onLocal={() => setGuest(true)} />;
}

function StudyHome({ client, session, accountPanel, onLocal }: {
  client?: SupabaseClient; session?: Session; accountPanel?: React.ReactNode; onLocal: () => void;
}) {
  const [level, setLevel] = useState<Level>('N5');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('daily');
  const [lessonFocus, setLessonFocus] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const gradeTrigger = useRef<HTMLButtonElement>(null);
  const [showGrades, setShowGrades] = useState(false);
  const [prefError, setPrefError] = useState(false);
  const [prefs, setPrefs] = useState(defaults);
  const prefsKey = `haru-jlpt-preferences-v1:${session?.user.id ?? 'local'}`;
  useEffect(() => {
    try { setPrefs(parsePreferences(localStorage.getItem(prefsKey))); }
    catch { setPrefs(defaults); }
  }, [prefsKey]);

  function change<K extends keyof StudyPreferences>(setting: K, value: StudyPreferences[K]) {
    const next = { ...prefs, [setting]: value };
    setPrefs(next);
    try { localStorage.setItem(prefsKey, JSON.stringify(next)); setPrefError(false); }
    catch { setPrefError(true); }
  }

  const prefKey = `haru-jlpt-train-level-v1:${session?.user.id ?? 'local'}`;

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(prefKey) as Level;
      if (levels.includes(stored)) setLevel(stored);
    } catch { /* Study storage reports browser failures separately. */ }
  }, [prefKey]);

  useEffect(() => {
    if (!showGrades) return;
    function outside(event: PointerEvent) {
      if (!picker.current?.contains(event.target as Node)) setShowGrades(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') { setShowGrades(false); gradeTrigger.current?.focus(); }
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [showGrades]);

  function changeTab(next: Tab) {
    setShowGrades(false);
    setTab(next);
    window.scrollTo(0, 0);
  }

  function choose(next: Level) {
    setLevel(next);
    setShowGrades(false);
    gradeTrigger.current?.focus();
    try {
      window.localStorage.setItem(prefKey, next);
      setPrefError(false);
    } catch {
      setPrefError(true);
    }
  }

  return (
    <StudySettings.Provider value={{ prefs, change }}>
      {!lessonFocus && <header className="rail-header">
        <div className="rail-header-in">
          <RailBrand />
          <nav className="rail-nav" aria-label="앱 메뉴">
            {tabs.map(item => <button key={item.id} type="button"
              aria-current={(tab === item.id || tab === 'batch' && item.id === 'library' || tab === 'history' && item.id === 'profile') ? 'page' : undefined}
              disabled={busy} onClick={() => changeTab(item.id)}><RailIcon name={item.icon} /><span>{item.label}</span></button>)}
          </nav>
          <div className="rail-tools">
            {!client && <span className="mode-badge" title="이 브라우저에만 학습 기록을 저장해요.">로컬 모드</span>}
            <div ref={picker} className="grade-picker">
              <button type="button" ref={gradeTrigger} className="grade-trigger" aria-label={`목표 급수: ${level}`}
                aria-expanded={showGrades} aria-controls="grade-options" disabled={busy} onClick={() => setShowGrades(!showGrades)}>
                <span><small>목표 급수</small><b>{level}</b></span><RailIcon name="chevron" />
              </button>
              {showGrades && <div id="grade-options" className="grade-options" role="group" aria-label="목표 급수 선택">
                <p>목표 급수 선택 <small>급수별로 진도를 따로 저장해요.</small></p>
                <div>{levels.map(item => <button type="button" key={item} aria-pressed={level === item} onClick={() => choose(item)}>
                  <b>{item}</b><small>{levelLabels[item]}</small>
                </button>)}</div>
              </div>}
            </div>
            <SettingsButton busy={busy} local={!client} />

          </div>
        </div>
      </header>}
      <main className={lessonFocus ? 'rail-shell lesson-mode' : 'rail-shell'}>
        {prefError && !lessonFocus && <p className="message error" role="alert">설정을 브라우저에 저장하지 못했어요.</p>}
        {tab === 'batch' && !lessonFocus && <div className="view-intro batch-intro"><button className="app-text-btn" onClick={() => changeTab('library')}>← 단어장</button><h1>30개 묶음</h1></div>}
        {tab === 'kanji' && <RailKanji account={session?.user.id} cloud={client} onFocus={setLessonFocus} />}
        <Study key={level} client={client} session={session} level={level} tab={tab} onBusyChange={setBusy} onFocus={setLessonFocus} onBatch={() => changeTab('batch')} onLibrary={() => changeTab('library')} onTest={() => changeTab('test')} onStudy={() => changeTab('daily')} onHistory={() => changeTab('history')} onProfile={() => changeTab('profile')} accountPanel={accountPanel} onLocal={onLocal} />
        {tab === 'library' && !lessonFocus && <footer className="rail-footer"><p>단어 {data.words.length.toLocaleString('ko-KR')}개 · <a href={data.source.sourceNotice}>원본 자료 및 사용 조건</a> · 비공식 급수 및 AI 번역</p></footer>}
      </main>
    </StudySettings.Provider>
  );
}

function Study({ client, session, level, tab, onBusyChange, onFocus, onBatch, onLibrary, onTest, onStudy, onHistory, onProfile, accountPanel, onLocal }: {
  client?: SupabaseClient;
  session?: Session;
  tab: Tab;
  onFocus: (active: boolean) => void;
  onBatch: () => void;
  onLibrary: () => void;
  onTest: () => void;
  onStudy?: () => void;
  onHistory: () => void;
  onProfile: () => void;
  accountPanel?: React.ReactNode;
  onLocal: () => void;
  level: Level;
  onBusyChange: (busy: boolean) => void;
}) {
  const { prefs } = useStudySettings();
  const [record, setRecord] = useState<{ state: DailyProgress; version: number | null }>();
  const [loadKey, setLoadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const retryWord = '저장하지 못했어요 · 다시 시도';

  const [day, setDay] = useState(localDay);
  const [historyChange, setHistoryChange] = useState(0);
  const [otherRemoteDays, setOtherRemoteDays] = useState<string[]>([]);
  const [unit, setUnit] = useState<{number:number;mode:UnitMode}>();
  const [batchPaused, setBatchPaused] = useState(false);
  const [resumeExplanation, setResumeExplanation] = useState(false);
  const [testOpen, setTestOpen] = useState<Scope>();
  const [quickFeedback, setFeedback] = useState<BatchFeedback>();
  type Checkpoint = Rating & { scope: 'daily' | 'batch'; before: DailyProgress; after: DailyProgress; expires: number };
  const [ratingUndo, setRatingUndo] = useState<Checkpoint>();
  useEffect(() => {
    if (!ratingUndo) return;
    const timer = window.setTimeout(() => setRatingUndo(previous => previous === ratingUndo ? undefined : previous),
      Math.max(0, ratingUndo.expires - Date.now()));
    return () => window.clearTimeout(timer);
  }, [ratingUndo]);
  useEffect(() => { setRatingUndo(undefined); }, [tab]);
  const mutation = useRef(false);
  const userId = session?.user.id;
  const levelWords = useMemo(() => wordsForLevel(data.words, level), [level]);
  const dailyWords = useMemo(() => catalogDailyWords(levelWords, catalogHistory.deferred, catalogHistory.splitParents), [levelWords]);
  const units = useMemo(() => makeUnits(dailyWords), [dailyWords]);
  const archiveForLevel = useMemo(() => archivedWords.filter(word => word.levels.includes(level)), [level]);
  const hints = useMemo(
    () => new Map(levelWords.map(word => [word.id, spellingQuestionHint(word, levelWords)])),
    [levelWords],
  );

  useEffect(() => {
    let active = true;
    const load = (saved: DailyProgress) => keepWrittenQuestions(
      carryCatalogAliases(saved, catalogHistory.aliases),
      id => hints.get(id)?.eligible === true,
      localDay(),
    );
    if (!client || !userId) {
      try { setRecord({ state: load(readLocalProgress(level)), version: null }); }
      catch { setError('이 브라우저의 학습 기록을 불러오지 못했어요. 저장 권한을 확인해 주세요.'); }
      return;
    }
    client.from('study_progress').select('state,version')
      .eq('user_id', userId).eq('level', level).maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setError('저장된 학습 기록을 불러오지 못했습니다.');
        else setRecord({ state: load({ ...emptyProgress(), ...data?.state }), version: data?.version ?? null });
      });
    return () => { active = false; };
  }, [client, userId, level, loadKey, hints]);

  useEffect(() => {
    const updateDay = () => setDay(localDay());
    const storage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(localProgressKey + ':')) setHistoryChange(value => value + 1);
    };
    window.addEventListener('focus', updateDay);
    window.addEventListener('storage', storage);
    document.addEventListener('visibilitychange', updateDay);
    const timer = window.setInterval(updateDay, 30_000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', updateDay);
      window.removeEventListener('storage', storage);
      document.removeEventListener('visibilitychange', updateDay);
    };
  }, []);

  useEffect(() => {
    if (!client || !userId) return;
    let active = true;
    client.from('study_progress').select('state').eq('user_id', userId).neq('level', level)
      .then(({ data, error }) => {
        if (active && !error) setOtherRemoteDays((data ?? []).flatMap(row => completedStudyDays(row.state)));
      });
    return () => { active = false; };
  }, [client, userId, level, loadKey]);

  const studyDays = useMemo(() => {
    const dates = [...(record ? completedStudyDays(record.state) : [])];
    if (client && userId) dates.push(...otherRemoteDays);
    else if (record) for (const other of levels) {
      if (other !== level) {
        try { dates.push(...completedStudyDays(readLocalProgress(other))); }
        catch { /* An unreadable level does not erase the remaining dates. */ }
      }
    }
    return [...new Set(dates)].filter(date => date <= day);
  }, [record, level, client, userId, day, historyChange, otherRemoteDays]);

  function reloadProgress() {
    setRatingUndo(undefined);
    setResumeExplanation(false);
    onFocus(false);
    setError('');
    setRecord(undefined);
    setUnit(undefined);
    setBatchPaused(false);
    setTestOpen(undefined);
    setFeedback(undefined);
    setLoadKey(key => key + 1);
  }

  async function mutate(getNext: () => Promise<DailyProgress> | DailyProgress, rating?: Rating & { scope: 'daily' | 'batch' }): Promise<boolean> {
    if (!record || mutation.current) return false;
    mutation.current = true;
    setSaving(true);
    onBusyChange(true);
    setError('');
    let writing = false;
    try {
      const next = carryCatalogAliases(await getNext(), catalogHistory.aliases);
      writing = next !== record.state;
      if (next === record.state) return true;
      // Only a committed rating may be undone; never queue or persist a snapshot.
      const committed = () => setRatingUndo(rating ? { ...rating, before: record.state, after: next, expires: Date.now() + RATING_UNDO_MS } : undefined);
      if (!client || !userId) {
        writeLocalProgress(level, next);
        setRecord({ state: next, version: null });
        committed();
        return true;
      }
      const table = client.from('study_progress');
      const write = record.version === null
        ? table.insert({ user_id: userId, level, state: next, version: 1 })
        : table.update({ state: next, version: record.version + 1 })
          .eq('user_id', userId).eq('level', level).eq('version', record.version);
      const { data, error } = await write.select('version').maybeSingle();

      if (error?.code === '23505' || (!error && !data)) {
        throw new Error('다른 기기에서 학습 기록이 바뀌었습니다. 최신 기록을 불러와 주세요.');
      }
      if (error) throw new Error(retryWord);
      setRecord({ state: next, version: data.version });
      committed();
      recordServerSave(userId, 'words');
      return true;
    } catch (error) {
      // A failed word write is not stored or queued here. The learner can
      // retry the original action with its input and current grade version.
      setError(writing && !(error instanceof Error && error.message.startsWith('다른 기기')) ? retryWord
        : error instanceof Error ? error.message : '다시 시도해 주세요.');
      return false;
    } finally {
      mutation.current = false;
      setSaving(false);
      onBusyChange(false);
    }
  }

  if (tab === 'kanji') return null;

  if (!record) {
    return error
      ? <div className="message error" role="alert">{error}<button className="link" onClick={reloadProgress}>다시 불러오기</button>
        {client && <button className="link" onClick={onLocal}>이 기기 기록으로 공부하기</button>}</div>
      : <p role="status">학습 기록을 불러오는 중...</p>;
  }

  const progress = record.state;
  let localImport: DailyProgress | undefined;
  if (client && record.version === null && tab === 'profile') {
    try {
      const candidate = readLocalProgress(level);
      if (Object.keys(candidate.learned).length || Object.keys(candidate.difficult).length || candidate.daily?.session
        || candidate.daily?.history?.length || Object.keys(candidate.daily?.cards ?? {}).length || candidate.daily?.testLesson?.ids.length
        || candidate.units || candidate.tests?.length || candidate.batch || candidate.position || candidate.phase !== 'home' || candidate.quiz) localImport = candidate;
    } catch { /* An unreadable guest record cannot be imported. */ }
  }
  const importPanel = localImport && <section className="app-sheet profile-account">
    <h2>이 기기의 {level} 진도 가져오기</h2>
    <p>아직 계정에 저장된 {level} 기록이 없어요. 가져와도 이 브라우저의 기존 기록은 남아요.</p>
    <button className="app-secondary" type="button" disabled={saving} onClick={() => void mutate(() => keepWrittenQuestions(localImport!, canAsk, localDay()))}>이 기기 기록 가져오기</button>
  </section>;
  const scope = testOpen ?? 'standalone';
  const run = scope === 'standalone' ? undefined : progress.courses?.[scope];
  const quiz = quizFor(progress, scope);
  const title = scope === 'daily' ? '오늘 배운 단어 테스트' : scope === 'batch' || quiz && quiz.kind !== 'practice' ? '30개 묶음 입력 테스트' : `${level} 타이핑 테스트`;
  const explanation = explanationFrom(progress, scope);
  const savedWord = explanation && wordsById.get(explanation.id);
  const feedback = savedWord ? { ...explanation, word: savedWord, title } : quickFeedback;
  const quizIds = quiz ? activeQuizIds(quiz) : [];
  const quizWord = quiz && wordsById.get(quizIds[quiz.index]);
  const preserveOpenedBatch = progress.phase === 'learn' && progress.batchCatalogVersion !== 2;
  const batchWords = catalogBatchIds(catalogHistory, level, progress.batch, activeIds, preserveOpenedBatch)
    .flatMap(id => { const word = wordsById.get(id); return word ? [word] : []; });
  const learning = progress.phase === 'learn';
  const current = learning ? batchWords[progress.position] : wordsById.get(progress.review[progress.reviewIndex]);
  const difficult = levelWords.filter(word => {
    const card = progress.daily?.cards[word.id];
    return card ? card.marked && card.due <= day : progress.difficult[word.id];
  });
  const learned = levelWords.filter(word => progress.learned[word.id] || progress.daily?.cards[word.id]);
  const canAsk = (id: string) => hints.get(id)?.eligible === true;
  const todayTest = completedLessonTest(progress, day, canAsk);
  const pendingTests = progress.pending.map(batch => ({
    batch,
    ids: catalogBatchIds(catalogHistory, level, batch, activeIds)
      .filter(id => progress.difficult[id] && !progress.daily?.cards[id] && canAsk(id)),
  })).filter(test => test.ids.length);

  const pools = {
    all: levelWords.filter(word => canAsk(word.id)).map(word => word.id),
    learned: learned.filter(word => canAsk(word.id)).map(word => word.id),
    difficult: levelWords.filter(word => (progress.difficult[word.id] || progress.daily?.cards[word.id]?.marked) && canAsk(word.id)).map(word => word.id),
  };

  async function startQuiz(ids: string[], count: number, batch?: number, ordered = false) {
    if (quiz || progress.quizExplanation) { await resumeQuiz(); return; }
    const eligible = ids.filter(canAsk);
    const selected = (ordered ? eligible : shuffle(eligible)).slice(0, count);

    if (!selected.length) {
      setNotice('출제할 수 있는 단어가 없습니다.');
      return;
    }
    const saved = await mutate(() => ({
      ...progress,
      quiz: questionSet(selected, batch === undefined ? 'practice' : 'batch'), quizExplanation: undefined,
      pending: progress.pending.filter(index => index !== batch),
    }));
    if (saved) {
      setNotice('');
      setTestOpen('standalone');
      onTest();
    }
  }

  async function resumeQuiz() {
    if (!quiz && !progress.quizExplanation) return;
    // Keep saved question order and completed attempts; obsolete preview
    // phases in legacy sessions now open directly at the next question.
    if (quiz?.guided === 'preview' && !await mutate(() => ({ ...progress, quiz: { ...quiz, guided: 'recall' } }))) return;
    setNotice('');
    setTestOpen('standalone');
    onTest();
  }

  const startToday = !quiz && todayTest.ids.length ? () => void startQuiz(todayTest.ids, todayTest.ids.length, undefined, true) : undefined;

  async function checkAnswer(word: Word, answer: string, mode: AnswerMode = 'spelling'): Promise<Grade> {
    if (!session) return gradeJapanese(word, answer, mode, prefs.romaji);
    const response = await fetch('/api/grade', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ id: word.id, answer, mode, romaji: prefs.romaji }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '채점에 실패했습니다.');
    return result;
  }

  async function submitBatch(input: string, mode: AnswerMode, skip = false) {
    if (!quiz || !quizWord || feedback || (!skip && !input.trim())) return;
    let grade: Grade;
    const submittedDay = localDay();
    const saved = await mutate(async () => {
      grade = skip ? { correct: false, answer: expectedAnswer(quizWord, mode) } : await checkAnswer(quizWord, input, mode);
      return recordQuizAnswer(progress, scope, input, mode, grade, submittedDay);
    });
    if (saved && grade.correct) setFeedback({ guided: Boolean(quiz.guided), grade, input, word: quizWord, mode, index: quiz.index, count: quizIds.length, round: quiz.round, title });
  }

  async function classify(known: boolean) {
    const ids = batchWords.map(word => word.id);
    let complete = false;
    if (await mutate(() => {
      const date = localDay();
      const next = classifyWord(progress, ids, known, date);
      complete = progress.phase !== 'home' && next.phase === 'home';
      return finishWordbookLesson(progress, next, ids, date, canAsk);
    }, current ? { scope: 'batch', word: current.w, known } : undefined)) {
      if (complete) setTestOpen('batch');
    }
  }

  async function closeBatchFeedback() {
    if (!feedback || saving) return;
    if (explanation && !await mutate(() => acknowledgeExplanation(progress, scope))) return;
    setFeedback(undefined);
  }

  async function openWordbook() {
    if (saving || mutation.current) return;
    const run = progress.courses?.batch;
    if (run?.quiz || run?.explanation) { onBatch(); setTestOpen('batch'); return; }
    if (progress.phase === 'home' && batchWords.length &&
       !await mutate(() => ({ ...progress, phase: 'learn', batchCatalogVersion: 2 }))) return;
    setBatchPaused(false);
    onBatch();
  }

  function pauseTest() {
    setRatingUndo(undefined);
    setFeedback(undefined);
    setTestOpen(undefined);
    if (scope === 'batch') { setBatchPaused(true); onLibrary(); }
  }
  function showDailyCourse() {
    setResumeExplanation(false);
    setFeedback(undefined);
    onStudy?.();
    setTestOpen('daily');
  }
  function leaveOutcome() {
    pauseTest();

  }
  const wrapDailyMutation = (getNext: () => Promise<DailyProgress> | DailyProgress, rating?: Rating) =>
    mutate(async () => finishDailyLesson(progress, await getNext(), canAsk), rating && { ...rating, scope: 'daily' });

  async function undoRating() {
    if (!ratingUndo || ratingUndo.scope !== tab || ratingUndo.after !== progress || Date.now() >= ratingUndo.expires) return;
    // Remote undo goes through the same version-checked write as grading.
    // A local tab may have advanced separately: don't overwrite its newer session.
    if (await mutate(() => {
      if ((!client || !userId) && window.localStorage.getItem(localProgressKey + ':' + level) !==
          JSON.stringify({ version: 1, state: ratingUndo.after })) {
        throw new Error('다른 기기 또는 탭에서 학습 기록이 바뀌었습니다. 최신 기록을 불러와 주세요.');
      }
      return ratingUndo.before;
    })) {
      setFeedback(undefined);
      if (testOpen) {
        setTestOpen(undefined);
        if (ratingUndo.scope === 'daily') setResumeExplanation(true);
        else setBatchPaused(false);
      }
    }
  }

  const clash = error.startsWith('다른 기기');
  const disabled = saving || clash;
  const hint = quizWord && hints.get(quizWord.id)?.hint;
  const undoControl = ratingUndo && ratingUndo.scope === tab && ratingUndo.after === progress
    ? { word: ratingUndo.word, known: ratingUndo.known, disabled, onUndo: () => { void undoRating(); } } : null;

  const unitActions = { level, units, progress, words: wordsById, hints, busy: disabled, onFocus, mutate, check: checkAnswer };
  const unitPicker = (mode: UnitMode) => <UnitPicker key={mode} actions={unitActions} mode={mode} open={number => setUnit({number,mode})} />;

  return (
    <RatingUndoContext.Provider value={undoControl}>
      {error && <div className={syncStyles.exception} role="alert">
        <strong>{error}</strong>
        {error === retryWord && <span>같은 동작을 한 번 더 해 주세요.</span>}
        {clash && <button className="app-text-btn" type="button" onClick={reloadProgress}>최신 기록 불러오기</button>}
        {client && <button className="app-text-btn" type="button" onClick={onLocal}>이 기기 기록으로 공부하기</button>}
      </div>}
      {notice && <div className="message" role="status">{notice}<button className="link" onClick={() => setNotice('')}>닫기</button></div>}
      {unit ? <UnitLesson key={unit.mode + unit.number} actions={unitActions} {...unit} close={() => setUnit(undefined)} /> : testOpen ? (feedback || quizWord ? <RailBatchQuiz title={feedback?.title ?? title}
            guided={feedback?.guided ?? Boolean(quiz?.guided)} word={quizWord} feedback={feedback} index={quiz?.index ?? 0} count={quizIds.length} round={quiz?.round ?? 0}
            hint={hint} busy={disabled} onFocus={onFocus} onPause={pauseTest}
            onSubmit={submitBatch} onNext={closeBatchFeedback} /> :
        <VocabOutcome scope={scope} run={run} result={run ? run.result : progress.tests?.at(-1)} level={level} words={wordsById}
          onFocus={onFocus} onLeave={leaveOutcome} onRetry={scope === 'standalone' ? ids => { void startQuiz(ids, Math.min(ids.length, prefs.testSize), undefined, true); } : undefined} />)
        : tab === 'daily' ? <RailDaily level={level} words={dailyWords} archivedWords={archiveForLevel} progress={progress} busy={disabled} canReview={canAsk} mutate={wrapDailyMutation} onCourse={showDailyCourse} resumeExplanation={resumeExplanation} clearResume={setResumeExplanation} onPauseRating={() => setRatingUndo(undefined)} checkAnswer={checkAnswer} onFocus={onFocus} studyDays={studyDays} day={day} onTodayTest={startToday} /> : tab === 'library' ? <RailLibrary picker={unitPicker('cards')} level={level} words={dailyWords} progress={progress} onBatch={openWordbook} onFocus={onFocus} /> : tab === 'profile' ? <><RailProfile level={level} local={!client} showHistory={onHistory} />{accountPanel}{importPanel}</> : tab === 'history' ? <RailHistory level={level} words={levelWords} progress={progress} back={onProfile} /> : tab === 'test' ? (
          <RailTest picker={unitPicker('test')} level={level} pools={pools} today={todayTest} words={wordsById} saved={quiz} awaitingExplanation={Boolean(progress.quizExplanation)} last={progress.tests?.at(-1)} batches={pendingTests}
            busy={disabled} onStudy={onStudy} resumeCourse={progress.courses?.daily?.day === day && (progress.courses.daily.quiz || progress.courses.daily.explanation) ? () => { if (progress.daily?.session?.explanation) { setResumeExplanation(true); onStudy?.(); } else showDailyCourse(); } : undefined} resume={() => void resumeQuiz()}
            discard={() => { if (quiz?.kind === 'practice') void mutate(() => ({ ...progress, quiz: null, quizExplanation: undefined })); }}
            start={(ids, count, ordered) => startQuiz(ids, count, undefined, ordered)} startBatch={(ids, batch) => startQuiz(ids, ids.length, batch)} />
      ) : !batchPaused && progress.phase !== 'home' && current ? (
        <FocusSession onFocus={onFocus} onPause={() => { setBatchPaused(true); onLibrary(); }} busy={disabled}>
          <section className="lesson-screen" aria-label="묶음 카드 학습">
            <div className="lesson-top"><button type="button" className="lesson-close" disabled={disabled} aria-label="묶음 학습 잠시 멈추기" onClick={() => { setBatchPaused(true); onLibrary(); }}><RailIcon name="close" /></button>
              <strong>{learning ? `${progress.position + 1} / ${batchWords.length}` : `${progress.reviewIndex + 1} / ${progress.review.length}`}</strong></div>
            <VocabRecallCard key={`${progress.phase}:${learning ? progress.position : progress.reviewIndex}:${current.id}`}
              label={<div className="lesson-type"><RailIcon name="card" /> {learning ? '단어장 · 새 단어 카드' : '단어장 · 모르는 단어 다시 보기'}</div>}
              word={current} reviewing={!learning} busy={disabled} onRate={classify} />
          </section>
        </FocusSession>
      ) : (
        <>
          <div className="stats">
            <div><span>학습한 단어</span><strong>{learned.length}<small>개</small></strong></div>
            <div><span>오늘의 어려운 단어</span><strong>{difficult.length}<small>개</small></strong></div>
            <div><span>다음 학습</span><strong>{batchWords.length ? progress.batch + 1 : '완료'}{batchWords.length > 0 && <small>번째 묶음</small>}</strong></div>
          </div>
          <section className="panel">
            <h2>새 단어 카드 학습</h2>
            <p className="muted">처음에 모르는 단어만 2차 테스트에서 다시 만나요.</p>
            <button disabled={disabled || (!batchWords.length && progress.phase === 'home' && !progress.courses?.batch?.quiz && !progress.courses?.batch?.explanation)} onClick={() => {
              if (progress.courses?.batch?.quiz || progress.courses?.batch?.explanation) { setTestOpen('batch'); return; }
              if (progress.phase !== 'home') setBatchPaused(false);
              else void mutate(() => ({ ...progress, phase: 'learn', batchCatalogVersion: 2 })).then(saved => { if (saved) setBatchPaused(false); });
            }}>
              {progress.courses?.batch?.quiz || progress.courses?.batch?.explanation ? '묶음 2차 테스트 이어서' : progress.phase !== 'home' ? '이어서 카드 학습' : batchWords.length ? '카드 학습 시작' : '모든 단어 학습 완료'}
            </button>
          </section>
          <button type="button" className="app-text-btn" disabled={disabled} onClick={onTest}>
            {pendingTests.length ? '묶음 2차 테스트 보기' : '테스트 탭으로'} <RailIcon name="arrow" />
          </button>
        </>
      )}
    </RatingUndoContext.Provider>
  );
}
