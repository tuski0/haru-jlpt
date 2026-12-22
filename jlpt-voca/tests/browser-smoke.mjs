import assert from 'node:assert/strict';
import { spellingQuestionHint, displayedMeaning } from '../lib/vocabulary.ts';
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

let ws;
try {
  await until('Production app did not start. Run npm run build without Supabase environment variables first.', async () => (await fetch(url)).ok);
  const debugPort = await until('Could not connect to the test browser.', async () => (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
  const [page] = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = event => {
    const response = JSON.parse(event.data);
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
  const body = text => until(`Expected browser text: ${text}`, () => evaluate(`document.body?.innerText.includes(${JSON.stringify(text)})`));
  const weekSelector = 'ol[aria-label="최근 7일 학습 기록"]';
  async function assertWeek(expectedDays, todayComplete) {
    await until('Home week did not render', () => evaluate(`!!document.querySelector(${JSON.stringify(weekSelector)})`));
    const days = await evaluate(`[...document.querySelector(${JSON.stringify(weekSelector)}).children].map(day => ({
      date: day.getAttribute('aria-label').slice(0, 10),
      done: day.dataset.completed === 'true',
      now: day.getAttribute('aria-current') === 'date',
      check: !!day.querySelector('svg'),
    }))`);
    assert.equal(days.length, 7);
    assert.deepEqual(days.slice(1).map((day, i) => Date.parse(day.date) - Date.parse(days[i].date)), Array(6).fill(86_400_000));
    assert.equal(days.filter(day => day.done).length, expectedDays);
    assert.equal(days.filter(day => day.now).length, 1);
    assert.equal(days.at(-1).now, true);
    assert.equal(days.at(-1).done, todayComplete);
    assert.ok(days.every(day => day.done === day.check));
  }
  const click = text => until(`Could not click: ${text}`, () => evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find(node => !node.disabled && node.innerText.trim().startsWith(${JSON.stringify(text)}));
    if (!button) return false; button.click(); return true;
  })()`));
  const settings = open => until('Settings control missing', () => evaluate(`(() => {
    const button = document.querySelector(${JSON.stringify(open ? '.settings-trigger[aria-label="설정"]' : 'dialog[open] button[aria-label="설정 닫기"]')});
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`));
  const nextAnswer = () => until('Feedback Next button is missing', () => evaluate(`(() => {
    const button = document.querySelector('.dock-feedback .lesson-actions .app-primary');
    if (!button || button.disabled || button.innerText.trim() !== '다음') return false;
    button.click();
    return true;
  })()`));
  const lessonCount = text => until(`Expected study progress ${text}`, () => evaluate(`document.querySelector('.lesson-top strong')?.innerText === ${JSON.stringify(text)}`));
  async function hints(reading, meaning) {
    const snapshot = await evaluate(`(() => {
      const buttons = [...document.querySelectorAll('.card-hint-actions button')];
      return buttons.map(button => {
        const panel = document.getElementById(button.getAttribute('aria-controls'));
        return [button.getAttribute('aria-expanded') === 'true', Boolean(panel && !panel.hidden), Boolean(panel?.textContent.trim())];
      });
    })()`);
    assert.deepEqual(snapshot, [meaning, reading].map(open => [open, open, open]));
  }
  const level = async target => {
    await click('목표 급수');
    await until('Target grade button is missing', () => evaluate(`(() => {
      const button = [...document.querySelectorAll('.grade-options button')].find(node => node.querySelector('b').innerText === ${JSON.stringify(target)});
      if (!button) return false;
      button.click();
      return true;
    })()`));
  };
  const enterTest = () => until('No independent test tab', () => evaluate(`(() => {
    const button = [...document.querySelectorAll('.rail-nav button')].find(node => node.innerText.trim() === '테스트');
    if (!button || button.disabled) return false;
    button.click();
    return true;
  })()`));

  const typeText = (id, value) => evaluate(`(() => {
    const input = document.getElementById(${JSON.stringify(id)});
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  const tapKana = glyph => until(`Missing app key: ${glyph}`, () => evaluate(`(() => {
    const key = Array.from(document.querySelectorAll('[data-kana]')).find(button => button.dataset.kana === ${JSON.stringify(glyph)});
    if (!key) return false; key.click(); return true;
  })()`));

  async function hardwareKey(key) {
    const alpha = /^[a-z]$/.test(key);
    const code = alpha ? `Key${key.toUpperCase()}` : key;
    const windowsVirtualKeyCode = alpha ? key.toUpperCase().charCodeAt(0) : { Backspace: 8, Enter: 13 }[key];
    const params = { key, code, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode };
    await call('Input.dispatchKeyEvent', { ...params, type: 'keyDown', ...(alpha ? { text: key, unmodifiedText: key } : {}) });
    await call('Input.dispatchKeyEvent', { ...params, type: 'keyUp' });
  }
  const readValue = expected => until(`Expected intact raw input: ${expected}`, () => evaluate(`document.querySelector('#rail-answer')?.value === ${JSON.stringify(expected)}`));
  const seesKana = expected => until(`Expected kana preview: ${expected}`, () => evaluate(`document.querySelector('.kana-preview output')?.textContent === ${JSON.stringify(expected)}`));

  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await call('Page.navigate', { url });
  await until('local mode', () => evaluate("!!document.querySelector('.mode-badge')"));
  await body('오늘의 학습');
  const manifest = await evaluate(`(async () => {
    const link = document.querySelector('link[rel="manifest"]');
    if (!link) return null;
    return (await fetch(link.href)).json();
  })()`);
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
  for (const icon of manifest.icons) {
    const size = await evaluate(`(async () => {
      const img = new Image();
      img.src = ${JSON.stringify(icon.src)};
      await img.decode();
      return img.naturalWidth + 'x' + img.naturalHeight;
    })()`);
    assert.equal(size, icon.sizes);
  }
  await until('The service worker did not control the site', () => evaluate("!!navigator.serviceWorker.controller"));
  const installability = await call('Page.getInstallabilityErrors');
  assert.deepEqual(installability.installabilityErrors, []);
  const viewports = [[320, 640], [390, 844], [430, 932], [681, 800], [768, 800], [1280, 800], [1440, 900]];
  const changeViewport = (width, height) => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  async function captureWorkspace(name) {
    if (!process.env.HARU_SCREENSHOTS) return;
    for (const [width, height] of [[320, 640], [390, 844], [1280, 800]]) {
      await changeViewport(width, height);
      await evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
      const shot = await call('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(process.env.HARU_SCREENSHOTS, `${name}-${width}.png`), Buffer.from(shot.data, 'base64'));
    }
    await changeViewport(390, 844);
  }
  async function verifyWeekHierarchy(todayComplete) {
    for (const [width, height] of [[320, 640], [390, 844], [1280, 800]]) {
      await changeViewport(width, height);
      await until(`Weekly timetable lost its clear hierarchy at ${width}×${height}`, () => evaluate(`(() => {
        const week = document.querySelector(${JSON.stringify(weekSelector)});
        const panel = week?.closest('section');
        const bounds = panel?.getBoundingClientRect();
        const mission = document.querySelector('.mission-card')?.getBoundingClientRect();
        const cells = [...(week?.children ?? [])];
        const today = cells.find(cell => cell.getAttribute('aria-current') === 'date');
        const off = cells.find(cell => cell !== today && cell.dataset.completed === 'false');
        const check = today?.lastElementChild.querySelector('svg');
        if (innerWidth !== ${width} || !bounds || !mission || !today || !off || cells.length !== 7) return false;
        const header = getComputedStyle(panel.querySelector('h2'));
        const label = getComputedStyle(off.firstElementChild);
        const date = getComputedStyle(off.lastElementChild);
        const todayMark = getComputedStyle(today.lastElementChild);
        const empty = 'rgba(0, 0, 0, 0)';
        const lum = color => color.match(/[0-9.]+/g).slice(0, 3).map(v => +v / 255)
          .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
          .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
        const contrast = (foreground, background) => {
          const [dark, light] = [lum(foreground), lum(background)].sort((a, b) => a - b);
          return (light + .05) / (dark + .05);
        };
        const surface = getComputedStyle(panel).backgroundColor;
        const widths = cells.map(cell => cell.getBoundingClientRect().width);
        return bounds.width >= mission.width * .98 && bounds.left === mission.left && bounds.right <= innerWidth &&
          Math.max(...widths) - Math.min(...widths) <= 1 &&
          parseFloat(label.fontSize) >= 12 && parseFloat(date.fontSize) >= 14 && parseFloat(date.fontSize) <= 15 &&
          Number(header.fontWeight) >= Number(date.fontWeight) + 120 &&
          date.backgroundColor === empty && date.borderTopWidth === '0px' &&
          getComputedStyle(off, '::after').content === 'none' &&
          todayMark.backgroundColor !== empty && todayMark.outlineStyle === 'none' &&
          contrast(label.color, surface) >= 4.5 && contrast(date.color, surface) >= 4.5 &&
          contrast(todayMark.color, todayMark.backgroundColor) >= 4.5 &&
          (${todayComplete} ? (check?.getBoundingClientRect().width || 0) >= 16 : !check);
      })()`));
    }
    await changeViewport(390, 844);
  }
  async function verifyResponsiveAction(selector) {
    for (const [width, height] of viewports) {
      await changeViewport(width, height);
      await until(`Unreachable primary action at ${width}×${height}: ${selector}`, () => evaluate(`(() => {
        const button = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect();
        return innerWidth === ${width} && document.documentElement.scrollWidth <= innerWidth &&
          !!button && button.left >= 0 && button.right <= innerWidth && button.bottom <= innerHeight && button.height >= 44;
      })()`));
    }
    await changeViewport(390, 844);
  }
  async function verifyStableCardHints() {
    const bounds = () => evaluate(`(() => {
      const word = document.querySelector('.vocab-card-prompt .app-jp-word');
      const selectors = ['.card-hint-actions button', '.recall-actions button'];
      const nodes = [word, ...selectors.flatMap(sel => [...document.querySelectorAll(sel)])];
      return nodes.map(node => {
        const { top, left, right, bottom } = node.getBoundingClientRect();
        return [top, left, right, bottom, top >= 0 && left >= 0 && right <= innerWidth && bottom <= innerHeight && bottom - top >= 44];
      });
    })()`);
    for (const [width, height] of [[320, 640], [390, 844], [1280, 800]]) {
      await changeViewport(width, height);
      await hints(false, false);
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('.vocab-card-dock button')].map(button => button.textContent.trim())`),
        ['뜻 보기', '발음 보기', '모르는 단어', '아는 단어']);
      const baseline = await bounds();
      assert.equal(baseline.length, 5);
      assert.ok(baseline.every(item => item[4]), `Vocabulary card controls are not all reachable at ${width}px`);
      const [, topLeft, topRight, bottomLeft, bottomRight] = baseline;
      assert.equal(topLeft[0], topRight[0]);
      assert.equal(bottomLeft[0], bottomRight[0]);
      assert.equal(topLeft[1], bottomLeft[1]);
      assert.equal(topRight[1], bottomRight[1]);
      assert.ok(topLeft[2] < topRight[1] && topLeft[3] < bottomLeft[0]);
      for (const [label, reading, meaning] of [
        ['발음 보기', true, false], ['뜻 보기', true, true], ['발음 접기', false, true], ['뜻 접기', false, false],
        ['뜻 보기', false, true], ['발음 보기', true, true], ['뜻 접기', true, false], ['발음 접기', false, false],
      ]) {
        await click(label);
        await hints(reading, meaning);
        assert.deepEqual(await bounds(), baseline, `Vocabulary card shifted after ${label} at ${width}px`);
      }
    }
    await changeViewport(390, 844);
  }
  await verifyResponsiveAction('.mission-card .app-primary');
  // A grade changes the train itself, not just a tint. Every target remains operable
  // above the fixed bottom navigation on the smallest supported screen.
  await changeViewport(320, 640);
  const trainShapes = new Set();
  for (const grade of ['N4', 'N3', 'N2', 'N1', 'N5']) {
    await level(grade);
    await until(`No route illustration for ${grade}`, () => evaluate(`!!document.querySelector('svg[data-train="${grade}"]')`));
    const result = await evaluate(`(() => {
      const hero = document.querySelector('.route-hero');
      const badge = hero.querySelector('strong');
      const action = document.querySelector('.mission-action');
      const nav = document.querySelector('.rail-nav');
      const car = hero.querySelector('svg[data-train] > g:last-of-type');
      return { grade: badge.textContent, font: parseFloat(getComputedStyle(badge).fontSize),
        shape: [...car.querySelectorAll('path')].map(p => p.getAttribute('d')).join('|'),
        visible: action.getBoundingClientRect().bottom <= nav.getBoundingClientRect().top,
        overflow: document.documentElement.scrollWidth > innerWidth };
    })()`);
    assert.equal(result.grade, grade);
    assert.ok(result.font >= 26 && result.shape.length > 40 && result.visible && !result.overflow, `Readable overview on ${grade}`);
    trainShapes.add(result.shape);
    if (grade === 'N3') await captureWorkspace('daily-n3');
    await changeViewport(320, 640);
  }
  assert.equal(trainShapes.size, 5);
  await changeViewport(390, 844);

  await click('목표 급수');
  await verifyResponsiveAction('.grade-options button:first-child');
  await verifyResponsiveAction('.grade-options button:last-child');
  await click('목표 급수');
  await body('0일 연속 학습');
  await assertWeek(0, false);
  for (const [width, height] of [[320, 568], [390, 844], [1280, 800]]) {
    await changeViewport(width, height);
    await until(`Primary study action must be visible before the calendar at ${width}px`, () => evaluate(`(() => {
      const button = document.querySelector('.mission-action');
      const steps = document.querySelector('.lesson-stops');
      const calendar = document.querySelector('${weekSelector}');
      if (!button || !steps || !calendar) return false;
      const box = button.getBoundingClientRect();
      const nav = document.querySelector('.rail-nav')?.getBoundingClientRect();
      const navTop = nav && nav.top > innerHeight / 2 ? nav.top : innerHeight;
      return box.top >= 0 && box.bottom <= navTop &&
        box.bottom < steps.getBoundingClientRect().top &&
        box.bottom < calendar.getBoundingClientRect().top;
    })()`));
  }
  await changeViewport(390, 844);

  await verifyWeekHierarchy(false);
  await body('새 단어 30개');
  await enterTest();
  await body('오늘의 학습을 마치면');
  await verifyResponsiveAction('section[aria-label="회차별 테스트"] > .app-primary');
  await captureWorkspace('typing-test-empty');
  await click('오늘의 학습으로');
  await until('Empty test action did not return to Daily Study', () => evaluate("!!document.querySelector('.mission-card')"));
  await enterTest();
  await evaluate("document.querySelector('.test-other-scopes summary').click()");
  await body('출제 범위');
  const fallbackAction = await evaluate("document.querySelector('.test-other-scopes .app-primary')?.textContent.includes('테스트 시작')");
  assert.ok(fallbackAction, 'The optional range still offers a working start action');
  await settings(true);
  await body('학습 설정');
  assert.equal(await evaluate("document.querySelector('dialog').open"), true);
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('dialog[open] fieldset button[aria-pressed=true]'), b=>b.textContent)"), ['20문항','10자']);
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('dialog[open] input[role=switch]'), input=>input.checked)"), [false,true]);
  await evaluate("document.querySelectorAll('dialog input')[0].click(); document.querySelectorAll('dialog input')[1].click()");
  await click('50문항');
  await settings(false);
  await click('테스트 시작 · 50문항');
  await body('N5 타이핑 테스트');
  await lessonCount('1 / 50');
  assert.equal(await evaluate("document.querySelector('dialog[open], .answer-input-head button')"), null);
  assert.equal(await evaluate("document.querySelector('#rail-answer').inputMode"), 'none');
  const keyBounds = () => evaluate(`(() => {
    const r = document.querySelector('.flick-keys').getBoundingClientRect();
    return [r.top, r.bottom, ...[...document.querySelectorAll('.flick-keys button')].map(key => key.getBoundingClientRect().top)];
  })()`);
  const fixedKeys = await keyBounds();
  await typeText('rail-answer', 'あおい');
  await body('青い');
  assert.deepEqual(await keyBounds(), fixedKeys);
  assert.equal(await evaluate(`document.querySelector('.spelling-choices').getBoundingClientRect().bottom < document.querySelector('.flick-pad').getBoundingClientRect().top`), true);
  await typeText('rail-answer', 'au');
  await body('자동 변환이 꺼져 있어요.');
  assert.deepEqual(await keyBounds(), fixedKeys);
  assert.equal(await evaluate("document.querySelector('.kana-preview')"), null);
  assert.equal(await evaluate("document.querySelector('button[form=rail-quiz-form]').disabled"), true);
  await typeText('rail-answer', '');
  assert.deepEqual(await keyBounds(), fixedKeys);
  await click('가타카나');
  assert.equal(await evaluate("document.querySelectorAll('.flick-keys > button').length"), 12);
  await tapKana('ア');
  await readValue('ア');
  const flickStart = await evaluate(`(() => {
    const rect = document.querySelector('[data-kana="ア"]').getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  })()`);
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [flickStart] });
  await call('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...flickStart, y: flickStart.y + 26 }] });
  await until('Flick direction preview missing', () => evaluate("document.querySelector('.flick-down[data-chosen=true]')?.innerText === 'オ'"));
  const flickAboveKeys = () => evaluate(`(() => {
    const guide = document.querySelector('.flick-directions');
    const tray = document.querySelector('.flick-keys');
    if (!guide || guide.parentElement !== tray) return false;
    const edge = tray.getBoundingClientRect();
    const box = guide.getBoundingClientRect();
    if (box.top < 0 || box.bottom > edge.top - 14 || box.height < 110 ||
        box.left < edge.left - 1 || box.right > edge.right + 1 ||
        edge.width > 294 || parseFloat(getComputedStyle(guide.querySelector('[data-chosen=true]')).fontSize) < 30) return false;
    // It is normally pointer-transparent. Enable hit testing momentarily to measure paint order.
    guide.style.pointerEvents = 'auto';
    try {
      return [...guide.children].filter(node => node.textContent).every(node => {
        const r = node.getBoundingClientRect();
        return guide.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      });
    } finally { guide.style.pointerEvents = ''; }
  })()`);
  assert.equal(await flickAboveKeys(), true);
  await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await readValue('アオ');
  const bottom = await evaluate(`(() => {
    const node = document.querySelector('[data-kana="ワ"]');
    node.scrollIntoView({ block: 'nearest' });
    const r = node.getBoundingClientRect();
    return {x:r.x+r.width/2, y:r.y+r.height/2};
  })()`);
  await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [bottom] });
  await until('Bottom-row flick guide missing', () => evaluate("document.querySelector('.flick-tap')?.innerText === 'ワ'"));
  assert.equal(await flickAboveKeys(), true);
  await call('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await readValue('アオ');
  await click('모르겠어요');
  await body('정답을 확인해 보세요.');
  await nextAnswer();
  assert.equal(await evaluate("Object.keys(JSON.parse(localStorage.getItem('haru-jlpt-train-local-v1:N5')).state.learned).length"), 0);
  await evaluate("document.querySelector('.batch-quiz .lesson-close').click()");
  await body('풀던 테스트');
  await call('Page.reload');
  await body('오늘의 학습');
  await enterTest();
  await click('이어서 테스트');
  await lessonCount('2 / 50');
  assert.equal(await evaluate("document.querySelector('#rail-answer').inputMode"), 'none');
  await evaluate("document.querySelector('.batch-quiz .lesson-close').click()");
  await body('풀던 테스트');
  await settings(true);
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('dialog input'), node => node.checked)"), [true, false]);
  await evaluate("document.querySelectorAll('dialog input')[0].click(); document.querySelectorAll('dialog input')[1].click()");
  await settings(false);
  await click('단어장');

  await body('학습한 단어');
  await click('학습한 단어');
  await body('이 조건에 해당하는 단어가 아직 없어요.');
  await click('전체');

  assert.equal(await evaluate("document.querySelector('a[href=\"https://tuski0.github.io/haru-jlpt/\"]') !== null"), true);
  await evaluate(`(() => {
    const input = document.getElementById('rail-word-search');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'파란색');
    input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await body('검색 결과');
  assert.equal(await evaluate("document.querySelector('.shelf-row [lang=ja]')?.innerText"), '青');
  await typeText('rail-word-search', 'hashi');
  await body('はし');
  assert.deepEqual(new Set(await evaluate(`Array.from(document.querySelectorAll('.word-shelf .spelling-choices button[lang=ja]'), b => b.textContent)`)), new Set(['橋', '箸']));
  await click('橋');
  assert.equal(await evaluate("document.querySelector('#rail-word-search').value"), '橋');
  assert.equal(await evaluate("document.querySelectorAll('.shelf-word').length"), 1);
  assert.equal(await evaluate(`new URL(document.querySelector('.word-shelf .word-issue-link').href).searchParams.get('title')`), '[단어 오류] 橋');
  await level('N3');
  await body('N3 ·');
  await typeText('rail-word-search', '重視');
  await body('重視');
  assert.equal(await evaluate(`performance.getEntriesByType('resource').some(entry => entry.name.endsWith('/jlpt-kanji-strokes.json'))`), false);
  assert.equal(await evaluate("document.querySelector('.kanji-detail-toggle')"), null);
  await click('학습');
  await settings(true);
  await body('오늘의 학습 · 새 단어 30개');
  await settings(false);
  await body('0/30');
  await click('학습 시작');
  await lessonCount('1 / 30');
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('haru-jlpt-train-local-v1:N3')).state.daily.session.newIds.length"), 30);
  await click('아는 단어');
  await lessonCount('2 / 30');
  await evaluate("document.querySelector('.lesson-close').click()");
  await body('이어서 학습');
  await assertWeek(1, true); // A saved card counts immediately.
  await changeViewport(320, 640);
  await until('Paused daily action falls underneath the mobile navigation', () => evaluate(
    "innerWidth === 320 && document.querySelector('.mission-action')?.getBoundingClientRect().bottom <= document.querySelector('.rail-nav').getBoundingClientRect().top"
  ));
  await changeViewport(390, 844);
  assert.equal(await evaluate("document.querySelectorAll('.mission-card .choice-grid button').length"), 0);
  await settings(true);
  await click('10문항');
  await settings(false);
  await click('이어서 학습');
  await lessonCount('2 / 30');
  await evaluate("document.querySelector('.lesson-close').click()");
  await level('N5');


  await click('마이페이지');
  await click('학습 기록');
  await body('최근 학습');
  await click('학습');
  await evaluate("localStorage.setItem('haru-jlpt-v1', 'legacy-test-record')");
  await click('학습 시작');
  await lessonCount('1 / 30');
  await verifyStableCardHints();
  await verifyResponsiveAction('.lesson-actions .app-primary');
  assert.equal(await evaluate("document.querySelector('.rail-nav')"), null);
  assert.equal(await evaluate("document.querySelectorAll('.recall-actions button:not(:disabled)').length"), 2);
  const dataset = JSON.parse(await readFile(join(workdir, 'jlpt-words.json'), 'utf8')).words;
  const byId = new Map(dataset.map(word => [word.id, word]));
  const readSaved = () => evaluate("JSON.parse(localStorage.getItem('haru-jlpt-train-local-v1:N5')).state");
  const firstLesson = (await readSaved()).daily.session;
  const plusDays = (day, n) => {
    const d = new Date(day + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const hard = '모르는 단어', easy = '아는 단어';
  // The full checkpoint includes first-pass flags, the one due queue, positions,
  // and any per-course/streak side effects. It never persists an undo slot.
  const undoBaseline = await readSaved();
  await click(hard); await lessonCount('2 / 30'); await click('실행 취소');
  await lessonCount('1 / 30'); assert.deepEqual(await readSaved(), undoBaseline);
  assert.equal(await evaluate("document.body.innerText.includes('실행 취소')"), false);
  await click(easy); await body('실행 취소');
  await until('Expired rating still offers undo', () => evaluate("!document.body.innerText.includes('실행 취소')"), 130);
  await click(hard); await lessonCount('3 / 30');
  await click('실행 취소'); await lessonCount('2 / 30');
  assert.equal(await evaluate("document.body.innerText.includes('실행 취소')"), false);
  assert.equal(Boolean((await readSaved()).difficult[firstLesson.newIds[1]]), false);
  // Restore this test fixture so subsequent full-cycle checks start on card one.
  await evaluate(`localStorage.setItem('haru-jlpt-train-local-v1:N5', ${JSON.stringify(JSON.stringify({version:1,state:undoBaseline}))})`);
  await call('Page.reload'); await body('이어서 학습'); await click('이어서 학습'); await lessonCount('1 / 30');
  const noSchedule = async () => assert.equal(await evaluate(`document.querySelector('.recall-actions time, .word-due') === null && !/내일|[0-9]+일 뒤|다음 복습일/.test(document.body.innerText)`), true);
  // Only these first-pass misses enter the second test, before any date is assigned.
  const dueWords = ['会う', '青', '青い'];
  for (let i = 0; i < firstLesson.newIds.length; i++) {
    const id = firstLesson.newIds[i];
    const word = byId.get(id);
    if (i === 1) {
      await call('Page.reload');
      await body('이어서 학습');
      await click('이어서 학습');
      await lessonCount('2 / 30');
      await body('복습 대기 1개');
    }
    assert.equal(await evaluate("document.querySelector('.kanji-detail-toggle')"), null);
    await hints(false, false);
    if (i === 0) {
      await click('발음 보기'); await hints(true, false);
      assert.equal(await evaluate("document.querySelector('.lesson-kana').textContent"), word.r);
      await click('발음 접기'); await hints(false, false);
      await click('뜻 보기'); await hints(false, true);
      assert.equal(await evaluate("document.querySelector('.lesson-meaning').textContent"), displayedMeaning(word));
      await click('발음 보기'); await hints(true, true);
      await click('뜻 접기'); await hints(true, false);
    }
    await body(hard);
    if (i === 0) {
      await verifyResponsiveAction('.recall-actions .app-secondary');
      await verifyResponsiveAction('.recall-actions .app-primary');
      await noSchedule();
    }
    assert.equal(await evaluate("document.querySelector('.kanji-detail-toggle')"), null);
    const mark = dueWords.includes(word.w);
    await click(mark ? hard : easy);
    await until('First pass only records familiarity', async () => {
      const saved = await readSaved();
      return saved.learned[id] && Boolean(saved.difficult[id]) === mark && !saved.daily.cards[id];
    });
  }
  assert.deepEqual((await readSaved()).daily.cards, {});
  await until('Japanese answer is missing', () => evaluate("!!document.querySelector('#rail-answer')"));
  await lessonCount('1 / 3');
  assert.deepEqual((await readSaved()).daily.session.reviewIds.map(id => byId.get(id).w), dueWords);
  await verifyResponsiveAction('.lesson-answer .app-primary');
  assert.equal(await evaluate("document.querySelector('.quiz-modes')"), null);
  assert.equal(await evaluate("document.querySelector('#rail-answer').inputMode"), 'text');
  assert.equal(await evaluate("document.querySelector('.kana-pad')"), null);
  assert.equal(await evaluate('document.querySelector("button[form=rail-quiz-form]").disabled'), true);
  // CDP cannot open a real phone keyboard; simulate its focused visual viewport only.
  await evaluate(`(() => {
    const field = document.querySelector('#rail-answer');
    field.blur();
    field.focus();
  })()`);
  await until('Japanese field did not acquire focus', () => evaluate("document.activeElement?.id === 'rail-answer'"));
  await evaluate(`(() => {
    const fake = Object.assign(new EventTarget(), { height: 500, offsetTop: 12, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { value: fake, configurable: true });
    window.dispatchEvent(new Event('resize'));
    fake.dispatchEvent(new Event('resize'));
  })()`);
  await until('The simulated keyboard obscured native input or confirm', () => evaluate(`(() => {
    const field = document.querySelector('#rail-answer').getBoundingClientRect();
    const action = document.querySelector('button[form=rail-quiz-form]').getBoundingClientRect();
    return !!document.querySelector('.has-os-keyboard') && field.bottom < 512 && action.bottom <= 512;
  })()`));
  assert.equal(await evaluate(`(() => {
    const event = new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true });
    document.getElementById('rail-answer').dispatchEvent(event); return event.defaultPrevented;
  })()`), true);
  await call('Input.imeSetComposition', { text: 'あ', selectionStart: 1, selectionEnd: 1 });
  await readValue('あ');
  assert.equal(await evaluate('document.querySelector("button[form=rail-quiz-form]").disabled'), true);
  await call('Input.insertText', { text: 'あ' });
  await readValue('あ');
  assert.equal(await evaluate('document.querySelector("button[form=rail-quiz-form]").disabled'), false);
  await hardwareKey('Backspace');
  await hardwareKey('s');
  await readValue('s');
  await seesKana('s');
  await body('아직 바뀌지 않은 글자가 있어요');
  assert.equal(await evaluate('document.querySelector("button[form=rail-quiz-form]").disabled'), true);
  await hardwareKey('Backspace');
  await hardwareKey('a');
  await readValue('a');
  await seesKana('あ');
  await hardwareKey('u');
  await readValue('au');
  await seesKana('あう');
  assert.deepEqual(new Set(await evaluate(`Array.from(document.querySelectorAll('.spelling-choices button[lang=ja]'), b => b.textContent)`)), new Set(['会う', '合う', '遭う']));
  // Real touch input rather than element.click(): a blur between touchstart
  // and click can otherwise dismiss the native IME and move the submit button.
  async function touchButton(selector, label) {
    const point = await evaluate(`(() => {
      const button = [...document.querySelectorAll(${JSON.stringify(selector)})].find(b => !b.disabled && b.textContent.trim() === ${JSON.stringify(label)});
      const rect = button?.getBoundingClientRect();
      if (!rect) return null;
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      return button.contains(document.elementFromPoint(x, y)) ? {x, y} : null;
    })()`);
    assert.ok(point, label + ' is not tappable');
    await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await touchButton('.spelling-choices button', '会う');
  await readValue('会う');
  assert.equal(await evaluate("document.activeElement?.id"), 'rail-answer');
  assert.equal(await evaluate("document.querySelector('.kana-preview, .spelling-choices')"), null);
  await until('Romaji preview moved native confirm underneath the keyboard', () => evaluate("document.querySelector('button[form=rail-quiz-form]').getBoundingClientRect().bottom <= 512"));
  await evaluate(`document.querySelector('#rail-quiz-form').addEventListener('submit', () => {
    window.__focusAtGrade = document.activeElement?.id;
  }, { once: true, capture: true })`);
  await touchButton('button[type=submit]', '제출');
  await body('정답이에요!');
  assert.equal(await evaluate('window.__focusAtGrade'), 'rail-answer');
  await evaluate(`delete window.visualViewport; window.dispatchEvent(new Event('resize'));`);
  await noSchedule();
  // Correct review advances without a second action.
  await body('파랑, 파란색');
  assert.equal(await evaluate("document.querySelector('.kanji-detail-toggle')"), null);
  assert.equal(await evaluate("document.querySelector('.answer-input-head button')"), null);
  await typeText('rail-answer', 'アオ');
  await click('青');
  await readValue('青');
  await click('제출');
  await body('정답이에요!');
  await click('한자 상세 보기');
  await until('After grading should display kanji', () => evaluate("document.querySelector('.kanji-detail-glyph')?.innerText === '青'"));
  await until('青 stroke order did not load', () => evaluate("document.querySelector('.kanji-strokes-svg')?.querySelectorAll('.kanji-stroke').length === 8"));
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.kanji-detail-toggle')).backgroundColor"), 'rgba(0, 0, 0, 0)');
  assert.equal(await evaluate("document.querySelectorAll('.source-footer').length"), 1);
  assert.equal(await evaluate("document.querySelectorAll('.kanji-detail-panel a').length"), 0);
  await click('획순 재생');
  await until('Stroke animation did not start', () => evaluate("document.querySelector('.kanji-stroke.drawing') !== null"));
  await nextAnswer();
  await body('일본어 표기 답안');
  assert.equal(await evaluate("document.querySelector('.kana-pad')"), null);
  await typeText('rail-answer', 'あおい');
  await readValue('あおい');
  await click('제출');
  await body('정답을 확인해 보세요.');
  await noSchedule();
  await body('읽기는 맞아요. 이 단어는 한자 표기로 답해야 해요.');
  await body('내 답');
  assert.equal(await evaluate(`new URL(document.querySelector('.answer-feedback .word-issue-link').href).pathname`), '/tuski0/haru-jlpt/issues/new');
  const autoMarked = (await readSaved()).daily;
  assert.equal(autoMarked.cards[autoMarked.session.reviewIds[2]].marked, true);
  await verifyResponsiveAction('.dock-feedback .app-primary'); // The last miss stays readable.
  await sleep(1700);
  await body('읽기는 맞아요.');
  await call('Page.reload'); await body('이어서 학습'); await click('이어서 학습');
  await body('읽기는 맞아요.');
  const pinnedStandalone = (await readSaved()).quiz;
  assert.ok(pinnedStandalone && pinnedStandalone.index === 1);
  await nextAnswer();
  await body('오늘 배운 단어 테스트');
  assert.equal(await evaluate("document.querySelector('.rail-nav, .lesson-complete')"), null);
  const orderedCourse = (await readSaved()).courses.daily.quiz.ids;
  const courseLevel = dataset.filter(w => w.levels.includes('N5'));
  const eligibleOrder = firstLesson.newIds.filter(id => spellingQuestionHint(byId.get(id), courseLevel).eligible);
  assert.deepEqual(orderedCourse, eligibleOrder);
  await lessonCount(`1 / ${orderedCourse.length}`);
  for (let i=0; i<orderedCourse.length; i++) {
    if (i === 1) {
      await call('Page.reload'); await body('이어서 학습'); await click('이어서 학습');
      await lessonCount(`2 / ${orderedCourse.length}`);
    }
    const w = byId.get(orderedCourse[i]);
    assert.equal(await evaluate("document.querySelector('.lesson-prompt h1').innerText"), displayedMeaning(w));
    await typeText('rail-answer', w.w);
    await click('제출');
    await body('정답이에요!');
    if (i > 0 && i < orderedCourse.length-1) await nextAnswer(); // optional fast-forward
    if (i < orderedCourse.length-1) await lessonCount(`${i+2} / ${orderedCourse.length}`);
  }
  await body('한 역 더 도착!');
  assert.deepEqual((await readSaved()).quiz,pinnedStandalone);
  await click('학습으로 돌아가기');
  const completed = (await readSaved()).daily;
  assert.deepEqual(completed.session.reviewIds.map(id => completed.cards[id].due), [3, 3, 1].map(n => plusDays(completed.session.day, n)));
  assert.equal(completed.history.at(-1).correct, 2);
  assert.equal(completed.history.at(-1).reviewed, 3);
  assert.equal(Object.keys(completed.cards).length, 3);
  const recorded = await evaluate(`(() => {
    const data = JSON.parse(localStorage.getItem('haru-jlpt-train-local-v1:N5'));
    return {
      session: data.state.daily.session,
      mastered: Object.values(data.state.daily.cards).filter(c => c.step >= 3).length,
      legacy: localStorage.getItem('haru-jlpt-v1'),
    };
  })()`);
  assert.equal(recorded.session.answers[0].correct, true);
  assert.equal(recorded.session.answers[0].mode, 'spelling');
  assert.equal(recorded.session.answers[0].input, '会う');
  assert.equal(recorded.session.answers[1].correct, true);
  assert.equal(recorded.session.answers[1].mode, 'spelling');
  assert.equal(recorded.session.answers[2].correct, false);
  assert.equal(recorded.session.answers[2].mode, 'spelling');
  assert.equal(recorded.mastered, 0);
  assert.equal(recorded.legacy, 'legacy-test-record');
  // Emulate a saved 30-card quiz authored by the old strict-spelling app.
  const oldIds = ['青い', '会う', '青'].map(text => dataset.find(w => w.w === text && w.levels.includes('N5')).id);
  const oldAttempt = { id: oldIds[0], input: '青い', round: 0, correct: true, answer: '青い' };
  const dailyBeforeBatch = (await readSaved()).daily;
  await evaluate(`(() => {
    const key = 'haru-jlpt-train-local-v1:N5';
    const prior = JSON.parse(localStorage.getItem(key));
    const ids = ${JSON.stringify(oldIds)};
    prior.state.phase = 'learn'; prior.state.batchCatalogVersion = 2;
    prior.state.learned = Object.fromEntries(ids.map(id => [id, true]));
    prior.state.quiz = { ids, index: 1, wrong: [], round: 0, attempts: [${JSON.stringify(oldAttempt)}] };
    localStorage.setItem(key, JSON.stringify(prior));
  })()`);
  const enterBatch = async () => { await click('단어장'); await click('30개 묶음 학습'); };
  await call('Page.reload');
  await body('오늘의 학습');
  await enterTest();
  await click('이어서 테스트');
  await body('30개 묶음 입력 테스트');
  await body('만나다');
  assert.deepEqual((await readSaved()).quiz.attempts, [oldAttempt]);
  assert.equal(await evaluate("document.querySelector('.quiz-modes')"), null);
  await verifyResponsiveAction('.batch-quiz .lesson-answer .app-primary');
  await evaluate("document.querySelector('#rail-answer').focus()");
  await evaluate(`(() => {
    const fake = Object.assign(new EventTarget(), { height: 505, offsetTop: 0, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { value: fake, configurable: true });
    window.dispatchEvent(new Event('resize'));
    fake.dispatchEvent(new Event('resize'));
  })()`);
  await hardwareKey('a'); await hardwareKey('u');
  await readValue('au');
  await seesKana('あう');
  await until('30-card confirm moved below the simulated native keyboard', () => evaluate(
    "document.querySelector('.batch-quiz.has-os-keyboard') !== null && document.querySelector('button[form=rail-quiz-form]').getBoundingClientRect().bottom <= 505"
  ));
  await evaluate(`document.querySelector('#rail-answer').blur(); delete window.visualViewport; window.dispatchEvent(new Event('resize'));`);
  await until('30-card focus layout did not reset after blur', () => evaluate("document.querySelector('.batch-quiz.has-os-keyboard') === null"));
  await click('会う');
  await click('제출');
  await body('정답이에요!');
  const resumedBatch = (await readSaved()).quiz;
  assert.equal(resumedBatch.index, 2);
  assert.deepEqual(resumedBatch.attempts[0], oldAttempt);
  assert.deepEqual(resumedBatch.attempts[1], { id: oldIds[1], input: '会う', round: 0, correct: true, answer: '会う' });

  await call('Page.reload');
  await body('오늘의 학습'); await enterTest();
  await click('이어서 테스트');
  await body('파랑, 파란색');
  await evaluate("document.querySelector('.batch-quiz .lesson-close').click()");
  await body('풀던 테스트');
  await click('이어서 테스트');
  await body('파랑, 파란색');
  assert.equal(await evaluate("document.querySelector('.quiz-modes')"), null);
  await evaluate("document.querySelector('#rail-answer').focus()");
  await evaluate(`(() => {
    const fake = Object.assign(new EventTarget(), { height: 505, offsetTop: 0, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { value: fake, configurable: true });
    window.dispatchEvent(new Event('resize'));
  })()`);
  for (const letter of 'hashi') await hardwareKey(letter);
  await seesKana('はし');
  await readValue('hashi');
  assert.deepEqual(new Set(await evaluate(`Array.from(document.querySelectorAll('.spelling-choices button[lang=ja]'), b => b.textContent)`)), new Set(['橋', '箸', '端']));
  assert.equal(await evaluate("document.querySelector('button[form=rail-quiz-form]').disabled"), true);
  assert.equal(await evaluate("document.querySelector('.spelling-choices').getBoundingClientRect().bottom <= 505 && document.querySelector('button[form=rail-quiz-form]').getBoundingClientRect().bottom <= 505"), true);
  await click('橋');
  await readValue('橋');
  assert.equal((await readSaved()).quiz.index, 2); // selecting candidates does not grade
  await typeText('rail-answer', 'ao');
  await seesKana('あお');
  await click('青');
  await readValue('青');
  assert.equal(await evaluate("document.querySelector('.kana-preview, .spelling-choices')"), null);
  await evaluate("document.querySelector('#rail-answer').blur(); delete window.visualViewport; window.dispatchEvent(new Event('resize'));");
  await click('제출');
  await body('정답이에요!');
  await nextAnswer();
  assert.equal((await readSaved()).quiz, null);

  // A newly started input test must not replace an unfinished card-learning phase.
  await body('테스트를 마쳤어요.');
  await click('테스트 메뉴로');
  await enterBatch();
  await body('단어장 · 새 단어 카드');
  assert.equal(await evaluate("document.querySelector('#rail-answer')"), null);
  await evaluate("document.querySelector('.lesson-close').click()");
  await enterTest();
  await evaluate("document.querySelector('.test-other-scopes summary').click()");
  await click('학습한 단어');
  await click('테스트 시작');
  await body('N5 타이핑 테스트');
  assert.equal(await evaluate("document.querySelector('.quiz-modes')"), null);
  assert.equal((await readSaved()).quiz.index, 0);
  assert.equal((await readSaved()).phase, 'learn');
  const firstQuiz = (await readSaved()).quiz;
  assert.ok(firstQuiz.ids.every(id => !byId.get(id).readingOnly && !byId.get(id).typingDisabled));
  // One miss in a manual practice, with no immediate retry round.
  for (let i = 0; i < firstQuiz.ids.length; i++) {
    const id = firstQuiz.ids[i];
    await until('Japanese answer is missing', () => evaluate("!!document.querySelector('#rail-answer')"));
    if (i === 0) await click('모르겠어요');
    else {
      await typeText('rail-answer', byId.get(id).w);
      await click('제출');
    }
    await body(i === 0 ? '정답을 확인해 보세요.' : '정답이에요!');
    await noSchedule();
    await nextAnswer();
  }
  await body('테스트를 마쳤어요.');
  await click('테스트 메뉴로');
  await body('최근 테스트 결과');
  const stateAfterBatch = await readSaved();
  assert.equal(stateAfterBatch.quiz, null);
  assert.equal(stateAfterBatch.phase, 'learn');
  assert.equal(stateAfterBatch.position, 0);
  assert.deepEqual(stateAfterBatch.daily.session, dailyBeforeBatch.session);
  assert.ok(stateAfterBatch.daily.history.at(-1).typed > (dailyBeforeBatch.history.at(-1).typed ?? 0));
  assert.deepEqual(stateAfterBatch.daily.cards, dailyBeforeBatch.cards);
  assert.equal(stateAfterBatch.tests.at(-1).correct, firstQuiz.ids.length - 1);
  await click('마이페이지');
  await click('학습 기록');
  await body('타이핑 테스트');

  // Same-day recall opens directly at question 1, in the actual saved card order.
  await click('← 마이페이지로 돌아가기');
  await until('Profile history link disappeared', () => evaluate("!!document.querySelector('.profile-menu .simple-row-action')"));
  assert.equal(await evaluate(`document.querySelector(${JSON.stringify(weekSelector)})`), null);
  await captureWorkspace('profile');
  await click('학습');
  await body('1일 연속 학습');
  await assertWeek(1, true);
  await verifyWeekHierarchy(true);
  // A previous test's dismissible toast is not part of the normal daily layout.
  await evaluate("document.querySelector('.message[role=status] button')?.click()");
  await changeViewport(320, 640);
  await until('Completed daily action falls underneath the mobile navigation', () => evaluate(
    "innerWidth === 320 && document.querySelector('.mission-action')?.getBoundingClientRect().bottom <= document.querySelector('.rail-nav').getBoundingClientRect().top"
  ));
  await captureWorkspace('daily-completed');
  await changeViewport(390, 844);
  await click('단어장');
  await body('뜻 가리기');
  await verifyResponsiveAction('section[aria-label="회차별 학습"] > .app-primary');
  assert.equal(await evaluate("document.querySelector('.shelf-word strong').innerText"), '会う');
  await captureWorkspace('wordbook');
  // Directory navigation should replace 30 rows rather than piling up hundreds.
  await evaluate("document.querySelector('.shelf-pagination button:last-child').click()");
  await until('Next word page did not replace the first page', () => evaluate("document.querySelector('.shelf-ranges select').value === '1' && document.querySelector('.shelf-word strong').innerText !== '会う'"));
  assert.equal(await evaluate("document.querySelectorAll('.shelf-word').length"), 30);
  await evaluate("document.querySelector('.shelf-ranges select').value='3'; document.querySelector('.shelf-ranges select').dispatchEvent(new Event('change', {bubbles:true}))");
  await until('Direct word-range jump did not update', () => evaluate("document.querySelector('.shelf-ranges select').value === '3'"));
  await evaluate("document.querySelector('.shelf-ranges select').value='0'; document.querySelector('.shelf-ranges select').dispatchEvent(new Event('change', {bubbles:true}))");
  await until('Returning to the first range lost the first word', () => evaluate("document.querySelector('.shelf-word strong').innerText === '会う'"));
  await click('뜻 가리기');
  await click('뜻 보기');
  await body('(사람을) 만나다');
  assert.equal(await evaluate("document.querySelectorAll('.meaning-mask[aria-expanded=true]').length"), 1);
  await click('뜻 모두 보기');
  await enterTest();
  await body('오늘의 학습에서 본 순서 그대로');
  await captureWorkspace('typing-test');
  assert.equal(await evaluate("document.body.innerText.includes('타이핑으로 외우기')"), false);
  await click('오늘 배운 단어 테스트');
  const initial = (await readSaved()).quiz;
  const lessonIds = stateAfterBatch.daily.testLesson.ids;
  const eligibleWords = dataset.filter(word => word.levels.includes('N5'));
  const expected = lessonIds.filter(id => byId.has(id) && spellingQuestionHint(byId.get(id), eligibleWords).eligible);
  assert.deepEqual(initial.ids, expected);
  assert.equal(initial.guided, undefined);
  await lessonCount(`1 / ${expected.length}`);
  assert.equal(await evaluate("document.querySelector('.preview-content')"), null);
  await click('모르겠어요');
  await body('정답을 확인해 보세요.');
  await nextAnswer();
  for (const id of expected.slice(1)) {
    await until('Expected next question', async () => {
      const q = (await readSaved()).quiz;
      return q?.ids[q.index] === id;
    });
    await typeText('rail-answer', byId.get(id).w);
    await click('제출');
    await body('정답이에요!');
    await nextAnswer();
  }
  await body('아직 헷갈리는 단어 1개');
  const afterTyping = await readSaved();
  assert.equal(afterTyping.quiz, null);
  assert.deepEqual({ ...afterTyping.daily, history: stateAfterBatch.daily.history }, stateAfterBatch.daily);
  assert.equal(afterTyping.daily.history.at(-1).typed, stateAfterBatch.daily.history.at(-1).typed + expected.length);
  assert.deepEqual(afterTyping.tests.at(-1).missedIds, [expected[0]]);
  await click('헷갈린 1개만 다시 테스트');
  await lessonCount('1 / 1');
  assert.deepEqual((await readSaved()).quiz.ids, [expected[0]]);
  await evaluate("document.querySelector('.batch-quiz .lesson-close').click()");
  await body('풀던 테스트');
  await click('다른 범위로 시작하기');
  await click('취소');
  await click('다른 범위로 시작하기');
  await click('이번 테스트 지우기');
  await body('오늘 배운 단어');
  assert.deepEqual(await readSaved(), afterTyping);

  // A previously saved guided preview opens immediately without dropping its IDs.
  await evaluate(`(() => {
    const key = 'haru-jlpt-train-local-v1:N5';
    const saved = JSON.parse(localStorage.getItem(key));
    saved.state.quiz = ${JSON.stringify({ kind: 'practice', guided: 'preview', ids: expected.slice(0, 2), index: 0, wrong: [], round: 0, attempts: [] })};
    localStorage.setItem(key, JSON.stringify(saved));
  })()`);
  await call('Page.reload'); await body('오늘의 학습'); await enterTest(); await click('이어서 테스트');
  await lessonCount('1 / 2');
  assert.deepEqual((await readSaved()).quiz.ids, expected.slice(0, 2));
  assert.equal(await evaluate("document.querySelector('.preview-content')"), null);
  await evaluate("document.querySelector('.batch-quiz .lesson-close').click()");
  await body('풀던 테스트');

  await level('N4');
  // A legacy open 29-card batch is resumable even though new units are fixed at 30.
  await evaluate("localStorage.setItem('haru-jlpt-train-local-v1:N4', JSON.stringify({version:1,state:{learned:{},difficult:{},batch:0,position:0,phase:'learn',review:[],reviewIndex:0,pending:[],quiz:null,batchCatalogVersion:2}}))");
  await call('Page.reload'); await body('오늘의 학습');
  await click('학습'); await body('1일 연속 학습');
  await assertWeek(1, true); // N5's completion is still checked on N4 before any N4 lesson.
  await enterBatch();
  await body('단어장 · 새 단어 카드');
  await verifyStableCardHints();
  // N4's original batch 1 has 29 active entries after reviewed deduplication.
  const n4BatchLength = 29;
  for (let i = 0; i < n4BatchLength; i++) {
    await body(`${i + 1} / ${n4BatchLength}`);
    await hints(false, false);
    if (i === 0) {
      await click('뜻 보기'); await hints(false, true);
      await evaluate("document.querySelector('.lesson-close').click()");
      await enterBatch(); await body('단어장 · 새 단어 카드'); await hints(false, false);
      await click('발음 보기'); await hints(true, false);
    }
    if (i === n4BatchLength - 1) {
      const before = await evaluate("JSON.parse(localStorage.getItem('haru-jlpt-train-local-v1:N4')).state");
      await click(easy); await body('30개 묶음 입력 테스트'); await click('실행 취소');
      await body('단어장 · 새 단어 카드'); await lessonCount(`${n4BatchLength} / ${n4BatchLength}`);
      assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem('haru-jlpt-train-local-v1:N4')).state"), before);
      // A new page must restore the committed undo, never the cancelled test.
      await call('Page.reload'); await body('오늘의 학습'); await enterBatch();
      await lessonCount(`${n4BatchLength} / ${n4BatchLength}`);
    }
    await click(i === 0 ? hard : easy);
  }
  await body('30개 묶음 입력 테스트');
  assert.equal(await evaluate("document.querySelector('.rail-nav')"), null);
  const savedN4 = await evaluate("JSON.parse(localStorage.getItem('haru-jlpt-train-local-v1:N4')).state");
  assert.equal(savedN4.phase, 'home');
  assert.deepEqual(savedN4.review, []);
  assert.deepEqual(savedN4.daily?.cards ?? {}, {});
  const pendingMissIds = Object.keys(savedN4.difficult);
  assert.equal(pendingMissIds.length, 1);
  let n4 = await evaluate("JSON.parse(localStorage.getItem('haru-jlpt-train-local-v1:N4')).state");
  assert.deepEqual(n4.courses.batch.quiz.ids, pendingMissIds);
  await click('모르겠어요');
  await body('정답을 확인해 보세요.');
  await noSchedule();
  await nextAnswer();
  await body('한 묶음을 마쳤어요!');
  await click('단어장으로 돌아가기');
  n4 = await evaluate("JSON.parse(localStorage.getItem('haru-jlpt-train-local-v1:N4')).state");
  assert.equal(n4.daily.cards[pendingMissIds[0]].due, plusDays(completed.session.day, 1));
  await click('학습');
  await body('오늘의 학습');
  await click('학습 시작');
  await lessonCount('1 / 30');
  const pendingN4 = await evaluate("JSON.parse(localStorage.getItem('haru-jlpt-train-local-v1:N4')).state.daily.session");
  assert.deepEqual(pendingN4.reviewIds, []);
  assert.ok(pendingN4.newIds.every(id => !savedN4.learned[id]));
  for (let i = 0; i < pendingN4.newIds.length; i++) {
    await lessonCount(`${i + 1} / 30`);
    await click('아는 단어');
  }
  await body('오늘 배운 단어 테스트');
  // No card or miss repeated in a review round; the ordered spelling test opens directly.
  assert.equal(await evaluate("document.querySelector('.rail-nav')"), null);
  await evaluate("document.querySelector('.batch-quiz .lesson-close').click()");
  await body('1일 연속 학습');
  await assertWeek(1, true); // Finishing two levels on the same date never adds a second check.

  // Existing N2 study records may contain a reading-only symbol. It stays
  // available as a spaced card, but is neither asked nor graded in typing.
  await level('N2');
  const symbol = dataset.find(word => word.w === '×' && word.levels.includes('N2'));
  const candidate = dataset.find(word => word.w === 'アクセント' && word.levels.includes('N2'))
    ?? dataset.find(word => /^\p{Script=Katakana}+$/u.test(word.w) && word.levels.includes('N2') && !word.readingOnly
      && spellingQuestionHint(word, dataset.filter(w => w.levels.includes('N2'))).eligible);
  assert.ok(symbol?.readingOnly && candidate);
  await evaluate(`(() => {
    const id = ${JSON.stringify(symbol.id)};
    const state = { learned: { [id]: true }, difficult: { [id]: true }, batch:0, position:0, phase:'home', review:[], reviewIndex:0, pending:[],
      quiz: { kind:'practice', ids:[id, ${JSON.stringify(candidate.id)}], index:0, wrong:[], round:0, attempts:[] } };
    localStorage.setItem('haru-jlpt-train-local-v1:N2', JSON.stringify({ version:1, state }));
  })()`);
  await call('Page.reload'); await body('오늘의 학습');
  await enterTest(); await click('이어서 테스트'); await lessonCount('1 / 1');
  await body(candidate.ko);
  const hira = candidate.w.replace(/[ァ-ヶ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  await typeText('rail-answer', hira);
  await click('제출'); await body('정답을 확인해 보세요.'); await nextAnswer(); await body('테스트를 마쳤어요.');
  const n2 = () => evaluate("JSON.parse(localStorage.getItem('haru-jlpt-train-local-v1:N2')).state");
  assert.equal((await n2()).difficult[symbol.id], true);
  assert.deepEqual((await n2()).tests.at(-1).missedIds, [candidate.id]);
  await click('헷갈린 1개만 다시 테스트');
  await typeText('rail-answer', candidate.w);
  await click('제출'); await body('정답이에요!'); await body('모두 기억했어요!');
  await click('테스트 메뉴로'); await click('학습'); await click('학습 시작');
  for (let i=0, total=(await n2()).daily.session.newIds.length; i<total; i++) { await click('아는 단어'); }
  await body('복습 카드'); await body(symbol.w);
  assert.equal(await evaluate("document.querySelector('#rail-answer')"), null);
  const beforeFinalReview = await n2();
  await click('모르는 단어'); await body('오늘 배운 단어 테스트'); await click('실행 취소');
  await body('복습 카드'); await body(symbol.w);
  assert.deepEqual(await n2(), beforeFinalReview); // due, streak, and the auto-created typing run
  await click('발음 보기'); await hints(true, false); await body('ばつ'); await click('아는 단어');
  await body('오늘 배운 단어 테스트');
  assert.ok(!(await n2()).courses.daily.quiz.ids.includes(symbol.id));

  // A newer guest write from another tab must not be overwritten by undo.
  const competing = await evaluate(`(() => {const k='haru-jlpt-train-local-v1:N2'; const p=JSON.parse(localStorage.getItem(k)); p.state.learned.concurrent=true; localStorage.setItem(k,JSON.stringify(p)); return p.state;})()`);
  await click('실행 취소'); await body('다른 기기 또는 탭에서 학습 기록이 바뀌었습니다.');
  assert.deepEqual(await n2(), competing);
  await click('최신 기록 불러오기'); await body('오늘의 학습');
  assert.ok(await evaluate("!!document.querySelector('.rail-nav')"));

  await (await import('./browser-filtered-practice.mjs')).filteredPractice({ dataset, evaluate, call, until, body, click, lessonCount, hints, typeText, level });

  console.log('Chromium production smoke passed: installable standalone manifest and icons; 320/390/430/681/768/1280/1440 layouts; same-order daily typing, direct retry, streak across levels, My Page history, legacy test resume, wordbook meaning cover; search and real records; full focus mode; reload/resume; completion; sequential romaji preview, incomplete block, and native IME; strict spelling, configured kana pad and auto-conversion, 50-question and 30-card sessions; simulated native viewport; numbered/animated kanji; 30-card old quiz persisted/continued; second tests only for first-pass misses, hidden schedules, no repeated retries, 30-card completion, daily integration, last-card undo, stale-tab protection, and filtered difficult-word practice.');
} finally {
  ws?.close();
  browser.kill();
  next?.kill();
  await sleep(260);
  await rm(profile, { force: true, recursive: true, maxRetries: 2 });
}
