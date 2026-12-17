import './style.css';
import './train.css';
export const metadata = { title: '하루단어 · JLPT 단어 열차', description: '목표 급수에 맞춰 오늘의 새 단어 카드와 복습 퀴즈를 학습하세요.' };
export default function Layout({children}: {children: React.ReactNode}) { return <html lang="ko"><body>{children}</body></html>; }
