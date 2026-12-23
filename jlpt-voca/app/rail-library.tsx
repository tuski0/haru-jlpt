'use client';


import { useMemo, useRef, useState } from 'react';
import { dailyStreak, localDay, MASTERY_STEP, type DailyProgress } from '../lib/daily';
import { buildWordSearchForms, displayedMeaning, displayedReading, type Level, type Word } from '../lib/vocabulary';
import { previewReading, isKanaReading } from '../lib/japanese';
import { buildSpellingIndex, lookupSpellings } from '../lib/spelling-candidates';
import { useStudySettings } from './study-settings';
import { WordIssueLink } from './answer-feedback';
import SpellingChoices from './spelling-choices';
import { legacyUrl, RailIcon } from './rail-design';
import { StationHeading } from './station-heading';
import FilteredCardPractice from './filtered-card-practice';

const PAGE_SIZE = 30;
const normalizeSearch = (value: string) => value
  .normalize('NFKC')
  .replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60))
  .toLowerCase()
  .trim();

const filters = [
  { id: 'all', label: '전체' }, { id: 'learned', label: '학습한 단어' }, { id: 'difficult', label: '어려운 단어' },
] as const;

export function RailLibrary({ level, words, progress, onBatch, onFocus, picker }: { level: Level; words: Word[]; progress: DailyProgress; picker: React.ReactNode; onBatch: () => void; onFocus: (active: boolean) => void }) {
  const [query, setQuery] = useState('');
  const [composing, setComposing] = useState(false);
  const [selected, setSelected] = useState(false);
  const { prefs } = useStudySettings();
  const field = useRef<HTMLInputElement>(null);
  const index = useMemo(() => buildSpellingIndex(words), [words]);
  const searchForms = useMemo(() => buildWordSearchForms(words), [words]);
  const draft = prefs.romaji && !composing && !selected && /[a-z]/i.test(query.normalize('NFKC')) ? previewReading(query) : undefined;
  const reading = draft?.complete ? draft.kana : !draft && !composing && isKanaReading(query) ? query : '';
  const candidates = prefs.romaji && !selected && reading ? lookupSpellings(index, reading).filter(form => form !== query && form !== reading) : [];
  function changeQuery(value: string, picked = false) {
    setSelected(picked); setQuery(value); setPage(0); setRevealed(undefined);
  }
  const [filter, setFilter] = useState<(typeof filters)[number]['id']>('all');
  const [page, setPage] = useState(0);
  const [practice, setPractice] = useState<Word[] | null>(null);
  const practiceButton = useRef<HTMLButtonElement>(null);
  const listHeading = useRef<HTMLDivElement>(null);
  const [hideMeanings, setHideMeanings] = useState(false);
  const [revealed, setRevealed] = useState<string>();
  const needle = normalizeSearch(query);
  const kanaNeedle = draft?.complete ? normalizeSearch(draft.kana) : '';
  const results = useMemo(() => words.filter(word => {
    const card = progress.daily?.cards[word.id];
    if (filter === 'learned' && !card && !progress.learned[word.id]) return false;
    if (filter === 'difficult' && !card?.marked && !progress.difficult[word.id]) return false;
    return !needle || searchForms(word)
      .some(field => {
        const normalized = normalizeSearch(field);
        return normalized.includes(needle) || Boolean(kanaNeedle && normalized.includes(kanaNeedle));
      });
  }), [filter, needle, kanaNeedle, progress, searchForms, words]);

  const pages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages - 1);
  const startIndex = currentPage * PAGE_SIZE;
  const counts = useMemo(() => {
    const result = { all: words.length, learned: 0, difficult: 0 };
    for (const word of words) {
      if (progress.daily?.cards[word.id] || progress.learned[word.id]) result.learned++;
      if (progress.daily?.cards[word.id]?.marked || progress.difficult[word.id]) result.difficult++;
    }
    return result;
  }, [words, progress]);
  function turnPage(next: number) {
    setPage(next); setRevealed(undefined);
    requestAnimationFrame(() => listHeading.current?.focus());
  }
  if (practice) return <FilteredCardPractice words={practice} onFocus={onFocus} close={() => {
    setPractice(null);
    requestAnimationFrame(() => (practiceButton.current ?? listHeading.current)?.focus());
  }} />;
  return <div className="rail-library station-workspace">
    <StationHeading number="03" name={`${level} · ${words.length.toLocaleString('ko-KR')}개`} title="단어장">
      {filter !== 'difficult' && (progress.phase !== 'home' || progress.courses?.batch?.quiz || progress.courses?.batch?.explanation) && <button type="button" className="shelf-batch-shortcut" onClick={onBatch}>
        <span><RailIcon name="layers" />30개 묶음 학습</span>
        <strong>{progress.phase !== 'home' || progress.courses?.batch?.quiz || progress.courses?.batch?.explanation ? '학습 이어가기' : '카드 학습 시작'} <RailIcon name="arrow" /></strong>
      </button>}
    </StationHeading>
    {picker}
    <section id="word-search-section" tabIndex={-1} className="app-sheet word-shelf" aria-label="단어 검색과 목록">
      <div className="shelf-tools">
        <label htmlFor="rail-word-search"><RailIcon name="search" /><span className="visually-hidden">단어 검색</span></label>
        <input ref={field} id="rail-word-search" type="search" value={query} placeholder="한국어 · 일본어 · 영문 발음"
          autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          onCompositionStart={() => setComposing(true)} onCompositionEnd={event => {
            setComposing(false); changeQuery(event.currentTarget.value);
          }} onChange={event => changeQuery(event.target.value)} />
      </div>
      {draft?.complete && <div className="kana-preview shelf-kana"><span>가나 검색</span><output htmlFor="rail-word-search" lang="ja">{draft.kana}</output></div>}
      <SpellingChoices forms={candidates} plainKana={draft?.complete ? draft.kana : ''} select={form => {
        changeQuery(form, true); field.current?.focus({ preventScroll: true });
      }} />
      <div className="filter-chips" role="group" aria-label="학습 상태">
        {filters.map(item => <button type="button" key={item.id} aria-pressed={filter === item.id} onClick={() => {
          setRevealed(undefined); setFilter(item.id); setPage(0);
        }}>{item.label}<span className="filter-tally">{counts[item.id].toLocaleString('ko-KR')}</span></button>)}
      </div>
      {filter === 'difficult' && results.length > 0 && <div className="shelf-filtered-practice">
        <button type="button" ref={practiceButton} className="app-primary" onClick={() => setPractice(results)}>
          <RailIcon name="card" /> {needle ? '검색한 단어' : '어려운 단어'} {results.length.toLocaleString('ko-KR')}개 카드로 복습
        </button>
        <small>자유 복습은 진도와 복습 일정을 바꾸지 않아요.</small>
      </div>}
      <div className="section-split shelf-summary" ref={listHeading} tabIndex={-1}>
        <div className="shelf-ranges">
          <div className="shelf-count" role="status">{results.length.toLocaleString('ko-KR')}개 {needle ? '검색 결과' : '단어'}</div>
          {pages > 1 && <label><span className="visually-hidden">단어 목록 범위</span><select value={currentPage} onChange={event => turnPage(Number(event.target.value))}>
            {Array.from({ length: pages }, (_, n) => <option key={n} value={n}>{n * PAGE_SIZE + 1}–{Math.min((n + 1) * PAGE_SIZE, results.length)}번째</option>)}
          </select></label>}
        </div>
        <button className="app-text-btn" type="button" aria-pressed={hideMeanings} onClick={() => {
          setRevealed(undefined); setHideMeanings(!hideMeanings);
        }}>{hideMeanings ? '뜻 모두 보기' : '뜻 가리기'}</button>
      </div>
      {results.length ? <ul className="new-shelf-list" aria-label="단어 목록">
        {results.slice(startIndex, startIndex + PAGE_SIZE).map(word => <li className="shelf-row shelf-word" key={word.id}>
          <div><strong lang="ja">{word.w}</strong>{displayedReading(word) !== word.w && <small lang="ja">{displayedReading(word)}</small>}
            {(progress.difficult[word.id] || progress.daily?.cards[word.id]?.marked) && <em className="shelf-word-flag">어려운 단어</em>}</div>
          {hideMeanings ? <button className="meaning-mask" type="button" aria-expanded={revealed === word.id}
            aria-label={revealed === word.id ? displayedMeaning(word) + ' · 다시 가리기' : word.w + ' 뜻 보기'}
            onClick={() => setRevealed(revealed === word.id ? undefined : word.id)}>{revealed === word.id ? displayedMeaning(word) : '뜻 보기'}</button>
            : <span>{displayedMeaning(word)}</span>}
        </li>)}
      </ul> : <p className="shelf-empty">{needle ? '검색 결과가 없어요. 다른 단어나 읽기로 찾아보세요.' : '이 조건에 해당하는 단어가 아직 없어요.'}</p>}
      {needle && results.length === 1 && <WordIssueLink word={results[0]} />}
      {pages > 1 && <nav className="shelf-pagination" aria-label="단어 목록 페이지">
        <button type="button" disabled={!currentPage} onClick={() => turnPage(currentPage - 1)}>이전</button>
        <span aria-live="polite">{currentPage + 1} / {pages}</span>
        <button type="button" disabled={currentPage + 1 >= pages} onClick={() => turnPage(currentPage + 1)}>다음</button>
      </nav>}
    </section>
    <div className="shelf-extras">
      <a href={legacyUrl} target="_blank" rel="noopener noreferrer">기존 단어장</a></div>
  </div>;
}

function formatDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return `${year}년 ${month}월 ${date}일`;
}

export function RailHistory({ level, words, progress, back }: { level: Level; words: Word[]; progress: DailyProgress; back: () => void }) {
  const history = progress.daily?.history ?? [];
  const recent = history.slice(-10).reverse();
  const cards = progress.daily?.cards ?? {};
  const seen = words.filter(word => cards[word.id] || progress.learned[word.id]).length;
  const mastered = words.filter(word => (cards[word.id]?.step ?? 0) >= MASTERY_STEP).length;
  const streak = dailyStreak(progress, localDay());
  return <div className="rail-history station-workspace">
    <header className="view-intro">
      <button className="app-text-btn" onClick={back} type="button">← 마이페이지로 돌아가기</button>
      <span>{level} · 학습 현황</span>
      <h1>학습 기록</h1>

    </header>
    <section className="app-sheet" aria-labelledby="rail-record-heading">
      <div className="section-split"><h2 id="rail-record-heading">단어장 진도</h2><strong>{seen} / {words.length.toLocaleString('ko-KR')}</strong></div>
      <progress className="book-progress" aria-labelledby="rail-record-heading" value={seen} max={words.length} />
      <dl className="record-stats">
        <div><dt>남은 단어</dt><dd>{(words.length - seen).toLocaleString('ko-KR')}개</dd></div>
        <div><dt>암기 완료</dt><dd>{mastered.toLocaleString('ko-KR')}개</dd></div>
        <div><dt>이 급수 연속 학습</dt><dd>{streak}일</dd></div>
      </dl>
      <p>간격을 두고 세 번 복습에 성공하면 ‘암기 완료’로 기록돼요.</p>
    </section>
    {!!progress.tests?.length && <section className="app-sheet" aria-labelledby="recent-tests">
      <h2 id="recent-tests">타이핑 테스트</h2>
      <ul className="history-list">{progress.tests.slice(-5).reverse().map((test, index) =>
        <li className="shelf-row" key={index}><time dateTime={test.day}>{formatDay(test.day)}</time><span>{test.correct} / {test.total} 정답{!!test.recovered && <small>다시 써서 {test.recovered}개 더 성공</small>}</span></li>
      )}</ul>
    </section>}
    <section className="app-sheet" aria-labelledby="rail-recent-heading">
      <h2 id="rail-recent-heading">최근 학습</h2>
      {recent.length ? <ul className="history-list">
        {recent.map((result, index) => <li className="shelf-row" key={`${result.day}-${index}`}>
          <div><time dateTime={result.day}>{formatDay(result.day)}</time><small>새 단어 {result.fresh}개{result.unitCards ? ` · 회차 카드 ${result.unitCards}개` : ''}{result.typed ? ` · 타이핑 ${result.typed}문항` : ''}{result.cardReviews ? ` · 복습 카드 ${result.cardReviews}개` : ''}</small></div>
          <span>{result.reviewed ? `복습 ${result.correct} / ${result.reviewed} 정답` : '퀴즈 없음'}</span>
        </li>)}
      </ul> : <p>아직 학습 기록이 없어요. 카드를 분류하거나 답을 제출하면 공부한 날짜에 기록돼요.</p>}
    </section>
  </div>;
}
