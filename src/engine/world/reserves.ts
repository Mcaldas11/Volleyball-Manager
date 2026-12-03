/**
 * The reserves: a place for a club's fringe players, at a club without an
 * under-21 side (one with a side sends its young players there instead, see
 * under21.ts).
 *
 * A player moved to the reserves stays on the club's books and in its squad,
 * but is left out of the first team's matches (unless the first team is too
 * short to take the court without him). Once a week of the club season the
 * reserves play: an abstract match against another club's second string,
 * filled out with youngsters, no league table, just a result and a rating
 * for each player. It keeps them match fit (see congestion.ts) and gives the
 * manager something to judge them on: the ratings show on the profile, and
 * the assistant reports anyone who stood out.
 */

import type { Club } from '../model/club.ts';
import { Rng } from '../core/rng.ts';
import { PlayerFlag } from '../model/players.ts';
import { POSITION_SHORT, type Position } from '../model/positions.ts';
import { StaffRole } from '../model/staff.ts';
import { inCongestedSpell, rotateForLoad } from './congestion.ts';
import { noteMatchLoad } from './fatigue.ts';
import { postMessage } from './inbox.ts';
import { weekStartOf } from './training.ts';
import { under21SideOf } from './under21.ts';
import { currentPhase, inboxPrefsOf, SeasonPhase, type World } from './world.ts';

/** One reserve match, for one player. */
export interface ReserveApp { day: number; rating: number; won: boolean; opp: string }

/** One reserve match, for the club. */
export interface ReserveResult { day: number; opp: string; setsFor: number; setsAgainst: number; players: number[] }

export interface ReserveState {
  /** Each club's reserves. */
  squads: Record<number, number[]>;
  /** Each player's reserve matches, the latest last. */
  apps: Record<number, ReserveApp[]>;
  /** Each club's reserve results, the latest last. */
  results: Record<number, ReserveResult[]>;
}

/** Most players in the reserves; fewest left in the first team. */
export const MAX_RESERVES = 10;
export const MIN_FIRST_TEAM = 12;
/** A reserve rating this good, and the assistant mentions it. */
export const STANDOUT_RATING = 7.5;
/** Reserve matches kept per player and per club. */
const KEEP = 30;

function stateOf(world: World): ReserveState {
  return (world.reserves ??= { squads: {}, apps: {}, results: {} });
}

/** Whether a club can run reserves: not an under-21 side, and without one of its own. */
export function canRunReserves(world: World, club: Club): boolean {
  return club.under21Of === undefined && under21SideOf(world, club) === undefined;
}

/** A club's reserves: those still on its books. */
export function reservesOf(world: World, clubId: number): number[] {
  const list = world.reserves?.squads[clubId];
  if (list === undefined) return [];
  const kept = list.filter((p) => world.players.clubId[p] === clubId && world.players.isActive(p));
  if (kept.length !== list.length) world.reserves!.squads[clubId] = kept;
  return kept;
}

/** Whether a player is in his club's reserves. */
export function isReserve(world: World, p: number): boolean {
  const clubId = world.players.clubId[p];
  return clubId >= 0 && (world.reserves?.squads[clubId]?.includes(p) ?? false) && world.players.isActive(p);
}

/** A player's reserve matches this season, the latest last. */
export function reserveAppsOf(world: World, p: number, season = world.season): ReserveApp[] {
  return (world.reserves?.apps[p] ?? []).filter((a) => Math.floor(a.day / 365) === season);
}

/** Why a player cannot go to the reserves, or null. */
export function reserveBlock(world: World, club: Club, p: number): string | null {
  const name = world.players.fullName(p);
  if (!canRunReserves(world, club)) return 'The club has an under-21 side: send young players there instead.';
  if (!club.players.includes(p)) return `${name} is not in your squad.`;
  if (world.players.hasFlag(p, PlayerFlag.Youth)) return `${name} is in the academy.`;
  if (isReserve(world, p)) return `${name} is already in the reserves.`;
  const reserves = reservesOf(world, club.id);
  if (reserves.length >= MAX_RESERVES) return `The reserves are full (${MAX_RESERVES}).`;
  const first = club.players.filter((x) => !world.players.hasFlag(x, PlayerFlag.Youth) && !reserves.includes(x)).length;
  if (first - 1 < MIN_FIRST_TEAM) return `The first team needs at least ${MIN_FIRST_TEAM} players.`;
  return null;
}

/** Move a player to the reserves. Returns what happened, in a line. */
export function moveToReserves(world: World, club: Club, p: number): { ok: boolean; text: string } {
  const block = reserveBlock(world, club, p);
  if (block !== null) return { ok: false, text: block };
  const s = stateOf(world);
  (s.squads[club.id] ??= []).push(p);
  club.preferredLineup = club.preferredLineup.map((x) => (x === p ? -1 : x));
  if (club.preferredLibero === p) club.preferredLibero = -1;
  if (club.preferredDefensiveLibero === p) club.preferredDefensiveLibero = -1;
  if (club.preferredBench !== undefined) club.preferredBench = club.preferredBench.filter((x) => x !== p);
  return { ok: true, text: `${world.players.fullName(p)} drops to the reserves: he plays for them each week, and stays match fit.` };
}

/** Bring a player back from the reserves to the first team. */
export function recallFromReserves(world: World, club: Club, p: number): { ok: boolean; text: string } {
  const list = world.reserves?.squads[club.id];
  const name = world.players.fullName(p);
  if (list === undefined || !list.includes(p)) return { ok: false, text: `${name} is not in the reserves.` };
  world.reserves!.squads[club.id] = list.filter((x) => x !== p);
  return { ok: true, text: `${name} is back with the first team.` };
}

/**
 * A club as its first team takes the court: without its reserves (unless it
 * is too short without them), its coach resting tired starters in a
 * congested spell (see congestion.ts).
 */
export function firstTeamSquad(world: World, club: Club): Club {
  const reserves = world.reserves === undefined ? [] : reservesOf(world, club.id);
  let side = club;
  if (reserves.length > 0) {
    const players = club.players.filter((p) => !reserves.includes(p));
    // Seven fit to play, or the reserves are called up for the day.
    if (players.filter((p) => world.players.isAvailable(p)).length >= 7) side = { ...club, players };
  }
  return inCongestedSpell(world, club.id) ? rotateForLoad(world, side) : side;
}

// ---- The reserve matches -----------------------------------------------------------------

/** The reserves' match day in a week: the first of Wednesday, Thursday, Friday and Tuesday the first team does not play. */
export function reserveDayOf(world: World, clubId: number, monday: number): number | null {
  for (const k of [2, 3, 4, 1]) {
    const day = monday + k;
    const busy = (world.fixturesByDay.get(day) ?? []).some((id) => {
      const f = world.fixtures[id];
      return f.home === clubId || f.away === clubId;
    });
    if (!busy) return day;
  }
  return null;
}

/** Players' average ability. */
function avgAbility(world: World, players: readonly number[]): number {
  return players.length === 0 ? 0 : players.reduce((s, p) => s + world.players.currentAbility[p], 0) / players.length;
}

/** The reserves' match: a result, and a rating for every player who took part. */
export function playReserveMatch(world: World, club: Club): ReserveResult | null {
  const store = world.players;
  const players = reservesOf(world, club.id).filter((p) => store.isAvailable(p));
  if (players.length === 0) return null;
  const rng = new Rng((world.seed ^ Math.imul(club.id + 0x51ed, 0x2c1b3c6d) ^ Math.imul(world.day + 7, 0x297a2d39)) >>> 0);
  // The other side: another club of the league's second string.
  const league = world.clubs.filter((c) => c.leagueId === club.leagueId && c.id !== club.id && c.players.length > 0);
  const opp = league.length > 0 ? league[rng.int(0, league.length - 1)] : undefined;
  const oppName = opp !== undefined ? `${opp.shortName} reserves` : 'A reserve side';
  // A second string: the league's players a good way short of its first teams.
  const level = league.length > 0
    ? league.reduce((s, c) => s + avgAbility(world, c.players), 0) / league.length * 0.88
    : avgAbility(world, players) * 0.95;
  const ours = avgAbility(world, players);
  // (Ability runs to 2000: a side 120 better wins about three in four.)
  const winP = 1 / (1 + Math.exp(-(ours - level) / 110));
  const won = rng.chance(winP);
  const lost = rng.weightedIndex([0.4, 0.35, 0.25]);
  const result: ReserveResult = {
    day: world.day, opp: oppName, setsFor: won ? 3 : lost, setsAgainst: won ? lost : 3, players,
  };
  const s = stateOf(world);
  for (const p of players) {
    const base = 6.4 + (store.currentAbility[p] - level) / 250 + (won ? 0.2 : -0.2);
    const rating = Math.round(Math.max(4.5, Math.min(9.5, rng.gaussian(base, 0.55))) * 10) / 10;
    const apps = (s.apps[p] ??= []);
    apps.push({ day: world.day, rating, won, opp: oppName });
    if (apps.length > KEEP) apps.splice(0, apps.length - KEEP);
    // A game in the legs, and a little lift for having played.
    store.morale[p] = Math.min(100, store.morale[p] + 1);
  }
  noteMatchLoad(world, players);
  for (const p of players) store.condition[p] = Math.max(40, store.condition[p] - 10);
  const results = (s.results[club.id] ??= []);
  results.push(result);
  if (results.length > KEEP) results.splice(0, results.length - KEEP);
  return result;
}

/** Every day of the club season: any club's reserves whose match day it is play. */
export function reservesDay(world: World): void {
  const squads = world.reserves?.squads;
  if (squads === undefined) return;
  const phase = currentPhase(world);
  if (phase !== SeasonPhase.RegularSeason && phase !== SeasonPhase.Playoffs) return;
  const monday = weekStartOf(world, world.day);
  for (const key of Object.keys(squads)) {
    const club = world.clubs[Number(key)];
    if (club === undefined || reserveDayOf(world, club.id, monday) !== world.day) continue;
    const result = playReserveMatch(world, club);
    if (result !== null && club.id === world.userClubId) reserveReport(world, club, result);
  }
}

/** The assistant on a reserve match in which somebody stood out. */
function reserveReport(world: World, club: Club, r: ReserveResult): void {
  if (inboxPrefsOf(world).assistant === 'off') return;
  const store = world.players;
  const rated = r.players.map((p) => ({ p, rating: world.reserves!.apps[p]?.at(-1)?.rating ?? 0 }))
    .sort((a, b) => b.rating - a.rating);
  const standouts = rated.filter((x) => x.rating >= STANDOUT_RATING);
  if (standouts.length === 0) return;
  const best = standouts[0];
  const from = world.staff.find((s) => s.clubId === club.id && s.role === StaffRole.AssistantCoach);
  const won = r.setsFor > r.setsAgainst;
  postMessage(world, {
    category: 'staff', from: from !== undefined ? `${from.firstName} ${from.lastName}` : 'Assistant Coach',
    subject: `Reserves: ${store.fullName(best.p)} stood out`,
    body: `The reserves ${won ? 'beat' : 'lost to'} ${r.opp} ${r.setsFor}-${r.setsAgainst}. ` +
      `${store.shortName(best.p)} was the best on the court, a ${best.rating.toFixed(1)}` +
      (standouts.length > 1 ? `, and ${standouts.slice(1, 3).map((x) => store.shortName(x.p)).join(' and ')} played well too.` : '.') +
      ' Worth a look for the first team.',
    playerIdx: best.p,
    tables: [{
      label: 'Reserve ratings', columns: ['Player', 'Pos', 'Rating'],
      rows: rated.map((x) => ({
        p: x.p, tone: x.rating >= STANDOUT_RATING ? 'good' as const : undefined,
        cells: [store.fullName(x.p), POSITION_SHORT[store.position[x.p] as Position] ?? '', x.rating.toFixed(1)],
      })),
    }],
  });
}
