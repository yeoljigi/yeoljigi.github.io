// 기록 목록 종류 거르기 — 체온 · 해열제 · 증상 (node --test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byKind } from '../js/store.js';

const entries = [
  { id: 'a', childId: 'c1', type: 'temp', temp: 38.2, at: '2026-10-18T03:00:00+09:00' },
  { id: 'b', childId: 'c1', type: 'med', name: '아세트아미노펜 시럽', at: '2026-10-18T02:00:00+09:00' },
  { id: 'c', childId: 'c1', type: 'symptom', tags: ['기침'], at: '2026-10-18T01:00:00+09:00' },
];
const ids = (list) => list.map((e) => e.id);

test('전체 — 그대로 돌려준다', () => {
  assert.deepEqual(ids(byKind(entries, 'all')), ['a', 'b', 'c']);
});

test('체온 · 해열제 · 증상 — 저장된 type 으로만 거른다', () => {
  assert.deepEqual(ids(byKind(entries, 'temp')), ['a']);
  assert.deepEqual(ids(byKind(entries, 'med')), ['b']);
  assert.deepEqual(ids(byKind(entries, 'symptom')), ['c']);
});

test('모르는 종류 값이 와도 빈 목록 대신 전체를 돌려준다(잘못된 값으로 기록이 사라져 보이지 않게)', () => {
  assert.deepEqual(ids(byKind(entries, 'nope')), ['a', 'b', 'c']);
});
