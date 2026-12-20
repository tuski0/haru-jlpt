import type { Viewport } from 'next';
import RegisterInstallation from './register-installation';
import './style.css';
import './train.css';
import './rail-kanji.css';
import './kanji-details.css';
import './kana-pad.css';
import './station-workspaces.css';
import './liquid-glass.css';

export const metadata = {
  icons: { icon: '/icons/haru-192.png', apple: '/icons/haru-192.png' },
  title: '하루단어 · JLPT 학습',
  description: '목표 급수에 맞춰 오늘의 새 단어 카드와 복습 퀴즈를 학습하세요.',
};

export const viewport: Viewport = { themeColor: '#f2f3f9' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body>
    <RegisterInstallation />
    {children}
    <footer className="source-footer" aria-label="학습 자료 출처">
      <details><summary>학습 자료 출처 및 이용 조건</summary>
      <span>상용한자 목록: 일본 문화청 <a href="https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/kanji/index.html" target="_blank" rel="noopener noreferrer">상용한자표 (2010)</a></span>
      <span>읽기 자료: EDRDG <a href="https://www.edrdg.org/wiki/index.php/KANJIDIC_Project" target="_blank" rel="noopener noreferrer">KANJIDIC2</a> · <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a></span>
      <span>획순: <a href="https://kanjivg.tagaini.net/" target="_blank" rel="noopener noreferrer">KanjiVG</a> (Ulrich Apel 및 기여자) · <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener noreferrer">CC BY-SA 3.0</a></span>
      <span><a href="/jlpt-kanji-sources.txt" target="_blank" rel="noopener noreferrer">데이터 출처와 변경 사항</a> · <a href="https://nihongokanji.com/" target="_blank" rel="noopener noreferrer">일본어 한자 공부방에서 검색</a></span>
      </details>
    </footer>
  </body></html>;
}
