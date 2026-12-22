// 기록 표 파일(CSV) — 머리글 · 시간 순서 · 아이 가리기 · 쉼표 · 수식 막기 (node --test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cell, recordsCsv, stamp } from '../js/csv.js';

const child = { id: 'c1', name: '하율' };
const temp = (id, at, t, extra = {}) => ({ id, childId: 'c1', type: 'temp', temp: t, at, site: '귀', wellbeing: 3, memo: '', ...extra });
const med = (id, at, extra = {}) => ({ id, childId: 'c1', type: 'med', name: '아세트아미노펜 시럽', amount: 5, unit: 'mL', mg: 160, memo: '', at, ...extra });
const lines = (csv) => csv.replace(/^\uFEFF/, '').split('\r\n').filter(Boolean);

test('파일 — 맨 앞에 BOM 이 있고, 머리글은 시각 · 종류 · 값 · 양 · mg · 메모', () => {
  const csv = recordsCsv(child, []);
  assert.equal(csv.charCodeAt(0), 0xfeff, 'BOM 이 없으면 엑셀에서 한글이 깨진다');
  assert.deepEqual(lines(csv), ['시각,종류,값,양,mg,메모']);
});

test('행 — 체온 · 해열제 · 증상을 종류별로 옮기고, 시간 순서(오래된 것부터)로 놓는다', () => {
  const entries = [
    temp('b', '2026-10-18T03:30:00+09:00', 38.5, { memo: '잠이 깸' }),
    med('a', '2026-10-18T02:00:00+09:00'),
    { id: 'c', childId: 'c1', type: 'symptom', tags: ['기침', '콧물'], memo: '', at: '2026-10-18T04:00:00+09:00' },
  ];
  assert.deepEqual(lines(recordsCsv(child, entries)), [
    '시각,종류,값,양,mg,메모',
    '2026-10-18 02:00,해열제,아세트아미노펜 시럽,5mL,160,',
    '2026-10-18 03:30,체온,38.5,,,귀 · 보통 · 잠이 깸',
    '2026-10-18 04:00,증상,기침 · 콧물,,,',
  ]);
});

test('아이 가리기 — 다른 아이의 기록은 들어가지 않는다', () => {
  const other = { ...temp('x', '2026-10-18T01:00:00+09:00', 39), childId: 'c2' };
  const rows = lines(recordsCsv(child, [other, temp('y', '2026-10-18T01:30:00+09:00', 37.8)]));
  assert.equal(rows.length, 2, '머리글 + 하율의 한 줄');
  assert.match(rows[1], /,37\.8,/);
});

test('쉼표 · 큰따옴표 · 줄바꿈 — 큰따옴표로 감싸고 안의 큰따옴표는 두 개로', () => {
  assert.equal(cell('a,b'), '"a,b"');
  assert.equal(cell('그는 "괜찮다"'), '"그는 ""괜찮다"""');
  assert.equal(cell('첫 줄\n둘째 줄'), '"첫 줄\n둘째 줄"');
  assert.equal(cell('보통'), '보통');
});

test('수식 막기 — = + - @ 로 시작하는 값은 작은따옴표를 앞에 붙인다', () => {
  assert.equal(cell('=HYPERLINK("http://x")'), '"\'=HYPERLINK(""http://x"")"');
  assert.equal(cell('+82'), "'+82");
  assert.equal(cell('-'), "'-");
  assert.equal(cell('@사람'), "'@사람");
  // 칸의 첫 글자가 메모일 때(잰 곳 · 아이 상태가 없을 때)만 메모가 수식 자리에 온다
  const csv = recordsCsv(child, [temp('z', '2026-10-18T05:00:00+09:00', 38, { site: '', wellbeing: null, memo: '=1+1' })]);
  assert.ok(lines(csv)[1].endsWith(",'=1+1"), '메모의 수식이 그대로 남으면 엑셀이 계산한다');
});

test('시각 — 지역 시간으로 「YYYY-MM-DD HH:mm」', () => {
  assert.equal(stamp('2026-01-05T09:07:00+09:00'), '2026-01-05 09:07');
});
