import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Position } from '../model/positions.ts';
import {
  acceptJobOffer, appointManager, backfillCareer, CONFIDENCE_START, ensureManagerAttributes, hiringChance, isUnemployed, startOutOfWork,
} from './career.ts';
import {
  ATTRIBUTE_MIN, attributeCap, attributesOf, attributeTotal, backgroundReputation, BADGES, cleanBackground, clubWouldHire, COACH_ATTRIBUTES,
  coachStanding, DEFAULT_BACKGROUND, freePoints, nudgeAttribute, PLAYING_LEVELS, pointsLeft, reachOf, respectFor, spendTheRest,
  type CoachBackground,
} from './coachBackground.ts';
import { COURSES, courseBlock, licenceOf } from './courses.ts';
import { startNationalCareer } from './internationals.ts';
import { generateWorld } from './worldGen.ts';
import { stubManager, type World } from './world.ts';
import { advanceDay, newSeasonContext, startSeason } from '../season/seasonEngine.ts';

const NOBODY: CoachBackground = { playing: 'none', position: null, badge: 'none' };
const STAR: CoachBackground = { playing: 'world', position: Position.Setter, badge: 'Pro' };
const every = (): CoachBackground[] => PLAYING_LEVELS.flatMap((p) => BADGES.map((b) => ({
  playing: p.id, position: p.id === 'none' ? null : Position.Libero, badge: b.id,
})));
const worldFor = (background: CoachBackground | undefined, seed = 71): World =>
  generateWorld({ seed, startYear: 2026, scale: 'small', manager: { ...stubManager(), background } });

test('the two choices set the name, from Sunday league to world class', () => {
  assert.equal(coachStanding(backgroundReputation(NOBODY)), 'Sunday league');
  assert.equal(coachStanding(backgroundReputation(STAR)), 'World class');
  for (const p of PLAYING_LEVELS) {
    const reps = BADGES.map((b) => backgroundReputation({ playing: p.id, position: null, badge: b.id }));
    assert.deepEqual(reps, [...reps].sort((a, b) => a - b), 'a better badge, a better name');
  }
  for (const b of every()) assert.ok(backgroundReputation(b) > 0 && backgroundReputation(b) <= 10000);
});

test('the attributes suggested fit the budget for every background, with points kept back to spend', () => {
  for (const b of every()) {
    const a = attributesOf(b);
    for (const k of COACH_ATTRIBUTES) assert.ok(a[k] >= ATTRIBUTE_MIN && a[k] <= attributeCap(b), `${b.playing}/${b.badge} ${k} ${a[k]}`);
    assert.equal(pointsLeft(b), freePoints(b));
    const spent = spendTheRest(b);
    assert.equal(pointsLeft(spent), 0);
    assert.equal(COACH_ATTRIBUTES.reduce((t, k) => t + attributesOf(spent)[k], 0), attributeTotal(b));
  }
  const setter = attributesOf({ ...STAR, position: Position.Setter });
  const libero = attributesOf({ ...STAR, position: Position.Libero });
  assert.ok(setter.coachSetting > libero.coachSetting && libero.coachReception > setter.coachReception, 'his position shows');
});

test('points move one at a time, inside the budget and the limits', () => {
  let b: CoachBackground = DEFAULT_BACKGROUND;
  const free = pointsLeft(b);
  const was = attributesOf(b).coachServing;
  b = nudgeAttribute(b, 'coachServing', 1);
  assert.equal(attributesOf(b).coachServing, was + 1);
  assert.equal(pointsLeft(b), free - 1);
  for (let i = 0; i < 40; i++) b = nudgeAttribute(b, 'coachServing', 1);
  assert.ok(attributesOf(b).coachServing <= attributeCap(b));
  b = spendTheRest(b);
  assert.equal(nudgeAttribute(b, 'physiotherapy', 1), b, 'no point left to spend');
  for (let i = 0; i < 40; i++) b = nudgeAttribute(b, 'physiotherapy', -1);
  assert.equal(attributesOf(b).physiotherapy, ATTRIBUTE_MIN);
  assert.ok(pointsLeft(b) > 0, 'points taken off can be spent again');
});

test('a stored background is made good, and one beyond its budget loses its attributes', () => {
  assert.equal(cleanBackground(undefined), null);
  assert.equal(cleanBackground({ playing: 'astronaut', badge: 'Pro' }), null);
  const mine = spendTheRest(DEFAULT_BACKGROUND);
  assert.deepEqual(cleanBackground(JSON.parse(JSON.stringify(mine))), mine);
  const cheat = { ...mine, attributes: Object.fromEntries(COACH_ATTRIBUTES.map((k) => [k, attributeCap(mine)])) };
  assert.equal(cleanBackground(cheat)!.attributes, undefined);
  assert.equal(cleanBackground({ ...NOBODY, position: 2 })!.position, null, 'no position without playing days');
});

test('a small name is limited to small clubs, a big one takes any', () => {
  const small = worldFor(NOBODY);
  const open = small.clubs.filter((c) => clubWouldHire(small, c));
  assert.ok(open.length >= 20 && open.length < small.clubs.length / 2, `${open.length} of ${small.clubs.length}`);
  assert.ok(open.every((c) => c.reputation <= reachOf(NOBODY)));
  const big = worldFor(STAR);
  assert.ok(big.clubs.every((c) => clubWouldHire(big, c)));
  const old = worldFor(undefined);
  assert.ok(old.clubs.every((c) => clubWouldHire(old, c)), 'no background, no limit');
});

test('the career starts with his reputation, his attributes and his badge', () => {
  const mine = spendTheRest(nudgeAttribute({ playing: 'pro', position: Position.MiddleBlocker, badge: 'L1' }, 'coachBlocking', 1));
  const world = worldFor(mine);
  assert.equal(licenceOf(world), 'L1');
  for (const id of ['N1', 'L2', 'L1']) assert.match(courseBlock(world, COURSES.find((c) => c.id === id)!)!, /already/);
  assert.equal(courseBlock(world, COURSES.find((c) => c.id === 'F1')!), null, 'the next one is his to take');
  const club = world.clubs.find((c) => c.players.length >= 12 && clubWouldHire(world, c))!;
  appointManager(world, club.id);
  assert.equal(world.career.reputation, backgroundReputation(mine));
  const attrs = ensureManagerAttributes(world);
  for (const k of COACH_ATTRIBUTES) assert.equal(attrs[k], mine.attributes![k]);
  assert.ok(attrs.adaptability >= 1, 'the hidden ones are still rolled');
});

test('the board and the players receive a star better than a stranger', () => {
  const receive = (b: CoachBackground | undefined): { board: number; morale: number; respect: number } => {
    const world = worldFor(b);
    const club = world.clubs.filter((c) => c.players.length >= 12).sort((a, z) => a.reputation - z.reputation)[60];
    const mood = (): number => club.players.reduce((t, p) => t + world.players.morale[p], 0) / club.players.length;
    const before = mood();
    appointManager(world, club.id);
    return { board: club.boardConfidence, morale: mood() - before, respect: respectFor(world, club) };
  };
  const star = receive(STAR);
  const nobody = receive(NOBODY);
  const before = receive(undefined);
  assert.ok(star.board > CONFIDENCE_START && star.morale > 0);
  assert.ok(nobody.board < CONFIDENCE_START && nobody.morale < 0, JSON.stringify(nobody));
  assert.deepEqual(before, { board: CONFIDENCE_START, morale: 0, respect: 0 }, 'a career without a background is as it was');
});

test('out of work, the clubs looking are around his level, and they call', () => {
  const world = worldFor({ playing: 'national', position: Position.Opposite, badge: 'F1' }, 72);
  const ctx = newSeasonContext();
  startSeason(world, ctx);
  const before = new Set(world.vacancies.map((v) => v.clubId));
  startOutOfWork(world);
  assert.ok(isUnemployed(world));
  const rep = backgroundReputation(world.manager.background!);
  assert.equal(world.career.reputation, rep);
  const looking = world.vacancies.filter((v) => !before.has(v.clubId)).map((v) => world.clubs[v.clubId]);
  assert.ok(looking.length > 0 && looking.every((c) => c.reputation <= rep * 1.25 && c.reputation >= rep * 0.45));
  const low = worldFor(NOBODY, 72);
  assert.ok(hiringChance(world, looking[0]) > hiringChance(low, low.clubs[looking[0].id]), 'a name opens doors');
  for (let d = 0; d < 60 && world.career.offers.length === 0; d++) advanceDay(world, ctx);
  assert.ok(world.career.offers.length > 0, 'a club has called');
  const was = world.career.reputation;
  acceptJobOffer(world, world.career.offers[0].id);
  assert.ok(world.userClubId >= 0);
  assert.equal(world.career.reputation, was, 'his first job does not remake his name');
});

test('a national career keeps his name, and a save from before backgrounds loads as it was', () => {
  const world = worldFor(STAR);
  startNationalCareer(world, 0);
  assert.equal(world.career.reputation, backgroundReputation(STAR));

  const old = worldFor(undefined);
  const club = old.clubs.find((c) => c.tier === 1 && c.players.length >= 12)!;
  appointManager(old, club.id);
  const rep = old.career.reputation;
  backfillCareer(old);
  assert.equal(old.manager.background, undefined);
  assert.equal(licenceOf(old), null);
  assert.equal(old.career.reputation, rep);
  assert.equal(rep, Math.round(Math.max(600, club.reputation * 0.7)));
});
