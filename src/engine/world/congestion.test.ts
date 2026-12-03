import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchSquadClub, newSeasonContext, startSeason } from '../season/seasonEngine.ts';
import { calendarOf } from './calendar.ts';
import {
  CONGESTED_WEEK, fitnessCoachWarning, injuryRisk, isCongestedWeek, loadInjuryFactor, loadRiskFlags, matchFitness, MAX_RUST,
  rotateForLoad, scheduleLoadDay,
} from './congestion.ts';
import { loadOf, noteMatchLoad, TRAVEL_COST, TRAVEL_LOAD, travelEve, tripCost } from './fatigue.ts';
import { NATIONS } from './nations.ts';
import { weekStartOf } from './training.ts';
import { generateWorld } from './worldGen.ts';
import { addFixture, DAYS_PER_SEASON, stubManager, type Fixture, type World } from './world.ts';

function setup(seed: number): World {
  const world = generateWorld({ seed, startYear: 2026, scale: 'small', manager: stubManager() });
  startSeason(world, newSeasonContext());
  return world;
}

/** A league fixture the test puts on the calendar. */
function fixture(world: World, home: number, away: number, day: number): Fixture {
  const league = world.competitions.find((c) => c.kind === 'league')!;
  const f = {
    id: world.fixtures.length, competitionId: league.id, day, home, away, round: 0, format: world.fixtures[0].format,
    importance: 0.5, neutralVenue: false, played: false, homeSets: 0, awaySets: 0, setScores: [], mvp: -1,
  } as Fixture;
  addFixture(world, f);
  return f;
}

const nation = (code: string): number => NATIONS.findIndex((n) => n.code === code);

test('a European trip costs more than a domestic one, slows the recovery after, and a quick turnaround costs more again', () => {
  const world = setup(301);
  const ita = world.clubs.find((c) => c.nation === nation('ITA') && c.players.length >= 12)!;
  const fra = world.clubs.find((c) => c.nation === nation('FRA') && c.players.length >= 12)!;
  const day = world.season * DAYS_PER_SEASON + calendarOf(world).leagueStart + 40;
  // Nothing else for anyone that day, or the two before: just this trip.
  for (const d of [day, day - 1, day - 2]) world.fixturesByDay.delete(d);
  const f = fixture(world, fra.id, ita.id, day);
  const t = tripCost(world, f, ita.id)!;
  assert.ok(!t.turnaround);
  assert.equal(t.trip, 'abroad');
  assert.ok(TRAVEL_COST.abroad > TRAVEL_COST.long && TRAVEL_LOAD.abroad > 0);

  for (const p of [...ita.players, ...fra.players]) world.players.condition[p] = 100;
  world.matchLoad = new Map();
  world.day = day;
  travelEve(world);
  assert.ok(ita.players.every((p) => world.players.condition[p] === 100 - TRAVEL_COST.abroad), 'the visitors fly in');
  assert.ok(fra.players.every((p) => world.players.condition[p] === 100), 'the hosts stay put');
  assert.ok(ita.players.every((p) => Math.abs(loadOf(world, p) - TRAVEL_LOAD.abroad) < 1e-9), 'and carry the trip in their legs');

  // The same trip straight after a match at home.
  const before = fixture(world, ita.id, fra.id, day - 1);
  before.played = true;
  const quick = tripCost(world, f, ita.id)!;
  assert.ok(quick.turnaround);
  assert.ok(quick.cost > t.cost && quick.load > t.load, `${quick.cost} > ${t.cost}`);
});

test('a load built up in a crowded run raises the injury risk, and the assistant flags it once', () => {
  const world = setup(302);
  const club = world.clubs.find((c) => c.tier === 1 && c.players.length >= 14)!;
  world.userClubId = club.id;
  world.day = world.season * DAYS_PER_SEASON + calendarOf(world).leagueStart + 20;
  const [p, fresh] = club.players;
  assert.equal(injuryRisk(world, fresh), null);
  assert.equal(loadInjuryFactor(world, fresh), 1);
  world.matchLoad = new Map([[p, 2.9]]);
  world.players.condition[p] = 72;
  assert.equal(injuryRisk(world, p), 'high');
  assert.ok(loadInjuryFactor(world, p) > 1.3);

  const before = world.messages.length;
  loadRiskFlags(world);
  const msg = world.messages.slice(before).find((m) => m.subject.startsWith('Injury risk'));
  assert.ok(msg !== undefined, 'the assistant speaks up');
  assert.equal(msg.playerIdx, p);
  assert.ok(!/—/.test(msg.body));
  loadRiskFlags(world);
  assert.equal(world.messages.filter((m) => m.subject.startsWith('Injury risk')).length, 1, 'once in a spell');
});

test('the fitness coach warns about a week with three matches, and the calendar knows it is congested', () => {
  const world = setup(303);
  const club = world.clubs.find((c) => c.tier === 1 && c.players.length >= 14)!;
  world.userClubId = club.id;
  const others = world.clubs.filter((c) => c.leagueId === club.leagueId && c.id !== club.id);
  // The eve of a Monday, well into the season, in a week with three matches.
  const monday = weekStartOf(world, world.season * DAYS_PER_SEASON + calendarOf(world).leagueStart + 50) + 7;
  for (let d = monday; d < monday + 7; d++) world.fixturesByDay.delete(d);
  fixture(world, club.id, others[0].id, monday + 1);
  fixture(world, others[1].id, club.id, monday + 3);
  fixture(world, club.id, others[2].id, monday + 6);
  assert.ok(isCongestedWeek(world, club.id, monday + 2));
  assert.ok(!isCongestedWeek(world, club.id, monday - 3));
  for (const p of club.players.slice(0, 4)) noteMatchLoad(world, [p, p]);

  world.day = monday - 2;
  fitnessCoachWarning(world);
  assert.ok(!world.messages.some((m) => m.subject.startsWith('A congested week')), 'not before its eve');
  world.day = monday - 1;
  fitnessCoachWarning(world);
  const msg = world.messages.find((m) => m.subject.startsWith('A congested week'));
  assert.ok(msg !== undefined);
  assert.ok(/rotate/i.test(msg.body), msg.body);
  assert.equal(msg.tables?.[0].rows.length, CONGESTED_WEEK);
  assert.ok(!/—/.test(msg.body));
  fitnessCoachWarning(world);
  assert.equal(world.messages.filter((m) => m.subject.startsWith('A congested week')).length, 1, 'once a week');
});

test('in a congested spell another club rests a tired starter for a fresh one nearly as good', () => {
  const world = setup(304);
  const store = world.players;
  const club = world.clubs.find((c) => c.id !== world.userClubId && c.tier === 1 && c.players.length >= 14 &&
    c.preferredLineup.some((p) => p >= 0 && c.players.some((q) => q !== p && !c.preferredLineup.includes(q) && store.position[q] === store.position[p])))!;
  const others = world.clubs.filter((c) => c.leagueId === club.leagueId && c.id !== club.id);
  world.day = world.season * DAYS_PER_SEASON + calendarOf(world).leagueStart + 60;
  for (let d = world.day - 4; d <= world.day + 3; d++) world.fixturesByDay.delete(d);
  const slot = club.preferredLineup.findIndex((p) => p >= 0 && club.players.some((q) => q !== p && !club.preferredLineup.includes(q) && store.position[q] === store.position[p]));
  const starter = club.preferredLineup[slot];
  const sub = club.players.find((q) => q !== starter && !club.preferredLineup.includes(q) && store.position[q] === store.position[starter])!;
  for (const p of club.players) store.condition[p] = 100;
  store.currentAbility[sub] = store.currentAbility[starter];
  store.condition[starter] = 70;

  // One match this week: nobody is rested.
  fixture(world, club.id, others[0].id, world.day);
  assert.equal(rotateForLoad(world, club), club);
  // Three in eight days: the tired starter sits this one out.
  fixture(world, others[1].id, club.id, world.day - 2);
  fixture(world, club.id, others[2].id, world.day + 2);
  const rotated = matchSquadClub(world, club)!;
  assert.equal(rotated.preferredLineup[slot], sub, 'the fresh one starts');
  assert.equal(club.preferredLineup[slot], starter, 'the club itself is left as it was');
});

test('a player who does not play loses match fitness, a little at a time; a match gives it back', () => {
  const world = setup(305);
  const club = world.clubs.find((c) => c.tier === 1 && c.players.length >= 14)!;
  world.userClubId = club.id;
  const p = club.players[0];
  world.day = world.season * DAYS_PER_SEASON + calendarOf(world).leagueStart + 10;
  world.lastMatchDay = new Map([[p, world.day]]);
  assert.equal(matchFitness(world, p), 100);
  world.day += 14;
  assert.equal(matchFitness(world, p), 100, 'two weeks off is nothing');
  world.day += 20;
  const rusty = matchFitness(world, p);
  assert.ok(rusty < 100 && rusty >= 100 - MAX_RUST, `${rusty}`);
  world.players.condition[p] = 100;
  world.players.injuryDaysLeft[p] = 0;
  scheduleLoadDay(world);
  assert.equal(world.players.condition[p], rusty, 'his condition is held short of full');
  world.day += 200;
  assert.equal(matchFitness(world, p), 100, 'out of the club season it does not count');
  world.day -= 200;
  noteMatchLoad(world, [p]);
  assert.equal(matchFitness(world, p), 100, 'a match and he is sharp again');
  // Other clubs' players are left alone.
  const other = world.clubs.find((c) => c.id !== club.id && c.players.length > 0)!.players[0];
  assert.equal(matchFitness(world, other), 100);
});
