import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emptyProgress } from '../lib/progress.ts';
import { completedStudyDays, beginDaily, advanceDailyNew } from '../lib/daily.ts';
import { makeUnits, beginUnit, rateUnit, gradeUnit, dismissUnitFeedback, unitSummary } from '../lib/word-units.ts';
import { wordsForLevel, type Word, type Level } from '../lib/vocabulary.ts';

const words: Word[] = JSON.parse(readFileSync(new URL('../jlpt-words.json',import.meta.url),'utf8')).words;
const all = () => true;
const day1 = '2026-12-18', day2 = '2026-12-23';
test('every active word belongs to one deterministic unit in each level; only final unit can be short', () => {
  for (const level of ['N5','N4','N3','N2','N1'] as Level[]) {
    const deck = wordsForLevel(words,level);
    const units = makeUnits(deck);
    assert.deepEqual(units.flatMap(u=>u.ids),deck.map(w=>w.id));
    assert.ok(units.slice(0,-1).every(u=>u.ids.length === 30));
    assert.equal(units.at(-1)?.end, deck.length);
    assert.deepEqual(units[1].ids,deck.slice(30,60).map(w=>w.id));
  }
});
test('unit card and test cursors survive changing rounds, pausing and reload; no daily access gate or queue replacement', () => {
  const deck = wordsForLevel(words,'N3'), units = makeUnits(deck), unit = units[4];
  const daily = advanceDailyNew(beginDaily(emptyProgress(),deck,day1),day1);
  let p = beginUnit(daily, unit, 'cards', all);
  assert.deepEqual(completedStudyDays(p),[day1]);
  p = rateUnit(p,5,unit.ids[0],false,day2);
  assert.equal(p.units?.rounds[5].cards?.index,1);
  assert.equal(p.difficult[unit.ids[0]],true);
  assert.deepEqual(completedStudyDays(p),[day1,day2]);
  assert.deepEqual(p.daily?.session,daily.daily?.session);
  assert.equal(rateUnit(p,5,unit.ids[0],false,day2),p);
  p = beginUnit(p,units[0],'cards',all);
  p = beginUnit(JSON.parse(JSON.stringify(p)),unit,'cards',all);
  assert.equal(p.units?.rounds[5].cards?.index,1);
  p = beginUnit(p,unit,'test',id=>id!==unit.ids[1]);
  assert.deepEqual(p.units?.rounds[5].test?.quiz?.ids,unit.ids.filter(id=>id!==unit.ids[1]));
  p = gradeUnit(p,5,unit.ids[0],'','spelling',{correct:false,answer:'例'},day2);
  assert.equal(p.units?.rounds[5].test?.explanation?.id,unit.ids[0]);
  assert.equal(p.units?.rounds[5].cards?.index,1);
  assert.equal(p.quiz,null);
  p = beginUnit(p,units[0],'test',all);
  p = dismissUnitFeedback(beginUnit(JSON.parse(JSON.stringify(p)),unit,'test',all),5);
  assert.equal(p.units?.rounds[5].test?.quiz?.index,1);
  assert.equal(p.units?.rounds[5].test?.quiz?.ids[1],unit.ids[2]);
  assert.equal(p.daily?.history.at(-1)?.typed,1);
});
test('completing and repeating a unit never locks it or overwrites unrelated quizzes or old history', () => {
  const deck = wordsForLevel(words,'N5').slice(0,1);
  const [unit] = makeUnits(deck), id=unit.ids[0];
  const before = { ...emptyProgress(), quiz: { ids:['other'], index:0, wrong:[],round:0,attempts:[] } };
  let p = beginUnit(before,unit,'test',all);
  p = gradeUnit(p,1,id,'x','spelling',{correct:true,answer:'x'},day2);
  assert.equal(p.units?.rounds[1]?.test?.result?.correct,1);
  assert.equal(p.quiz,before.quiz);
  p = beginUnit(p,unit,'cards',all);
  p = rateUnit(p,1,id,true,day2);
  assert.equal(p.units?.rounds[1]?.cards?.index,1);
  assert.equal(beginUnit(p,unit,'cards',all).units?.rounds[1]?.cards?.index,0);
  assert.equal(beginUnit(p,unit,'test',all).units?.rounds[1]?.test?.quiz?.index,0);
});

test('unit list includes daily learning progress and keeps best score across repeats', () => {
  const deck=wordsForLevel(words,'N5').slice(0,2), [unit]=makeUnits(deck);
  let p=advanceDailyNew(beginDaily(emptyProgress(),deck,day1),day1);
  assert.equal(unitSummary(p,unit,'cards',all).seen,1);
  p=beginUnit(p,unit,'test',all);
  p=gradeUnit(p,1,unit.ids[0],'x','spelling',{correct:true,answer:'x'},day2);
  p=gradeUnit(p,1,unit.ids[1],'x','spelling',{correct:true,answer:'x'},day2);
  assert.equal(unitSummary(p,unit,'test',all).best?.correct,2);
  p=beginUnit(JSON.parse(JSON.stringify(p)),unit,'test',all);
  assert.equal(unitSummary(p,unit,'test',all).best?.correct,2);
  p=gradeUnit(p,1,unit.ids[0],'','spelling',{correct:false,answer:'x'},day2);
  p=dismissUnitFeedback(p,1);
  p=gradeUnit(p,1,unit.ids[1],'x','spelling',{correct:true,answer:'x'},day2);
  assert.equal(p.units?.rounds[1].test?.result?.correct,1);
  assert.equal(unitSummary(p,unit,'test',all).best?.correct,2);
});
