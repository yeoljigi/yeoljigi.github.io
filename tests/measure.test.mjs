// 열이 나는 동안 체온 재기 알림 — 언제 권하는지, 설정 값 검사 (node --test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measureDue } from '../js/dose.js';
import * as store from '../js/store.js';

const now = new Date('2026-10-18T12:00:00+09:00');
const temp = (id, hoursAgo, t) => ({ id, childId: 'c1', type: 'temp', temp: t, at: new Date(now.getTime() - hoursAgo * 3600_000).toISOString() });

test('열이 나는 중이고 간격이 있으면 마지막으로 잰 때 + 간격에 권한다', () => {
  const due = measureDue([temp('a', 2, 38.6), temp('b', 0.5, 38.9)], 3, now);
  assert.equal(due.toISOString(), new Date(now.getTime() - 0.5 * 3600_000 + 3 * 3600_000).toISOString());
});

test('간격이 0 이면 권하지 않는다(기본 끔)', () => {
  assert.equal(measureDue([temp('a', 1, 39)], 0, now), null);
});

test('열이 없으면 권하지 않는다 — 정상 체온만 있을 때', () => {
  assert.equal(measureDue([temp('a', 1, 36.8)], 2, now), null);
});

test('열이 끝난 지 하루가 넘었으면 권하지 않는다', () => {
  assert.equal(measureDue([temp('a', 30, 39.2)], 2, now), null);
});

test('기록이 하나도 없으면 권하지 않는다', () => {
  assert.equal(measureDue([], 2, now), null);
});

test('설정 값 — 0 · 2 · 3 · 4 만 남고 그 밖의 값은 끔(0)으로', () => {
  store._setState({ children: [{ id: 'c1', name: '하율' }], settings: { measureEvery: 5 } });
  assert.equal(store.get().settings.measureEvery, 0);
  store._setState({ children: [{ id: 'c1', name: '하율' }], settings: { measureEvery: '3' } });
  assert.equal(store.get().settings.measureEvery, 3);
});
