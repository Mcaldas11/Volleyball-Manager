import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceDay, newSeasonContext, startSeason } from '../season/seasonEngine.ts';
import { endSeason } from '../season/rollover.ts';
import { playerAccolades } from './accolades.ts';
import { clubAwards, statAwards } from './awardsCeremony.ts';
import { appointManager } from './career.ts';
import type { CompetitionRecord } from './records.ts';
import { generateWorld } from './worldGen.ts';
import { DAYS_PER_SEASON, stubManager, type World } from './world.ts';

function line(world: World, competitionId: number, l: Partial<CompetitionRecord>): CompetitionRecord {
  return { season: world.season, competitionId, apps: 10, ratingSum: 65, best: 7, points: 0, aces: 0, blocks: 0, mvps: 0, ...l };
}

function setup(): { world: World; clubId: number; leagueId: number } {
  const world = generateWorld({ seed: 41, startYear: 2026, scale: 'small', manager: stubManager() });
  startSeason(world, newSeasonContext());
  const club = world.clubs.filter((c) => c.tier === 1 && c.players.length >= 12)[0];
  appointManager(world, club.id);
  world.competitionRecords.clear();
  return { world, clubId: club.id, leagueId: club.leagueId };
}

test('the numbers\' awards go to the most points, aces and blocks in the league, three on each shortlist', () => {
  const { world, leagueId } = setup();
  const comp = world.competitions[leagueId];
  const players = comp.participants.flatMap((id) => world.clubs[id].players).slice(0, 6);
  const [a, b, c, d, e, f] = players;
  world.competitionRecords.set(a, [line(world, leagueId, { points: 300, aces: 10, blocks: 5 })]);
  world.competitionRecords.set(b, [line(world, leagueId, { points: 250, aces: 40, blocks: 8 })]);
  world.competitionRecords.set(c, [line(world, leagueId, { points: 120, aces: 2, blocks: 60 })]);
  world.competitionRecords.set(d, [line(world, leagueId, { points: 90, aces: 30, blocks: 1 })]);
  world.competitionRecords.set(e, [line(world, leagueId, { points: 80 })]);
  // Another season's line counts for nothing.
  world.competitionRecords.set(f, [{ ...line(world, leagueId, { points: 999, aces: 99, blocks: 99 }), season: world.season - 1 }]);
  const s = statAwards(world, leagueId);
  assert.deepEqual(s.scorer.map((n) => n.p), [a, b, c]);
  assert.deepEqual(s.server.map((n) => n.p), [b, d, a]);
  assert.deepEqual(s.blocker.map((n) => n.p), [c, b, a]);
  assert.match(s.scorer[0].value, /^300 points in 10 matches$/);
  // Nobody who put nothing on the board.
  assert.ok(!s.server.some((n) => n.p === e));
});

test("the club's awards: its best regular, its best young regular and its best signing", () => {
  const { world, clubId, leagueId } = setup();
  const store = world.players;
  const squad = world.clubs[clubId].players;
  const young = squad.find((p) => world.year - store.birthYear[p] <= 21) ?? squad[3];
  store.birthYear[young] = world.year - 19;
  const [star, steady, signing] = squad.filter((p) => p !== young);
  for (const p of squad) if (store.birthYear[p] > world.year - 22 && p !== young) store.birthYear[p] = world.year - 25;
  world.competitionRecords.set(star, [line(world, leagueId, { apps: 20, ratingSum: 20 * 7.6 })]);
  world.competitionRecords.set(steady, [line(world, leagueId, { apps: 20, ratingSum: 20 * 6.8 })]);
  world.competitionRecords.set(signing, [line(world, leagueId, { apps: 18, ratingSum: 18 * 7.1 })]);
  world.competitionRecords.set(young, [line(world, leagueId, { apps: 12, ratingSum: 12 * 6.5 })]);
  // A one-match wonder is not a regular.
  const cameo = squad.find((p) => ![star, steady, signing, young].includes(p))!;
  world.competitionRecords.set(cameo, [line(world, leagueId, { apps: 1, ratingSum: 9.5 })]);
  world.transferLog.push({ season: world.season, day: world.day, playerIdx: signing, fromClub: -1, toClub: clubId, fee: 0 });
  const awards = clubAwards(world, clubId);
  assert.equal(awards.clubPlayer[0].p, star);
  assert.ok(!awards.clubPlayer.some((n) => n.p === cameo));
  assert.equal(awards.clubYoung[0].p, young);
  assert.deepEqual(awards.clubSigning.map((n) => n.p), [signing]);
});

test('a season ends with its awards night: presented in order, the MVP last, and every winner on the record', () => {
  const world = generateWorld({ seed: 83, startYear: 2026, scale: 'small', manager: stubManager() });
  const ctx = newSeasonContext();
  startSeason(world, ctx);
  const club = world.clubs.filter((c) => c.tier === 1 && c.players.length >= 12).sort((a, b) => b.reputation - a.reputation)[0];
  appointManager(world, club.id);
  while (world.day < DAYS_PER_SEASON - 2) {
    advanceDay(world, ctx, { detailedClubs: new Set([world.userClubId]) });
    if (world.userClubId !== club.id) appointManager(world, club.id);
  }
  // The preview came before the first league match, once.
  const previews = world.messages.filter((m) => m.seasonPreview !== undefined);
  assert.equal(previews.length, 1);
  const pv = previews[0].seasonPreview!;
  assert.equal(pv.clubId, club.id);
  assert.equal(pv.favourites.length, 3);
  assert.ok(pv.relegation.length >= 1);
  assert.ok(pv.clubs.some((c) => c.clubId === club.id));
  assert.ok(pv.watch.length >= 3);
  const first = Math.min(...world.competitions[pv.leagueId].fixtureIds.map((id) => world.fixtures[id].day));
  assert.ok(previews[0].day < first, 'before the first league match');

  const season = world.season;
  endSeason(world, ctx);
  const night = world.awardsCeremony;
  assert.ok(night !== undefined && night.season === season && night.clubId === club.id);
  const keys = night.awards.map((a) => a.key);
  assert.equal(keys[keys.length - 1], 'player', 'the MVP closes the night');
  for (const k of ['scorer', 'server', 'blocker', 'coach', 'team', 'clubPlayer'] as const) assert.ok(keys.includes(k), k);
  const team = night.awards.find((a) => a.key === 'team')!;
  assert.equal(team.team!.length, 7, 'a six and a libero');
  // On the record: the winners' accolades.
  for (const a of night.awards) {
    const w = a.shortlist[0];
    if (w?.p === undefined) continue;
    const kind = a.key === 'player' ? 'player' : a.key;
    assert.ok(playerAccolades(world, w.p).some((x) => x.season === season && x.kind === kind), `${a.key} on record`);
  }
  // And in the paper.
  assert.ok(world.news.some((n) => n.kind === 'award' && /Player of the Year/.test(n.headline)));
});
