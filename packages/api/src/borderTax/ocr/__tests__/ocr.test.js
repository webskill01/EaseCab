'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { readCaptcha, ocrReady, stopOcr } = require('..');

test.after(stopOcr); // one python for the whole file: a per-test kill races the next test's first read

const fixture = (f) => `data:image/png;base64,${fs.readFileSync(path.join(__dirname, '..', 'fixtures', f)).toString('base64')}`;

// Real Vahan captchas from the 2026-11-04 live run. Skipped where python3 + ddddocr are not installed (CI).
test('OCR reads real Vahan captchas (incl. the # lookalike), known-length trim', async (t) => {
  if (!(await ocrReady())) return t.skip('ddddocr not installed');
  assert.strictEqual(await readCaptcha(fixture('vahan-4bpd6c.png')), '4bpd6c');
  // image shows 5mFT#X — ddddocr reads '#' as 井, mapped back; portal accepts lowercase
  assert.strictEqual(await readCaptcha(fixture('vahan-hash.png')), '5mft#x');
  assert.strictEqual(await readCaptcha(fixture('declaration-as4at-c8.png')), 'as4@c8'); // '@' read as an unsure round glyph
  assert.strictEqual(await readCaptcha(fixture('declaration-at-J8BA5.png')), '@J8BA5');
  // canvas reads (toDataURL): case is fixed from glyph height — the portal compares case-sensitively
  assert.strictEqual(await readCaptcha(fixture('declaration-6yspCT.png'), 6), '6yspCT'); // OCR alone: 6yspcT
  assert.strictEqual(await readCaptcha(fixture('declaration-Ny9Kqv.png'), 6), 'Ny9Kqv'); // OCR alone: Ny9kqv
  assert.strictEqual(await readCaptcha(fixture('declaration-vknY6B.png'), 6), 'vknY6B'); // live miss 2026-11-12: vknY6b
  assert.strictEqual(await readCaptcha(fixture('declaration-G3Aubn.png'), 6), 'G3Aubn'); // live miss 2026-11-12: g3aubn
  assert.strictEqual(await readCaptcha('data:image/png;base64,bm90IGFuIGltYWdl'), ''); // garbage → '' → driver
  // known length: same read; a read one char too long drops its least-confident char
  assert.strictEqual(await readCaptcha(fixture('vahan-hash.png'), 6), '5mft#x');
  const fit = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-c',
    "import solve; print(solve.fit([['s',.9],['s',.4],['j',.9],['u',.9],['7',.9],['#',.8],['M',.9]], 6), solve.fit([['a',.1],['b',.9]], 6))"],
  { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  assert.strictEqual(fit.stdout.trim(), 'sju7#M ab');
});

// Live misses (Nov-Dec, VPS easecab-ocr-misses), hand-labelled in fixtures/live/labels.json. Benchmark, not 100%:
// a drop below the floor means a solve.py change made OCR worse. New labelled misses go in the same folder.
test('OCR benchmark: labelled live misses stay at or above the floor', async (t) => {
  if (!(await ocrReady())) return t.skip('ddddocr not installed');
  const dir = path.join(__dirname, '..', 'fixtures', 'live');
  const labels = JSON.parse(fs.readFileSync(path.join(dir, 'labels.json'), 'utf8'));
  const bad = [];
  for (const [file, want] of Object.entries(labels)) {
    const vahan = file.startsWith('vahan-'); // case-insensitive portal; the declaration canvas is not
    const got = await readCaptcha(`data:image/png;base64,${fs.readFileSync(path.join(dir, file)).toString('base64')}`, 6);
    if (vahan ? got.toLowerCase() !== want.toLowerCase() : got !== want) bad.push(`${file}: ${want} read ${got}`);
  }
  const right = Object.keys(labels).length - bad.length;
  // 8/39 before the Dec fixes (symbol fill, f/j/q/t/l/@ case rules); 34/39 after (2 x "$", 3 touching glyphs left)
  assert.ok(right >= 34, `${right}/${Object.keys(labels).length}\n${bad.join('\n')}`);
});
