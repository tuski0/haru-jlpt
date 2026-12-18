import { offset } from '../lib/spacing';
import { streakFromDays } from '../lib/daily';
import type { Level } from '../lib/vocabulary';
import { RailIcon } from './rail-design';
import { StationHeading, StationSign } from './station-heading';

export function StreakBadge({ days, today }: { days: readonly string[]; today: string }) {
  const count = streakFromDays(days, today);
  return <span className="streak-badge" data-completed={days.includes(today)}>
    <RailIcon name="flame" /><b>{count}일 연속 학습</b>
  </span>;
}

export function RailProfile({ days, today, level, local, showHistory }: {
  days: readonly string[]; today: string; level: Level; local: boolean; showHistory: () => void;
}) {
  const count = streakFromDays(days, today);
  const done = days.includes(today);
  const week = Array.from({ length: 7 }, (_, index) => offset(today, index - 6));
  const completedDays = new Set(days);
  const weekly = week.filter(day => completedDays.has(day)).length;
  return <div className="rail-profile station-workspace">
    <StationHeading number="05" name="나의 승차 기록" title="마이페이지" />
    <section className="app-sheet profile-streak" aria-label="연속 학습 기록">
      <div className="pass-streak-heading"><div><StationSign icon="train">학습 정기권</StationSign>
      <h2 className="pass-streak-title"><strong>{count}</strong>일 연속 학습</h2></div>
        <svg className="pass-stamp" viewBox="0 0 76 76" fill="none" focusable="false" aria-hidden="true">
          <circle cx="38" cy="38" r="34" stroke="currentColor" strokeWidth="1.8" strokeDasharray="2 2" />
          <circle cx="38" cy="38" r="30" stroke="currentColor"/>
          <path d="M17 46h42M21 53h34M26 48l-3 3m11-3-3 3m11-3-3 3m11-3-3 3" stroke="currentColor" strokeWidth="1.5"/>
          <path d="M19 39q2-4 10-10l7-5h17q3 0 3 3v12q0 3-3 3H22q-4 0-3-3Z" fill="currentColor"/>
          <path d="m25 36 10-8h5l-3 8Zm17-8h5v7h-7Zm7 0h4v7h-4Z" fill="var(--route-tint)"/>
        </svg>
      </div>
      <p>{done ? '오늘의 학습을 마쳤어요.' : count ? '오늘의 학습을 마치면 연속 기록이 이어져요.' : '오늘의 학습을 마치면 첫날이 기록돼요.'}</p>
      <div className="week-caption"><span>최근 7일</span><b>{weekly}일 학습</b></div>
      <ol className="streak-week" aria-label="최근 7일 학습 기록">
        {week.map(day => {
          const completed = completedDays.has(day);
          const date = new Date(day + 'T00:00:00Z');
          const label = new Intl.DateTimeFormat('ko-KR', { weekday: 'short', timeZone: 'UTC' }).format(date);
          return <li key={day} aria-current={day === today ? 'date' : undefined} data-completed={completed} aria-label={`${day} ${completed ? '완료' : '미완료'}`}>
            <span>{day === today ? '오늘' : label}</span><b>{completed ? <RailIcon name="check" /> : <span aria-hidden="true">{date.getUTCDate()}</span>}</b>
          </li>;
        })}
      </ol>
    </section>
    <section className="app-sheet profile-menu" aria-label="내 학습 메뉴">
      <button className="simple-row-action" onClick={showHistory} type="button">
        <span className="record-link-copy"><RailIcon name="history" /><span>학습 기록<small>{level} 단어장 진도와 최근 테스트 결과</small></span></span><RailIcon name="arrow" />
      </button>
    </section>
    {local && <aside className="account-note"><strong>이 기기의 기록</strong><p>학습 기록은 이 브라우저에 저장돼요. 다른 기기와 자동으로 동기화되지 않아요.</p></aside>}
  </div>;
}
