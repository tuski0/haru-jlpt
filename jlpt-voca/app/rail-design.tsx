export const legacyUrl = 'https://tuski0.github.io/haru-jlpt/';

const icons: Record<string, string> = {
  kanji: 'M2.8 6.5h11.5M8.5 3v3.5m3 0a13 13 0 0 1-8 10m1-6.5c2 4 4 5.3 7 6.5M13 21l4.5-11.5L22 21m-7.5-3.8h6',
  type: 'M3 5h18v14H3ZM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M9 15h6',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM10 3h4l.6 2.4 1.5.8 2.4-.7 2 3.5-1.8 1.7v2.6l1.8 1.7-2 3.5-2.4-.7-1.5.8-.6 2.4h-4l-.6-2.4-1.5-.8-2.4.7-2-3.5 1.8-1.7v-2.6L3.5 9l2-3.5 2.4.7 1.5-.8L10 3Z',
  chevron: 'm6 9 6 6 6-6',
  search: 'M20 20l-4.5-4.5m2-5A6.5 6.5 0 1 1 4.5 10.5a6.5 6.5 0 0 1 13 0',
  home: 'M3 10l9-7 9 7v11h-6v-7H9v7H3Z',
  profile: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM4 21v-2c0-3 3-5 8-5s8 2 8 5v2',
  flame: 'M13 2c1 5-3 6-3 10-1-1-2-2-2-4-2 3-4 5-4 8a8 8 0 0 0 16 0c0-5-4-8-7-14Z',
  history: 'M3 20H21M5 16v-5m7 5V5m7 11V8',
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
export function Meter({ value, total }: { value: number; total: number }) {
  return <div className="rail-meter" role="progressbar" aria-label="학습 진행" aria-valuenow={value} aria-valuemin={0} aria-valuemax={Math.max(1,total)}>
    {total > 24 ? <span className="rail-meter-continuous" style={{ width: `${Math.min(100, Math.max(0, value * 100 / total))}%` }} /> : Array.from({ length: Math.max(1,total) }, (_, i) => <i key={i} className={i < value ? 'filled' : i === value && total ? 'current' : ''} />)}
  </div>;
}
