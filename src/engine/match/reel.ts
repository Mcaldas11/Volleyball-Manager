/**
 * A match's highlight reel: the three or four rallies of the manager's own
 * matches worth watching again after the final whistle.
 *
 * Beside the month's best point and play (highlights.ts), a match the engine
 * is asked to keep a reel for weighs every rally it plays for the reel too:
 * the longest rallies, a set or match point won, a comeback finished off, an
 * ace, a big block, and each player's best kill, so the MVP's can be shown
 * whoever he was. Nothing here rolls a die: the reel only watches, so the
 * match goes exactly as it would without it.
 *
 * Every rally is kept whole, as a Highlight: the court as it stood, who
 * played where, every contact, so the live court can play it out again.
 * Kept in a save, each is trimmed of what the court never reads (see
 * compactHighlight), a couple of kilobytes a rally.
 */

import type { RallyContact, RallyLogEntry } from './engine.ts';
import { pressureOf, rateRally, type Highlight } from './highlights.ts';

/** What a rally on the reel is remembered for. */
export type ReelTag = 'matchPoint' | 'setPoint' | 'comeback' | 'longRally' | 'block' | 'ace' | 'kill' | 'mvpKill';

/** At most this many rallies on a match's reel. */
export const REEL_SIZE = 4;
/** Candidates held while the match goes on: enough for a varied four. */
const POOL = 10;
/** Down by this many in a set, and level or ahead again: a comeback. */
const COMEBACK_DEFICIT = 4;
/** A rally with this many attacks is a long one. */
const LONG_RALLY_ATTACKS = 4;

/** The court before a rally, as the engine's snapshot has it. */
export interface ReelCourt {
  homeCourt: number[];
  awayCourt: number[];
  homeLibero: number;
  awayLibero: number;
}

/** The rally's moment: the score before it, the sets, what a set is played to, and to how many sets. */
export interface ReelMoment {
  sets: [number, number];
  setTarget: number;
  setsToWin: number;
}

export interface ReelRating {
  tag: ReelTag;
  score: number;
  /** The plain rating, for the rally as a point or a play. */
  rated: ReturnType<typeof rateRally>;
}

/**
 * How a rally rates for the reel, and what it would be remembered for; null
 * if it is not one to show — an error, a rally given away. `comeback` is
 * whether the point finished off a comeback in the set.
 */
export function rateForReel(
  contacts: readonly RallyContact[], scoreBefore: readonly [number, number], winner: 0 | 1,
  m: ReelMoment, comeback: boolean,
): ReelRating | null {
  const pressure = pressureOf(scoreBefore, m.sets, m.setTarget, m.setsToWin);
  const rated = rateRally(contacts, pressure, 0);
  const point = rated.point;
  if (point === null) return null;
  const [a, b] = scoreBefore;
  const own = winner === 0 ? a : b;
  const other = winner === 0 ? b : a;
  // The point that won the set for the side serving it out, or saved one.
  const setPointFor = (s: number, o: number): boolean => s >= m.setTarget - 1 && s > o;
  const converted = setPointFor(own, other);
  const saved = setPointFor(other, own);
  const matchPoint = converted && m.sets[winner] === m.setsToWin - 1;
  const long = rated.attacks >= LONG_RALLY_ATTACKS;
  let score = Math.max(point.score, rated.play?.score ?? 0);
  let tag: ReelTag;
  if (matchPoint) { tag = 'matchPoint'; score += 3; }
  else if (comeback) { tag = 'comeback'; score += 2; }
  else if (converted || saved) { tag = 'setPoint'; score += 1.2; }
  else if (long) { tag = 'longRally'; score += 0.6; }
  else tag = point.what === 'block' ? 'block' : point.what === 'ace' ? 'ace' : 'kill';
  return { tag, score, rated };
}

/** The same rally, by when it came. */
function sameMoment(a: Highlight, b: Highlight): boolean {
  return a.set === b.set && a.scoreBefore[0] === b.scoreBefore[0] && a.scoreBefore[1] === b.scoreBefore[1];
}

/** Watches a match's rallies for its reel. */
export class ReelTracker {
  private readonly pool: Highlight[] = [];
  /** Each player's best kill, so the MVP's is there to show. */
  private readonly kills = new Map<number, Highlight>();
  private set = -1;
  /** How far each side has trailed in the set so far. */
  private readonly deficit: [number, number] = [0, 0];

  constructor(private readonly roleOf: (p: number) => number) {}

  /** A rally just played, from where the court and the score stood before it. */
  add(entry: RallyLogEntry, court: ReelCourt, m: ReelMoment): void {
    if (entry.set !== this.set) {
      this.set = entry.set;
      this.deficit[0] = 0;
      this.deficit[1] = 0;
    }
    const [a, b] = entry.scoreBefore;
    this.deficit[0] = Math.max(this.deficit[0], b - a);
    this.deficit[1] = Math.max(this.deficit[1], a - b);
    const w = entry.winner;
    const own = (w === 0 ? a : b) + 1;
    const other = w === 0 ? b : a;
    const comeback = this.deficit[w] >= COMEBACK_DEFICIT && own >= other;
    // Once level again, that comeback is done: the next would need another hole to climb out of.
    if (comeback) this.deficit[w] = 0;

    const r = rateForReel(entry.contacts, entry.scoreBefore, w, m, comeback);
    if (r === null) return;
    const point = r.rated.point!;
    const weakest = this.pool.length >= POOL ? this.pool[this.pool.length - 1].score : -Infinity;
    const kill = point.what === 'spike' ? this.kills.get(point.star) : undefined;
    const bestKill = point.what === 'spike' && (kill === undefined || point.score > kill.score);
    if (r.score <= weakest && !bestKill) return;

    const players = [...court.homeCourt, ...court.awayCourt, court.homeLibero, court.awayLibero].filter((p) => p >= 0);
    const h: Highlight & { tag: ReelTag } = {
      kind: r.tag === 'longRally' ? 'play' : 'point', what: r.tag === 'longRally' ? 'rally' : point.what, tag: r.tag,
      score: r.score, set: entry.set, scoreBefore: entry.scoreBefore, setsBefore: [m.sets[0], m.sets[1]],
      setTarget: m.setTarget, serveTeam: entry.serveTeam, winner: w,
      homeCourt: court.homeCourt, awayCourt: court.awayCourt, homeLibero: court.homeLibero, awayLibero: court.awayLibero,
      roles: players.map((p) => [p, this.roleOf(p)]),
      contacts: entry.contacts, star: point.star, starTeam: point.starTeam, speed: point.speed, height: point.height,
      attacks: r.rated.attacks, digs: r.rated.digs, ...(entry.passers !== undefined ? { passers: entry.passers } : {}),
    };
    if (r.score > weakest) {
      this.pool.push(h);
      this.pool.sort((x, y) => y.score - x.score);
      if (this.pool.length > POOL) this.pool.length = POOL;
    }
    if (bestKill) this.kills.set(point.star, { ...h, score: point.score });
  }

  /** The reel, best first: varied, never more than two of a kind, and the MVP's best kill on it. */
  pick(mvp: number): Highlight[] {
    return pickReel(this.pool, mvp >= 0 ? this.kills.get(mvp) : undefined);
  }
}

/** Choose the reel from the candidates (best first) and the MVP's best kill. */
export function pickReel(pool: readonly Highlight[], mvpKill: Highlight | undefined): Highlight[] {
  const out: Highlight[] = [];
  const count = new Map<ReelTag, number>();
  const tagOf = (h: Highlight): ReelTag => h.tag ?? 'kill';
  const fill = (room: number): void => {
    for (const h of pool) {
      if (out.length >= room) return;
      if (out.includes(h)) continue;
      const n = count.get(tagOf(h)) ?? 0;
      if (n >= 2) continue;
      count.set(tagOf(h), n + 1);
      out.push(h);
    }
    // Too few of a kind to fill it: the best of the rest.
    for (const h of pool) {
      if (out.length >= room) return;
      if (!out.includes(h)) out.push(h);
    }
  };
  // A place kept for the MVP's best kill, unless it is on the reel already.
  fill(mvpKill !== undefined ? REEL_SIZE - 1 : REEL_SIZE);
  if (mvpKill !== undefined) {
    if (out.some((h) => sameMoment(h, mvpKill))) fill(REEL_SIZE);
    else out.push({ ...mvpKill, tag: 'mvpKill' });
  }
  // In the order they were played.
  return out.sort((x, y) => x.set - y.set || (x.scoreBefore[0] + x.scoreBefore[1]) - (y.scoreBefore[0] + y.scoreBefore[1]));
}

const round2 = (v: number): number => Math.round(v * 100) / 100;

/** A rally trimmed to what the court plays it out from: no empty fields, readings to the centimetre. */
export function compactHighlight(h: Highlight): Highlight {
  const contacts = h.contacts.map((c) => {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(c)) {
      if (v === undefined || v === false) continue;
      if (typeof v === 'number') o[k] = Number.isInteger(v) ? v : round2(v);
      else if (k === 'land' && v !== null && typeof v === 'object') {
        const l = v as { across: number; deep: number };
        o[k] = { across: round2(l.across), deep: round2(l.deep) };
      } else o[k] = v;
    }
    return o as unknown as RallyContact;
  });
  const out: Highlight = { ...h, contacts, score: round2(h.score) };
  for (const k of Object.keys(out) as Array<keyof Highlight>) if (out[k] === undefined) delete out[k];
  if (out.height !== undefined) out.height = round2(out.height);
  return out;
}
