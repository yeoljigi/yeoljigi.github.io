// 기록 표 파일(CSV) — 병원 진료 때 엑셀 · 구글 시트로 열어 볼 수 있게. 저장된 값과 메모를 옮길 뿐, 계산 · 판정은 없다.
// 종류 이름과 머리글은 한국어 그대로 둔다(저장 값과 같은 말). 영어 화면에서도 파일은 한국어 표다.

import { wellbeingLabel } from './store.js';

export const CSV_HEADER = ['시각', '종류', '값', '양', 'mg', '메모'];

const pad = (n) => String(n).padStart(2, '0');
// 기기의 지역 시간으로 적는다(시험은 TZ=Asia/Seoul 로 고정)
export const stamp = (at) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// 쉼표 · 큰따옴표 · 줄바꿈이 있으면 큰따옴표로 감싸고 안의 큰따옴표는 두 개로.
// 수식으로 읽힐 수 있는 머리글자(= + - @ 탭 · 줄바꿈)는 작은따옴표를 앞에 붙여 엑셀이 계산하지 않게 한다.
export function cell(value) {
  let s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function rowOf(e) {
  const at = stamp(e.at);
  if (e.type === 'temp') {
    return [at, '체온', e.temp, '', '', [e.site, wellbeingLabel(e.wellbeing), e.memo].filter(Boolean).join(' · ')];
  }
  if (e.type === 'med') return [at, '해열제', e.name, `${e.amount ?? ''}${e.unit || ''}`, e.mg ?? '', e.memo || ''];
  if (e.type === 'symptom') return [at, '증상', (e.tags || []).join(' · '), '', '', e.memo || ''];
  return null;
}

/** 한 아이의 기록을 시간 순서(오래된 것부터)로. 다른 아이의 기록은 뺀다. */
export function recordsCsv(child, entries) {
  const rows = entries
    .filter((e) => e.childId === child.id)
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
    .map(rowOf)
    .filter(Boolean);
  // BOM(\uFEFF)을 앞에 둬야 엑셀이 한글을 깨지지 않게 읽는다
  return String.fromCharCode(0xfeff) + [CSV_HEADER, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
