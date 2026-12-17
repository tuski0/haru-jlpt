'use client';

import { useMemo, useState } from 'react';
import { dailyStreak, localDay, MASTERY_STEP, type DailyCard, type DailyProgress } from '../lib/daily';
import type { Level, Word } from '../lib/vocabulary';
import { legacyUrl, RailIcon } from './rail-design';
import KanjiDetails from './kanji-details';

const PAGE_SIZE = 30;
const normalizeSearch = (value: string) => value
  .normalize('NFKC')
  .replace(/[ァ-ヶ]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60))
  .toLowerCase()
  .trim();

function WordDue({ card }: { card?: DailyCard }) {
  if (!card) return null;
  return <small className="word-due">
    {card.marked ? '다시 보기' : '복습'} · <time dateTime={card.due}>
      {card.due <= localDay() ? '오늘' : card.due.slice(5).replace('-', '/')}
    </time>
  </small>;
}

export function RailLibrary({ level, words, progress, onBatch }: { level: Level; words: Word[]; progress: DailyProgress; onBatch: () => void }) {
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(PAGE_SIZE);
  const needle = normalizeSearch(query);
  const results = useMemo(() => needle
    ? words.filter(word => [word.w, word.r, word.ko].some(field => normalizeSearch(field).includes(needle)))
    : words, [words, needle]);

  return <div className="rail-library">
    <header className="view-intro">
      <span>{level} · 단어 칸</span>
      <h1>단어장</h1>
      <p>일본어 단어, 읽기 또는 한국어 뜻으로 찾아보세요.</p>
    </header>
    <section className="app-sheet word-list" aria-labelledby="rail-words-heading">
      <label htmlFor="rail-word-search" id="rail-words-heading">단어 검색</label>
      <input id="rail-word-search" type="search" value={query} placeholder="예: 約束, やくそく, 약속" onChange={event => {
        setQuery(event.target.value);
        setVisible(PAGE_SIZE);
      }} />
      <p role="status">{results.length.toLocaleString('ko-KR')}개{needle ? ' 검색 결과' : ' 단어'}{results.length > visible ? ` · ${visible}개 표시` : ''}</p>
    </section>
    {!needle && <section className="app-sheet shelf-shortcuts" aria-label="다른 학습 방식">
      <button type="button" onClick={onBatch}><RailIcon name="layers" /><span><strong>30개 묶음 학습</strong><small>정해진 순서로 묶음 학습과 테스트를 이용해요</small></span><RailIcon name="arrow" /></button>
      <a href={legacyUrl} target="_blank" rel="noopener noreferrer"><RailIcon name="external" /><span><strong>기존 단어장 열기</strong><small>50·100개 세트 · 사전 검색 · Gemini 분석 · 설정·백업</small></span></a>
    </section>}
    <section className="app-sheet word-list" aria-label="단어 목록">
      {results.length ? <ul>
        {results.slice(0, visible).map(word => <li className="shelf-entry" key={word.id}>
          <div className="shelf-row">
            <div><strong lang="ja">{word.w}</strong><small lang="ja">{word.r}</small></div>
            <span>{word.ko}<WordDue card={progress.daily?.cards[word.id]} /></span>
          </div>
          <KanjiDetails text={word.w} />
        </li>)}
      </ul> : <p>검색 결과가 없어요. 다른 단어나 읽기로 찾아보세요.</p>}
      {visible < results.length && <button type="button" className="rail-secondary" onClick={() => setVisible(n => n + PAGE_SIZE)}>단어 더 보기</button>}
    </section>
  </div>;
}

function formatDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return `${year}년 ${month}월 ${date}일`;
}

export function RailHistory({ level, words, progress }: { level: Level; words: Word[]; progress: DailyProgress }) {
  const history = progress.daily?.history ?? [];
  const recent = history.slice(-10).reverse();
  const cards = progress.daily?.cards ?? {};
  const seen = words.filter(word => cards[word.id] || progress.learned[word.id]).length;
  const mastered = words.filter(word => (cards[word.id]?.step ?? 0) >= MASTERY_STEP).length;
  const streak = dailyStreak(progress, localDay());
  return <div className="rail-history">
    <header className="view-intro">
      <span>{level} · 여행 일지</span>
      <h1>학습 기록</h1>
      <p>선택한 급수의 학습 기록을 확인해 보세요.</p>
    </header>
    <section className="app-sheet" aria-labelledby="rail-record-heading">
      <h2 id="rail-record-heading">{level} 누적 학습</h2>
      <dl className="record-stats">
        <div><dt>익힌 단어</dt><dd>{seen.toLocaleString('ko-KR')}개</dd></div>
        <div><dt>암기 완료</dt><dd>{mastered.toLocaleString('ko-KR')}개</dd></div>
        <div><dt>연속 학습</dt><dd>{streak}일</dd></div>
      </dl>
      <p>간격을 두고 세 번 복습에 성공하면 ‘암기 완료’로 기록돼요.</p>
    </section>
    <section className="app-sheet" aria-labelledby="rail-recent-heading">
      <h2 id="rail-recent-heading">최근 학습</h2>
      {recent.length ? <ul className="history-list">
        {recent.map((result, index) => <li className="shelf-row" key={`${result.day}-${index}`}>
          <div><time dateTime={result.day}>{formatDay(result.day)}</time><small>새 단어 {result.fresh}개{result.cardReviews ? ` · 복습 카드 ${result.cardReviews}개` : ''}</small></div>
          <span>{result.reviewed ? `복습 ${result.correct} / ${result.reviewed} 정답` : '퀴즈 없음'}</span>
        </li>)}
      </ul> : <p>아직 마친 학습이 없어요. 오늘 탭에서 첫 학습을 마치면 여기에 기록이 쌓여요.</p>}
    </section>
  </div>;
}
