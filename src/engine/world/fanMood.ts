/**
 * How the supporters feel about the club, 0-100.
 *
 * It moves with what they care about: results, a derby above all; a star
 * signed, a favourite sold (to a rival, worse); the price of a ticket. Week
 * by week it settles back towards a shrug. And it matters: a happy following
 * comes in bigger numbers (arena.ts) and makes more noise for the home side,
 * lifts the dressing room a little, and the board notice it.
 *
 * The manager's club's supporters' group writes to him when something moves
 * them, and posts on the feed.
 */

import type { Club } from '../model/club.ts';
import { arenaWear } from './arena.ts';
import { fanName } from './fans.ts';
import { postMessage } from './inbox.ts';
import { rivalryInfo } from './rivals.ts';
import type { Fixture, World } from './world.ts';

/** Something that moved the supporters: when, how far, and what they said about it. */
export interface FanMoodEvent {
  day: number;
  delta: number;
  text: string;
  /** What the supporters' group posted on the feed about it. */
  post?: string;
}

/** Where the mood settles, left alone. */
const RESTING = 55;
/** How many of the things that moved them the manager's club keeps. */
const EVENTS_KEPT = 16;
/** The supporters' group writes at most this often, a derby aside. */
const NOTE_GAP_DAYS = 12;

export function fanMoodOf(club: Club): number {
  return club.fanMood ?? RESTING;
}

export type FanMoodWord = 'Ecstatic' | 'Happy' | 'Content' | 'Restless' | 'Angry';

export function fanMoodWord(m: number): FanMoodWord {
  return m >= 80 ? 'Ecstatic' : m >= 65 ? 'Happy' : m >= 45 ? 'Content' : m >= 30 ? 'Restless' : 'Angry';
}

/** The supporters' group, as it signs its letters. */
export function supportersGroup(club: Club): string {
  return `${fanName(club)} Supporters' Trust`;
}

/** Move a club's mood; the manager's club remembers why. */
export function nudgeFanMood(world: World, club: Club, delta: number, text?: string, post?: string): void {
  const before = fanMoodOf(club);
  if (!Number.isFinite(delta)) return;
  club.fanMood = Math.round(Math.max(5, Math.min(98, before + delta)) * 10) / 10;
  if (club.id !== world.userClubId || text === undefined) return;
  const log = (club.fanLog ??= []);
  log.push({ day: world.day, delta: Math.round((club.fanMood - before) * 10) / 10, text, ...(post !== undefined ? { post } : {}) });
  if (log.length > EVENTS_KEPT) log.splice(0, log.length - EVENTS_KEPT);
  // Crossing into delight, or into anger: the group writes.
  const word = fanMoodWord(club.fanMood);
  if (word !== fanMoodWord(before) && (word === 'Ecstatic' || word === 'Angry')) {
    supportersNote(world, club, word === 'Ecstatic' ? 'The supporters are with you' : 'The supporters are angry',
      word === 'Ecstatic'
        ? `The mood on the terraces has never been better. ${text} Keep it going and the arena will be full every week.`
        : `We have to tell you how the supporters feel: angry. ${text} We want to see a reaction, on the court and from the club.`,
      true);
  }
}

/** The supporters' group writes to the manager — not more than every few weeks, unless it can't wait. */
function supportersNote(world: World, club: Club, subject: string, body: string, urgent = false): void {
  if (!urgent && club.fanNoteDay !== undefined && world.day - club.fanNoteDay < NOTE_GAP_DAYS) return;
  club.fanNoteDay = world.day;
  postMessage(world, { category: 'news', from: supportersGroup(club), clubId: club.id, subject, body });
}

/** A competitive match played: both sets of supporters react, a derby far more, an upset more than the expected. */
export function fanMoodAfterMatch(world: World, f: Fixture): void {
  const comp = world.competitions[f.competitionId];
  if (comp === undefined || comp.kind === 'friendly' || comp.kind === 'international' || f.forfeit !== undefined) return;
  const rivalry = rivalryInfo(world, f.home, f.away);
  const swing = rivalry?.kind === 'derby' ? 2.6 : rivalry?.kind === 'classic' ? 2 : 1;
  const homeWon = f.homeSets > f.awaySets;
  const importance = Number.isFinite(f.importance) ? f.importance : 0.5;
  const big = (comp.kind !== 'league' ? 1.3 : 1) * (0.8 + Math.max(0, Math.min(1, importance)) * 0.5);
  for (const [id, won] of [[f.home, homeWon], [f.away, !homeWon]] as const) {
    const club = world.clubs[id];
    const other = world.clubs[id === f.home ? f.away : f.home];
    if (club === undefined || other === undefined) continue;
    // Beating a bigger club is worth more; losing to a smaller one hurts more.
    const gap = Math.max(-1, Math.min(1, (other.reputation - club.reputation) / 3000));
    const sets = Math.abs(f.homeSets - f.awaySets);
    const delta = (won ? 2.2 + 1.2 * gap + (sets >= 3 ? 0.6 : 0) : -(2.4 - 1.1 * gap + (sets >= 3 ? 0.6 : 0))) * swing * big;
    const score = id === f.home ? `${f.homeSets}-${f.awaySets}` : `${f.awaySets}-${f.homeSets}`;
    if (club.id !== world.userClubId) {
      nudgeFanMood(world, club, delta);
      continue;
    }
    const title = rivalry?.title;
    const text = rivalry !== null && title !== undefined
      ? won ? `${title[0].toUpperCase()}${title.slice(1)} won, ${score} against ${other.name}.` : `${title[0].toUpperCase()}${title.slice(1)} lost, ${score} to ${other.name}.`
      : won ? `Beat ${other.name} ${score}.` : `Lost ${score} to ${other.name}.`;
    const post = rivalry !== null
      ? won ? `${fanName(other).toUpperCase()} BEATEN. Our night, our club, our bragging rights. Thank you, team! 💙` : 'Losing to them is not acceptable. We expect a reaction. Every one of you.'
      : undefined;
    nudgeFanMood(world, club, delta, text, post);
    if (rivalry !== null) {
      supportersNote(world, club, won ? `${title![0].toUpperCase()}${title!.slice(1)} is ours` : `${title![0].toUpperCase()}${title!.slice(1)}: not good enough`,
        won
          ? `On behalf of every supporter: thank you. Beating ${other.name} ${score} is what we live for. The whole city will be talking about it for weeks.`
          : `We will be honest with you. Losing ${title} ${score} hurts more than any other result. We were loud from the first serve to the last; we expect the team to fight as hard in the return match.`,
        true);
    }
  }
}

/** A star signed: the supporters are excited. */
export function fanMoodSigning(world: World, club: Club, p: number): void {
  const store = world.players;
  const better = club.players.filter((q) => q !== p && store.currentAbility[q] > store.currentAbility[p]).length;
  if (better > 2) return;
  const name = store.fullName(p);
  nudgeFanMood(world, club, better === 0 ? 6 : 4, `${name} signed.`, better === 0 ? `${name} is ours! Welcome to the best supporters in the country. 🏐` : undefined);
}

/** A player sold: a favourite, one of the club's two best, is missed — and sold to a rival, resented. */
export function fanMoodSale(world: World, club: Club, p: number, toClubId: number): void {
  const store = world.players;
  const better = club.players.filter((q) => q !== p && store.currentAbility[q] > store.currentAbility[p]).length;
  if (better > 1) return;
  const name = store.fullName(p);
  const to = world.clubs[toClubId];
  const rival = to !== undefined && rivalryInfo(world, club.id, to.id) !== null;
  nudgeFanMood(world, club, rival ? -12 : -6, rival ? `${name} sold to ${to!.name}, of all clubs.` : `${name} sold.`,
    rival ? `Selling ${name} to THEM? Shameful. The board owes every supporter an explanation.` : `Gutted to see ${name} go. One of our own.`);
  if (club.id === world.userClubId) {
    supportersNote(world, club, rival ? `${name} to ${to!.name}?` : `Losing ${name}`,
      rival
        ? `Selling ${name} to ${to!.name} is a betrayal of everyone who pays to watch this club. We expect the money to be spent, and spent well.`
        : `${name} was the one the kids wanted on the back of their shirts. We hope the club knows what it is doing.`,
      rival);
  }
}

/**
 * The week: every club's mood settles back a little; dear tickets grate;
 * the arena wears. A happy following lifts the dressing room; the manager's
 * board take note of it.
 */
export function fanMoodWeek(world: World): void {
  const store = world.players;
  for (const club of world.clubs) {
    if (club.players.length === 0) continue;
    arenaWear(club);
    const m = fanMoodOf(club);
    const price = club.ticketPrice ?? 1;
    // A dear ticket grates; a cheap one is noticed, a little.
    const priceDrag = price > 1 ? -(price - 1) * 4 : (1 - price) * 2;
    club.fanMood = Math.round(Math.max(5, Math.min(98, m + (RESTING - m) * 0.05 + priceDrag)) * 10) / 10;
    // The terraces and the dressing room.
    const lift = Math.abs(m - RESTING) >= 12 ? Math.sign(m - RESTING) : 0;
    if (lift !== 0) for (const p of club.players) store.morale[p] = Math.max(0, Math.min(100, store.morale[p] + lift));
    if (club.id !== world.userClubId) continue;
    club.boardConfidence = Math.max(0, Math.min(100, club.boardConfidence + ((m - RESTING) / 45) * 0.5));
    if (price >= 1.2 && m < 50) {
      supportersNote(world, club, 'Ticket prices',
        `Supporters are telling us they can't keep paying these prices. Fewer of them are coming, and the ones who do are not happy. Please think again about the tickets.`);
    }
  }
}
