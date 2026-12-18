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
  const storage = () => evaluate("JSON.parse(localStorage.getItem('haru-jlpt-kanji-progress-v1:local'))");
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
  await body('2,136자 중 60자 표시');
  assert.equal(await evaluate("document.querySelector('.kanji-grid button').dataset.glyph"), '亜');
  await snapshot('joyo-grid');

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
  await click('한자 60자 더 보기');
  await body('2,136자 중 120자 표시');
  await enter('水'); await searchResult(1, '水');
  await openGlyph('水');
  await body('スイ');
  await body('4획');
  assert.equal(await evaluate("document.querySelectorAll('.kanji-strokes-number').length"), 4);
  await click('첫 획');
  await body('1 / 4');
  await click('다음 획');
  await body('2 / 4');
  assert.equal(await evaluate("document.querySelectorAll('dialog[open] .kanji-stroke.current').length"), 1);
  await snapshot('joyo-detail-320');
  await view(390, 844);
  await snapshot('joyo-detail-390');
  await pressMark(0);
  assert.deepEqual(await storage(), { 水: 'seen' });
  await pressMark(1);
  assert.deepEqual(await storage(), { 水: 'review' });
  await evaluate("document.querySelector('dialog[open] button[aria-label=\"한자 상세 닫기\"]').click()");
  await until('Focus not restored to the selected character', () => evaluate("!document.querySelector('dialog[open]') && document.activeElement.dataset.glyph === '水'"));
  await enter('みず');
  await until('Reading search omitted 水', () => evaluate("document.querySelector('.kanji-grid button')?.dataset.glyph === '水'"));
  await enter('ｽｲ');
  await until('Half-width reading search omitted 水', () => evaluate("!!document.querySelector('.kanji-grid button[data-glyph=\"水\"]')"));
  await enter('叱'); await searchResult(1, '𠮟');
  await enter('𠮟'); await searchResult(1, '𠮟');
  await openGlyph('𠮟'); await body('しかる');
  await until('U+20B9F did not render a numbered diagram', () => evaluate("!!document.querySelector('.kanji-strokes-svg .kanji-strokes-number')"));
  await evaluate("document.querySelector('dialog[open] button[aria-label=\"한자 상세 닫기\"]').click()");
  await enter(''); await click('다시 보기'); await searchResult(1, '水');
  await level('N2');
  await click('다시 보기'); await searchResult(1, '水');
  assert.deepEqual(await storage(), { 水: 'review' });
  await call('Page.reload');
  await body('오늘의 학습'); await body('N2');
  await openNav('한자'); await click('다시 보기'); await searchResult(1, '水');
  await openGlyph('水');
  await until('Review mark lost after reload', () => evaluate("document.querySelector('.kanji-mark button:last-child').getAttribute('aria-pressed') === 'true'"));
  await pressMark(1);
  assert.deepEqual(await storage(), {});
  await evaluate("document.querySelector('dialog[open] button[aria-label=\"한자 상세 닫기\"]').click()");
  await body('다시 보기로 표시한 한자가 아직 없어요.');
  await until('Focus not restored to search when marked item disappears', () => evaluate("document.activeElement.id === 'joyo-query'"));
  assert.equal(await evaluate("Object.keys(localStorage).some(key => key.startsWith('haru-jlpt-train-local-v1:'))"), false);

  // Fail both requests. Character search, markings, fallback, and retry still work.
  await call('Fetch.enable', { patterns: [{ urlPattern: '*joyo-readings.json' }, { urlPattern: '*jlpt-kanji-strokes.json' }] });
  await call('Page.reload');
  await body('오늘의 학습');
  await openNav('한자');
  await body('한자 자체는 검색할 수 있어요.');
  await enter('水'); await searchResult(1, '水'); await openGlyph('水');
  await body('획순 자료를 불러오지 못했어요.');
  await pressMark(0);
  assert.deepEqual(await storage(), { 水: 'seen' });
  await call('Fetch.disable');
  await click('읽기 다시 불러오기'); await body('スイ');
  await click('획순 다시 불러오기'); await body('4획');
  console.log('Chromium kanji checks passed: readings and numbered strokes, 5 tabs at eight viewport widths, both variants of shikaru, grade-change and reload persistence, reading/diagram failures and retries.');
} finally {
  ws?.close(); browser.kill(); next?.kill();
  await sleep(260);
  await rm(profile, { force: true, recursive: true, maxRetries: 2 });
}
