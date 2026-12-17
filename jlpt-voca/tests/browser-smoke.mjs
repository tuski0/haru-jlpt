import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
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
const url = `http://127.0.0.1:${port}`;
const next = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', String(port)], { cwd: workdir, stdio: ['ignore', 'ignore', 'inherit'] });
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
    const result = await call('Runtime.evaluate', { expression, returnByValue: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? 'Browser evaluation failed.');
    return result.result.value;
  }
  const body = text => until(`Expected browser text: ${text}`, () => evaluate(`document.body?.innerText.includes(${JSON.stringify(text)})`));
  const click = text => until(`Could not click: ${text}`, () => evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find(node => !node.disabled && node.innerText.trim().startsWith(${JSON.stringify(text)}));
    if (!button) return false; button.click(); return true;
  })()`));
  const lessonCount = text => until(`Expected study progress ${text}`, () => evaluate(`document.querySelector('.lesson-top strong')?.innerText === ${JSON.stringify(text)}`));
  const level = target => evaluate(`(() => {
    const select = document.querySelector('select[aria-label="목표 급수"]');
    select.value = ${JSON.stringify(target)}; select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);

  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await call('Page.navigate', { url });
  await body('로컬 모드');
  await body('오늘의 학습');
  const viewports = [[320, 640], [390, 844], [430, 932], [1280, 800], [1440, 900]];
  const changeViewport = (width, height) => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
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
  await verifyResponsiveAction('.mission-card .app-primary');
  await click('단어장');
  await body('단어 검색');
  assert.equal(await evaluate("document.querySelector('a[href=\"https://tuski0.github.io/haru-jlpt/\"]') !== null"), true);
  await evaluate(`(() => {
    const input = document.getElementById('rail-word-search');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'파란색');
    input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await body('검색 결과');
  assert.equal(await evaluate("document.querySelector('.shelf-row [lang=ja]')?.innerText"), '青');
  await click('기록');
  await body('아직 마친 학습이 없어요');
  await click('학습');
  await evaluate("localStorage.setItem('haru-jlpt-v1', 'legacy-test-record')");
  await click('학습 시작');
  await lessonCount('1 / 10');
  await verifyResponsiveAction('.lesson-actions .app-primary');
  assert.equal(await evaluate("document.querySelector('.rail-nav')"), null);
  assert.equal(await evaluate("document.querySelectorAll('.lesson-actions button').length"), 1);
  await click('읽기·뜻 보기');
  await body('아, 오');
  await click('다시 볼래요');
  await lessonCount('2 / 10');
  await call('Page.reload');
  await body('이어서 학습');
  await click('이어서 학습');
  await lessonCount('2 / 10');
  for (let i = 1; i < 10; i++) {
    await click('읽기·뜻 보기');
    await click(i === 9 ? '학습 마치기' : '다음 단어');
  }
  await body('한 역 더 도착!');
  await body('복습 없음');
  assert.equal(await evaluate("document.querySelector('.rail-nav')"), null);
  await click('학습으로 돌아가기');
  await body('오늘 학습 완료!');
  await click('기록');
  await body('새 단어 10개');
  await level('N4');
  await body('N4 누적 학습');
  await click('단어장');
  await click('30개 묶음');
  await body('학습한 묶음 테스트');
  await call('Page.reload');
  await until('Selected grade was not restored', () => evaluate("document.querySelector('select[aria-label=\"목표 급수\"]')?.value === 'N4'"));
  await level('N5');
  await body('오늘 학습 완료!');

  await call('Page.addScriptToEvaluateOnNewDocument', { source: `
    (() => {
      const BaseDate = globalThis.Date;
      const testNow = () => { const d = new BaseDate(); d.setDate(d.getDate() + 1); return d.getTime(); };
      function TestDate(...args) {
        if (!new.target) return new BaseDate(testNow()).toString();
        return Reflect.construct(BaseDate, args.length ? args : [testNow()], new.target);
      }
      Object.setPrototypeOf(TestDate, BaseDate);
      TestDate.prototype = BaseDate.prototype;
      TestDate.now = testNow;
      globalThis.Date = TestDate;
    })();

  ` });
  await call('Page.reload');
  await body('오늘의 학습');
  await click('학습 시작');
  await body('새 단어');
  for (let i = 0; i < 10; i++) {
    await click('읽기·뜻 보기');
    await click(i === 9 ? '복습 시작' : '다음 단어');
  }
  await body('일본어 답안');
  await verifyResponsiveAction('.lesson-answer .app-primary');
  assert.equal(await evaluate('document.querySelector("button[form=rail-quiz-form]").disabled'), true);
  await evaluate(`(() => {
    const input = document.getElementById('rail-answer');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'ああ');
    input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await click('정답 확인');
  await body('정답이에요!');
  await body('3일 뒤 복습');
  await click('다음 문제');
  await click('모르겠어요');
  await body('다음 복습 때 다시 볼게요.');
  await body('내일 다시 복습');
  const recorded = await evaluate(`(() => {
    const data = JSON.parse(localStorage.getItem('haru-jlpt-train-local-v1:N5'));
    return {
      session: data.state.daily.session,
      mastered: Object.values(data.state.daily.cards).filter(c => c.step >= 3).length,
      legacy: localStorage.getItem('haru-jlpt-v1'),
    };
  })()`);
  assert.equal(recorded.session.answers[0].correct, true);
  assert.equal(recorded.session.answers[1].correct, false);
  assert.equal(recorded.mastered, 0);
  assert.equal(recorded.legacy, 'legacy-test-record');
  console.log('Chromium production smoke passed: 320/390/430/1280/1440 layouts; search and real records; full focus mode; reload/resume; completion; next-day feedback and skip; legacy and 30-card flows.');
} finally {
  ws?.close();
  browser.kill();
  next.kill();
  await sleep(260);
  await rm(profile, { force: true, recursive: true, maxRetries: 2 });
}
