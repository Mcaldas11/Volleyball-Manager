/**
 * The persistent world.
 *
 * Everything the save game contains hangs off this object: every player who
 * has ever existed, every club, every competition, and the record of every
 * season played. It is designed so that a career fifty seasons deep is the
 * same shape as one on day one — only larger.
 */

import type { DeadlinePlan } from './deadline.ts';
import type { MoveGrievance, MovePromise } from './blockedMoves.ts';
import type { Signature } from './settled.ts';
import type { MindGame } from './mindGames.ts';
import type { ClubEventsState } from './clubEvents.ts';
import { backgroundReputation, licenceFrom, type CoachBackground } from './coachBackground.ts';
import type { RelationsState } from './relationships.ts';
import type { Challenge } from './challenges.ts';
import type { Draft } from './createClub.ts';
import type { PreContract } from './agents.ts';
import type { ScoutMission } from './recruitment.ts';
import type { Delegation } from './delegation.ts';
import type { StaffHiringState } from './staffHiring.ts';
import type { DirectorTask } from './director.ts';
import { calendarOf, type ClubCalendar } from './calendar.ts';
import type { ContractExtras } from './contractTerms.ts';
import type { Mentorship } from './mentoring.ts';
import type { InjuryCase, RelapseRisk } from './treatment.ts';
import type { AbilityHistory } from './abilityHistory.ts';
import { Rng } from '../core/rng.ts';
import type { Club, CrestDesign, LeagueTableRow } from '../model/club.ts';
import { PlayerStore } from '../model/players.ts';
import type { Staff } from '../model/staff.ts';
import type { Highlight } from '../match/highlights.ts';
import { MatchFormat } from '../match/engine.ts';
import type { ScoutAssignment, ScoutingKnowledge } from './scouting.ts';
import type { IncomingOffer } from './negotiation.ts';
import type { Talks } from './deals.ts';
import type { Loan, LoanReport } from './loans.ts';
import type { PendingMove } from './moves.ts';
import type { NewsItem } from './news.ts';
import type { Internationals, IntlReport } from './internationals.ts';
import type { TestMatchState } from '../season/testMatch.ts';
import type { PreseasonCups } from '../season/preseasonCups.ts';
import type { Formation, TeamTactics } from '../match/tactics.ts';
import type { YouthState } from './youth.ts';
import type { AcademyState } from './academy.ts';
import type { CareerPlan } from './academyPlans.ts';
import type { PlayerEvent } from './playerTimeline.ts';
import type { RecentPlay, TacticDecision } from './tacticalDecisions.ts';
import type { MonthAward } from './monthAwards.ts';
import type { CompetitionReview, DreamPick } from './competitionReview.ts';
import type { MatchReviewNote } from './postMatchReview.ts';
import type { Accolade, AwardsNight } from './accolades.ts';
import type { AwardsCeremony } from './awardsCeremony.ts';
import type { LegacySeason } from './legacy.ts';
import type { SeasonPreview } from './seasonPreview.ts';
import type { StaffApproach } from './staffMarket.ts';
import type { StaffTalks } from './staffDeals.ts';
import type { MatchReport } from './matchReports.ts';
import type { NationalLine, SeasonAnalysis } from './analysis.ts';
import type { PlayerPromise, TransferRequest } from './playerTalks.ts';
import type { SponsorOffer } from './commercial.ts';
import type { RetirementPlan } from './retirement.ts';
import type { TeamLine } from './teamAwards.ts';
import type { InterviewSession } from './interviews.ts';
import type { PressMemory } from './pressRoom.ts';
import type { Prediction } from './predictions.ts';
import type { MatchPreview } from './matchPreview.ts';
import type { SquadPlanState } from './squadPlanner.ts';
import type { StaffMeeting } from './staffMeeting.ts';
import type { CompetitionRecord } from './records.ts';
import type { ManagerCareer, Vacancy } from './career.ts';

/**
 * What a competition is: a domestic league; a national cup, or the super cup
 * its league and cup winners open the season with; a continental club
 * competition (Europe's Champions League and CEV Cup, each other
 * confederation's club championship); the Club World Championship, open to
 * clubs from anywhere; a national-team tournament; or the friendlies a club
 * plays in its pre-season, which count for nothing but the practice.
 */
export type CompetitionKind =
  | 'league' | 'cup' | 'supercup' | 'continental' | 'clubworld' | 'international' | 'friendly';

/** An invitation to a friendly, waiting on the other club's answer — see friendlies.ts. */
export interface FriendlyRequest {
  id: number;
  clubId: number;
  /** The day the match would be played. */
  day: number;
  /** The user's club would host it. */
  home: boolean;
  sentOn: number;
  /** When the other club answers. */
  answerOn: number;
}

/** One group of a cup competition's group stage. */
export interface CupGroup {
  /** "A", "B"… */
  name: string;
  clubIds: number[];
  fixtureIds: number[];
}

/**
 * A cup competition's season: a group stage when the format has one, then a
 * knockout — the same single-elimination bracket the league playoffs use.
 */
export interface CupState {
  season: number;
  /** The clubs drawn this season, best seed first. */
  entrants: number[];
  groups: CupGroup[];
  /** How many clubs from each group go through to the knockout. */
  advancePerGroup: number;
  /** The knockout, once drawn. */
  bracket: PlayoffGroup | null;
  /** Target day (absolute) of each knockout round, the first to the final. */
  roundDays: number[];
  /** Which knockout matches are at a neutral venue. */
  neutral: 'none' | 'final' | 'all';
}

export interface Competition {
  id: number;
  name: string;
  kind: CompetitionKind;
  /** Stable identity for cup competitions ("cup:ITA", "cont:CEV:1", "clubworld"),
   *  so a save can tell which ones it already has. Absent on leagues. */
  key?: string;
  /** Who runs it — a national federation, a confederation, FIVB. */
  organizer?: string;
  /** Its badge as designed in the editor — absent: one drawn from its name (see ui/crest.tsx). */
  logo?: CrestDesign;
  /** This season's groups and bracket, for a cup competition. */
  cup?: CupState;
  /** Nation index for domestic competitions, -1 otherwise. */
  nation: number;
  tier: number;
  /** Club ids, or nation indices for international competitions. */
  participants: number[];
  table: LeagueTableRow[];
  fixtureIds: number[];
  reputation: number;
  promotionSlots: number;
  relegationSlots: number;
  hasPlayoffs: boolean;
  /** An under-21 league: outside the pyramid, no cups from it; its own ups and downs in under21Leagues.ts. */
  under21?: boolean;
  playoffTeams: number;
  /** Winner of the most recent edition; -1 if never contested. */
  champion: number;
  /** Prize money for finishing first, scaled down the table. */
  prizePool: number;
  /** The end-of-season knockout groups (championship / placement / relegation),
   *  built once the regular season finishes. Empty until then, and reset each
   *  new season by `scheduleLeagueSeason`. */
  playoffGroups: PlayoffGroup[];
}

/** One tie in a knockout bracket: two seeds (index into the group's `seeds`
 *  array) resolving to a winning seed, either by playing a fixture or — for a
 *  bye — immediately. `-1` means "not yet known" (seed) or "not yet
 *  happened" (fixtureId/winnerSeed). */
export interface PlayoffTie {
  homeSeed: number;
  awaySeed: number;
  /** The match being played or awaited: in a series, its latest game. */
  fixtureId: number;
  winnerSeed: number;
  /** A series: the wins that take it — 2, a best of three — and every
   *  game's fixture so far, in order. Absent for a single match, and on
   *  older saves. */
  winsNeeded?: number;
  games?: number[];
}

/** 'promotion': only in older saves — the under-21 divisions' playoff, a first-division side against a second's (see under21Leagues.ts). */
export type PlayoffGroupId = 'championship' | 'placement' | 'relegation' | 'promotion';

/**
 * A single-elimination bracket carved out of a league's final table: the top
 * clubs play off for the title, a middle band plays off for their final
 * placing, and the bottom band plays off for who actually goes down — each
 * is the same generic bracket, seeded from table position, only the seed
 * list and what the result is used for differ.
 */
export interface PlayoffGroup {
  id: PlayoffGroupId;
  label: string;
  /** Club ids in seed order — index 0 is the top seed. */
  seeds: number[];
  /** rounds[0] is the first round; each later round pairs the previous
   *  round's winners once every tie in it has resolved. */
  rounds: PlayoffTie[][];
  /** The two beaten semi-finalists' match for third place, played alongside
   *  the final — the title playoff's only. Absent on older saves. */
  thirdPlace?: PlayoffTie;
  /** Round currently being played or awaited. */
  currentRound: number;
  resolved: boolean;
  /** Club ids from best to worst once resolved; empty until then. */
  finalOrder: number[];
}

export interface Fixture {
  id: number;
  competitionId: number;
  /** Absolute day number since the start of the save. */
  day: number;
  /** Club ids, or nation indices in international competitions. */
  home: number;
  away: number;
  round: number;
  format: MatchFormat;
  /** 0-1; drives pressure in the match engine. */
  importance: number;
  neutralVenue: boolean;
  played: boolean;
  homeSets: number;
  awaySets: number;
  setScores: Array<[number, number]>;
  /** Player index of the match MVP, -1 if not played. */
  mvp: number;
  /** Club id of the side that could not field six and lost by default; absent when the match was played. */
  forfeit?: number;
}

/** A national team squad and its standing. */
export interface NationalTeam {
  nation: number;
  /** Current squad, player store indices. */
  squad: number[];
  /** FIVB-style world ranking points. */
  rankingPoints: number;
  /** Player index of the manager, or -1; the user can be appointed here. */
  managedByUser: boolean;
  olympicGolds: number;
  worldTitles: number;
  /** Continental and Nations League titles; absent on saves from before they were played. */
  continentalTitles?: number;
  nationsLeagueTitles?: number;
  /** The tactics it plays — set by the manager when he coaches it; the defaults otherwise. */
  tactics?: TeamTactics;
  /** The manager's default team sheet for it, as a club keeps one: the six, the liberos, the rest of the squad. */
  preferredLineup?: number[];
  preferredLibero?: number;
  preferredDefensiveLibero?: number;
  preferredBench?: number[];
  preferredFormation?: Formation;
}

/** One line in the permanent record book. */
export interface SeasonRecord {
  season: number;
  year: number;
  /** Competition id -> winning club id (or nation index). */
  champions: Array<{ competitionId: number; winner: number }>;
  /** Player index of the season's outstanding performer. */
  playerOfTheYear: number;
  topScorer: { player: number; points: number };
  /** Best performer aged 21 or under — the season's breakthrough player. */
  youngPlayerOfTheYear: number;
  /** Biggest rise in current ability across the season, among players who featured. */
  mostImproved: { player: number; gain: number };
  /** Youngest player to hold a regular place this season. */
  youngestPlayer: number;
  /** Clubs that went bankrupt or dissolved this season. */
  dissolved: number[];
}

export interface HallOfFameEntry {
  player: number;
  inductedYear: number;
  careerPoints: number;
  titles: number;
  caps: number;
  /** Short generated citation, e.g. "Three-time Olympic champion". */
  citation: string;
}

/** One row of the end-of-season awards table shown in a GameMessage. */
export interface SeasonAwardLine {
  label: string;
  playerIdx: number;
  detail: string;
}

/** A player joining or leaving the user's club, kept for the season review. */
export interface TransferLogEntry {
  /** Season the move counts towards — a signing made in the summer window
   *  belongs to the season about to start. */
  season: number;
  day: number;
  playerIdx: number;
  /** Club ids; -1 on either side for a free agent or a released player. */
  fromClub: number;
  toClub: number;
  /** Fee paid, 0 for a free transfer or release. */
  fee: number;
}

/** How the user's club finished one competition, for the season review. */
export interface SeasonReviewStanding {
  competitionId: number;
  /** Final placing, 1-based, once any playoffs are settled. */
  position: number;
  /** Placing in the regular-season table, before any playoffs. */
  tablePosition: number;
  teams: number;
  won: number;
  lost: number;
  points: number;
  setsFor: number;
  setsAgainst: number;
  champion: boolean;
  /** For a cup: how far the club got — "Winners", "Semi-final", "Group stage". */
  stage?: string;
}

/** One of the club's own end-of-season awards. */
export interface SeasonReviewAward {
  kind: 'player' | 'scorer' | 'signing' | 'young' | 'improved';
  playerIdx: number;
  /** Average match rating over the season, across every competition. */
  rating: number;
  apps: number;
  points: number;
  /** Player-of-the-match awards. */
  mvps: number;
  /** Fee paid, for the best signing. */
  fee: number;
  /** Rise in current ability over the season, for the most improved. */
  gain: number;
}

/** A player who joined or left during the season; `clubId` is the other club (-1 for none). */
export interface SeasonReviewMove {
  playerIdx: number;
  clubId: number;
  fee: number;
}

/** The user's club's season in one place — posted to the inbox at the rollover. */
export interface SeasonReview {
  season: number;
  clubId: number;
  standings: SeasonReviewStanding[];
  /** Change of division decided by the season, if any. */
  movement: 'promoted' | 'relegated' | null;
  won: number;
  lost: number;
  homeWon: number;
  homeLost: number;
  awayWon: number;
  awayLost: number;
  longestWinStreak: number;
  /** The most one-sided win, from the club's side: sets and every set score. */
  biggestWin: { fixtureId: number; opponent: number; setsFor: number; setsAgainst: number; setScores: Array<[number, number]> } | null;
  awards: SeasonReviewAward[];
  signings: SeasonReviewMove[];
  departures: SeasonReviewMove[];
  /** The season's books as they were settled, one line per stream. */
  income: Array<[string, number]>;
  costs: Array<[string, number]>;
  transferSpend: number;
  transferIncome: number;
  closingBalance: number;
}

/** Which inbox folder a message belongs in: club & season news, scouting,
 *  transfers, media, contracts, the medical room, the league's matchday
 *  round-ups, the finance office, the board — and the manager's own career:
 *  approaches from other clubs, job applications, leaving a club. */
export type MessageCategory =
  | 'news' | 'task' | 'offer' | 'interview' | 'contract'
  | 'medical' | 'matchday' | 'finance' | 'board' | 'career' | 'international' | 'awards' | 'staff';

/** The finance office's month-end snapshot of the club's books. */
export interface FinanceStatement {
  /** "December 2026". */
  month: string;
  /** Balance at the close of the month. */
  balance: number;
  /** Balance at the previous statement, or null for the first one. */
  opening: number | null;
  transferBudget: number;
  wageBudget: number;
  /** Committed player wages, per season. */
  wageBill: number;
  /** Gate receipts and travel so far this season. */
  gateReceipts: number;
  travel: number;
}

/** The league table as a matchday left it: club, played, won, lost, points. */
export type RoundupTableRow = [clubId: number, played: number, won: number, lost: number, points: number];

/** A news item for the club's inbox — a scouting report, a season result, etc. */
export interface GameMessage {
  id: number;
  day: number;
  year: number;
  subject: string;
  body: string;
  /** Who sent it — "Medical Department", a rival club, an agent. Absent on
   *  older saves; {@link messageSender} falls back to the category's office. */
  from?: string;
  /** The club the message comes from or is about — its crest stands in for
   *  the sender's avatar. */
  clubId?: number;
  /** Flagged by the manager to keep in the Starred folder. */
  starred?: boolean;
  /** Moved out of the inbox into the Archive folder. */
  archived?: boolean;
  /** An injury: its type and expected length, for the medical report. */
  injury?: { type: number; days: number };
  /** The player whose treatment the manager is asked to choose — see treatment.ts. */
  treatmentFor?: number;
  /** A month-end finance statement. */
  statement?: FinanceStatement;
  /** A league matchday round-up: which round, and the table it left behind. */
  roundup?: { competitionId: number; round: number; table: RoundupTableRow[] };
  /** Player this message concerns, if any — lets the UI jump straight to them. */
  playerIdx?: number;
  /** Pending incoming offer this message concerns, if any. */
  offerId?: number;
  /** End-of-season awards table, rendered specially in the inbox. */
  seasonAwards?: SeasonAwardLine[];
  /** The club's end-of-season review, rendered as a full report in the inbox. */
  seasonReview?: SeasonReview;
  /** Talks this message is an answer in — the inbox offers a way back into them. */
  talksId?: number;
  /** A club's approach for one of the manager's staff — see staffDeals.ts. */
  staffApproachId?: number;
  /** Staff talks this message is an answer in — the inbox offers a way back into them. */
  staffTalksId?: number;
  /** A player of the manager's who has asked to leave — the message offers the answers. */
  transferRequestOf?: number;
  /** A player who wants a word about a move the club blocked — the message opens the talk. */
  moveTalkOf?: number;
  /** A rival coach's words before a big match — the fixture: the message offers the replies. */
  mindGameOf?: number;
  /** The competition a message is about — a cup's draw or its run: the inbox draws the club's way through it. */
  competitionId?: number;
  /** The assistant's review of a match — drawn as a report with the match's charts. */
  review?: MatchReviewNote;
  /** The summer's sponsorship offers — the message leads to them. */
  sponsorOffers?: boolean;
  /** The member of staff a message is about. */
  staffId?: number;
  /** A player of the manager's who means to retire — the message offers the talks. */
  retirementOf?: number;
  /** Fixture a press conference concerns. */
  fixtureId?: number;
  /** The press conference itself — looked up against `World.pendingInterviews`. */
  interviewId?: number;
  /** A club's offer of its head coach's job — see `World.career.offers`. */
  jobOfferId?: number;
  /** The senior club's request for one of the under-21 side's players: the inbox offers the answers. */
  callUpRequestId?: number;
  /** The under-21 coach's call for the first team's young players for a match: the inbox offers the answers. */
  matchCallId?: number;
  /** An invitation to a pre-season tournament, club or national — see preseasonCups.ts: the inbox offers the answers. */
  cupInviteId?: number;
  /** A position the player (`playerIdx`) has learnt in training: the inbox offers to make it his main one. Absent on older saves. */
  positionLearnt?: number;
  /** A federation's offer of its national team job — see `Internationals.offers`. */
  nationalOffer?: { id: number; nation: number };
  /** An under-21 side's player at the age limit: the senior manager's to offer a contract or let go (under21Contracts.ts). */
  under21Contract?: boolean;
  /** The board's offer of a new contract — see career.ts. */
  contractOfferId?: number;
  /** News of one of the user's players out on loan: the inbox offers to
   *  compile his matches there. */
  loanOut?: boolean;
  /** The club playing him has broken its promise of games: the inbox offers
   *  to recall him, while that is still so. */
  loanRecall?: boolean;
  /** A compiled account of a loan: games, statistics, development. */
  loanReport?: LoanReport;
  /** A staff report's tables — see reports.ts. */
  tables?: ReportTable[];
  /** A scouting report: the opponent the scouts' game plan is for — a club, or, where
   *  `fixtureId` is a national team's match (below zero), a nation. */
  gamePlanFor?: number;
  /** A nation the message is about: its flag stands for it in the inbox. */
  aboutNation?: number;
  /** International news of the user's players — call-ups, match days with
   *  each player's numbers, the way home — drawn as a report in the inbox. */
  intl?: IntlReport;
  /** A monthly honour in the manager's league — its shortlist, and the
   *  points and plays on it to watch again. */
  award?: MonthAward;
  /** The review of a competition just finished — see competitionReview.ts. */
  competitionReview?: CompetitionReview;
  /** A team of the season, drawn on the court. */
  teamOfSeason?: { title: string; competitionId?: number; season: number; picks: DreamPick[] };
  /** The season's awards, a league's or the world's — see accolades.ts. */
  awardsNight?: AwardsNight;
  /** The papers' preview of the manager's league as it begins — see seasonPreview.ts. */
  seasonPreview?: SeasonPreview;
  /** The monthly staff meeting it reports — see staffMeeting.ts. */
  meetingId?: number;
  /** The morning of deadline day: opens the deadline-day screen. */
  deadlineDay?: boolean;
  /** A match preview: the analysts' odds and the fans' calls — see matchPreview.ts. */
  preview?: MatchPreview;
  /** Inbox tab this belongs in. Optional so saves written before the inbox
   *  tabs existed still load — {@link messageCategory} derives it from the
   *  older fields when absent. */
  category?: MessageCategory;
  /** A club-life event asking for the manager's decision — see clubEvents.ts: the inbox offers the answers. */
  clubEventId?: number;
  /** Whether the manager has opened this message yet. Absent means unread. */
  read?: boolean;
}

/** A message's inbox category, falling back to a guess from its other fields
 *  for messages written before `category` existed. */
export function messageCategory(m: GameMessage): MessageCategory {
  if (m.category !== undefined) return m.category;
  if (m.offerId !== undefined) return 'offer';
  if (m.playerIdx !== undefined) return 'task';
  return 'news';
}

/** The human user's own profile — created once, at the start of a career. */
export interface ManagerProfile {
  firstName: string;
  lastName: string;
  birthYear: number;
  /** Day of calendar year, 0-364 — same convention as PlayerStore.birthDay. */
  birthDay: number;
  gender: 'male' | 'female';
  /** Index into NATIONS, same convention as Club.nation / player nation fields. */
  nation: number;
  /** Who he was before the career: playing days, badges, the attributes he chose — see coachBackground.ts. Absent in saves from before it, and for a manager without one. */
  background?: CoachBackground;
  /** How the manager looks on the touchline, as chosen — absent: a polo in the club's colours. */
  look?: ManagerLook;
  /** A portrait made from that look, as an image's data URL — absent: a photo picked for the name. */
  portrait?: string;
  /** A photo of his own choosing, cropped in the portrait editor — it wins over the look's portrait. Kept with the career. */
  customPortrait?: string;
}

/** What the manager wears on the touchline, and looks like. Colours are CSS hex; 'club' is the club's own. */
export interface ManagerLook {
  /** Suit, shirt and tie, tracksuit, polo; since Dec 2026 also a T-shirt, a jumper, a hoodie, the club's playing kit. */
  outfit: 'suit' | 'tracksuit' | 'polo' | 'shirt' | 'tee' | 'jumper' | 'hoodie' | 'kit';
  /** The jacket, the tracksuit top or the polo. */
  top: string;
  /** Under a suit, or the shirt itself. */
  shirt: string;
  tie: string | null;
  trousers: string;
  shoes: string;
  /** Index into the skin tones, lightest first. */
  skin: number;
  hair: string;
  /** An index into coachLook.ts's HAIR_STYLES for the frame: 0-2 as they always were (men cropped, short,
   *  shaved; women a ponytail, a bun, a bob), the rest added since. */
  hairStyle: number;
  /** None, stubble, full; since Dec 2026 also a goatee, a chin strap, short boxed, long. */
  beard: number;
  glasses: boolean;
  // ---- From the fuller look editor (Dec 2026). Every one may be missing from an older save:
  // coachLook.ts's `fullLook` fills them in from the defaults.
  /** Height, cm. */
  height?: number;
  /** Weight, kg. */
  weight?: number;
  /** 0 slim, 1 average, 2 athletic, 3 stocky. */
  build?: number;
  /** The skin as a colour, from the finer list; absent: the old `skin` index. */
  skinTone?: string;
  /** 0 oval, 1 round, 2 square, 3 long, 4 heart. */
  faceShape?: number;
  /** Fine adjustments, each -1 to 1 about the face's own. */
  faceWidth?: number;
  jaw?: number;
  chin?: number;
  eyeColour?: string;
  eyeSize?: number;
  eyeSpacing?: number;
  /** 0 natural, 1 straight, 2 arched, 3 thick, 4 thin, 5 bushy. */
  brows?: number;
  /** Null: the hair's own. */
  browColour?: string | null;
  noseWidth?: number;
  noseLength?: number;
  noseBridge?: number;
  mouthWidth?: number;
  lips?: number;
  earSize?: number;
  earsOut?: number;
  /** 0 none, 1 classic, 2 pencil, 3 handlebar, 4 horseshoe. */
  moustache?: number;
  /** Null: the hair's own colour. */
  facialHair?: string | null;
  legs?: 'trousers' | 'shorts';
  footwear?: 'smart' | 'trainers';
  /** With `glasses`: 1 thin, 2 thick, 3 round, 4 sunglasses. */
  glassesStyle?: number;
  glassesColour?: string;
  /** Each worn in this colour ('club' the club's), or null for not at all. */
  cap?: string | null;
  watch?: string | null;
  lanyard?: string | null;
  scarf?: string | null;
  whistle?: boolean;
  clipboard?: boolean;
}

/** A manager profile for headless call sites (CLI/calibration) with no real user. */
export function stubManager(nation = 0): ManagerProfile {
  return { firstName: 'Alex', lastName: 'Manager', birthYear: 1985, birthDay: 0, gender: 'male', nation };
}

export const DAYS_PER_SEASON = 365;

/** "€1.2M", "€340k" — the same shorthand the screens use. */
export function euros(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}€${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 1_000) return `${sign}€${Math.round(abs / 1_000)}k`;
  return `${sign}€${Math.round(abs)}`;
}

// ---- Contracts and transfer windows -------------------------------------------

/** Contracts always run to 30 June — the last day of a season (the save's
 *  seasons start on 1 July). */
export function seasonEndDay(season: number): number {
  return (season + 1) * DAYS_PER_SEASON - 1;
}

/** The season a contract ending on `day` runs out at the end of. */
export function contractEndSeason(day: number): number {
  return Math.floor(day / DAYS_PER_SEASON);
}

/** The calendar year a season ends in — the year on a contract's 30 June. */
export function seasonEndYear(world: Pick<World, 'startYear'>, season: number): number {
  return world.startYear + season + 1;
}

/** A transfer window, in days of the season (0 = 1 July), both ends inclusive. */
export interface TransferWindow {
  name: 'summer' | 'winter';
  opens: number;
  closes: number;
}

/** The football calendar: summer from 1 July to 1 September, winter through January. */
export const TRANSFER_WINDOWS: readonly TransferWindow[] = [
  { name: 'summer', opens: 0, closes: 62 },
  { name: 'winter', opens: 184, closes: 214 },
];

/** The window open on an absolute day, if any. */
export function transferWindowOn(day: number): TransferWindow | null {
  const d = day % DAYS_PER_SEASON;
  return TRANSFER_WINDOWS.find((w) => d >= w.opens && d <= w.closes) ?? null;
}

/** Absolute last day of the window open on `day`, or null when none is. */
export function windowCloseDay(day: number): number | null {
  const w = transferWindowOn(day);
  return w === null ? null : day - (day % DAYS_PER_SEASON) + w.closes;
}

/** The next window to open after `day`, and the absolute day it opens. */
export function nextTransferWindow(day: number): { window: TransferWindow; day: number } {
  const start = day - (day % DAYS_PER_SEASON);
  for (const w of TRANSFER_WINDOWS) {
    if (start + w.opens > day) return { window: w, day: start + w.opens };
  }
  return { window: TRANSFER_WINDOWS[0], day: start + DAYS_PER_SEASON + TRANSFER_WINDOWS[0].opens };
}

/** Where in the season a given day falls. Drives what the game does that day. */
export enum SeasonPhase {
  PreSeason = 0,
  RegularSeason = 1,
  Playoffs = 2,
  NationalTeam = 3,
  OffSeason = 4,
}

/**
 * The volleyball calendar. Domestic leagues run autumn to spring; the national
 * team window is the summer, which is when the Nations League, continental
 * championships, World Championship and Olympic tournament are played.
 */
export function phaseOfSeason(dayOfSeason: number, cal: ClubCalendar): SeasonPhase {
  if (dayOfSeason < cal.regularFrom) return SeasonPhase.PreSeason;
  if (dayOfSeason < cal.playoffsFrom) return SeasonPhase.RegularSeason;
  if (dayOfSeason < cal.nationalFrom) return SeasonPhase.Playoffs;
  if (dayOfSeason < cal.rollover) return SeasonPhase.NationalTeam;
  return SeasonPhase.OffSeason;
}

export interface World {
  /** Seed the world was created from; makes a career fully reproducible. */
  seed: number;
  rng: Rng;

  /** Absolute day since the save began. */
  day: number;
  /** Calendar year of the current day. */
  year: number;
  startYear: number;
  /** 0-based season index. Season 0 is the first one played. */
  season: number;

  players: PlayerStore;
  clubs: Club[];
  staff: Staff[];
  competitions: Competition[];
  fixtures: Fixture[];
  nationalTeams: NationalTeam[];

  history: SeasonRecord[];
  hallOfFame: HallOfFameEntry[];

  /** Club the user manages, or -1 if unemployed. */
  userClubId: number;
  /** Nation whose national team the user manages, or -1. */
  userNationId: number;
  /** The human user's own manager profile. */
  manager: ManagerProfile;

  /** Fixture ids indexed by day, so advancing a day is O(matches that day). */
  fixturesByDay: Map<number, number[]>;

  /** Retired player indices, kept forever for records and the Hall of Fame. */
  retired: number[];

  /** The user's scouting knowledge of players outside their own squad. */
  scoutingKnowledge: Map<number, ScoutingKnowledge>;
  /** Scouts currently dispatched, resolving on a future day. */
  scoutingQueue: ScoutAssignment[];

  /** The club's inbox — news, reports, results, in the order they arrived. */
  messages: GameMessage[];

  /** Unsolicited bids from other clubs for the user's own players. */
  incomingOffers: IncomingOffer[];
  /** Monotonic id source for incomingOffers — they get removed, unlike messages. */
  nextOfferId: number;

  /** Press conferences, before a match or after it, in progress or awaiting
   *  their summary to be dismissed. */
  pendingInterviews: InterviewSession[];
  /** Monotonic id source for pendingInterviews. */
  nextInterviewId: number;
  /** Fixture ids already offered a press conference, so the same match is never asked twice. */
  interviewedFixtures: Set<number>;

  /** Every club's youth side and its league this season — see youth.ts. Absent until the first is drawn up. */
  youth?: YouthState;
  /** The manager's academy programmes, youth searches and their finds — see academy.ts. Absent until first used. */
  academy?: AcademyState;
  /** The academy prospects' career plans, by player index — see academyPlans.ts. */
  academyPlans?: Record<number, CareerPlan>;
  /** Moments in players' careers, noted as they happen, by player index — see playerTimeline.ts. */
  playerEvents?: Record<number, PlayerEvent[]>;
  /** The tactical changes the manager has made on the assistant's word, and undone — see tacticalDecisions.ts. */
  tacticDecisions?: TacticDecision[];
  /** The manager's last few matches, as the bench read them — for the diagnosis between matches. */
  recentPlay?: RecentPlay[];

  /** Appearances and match ratings per player, per competition, for this
   *  season and the last — see records.ts. Keyed by player index. */
  competitionRecords: Map<number, CompetitionRecord[]>;
  /** Each player's most recent match ratings, oldest first. */
  ratingForm: Map<number, number[]>;
  /** Moves in and out of the user's club, this season and the last. */
  transferLog: TransferLogEntry[];
  /** Players who walked out of contract talks with the user, and the day
   *  they will talk again. */
  talksBlockedUntil: Map<number, number>;
  /** The user's negotiations in progress — signings, loans and renewals. */
  talks: Talks[];
  /** Monotonic id source for talks. */
  nextTalksId: number;
  /** Players out on loan, into or out of the user's club — see loans.ts. */
  loans: Loan[];
  /** Deals agreed while the window was shut, waiting for it to open — see moves.ts. */
  pendingMoves: PendingMove[];
  /** The user's own career: jobs held, reputation, offers and applications — see career.ts. */
  career: ManagerCareer;
  /** The national teams' tournaments — see internationals.ts. Absent until first planned. */
  internationals?: Internationals;
  /** The user's invitations to friendlies awaiting an answer, and the season
   *  the board last arranged some of its own — see friendlies.ts. Absent on
   *  saves from before friendlies. */
  friendlies?: { requests: FriendlyRequest[]; nextId: number; boardArranged: number };
  /** The tutorial's practice match — booked once a career, played for nothing — see testMatch.ts. */
  testMatch?: TestMatchState;
  /** Pre-season tournaments: invitations, the cups themselves and the friendly trophies — see preseasonCups.ts. */
  preseasonCups?: PreseasonCups;
  /** The world's news, most recent last — see news.ts. */
  news: NewsItem[];
  nextNewsId: number;
  /** Who led each league at the last look, so the news can tell a new leader. */
  newsLeaders?: Map<number, number>;
  /** The award leagues' numbers on the 1st of the month: each player's
   *  [competition, apps, rating sum, points] and each club's [played, won]. */
  newsMonth?: {
    season: number;
    lines: Map<number, [number, number, number, number]>;
    records: Map<number, [number, number]>;
  };
  /** Clubs without a head coach, looking for one. */
  vacancies: Vacancy[];
  /** Every player has had his hitting hand settled — false on saves from before. */
  handedness?: boolean;
  /** The other clubs' coaches have picked their own tactics — false on saves from before they did. */
  coachedSides?: boolean;
  /** Every individual award ever given — the players and coaches of the year, the teams of the season. */
  accolades?: Accolade[];
  /** The last awards night of the manager's league and club, for its ceremony — see awardsCeremony.ts. */
  awardsCeremony?: AwardsCeremony;
  /** The manager's seasons as each ended — see legacy.ts. Absent on saves from before it was kept. */
  legacySeasons?: LegacySeason[];
  /** The season whose preview the manager has had — see seasonPreview.ts. */
  previewSeason?: number;
  /** Staff who have stopped listening to the manager's offers for now, by staff id: offers turned down, and until when. */
  staffTalks?: Record<number, { tries: number; until: number }>;
  /** Other clubs' approaches for the manager's staff — see staffDeals.ts. */
  staffApproaches?: StaffApproach[];
  nextStaffApproachId?: number;
  /** This summer's sponsorship offers to the manager's club, and the one he chose — see commercial.ts. */
  sponsorOffers?: { season: number; clubId: number; offers: SponsorOffer[]; day: number; chosen?: number };
  /** The manager's proposals of affiliation, out for an answer — see affiliates.ts. */
  affiliateTalks?: Array<{ clubId: number; resolvesOn: number }>;
  /** The day the manager last spoke to each of his players, one to one — see playerTalks.ts. */
  playerChats?: Record<number, number>;
  /** The messages whose honoured players the manager has congratulated — see congratulate.ts. By message id. */
  congratulated?: Record<number, true>;
  /** Promises of games the manager has made. */
  promises?: PlayerPromise[];
  /** Weeks each of the manager's players has been unhappy. */
  unhappyWeeks?: Record<number, number>;
  /** Players who have asked to leave, and where each request stands. */
  transferRequests?: Record<number, TransferRequest>;
  /** When each player last signed a contract, and with whom: for six months he won't hear of another — see settled.ts. */
  signatures?: Record<number, Signature>;
  /** Players waiting for a word about a move the club blocked — see blockedMoves.ts. */
  moveGrievances?: Record<number, MoveGrievance>;
  /** What the manager told them there, to be held to: let go for the right offer, or a better contract. */
  movePromises?: Record<number, MovePromise>;
  /** Each club's dressing-room cohesion, 0-100, as last worked out — see dressingRoom.ts. */
  cohesion?: Record<number, number>;
  /** A club's room unsettled by a leader leaving: when, and by how much. */
  roomShock?: Record<number, { day: number; amount: number }>;
  /** A pre-season camp's lift to a club's room, by club id, fading — see camp.ts. */
  roomBond?: Record<number, { day: number; amount: number }>;
  /** The manager's talks to hire staff, or to keep his own — see staffDeals.ts. */
  staffNegotiations?: StaffTalks[];
  nextStaffTalksId?: number;
  /** Who stops at the end of the season, made known in January — see retirement.ts. */
  retirementPlans?: { season: number; plans: Record<number, RetirementPlan> };
  /** Where each club was expected to finish its league, from the squads it started the season with. */
  expectedFinish?: { season: number; ranks: Record<number, number> };
  /** The month's best points and plays in the manager's league so far, best
   *  first, for the Point and Play of the Month. */
  highlights?: { season: number; point: Highlight[]; play: Highlight[] };
  /** Each followed competition's field as it started — its clubs, strongest
   *  squad first — by "season:competition", for the review's surprises. */
  competitionFields?: Record<string, number[]>;
  /** The competitions reviewed already, by "season:competition". */
  reviewedCompetitions?: string[];
  /** The best point and play seen in each competition this season, by "season:competition". */
  competitionHighlights?: Record<string, { point?: Highlight; play?: Highlight }>;
  /** Each followed competition's sides, match by match, for its team awards — keyed "season:competitionId", then by club. */
  teamLines?: Record<string, Record<number, TeamLine>>;
  /** Every player's spells at clubs, oldest first, packed as numbers — see clubHistory.ts. Keyed by player index. */
  clubSpells?: Map<number, number[]>;
  /** The box score of every match of the manager's club, by fixture id — see matchReports.ts. */
  matchReports?: Map<number, MatchReport>;
  /** The highlight reel of the manager's club's matches, by fixture id: this season's and every final — see matchReels.ts. */
  matchReels?: Map<number, import('./matchReels.ts').KeptReel>;
  /** What the press remember: the questions asked lately, and what the manager said — see pressRoom.ts. */
  press?: PressMemory;
  /** Every setter–hitter pair's understanding, 0-1, by chemKey — see chemistry.ts. */
  chemistry?: Map<number, number>;
  /** The same understanding as built playing for a country, by nationalChemKey — see nationalChemistry.ts. Kept apart from the clubs'. */
  nationalChemistry?: Map<number, number>;
  /** The press's tips for each league's table, this season and last — see predictions.ts. */
  predictions?: Prediction[];
  /** Changed by hand in the editor: such a career earns no achievements. */
  edited?: boolean;
  /** Rival coaches' words before big matches, and the manager's replies — see mindGames.ts. */
  mindGames?: MindGame[];
  /** What has happened between players, and what the room's bonds have already done — see relationships.ts. */
  relations?: RelationsState;
  /** Club-life events put to the manager, and his answers — see clubEvents.ts. */
  clubEvents?: ClubEventsState;
  /** The challenge the career was begun with, if any — see challenges.ts. */
  challenge?: Challenge;
  /** A fantasy draft of a league's players, as a created club's career begins — see createClub.ts. */
  draft?: Draft;
  /** Each player's shirt number at his club — see squadNumbers.ts. */
  shirtNumbers?: Record<number, number>;
  /** The real players written into the game, where each is in the store, by key — see uniquePlayers.ts. */
  uniquePlayers?: Record<string, number>;
  /** Built from a local real-data file: players with no photo are drawn, not given a stock one. */
  realData?: boolean;
  /** A real-data world: each real club's place in its real table when the world was built, by club id. */
  realTable?: Record<number, number>;
  /** A real-data world's photos, by permanent player id: files the dev server serves (see realWorld.ts). */
  realPhotos?: Record<number, string>;
  /** A real-data world's careers before the save, by permanent player id: [year the season began, club name]. */
  realCareers?: Record<number, Array<[number, string] | [number, string, number, number]>>;
  /** The manager as an under-21 side's coach: the senior club's requests and goodwill, see under21.ts. */
  under21?: import('./under21.ts').Under21Relations;
  /** The same for the real coaches, by staff id. */
  realStaffPhotos?: Record<number, string>;
  /** A real-data world's national team head coaches, by nation index, until the job first changes hands. */
  realNationalCoaches?: Record<number, string>;
  /** Agents' business: the summer moves lined up for the manager's players, and the clients offered him lately — see agents.ts. */
  preContracts?: Record<number, PreContract>;
  agentPitches?: Record<number, number>;
  /** The manager's shortlist, and the scouts' missions — see recruitment.ts. */
  shortlist?: number[];
  scoutMissions?: ScoutMission[];
  /** Deadline day as it unfolds, planned that morning — see deadline.ts. */
  deadline?: DeadlinePlan;
  /** Who does which of the manager's jobs — see delegation.ts. */
  delegation?: Partial<Delegation>;
  /** The deals handed to the Director of Football — see director.ts. */
  directorTasks?: DirectorTask[];
  /** The staff hiring handed over: the manager's brief and the hires lined up or made — see staffHiring.ts. */
  staffHiring?: StaffHiringState;
  /** The squad planner's transfer targets — see squadPlanner.ts. */
  squadPlan?: SquadPlanState;
  /** The monthly staff meetings, the latest last — see staffMeeting.ts. */
  staffMeetings?: StaffMeeting[];
  /** When each staff suggestion was last settled, by kind and player or position. */
  meetingMemory?: Record<string, number>;
  /** Players on lighter training on the doctor's word, until which day, by player. */
  medicalRest?: Record<number, number>;
  /** The tutorial's step while it runs (see the UI's tutorial.tsx); absent otherwise. */
  tutorial?: number;
  /** The day the staff last warned the manager a player was unhappy, by player. */
  unhappyWarned?: Record<number, number>;
  /** Each nation's place in the world ranking at the last monthly report — see reports.ts. */
  lastRanks?: Record<number, number>;
  /** The fixtures the scouts have already sent a report on, the latest few. */
  scoutedFixtures?: number[];
  /** National squad players the manager has been told are injured, and since when. */
  intlInjuries?: Record<number, number>;
  /** Which of the staff's regular reports the manager wants, and how often — see inboxPrefsOf. */
  inboxPrefs?: Partial<InboxPrefs>;
  /** The analyst's season data for the manager's club — see analysis.ts. */
  analysis?: SeasonAnalysis[];
  /** The manager's national team's matches, as the analyst keeps them — see analysis.ts. */
  nationalLines?: NationalLine[];
  /** The instructions as they were before the last game plan went in — see gamePlan.ts. */
  planUndo?: { clubId: number; fixtureId: number; before: string };
  /** The small print the club wrote into its players' contracts — see contractTerms.ts. */
  contractExtras?: Map<number, ContractExtras>;
  /** Each country's classic rivalry, between its two leading clubs — see rivals.ts. */
  classics?: Array<[number, number]>;
  /** Past meetings of rivals and of the manager's club, by pair ("3-17"): [season, day, home, homeSets, awaySets, competition] — see rivals.ts. */
  meetings?: Record<string, Array<[number, number, number, number, number, number]>>;
  /** The matches in each player's legs, ebbing day by day — see fatigue.ts. */
  matchLoad?: Map<number, number>;
  /** The day each player last played a match, a reserve match included, for his match fitness: see congestion.ts. */
  lastMatchDay?: Map<number, number>;
  /** Clubs' reserve squads and their reserve matches: see reserves.ts. */
  reserves?: import('./reserves.ts').ReserveState;
  /** The schedule warnings already given: the weeks the fitness coach spoke up, the players the assistant flagged. See congestion.ts. */
  loadWarnings?: { weeks: number[]; flagged: Record<number, number> };
  /** Veterans mentoring young players — see mentoring.ts. */
  mentorships?: Mentorship[];
  /** The manager's injured players and how each is treated; those rushed back still at risk — see treatment.ts. */
  injuryCases?: Record<number, InjuryCase>;
  relapse?: Record<number, RelapseRisk>;
  /** Every player's ability as each of the last seasons closed — see abilityHistory.ts. */
  abilityHistory?: AbilityHistory;
  /** The women's game, when it is the one played. Absent: the men's. */
  gender?: 'women';
  /** Gate receipts are booked once, and the gates pay accordingly (see GATE_RESCALE). Absent: an older save. */
  gateBooked?: true;
  /** The first season played to the FIVB's calendar (see calendar.ts): a save from before it keeps the
   *  old one for the season it was in. Absent: an older save, set when it is loaded. */
  fivbCalendarFrom?: number;
}

/** How often a regular report comes: `auto` lets the report choose. */
export type ReportFrequency = 'weekly' | 'fortnightly' | 'off';

/** The manager's say over the regular post. */
export interface InboxPrefs {
  assistant: ReportFrequency;
  scouting: boolean;
  nationalForm: ReportFrequency | 'auto';
  nationalInjuries: boolean;
  ranking: boolean;
  roundups: boolean;
  statements: boolean;
  milestones: boolean;
}

export const DEFAULT_INBOX_PREFS: Readonly<InboxPrefs> = {
  assistant: 'weekly', scouting: true, nationalForm: 'auto', nationalInjuries: true, ranking: true,
  roundups: true, statements: true, milestones: true,
};

/** The manager's preferences for the post, defaults filled in. */
export function inboxPrefsOf(world: World): InboxPrefs {
  return { ...DEFAULT_INBOX_PREFS, ...(world.inboxPrefs ?? {}) };
}

/** A table in a report: a heading, its columns, and its rows — the first cell
 *  a player's name when the row names him (`p`), the second his club's (`clubId`). */
export interface ReportTable {
  label: string;
  columns: string[];
  rows: Array<{ cells: Array<string | number>; p?: number; clubId?: number; tone?: 'good' | 'bad' }>;
}

export function dayOfSeason(world: World): number {
  return world.day % DAYS_PER_SEASON;
}

export function currentPhase(world: World): SeasonPhase {
  return phaseOfSeason(dayOfSeason(world), calendarOf(world));
}

/** Day of the calendar year, for birthdays and age calculations. */
export function dayOfYear(world: World): number {
  // The save begins on 1 July, so season day 0 is calendar day 181.
  return (dayOfSeason(world) + 181) % 365;
}

/** The calendar year of today. world.year turns over with the season on 1 July,
 *  so from 1 January to 30 June the calendar is a year ahead of it. */
export function calendarYear(world: Pick<World, 'day' | 'year'>): number {
  return world.year + ((world.day % DAYS_PER_SEASON) + 181 >= 365 ? 1 : 0);
}

/** A player's age today, birthday and all. */
export function ageToday(world: Pick<World, 'day' | 'year' | 'players'>, p: number): number {
  return world.players.ageOn(p, calendarYear(world), (world.day % DAYS_PER_SEASON + 181) % 365);
}

export function newWorld(seed: number, startYear: number, manager: ManagerProfile): World {
  return {
    seed,
    rng: new Rng(seed),
    day: 0,
    year: startYear,
    startYear,
    season: 0,
    players: new PlayerStore(16384),
    clubs: [],
    staff: [],
    competitions: [],
    fixtures: [],
    nationalTeams: [],
    history: [],
    hallOfFame: [],
    userClubId: -1,
    userNationId: -1,
    manager,
    fixturesByDay: new Map(),
    retired: [],
    scoutingKnowledge: new Map(),
    scoutingQueue: [],
    messages: [],
    incomingOffers: [],
    nextOfferId: 0,
    pendingInterviews: [],
    nextInterviewId: 0,
    interviewedFixtures: new Set(),
    competitionRecords: new Map(),
    ratingForm: new Map(),
    transferLog: [],
    talksBlockedUntil: new Map(),
    talks: [],
    nextTalksId: 0,
    loans: [],
    pendingMoves: [],
    career: newCareer(manager.background),
    vacancies: [],
    news: [],
    nextNewsId: 0,
    handedness: true,
  };
}

/** A career not yet begun: no job, and no name in the game but what his background gives him. */
export function newCareer(background?: CoachBackground): ManagerCareer {
  const licence = licenceFrom(background);
  return {
    reputation: background !== undefined ? backgroundReputation(background) : 0,
    ...(licence !== undefined ? { licence } : {}),
    jobs: [],
    offers: [],
    applications: [],
    nextOfferId: 0,
    warning: 0,
    warnedOn: -1,
    blockedUntil: new Map(),
    lastApproach: -1,
  };
}

/** Record a move if it involves the user's club — the only club the season
 *  review needs it for, so the log stays small. */
export function logTransfer(
  world: World,
  playerIdx: number,
  fromClub: number,
  toClub: number,
  fee: number,
  season = world.season,
): void {
  if (world.userClubId < 0) return;
  if (fromClub !== world.userClubId && toClub !== world.userClubId) return;
  world.transferLog.push({ season, day: world.day, playerIdx, fromClub, toClub, fee });
}

export function addFixture(world: World, f: Fixture): void {
  world.fixtures.push(f);
  let list = world.fixturesByDay.get(f.day);
  if (list === undefined) {
    list = [];
    world.fixturesByDay.set(f.day, list);
  }
  list.push(f.id);
}

export function competitionOf(world: World, id: number): Competition {
  return world.competitions[id];
}

/** Every club playing in a given nation's pyramid. */
export function clubsOfNation(world: World, nation: number): Club[] {
  return world.clubs.filter((c) => c.nation === nation);
}

/** The user's club, or null when unemployed. */
export function userClub(world: World): Club | null {
  return world.userClubId >= 0 ? world.clubs[world.userClubId] : null;
}

export interface ClubTrophy {
  year: number;
  competitionId: number;
  competitionName: string;
  kind: CompetitionKind;
  key?: string;
  tier: number;
}

/**
 * Every title a club has won, most recent first. Mirrors Club.titlesWon
 * exactly in count — both are written at the same site, awardTitles() in
 * rollover.ts.
 */
export function clubTrophies(world: World, clubId: number): ClubTrophy[] {
  const out: ClubTrophy[] = [];
  for (const record of world.history) {
    for (const c of record.champions) {
      if (c.winner !== clubId) continue;
      const comp = world.competitions[c.competitionId];
      if (comp === undefined) continue;
      out.push({
        year: record.year, competitionId: comp.id, competitionName: comp.name, kind: comp.kind, key: comp.key,
        tier: comp.tier,
      });
    }
  }
  return out.reverse();
}
