'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import './kanji-details.css';

type Reading = { on?: string[]; kun?: string[] };
type Stroke = { paths: string[]; labels: [number, number][] };
type Dictionary = Record<string, Reading>;
type Diagrams = Record<string, Stroke>;
type Data = { dictionary: Dictionary; diagrams: Diagrams };
type LoadingState = { status: 'loading' | 'error' } | { status: 'loaded'; data: Data };

function jsonResource<T extends object>(url: string) {
  let inFlight: Promise<T> | undefined;
  return () => {
    inFlight ??= fetch(url).then(async response => {
      if (!response.ok) throw new Error('Resource unavailable');
      const raw: unknown = await response.json();
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid resource');
      return raw as T;
    }).catch(error => {
      inFlight = undefined;
      throw error;
    });
    return inFlight;
  };
}
const fetchDictionary = jsonResource<Dictionary>('/jlpt-kanji.json');
const fetchDiagrams = jsonResource<Diagrams>('/jlpt-kanji-strokes.json');

function StrokeOrder({ glyph, diagram }: { glyph: string; diagram: Stroke }) {
  const total = diagram.paths.length;
  const [step, setStep] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      setReduce(preference.matches);
      if (preference.matches) setPlaying(false);
    };
    update();
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  function jump(value: number | null) {
    setPlaying(false);
    setStep(value);
  }

  return <div className="kanji-strokes">
    <svg className="kanji-strokes-svg" viewBox="0 0 109 109" role="img" aria-label={`${glyph} 획순 ${step === null ? '전체' : `${step}단계`}`}>
      <path className="kanji-strokes-grid" d="M54.5 1v107M1 54.5h107" />
      {diagram.paths.map((path, index) => {
        const active = step === index + 1;
        const animate = playing && active && !reduce;
        return <path key={index} d={path} pathLength={1} className={`kanji-stroke${step !== null && index >= step ? ' pending' : ''}${active ? ' current' : ''}${animate ? ' drawing' : ''}`} onAnimationEnd={() => {
          if (!animate) return;
          if (index + 1 === total) setPlaying(false);
          else setStep(index + 2);
        }} />;
      })}
      {diagram.labels.map(([x, y], index) => (
        (step === null || index < step) && <text key={index} x={x} y={y} className="kanji-strokes-number">{index + 1}</text>
      ))}
    </svg>
    <div className="kanji-strokes-actions" role="group" aria-label={`${glyph} 획순 조작`}>
      <button type="button" aria-pressed={step === null} onClick={() => jump(null)}>전체</button>
      {!reduce && <button type="button" onClick={() => {
        if (playing) setPlaying(false);
        else { setStep(1); setPlaying(true); }
      }}>{playing ? '재생 멈춤' : '획순 재생'}</button>}
      <button type="button" disabled={step === null || step <= 1} onClick={() => jump(Math.max(1, (step ?? 1) - 1))}>이전 획</button>
      <button type="button" disabled={step === total} onClick={() => jump(Math.min(total, (step ?? 0) + 1))}>{step === null ? '첫 획' : '다음 획'}</button>
      <span role={playing ? undefined : 'status'} className="kanji-strokes-status">{step === null ? '전체 번호' : `${step} / ${total}`}</span>
    </div>
  </div>;
}

function Entry({ glyph, entry, diagram }: { glyph: string; entry?: Reading; diagram?: Stroke }) {
  return <li className="kanji-detail-entry">
    <span className="kanji-detail-glyph" lang="ja">{glyph}</span>
    <div>
      <dl>
        <dt>음독</dt><dd lang={entry?.on?.length ? 'ja' : undefined}>{entry?.on?.length ? entry.on.join(' · ') : '자료 없음'}</dd>
        <dt>훈독</dt><dd lang={entry?.kun?.length ? 'ja' : undefined}>{entry?.kun?.length ? entry.kun.join(' · ') : '자료 없음'}</dd>
      </dl>
      {diagram?.paths.length ? <StrokeOrder glyph={glyph} diagram={diagram} /> : <p>획순 자료가 없어요.</p>}
    </div>
  </li>;
}

export default function KanjiDetails({ text }: { text: string }) {
  const panelId = useId();
  const glyphs = useMemo(() => [...new Set(Array.from(text).filter(char => char !== '々' && /\p{Script=Han}/u.test(char)))], [text]);
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const open = openedFor === text;
  const [result, setResult] = useState<LoadingState>({ status: 'loading' });
  const [attempt, retry] = useState(0);

  useEffect(() => {
    if (!open || !glyphs.length) return;
    let listening = true;
    Promise.all([fetchDictionary(), fetchDiagrams()]).then(
      ([dictionary, diagrams]) => { if (listening) setResult({ status: 'loaded', data: { dictionary, diagrams } }); },
      () => { if (listening) setResult({ status: 'error' }); },
    );
    return () => { listening = false; };
  }, [open, attempt, glyphs.length]);

  if (!glyphs.length) return null;
  return <div className="kanji-detail">
    <button type="button" className="kanji-detail-toggle" aria-expanded={open} aria-controls={panelId} onClick={() => {
      if (!open && result.status === 'error') setResult({ status: 'loading' });
      setOpenedFor(open ? null : text);
    }}>
      <span>{open ? '한자 상세 접기' : '한자 상세 보기'}</span>
      <span className="kanji-detail-count">{glyphs.length}자 <span aria-hidden="true">{open ? '−' : '+'}</span></span>
    </button>
    <div className="kanji-detail-panel" id={panelId} hidden={!open}>
      {open && result.status === 'loading' && <p role="status">한자 정보를 불러오는 중이에요.</p>}
      {open && result.status === 'error' && <div className="kanji-detail-retry"><p role="alert">한자 정보를 불러오지 못했어요.</p><button type="button" onClick={() => {
        setResult({ status: 'loading' });
        retry(value => value + 1);
      }}>다시 불러오기</button></div>}
      {open && result.status === 'loaded' && <>
        <ul>{glyphs.map(glyph => <Entry key={glyph} glyph={glyph} entry={result.data.dictionary[glyph]} diagram={result.data.diagrams[glyph]} />)}</ul>
        <div className="kanji-detail-source">
          <p>출처: EDRDG <a href="https://www.edrdg.org/wiki/KANJIDIC_Project.html" target="_blank" rel="noopener noreferrer">KANJIDIC2</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>. <a href="https://github.com/tuski0/haru-jlpt#데이터-출처와-조건" target="_blank" rel="noopener noreferrer">하루단어의 자료 선별·한국어 뜻 보완 안내</a>.</p>
          <p>획순: <a href="https://kanjivg.tagaini.net/" target="_blank" rel="noopener noreferrer">KanjiVG</a>, Ulrich Apel 및 기여자 · <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 3.0</a>. 획 경로와 번호 위치를 추출해 표시했어요.</p>
          <a href="https://nihongokanji.com/" target="_blank" rel="noopener noreferrer">일본어 한자 공부방에서 보기</a>
          <p>외부 사이트가 새 탭에서 열려요. 거기서 한자를 직접 검색해 주세요.</p>
          <a href="/jlpt-kanji-sources.txt" target="_blank" rel="noopener noreferrer">데이터 출처와 변경 사항</a>
        </div>
      </>}
    </div>
  </div>;
}
