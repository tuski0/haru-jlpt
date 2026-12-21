// Build for the local fake Auth/Data service; never point this at a real account.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { createServer as httpServer } from 'node:http';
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
assert.ok(!process.env.HARU_LIVE_URL, 'Local fixtures only.');
const url = `http://127.0.0.1:${port}`;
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
const fixturePort = 48973;
const user = '00000000-0000-4000-9000-000000000001';
const apiKey = 'sb_publishable_fake_for_visual_test';
const now = Math.floor(Date.now()/1000);
const jwt = [ {alg:'HS256',typ:'JWT'}, { sub:user,exp:now+3600,role:'authenticated' } ].map(v=>Buffer.from(JSON.stringify(v)).toString('base64url')).join('.')+'.dGVzdA';
const session = { access_token:jwt, refresh_token:'local-fixture-only',expires_in:3600,expires_at:now+3600,token_type:'bearer',user:{id:user,aud:'authenticated',role:'authenticated',app_metadata:{provider:'google'},user_metadata:{},created_at:new Date().toISOString()} };
const marks=new Map(), study=new Map(); let position=null, denied=false, denyKanjiRead=false, preflight=0;
const fixture=httpServer(async (req,res)=>{
  const endpoint=new URL(req.url,'http://localhost');
  const cors={'access-control-allow-origin':url,'access-control-allow-headers':'apikey,x-client-info,authorization,content-type,accept,prefer,accept-profile,content-profile,range,range-unit,x-supabase-api-version','access-control-allow-methods':'GET,POST,PATCH,OPTIONS'};
  const reply=(status,data) => { res.writeHead(status,{...cors,'content-type':'application/json'});res.end(data===undefined?'':JSON.stringify(data)); };
  if(req.method==='OPTIONS'){reply(204);return;}
  if(req.headers.apikey!==apiKey){reply(401,{});return;}
  if(endpoint.pathname==='/auth/v1/settings'){preflight++;reply(200,{external:{google:false}});return;}
  if(req.headers.authorization!=='Bearer '+jwt){reply(401,{});return;}
  if(endpoint.pathname==='/auth/v1/user'){reply(200,session.user);return;}
  const table=endpoint.pathname.split('/').pop();
  if(req.method==='GET'){
    if(endpoint.searchParams.get('user_id')!=='eq.'+user){reply(403,{});return;}
    const grade=endpoint.searchParams.get('level');
    if(table==='study_progress') reply(200,[...study.values()].filter(r=>grade?.startsWith('neq.')?r.level!==grade.slice(4):r.level===grade?.slice(3)));
    else if(table==='kanji_progress' && denyKanjiRead) reply(403,{message:'fixture read blocked'});
    else if(table==='kanji_progress') reply(200,[...marks].map(([glyph,mark])=>({glyph,mark})).slice(Number(endpoint.searchParams.get('offset')),Number(endpoint.searchParams.get('offset'))+Number(endpoint.searchParams.get('limit'))));
    else if(table==='kanji_position') reply(200,position?[position]:[]);
    else reply(404,{});
    return;
  }
  if(denied){reply(403,{message:'fixture offline'});return;}
  let raw='';for await(const b of req)raw+=b; const change=JSON.parse(raw);
  if(req.method==='POST' && change.user_id!==user){reply(403,{});return;}
  if(table==='kanji_progress'){marks.set(change.glyph,change.mark);reply(201);return;}
  if(table==='kanji_position'){position={...position,...change};reply(201);return;}
  if(table==='study_progress'){
    if(req.method==='PATCH'){
      const level=endpoint.searchParams.get('level')?.slice(3);
      const old=study.get(level);
      if(endpoint.searchParams.get('user_id')!=='eq.'+user || !old || endpoint.searchParams.get('version')!=='eq.'+old.version){reply(200,[]);return;}
      study.set(level,{...old,...change});reply(200,[{version:change.version}]);return;
    }
    if(study.has(change.level)){reply(409,{code:'23505'});return;}
    study.set(change.level,change);reply(201,[{version:change.version}]);return;
  }
  reply(404,{});
});
try {
  await new Promise((ok,fail)=>fixture.listen(fixturePort,'127.0.0.1',ok).on('error',fail));
  await until('Local build not ready',async ()=>(await fetch(url)).ok);
  const debugPort=await until('Could not connect to Chrome',async ()=>(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);
  const pages=await (await fetch('http://127.0.0.1:'+debugPort+'/json/list')).json();
  const {call,evaluate}=await connectPage(pages[0]);
  const body=t=>until('Expected '+t,()=>evaluate('document.body?.innerText.includes('+JSON.stringify(t)+')'));
  const click=t=>until('No enabled '+t,()=>evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>!b.disabled&&b.innerText.trim().startsWith(${JSON.stringify(t)}));if(b)b.click();return !!b})()`));
  const toAccount=async () => { await evaluate("localStorage.setItem('sb-127-auth-token',"+JSON.stringify(JSON.stringify(session))+")"); await call('Page.reload'); await body('오늘의 학습'); await click('마이페이지'); await body('로그아웃'); };
  await call('Page.navigate',{url});await body('오늘의 학습');
  await click('마이페이지');await body('계정에 자동으로 올라가지 않아요');
  assert.equal(await evaluate("document.querySelector('.profile-account details')"),null);
  await click('Google로 계속하기');await body('Google 로그인은 아직 준비 중');
  assert.equal(await evaluate('location.origin'),url); assert.equal(preflight,1);
  const guestWord=JSON.stringify({version:1,state:{learned:{'1':true}}});
  await evaluate("localStorage.setItem('haru-jlpt-train-local-v1:N5',"+JSON.stringify(guestWord)+");localStorage.setItem('haru-jlpt-kanji-mark-v2:local:水','review')");
  await toAccount();await body('이 기기 기록 가져오기');assert.equal(study.size,0);
  assert.equal(await evaluate("document.querySelector('.profile-account details').open"),false);
  await evaluate("document.querySelector('.profile-account details summary').click()");
  await body('이 기기에서 확인된 서버 저장이 아직 없어요');
  denied=true;await click('이 기기 기록 가져오기');await body('저장하지 못했어요 · 다시 시도');
  await body('같은 동작을 한 번 더 해 주세요');
  assert.equal(study.size,0);assert.equal(await evaluate("!!document.querySelector('.profile-account time')"),false);
  assert.equal(await evaluate("document.body.innerText.includes('연결되면 동기화')"),false);
  denied=false;await click('이 기기 기록 가져오기');await until('Explicit import not saved',()=>study.get('N5')?.version===1);
  await body('이 기기의 마지막 서버 저장:');
  assert.equal(await evaluate("document.body.innerText.includes('저장하지 못했어요')"),false);
  const receiptKey='haru-jlpt-server-save-v1:'+user;
  const receipt=()=>evaluate('JSON.parse(localStorage.getItem('+JSON.stringify(receiptKey)+'))');
  const wordReceipt=await receipt();assert.equal(wordReceipt.area,'words');
  assert.equal(await evaluate("localStorage.getItem('haru-jlpt-train-local-v1:N5')"),guestWord);
  // Two devices observe an empty grade; one inserts first. The first
  // writer's data must survive and the stale client must offer a reload.
  await evaluate("localStorage.setItem('haru-jlpt-train-local-v1:N4',"+JSON.stringify(guestWord)+")");
  await click('목표 급수');await click('N4');await body('이 기기의 N4 진도 가져오기');
  study.set('N4',{user_id:user,level:'N4',state:{learned:{other:true}},version:1});
  await click('이 기기 기록 가져오기');await body('다른 기기에서 학습 기록이 바뀌었습니다.');
  assert.deepEqual(study.get('N4').state.learned,{other:true});
  await click('최신 기록 불러오기');await body('기기 간 진도 동기화');
  assert.equal(await evaluate("document.body.innerText.includes('이 기기 기록 가져오기')"),false);
  marks.set('月','seen');denyKanjiRead=true;await click('한자');await body('계정의 한자 진도를 불러오지 못했어요');
  assert.deepEqual(await receipt(),wordReceipt);
  assert.equal(await evaluate("document.body.innerText.includes('연결되면 동기화')"),false);
  denyKanjiRead=false;await click('다시 연결하기');await body('공부한 한자');
  await click('이 묶음 공부하기');await body('한자 1 / 10');
  assert.equal(await evaluate("document.querySelector('dialog[open], .rail-nav')"),null);
  await click('읽기 테스트');await click('모르겠어요');await body('읽기를 확인해 보세요.');
  await until('Mark/position not uploaded',()=>marks.get('一')==='review'&&position?.cursor?.glyph==='一');
  assert.equal(marks.get('月'),'seen');assert.equal(marks.has('水'),false);
  await until('Confirmed kanji receipt not stored',async ()=> (await receipt())?.area==='kanji');
  const kanjiReceipt = await receipt();
  denied=true;
  await click('다음 단어');
  await evaluate(`(() => {
    const input=document.querySelector('#rail-answer');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'ひとつ');
    input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await click('정답 확인');await body('한자 2 / 10');
  await click('읽기 테스트');await click('모르겠어요');
  await until('Offline mark not queued',()=>evaluate(`Object.keys(localStorage).some(k=>k.startsWith('haru-jlpt-kanji-pending-v1:')&&k.endsWith('mark:二'))`));
  await body('이 기기에 저장됨 · 연결되면 동기화');
  assert.equal(await evaluate("document.querySelector('[aria-label=\"한자 연속 학습\"]').innerText.includes('연결되면 동기화')"),true);
  assert.deepEqual(await receipt(),kanjiReceipt);
  await evaluate("document.querySelector('[aria-label=\"한자 학습 잠시 멈추기\"]').click()");await body('이 기기에 저장됨 · 연결되면 동기화');
  denied=false;await click('다시 연결하기');await until('Queued change not retried',()=>marks.get('二')==='review'&&position.cursor.glyph==='二');
  await until('Cleared queue should be quiet',()=>evaluate("!document.body.innerText.includes('연결되면 동기화')"));
  // A fresh browser storage (second simulated device) must recover server data.
  await evaluate('localStorage.clear()');await toAccount();await click('한자');await body('다시 볼 한자');
  await until('Fresh browser did not restore cursor',()=>evaluate("document.querySelector('.joyo-plan .app-primary').innerText.includes('二')"));
  assert.equal(await evaluate("localStorage.getItem('haru-jlpt-kanji-mark-v2:"+user+":一')"),'review');
  assert.equal(await evaluate("localStorage.getItem('haru-jlpt-kanji-mark-v2:"+user+":月')"),'seen');
  // Word ratings save immediately; undo itself is a new version-checked write.
  await click('학습'); await body('오늘의 학습'); await click('학습 시작'); await body('새 단어 카드');
  const startRow=structuredClone(study.get('N5'));
  await click('모르는 단어'); await body('실행 취소'); await click('실행 취소');
  await until('Server did not commit the undo',()=>study.get('N5').version===startRow.version+2);
  assert.deepEqual(study.get('N5').state,startRow.state);
  await click('아는 단어'); await body('실행 취소');
  const competitor=structuredClone(study.get('N5'));competitor.version++;competitor.state.learned.elsewhere=true;
  study.set('N5',competitor);await click('실행 취소');await body('다른 기기에서 학습 기록이 바뀌었습니다.');
  assert.deepEqual(study.get('N5'),competitor);
  console.log('Chromium: disabled Google stays in guest, explicit import, stale grade import conflict, quiet successful saves, failure vs queued copy, confirmed receipt, no guest kanji upload, independent marks, saved cursor, offline retry and fresh storage restore passed (fixture Auth/Data API, no real OAuth).');
} finally {
  fixture.closeAllConnections(); fixture.close();
  sockets.forEach(socket=>socket.close());browser.kill();next?.kill();await sleep(260);
  await rm(profile,{force:true,recursive:true,maxRetries:2});
}
