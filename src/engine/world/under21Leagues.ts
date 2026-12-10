/**
 * The under-21 leagues of a real-data world (worldGen.ts): beside a nation's
 * real top flight, its clubs' under-21 sides play the U21 first division, and
 * the under-21 sides of the clubs below play a second division.
 *
 * Each spring, once the regular seasons are over, a bracket in each division,
 * the same kind the senior top flight plays (playoffs.ts):
 * - The first division's championship playoff decides its champion.
 * - The second division's promotion playoff decides who goes up: its first
 *   two, the sides that reach its final.
 * There is no relegation playoff. The first division's last two go down, and
 * are kept out of its title playoff however small the division is, so nobody
 * wins the title and goes down. The moves are made as the season closes
 * (rollover.ts), before the new fixtures are drawn: two up, two down, the
 * divisions the size they were.
 *
 * Before this there was one playoff only, the first division's second from
 * bottom against the second's runners-up. A save that had drawn it when it was
 * loaded plays that season out under those rules, and takes these up the next.
 */

import { compareTableRows } from '../model/club.ts';
import { advancePlayoffGroup, finalStandingsOrder } from '../season/playoffs.ts';
import { calendarOf } from './calendar.ts';
import { ordinal, postMessage } from './inbox.ts';
import { postNews } from './news.ts';
import { under21SideOf } from './under21.ts';
import { dayOfSeason, type Competition, type PlayoffGroup, type World } from './world.ts';

/** The tiers the under-21 divisions sit at: off the bottom of every pyramid, which leaves them out of it. */
export const UNDER21_TIER = 99;
export const UNDER21_DIV2_TIER = 100;
/** How many sides go up, and how many go down, each season. */
export const UNDER21_MOVES = 2;

/** A nation's under-21 divisions: the first, and the second if it has one. */
export interface Under21Divisions {
  nation: number;
  first: Competition;
  second?: Competition;
}

/** Every nation's under-21 divisions. */
export function under21Divisions(world: World): Under21Divisions[] {
  const out = new Map<number, Under21Divisions>();
  for (const comp of world.competitions) {
    if (comp.kind !== 'league' || comp.under21 !== true || comp.tier !== UNDER21_TIER) continue;
    out.set(comp.nation, { nation: comp.nation, first: comp });
  }
  for (const comp of world.competitions) {
    if (comp.kind !== 'league' || comp.under21 !== true || comp.tier !== UNDER21_DIV2_TIER) continue;
    const d = out.get(comp.nation);
    if (d !== undefined) d.second = comp;
  }
  return [...out.values()];
}

/** Which under-21 division a league is: 1, 2 — or 0 if it isn't one. */
export function under21Division(comp: Competition): 0 | 1 | 2 {
  if (comp.under21 !== true) return 0;
  return comp.tier === UNDER21_DIV2_TIER ? 2 : 1;
}

/** A division's table, best first. */
function standings(comp: Competition): number[] {
  return [...comp.table].sort(compareTableRows).map((r) => r.clubId);
}

/** The old rules' playoff between a nation's divisions, in a save that had drawn it. */
export function oldPromotionPlayoff(d: Under21Divisions): PlayoffGroup | undefined {
  return d.first.playoffGroups.find((g) => g.id === 'promotion');
}

/** The playoff brackets a league's page shows: its own — and, in an older save's season, for a second division the playoff its runners-up play in. */
export function playoffGroupsShown(world: World, comp: Competition): PlayoffGroup[] {
  if (under21Division(comp) !== 2) return comp.playoffGroups;
  const d = under21Divisions(world).find((x) => x.second === comp);
  const po = d !== undefined ? oldPromotionPlayoff(d) : undefined;
  return po !== undefined ? [...comp.playoffGroups, po] : comp.playoffGroups;
}

/**
 * A division's playoff: eight sides, or four or two in a smaller one — a full bracket, nobody with a
 * bye. In a first division with a second below it, never a side in the places that go down.
 */
function setFormat(comp: Competition, hasSecond: boolean): void {
  const n = comp.participants.length - (hasSecond && under21Division(comp) === 1 ? UNDER21_MOVES : 0);
  comp.playoffTeams = n >= 8 ? 8 : n >= 4 ? 4 : n >= 2 ? 2 : 0;
  comp.hasPlayoffs = comp.playoffTeams > 0;
}

/** Every under-21 division given its playoff: in a new world, and as each season closes. */
export function setUnder21Playoffs(world: World): void {
  for (const d of under21Divisions(world)) {
    setFormat(d.first, d.second !== undefined);
    if (d.second !== undefined) setFormat(d.second, true);
  }
}

/** A save loaded: one from before these playoffs takes them up this season, if this season's are still to be drawn. */
export function reviveUnder21Playoffs(world: World): void {
  if (dayOfSeason(world) > calendarOf(world).playoffStart) return;
  const drawn = world.competitions.some((c) => c.under21 === true && c.playoffGroups.length > 0);
  if (!drawn) setUnder21Playoffs(world);
}

/** How a division's table is shaded, its own playoff places apart: those who go straight down — and, in a season under the old rules, its places up and down. */
export function under21Zones(world: World, comp: Competition): { up: number; playoffUp: number; playoffDown: number; down: number } {
  const div = under21Division(comp);
  const d = div === 0 ? undefined : under21Divisions(world).find((x) => x.first === comp || x.second === comp);
  if (d?.second === undefined) return { up: 0, playoffUp: 0, playoffDown: 0, down: 0 };
  if (oldPromotionPlayoff(d) !== undefined) {
    return div === 1 ? { up: 0, playoffUp: 0, playoffDown: 1, down: 1 } : { up: 1, playoffUp: 1, playoffDown: 0, down: 0 };
  }
  return { up: 0, playoffUp: 0, playoffDown: 0, down: div === 1 ? movesBetween(d.first, d.second) : 0 };
}

/** How many sides a league sends down: a senior one its relegation places, an under-21 first division its last two. */
export function dropPlacesOf(world: World, comp: Competition): number {
  return comp.under21 === true ? under21Zones(world, comp).down : comp.relegationSlots;
}

/** As many up as down: two, unless a division is too small to spare them. */
function movesBetween(first: Competition, second: Competition): number {
  return Math.max(0, Math.min(UNDER21_MOVES, first.participants.length - 2, second.participants.length - 2));
}

/** The manager's own under-21 side among some: the side he coaches, or his club's. */
function mineAmong(world: World, clubs: readonly number[]): number {
  if (world.userClubId < 0) return -1;
  const club = world.clubs[world.userClubId];
  if (club === undefined) return -1;
  if (club.under21Of !== undefined && clubs.includes(club.id)) return club.id;
  const side = under21SideOf(world, club);
  return side !== undefined && clubs.includes(side.id) ? side.id : -1;
}

function clubName(world: World, id: number): string {
  return world.clubs[id]?.name ?? '?';
}

/**
 * The day's business: the morning after the brackets are drawn (progressPlayoffs), word to the manager
 * whose side is in one — and a playoff drawn under the old rules, played out.
 */
export function under21LeaguesDay(world: World): void {
  const drawnYesterday = dayOfSeason(world) === calendarOf(world).playoffStart + 1;
  for (const d of under21Divisions(world)) {
    const old = oldPromotionPlayoff(d);
    if (old !== undefined) {
      if (!old.resolved) advancePlayoffGroup(world, d.first, old);
      continue;
    }
    if (!drawnYesterday) continue;
    playoffNotice(world, d.first);
    if (d.second !== undefined) playoffNotice(world, d.second);
  }
}

/** The manager's side is in its division's playoff: whom it plays, and what for. */
function playoffNotice(world: World, comp: Competition): void {
  const po = comp.playoffGroups.find((g) => g.id === 'championship');
  if (po === undefined) return;
  const mine = mineAmong(world, po.seeds);
  if (mine < 0) return;
  const seed = po.seeds.indexOf(mine);
  const tie = po.rounds[0]?.find((t) => t.homeSeed === seed || t.awaySeed === seed);
  if (tie === undefined) return;
  const other = po.seeds[tie.homeSeed === seed ? tie.awaySeed : tie.homeSeed];
  if (other === undefined) return;
  const promotion = under21Division(comp) === 2;
  const name = promotion ? 'promotion playoff' : 'championship playoff';
  postMessage(world, {
    subject: `${clubName(world, mine)}: into the ${name}`,
    body: `${clubName(world, mine)} finished ${ordinal(seed + 1)} in ${comp.name} and play ${clubName(world, other)} first in the ${name}. ` +
      'Every tie is a best of three until the final, a single match at a neutral venue. ' +
      (promotion ? 'The two sides that reach the final go up.' : 'The winners of the final are champions.'),
    from: comp.name,
    category: 'matchday',
    clubId: mine,
  });
}

/**
 * The season closing: the second division's first two up, as its promotion playoff left them, and the
 * first division's last two down. Played-out seasons only. Returns the moves made.
 */
export function under21PromotionRelegation(world: World): Array<{ clubId: number; up: boolean }> {
  const moves: Array<{ clubId: number; up: boolean }> = [];
  for (const d of under21Divisions(world)) {
    const second = d.second;
    if (second === undefined || !d.first.table.some((r) => r.played > 0) || !second.table.some((r) => r.played > 0)) continue;
    const { up, down } = oldPromotionPlayoff(d) !== undefined ? oldMoves(d, second) : newMoves(d, second);
    if (up.length === 0 || up.length !== down.length) continue;
    for (const id of down) move(world, id, d.first, second);
    for (const id of up) move(world, id, second, d.first);
    for (const id of up) moves.push({ clubId: id, up: true });
    for (const id of down) moves.push({ clubId: id, up: false });
    announce(world, d, up, down);
  }
  // The playoffs for the season ahead — the first under these rules, for a save from before them.
  setUnder21Playoffs(world);
  return moves;
}

function newMoves(d: Under21Divisions, second: Competition): { up: number[]; down: number[] } {
  const top = standings(d.first).filter((c) => d.first.participants.includes(c));
  const below = finalStandingsOrder(second).filter((c) => second.participants.includes(c));
  const n = movesBetween(d.first, second);
  return { up: below.slice(0, n), down: n > 0 ? top.slice(-n).reverse() : [] };
}

/** The old rules: the champions up and the last down, and the playoff's winners and losers where they belong. */
function oldMoves(d: Under21Divisions, second: Competition): { up: number[]; down: number[] } {
  const top = standings(d.first).filter((c) => d.first.participants.includes(c));
  const below = standings(second).filter((c) => second.participants.includes(c));
  if (top.length < 2 || below.length < 1) return { up: [], down: [] };
  const up = [below[0]];
  const down = [top[top.length - 1]];
  const po = oldPromotionPlayoff(d);
  if (po !== undefined && po.resolved && po.finalOrder.length === 2) {
    const [winner, loser] = po.finalOrder;
    if (second.participants.includes(winner) && d.first.participants.includes(loser)) {
      up.push(winner);
      down.push(loser);
    }
  }
  return { up, down };
}

function move(world: World, clubId: number, from: Competition, to: Competition): void {
  const club = world.clubs[clubId];
  if (club === undefined) return;
  from.participants = from.participants.filter((c) => c !== clubId);
  if (!to.participants.includes(clubId)) to.participants.push(clubId);
  club.leagueId = to.id;
  club.tier = to.tier;
}

function announce(world: World, d: Under21Divisions, up: number[], down: number[]): void {
  const names = (ids: number[]): string => ids.map((id) => clubName(world, id)).join(' and ');
  postNews(world, {
    kind: 'result',
    headline: `${names(up)} up to ${d.first.name}`,
    body: `${names(up)} go up from ${d.second!.name}. ${names(down)} go down to it.`,
    nation: d.nation,
    clubId: up[0],
  });
  const mine = mineAmong(world, [...up, ...down]);
  if (mine < 0) return;
  const promoted = up.includes(mine);
  const to = promoted ? d.first : d.second!;
  postMessage(world, {
    subject: promoted ? `${clubName(world, mine)} promoted to ${to.name}` : `${clubName(world, mine)} relegated to ${to.name}`,
    body: `${clubName(world, mine)} will play in ${to.name} next season.`,
    from: d.first.name,
    category: 'board',
    clubId: mine,
  });
}
