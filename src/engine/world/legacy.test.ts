import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSeasonContext, startSeason } from '../season/seasonEngine.ts';
import { appointManager } from './career.ts';
import { legacyDebuts, legacyMilestones, legacyRecords, legacyTimeline, noteLegacySeason } from './legacy.ts';
import { generateWorld } from './worldGen.ts';
import { stubManager, type Fixture, type World } from './world.ts';

function setup(): { world: World; clubId: number; leagueId: number; others: number[] } {
  const world = generateWorld({ seed: 7, startYear: 2026, scale: 'small', manager: stubManager() });
  startSeason(world, newSeasonContext());
  const club = world.clubs.filter((c) => c.tier === 1 && c.players.length >= 12)[0];
  appointManager(world, club.id);
  const others = world.competitions[club.leagueId].participants.filter((id) => id !== club.id);
  return { world, clubId: club.id, leagueId: club.leagueId, others };
}

/** A played match of the manager's club, from its side: sets as [ours, theirs]. */
function play(world: World, leagueId: number, clubId: number, opp: number, day: number, sets: Array<[number, number]>, home = true): Fixture {
  const f: Fixture = {
    id: world.fixtures.length, competitionId: leagueId, day, home: home ? clubId : opp, away: home ? opp : clubId, round: 1,
    format: world.fixtures[0].format, importance: 0.5, neutralVenue: false, played: true,
    homeSets: 0, awaySets: 0, setScores: sets.map(([a, b]) => (home ? [a, b] : [b, a]) as [number, number]), mvp: -1,
  };
  for (const [a, b] of sets) {
    const ours = a > b;
    if (ours === home) f.homeSets++; else f.awaySets++;
  }
  world.fixtures.push(f);
  return f;
}

test('the records: the biggest win and heaviest defeat by sets then points, the longest winning run, the most league points', () => {
  const { world, clubId, leagueId, others } = setup();
  // Only the matches here count.
  for (const f of world.fixtures) f.played = false;
  const d = world.day + 1;
  const sweep: Array<[number, number]> = [[25, 20], [25, 21], [25, 22]];
  play(world, leagueId, clubId, others[0], d, sweep);
  const thrash = play(world, leagueId, clubId, others[1], d + 2, [[25, 10], [25, 12], [25, 11]], false);
  play(world, leagueId, clubId, others[2], d + 4, [[25, 20], [20, 25], [25, 20], [25, 23]]);
  const loss = play(world, leagueId, clubId, others[3], d + 6, [[10, 25], [15, 25], [12, 25]]);
  play(world, leagueId, clubId, others[0], d + 8, [[20, 25], [25, 20], [25, 18], [23, 25], [15, 12]]);
  play(world, leagueId, clubId, others[1], d + 10, [[22, 25], [25, 23], [20, 25], [18, 25]]);

  const r = legacyRecords(world, undefined, []);
  assert.equal(r.matches, 6);
  assert.equal(r.won, 4);
  assert.equal(r.biggestWin?.fixtureId, thrash.id, 'a sweep by the most points');
  assert.equal(r.biggestWin?.score, '3-0 (75-33)');
  assert.equal(r.heaviestDefeat?.fixtureId, loss.id);
  assert.equal(r.longestRun?.wins, 3, 'three in a row before the first defeat');
  // League points: 3-0, 3-0 and 3-1 are three each; 0-3 none; 3-2 two; 1-3 none.
  assert.equal(r.mostPoints?.points, 11);
  assert.equal(r.mostWins?.wins, 4);
});

test('matches before he took the job are not his', () => {
  const { world, clubId, leagueId, others } = setup();
  for (const f of world.fixtures) f.played = false;
  play(world, leagueId, clubId, others[0], world.career.jobs[0].startDay - 1, [[25, 0], [25, 0], [25, 0]]);
  assert.equal(legacyRecords(world, undefined, []).matches, 0);
});

test('a season on the record: the finish, the target, promotion and the titles, in the timeline', () => {
  const { world, clubId, leagueId } = setup();
  const club = world.clubs[clubId];
  club.boardExpectation = 5;
  world.career.jobs[0].trophies.push({ competitionId: leagueId, season: world.season });
  const finishes = new Map([[clubId, { pos: 1, teams: 12, tier: club.tier + 1 }]]);
  noteLegacySeason(world, finishes, clubId, leagueId);
  noteLegacySeason(world, finishes, clubId, leagueId);
  assert.equal(world.legacySeasons?.length, 1, 'once a season');
  const s = world.legacySeasons![0];
  assert.equal(s.pos, 1);
  assert.equal(s.target, 5);
  assert.equal(s.promoted, true, 'finished a tier lower than the club now plays');
  assert.deepEqual(s.trophies, [leagueId]);
  const timeline = legacyTimeline(world, world.legacySeasons);
  const kinds = timeline.map((e) => e.kind);
  for (const k of ['job', 'season', 'trophy', 'promoted'] as const) assert.ok(kinds.includes(k), k);
  assert.equal(timeline[timeline.length - 1].kind, 'job', 'the first job comes first in time, last in the list');
});

test('the debuts he gave, and the milestones of matches and wins', () => {
  const { world, clubId, leagueId, others } = setup();
  const young = world.clubs[clubId].players[0];
  const elsewhere = world.clubs[others[0]].players[0];
  world.playerEvents = {
    [young]: [{ kind: 'debut', season: world.season, day: world.day + 1, clubId }],
    [elsewhere]: [{ kind: 'debut', season: world.season, day: world.day + 1, clubId: others[0] }],
  };
  assert.deepEqual(legacyDebuts(world).map((x) => x.p), [young]);
  for (const f of world.fixtures) f.played = false;
  for (let i = 0; i < 50; i++) play(world, leagueId, clubId, others[i % others.length], world.day + 1 + i, [[25, 20], [25, 20], [25, 20]]);
  const titles = legacyMilestones(world).map((m) => m.title);
  assert.ok(titles.includes('50 wins'));
  assert.ok(titles.includes('50 matches in charge'));
});
