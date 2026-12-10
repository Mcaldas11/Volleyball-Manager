/**
 * Who the manager was before the career began, as Football Manager asks it: how high he played
 * and in which position, and the coaching badges he holds. The two together set the name he starts
 * with, which decides who would have him as their coach, what his board and his players make of
 * him, and how good a coach he is on day one: the points he can spread over his attributes.
 *
 * A career from before backgrounds, or a manager without one, starts the old way: any club can be
 * taken, and the club he takes makes his name.
 */

import { Position } from '../model/positions.ts';
import { VISIBLE_STAFF_ATTRIBUTES, type StaffAttributes } from '../model/staff.ts';
import type { Club } from '../model/club.ts';
import { LICENCE_ORDER, type Licence } from './licences.ts';
import type { World } from './world.ts';

export type PlayingLevel = 'none' | 'amateur' | 'lower' | 'pro' | 'national' | 'world';
/** The badge held as the career begins: none, or a licence of the Courses page. */
export type Badge = 'none' | Licence;

export interface CoachBackground {
  playing: PlayingLevel;
  /** The position he played, null if he never did, or it isn't said. */
  position: Position | null;
  badge: Badge;
  /** The attributes as he set them, absent: as his background suggests. */
  attributes?: Partial<Record<keyof StaffAttributes, number>>;
}

interface PlayingDef { id: PlayingLevel; name: string; text: string; reputation: number }
interface BadgeDef { id: Badge; name: string; text: string; reputation: number }

export const PLAYING_LEVELS: readonly PlayingDef[] = [
  { id: 'none', name: 'Never played', text: 'New to the court', reputation: 0 },
  { id: 'amateur', name: 'Amateur', text: 'Regional leagues, for the love of it', reputation: 300 },
  { id: 'lower', name: 'Lower divisions', text: 'Semi-professional, below the top flight', reputation: 900 },
  { id: 'pro', name: 'Top-flight professional', text: 'A career in a first division', reputation: 2300 },
  { id: 'national', name: 'National team', text: 'Capped by your country', reputation: 4300 },
  { id: 'world', name: 'World-class international', text: 'Medals, and a name everyone knows', reputation: 6500 },
];

export const BADGES: readonly BadgeDef[] = [
  { id: 'none', name: 'No badges', text: 'Nothing on paper yet', reputation: 0 },
  { id: 'N1', name: 'National Level I', text: 'Grassroots and youth teams', reputation: 150 },
  { id: 'L2', name: 'National Level II', text: 'Lower national divisions', reputation: 400 },
  { id: 'L1', name: 'National Level III', text: 'The top national badge', reputation: 800 },
  { id: 'F1', name: 'FIVB Level I', text: 'The first international course', reputation: 1300 },
  { id: 'F2', name: 'FIVB Level II', text: 'For coaches of professional teams', reputation: 1900 },
  { id: 'Pro', name: 'FIVB Level III', text: 'The highest licence in the sport', reputation: 2600 },
];

/** What the form starts on: someone who knows the game, with a name a modest club would consider. */
export const DEFAULT_BACKGROUND: CoachBackground = { playing: 'lower', position: Position.OutsideHitter, badge: 'L2' };

const playingIndex = (b: CoachBackground): number => Math.max(0, PLAYING_LEVELS.findIndex((l) => l.id === b.playing));
const badgeIndex = (b: CoachBackground): number => Math.max(0, BADGES.findIndex((l) => l.id === b.badge));

/** A complete unknown still has something to lose. */
const UNKNOWN = 500;

/** The name he starts with, 0-10000, on the same scale as a club's reputation. */
export function backgroundReputation(b: CoachBackground): number {
  return UNKNOWN + PLAYING_LEVELS[playingIndex(b)].reputation + BADGES[badgeIndex(b)].reputation;
}

/** A name that size, in words. */
export function coachStanding(reputation: number): string {
  if (reputation >= 8000) return 'World class';
  if (reputation >= 6000) return 'Continental';
  if (reputation >= 4000) return 'National';
  if (reputation >= 2200) return 'Regional';
  if (reputation >= 1000) return 'Local';
  return 'Sunday league';
}

// ---- Who would have him ----------------------------------------------------------------------

/** From here up, his name opens every door. */
const ANY_CLUB = 6800;

/** The most reputed club (or federation) that would start a career with him, Infinity when any would. */
export function reachOf(b: CoachBackground | undefined): number {
  if (b === undefined) return Infinity;
  const rep = backgroundReputation(b);
  return rep >= ANY_CLUB ? Infinity : Math.round(rep * 1.35 + 700);
}

/** Whether a club would give him his first job. */
export function clubWouldHire(world: World, club: Club): boolean {
  return club.reputation <= reachOf(world.manager.background);
}

// ---- How he is received ----------------------------------------------------------------------

/**
 * What a club's board and players make of his name, -1 (who is he?) to 1 (a star walks in): his
 * reputation against the club's. Nothing either way for a manager whose career has no background.
 */
export function respectFor(world: World, club: Club): number {
  if (world.manager.background === undefined) return 0;
  const expected = Math.max(600, club.reputation * 0.7);
  return Math.max(-1, Math.min(1, (world.career.reputation / expected - 1) * 1.1));
}

/** What the board adds to, or takes from, the benefit of the doubt it gives a new coach. */
export function boardRespect(respect: number): number {
  return Math.round(respect * (respect < 0 ? 8 : 12));
}

// ---- The coach he is -------------------------------------------------------------------------

type Attr = keyof StaffAttributes;
export const COACH_ATTRIBUTES = VISIBLE_STAFF_ATTRIBUTES;
export const ATTRIBUTE_MIN = 1;

/** What each position teaches a man about the game. */
const POSITION_KNOWS: Readonly<Record<Position, readonly Attr[]>> = {
  [Position.Setter]: ['coachSetting', 'coachTactical'],
  [Position.Opposite]: ['coachAttacking', 'coachServing'],
  [Position.OutsideHitter]: ['coachAttacking', 'coachReception'],
  [Position.MiddleBlocker]: ['coachBlocking', 'coachAttacking'],
  [Position.Libero]: ['coachReception', 'coachMental'],
};

/** What playing the game gives a coach, against what the classroom does: points over, or under, his average. */
const FROM_PLAYING: Readonly<Partial<Record<Attr, number>>> = {
  coachAttacking: 1, coachBlocking: 1, coachServing: 1, coachReception: 1, coachSetting: 1, coachMental: 1,
  motivating: 2, manManagement: 1, discipline: 1, judgingAbility: 1, sportsScience: -2, physiotherapy: -3, coachTactical: -1,
};
const FROM_BADGES: Readonly<Partial<Record<Attr, number>>> = {
  coachTactical: 3, manManagement: 1, coachFitness: 1, sportsScience: 1, workingWithYouth: 1, potentialAssessment: 1,
  coachMental: 1, physiotherapy: -2, motivating: -1,
};

/** His average attribute, 1-20: the level any coach of his name is at. */
function averageOf(b: CoachBackground): number {
  return 4 + (backgroundReputation(b) / 10000) * 11;
}

/** Every point he has to his name, over all the attributes a profile shows. */
export function attributeTotal(b: CoachBackground): number {
  return Math.round(averageOf(b) * COACH_ATTRIBUTES.length);
}

/** The most any one attribute can be as a career begins. */
export function attributeCap(b: CoachBackground): number {
  return Math.min(20, Math.round(averageOf(b) + 5));
}

/** The points kept back for him to place as he likes. */
export function freePoints(b: CoachBackground): number {
  return 8 + 2 * Math.max(playingIndex(b), badgeIndex(b));
}

/** The attributes as they stand, every one of them, for a background whose own are set or not. */
export type CoachSheet = Record<Attr, number>;

const sumOf = (a: Partial<Record<Attr, number>>): number => COACH_ATTRIBUTES.reduce((t, k) => t + (a[k] ?? 0), 0);

/** What his background makes of him, before he places the points of his own. */
export function suggestedAttributes(b: CoachBackground): CoachSheet {
  const p = playingIndex(b) / (PLAYING_LEVELS.length - 1);
  const s = badgeIndex(b) / (BADGES.length - 1);
  const cap = attributeCap(b);
  const knows = b.playing === 'none' || b.position === null ? [] : POSITION_KNOWS[b.position];
  const target = attributeTotal(b) - freePoints(b);
  const want = COACH_ATTRIBUTES.map((k) => (FROM_PLAYING[k] ?? 0) * p + (FROM_BADGES[k] ?? 0) * s + (knows.includes(k) ? 1 + p : 0));
  const mean = want.reduce((x, y) => x + y, 0) / want.length;
  const out = {} as CoachSheet;
  COACH_ATTRIBUTES.forEach((k, i) => {
    out[k] = clampAttr(target / COACH_ATTRIBUTES.length + want[i] - mean, cap);
  });
  level(out, target, cap);
  return out;
}

const clampAttr = (v: number, cap: number): number => Math.max(ATTRIBUTE_MIN, Math.min(cap, Math.round(v)));

/** Bring a sheet to `total`, a point at a time: round the list, skipping whatever can go no further. */
function level(a: CoachSheet, total: number, cap: number): void {
  let diff = total - sumOf(a);
  for (let i = 0, idle = 0; diff !== 0 && idle < COACH_ATTRIBUTES.length; i++) {
    const k = COACH_ATTRIBUTES[i % COACH_ATTRIBUTES.length];
    const step = Math.sign(diff);
    const next = a[k] + step;
    if (next < ATTRIBUTE_MIN || next > cap) { idle++; continue; }
    idle = 0;
    a[k] = next;
    diff -= step;
  }
}

/** The attributes he has chosen, or what his background suggests. */
export function attributesOf(b: CoachBackground): CoachSheet {
  return { ...suggestedAttributes(b), ...b.attributes };
}

/** The points still to place. */
export function pointsLeft(b: CoachBackground): number {
  return attributeTotal(b) - sumOf(attributesOf(b));
}

/** A point onto an attribute, or off it. The background unchanged when there is no room, or no point to spend. */
export function nudgeAttribute(b: CoachBackground, k: Attr, by: 1 | -1): CoachBackground {
  const now = attributesOf(b);
  const next = now[k] + by;
  if (next < ATTRIBUTE_MIN || next > attributeCap(b) || (by > 0 && pointsLeft(b) <= 0)) return b;
  return { ...b, attributes: { ...now, [k]: next } };
}

/** Whatever is left to spend, spent evenly: what the career takes up when he leaves points on the table. */
export function spendTheRest(b: CoachBackground): CoachBackground {
  if (pointsLeft(b) <= 0) return b;
  const a = attributesOf(b);
  level(a, attributeTotal(b), attributeCap(b));
  return { ...b, attributes: a };
}

/** A background read back from storage, made good: null if it is none. Attributes beyond the budget are dropped. */
export function cleanBackground(raw: unknown): CoachBackground | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const v = raw as Partial<CoachBackground>;
  if (!PLAYING_LEVELS.some((l) => l.id === v.playing) || !BADGES.some((l) => l.id === v.badge)) return null;
  const position = v.playing !== 'none' && Number.isInteger(v.position) && v.position! >= 0 && v.position! <= Position.Libero ? v.position! : null;
  const b: CoachBackground = { playing: v.playing!, position, badge: v.badge! };
  const a = v.attributes;
  if (typeof a !== 'object' || a === null) return b;
  const cap = attributeCap(b);
  const whole = COACH_ATTRIBUTES.every((k) => Number.isInteger(a[k]) && a[k]! >= ATTRIBUTE_MIN && a[k]! <= cap);
  if (!whole || sumOf(a) > attributeTotal(b)) return b;
  return { ...b, attributes: Object.fromEntries(COACH_ATTRIBUTES.map((k) => [k, a[k]!])) };
}

/** The licence a badge is, on the Courses page. */
export function licenceFrom(b: CoachBackground | undefined): Licence | undefined {
  return b === undefined || b.badge === 'none' || !LICENCE_ORDER.includes(b.badge) ? undefined : b.badge;
}
