import test from 'node:test';
import assert from 'node:assert/strict';
import { SLOW, governor, guess, levels, p95, sharp, top } from '../src/scripts/quality.ts';

test('a faster device never gets a lower level, and every level has more dots than the one below', () => {
  for (const small of [true, false]) {
    let last = top(small);
    for (let ms = 0.05; ms < 200; ms *= 1.2) { const at = guess(ms, small, 1440 * 900, 2); assert.ok(at <= last); last = at; }
    assert.equal(guess(0.01, small, 1440 * 900, 2), top(small));
    assert.equal(guess(Infinity, small, 1440 * 900, 2), 0);
    levels(small).forEach((l, i, all) => assert.ok(!i || l.dots > all[i - 1].dots));
  }
});

test('the M4 it was timed on gets the top level, and a card ten times slower gets a low one', () => {
  assert.equal(guess(2.1, false, 1440 * 900, 2), top(false));
  assert.equal(guess(2.1, false, 2560 * 1344, 1), top(false));
  assert.ok(guess(21, false, 1440 * 900, 1) <= 1);
});

test('only the top level is drawn sharper than the screen', () => {
  for (const small of [true, false]) for (const ratio of [0.9, 1, 1.5, 2, 3]) levels(small).forEach((l) => assert.equal(sharp(l, ratio), l.over ? 2 : Math.min(ratio, l.dpr)));
});

test('a slow device goes down until it is smooth, and stays there', () => {
  const speed = [8, 15, 25, 45, 70], next = governor(4, SLOW);
  let level = 4;
  for (let i = 0; i < 40; i++) level = next(speed[level]);
  assert.equal(level, 1);
});

test('one hitch changes nothing', () => {
  const next = governor(4, SLOW);
  for (let i = 0; i < 40; i++) assert.equal(next(i % 5 ? 8 : 60), 4);
});

test('a screen held at 30 by a battery saver keeps its dots', () => {
  const next = governor(3, SLOW);
  let level = 3;
  for (let i = 0; i < 40; i++) level = next(33.3);
  assert.equal(level, 3);
});

test('the slowest 5% are found from the count', () => {
  const count = new Uint32Array(101);
  count[8] = 94; count[40] = 6;
  assert.equal(p95(count, 100), 40);
  count[8] = 99; count[40] = 1;
  assert.equal(p95(count, 100), 8);
});
