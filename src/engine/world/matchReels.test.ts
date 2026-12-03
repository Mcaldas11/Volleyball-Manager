import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MatchFormat, simulateMatch, type MatchSetup, type RallyContact, type RallyLogEntry } from '../match/engine.ts';
import type { Highlight } from '../match/highlights.ts';
import { compactHighlight, pickReel, rateForReel, ReelTracker, REEL_SIZE, type ReelTag } from '../match/reel.ts';
import { advanceDay, newSeasonContext, startSeason, toTeamSetup } from '../season/seasonEngine.ts';
import { appointManager } from './career.ts';
import { MAX_FINAL_REELS, playerHighlights, pruneReels, reelOf } from './matchReels.ts';
import { generateWorld } from './worldGen.ts';
import { stubManager, type World } from './world.ts';

function world(seed: number): World {
  return generateWorld({ seed, startYear: 2026, scale: 'small', manager: stubManager() });
}

function setup(w: World, seed: number, reel: boolean): MatchSetup {
  const [a, b] = w.clubs.filter((c) => c.tier === 1 && c.players.length >= 12);
  return {
    home: toTeamSetup(w.players, a), away: toTeamSetup(w.players, b), format: MatchFormat.BestOf5,
    importance: 0.5, neutralVenue: false, collectLog: true, highlights: true, reel, seed,
  };
}

test('keeping a reel changes nothing about how the match goes', () => {
  const w = world(81);
  for (const seed of [1, 2, 3]) {
    const plain = simulateMatch(w.players, setup(w, seed, false));
    const kept = simulateMatch(w.players, setup(w, seed, true));
    assert.deepEqual(kept.setScores, plain.setScores);
    assert.equal(kept.mvp, plain.mvp);
    // Rally for rally, touch for touch, the same: the ball's speeds too.
    assert.deepEqual(kept.log, plain.log);
    assert.deepEqual(kept.highlights, plain.highlights);
    assert.equal(plain.reel, undefined);
  }
});

test("a match's reel: three or four rallies, in the order played, varied, with the MVP's best kill", () => {
  const w = world(82);
  for (const seed of [4, 5, 6, 7, 8]) {
    const r = simulateMatch(w.players, setup(w, seed, true));
    const reel = r.reel!;
    assert.ok(reel.length >= 3 && reel.length <= REEL_SIZE, `reel of ${reel.length}`);
    const order = reel.map((h) => h.set * 1000 + h.scoreBefore[0] + h.scoreBefore[1]);
    assert.deepEqual(order, [...order].sort((a, b) => a - b), 'in the order played');
    assert.equal(new Set(order).size, order.length, 'no rally twice');
    const tags = new Map<ReelTag | undefined, number>();
    for (const h of reel) tags.set(h.tag, (tags.get(h.tag) ?? 0) + 1);
    for (const [tag, n] of tags) if (tag !== 'mvpKill') assert.ok(n <= 2, `${tag} ×${n}`);
    for (const h of reel) {
      // Never an error: each ends in a kill, a block or an ace, won by the star's side.
      const last = h.contacts[h.contacts.length - 1];
      assert.ok(['kill', 'blocked', 'ace', 'receptionError'].includes(last.kind), last.kind);
      assert.equal(h.starTeam, h.winner);
      assert.equal(h.homeCourt.length, 6);
    }
    const mvpKills = (r.stats.home.players.get(r.mvp) ?? r.stats.away.players.get(r.mvp))?.attackKills ?? 0;
    if (mvpKills > 0) {
      assert.ok(reel.some((h) => h.star === r.mvp && h.what !== 'ace' && h.what !== 'block'), "the MVP's kill is on it");
    }
  }
});

const contact = (kind: RallyContact['kind'], team: 0 | 1, player: number, extra: Partial<RallyContact> = {}): RallyContact =>
  ({ kind, team, player, ...extra });
const kill: RallyContact[] = [contact('serve', 0, 1), contact('reception', 1, 7), contact('set', 1, 8), contact('kill', 1, 9, { speed: 110 })];
const moment = { sets: [2, 1] as [number, number], setTarget: 25, setsToWin: 3 };

test('a match point, a set point, a comeback and a long rally are known for what they were', () => {
  assert.equal(rateForReel(kill, [10, 24], 1, { ...moment, sets: [1, 2] }, false)!.tag, 'matchPoint');
  assert.equal(rateForReel(kill, [10, 24], 1, moment, false)!.tag, 'setPoint');
  // A set point saved counts too.
  assert.equal(rateForReel(kill, [24, 20], 1, moment, false)!.tag, 'setPoint');
  assert.equal(rateForReel(kill, [10, 12], 1, moment, true)!.tag, 'comeback');
  const long = [contact('serve', 0, 1), contact('attack', 1, 9), contact('dig', 0, 2), contact('attack', 0, 3),
    contact('dig', 1, 7), contact('attack', 1, 9), contact('dig', 0, 2), contact('kill', 0, 3, { speed: 108 })];
  assert.equal(rateForReel(long, [5, 6], 0, moment, false)!.tag, 'longRally');
  assert.equal(rateForReel([contact('serve', 0, 1), contact('ace', 0, 1, { speed: 112 })], [5, 6], 0, moment, false)!.tag, 'ace');
  // An error is never one to show.
  assert.equal(rateForReel([contact('serve', 0, 1), contact('serveError', 0, 1)], [24, 23], 1, moment, false), null);
  // The match point outranks the same kill at 10-12.
  assert.ok(rateForReel(kill, [10, 24], 1, { ...moment, sets: [1, 2] }, false)!.score > rateForReel(kill, [10, 12], 1, moment, false)!.score);
});

test('a comeback is the point that levels a set after trailing by four', () => {
  const t = new ReelTracker(() => 0);
  const court = { homeCourt: [0, 1, 2, 3, 4, 5], awayCourt: [6, 7, 8, 9, 10, 11], homeLibero: 12, awayLibero: 13 };
  const entry = (a: number, b: number, winner: 0 | 1): RallyLogEntry => ({
    set: 0, scoreBefore: [a, b], serveTeam: 0, winner, homeRotation: 0, awayRotation: 0, homeWinProb: 0.5,
    contacts: winner === 1 ? kill : [contact('serve', 1, 7), contact('kill', 0, 3, { speed: 104 })],
  });
  t.add(entry(4, 0, 0), court, moment);
  for (let b = 0; b < 4; b++) t.add(entry(5, b, 1), court, moment);
  t.add(entry(5, 4, 1), court, moment);
  const reel = t.pick(-1);
  assert.ok(reel.some((h) => h.tag === 'comeback' && h.scoreBefore[1] === 4), 'the levelling point is the comeback');
});

test('the reel picks across kinds, and puts the MVP on it', () => {
  const h = (tag: ReelTag, score: number, at: number, star = 1): Highlight => ({
    kind: 'point', what: 'spike', tag, score, set: 0, scoreBefore: [at, 0], setsBefore: [0, 0], setTarget: 25, serveTeam: 0,
    winner: 0, homeCourt: [], awayCourt: [], homeLibero: -1, awayLibero: -1, roles: [], contacts: [], star, starTeam: 0, attacks: 1, digs: 0,
  });
  const pool = [h('block', 9, 1), h('block', 8, 2), h('block', 7, 3), h('ace', 6, 4), h('kill', 5, 5)];
  const reel = pickReel(pool, h('kill', 2, 9, 42));
  assert.equal(reel.length, REEL_SIZE);
  assert.equal(reel.filter((x) => x.tag === 'block').length, 2);
  assert.ok(reel.some((x) => x.star === 42 && x.tag === 'mvpKill'));
  // The MVP's kill already on it: not twice.
  assert.equal(pickReel(pool, pool[4]).filter((x) => x.scoreBefore[0] === 5).length, 1);
});

test("the manager's matches keep their reels, small, and only this season's and the finals stay", () => {
  const w = world(83);
  const ctx = newSeasonContext();
  startSeason(w, ctx);
  const club = w.clubs.filter((c) => c.tier === 1 && c.players.length >= 12)[0];
  appointManager(w, club.id);
  for (let d = 0; d < 110; d++) advanceDay(w, ctx, { detailedClubs: new Set([club.id]) });

  const mine = w.fixtures.filter((f) => f.played && (f.home === club.id || f.away === club.id) && f.forfeit === undefined);
  assert.ok(mine.length > 0);
  for (const f of mine) assert.ok(reelOf(w, f.id).length >= 3, `match ${f.id} has its reel`);
  const others = w.fixtures.filter((f) => f.played && f.home !== club.id && f.away !== club.id);
  for (const f of others) assert.equal(w.matchReels?.has(f.id), false);

  // Small: a few kilobytes a rally, a match's reel well under a tenth of a megabyte.
  for (const f of mine) {
    const bytes = JSON.stringify(w.matchReels!.get(f.id)).length;
    assert.ok(bytes < 16_000, `match ${f.id}: ${bytes} bytes`);
  }
  const total = JSON.stringify([...w.matchReels!.values()]).length;
  assert.ok(total / mine.length < 12_000, `${Math.round(total / mine.length)} bytes a match`);

  // Each star finds his plays, the latest first.
  const star = reelOf(w, mine[0].id)[0].star;
  const plays = playerHighlights(w, star);
  assert.ok(plays.length >= 1 && plays.every((h) => h.star === star));
  for (let i = 1; i < plays.length; i++) assert.ok((plays[i - 1].day ?? 0) >= (plays[i].day ?? 0));

  // A season on: only a final stays.
  const [first] = [...w.matchReels!.keys()];
  w.matchReels!.get(first)!.final = true;
  const finals = [...w.matchReels!].filter(([, k]) => k.final === true).map(([id]) => id);
  w.season++;
  pruneReels(w);
  assert.deepEqual([...w.matchReels!.keys()], finals);
  // And no more than so many finals, the oldest going first.
  for (let i = 0; i < MAX_FINAL_REELS + 5; i++) w.matchReels!.set(100_000 + i, { season: w.season, final: true, reel: [] });
  pruneReels(w);
  assert.equal(w.matchReels!.size, MAX_FINAL_REELS);
  assert.equal(w.matchReels!.has(first), false);
});

test('a trimmed rally keeps what the court plays it from', () => {
  const w = world(84);
  const r = simulateMatch(w.players, setup(w, 9, true));
  for (const h of r.reel!) {
    const c = compactHighlight(h);
    assert.equal(c.contacts.length, h.contacts.length);
    c.contacts.forEach((x, i) => {
      assert.equal(x.kind, h.contacts[i].kind);
      assert.equal(x.player, h.contacts[i].player);
      assert.equal(x.shot, h.contacts[i].shot);
    });
    assert.ok(JSON.stringify(c).length <= JSON.stringify(h).length);
  }
});
