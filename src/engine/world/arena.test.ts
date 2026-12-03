import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceDay, newSeasonContext, startSeason } from '../season/seasonEngine.ts';
import { appointManager } from './career.ts';
import { arenaConditionOf, crowdEdge, matchAttendance, matchAtmosphere, renovationOption, seatsOpen, seasonAverage } from './arena.ts';
import { setTicketPrice } from './commercial.ts';
import { fanMoodAfterMatch, fanMoodOf, fanMoodSale, fanMoodWeek, fanMoodWord } from './fanMood.ts';
import { clubCity, fixtureRivalry, headToHead, noteMeeting, rivalryInfo } from './rivals.ts';
import { arenaDay, requestRenovation } from './supporters.ts';
import { generateWorld } from './worldGen.ts';
import type { Club } from '../model/club.ts';
import { stubManager, type Fixture, type World } from './world.ts';

function setup(seed: number): { world: World; club: Club; other: Club } {
  const world = generateWorld({ seed, startYear: 2026, scale: 'small', manager: stubManager() });
  const club = world.clubs.find((c) => c.tier === 1 && c.players.length >= 12)!;
  world.userClubId = club.id;
  const other = world.clubs.find((c) => c.id !== club.id && c.leagueId === club.leagueId && rivalryInfo(world, club.id, c.id) === null)!;
  return { world, club, other };
}

let nextId = 900_000;
function fixture(world: World, home: number, away: number, over: Partial<Fixture> = {}): Fixture {
  const league = world.clubs[home].leagueId;
  return {
    id: nextId++, competitionId: league, day: world.day, home, away, round: 3, format: 0, importance: 0.4,
    neutralVenue: false, played: false, homeSets: 0, awaySets: 0, setScores: [], mvp: -1, ...over,
  } as Fixture;
}

test('a home crowd: never more than the seats open, bigger for a derby, a happy following, a cheap ticket, a big night', () => {
  const { world, club, other } = setup(301);
  const f = fixture(world, club.id, other.id);
  const base = matchAttendance(world, f)!;
  assert.ok(base.crowd > 0 && base.crowd <= base.seats && base.seats === club.arenaCapacity);
  assert.deepEqual(matchAttendance(world, f), base, 'the same night every time it is asked');

  club.fanMood = 90;
  const happy = matchAttendance(world, f)!.crowd;
  club.fanMood = 15;
  const angry = matchAttendance(world, f)!.crowd;
  assert.ok(happy >= base.crowd && angry < base.crowd, `mood: ${angry} < ${base.crowd} <= ${happy}`);
  club.fanMood = undefined;

  setTicketPrice(club, 0.7);
  const cheap = matchAttendance(world, f)!;
  setTicketPrice(club, 1.4);
  const dear = matchAttendance(world, f)!;
  assert.ok(cheap.crowd >= dear.crowd);
  setTicketPrice(club, 1);

  const final = matchAttendance(world, { ...f, importance: 1 })!.crowd;
  assert.ok(final >= base.crowd, 'a final fills more seats');

  // A derby, made one by the club's city.
  const rival = world.clubs.find((c) => c.id !== club.id && c.nation === club.nation && c.id !== other.id && c.players.length > 0)!;
  // Cities are read once a world: a fresh one, with the two clubs in one city.
  const fresh = generateWorld({ seed: 301, startYear: 2026, scale: 'small', manager: stubManager() });
  fresh.clubs[club.id].city = 'Testville';
  fresh.clubs[rival.id].city = 'Testville';
  assert.equal(clubCity(fresh, fresh.clubs[club.id]), 'Testville');
  const df = fixture(fresh, club.id, rival.id);
  const plain = fixture(fresh, club.id, other.id);
  assert.equal(fixtureRivalry(fresh, df), 'derby');
  assert.equal(rivalryInfo(fresh, club.id, rival.id)?.title, 'the Testville derby');
  const derbyCrowd = matchAttendance(fresh, df)!.crowd / matchAttendance(fresh, df)!.seats;
  assert.ok(derbyCrowd > 0.5, `a derby fills it: ${derbyCrowd}`);
  assert.equal(matchAtmosphere(fresh, df).derby, true);
  assert.equal(matchAtmosphere(fresh, plain).derby, undefined);

  // A full, happy arena lifts the home side a little; a quiet, angry one less.
  club.fanMood = 95;
  const loud = crowdEdge(world, f);
  club.fanMood = 10;
  const quiet = crowdEdge(world, f);
  assert.ok(loud > 1 && quiet < loud && quiet >= 0.994 && loud <= 1.012);
});

test('the supporters: results move them, a derby far more; a favourite sold to a rival hurts; dear tickets grate; it settles back', () => {
  const { world, club, other } = setup(302);
  const start = fanMoodOf(club);
  fanMoodAfterMatch(world, { ...fixture(world, club.id, other.id), homeSets: 3, awaySets: 1, played: true });
  const afterWin = fanMoodOf(club);
  assert.ok(afterWin > start, 'a win lifts them');
  club.fanMood = start;
  fanMoodAfterMatch(world, { ...fixture(world, club.id, other.id), homeSets: 1, awaySets: 3, played: true });
  const normalLoss = start - fanMoodOf(club);
  assert.ok(normalLoss > 0);

  // A derby lost: far worse, and the supporters' group writes.
  const rival = world.clubs.find((c) => c.id !== club.id && c.nation === club.nation && c.id !== other.id && c.players.length > 0)!;
  const fresh = generateWorld({ seed: 302, startYear: 2026, scale: 'small', manager: stubManager() });
  fresh.userClubId = club.id;
  fresh.clubs[club.id].city = 'Testburg';
  fresh.clubs[rival.id].city = 'Testburg';
  const me = fresh.clubs[club.id];
  const before = fanMoodOf(me);
  fanMoodAfterMatch(fresh, { ...fixture(fresh, rival.id, club.id), homeSets: 3, awaySets: 0, played: true });
  const derbyLoss = before - fanMoodOf(me);
  assert.ok(derbyLoss > normalLoss * 2, `derby ${derbyLoss} vs ${normalLoss}`);
  assert.ok(fresh.messages.some((m) => m.from === "Testburg Supporters' Trust" || m.subject.includes('derby')), 'the supporters write');
  assert.ok((me.fanLog ?? []).some((e) => e.post !== undefined), 'and post');

  // A favourite sold: to a rival, worse.
  const store = fresh.players;
  const best = [...me.players].sort((a, b) => store.currentAbility[b] - store.currentAbility[a])[0];
  const m0 = fanMoodOf(me);
  fanMoodSale(fresh, me, best, other.id);
  const plainSale = m0 - fanMoodOf(me);
  const m1 = fanMoodOf(me);
  fanMoodSale(fresh, me, best, rival.id);
  assert.ok(m1 - fanMoodOf(me) > plainSale && plainSale > 0);

  // Dear tickets grate, week after week; left alone at the normal price it settles back.
  me.fanMood = 55;
  setTicketPrice(me, 1.4);
  for (let w = 0; w < 6; w++) fanMoodWeek(fresh);
  assert.ok(fanMoodOf(me) < 50, `dear: ${fanMoodOf(me)}`);
  setTicketPrice(me, 1);
  me.fanMood = 90;
  for (let w = 0; w < 120; w++) fanMoodWeek(fresh);
  assert.ok(Math.abs(fanMoodOf(me) - 55) < 3 && fanMoodWord(fanMoodOf(me)) === 'Content');
});

test('a derby: real cities, regions and the old rivalries; the head-to-head kept', () => {
  const { world, club, other } = setup(303);
  // The real data's city, tidied: "BUDAPEST" and "Hussein Dey , Algiers".
  const fresh0 = generateWorld({ seed: 303, startYear: 2026, scale: 'small', manager: stubManager() });
  fresh0.clubs[club.id].city = 'BUDAPEST';
  assert.equal(clubCity(fresh0, fresh0.clubs[club.id]), 'Budapest');
  fresh0.clubs[other.id].city = 'Hussein Dey , Algiers';
  assert.equal(clubCity(fresh0, fresh0.clubs[other.id]), 'Hussein Dey');
  // The old rivalries, by name.
  const a = world.clubs.find((c) => c.nation === club.nation && c.id !== club.id && c.id !== other.id && c.players.length > 0)!;
  const fresh = generateWorld({ seed: 303, startYear: 2026, scale: 'small', manager: stubManager() });
  fresh.clubs[a.id].name = 'Olympiakos SFP';
  fresh.clubs[other.id].name = 'Panathinaikos AO';
  assert.equal(rivalryInfo(fresh, a.id, other.id)?.title, 'the derby of the eternal enemies');
  // A region: two Silesian cities.
  const fresh2 = generateWorld({ seed: 303, startYear: 2026, scale: 'small', manager: stubManager() });
  fresh2.clubs[a.id].city = 'Katowice';
  fresh2.clubs[other.id].city = 'Zawiercie';
  assert.equal(rivalryInfo(fresh2, a.id, other.id)?.title, 'the Silesian derby');
  assert.equal(rivalryInfo(fresh2, other.id, a.id)?.kind, 'derby', 'both ways');

  // Meetings kept: the manager's club's, both ways round.
  world.userClubId = club.id;
  noteMeeting(world, { ...fixture(world, club.id, other.id), homeSets: 3, awaySets: 1, played: true });
  world.day += 30;
  noteMeeting(world, { ...fixture(world, other.id, club.id), homeSets: 3, awaySets: 2, played: true });
  const h = headToHead(world, club.id, other.id);
  assert.equal(h.played, 2);
  assert.equal(h.wins, 1);
  assert.equal(h.setsFor, 5);
  assert.equal(h.setsAgainst, 4);
  assert.equal(h.meetings[0].won, false, 'the latest first');
  assert.equal(headToHead(world, other.id, club.id).wins, 1);
});

test('a renovation: the board pays, seats close while the work goes on, the arena comes back as good as new', () => {
  const { world, club } = setup(304);
  club.arenaCondition = 40;
  const option = renovationOption(club)!;
  assert.ok(option !== null && option.cost > 0);
  club.finances.balance = option.cost * 3;
  club.boardConfidence = 70;
  assert.match(requestRenovation(world, club), /is with the board/);
  for (let d = 0; d < 10 && club.arenaProject?.stage === 'asked'; d++) { world.day++; arenaDay(world); }
  assert.equal(club.arenaProject?.stage, 'building');
  assert.ok(seatsOpen(club) < club.arenaCapacity, 'seats closed during the works');
  assert.ok(world.messages.some((m) => m.subject === 'Renovation approved'));
  for (let d = 0; d < 400 && club.arenaProject !== undefined; d++) { world.day++; arenaDay(world); }
  assert.equal(seatsOpen(club), club.arenaCapacity);
  assert.ok(arenaConditionOf(club) >= 90);
  assert.equal(renovationOption(club), null, 'nothing more to do');
});

test('a season played: every home crowd counted, within the seats, the takings in the books', () => {
  const world = generateWorld({ seed: 305, startYear: 2026, scale: 'small', manager: stubManager() });
  const ctx = newSeasonContext();
  startSeason(world, ctx);
  const club = world.clubs.find((c) => c.tier === 1 && c.players.length >= 12)!;
  appointManager(world, club.id);
  for (let d = 0; d < 300 && (club.gates?.length ?? 0) < 4; d++) advanceDay(world, ctx);
  const gates = club.gates ?? [];
  assert.ok(gates.length >= 3, `home crowds kept: ${gates.length}`);
  for (const g of gates) assert.ok(g.crowd > 0 && g.crowd <= g.seats && g.gate > 0);
  assert.ok(seasonAverage(world, club) > 0);
  const others = world.clubs.filter((c) => c.leagueId === club.leagueId && c.id !== club.id);
  assert.ok(others.some((c) => seasonAverage(world, c) > 0), 'every club counts its crowds');
  // Meetings of the manager's club are kept.
  assert.ok(Object.keys(world.meetings ?? {}).length > 0);
});
