import test from 'node:test';
import assert from 'node:assert/strict';
import { BRANCHES, KIND, branchPoint, buildParticles, lineY, makeTraces } from '../src/scripts/geometry.ts';
import { PARTS, buildChair, buildMind, dustChair } from '../src/scripts/chair.ts';
import { BREAKS, CLASSES, DRONES, HEARS, belief, buildDrone, buildSwarm, teach, type Rule } from '../src/scripts/swarm.ts';
import { average, fresh, scans, score, train } from '../src/scripts/fedavg.ts';
import { THINGS, WORDS, buildApp, buildLexis } from '../src/scripts/lexis.ts';
import { buildChip } from '../src/scripts/chip.ts';
import { buildSolid } from '../src/scripts/solid.ts';
import { TURN, trackAt } from '../src/scripts/track.ts';
import { GRAIN, PLACES, SCALE, buildCampus, dustCampus, place } from '../src/scripts/campus.ts';

test('every particle has a real position in both worlds', () => {
  const p = buildParticles(5000);
  for (const [name, a] of Object.entries(p)) assert.ok(a.every(Number.isFinite), name);
});

test('half the buffer still contains every part of the scene', () => {
  const { info } = buildParticles(5000);
  const kinds = new Set<number>();
  for (let i = 0; i < 2500; i++) kinds.add(info[i * 4]);
  assert.equal(kinds.size, KIND.field + 1);
  assert.equal(BRANCHES.length, TURN, 'every branch has its own way off the track');
});

test('branches start on the line and stay inside the stage', () => {
  for (const b of BRANCHES) {
    assert.ok(Math.abs(branchPoint(b, 0)[1] - lineY(b.u)) < 1e-9);
    const [x, y] = branchPoint(b, 1);
    assert.ok(Math.abs(x) < 1 && Math.abs(y) < 1);
    assert.ok(Math.abs(y - b.height) < 1e-9);
  }
});

test('the solid line is whole: finite, indexed in range, and unit normals', () => {
  const { index, ...parts } = buildSolid(0.55);
  const count = parts.round.length / 2;
  for (const [name, a] of Object.entries(parts)) assert.ok(a.every(Number.isFinite), name);
  assert.ok(index.every((i) => i < count));
  for (let i = 0; i < count; i++) assert.ok(Math.abs(Math.hypot(...parts.rideNormal.slice(i * 3, i * 3 + 3)) - 1) < 1e-4, `normal ${i}`);
});

test('the solid chip is finite and every triangle points at real corners', () => {
  const { spot, face, info, index } = buildChip();
  for (const a of [spot, face, info]) assert.ok(a.length === spot.length && a.every(Number.isFinite));
  assert.ok(index.every((i) => i < spot.length / 3));
});

test('the track has no gaps, never doubles back, and stays level enough to sit on', () => {
  let last = trackAt(0).at;
  for (let q = 0.005; q <= 1.02; q += 0.005) {
    const { at, ahead, right, up } = trackAt(q);
    assert.ok(Math.hypot(at[0] - last[0], at[1] - last[1], at[2] - last[2]) < 0.7, `gap at ${q.toFixed(3)}`);
    assert.ok(at[2] < last[2], `doubles back at ${q.toFixed(3)}`);
    for (const v of [ahead, right, up]) assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-6);
    assert.ok(up[1] > 0.6, `too steep or tilted at ${q.toFixed(3)}`);
    last = at;
  }
});

test('no two copper traces cross', () => {
  type P = [number, number];
  const side = (a: P, b: P, c: P) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const segs = makeTraces().flatMap((t, id) => t.pts.slice(1).map((p, k) => ({ id, a: t.pts[k], b: p })));
  for (const s of segs) for (const t of segs) {
    if (s.id >= t.id) continue;
    const hit = side(s.a, s.b, t.a) * side(s.a, s.b, t.b) < 0 && side(t.a, t.b, s.a) * side(t.a, t.b, s.b) < 0;
    assert.ok(!hit, `trace ${s.id} crosses ${t.id}`);
  }
});

test('the chair is whole, and every part has solid pieces and particles', () => {
  const { spot, face, bit, index } = buildChair(0.6);
  for (const a of [spot, face, bit]) assert.ok(a.every(Number.isFinite));
  assert.ok(index.every((i) => i < spot.length / 3));
  const solid = new Set<number>(), dust = new Set<number>();
  for (let i = 0; i < bit.length; i += 4) solid.add(bit[i]);
  const { spots, info } = dustChair(6000);
  assert.ok(spots.every(Number.isFinite));
  for (let i = 0; i < info.length; i += 2) dust.add(info[i]);
  assert.equal(solid.size, PARTS.length);
  assert.equal(dust.size, PARTS.length);
});

test('the phone and every word card have solid pieces and particles', () => {
  const { spot, face, bit, index } = buildLexis();
  for (const a of [spot, face, bit]) assert.ok(a.every(Number.isFinite));
  assert.ok(index.every((i) => i < spot.length / 3));
  assert.equal(new Set(bit.filter((_, i) => i % 4 === 0)).size, THINGS);
  let x = 0;
  for (let i = 0; i < spot.length; i += 3) x = Math.max(x, Math.abs(spot[i]));
  assert.ok(x < 0.76, 'corners stay inside the outline');
  const { app, of } = buildApp(buildParticles(6000).info, WORDS.map(() => [[0.5, 0.5]]));
  assert.ok(app.every(Number.isFinite));
  const things = new Set(of.filter((v, i) => i % 2 === 0 && v < THINGS));
  assert.equal(things.size, THINGS);
});

test('the scan is honest: one view leaves gaps, going all the way round fills most of them', () => {
  const { info } = buildParticles(8000);
  const { spot, role, seen, surface } = buildSwarm(info, buildMind(info).chair);
  assert.ok(spot.every(Number.isFinite) && role.every(Number.isFinite));
  const share = (views: number) => seen.filter((s) => s & views).length / seen.length;
  assert.ok(share(1) > 0.15 && share(1) < 0.65, `one view sees ${share(1)}`);
  assert.ok(share(0xffff) > share(1) + 0.2, `all views see ${share(0xffff)}`);
  // view 0 is on the +x side, so it sees much more of the right wheel than of the left one
  const side = (s: number) => { let hit = 0, all = 0; seen.forEach((v, i) => { if (surface[i * 3] * s > 0.9) { all++; hit += v & 1; } }); return hit / all; };
  assert.ok(side(1) > side(-1) * 1.5, `right ${side(1)}, left ${side(-1)}`);
});

test('the drone is whole, and every drone in the swarm hears someone', () => {
  const { spot, bit, index } = buildDrone(0.6);
  assert.ok(spot.every(Number.isFinite) && index.every((i) => i < spot.length / 3));
  assert.equal(new Set(bit.filter((_, i) => i % 4 === 0)).size, 6);
  assert.equal(new Set(HEARS.flat()).size, DRONES);
});

test('every trust rule breaks in the end, each at its own point', () => {
  const says = (broken: number, rule: Rule) => {
    const p = teach(Array.from({ length: DRONES }, (_, i) => belief(i, BREAKS.slice(0, broken).some((b) => b === i))), rule);
    assert.ok(Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-9, 'a teacher is a set of chances');
    return CLASSES[p.indexOf(Math.max(...p))];
  };
  const fails = (rule: Rule) => [0, 1, 2, 3, 4, 5].findIndex((n) => says(n, rule) !== 'chair');
  assert.deepEqual([fails('surest'), fails('everyone'), fails('majority')], [1, 4, 5]);
});

test('FedAvg really learns, and really struggles when no data overlaps', () => {
  const run = (apart: number, rounds: number) => {
    const dots = scans(apart), alone = dots.map(() => fresh(7));
    let w = fresh(7), first = [0, 0];
    for (let r = 0; r < rounds; r++) {
      const copies = dots.map(() => w.slice());
      for (let i = 0; i < 100; i++) dots.forEach((d, k) => { train(copies[k], d); if (r === 0) train(alone[k], d); });
      w = average(copies, dots.map((d) => d.length));
      if (r === 0) first = [score(w), alone.reduce((s, m) => s + score(m), 0) / DRONES];
    }
    return { score: score(w), first };
  };
  const mixed = run(0.8, 10), split = run(1, 10);
  assert.ok(mixed.first[0] > mixed.first[1] + 0.05, 'one round beats one drone alone');
  assert.ok(mixed.score > 0.9 && split.score < 0.85, `${mixed.score} against ${split.score}`);
  const one = fresh(1), two = fresh(2);
  assert.ok(Math.abs(average([one, two], [30, 10])[0] - (0.75 * one[0] + 0.25 * two[0])) < 1e-12);
});

test('the campus is whole, stands on the ground, and has every kind of particle', () => {
  const shape = buildCampus();
  for (const a of [shape.spot, shape.face, shape.bit]) assert.ok(a.every(Number.isFinite));
  assert.ok(shape.index.every((i) => i < shape.spot.length / 3));
  for (let i = 1; i < shape.spot.length; i += 3) assert.ok(shape.spot[i] >= 0, 'nothing is below the ground');
  const [globe, tall, court] = [place(22, 2, 0), place(85, -35, 0), place(-20, -85, 0)];
  assert.ok(globe[0] < tall[0] && court[2] > globe[2], 'seen from the south-west: D Building right of the globe, the pitch in front');
  assert.ok(Math.abs(Math.hypot(globe[0] - tall[0], globe[2] - tall[2]) / SCALE - Math.hypot(63, 37)) < 1e-6, 'distances stay true to the map');
  assert.ok(PLACES.every((p) => [...p.at, p.yaw, p.pitch, p.zoom].every(Number.isFinite)) && Math.abs(PLACES[0].yaw) < 1e-9, 'the first place is the view the page starts with');
  const grains = dustCampus(buildParticles(6000).info, shape);
  assert.ok(grains.every(Number.isFinite));
  assert.equal(new Set(grains.filter((_, i) => i % 4 === 3).map(Math.floor)).size, Object.keys(GRAIN).length);
});
