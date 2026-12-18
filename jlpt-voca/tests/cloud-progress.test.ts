import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { googleEnabled } from '../lib/google-login.ts';
import { enqueueKanji, flushKanji, pendingKanji, readCloudKanji, saveCloudChange } from '../lib/joyo-cloud.ts';

function local() {
  const values = new Map<string, string>();
  return { get length(){ return values.size; }, key: (n: number) => [...values.keys()][n] ?? null, removeItem: (k: string) => { values.delete(k); },
    setItem: (k: string,v: string) => { values.set(k,v); }, getItem: (k: string) => values.get(k) ?? null };
}
test('provider preflight allows only explicitly enabled Google; no user token or redirect', async () => {
  for (const external of [{google: true}, {google: false}, {}]) assert.equal(
    await googleEnabled('https://example.invalid','pub',async (url, opts) => {
      assert.equal(url.toString(),'https://example.invalid/auth/v1/settings');
      assert.deepEqual(opts?.headers,{apikey:'pub'}); assert.equal(opts?.credentials,'omit');
      return Response.json({external});
    }), 'google' in external && external.google === true);
  await assert.rejects(googleEnabled('https://example.invalid','pub',async () => new Response('',{status:503})));
});
test('account outbox preserves independent and changed-while-saving edits; guest and other account remain private',async () => {
  const store=local(), allowed=new Set(['日','月']);
  enqueueKanji(store,'A',{glyph:'日',mark:'seen'}); enqueueKanji(store,'A',{glyph:'月',mark:'review'});
  enqueueKanji(store,'B',{glyph:'日',mark:'new'});
  await assert.rejects(flushKanji(store,'A',allowed, async () => { throw Error('offline'); }));
  assert.equal(pendingKanji(store,'A',allowed).length,2);
  await flushKanji(store,'A',allowed,async change => {
    if ('glyph' in change && change.glyph==='日') enqueueKanji(store,'A',{glyph:'日',mark:'new'});
  });
  assert.deepEqual(pendingKanji(store,'A',allowed).map(x=>x.change),[{glyph:'日',mark:'new'}]);
  assert.equal(pendingKanji(store,'B',allowed).length,1);
});
test('real SDK request construction: 2,136 marks paged; cursor/stage upserts omit unrelated fields',async () => {
  const glyphs = Array.from({length:2136},(_,i)=>String.fromCodePoint(0x4e00+i));
  const offsets: number[] = []; const bodies: Record<string,unknown>[]=[];
  const client=createClient('https://mock.invalid','fake',{ auth:{persistSession:false,autoRefreshToken:false},global:{fetch:async (input,opts) => {
    const url=new URL(String(input));
    if (opts?.method==='POST') { bodies.push(JSON.parse(String(opts.body))); return new Response(null,{status:201}); }
    assert.equal(url.searchParams.get('user_id'),'eq.A');
    if (url.pathname.endsWith('kanji_position')) return Response.json([{stage:1,cursor:null}]);
    const from=Number(url.searchParams.get('offset')); offsets.push(from);
    return Response.json(glyphs.slice(from,from+Number(url.searchParams.get('limit'))).map(glyph=>({glyph,mark:'seen'})));
  }}});
  const state=await readCloudKanji(client,'A',new Set(glyphs));
  assert.deepEqual(offsets,[0,500,1000,1500,2000]); assert.equal(Object.keys(state.marks).length,2136);
  const cursor={stage:0,page:0,glyph:'日'};
  await saveCloudChange(client,'A',{cursor}); await saveCloudChange(client,'A',{stage:3});
  await saveCloudChange(client,'A',{glyph:'月',mark:'review'});
  assert.deepEqual(bodies,[{user_id:'A',cursor},{user_id:'A',stage:3},{user_id:'A',glyph:'月',mark:'review'}]);
});
