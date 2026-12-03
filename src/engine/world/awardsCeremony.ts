/**
 * The awards night: as a season ends, before the summer moves anyone, the
 * manager's league hands out its awards on a night of its own, one by one,
 * and his club gives its own.
 *
 * - The league's: its Player of the Year (the MVP), its Young Player and its
 *   Coach of the Year and its Team of the Season, as judged in accolades.ts;
 *   and the numbers' awards, the top scorer, the best server and the best
 *   blocker, on their season's totals.
 * - The club's: its Player of the Season, its Young Player of the Season and
 *   the Signing of the Season, on their ratings for the club.
 *
 * Every award goes on the record (the winners' accolades, so their profiles
 * and timelines show it), the big ones make the paper, and the night is kept
 * for the ceremony screen.
 */

import type { AwardsNight, Nominee } from './accolades.ts';
import { linesOf, type DreamPick } from './competitionReview.ts';
import { postNews } from './news.ts';
import { averageRating, type CompetitionRecord } from './records.ts';
import type { World } from './world.ts';

export type CeremonyKey =
  | 'scorer' | 'server' | 'blocker' | 'young' | 'coach' | 'team' | 'player'
  | 'clubSigning' | 'clubYoung' | 'clubPlayer';

export interface CeremonyAward {
  key: CeremonyKey;
  /** "Italy Superliga Top Scorer", "Trentino Player of the Season". */
  title: string;
  /** Whose night it is: the league's, or the club's own. */
  by: 'league' | 'club';
  /** The winner first, then the rest of the shortlist. Empty for the team of the season. */
  shortlist: Nominee[];
  /** The team of the season. */
  team?: DreamPick[];
}

export interface AwardsCeremony {
  season: number;
  leagueId: number;
  /** The manager's club that night. */
  clubId: number;
  /** In the order they are presented: the smaller ones first, the biggest last. */
  awards: CeremonyAward[];
  /** The manager has sat through it, or skipped it. */
  seen?: boolean;
}

/** The order of the night: the numbers, then the young, the coach, the team, the club's own, and the MVP to close. */
const ORDER: readonly CeremonyKey[] = ['scorer', 'server', 'blocker', 'young', 'coach', 'team', 'clubSigning', 'clubYoung', 'clubPlayer', 'player'];

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;
const matches = (n: number): string => `${n} ${n === 1 ? 'match' : 'matches'}`;

/** The best three on a number, best first: none for a number nobody put on the board. */
function topBy(world: World, lines: Array<[number, CompetitionRecord]>, score: (l: CompetitionRecord) => number,
  value: (l: CompetitionRecord) => string): Nominee[] {
  return lines
    .filter(([, l]) => score(l) > 0)
    .sort((a, b) => score(b[1]) - score(a[1]) || averageRating(b[1]) - averageRating(a[1]) || a[0] - b[0])
    .slice(0, 3)
    .map(([p, l]) => ({ p, clubId: world.players.clubId[p], value: value(l) }));
}

/** The league's numbers' awards: the top scorer, the best server, the best blocker. */
export function statAwards(world: World, leagueId: number): Record<'scorer' | 'server' | 'blocker', Nominee[]> {
  const comp = world.competitions[leagueId];
  const lines = comp !== undefined ? linesOf(world, comp) : [];
  return {
    scorer: topBy(world, lines, (l) => l.points, (l) => `${l.points} points in ${matches(l.apps)}`),
    server: topBy(world, lines, (l) => l.aces, (l) => `${plural(l.aces, 'ace')} · ${(l.aces / Math.max(1, l.apps)).toFixed(2)} a match`),
    blocker: topBy(world, lines, (l) => l.blocks, (l) => `${plural(l.blocks, 'block')} · ${(l.blocks / Math.max(1, l.apps)).toFixed(2)} a match`),
  };
}

/** A player's season for the club, over every competition it played: his apps and his average. */
interface ClubLine { p: number; apps: number; avg: number; points: number; mvps: number }

function clubLines(world: World, clubId: number): ClubLine[] {
  const store = world.players;
  const out: ClubLine[] = [];
  for (const [p, recs] of world.competitionRecords) {
    if (store.clubId[p] !== clubId) continue;
    let apps = 0; let ratingSum = 0; let points = 0; let mvps = 0;
    for (const r of recs) {
      if (r.season !== world.season) continue;
      const comp = world.competitions[r.competitionId];
      if (comp === undefined || comp.kind === 'friendly' || comp.kind === 'international') continue;
      apps += r.apps; ratingSum += r.ratingSum; points += r.points; mvps += r.mvps;
    }
    if (apps > 0) out.push({ p, apps, avg: ratingSum / apps, points, mvps });
  }
  return out;
}

/**
 * The club's awards: its player and young player of the season, and the
 * signing of the season, among those who played enough for it to be judged,
 * on their average rating with a little for the matches they won it.
 */
export function clubAwards(world: World, clubId: number): Record<'clubPlayer' | 'clubYoung' | 'clubSigning', Nominee[]> {
  const store = world.players;
  const lines = clubLines(world, clubId);
  const most = Math.max(1, ...lines.map((l) => l.apps));
  const regulars = lines.filter((l) => l.apps >= Math.max(2, Math.ceil(most * 0.4)));
  const score = (l: ClubLine): number => l.avg + 0.02 * l.mvps + 0.002 * l.apps;
  const pick = (pool: ClubLine[]): Nominee[] => [...pool].sort((a, b) => score(b) - score(a) || a.p - b.p).slice(0, 3)
    .map((l) => ({ p: l.p, clubId, value: `${l.avg.toFixed(2)} average in ${matches(l.apps)}${l.mvps > 0 ? ` · ${plural(l.mvps, 'MVP')}` : ''}` }));
  const signed = new Set(world.transferLog.filter((t) => t.season === world.season && t.toClub === clubId && t.fromClub !== clubId).map((t) => t.playerIdx));
  return {
    clubPlayer: pick(regulars),
    clubYoung: pick(regulars.filter((l) => world.year - store.birthYear[l.p] <= 21)),
    clubSigning: pick(regulars.filter((l) => signed.has(l.p))),
  };
}

/** Put an award of the night on the record, as an accolade of its winner. */
function onRecord(world: World, kind: 'scorer' | 'server' | 'blocker' | 'clubPlayer' | 'clubYoung' | 'clubSigning', scope: number, n: Nominee): void {
  if (n.p === undefined) return;
  (world.accolades ??= []).push({ kind, scope, season: world.season, p: n.p, clubId: n.clubId });
}

/**
 * The awards night of the manager's league and club, as the season ends:
 * built from the league's night already judged (accolades.ts), with the
 * numbers' awards and the club's own put on the record and in the paper.
 * Kept on the world for the ceremony; null when he has no club.
 */
export function holdAwardsCeremony(world: World, nights: readonly AwardsNight[]): AwardsCeremony | null {
  const club = world.userClubId >= 0 ? world.clubs[world.userClubId] : undefined;
  if (club === undefined) return null;
  const comp = world.competitions[club.leagueId];
  if (comp === undefined || !comp.table.some((r) => r.played > 0)) return null;
  const night = nights.find((x) => x.scope === comp.id);
  const awards: CeremonyAward[] = [];
  const league = comp.name;
  const titles: Record<CeremonyKey, string> = {
    scorer: `${league} Top Scorer`, server: `${league} Best Server`, blocker: `${league} Best Blocker`,
    young: `${league} Young Player of the Year`, coach: `${league} Coach of the Year`, team: `${league} Team of the Season`,
    player: `${league} Player of the Year`,
    clubSigning: `${club.name} Signing of the Season`, clubYoung: `${club.name} Young Player of the Season`,
    clubPlayer: `${club.name} Player of the Season`,
  };

  const stats = statAwards(world, comp.id);
  const ours = clubAwards(world, club.id);
  for (const key of ORDER) {
    let shortlist: Nominee[] = [];
    let team: DreamPick[] | undefined;
    if (key === 'scorer' || key === 'server' || key === 'blocker') {
      shortlist = stats[key];
      if (shortlist[0] !== undefined) onRecord(world, key, comp.id, shortlist[0]);
    } else if (key === 'clubPlayer' || key === 'clubYoung' || key === 'clubSigning') {
      shortlist = ours[key];
      if (shortlist[0] !== undefined) onRecord(world, key, comp.id, shortlist[0]);
    } else if (key === 'team') {
      team = night?.team;
      if (team === undefined || team.length < 6) continue;
    } else {
      // Judged, and already on the record, in accolades.ts.
      shortlist = night?.awards.find((a) => a.kind === key)?.shortlist ?? [];
    }
    if (key !== 'team' && shortlist.length === 0) continue;
    awards.push({ key, title: titles[key], by: key.startsWith('club') ? 'club' : 'league', shortlist, ...(team !== undefined ? { team } : {}) });
  }
  if (awards.length === 0) return null;

  // The paper: the league's night, and the club's player of the season.
  const store = world.players;
  const winnerOf = (key: CeremonyKey): Nominee | undefined => awards.find((a) => a.key === key)?.shortlist[0];
  const mvp = winnerOf('player');
  const scorer = winnerOf('scorer');
  if (mvp?.p !== undefined) {
    postNews(world, {
      kind: 'award',
      headline: `${store.fullName(mvp.p)} crowned ${league} Player of the Year`,
      body: `${store.fullName(mvp.p)} of ${world.clubs[mvp.clubId]?.name ?? '?'} is the ${league}'s Player of the Year (${mvp.value}).` +
        (scorer?.p !== undefined ? ` ${store.fullName(scorer.p)} takes the top scorer's award with ${scorer.value.split(' in ')[0]}.` : ''),
      nation: comp.nation ?? club.nation,
      clubId: mvp.clubId,
      playerIdx: mvp.p,
      competitionId: comp.id,
    });
  }
  const ourBest = winnerOf('clubPlayer');
  if (ourBest?.p !== undefined) {
    postNews(world, {
      kind: 'award',
      headline: `${store.fullName(ourBest.p)} is ${club.name}'s Player of the Season`,
      body: `${club.name} have named ${store.fullName(ourBest.p)} their Player of the Season (${ourBest.value}).`,
      nation: club.nation,
      clubId: club.id,
      playerIdx: ourBest.p,
      competitionId: comp.id,
    });
  }
  const ceremony: AwardsCeremony = { season: world.season, leagueId: comp.id, clubId: club.id, awards };
  world.awardsCeremony = ceremony;
  return ceremony;
}
