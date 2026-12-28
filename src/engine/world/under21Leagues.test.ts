import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RealDb, RealPlayer } from '../../data/real/realDb.ts';
import { compareTableRows } from '../model/club.ts';
import { advanceDay, isSeasonOver, newSeasonContext, startSeason } from '../season/seasonEngine.ts';
import { endSeason } from '../season/rollover.ts';
import { NATION_BY_CODE } from './nations.ts';
import { reviveWorld } from '../../ui/persistence.ts';
import { finalStandingsOrder, playoffBandSizes, SERIES_WINS } from '../season/playoffs.ts';
import { stageLabel } from '../season/cups.ts';
import { PLAYOFF_ROUND_BASE, schedulePlayoffFixture } from '../season/schedule.ts';
import { calendarOf } from './calendar.ts';
import { buildSeasonPreview } from './seasonPreview.ts';
import {
  dropPlacesOf, oldPromotionPlayoff, playoffGroupsShown, under21Divisions, under21PromotionRelegation, under21Zones,
  UNDER21_DIV2_TIER, UNDER21_TIER,
} from './under21Leagues.ts';
import { generateWorld } from './worldGen.ts';
import { DAYS_PER_SEASON, dayOfSeason, stubManager, type World } from './world.ts';

/** A made-up file in the real-data shape: six clubs in Portugal's top flight. */
function fakeDb(): RealDb {
  const p = (first: string, last: string, position: RealPlayer['position']): RealPlayer => ({
    first, last, position, nation: 'POR', birthYear: 1998, birthDay: 100, heightCm: 196,
    weightKg: null, spikeReachCm: null, blockReachCm: null, shirt: null,
  });
  const roster = (tag: string): RealPlayer[] => [
    p('Alfa', `Setter${tag}`, 'S'), p('Beta', `Outside${tag}`, 'OH'), p('Gama', `Outside${tag}B`, 'OH'),
    p('Delta', `Middle${tag}`, 'MB'), p('Eta', `Opp${tag}`, 'OP'), p('Teta', `Libero${tag}`, 'L'),
  ];
  const names = ['Primeiro', 'Segundo', 'Terceiro', 'Quarto', 'Quinto', 'Sexto'];
  return {
    version: 1, builtAt: '2026-11-26T00:00:00Z', gender: 'men', sources: [],
    leagues: [{
      nation: 'POR', tier: 1, name: 'Test Liga', season: '2026/27', source: 'test', url: '',
      clubs: names.map((n, i) => ({ name: `Clube ${n}`, shortName: n.slice(0, 3).toUpperCase(), city: null, arena: null, standing: i + 1, players: roster(n) })),
    }],
    internationals: [],
    internationalsSource: 'test',
  };
}

function world(seed: number): World {
  return generateWorld({ seed, startYear: 2026, scale: 'small', manager: stubManager(), real: fakeDb() });
}

test('beside a real top flight, the U21 second division: the under-21 sides of the best clubs below', () => {
  const w = world(31);
  const por = NATION_BY_CODE.get('POR')!;
  const d = under21Divisions(w).find((x) => x.nation === por)!;
  assert.equal(d.first.tier, UNDER21_TIER);
  assert.equal(d.first.participants.length, 6);
  assert.ok(d.second !== undefined, 'a second division');
  assert.equal(d.second.tier, UNDER21_DIV2_TIER);
  assert.equal(d.second.name, 'Portugal U21 Second Division');
  assert.ok(d.second.participants.length >= 4 && d.second.participants.length <= 12);
  for (const id of d.second.participants) {
    const side = w.clubs[id];
    assert.ok(side.under21Of !== undefined, 'an under-21 side');
    assert.equal(w.competitions[w.clubs[side.under21Of].leagueId].tier, 2, 'of a second-tier club');
    assert.ok(side.players.length > 0, 'with a squad');
  }
  // Shading: the first division's last two down; the second's playoff places are its own.
  assert.deepEqual(under21Zones(w, d.first), { up: 0, playoffUp: 0, playoffDown: 0, down: 2 });
  assert.deepEqual(under21Zones(w, d.second), { up: 0, playoffUp: 0, playoffDown: 0, down: 0 });
  // Both play off, and nobody plays off to stay up; the two who go down are kept out of it.
  for (const c of [d.first, d.second]) {
    assert.equal(c.hasPlayoffs, true);
    assert.equal(playoffBandSizes(c).relegation, 0);
  }
  assert.equal(d.first.playoffTeams, 4, 'four of six: the last two are not in it');
  // Out of the senior pyramid: nobody moves there because of them.
  assert.equal(d.second.promotionSlots + d.second.relegationSlots, 0);
});

const sorted = (xs: readonly number[]): number[] => [...xs].sort((a, b) => a - b);
const tableOrder = (c: { table: Parameters<typeof compareTableRows>[0][] }): number[] => [...c.table].sort(compareTableRows).map((r) => r.clubId);

test('a season of the U21 divisions: a title playoff, a promotion playoff, two up and two down', () => {
  const w = world(33);
  const ctx = newSeasonContext();
  startSeason(w, ctx);
  const ds = under21Divisions(w);
  const d = ds[0];
  const second = d.second!;
  while (!isSeasonOver(w)) advanceDay(w, ctx);

  for (const comp of [d.first, second]) {
    assert.equal(comp.playoffGroups.length, 1, 'one bracket each: no relegation or placement playoff');
    const po = comp.playoffGroups[0];
    const teams = playoffBandSizes(comp).championship;
    assert.equal(po.id, 'championship');
    assert.equal(po.label, comp === second ? 'Promotion Playoff' : 'Championship Playoff');
    assert.deepEqual(po.seeds, tableOrder(comp).slice(0, teams), 'seeded from the table');
    assert.ok(po.resolved, 'played out');
    // The senior format: series of three up to the final, a single neutral match, and a third-place match.
    for (const t of po.rounds.slice(0, -1).flat()) assert.equal(t.winsNeeded, SERIES_WINS);
    const final = w.fixtures[po.rounds.at(-1)![0].fixtureId];
    assert.equal(po.rounds.at(-1)![0].games, undefined);
    assert.ok(final.neutralVenue);
    assert.equal(stageLabel(w, final), comp === second ? 'Promotion playoff final' : 'Playoff final');
    if (teams >= 4) assert.ok(po.thirdPlace !== undefined && po.thirdPlace.winnerSeed !== -1);
    assert.equal(finalStandingsOrder(comp)[0], po.finalOrder[0], 'its winner is the champion');
  }
  // The under-21 sides never on the day their senior clubs play a league playoff match.
  for (const id of [...d.first.fixtureIds, ...second.fixtureIds]) {
    const f = w.fixtures[id];
    if (f.round < PLAYOFF_ROUND_BASE) continue;
    const seniors = [f.home, f.away].map((c) => w.clubs[c].under21Of!);
    for (const o of w.fixturesByDay.get(f.day) ?? []) {
      const x = w.fixtures[o];
      if (x.round < PLAYOFF_ROUND_BASE || w.competitions[x.competitionId].kind !== 'league') continue;
      assert.ok(!seniors.includes(x.home) && !seniors.includes(x.away), 'not on a senior playoff day');
    }
  }

  const champion = d.first.playoffGroups[0].finalOrder[0];
  const finalists = second.playoffGroups[0].finalOrder.slice(0, 2);
  const last = tableOrder(d.first).slice(-2);
  const before = { first: [...d.first.participants], second: [...second.participants] };
  endSeason(w, ctx);
  assert.equal(w.history.at(-1)!.champions.find((c) => c.competitionId === d.first.id)!.winner, champion);
  assert.deepEqual(sorted(d.first.participants.filter((c) => !before.first.includes(c))), sorted(finalists), 'the two finalists up');
  assert.deepEqual(sorted(second.participants.filter((c) => !before.second.includes(c))), sorted(last), 'the last two down');
  assert.ok(d.first.participants.includes(champion), 'the champions stay');
  assert.deepEqual([d.first.participants.length, second.participants.length], [before.first.length, before.second.length], 'the divisions keep their size');
  for (const id of finalists) {
    assert.equal(w.clubs[id].leagueId, d.first.id);
    assert.equal(w.clubs[id].tier, UNDER21_TIER);
  }
  for (const id of last) assert.equal(w.clubs[id].leagueId, second.id);
  assert.ok(w.news.some((n) => n.headline.includes(`up to ${d.first.name}`)), 'the papers have it');
  // And the new season is drawn with them where they now are, its brackets to come.
  assert.ok(finalists.every((id) => d.first.table.some((r) => r.clubId === id)));
  assert.ok(d.first.hasPlayoffs && second.hasPlayoffs && d.first.playoffGroups.length === 0);
  // Every nation's divisions the same.
  for (const x of ds) assert.equal(x.first.table.length, x.first.participants.length);
});

test('the manager of an under-21 side: the drop places in the board\'s target, and word of his playoff', () => {
  const w = world(34);
  const ctx = newSeasonContext();
  startSeason(w, ctx);
  const d = under21Divisions(w)[0];
  assert.equal(dropPlacesOf(w, d.first), 2);
  assert.equal(dropPlacesOf(w, d.second!), 0);
  const n = d.first.participants.length;
  for (const c of d.first.participants) assert.ok(w.clubs[c].boardExpectation <= n - 2, 'the board wants him up');
  const start = calendarOf(w).playoffStart;
  while (dayOfSeason(w) < start) advanceDay(w, ctx);
  const leader = tableOrder(d.second!)[0];
  w.userClubId = leader;
  for (let i = 0; i < 3; i++) advanceDay(w, ctx);
  const m = w.messages.find((x) => x.subject.endsWith('into the promotion playoff'));
  assert.ok(m !== undefined && m.body.includes('reach the final go up'), 'told of the playoff');
});

/** A world as a save from before these playoffs had it. */
function oldSave(seed: number): { w: World; ctx: ReturnType<typeof newSeasonContext> } {
  const w = world(seed);
  for (const c of w.competitions) if (c.under21 === true) { c.hasPlayoffs = false; c.playoffTeams = 8; }
  const ctx = newSeasonContext();
  startSeason(w, ctx);
  return { w, ctx };
}

test('a save from before, in mid-season: the new playoffs this season, as they are still to be drawn', () => {
  const { w, ctx } = oldSave(35);
  while (dayOfSeason(w) < 200) advanceDay(w, ctx);
  const back = reviveWorld(structuredClone(w));
  const d = under21Divisions(back)[0];
  assert.ok(d.first.hasPlayoffs && d.second!.hasPlayoffs);
  assert.equal(d.first.playoffTeams, 4);
  while (dayOfSeason(back) <= calendarOf(back).playoffStart) advanceDay(back, ctx);
  assert.equal(d.first.playoffGroups[0].label, 'Championship Playoff');
  assert.equal(d.second!.playoffGroups[0].label, 'Promotion Playoff');
});

test('a save whose old playoff was drawn: it is played out, and the new ones come the season after', () => {
  const { w, ctx } = oldSave(36);
  const start = calendarOf(w).playoffStart;
  while (dayOfSeason(w) <= start) advanceDay(w, ctx);
  // The old rules' bracket, as that version drew it: second from bottom against the runners-up.
  let d = under21Divisions(w)[0];
  const holder = tableOrder(d.first).at(-2)!;
  const challenger = tableOrder(d.second!)[1];
  const id = schedulePlayoffFixture(w, d.first, w.day + 2, 0, holder, challenger);
  d.first.playoffGroups.push({
    id: 'promotion', label: 'U21 Promotion Playoff', seeds: [holder, challenger], currentRound: 0, resolved: false, finalOrder: [],
    rounds: [[{ homeSeed: 0, awaySeed: 1, fixtureId: id, winnerSeed: -1, winsNeeded: 2, games: [id] }]],
  });
  const back = reviveWorld(structuredClone(w));
  d = under21Divisions(back)[0];
  const second = d.second!;
  assert.equal(d.first.hasPlayoffs, false, 'this season as it was');
  assert.deepEqual(under21Zones(back, d.first), { up: 0, playoffUp: 0, playoffDown: 1, down: 1 });
  assert.equal(playoffGroupsShown(back, second).length, 1);
  while (!isSeasonOver(back)) advanceDay(back, ctx);
  const po = oldPromotionPlayoff(d)!;
  assert.ok(po.resolved, 'played out');
  const [winner, loser] = po.finalOrder;
  const [best, worst] = [tableOrder(second)[0], tableOrder(d.first).at(-1)!];
  const sizes = [d.first.participants.length, second.participants.length];
  endSeason(back, ctx);
  assert.ok(d.first.participants.includes(best) && d.first.participants.includes(winner));
  assert.ok(second.participants.includes(worst) && second.participants.includes(loser));
  assert.deepEqual([d.first.participants.length, second.participants.length], sizes);
  assert.ok(d.first.hasPlayoffs && second.hasPlayoffs, 'the new playoffs from here on');
});

test('where everyone stands as the season closes decides it, the playoff first and not the table', () => {
  const w = world(32);
  const d = under21Divisions(w)[0];
  const second = d.second!;
  for (const comp of [d.first, second]) comp.table.forEach((r, i) => { r.played = 10; r.points = 100 - i * 5; });
  const top = tableOrder(d.first);
  const below = tableOrder(second);
  second.playoffGroups.push({
    id: 'championship', label: 'Promotion Playoff', seeds: below.slice(0, 4), rounds: [], currentRound: 1,
    resolved: true, finalOrder: [below[3], below[2], below[0], below[1]],
  });
  const moves = under21PromotionRelegation(w);
  assert.deepEqual(moves.filter((m) => m.up).map((m) => m.clubId), [below[3], below[2]]);
  assert.deepEqual(sorted(moves.filter((m) => !m.up).map((m) => m.clubId)), sorted(top.slice(-2)));
});

test('the season preview of an under-21 league: two to go down from the first division, none from the second', () => {
  const w = world(37);
  const ctx = newSeasonContext();
  startSeason(w, ctx);
  const d = under21Divisions(w)[0];
  w.userClubId = d.first.participants[0];
  while (dayOfSeason(w) < calendarOf(w).leagueStart) advanceDay(w, ctx);
  assert.equal(buildSeasonPreview(w)!.relegation.length, 2);
  w.userClubId = d.second!.participants[0];
  assert.deepEqual(buildSeasonPreview(w)?.relegation ?? [], []);
});

test('U21 league stats: a first-team player who played for the under-21 side counts for that side', async () => {
  const { competitionStats } = await import('./competitionStats.ts');
  const w = world(31);
  const por = NATION_BY_CODE.get('POR')!;
  const comp = under21Divisions(w).find((x) => x.nation === por)!.first;
  const side = w.clubs[comp.participants[0]];
  const senior = w.clubs[side.under21Of!];
  const p = senior.players[0];
  w.competitionRecords.set(p, [{
    season: w.season, competitionId: comp.id, clubId: side.id, apps: 3, ratingSum: 20, points: 12, aces: 1, blocks: 2, mvps: 0,
  } as never]);
  const s = competitionStats(w, comp.id);
  const line = s.players.find((x) => x.p === p);
  assert.ok(line !== undefined, 'listed');
  assert.equal(line.clubId, side.id, 'under the under-21 side, so "My club" keeps him');
  assert.equal(s.teams.find((t) => t.clubId === side.id)!.aces, 1, 'and in its totals');
});

test('season after season, every under-21 side can field a team and every U21 league plays a full season', () => {
  const w = world(41);
  const ctx = newSeasonContext();
  startSeason(w, ctx);
  for (let season = 0; season < 4; season++) {
    const from = season * DAYS_PER_SEASON;
    advanceDay(w, ctx);
    while (!isSeasonOver(w)) advanceDay(w, ctx);
    for (const comp of w.competitions.filter((c) => c.kind === 'league' && c.under21 === true)) {
      const n = comp.participants.length;
      const regular = w.fixtures.filter((f) => f.competitionId === comp.id && f.day >= from && f.round < PLAYOFF_ROUND_BASE);
      assert.ok(regular.length >= n * (n - 1) / 2, `${comp.name}, season ${season}: a full fixture list`);
      assert.ok(regular.every((f) => f.played), `${comp.name}, season ${season}: every match played`);
      if (season > 0) assert.equal(regular.filter((f) => f.forfeit !== undefined).length, 0, `${comp.name}, season ${season}: nobody short of six`);
      for (const row of comp.table) assert.ok(row.played >= n - 1, `${comp.name}, season ${season}: every side played its matches`);
    }
    endSeason(w, ctx);
    for (const side of w.clubs.filter((c) => c.under21Of !== undefined)) {
      assert.ok(side.players.length >= 12, `${side.name} starts season ${season + 1} with a squad`);
    }
  }
});
