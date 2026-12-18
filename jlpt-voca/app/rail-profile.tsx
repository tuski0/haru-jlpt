import { offset } from '../lib/spacing';
import { streakFromDays } from '../lib/daily';
import type { Level } from '../lib/vocabulary';
import { RailIcon } from './rail-design';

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
  return <div className="rail-profile">
    <header className="view-intro workspace-intro"><span>공부한 발자취</span><h1>마이페이지</h1></header>
    <section className="app-sheet profile-streak" aria-label="연속 학습 기록">
      <StreakBadge days={days} today={today} />
      <p>{done ? '오늘의 학습을 마쳤어요.' : count ? '오늘의 학습을 마치면 연속 기록이 이어져요.' : '오늘의 학습을 마치면 첫날이 기록돼요.'}</p>
      <ol className="streak-week" aria-label="최근 7일 학습 기록">
        {Array.from({ length: 7 }, (_, index) => {
          const day = offset(today, index - 6);
          const completed = days.includes(day);
          const date = new Date(day + 'T00:00:00Z');
          const label = new Intl.DateTimeFormat('ko-KR', { weekday: 'short', timeZone: 'UTC' }).format(date);
          return <li key={day} aria-current={day === today ? 'date' : undefined} data-completed={completed} aria-label={`${day} ${completed ? '완료' : '미완료'}`}>
            <span>{label}</span><b>{completed ? <RailIcon name="check" /> : '·'}</b>
          </li>;
        })}
      </ol>
    </section>
    <section className="app-sheet profile-menu" aria-label="내 학습 메뉴">
      <button className="simple-row-action" onClick={showHistory} type="button">
        <span><RailIcon name="history" /> 학습 기록 <small>{level} 진도 · 테스트 결과</small></span><RailIcon name="arrow" />
      </button>
      {local && <p>학습 기록은 이 브라우저에 저장돼요. 다른 기기와 자동으로 동기화되지 않아요.</p>}
    </section>
  </div>;
}
