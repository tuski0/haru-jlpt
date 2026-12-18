'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import characters from '../lib/joyo-characters.json';
import { changeKanjiMark, filterKanji, readKanjiMarks, type KanjiMarks, type KanjiReadings, type Mark, type MarkFilter } from '../lib/joyo';
import { fetchDiagrams, jsonResource, StrokeOrder, type Diagrams } from './kanji-details';
import { RailIcon } from './rail-design';
import './rail-kanji.css';

const fetchReadings = jsonResource<KanjiReadings>('/joyo-readings.json');
const officialIndex: ReadonlySet<string> = new Set(characters);
const PAGE_SIZE = 60;
const labels = { all: '전체', new: '미학습', seen: '학습함', review: '다시 보기' } as const;
const filters = ['all', 'new', 'seen', 'review'] as const;
const markOptions = ['seen', 'review'] as const;
const none: KanjiReadings = {};
const plainReading = (value: string) => value.replace(/\./g, '').replace(/^-|-$/g, '');
type Resource<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; result: T };
type DetailProps = { glyph: string; reading?: KanjiReadings[string]; loading: boolean; error: boolean; marks: KanjiMarks; locked: boolean; toggle: (mark: Mark) => void; retryReadings: () => void };

export default function RailKanji({ account }: { account?: string }) {
  const storageKey = `haru-jlpt-kanji-progress-v1:${account ?? 'local'}`;
  const [marks, setMarks] = useState<KanjiMarks>({});
  const [accessible, setAccessible] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [readings, setReadings] = useState<Resource<KanjiReadings>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<MarkFilter>('all');
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [glyph, setGlyph] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const modal = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const invoker = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    try {
      setMarks(readKanjiMarks(window.localStorage.getItem(storageKey), officialIndex));
      setAccessible(true);
    } catch {
      setStorageError('저장된 한자 기록을 읽지 못했어요. 이 브라우저의 저장 설정을 확인해 주세요.');
    }
  }, [storageKey]);

  useEffect(() => {
    let active = true;
    fetchReadings().then(result => { if (active) setReadings({ status: 'ready', result }); },
      () => { if (active) setReadings({ status: 'error' }); });
    return () => { active = false; };
  }, [attempt]);

  const dictionary = readings.status === 'ready' ? readings.result : none;
  const results = useMemo(() => filterKanji(characters, dictionary, marks, filter, query), [dictionary, marks, filter, query]);
  const counts = useMemo(() => {
    const counts = { all: characters.length, new: characters.length, seen: 0, review: 0 };
    for (const mark of Object.values(marks)) if (mark) {
      counts.new--; counts[mark]++;
    }
    return counts;
  }, [marks]);

  function setSearch(value: string) {
    setQuery(value);
    setVisible(PAGE_SIZE);
  }

  function toggle(mark: Mark) {
    if (!accessible || !glyph) return;
    const next = changeKanjiMark(marks, glyph, mark);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      setMarks(next);
      setStorageError('');
      setAnnouncement(next[glyph] ? `${labels[next[glyph]]}로 표시했어요.` : '학습 표시를 지웠어요.');
    } catch {
      setStorageError('이 브라우저에 학습 표시를 저장하지 못했어요.');
    }
  }

  function retryReadings() {
    setReadings({ status: 'loading' });
    setAttempt(n => n + 1);
  }

  return <div className="rail-kanji">
    <header className="view-intro workspace-intro">
      <span>일본 문화청 상용한자 · 급수 공통</span>
      <h1>한자 익히기</h1>
    </header>
    <section className="app-sheet kanji-shelf" aria-label="상용한자 찾아보기">
      <div className="shelf-tools">
        <label htmlFor="joyo-query"><RailIcon name="search" /><span className="visually-hidden">한자 또는 가나 읽기 검색</span></label>
        <input ref={search} id="joyo-query" type="search" placeholder="한자 또는 읽기 (例: 水, みず)" value={query} onChange={event => setSearch(event.target.value)} />
      </div>
      <div className="kanji-filters" role="group" aria-label="한자 학습 상태">
        {filters.map(state => <button type="button" key={state} aria-pressed={filter === state} onClick={() => { setFilter(state); setVisible(PAGE_SIZE); }}>
          {labels[state]}<span>{counts[state].toLocaleString('ko-KR')}</span>
        </button>)}
      </div>
      {storageError && <p role="status" className="kanji-load-note">{storageError}</p>}
      {readings.status === 'error' && <p className="kanji-load-note" role="status">
        읽기 자료를 불러오지 못했어요. 한자 자체는 검색할 수 있어요. <button className="app-text-btn" type="button" onClick={retryReadings}>다시 불러오기</button>
      </p>}
      <p className="kanji-result-count" role="status">
        {query.trim() && readings.status === 'loading' ? '읽기 자료 불러오는 중…' : query.trim()
          ? `검색 결과 ${results.length.toLocaleString('ko-KR')}자`
          : `${results.length.toLocaleString('ko-KR')}자 중 ${Math.min(results.length, visible)}자 표시`}
      </p>
      {results.length ? <ul className="kanji-grid" aria-label="상용한자 목록">
        {results.slice(0, visible).map(char => <li key={char}>
          <button className="kanji-tile" type="button" data-mark={marks[char]} data-glyph={char}
            aria-haspopup="dialog" aria-label={marks[char] ? `${char} · ${labels[marks[char]]}` : char}
            onClick={event => {
              invoker.current = event.currentTarget;
              setGlyph(char);
              setAnnouncement('');
              modal.current?.showModal();
            }}>
            <b lang="ja">{char}</b>
            {marks[char] && <RailIcon name={marks[char] === 'seen' ? 'check' : 'repeat'} />}
          </button>
        </li>)}
      </ul> : !(query.trim() && readings.status === 'loading') && <div className="kanji-empty">
        <b>{query.trim() ? '일치하는 한자가 없어요.' : `${labels[filter]}로 표시한 한자가 아직 없어요.`}</b>
        <p>{query.trim() ? '다른 글자나 가나로 검색하거나 학습 상태를 바꿔 보세요.' : '전체 목록에서 한자를 눌러 학습 상태를 표시할 수 있어요.'}</p>
        {filter !== 'all' && <button className="app-text-btn" type="button" onClick={() => setFilter('all')}>전체 보기</button>}
      </div>}
      {visible < results.length && <button type="button" className="rail-secondary shelf-more" onClick={() => setVisible(n => n + PAGE_SIZE)}>
        한자 {Math.min(PAGE_SIZE, results.length - visible)}자 더 보기
      </button>}
    </section>
    <p className="learn-note"><RailIcon name="card" />한자를 눌러 읽기와 획순을 확인하세요.</p>

    <dialog className="kanji-dialog" aria-label="한자 상세" ref={modal} onClose={() => {
      setGlyph('');
      if (invoker.current?.isConnected) invoker.current.focus({ preventScroll: true });
      else search.current?.focus({ preventScroll: true });
    }} onClick={event => { if (event.currentTarget === event.target) modal.current?.close(); }}>
      <div className="kanji-dialog-in">
        <div className="kanji-dialog-top">
          <span>상용한자</span><button className="settings-trigger" type="button" aria-label="한자 상세 닫기" onClick={() => modal.current?.close()}><RailIcon name="close" /></button>
        </div>
        {glyph && <KanjiPanel key={glyph} glyph={glyph} reading={dictionary[glyph]} loading={readings.status === 'loading'} error={readings.status === 'error'} marks={marks} locked={!accessible} toggle={toggle} retryReadings={retryReadings} />}
        <span className="visually-hidden" role="status">{announcement}</span>
        {storageError && <p role="status" className="kanji-load-note">{storageError}</p>}
      </div>
    </dialog>
  </div>;
}

function KanjiPanel({ glyph, reading, loading, error, marks, locked, toggle, retryReadings }: DetailProps) {
  const [diagrams, setDiagrams] = useState<Resource<Diagrams>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    fetchDiagrams().then(result => { if (active) setDiagrams({ status: 'ready', result }); },
      () => { if (active) setDiagrams({ status: 'error' }); });
    return () => { active = false; };
  }, [attempt]);

  const diagram = diagrams.status === 'ready' ? diagrams.result[glyph] : null;
  const total = diagram?.paths.length ?? 0;

  return <>
    <div className="kanji-card">
      <h2 className="kanji-large" lang="ja">{glyph}</h2>
      <div className="kanji-readings">
        {loading ? <p role="status">읽기 자료 불러오는 중…</p> : error ? <>
          <p role="status">읽기 자료를 불러오지 못했어요.</p>
          <button className="app-text-btn" type="button" onClick={retryReadings}>읽기 다시 불러오기</button>
        </> : <dl>
          {(['on', 'kun'] as const).map((type, i) => <div key={type}>
            <dt>{i === 0 ? '음독' : '훈독'}</dt>
            {reading?.[type]?.length ? <dd lang="ja">{[...new Set(reading[type].map(plainReading))].join(' ・ ')}</dd> : <dd className="no-reading">등록된 읽기 없음</dd>}
          </div>)}
        </dl>}
      </div>
    </div>
    <div className="kanji-mark" role="group" aria-label="이 한자 학습 상태">
      {markOptions.map(mark => <button key={mark} type="button" disabled={locked} aria-pressed={marks[glyph] === mark} onClick={() => toggle(mark)}>
        <RailIcon name={mark === 'seen' ? 'check' : 'repeat'} />{labels[mark]}{marks[glyph] === mark && <span className="visually-hidden"> (선택 해제할 수 있음)</span>}
      </button>)}
    </div>
    <section className="joyo-strokes" aria-label="획순">
      <div className="section-split"><h3>획순</h3>{total > 0 && <b>그림 기준 {total}획</b>}</div>
      {diagram && total > 0 ? <StrokeOrder glyph={glyph} diagram={diagram} />
        : diagrams.status === 'loading' ? <p role="status">획순 불러오는 중…</p>
        : diagrams.status === 'error' ? <>
          <p role="status">획순 자료를 불러오지 못했어요. 읽기는 그대로 볼 수 있어요.</p>
          <button className="app-text-btn" type="button" onClick={() => {
            setDiagrams({ status: 'loading' }); setAttempt(n => n + 1);
          }}>획순 다시 불러오기</button>
        </> : <p>이 글자의 획순 그림은 제공되지 않아요.</p>}
    </section>
  </>;
}
