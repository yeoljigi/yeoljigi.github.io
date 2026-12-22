// 백업 JSON 내보내기 · 가져오기 — 잘못된 파일 · 더 새 꼴 · 옛 꼴 거부 · 실패하면 지금 기록이 그대로 (node --test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../js/store.js';

const at = '2026-10-18T03:00:00+09:00';
const seed = () => store._setState({
  children: [{ id: 'c1', name: '하율', birth: '2023-05-02' }],
  entries: [{ id: 'e1', childId: 'c1', type: 'temp', temp: 38.4, site: '귀', at, createdAt: at }],
});
const snapshot = () => JSON.stringify(store.get());
const codeOf = (fn) => { try { fn(); } catch (e) { return e.code || e.message; } return null; };

test('내보낸 백업을 다시 불러오면 아이와 기록이 그대로 있다', () => {
  seed();
  const text = store.exportJson();
  store._setState({ children: [], entries: [] });
  const r = store.importJson(text);
  assert.deepEqual([r.children, r.entries], [1, 1]);
  assert.equal(store.get().children[0].name, '하율');
  assert.equal(store.get().entries[0].temp, 38.4);
});

test('JSON 이 아니거나 열지기 백업이 아니면 거부하고 지금 기록은 그대로', () => {
  seed();
  const before = snapshot();
  assert.ok(codeOf(() => store.importJson('not json')), '깨진 JSON');
  assert.equal(codeOf(() => store.importJson(JSON.stringify({ app: 'other', children: [{ id: 'x', name: 'x' }] }))), 'not-backup');
  assert.equal(codeOf(() => store.importJson(JSON.stringify([1, 2, 3]))), 'not-backup');
  assert.equal(snapshot(), before, '거부한 뒤에도 기록이 바뀌면 안 된다');
});

test('이 판보다 새 꼴 번호의 백업은 거부한다(newer) — 기록을 잘못 옮기지 않게', () => {
  seed();
  const before = snapshot();
  const text = JSON.stringify({ app: 'yeoljigi', schema: store.SCHEMA + 1, children: [{ id: 'c9', name: '새' }], entries: [] });
  assert.equal(codeOf(() => store.importJson(text)), 'newer');
  assert.equal(codeOf(() => store.mergeJson(text)), 'newer', '합치기도 같은 기준');
  assert.equal(snapshot(), before);
});

test('꼴 번호가 정수가 아니거나 0 이하면 열지기 백업이 아닌 것으로 거부한다', () => {
  seed();
  for (const schema of [0, -1, 1.5, 'one', null]) {
    const text = JSON.stringify({ app: 'yeoljigi', schema, children: [{ id: 'c9', name: '새' }] });
    assert.equal(codeOf(() => store.importJson(text)), 'not-backup', `schema ${JSON.stringify(schema)}`);
  }
});

test('꼴 번호가 없는 옛 백업은 받는다', () => {
  seed();
  const r = store.importJson(JSON.stringify({ app: 'yeoljigi', children: [{ id: 'c9', name: '옛', birth: '2024-01-01' }], entries: [] }));
  assert.equal(r.children, 1);
  assert.equal(store.get().children[0].name, '옛');
});

test('아이가 없는 백업은 거부한다(no-children)', () => {
  seed();
  assert.equal(codeOf(() => store.importJson(JSON.stringify({ app: 'yeoljigi', schema: 1, children: [] }))), 'no-children');
});
