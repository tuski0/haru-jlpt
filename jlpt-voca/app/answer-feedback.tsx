import catalog from '../jlpt-words.json';
import { missReason, vocabularyIssueUrl } from '../lib/answer-explanation';
import type { Grade } from '../lib/progress';
import { buildSpellingIndex, lookupSpellings } from '../lib/spelling-candidates';
import type { Word } from '../lib/vocabulary';
import { RailIcon } from './rail-design';
import { useStudySettings } from './study-settings';

let index: ReturnType<typeof buildSpellingIndex> | undefined;

export function WordIssueLink({ word }: { word: Word }) {
  return <a className="word-issue-link" href={vocabularyIssueUrl(word)} target="_blank" rel="noopener noreferrer"
    title="GitHub 공개 제보 양식을 열어요. 직접 제출하기 전에는 전송되지 않아요.">
    단어 오류 제보 <span>· GitHub</span>
  </a>;
}

export default function AnswerFeedback({ word, grade, input, alternate, retry }: {
  word: Word; grade: Grade; input: string; alternate?: string | false; retry?: boolean;
}) {
  const { prefs } = useStudySettings();
  const reason = missReason(grade, word, input, prefs.romaji, reading => {
    return lookupSpellings(index ??= buildSpellingIndex(catalog.words), reading);
  });
  const note = reason === 'needs-kanji' ? '읽기는 맞아요. 이 단어는 한자 표기로 답해야 해요.'
    : reason === 'same-reading' ? '읽기는 같지만 다른 단어예요. 뜻에 맞는 한자 표기를 확인해 보세요.'
    : reason === 'different' ? '입력한 답과 아래 표기·읽기를 비교해 보세요.'
    : reason === 'skipped' ? '뜻과 정답을 함께 보고, 다음에 다시 떠올려 보세요.' : '';
  return <div className="answer-feedback">
    <div className="answer-note" role="status">
      <span className="answer-symbol"><RailIcon name={grade.correct ? 'check' : 'repeat'} /></span>
      <div>
        <b>{grade.correct ? '정답이에요!' : retry ? '이 단어는 한 번 더 써 봐요.' : '정답을 확인해 보세요.'}</b>
        {note && <small className="miss-explanation">{note}</small>}
        {!grade.correct && input.trim() && <p className="submitted-answer"><span>내 답</span> <span lang="ja">{input}</span></p>}
        <p><strong lang="ja">{grade.answer}</strong>
          {alternate && alternate !== grade.answer && <span lang="ja">{alternate}</span>}
        </p>
      </div>
    </div>
    <WordIssueLink word={word} />
  </div>;
}
