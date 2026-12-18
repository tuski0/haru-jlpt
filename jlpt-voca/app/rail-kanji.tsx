'use client';

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { recordServerSave } from '../lib/sync-receipt';
import syncStyles from './sync-status.module.css';
import type { SupabaseClient } from '@supabase/supabase-js';
import { enqueueKanji, flushKanji, pendingKanji, pendingPrefix, readCloudKanji, saveCloudChange, type KanjiChange } from '../lib/joyo-cloud';
import catalog from '../jlpt-words.json';
import { KanjiLessonScreen } from './kanji-lesson';
import { buildReadingExamples, readingExampleFingerprint } from '../lib/joyo-recall';
import { readKanjiLesson, startKanjiLesson, type KanjiLesson, type KanjiMode } from '../lib/joyo-lesson';
import characters from '../lib/joyo-characters.json';
import school from '../lib/joyo-school-grades.json';
import { filterKanji, kanjiPageFor, koreanGloss, resumeBatch, type KanjiMarks, type KanjiReadings, type KoreanGlosses, type Mark, type MarkFilter } from '../lib/joyo';
import { kanjiKeys, loadKanjiMarks, writeKanjiMark } from '../lib/joyo-storage';
import { fetchDiagrams, jsonResource, StrokeOrder } from './kanji-details';
import { useStudySettings } from './study-settings';
import { RailIcon } from './rail-design';
import './rail-kanji.css';

const fetchReadings = jsonResource<KanjiReadings>('/joyo-readings.json');
const fetchOfficial = jsonResource<KanjiReadings>('/joyo-official-readings.json');
const fetchKorean = jsonResource<KoreanGlosses>('/joyo-ko.json');
const officialIndex: ReadonlySet<string> = new Set(characters);
const schoolKanji = new Set(Object.values(school).flatMap(group => [...group]));
const stages = [
  ...Object.values(school).map((group, i) => ({ label: `초등 ${i + 1}학년`, glyphs: [...group] })),
  { label: '나머지 상용한자', glyphs: characters.filter(char => !schoolKanji.has(char)) },
];
const stageOrder = stages.flatMap(stage => stage.glyphs);
let examples: ReturnType<typeof buildReadingExamples> | undefined;
const wordExamples = () => examples ??= buildReadingExamples(catalog.words, officialIndex);
const PAGE_SIZE = 30;
const labels = { all: '전체', new: '미학습', seen: '학습함', review: '다시 보기' } as const;
const filters = ['all', 'new', 'seen', 'review'] as const;
const markOptions = ['seen', 'review'] as const;
const none = {};
const plainReading = (value: string) => value.replace(/\./g, '').replace(/^-|-$/g, '');

type Resource<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; result: T };
function useResource<T>(fetcher: () => Promise<T>, enabled = true) {
  const [resource, setResource] = useState<Resource<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetcher().then(result => { if (active) setResource({ status: 'ready', result }); },
      () => { if (active) setResource({ status: 'error' }); });
    return () => { active = false; };
  }, [fetcher, enabled, attempt]);

  return [resource, () => { setResource({ status: 'loading' }); setAttempt(n => n + 1); }] as const;
}

type Cursor = { stage: number; page: number; glyph: string };

function parseCursor(text: string | null): Cursor | undefined {
  if (!text) return undefined;
  try {
    const item = JSON.parse(text) as Partial<Cursor> | null;
    if (!item || !Number.isInteger(item.stage) || !Number.isInteger(item.page) || typeof item.glyph !== 'string') return;
    const group = stages[item.stage]?.glyphs;
    const index = group?.indexOf(item.glyph) ?? -1;
    if (index !== -1) return item as Cursor;
  } catch { /* An invalid shortcut is not a study record. */ }
}

type DetailProps = {
  glyph: string;
  dictionary: Resource<KanjiReadings>;
  official: Resource<KanjiReadings>;
  korean: Resource<KoreanGlosses>;
  mark?: Mark;
  locked: boolean;
  toggle?: (mark: Mark) => void;
  retryReadings: () => void;
  retryOfficial: () => void;
  retryKorean: () => void;
  beforeStrokes?: ReactNode;
};

export default function RailKanji({ account, cloud, onFocus }: { account?: string; cloud?: SupabaseClient; onFocus: (focus: boolean) => void }) {
  const { prefs: { kanjiSize } } = useStudySettings();
  const keys = useMemo(() => kanjiKeys(account), [account]);
  const [marks, setMarks] = useState<KanjiMarks>({});
  const [accessible, setAccessible] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [syncIssue, setSyncIssue] = useState<'queued' | 'load-failed'>();
  const syncNow = useRef<(read: boolean) => void>(() => {});
  const [mode, setMode] = useState<'study' | 'lookup'>('study');
  const [stage, setStage] = useState(0);
  const [selection, setSelection] = useState<{ page: number; size: number }>();
  const [gradePage, setGradePage] = useState<number>();
  const [cursor, setCursor] = useState<Cursor>();
  const [lookupPage, setLookupPage] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<MarkFilter>('all');
  const [glyph, setGlyph] = useState('');
  const [drafts, setDrafts] = useState<Partial<Record<KanjiMode, KanjiLesson>>>({});
  const [openMode, setOpenMode] = useState<KanjiMode>();
  const run = openMode ? drafts[openMode] : undefined;
  const activeGlyph = run?.glyphs[run.index];
  const [announcement, setAnnouncement] = useState('');
  const [dictionary, retryReadings] = useResource(fetchReadings, Boolean(glyph || activeGlyph) || mode === 'lookup');
  const [official, retryOfficial] = useResource(fetchOfficial, Boolean(glyph || activeGlyph) || mode === 'lookup');
  const [korean, retryKorean] = useResource(fetchKorean);
  const modal = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const invoker = useRef<HTMLButtonElement>(null);
  const lookupHeading = useRef<HTMLHeadingElement>(null);
  const progressTitle = useId();

  useEffect(() => {
    const refresh = () => setMarks(loadKanjiMarks(window.localStorage, keys, officialIndex));
    try {
      refresh();
      const savedStage = window.localStorage.getItem(keys.stage);
      const previous = parseCursor(window.localStorage.getItem(keys.cursor));
      setCursor(previous);
      setDrafts(Object.fromEntries((['study', 'review', 'single'] as const).map(mode => [mode, readKanjiLesson(window.localStorage.getItem(keys.lesson + mode), mode, officialIndex)])));
      if (savedStage !== null && /^[0-6]$/.test(savedStage)) setStage(Number(savedStage));
      else if (previous) setStage(previous.stage);
      setAccessible(true);
    } catch {
      setStorageError('저장된 한자 기록을 읽지 못했어요. 브라우저 저장 설정을 확인해 주세요.');
    }

    const sync = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return;
      try {
        if (event.key === null || event.key === keys.legacy || event.key.startsWith(keys.prefix)) refresh();
        if (event.key === null || event.key === keys.cursor) setCursor(parseCursor(window.localStorage.getItem(keys.cursor)));
      } catch { setStorageError('다른 탭에 저장된 한자 기록을 확인하지 못했어요.'); }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [keys]);

  useEffect(() => {
    if (!account || !cloud) return;
    let active = true;
    let running = false;
    let requested = false;
    let shouldRead = false;
    const store = window.localStorage;
    async function work() {
      if (!active) return;
      const read = shouldRead;
      shouldRead = false;
      // A pending local change is never erased by an older download. Cache is
      // account-scoped; missing remote rows never erase old local-only marks.
      if (read) {
        const remote = await readCloudKanji(cloud!, account!, officialIndex);
        if (!active) return;
        const changed = new Set(pendingKanji(store, account!, officialIndex).map(item =>
          'glyph' in item.change ? item.change.glyph : 'stage' in item.change ? 'stage' : 'cursor'));
        const cached = loadKanjiMarks(store, keys, officialIndex);
        for (const [char, mark] of Object.entries(remote.marks)) {
          if (!changed.has(char) && (cached[char] ?? 'new') !== mark)
            writeKanjiMark(mark === 'new' ? undefined : mark, char, store, keys, officialIndex);
        }
        const pos = remote.position;
        if (pos && !changed.has('stage') && Number.isInteger(pos.stage) && pos.stage >= 0 && pos.stage < stages.length) {
          store.setItem(keys.stage, String(pos.stage)); setStage(pos.stage);
        }
        const remembered = parseCursor(JSON.stringify(pos?.cursor ?? null));
        if (remembered && !changed.has('cursor')) { store.setItem(keys.cursor, JSON.stringify(remembered)); setCursor(remembered); }
        setMarks(loadKanjiMarks(store, keys, officialIndex));
      }
      await flushKanji(store, account!, officialIndex, async change => {
        if (!active) throw new Error('Inactive account view');
        await saveCloudChange(cloud!, account!, change);
        recordServerSave(account!, 'kanji');
      });
      if (active) setSyncIssue(undefined);
    }
    function request(read: boolean) {
      if (!active) return;
      shouldRead ||= read;
      requested = true;
      if (running) return;
      running = true;
      void (async () => {
        while (active && requested) {
          requested = false;
          try {
            if (navigator.locks) await navigator.locks.request('haru-cloud-sync:' + account, work);
            else await work();
          } catch {
            if (!active) continue;
            let queued = false;
            try { queued = pendingKanji(store, account!, officialIndex).length > 0; }
            catch { /* Without a confirmed queue, don't claim a local backup. */ }
            setSyncIssue(queued ? 'queued' : 'load-failed');
          }
        }
        running = false;
      })();
    }
    syncNow.current = request;
    const retry = () => request(true);
    const visibility = () => { if (document.visibilityState === 'visible') retry(); };
    const storage = (e: StorageEvent) => { if (e.key?.startsWith(pendingPrefix(account)) && e.newValue) request(false); };
    retry();
    window.addEventListener('online', retry);
    window.addEventListener('focus', retry);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('storage', storage);
    return () => { active = false; syncNow.current = () => {}; window.removeEventListener('online', retry);
      window.removeEventListener('focus', retry); document.removeEventListener('visibilitychange', visibility); window.removeEventListener('storage', storage); };
  }, [account, cloud, keys]);

  function queue(change: KanjiChange) {
    if (!cloud || !account) return true;
    try {
      enqueueKanji(window.localStorage, account, change);
      syncNow.current(false);
    } catch {
      return false;
    }
    return true;
  }

  const readings = useMemo<KanjiReadings>(() => {
    const common = dictionary.status === 'ready' ? dictionary.result : none;
    const standard = official.status === 'ready' ? official.result : none;
    const union: KanjiReadings = {};
    for (const glyph of characters) union[glyph] = {
      on: [...(common[glyph]?.on ?? []), ...(standard[glyph]?.on ?? [])],
      kun: [...(common[glyph]?.kun ?? []), ...(standard[glyph]?.kun ?? [])],
    };
    return union;
  }, [dictionary, official]);
  const glosses: KoreanGlosses = korean.status === 'ready' ? korean.result : none;
  const results = useMemo(() => filterKanji(characters, readings, marks, filter, query, glosses),
    [readings, marks, filter, query, glosses]);
  const counts = useMemo(() => {
    const counts = { all: characters.length, new: characters.length, seen: 0, review: 0 };
    for (const mark of Object.values(marks)) if (mark) { counts.new--; counts[mark]++; }
    return counts;
  }, [marks]);
  const stageGlyphs = stages[stage].glyphs;
  const cursorPage = cursor?.stage === stage ? kanjiPageFor(stageGlyphs, cursor.glyph, kanjiSize) : undefined;
  const studyPage = (selection?.size === kanjiSize ? selection.page : undefined) ?? cursorPage ?? resumeBatch(stageGlyphs, marks, kanjiSize);
  const stepGlyphs = stageGlyphs.slice(studyPage * kanjiSize, (studyPage + 1) * kanjiSize);
  const pages = Math.ceil(stageGlyphs.length / kanjiSize);
  const gradePages = Math.ceil(stageGlyphs.length / PAGE_SIZE);
  const visibleGradePage = gradePage ?? (cursor?.stage === stage ? kanjiPageFor(stageGlyphs, cursor.glyph, PAGE_SIZE) : undefined) ?? 0;
  const gradeGlyphs = stageGlyphs.slice(visibleGradePage * PAGE_SIZE, (visibleGradePage + 1) * PAGE_SIZE);
  const first = stepGlyphs.find(glyph => !marks[glyph]) ?? stepGlyphs.find(glyph => marks[glyph] === 'review') ?? stepGlyphs[0];
  const seen = stageGlyphs.filter(glyph => marks[glyph] === 'seen').length;
  const revisit = stageGlyphs.filter(glyph => marks[glyph] === 'review').length;
  const activeCursor = cursor?.stage === stage && cursorPage === studyPage ? cursor : undefined;
  const catalogPages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const catalogPage = Math.min(lookupPage, catalogPages - 1);

  async function saveMark(target: string, decide: (current?: Mark) => Mark | undefined) {
    if (!accessible) return false;
    try {
      const storage = window.localStorage;
      function save() {
        const latest = loadKanjiMarks(storage, keys, officialIndex);
        const next = decide(latest[target]);
        writeKanjiMark(next, target, storage, keys, officialIndex);
        const accepted = queue({ glyph: target, mark: next ?? 'new' });
        setMarks(loadKanjiMarks(storage, keys, officialIndex));
        setStorageError(accepted ? '' : '이 기기에만 저장됐어요. 계정으로 보낼 변경을 기록하지 못했어요.');
        setAnnouncement(next ? `${labels[next]}로 표시했어요.` : '학습 표시를 지웠어요.');
      }
      // Only the same glyph needs serializing. A per-glyph key also keeps
      // unrelated progress safe in older browsers without Web Locks.
      if (navigator.locks) await navigator.locks.request(keys.prefix + target, save);
      else save();
      return true;
    } catch {
      setStorageError('이 브라우저에 학습 표시를 저장하지 못했어요.');
      return false;
    }
  }

  const reviewGlyphs = useMemo(() => stageOrder.filter(char => marks[char] === 'review'), [marks]);
  const reviewLength = drafts.review?.glyphs.length ?? Math.min(reviewGlyphs.length, kanjiSize);
  const pendingStudy = drafts.study?.stage === stage && (!selection ||
    kanjiPageFor(stageGlyphs, drafts.study.glyphs[drafts.study.index], kanjiSize) === studyPage) ? drafts.study : undefined;
  const continueGlyph = pendingStudy?.glyphs[pendingStudy.index] ?? activeCursor?.glyph;

  function saveCursor(next: Cursor) {
    if (cursor?.stage === next.stage && cursor.page === next.page && cursor.glyph === next.glyph) return true;
    try {
      window.localStorage.setItem(keys.cursor, JSON.stringify(next));
      setCursor(next);
      return queue({ cursor: next });
    } catch {
      setStorageError('이어 볼 한자를 저장하지 못했어요.');
      return false;
    }
  }

  function persistLesson(requested: KanjiLesson) {
    let next = requested;
    const passCard = run?.mode === next.mode && run.index === next.index && run.phase === 'card' && next.phase === 'question';
    if (next.phase === 'card' || next.phase === 'question') {
      const char = next.glyphs[next.index];
      const cards = wordExamples().get(char) ?? [];
      if (cards.length) {
        const storage = window.localStorage;
        const key = keys.lesson + 'examples:' + char;
        const fingerprint = readingExampleFingerprint(cards);
        try {
          const exposed = storage.getItem(key) === fingerprint;
          if (passCard && !exposed) storage.setItem(key, fingerprint);
          if (!passCard && !exposed && next.phase === 'question') {
            // An older paused quiz did not preview its examples. Keep its
            // question index, but show the missing material before resuming.
            next = { ...next, phase: 'card' };
          } else if (next.phase === 'card' && next.mode === 'review' && exposed) {
            next = { ...next, phase: 'question' };
          }
        } catch { /* Storage access is handled by the saved-draft write below. */ }
      }
    }
    try { window.localStorage.setItem(keys.lesson + next.mode, JSON.stringify(next)); }
    catch { setStorageError('이어갈 학습을 이 브라우저에 저장하지 못했어요. 저장 설정을 확인해 주세요.'); return false; }
    setDrafts(current => ({ ...current, [next.mode]: next }));
    if (next.mode === 'study' && next.index !== run?.index) {
      const nextGlyph = next.glyphs[next.index];
      if (!saveCursor({ stage: next.stage, page: next.page, glyph: nextGlyph }))
        setStorageError('학습은 이 기기에 저장됐어요. 계정의 이어 보기 위치는 저장하지 못했어요.');
    }
    if (next.index !== run?.index || next.phase !== run?.phase) window.scrollTo(0, 0);
    return true;
  }

  function openLesson(next: KanjiLesson) {
    if (!accessible || !next.glyphs.length || !persistLesson(next)) return;
    if (modal.current?.open) closeGlyph();
    setOpenMode(next.mode);
    onFocus(true);
  }

  function startBatch() {
    const start = Math.max(0, stepGlyphs.indexOf(continueGlyph ?? first));
    openLesson(pendingStudy ?? startKanjiLesson({ mode: 'study', stage, page: studyPage, size: kanjiSize, glyphs: stepGlyphs }, start));
  }

  function startMarkedReview() {
    openLesson(drafts.review ?? startKanjiLesson({ mode: 'review', stage, page: 0, size: kanjiSize,
      glyphs: reviewGlyphs.slice(0, kanjiSize), remaining: Math.max(0, reviewGlyphs.length - kanjiSize) }));
  }

  function startSingle(char: string) {
    const previous = drafts.single;
    openLesson(previous?.glyphs[0] === char ? previous : startKanjiLesson({ mode: 'single', stage, page: 0, size: 1, glyphs: [char] }, 0, 'question'));
  }

  function closeLesson() {
    if (!run) return;
    if (run.phase === 'result') {
      try {
        window.localStorage.removeItem(keys.lesson + run.mode);
        setDrafts(current => ({ ...current, [run.mode]: undefined }));
        if (run.mode === 'study') {
          const group = stages[run.stage].glyphs;
          const nextGlyph = group[group.indexOf(run.glyphs.at(-1)!) + 1];
          if (nextGlyph) saveCursor({ stage: run.stage, page: kanjiPageFor(group, nextGlyph, kanjiSize) ?? 0, glyph: nextGlyph });
          setSelection(undefined);
        }
      } catch { setStorageError('이 브라우저에 학습 완료 상태를 저장하지 못했어요.'); }
    }
    setOpenMode(undefined);
    onFocus(false);
    window.scrollTo(0, 0);
    window.requestAnimationFrame(() => {
      if (run.mode === 'single' && mode === 'lookup') search.current?.focus({ preventScroll: true });
      else document.querySelector<HTMLButtonElement>(run.mode === 'review' ? '.joyo-review-start' : '.joyo-plan .app-primary')?.focus({ preventScroll: true });
    });
  }

  function selectStage(next: number) {
    setStage(next);
    setSelection(undefined);
    setGradePage(undefined);
    try {
      window.localStorage.setItem(keys.stage, String(next));
      setStorageError(queue({ stage: next }) ? '' : '이 기기에만 저장됐어요. 계정으로 보낼 변경을 기록하지 못했어요.');
    }
    catch { setStorageError('선택한 학습 단계를 저장하지 못했어요.'); }
  }

  function openGlyph(next: string, trigger?: HTMLButtonElement) {
    if (trigger) invoker.current = trigger;
    setGlyph(next);
    setAnnouncement('');
    if (!modal.current?.open) modal.current?.showModal();
  }

  function closeGlyph() {
    setGlyph('');
    modal.current?.close();
  }

  function lookup(nextFilter: MarkFilter = 'all') {
    setMode('lookup');
    setFilter(nextFilter);
    setLookupPage(0);
    setQuery('');
    window.requestAnimationFrame(() => lookupHeading.current?.focus({ preventScroll: true }));
  }

  function tile(char: string, showGloss = false) {
    const gloss = showGloss && koreanGloss(char, glosses);
    const note = showGloss && glosses[char]?.usage === 'japanese-reference';
    return <li key={char}><button className="kanji-tile" type="button" data-mark={marks[char]} data-glyph={char}
      aria-haspopup="dialog" aria-label={[char, gloss, note && '일본 한자 참고', marks[char] && labels[marks[char]]].filter(Boolean).join(' · ')}
      onClick={event => openGlyph(char, event.currentTarget)}>
      <b lang="ja">{char}</b>
      {gloss && <small>{gloss}{note && <em> 참고</em>}</small>}
      {marks[char] && <RailIcon name={marks[char] === 'seen' ? 'check' : 'repeat'} />}
    </button></li>;
  }

  const syncException = syncIssue && <p className={syncStyles.exception} role="status">
    <span>{syncIssue === 'queued' ? '이 기기에 저장됨 · 연결되면 동기화' : '계정의 한자 진도를 불러오지 못했어요.'}</span>
    <button type="button" className="app-text-btn" onClick={() => syncNow.current(true)}>다시 연결하기</button>
  </p>;

  const resourceProps = { dictionary, official, korean, retryReadings, retryOfficial, retryKorean };
  if (run && activeGlyph) return <KanjiLessonScreen run={run} label={run.mode === 'review' ? '다시 볼 한자' : run.mode === 'single' ? '한자 읽기' : stages[run.stage].label}
    cards={wordExamples().get(activeGlyph) ?? []}
    studyCard={examples => <KanjiPanel key={activeGlyph} glyph={activeGlyph} locked={false} {...resourceProps} beforeStrokes={examples} />}
    notices={<>{syncException}{storageError && <p role="status" className="kanji-load-note">{storageError}</p>}</>}
    update={persistLesson} saveMark={(char, mark) => saveMark(char, () => mark)} close={closeLesson} />;

  return <div className="rail-kanji">
    <header className="view-intro workspace-intro">
      <span>학년별로 찾아보고, 원하는 분량만큼</span>
      <h1>한자 학습</h1>
    </header>
    {storageError && <p role="status" className="kanji-load-note">{storageError}</p>}

    {!glyph && syncException}

    {mode === 'study' ? <>
      <section className="app-sheet joyo-plan" aria-labelledby={progressTitle}>
        <label className="joyo-stage"><span>학습 단계</span>
          <select aria-label="한자 학습 단계" value={stage} onChange={event => selectStage(Number(event.target.value))}>
            {stages.map((group, i) => <option value={i} key={group.label}>{group.label} · {group.glyphs.length.toLocaleString('ko-KR')}자</option>)}
          </select>
        </label>
        <div className="section-split joyo-progress-head"><h2 id={progressTitle}>단계 진도</h2>
          <strong>학습함 {seen} / {stageGlyphs.length.toLocaleString('ko-KR')}자</strong>
        </div>
        <progress className="book-progress" value={seen} max={stageGlyphs.length} aria-labelledby={progressTitle} />
        {revisit > 0 && <p className="joyo-review-count">이 단계에서 다시 볼 한자 {revisit}자</p>}
        <div className="section-split joyo-batch-head">
          <h2>{studyPage === 0 ? '첫 묶음' : `${studyPage + 1}번째 묶음`}</h2>
          <span>{studyPage * kanjiSize + 1}–{studyPage * kanjiSize + stepGlyphs.length}번째 · {stepGlyphs.length}자</span>
        </div>
        <button type="button" className="app-primary" onClick={startBatch} disabled={!accessible}>
          {continueGlyph ? '이어서 공부하기' : '이 묶음 공부하기'}{continueGlyph && <b lang="ja">{continueGlyph}</b>} <RailIcon name="arrow" />
        </button>
        {pendingStudy && pendingStudy.size !== kanjiSize && <p className="kanji-load-note">진행 중인 묶음은 기존 {pendingStudy.glyphs.length}자로 이어져요.</p>}
        <div className="joyo-page-controls">
          <button className="app-text-btn" type="button" disabled={studyPage < 1} onClick={() => setSelection({ page: studyPage - 1, size: kanjiSize })}>이전 묶음</button>
          <span>{studyPage + 1} / {pages}</span>
          <button className="app-text-btn" type="button" disabled={studyPage + 1 >= pages} onClick={() => setSelection({ page: studyPage + 1, size: kanjiSize })}>다음 묶음</button>
        </div>
      </section>
      <div className="joyo-shortcuts">
        {!!counts.seen && <button className="simple-row-action" type="button" onClick={() => lookup('seen')}><span>공부한 한자 <b>{counts.seen}자</b></span><RailIcon name="check" /></button>}
        {!!counts.review && <button className="simple-row-action" type="button" onClick={() => lookup('review')}><span>다시 볼 한자 <b>{counts.review}자</b></span><RailIcon name="repeat" /></button>}
        {reviewLength > 0 && <button className="simple-row-action joyo-review-start" type="button" onClick={startMarkedReview} disabled={!accessible}>
          <span>{drafts.review ? '다시 볼 한자 이어서' : '다시 볼 한자만 시작'} <b>{reviewLength}자</b></span><RailIcon name="repeat" />
        </button>}
        {cursor && !continueGlyph && <button className="simple-row-action" type="button" onClick={() => {
          selectStage(cursor.stage);
          const group = stages[cursor.stage].glyphs;
          const page = kanjiPageFor(group, cursor.glyph, kanjiSize) ?? 0;
          const glyphs = group.slice(page * kanjiSize, (page + 1) * kanjiSize);
          openLesson(drafts.study?.stage === cursor.stage ? drafts.study : startKanjiLesson({ mode: 'study', stage: cursor.stage, page, size: kanjiSize, glyphs }, glyphs.indexOf(cursor.glyph)));
        }}><span>마지막으로 본 한자 <b lang="ja">{cursor.glyph}</b></span><RailIcon name="arrow" /></button>}
        <button className="simple-row-action" type="button" onClick={() => lookup()}><span>전체 목록 · 한자 검색</span><RailIcon name="search" /></button>
      </div>
      <section className="app-sheet joyo-grade-list" aria-label="학년별 한자 목록">
        <div className="section-split joyo-batch-head">
          <h2>{stages[stage].label} 목록</h2>
          <span>{visibleGradePage * PAGE_SIZE + 1}–{visibleGradePage * PAGE_SIZE + gradeGlyphs.length} / {stageGlyphs.length.toLocaleString('ko-KR')}자</span>
        </div>
        <ul className="kanji-grid joyo-lesson-grid" aria-label="이 단계의 한자">{gradeGlyphs.map(glyph => tile(glyph, true))}</ul>
        <div className="joyo-page-controls">
          <button className="app-text-btn" type="button" disabled={visibleGradePage < 1} onClick={() => setGradePage(visibleGradePage - 1)}>이전 목록</button>
          <span>{visibleGradePage + 1} / {gradePages}</span>
          <button className="app-text-btn" type="button" disabled={visibleGradePage + 1 >= gradePages} onClick={() => setGradePage(visibleGradePage + 1)}>다음 목록</button>
        </div>
      </section>
      <p className="learn-note">{stage < 6 ? '일본 문부과학성의 초등 학년별 배정 기준이에요.' : '초등 배정에 포함되지 않은 상용한자 1,110자예요.'}<br />묶음은 하루단어가 정한 순서예요.</p>
    </> : <>
      <div className="section-split joyo-lookup-header">
        <h2 ref={lookupHeading} tabIndex={-1}>한자 찾아보기</h2>
        <button className="app-text-btn" type="button" onClick={() => setMode('study')}>학습으로 돌아가기</button>
      </div>
      <section className="app-sheet kanji-shelf" aria-label="상용한자 찾아보기">
        {filter === 'review' && !query.trim() && reviewLength > 0 && <div className="joyo-review-intro">
          <button className="app-primary joyo-review-start" type="button" onClick={startMarkedReview} disabled={!accessible}>
            {drafts.review ? '다시 볼 한자 이어서' : '다시 볼 한자만 시작'} · {reviewLength}자
          </button>
        </div>}
        <div className="shelf-tools">
          <label htmlFor="joyo-query"><RailIcon name="search" /><span className="visually-hidden">한자, 일본어 읽기 또는 한국어 훈·음 검색</span></label>
          <input ref={search} id="joyo-query" type="search" placeholder="한자·가나·한국어 (水, みず, 물 수)" value={query} onChange={event => { setQuery(event.target.value); setLookupPage(0); }} />
        </div>
        <div className="kanji-filters" role="group" aria-label="한자 학습 상태">
          {filters.map(state => <button type="button" key={state} aria-pressed={filter === state} onClick={() => { setFilter(state); setLookupPage(0); }}>
            {labels[state]}<span>{counts[state].toLocaleString('ko-KR')}</span>
          </button>)}
        </div>
        {dictionary.status === 'error' && official.status === 'error' && <p className="kanji-load-note" role="status">
          일본어 읽기 자료를 불러오지 못했어요. 한자 자체는 검색할 수 있어요. <button className="app-text-btn" type="button" onClick={() => { retryReadings(); retryOfficial(); }}>다시 불러오기</button>
        </p>}
        <p className="kanji-result-count" role="status">{query.trim() ? '검색 결과' : '한자 목록'} {results.length.toLocaleString('ko-KR')}자</p>
        {results.length ? <>
          <ul className="kanji-grid" aria-label="상용한자 목록">{results.slice(catalogPage * PAGE_SIZE, (catalogPage + 1) * PAGE_SIZE).map(glyph => tile(glyph))}</ul>
          {catalogPages > 1 && <div className="joyo-page-controls">
            <button className="app-text-btn" type="button" disabled={catalogPage < 1} onClick={() => setLookupPage(catalogPage - 1)}>이전 페이지</button>
            <span>{catalogPage + 1} / {catalogPages}</span>
            <button className="app-text-btn" type="button" disabled={catalogPage + 1 >= catalogPages} onClick={() => setLookupPage(catalogPage + 1)}>다음 페이지</button>
          </div>}
        </> : <div className="kanji-empty">
          <b>{query.trim() ? '일치하는 한자가 없어요.' : `${labels[filter]}로 표시한 한자가 아직 없어요.`}</b>
          <p>{query.trim() ? '다른 글자나 읽기로 검색하거나 학습 상태를 바꿔 보세요.' : '전체 목록의 한자를 눌러 학습 상태를 표시할 수 있어요.'}</p>
          {filter !== 'all' && <button className="app-text-btn" type="button" onClick={() => setFilter('all')}>전체 보기</button>}
        </div>}
      </section>
    </>}

    <dialog className="kanji-dialog" aria-label="한자 상세" ref={modal} onClose={() => {
      if (modal.current?.open) return;
      setGlyph('');
      if (invoker.current?.isConnected) invoker.current.focus({ preventScroll: true });
      else search.current?.focus({ preventScroll: true });
    }} onClick={event => { if (event.currentTarget === event.target) closeGlyph(); }}>
      <div className="kanji-dialog-in">
        <div className="kanji-dialog-top">
          <span>상용한자</span><button className="settings-trigger" type="button" aria-label="한자 상세 닫기" onClick={closeGlyph}><RailIcon name="close" /></button>
        </div>
        {glyph && <KanjiPanel key={glyph} glyph={glyph} {...resourceProps}
          mark={marks[glyph]} locked={!accessible} toggle={mark => void saveMark(glyph, current => current === mark ? undefined : mark)} />}
        {glyph && wordExamples().has(glyph) && <button className="app-primary joyo-recall-start" type="button" disabled={!accessible}
          onClick={() => startSingle(glyph)}>{drafts.single?.glyphs[0] === glyph ? '읽기 테스트 이어서' : '단어로 읽기 연습'}</button>}
        <span className="visually-hidden" role="status">{announcement}</span>
        {glyph && syncException}
        {storageError && <p role="status" className="kanji-load-note">{storageError}</p>}
      </div>
    </dialog>
  </div>;
}

function ReadingLines({ entry }: { entry?: KanjiReadings[string] }) {
  return <dl>
    {(['on', 'kun'] as const).map((type, i) => <div key={type}>
      <dt>{i === 0 ? '음독' : '훈독'}</dt>
      {entry?.[type]?.length ? <dd lang="ja">{[...new Set(entry[type].map(plainReading))].join(' ・ ')}</dd> : <dd className="no-reading">등록된 읽기 없음</dd>}
    </div>)}
  </dl>;
}

function KanjiPanel({ glyph, dictionary, official, korean, mark, locked, toggle, retryReadings, retryOfficial, retryKorean, beforeStrokes }: DetailProps) {
  const [diagrams, retryDiagrams] = useResource(fetchDiagrams);
  const diagram = diagrams.status === 'ready' ? diagrams.result[glyph] : null;
  const total = diagram?.paths.length ?? 0;
  const common = dictionary.status === 'ready' ? dictionary.result[glyph] : undefined;
  const standard = official.status === 'ready' ? official.result[glyph] : undefined;
  const gloss = korean.status === 'ready' ? koreanGloss(glyph, korean.result) : '';
  const reference = korean.status === 'ready' && korean.result[glyph]?.usage === 'japanese-reference';
  const extra = standard && common ? {
    on: common.on?.filter(r => !standard.on?.map(plainReading).includes(plainReading(r))),
    kun: common.kun?.filter(r => !standard.kun?.map(plainReading).includes(plainReading(r))),
  } : undefined;

  return <>
    <div className="kanji-card">
      <div className="joyo-glyph-block">
        <h2 className="kanji-large" lang="ja">{glyph}</h2>
        {gloss ? <p className="joyo-korean"><span>한국어 훈·음</span><strong>{gloss}</strong>{reference && <em>일본 한자 참고</em>}</p>
          : korean.status === 'loading' ? <p className="joyo-korean" role="status">훈·음 불러오는 중…</p>
          : korean.status === 'error' ? <button type="button" className="app-text-btn joyo-korean" onClick={retryKorean}>훈·음 다시 불러오기</button>
          : <p className="joyo-korean">한국어 훈·음 자료 없음</p>}
      </div>
      <div className="kanji-readings">
        <p className="kanji-reading-label">{standard ? '일본어 · 상용표 읽기' : common ? '일본어 · 사전 읽기' : '일본어 읽기'}</p>
        {standard || common ? <ReadingLines entry={standard ?? common} /> : official.status === 'loading' || dictionary.status === 'loading'
          ? <p role="status">읽기 자료 불러오는 중…</p> : <p>읽기 자료를 불러오지 못했어요.</p>}
        {official.status === 'error' && <button className="app-text-btn" type="button" onClick={() => { retryOfficial(); if (!common) retryReadings(); }}>읽기 다시 불러오기</button>}
        {!!(extra?.on?.length || extra?.kun?.length) && <details className="kanji-extra-readings">
          <summary>사전 추가 읽기</summary><ReadingLines entry={extra} />
        </details>}
      </div>
    </div>
    {toggle && <div className="kanji-mark" role="group" aria-label="이 한자 학습 상태">
      {markOptions.map(status => <button key={status} type="button" disabled={locked} aria-pressed={mark === status} onClick={() => toggle(status)}>
        <RailIcon name={status === 'seen' ? 'check' : 'repeat'} />{labels[status]}{mark === status && <span className="visually-hidden"> (선택 해제할 수 있음)</span>}
      </button>)}
    </div>}
    {beforeStrokes}
    <section className="joyo-strokes" aria-label="획순">
      <div className="section-split"><h3>획순</h3>{total > 0 && <b>그림 기준 {total}획</b>}</div>
      {diagram && total > 0 ? <StrokeOrder glyph={glyph} diagram={diagram} />
        : diagrams.status === 'loading' ? <p role="status">획순 불러오는 중…</p>
        : diagrams.status === 'error' ? <>
          <p role="status">획순 자료를 불러오지 못했어요. 읽기는 그대로 볼 수 있어요.</p>
          <button className="app-text-btn" type="button" onClick={retryDiagrams}>획순 다시 불러오기</button>
        </> : <p>이 글자의 획순 그림은 제공되지 않아요.</p>}
    </section>

  </>;
}
