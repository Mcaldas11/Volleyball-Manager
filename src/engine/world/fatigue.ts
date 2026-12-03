/**
 * Travel, and a crowded calendar.
 *
 * A side playing away travels the day before: a short trip is nothing, but a
 * long one across a big country costs some condition, and a flight abroad
 * more; at a neutral venue both sides travel.
 * And every match played adds to a player's load, which ebbs away a little
 * each day: a player who has played three in a week recovers more slowly
 * than one fresh from a rest, so a crowded run of fixtures wears a side down
 * unless it rotates.
 *
 * The trip itself is scaled by distance: across town nothing, a hop at home
 * a little, a European trip more and another continent most; one straight
 * after a match costs half as much again.
 */

import type { Fixture, World } from './world.ts';
import { NATIONS } from './nations.ts';
import { clubCity } from './rivals.ts';

/**
 * Condition a trip costs: across town; a short hop at home; across a big
 * country; abroad on the same continent (a European trip); to another
 * continent.
 */
export const TRAVEL_COST = { local: 0, short: 1, long: 2, abroad: 4, far: 7 } as const;
/** And the load a trip leaves in the legs, on top of the match: recovery is slower after a long one. */
export const TRAVEL_LOAD = { local: 0, short: 0, long: 0.15, abroad: 0.35, far: 0.6 } as const;
/** A trip within this many days of the last match is a short turnaround: it costs half as much again. */
export const TURNAROUND_DAYS = 2;

/** Countries big enough that an away match is a long trip. */
const BIG_COUNTRIES = new Set(['BRA', 'RUS', 'USA', 'CHN', 'CAN', 'ARG', 'AUS', 'IND', 'KAZ', 'MEX', 'IRI', 'TUR']);

export type Trip = keyof typeof TRAVEL_COST;

/** The trip a club makes to a fixture, null when it plays at home. */
export function tripTo(world: World, f: Fixture, clubId: number): Trip | null {
  if (f.home === clubId && f.neutralVenue !== true) return null;
  const club = world.clubs[clubId];
  const other = world.clubs[f.home === clubId ? f.away : f.home];
  if (club === undefined || other === undefined) return null;
  // At a neutral venue, a final abroad when the clubs are from different countries.
  if (club.nation !== other.nation) {
    const a = NATIONS[club.nation]?.confederation;
    const b = NATIONS[other.nation]?.confederation;
    return a !== undefined && a === b ? 'abroad' : 'far';
  }
  // Across town (a neutral venue is somewhere else, so never across town).
  const city = clubCity(world, club);
  if (f.neutralVenue !== true && city !== null && city === clubCity(world, other)) return 'local';
  return BIG_COUNTRIES.has(NATIONS[club.nation]?.code ?? '') ? 'long' : 'short';
}

/** The club's last competitive match before a day, within `days`: how many days back, or null. */
export function daysSinceMatch(world: World, clubId: number, day: number, days = TURNAROUND_DAYS): number | null {
  for (let back = 1; back <= days; back++) {
    const ids = world.fixturesByDay.get(day - back);
    if (ids === undefined) continue;
    for (const id of ids) {
      const x = world.fixtures[id];
      if ((x.home === clubId || x.away === clubId) && world.competitions[x.competitionId]?.kind !== 'friendly') return back;
    }
  }
  return null;
}

/** A trip in full: where, the condition it costs, the load it leaves, and whether it comes straight after a match. */
export interface TripCost { trip: Trip; cost: number; load: number; turnaround: boolean }

export function tripCost(world: World, f: Fixture, clubId: number): TripCost | null {
  const trip = tripTo(world, f, clubId);
  if (trip === null) return null;
  const turnaround = TRAVEL_COST[trip] > 0 && daysSinceMatch(world, clubId, f.day) !== null;
  const k = turnaround ? 1.5 : 1;
  return { trip, cost: Math.round(TRAVEL_COST[trip] * k), load: TRAVEL_LOAD[trip] * k, turnaround };
}

/**
 * The eve of a match day: every side playing away tomorrow travels today.
 * Called once the day has turned, for the fixtures of the new day, so the
 * side that travelled kicks off with it in its legs. A long trip slows the
 * recovery after it too, and one straight after a match hurts more.
 */
export function travelEve(world: World): void {
  const todays = world.fixturesByDay.get(world.day);
  if (todays === undefined) return;
  const store = world.players;
  for (const id of todays) {
    const f = world.fixtures[id];
    const comp = world.competitions[f.competitionId];
    if (f.played || comp === undefined || comp.kind === 'international') continue;
    for (const clubId of [f.home, f.away]) {
      const t = tripCost(world, f, clubId);
      if (t === null || t.cost === 0) continue;
      const club = world.clubs[clubId];
      if (club === undefined) continue;
      const load = t.load > 0 ? (world.matchLoad ??= new Map()) : undefined;
      for (const p of club.players) {
        store.condition[p] = Math.max(20, store.condition[p] - t.cost);
        if (load !== undefined) load.set(p, (load.get(p) ?? 0) + t.load);
      }
    }
  }
}

/** Load added by a match played in full; it ebbs away by this share every day. */
const LOAD_PER_MATCH = 1;
const LOAD_DECAY = 0.86;
/** Load past which recovery slows: about three matches in a week. */
export const LOAD_FREE = 1.6;

/** Every player who took part in a match adds it to his load. */
export function noteMatchLoad(world: World, players: Iterable<number>): void {
  const load = (world.matchLoad ??= new Map());
  const last = (world.lastMatchDay ??= new Map());
  for (const p of players) {
    load.set(p, (load.get(p) ?? 0) + LOAD_PER_MATCH);
    last.set(p, world.day);
  }
}

/** A player's load: about how many matches he has in his legs, recent ones counting most. */
export function loadOf(world: World, p: number): number {
  return world.matchLoad?.get(p) ?? 0;
}

/** How fast a player recovers for his load: 1 when fresh, less the more he has played lately. */
export function recoveryFactor(world: World, p: number): number {
  const over = loadOf(world, p) - LOAD_FREE;
  return over <= 0 ? 1 : 1 / (1 + 0.35 * over);
}

/** Every day the load ebbs; what is left of it after a long rest goes. */
export function ebbLoads(world: World): void {
  const load = world.matchLoad;
  if (load === undefined) return;
  for (const [p, v] of load) {
    const next = v * LOAD_DECAY;
    if (next < 0.05) load.delete(p);
    else load.set(p, next);
  }
}

/** The club's competitive matches in the coming days, today's included. */
export function fixturesAhead(world: World, clubId: number, days: number): Fixture[] {
  return world.fixtures.filter((f) => !f.played && f.day >= world.day && f.day < world.day + days &&
    (f.home === clubId || f.away === clubId) && world.competitions[f.competitionId]?.kind !== 'friendly');
}
