// 연기 시험 — 진짜 Chrome(headless)으로 화면 넷 · 기록 창 · 도움말 창을 모두 열어 보고, 스크립트 오류가 하나라도 나면 실패.
// 의존성 없음: Node 의 http 서버 + 내장 WebSocket 으로 Chrome DevTools Protocol 을 직접 부른다.
//   npm run smoke            (CHROME=크롬 실행 파일 경로 로 바꿀 수 있다)
//   SHOTS=폴더 npm run smoke  홈 · 설정을 밝게/어둡게 · 글자 크기 · 한국어/영어마다 찍어 둔다(390px 화면 확인용)

import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const CHROME = process.env.CHROME || (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = join(ROOT, path.endsWith('/') ? `${path}index.html` : path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const profile = await mkdtemp(join(tmpdir(), 'yeoljigi-smoke-'));
// 포트 0 — Chrome 이 빈 포트를 골라 프로필 폴더의 DevToolsActivePort 에 적는다(정해 둔 포트가 겹쳐 못 뜨는 일이 없게)
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-port=0',
  ...(process.env.SMOKE_LANG ? [`--lang=${process.env.SMOKE_LANG}`] : []), // SMOKE_LANG=en-US — CI 러너처럼 영어 Chrome 으로
  `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
let chromeLog = '';
chrome.stderr.on('data', (d) => { chromeLog = (chromeLog + d).slice(-2000); });

let ws;
const errors = [];
const pending = new Map();
let seq = 0;
const send = (method, params = {}) => new Promise((resolve) => {
  pending.set(++seq, resolve);
  ws.send(JSON.stringify({ id: seq, method, params }));
});
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) errors.push(`${expression.slice(0, 60)} → ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
  return r.result?.value;
};
const open = async (path = '') => {
  const r = await send('Page.navigate', { url: base + path });
  if (r.errorText) errors.push(`열기 실패 ${base + path}: ${r.errorText}`);
  await wait(900);
};
const shot = async (name) => {
  if (!process.env.SHOTS) return;
  await mkdir(process.env.SHOTS, { recursive: true });
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  await writeFile(join(process.env.SHOTS, `${name}.png`), Buffer.from(data, 'base64'));
};
const click = async (selector, label = selector) => {
  const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (el) el.click(); return Boolean(el); })()`);
  if (!ok) errors.push(`없음: ${label}`);
  await wait(350);
};

let failed = false;
try {
  let target;
  for (let i = 0; i < 120 && !target; i += 1) {         // 러너가 처음 Chrome 을 띄울 때 느릴 수 있다 — 30초까지
    await wait(250);
    const port = await readFile(join(profile, 'DevToolsActivePort'), 'utf8').then((t) => t.split('\n')[0]).catch(() => null);
    if (!port) continue;
    target = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
  }
  if (!target) throw new Error(`Chrome 을 띄우지 못했어요 (${CHROME})\n${chromeLog}`);
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') {
      errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push(`console.error: ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    } else if (pending.has(m.id)) {
      pending.get(m.id)(m.result ?? m);
      pending.delete(m.id);
    }
  });
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

  // 처음 — 빈 상태
  await open();
  if (!(await evaluate(`Boolean(document.querySelector('[data-add-kid]'))`))) errors.push('처음 화면에 「아이 더하기」가 없음');

  // 기록이 있는 아이 하나
  await evaluate(`(async () => { const s = await import('./js/store.js');
    s.setSetting('lang', 'ko'); // 「자동」이면 영어 Chrome(CI 러너)에서 영어로 떠 한국어 제목을 못 찾는다
    s.saveChild({ name: '시험', birth: '2023-03-02', weight: 13 });
    const kid = s.get().children[0]; const m = s.get().meds[0];
    const h = (x) => new Date(Date.now() - x * 3600e3).toISOString();
    s.saveEntry({ childId: kid.id, type: 'temp', temp: 39.1, site: '귀', at: h(3) });
    s.saveEntry({ childId: kid.id, type: 'med', medId: m.id, name: m.name, ingredient: m.ingredient, conc: m.conc, unit: m.unit,
      amount: 5, mg: 5 * m.conc, at: h(2.5) });
    s.saveEntry({ childId: kid.id, type: 'symptom', tags: ['기침'], memo: '', at: h(1) }); })()`);

  for (const view of ['home', 'log', 'calc', 'settings']) {
    await open();
    await click(`[data-view=${view}]`, `탭 ${view}`);
  }
  const sheets = [
    ['', '[data-new=temp]'], ['', '[data-new=med]'], ['', '[data-new=symptom]'], ['', '[data-pee]'], ['', '[data-water]'], ['', '[data-entry]'],
    ['', '[data-help-er]'], ['', '[data-help-dose]'], ['', '[data-help-fever]'],
    ['settings', '[data-help-about]'], ['settings', '[data-add-med]'], ['settings', '[data-edit-med]'], ['settings', '[data-add-kid]'],
    ['settings', '[data-send-link]'], ['settings', '[data-paste-link]'], ['settings', '[data-text-set=xl]'], ['settings', '[data-text-set=md]'],
  ];
  for (const [view, selector] of sheets) {
    await open();
    if (view) await click(`[data-view=${view}]`);
    await click(selector);
  }
  await open();
  await click('[data-view=calc]');
  for (let i = 0; i < 3; i += 1) {
    await click(`[data-calc-med]:nth-of-type(${i + 1})`, `약 안내 ${i + 1}번째 약`);
    await shot(`calc-${i + 1}`);
  }

  // 열이 나는 동안 체온 재기 간격 — 3시간 고르고 다시 끔
  await open();
  await click('[data-view=settings]');
  await click('[data-measure="3"]', '체온 재기 간격 3시간');
  if (!(await evaluate(`document.querySelector('[data-measure="3"]').getAttribute('aria-pressed') === 'true'`))) errors.push('체온 재기 간격 단추가 눌리지 않음');
  await click('[data-measure="0"]', '체온 재기 간격 끔');
  // 기록 목록 종류 거르기 — 해열제만 · 다시 전체
  await open();
  await click('[data-view=log]');
  await click('[data-kind=med]', '기록 종류 해열제 단추');
  if (!(await evaluate(`document.querySelector('[data-kind=med]').getAttribute('aria-pressed') === 'true'`))) errors.push('종류 거르기 단추가 눌린 상태가 안 됨');
  await click('[data-kind=all]', '기록 종류 전체 단추');

  if (process.env.SHOTS) {
    for (const lang of ['ko', 'en']) {
      for (const theme of ['light', 'dark']) {
        for (const text of ['md', 'xl']) {
          await evaluate(`(async () => { const s = await import('./js/store.js'); s.setSetting('theme', '${theme}'); s.setSetting('text', '${text}');
            s.setSetting('lang', '${lang}'); })()`);
          for (const view of ['home', 'settings']) {
            await open();
            await click(`[data-view=${view}]`);
            await shot(`${view}-${theme}-${text}${lang === 'en' ? '-en' : ''}`);
          }
        }
      }
    }
    await evaluate(`(async () => { const s = await import('./js/store.js'); s.setSetting('theme', 'light'); s.setSetting('text', 'md');
      s.setSetting('lang', 'ko'); })()`);
  }

  // 기록 링크 — 만들어 지운 뒤 그 링크로 열면 「가족이 보낸 기록」을 묻고, 합치면 돌아온다
  const link = await evaluate(`(async () => { const s = await import('./js/store.js'); const sh = await import('./js/share.js');
    const kid = s.get().children[0]; const link = await sh.linkFor(s.sharePack(kid.id), location.href);
    s.get().entries.filter((e) => e.type === 'temp').forEach((e) => s.removeEntry(e.id));
    s.get().removed = {}; s.saveEntry({ id: 'smoke', childId: kid.id, type: 'symptom', tags: [], memo: '', at: new Date().toISOString() });
    return link; })()`);
  await open(link.slice(base.length));
  await wait(400);
  if (!(await evaluate(`document.querySelector('.sheet h3')?.textContent === '가족이 보낸 기록'`))) errors.push('기록 링크로 열었는데 합치기를 묻지 않음');
  if (!(await evaluate(`Array.from(document.querySelectorAll('.sheet p')).some(
    (p) => p.textContent === '링크를 받은 사람은 누구나 기록을 읽을 수 있어요.')`))) errors.push('기록 링크 공개 범위 안내가 없음');
  await shot('share-receive');
  await click('.sheet [data-yes]', '합치기 단추');
  const temps = await evaluate(`(async () => (await import('./js/store.js')).get().entries.filter((e) => e.type === 'temp').length)()`);
  if (temps !== 1) errors.push(`합친 뒤 체온 기록 ${temps}건(1건이어야)`);
  if (await evaluate(`location.hash !== ''`)) errors.push('합친 뒤에도 주소에 기록 링크가 남음');

  // 영어 — 화면 넷 · 창마다 한국어가 남지 않는다(포장의 한국어 이름처럼 lang="ko" 로 둔 곳 · 사람이 넣은 값은 빼고)
  await evaluate(`(async () => { const s = await import('./js/store.js'); const kid = s.get().children[0];
    s.saveChild({ ...kid, name: 'Test', note: 'none' }); s.setSetting('lang', 'en'); })()`);
  const hangul = (where) => evaluate(`(() => { const out = []; const ko = /[가-힣]/;
    const skip = (el) => el.closest('[lang=ko], script, style, noscript');
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (ko.test(n.textContent) && !skip(n.parentElement)) out.push(n.textContent.trim());
    for (const el of document.querySelectorAll('[aria-label], [placeholder], [title]')) {
      for (const a of ['aria-label', 'placeholder', 'title']) if (ko.test(el.getAttribute(a) || '') && !skip(el)) out.push(a + '=' + el.getAttribute(a));
    }
    for (const el of document.querySelectorAll('input, textarea')) if (ko.test(el.value) && !skip(el)) out.push('value=' + el.value.slice(0, 40));
    if (ko.test(document.title)) out.push('title=' + document.title);
    return out.slice(0, 3).map((t) => ${JSON.stringify('')} + t.slice(0, 60)); })()`).then((left) => {
    if (left?.length) errors.push(`영어 화면(${where})에 한국어: ${left.join(' | ')}`);
  });
  if (await evaluate(`document.documentElement.lang`) !== 'en') errors.push('영어로 바꿨는데 <html lang> 이 en 이 아님');
  for (const view of ['home', 'log', 'calc', 'settings']) {
    await open();
    await click(`[data-view=${view}]`, `탭 ${view}`);
    await hangul(view);
    await shot(`en-${view}`);
  }
  for (const [view, selector] of [...sheets, ['', '[data-share]'], ['settings', '[data-edit-kid]']]) {
    if (selector.includes('data-text-set')) continue;
    await open();
    if (view) await click(`[data-view=${view}]`);
    await click(selector);
    await hangul(selector);
  }
  await open();
  await click('[data-share]');
  await click('[data-text-lang=ko]', '요약 한국어 단추');
  if (!(await evaluate(`/최근 72시간 기록/.test(document.querySelector('.sheet textarea').value)`))) errors.push('영어 화면에서 요약을 한국어로 바꾸지 못함');
  // 기록 표 파일(CSV) — 저장 알림이 영어로 떠야 한다(파일 내용은 시험 tests/csv.test.mjs)
  await click('[data-csv]', '기록 표 파일 저장 단추');
  if (!(await evaluate(`/spreadsheet/.test(document.querySelector('.toast')?.textContent || '')`))) errors.push('영어 화면에서 표 파일 저장 알림이 없음');
  await evaluate(`(async () => (await import('./js/store.js')).setSetting('lang', 'ko'))()`);
  await open();
  if (await evaluate(`document.querySelector('[data-view=home] span').textContent`) !== '홈') errors.push('한국어로 되돌리지 못함');
} catch (err) {
  errors.push(String(err && err.message || err));
} finally {
  failed = errors.length > 0;
  try { ws?.close(); } catch { /* 이미 닫힘 */ }
  chrome.kill();
  server.close();
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}

if (failed) {
  console.error(`연기 시험 실패 — ${errors.length}건\n${errors.map((e) => `- ${e}`).join('\n')}`);
  process.exit(1);
}
console.log('연기 시험 통과 — 화면 넷 · 기록 창 · 도움말 창 · 기록 링크 합치기 · 영어에서 스크립트 오류 없음');
process.exit(0);
