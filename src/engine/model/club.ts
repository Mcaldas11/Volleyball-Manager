/**
 * Clubs, leagues and club finances.
 *
 * Volleyball economics are not football economics. Transfer fees are modest or
 * absent — most moves happen at contract expiry — and clubs live or die on
 * sponsorship and the wage bill. A club that overspends does not get bought
 * out by a new owner; it goes under, drops a division, or dissolves. That is
 * modelled here honestly, which is why a 500-seat arena is a real starting
 * point and a real constraint.
 */

import type { ArenaProject, FanRef } from '../world/supporters.ts';
import type { Owner, OwnerAsk, OwnerDemand } from '../world/owners.ts';
import type { Philosophy } from '../world/board.ts';
import type { Camp } from '../world/camp.ts';
import { defaultTactics, type Formation, type TeamTactics } from '../match/tactics.ts';
import type { SavedTactic } from './tacticSlots.ts';
import type { TacticRead } from './tacticRead.ts';
import type { TrainingPlan } from '../world/training.ts';
import type { SponsorDeal } from '../world/commercial.ts';
import type { FacilityKind, FacilityProject } from '../world/facilities.ts';
import type { GateRecord } from '../world/arena.ts';
import type { FanMoodEvent } from '../world/fanMood.ts';

export interface Finances {
  /** Cash in hand. Negative for long enough and the club is in trouble. */
  balance: number;
  /** Annual wage budget the board has sanctioned. */
  wageBudget: number;
  /** Available for transfer fees this window. */
  transferBudget: number;

  /** Income streams, per season. */
  sponsorshipIncome: number;
  ticketIncomePerMatch: number;
  merchandiseIncome: number;
  tvRightsIncome: number;
  prizeMoney: number;

  /** Costs, per season. */
  arenaMaintenance: number;
  travelCosts: number;
  medicalCosts: number;
  youthAcademyCosts: number;

  /** Running season totals, reset at the season rollover. */
  seasonIncome: number;
  seasonExpenditure: number;
  /** Appearance and title bonuses earned this season, paid with the wages. */
  bonuses?: number;

  /** Consecutive seasons finishing in the red. Three usually means the end. */
  seasonsInDebt: number;
}

export interface Club {
  id: number;
  name: string;
  shortName: string;
  nation: number;
  /** Division this club currently plays in, 1 = top flight. */
  tier: number;
  leagueId: number;

  /** 0-10000. Drives who will sign, sponsorship value, and media attention. */
  reputation: number;

  finances: Finances;

  arenaName: string;
  arenaCapacity: number;

  /** Facility quality, 1-20. */
  trainingFacilities: number;
  youthFacilities: number;
  medicalFacilities: number;
  /** Youth recruitment reach, 1-20. Drives the quality of the annual intake. */
  youthRecruitment: number;

  /** Player store indices. */
  players: number[];
  youthPlayers: number[];
  /** Staff ids. */
  staff: number[];

  tactics: TeamTactics;
  /** Preferred starting six, as player indices in rotational order. */
  preferredLineup: number[];
  /**
   * The system the manager picked that six for, by hand. Only then does a
   * player he put in another position's slot start there; otherwise — a
   * world-built six, or one from before he changed system — each slot goes to
   * a player of its own position.
   */
  preferredFormation?: Formation;
  /** The libero — with a second one named below, the reception libero. */
  preferredLibero: number;
  /** Optional second libero who replaces the first whenever the team serves,
   *  to dig rather than pass. -1 to play one libero throughout. */
  preferredDefensiveLibero: number;
  /** The reserves the manager names for a match ahead of anyone else, best
   *  first — the rest of the fourteen is picked for him. Absent: all picked. */
  preferredBench?: number[];
  /** The manager's saved tactics, up to three — see tacticSlots.ts. The loaded
   *  one is the fields above; absent until he first saves one. */
  tacticSlots?: SavedTactic[];
  /** Which saved tactic is loaded. */
  activeTactic?: number;
  /** What the opposition has learnt of the manager's tactics — see tacticRead.ts.
   *  Absent until his first match in charge. */
  tacticRead?: TacticRead;
  /** The manager's training plan — see training.ts. Absent until he first sets one. */
  training?: TrainingPlan;

  /** History. */
  titlesWon: number;
  seasonsInTopFlight: number;
  /** Board's expectation for this season, as a target league position. */
  boardExpectation: number;
  /** 0-100. Below ~25 and the manager is in danger — see career.ts. */
  boardConfidence: number;
  /** Absolute day the current head coach was appointed. */
  coachSince: number;
  /** The captain the manager picked — absent: the dressing room's first leader. See dressingRoom.ts. */
  captain?: number;
  /** His vice-captain: wears the armband when the captain goes. */
  viceCaptain?: number;
  /** Who owns the club, what he wants this season, and the manager's request for money — see owners.ts. */
  owner?: Owner;
  ownerDemand?: OwnerDemand;
  ownerAsk?: OwnerAsk;
  ownerRefusedUntil?: number;
  /** What the board say the club stands for this season, and when the manager last met them — see board.ts. */
  philosophy?: Philosophy;
  boardMeeting?: { last: number };
  /** The pre-season training camp booked — see camp.ts. */
  camp?: Camp;
  /** The club's colour and kit as designed in the editor — absent: made from its id (see ui/kits.ts). */
  kit?: ClubKit;
  /** A made-up side for a practice match — no league, no squad once it is over (see testMatch.ts). */
  exhibition?: boolean;
  /** The crest as designed in the editor — absent: the shield drawn in the club's colour (see ui/crest.tsx). */
  crest?: CrestDesign;
  /** Its following, and what it started at; a new stand being asked for or built — see supporters.ts. */
  fans?: number;
  fanRef?: FanRef;
  arenaProject?: ArenaProject;
  arenaRefusedUntil?: number;
  /** The city the club plays in, when the real data says so — see rivals.ts. Absent: read from its name. */
  city?: string;
  /** The arena's state, 0-100, and how the supporters feel, 0-100 — see arena.ts and fanMood.ts. Absent: worked out the first time. */
  arenaCondition?: number;
  fanMood?: number;
  /** The manager's club's home crowds, the latest last — and every club's season so far. See arena.ts. */
  gates?: GateRecord[];
  gateSeason?: { season: number; matches: number; crowd: number; best: number };
  /** The day the supporters' group last wrote to the manager, and what has moved them lately — see fanMood.ts. */
  fanNoteDay?: number;
  fanLog?: FanMoodEvent[];
  /** The manager's ticket price, a multiplier on the normal one — see commercial.ts. Absent: normal. */
  ticketPrice?: number;
  /** The sponsor signed for the season — see commercial.ts. */
  sponsor?: SponsorDeal;
  /** An under-21 side: the senior club it belongs to, by id. It signs no one older than 21, and its players move up at 22. */
  under21Of?: number;
  /** Affiliate clubs, by id — see affiliates.ts. */
  affiliates?: number[];
  /** An upgrade with the board, or being built — see facilities.ts. */
  facilityProject?: FacilityProject;
  /** Upgrades the board turned down, and the day each can be asked for again. */
  facilityRefused?: Partial<Record<FacilityKind, number>>;
}

export interface LeagueTableRow {
  clubId: number;
  played: number;
  won: number;
  lost: number;
  /** Volleyball league points: 3 for a 3-0/3-1 win, 2 for 3-2, 1 for a 2-3 loss. */
  points: number;
  setsFor: number;
  setsAgainst: number;
  pointsFor: number;
  pointsAgainst: number;
}

/** The shapes a crest or a competition's badge can take. */
export type CrestShape = 'shield' | 'round' | 'diamond' | 'hexagon' | 'square';
/** What is drawn across it. */
export type CrestPattern = 'plain' | 'stripes' | 'halves' | 'chevron' | 'sash' | 'ring';

/**
 * A crest or a league's badge as designed in the editor: a shape in two colours, a pattern, a few
 * letters — or a picture of the player's own (a small PNG as a data URL), which then stands for it all.
 */
export interface CrestDesign {
  shape: CrestShape;
  /** CSS colours, as #rrggbb. */
  primary: string;
  secondary: string;
  pattern: CrestPattern;
  /** Up to four letters across the middle; empty for none. */
  text: string;
  image?: string;
}

/** A club's colour, as a hue, and its kit, as CSS colours. */
export interface ClubKit {
  hue: number;
  shirt: string;
  shorts: string;
  libero: string;
}

export function newTableRow(clubId: number): LeagueTableRow {
  return {
    clubId, played: 0, won: 0, lost: 0, points: 0,
    setsFor: 0, setsAgainst: 0, pointsFor: 0, pointsAgainst: 0,
  };
}

/** Set ratio, the standard first tiebreaker in volleyball. */
export function setRatio(r: LeagueTableRow): number {
  return r.setsAgainst === 0 ? r.setsFor : r.setsFor / r.setsAgainst;
}

export function pointRatio(r: LeagueTableRow): number {
  return r.pointsAgainst === 0 ? r.pointsFor : r.pointsFor / r.pointsAgainst;
}

/**
 * Standings order: league points, then set ratio, then point ratio. This is
 * the FIVB ordering used by essentially every domestic league.
 */
export function compareTableRows(a: LeagueTableRow, b: LeagueTableRow): number {
  if (b.points !== a.points) return b.points - a.points;
  if (b.won !== a.won) return b.won - a.won;
  const sr = setRatio(b) - setRatio(a);
  if (Math.abs(sr) > 1e-9) return sr;
  return pointRatio(b) - pointRatio(a);
}

/**
 * Award league points for a finished match, using the 3/2/1/0 system that is
 * standard in professional volleyball: a 3-2 win is worth less than a 3-0, and
 * losing 2-3 still earns a point.
 */
export function awardLeaguePoints(_winnerSets: number, loserSets: number): [number, number] {
  if (loserSets <= 1) return [3, 0];
  return [2, 1];
}

/** The income a squad of up to twenty is paid for from, against the fourteen it once was. */
const SQUAD_INCOME = 1.06;

/** What sponsors pay a club of this standing in a season. Success compounds, decline bites. */
export function sponsorshipFor(reputation: number): number {
  return Math.round((180_000 + Math.pow(reputation / 10000, 2.1) * 6_500_000) * SQUAD_INCOME);
}

/** What television pays a club of this standing in a season. */
export function tvRightsFor(reputation: number): number {
  return Math.round(Math.pow(reputation / 10000, 2.6) * 2_800_000 * SQUAD_INCOME);
}

/**
 * What a full house pays, per seat, against the club's standing. The season's
 * books once counted gate receipts (and prize money, and travel) twice; with
 * that put right, the gate pays what the economy was balanced on — the same
 * clubs stay afloat, the same few go under.
 */
const GATE_YIELD = 1.3;
/** Saves from before had their gates set at 0.72 a seat: this brings them up. */
export const GATE_RESCALE = GATE_YIELD / 0.72;

export function newFinances(reputation: number, arenaCapacity: number): Finances {
  const scale = reputation / 10000;
  const sponsorship = sponsorshipFor(reputation);
  const tv = tvRightsFor(reputation);
  return {
    balance: Math.round(sponsorship * 0.35),
    wageBudget: Math.round(sponsorship * 0.64 + tv * 0.62),
    transferBudget: Math.round(sponsorship * 0.08),
    sponsorshipIncome: sponsorship,
    ticketIncomePerMatch: Math.round(arenaCapacity * (6 + scale * 26) * GATE_YIELD),
    merchandiseIncome: Math.round(Math.pow(scale, 2) * 900_000),
    tvRightsIncome: tv,
    prizeMoney: 0,
    arenaMaintenance: Math.round(12_000 + arenaCapacity * 38),
    travelCosts: Math.round(45_000 + scale * 380_000),
    medicalCosts: Math.round(28_000 + scale * 260_000),
    youthAcademyCosts: Math.round(20_000 + scale * 420_000),
    seasonIncome: 0,
    seasonExpenditure: 0,
    seasonsInDebt: 0,
  };
}

export function newClub(id: number, name: string, nation: number, tier: number): Club {
  return {
    id,
    name,
    shortName: name.slice(0, 3).toUpperCase(),
    nation,
    tier,
    leagueId: -1,
    reputation: 1000,
    finances: newFinances(1000, 1500),
    arenaName: `${name} Arena`,
    arenaCapacity: 1500,
    trainingFacilities: 10,
    youthFacilities: 10,
    medicalFacilities: 10,
    youthRecruitment: 10,
    players: [],
    youthPlayers: [],
    staff: [],
    tactics: defaultTactics(),
    preferredLineup: [],
    preferredLibero: -1,
    preferredDefensiveLibero: -1,
    titlesWon: 0,
    seasonsInTopFlight: 0,
    boardExpectation: 8,
    boardConfidence: 60,
    coachSince: 0,
  };
}

/** Total annual wage bill. */
export function wageBill(club: Club, wages: Float64Array): number {
  let total = 0;
  for (const p of club.players) total += wages[p];
  return total;
}
