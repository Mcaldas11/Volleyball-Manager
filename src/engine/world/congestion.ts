/**
 * A crowded calendar, and what the staff and the other coaches do about it.
 *
 * A week with three matches in it is a congested one: the fitness coach
 * warns about it on its Monday, with the trips and the turnarounds, and who
 * to rest; the assistant flags anyone whose load has him close to breaking
 * down; and the calendar marks the week. The other clubs' coaches rotate
 * through such a spell, resting tired starters for a fresh player in the
 * same position who is nearly as good.
 *
 * And the other way round: a player who has not played for a few weeks of
 * the season loses his match fitness, a little at a time, his condition
 * held a few points short of full until he plays again (the reserves keep
 * the fringe players sharp, see reserves.ts). Only the manager's own club
 * counts it: the other coaches find their fringe players games somewhere.
 */

import type { Club } from '../model/club.ts';
import { PlayerFlag } from '../model/players.ts';
import { POSITION_SHORT, type Position } from '../model/positions.ts';
import { StaffRole } from '../model/staff.ts';
import { calendarOf } from './calendar.ts';
import { LOAD_FREE, loadOf, tripCost, type Trip } from './fatigue.ts';
import { postMessage } from './inbox.ts';
import { weekStartOf } from './training.ts';
import { under21Eligible, under21SideOf } from './under21.ts';
import { currentPhase, DAYS_PER_SEASON, inboxPrefsOf, SeasonPhase, type Fixture, type ReportTable, type World } from './world.ts';

/** Matches in a week (Monday to Sunday) that make it congested. */
export const CONGESTED_WEEK = 3;

/** The club's competitive matches from `from` to `to` (not included), in order. */
export function clubMatchesBetween(world: World, clubId: number, from: number, to: number): Fixture[] {
  const out: Fixture[] = [];
  for (let d = from; d < to; d++) {
    for (const id of world.fixturesByDay.get(d) ?? []) {
      const f = world.fixtures[id];
      if ((f.home === clubId || f.away === clubId) && world.competitions[f.competitionId]?.kind !== 'friendly') out.push(f);
    }
  }
  return out;
}

/** The club's matches in the week a day falls in: its Monday, and the matches. */
export function weekLoad(world: World, clubId: number, day: number): { monday: number; matches: Fixture[] } {
  const monday = weekStartOf(world, day);
  return { monday, matches: clubMatchesBetween(world, clubId, monday, monday + 7) };
}

/** Whether the week a day falls in is a congested one for the club. */
export function isCongestedWeek(world: World, clubId: number, day: number): boolean {
  return weekLoad(world, clubId, day).matches.length >= CONGESTED_WEEK;
}

// ---- Injury risk -------------------------------------------------------------------------

export type LoadRisk = 'high' | 'raised';

/** How close a player's load has him to an injury: high, raised, or not at all. */
export function injuryRisk(world: World, p: number): LoadRisk | null {
  const store = world.players;
  if (store.injuryDaysLeft[p] > 0) return null;
  const load = loadOf(world, p);
  const cond = store.condition[p];
  if (load >= 2.6 || (load >= 2 && cond < 75)) return 'high';
  if (load >= 2 || (load >= LOAD_FREE && cond < 70)) return 'raised';
  return null;
}

/** How much a player's load adds to his weekly injury risk: nothing when fresh, more the more he has played. */
export function loadInjuryFactor(world: World, p: number): number {
  const over = loadOf(world, p) - LOAD_FREE;
  return over <= 0 ? 1 : 1 + 0.3 * over;
}

// ---- Match fitness -----------------------------------------------------------------------

/** Days without a match before a player starts to lose his match fitness; then a point every few days, down to a floor. */
const IDLE_DAYS = 14;
const DAYS_PER_POINT = 3;
export const MAX_RUST = 8;

/** Whether match fitness counts for a player: the manager's own, in the club season, not an academy player. */
function rustApplies(world: World, p: number): boolean {
  const store = world.players;
  const clubId = store.clubId[p];
  if (clubId < 0 || clubId !== world.userClubId || store.hasFlag(p, PlayerFlag.Youth)) return false;
  const phase = currentPhase(world);
  if (phase !== SeasonPhase.RegularSeason && phase !== SeasonPhase.Playoffs) return false;
  // At a club with an under-21 side, those too old for it have nowhere else to play: their coach sees to it.
  const club = world.clubs[clubId];
  if (club !== undefined && club.under21Of === undefined && under21SideOf(world, club) !== undefined && !under21Eligible(world, p)) return false;
  return true;
}

/** How many days a player has gone without a match this season. */
export function daysIdle(world: World, p: number): number {
  const seasonStart = world.season * DAYS_PER_SEASON + calendarOf(world).regularFrom;
  const last = world.lastMatchDay?.get(p) ?? world.day;
  return Math.max(0, world.day - Math.max(last, seasonStart));
}

/** A player's match fitness, out of 100: full when he has played lately, a few points short after weeks without a game. */
export function matchFitness(world: World, p: number): number {
  if (!rustApplies(world, p)) return 100;
  const idle = daysIdle(world, p) - IDLE_DAYS;
  return idle <= 0 ? 100 : 100 - Math.min(MAX_RUST, Math.floor(idle / DAYS_PER_POINT) + 1);
}

/** Every day: a player short of match fitness cannot get his condition back above it. */
function holdMatchFitness(world: World): void {
  const club = world.clubs[world.userClubId];
  if (club === undefined) return;
  // A save from before: everyone played lately, as far as anyone knows.
  if (world.lastMatchDay === undefined) {
    world.lastMatchDay = new Map(club.players.map((p) => [p, world.day]));
    return;
  }
  const store = world.players;
  const last = world.lastMatchDay;
  for (const p of club.players) {
    // A new arrival: his clock starts the day he comes.
    if (!last.has(p)) last.set(p, world.day);
    if (store.injuryDaysLeft[p] > 0) continue;
    const cap = matchFitness(world, p);
    if (store.condition[p] > cap) store.condition[p] = cap;
  }
}

// ---- The other coaches rotate ------------------------------------------------------------

/** Competitive matches each club has around a day (four days back, three ahead): worked out once a day, again if fixtures are added. */
const around = new WeakMap<World, { day: number; n: number; counts: Map<number, number> }>();

function matchesAround(world: World, clubId: number): number {
  let hit = around.get(world);
  if (hit === undefined || hit.day !== world.day || hit.n !== world.fixtures.length) {
    const counts = new Map<number, number>();
    for (let d = world.day - 4; d <= world.day + 3; d++) {
      for (const id of world.fixturesByDay.get(d) ?? []) {
        const f = world.fixtures[id];
        if (world.competitions[f.competitionId]?.kind === 'friendly') continue;
        counts.set(f.home, (counts.get(f.home) ?? 0) + 1);
        counts.set(f.away, (counts.get(f.away) ?? 0) + 1);
      }
    }
    around.set(world, hit = { day: world.day, n: world.fixtures.length, counts });
  }
  return hit.counts.get(clubId) ?? 0;
}

/** Whether a club is in a congested spell today: three matches or more in the eight days around it. */
export function inCongestedSpell(world: World, clubId: number): boolean {
  return matchesAround(world, clubId) >= CONGESTED_WEEK;
}

/** Most starters a coach rests for one match. */
const MAX_ROTATED = 2;

/**
 * Another club's side for a match in a congested spell: its coach rests up
 * to two tired starters for a fresh player in the same position who is
 * nearly as good. The club itself is left as it is; outside such a spell,
 * or for the manager's club, the same club comes back.
 */
export function rotateForLoad(world: World, club: Club): Club {
  if (club.id === world.userClubId || !inCongestedSpell(world, club.id)) return club;
  const store = world.players;
  const tired = (p: number): boolean => store.condition[p] < 82 || loadOf(world, p) >= 2.2;
  const lineup = [...club.preferredLineup];
  const taken = new Set([...lineup, club.preferredLibero, club.preferredDefensiveLibero].filter((p) => p >= 0));
  let rested = 0;
  for (let slot = 0; slot < lineup.length && rested < MAX_ROTATED; slot++) {
    const p = lineup[slot];
    if (p === undefined || p < 0 || !store.isAvailable(p) || !tired(p)) continue;
    const alt = club.players
      .filter((q) => !taken.has(q) && store.position[q] === store.position[p] && store.isAvailable(q) && !tired(q))
      .sort((a, b) => store.currentAbility[b] - store.currentAbility[a])[0];
    if (alt === undefined || store.currentAbility[alt] < store.currentAbility[p] * 0.85) continue;
    lineup[slot] = alt;
    taken.add(alt);
    rested++;
  }
  return rested === 0 ? club : { ...club, preferredLineup: lineup };
}

// ---- The staff's warnings ----------------------------------------------------------------

function staffName(world: World, clubId: number, roles: readonly StaffRole[], fallback: string): string {
  for (const role of roles) {
    const s = world.staff.find((x) => x.clubId === clubId && x.role === role);
    if (s !== undefined) return `${s.firstName} ${s.lastName}`;
  }
  return fallback;
}

export const TRIP_LABELS: Readonly<Record<Trip, string>> = {
  local: 'Across town', short: 'Short trip', long: 'Long trip', abroad: 'European trip', far: 'Long-haul flight',
};

const pos = (world: World, p: number): string => POSITION_SHORT[world.players.position[p] as Position] ?? '';
const WEEKDAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The warnings are only for the club season, at a club the manager runs. */
function warningClub(world: World): Club | undefined {
  const club = world.userClubId >= 0 ? world.clubs[world.userClubId] : undefined;
  const phase = currentPhase(world);
  if (club === undefined || phase === SeasonPhase.OffSeason || phase === SeasonPhase.NationalTeam) return undefined;
  return club;
}

/** The eve of a congested week: the fitness coach on what is coming, and who to rest. */
export function fitnessCoachWarning(world: World): void {
  const club = warningClub(world);
  if (club === undefined) return;
  // Sent as the day closes, for the week that starts tomorrow.
  const { monday, matches } = weekLoad(world, club.id, world.day + 1);
  if (monday !== world.day + 1 || matches.length < CONGESTED_WEEK) return;
  const warned = (world.loadWarnings ??= { weeks: [], flagged: {} });
  if (warned.weeks.includes(monday)) return;
  warned.weeks.push(monday);
  if (warned.weeks.length > 20) warned.weeks.splice(0, warned.weeks.length - 20);
  const store = world.players;
  const rows: ReportTable['rows'] = matches.map((f) => {
    const opp = world.clubs[f.home === club.id ? f.away : f.home];
    const t = tripCost(world, f, club.id);
    return {
      clubId: opp?.id,
      cells: [
        WEEKDAY[f.day - monday] ?? '', opp?.name ?? '?', world.competitions[f.competitionId]?.name ?? '',
        t === null ? 'Home' : `${TRIP_LABELS[t.trip]}${t.cost > 0 ? `, -${t.cost}` : ''}${t.turnaround ? ', quick turnaround' : ''}`,
      ],
    };
  });
  const trips = matches.map((f) => tripCost(world, f, club.id));
  const long = trips.filter((t) => t !== null && (t.trip === 'abroad' || t.trip === 'far')).length;
  const quick = trips.filter((t) => t?.turnaround === true).length;
  const senior = club.players.filter((p) => !store.hasFlag(p, PlayerFlag.Youth) && store.injuryDaysLeft[p] === 0);
  const heaviest = [...senior].sort((a, b) => loadOf(world, b) - loadOf(world, a) || store.condition[a] - store.condition[b]).slice(0, 5)
    .filter((p) => loadOf(world, p) > 0.5 || store.condition[p] < 85);
  const n = matches.length === 3 ? 'Three' : matches.length === 4 ? 'Four' : String(matches.length);
  const body = [
    `${n} matches this week.`,
    long > 0 ? `${long === 1 ? 'One of them is' : `${long} of them are`} a long trip abroad, which takes more out of the legs and slows the recovery after.` : '',
    quick > 0 ? `${quick === 1 ? 'One trip comes' : `${quick} trips come`} straight after a match, with no time to recover in between.` : '',
    heaviest.length >= 2
      ? `I would rotate: ${store.shortName(heaviest[0])} and ${store.shortName(heaviest[1])} are carrying the most load, rest them for one of the three and keep them for the one that matters most.`
      : 'I would rotate a little, so nobody plays all of them.',
  ].filter((l) => l !== '').join(' ');
  const tables: ReportTable[] = [{ label: 'This week', columns: ['Day', 'Opponent', 'Competition', 'Travel'], rows }];
  if (heaviest.length > 0) {
    tables.push({
      label: 'Carrying the most load', columns: ['Player', 'Pos', 'Cond', 'Recent load'],
      rows: heaviest.map((p) => ({
        p, tone: injuryRisk(world, p) === 'high' ? 'bad' as const : undefined,
        cells: [store.fullName(p), pos(world, p), `${store.condition[p]}%`, loadOf(world, p).toFixed(1)],
      })),
    });
  }
  postMessage(world, {
    category: 'staff', from: staffName(world, club.id, [StaffRole.StrengthCoach, StaffRole.Physiotherapist], 'Fitness Coach'),
    subject: `A congested week: ${matches.length} matches in seven days`,
    body, tables,
  });
}

/** Any day: the assistant flags a player whose load has him at a high risk of an injury, once in a spell. */
export function loadRiskFlags(world: World): void {
  const club = warningClub(world);
  if (club === undefined || inboxPrefsOf(world).assistant === 'off') return;
  const store = world.players;
  const warned = (world.loadWarnings ??= { weeks: [], flagged: {} });
  const fresh = club.players.filter((p) => !store.hasFlag(p, PlayerFlag.Youth) && injuryRisk(world, p) === 'high' &&
    world.day - (warned.flagged[p] ?? -Infinity) > 10);
  // Forget those who have rested since.
  for (const k of Object.keys(warned.flagged)) if (world.day - warned.flagged[Number(k)] > 30) delete warned.flagged[Number(k)];
  if (fresh.length === 0) return;
  for (const p of fresh) warned.flagged[p] = world.day;
  const next = clubMatchesBetween(world, club.id, world.day + 1, world.day + 6)[0];
  const opp = next !== undefined ? world.clubs[next.home === club.id ? next.away : next.home] : undefined;
  const names = fresh.slice(0, 3).map((p) => store.shortName(p));
  const who = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  postMessage(world, {
    category: 'staff', from: staffName(world, club.id, [StaffRole.AssistantCoach], 'Assistant Coach'),
    subject: fresh.length === 1 ? `Injury risk: ${store.fullName(fresh[0])}` : `Injury risk: ${fresh.length} players`,
    body: `${who} ${fresh.length === 1 ? 'has' : 'have'} played a lot of matches in a short time, and the legs are telling. ` +
      `The risk of an injury is high right now.${opp !== undefined ? ` I would rest ${fresh.length === 1 ? 'him' : 'them'} against ${opp.name}.` : ' A few days off would do it.'}`,
    playerIdx: fresh.length === 1 ? fresh[0] : undefined,
    tables: [{
      label: 'At risk', columns: ['Player', 'Pos', 'Cond', 'Recent load'],
      rows: fresh.map((p) => ({ p, tone: 'bad' as const, cells: [store.fullName(p), pos(world, p), `${store.condition[p]}%`, loadOf(world, p).toFixed(1)] })),
    }],
  });
}

/** The schedule's day: match fitness held, and the staff's word on a crowded week. */
export function scheduleLoadDay(world: World): void {
  holdMatchFitness(world);
  fitnessCoachWarning(world);
  loadRiskFlags(world);
}
