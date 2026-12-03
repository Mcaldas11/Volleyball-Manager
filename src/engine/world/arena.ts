/**
 * The arena on a match night: who comes, and what they pay.
 *
 * A home crowd is the club's following (supporters.ts) answering the night:
 * how big a competition it is, how the side is doing, who has come to town,
 * whether it is a derby, how far into the season or the cup it is, how the
 * supporters feel about the club just now (fanMood.ts), what the ticket costs
 * (commercial.ts) and what state the old place is in. Never more than the
 * seats open: building work closes some of them.
 *
 * The same crowd fills the stand on the 3D court, gives the home side its
 * lift, and pays the gate. The manager's club keeps every home crowd, and
 * every club its season's: the Arena page's history.
 */

import type { Club } from '../model/club.ts';
import { crowdAt, ticketPriceOf } from './commercial.ts';
import { fanMoodOf } from './fanMood.ts';
import { hash01 } from './offerStance.ts';
import { fixtureRivalry } from './rivals.ts';
import { fanFactor } from './supporters.ts';
import type { Fixture, World } from './world.ts';

/** One home crowd. */
export interface GateRecord {
  day: number;
  season: number;
  opp: number;
  competitionId: number;
  crowd: number;
  /** The seats open that night. */
  seats: number;
  gate: number;
  derby?: boolean;
}

/** How many home crowds the manager's club keeps: about three seasons. */
const GATES_KEPT = 80;

/** The arena's state, 0-100: a big club's is kept up better. Found the first time anyone asks. */
export function arenaConditionOf(club: Club): number {
  if (club.arenaCondition === undefined) {
    club.arenaCondition = Math.round(Math.max(20, Math.min(95, 45 + (club.reputation / 10000) * 40 + (hash01(club.id, 5) - 0.5) * 24)));
  }
  return club.arenaCondition;
}

export function conditionWord(v: number): string {
  return v >= 85 ? 'Excellent' : v >= 70 ? 'Good' : v >= 55 ? 'Fair' : v >= 40 ? 'Tired' : v >= 25 ? 'Run down' : 'Crumbling';
}

/** The seats open: all of them, but for those closed by building work. */
export function seatsOpen(club: Club): number {
  const p = club.arenaProject;
  return p?.stage === 'building' ? Math.max(100, club.arenaCapacity - (p.closed ?? 0)) : club.arenaCapacity;
}

/** What brings the crowd in on a night, each a multiplier on the arena's seats; their product is the crowd at the normal price. */
export interface CrowdFactors {
  /** How big the competition is. */
  draw: number;
  /** The following against the arena. */
  following: number;
  /** How the side is doing this season. */
  form: number;
  /** Who has come to town. */
  opponent: number;
  rivalry: number;
  /** How far into the season or the cup: a final fills the place. */
  stage: number;
  mood: number;
  condition: number;
  /** The night itself: the weather, the day of the week. */
  night: number;
}

/** A club's share of wins in its league this season — a half until it has played a few. */
function winShare(world: World, club: Club): number {
  const row = world.competitions[club.leagueId]?.table.find((r) => r.clubId === club.id);
  if (row === undefined || row.played < 3) return 0.5;
  return row.won / row.played;
}

export function crowdFactors(world: World, f: Fixture): CrowdFactors | null {
  const home = world.clubs[f.home];
  const away = world.clubs[f.away];
  const comp = world.competitions[f.competitionId];
  if (home === undefined || away === undefined || comp === undefined || comp.kind === 'international') return null;
  const rivalry = fixtureRivalry(world, f);
  const neutral = f.neutralVenue;
  return {
    draw: 0.42 + 0.5 * Math.min(1, comp.reputation / 8000),
    following: fanFactor(home),
    form: neutral ? 1 : 0.9 + 0.2 * winShare(world, home),
    opponent: 0.95 + 0.1 * Math.min(1.5, away.reputation / Math.max(500, home.reputation)),
    rivalry: rivalry === 'derby' ? 1.35 : rivalry === 'classic' ? 1.25 : 1,
    stage: 0.9 + 0.25 * Math.max(0, Math.min(1, Number.isFinite(f.importance) ? f.importance : 0.5)),
    mood: neutral ? 1 : 0.85 + 0.3 * (fanMoodOf(home) / 100),
    condition: 0.9 + 0.12 * (arenaConditionOf(home) / 100),
    // Drawn from the match itself, so the stand the manager walks out to is the crowd that pays.
    night: 0.68 + 0.3 * hash01(f.id, 77),
  };
}

/** The night's crowd and takings at the home club's price — the same every time it is asked. */
export function matchAttendance(world: World, f: Fixture, price?: number): { crowd: number; seats: number; gate: number } | null {
  const home = world.clubs[f.home];
  const k = crowdFactors(world, f);
  if (home === undefined || k === null) return null;
  const p = price ?? ticketPriceOf(home);
  const seats = seatsOpen(home);
  const normal = seats * k.draw * k.following * k.form * k.opponent * k.rivalry * k.stage * k.mood * k.condition * k.night;
  const crowd = Math.max(0, Math.min(seats, crowdAt(normal, p)));
  const perHead = home.finances.ticketIncomePerMatch / Math.max(1, home.arenaCapacity);
  return { crowd, seats, gate: Math.round(crowd * perHead * p) };
}

/** How full the stand is, 0-1, for the 3D court. Null when it isn't a club's match. */
export function crowdFill(world: World, f: Fixture): number | null {
  const a = matchAttendance(world, f);
  return a === null ? null : Math.max(0.15, a.crowd / Math.max(1, a.seats));
}

/**
 * The home side's lift from its crowd, a multiplier on the engine's home
 * edge: a full, happy arena is worth a little more; a half-empty one with
 * the stands grumbling, a little less.
 */
export function crowdEdge(world: World, f: Fixture): number {
  if (f.neutralVenue) return 1;
  const home = world.clubs[f.home];
  const a = matchAttendance(world, f);
  if (home === undefined || a === null) return 1;
  const fill = a.crowd / Math.max(1, a.seats);
  return Math.max(0.994, Math.min(1.012, 1 + 0.004 * (fill - 0.6) + 0.006 * ((fanMoodOf(home) - 55) / 45)));
}

/** A home crowd counted: the season's totals, and — for the manager's club — the night itself. */
export function recordGate(world: World, f: Fixture, crowd: number, seats: number, gate: number): void {
  const home = world.clubs[f.home];
  if (home === undefined) return;
  const s = home.gateSeason?.season === world.season ? home.gateSeason : { season: world.season, matches: 0, crowd: 0, best: 0 };
  s.matches++;
  s.crowd += crowd;
  s.best = Math.max(s.best, crowd);
  home.gateSeason = s;
  if (home.id !== world.userClubId) return;
  const list = (home.gates ??= []);
  list.push({
    day: f.day, season: world.season, opp: f.away, competitionId: f.competitionId, crowd, seats, gate,
    ...(fixtureRivalry(world, f) !== null ? { derby: true } : {}),
  });
  if (list.length > GATES_KEPT) list.splice(0, list.length - GATES_KEPT);
}

/** A club's average home crowd this season — 0 before its first home match. */
export function seasonAverage(world: World, club: Club): number {
  const s = club.gateSeason;
  return s !== undefined && s.season === world.season && s.matches > 0 ? Math.round(s.crowd / s.matches) : 0;
}

// ---- Renovation -------------------------------------------------------------------------------

/** A renovation: what it costs, how long, the seats it closes, and the state it leaves. */
export function renovationOption(club: Club): { cost: number; days: number; closed: number; to: number } | null {
  const now = arenaConditionOf(club);
  if (now >= 88) return null;
  const work = (96 - now) / 100;
  const cost = Math.round((club.arenaCapacity * (120 + (club.reputation / 10000) * 260) * work * 2.2) / 10_000) * 10_000 + 40_000;
  return { cost, days: 60 + Math.round(work * 200), closed: Math.round((club.arenaCapacity * 0.3) / 100) * 100, to: 96 };
}

/** The arena wears a little every week it is used. */
export function arenaWear(club: Club): void {
  const now = arenaConditionOf(club);
  club.arenaCondition = Math.max(10, Math.round((now - 0.12) * 100) / 100);
}

/** What the match engine is told of the night: the home crowd's lift, and whether it is a derby. Nothing for a friendly. */
export function matchAtmosphere(world: World, f: Fixture): { crowdEdge?: number; derby?: boolean } {
  const kind = world.competitions[f.competitionId]?.kind;
  if (kind === undefined || kind === 'friendly' || kind === 'international') return {};
  const out: { crowdEdge?: number; derby?: boolean } = {};
  const edge = crowdEdge(world, f);
  if (edge !== 1) out.crowdEdge = edge;
  if (fixtureRivalry(world, f) !== null) out.derby = true;
  return out;
}
