import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const chromium = process.env.CHROME_PATH
  ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
assert.ok(chromium, 'Set CHROME_PATH to Chrome or Chromium.');
const workdir = fileURLToPath(new URL('../', import.meta.url));
const profile = await mkdtemp(join(tmpdir(), 'haru-ui-smoke-'));
const probe = createServer();
await new Promise((resolve, reject) => probe.listen(0, '127.0.0.1', resolve).on('error', reject));
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const url = process.env.HARU_LIVE_URL || `http://127.0.0.1:${port}`;
const next = process.env.HARU_LIVE_URL ? null : spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], { cwd: workdir, stdio: ['ignore', 'ignore', 'inherit'] });
const browser = spawn(chromium, ['--headless', '--disable-extensions', '--disable-background-networking', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });

async function until(label, check, iterations = 120) {
  let exception;
  for (let i = 0; i < iterations; i++) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) { exception = error; }
    await sleep(90);
  }
  throw new Error(label, { cause: exception });
}

const sockets = [];
async function connectPage(page) {
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  sockets.push(ws);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = event => {
    const response = JSON.parse(event.data);
    if (response.method === 'Fetch.requestPaused') {
      void call('Fetch.failRequest', { requestId: response.params.requestId, errorReason: 'Failed' });
      return;
    }
    const callback = pending.get(response.id);
    if (!callback) return;
    pending.delete(response.id);
    if (response.error) callback.reject(new Error(response.error.message));
    else callback.resolve(response.result);
  };
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      const request = ++id;
      pending.set(request, { resolve, reject });
      ws.send(JSON.stringify({ id: request, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'Browser evaluation failed.');
    return result.result.value;
  }
  return { call, evaluate };
}
try {
  await until('Production app did not start. Run npm run build without Supabase environment variables first.', async () => (await fetch(url)).ok);
  const debugPort = await until('Could not connect to the test browser.', async () => (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
  const pages = async () => (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const [original] = await pages();
  const { call, evaluate } = await connectPage(original);
  const body = text => until(`Expected browser text: ${text}`, () => evaluate(`document.body?.innerText.includes(${JSON.stringify(text)})`));
  const click = text => until(`Could not click: ${text}`, () => evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find(node => !node.disabled && node.innerText.trim().startsWith(${JSON.stringify(text)}));
    if (!button) return false; button.click(); return true;
  })()`));
  const level = async target => {
    await click('목표 급수');
    await until('Target grade button is missing', () => evaluate(`(() => {
      const button = [...document.querySelectorAll('.grade-options button')].find(node => node.querySelector('b').innerText === ${JSON.stringify(target)});
      if (!button) return false;
      button.click();
      return true;
    })()`));
  };
  const typeText = (id, value) => evaluate(`(() => {
    const input = document.getElementById(${JSON.stringify(id)});
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const openNav = name => until(`Tab ${name} unavailable`, () => evaluate(`(() => {
    const tab = [...document.querySelectorAll('.rail-nav button')].find(node => !node.disabled && node.innerText === ${JSON.stringify(name)});
    if (!tab) return false;
    tab.click();
    return true;
  })()`));
  const enter = value => typeText('joyo-query', value);
  const openGlyph = char => until(`No tile for ${char}`, () => evaluate(`(() => {
    const tile = [...document.querySelectorAll('.kanji-tile')].find(node => node.dataset.glyph === ${JSON.stringify(char)});
    if (!tile) return false;
    tile.click();
    return true;
  })()`));
  const searchResult = (count, char) => until('Wrong search results', () => evaluate(`document.querySelectorAll('.kanji-grid button').length === ${count} && ${char ? `document.querySelector('.kanji-grid button')?.dataset.glyph === ${JSON.stringify(char)}` : 'true'}`));
  const pressMark = index => until('Mark control unavailable', () => evaluate(`(() => {
    const mark = document.querySelectorAll('.kanji-dialog[open] .kanji-mark button')[${index}];
    if (!mark || mark.disabled) return false;
    mark.click();
    return true;
  })()`));
  const mark = glyph => evaluate(`localStorage.getItem(${JSON.stringify('haru-jlpt-kanji-mark-v2:local:' + glyph)})`);
  const close = async () => {
    await evaluate("document.querySelector('dialog[open] button[aria-label=\"한자 상세 닫기\"]').click()");;
    await until('Kanji dialog did not clear', () => evaluate("!document.querySelector('.kanji-dialog h2')"));
  };
  const modalGlyph = value => until(`Dialog did not display ${value}`, () => evaluate(`document.querySelector('.kanji-dialog[open] h2')?.innerText === ${JSON.stringify(value)}`));
  const lessonGlyph = (glyph, phase = 'card') => until(`Focused lesson did not reach ${glyph} (${phase})`, () => evaluate(
    `!!document.querySelector('[aria-label="한자 연속 학습"][data-glyph="${glyph}"][data-phase="${phase}"]') && !document.querySelector('dialog[open], .rail-nav, .rail-header')`
  ));
  const pause = async () => {
    await evaluate("document.querySelector('button[aria-label=\"한자 학습 잠시 멈추기\"]').click()");
    await until('Focused lesson did not close', () => evaluate("!!document.querySelector('.rail-nav') && !document.querySelector('dialog[open]')"));
  };
  const noAnswer = async () => {
    assert.equal(await evaluate(`!!document.querySelector('.kanji-readings, .dock-feedback, .spelling-choices button, section[aria-label="읽기 테스트 단어"]')`), false);
  };
  async function typeAnswer(value, label = '정답이에요!') {
    await typeText('rail-answer', value);
    await click('정답 확인');
    await body(label);
  }
  const cursor = () => evaluate("JSON.parse(localStorage.getItem('haru-jlpt-kanji-resume-v1:local'))");
  const snapshot = async name => {
    const dir = process.env.HARU_SCREENSHOTS;
    if (dir) await writeFile(join(dir, name + '.png'), Buffer.from((await call('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  };
  const view = (width, height) => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 681 });
  await call('Page.enable');
  await view(390, 844);
  await call('Page.navigate', { url });
  await body('오늘의 학습');
  await openNav('한자');
  await body('첫 묶음');
  assert.equal(await evaluate("document.querySelectorAll('.joyo-grade-list .kanji-tile').length"), 30);
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('.joyo-grade-list .kanji-tile'), el => el.dataset.glyph).slice(0, 10)"), [...'一二三四五六七八九十']);
  await body('1–10번째 · 10자');
  assert.equal(await evaluate("document.querySelector('#joyo-query')"), null);
  await until('Korean meaning and sound not displayed during study', () => evaluate("document.querySelector('.joyo-lesson-grid [data-glyph=一] small')?.innerText === '한 일'"));
  await snapshot('joyo-plan');

  // All five controls remain usable at both narrow and breakpoint widths.
  for (const [width, height] of [[320, 610], [390, 844], [680, 815], [681, 815], [768, 815], [980, 815], [981, 815], [1280, 800]]) {
    await view(width, height);
    await until(`Nav clipped at ${width}px`, () => evaluate(`(() => {
      const buttons = [...document.querySelectorAll('.rail-nav button')];
      return innerWidth === ${width} && document.documentElement.scrollWidth <= innerWidth && buttons.length === 5 && buttons.every(e => {
        const r = e.getBoundingClientRect();
        return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
      }) && document.querySelector('.settings-trigger').getBoundingClientRect().right <= innerWidth;
    })()`));
  }
  await snapshot('joyo-desktop');
  await view(320, 610);
  await click('이 묶음 공부하기');
  await lessonGlyph('一');
  await body('일본어 · 상용표 읽기');
  await body('그림 기준 1획');
  await until('First lesson action clipped at 320px', () => evaluate("document.documentElement.scrollWidth <= innerWidth && document.querySelector('.lesson-dock .app-primary').getBoundingClientRect().bottom <= innerHeight"));
  await snapshot('study-card-320');
  await click('읽기 테스트');
  await lessonGlyph('一', 'question');
  await noAnswer();
  await until('Typing action clipped at 320px', () => evaluate("document.documentElement.scrollWidth <= innerWidth && document.querySelector('.lesson-answer .app-primary').getBoundingClientRect().bottom <= innerHeight"));
  await snapshot('study-quiz-320');
  // Simulate the native keyboard occluding the lower viewport while typing.
  await evaluate(`(() => {
    document.querySelector('#rail-answer').focus();
    const fake = Object.assign(new EventTarget(), { height: 440, offsetTop: 0, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { value: fake, configurable: true });
    window.dispatchEvent(new Event('resize'));
    fake.dispatchEvent(new Event('resize'));
  })()`);
  await until('Native keyboard covered the kanji submit action', () => evaluate("document.querySelector('.quiz-screen.has-os-keyboard') && document.querySelector('.lesson-answer .app-primary').getBoundingClientRect().bottom <= 440"));
  await evaluate("document.querySelector('#rail-answer').blur(); delete window.visualViewport; window.dispatchEvent(new Event('resize'))");
  await typeText('rail-answer', 'ichi');
  await until('Romaji did not convert in kanji test', () => evaluate("document.querySelector('.kana-preview output')?.textContent === 'いち'"));
  await click('정답 확인'); await body('정답이에요!');
  await body('단어 2 / 2'); // Correct answers move on automatically.
  assert.equal(await evaluate("document.querySelector('.joyo-recall-word')?.textContent"), '一つ');
  assert.equal(await mark('一'), null);
  await typeAnswer('ひとつ');
  await lessonGlyph('二');
  await until('First studied glyph not saved', async () => await mark('一') === 'seen');
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('section[aria-label="읽기 테스트 단어"] li')].map(li=>[...li.children].map(child=>child.textContent))`),
    [['二', 'に', '이, 둘'], ['二つ', 'ふたつ', '두 개']]);
  await click('읽기 테스트'); await noAnswer();
  assert.equal(await evaluate("document.querySelector('.joyo-recall-word').textContent"), '二');
  await click('모르겠어요');
  await body('읽기를 확인해 보세요.');
  await until('First review glyph not saved', async () => await mark('二') === 'review');
  await click('다음 단어'); await noAnswer();
  assert.equal(await evaluate("document.querySelector('.joyo-recall-word').textContent"), '二つ');
  await typeAnswer('ふたつ');
  await lessonGlyph('三');
  assert.deepEqual(await cursor(), { stage: 0, page: 0, glyph: '三' });
  await click('읽기 테스트'); await lessonGlyph('三', 'question');
  await call('Page.reload');
  await body('오늘의 학습');
  await openNav('한자');
  await body('이어서 공부하기');
  await body('학습함 1 / 80자');
  await click('이어서 공부하기'); await lessonGlyph('三', 'question');
  await body('단어 1 / 2');
  await pause();
  await click('다음 묶음'); await body('2번째 묶음');
  await body('11–20번째 · 10자');
  assert.equal(await evaluate("document.querySelector('.joyo-grade-list .kanji-tile').dataset.glyph"), '一');
  await click('이 묶음 공부하기'); await lessonGlyph('日'); await pause();
  await click('다음 목록'); await body('31–60 / 80자');
  assert.deepEqual(await cursor(), { stage: 0, page: 1, glyph: '日' });
  await click('이전 목록'); await body('1–30 / 80자');
  await click('이전 묶음'); await click('이 묶음 공부하기'); await lessonGlyph('三'); await pause();
  await click('공부한 한자'); await searchResult(1, '一');
  await click('학습으로 돌아가기');
  await click('다시 볼 한자'); await searchResult(1, '二');
  await click('전체');
  await body('한자 목록 2,136자');
  await searchResult(30, '亜');
  await click('다음 페이지'); await searchResult(30);
  assert.notEqual(await evaluate("document.querySelector('.kanji-grid button').dataset.glyph"), '亜');
  await click('이전 페이지'); await searchResult(30, '亜');
  await enter('水'); await searchResult(1, '水');
  await openGlyph('水');
  await body('スイ'); await body('그림 기준 4획');
  assert.equal(await evaluate("document.querySelectorAll('.kanji-strokes-number').length"), 4);
  await click('첫 획'); await body('1 / 4');
  await click('다음 획'); await body('2 / 4');
  await snapshot('joyo-detail-320');
  await view(390, 844);
  await snapshot('joyo-detail-390');
  await pressMark(0);
  await until('Water mark not saved', async () => await mark('水') === 'seen');
  await close();
  await until('Focus not restored to the selected character', () => evaluate("!document.querySelector('dialog[open]') && document.activeElement.dataset.glyph === '水'"));
  await enter('みず');
  await until('Reading search omitted 水', () => evaluate("document.querySelector('.kanji-grid button')?.dataset.glyph === '水'"));
  await enter('ｽｲ');
  await until('Half-width reading search omitted 水', () => evaluate("!!document.querySelector('.kanji-grid button[data-glyph=\"水\"]')"));
  await enter('물 수');
  await until('Korean lookup omitted 水', () => evaluate("!!document.querySelector('.kanji-grid button[data-glyph=\"水\"]')"));
  await openGlyph('水');
  await body('한국어 훈·음'); await body('물 수'); await close();
  await enter('枠'); await searchResult(1, '枠');
  await openGlyph('枠');
  await body('일본 한자 참고'); await close();
  await enter('叱'); await searchResult(1, '𠮟');
  await enter('𠮟'); await searchResult(1, '𠮟');
  await openGlyph('𠮟'); await body('しかる');
  await until('U+20B9F did not render a numbered diagram', () => evaluate("!!document.querySelector('.kanji-strokes-svg .kanji-strokes-number')"));
  await close();
  assert.deepEqual(await cursor(), { stage: 0, page: 0, glyph: '三' });
  await click('학습으로 돌아가기');
  await body('첫 묶음');
  await level('N2');
  await body('이어서 공부하기');
  await evaluate(`(() => {
    const select = document.querySelector('.joyo-stage select');
    const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    set.call(select, '6');
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await body('초등 배정에 포함되지 않은 상용한자 1,110자예요.');
  await click('마지막으로 본 한자'); await lessonGlyph('三'); await pause();

  // Two live pages load the same legacy map, then save different glyphs
  // concurrently. Both glyphs and existing study records must survive.
  await evaluate("localStorage.setItem('haru-jlpt-kanji-progress-v1:local', JSON.stringify({ 六:'seen', 八:'review' }))");
  await call('Page.reload'); await body('오늘의 학습'); await openNav('한자');
  await openGlyph('四');
  const { targetId } = await call('Target.createTarget', { url });
  const target = await until('Second tab not ready', async () => (await pages()).find(item => item.id === targetId));
  const other = await connectPage(target);
  const inOther = (label, expr) => until(label, () => other.evaluate(expr));
  await inOther('Second tab navigation', "(() => { if (!document.querySelector('.mission-card')) return false; const b = Array.from(document.querySelectorAll('.rail-nav button')).find(e => e.innerText === '한자'); if (!b) return false; b.click(); return true; })()");
  await inOther('Second tab cannot select 五', "(() => { const b = document.querySelector('.joyo-lesson-grid [data-glyph=五]'); if(!b) return false; b.click(); return true; })()");
  await inOther('Second tab did not hydrate', "document.querySelector('.kanji-dialog[open] .kanji-mark button')?.disabled === false");
  await Promise.all([
    pressMark(0),
    other.evaluate("document.querySelector('.kanji-dialog[open] .kanji-mark button:nth-child(2)').click()"),
  ]);
  await until('Marks overwritten by simultaneous tabs', async () => await mark('四') === 'seen' && await mark('五') === 'review');
  await close();
  await until('First tab did not update from the storage event', () => evaluate("document.querySelector('.joyo-lesson-grid [data-glyph=五]').dataset.mark === 'review'"));
  await other.evaluate("document.querySelector('.kanji-dialog[open] button[aria-label=\"한자 상세 닫기\"]').click()");
  await inOther('Second tab did not update from the storage event', "document.querySelector('.joyo-lesson-grid [data-glyph=四]').dataset.mark === 'seen'");
  await openGlyph('六'); await pressMark(0);
  await until('Legacy mark did not persist its override', async () => await mark('六') === 'new');
  await close();
  await other.call('Page.reload');
  await inOther('Second tab did not reload', "(() => { if (!document.querySelector('.mission-card')) return false; const b = Array.from(document.querySelectorAll('.rail-nav button')).find(e => e.innerText === '한자'); if (!b) return false; b.click(); return true; })()");
  await inOther('Legacy record was not preserved independently', "document.querySelector('.joyo-lesson-grid [data-glyph=八]')?.dataset.mark === 'review' && !document.querySelector('.joyo-lesson-grid [data-glyph=六]').dataset.mark");
  assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem('haru-jlpt-kanji-progress-v1:local'))"), { 六: 'seen', 八: 'review' });
  assert.equal(await evaluate("Object.keys(localStorage).some(key => key.startsWith('haru-jlpt-train-local-v1:'))"), false);

  // An old ten-character cursor remains anchored to the glyph (not its old page)
  // when settings resize the study batch; the 30-character directory stays separate.
  await evaluate("localStorage.removeItem('haru-jlpt-kanji-lesson-v1:local:study'); localStorage.setItem('haru-jlpt-kanji-resume-v1:local', JSON.stringify({ stage:0,page:1,glyph:'日' }))");
  await call('Page.reload'); await body('오늘의 학습'); await openNav('한자');
  await body('11–20번째 · 10자');
  const sizeSetting = async size => {
    await evaluate("document.querySelector('button[aria-label=설정]').click()");
    await until('Kanji size setting unavailable', () => evaluate(`(() => {
      const field = [...document.querySelectorAll('dialog[open] fieldset')].find(el => el.querySelector('legend')?.innerText.includes('한자 학습'));
      const b = [...(field?.querySelectorAll('button') ?? [])].find(el => el.innerText === '${size}자');
      if (!b) return false; b.click(); return b.isConnected;
    })()`));
    await evaluate("document.querySelector('dialog[open] button[aria-label=\"설정 닫기\"]').click()");
  };
  await sizeSetting(20);
  await body('1–20번째 · 20자');
  await click('이어서 공부하기'); await lessonGlyph('日'); await body('한자 11 / 20'); await pause();
  await sizeSetting(50);
  await call('Page.reload'); await body('오늘의 학습'); await openNav('한자');
  await body('1–50번째 · 50자');
  await click('이어서 공부하기'); await lessonGlyph('日'); await body('한자 11 / 20'); await pause();
  assert.equal(await evaluate("document.querySelectorAll('.joyo-grade-list .kanji-tile').length"), 30);
  await openGlyph('一'); await modalGlyph('一'); await close();
  assert.equal((await cursor()).glyph, '日');
  assert.equal(await mark('一'), 'seen');

  // Fail both Japanese reading endpoints and the diagram endpoint. The
  // directory still works and a retry after recovery restores each resource.
  await call('Fetch.enable', { patterns: [{ urlPattern: '*joyo-readings.json' }, { urlPattern: '*joyo-official-readings.json' }, { urlPattern: '*jlpt-kanji-strokes.json' }] });
  await call('Page.reload'); await body('오늘의 학습'); await openNav('한자');
  await click('전체 목록');
  await body('한자 자체는 검색할 수 있어요.');
  await enter('水'); await searchResult(1, '水'); await openGlyph('水');
  await body('획순 자료를 불러오지 못했어요.');
  await call('Fetch.disable');
  await click('읽기 다시 불러오기'); await body('スイ');
  await click('획순 다시 불러오기'); await body('그림 기준 4획');
  await close();
  await openGlyph('水');
  await click('단어로 읽기 연습'); await lessonGlyph('水');
  await body('すいようび');
  await click('읽기 테스트'); await lessonGlyph('水', 'question');
  await body('단어 1 / 2'); await noAnswer();
  await typeAnswer('みす', '읽기를 확인해 보세요.');
  await body('みず');
  await until('Missed glyph was not saved', async () => await mark('水') === 'review');
  await pause();
  await openGlyph('水'); await click('읽기 테스트 이어서');
  await lessonGlyph('水', 'feedback'); await body('읽기를 확인해 보세요.');
  await click('다음 단어'); await body('단어 2 / 2'); await noAnswer();
  await typeAnswer('スイヨウビ'); await body('수요일');
  await body('0자 확인 · 1자 다시 보기'); // The second correct answer cannot erase the first miss.
  await click('한자 화면으로 돌아가기');
  assert.equal(await mark('水'), 'review');
  assert.equal((await cursor()).glyph, '日');

  // A marked queue with a linked two-word glyph and a glyph without a linked
  // word advances in the same focused screen. Turn romaji off and app kana on.
  await evaluate(`(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('haru-jlpt-kanji-mark-v2:') || key.startsWith('haru-jlpt-kanji-progress-v1:')) localStorage.removeItem(key);
    }
    localStorage.setItem('haru-jlpt-kanji-mark-v2:local:水', 'review');
    localStorage.setItem('haru-jlpt-kanji-mark-v2:local:亜', 'review');
    localStorage.setItem('haru-jlpt-kanji-mark-v2:local:木', 'review');
    localStorage.setItem('haru-jlpt-kanji-mark-v2:local:一', 'seen');
  })()`);
  await call('Page.reload'); await body('오늘의 학습'); await openNav('한자');
  await evaluate("document.querySelector('button[aria-label=설정]').click()");
  await evaluate("document.querySelectorAll('dialog[open] input[role=switch]').forEach(setting => setting.click())");
  await evaluate("document.querySelector('dialog[open] button[aria-label=\"설정 닫기\"]').click()");
  await click('다시 볼 한자만 시작'); await lessonGlyph('水', 'question'); await body('한자 1 / 3');
  await noAnswer(); // Its examples were taught earlier, so review starts at the quiz.
  assert.equal(await evaluate("document.querySelector('#rail-answer')?.inputMode"), 'none');
  await until('Flick pad not visible', () => evaluate("!!document.querySelector('.kana-pad')"));
  await typeText('rail-answer', 'mizu');
  assert.equal(await evaluate("document.querySelector('#rail-quiz-form button[type=submit]').disabled"), true);
  await typeText('rail-answer', '');
  await until('Kana pad root keys unavailable', () => evaluate("document.querySelectorAll('.flick-keys [data-kana]').length >= 10"));
  const enterFlick = (kana, key) => evaluate(`document.querySelector('.flick-keys [data-kana="${kana}"]').dispatchEvent(new KeyboardEvent('keydown',{key:'${key}',bubbles:true}))`);
  await enterFlick('ま', 'ArrowLeft');
  await until('The app pad did not input み', () => evaluate("document.querySelector('#rail-answer').value === 'み'"));
  await enterFlick('さ', 'ArrowUp');
  await until('The app pad did not input す', () => evaluate("document.querySelector('#rail-answer').value === 'みす'"));
  await evaluate("document.querySelector('.flick-keys [aria-label=\"탁음 붙이기 또는 떼기\"]').click()");
  await until('The app pad did not enter the reading', () => evaluate("document.querySelector('#rail-answer').value === 'みず'"));
  await click('정답 확인'); await body('정답이에요!'); await body('단어 2 / 2');
  assert.equal(await mark('水'), 'review');
  await typeAnswer('すいようび'); await lessonGlyph('木');
  await until('Completed glyph was not removed from review', async () => await mark('水') === 'seen');
  await body('もくようび'); // An unseen bookmark must be taught the actual examples first.
  await click('읽기 테스트'); await noAnswer();
  await typeAnswer('き'); await body('단어 2 / 2');
  await typeAnswer('もくようび'); await lessonGlyph('亜');
  await body('연결된 단어가 없어 카드로만 학습해요');
  assert.equal(await evaluate("document.querySelector('#rail-answer')"), null);
  await click('확인했어요 · 결과 보기'); await body('3자 확인 · 0자 다시 보기');
  assert.equal(await mark('一'), 'seen');
  await click('한자 화면으로 돌아가기');
  await until('Review shortcut did not clear', () => evaluate("!document.querySelector('.joyo-review-start')"));
  assert.equal((await cursor()).glyph, '日');
  // Reproduce the reported 二つ question and its flick-pad layout.
  await evaluate(`(() => {
    localStorage.setItem('haru-jlpt-preferences-v1:local', JSON.stringify({kanjiSize:10,romaji:true,appKana:true}));
    localStorage.setItem('haru-jlpt-kanji-stage-v1:local', '0');
    localStorage.setItem('haru-jlpt-kanji-resume-v1:local', JSON.stringify({stage:0,page:0,glyph:'二'}));
    localStorage.setItem('haru-jlpt-kanji-lesson-v1:local:study', JSON.stringify({
      mode:'study',stage:0,page:0,size:10,glyphs:[...'一二三四五六七八九十'],index:1,startIndex:0,phase:'question',question:1,missed:false,reviewCount:0,
    }));
  })()`);
  await call('Page.reload'); await body('오늘의 학습'); await openNav('한자');
  await click('이어서 공부하기'); await lessonGlyph('二','question');
  await body('한자 2 / 10'); await body('단어 2 / 2');
  assert.equal(await evaluate("document.querySelector('.joyo-recall-word').textContent"), '二つ');
  const quizLayout = (width, height) => until(`Focused quiz clips content at ${width}×${height}`, () => evaluate(`(() => {
    if(innerWidth!==${width} || innerHeight!==${height} || document.documentElement.scrollWidth>innerWidth) return false;
    const rect=s=>document.querySelector(s).getBoundingClientRect();
    const prompt=rect('.lesson-content'), word=rect('.joyo-recall-word'), input=rect('#rail-answer'), pad=rect('.flick-pad'), actions=rect('.lesson-actions');
    const buttons=[...document.querySelectorAll('.lesson-actions button,.flick-keys button')].map(e=>e.getBoundingClientRect());
    return word.top>=prompt.top && word.bottom<=prompt.bottom+.5 && word.left>=prompt.left && word.right<=prompt.right+.5 &&
      input.top>=prompt.bottom && pad.top>=input.bottom && actions.top>=pad.bottom && actions.bottom<=innerHeight &&
      buttons.length===14 && buttons.every(b=>b.height>=44 && b.top>=0 && b.bottom<=innerHeight);
  })()`));
  for (const [width,height] of [[529,730],[320,640]]) {
    await view(width,height); await quizLayout(width,height); await snapshot(`fit-two-${width}x${height}`);
  }
  const padRows = () => evaluate("[...document.querySelectorAll('.flick-keys button')].map(key => Math.round(key.getBoundingClientRect().top))");
  const beforeTyping = await padRows();
  await typeText('rail-answer','fut'); await body('아직 바뀌지 않은 글자가 있어요.');
  assert.deepEqual(await padRows(),beforeTyping);
  await typeText('rail-answer','futatsu');
  await until('Conversion did not show the full reading', () => evaluate("document.querySelector('.kana-preview output')?.textContent === 'ふたつ'"));
  assert.deepEqual(await padRows(),beforeTyping);
  await snapshot('fit-two-320x640-preview');
  await view(700,390);
  await until('Short landscape needs an outer scroll instead of a clipped card', () => evaluate(`(() => {
    const prompt=document.querySelector('.lesson-content'), h=prompt.getBoundingClientRect(), w=prompt.querySelector('h1').getBoundingClientRect();
    return innerHeight===390 && w.top>=h.top && w.bottom<=h.bottom && prompt.scrollHeight<=prompt.clientHeight+1 && document.scrollingElement.scrollHeight>innerHeight;
  })()`));
  await evaluate("document.querySelector('.lesson-actions').scrollIntoView({block:'end'})");
  await until('Cannot scroll to the landscape actions', () => evaluate("document.querySelector('.lesson-actions').getBoundingClientRect().bottom <= innerHeight + 1 && document.querySelector('.lesson-actions').getBoundingClientRect().top >= 0"));
  await snapshot('fit-two-700x390-actions');
  await pause(); await view(529,730);
  await until('Portrait viewport did not settle', () => evaluate("innerWidth === 529 && innerHeight === 730"));
  await evaluate("document.querySelector('button[aria-label=설정]').click()");
  await evaluate("document.querySelector('dialog[open] input[role=switch]').click()");
  await evaluate("document.querySelector('dialog[open] button[aria-label=\"설정 닫기\"]').click()");
  // Reload after the preference change for a fresh browser visual viewport;
  // the earlier native simulation replaced the browser accessor in this tab.
  await call('Page.reload'); await body('오늘의 학습'); await openNav('한자');
  await click('이어서 공부하기'); await lessonGlyph('二','question');
  await evaluate("document.querySelector('#rail-answer').focus({preventScroll:true})");
  await until('Reading field did not acquire native focus', () => evaluate("document.activeElement?.id === 'rail-answer'"));
  await evaluate(`(() => {
    const fake=Object.assign(new EventTarget(),{height:420,offsetTop:20,scale:1});
    Object.defineProperty(window,'visualViewport',{value:fake,configurable:true});
    window.dispatchEvent(new Event('resize')); fake.dispatchEvent(new Event('resize'));
  })()`);
  await until('The native keyboard clips 二つ or the answer controls', () => evaluate(`(() => {
    const rect=s=>document.querySelector(s).getBoundingClientRect();
    const limit=visualViewport.height+visualViewport.offsetTop, prompt=rect('.lesson-content'), glyph=rect('.joyo-recall-word'), input=rect('#rail-answer'), actions=rect('.lesson-actions');
    return document.querySelector('.quiz-screen.has-os-keyboard') && !document.querySelector('.flick-pad') &&
      glyph.top>=prompt.top && glyph.bottom<=prompt.bottom && prompt.bottom<=input.top &&
      input.top>=visualViewport.offsetTop && actions.bottom<=limit && actions.top>=input.bottom;
  })()`)).catch(async error => {
    console.error(await evaluate(`(() => ({
      innerWidth, innerHeight, scrollY, visual: {height:visualViewport.height, top:visualViewport.offsetTop},
      mode:document.querySelector('.lesson-screen')?.className, nodes:[...document.querySelectorAll('.lesson-top, .lesson-content, .joyo-recall-word, #rail-answer, .flick-pad, .lesson-actions')].map(x=>[x.className,x.getBoundingClientRect().top,x.getBoundingClientRect().bottom])
    }))()`));
    await snapshot('fit-two-native-error');
    throw error;
  });
  await snapshot('fit-two-native-529x420');
  await typeAnswer('ふたつ'); await lessonGlyph('三');

  console.log('Chromium kanji checks passed: MEXT sequence, independent 30-character directory, configurable lessons and size-change/legacy resume, bounded lookup, official Japanese and Korean search, grade change, mixed legacy and concurrent tab marks, reading/diagram retries, focused study without dialogs, typed kana and romaji, mid-question and feedback resume, same-screen auto progression, marked review and no-example fallback, eight viewport widths.');
} finally {
  sockets.forEach(socket => socket.close()); browser.kill(); next?.kill();
  await sleep(260);
  await rm(profile, { force: true, recursive: true, maxRetries: 2 });
}
