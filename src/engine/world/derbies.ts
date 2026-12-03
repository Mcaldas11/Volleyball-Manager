/**
 * Derby week: two days before a derby or a classic in a league the paper
 * covers, it runs the preview, with the head-to-head and the fans already
 * at it underneath.
 */

import { followed, postNews } from './news.ts';
import { headToHead, rivalryInfo } from './rivals.ts';
import { weekdayOf } from './training.ts';
import type { Fixture, World } from './world.ts';

/** Days before the match the preview runs. */
const PREVIEW_DAYS = 2;

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The head-to-head, as the paper writes it. */
export function headToHeadLine(world: World, a: number, b: number): string {
  const h = headToHead(world, a, b);
  const ca = world.clubs[a];
  const cb = world.clubs[b];
  if (ca === undefined || cb === undefined) return '';
  if (h.played === 0) return 'It is the first time the two have met in a while.';
  const last = h.meetings[0];
  const lastWinner = last.won ? ca : cb;
  const lastScore = `${Math.max(last.homeSets, last.awaySets)}-${Math.min(last.homeSets, last.awaySets)}`;
  const lead = h.wins === h.losses ? `The last ${h.played} meetings are shared, ${h.wins} each`
    : `${h.wins > h.losses ? ca.name : cb.name} have won ${Math.max(h.wins, h.losses)} of the last ${h.played}`;
  return `${lead}; ${lastWinner.name} won the last one ${lastScore}.`;
}

/** The previews due today. */
export function derbyPreviews(world: World): void {
  for (const id of world.fixturesByDay.get(world.day + PREVIEW_DAYS) ?? []) {
    const f: Fixture | undefined = world.fixtures[id];
    if (f === undefined || f.played) continue;
    const comp = world.competitions[f.competitionId];
    if (comp === undefined || comp.kind === 'friendly' || comp.kind === 'international') continue;
    const home = world.clubs[f.home];
    const away = world.clubs[f.away];
    const info = rivalryInfo(world, f.home, f.away);
    if (home === undefined || away === undefined || info === null) continue;
    const mine = f.home === world.userClubId || f.away === world.userClubId;
    // The manager's own, and the big classics the paper covers.
    if (!mine && !(info.kind === 'classic' && followed(world, home) && comp.tier === 1)) continue;
    const sellOut = info.kind === 'derby' ? `${home.arenaName} is expected to be full to the rafters.` : `A big crowd is expected at ${home.arenaName}.`;
    postNews(world, {
      kind: 'press',
      headline: `${cap(info.title)} on ${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][weekdayOf(world, f.day)]}: ${home.name} v ${away.name}`,
      body: `${cap(info.title)} is two days away, in the ${comp.name}. ${headToHeadLine(world, f.home, f.away)} ${sellOut}`,
      nation: home.nation, clubId: home.id, otherClubId: away.id, competitionId: comp.id,
      fans: { story: 'derbyPreview', club: home.id, other: away.id },
    });
  }
}
