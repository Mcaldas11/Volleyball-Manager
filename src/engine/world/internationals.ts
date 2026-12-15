/**
 * The national teams: their tournaments, their squads, and their coaches.
 *
 * The FIVB calendar (2025-2028 on): every summer, before the club season,
 * there is a major — the World Championship in the odd years, and in the
 * even years each confederation's own championship: EuroVolley, the South
 * American, NORCECA, Asian and African championships. The Olympic Games
 * come every fourth year, an even one, and the continental championships
 * that summer follow straight after them. Every spring, once the club
 * playoffs are done, eighteen nations play the Nations League.
 *
 * Places are earned the way the FIVB hands them out:
 * - The World Championship (32): the hosts, the holders, the top three of
 *   each continental championship the year before, and the rest by world
 *   ranking.
 * - The Olympic Games (12): the hosts, each continental championship's
 *   winners from two years before, the best three at the World
 *   Championship the year before not yet in, and three by world ranking.
 * - EuroVolley (24): the hosts, the top eight of the last edition, and the
 *   rest through qualifiers the summer before — pools of four, the top two
 *   and the best thirds through. The other confederations have fewer
 *   nations than places: all of them play.
 * - The Nations League (18): the same nations every year, bar one — the
 *   last-placed goes down, the best-ranked nation outside comes up. Places go by world ranking, with each
 * confederation guaranteed its share of the World Championship and the
 * Olympics; a major has a host, who qualifies and plays at home.
 *
 * A tournament is pools, then knockout rounds to a final and a bronze-medal
 * match. A week before the first match each nation names its fourteen: the
 * best of its fit players, on ability and on current form, with the caps to
 * show for it counting a little. A player with two nationalities can be
 * called by either until he plays for one — then he belongs to it. The
 * fourteen are away from their clubs until their team goes out. Every match
 * goes through the full rally engine: caps, tiredness, ratings into the
 * players' records under the tournament's name, and points for the world
 * ranking. The medallists' names are kept for good.
 *
 * The manager can coach a national team as well as (or instead of) a club:
 * nations whose coach has gone advertise the job, and the federation weighs
 * his name against its own. His nation's fourteen are his to name — if he
 * hasn't by the day squads are due, the day waits for him — and its matches
 * are his to play, live, from the match screen. A tournament that goes badly
 * for a nation that expected more can cost its coach the job.
 *
 * The manager hears about his club's players at every step — the call-up,
 * each match they play with their numbers, and how it ended when they come
 * home — and the world's news reports the tournaments.
 */

import { spellsOf } from './clubHistory.ts';
import { calendarOf, gamesYear, intlEventDays, plannedEventDays, type IntlKind } from './calendar.ts';
import { frameOf, frameVerdict, framedSquad } from './nationalExtras.ts';
import { nationalCampDay, nationalChemistryFor, nationalTogether, seedNationalChemistry } from './nationalChemistry.ts';
import { Rng } from '../core/rng.ts';
import { bankFor } from './names.ts';
import { MatchFormat, simulateMatch, type MatchResult, type MatchSetup, type TeamSetup } from '../match/engine.ts';
import { packReport, type MatchReport } from './matchReports.ts';
import { matchRating, playedInMatch, TYPICAL_RATING } from '../match/playerRating.ts';
import type { PlayerMatchStats } from '../match/stats.ts';
import { defaultTactics } from '../match/tactics.ts';
import { compareTableRows, newTableRow, type LeagueTableRow } from '../model/club.ts';
import { PlayerFlag } from '../model/players.ts';
import { Position } from '../model/positions.ts';
import { pickLineup } from '../season/seasonEngine.ts';
import { ensureManagerAttributes, type ManagerContract } from './career.ts';
import { backgroundReputation } from './coachBackground.ts';
import { postMessage } from './inbox.ts';
import { CONFEDERATIONS, NATIONS, type Confederation } from './nations.ts';
import { baseNation, isYouthSide, sideAge, sideSuffix, youthSide, type YouthAge } from './sides.ts';
import { ensureYouthTeams, planYouthTournaments, youthCapsOf, youthScore } from './youthNational.ts';
import { postNews } from './news.ts';
import { intlMatchVoices, nationalDepartureReactions } from './playerVoices.ts';
import { applyMatchInjuries, matchInjuryRng } from './progression.ts';
import { recordFixture } from './records.ts';
import {
  DAYS_PER_SEASON, euros, type Competition, type Fixture, type GameMessage, type NationalTeam, type World,
} from './world.ts';

export type TournamentKind = 'nationsLeague' | 'continental' | 'worlds' | 'olympics' | 'qualifier' | 'friendly' | 'golden' | 'silver' | 'games';

export interface IntlMatch {
  id: number;
  day: number;
  /** Nation indices; the host, when it plays, is always at home. */
  home: number;
  away: number;
  /** "Pool B", "Quarter-final", "Bronze medal match"… */
  stage: string;
  /** Knockout round (0 the first), or -1 in the pools. */
  round: number;
  /** Place in its knockout round: the winners of slots 2k and 2k+1 meet next. */
  slot: number;
  bronze: boolean;
  played: boolean;
  homeSets: number;
  awaySets: number;
  setScores: Array<[number, number]>;
  mvp: number;
}

export interface Tournament {
  id: number;
  kind: TournamentKind;
  confederation: Confederation | null;
  /** "EuroVolley 2026". */
  name: string;
  year: number;
  season: number;
  /** The competition its matches are filed under in players' records. */
  competitionId: number;
  /** In world-ranking order at the draw: the seeds. */
  teams: number[];
  /** The nation playing at home, or -1 (the Nations League travels). */
  host: number;
  pools: Array<{ name: string; teams: number[] }>;
  /** How many from each pool go through to the knockout rounds. */
  advance: number;
  matches: IntlMatch[];
  /** Absolute days: squads named, first match, and each knockout round. */
  callUpDay: number;
  startDay: number;
  knockoutDays: number[];
  /** Each nation's fourteen, once named. */
  squads: Array<[number, number[]]>;
  status: 'planned' | 'called' | 'pools' | 'knockout' | 'done';
  /** Nations knocked out so far — their players are home again. */
  out: number[];
  /** Final placings, best first, once it is over. */
  placings: number[];
  mvp: number;
  /** Every player's tournament: [apps, points, rating sum, MVP awards]. */
  stats: Map<number, [number, number, number, number]>;
  /** How each nation earned its place: "Hosts", "EuroVolley 2026 — 3rd"… Absent on tournaments from before qualification. */
  entry?: Array<[number, string]>;
  /** A qualifying tournament: how many places it hands out. */
  places?: number;
  /** A friendly tournament of four or eight (see preseasonCups.ts): a trophy for the cabinet, and nothing else. */
  cup?: { size: 4 | 8 };
  /** A youth tournament: its sides are the nations' U21s or U19s (see sides.ts and youthNational.ts). */
  youth?: YouthAge;
  /** Every match's box score, by match id, kept for its report while the tournament is (see matchReports.ts). */
  reports?: Record<number, MatchReport>;
}

/** A finished tournament, kept for good. */
export interface TournamentRecord {
  name: string;
  kind: TournamentKind;
  confederation: Confederation | null;
  year: number;
  /** Gold, silver, bronze — and fourth. */
  podium: number[];
  /** Everyone, best first — absent on records from before it was kept. */
  placings?: number[];
  mvp: number;
  /** The medallists' squads. */
  medallists: Array<[number, number[]]>;
  /** A youth tournament's record. */
  youth?: YouthAge;
}

/** A federation's offer of its head coach's job, waiting on the manager's answer in the inbox. */
export interface NationalOffer {
  id: number;
  nation: number;
  madeOn: number;
  /** The last day it can be accepted. */
  expiresOn: number;
  /** The answer to an application of his, rather than an approach. */
  applied: boolean;
  /** What it is offering as things stand; the most it will pay; how many rounds of talks there have been. Absent: not worked out yet. */
  terms?: ManagerContract;
  ceiling?: number;
  rounds?: number;
}

/** A national team without a head coach, and when it means to have one. */
export interface NationalVacancy {
  nation: number;
  since: number;
  fillsOn: number;
}

export interface Internationals {
  tournaments: Tournament[];
  history: TournamentRecord[];
  plannedSeason: number;
  nextTournamentId: number;
  nextMatchId: number;
  /** The nation each capped dual national has played for — his for good. */
  tiedTo: Map<number, number>;
  vacancies: NationalVacancy[];
  /** The manager's applications for national jobs, and when each is answered. */
  applications: Array<{ nation: number; answerOn: number; interest?: boolean }>;
  /** The day the manager last told each federation he would like its job. */
  interestAsked?: Record<number, number>;
  /** How many times each nation's job has changed hands: its coach's name goes with it. */
  coachTurns?: Record<number, number>;
  /** The fourteen the manager has named for his nation's next tournament. */
  chosen: { tournamentId: number; players: number[] } | null;
  /** Players below this store index have been looked at for a second nationality. */
  dualFrom: number;
  /** Federations' offers of their job, waiting on the manager. */
  offers: NationalOffer[];
  nextOfferId: number;
  /** Day a federation last approached him unprompted, -1 if never. */
  lastApproach: number;
  /** Tournaments the manager has been sent the squad message for. */
  squadAsked: number[];
  /** Hosts named ahead of time — a championship whose qualifiers need to know them — by field key. */
  hosts?: Record<string, number>;
  /** Places already won for a tournament to come, through its qualifiers, by field key. */
  qualified?: Record<string, Array<[number, string]>>;
  /** The Nations League's eighteen for the next edition, and who has just come up. */
  vnl?: number[];
  vnlPromoted?: number;
  /** The manager's provisional squad this season, and the players he is going to watch — see nationalExtras.ts. */
  frame?: { season: number; players: number[] };
  watching?: Array<{ p: number; since: number }>;
  /** The nations' U21 and U19 sides, by side id (see sides.ts) — kept apart from the senior teams and their ranking. */
  youthTeams?: NationalTeam[];
  /** Each player's matches for his country's youth sides. */
  youthCaps?: Record<number, { u21: number; u19: number }>;
  /** Players a senior coach has sent down to a youth side: its coach calls them, the seniors leave them be. */
  sentDown?: Record<number, number[]>;
  /** Prospects a club has put forward to a youth side's coach this season: a word in his ear. */
  recommended?: Array<{ p: number; side: number; season: number }>;
}

// ---- What the manager is told: the reports behind the messages ----------------------------

/** One of the manager's club players in one international match. */
export interface IntlPlayerLine {
  p: number;
  nation: number;
  /** Why he didn't play, if he didn't. */
  absent?: 'bench' | 'injured';
  rating: number;
  points: number;
  kills: number;
  attacks: number;
  aces: number;
  blocks: number;
  receptions: number;
  /** Perfect and positive passes. */
  goodReceptions: number;
  digs: number;
  assists: number;
  mvp: boolean;
}

export interface IntlMatchCard {
  stage: string;
  home: number;
  away: number;
  homeSets: number;
  awaySets: number;
  setScores: Array<[number, number]>;
  mvp: number;
  players: IntlPlayerLine[];
}

/** One player's whole tournament, as he comes home. */
export interface IntlTournamentLine {
  p: number;
  nation: number;
  apps: number;
  points: number;
  avg: number;
  mvps: number;
  /** His nation's final place, 0 for the gold. */
  place: number;
  finish: string;
  tournamentMvp: boolean;
}

/** The structured part of an international message, which the inbox draws. */
export interface IntlReport {
  kind: 'callup' | 'matchday' | 'homecoming' | 'squad';
  tournamentId: number;
  tournament: string;
  callUps?: Array<{ p: number; nation: number; caps: number }>;
  matches?: IntlMatchCard[];
  lines?: IntlTournamentLine[];
}

// ---- The calendar ------------------------------------------------------------------------

// When each tournament is played — the FIVB's calendar, the women's and the men's — is calendar.ts's.

export const SQUAD_SIZE = 14;
export const SQUAD_SHAPE: Readonly<Record<number, number>> = {
  [Position.Setter]: 2,
  [Position.Opposite]: 2,
  [Position.OutsideHitter]: 4,
  [Position.MiddleBlocker]: 4,
  [Position.Libero]: 2,
};

const CONTINENTAL: Readonly<Record<Confederation, { name: string; champions: string }>> = {
  CEV: { name: 'European Championship', champions: 'European champions' },
  CSV: { name: 'South American Championship', champions: 'South American champions' },
  NORCECA: { name: 'NORCECA Championship', champions: 'NORCECA champions' },
  AVC: { name: 'Asian Championship', champions: 'Asian champions' },
  CAVB: { name: 'African Championship', champions: 'African champions' },
};

/** The second tier, for the nations outside the Nations League: each confederation's that has one. */
const SECOND_TIER: Readonly<Partial<Record<Confederation, { name: string; size: number }>>> = {
  CEV: { name: 'European Golden League', size: 12 },
  AVC: { name: 'Asian Nations Cup', size: 10 },
  // The NORCECA's, open to South America too.
  NORCECA: { name: 'Pan American Cup', size: 10 },
};
const SILVER = { name: 'European Silver League', size: 12 };
/** The multi-sport Games, every four years. */
const GAMES: Readonly<Partial<Record<Confederation, { name: string; size: number }>>> = {
  CEV: { name: 'European Games', size: 12 },
  AVC: { name: 'Asian Games', size: 12 },
  NORCECA: { name: 'Pan American Games', size: 8 },
  CAVB: { name: 'African Games', size: 8 },
};

/** The name of a tournament kind's competition, a confederation's where it has one. */
export function tournamentName(kind: TournamentKind, conf: Confederation | null): string {
  switch (kind) {
    case 'worlds': return 'World Championship';
    case 'olympics': return 'Summer Games';
    case 'friendly': return 'International friendly';
    case 'nationsLeague': return 'Nations Cup';
    case 'qualifier': return `${CONTINENTAL[conf ?? 'CEV'].name} Qualifiers`;
    case 'golden': return SECOND_TIER[conf ?? 'CEV']?.name ?? 'Nations Cup';
    case 'silver': return SILVER.name;
    case 'games': return GAMES[conf ?? 'CEV']?.name ?? 'Games';
    case 'continental': return CONTINENTAL[conf ?? 'CEV'].name;
  }
}

/** Confederations that play in a confederation's events: the Pan American ones take in South America. */
function eventConfederations(kind: TournamentKind, conf: Confederation): Confederation[] {
  return conf === 'NORCECA' && (kind === 'golden' || kind === 'games') ? ['NORCECA', 'CSV'] : [conf];
}

/** The fields. */
const WORLDS_SIZE = 32;
const OLYMPIC_SIZE = 12;
const VNL_SIZE = 18;
/** Each confederation's championship field — EuroVolley 24, the rest as many as there are. */
const CONTINENTAL_SIZE: Readonly<Record<Confederation, number>> = { CEV: 24, AVC: 12, CSV: 12, NORCECA: 12, CAVB: 12 };
/** Straight into EuroVolley from the last one: its top eight. */
const CONTINENTAL_DIRECT = 8;
/** A qualifying tournament's pools. */
const QUALIFIER_POOL = 4;

/** How much one result moves the world ranking, by the stage it is played on. */
const RANKING_K: Readonly<Record<TournamentKind, number>> = {
  nationsLeague: 10, continental: 14, worlds: 18, olympics: 20, qualifier: 8, golden: 6, silver: 4, games: 8,
  // A friendly is for the practice: the ranking doesn't count it.
  friendly: 0,
};

/** National jobs: always a few open, and how long one waits for the manager. */
const MIN_VACANCIES = 3;
const MIN_YOUTH_VACANCIES = 2;
const VACANCY_DAYS = 90;
/** Places worse than its seed a nation can finish before its coach is in trouble. */
const DISAPPOINTMENT = 6;

export function internationals(world: World): Internationals {
  const I = world.internationals ??= {
    tournaments: [], history: [], plannedSeason: -1, nextTournamentId: 0, nextMatchId: 0,
    tiedTo: new Map(), vacancies: [], applications: [], chosen: null, dualFrom: 0,
    offers: [], nextOfferId: 0, lastApproach: -1, squadAsked: [],
  };
  // Saves from before national jobs and dual nationals.
  I.tiedTo ??= new Map();
  I.vacancies ??= [];
  I.applications ??= [];
  I.chosen ??= null;
  I.dualFrom ??= 0;
  I.offers ??= [];
  I.nextOfferId ??= 0;
  I.lastApproach ??= -1;
  I.squadAsked ??= [];
  return I;
}

/** The nation the manager coaches, or -1. */
export function userNation(world: World): number {
  return world.career.nationalTeam ?? -1;
}

/** What the winners become: "world champions", "Olympic champions"… */
export function championsTitle(t: Pick<Tournament, 'kind' | 'confederation'>): string {
  if (t.kind === 'worlds') return 'world champions';
  if (t.kind === 'olympics') return 'Olympic champions';
  if (t.kind === 'nationsLeague') return 'Nations Cup winners';
  if (t.kind === 'friendly') return 'winners';
  if (t.kind === 'golden' || t.kind === 'silver' || t.kind === 'games') return `${tournamentName(t.kind, t.confederation)} winners`;
  return CONTINENTAL[t.confederation ?? 'CEV'].champions;
}

function shortName(t: Tournament): string {
  return t.name.replace(/ \d{4}$/, '');
}

/** A side's name: "Italy", "Italy U21". */
export function nationName(n: number): string {
  const name = NATIONS[baseNation(n)]?.name ?? '?';
  const age = sideAge(n);
  return age === 0 ? name : `${name} U${age}`;
}

/** A side's team: a nation's senior team, or one of its youth sides. */
export function nationalTeamOf(world: World, nation: number): NationalTeam | undefined {
  if (isYouthSide(nation)) return world.internationals?.youthTeams?.find((x) => x.nation === nation);
  return world.nationalTeams.find((x) => x.nation === nation);
}

const teamOf = nationalTeamOf;

// ---- Who plays where ---------------------------------------------------------------------

/** The competition a kind of tournament is filed under, made the first time it is needed. */
function competitionFor(world: World, kind: TournamentKind, conf: Confederation | null, youth?: YouthAge): Competition {
  const key = `intl:${youth !== undefined ? `u${youth}:` : ''}${kind}${conf !== null ? `:${conf}` : ''}`;
  const found = world.competitions.find((c) => c.key === key);
  if (found !== undefined) return found;
  const senior = tournamentName(kind, conf);
  const name = youth !== undefined ? `U${youth} ${senior}` : senior;
  const comp: Competition = {
    id: world.competitions.length,
    name,
    kind: 'international',
    key,
    organizer: conf ?? 'FIVB',
    nation: -1,
    tier: 0,
    participants: [],
    table: [],
    fixtureIds: [],
    reputation: youth !== undefined ? (kind === 'worlds' ? 4500 : 3500)
      : kind === 'olympics' ? 10000 : kind === 'worlds' ? 9500 : kind === 'qualifier' ? 5000 : kind === 'friendly' ? 3000
        : kind === 'golden' ? 5500 : kind === 'silver' ? 4000 : kind === 'games' ? 6500 : 8000,
    promotionSlots: 0,
    relegationSlots: 0,
    hasPlayoffs: false,
    playoffTeams: 0,
    champion: -1,
    prizePool: 0,
    playoffGroups: [],
  };
  world.competitions.push(comp);
  return comp;
}

/** Nations with a squad's worth of senior players, strongest by world ranking first. */
function rankedNations(world: World): number[] {
  const store = world.players;
  const counts = new Map<number, number>();
  for (let i = 0; i < store.count; i++) {
    if (!store.isActive(i) || store.hasFlag(i, PlayerFlag.Youth)) continue;
    counts.set(store.nation[i], (counts.get(store.nation[i]) ?? 0) + 1);
  }
  return world.nationalTeams
    .filter((t) => (counts.get(t.nation) ?? 0) >= 12)
    .sort((a, b) => b.rankingPoints - a.rankingPoints)
    .map((t) => t.nation);
}

/** Every national team by world ranking, best first. */
export function worldRanking(world: World): number[] {
  return [...world.nationalTeams].sort((a, b) => b.rankingPoints - a.rankingPoints).map((t) => t.nation);
}

/** The ranking a side is in, best first: the world ranking for the seniors, the U21s' or U19s' own for a youth side. */
export function rankingFor(world: World, age: 0 | YouthAge): number[] {
  if (age === 0) return worldRanking(world);
  return (internationals(world).youthTeams ?? [])
    .filter((t) => sideAge(t.nation) === age)
    .sort((a, b) => b.rankingPoints - a.rankingPoints)
    .map((t) => t.nation);
}

/** A side's place in its ranking, 1 the best — 0 if it has none. */
export function sideRank(world: World, side: number): number {
  return rankingFor(world, sideAge(side)).indexOf(side) + 1;
}

/** The key a tournament's field is known by, before it is drawn: "continental:CEV:2028". */
export function fieldKey(kind: TournamentKind, conf: Confederation | null, year: number): string {
  return `${kind}:${conf ?? 'FIVB'}:${year}`;
}

/** The record of a finished edition, if it was played. */
function editionOf(world: World, kind: TournamentKind, conf: Confederation | null, year: number): TournamentRecord | undefined {
  const history = internationals(world).history;
  for (let i = history.length - 1; i >= 0; i--) {
    const h = history[i];
    if (h.kind === kind && h.confederation === conf && h.year === year && h.youth === undefined) return h;
  }
  return undefined;
}

/**
 * A field as it fills: each nation in once, with how it got there — and only
 * nations that can raise a team.
 */
class Field {
  readonly entries: Array<[number, string]> = [];
  constructor(private readonly ranked: readonly number[]) {}
  has(n: number): boolean {
    return this.entries.some(([x]) => x === n);
  }
  add(n: number, why: string): boolean {
    if (n < 0 || this.has(n) || !this.ranked.includes(n)) return false;
    this.entries.push([n, why]);
    return true;
  }
  /** The best placed of an edition not in yet, up to `count` of them. */
  fromEdition(rec: TournamentRecord | undefined, count: number, why: (place: number) => string): void {
    if (rec === undefined) return;
    let taken = 0;
    (rec.placings ?? rec.podium).forEach((n, i) => {
      if (taken < count && this.add(n, why(i))) taken++;
    });
  }
  /** The rest by world ranking, from among `pool`. */
  fill(pool: readonly number[], size: number, why = 'World ranking'): void {
    for (const n of pool) {
      if (this.entries.length >= size) break;
      this.add(n, why);
    }
  }
  /** The nations, in ranking order — the seeds. */
  seeded(): number[] {
    return this.ranked.filter((n) => this.has(n));
  }
}

/** The World Championship: hosts, holders, the top three of each continental championship the year before, the rest by ranking. */
function worldsField(world: World, ranked: number[], host: number, year: number): Field {
  const f = new Field(ranked);
  f.add(host, 'Hosts');
  const holders = editionOf(world, 'worlds', null, year - 2);
  if (holders !== undefined) f.add(holders.podium[0], 'Holders');
  for (const conf of CONFEDERATIONS) {
    f.fromEdition(editionOf(world, 'continental', conf, year - 1), 3, (i) => `${CONTINENTAL[conf].name} ${year - 1}, ${ordinal(i + 1)}`);
  }
  f.fill(ranked, WORLDS_SIZE);
  return f;
}

/** The Olympic Games: hosts, the continental champions of two years before, the best three at last year's World Championship not yet in, three by ranking. */
function olympicField(world: World, ranked: number[], host: number, year: number): Field {
  const f = new Field(ranked);
  f.add(host, 'Hosts');
  for (const conf of CONFEDERATIONS) {
    f.fromEdition(editionOf(world, 'continental', conf, year - 2), 1, (i) =>
      i === 0 ? `${CONTINENTAL[conf].champions} ${year - 2}` : `${CONTINENTAL[conf].name} ${year - 2}, ${ordinal(i + 1)}`);
  }
  f.fromEdition(editionOf(world, 'worlds', null, year - 1), 3, (i) => `World Championship ${year - 1}, ${ordinal(i + 1)}`);
  f.fill(ranked, OLYMPIC_SIZE);
  return f;
}

/** A confederation's championship: the hosts, the top eight of the last one, those through the qualifiers — and in a small confederation, everyone. */
function continentalField(world: World, ranked: number[], conf: Confederation, host: number, year: number): Field {
  const own = ranked.filter((n) => NATIONS[n].confederation === conf);
  const size = CONTINENTAL_SIZE[conf];
  const f = new Field(own);
  f.add(host, 'Hosts');
  if (own.length <= size) {
    for (const n of own) f.add(n, 'Member federation');
    return f;
  }
  const name = CONTINENTAL[conf].name;
  f.fromEdition(editionOf(world, 'continental', conf, year - 2), CONTINENTAL_DIRECT, (i) => `${name} ${year - 2}, ${ordinal(i + 1)}`);
  for (const [n, why] of internationals(world).qualified?.[fieldKey('continental', conf, year)] ?? []) f.add(n, why);
  // No qualifiers played (the first edition, or a save from before them): by ranking.
  f.fill(own, size);
  return f;
}

/** The Nations League: last year's eighteen, the one relegated replaced — or, the first time, the best eighteen. */
function nationsLeagueField(world: World, ranked: number[]): Field {
  const I = internationals(world);
  const f = new Field(ranked);
  for (const n of I.vnl ?? []) f.add(n, n === I.vnlPromoted ? 'Promoted, highest-ranked outside' : 'Member');
  f.fill(ranked, VNL_SIZE);
  return f;
}

/** Pools and how many go through, for a field of `n`. */
function formatFor(n: number): { pools: number; advance: number } {
  if (n >= 32) return { pools: 8, advance: 2 };
  if (n >= 24) return { pools: 4, advance: 4 };
  if (n >= 12) return { pools: 2, advance: 4 };
  if (n >= 6) return { pools: 2, advance: 2 };
  return { pools: 1, advance: n >= 4 ? 4 : 2 };
}

/** Every pair once, round by round (the circle method). */
function roundRobin(teams: number[]): Array<Array<[number, number]>> {
  const list: number[] = [...teams];
  if (list.length % 2 === 1) list.push(-1);
  const rounds: Array<Array<[number, number]>> = [];
  const n = list.length;
  for (let r = 0; r < n - 1; r++) {
    const round: Array<[number, number]> = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a >= 0 && b >= 0) round.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(round);
    list.splice(1, 0, list.pop()!);
  }
  return rounds;
}

/** The host plays at home. */
function orient(t: Pick<Tournament, 'host'>, a: number, b: number): [number, number] {
  return b === t.host ? [b, a] : [a, b];
}

/** Draw a tournament: snake-seeded pools, every pool match on its day. A youth tournament may set its own pools. */
export function createTournament(
  world: World, kind: TournamentKind, conf: Confederation | null, teams: number[], host: number, year: number,
  when: TournamentWindow, youth?: YouthAge, format?: { pools: number; advance: number },
): Tournament | null {
  const { callUp, start } = when;
  if (teams.length < 2) return null;
  const I = internationals(world);
  const comp = competitionFor(world, kind, conf, youth);
  // Qualifiers are pools of four and nothing after them.
  const { pools: poolCount, advance } = format ?? (kind === 'qualifier'
    ? { pools: Math.ceil(teams.length / QUALIFIER_POOL), advance: 0 }
    : formatFor(teams.length));
  const pools = Array.from({ length: poolCount }, (_, i) => ({ name: `Pool ${String.fromCharCode(65 + i)}`, teams: [] as number[] }));
  teams.forEach((n, i) => {
    const lap = Math.floor(i / poolCount);
    const k = i % poolCount;
    pools[lap % 2 === 0 ? k : poolCount - 1 - k].teams.push(n);
  });
  const t: Tournament = {
    id: I.nextTournamentId++,
    kind,
    confederation: conf,
    name: kind === 'qualifier' ? `${CONTINENTAL[conf ?? 'CEV'].name} ${year} Qualifiers` : `${comp.name} ${year}`,
    year,
    season: world.season,
    competitionId: comp.id,
    teams,
    host,
    pools,
    advance: kind === 'qualifier' ? 0 : Math.min(advance, Math.min(...pools.map((p) => p.teams.length))),
    matches: [],
    callUpDay: callUp,
    startDay: start,
    knockoutDays: [],
    squads: [],
    status: 'planned',
    out: [],
    placings: [],
    mvp: -1,
    stats: new Map(),
    ...(youth !== undefined ? { youth } : {}),
  };
  // The knockout rounds count back from the final on the last day: the semi-finals the day
  // before, the quarter-finals three days before it, each round earlier a few days more.
  const qualifiers = t.advance * pools.length;
  const rounds = kind === 'qualifier' ? 0 : Math.max(1, Math.round(Math.log2(qualifiers)));
  const knockout = Array.from({ length: rounds }, (_, r) => when.end - (KNOCKOUT_BACK[rounds - 1 - r] ?? 3 * (rounds - 1 - r)));
  // The pool rounds: on the tournament's own match days where it has them (the Nations League's
  // three weeks), else spread from its first day to two days before the knockout rounds.
  const poolEnd = rounds === 0 ? when.end : Math.max(start, knockout[0] - 2);
  const slots = when.poolDays ?? Array.from({ length: poolEnd - start + 1 }, (_, i) => start + i);
  const poolRounds = pools.map((pool) => roundRobin(pool.teams));
  const most = Math.max(1, ...poolRounds.map((r) => r.length));
  const dayOfRound = (r: number): number => slots[most === 1 ? 0 : Math.round((r * (slots.length - 1)) / (most - 1))] ?? start;
  let lastPoolDay = start;
  pools.forEach((pool, p) => {
    poolRounds[p].forEach((round, r) => {
      const day = dayOfRound(r);
      lastPoolDay = Math.max(lastPoolDay, day);
      for (const [a, b] of round) {
        const [home, away] = orient(t, a, b);
        t.matches.push(newMatch(I, day, home, away, pool.name, -1, 0));
      }
    });
  });
  t.knockoutDays = rounds === 0 ? [lastPoolDay] : knockout;
  I.tournaments.push(t);
  return t;
}

/** When a tournament is played: squads named, first match, final, and any match days of its own. */
export interface TournamentWindow {
  callUp: number;
  start: number;
  end: number;
  poolDays?: number[];
}

/** Days before the final of each knockout round, the final first: semi-finals, quarter-finals, last sixteen, last thirty-two. */
const KNOCKOUT_BACK = [0, 1, 3, 6, 9, 12];

/**
 * A friendly the manager has arranged: one match between two nations on a
 * day, the squads called three days before. The home side hosts it.
 */
export function createFriendly(world: World, home: number, away: number, day: number): Tournament {
  const I = internationals(world);
  const age = sideAge(home);
  const comp = competitionFor(world, 'friendly', null, age === 0 ? undefined : age);
  const t: Tournament = {
    id: I.nextTournamentId++,
    kind: 'friendly',
    confederation: null,
    name: `${nationName(home)} v ${nationName(away)}, friendly`,
    year: world.year,
    season: Math.floor(day / DAYS_PER_SEASON),
    competitionId: comp.id,
    teams: [home, away],
    host: home,
    pools: [{ name: 'Friendly', teams: [home, away] }],
    advance: 0,
    matches: [newMatch(I, day, home, away, 'Friendly', -1, 0)],
    callUpDay: day - 3,
    startDay: day,
    knockoutDays: [day],
    squads: [],
    status: 'planned',
    out: [],
    placings: [],
    mvp: -1,
    stats: new Map(),
    ...(age !== 0 ? { youth: age } : {}),
  };
  I.tournaments.push(t);
  return t;
}

/**
 * A friendly tournament of national teams: four in a round robin and then
 * the semi-finals (first against fourth, second against third), or eight in
 * two groups of four and then the quarter-finals — the final and a match for
 * third place either way. Friendlies all: caps, never the ranking; and the
 * winners' trophy goes in the friendly cabinet, never the honours.
 */
export function createFriendlyCup(world: World, name: string, host: number, teams: readonly number[], startDay: number, size: 4 | 8): Tournament {
  const I = internationals(world);
  const age = sideAge(host >= 0 ? host : teams[0] ?? 0);
  const comp = competitionFor(world, 'friendly', null, age === 0 ? undefined : age);
  const points = (n: number): number => teamOf(world, n)?.rankingPoints ?? 0;
  const seeded = [...new Set(teams)].slice(0, size).sort((a, b) => points(b) - points(a));
  const groups = size === 4 ? [seeded] : [[seeded[0], seeded[3], seeded[4], seeded[7]], [seeded[1], seeded[2], seeded[5], seeded[6]]];
  const t: Tournament = {
    id: I.nextTournamentId++,
    kind: 'friendly',
    confederation: null,
    name,
    year: world.year,
    season: Math.floor(startDay / DAYS_PER_SEASON),
    competitionId: comp.id,
    teams: seeded,
    host,
    pools: groups.map((g, i) => ({ name: size === 4 ? 'Round robin' : `Group ${String.fromCharCode(65 + i)}`, teams: g })),
    advance: 4,
    matches: [],
    callUpDay: startDay - 3,
    startDay,
    knockoutDays: size === 4 ? [startDay + 3, startDay + 4] : [startDay + 3, startDay + 4, startDay + 5],
    squads: [],
    status: 'planned',
    out: [],
    placings: [],
    mvp: -1,
    stats: new Map(),
    cup: { size },
    ...(age !== 0 ? { youth: age } : {}),
  };
  for (const pool of t.pools) {
    const [a, b, c, d] = pool.teams;
    const rounds: Array<Array<[number, number]>> = [[[a, d], [b, c]], [[a, c], [d, b]], [[a, b], [c, d]]];
    rounds.forEach((round, r) => {
      for (const [x, y] of round) {
        const [home, away] = orient(t, x, y);
        t.matches.push(newMatch(I, startDay + r, home, away, pool.name, -1, 0));
      }
    });
  }
  I.tournaments.push(t);
  return t;
}

function newMatch(I: Internationals, day: number, home: number, away: number, stage: string, round: number, slot: number, bronze = false): IntlMatch {
  return {
    id: I.nextMatchId++, day, home, away, stage, round, slot, bronze,
    played: false, homeSets: 0, awaySets: 0, setScores: [], mvp: -1,
  };
}

/** A host for a major: one of the stronger nations that could stage it. */
function pickHost(rng: Rng, candidates: number[]): number {
  return candidates.length === 0 ? -1 : rng.pick(candidates.slice(0, 12));
}

/**
 * The season's tournaments, drawn on its first day (or the first day a save
 * comes to it): the summer's major, unless it is already too late for it,
 * and the Nations League.
 */
export function planInternationals(world: World): void {
  const I = internationals(world);
  if (I.plannedSeason === world.season) return;
  I.plannedSeason = world.season;
  I.tournaments = I.tournaments.filter((t) => t.season >= world.season - 1);
  assignDualNationals(world);
  const year = world.startYear + world.season;
  const ranked = rankedNations(world);
  // Hosts and jobs on a generator of their own: the world's own draws stay as they were.
  const rng = new Rng(`intl:${world.seed}:${world.season}`);
  // Each on its dates — unless it is already too late to name a squad for it.
  const when = (kind: IntlKind, conf: Confederation | null, y: number): TournamentWindow | null => {
    const w = plannedEventDays(world, kind, conf, y);
    return world.day <= w.callUp ? w : null;
  };
  // The summer's major: the World Championship in an odd year, the Olympic
  // Games every fourth one.
  if (year % 4 === 0) {
    const w = when('olympics', null, year);
    if (w !== null) {
      const host = pickHost(rng, ranked);
      drawField(world, 'olympics', null, olympicField(world, ranked, host, year), host, year, w);
    }
  } else if (year % 2 === 1) {
    const w = when('worlds', null, year);
    if (w !== null) {
      const host = pickHost(rng, ranked);
      drawField(world, 'worlds', null, worldsField(world, ranked, host, year), host, year, w);
    }
  }
  // The continental championships every even year — after the Games in an Olympic one.
  if (year % 2 === 0) {
    for (const conf of CONFEDERATIONS) {
      const w = when('continental', conf, year);
      const own = ranked.filter((n) => NATIONS[n].confederation === conf);
      if (w === null || own.length < 4) continue;
      const host = I.hosts?.[fieldKey('continental', conf, year)] ?? pickHost(rng, own);
      const f = continentalField(world, ranked, conf, host, year);
      drawField(world, 'continental', conf, f, host, year, w);
    }
  }
  // And in an odd year, in August, the qualifiers for next summer's.
  if (year % 2 === 1) planQualifiers(world, ranked, rng, year + 1);
  // Next June's Nations League — its finals in the summer after this season.
  const vnl = when('nationsLeague', null, year + 1);
  if (vnl !== null) drawField(world, 'nationsLeague', null, nationsLeagueField(world, ranked), -1, year + 1, vnl);
  // The second tier and the Games: for the nations free on their dates.
  if (calendarOf(world).fivb) planSecondTier(world, ranked, rng, year);
  // The U21s and U19s: their summer's championships, between the Nations League and the majors.
  planYouthTournaments(world, year, rng);
  ensureVacancies(world, ranked, rng);
}

/**
 * The summer's second-tier events and the Games, each on its dates in this season: next June's
 * European Golden and Silver Leagues, Asian Nations Cup and Pan American Cup, for the nations not
 * in the Nations League; and the Games of the year, for the nations not at a tournament on their
 * days. The Golden League takes the last Silver League's winners; the rest come by world ranking.
 */
function planSecondTier(world: World, ranked: number[], rng: Rng, year: number): void {
  const I = internationals(world);
  const seasonStart = world.season * DAYS_PER_SEASON;
  const busy = (n: number, w: TournamentWindow): boolean => I.tournaments.some((t) =>
    t.youth === undefined && t.kind !== 'friendly' && t.teams.includes(n) &&
    t.startDay <= w.end && Math.max(t.startDay, ...t.knockoutDays) >= w.start);
  const draw = (kind: 'golden' | 'silver' | 'games', conf: Confederation, size: number, eventYear: number, entered: Set<number>): void => {
    if (I.tournaments.some((t) => t.kind === kind && t.confederation === conf && t.year === eventYear && t.youth === undefined)) return;
    const w = plannedEventDays(world, kind, conf, eventYear);
    if (w.start < seasonStart || w.start >= seasonStart + DAYS_PER_SEASON || world.day > w.callUp) return;
    const confs = eventConfederations(kind, conf);
    const pool = ranked.filter((n) => confs.includes(NATIONS[n].confederation) && !entered.has(n) && !busy(n, w));
    const f = new Field(pool);
    if (kind === 'golden' && conf === 'CEV') {
      const silver = editionOf(world, 'silver', 'CEV', eventYear - 1);
      if (silver !== undefined) f.add(silver.podium[0], `${SILVER.name} ${eventYear - 1} winners`);
    }
    if (kind === 'games') {
      const host = pickHost(rng, pool);
      f.add(host, 'Hosts');
    }
    f.fill(pool, size);
    if (f.entries.length < 4) return;
    for (const [n] of f.entries) entered.add(n);
    const host = kind === 'games' ? f.entries.find(([, why]) => why === 'Hosts')?.[0] ?? -1 : pickHost(rng, f.seeded());
    drawField(world, kind, conf, f, host, eventYear, w);
  };
  for (const conf of CONFEDERATIONS) {
    const tier = SECOND_TIER[conf];
    if (tier !== undefined) {
      const entered = new Set<number>();
      draw('golden', conf, tier.size, year + 1, entered);
      if (conf === 'CEV') draw('silver', conf, SILVER.size, year + 1, entered);
    }
    const games = GAMES[conf];
    if (games === undefined) continue;
    for (const y of [year, year + 1]) if (gamesYear(conf, y)) draw('games', conf, games.size, y, new Set());
  }
}

/** Draw a tournament from its field — seeded by ranking, each nation's route in kept — and tell the manager how his nation fared. */
function drawField(
  world: World, kind: TournamentKind, conf: Confederation | null, f: Field, host: number, year: number, when: TournamentWindow,
): Tournament | null {
  const t = createTournament(world, kind, conf, f.seeded(), host, year, when);
  if (t === null) return null;
  t.entry = f.entries;
  fieldNotice(world, t);
  return t;
}

/**
 * Next summer's championship qualifiers, where a confederation has more
 * nations than places: its hosts named now, its direct places settled — the
 * top eight of the last edition — and everyone else into pools of four, the
 * top two and the best thirds through. Where everyone fits, no qualifiers:
 * they are all in.
 */
function planQualifiers(world: World, ranked: number[], rng: Rng, target: number): void {
  const I = internationals(world);
  I.hosts ??= {};
  I.qualified ??= {};
  for (const conf of CONFEDERATIONS) {
    const own = ranked.filter((n) => NATIONS[n].confederation === conf);
    const size = CONTINENTAL_SIZE[conf];
    if (own.length <= size) continue;
    const key = fieldKey('continental', conf, target);
    const host = I.hosts[key] ??= pickHost(rng, own);
    const direct = new Field(own);
    direct.add(host, 'Hosts');
    direct.fromEdition(editionOf(world, 'continental', conf, target - 2), CONTINENTAL_DIRECT, () => '');
    const field = own.filter((n) => !direct.has(n));
    const places = size - direct.entries.length;
    if (field.length <= places) {
      I.qualified[key] = field.map((n) => [n, 'Entered']);
      continue;
    }
    // Played in August of the year before, between the Nations League and the World Championship.
    const when = plannedEventDays(world, 'qualifier', conf, target - 1);
    if (world.day > when.callUp) continue;
    const t = createTournament(world, 'qualifier', conf, field, -1, target, when);
    if (t === null) continue;
    t.places = places;
    t.entry = field.map((n) => [n, `Not in the top ${CONTINENTAL_DIRECT} of ${CONTINENTAL[conf].name} ${target - 2}`]);
  }
}

/** The manager's nation, told whether it made the field — and how. */
export function fieldNotice(world: World, t: Tournament): void {
  const mine = userNation(world);
  if (mine < 0 || t.kind === 'qualifier' || sideAge(mine) !== (t.youth ?? 0)) return;
  const entry = t.entry?.find(([n]) => n === mine);
  // Only a field his nation could have been in.
  if (entry === undefined && t.confederation !== null && NATIONS[baseNation(mine)]?.confederation !== t.confederation) return;
  postMessage(world, {
    subject: entry !== undefined ? `${nationName(mine)} are in the ${t.name}` : `${nationName(mine)} miss out on the ${t.name}`,
    body: entry !== undefined
      ? `${nationName(mine)} have their place at the ${t.name}, ${entry[1].toLowerCase()}. ${t.teams.length} nations in all.`
      : `The field for the ${t.name} is set, and ${nationName(mine)} are not in it: ` +
        `the places went to the hosts, those who earned them and the best of the world ranking.`,
    from: 'FIVB',
    category: 'international',
  });
}

// ---- The calendar ahead ------------------------------------------------------------------------

/** One event on the international calendar: a tournament drawn, or one the cycle will bring. */
export interface CalendarEvent {
  kind: TournamentKind;
  confederation: Confederation | null;
  name: string;
  year: number;
  /** Absolute days: squads named, first match, last match — the last an estimate until it is drawn. */
  callUpDay: number;
  startDay: number;
  endDay: number;
  /** The tournament itself, once drawn — every one is drawn on the first day of its season. */
  tournament?: Tournament;
  /** The day it is drawn, if it hasn't been. */
  drawDay: number;
}


/**
 * What is on the international calendar from today on: the tournaments drawn
 * this season, and those the FIVB cycle brings in the `seasons` after it —
 * with `home`'s confederation's own championship and qualifiers, the ones a
 * manager from there follows.
 */
export function internationalCalendar(world: World, home: Confederation, seasons = 2): CalendarEvent[] {
  const I = internationals(world);
  const out: CalendarEvent[] = [];
  for (let s = world.season; s <= world.season + seasons; s++) {
    const year = world.startYear + s;
    const base = s * DAYS_PER_SEASON;
    // `on` is the year whose dates it is played on — a qualifier's, the summer before the championship it is for.
    const add = (kind: IntlKind, conf: Confederation | null, name: string, eventYear: number, on = eventYear): void => {
      const t = I.tournaments.find((x) => x.kind === kind && x.year === eventYear && (conf === null || x.confederation === conf));
      const w = intlEventDays(world, kind, conf, on);
      out.push({
        kind, confederation: conf, name: t?.name ?? name, year: eventYear,
        callUpDay: t?.callUpDay ?? w.callUp,
        startDay: t?.startDay ?? w.start,
        endDay: t !== undefined ? Math.max(t.startDay, ...t.knockoutDays) : w.end,
        tournament: t,
        drawDay: base,
      });
    };
    if (year % 4 === 0) add('olympics', null, `Summer Games ${year}`, year);
    else if (year % 2 === 1) add('worlds', null, `World Championship ${year}`, year);
    if (year % 2 === 0) {
      add('continental', home, `${CONTINENTAL[home].name} ${year}`, year);
    } else if (NATIONS.filter((n) => n.confederation === home).length > CONTINENTAL_SIZE[home]) {
      add('qualifier', home, `${CONTINENTAL[home].name} ${year + 1} Qualifiers`, year + 1, year);
    }
    add('nationsLeague', null, `Nations Cup ${year + 1}`, year + 1);
    // The home confederation's second tier and Games (the Pan American ones for South America too).
    const own: Confederation = home === 'CSV' ? 'NORCECA' : home;
    if (SECOND_TIER[own] !== undefined) add('golden', own, `${tournamentName('golden', own)} ${year + 1}`, year + 1);
    if (GAMES[own] !== undefined && gamesYear(own, year)) add('games', own, `${tournamentName('games', own)} ${year}`, year);
  }
  return out.filter((e) => e.endDay >= world.day).sort((a, b) => a.startDay - b.startDay);
}

// ---- Dual nationals --------------------------------------------------------------------------

/** A foreign player of this age or more at a club may have taken its country's passport… */
const NATURALISED_AGE = 24;
const NATURALISED_CHANCE = 0.12;
/** …and a few players anywhere have a parent from another country of their confederation. */
const HERITAGE_CHANCE = 0.025;

/**
 * Second nationalities, for the players new to the world since the last
 * look: some who made their career abroad have taken their adopted
 * country's passport, and a few were born to a parent from another country
 * of their confederation. Rolled on a generator of its own, so the world's
 * own draws are the same with them or without.
 */
export function assignDualNationals(world: World): void {
  const I = internationals(world);
  const store = world.players;
  // A real-data world: no passport is made up. Five seasons at clubs of one country make him eligible for it.
  if (world.realData === true) {
    naturaliseAfterFiveSeasons(world);
    I.dualFrom = store.count;
    return;
  }
  const rng = new Rng(`dual:${world.seed}:${world.season}:${I.dualFrom}`);
  for (let i = I.dualFrom; i < store.count; i++) {
    if (!store.isActive(i) || store.nation2[i] !== 0xffff) continue;
    const own = store.nation[i];
    const club = store.clubId[i] >= 0 ? world.clubs[store.clubId[i]] : undefined;
    const age = store.ageOn(i, world.year, 181);
    if (club !== undefined && club.nation !== own && age >= NATURALISED_AGE && rng.chance(NATURALISED_CHANCE)) {
      store.nation2[i] = club.nation;
    } else if (rng.chance(HERITAGE_CHANCE)) {
      const conf = NATIONS[own]?.confederation;
      const options = NATIONS.map((_, n) => n).filter((n) => n !== own && NATIONS[n].confederation === conf);
      if (options.length > 0) store.nation2[i] = rng.pick(options);
    }
  }
  I.dualFrom = store.count;
}

/** Seasons at clubs of one country, other than his own, that earn its nationality. */
const NATURALISED_SEASONS = 5;

/** Every player with five seasons at clubs of another country takes its nationality as his second. */
function naturaliseAfterFiveSeasons(world: World): void {
  const store = world.players;
  for (let i = 0; i < store.count; i++) {
    if (!store.isActive(i) || (store.nation2[i] !== 0xffff && store.nation2[i] !== store.nation[i])) continue;
    const seasons = new Map<number, Set<number>>();
    for (const s of spellsOf(world, i)) {
      // Only the seasons of the save: the years before it are made up for the generated players.
      if (s.from < 0) continue;
      const club = world.clubs[s.club];
      if (club === undefined || club.nation === store.nation[i]) continue;
      const set = seasons.get(club.nation) ?? new Set<number>();
      for (let y = s.from; y <= s.to; y++) set.add(y);
      seasons.set(club.nation, set);
    }
    for (const [nation, set] of seasons) {
      if (set.size >= NATURALISED_SEASONS) { store.nation2[i] = nation; break; }
    }
  }
}

/** The other nation a player could play for, or -1. */
export function secondNation(world: World, p: number): number {
  const n2 = world.players.nation2[p];
  return n2 !== 0xffff && n2 !== world.players.nation[p] ? n2 : -1;
}

// ---- Squads ------------------------------------------------------------------------------

export function squadOf(t: Tournament, nation: number): number[] {
  return t.squads.find(([n]) => n === nation)?.[1] ?? [];
}

/** The user's own club players among a set of players. */
function ours(world: World, players: readonly number[]): number[] {
  return world.userClubId < 0 ? [] : players.filter((p) => world.players.clubId[p] === world.userClubId);
}

/** Fit to play for his country now: active and not injured. */
export function canPlayForCountry(world: World, p: number): boolean {
  return world.players.isActive(p) && world.players.injuryDaysLeft[p] === 0;
}

/** The nations a player could turn out for: his own, a second if he has one —
 *  unless he has already played for one of them. */
function nationsOf(world: World, p: number): number[] {
  const tied = internationals(world).tiedTo.get(p);
  if (tied !== undefined) return [tied];
  const second = secondNation(world, p);
  return second >= 0 ? [world.players.nation[p], second] : [world.players.nation[p]];
}

/** The nation a capped dual national has committed to, if he has. */
export function tiedNation(world: World, p: number): number | undefined {
  return world.internationals?.tiedTo?.get(p);
}

/** Everyone a side could call: for a nation's seniors, its senior players; for its U21s or U19s, its
 *  players of that age or younger — academy players too — bar those the seniors are keeping. */
export function eligibleFor(world: World, nation: number): number[] {
  const store = world.players;
  const out: number[] = [];
  const age = sideAge(nation);
  const base = baseNation(nation);
  for (let i = 0; i < store.count; i++) {
    if (!store.isActive(i)) continue;
    if (store.nation[i] !== base && store.nation2[i] !== base) continue;
    if (age === 0) {
      if (store.hasFlag(i, PlayerFlag.Youth)) continue;
    } else if (store.ageOn(i, world.year, 181) > age || heldBySeniors(world, i, base, nation)) continue;
    if (!nationsOf(world, i).includes(base)) continue;
    out.push(i);
  }
  return out;
}

/**
 * A young player the seniors are keeping: in the nation's last senior squad, or — the manager's
 * own nation — in his provisional squad; unless the senior coach has sent him down to this side.
 */
export function heldBySeniors(world: World, p: number, nation: number, side: number): boolean {
  if (world.internationals?.sentDown?.[side]?.includes(p) === true) return false;
  if (world.nationalTeams.find((x) => x.nation === nation)?.squad.includes(p) === true) return true;
  return userNation(world) === nation && frameOf(world).includes(p);
}

/** The calendar year a day is in: the international summer it belongs to. */
function calendarYear(world: World, day: number): number {
  const seasonDay = ((day % DAYS_PER_SEASON) + DAYS_PER_SEASON) % DAYS_PER_SEASON;
  return world.startYear + Math.floor(day / DAYS_PER_SEASON) + (seasonDay >= 184 ? 1 : 0);
}

/**
 * One year, one level: the players a tournament's sides may not call because they have been
 * called up at the other level this calendar year, with the reason. For a youth tournament, every
 * senior squad named this year, and the senior squad the manager has named and not yet sent;
 * for a senior one, every youth squad named this year. The seniors win a tie: on a day with both,
 * their squads are called first.
 */
export function otherCallUps(world: World, t: Tournament): Map<number, string> {
  const out = new Map<number, string>();
  const I = world.internationals;
  if (I === undefined) return out;
  const youth = t.youth !== undefined;
  const year = calendarYear(world, t.startDay);
  for (const x of I.tournaments) {
    if (x === t || (x.youth !== undefined) === youth || calendarYear(world, x.startDay) !== year) continue;
    if (x.status === 'planned') {
      // The manager's senior fourteen, named and waiting for their day: already the seniors'.
      if (youth && I.chosen?.tournamentId === x.id) for (const p of I.chosen.players) out.set(p, 'Called up to the senior squad');
      continue;
    }
    for (const [side, squad] of x.squads) {
      const why = youth ? 'Called up to the senior squad' : `Called up to the ${sideSuffix(side)} squad`;
      for (const p of squad) if (!out.has(p)) out.set(p, why);
    }
  }
  return out;
}

/** His matches for a side: caps for the seniors, youth caps for the U21s or U19s. */
export function capsFor(world: World, p: number, side: number): number {
  const age = sideAge(side);
  if (age === 0) return world.players.nationalCaps[p];
  const c = youthCapsOf(world, p);
  return age === 21 ? c.u21 : c.u19;
}

/** His average rating over his last few matches, or an ordinary one without any. */
export function recentForm(world: World, p: number): number {
  const form = world.ratingForm.get(p);
  return form !== undefined && form.length > 0 ? form.reduce((s, r) => s + r, 0) / form.length : TYPICAL_RATING;
}

/** How a national coach rates a player: ability first, form next, caps a little. */
export function selectionScore(world: World, p: number): number {
  const store = world.players;
  return store.currentAbility[p] + (recentForm(world, p) - TYPICAL_RATING) * 90 + Math.min(store.nationalCaps[p], 60) * 0.8
    - (store.condition[p] < 60 ? 40 : 0);
}

/** How a side's coach rates a player: the seniors' way, or a youth coach's — with an eye on what he could become. */
export function sideScore(world: World, p: number, side: number): number {
  return isYouthSide(side) ? youthScore(world, p, side) : selectionScore(world, p);
}

/** The best fourteen from a pool in the usual shape, the spares to the best left — rated as `side`'s coach rates them. */
export function pickSquad(world: World, pool: readonly number[], side = -1): number[] {
  const store = world.players;
  const score = new Map(pool.map((p) => [p, sideScore(world, p, side)]));
  const ranked = [...pool].sort((a, b) => score.get(b)! - score.get(a)!);
  const squad: number[] = [];
  for (const [pos, count] of Object.entries(SQUAD_SHAPE)) {
    squad.push(...ranked.filter((p) => store.position[p] === Number(pos)).slice(0, count));
  }
  for (const p of ranked) {
    if (squad.length >= SQUAD_SIZE) break;
    if (!squad.includes(p)) squad.push(p);
  }
  return squad;
}

/** The assistant's fourteen for a nation: the best of its fit, eligible players. */
export function suggestSquad(world: World, nation: number): number[] {
  // Not those called up at the other level this year.
  const t = nextTournamentFor(world, nation);
  const elsewhere = t !== undefined ? otherCallUps(world, t) : new Map<number, string>();
  const pool = eligibleFor(world, nation).filter((p) => canPlayForCountry(world, p) && !world.players.hasFlag(p, PlayerFlag.OnDuty) && !elsewhere.has(p));
  // The manager's nation: his provisional squad first.
  return nation === userNation(world) ? framedSquad(world, pool) : aiSquad(world, nation, pool);
}

/** A side's fourteen picked by its own coach: a youth side takes the players sent down to it first. */
function aiSquad(world: World, side: number, pool: readonly number[]): number[] {
  if (!isYouthSide(side)) return pickSquad(world, pool, side);
  const sent = (world.internationals?.sentDown?.[side] ?? []).filter((p) => pool.includes(p)).slice(0, SQUAD_SIZE);
  if (sent.length === 0) return pickSquad(world, pool, side);
  const rest = pickSquad(world, pool.filter((p) => !sent.includes(p)), side);
  const squad = [...sent];
  for (const p of rest) if (squad.length < SQUAD_SIZE) squad.push(p);
  return squad;
}

/** The next tournament the nation plays in that has not finished. */
export function nextTournamentFor(world: World, nation: number): Tournament | undefined {
  return world.internationals?.tournaments
    .filter((t) => t.status !== 'done' && t.teams.includes(nation))
    .sort((a, b) => a.startDay - b.startDay)[0];
}

/** Why a squad can't be named as it stands, or null if it can. */
export function squadProblem(world: World, players: readonly number[]): string | null {
  const store = world.players;
  if (players.length !== SQUAD_SIZE) return `Pick ${SQUAD_SIZE} players, you have ${players.length}.`;
  const setters = players.filter((p) => store.position[p] === Position.Setter).length;
  const liberos = players.filter((p) => store.position[p] === Position.Libero).length;
  if (setters === 0) return 'Take at least one setter.';
  if (liberos === 0) return 'Take at least one libero.';
  return null;
}

/** The manager names his nation's fourteen for its next tournament. */
export function nameSquad(world: World, players: readonly number[]): string | null {
  const nation = userNation(world);
  const t = nation >= 0 ? nextTournamentFor(world, nation) : undefined;
  if (t === undefined) return 'Your nation has no tournament coming up.';
  if (t.status !== 'planned') return 'The squad for this tournament has already been named.';
  const problem = squadProblem(world, players);
  if (problem !== null) return problem;
  const elsewhere = otherCallUps(world, t);
  const clash = players.find((p) => elsewhere.has(p));
  if (clash !== undefined) return `${world.players.fullName(clash)}: ${elsewhere.get(clash)}.`;
  internationals(world).chosen = { tournamentId: t.id, players: [...players] };
  return null;
}

/** The tournament whose squad the manager must name today, if any. */
export function squadDue(world: World): Tournament | undefined {
  const nation = userNation(world);
  if (nation < 0) return undefined;
  const t = nextTournamentFor(world, nation);
  const I = internationals(world);
  return t !== undefined && t.status === 'planned' && world.day >= t.callUpDay && I.chosen?.tournamentId !== t.id ? t : undefined;
}

/** A week before the first match: every nation names its fourteen, and they report. */
function callUp(world: World, t: Tournament): void {
  const store = world.players;
  const I = internationals(world);
  // Who each nation could call: fit, not away with another team — a dual
  // national on both lists until one of them takes him.
  const pools = new Map<number, number[]>(t.teams.map((n) => [n, []]));
  const youth = t.youth;
  // One year, one level: not those called up at the other level.
  const elsewhere = otherCallUps(world, t);
  for (let i = 0; i < store.count; i++) {
    if (!store.isActive(i) || store.injuryDaysLeft[i] > 0) continue;
    if (store.hasFlag(i, PlayerFlag.OnDuty) || elsewhere.has(i)) continue;
    if (youth === undefined) {
      if (store.hasFlag(i, PlayerFlag.Youth)) continue;
      for (const n of nationsOf(world, i)) pools.get(n)?.push(i);
    } else {
      // A youth side: his age, his academy too — and not if the seniors are keeping him.
      if (store.ageOn(i, world.year, 181) > youth) continue;
      for (const n of nationsOf(world, i)) {
        const side = youthSide(n, youth);
        if (pools.has(side) && !heldBySeniors(world, i, n, side)) pools.get(side)!.push(i);
      }
    }
  }
  const mine = userNation(world);
  const order = [...t.teams].sort((a, b) => Number(b === mine) - Number(a === mine));
  const taken = new Set<number>();
  for (const n of order) {
    const pool = (pools.get(n) ?? []).filter((p) => !taken.has(p));
    let squad: number[];
    if (n === mine && I.chosen?.tournamentId === t.id) {
      // The manager's own fourteen — topped up by the assistant if any have since got hurt.
      squad = I.chosen.players.filter((p) => pool.includes(p));
      if (squad.length < SQUAD_SIZE) squad.push(...framedSquad(world, pool.filter((p) => !squad.includes(p))).slice(0, SQUAD_SIZE - squad.length));
    } else {
      squad = n === mine ? framedSquad(world, pool) : aiSquad(world, n, pool);
    }
    // The provisional squad hears how it stands.
    if (n === mine) frameVerdict(world, squad);
    for (const p of squad) taken.add(p);
    t.squads.push([n, squad]);
    const team = teamOf(world, n);
    if (team !== undefined) {
      // The national-team mark is the seniors': a youth call-up leaves it as it is.
      if (youth === undefined) for (const p of team.squad) store.setFlag(p, PlayerFlag.NationalTeam, false);
      team.squad = [...squad];
    }
    for (const p of squad) {
      if (youth === undefined) store.setFlag(p, PlayerFlag.NationalTeam, true);
      store.setFlag(p, PlayerFlag.OnDuty, true);
      store.morale[p] = Math.min(100, store.morale[p] + 3);
    }
  }
  t.status = 'called';
  if (I.chosen?.tournamentId === t.id) I.chosen = null;
  // The players sent down have gone with their side: the seniors may call them again.
  if (youth !== undefined && I.sentDown !== undefined) for (const n of t.teams) delete I.sentDown[n];

  const called = t.squads.flatMap(([n, squad]) => ours(world, squad).map((p) => [p, n] as const));
  if (called.length > 0) {
    const finalDay = t.knockoutDays[t.knockoutDays.length - 1];
    const lines = called.map(([p, n]) =>
      `• ${store.fullName(p)}, ${nationName(n)}${capsFor(world, p, n) === 0 ? ' (first call-up)' : ` (${capsFor(world, p, n)} caps)`}`);
    postMessage(world, {
      subject: called.length === 1
        ? `${store.fullName(called[0][0])} called up for the ${t.name}`
        : `${called.length} players called up for the ${t.name}`,
      body: `${called.length === 1 ? 'One of your players has' : `${called.length} of your players have`} been named ` +
        `in their national squads for the ${t.name}, which starts on ${dateLabel(world, t.startDay)}:\n${lines.join('\n')}\n` +
        `They are with their national teams, and unavailable to you, until their team goes out. ` +
        `The final is on ${dateLabel(world, finalDay)}.`,
      from: called.length === 1 ? `${nationName(called[0][1])} Volleyball Federation` : 'International Desk',
      playerIdx: called[0][0],
      category: 'international',
      intl: {
        kind: 'callup', tournamentId: t.id, tournament: t.name,
        callUps: called.map(([p, n]) => ({ p, nation: n, caps: capsFor(world, p, n) })),
      },
    });
  }
}

/** The month's name — one formatter, made once: toLocaleDateString makes a new one every call. */
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' });

/** "18 July 2026" for a day, as the messages put it. */
function dateLabel(world: World, day: number): string {
  const seasonDay = ((day % DAYS_PER_SEASON) + DAYS_PER_SEASON) % DAYS_PER_SEASON;
  const doy = (seasonDay + 181) % 365;
  const year = world.startYear + Math.floor(day / DAYS_PER_SEASON) + (seasonDay >= 184 ? 1 : 0);
  const date = new Date(Date.UTC(2001, 0, 1));
  date.setUTCDate(date.getUTCDate() + doy);
  return `${date.getUTCDate()} ${MONTH.format(date)} ${year}`;
}

/** Back to their clubs: a nation's players, once it is out. */
function release(world: World, t: Tournament, nation: number): void {
  if (t.out.includes(nation)) return;
  t.out.push(nation);
  for (const p of squadOf(t, nation)) world.players.setFlag(p, PlayerFlag.OnDuty, false);
}

// ---- Playing ------------------------------------------------------------------------------

/** A nation's side for a match: its fit squad players, picked as a club picks,
 *  playing the manager's tactics if it is his nation. */
export function nationSetup(world: World, t: Tournament, nation: number): TeamSetup {
  const store = world.players;
  const team = teamOf(world, nation);
  const tactics = team?.tactics ?? defaultTactics();
  // The manager's own team sheet for it, where he has made one; the six for its system either way.
  const pick = pickLineup(
    store,
    {
      players: squadOf(t, nation),
      preferredLineup: team?.preferredLineup ?? [],
      preferredLibero: team?.preferredLibero ?? -1,
      preferredDefensiveLibero: team?.preferredDefensiveLibero ?? -1,
      preferredBench: team?.preferredBench,
      preferredFormation: team?.preferredFormation,
      tactics,
    },
    undefined,
    (p) => canPlayForCountry(world, p),
  );
  return { clubId: -1, name: nationName(nation), ...pick, tactics, chemistry: nationalChemistryFor(world, nation) };
}

/** How much a match matters: a pool match, a knockout tie, the final. */
export function matchImportance(m: IntlMatch): number {
  return m.round < 0 ? 0.6 : m.stage === 'Final' ? 1 : 0.8;
}

/** A match as the engine plays it: both benches the engine's. `collectLog` for one watched live. */
export function intlMatchSetup(world: World, t: Tournament, m: IntlMatch, collectLog = false): MatchSetup {
  return {
    home: nationSetup(world, t, m.home),
    away: nationSetup(world, t, m.away),
    format: MatchFormat.BestOf5,
    importance: matchImportance(m),
    neutralVenue: m.home !== t.host,
    collectLog,
    seed: world.rng.next(),
    autoCoach: [true, true],
  };
}

/** Play one match through the rally engine. */
function play(world: World, t: Tournament, m: IntlMatch): Map<number, PlayerMatchStats> {
  return applyIntlResult(world, t, m, simulateMatch(world.players, intlMatchSetup(world, t, m)));
}

/**
 * A match watched live from the stands, at full time: into the tournament
 * exactly as the day would have played it, and the manager's club players'
 * report with it. Played already, and nothing happens.
 */
export function commitWatchedIntl(world: World, t: Tournament, m: IntlMatch, result: MatchResult): boolean {
  if (m.played) return false;
  const stats = applyIntlResult(world, t, m, result);
  postMatchReport(world, t, [m], stats);
  return true;
}

/** The tournament and match behind an id, while the tournament is kept. */
export function findIntlMatch(world: World, matchId: number): { t: Tournament; m: IntlMatch } | null {
  for (const t of world.internationals?.tournaments ?? []) {
    const m = t.matches.find((x) => x.id === matchId);
    if (m !== undefined) return { t, m };
  }
  return null;
}

/**
 * A finished match into the world — the one the engine just simulated, or
 * the one the manager played live: the score, each player's record under the
 * tournament's name, caps, tiredness, a dual national tied to the nation he
 * played for, and the world ranking.
 */
export function applyIntlResult(world: World, t: Tournament, m: IntlMatch, result: MatchResult): Map<number, PlayerMatchStats> {
  const store = world.players;
  const I = internationals(world);
  m.played = true;
  m.homeSets = result.homeSets;
  m.awaySets = result.awaySets;
  m.setScores = result.setScores;
  m.mvp = result.mvp;
  (t.reports ??= {})[m.id] = packReport(result);

  const fixture = {
    id: -1 - m.id, competitionId: t.competitionId, day: m.day, home: m.home, away: m.away,
    homeSets: m.homeSets, awaySets: m.awaySets, setScores: m.setScores, mvp: m.mvp, played: true,
  } as unknown as Fixture;
  const homeStats = result.stats.home.players;
  const awayStats = result.stats.away.players;
  recordFixture(world, fixture, homeStats, awayStats, 'full', result);
  // Hurt playing for his country: his club loses him too.
  applyMatchInjuries(world, result.injuries ?? [], matchInjuryRng(world, fixture.id, m.day));

  // The setters and hitters on court together know each other a little better — for their country.
  nationalTogether(world, m.home, homeStats);
  nationalTogether(world, m.away, awayStats);
  const all = new Map<number, PlayerMatchStats>([...homeStats, ...awayStats]);
  const sides = [[homeStats, m.home, m.homeSets, m.awaySets], [awayStats, m.away, m.awaySets, m.homeSets]] as const;
  for (const [stats, nation, setsFor, setsAgainst] of sides) {
    for (const [p, s] of stats) {
      if (!playedInMatch(s)) continue;
      if (t.youth !== undefined) {
        // A youth cap: his own count, and no tie — only a senior cap commits a dual national.
        const caps = (I.youthCaps ??= {})[p] ??= { u21: 0, u19: 0 };
        if (t.youth === 21) caps.u21++;
        else caps.u19++;
      } else {
        store.nationalCaps[p] = Math.min(65535, store.nationalCaps[p] + 1);
        if (!I.tiedTo.has(p)) I.tiedTo.set(p, nation);
      }
      store.condition[p] = Math.max(20, store.condition[p] - world.rng.int(8, 18));
      const line = t.stats.get(p) ?? [0, 0, 0, 0];
      line[0]++;
      line[1] += s.attackKills + s.serveAces + s.blockPoints;
      line[2] += matchRating(s, store.position[p] as Position, setsFor, setsAgainst);
      if (m.mvp === p) line[3]++;
      t.stats.set(p, line);
    }
  }

  // The caps that are milestones, and whoever gave away the last point of a tie-break, speak.
  const played: number[] = [];
  for (const [p, st] of all) if (playedInMatch(st)) played.push(p);
  if (t.youth === undefined) intlMatchVoices(world, m.home, m.away, m.homeSets, m.awaySets, t.name, played, result.lastPoint);

  // The world ranking: an upset is worth more than a win the ranking expected.
  const home = teamOf(world, m.home);
  const away = teamOf(world, m.away);
  if (home !== undefined && away !== undefined) {
    const expected = 1 / (1 + Math.pow(10, (away.rankingPoints - home.rankingPoints) / 120));
    const homeWon = m.homeSets > m.awaySets ? 1 : 0;
    const shift = Math.round(RANKING_K[t.kind] * (homeWon - expected));
    home.rankingPoints = Math.max(1, home.rankingPoints + shift);
    away.rankingPoints = Math.max(1, away.rankingPoints - shift);
  }
  return all;
}

function winnerOf(m: IntlMatch): number {
  return m.homeSets > m.awaySets ? m.home : m.away;
}

function loserOf(m: IntlMatch): number {
  return m.homeSets > m.awaySets ? m.away : m.home;
}

/** A pool's standings, best first. */
export function poolTable(t: Tournament, pool: { teams: number[] }): LeagueTableRow[] {
  const rows = new Map(pool.teams.map((n) => [n, newTableRow(n)]));
  for (const m of t.matches) {
    if (m.round >= 0 || !m.played) continue;
    const h = rows.get(m.home);
    const a = rows.get(m.away);
    if (h === undefined || a === undefined) continue;
    const homeWon = m.homeSets > m.awaySets;
    const loserSets = Math.min(m.homeSets, m.awaySets);
    const [winPts, losePts] = loserSets <= 1 ? [3, 0] : [2, 1];
    for (const [row, won, setsFor, setsAgainst] of [[h, homeWon, m.homeSets, m.awaySets], [a, !homeWon, m.awaySets, m.homeSets]] as const) {
      row.played++;
      if (won) row.won++;
      else row.lost++;
      row.points += won ? winPts : losePts;
      row.setsFor += setsFor;
      row.setsAgainst += setsAgainst;
    }
    for (const [hp, ap] of m.setScores) {
      h.pointsFor += hp;
      h.pointsAgainst += ap;
      a.pointsFor += ap;
      a.pointsAgainst += hp;
    }
  }
  return [...rows.values()].sort(compareTableRows);
}

/** The bracket order that keeps the top seeds apart until the end: 1, 8, 4, 5, 2, 7, 3, 6… */
function bracketOrder(k: number): number[] {
  let order = [1];
  while (order.length < k) {
    const size = order.length * 2;
    order = order.flatMap((s) => [s, size + 1 - s]);
  }
  return order;
}

function roundName(teamsLeft: number): string {
  if (teamsLeft === 2) return 'Final';
  if (teamsLeft === 4) return 'Semi-final';
  if (teamsLeft === 8) return 'Quarter-final';
  return `Round of ${teamsLeft}`;
}

/** Out of the pools: the qualifiers seeded — pool winners first — into the bracket. */
function drawKnockout(world: World, t: Tournament): void {
  const I = internationals(world);
  const tables = t.pools.map((p) => poolTable(t, p));
  const seeds: number[] = [];
  for (let pos = 0; pos < t.advance; pos++) {
    const tier = tables.map((tb) => tb[pos]).filter((r) => r !== undefined).sort(compareTableRows);
    seeds.push(...tier.map((r) => r.clubId));
  }
  for (const tb of tables) for (const r of tb.slice(t.advance)) release(world, t, r.clubId);
  const day = t.knockoutDays[0];
  // A friendly tournament: first against fourth and second against third — crosswise, in two groups.
  if (t.cup !== undefined) {
    const [A, B] = tables.map((tb) => tb.map((r) => r.clubId));
    const pairs = B === undefined ? [[A[0], A[3]], [A[1], A[2]]] : [[A[0], B[3]], [B[1], A[2]], [B[0], A[3]], [A[1], B[2]]];
    pairs.forEach(([x, y], i) => {
      const [home, away] = orient(t, x, y);
      t.matches.push(newMatch(I, day, home, away, roundName(pairs.length * 2), 0, i));
    });
    t.status = 'knockout';
    return;
  }
  const order = bracketOrder(seeds.length);
  for (let i = 0; i < order.length; i += 2) {
    const [home, away] = orient(t, seeds[order[i] - 1], seeds[order[i + 1] - 1]);
    t.matches.push(newMatch(I, day, home, away, roundName(seeds.length), 0, i / 2));
  }
  t.status = 'knockout';
}

/** After a knockout round: the next one, the medal matches — or the end. */
function nextRound(world: World, t: Tournament): void {
  const I = internationals(world);
  const round = Math.max(...t.matches.map((m) => m.round));
  const ties = t.matches.filter((m) => m.round === round).sort((a, b) => Number(a.bronze) - Number(b.bronze) || a.slot - b.slot);
  if (!ties.every((m) => m.played)) return;
  const main = ties.filter((m) => !m.bronze);
  if (main.length === 1) {
    finish(world, t, main[0], ties.find((m) => m.bronze));
    return;
  }
  const day = t.knockoutDays[round + 1] ?? t.knockoutDays[t.knockoutDays.length - 1] + 2;
  for (let i = 0; i < main.length; i += 2) {
    const [home, away] = orient(t, winnerOf(main[i]), winnerOf(main[i + 1]));
    t.matches.push(newMatch(I, day, home, away, roundName(main.length), round + 1, i / 2));
  }
  if (main.length === 2) {
    const [home, away] = orient(t, loserOf(main[0]), loserOf(main[1]));
    t.matches.push(newMatch(I, day, home, away, 'Bronze medal match', round + 1, 1, true));
  } else {
    for (const m of main) release(world, t, loserOf(m));
  }
}

/** Once the day's matches are in: the bracket drawn, the next round, or the end. */
function progress(world: World, t: Tournament): void {
  // A friendly is one match: played, and everyone goes home.
  if (t.kind === 'friendly' && t.cup === undefined) {
    if (t.matches.every((m) => m.played)) {
      for (const n of t.teams) release(world, t, n);
      t.placings = t.matches[0].homeSets > t.matches[0].awaySets ? [t.matches[0].home, t.matches[0].away] : [t.matches[0].away, t.matches[0].home];
      t.status = 'done';
    }
    return;
  }
  if (t.status === 'pools' && t.matches.every((m) => m.played)) {
    if (t.kind === 'qualifier') finishQualifier(world, t);
    else drawKnockout(world, t);
  } else if (t.status === 'knockout') nextRound(world, t);
}

/**
 * The qualifiers over: the pool winners through, then the runners-up, then
 * the best of the thirds until the places are gone — their places kept for
 * next summer's championship.
 */
function finishQualifier(world: World, t: Tournament): void {
  const I = internationals(world);
  const tables = t.pools.map((p) => poolTable(t, p));
  const order: Array<[number, string]> = [];
  const deepest = Math.max(...tables.map((tb) => tb.length));
  for (let pos = 0; pos < deepest; pos++) {
    const tier = tables
      .map((tb, i) => ({ row: tb[pos], pool: t.pools[i].name }))
      .filter((x) => x.row !== undefined)
      .sort((a, b) => compareTableRows(a.row, b.row));
    for (const { row, pool } of tier) {
      order.push([row.clubId, pos === 0 ? `${pool} winners` : pos === 1 ? `${pool} runners-up` : `${ordinal(pos + 1)} in ${pool}`]);
    }
  }
  t.placings = order.map(([n]) => n);
  const places = t.places ?? 0;
  const through = order.slice(0, places);
  const name = CONTINENTAL[t.confederation ?? 'CEV'].name;
  I.qualified ??= {};
  I.qualified[fieldKey('continental', t.confederation, t.year)] = through.map(([n, why]) => [n, `Qualifiers, ${why}`]);
  t.status = 'done';
  for (const n of t.teams) release(world, t, n);

  const out = order.slice(places).map(([n]) => n);
  postNews(world, {
    kind: 'result',
    headline: `${name} ${t.year}: the qualifiers are done`,
    body: `${through.length} nations have won their places at ${name} ${t.year}: ` +
      `${through.map(([n]) => nationName(n)).join(', ')}.` +
      `${out.length > 0 ? ` ${out.map(nationName).join(', ')} miss out.` : ''}`,
    nation: -1,
    competitionId: t.competitionId,
    fans: { story: 'qualified', nation: through[0]?.[0], otherNation: out[0] },
  });
  const mine = userNation(world);
  if (t.teams.includes(mine)) {
    const won = through.find(([n]) => n === mine);
    postMessage(world, {
      subject: won !== undefined ? `${nationName(mine)} qualify for ${name} ${t.year}` : `${nationName(mine)} miss out on ${name} ${t.year}`,
      body: won !== undefined
        ? `Through as ${won[1].toLowerCase()}, ${nationName(mine)} will be at ${name} ${t.year}.`
        : `${nationName(mine)} finished outside the places in the qualifiers, and will not be at ${name} ${t.year}.`,
      from: `${name} Qualifiers`,
      category: 'international',
    });
  }
}

/** The pool record a placing goes on: the better record, the better place. */
function poolRow(t: Tournament, nation: number): LeagueTableRow {
  for (const p of t.pools) {
    const row = poolTable(t, p).find((r) => r.clubId === nation);
    if (row !== undefined) return row;
  }
  return newTableRow(nation);
}

/** The final: medals, placings, the MVP, the record book — and everyone home. */
function finish(world: World, t: Tournament, final: IntlMatch, bronze: IntlMatch | undefined): void {
  const store = world.players;
  const podium = [winnerOf(final), loserOf(final)];
  if (bronze !== undefined) podium.push(winnerOf(bronze), loserOf(bronze));
  // Everyone else: the further they got, the higher — then on their pool record.
  const exit = new Map<number, number>();
  for (const m of t.matches) {
    if (m.round < 0 || !m.played || m.bronze) continue;
    exit.set(loserOf(m), m.round);
  }
  const rest = t.teams.filter((n) => !podium.includes(n))
    .sort((a, b) => (exit.get(b) ?? -1) - (exit.get(a) ?? -1) || compareTableRows(poolRow(t, a), poolRow(t, b)));
  t.placings = [...podium, ...rest];

  // MVP: the best rating over the tournament in the champions' squad.
  let mvp = -1;
  let best = 0;
  for (const p of squadOf(t, podium[0])) {
    const s = t.stats.get(p);
    if (s === undefined || s[0] < 3) continue;
    const avg = s[2] / s[0];
    if (avg > best) {
      best = avg;
      mvp = p;
    }
  }
  t.mvp = mvp;
  t.status = 'done';

  // A friendly tournament: the trophy for the friendly cabinet — no title, no medal, no name made.
  if (t.cup !== undefined) {
    for (const n of t.teams) release(world, t, n);
    (world.preseasonCups ??= { cups: [], nextId: 0, invites: [], nextInviteId: 0, trophies: [], fixtureCup: {} })
      .trophies.push({ name: t.name, year: t.year, season: t.season, nation: podium[0], prize: 0 });
    const score = `${Math.max(final.homeSets, final.awaySets)}-${Math.min(final.homeSets, final.awaySets)}`;
    postNews(world, {
      kind: 'result',
      headline: `${nationName(podium[0])} win the ${t.name}`,
      body: `${nationName(podium[0])} beat ${nationName(podium[1])} ${score} in the final of the ${t.name}, a friendly tournament.` +
        `${podium[2] !== undefined ? ` ${nationName(podium[2])} finished third.` : ''}`,
      nation: podium[0],
      competitionId: t.competitionId,
      fans: { story: 'nationMatch', nation: podium[0], otherNation: podium[1], score },
    });
    const mine = userNation(world);
    const place = t.placings.indexOf(mine);
    if (place >= 0) {
      postMessage(world, {
        subject: place === 0 ? `Winners of the ${t.name}` : `The ${t.name}: ${ordinal(place + 1)}`,
        body: place === 0
          ? `${nationName(mine)} beat ${nationName(podium[1])} ${score} in the final and lift the ${t.name}, a friendly trophy for the cabinet. It counts for nothing else.`
          : `${nationName(mine)} finished ${ordinal(place + 1)} in the ${t.name}. ${nationName(podium[0])} took the trophy, beating ${nationName(podium[1])} ${score} in the final.`,
        from: `${nationName(baseNation(t.host))} federation`,
        category: 'international',
        aboutNation: t.host,
      });
    }
    return;
  }

  const team = teamOf(world, podium[0]);
  if (team !== undefined) {
    if (t.kind === 'olympics') team.olympicGolds++;
    else if (t.kind === 'worlds') team.worldTitles++;
    else if (t.kind === 'continental') team.continentalTitles = (team.continentalTitles ?? 0) + 1;
    else team.nationsLeagueTitles = (team.nationsLeagueTitles ?? 0) + 1;
  }
  const comp = world.competitions[t.competitionId];
  if (comp !== undefined) comp.champion = podium[0];

  // Medals: pride, and a name that travels — a youth medal less far.
  const medal = t.youth !== undefined ? [1.03, 1.015, 1.015] : [1.08, 1.04, 1.04];
  podium.slice(0, 3).forEach((n, i) => {
    for (const p of squadOf(t, n)) {
      store.morale[p] = Math.min(100, store.morale[p] + (i === 0 ? 12 : 6));
      store.reputation[p] = Math.min(10000, Math.round(store.reputation[p] * medal[i] + (p === mvp ? 400 : 0)));
    }
  });
  // The manager's name, if his nation did well.
  const mine = userNation(world);
  const place = t.placings.indexOf(mine);
  if (place >= 0 && place < 3) {
    const lift = t.youth !== undefined ? (place === 0 ? 1.03 : 1.015) : place === 0 ? 1.06 : 1.03;
    world.career.reputation = Math.min(10000, Math.round(world.career.reputation * lift + (t.youth !== undefined ? 20 : 50)));
    // A medal of his own, for the record — and his achievements (achievements.ts). A senior one.
    if (t.kind !== 'qualifier' && t.kind !== 'friendly' && t.youth === undefined) {
      (world.career.nationalMedals ??= []).push({ nation: mine, kind: t.kind, year: t.year, place });
    }
  }

  internationals(world).history.push({
    name: t.name,
    kind: t.kind,
    confederation: t.confederation,
    year: t.year,
    podium: podium.slice(0, 4),
    placings: [...t.placings],
    mvp,
    medallists: podium.slice(0, 3).map((n) => [n, [...squadOf(t, n)]]),
    ...(t.youth !== undefined ? { youth: t.youth } : {}),
  });
  if (t.kind === 'nationsLeague') turnOverNationsLeague(world, t);
  for (const n of t.teams) release(world, t, n);
  // A youth title makes the paper when the manager's side was in it; his club's players hear in the inbox as they come home.
  if (t.youth !== undefined) {
    if (!t.teams.includes(userNation(world))) {
      judgeCoaches(world, t);
      return;
    }
  }

  const score = `${Math.max(final.homeSets, final.awaySets)}-${Math.min(final.homeSets, final.awaySets)}`;
  postNews(world, {
    kind: 'title',
    headline: `${nationName(podium[0])} are ${championsTitle(t)}`,
    body: `${nationName(podium[0])} beat ${nationName(podium[1])} ${score} in the final of the ${t.name}` +
      `${t.host >= 0 ? `, played in ${nationName(baseNation(t.host))}` : ''}.` +
      `${podium[2] !== undefined ? ` ${nationName(podium[2])} took bronze, beating ${nationName(podium[3])}.` : ''}` +
      `${mvp >= 0 ? ` ${store.fullName(mvp)} was named the tournament's Most Valuable Player.` : ''}`,
    nation: podium[0],
    playerIdx: mvp >= 0 ? mvp : undefined,
    competitionId: t.competitionId,
    fans: { story: 'nationTitle', nation: podium[0], otherNation: podium[1], player: mvp >= 0 ? mvp : undefined },
  });
  judgeCoaches(world, t);
}

/** The Nations League's last-placed nation goes down; the best-ranked nation outside comes up. */
function turnOverNationsLeague(world: World, t: Tournament): void {
  const I = internationals(world);
  const down = t.placings[t.placings.length - 1];
  const stay = t.teams.filter((n) => n !== down);
  const up = rankedNations(world).find((n) => !t.teams.includes(n));
  I.vnl = up !== undefined ? [...stay, up] : stay;
  I.vnlPromoted = up;
  if (down === undefined || up === undefined) return;
  postNews(world, {
    kind: 'result',
    headline: `${nationName(down)} relegated from the Nations Cup`,
    body: `${nationName(down)} finished last in the ${t.name} and lose their place. ` +
      `${nationName(up)}, the best-ranked nation outside the league, take it next year.`,
    nation: down,
    competitionId: t.competitionId,
    fans: { story: 'qualified', nation: up, otherNation: down },
  });
}

// ---- National jobs ---------------------------------------------------------------------------

/** A nation's standing in the world, on the scale of a club's reputation (0-10000). */
export function nationStanding(world: World, nation: number): number {
  // A youth side's job is a step below its nation's — a way in for a coach making his name.
  if (isYouthSide(nation)) return Math.round(nationStanding(world, baseNation(nation)) * (sideAge(nation) === 21 ? 0.55 : 0.45));
  const rank = worldRanking(world).indexOf(nation);
  return Math.max(1500, 7500 - Math.max(0, rank) * 160);
}

/**
 * A career that begins at a national team, with or without a club: the
 * manager takes over the nation, and — if it is his first job of all — his
 * name starts where the nation's standing puts it, the way a club's does for
 * a club career.
 */
export function startNationalCareer(world: World, nation: number): void {
  if (world.career.jobs.length === 0 && world.userClubId < 0) {
    // His own name, if his background gave him one.
    const background = world.manager.background;
    world.career.reputation = background !== undefined
      ? Math.max(world.career.reputation, backgroundReputation(background))
      : Math.round(Math.max(600, nationStanding(world, nation) * 0.7));
  }
  appointNationalCoach(world, nation);
}

/** How likely a federation is to want the manager, 0-1: his name against its
 *  standing in the world — and a federation likes one of its own. */
export function nationalHiringChance(world: World, nation: number): number {
  const standing = nationStanding(world, nation);
  const own = nation === world.manager.nation ? 0.15 : 0;
  return Math.max(0.03, Math.min(0.95, 0.5 + own + (world.career.reputation - standing * 0.85) / 2200));
}

/** Always a few national jobs open, among the nations the manager could aspire to. */
function ensureVacancies(world: World, ranked: number[], rng: Rng): void {
  const I = internationals(world);
  const mine = userNation(world);
  const candidates = ranked.slice(4, 40).filter((n) => n !== mine && !I.vacancies.some((v) => v.nation === n));
  while (I.vacancies.filter((v) => !isYouthSide(v.nation)).length < MIN_VACANCIES && candidates.length > 0) {
    const n = candidates.splice(rng.int(0, candidates.length - 1), 1)[0];
    I.vacancies.push({ nation: n, since: world.day, fillsOn: world.day + VACANCY_DAYS });
  }
  // And a couple of youth sides, the U21s or the U19s of a nation in the top forty.
  const youth = ranked.slice(0, 40).flatMap((n) => [youthSide(n, 21), youthSide(n, 19)])
    .filter((n) => n !== mine && teamOf(world, n) !== undefined && !I.vacancies.some((v) => v.nation === n));
  while (I.vacancies.filter((v) => isYouthSide(v.nation)).length < MIN_YOUTH_VACANCIES && youth.length > 0) {
    // One of each age where it can be: the age with fewer jobs open goes first.
    const open = (age: YouthAge): number => I.vacancies.filter((v) => sideAge(v.nation) === age).length;
    const want: YouthAge = open(21) <= open(19) ? 21 : 19;
    const pool = youth.some((n) => sideAge(n) === want) ? youth.filter((n) => sideAge(n) === want) : youth;
    const n = pool[rng.int(0, pool.length - 1)];
    youth.splice(youth.indexOf(n), 1);
    I.vacancies.push({ nation: n, since: world.day, fillsOn: world.day + VACANCY_DAYS });
  }
}

/** Why the manager can't apply for a nation's job now, or null if he can. */
export function nationalApplicationBlock(world: World, nation: number): string | null {
  const I = internationals(world);
  if (userNation(world) === nation) return `You already coach ${nationName(nation)}.`;
  if (!I.vacancies.some((v) => v.nation === nation)) return `${nationName(nation)} are not looking for a head coach.`;
  if (I.applications.some((a) => a.nation === nation)) return `You have applied, ${nationName(nation)} will answer soon.`;
  return null;
}

/** Apply for a national job; the federation answers within a week. Returns the answer day, or null. */
export function applyForNationalJob(world: World, nation: number): number | null {
  if (nationalApplicationBlock(world, nation) !== null) return null;
  const answerOn = world.day + world.rng.int(3, 7);
  internationals(world).applications.push({ nation, answerOn });
  return answerOn;
}

/** The manager takes over a nation — leaving the one he had, if any. */
export function appointNationalCoach(world: World, nation: number): void {
  const I = internationals(world);
  const old = userNation(world);
  if (old >= 0) leaveNationalJob(world, false);
  world.career.nationalTeam = nation;
  ensureManagerAttributes(world);
  (world.career.nationalJobs ??= []).push({ nation, startDay: world.day, endDay: -1 });
  const team = teamOf(world, nation);
  if (team !== undefined) team.managedByUser = true;
  I.vacancies = I.vacancies.filter((v) => v.nation !== nation);
  I.applications = I.applications.filter((a) => a.nation !== nation);
  I.offers = I.offers.filter((o) => o.nation !== nation);
  const next = nextTournamentFor(world, nation);
  postMessage(world, {
    subject: `You are the new head coach of ${nationName(nation)}`,
    body: `The ${nationName(nation)} Volleyball Federation has appointed you head coach of the national team` +
      `${world.userClubId >= 0 ? `, alongside your job at ${world.clubs[world.userClubId]?.name ?? 'your club'}` : ''}. ` +
      (next !== undefined
        ? `Your first tournament is the ${next.name}, and your fourteen are due by ${dateLabel(world, next.callUpDay)}. ` +
          'A week before, the federation will send you the players to choose from, you name the squad in that message.'
        : 'Your nation has no tournament coming up just yet.'),
    from: `${nationName(nation)} Volleyball Federation`,
    category: 'career',
  });
  askForSquad(world);
  postNews(world, {
    kind: 'coach',
    headline: `${nationName(nation)} appoint ${world.manager.firstName} ${world.manager.lastName}`,
    body: `${world.manager.firstName} ${world.manager.lastName} is the new head coach of the ${nationName(nation)} national team.`,
    nation,
    fans: { story: 'nationCoachIn', nation },
  });
}

/** The manager leaves his national job — by choice, or the federation's. */
export function leaveNationalJob(world: World, sacked: boolean, why = ''): void {
  const nation = userNation(world);
  if (nation < 0) return;
  const I = internationals(world);
  const team = teamOf(world, nation);
  if (team !== undefined) team.managedByUser = false;
  world.career.nationalTeam = undefined;
  const spell = world.career.nationalJobs?.find((j) => j.nation === nation && j.endDay < 0);
  if (spell !== undefined) {
    spell.endDay = world.day;
    spell.exit = sacked ? 'sacked' : 'resigned';
  }
  // His last squad has its say.
  world.career.reputation = Math.round(world.career.reputation * nationalDepartureReactions(world, nation, sacked));
  I.chosen = null;
  // The national team's press have nobody to ask now; the club's still wait.
  world.pendingInterviews = world.pendingInterviews.filter((s) => s.national === undefined);
  I.vacancies.push({ nation, since: world.day, fillsOn: world.day + VACANCY_DAYS });
  if (sacked) {
    world.career.reputation = Math.round(world.career.reputation * 0.95);
    postMessage(world, {
      subject: `${nationName(nation)} relieve you of your duties`,
      body: `The ${nationName(nation)} Volleyball Federation has decided to make a change. ${why}`.trim(),
      from: `${nationName(nation)} Volleyball Federation`,
      category: 'career',
    });
  }
  postNews(world, {
    kind: 'coach',
    headline: sacked
      ? `${nationName(nation)} part company with ${world.manager.firstName} ${world.manager.lastName}`
      : `${world.manager.firstName} ${world.manager.lastName} steps down as ${nationName(nation)} coach`,
    body: `The ${nationName(nation)} national team is looking for a new head coach.`,
    nation,
    fans: { story: 'nationCoachOut', nation },
  });
}

// ---- A nation's record ---------------------------------------------------------------

/** A nation's matches won and lost between two days (`to` -1: to date), and the tournaments it won in them. */
export function nationalRecord(world: World, nation: number, from: number, to: number): {
  won: number; lost: number; titles: Array<{ competitionId: number; year: number; name: string }>;
} {
  let won = 0;
  let lost = 0;
  const titles: Array<{ competitionId: number; year: number; name: string }> = [];
  const within = (day: number): boolean => day >= from && (to < 0 || day <= to);
  for (const t of world.internationals?.tournaments ?? []) {
    let last = -1;
    for (const m of t.matches) {
      if (!m.played) continue;
      last = Math.max(last, m.day);
      if ((m.home !== nation && m.away !== nation) || !within(m.day)) continue;
      if ((m.home === nation) === (m.homeSets > m.awaySets)) won++;
      else lost++;
    }
    if (t.status === 'done' && t.placings[0] === nation && last >= 0 && within(last)) {
      titles.push({ competitionId: t.competitionId, year: t.year, name: t.name });
    }
  }
  return { won, lost, titles };
}

/** Every tournament a nation has been drawn in, the latest first, with where it finished (0 while it is still on). */
export function nationTournaments(world: World, nation: number): Array<{ t: Tournament; place: number }> {
  return (world.internationals?.tournaments ?? [])
    .filter((t) => t.teams.includes(nation))
    .sort((a, b) => b.startDay - a.startDay)
    .map((t) => ({ t, place: t.status === 'done' ? t.placings.indexOf(nation) + 1 : 0 }));
}

/** A nation's latest results, newest first. */
export function nationResults(world: World, nation: number, limit: number): Array<{ t: Tournament; m: IntlMatch }> {
  const out: Array<{ t: Tournament; m: IntlMatch }> = [];
  for (const t of world.internationals?.tournaments ?? []) {
    for (const m of t.matches) if (m.played && (m.home === nation || m.away === nation)) out.push({ t, m });
  }
  return out.sort((a, b) => b.m.day - a.m.day).slice(0, limit);
}

/** After a tournament: coaches whose nation finished far below where it was seeded are in trouble. */
function judgeCoaches(world: World, t: Tournament): void {
  const I = internationals(world);
  const mine = userNation(world);
  const rng = new Rng(`judge:${world.seed}:${t.id}`);
  t.teams.forEach((n, seed) => {
    const place = t.placings.indexOf(n);
    if (place - seed < DISAPPOINTMENT || seed > 11) return;
    if (n === mine) {
      if (rng.chance(0.4)) {
        leaveNationalJob(world, true, `Seeded ${ordinal(seed + 1)}, the team finished ${ordinal(place + 1)} at the ${t.name}.`);
      }
    } else if (!I.vacancies.some((v) => v.nation === n) && rng.chance(0.3)) {
      I.vacancies.push({ nation: n, since: world.day, fillsOn: world.day + VACANCY_DAYS });
      if (t.youth !== undefined) return;
      postNews(world, {
        kind: 'coach',
        headline: `${nationName(n)} part company with their head coach`,
        body: `After a disappointing ${t.name}, seeded to go deep, out in ${ordinal(place + 1)} place, ` +
          `${nationName(n)} are looking for a new national team coach.`,
        nation: n,
        fans: { story: 'nationCoachOut', nation: n },
      });
    }
  });
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${s}`;
}

/** The job market's day: applications answered, vacancies filled once they have waited long enough. */
function nationalJobsDay(world: World): void {
  const I = internationals(world);
  I.offers = I.offers.filter((o) => o.expiresOn >= world.day);
  for (const a of [...I.applications]) {
    if (a.answerOn > world.day) continue;
    I.applications = I.applications.filter((x) => x !== a);
    const open = I.vacancies.some((v) => v.nation === a.nation);
    // Not looking for a coach: only his word that he is interested reaches them.
    if (!open && a.interest !== true) continue;
    if (userNation(world) === a.nation) continue;
    if (world.rng.chance(nationalHiringChance(world, a.nation) * (open ? 1 : OCCUPIED_POST))) {
      offerNationalJob(world, a.nation, true);
    } else {
      postMessage(world, {
        subject: `${nationName(a.nation)}: thank you for your ${a.interest === true ? 'interest' : 'application'}`,
        body: open
          ? `The ${nationName(a.nation)} Volleyball Federation has decided to look elsewhere for its head coach.`
          : `The ${nationName(a.nation)} Volleyball Federation thanks you for getting in touch, but is happy with its head coach, ${nationalCoachName(world, a.nation) ?? 'as things stand'}.`,
        from: `${nationName(a.nation)} Volleyball Federation`,
        category: 'career',
      });
    }
  }
  nationalApproaches(world);
  nationalContractDay(world);
  for (const v of [...I.vacancies]) {
    if (v.fillsOn > world.day || I.applications.some((a) => a.nation === v.nation)) continue;
    if (I.offers.some((o) => o.nation === v.nation)) continue;
    I.vacancies = I.vacancies.filter((x) => x !== v);
    (I.coachTurns ??= {})[v.nation] = (I.coachTurns[v.nation] ?? 0) + 1;
    if (isYouthSide(v.nation)) continue;
    postNews(world, {
      kind: 'coach',
      headline: `${nationName(v.nation)} name ${nationalCoachName(world, v.nation)} as national team coach`,
      body: `The ${nationName(v.nation)} Volleyball Federation has filled the head coach's job.`,
      nation: v.nation,
      fans: { story: 'nationCoachIn', nation: v.nation },
    });
  }
}

/** How long a federation's offer stands. */
const NATIONAL_OFFER_DAYS = 10;
/** A federation approaches him at most this often. */
const NATIONAL_APPROACH_GAP = 56;

/** A federation offers the manager its job — in the inbox, to accept or turn down. */
export function offerNationalJob(world: World, nation: number, applied: boolean): NationalOffer {
  const I = internationals(world);
  const opening = openingTerms(world, nation);
  const offer: NationalOffer = {
    id: I.nextOfferId++, nation, madeOn: world.day, expiresOn: world.day + NATIONAL_OFFER_DAYS, applied,
    terms: opening.terms, ceiling: opening.ceiling, rounds: 0,
  };
  I.offers.push(offer);
  // The job isn't open: they would be parting with the man they have.
  const sitting = I.vacancies.some((v) => v.nation === nation) ? null : nationalCoachName(world, nation);
  const next = nextTournamentFor(world, nation);
  const rank = sideRank(world, nation);
  const club = world.userClubId >= 0 ? world.clubs[world.userClubId] : undefined;
  postMessage(world, {
    subject: applied ? `${nationName(nation)} offer you the national team job` : `${nationName(nation)} want you as their head coach`,
    body: (applied
      ? `The ${nationName(nation)} Volleyball Federation has considered your approach and would like you to coach the national team${sitting !== null ? `, in place of ${sitting}` : ''}.`
      : `The ${nationName(nation)} Volleyball Federation is looking for a head coach for the national team, and would like it to be you.`) +
      ` ${nationName(nation)} are ${ordinal(rank)} in the ${isYouthSide(nation) ? `U${sideAge(nation)} ranking` : 'world ranking'}` +
      `${next !== undefined ? `, and their next tournament is the ${next.name}, starting on ${dateLabel(world, next.startDay)}` : ''}.` +
      `${club !== undefined ? ` The job goes alongside your work at ${club.name}.` : ''}` +
      `${userNation(world) >= 0 ? ` Accepting it means leaving ${nationName(userNation(world))}.` : ''}` +
      ` They offer ${euros(opening.terms.wage)} a season, until June ${world.startYear + opening.terms.untilSeason + 1}, you can sign, negotiate or decline.` +
      ` The offer stands until ${dateLabel(world, offer.expiresOn)}.`,
    from: `${nationName(nation)} Volleyball Federation`,
    nationalOffer: { id: offer.id, nation },
    category: 'career',
  });
  return offer;
}

/** The manager takes a federation's offer. False if it has lapsed. */
export function acceptNationalOffer(world: World, offerId: number): boolean {
  const I = internationals(world);
  const offer = I.offers.find((o) => o.id === offerId);
  if (offer === undefined) return false;
  I.offers = I.offers.filter((o) => o !== offer);
  const terms = nationalOfferTerms(world, offer);
  // The job wasn't open: its coach makes way, and the papers have it.
  const sitting = I.vacancies.some((v) => v.nation === offer.nation) ? null : nationalCoachName(world, offer.nation);
  appointNationalCoach(world, offer.nation);
  const job = world.career.nationalJobs?.find((j) => j.nation === offer.nation && j.endDay < 0);
  if (job !== undefined) job.contract = { ...terms };
  if (sitting !== null) {
    postNews(world, {
      kind: 'coach',
      headline: `${nationName(offer.nation)} replace ${sitting} with ${world.manager.firstName} ${world.manager.lastName}`,
      body: `The ${nationName(offer.nation)} Volleyball Federation has made a change at the top of its national team.`,
      nation: offer.nation,
      fans: { story: 'nationCoachIn', nation: offer.nation },
    });
  }
  return true;
}

/** The manager turns a federation down; it looks elsewhere, and soon. */
export function declineNationalOffer(world: World, offerId: number): void {
  const I = internationals(world);
  const offer = I.offers.find((o) => o.id === offerId);
  if (offer === undefined) return;
  I.offers = I.offers.filter((o) => o !== offer);
  const v = I.vacancies.find((x) => x.nation === offer.nation);
  if (v !== undefined) v.fillsOn = Math.min(v.fillsOn, world.day + 7);
}

/**
 * Federations looking for a coach call the manager when his name fits theirs:
 * one that would be keen to have him, now and then — or, if he already has a
 * nation, one well above it in the world.
 */
function nationalApproaches(world: World): void {
  const I = internationals(world);
  if (world.day % 7 !== 5 || I.offers.length > 0) return;
  if (I.lastApproach >= 0 && world.day - I.lastApproach < NATIONAL_APPROACH_GAP) return;
  const mine = userNation(world);
  const ranking = worldRanking(world);
  const rng = new Rng(`napp:${world.seed}:${world.day}`);
  // A youth job is offered to a manager without a national team; a senior job to one coaching a youth side,
  // or one well above his nation.
  const candidates = I.vacancies
    .map((v) => v.nation)
    .filter((n) => !I.applications.some((a) => a.nation === n) && nationalHiringChance(world, n) >= 0.55)
    .filter((n) => mine < 0 || (!isYouthSide(n) && (isYouthSide(mine) || ranking.indexOf(n) + 8 <= ranking.indexOf(mine))));
  for (const n of candidates) {
    if (!rng.chance(mine < 0 ? 0.12 : 0.05)) continue;
    offerNationalJob(world, n, false);
    I.lastApproach = world.day;
    return;
  }
}

// ---- National coaches, interest and contracts ------------------------------------------------

/** Who coaches a nation: the manager, a coach of its own — named for the nation, and a new name each time the job changes hands — or, with the job open, nobody. */
export function nationalCoachName(world: World, nation: number): string | null {
  if (userNation(world) === nation) return `${world.manager.firstName} ${world.manager.lastName}`;
  const I = internationals(world);
  if (I.vacancies.some((v) => v.nation === nation)) return null;
  // A real-data world: the real coach, until the job first changes hands.
  const real = world.realNationalCoaches?.[nation];
  if (real !== undefined && (I.coachTurns?.[nation] ?? 0) === 0) return real;
  const rng = new Rng(`ncoach:${world.seed}:${nation}:${I.coachTurns?.[nation] ?? 0}`);
  const bank = bankFor(NATIONS[baseNation(nation)]?.nameGroup ?? '');
  return `${rng.pick(bank.first)} ${rng.pick(bank.last)}`;
}

/** How long before a federation will hear from the manager again. */
const INTEREST_GAP = 90;
/** A federation with a coach is this much less ready to make a change than one looking for one. */
const OCCUPIED_POST = 0.5;

/** Why the manager can't tell a federation he is interested now, or null if he can. */
export function nationalInterestBlock(world: World, nation: number): string | null {
  const I = internationals(world);
  if (userNation(world) === nation) return `You already coach ${nationName(nation)}.`;
  if (I.offers.some((o) => o.nation === nation)) return `${nationName(nation)} have made you an offer, it is in your inbox.`;
  if (I.applications.some((a) => a.nation === nation)) return `${nationName(nation)} will answer soon.`;
  const asked = I.interestAsked?.[nation];
  if (asked !== undefined && world.day - asked < INTEREST_GAP) return `You spoke to ${nationName(nation)} recently, give it a while.`;
  return null;
}

/** Tell a federation the manager would like its job — open or not. It answers within a week. Returns the answer day, or null. */
export function expressNationalInterest(world: World, nation: number): number | null {
  if (nationalInterestBlock(world, nation) !== null) return null;
  const I = internationals(world);
  (I.interestAsked ??= {})[nation] = world.day;
  const answerOn = world.day + world.rng.int(3, 7);
  I.applications.push({ nation, answerOn, interest: true });
  return answerOn;
}

/** What a federation opens with: more the higher it stands in the world and the bigger his name, for two seasons or so. */
function openingTerms(world: World, nation: number): { terms: ManagerContract; ceiling: number } {
  const rank = Math.max(0, worldRanking(world).indexOf(baseNation(nation)));
  const standing = Math.pow(Math.max(0, 1 - rank / 50), 1.5);
  const name = 0.8 + (world.career.reputation / 10000) * 0.6;
  // A youth side pays a good deal less than the seniors.
  const scale = isYouthSide(nation) ? (sideAge(nation) === 21 ? 0.4 : 0.3) : 1;
  const wage = Math.round(((60_000 + 340_000 * standing) * name * scale) / 1000) * 1000;
  const ceiling = Math.round((wage * (1.2 + 0.4 * nationalHiringChance(world, nation))) / 1000) * 1000;
  // This season counts only if most of it is still to run.
  const untilSeason = world.season + (world.day % DAYS_PER_SEASON > 180 ? 2 : 1);
  return { terms: { wage, untilSeason }, ceiling };
}

/** An offer's terms — an offer from before they were kept gets them now. */
export function nationalOfferTerms(world: World, offer: NationalOffer): ManagerContract {
  if (offer.terms === undefined) {
    const { terms, ceiling } = openingTerms(world, offer.nation);
    offer.terms = terms;
    offer.ceiling = ceiling;
  }
  return offer.terms;
}

/** The longest a federation signs a coach for, in seasons: longer the keener it is. */
export function nationalLongestTerm(world: World, nation: number): number {
  return nationalHiringChance(world, nation) >= 0.5 ? 4 : 3;
}

/** A federation's answer to the manager's counter-offer. */
export interface NationalCounter {
  outcome: 'agreed' | 'counter' | 'final' | 'withdrawn';
  text: string;
}

/**
 * The manager's terms put to a federation. Within what it can pay, it agrees;
 * beyond that it comes part of the way, and after a couple of rounds has said
 * its last word. Far beyond it, more than once, and it walks away.
 */
export function counterNationalOffer(world: World, offerId: number, wage: number, untilSeason: number): NationalCounter {
  const I = internationals(world);
  const offer = I.offers.find((o) => o.id === offerId);
  if (offer === undefined) return { outcome: 'withdrawn', text: 'That offer has lapsed.' };
  const terms = nationalOfferTerms(world, offer);
  const ceiling = offer.ceiling ?? terms.wage;
  const fed = `The ${nationName(offer.nation)} Volleyball Federation`;
  offer.rounds = (offer.rounds ?? 0) + 1;
  const longest = world.season + nationalLongestTerm(world, offer.nation) - 1;
  const until = Math.max(world.season, Math.min(untilSeason, longest));
  const year = (s: number): number => world.startYear + s + 1;
  const shorter = until < untilSeason ? ` It will sign you until June ${year(until)} at the longest.` : '';
  if (wage <= ceiling) {
    offer.terms = { wage, untilSeason: until };
    return { outcome: 'agreed', text: `${fed} agrees: ${euros(wage)} a season, until June ${year(until)}.${shorter} Sign when you are ready.` };
  }
  if (wage > ceiling * 1.6 && offer.rounds >= 2) {
    declineNationalOffer(world, offerId);
    return { outcome: 'withdrawn', text: `${fed} has withdrawn its offer: it feels the two of you are too far apart.` };
  }
  if (offer.rounds >= 3) {
    offer.terms = { wage: ceiling, untilSeason: until };
    return { outcome: 'final', text: `${fed} says this is its last word: ${euros(ceiling)} a season, until June ${year(until)}.${shorter}` };
  }
  const moved = Math.round((terms.wage + (ceiling - terms.wage) * 0.6) / 1000) * 1000;
  offer.terms = { wage: Math.max(terms.wage, moved), untilSeason: until };
  return { outcome: 'counter', text: `${fed} can't go that far, but comes up to ${euros(offer.terms.wage)} a season, until June ${year(until)}.${shorter}` };
}

/** Matches a federation wants to see before it talks about a new contract. */
const NATIONAL_ASK_MIN_MATCHES = 5;

/** Why the manager can't ask his federation for a new contract now, or null when he can. */
export function nationalContractAskBlock(world: World): string | null {
  const nation = userNation(world);
  const job = world.career.nationalJobs?.find((j) => j.nation === nation && j.endDay < 0);
  if (nation < 0 || job === undefined || job.contract === undefined) return 'You have no national contract';
  if (job.askedSeason === world.season) return 'You have asked the federation once this season already';
  const { won, lost } = nationalRecord(world, nation, job.startDay, -1);
  if (won + lost < NATIONAL_ASK_MIN_MATCHES) return `Too early: the federation wants to see ${NATIONAL_ASK_MIN_MATCHES} matches first`;
  return null;
}

/**
 * Ask the federation for a new contract, once a season: on a winning record it
 * offers two more years and a little more money, on an even one a year more as
 * he is, and otherwise it turns him down. The answer comes to the inbox too.
 */
export function askNationalContract(world: World): { ok: boolean; text: string } {
  const block = nationalContractAskBlock(world);
  if (block !== null) return { ok: false, text: block };
  const nation = userNation(world);
  const job = world.career.nationalJobs!.find((j) => j.nation === nation && j.endDay < 0)!;
  const c = job.contract!;
  job.askedSeason = world.season;
  const { won, lost } = nationalRecord(world, nation, job.startDay, -1);
  const rate = won / Math.max(1, won + lost);
  const from = `${nationName(nation)} Volleyball Federation`;
  const year = (season: number): number => world.startYear + season + 1;
  let text: string;
  let ok = true;
  if (rate >= 0.6) {
    job.contract = { wage: Math.round((c.wage * 1.1) / 1000) * 1000, untilSeason: Math.max(c.untilSeason, world.season) + 2 };
    text = `The federation agrees: ${euros(job.contract.wage)} a season, until June ${year(job.contract.untilSeason)}.`;
  } else if (rate >= 0.5) {
    job.contract = { wage: c.wage, untilSeason: Math.max(c.untilSeason, world.season) + 1 };
    text = `The federation offers a year more on the same terms: ${euros(job.contract.wage)} a season, until June ${year(job.contract.untilSeason)}.`;
  } else {
    ok = false;
    text = `The federation will not talk about a new contract on ${won} wins and ${lost} defeats. Your deal runs until June ${year(c.untilSeason)}.`;
  }
  postMessage(world, { subject: `${nationName(nation)}: your contract`, body: text, from, category: 'career' });
  return { ok, text };
}

/** His national contract running out as a new season starts: results earn him another two years; without them, the job ends. */
function nationalContractDay(world: World): void {
  const nation = userNation(world);
  if (nation < 0) return;
  const job = world.career.nationalJobs?.find((j) => j.nation === nation && j.endDay < 0);
  const c = job?.contract;
  if (job === undefined || c === undefined || c.untilSeason >= world.season) return;
  const { won, lost } = nationalRecord(world, nation, job.startDay, -1);
  const from = `${nationName(nation)} Volleyball Federation`;
  if (won + lost === 0 || won / (won + lost) >= 0.5) {
    job.contract = { wage: Math.round((c.wage * 1.05) / 1000) * 1000, untilSeason: world.season + 1 };
    postMessage(world, {
      subject: `${nationName(nation)} extend your contract`,
      body: `The federation is pleased with your work and has extended your contract: ${euros(job.contract.wage)} a season, until June ${world.startYear + job.contract.untilSeason + 1}.`,
      from,
      category: 'career',
    });
    return;
  }
  leaveNationalJob(world, false);
  postMessage(world, {
    subject: `${nationName(nation)} will not renew your contract`,
    body: `Your contract with the federation has run out, and it has decided not to renew it after ${won} wins and ${lost} defeats.`,
    from,
    category: 'career',
  });
}

// ---- What the manager hears, and the papers --------------------------------------------------

/** One of the manager's club players in one match, for the report. */
function playerLine(world: World, p: number, nation: number, m: IntlMatch, stats: Map<number, PlayerMatchStats>): IntlPlayerLine {
  const store = world.players;
  const s = stats.get(p);
  const base = { p, nation, mvp: m.mvp === p };
  if (s === undefined || !playedInMatch(s)) {
    return {
      ...base, absent: store.injuryDaysLeft[p] > 0 ? 'injured' : 'bench',
      rating: 0, points: 0, kills: 0, attacks: 0, aces: 0, blocks: 0, receptions: 0, goodReceptions: 0, digs: 0, assists: 0,
    };
  }
  const us = m.home === nation ? m.homeSets : m.awaySets;
  const them = m.home === nation ? m.awaySets : m.homeSets;
  return {
    ...base,
    rating: matchRating(s, store.position[p] as Position, us, them),
    points: s.attackKills + s.serveAces + s.blockPoints,
    kills: s.attackKills,
    attacks: s.attacksTotal,
    aces: s.serveAces,
    blocks: s.blockPoints,
    receptions: s.receptionsTotal,
    goodReceptions: s.receptionPerfect + s.receptionPositive,
    digs: s.digsTotal,
    assists: s.setAssists,
  };
}

/** A line of text for the same, for the message's preview. */
function lineText(world: World, l: IntlPlayerLine, m: IntlMatch): string {
  const name = world.players.fullName(l.p);
  const opp = m.home === l.nation ? m.away : m.home;
  const us = m.home === l.nation ? m.homeSets : m.awaySets;
  const them = m.home === l.nation ? m.awaySets : m.homeSets;
  const fixture = `${nationName(l.nation)} ${us}-${them} ${nationName(opp)} (${m.stage})`;
  if (l.absent === 'injured') return `• ${name}, ${fixture}: missed the match injured.`;
  if (l.absent === 'bench') return `• ${name}, ${fixture}: did not get on court.`;
  return `• ${name}, ${fixture}: played, ${l.points} point${l.points === 1 ? '' : 's'}, rating ${l.rating.toFixed(1)}` +
    `${l.mvp ? ', man of the match' : ''}.`;
}

/** The day's report on the manager's club players at a tournament. */
export function postMatchReport(world: World, t: Tournament, matches: IntlMatch[], stats: Map<number, PlayerMatchStats>): void {
  const cards: IntlMatchCard[] = [];
  const text: string[] = [];
  for (const m of matches) {
    const players: IntlPlayerLine[] = [];
    for (const nation of [m.home, m.away]) {
      for (const p of ours(world, squadOf(t, nation))) players.push(playerLine(world, p, nation, m, stats));
    }
    if (players.length === 0) continue;
    cards.push({
      stage: m.stage, home: m.home, away: m.away, homeSets: m.homeSets, awaySets: m.awaySets,
      setScores: m.setScores, mvp: m.mvp, players,
    });
    text.push(...players.map((l) => lineText(world, l, m)));
  }
  if (cards.length === 0) return;
  postMessage(world, {
    subject: `${t.name}: how your players got on`,
    body: `Today at the ${t.name}:\n${text.join('\n')}`,
    from: 'International Desk',
    playerIdx: cards[0].players[0].p,
    category: 'international',
    intl: { kind: 'matchday', tournamentId: t.id, tournament: t.name, matches: cards },
  });
}

/** How a nation's tournament ended, in words. */
function finishLine(t: Tournament, nation: number): string {
  const place = t.placings.indexOf(nation);
  if (place === 0) return `won gold, ${nationName(nation)} are ${championsTitle(t)}`;
  if (place === 1) return 'won silver';
  if (place === 2) return 'won bronze';
  if (place === 3) return 'finished fourth';
  const lost = t.matches.find((m) => m.round >= 0 && m.played && !m.bronze && loserOf(m) === nation);
  return lost !== undefined ? `went out in the ${lost.stage.toLowerCase()} to ${nationName(winnerOf(lost))}` : 'went out in the pools';
}

/** Players home today: how their tournament went. */
function homecoming(world: World, t: Tournament, nations: number[]): void {
  const store = world.players;
  const back = nations.flatMap((n) => ours(world, squadOf(t, n)).map((p) => [p, n] as const));
  if (back.length === 0) return;
  const lines: IntlTournamentLine[] = back.map(([p, n]) => {
    const s = t.stats.get(p);
    return {
      p, nation: n, apps: s?.[0] ?? 0, points: s?.[1] ?? 0, avg: s !== undefined && s[0] > 0 ? s[2] / s[0] : 0,
      mvps: s?.[3] ?? 0, place: t.placings.indexOf(n), finish: finishLine(t, n), tournamentMvp: t.mvp === p,
    };
  });
  const text = lines.map((l) => {
    const played = l.apps === 0 ? 'did not play a match'
      : `played ${l.apps} match${l.apps === 1 ? '' : 'es'}, ${l.points} points, average rating ${l.avg.toFixed(2)}`;
    return `• ${store.fullName(l.p)} (${nationName(l.nation)}) ${played}. ${nationName(l.nation)} ${l.finish}.` +
      `${l.tournamentMvp ? ' He was named the tournament\'s Most Valuable Player!' : ''}`;
  });
  const gold = back.find(([, n]) => t.placings[0] === n);
  postMessage(world, {
    subject: gold !== undefined
      ? `${store.fullName(gold[0])} is ${championsTitle(t).replace(/s$/, '')}!`
      : back.length === 1
        ? `${store.fullName(back[0][0])} returns from the ${t.name}`
        : `${back.length} players return from the ${t.name}`,
    body: `${back.length === 1 ? 'One of your players is' : 'Your players are'} back from the ${t.name} and available again:\n` +
      `${text.join('\n')}\nExpect them to need a few days to recover their condition.`,
    from: 'International Desk',
    playerIdx: back[0][0],
    category: 'international',
    intl: { kind: 'homecoming', tournamentId: t.id, tournament: t.name, lines },
  });
}

/** The papers: the tournament under way, and any shock along the way. */
function headlines(world: World, t: Tournament, today: IntlMatch[]): void {
  // The field by world ranking, best first.
  const points = (n: number): number => teamOf(world, n)?.rankingPoints ?? 0;
  const rank = [...t.teams].sort((a, b) => points(b) - points(a));
  // A youth tournament makes the paper with its champions and the manager's own matches only.
  const youth = t.youth !== undefined;
  if (world.day === t.startDay && !youth) {
    const favourites = rank.slice(0, 3).map(nationName);
    postNews(world, {
      kind: 'result',
      headline: `The ${t.name} gets under way${t.host >= 0 ? ` in ${nationName(baseNation(t.host))}` : ''}`,
      body: t.kind === 'qualifier'
        ? `${t.teams.length} nations in ${t.pools.length} pools of four, playing for ${t.places ?? 0} places, ` +
          `the top two in each pool and the best of the thirds go through. ` +
          `The world ranking makes ${favourites.join(', ')} the favourites.`
        : `${t.teams.length} nations, ${t.pools.length} pool${t.pools.length === 1 ? '' : 's'}, and one title. ` +
          `The world ranking makes ${favourites.join(', ')} the favourites` +
          `${t.host >= 0 ? `; ${nationName(baseNation(t.host))} have home advantage` : ''}.`,
      nation: t.host >= 0 ? t.host : -1,
      competitionId: t.competitionId,
      fans: { story: 'tournament', nation: t.host >= 0 ? t.host : undefined },
    });
  }
  // A shock: one of the favourites beaten by a side ranked well below it.
  const gap = Math.max(4, Math.round(t.teams.length / 3));
  for (const m of youth ? [] : today) {
    const w = winnerOf(m);
    const l = loserOf(m);
    const rw = rank.indexOf(w);
    const rl = rank.indexOf(l);
    if (rl > 3 || rw - rl < gap) continue;
    postNews(world, {
      kind: 'result',
      headline: `Shock at the ${shortName(t)}: ${nationName(w)} beat ${nationName(l)}`,
      body: `${nationName(w)} stunned ${nationName(l)} ${Math.max(m.homeSets, m.awaySets)}-${Math.min(m.homeSets, m.awaySets)} ` +
        `in the ${m.stage.toLowerCase()} of the ${t.name}.`,
      nation: w,
      competitionId: t.competitionId,
      fans: { story: 'nationShock', nation: w, otherNation: l },
    });
  }
  // The manager's own national team: every match makes the paper.
  const mine = userNation(world);
  if (mine < 0) return;
  for (const m of t.matches) {
    if (m.day !== world.day || !m.played || (m.home !== mine && m.away !== mine)) continue;
    const w = winnerOf(m);
    const l = loserOf(m);
    const score = `${Math.max(m.homeSets, m.awaySets)}-${Math.min(m.homeSets, m.awaySets)}`;
    const mvp = m.mvp >= 0 && world.players.isActive(m.mvp) ? m.mvp : -1;
    postNews(world, {
      kind: 'result',
      headline: `${nationName(w)} beat ${nationName(l)} ${score} at the ${shortName(t)}`,
      body: `${nationName(w)} beat ${nationName(l)} ${score} in the ${m.stage.toLowerCase()} of the ${t.name}.` +
        `${mvp >= 0 ? ` ${world.players.fullName(mvp)} was named player of the match.` : ''}`,
      nation: w,
      playerIdx: mvp >= 0 ? mvp : undefined,
      competitionId: t.competitionId,
      fans: { story: 'nationMatch', nation: w, otherNation: l, score, player: mvp >= 0 && playsFor(world, mvp) === w ? mvp : undefined },
    });
  }
}

/** The nation a player plays for, if he has played for one. */
function playsFor(world: World, p: number): number {
  return internationals(world).tiedTo.get(p) ?? -1;
}

// ---- Each day -----------------------------------------------------------------------------

/** The manager's national team's match today, still to be played — his to play live. */
export function userMatchToday(world: World): { t: Tournament; m: IntlMatch } | null {
  const nation = userNation(world);
  if (nation < 0 || world.internationals === undefined) return null;
  for (const t of world.internationals.tournaments) {
    if (t.status === 'planned' || t.status === 'done') continue;
    const m = t.matches.find((x) => x.day === world.day && !x.played && (x.home === nation || x.away === nation));
    if (m !== undefined) return { t, m };
  }
  return null;
}

/** A week before squads are due, the federation reminds the manager to name his. */
const SQUAD_REMINDER_DAYS = 7;

/**
 * A week before squads are due — or the day he takes over, if that is later —
 * the federation sends the manager the players to choose from: the message is
 * where he names his fourteen. Sent once a tournament; returns it, if there is one.
 */
export function askForSquad(world: World): GameMessage | undefined {
  const nation = userNation(world);
  const t = nation >= 0 ? nextTournamentFor(world, nation) : undefined;
  if (t === undefined || t.status !== 'planned' || world.day < t.callUpDay - SQUAD_REMINDER_DAYS) return undefined;
  const I = internationals(world);
  if (I.squadAsked.includes(t.id)) {
    return [...world.messages].reverse().find((m) => m.intl?.kind === 'squad' && m.intl.tournamentId === t.id);
  }
  I.squadAsked.push(t.id);
  return postMessage(world, {
    subject: `${nationName(nation)}: name your squad for the ${t.name}`,
    body: `The ${t.name} starts on ${dateLabel(world, t.startDay)}${t.host >= 0 ? ` in ${nationName(baseNation(t.host))}` : ''}, ` +
      `and the federation needs your fourteen by ${dateLabel(world, t.callUpDay)}. Here are the players you can call, ` +
      'two setters, two opposites, four outside hitters, four middles and two liberos is the usual shape. ' +
      'Until you confirm your squad, the day squads are due will wait for you.',
    from: `${nationName(nation)} Volleyball Federation`,
    category: 'international',
    intl: { kind: 'squad', tournamentId: t.id, tournament: t.name },
  });
}

/** The day's international business: squads named, matches played, rounds drawn, players home, jobs. */
export function internationalDay(world: World): void {
  ensureYouthTeams(world);
  planInternationals(world);
  const I = internationals(world);
  // A new world, or a save from before: each nation's core has played together before.
  if (world.nationalChemistry === undefined) {
    seedNationalChemistry(world, world.nationalTeams.map((team) => [team.nation, suggestSquad(world, team.nation)] as const));
  }
  askForSquad(world);
  // The seniors' squads first: on a day with both, a player called by both goes with the seniors.
  for (const t of I.tournaments) {
    if (t.youth === undefined && t.status === 'planned' && t.season === world.season && world.day >= t.callUpDay) callUp(world, t);
  }
  for (const t of I.tournaments) {
    // Last season's, if it is under way: the Nations League's finals are in the summer after the season it was drawn in.
    if (t.status === 'done' || (t.season !== world.season && (t.status === 'planned' || t.season < world.season - 1))) continue;
    if (t.status === 'planned') {
      if (world.day >= t.callUpDay) callUp(world, t);
      else continue;
    }
    if (t.status === 'called' && world.day >= t.startDay) t.status = 'pools';
    // A day together, training or playing: the squads still in it get to know each other.
    nationalCampDay(world, t);
    const outBefore = t.out.length;
    const today = t.matches.filter((m) => m.day === world.day && !m.played);
    const stats = new Map<number, PlayerMatchStats>();
    for (const m of today) for (const [p, s] of play(world, t, m)) stats.set(p, s);
    progress(world, t);
    if (today.length > 0) postMatchReport(world, t, today, stats);
    const goneHome = t.out.slice(outBefore);
    if (goneHome.length > 0) homecoming(world, t, goneHome);
    headlines(world, t, today);
  }
  nationalJobsDay(world);
}

/** The tournaments a day is part of — for the calendar. */
export function internationalNotes(world: World, day: number): Array<{ label: string; kind: 'intl' }> {
  const I = world.internationals;
  if (I === undefined) return [];
  const notes = new Map<string, string>();
  const continental = I.tournaments.filter((t) => t.kind === 'continental');
  for (const t of I.tournaments) {
    const many = continental.filter((x) => x.youth === t.youth).length > 1;
    const short = t.kind === 'continental' && many
      ? `${t.youth !== undefined ? `U${t.youth} c` : 'C'}ontinental championships` : shortName(t);
    if (day === t.callUpDay) notes.set(`${short}-call`, `${short}: squads named`);
    if (day === t.startDay) notes.set(`${short}-start`, `${short} begins`);
    if (day === t.knockoutDays[t.knockoutDays.length - 1]) notes.set(`${short}-final`, `${short} final`);
  }
  // The manager's own nation's matches.
  const mine = userNation(world);
  if (mine >= 0) {
    for (const t of I.tournaments) {
      for (const m of t.matches) {
        if (m.day !== day || (m.home !== mine && m.away !== mine)) continue;
        const opp = m.home === mine ? m.away : m.home;
        notes.set(`m${m.id}`, `${nationName(mine)} v ${nationName(opp)}`);
      }
    }
  }
  return [...notes.values()].map((label) => ({ label, kind: 'intl' as const }));
}
