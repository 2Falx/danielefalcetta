// Tests for src/lib/scholar-format.ts (Node strips the types). Run: node --test scripts/scholar-format.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asOf, formatCount, formatReadDate } from '../src/lib/scholar-format.ts';

const line = (iso, lang) => asOf(iso, lang) + formatReadDate(iso, lang);

test('Italian elides "al" before 1, 8 and 11 (all’1, all’8, all’11), with a typographic apostrophe', () => {
  assert.equal(line('2026-12-01', 'it'), 'all’1 dicembre 2026');
  assert.equal(line('2026-12-08', 'it'), 'all’8 dicembre 2026');
  assert.equal(line('2026-12-11', 'it'), 'all’11 dicembre 2026');
  assert.equal(line('2026-12-30', 'it'), 'al 30 dicembre 2026');
  assert.equal(line('2026-11-30', 'it'), 'al 30 novembre 2026');
  for (const d of ['18', '21', '28', '31']) assert.ok(line(`2026-12-${d}`, 'it').startsWith('al '), d); // no elision
});

test('English is always "as of" plus the day, month and year', () => {
  assert.equal(line('2026-12-01', 'en'), 'as of 1 December 2026');
  assert.equal(line('2026-12-08', 'en'), 'as of 8 December 2026');
  assert.equal(line('2026-12-11', 'en'), 'as of 11 December 2026');
  assert.equal(line('2026-12-30', 'en'), 'as of 30 December 2026');
});

test('the read date never shifts a day (Rome calendar date formatted at noon UTC)', () => {
  assert.equal(formatReadDate('2027-03-28', 'en'), '28 March 2027'); // DST change in Rome
  assert.equal(formatReadDate('2027-10-31', 'it'), '31 ottobre 2027');
  assert.equal(formatReadDate('2027-01-01', 'it'), '1 gennaio 2027');
});

test('number format follows the page language', () => {
  assert.deepEqual([formatCount(179, 'en'), formatCount(1204, 'en'), formatCount(12345, 'en')], ['179', '1,204', '12,345']);
  assert.deepEqual([formatCount(179, 'it'), formatCount(1204, 'it'), formatCount(12345, 'it')], ['179', '1204', '12.345']);
});
