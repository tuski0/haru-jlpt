import type { ReactNode } from 'react';

export const legacyUrl = 'https://tuski0.github.io/haru-jlpt/';

const icons: Record<string, string> = {
  train: 'M5 4h14v13H5zM8 17l-2 4m10-4 2 4M5 11h14M8 14h.01M16 14h.01',
  flag: 'M6 22V3c6-4 8 4 14 0v10c-6 4-8-4-14 0',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  card: 'M7 8h14v12H7zM3 15V4h14M11 12h6M11 16h3',
  quiz: 'M12 21a9 9 0 1 1 .01 0M9 9a3 3 0 1 1 4.5 2.6Q12 12.2 12 14m0 3v-.01',
  book: 'M12 6Q8 3 2 5v14q5-2 10 1 5-3 10-1V5Q16 3 12 6v14',
  check: 'm5 12 5 5L20 7',
  close: 'M6 6l12 12M6 18 18 6',
  repeat: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  layers: 'M12 2l10 6-10 6L2 8Zm10 11-10 6-10-6m20 5-10 6-10-6',
  leave: 'M13 3H4v18h9m2-5 4-4-4-4m-7 4h11',
  external: 'M14 4h6v6m0-6-9 9m7 0v7H4V6h7',
};
export function RailIcon({ name }: { name: keyof typeof icons }) {
  return <svg className="rail-icon" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true"><path d={icons[name]} /></svg>;
}
export function RailBrand() {
  return <span className="rail-brand"><span className="rail-brand-icon"><RailIcon name="train" /></span>하루단어 <small>JLPT</small></span>;
}
export function StationHero({ level, title, children }: { level: string; title: string; children: ReactNode }) {
  return <section className="station-hero">
    <img className="station-art" src="/train/station.svg" role="presentation" alt="" width={670} height={360} />
    <div className="station-content">
      <div className="station-line"><span><RailIcon name="flag" /> {level}</span><b>하루 한 역 · JLPT 단어 여행</b></div>
      <h1>{title}</h1>
      {children}
    </div>
  </section>;
}
export function Meter({ value, total }: { value: number; total: number }) {
  return <div className="rail-meter" role="progressbar" aria-label="학습 진행" aria-valuenow={value} aria-valuemin={0} aria-valuemax={Math.max(1,total)}>
    {Array.from({ length: Math.max(1,total) }, (_, i) => <i key={i} className={i < value ? 'filled' : i === value && total ? 'current' : ''} />)}
  </div>;
}
