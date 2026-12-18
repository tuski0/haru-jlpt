import type { Level } from '../lib/vocabulary';
import { RailIcon } from './rail-design';
import { StationHeading } from './station-heading';

export function RailProfile({ level, local, showHistory }: {
  level: Level; local: boolean; showHistory: () => void;
}) {
  return <div className="rail-profile station-workspace">
    <StationHeading number="05" name="나의 승차 기록" title="마이페이지" />
    <section className="app-sheet profile-menu" aria-label="내 학습 메뉴">
      <button className="simple-row-action" onClick={showHistory} type="button">
        <span className="record-link-copy"><RailIcon name="history" /><span>학습 기록<small>{level} 단어장 진도와 최근 테스트 결과</small></span></span><RailIcon name="arrow" />
      </button>
    </section>
    {local && <aside className="account-note"><strong>이 기기의 기록</strong><p>학습 기록은 이 브라우저에 저장돼요. 다른 기기와 자동으로 동기화되지 않아요.</p></aside>}
  </div>;
}
