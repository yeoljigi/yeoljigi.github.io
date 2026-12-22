// 접근성 · 오프라인 — 글자색 대비, 캐시 목록이 모든 파일을 덮는지, 초점 · 움직임 줄이기 규칙 (node --test)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

// WCAG 2.x 상대 휘도 대비. 본문 글자 기준 4.5:1.
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
};

// css 의 토큰 블록에서 --이름: #hex 만 모은다
const tokensIn = (css, head) => {
  const start = css.indexOf(head);
  assert.notEqual(start, -1, `css 에 「${head}」 블록이 없다`);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\b/gi)].map((m) => [m[1], m[2]]));
};

const css = await read('css/app.css');
const MODES = {
  light: tokensIn(css, ':root {'),
  dark: tokensIn(css, ':root[data-theme="dark"] {'),
};
const BACKGROUNDS = ['bg', 'surface', 'surface-2'];
const TEXT = ['text', 'text-2', 'text-3', 'brand', 'ok', 'mild', 'fever', 'info', 'high', 'severe'];

// 알려진 미달 — 지금 잰 값의 바닥. 이보다 나빠지면 실패하고, 고쳐서 기준을 넘기면 여기서 지운다.
// (0.9.1 까지의 밝은 화면 — 디자인 검토 docs/design-review.md 에 옮김. 고칠지는 사용자가 정한다.)
const KNOWN_LOW = {
  light: {
    'text-3': 2.7, brand: 2.2, ok: 2.9, mild: 2.3, fever: 2.5, info: 3.5, high: 3.6,
  },
  dark: { 'text-3': 4.0 },
};

test('글자색 대비 — 본문 글자(text · text-2)는 밝게 · 어둡게 모두 바탕 셋 위에서 4.5:1 이상', () => {
  for (const [mode, t] of Object.entries(MODES)) {
    for (const fg of ['text', 'text-2']) {
      for (const bg of BACKGROUNDS) {
        const r = contrast(t[fg], t[bg]);
        assert.ok(r >= 4.5, `${mode} ${fg} on ${bg} = ${r.toFixed(2)}:1`);
      }
    }
  }
});

test('글자색 대비 — 다크 모드의 모든 글자색은 4.5:1 이상, 밝은 모드는 알려진 미달만 바닥 이상', () => {
  for (const [mode, t] of Object.entries(MODES)) {
    for (const fg of TEXT) {
      for (const bg of BACKGROUNDS) {
        const r = contrast(t[fg], t[bg]);
        const floor = KNOWN_LOW[mode][fg];
        if (floor !== undefined) {
          assert.ok(r >= floor, `${mode} ${fg} on ${bg} = ${r.toFixed(2)}:1 (바닥 ${floor})`);
        } else {
          assert.ok(r >= 4.5, `${mode} ${fg} on ${bg} = ${r.toFixed(2)}:1`);
        }
      }
    }
    // 큰 단추 글자 — 주 단추(코랄 바탕 · 흰 글자)
    const button = contrast(t['brand-ink'], t.brand);
    const floor = mode === 'light' ? 2.5 : 4.5;
    assert.ok(button >= floor, `${mode} brand-ink on brand = ${button.toFixed(2)}:1 (바닥 ${floor})`);
  }
});

test('오프라인 — 캐시 목록(SHELL)에 js 모듈 · css · 매니페스트 아이콘이 모두 있다', async () => {
  const sw = await read('sw.js');
  const shell = new Set(/const SHELL = \[([\s\S]*?)\];/.exec(sw)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1)));
  const modules = (await readdir(new URL('../js/', import.meta.url))).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`);
  assert.ok(modules.length >= 10, `js 모듈을 ${modules.length}개만 셌다`);
  for (const path of modules) assert.ok(shell.has(path), `${path} 가 SHELL 에 없다 — 오프라인에서 못 연다`);
  assert.ok(shell.has('css/app.css'), 'css/app.css 가 SHELL 에 없다');
  const manifest = JSON.parse(await read('manifest.webmanifest'));
  assert.ok(manifest.icons.length > 0, '매니페스트 아이콘이 없다');
  for (const icon of manifest.icons) {
    assert.ok(shell.has(icon.src), `아이콘 ${icon.src} 가 SHELL 에 없다`);
  }
});

test('키보드 · 움직임 — 초점 표시와 「움직임 줄이기」 규칙이 있고, 문서 언어가 화면 언어를 따른다', async () => {
  assert.match(css, /:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--focus\)/, '키보드 초점 표시가 없다');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/, '움직임 줄이기 규칙이 없다');
  assert.match(await read('index.html'), /<html lang="ko">/, 'index.html 기본 언어는 ko');
  assert.match(await read('js/app.js'), /document\.documentElement\.lang = i18n\.lang\(\)/, '화면을 바꿀 때 문서 언어도 바꾼다');
});
