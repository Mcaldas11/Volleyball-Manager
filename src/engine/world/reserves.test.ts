import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceDay, matchSquadClub, newSeasonContext, startSeason } from '../season/seasonEngine.ts';
import { PlayerFlag } from '../model/players.ts';
import { calendarOf } from './calendar.ts';
import { matchFitness } from './congestion.ts';
import {
  canRunReserves, isReserve, MAX_RESERVES, MIN_FIRST_TEAM, moveToReserves, playReserveMatch, recallFromReserves,
  reserveAppsOf, reserveBlock, reserveDayOf, reservesOf, STANDOUT_RATING,
} from './reserves.ts';
import { weekStartOf } from './training.ts';
import { generateWorld } from './worldGen.ts';
import { DAYS_PER_SEASON, stubManager, type World } from './world.ts';

function setup(seed: number): { world: World; club: World['clubs'][number] } {
  const world = generateWorld({ seed, startYear: 2026, scale: 'small', manager: stubManager() });
  const club = world.clubs.find((c) => c.tier === 1 && c.players.filter((p) => !world.players.hasFlag(p, PlayerFlag.Youth)).length >= 15)!;
  world.userClubId = club.id;
  return { world, club };
}

/** The squad's fringe: the weakest seniors. */
function fringe(world: World, club: World['clubs'][number], n: number): number[] {
  const store = world.players;
  return club.players.filter((p) => !store.hasFlag(p, PlayerFlag.Youth) && !club.preferredLineup.includes(p) && club.preferredLibero !== p)
    .sort((a, b) => store.currentAbility[a] - store.currentAbility[b]).slice(0, n);
}

test('fringe players move to the reserves and back, and the first team takes the court without them', () => {
  const { world, club } = setup(401);
  assert.ok(canRunReserves(world, club));
  const [a, b] = fringe(world, club, 2);
  club.preferredBench = [a];
  assert.ok(moveToReserves(world, club, a).ok);
  assert.ok(isReserve(world, a) && !isReserve(world, b));
  assert.deepEqual(club.preferredBench, [], 'off the bench he was named for');
  assert.ok(club.players.includes(a), 'still on the books');
  assert.ok(!matchSquadClub(world, club)!.players.includes(a), 'not in the first team on match day');
  assert.ok(matchSquadClub(world, club)!.players.includes(b));
  assert.equal(moveToReserves(world, club, a).ok, false, 'already there');

  assert.ok(recallFromReserves(world, club, a).ok);
  assert.ok(!isReserve(world, a));
  assert.ok(matchSquadClub(world, club)!.players.includes(a));
  assert.equal(recallFromReserves(world, club, a).ok, false);

  // A player who leaves the club leaves its reserves.
  moveToReserves(world, club, b);
  world.players.clubId[b] = -1;
  assert.deepEqual(reservesOf(world, club.id), []);
});

test('the reserves have their limits, and a club with an under-21 side uses that instead', () => {
  const { world, club } = setup(402);
  const seniors = club.players.filter((p) => !world.players.hasFlag(p, PlayerFlag.Youth));
  const order = fringe(world, club, seniors.length);
  let moved = 0;
  for (const p of order) if (moveToReserves(world, club, p).ok) moved++;
  assert.equal(moved, Math.min(MAX_RESERVES, seniors.length - MIN_FIRST_TEAM));
  const left = order.find((p) => !isReserve(world, p))!;
  assert.ok(reserveBlock(world, club, left) !== null);

  // A first team too short without them calls them up for the day.
  for (const p of club.players) if (!isReserve(world, p)) world.players.injuryDaysLeft[p] = 30;
  assert.ok(reservesOf(world, club.id).every((p) => matchSquadClub(world, club)!.players.includes(p)));

  const other = world.clubs.find((c) => c.id !== club.id && c.players.length > 0)!;
  other.under21Of = club.id;
  assert.equal(canRunReserves(world, club), false);
  assert.ok(/under-21/.test(reserveBlock(world, club, club.players[0]) ?? ''));
});

test('the reserves play once a week through the season: ratings, results, match fitness, and word of a standout', () => {
  const { world, club } = setup(403);
  const ctx = newSeasonContext();
  startSeason(world, ctx);
  const players = fringe(world, club, 3);
  for (const p of players) assert.ok(moveToReserves(world, club, p).ok);
  const start = world.season * DAYS_PER_SEASON + calendarOf(world).leagueStart + 7;
  while (world.day < start) advanceDay(world, ctx);
  for (const p of players) world.players.injuryDaysLeft[p] = 0;
  const day = world.day;
  for (let i = 0; i < 28; i++) advanceDay(world, ctx);

  const results = (world.reserves!.results[club.id] ?? []).filter((r) => r.day >= day);
  assert.ok(results.length >= 3 && results.length <= 5, `${results.length} reserve matches in four weeks`);
  for (const r of results) {
    const monday = weekStartOf(world, r.day);
    assert.equal(reserveDayOf(world, club.id, monday), r.day, 'on the week\'s reserve day');
    assert.ok(!(world.fixturesByDay.get(r.day) ?? []).some((id) => world.fixtures[id].home === club.id || world.fixtures[id].away === club.id),
      'never on a first-team match day');
    assert.ok((r.setsFor === 3) !== (r.setsAgainst === 3));
  }
  const p = players.find((x) => reserveAppsOf(world, x).length > 0)!;
  assert.ok(p !== undefined);
  for (const a of reserveAppsOf(world, p)) assert.ok(a.rating >= 4.5 && a.rating <= 9.5);
  assert.equal(world.lastMatchDay?.get(p), reserveAppsOf(world, p).at(-1)!.day, 'a reserve match counts as a match');
  assert.equal(matchFitness(world, p), 100, 'and keeps him match fit');

  // Somebody stands out: the assistant says so.
  world.players.currentAbility[p] = 2000;
  world.players.injuryDaysLeft[p] = 0;
  const before = world.messages.length;
  let r = null;
  for (let i = 0; i < 6 && r === null; i++) {
    r = playReserveMatch(world, club);
    if (r !== null && (world.reserves!.apps[p].at(-1)!.rating < STANDOUT_RATING)) r = null;
  }
  assert.ok(r !== null, 'a player far above the level rates well');
  // (playReserveMatch is the match alone: the report comes with the reserves' day.)
  assert.equal(world.messages.length, before);
  while (!world.messages.slice(before).some((m) => m.subject.startsWith('Reserves:'))) {
    advanceDay(world, ctx);
    assert.ok(world.day < day + 80, 'the assistant reported a standout');
  }
  const msg = world.messages.slice(before).find((m) => m.subject.startsWith('Reserves:'))!;
  assert.ok(!/—/.test(msg.body));
  assert.ok(msg.tables?.[0].rows.some((row) => row.p === p && row.tone === 'good'));
});
