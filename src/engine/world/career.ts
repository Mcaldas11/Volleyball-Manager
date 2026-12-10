/**
 * The manager's career.
 *
 * Every club's board keeps a running view of its head coach in
 * `boardConfidence`: each result moves it against what the club's standing
 * says it should manage, the league table weighs on it at the start of every
 * month, and the season's final placing against the summer's target settles
 * it. Let it fall far enough and the coach is out — the user as surely as
 * anyone else, though a board that appointed him always warns him first.
 *
 * Sacked coaches leave vacancies, and the vacancies are the job market. Clubs
 * approach the user when his name fits theirs, he can apply for any of them,
 * and he can walk out on his own club whenever he likes. Out of work, the
 * calendar keeps running until somebody takes him on.
 *
 * Every job comes with a contract: a wage and the June it runs to. A board
 * happy with its coach offers him a new one in his last season — sooner, if
 * it is delighted — and he can ask for one himself; one that would rather
 * not keep him says so by the spring. A contract nobody renews runs out at
 * the season's end, and the coach leaves with it.
 */

import {
  attributesOf, backgroundReputation, boardRespect, respectFor, spendTheRest,
} from './coachBackground.ts';
import type { Licence } from './licences.ts';
import { calendarOf } from './calendar.ts';
import { dropPlacesOf } from './under21Leagues.ts';
import { fixtureRivalry } from './rivals.ts';
import { newsCoachAppointed, newsCoachSacked, newsManagerAppointed } from './news.ts';
import { departureReactions } from './playerVoices.ts';
import { compareTableRows, type Club } from '../model/club.ts';
import { PlayerFlag } from '../model/players.ts';
import {
  StaffRole, VISIBLE_STAFF_ATTRIBUTES, type CoachSpell, type Staff, type StaffAttributes,
} from '../model/staff.ts';
import { entryNotices, isCupCompetition } from '../season/cups.ts';
import { finalStandingsOrder } from '../season/playoffs.ts';
import { formatDay, MONTH_STARTS, ordinal, postMessage, welcomeMessages } from './inbox.ts';
import { generateStaff } from './worldGen.ts';
import {
  DAYS_PER_SEASON, dayOfSeason, euros, newCareer, type Competition, type SeasonRecord, type World,
} from './world.ts';

/** How a job came to an end. */
export type JobExit = 'resigned' | 'sacked' | 'moved' | 'expired';

/** The terms a head coach is employed on. */
export interface ManagerContract {
  /** A season's pay. */
  wage: number;
  /** The last season it runs: it ends on the 30 June that closes it. */
  untilSeason: number;
}

/** The board's offer of a new contract to its coach. */
export interface ContractOffer {
  id: number;
  clubId: number;
  terms: ManagerContract;
  madeOn: number;
  /** The last day it can be signed. */
  expiresOn: number;
}

/** One spell in charge of a club. */
export interface ManagerJob {
  clubId: number;
  startDay: number;
  /** Last day in charge; -1 while the job is current. */
  endDay: number;
  exit: JobExit | null;
  won: number;
  lost: number;
  /** Titles won in charge. */
  trophies: Array<{ competitionId: number; season: number }>;
  /** What he is employed on — the latest he signed. Absent on a club assigned by hand. */
  contract?: ManagerContract;
}

/** A club's offer of its head coach's job. */
export interface JobOffer {
  id: number;
  clubId: number;
  madeOn: number;
  /** The last day it can be accepted. */
  expiresOn: number;
  /** The answer to an application of the user's, rather than an approach. */
  applied: boolean;
  /** The contract that comes with the job. */
  contract?: ManagerContract;
  /** Caretaker of the senior team, from its under-21 side: back to the side when the club appoints someone. */
  caretaker?: { returnTo: number };
}

/** An application for a vacancy, waiting on the club's answer. */
export interface JobApplication {
  clubId: number;
  sentOn: number;
  answerOn: number;
  /** What the interview did to the board's view of him — added to its chance of offering the job. */
  interview?: number;
  /** Sent to a club whose coach was still in post: its board must want to make a change for him. */
  speculative?: boolean;
}

/** A club without a head coach. */
export interface Vacancy {
  clubId: number;
  since: number;
  /** When the club means to have someone in — it waits on any offer or
   *  application of the user's before it looks elsewhere. */
  fillsOn: number;
}

export interface ManagerCareer {
  /** 0-10000, on the same scale as club reputation: what the name is worth to a board. */
  reputation: number;
  /** Every job held, oldest first; the last is current while employed. */
  jobs: ManagerJob[];
  offers: JobOffer[];
  applications: JobApplication[];
  nextOfferId: number;
  /** How far the current board has gone in warning him: 0 none, 1 concerned, 2 final warning. */
  warning: number;
  /** Day the final warning was given, -1 if none this spell. */
  warnedOn: number;
  /** Clubs he left on bad terms or turned down, and the day each will consider him again. */
  blockedUntil: Map<number, number>;
  /** In charge of a senior team as caretaker: its club, the under-21 side he came from, and the day the board decides. */
  caretaker?: { clubId: number; returnTo: number; until: number };
  /** The day he last asked his senior club for the first-team job, as its under-21 coach. */
  firstTeamAskedOn?: number;
  /** The career began out of work, applying for jobs — see startOutOfWork. */
  startedOutOfWork?: boolean;
  /** Day a club last approached him unprompted, -1 if never. */
  lastApproach: number;
  /** Days on holiday this season (see holiday.ts). Absent until he first takes one. */
  holiday?: { season: number; days: number };
  /** The nation whose national team he coaches as well, if any (see internationals.ts). */
  nationalTeam?: number;
  /** Every spell in charge of a national team, oldest first; endDay -1 while current. */
  nationalJobs?: Array<{ nation: number; startDay: number; endDay: number; exit?: 'sacked' | 'resigned'; contract?: ManagerContract; askedSeason?: number }>;
  /** The medals his national teams won with him in charge: the tournament's kind (see internationals.ts), its year, 0 gold to 2 bronze. */
  nationalMedals?: Array<{ nation: number; kind: string; year: number; place: number }>;
  /** The board's offer of a new contract, while it stands. */
  contractOffer?: ContractOffer | null;
  nextContractOfferId?: number;
  /** The day he last asked the board for a new contract, -1 if never. */
  contractAskedOn?: number;
  /** The season his board last raised his contract itself — it does so once a season at most. */
  contractTalks?: number;
  /** What he is like as a coach, on the staff's 1-20 scale — see ensureManagerAttributes. */
  attributes?: StaffAttributes;
  /** His milestones, each with the day reached; a promotion won; the club and division he was last seen in — see achievements.ts. */
  achievements?: Record<string, number>;
  promoted?: boolean;
  lastTier?: { clubId: number; tier: number };
  /** The course he is on, the licence he holds, the clinics he has taken — see courses.ts. */
  course?: { id: string; started: number; until: number };
  licence?: Licence;
  clinics?: Array<{ id: string; season: number }>;
}

/** Where a new coach's board starts: the benefit of the doubt. */
export const CONFIDENCE_START = 60;
/** Below this in the season, the board acts. */
const SACK_IN_SEASON = 12;
/** Below this after the season's reckoning, the board makes a change for the next. */
const SACK_AT_SEASON_END = 20;
/** The board first voices concern… */
const CONCERNED = 35;
/** …then gives its final warning. */
const FINAL_WARNING = 22;
/** Back above this and the warnings are forgotten. */
const RECOVERED = 45;
/** Nobody is sacked in his first weeks in the job. */
const GRACE_DAYS = 45;
/** Boards judge results from the start of the league season to the end of the playoffs — see calendar.ts. */
const seasonOpens = (world: World): number => calendarOf(world).regularFrom;
const seasonCloses = (world: World): number => calendarOf(world).nationalFrom;
/** The user is sacked in the season only once a final warning has had this long to work. */
const WARNING_NOTICE_DAYS = 10;
/** How long a job offer stands. */
const OFFER_DAYS = 10;
/** Out of work this long without a call, and some club will make one. */
const SILENCE_LIMIT_DAYS = 35;
/** Reputation gap at which the stronger club is a 10-to-1 favourite. */
const RESULT_SCALE = 2500;
/** A board this happy offers its coach a new contract in his last season… */
const RENEW_CONFIDENCE = 50;
/** …and one this happy, a year early. */
const DELIGHTED = 75;
/** By this day of his last season the board has said whether it wants him to stay. */
const CONTRACT_DECISION_DAY = 285;
/** How long the board's offer stands — never past the season's end. */
const CONTRACT_OFFER_DAYS = 30;
/** Once he has asked, he waits this long to ask again. */
const CONTRACT_ASK_DAYS = 30;
/** A new coach is not offered a new contract before he has had this long in the job. */
const CONTRACT_SETTLE_DAYS = 120;

function clampConfidence(v: number): number {
  return Math.max(0, Math.min(100, v));
}

function clampReputation(v: number): number {
  return Math.round(Math.max(0, Math.min(10000, v)));
}

function userClubOf(world: World): Club | undefined {
  return world.userClubId >= 0 ? world.clubs[world.userClubId] : undefined;
}

/**
 * The job the user holds now. A club assigned by hand — the CLI, a test — has
 * no job on record, and its board leaves him alone: only a board that
 * appointed him judges him.
 */
export function currentJob(world: World): ManagerJob | undefined {
  const job = world.career.jobs[world.career.jobs.length - 1];
  return job !== undefined && job.endDay < 0 && job.clubId === world.userClubId ? job : undefined;
}

/** Out of work, between jobs — as opposed to not having picked a first club yet. */
export function isUnemployed(world: World): boolean {
  return world.userClubId < 0 && (world.career.jobs.length > 0 || world.career.startedOutOfWork === true);
}

/**
 * Begin a career out of work: an unknown name, a few clubs looking for a coach — the smaller ones
 * likeliest to take a chance on him — and the Job Centre to apply from.
 */
export function startOutOfWork(world: World): void {
  const career = world.career;
  career.startedOutOfWork = true;
  ensureManagerAttributes(world);
  // A handful of vacancies, mostly at modest clubs, open for a while.
  const modest = world.clubs
    .filter((c) => c.players.length > 0 && vacancyAt(world, c.id) === undefined)
    .sort((a, b) => a.reputation - b.reputation);
  // With a name of his own, the clubs looking are the ones around his level.
  const background = world.manager.background;
  const name = background !== undefined ? backgroundReputation(background) : 0;
  const near = modest.filter((c) => c.reputation >= name * 0.45 && c.reputation <= name * 1.25);
  const pick = background !== undefined && near.length >= 7
    ? near
    : [...modest.slice(0, Math.max(6, Math.floor(modest.length * 0.35)))];
  const opened: Club[] = [];
  for (let k = 0; k < 7 && pick.length > 0; k++) {
    const club = pick.splice(world.rng.int(0, pick.length - 1), 1)[0];
    detachHeadCoaches(world, club);
    world.vacancies.push({ clubId: club.id, since: world.day, fillsOn: world.day + world.rng.int(40, 80) });
    opened.push(club);
  }
  // An unknown name — but one those modest clubs would consider.
  if (background !== undefined) {
    career.reputation = Math.max(career.reputation, name);
    return;
  }
  const typical = opened.reduce((sum, c) => sum + c.reputation, 0) / Math.max(1, opened.length);
  career.reputation = clampReputation(Math.max(600, typical * 0.9));
}

/** The day the user's last job ended, -1 if he has never left one. */
export function lastJobEnded(world: World): number {
  const last = world.career.jobs[world.career.jobs.length - 1];
  const national = world.career.nationalJobs?.[world.career.nationalJobs.length - 1];
  return Math.max(last === undefined ? -1 : last.endDay, national === undefined ? -1 : national.endDay);
}

export function vacancyAt(world: World, clubId: number): Vacancy | undefined {
  return world.vacancies.find((v) => v.clubId === clubId);
}

/** The board's mood, in the words it would use. */
export function boardMood(confidence: number): string {
  if (confidence >= 75) return 'Delighted';
  if (confidence >= 60) return 'Satisfied';
  if (confidence >= RECOVERED) return 'Stable';
  if (confidence >= CONCERNED) return 'Under pressure';
  if (confidence >= FINAL_WARNING) return 'Concerned';
  return 'Final warning';
}

/** "2027/28" for a season index. */
function seasonName(world: World, season: number): string {
  const y = world.startYear + season;
  return `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
}

function recordLine(job: ManagerJob | undefined): string {
  if (job === undefined || job.won + job.lost === 0) return '';
  return `, ${job.won + job.lost} matches, ${job.won} won and ${job.lost} lost`;
}

// ---- Head coaches -------------------------------------------------------------

/** The club's own head coach, if it has one (never the user). */
export function headCoachOf(world: World, club: Club): Staff | undefined {
  for (const id of club.staff) {
    const s = world.staff[id];
    if (s !== undefined && s.role === StaffRole.HeadCoach) return s;
  }
  return undefined;
}

// ---- Coaches' careers -----------------------------------------------------------

/**
 * The spell a coach is in at a club, put on record if it isn't yet — a coach
 * the world was generated with has been in his job since the club's
 * `coachSince`.
 */
function openSpell(coach: Staff, club: Club): CoachSpell {
  coach.spells ??= [];
  let spell = coach.spells.find((s) => s.to < 0 && s.clubId === club.id);
  if (spell === undefined) {
    spell = { clubId: club.id, from: club.coachSince ?? 0, to: -1, won: 0, lost: 0 };
    coach.spells.push(spell);
  }
  return spell;
}

function closeSpell(world: World, coach: Staff, club: Club, exit: NonNullable<CoachSpell['exit']>): void {
  const spell = openSpell(coach, club);
  spell.to = world.day;
  spell.exit = exit;
}

/** A coach's clubs, oldest first — the one he is at now included, whether or not it is on record yet. */
export function coachSpells(world: World, coach: Staff): CoachSpell[] {
  const spells = [...(coach.spells ?? [])];
  const club = coach.clubId >= 0 ? world.clubs[coach.clubId] : undefined;
  if (club !== undefined && coach.role === StaffRole.HeadCoach && !spells.some((s) => s.to < 0 && s.clubId === club.id)) {
    spells.push({ clubId: club.id, from: club.coachSince ?? 0, to: -1, won: 0, lost: 0 });
  }
  return spells;
}

/** The titles a club won while a spell lasted — each credited at its season's end. */
export function spellTrophies(world: World, spell: CoachSpell): Array<{ competitionId: number; year: number }> {
  const out: Array<{ competitionId: number; year: number }> = [];
  for (const record of world.history) {
    const end = record.season * DAYS_PER_SEASON + 349;
    if (end < spell.from || (spell.to >= 0 && end > spell.to)) continue;
    for (const c of record.champions) if (c.winner === spell.clubId) out.push({ competitionId: c.competitionId, year: record.year });
  }
  return out;
}

function detachHeadCoaches(world: World, club: Club, exit: NonNullable<CoachSpell['exit']> = 'left'): void {
  club.staff = club.staff.filter((id) => {
    const s = world.staff[id];
    if (s === undefined || s.role !== StaffRole.HeadCoach) return true;
    closeSpell(world, s, club, exit);
    s.clubId = -1;
    return false;
  });
}

function openVacancy(world: World, club: Club, exit: NonNullable<CoachSpell['exit']> = 'left'): void {
  detachHeadCoaches(world, club, exit);
  if (vacancyAt(world, club.id) !== undefined) return;
  world.vacancies.push({ clubId: club.id, since: world.day, fillsOn: world.day + world.rng.int(10, 35) });
}

/** An AI club parts company with its coach, whose name takes the knock. */
export function sackCoach(world: World, club: Club): void {
  const coach = headCoachOf(world, club);
  if (coach !== undefined) coach.reputation = Math.round(coach.reputation * 0.9);
  newsCoachSacked(world, club, coach);
  openVacancy(world, club, 'sacked');
  promoteFromWithin(world, club);
}

/** How well the manager has done as the under-21 coach of `senior`, 0-1: the side's table, the players sent up, the senior club's goodwill. */
function under21Standing(world: World, senior: Club): number | null {
  const side = world.clubs[world.userClubId];
  if (side === undefined || side.under21Of !== senior.id) return null;
  const league = world.competitions[side.leagueId];
  const table = league !== undefined ? [...league.table].sort(compareTableRows) : [];
  const place = table.findIndex((r) => r.clubId === side.id);
  const played = table.some((r) => r.played > 0);
  const tableScore = !played || place < 0 ? 0.5 : 1 - place / Math.max(1, table.length - 1);
  const R = world.under21;
  const goodwill = (R?.goodwill ?? 60) / 100;
  const promoted = Math.min(1, (R?.promotedThisSeason ?? 0) / 3);
  return tableScore * 0.4 + goodwill * 0.35 + promoted * 0.25;
}

/**
 * The senior club has just let its coach go and the manager runs its under-21
 * side: in the season, it asks him to take the team as caretaker; between
 * seasons, a good enough record there gets him the job outright.
 */
function promoteFromWithin(world: World, senior: Club): void {
  const standing = under21Standing(world, senior);
  if (standing === null) return;
  const d = dayOfSeason(world);
  const inSeason = d >= seasonOpens(world) && d < seasonCloses(world);
  if (inSeason) {
    if (standing < 0.3) return;
    const offer = makeOffer(world, senior, false,
      'Until the board appoints a permanent head coach you would lead the first team as caretaker, and go back to the under-21s afterwards unless they decide to keep you.');
    offer.caretaker = { returnTo: world.userClubId };
  } else if (standing >= 0.55) {
    makeOffer(world, senior, false, 'The board would rather promote from within: your work with the under-21s has not gone unnoticed.');
  }
}

/** Why the under-21 coach cannot ask for the first-team job now, or null if he can. */
export function firstTeamAskBlock(world: World): string | null {
  const side = world.clubs[world.userClubId];
  if (side === undefined || side.under21Of === undefined) return 'Only an under-21 coach can ask for his club\'s first-team job.';
  const senior = world.clubs[side.under21Of];
  if (senior === undefined) return 'The club has no first team.';
  if (world.career.offers.some((o) => o.clubId === senior.id)) return `${senior.name} have made you an offer, it is in your inbox.`;
  if (vacancyAt(world, senior.id) !== undefined) return `The job at ${senior.name} is open: apply in the Job Centre.`;
  const asked = world.career.firstTeamAskedOn;
  if (asked !== undefined && world.day - asked < FIRST_TEAM_ASK_GAP) return `You asked recently, give it until ${formatDay(world, asked + FIRST_TEAM_ASK_GAP)}.`;
  return null;
}

const FIRST_TEAM_ASK_GAP = 120;

/**
 * The under-21 coach asks the board for the first team. It weighs his work with
 * the side against how its head coach is doing: yes, and the coach goes and the
 * job is offered him; no, and he waits a few months to ask again.
 */
export function askForFirstTeamJob(world: World): { ok: boolean; text: string } {
  const block = firstTeamAskBlock(world);
  if (block !== null) return { ok: false, text: block };
  const side = world.clubs[world.userClubId]!;
  const senior = world.clubs[side.under21Of!]!;
  world.career.firstTeamAskedOn = world.day;
  const standing = under21Standing(world, senior) ?? 0;
  // A head coach in trouble is easier to replace; one the board is happy with, much harder.
  const coachDoubt = (CONFIDENCE_START - senior.boardConfidence) / 100;
  const chance = Math.max(0.02, Math.min(0.85, standing - 0.45 + coachDoubt + world.career.reputation / Math.max(1, senior.reputation) * 0.15));
  if (!world.rng.chance(chance)) {
    postMessage(world, {
      subject: `${senior.name} keep their head coach`,
      body: `The board of ${senior.name} heard you out, but is sticking with its head coach for now. Keep bringing players through and winning with the under-21s, and ask again in a few months.`,
      from: `${senior.name} Board`, clubId: senior.id, category: 'career',
    });
    return { ok: false, text: `${senior.name} say no for now.` };
  }
  const coach = headCoachOf(world, senior);
  if (coach !== undefined) coach.reputation = Math.round(coach.reputation * 0.95);
  newsCoachSacked(world, senior, coach);
  openVacancy(world, senior, 'sacked');
  makeOffer(world, senior, true, 'The board has decided to make a change, and it wants the change to be you.');
  return { ok: true, text: `${senior.name} agree: the job is yours if you want it, the offer is in your inbox.` };
}

/** A caretaker's spell comes to its end: the board keeps him, or appoints someone and sends him back to the under-21s. */
function caretakerDay(world: World): void {
  const c = world.career.caretaker;
  if (c === undefined || world.day < c.until) return;
  world.career.caretaker = undefined;
  const club = world.clubs[c.clubId];
  if (club === undefined || world.userClubId !== c.clubId) return;
  if (club.boardConfidence >= 58) {
    postMessage(world, {
      subject: `${club.name} make it permanent`,
      body: `The board has seen enough: you are ${club.name}'s head coach, no longer the caretaker.`,
      from: `${club.name} Board`, clubId: club.id, category: 'career',
    });
    return;
  }
  postMessage(world, {
    subject: `${club.name} appoint a new head coach`,
    body: `Thank you for taking the team in a difficult moment. The board has appointed a permanent head coach, and you go back to the under-21s.`,
    from: `${club.name} Board`, clubId: club.id, category: 'career',
  });
  appointManager(world, c.returnTo);
  if (vacancyAt(world, club.id) === undefined) world.vacancies.push({ clubId: club.id, since: world.day, fillsOn: world.day });
}

/**
 * The club appoints someone: a coach out of work whose name fits it, or,
 * failing one, somebody new to the game — so the pool of coaches only grows
 * when it has to.
 */
function fillVacancy(world: World, v: Vacancy): void {
  world.vacancies = world.vacancies.filter((x) => x !== v);
  const club = world.clubs[v.clubId];
  if (club === undefined || club.id === world.userClubId) return;
  let best: Staff | undefined;
  let bestGap = Infinity;
  for (const s of world.staff) {
    if (s.role !== StaffRole.HeadCoach || s.clubId >= 0) continue;
    // Never the coach the club has just shown the door.
    const last = s.spells?.[s.spells.length - 1];
    if (last !== undefined && last.clubId === club.id && world.day - last.to < DAYS_PER_SEASON) continue;
    const gap = Math.abs(s.reputation - club.reputation);
    if (gap < bestGap) {
      best = s;
      bestGap = gap;
    }
  }
  const coach = best !== undefined && bestGap <= Math.max(400, club.reputation * 0.3)
    ? best
    : generateStaff(world, world.rng, club.nation, StaffRole.HeadCoach, club.reputation);
  coach.clubId = club.id;
  club.staff.push(coach.id);
  club.coachSince = world.day;
  club.boardConfidence = CONFIDENCE_START;
  openSpell(coach, club);
  newsCoachAppointed(world, club, coach);
}

// ---- The manager as a coach ---------------------------------------------------------

/**
 * The manager's own attributes, rolled the first time they are needed around
 * the level his name is at — a newcomer to a small club starts modest — on
 * the same 1-20 scale as any coach's. They train his club's players as a
 * head coach's do, and grow with every season he coaches.
 */
export function ensureManagerAttributes(world: World): StaffAttributes {
  const career = world.career;
  if (career.attributes !== undefined) return career.attributes;
  // Chosen as the career began — the points he left unspent spent for him.
  const background = world.manager.background;
  const chosen = background !== undefined ? attributesOf(spendTheRest(background)) : {};
  const level = 4 + (Math.max(600, career.reputation) / 10000) * 11;
  const a = (): number => Math.round(Math.min(20, Math.max(1, world.rng.gaussian(level, 2.4))));
  career.attributes = {
    coachAttacking: a(), coachBlocking: a(), coachServing: a(), coachReception: a(),
    coachSetting: a(), coachTactical: a(), coachMental: a(), coachFitness: a(),
    judgingAbility: a(), potentialAssessment: a(), physiotherapy: a(), sportsScience: a(),
    manManagement: a(), discipline: a(), motivating: a(), workingWithYouth: a(),
    adaptability: a(), loyalty: a(), ambition: a(),
    ...chosen,
  };
  return career.attributes;
}

/**
 * A season's coaching makes a better coach: a few attributes come on a point
 * each — more after a good season, and the weaker ones more readily than
 * those near the top. Returns what improved, for the inbox.
 */
function developManager(world: World, goodSeason: boolean, trophies: number): Array<keyof StaffAttributes> {
  const attrs = ensureManagerAttributes(world);
  const points = 2 + (goodSeason ? 2 : 0) + Math.min(2, trophies);
  const grown: Array<keyof StaffAttributes> = [];
  for (let i = 0; i < points; i++) {
    const room = VISIBLE_STAFF_ATTRIBUTES.filter((k) => attrs[k] < 20);
    if (room.length === 0) break;
    const weights = room.map((k) => 21 - attrs[k]);
    const k = room[world.rng.weightedIndex(weights)];
    attrs[k]++;
    if (!grown.includes(k)) grown.push(k);
  }
  return grown;
}

const ATTRIBUTE_WORDS: Readonly<Record<keyof StaffAttributes, string>> = {
  coachAttacking: 'attacking', coachBlocking: 'blocking', coachServing: 'serving', coachReception: 'reception',
  coachSetting: 'setting', coachTactical: 'tactical', coachMental: 'mental', coachFitness: 'fitness',
  judgingAbility: 'judging ability', potentialAssessment: 'judging potential', physiotherapy: 'physiotherapy',
  sportsScience: 'sports science', manManagement: 'man management', discipline: 'discipline', motivating: 'motivating',
  workingWithYouth: 'working with youth', adaptability: 'adaptability', loyalty: 'loyalty', ambition: 'ambition',
};

// ---- Contracts -------------------------------------------------------------------

/** What a head coach of his standing is paid at this club, a season. */
export function marketWage(club: Club, reputation: number): number {
  const standing = Math.max(club.reputation, reputation * 0.9) / 10000;
  return Math.max(3_000, Math.round((5_000 + Math.pow(standing, 1.5) * 280_000) / 1000) * 1000);
}

/** The 30 June a contract ends on, as a calendar year. */
export function contractEndYear(world: World, c: ManagerContract): number {
  return world.startYear + c.untilSeason + 1;
}

/** Seasons left on a contract after the one in progress: 0 in its last. */
export function seasonsLeft(world: World, c: ManagerContract): number {
  return c.untilSeason - world.season;
}

/** A new job's contract: `years` seasons, counting this one only if most of it is still to run. */
function newContract(world: World, club: Club, years: number): ManagerContract {
  const first = dayOfSeason(world) >= 183 ? world.season + 1 : world.season;
  return { wage: marketWage(club, world.career.reputation), untilSeason: first + years - 1 };
}

/** What the board offers to keep its coach: longer and better paid the happier it is. */
function renewalTerms(world: World, club: Club, current: ManagerContract): ManagerContract {
  const conf = club.boardConfidence;
  const years = conf >= DELIGHTED ? 3 : 2;
  const raise = 0.04 + Math.max(0, conf - RENEW_CONFIDENCE) * 0.004;
  const wage = Math.round(Math.max(current.wage * (1 + raise), marketWage(club, world.career.reputation)) / 1000) * 1000;
  return { wage, untilSeason: Math.max(current.untilSeason + 1, world.season + years) };
}

/** "€120,000 a season, to June 2029" */
export function contractTerms(world: World, c: ManagerContract): string {
  return `${euros(c.wage)} a season, to June ${contractEndYear(world, c)}`;
}

/** The board puts a new contract on the table. */
function offerContract(world: World, club: Club, current: ManagerContract, asked: boolean): ContractOffer {
  const career = world.career;
  const terms = renewalTerms(world, club, current);
  const seasonEnd = world.season * DAYS_PER_SEASON + 349;
  const offer: ContractOffer = {
    id: career.nextContractOfferId ?? 0,
    clubId: club.id,
    terms,
    madeOn: world.day,
    expiresOn: Math.min(seasonEnd, world.day + CONTRACT_OFFER_DAYS),
  };
  career.nextContractOfferId = offer.id + 1;
  career.contractOffer = offer;
  career.contractTalks = world.season;
  const why = asked
    ? 'The board has considered your request and is happy to offer you a new contract'
    : club.boardConfidence >= DELIGHTED
      ? 'The board is delighted with your work and wants to keep you at the club for the long term. It offers you a new contract'
      : 'The board is pleased with your work and would like you to stay on. It offers you a new contract';
  postMessage(world, {
    subject: asked ? 'The board offers you a new contract' : 'A new contract from the board',
    body: `${why}: ${contractTerms(world, terms)}. You are on ${contractTerms(world, current)} now. ` +
      `The offer stands until ${formatDay(world, offer.expiresOn)}.`,
    from: `${club.name} Board`,
    clubId: club.id,
    contractOfferId: offer.id,
    category: 'board',
  });
  return offer;
}

/** Sign the board's offer. */
export function acceptContractOffer(world: World): boolean {
  const career = world.career;
  const offer = career.contractOffer;
  const job = currentJob(world);
  if (offer == null || job === undefined || offer.clubId !== job.clubId || offer.expiresOn < world.day) return false;
  job.contract = { ...offer.terms };
  career.contractOffer = null;
  const club = world.clubs[job.clubId];
  postMessage(world, {
    subject: 'New contract signed',
    body: `You have signed a new contract with ${club?.name ?? 'the club'}: ${contractTerms(world, job.contract)}.`,
    from: `${club?.name ?? 'The'} Board`,
    clubId: job.clubId,
    category: 'board',
  });
  return true;
}

/** Turn the board's offer down. It will not raise the matter again this season — he can still ask. */
export function declineContractOffer(world: World): void {
  const career = world.career;
  if (career.contractOffer == null) return;
  career.contractOffer = null;
  career.contractTalks = world.season;
}

/**
 * Ask the board for a new contract. It offers one if it is happy and the
 * current one has under two seasons to run — or if it is delighted, whatever
 * is left — and otherwise says why not. The answer goes to the inbox either
 * way; the reply is returned for the screen.
 */
export function askForContract(world: World): string {
  const career = world.career;
  const club = userClubOf(world);
  const job = currentJob(world);
  const contract = job?.contract;
  if (club === undefined || job === undefined || contract === undefined) return 'You have no contract to discuss.';
  if (career.contractOffer != null) return 'The board has already put an offer on the table.';
  const asked = career.contractAskedOn ?? -1;
  if (asked >= 0 && world.day - asked < CONTRACT_ASK_DAYS) return 'The board will not discuss your contract again so soon.';
  career.contractAskedOn = world.day;

  const conf = club.boardConfidence;
  const left = seasonsLeft(world, contract);
  let refusal: string | null = null;
  if (world.day - job.startDay < CONTRACT_SETTLE_DAYS) {
    refusal = 'You have only just signed your contract. The board wants to see your work before it talks about a new one.';
  } else if (conf < RENEW_CONFIDENCE) {
    refusal = 'The board wants to see results improve before it talks about a new contract.';
  } else if (left >= 2 && conf < DELIGHTED) {
    refusal = `Your contract runs until June ${contractEndYear(world, contract)}, and the board sees no reason to discuss it yet.`;
  }
  if (refusal === null) {
    offerContract(world, club, contract, true);
    return 'The board has offered you a new contract.';
  }
  postMessage(world, {
    subject: 'No new contract for now',
    body: refusal,
    from: `${club.name} Board`,
    clubId: club.id,
    category: 'board',
  });
  return refusal;
}

/** Why asking for a new contract would get nowhere right now, or null if the board would listen. */
export function contractAskBlock(world: World): string | null {
  const career = world.career;
  if (currentJob(world)?.contract === undefined) return 'You have no contract to discuss.';
  if (career.contractOffer != null) return 'The board has already put an offer on the table.';
  const asked = career.contractAskedOn ?? -1;
  if (asked >= 0 && world.day - asked < CONTRACT_ASK_DAYS) return 'The board will not discuss your contract again so soon.';
  return null;
}

/**
 * The contract's day: an offer left unsigned lapses, and the board raises
 * the contract itself — a year early if it is delighted with its coach, and
 * in his last season by the spring, either with an offer or with word that
 * he will not be kept on.
 */
function contractDay(world: World): void {
  const career = world.career;
  const club = userClubOf(world);
  const job = currentJob(world);
  const offer = career.contractOffer;
  if (offer != null && (club === undefined || offer.clubId !== club.id)) {
    career.contractOffer = null;
  } else if (offer != null && offer.expiresOn < world.day) {
    career.contractOffer = null;
    if (club !== undefined && job?.contract !== undefined) {
      const last = seasonsLeft(world, job.contract) <= 0;
      postMessage(world, {
        subject: 'The contract offer has lapsed',
        body: "You did not sign the board's offer of a new contract in time, and it has been withdrawn." +
          (last ? ' Your contract runs out at the end of the season.' : ''),
        from: `${club.name} Board`,
        clubId: club.id,
        category: 'board',
      });
    }
  }
  const contract = job?.contract;
  if (club === undefined || job === undefined || contract === undefined || career.contractOffer != null) return;
  if (career.contractTalks === world.season || world.day - job.startDay < CONTRACT_SETTLE_DAYS) return;
  const d = dayOfSeason(world);
  if (d < calendarOf(world).leagueStart || d >= seasonCloses(world) || world.day % 7 !== 3) return;

  const left = seasonsLeft(world, contract);
  const conf = club.boardConfidence;
  if (left === 1 && conf >= DELIGHTED && world.rng.chance(0.15)) {
    offerContract(world, club, contract, false);
  } else if (left <= 0 && d >= 120) {
    const decide = d >= CONTRACT_DECISION_DAY;
    if (conf >= RENEW_CONFIDENCE && (decide || world.rng.chance(0.2))) {
      offerContract(world, club, contract, false);
    } else if (decide) {
      career.contractTalks = world.season;
      postMessage(world, {
        subject: 'Your contract will not be renewed',
        body: `The board has decided not to offer you a new contract. Your contract with ${club.name} runs out ` +
          `at the end of the season, on 30 June ${contractEndYear(world, contract)}.`,
        from: `${club.name} Board`,
        clubId: club.id,
        category: 'board',
      });
    }
  }
}

/** The contract has run its course with nobody renewing it: the coach leaves with the season. */
function contractExpires(world: World, club: Club): void {
  const job = currentJob(world);
  leaveClub(world, 'expired');
  postMessage(world, {
    subject: `Your contract with ${club.name} has ended`,
    body: `Your contract as head coach of ${club.name} has come to an end, and you leave the club` +
      `${recordLine(job)}. The board thanks you for your work. Every club looking for a head coach is listed ` +
      'in the Job Centre.',
    from: `${club.name} Board`,
    clubId: club.id,
    category: 'career',
  });
}

// ---- Taking a job, and leaving one ----------------------------------------------

/** Where a first-time head coach's name starts: a little below the club that gave him the job. */
function startingReputation(club: Club): number {
  return clampReputation(Math.max(600, club.reputation * 0.7));
}

/**
 * The summer's comings and goings on the benches, as the career begins: a
 * few clubs are already looking for a coach, and in no great hurry.
 */
function openingMarket(world: World, except: number): void {
  for (const club of world.clubs) {
    if (club.id === except || vacancyAt(world, club.id) !== undefined || !world.rng.chance(0.03)) continue;
    detachHeadCoaches(world, club);
    world.vacancies.push({ clubId: club.id, since: world.day, fillsOn: world.day + world.rng.int(20, 60) });
  }
}

/**
 * Put the user in charge of a club — the career's first job, or a move from
 * wherever he is now. The club's own coach makes way, any other job search
 * ends, and the board sets out what it expects.
 */
export function appointManager(world: World, clubId: number, contract?: ManagerContract): void {
  const club = world.clubs[clubId];
  if (club === undefined) return;
  const career = world.career;
  if (world.userClubId >= 0 && world.userClubId !== clubId) leaveClub(world, 'moved');
  if (career.jobs.length === 0) {
    // His own name, if his background gave him one — or what a first job at this club makes it.
    const background = world.manager.background;
    career.reputation = background !== undefined ? Math.max(career.reputation, backgroundReputation(background)) : startingReputation(club);
    openingMarket(world, clubId);
  }
  ensureManagerAttributes(world);

  detachHeadCoaches(world, club, 'replaced');
  world.vacancies = world.vacancies.filter((v) => v.clubId !== clubId);
  world.userClubId = clubId;
  club.coachSince = world.day;
  club.boardConfidence = CONFIDENCE_START;
  career.jobs.push({
    clubId, startDay: world.day, endDay: -1, exit: null, won: 0, lost: 0, trophies: [],
    contract: contract ?? newContract(world, club, 2),
  });
  career.offers = [];
  career.applications = [];
  career.warning = 0;
  career.warnedOn = -1;
  career.contractOffer = null;
  career.contractTalks = -1;
  career.contractAskedOn = -1;

  welcomeMessages(world);
  receiveManager(world, club);
  newsManagerAppointed(world, club);
  // The cup draws only mean something before the season is under way.
  if (dayOfSeason(world) < seasonOpens(world)) entryNotices(world);
}

/**
 * How a new coach's name goes down, for one whose background gave him it: a board more patient with
 * a big one, a dressing room lifted by it — or left wondering who he is.
 */
function receiveManager(world: World, club: Club): void {
  if (world.manager.background === undefined) return;
  const respect = respectFor(world, club);
  club.boardConfidence = clampConfidence(CONFIDENCE_START + boardRespect(respect));
  const store = world.players;
  for (const p of club.players) store.morale[p] = Math.max(20, Math.min(90, Math.round(store.morale[p] + respect * 6)));
  if (Math.abs(respect) < 0.2) return;
  postMessage(world, {
    subject: respect > 0 ? 'The players are excited by your arrival' : 'The players want to see what you can do',
    body: respect > 0
      ? `Your name has gone down well at ${club.name}. The dressing room is looking forward to working with you, and the board will be patient while you settle in.`
      : `Not everyone at ${club.name} knows your name yet. The dressing room will judge you on what it sees, and the board will want early results.`,
    clubId: club.id,
    category: 'board',
  });
}

/**
 * The user's time at his club is over, whichever way it ended. Business he
 * had in hand ends with the job — talks, bids for his players, scouting
 * missions, press conferences; deals already agreed stand, as the club's.
 * The club starts looking for his successor.
 */
function leaveClub(world: World, exit: JobExit): Club | undefined {
  const club = userClubOf(world);
  if (club === undefined) return undefined;
  const career = world.career;
  const job = currentJob(world);
  if (job !== undefined) {
    job.endDay = world.day;
    job.exit = exit;
  }
  // The dressing room has its say: in the paper, and in his inbox.
  const said = departureReactions(world, club, exit, job?.startDay ?? world.day);
  career.reputation = clampReputation(career.reputation * said);

  world.talks = [];
  world.incomingOffers = [];
  // The club's press have nobody to ask now; the national team's still wait.
  world.pendingInterviews = world.pendingInterviews.filter((s) => s.national !== undefined);
  world.scoutingQueue = [];
  for (const p of club.players) {
    world.players.setFlag(p, PlayerFlag.Transferable, false);
    world.players.setFlag(p, PlayerFlag.LoanListed, false);
  }
  world.userClubId = -1;
  career.warning = 0;
  career.warnedOn = -1;
  career.contractOffer = null;
  openVacancy(world, club);

  if (exit === 'sacked') {
    career.reputation = clampReputation(career.reputation * 0.92);
    career.blockedUntil.set(club.id, world.day + 2 * DAYS_PER_SEASON);
  } else if (exit === 'resigned') {
    career.reputation = clampReputation(career.reputation * 0.97);
    career.blockedUntil.set(club.id, world.day + DAYS_PER_SEASON);
  }
  return club;
}

/** The user walks out on his club. The board accepts; his name takes a small knock. */
export function resign(world: World): boolean {
  const job = currentJob(world);
  const club = leaveClub(world, 'resigned');
  if (club === undefined) return false;
  postMessage(world, {
    subject: `You have resigned from ${club.name}`,
    body: `The board of ${club.name} has accepted your resignation as head coach with immediate effect` +
      `${recordLine(job)}. The club will now look for your successor. Every club looking for a head coach ` +
      'is listed in the Job Centre.',
    from: `${club.name} Board`,
    clubId: club.id,
    category: 'career',
  });
  return true;
}

function sackUser(world: World, reason: string): void {
  const job = currentJob(world);
  const club = leaveClub(world, 'sacked');
  if (club === undefined) return;
  postMessage(world, {
    subject: `Sacked by ${club.name}`,
    body: `The board of ${club.name} has decided to relieve you of your duties as head coach with immediate ` +
      `effect. ${reason} We thank you for your work${recordLine(job)} and wish you well for the future.`,
    from: `${club.name} Board`,
    clubId: club.id,
    category: 'career',
  });
}

// ---- Offers and applications ------------------------------------------------------

/** How likely a club is to want the user, 0-1: his name against theirs. */
export function hiringChance(world: World, club: Club): number {
  const gap = world.career.reputation - club.reputation * 0.85;
  return Math.max(0.03, Math.min(0.95, 0.5 + gap / 2200));
}

function blocked(world: World, clubId: number): boolean {
  const until = world.career.blockedUntil.get(clubId);
  return until !== undefined && until > world.day;
}

/** Why the user can't apply for a club's job right now, or null if he can. */
export function applicationBlock(world: World, clubId: number): string | null {
  const club = world.clubs[clubId];
  const career = world.career;
  if (club === undefined) return 'There is no such club.';
  if (clubId === world.userClubId) return 'You already manage this club.';
  if (career.offers.some((o) => o.clubId === clubId)) return `${club.name} have already offered you the job.`;
  if (career.applications.some((a) => a.clubId === clubId)) return `You have applied, ${club.name} will answer soon.`;
  if (vacancyAt(world, clubId) === undefined) return `${club.name} are not looking for a head coach.`;
  if (blocked(world, clubId)) return `${club.name} will not consider you again so soon.`;
  return null;
}

/** Apply for a vacancy — `interview`, how the interview with the board went; the club answers within a week. */
export function applyForJob(world: World, clubId: number, interview?: number): JobApplication | null {
  if (applicationBlock(world, clubId) !== null) return null;
  const app: JobApplication = { clubId, sentOn: world.day, answerOn: world.day + world.rng.int(3, 7), interview };
  world.career.applications.push(app);
  return app;
}

// ---- Interest in any club -----------------------------------------------------------

/** Approaches to clubs with a coach in post that can wait on an answer at once. */
export const MAX_APPROACHES = 3;
/** A board that turned an approach down won't hear another for this long. */
const APPROACH_COOLDOWN_DAYS = 60;

/**
 * How ready a club's board is to part with its head coach for the user, 0-1: 1 at a club with no
 * coach, next to nothing at one delighted with the man it has — and less still in his first weeks.
 * A name bigger than his turns heads; a smaller one makes the board wonder why it would bother.
 */
export function changeAppetite(world: World, club: Club): number {
  const coach = headCoachOf(world, club);
  if (vacancyAt(world, club.id) !== undefined || coach === undefined) return 1;
  const conf = club.boardConfidence;
  let appetite = conf >= 75 ? 0.06 : conf >= 60 ? 0.15 : conf >= RECOVERED ? 0.32 : conf >= CONCERNED ? 0.55 : 0.8;
  if (world.day - (club.coachSince ?? 0) < GRACE_DAYS) appetite *= 0.4;
  const edge = (world.career.reputation - coach.reputation) / 5000;
  appetite *= Math.max(0.5, Math.min(1.6, 1 + edge));
  return Math.max(0, Math.min(1, appetite));
}

/** How likely a club is to offer the user its job if he asks, 0-1 — whether or not it has a vacancy. */
export function interestChance(world: World, club: Club): number {
  return Math.max(0.01, Math.min(0.95, hiringChance(world, club) * changeAppetite(world, club)));
}

/** Why the user can't make his interest in a club known right now, or null if he can. */
export function interestBlock(world: World, clubId: number): string | null {
  const club = world.clubs[clubId];
  const career = world.career;
  if (club === undefined) return 'There is no such club.';
  if (vacancyAt(world, clubId) !== undefined) return applicationBlock(world, clubId);
  if (clubId === world.userClubId) return 'You already manage this club.';
  if (club.players.length === 0) return `${club.name} have no squad to coach.`;
  if (career.offers.some((o) => o.clubId === clubId)) return `${club.name} have already offered you the job.`;
  if (career.applications.some((a) => a.clubId === clubId)) return `You have made your interest known, ${club.name} will answer soon.`;
  if (blocked(world, clubId)) return `${club.name} will not consider you again so soon.`;
  if (career.applications.filter((a) => a.speculative === true).length >= MAX_APPROACHES) {
    return `You already have ${MAX_APPROACHES} approaches waiting on an answer.`;
  }
  return null;
}

/**
 * Ask a club for its job, vacancy or not. With a vacancy it is an ordinary application; with a coach
 * in post the board takes a little longer, and offers only if it is ready to make a change for him.
 */
export function approachClub(world: World, clubId: number, interview?: number): JobApplication | null {
  if (vacancyAt(world, clubId) !== undefined) return applyForJob(world, clubId, interview);
  if (interestBlock(world, clubId) !== null) return null;
  const app: JobApplication = {
    clubId, sentOn: world.day, answerOn: world.day + world.rng.int(5, 10), interview, speculative: true,
  };
  world.career.applications.push(app);
  return app;
}

/** The board's answer to an approach while its coach is still in post. */
function answerApproach(world: World, app: JobApplication, club: Club): void {
  const coach = headCoachOf(world, club);
  const name = hiringChance(world, club);
  const chance = Math.max(0, Math.min(0.95, (name + (app.interview ?? 0)) * changeAppetite(world, club)));
  if (world.rng.chance(chance)) {
    makeOffer(world, club, true, coach !== undefined
      ? `The board is ready to part company with ${coach.firstName} ${coach.lastName} if you accept.`
      : undefined);
    return;
  }
  world.career.blockedUntil.set(club.id, world.day + APPROACH_COOLDOWN_DAYS);
  const reason = name < 0.2
    ? 'The board is looking for a coach of greater standing than yours, and will not consider a change on those terms.'
    : coach !== undefined && club.boardConfidence >= RECOVERED
      ? `The board has full confidence in ${coach.firstName} ${coach.lastName} and is not looking to make a change.`
      : 'The board has decided to stand by its current head coach for now.';
  postMessage(world, {
    subject: `${club.name} are not looking for a new coach`,
    body: `Thank you for making your interest in ${club.name} known. ${reason} We wish you well in your search.`,
    from: `${club.name} Board`,
    clubId: club.id,
    category: 'career',
  });
}

/**
 * Take a job on offer. From another club, the user leaves that one first,
 * with its board's thanks.
 */
export function acceptJobOffer(world: World, offerId: number): boolean {
  const offer = world.career.offers.find((o) => o.id === offerId);
  const to = offer !== undefined ? world.clubs[offer.clubId] : undefined;
  if (offer === undefined || to === undefined || offer.expiresOn < world.day) return false;
  const job = currentJob(world);
  const terms = offer.contract;
  if (offer.caretaker !== undefined) {
    world.career.caretaker = { clubId: to.id, returnTo: offer.caretaker.returnTo, until: world.day + world.rng.int(21, 45) };
  }
  const from = leaveClub(world, 'moved');
  if (from !== undefined) {
    postMessage(world, {
      subject: `Farewell to ${from.name}`,
      body: `You leave ${from.name} for ${to.name}${recordLine(job)}. The board wishes you well in your new job.`,
      from: `${from.name} Board`,
      clubId: from.id,
      category: 'career',
    });
  }
  appointManager(world, to.id, terms);
  return true;
}

/** Turn a job down. The club moves on, and won't come back for a while. */
export function declineJobOffer(world: World, offerId: number): void {
  const career = world.career;
  const offer = career.offers.find((o) => o.id === offerId);
  if (offer === undefined) return;
  career.offers = career.offers.filter((o) => o !== offer);
  career.blockedUntil.set(offer.clubId, world.day + 90);
}

function makeOffer(world: World, club: Club, applied: boolean, note?: string): JobOffer {
  const career = world.career;
  // A club that has to reach for him offers longer.
  const years = club.reputation < career.reputation * 0.9 ? 3 : 2;
  const contract = newContract(world, club, years);
  const offer: JobOffer = {
    id: career.nextOfferId++,
    clubId: club.id,
    madeOn: world.day,
    expiresOn: world.day + OFFER_DAYS,
    applied,
    contract,
  };
  career.offers.push(offer);
  const league = world.competitions[club.leagueId];
  postMessage(world, {
    subject: applied ? `${club.name} offer you the job` : `${club.name} want you as their head coach`,
    body: (applied
      ? `The board of ${club.name} has considered your application and would like you to become the club's new head coach.`
      : `${club.name} are looking for a new head coach, and the board would like it to be you.`) +
      `${league !== undefined ? ` They play in the ${league.name}, and` : ' The board'} would expect a finish of ` +
      `${ordinal(club.boardExpectation)} or better. The contract: ${contractTerms(world, contract)}. ` +
      `The offer stands until ${formatDay(world, offer.expiresOn)}.${note !== undefined ? ` ${note}` : ''}`,
    from: `${club.name} Board`,
    clubId: club.id,
    jobOfferId: offer.id,
    category: 'career',
  });
  return offer;
}

function answerApplications(world: World): void {
  const career = world.career;
  for (const app of [...career.applications]) {
    if (app.answerOn > world.day) continue;
    career.applications = career.applications.filter((a) => a !== app);
    const club = world.clubs[app.clubId];
    if (club === undefined) continue;
    if (app.speculative === true && vacancyAt(world, club.id) === undefined && club.id !== world.userClubId) {
      answerApproach(world, app, club);
      continue;
    }
    const chance = Math.max(0.02, Math.min(0.97, hiringChance(world, club) + (app.interview ?? 0)));
    if (vacancyAt(world, club.id) !== undefined && world.rng.chance(chance)) {
      makeOffer(world, club, true);
      continue;
    }
    postMessage(world, {
      subject: `Application to ${club.name} unsuccessful`,
      body: `Thank you for your interest in the head coach's job at ${club.name}. After careful consideration, ` +
        'the board has decided not to take your application any further. We wish you well in your search.',
      from: `${club.name} Board`,
      clubId: club.id,
      category: 'career',
    });
  }
}

/** A club the user could be approached by: not his own, not one he fell out with, not one already talking to him. */
function approachable(world: World, clubId: number): boolean {
  const career = world.career;
  return clubId !== world.userClubId && !blocked(world, clubId) &&
    !career.offers.some((o) => o.clubId === clubId) && !career.applications.some((a) => a.clubId === clubId);
}

/**
 * Clubs looking for a coach call the user when his name fits theirs. In work,
 * only a bigger club calls, and only while his own board is happy; out of
 * work, more of them do, and a long enough silence always ends — if nobody is
 * hiring at his level, some struggling club decides it is time for a change.
 */
function approaches(world: World): void {
  const career = world.career;
  const own = userClubOf(world);
  // A national coach who has never had a club hears from one now and then,
  // the way a coach in work does — he is not out of work.
  const nationalOnly = own === undefined && career.jobs.length === 0 && career.nationalTeam !== undefined;
  if (career.jobs.length === 0 && !nationalOnly && (career.nationalJobs?.length ?? 0) === 0 && career.startedOutOfWork !== true) return;
  if (own !== undefined && currentJob(world) === undefined) return;
  const employed = own !== undefined || nationalOnly;
  if (career.offers.length >= (employed ? 1 : 3)) return;
  if (own !== undefined && own.boardConfidence < 50) return;
  if (career.lastApproach >= 0 && world.day - career.lastApproach < (employed ? 42 : 7)) return;

  const rep = career.reputation;
  const outFor = employed ? 0 : world.day - lastJobEnded(world);
  const lower = own !== undefined ? own.reputation * 1.1 : employed ? rep * 0.5 : outFor > 90 ? 0 : rep * 0.35;
  const upper = rep * (employed ? 1.35 : 1.2);
  const candidates = world.vacancies
    .map((v) => world.clubs[v.clubId])
    .filter((c): c is Club => c !== undefined && c.reputation >= lower && c.reputation <= upper && approachable(world, c.id));

  for (const club of candidates) {
    if (!world.rng.chance(employed ? 0.08 : 0.15)) continue;
    makeOffer(world, club, false);
    career.lastApproach = world.day;
    return;
  }

  const quiet = world.day - Math.max(career.lastApproach, lastJobEnded(world));
  if (employed || career.offers.length > 0 || quiet < SILENCE_LIMIT_DAYS) return;
  const club = [...candidates].sort((a, b) => b.reputation - a.reputation)[0] ?? struggler(world, rep);
  if (club === undefined) return;
  if (vacancyAt(world, club.id) === undefined) sackCoach(world, club);
  makeOffer(world, club, false);
  career.lastApproach = world.day;
}

/** The club a little below the user's level whose board is least happy with
 *  its coach — looking further down only if nobody near his level will do. */
function struggler(world: World, rep: number): Club | undefined {
  const within = (lower: number, upper: number): Club | undefined => {
    let best: Club | undefined;
    for (const c of world.clubs) {
      if (c.reputation > upper || c.reputation < lower || !approachable(world, c.id)) continue;
      if (best === undefined || c.boardConfidence < best.boardConfidence) best = c;
    }
    return best;
  };
  return within(rep * 0.6, rep) ?? within(rep * 0.3, Math.max(rep, 800));
}

// ---- The boards --------------------------------------------------------------------

/**
 * Each result moves both clubs' boards: a win they were expected to get is
 * worth little, an upset a lot, and a cup final more than a September league
 * match. The user's record in the job is kept here too.
 */
export function boardResults(world: World, fixtureIds: readonly number[]): void {
  const job = currentJob(world);
  for (const id of fixtureIds) {
    const f = world.fixtures[id];
    if (f === undefined || !f.played) continue;
    const comp = world.competitions[f.competitionId];
    if (comp === undefined || comp.kind === 'international' || comp.kind === 'friendly') continue;
    const home = world.clubs[f.home];
    const away = world.clubs[f.away];
    if (home === undefined || away === undefined) continue;
    const homeWon = f.homeSets > f.awaySets;
    // A derby counts for more than its place in the table.
    const weight = (2 + 3 * f.importance) * (fixtureRivalry(world, f) !== null ? 1.6 : 1);
    judgeResult(home, away, homeWon, weight);
    judgeResult(away, home, !homeWon, weight);
    // On each bench's record.
    for (const [club, won] of [[home, homeWon], [away, !homeWon]] as const) {
      const coach = headCoachOf(world, club);
      if (coach === undefined) continue;
      const spell = openSpell(coach, club);
      if (won) spell.won++;
      else spell.lost++;
    }
    if (job !== undefined && (f.home === job.clubId || f.away === job.clubId)) {
      if ((f.home === job.clubId) === homeWon) job.won++;
      else job.lost++;
    }
  }
  judgeUser(world);
}

function judgeResult(club: Club, opponent: Club, won: boolean, weight: number): void {
  const expected = 1 / (1 + Math.pow(10, (opponent.reputation - club.reputation) / RESULT_SCALE));
  club.boardConfidence = clampConfidence(club.boardConfidence + ((won ? 1 : 0) - expected) * weight);
}

/** On the first of every month in the season, every board looks at the league table against its target. */
function monthlyReview(world: World): void {
  const d = dayOfSeason(world);
  if (d <= calendarOf(world).leagueStart + 2 || d > seasonCloses(world)) return;
  for (const comp of world.competitions) {
    if (comp.kind !== 'league' || comp.table.length === 0) continue;
    [...comp.table].sort(compareTableRows).forEach((row, i) => {
      const club = world.clubs[row.clubId];
      if (club === undefined || row.played < 3) return;
      const gap = i + 1 - club.boardExpectation;
      const delta = gap <= 0 ? Math.min(5, 2 - gap) : -Math.min(10, gap * 2);
      club.boardConfidence = clampConfidence(club.boardConfidence + delta * Math.min(1, row.played / 8));
    });
  }
  judgeUser(world);
}

/**
 * The user's board, whenever its confidence has moved in the season: concern
 * first, then a final warning — and only once that has had time to work, the
 * sack.
 */
function judgeUser(world: World): void {
  const club = userClubOf(world);
  const job = currentJob(world);
  if (club === undefined || job === undefined) return;
  const career = world.career;
  const c = club.boardConfidence;
  if (c >= RECOVERED) {
    career.warning = 0;
    career.warnedOn = -1;
  }
  const d = dayOfSeason(world);
  if (d < seasonOpens(world) || d >= seasonCloses(world) || world.day - job.startDay < GRACE_DAYS) return;

  if (c < SACK_IN_SEASON && career.warning >= 2 && world.day - career.warnedOn >= WARNING_NOTICE_DAYS) {
    sackUser(world, 'Results have fallen far short of what the club expects, and the board no longer believes they will improve.');
    return;
  }
  if (c < FINAL_WARNING && career.warning < 2) {
    career.warning = 2;
    career.warnedOn = world.day;
    postMessage(world, {
      subject: 'Final warning from the board',
      body: `The board's patience is running out. Results at ${club.name} must improve immediately, ` +
        'another poor run and the board will have no choice but to act.',
      clubId: club.id,
      category: 'board',
    });
  } else if (c < CONCERNED && career.warning < 1) {
    career.warning = 1;
    postMessage(world, {
      subject: 'The board is concerned',
      body: `The board has noted ${club.name}'s recent results with concern. We expect a finish of ` +
        `${ordinal(club.boardExpectation)} or better, and we expect to see an improvement soon.`,
      clubId: club.id,
      category: 'board',
    });
  }
}

/** Every AI board sits down once a week in the season; those at the end of their tether may act. */
function boardsAct(world: World): void {
  const d = dayOfSeason(world);
  if (d < seasonOpens(world) || d >= seasonCloses(world)) return;
  for (const club of world.clubs) {
    if (club.id === world.userClubId || club.boardConfidence >= SACK_IN_SEASON) continue;
    if (world.day - club.coachSince < GRACE_DAYS || vacancyAt(world, club.id) !== undefined) continue;
    if (world.rng.chance(0.3)) sackCoach(world, club);
  }
}

/**
 * The job market's day, each morning: offers left unanswered lapse,
 * applications are answered, clubs that have waited long enough appoint a
 * coach — and on the first of the month and once a week, the boards meet.
 */
export function careerDay(world: World): void {
  const career = world.career;
  career.offers = career.offers.filter((o) => o.expiresOn >= world.day);
  answerApplications(world);
  contractDay(world);
  caretakerDay(world);
  for (const v of [...world.vacancies]) {
    if (v.fillsOn > world.day) continue;
    if (career.offers.some((o) => o.clubId === v.clubId) || career.applications.some((a) => a.clubId === v.clubId)) continue;
    fillVacancy(world, v);
  }
  if (MONTH_STARTS.includes(dayOfSeason(world))) monthlyReview(world);
  if (world.day % 7 === 3) {
    boardsAct(world);
    approaches(world);
  }
}

// ---- The end of a season -------------------------------------------------------------

/** Where a club finished its league, captured before promotion and relegation reshuffle the divisions. */
export interface SeasonFinish {
  pos: number;
  teams: number;
  tier: number;
}

export function captureFinishes(world: World): Map<number, SeasonFinish> {
  const out = new Map<number, SeasonFinish>();
  for (const comp of world.competitions) {
    if (comp.kind !== 'league' || !comp.table.some((r) => r.played > 0)) continue;
    finalStandingsOrder(comp).forEach((clubId, i) => {
      out.set(clubId, { pos: i + 1, teams: comp.table.length, tier: comp.tier });
    });
  }
  return out;
}

/** The day a title was settled: a cup's final, a league's season end. */
function decidedOn(world: World, comp: Competition): number {
  const rounds = comp.cup?.bracket?.rounds;
  const final = rounds !== undefined ? rounds[rounds.length - 1]?.[0] : undefined;
  if (isCupCompetition(comp) && final !== undefined && final.fixtureId >= 0) {
    return world.fixtures[final.fixtureId]?.day ?? world.day;
  }
  return world.day;
}

/** Titles go on the record of whichever of the user's jobs was current when they were won. */
function creditTrophies(world: World, record: SeasonRecord): void {
  for (const c of record.champions) {
    const comp = world.competitions[c.competitionId];
    if (comp === undefined) continue;
    const day = decidedOn(world, comp);
    const job = world.career.jobs.find((j) =>
      j.clubId === c.winner && j.startDay <= day && (j.endDay < 0 || j.endDay >= day));
    job?.trophies.push({ competitionId: comp.id, season: record.season });
  }
}

/**
 * The season's reckoning, once promotion and relegation are settled: every
 * board weighs where its club finished against the target it set, the title,
 * the cups and the division it will play in next — and decides whether its
 * coach starts the next season. The user hears the verdict either way.
 */
export function seasonReckoning(world: World, record: SeasonRecord, finishes: Map<number, SeasonFinish>): void {
  const cupsWon = new Map<number, number>();
  for (const c of record.champions) {
    const comp = world.competitions[c.competitionId];
    if (comp !== undefined && isCupCompetition(comp)) cupsWon.set(c.winner, (cupsWon.get(c.winner) ?? 0) + 1);
  }
  creditTrophies(world, record);
  const userId = currentJob(world) !== undefined ? world.userClubId : -1;

  for (const club of world.clubs) {
    const finish = finishes.get(club.id);
    const cups = cupsWon.get(club.id) ?? 0;
    let delta = cups * 8;
    if (finish !== undefined) {
      const gap = finish.pos - club.boardExpectation;
      delta += gap <= 0 ? Math.min(20, 6 - 4 * gap) : -Math.min(30, 7 * gap);
      if (finish.pos === 1) delta += 15;
      if (club.tier < finish.tier) delta += 20;
      if (club.tier > finish.tier) delta -= 35;
    }
    club.boardConfidence = clampConfidence(club.boardConfidence + delta);

    if (club.id === userId) {
      userVerdict(world, club, finish, cups);
    } else if (club.id !== world.userClubId && club.boardConfidence < SACK_AT_SEASON_END &&
      vacancyAt(world, club.id) === undefined && world.rng.chance(0.5)) {
      sackCoach(world, club);
    }
    // A new season is a fresh start — mostly.
    club.boardConfidence = Math.round(club.boardConfidence * 0.5 + CONFIDENCE_START * 0.5);
  }
}

/** The user's season, as his board and the wider game see it. */
function userVerdict(world: World, club: Club, finish: SeasonFinish | undefined, cups: number): void {
  const career = world.career;
  const target = club.boardExpectation;

  let rep = career.reputation;
  if (finish !== undefined) {
    rep += (target - finish.pos) * 70;
    if (finish.pos === 1) rep += 350;
    if (club.tier < finish.tier) rep += 200;
    if (club.tier > finish.tier) rep -= 300;
  }
  rep += cups * 150;
  // Managing a big club makes a name; a small one keeps it modest.
  rep += (club.reputation - rep) * 0.08;
  career.reputation = clampReputation(rep);

  if (club.boardConfidence < SACK_AT_SEASON_END) {
    sackUser(world, finish !== undefined
      ? `Finishing ${ordinal(finish.pos)} against a target of ${ordinal(target)} is not good enough, and the board has decided to make a change before the new season.`
      : 'The board has decided to make a change before the new season.');
    return;
  }
  // A season in the dugout, whatever comes of it.
  const grown = developManager(world, finish !== undefined && finish.pos <= target, cups);
  if (grown.length > 0) {
    postMessage(world, {
      subject: 'Your development as a coach',
      body: `Another season on the training court has made you a better coach: your ` +
        `${grown.map((k) => ATTRIBUTE_WORDS[k]).join(', ')} ${grown.length === 1 ? 'has' : 'have'} come on. ` +
        'Your attributes are on your profile.',
      clubId: club.id,
      category: 'career',
    });
  }

  const contract = currentJob(world)?.contract;
  if (contract !== undefined && seasonsLeft(world, contract) <= 0) {
    contractExpires(world, club);
    return;
  }
  career.warning = 0;
  career.warnedOn = -1;

  const parts: string[] = [];
  if (finish !== undefined) {
    parts.push(finish.pos < target
      ? `Finishing ${ordinal(finish.pos)} beat the board's target of ${ordinal(target)}.`
      : finish.pos === target
        ? `Finishing ${ordinal(finish.pos)} met the board's target.`
        : `Finishing ${ordinal(finish.pos)} fell short of the board's target of ${ordinal(target)}.`);
    if (club.tier < finish.tier) parts.push('Promotion is a tremendous achievement.');
    if (club.tier > finish.tier) parts.push('Relegation is a heavy blow for the club.');
  }
  if (cups > 0) parts.push(`${cups === 1 ? 'A trophy' : `${cups} trophies`} in the cabinet adds to the season.`);
  parts.push(`The board is ${boardMood(club.boardConfidence).toLowerCase()} with your work.`);
  if (club.boardConfidence < CONCERNED) parts.push('Next season has to be better.');
  postMessage(world, {
    subject: 'The board\'s verdict on the season',
    body: parts.join(' '),
    clubId: club.id,
    category: 'board',
  });
}

/**
 * Each board's target for the season: where its club ranks by standing in its
 * division, a place's leeway for all but the favourites, and survival for the
 * clubs at the foot of a division with somewhere to go down to.
 */
export function setBoardExpectations(world: World): void {
  const hasBelow = new Set<string>();
  for (const comp of world.competitions) {
    if (comp.kind === 'league') hasBelow.add(`${comp.nation}:${comp.tier - 1}`);
  }
  for (const comp of world.competitions) {
    if (comp.kind !== 'league' || comp.participants.length === 0) continue;
    const n = comp.participants.length;
    const drop = dropPlacesOf(world, comp);
    const survival = hasBelow.has(`${comp.nation}:${comp.tier}`) && drop > 0
      ? n - drop
      : n;
    [...comp.participants]
      .sort((a, b) => world.clubs[b].reputation - world.clubs[a].reputation)
      .forEach((id, i) => {
        const rank = i + 1;
        world.clubs[id].boardExpectation = Math.max(1, Math.min(survival, rank <= 2 ? rank : rank + 1));
      });
  }
}

/** The board's target for the season ahead, sent to the user as it begins. */
export function seasonObjectives(world: World): void {
  const club = userClubOf(world);
  if (club === undefined || currentJob(world) === undefined) return;
  const league = world.competitions[club.leagueId];
  const f = club.finances;
  postMessage(world, {
    subject: `Objectives for ${seasonName(world, world.season)}`,
    body: `For the ${seasonName(world, world.season)} season the board expects a finish of ` +
      `${ordinal(club.boardExpectation)} or better${league !== undefined ? ` in the ${league.name}` : ''}. ` +
      `You have ${euros(f.transferBudget)} for transfers and a wage budget of ${euros(f.wageBudget)} a season.`,
    clubId: club.id,
    category: 'board',
  });
}

/**
 * Bring a save from before careers existed up to date: the club it was
 * managing becomes its first job, and the board that never had a say takes
 * over from the coach who was only ever there on paper.
 */
export function backfillCareer(world: World): void {
  world.career ??= newCareer();
  world.vacancies ??= [];
  for (const club of world.clubs) club.coachSince ??= 0;
  const club = userClubOf(world);
  if (club === undefined) return;
  if (world.career.jobs.length === 0) {
    world.career.reputation = startingReputation(club);
    world.career.jobs.push({
      clubId: club.id, startDay: world.season * DAYS_PER_SEASON, endDay: -1, exit: null, won: 0, lost: 0, trophies: [],
    });
    detachHeadCoaches(world, club);
  }
  ensureManagerAttributes(world);
  // Saves from before contracts: the job runs to the end of next season.
  const job = currentJob(world);
  if (job !== undefined && job.contract === undefined) {
    job.contract = { wage: marketWage(club, world.career.reputation), untilSeason: world.season + 1 };
  }
}
