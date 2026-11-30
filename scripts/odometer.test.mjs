// Tests for src/lib/odometer.ts (Node strips the types). Run: node --test scripts/odometer.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rollEnd, rollStrips } from '../src/lib/odometer.ts';

const cells = (s) => s.roll.split('\n');
const fmt = (n, locale) => new Intl.NumberFormat(locale).format(n);

test('each strip ends on its own character, after a blank first cell', () => {
  for (const [n, locale] of [[179, 'en-GB'], [1204, 'en-GB'], [1204, 'it-IT'], [12345, 'it-IT'], [9, 'en-GB'], [10, 'en-GB']]) {
    const text = fmt(n, locale);
    const strips = rollStrips(text);
    assert.equal(strips.length, [...text].length);
    strips.forEach((s, k) => {
      assert.equal(cells(s)[0], '');
      assert.equal(cells(s)[s.to], text[k]);
      assert.equal(cells(s).length, s.to + 1);
    });
  }
});

test('the leftmost strip never shows a 0, so no leading zero mid-roll', () => {
  for (let n = 1; n < 100000; n += 37) {
    const first = rollStrips(fmt(n, 'en-GB'))[0];
    assert.ok(!cells(first).includes('0'), `${n}: ${first.roll}`);
  }
});

test('179: the rightmost digit spins most; timings match the design spec', () => {
  const [a, b, c] = rollStrips('179');
  assert.deepEqual([a.i, b.i, c.i], [0, 1, 2]);
  assert.deepEqual([a.to, b.to, c.to], [1, 18, 30]);
  assert.equal(rollEnd(3), 1750);
  assert.equal(rollEnd(4), 2000);
});

test('separators roll with the digit on their left; Italian 4-digit numbers have none', () => {
  const s = rollStrips('1,204');
  assert.deepEqual(s.map((x) => x.i), [0, 0, 1, 2, 3]);
  assert.equal(s[1].roll, '\n,');
  assert.equal(fmt(1204, 'it-IT'), '1204');
  assert.equal(fmt(12345, 'it-IT'), '12.345');
});
