import assert from 'node:assert/strict';

// Called by the existing real-browser smoke runner in its disposable profile.
export async function filteredPractice({ dataset, evaluate, call, until, body, click, lessonCount, hints, typeText, level }) {
  const key = 'haru-jlpt-train-local-v1:N5';
  const words = dataset.filter(w => w.levels.includes('N5'));
  const blue = ['青', '青い'].map(head => words.find(w => w.w === head));
  assert.ok(blue.every(Boolean));
  const extras = words.filter(w => !JSON.stringify(w).includes('青')).slice(0, 30);
  const marks = Object.fromEntries([...extras,blue[0]].map(w => [w.id,true]));
  await call('Page.reload'); await body('오늘의 학습'); await level('N5'); await body('오늘의 학습');
  const fixture = { version: 1, state: { learned: marks, difficult: marks, phase: 'learn', batch: 2, position: 3,
    pending: [0], reviewIndex: 0, review: [], batchCatalogVersion: 2,
    quiz: { kind: 'practice', ids: extras.slice(0, 5).map(w => w.id), index: 2, attempts: [], wrong: [], round: 0 },
    daily: { cards: { [blue[1].id]: { step: 2, due: '2099-12-31', marked: true } }, history: [],
      session: { day: '2026-01-01', newIds: extras.slice(20, 23).map(w => w.id), newIndex: 1, reviewIds: [],
        reviewIndex: 0, answers: [], finished: false } } } };
  const saved = JSON.stringify(fixture);
  await evaluate(`localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(saved)})`);
  await call('Page.reload'); await body('오늘의 학습'); await click('단어장'); await click('어려운 단어');
  const start = () => until('Filtered practice CTA missing', () => evaluate("(() => { const b=document.querySelector('.shelf-filtered-practice button'); if(!b)return false; b.click(); return true })()"));
  await body('어려운 단어 32개 카드로 복습');
  // Cross-page selection is the entire filtered list even from page two.
  await click('다음');
  await body('2 / 2');
  assert.equal(await evaluate("document.querySelectorAll('.shelf-word').length"), 2);
  await start(); await lessonCount('1 / 32');
  assert.equal(await evaluate("!!document.querySelector('.rail-header, .rail-footer')"), false);
  await evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await body('2 / 2'); await body('어려운 단어 32개 카드로 복습');
  await typeText('rail-word-search', '결과없는검색어zz');
  await body('검색 결과가 없어요'); assert.equal(await evaluate("!!document.querySelector('.shelf-filtered-practice button')"), false);
  await typeText('rail-word-search', '青'); await body('검색한 단어 2개 카드로 복습');
  const ordered = await evaluate("Array.from(document.querySelectorAll('.shelf-row strong[lang=ja]'), w=>w.textContent)");
  assert.deepEqual([...ordered].sort(), ['青','青い']);
  await start(); await lessonCount('1 / 2');
  const current = () => evaluate("document.querySelector('.vocab-card-prompt h1').textContent");
  assert.equal(await current(), ordered[0]);
  await click('뜻 보기'); await click('발음 보기'); await hints(true, true); await click('모르는 단어'); await lessonCount('2 / 2');
  assert.equal(await current(), ordered[1]); await hints(false, false); await click('실행 취소'); await lessonCount('1 / 2');
  assert.equal(await current(), ordered[0]); await hints(false,false); await click('아는 단어'); await lessonCount('2 / 2');
  await click('모르는 단어'); await body('2개를 다시 봤어요'); await click('실행 취소'); await lessonCount('2 / 2');
  assert.equal(await current(), ordered[1]); await click('모르는 단어'); await body('2개를 다시 봤어요');
  await click('모른 1개 다시 보기'); await lessonCount('1 / 1'); assert.equal(await current(), ordered[1]);
  await click('아는 단어'); await body('1개를 다시 봤어요'); await click('단어장으로 돌아가기');
  await body('검색한 단어 2개 카드로 복습');
  assert.equal(await evaluate("document.querySelector('#rail-word-search').value"), '青');
  assert.equal(await evaluate("document.querySelector('.filter-chips button[aria-pressed=true]').textContent.startsWith('어려운 단어')"), true);
  // Includes a scheduled card not due for decades and an independent typing quiz.
  assert.equal(await evaluate(`localStorage.getItem(${JSON.stringify(key)})`), saved);
}
