/**
 * The season preview: the papers' look at the manager's league as it is about
 * to begin. Printed the day the press give their tips (see predictions.ts), a
 * few days before the first league match, and sent to the manager's inbox:
 *
 * - the tips, with the favourites, the dark horses and the sides tipped to go
 *   down, and where his own club is placed;
 * - the big signings of the summer across the league;
 * - what his board expect of him;
 * - the players to watch;
 * - in a world built from the real database, where each club stands in the
 *   real table today.
 *
 * It is a snapshot: kept on its message, so it reads the same all season.
 */

import { PHILOSOPHY_TEXT, philosophyOf } from './board.ts';
import { ordinal, postMessage } from './inbox.ts';
import { paperStrength, predictionFor } from './predictions.ts';
import { seasonLabel } from '../season/pastSeasons.ts';
import { dropPlacesOf } from './under21Leagues.ts';
import type { Competition, World } from './world.ts';

export interface PreviewSigning {
  p: number;
  from: number;
  to: number;
  fee: number;
}

export interface PreviewWatch {
  p: number;
  clubId: number;
  /** Why the papers name him: "The league's best player on paper". */
  why: string;
}

export interface PreviewClub {
  clubId: number;
  /** Where the papers tip it, from 1. */
  tipped: number;
  /** Its squad's rank on paper, from 1. */
  strength: number;
  /** Its summer: players in and out. */
  ins: number;
  outs: number;
}

export interface SeasonPreview {
  season: number;
  leagueId: number;
  /** The manager's club as it was previewed. */
  clubId: number;
  /** Every club, in the order tipped. */
  clubs: PreviewClub[];
  favourites: number[];
  darkHorses: number[];
  relegation: number[];
  /** What the paper says of the manager's side. */
  verdict: string;
  signings: PreviewSigning[];
  board: { target: number; confidence: number; text: string; principles: string[] };
  watch: PreviewWatch[];
  /** Real-data worlds, the first season: each club's place in the real table today. */
  real?: Array<{ clubId: number; place: number }>;
}

/** The most signings and players to watch the paper prints. */
const SIGNINGS = 6;
const WATCH = 5;

/** The sides at the foot of the tips the paper calls relegation candidates: the league's drop places, one at least — in an under-21 league, exactly those that go down. */
function dropPlaces(world: World, comp: Competition): number {
  if (comp.under21 === true) return dropPlacesOf(world, comp);
  return Math.max(1, Math.min(3, comp.relegationSlots > 0 ? comp.relegationSlots : 1));
}

/** The summer's moves into and out of each club of the league, this season. */
function summerMoves(world: World, clubs: ReadonlySet<number>): { ins: Map<number, number>; outs: Map<number, number>; list: PreviewSigning[] } {
  const ins = new Map<number, number>();
  const outs = new Map<number, number>();
  const list: PreviewSigning[] = [];
  for (const t of world.transferLog) {
    if (t.season !== world.season) continue;
    if (clubs.has(t.toClub)) {
      ins.set(t.toClub, (ins.get(t.toClub) ?? 0) + 1);
      // A player let go and picked up again by his own club is no signing.
      if (t.fromClub !== t.toClub) list.push({ p: t.playerIdx, from: t.fromClub, to: t.toClub, fee: t.fee });
    }
    if (clubs.has(t.fromClub)) outs.set(t.fromClub, (outs.get(t.fromClub) ?? 0) + 1);
  }
  return { ins, outs, list };
}

/**
 * The preview of the manager's league this season, from its tips — null when
 * he has no club, or the papers have not tipped his league yet.
 */
export function buildSeasonPreview(world: World): SeasonPreview | null {
  const own = world.userClubId >= 0 ? world.clubs[world.userClubId] : undefined;
  if (own === undefined) return null;
  const comp = world.competitions[own.leagueId];
  const tips = comp !== undefined ? predictionFor(world, comp.id) : undefined;
  if (comp === undefined || tips === undefined || tips.order.length < 4) return null;
  const store = world.players;
  const order = tips.order.filter((id) => world.clubs[id] !== undefined);
  const set = new Set(order);
  const strengthOrder = [...order].sort((a, b) => paperStrength(world, world.clubs[b].players) - paperStrength(world, world.clubs[a].players));
  const moves = summerMoves(world, set);

  const clubs: PreviewClub[] = order.map((clubId, i) => ({
    clubId, tipped: i + 1, strength: strengthOrder.indexOf(clubId) + 1,
    ins: moves.ins.get(clubId) ?? 0, outs: moves.outs.get(clubId) ?? 0,
  }));

  const favourites = order.slice(0, 3);
  const drop = dropPlaces(world, comp);
  const relegation = drop > 0 ? order.slice(-drop) : [];
  // The dark horses: from the middle of the tips, the sides the papers may have underrated —
  // a squad stronger than its tip, or a busy summer.
  const middle = clubs.filter((c) => c.tipped > 3 && c.tipped <= order.length - drop);
  const darkHorses = middle
    .map((c) => ({ c, score: (c.tipped - c.strength) + 0.5 * Math.max(0, c.ins - c.outs) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.c.tipped - b.c.tipped)
    .slice(0, 2)
    .map((x) => x.c.clubId);
  if (darkHorses.length === 0 && middle.length > 0) darkHorses.push(middle[0].clubId);

  const at = order.indexOf(own.id) + 1;
  const n = order.length;
  const verdict = at === 1 ? `The papers make ${own.name} favourites for the title. Anything less will be called a failure.`
    : at <= 3 ? `${own.name} are tipped ${ordinal(at)}, among the favourites. The title is within reach, the papers say, if things go their way.`
      : darkHorses.includes(own.id) ? `${own.name} are tipped ${ordinal(at)}, but the papers name them as one of the dark horses.`
        : relegation.includes(own.id) ? `${own.name} are tipped ${ordinal(at)} of ${n}, in the relegation places. The papers do not give them much hope.`
          : `${own.name} are tipped ${ordinal(at)} of ${n}, a season in the pack.`;

  // The big signings: the fees first, then the best of the free ones.
  const signings = moves.list
    .sort((a, b) => b.fee - a.fee || store.currentAbility[b.p] - store.currentAbility[a.p])
    .slice(0, SIGNINGS);

  // The board.
  const principles = philosophyOf(world, own).kinds.map((k) => PHILOSOPHY_TEXT[k].title);
  const target = own.boardExpectation;
  const gap = target - at;
  const text = `The board expect a finish of ${ordinal(target)} or better. ` +
    (gap >= 2 ? 'The papers rate the squad above that: the board will want more than the minimum.'
      : gap <= -2 ? 'The papers have the squad below that: it will take a good season to get there.'
        : 'The papers have the squad about there.');

  // The players to watch.
  const watch: PreviewWatch[] = [];
  const named = new Set<number>();
  const add = (p: number | undefined, why: string): void => {
    if (p === undefined || p < 0 || named.has(p) || watch.length >= WATCH) return;
    named.add(p);
    watch.push({ p, clubId: store.clubId[p], why });
  };
  const everyone = order.flatMap((id) => world.clubs[id].players);
  const byAbility = [...everyone].sort((a, b) => store.currentAbility[b] - store.currentAbility[a]);
  add(byAbility[0], "The league's best player on paper");
  const champsBest = [...world.clubs[order[0]].players].sort((a, b) => store.currentAbility[b] - store.currentAbility[a])[0];
  add(champsBest, `The key man for the favourites, ${world.clubs[order[0]].name}`);
  add(signings[0]?.p, 'The signing of the summer');
  const young = everyone.filter((p) => world.year - store.birthYear[p] <= 21)
    .sort((a, b) => store.potentialAbility[b] - store.potentialAbility[a])[0];
  add(young, 'The brightest young talent in the league');
  const ours = [...own.players].sort((a, b) => store.currentAbility[b] - store.currentAbility[a]).find((p) => !named.has(p));
  add(ours, `${own.name}'s main man`);

  // The real table, in a world built from the real database: its first season only, while it means something.
  let real: SeasonPreview['real'];
  if (world.realData === true && world.season === 0 && world.realTable !== undefined) {
    const rows = order.filter((id) => world.realTable![id] !== undefined).map((clubId) => ({ clubId, place: world.realTable![clubId] }));
    if (rows.length >= 4) real = rows.sort((a, b) => a.place - b.place);
  }

  return {
    season: world.season, leagueId: comp.id, clubId: own.id, clubs, favourites, darkHorses, relegation, verdict, signings,
    board: { target, confidence: own.boardConfidence, text, principles }, watch, ...(real !== undefined ? { real } : {}),
  };
}

/**
 * Each day: once the papers have tipped the manager's league, its preview to
 * his inbox, once a season. Not for tips worked out after the league began.
 */
export function seasonPreviewDay(world: World): void {
  const own = world.userClubId >= 0 ? world.clubs[world.userClubId] : undefined;
  if (own === undefined || world.previewSeason === world.season) return;
  const tips = predictionFor(world, own.leagueId);
  if (tips === undefined) return;
  // Tips from after the league began, or a job taken mid-season: no preview this season.
  const comp = world.competitions[own.leagueId];
  if (tips.late === true || comp === undefined || comp.table.some((r) => r.played > 0)) {
    world.previewSeason = world.season;
    return;
  }
  const preview = buildSeasonPreview(world);
  if (preview === null) return;
  world.previewSeason = world.season;
  const name = (id: number): string => world.clubs[id]?.name ?? '?';
  postMessage(world, {
    category: 'news',
    from: 'The Volleyball Journal',
    clubId: own.id,
    competitionId: comp.id,
    subject: `Season preview: the ${comp.name} ${seasonLabel(world, world.season)}`,
    body: `The new ${comp.name} season starts in a few days. The papers tip ${name(preview.favourites[0])} for the title. ${preview.verdict} ` +
      'The full preview, with the tips, the summer\'s signings, the board\'s view and the players to watch, is on the Season Preview screen.',
    seasonPreview: preview,
  });
}
