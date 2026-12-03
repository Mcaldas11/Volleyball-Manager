/**
 * The manager's matches, kept for their highlights.
 *
 * Each match of the manager's club leaves a highlight reel behind (see
 * match/reel.ts): its three or four best rallies, each kept whole so the
 * live court can play it out again from the post-match report or a player's
 * profile. Rallies are trimmed before they are kept, and only the current
 * season's reels stay, with every final the manager's club ever played: a
 * career's worth of finals, and one season of everything else.
 */

import type { Highlight } from '../match/highlights.ts';
import type { MatchResult } from '../match/engine.ts';
import { compactHighlight } from '../match/reel.ts';
import { trophyAtStake } from '../season/cups.ts';
import type { Fixture, World } from './world.ts';

/** One match's reel, kept. */
export interface KeptReel {
  season: number;
  /** A final, a trophy decided there and then: kept for good. */
  final?: true;
  reel: Highlight[];
}

/** Finals kept, at most: the oldest go first past this. */
export const MAX_FINAL_REELS = 60;

/** Keep a finished match's reel, if it was one of the manager's club's and left one. */
export function keepReel(world: World, fixture: Fixture, result: MatchResult): void {
  const club = world.userClubId;
  if (club < 0 || (fixture.home !== club && fixture.away !== club)) return;
  if (result.reel === undefined || result.reel.length === 0) return;
  if (world.competitions[fixture.competitionId]?.kind === 'international') return;
  const reel = result.reel.map((h) => compactHighlight({
    ...h, fixtureId: fixture.id, competitionId: fixture.competitionId, day: fixture.day, home: fixture.home, away: fixture.away,
  }));
  const final = trophyAtStake(world, fixture) !== null;
  (world.matchReels ??= new Map()).set(fixture.id, { season: world.season, ...(final ? { final: true as const } : {}), reel });
  pruneReels(world);
}

/** Drop the reels of seasons gone, but for the finals — and past MAX_FINAL_REELS, the oldest finals too. */
export function pruneReels(world: World): void {
  const reels = world.matchReels;
  if (reels === undefined) return;
  const finals: number[] = [];
  for (const [id, k] of reels) {
    if (k.final === true) finals.push(id);
    else if (k.season < world.season) reels.delete(id);
  }
  // Map order is the order kept: the first are the oldest.
  for (let i = 0; i < finals.length - MAX_FINAL_REELS; i++) reels.delete(finals[i]);
}

/** A match's reel, if one was kept. */
export function reelOf(world: World, fixtureId: number): Highlight[] {
  return world.matchReels?.get(fixtureId)?.reel ?? [];
}

/** Every kept rally a player was the star of, the latest first. */
export function playerHighlights(world: World, p: number): Highlight[] {
  const out: Highlight[] = [];
  for (const k of world.matchReels?.values() ?? []) for (const h of k.reel) if (h.star === p) out.push(h);
  return out.sort((a, b) => (b.day ?? 0) - (a.day ?? 0));
}

/** What a rally on the reel is called on its card. */
export function reelTitle(h: Highlight): string {
  switch (h.tag) {
    case 'matchPoint': return 'Match point';
    case 'setPoint': return 'Set point';
    case 'comeback': return 'Comeback';
    case 'longRally': return 'Long rally';
    case 'block': return 'Big block';
    case 'ace': return 'Ace';
    case 'mvpKill': return "MVP's best kill";
    default: return h.what === 'rally' ? 'Long rally' : h.what === 'block' ? 'Big block' : h.what === 'ace' ? 'Ace' : 'Kill';
  }
}
