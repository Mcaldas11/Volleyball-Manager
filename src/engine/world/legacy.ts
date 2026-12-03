/**
 * The manager's legacy: his career as a story that grows each season.
 *
 * - A timeline: every job taken and how it ended, every season with where his
 *   side finished, what it won, a promotion or a relegation, and the awards
 *   he won himself.
 * - The players he gave a senior debut to, and the ones who came on most
 *   under him.
 * - His records: the biggest win and the heaviest defeat, the longest winning
 *   run, the most league points and the most wins in a season.
 * - His milestones: the achievements reached (achievements.ts) and the round
 *   numbers of matches and wins.
 *
 * The seasons are noted as each ends (see rollover.ts), with the final
 * standings and the board's target; a season from before they were noted is
 * read back from its matches, the regular season's table standing in for the
 * final one. The rest is read from what the save already keeps.
 */

import { awardLeaguePoints } from '../model/club.ts';
import { pastLeagueTable } from '../season/pastSeasons.ts';
import { PLAYOFF_ROUND_BASE } from '../season/schedule.ts';
import { coachAccolades, accoladeTitle } from './accolades.ts';
import { achievementList } from './achievements.ts';
import { spellsOf } from './clubHistory.ts';
import type { SeasonFinish } from './career.ts';
import { ordinal } from './inbox.ts';
import { DAYS_PER_SEASON, type Fixture, type World } from './world.ts';

/** One of the manager's seasons, as it ended. */
export interface LegacySeason {
  season: number;
  clubId: number;
  leagueId: number;
  /** The league's name that season: leagues are renamed, clubs move between them. */
  league: string;
  tier: number;
  /** Where his side finished, from 1, of how many. */
  pos: number;
  teams: number;
  /** The board's target, 0 when not known. */
  target: number;
  /** The titles won, by competition. */
  trophies: number[];
  promoted?: true;
  relegated?: true;
  /** Read back from the matches: the regular season's table, no playoffs. */
  approx?: true;
}

/** The last day of a season. */
function seasonEnd(season: number): number {
  return (season + 1) * DAYS_PER_SEASON - 1;
}

/**
 * The season just ended, on the manager's record — called by the rollover once
 * the boards have judged it, so the promotion, the relegation and the titles are known.
 */
export function noteLegacySeason(world: World, finishes: ReadonlyMap<number, SeasonFinish>, clubId: number, leagueId: number): void {
  if (clubId < 0) return;
  const club = world.clubs[clubId];
  const finish = finishes.get(clubId);
  if (club === undefined || finish === undefined) return;
  const list = (world.legacySeasons ??= []);
  if (list.some((s) => s.season === world.season)) return;
  const job = [...world.career.jobs].reverse().find((j) => j.clubId === clubId);
  const comp = world.competitions[leagueId];
  const entry: LegacySeason = {
    season: world.season, clubId, leagueId, league: comp?.name ?? 'League', tier: finish.tier,
    pos: finish.pos, teams: finish.teams, target: club.boardExpectation,
    trophies: (job?.trophies ?? []).filter((t) => t.season === world.season).map((t) => t.competitionId),
  };
  if (club.tier < finish.tier) entry.promoted = true;
  if (club.tier > finish.tier) entry.relegated = true;
  list.push(entry);
}

// ---- Reading the matches ---------------------------------------------------------------

/** A competitive match the manager's side played: which club, and the result from its side. */
export interface OwnMatch {
  f: Fixture;
  clubId: number;
  won: boolean;
  /** Sets and points for and against. */
  sf: number;
  sa: number;
  pf: number;
  pa: number;
}

/** Every competitive match his clubs played while he was in charge, oldest first. */
function ownMatches(world: World): OwnMatch[] {
  const jobs = world.career.jobs;
  if (jobs.length === 0) return [];
  const out: OwnMatch[] = [];
  for (const f of world.fixtures) {
    if (f === undefined || !f.played) continue;
    const comp = world.competitions[f.competitionId];
    if (comp === undefined || comp.kind === 'friendly' || comp.kind === 'international') continue;
    for (const j of jobs) {
      if (f.home !== j.clubId && f.away !== j.clubId) continue;
      if (f.day < j.startDay || (j.endDay >= 0 && f.day > j.endDay)) continue;
      const home = f.home === j.clubId;
      let pf = 0;
      let pa = 0;
      for (const s of f.setScores ?? []) {
        pf += home ? s[0] : s[1];
        pa += home ? s[1] : s[0];
      }
      const sf = home ? f.homeSets : f.awaySets;
      const sa = home ? f.awaySets : f.homeSets;
      out.push({ f, clubId: j.clubId, won: sf > sa, sf, sa, pf, pa });
      break;
    }
  }
  return out.sort((a, b) => a.f.day - b.f.day || a.f.id - b.f.id);
}

/** A season the save has matches for but no note: read back from its league's matches. */
function readBack(world: World, season: number, matches: readonly OwnMatch[]): LegacySeason | null {
  const league = matches.filter((m) => Math.floor(m.f.day / DAYS_PER_SEASON) === season &&
    world.competitions[m.f.competitionId]?.kind === 'league' && m.f.round < PLAYOFF_ROUND_BASE);
  const last = league[league.length - 1];
  if (last === undefined) return null;
  // The club he had when that season's league ended.
  const job = world.career.jobs.find((j) => j.clubId === last.clubId && j.startDay <= seasonEnd(season) &&
    (j.endDay < 0 || j.endDay >= last.f.day));
  if (job === undefined) return null;
  const comp = world.competitions[last.f.competitionId];
  const table = pastLeagueTable(world, comp.id, season);
  const pos = table.findIndex((r) => r.clubId === last.clubId) + 1;
  if (pos <= 0) return null;
  const entry: LegacySeason = {
    season, clubId: last.clubId, leagueId: comp.id, league: comp.name, tier: comp.tier, pos, teams: table.length, target: 0,
    trophies: job.trophies.filter((t) => t.season === season).map((t) => t.competitionId), approx: true,
  };
  // Up or down: the next season's league, if he was still there for it.
  const next = matches.find((m) => m.clubId === last.clubId && Math.floor(m.f.day / DAYS_PER_SEASON) === season + 1 &&
    world.competitions[m.f.competitionId]?.kind === 'league');
  const nextTier = next !== undefined ? world.competitions[next.f.competitionId]?.tier : undefined;
  if (nextTier !== undefined && nextTier < comp.tier) entry.promoted = true;
  if (nextTier !== undefined && nextTier > comp.tier) entry.relegated = true;
  return entry;
}

/** Every finished season of his, the noted ones and those read back, oldest first. */
export function legacySeasons(world: World, matches: readonly OwnMatch[] = ownMatches(world)): LegacySeason[] {
  const noted = new Map((world.legacySeasons ?? []).map((s) => [s.season, s]));
  const seasons = new Set<number>(noted.keys());
  for (const m of matches) {
    const s = Math.floor(m.f.day / DAYS_PER_SEASON);
    if (s < world.season) seasons.add(s);
  }
  const out: LegacySeason[] = [];
  for (const s of [...seasons].sort((a, b) => a - b)) {
    const entry = noted.get(s) ?? readBack(world, s, matches);
    if (entry !== null) out.push(entry);
  }
  return out;
}

// ---- Records ---------------------------------------------------------------------------

export interface LegacyResult {
  fixtureId: number;
  clubId: number;
  opponent: number;
  day: number;
  /** "3-0 (75-41)". */
  score: string;
}

export interface LegacyRecords {
  matches: number;
  won: number;
  lost: number;
  biggestWin: LegacyResult | null;
  heaviestDefeat: LegacyResult | null;
  /** The longest run of wins in a row, at one club. */
  longestRun: { wins: number; clubId: number; from: number; to: number } | null;
  /** The most league points in a regular season. */
  mostPoints: { points: number; season: number; clubId: number } | null;
  /** The most wins in a season, every competition. */
  mostWins: { wins: number; season: number; clubId: number } | null;
  /** The best finish in a top flight, or anywhere. */
  bestFinish: LegacySeason | null;
}

function resultOf(m: OwnMatch): LegacyResult {
  return {
    fixtureId: m.f.id, clubId: m.clubId, opponent: m.f.home === m.clubId ? m.f.away : m.f.home, day: m.f.day,
    score: `${m.sf}-${m.sa} (${m.pf}-${m.pa})`,
  };
}

/** How big a margin is: the sets first, then the points. */
const margin = (m: OwnMatch): number => (m.sf - m.sa) * 1000 + (m.pf - m.pa);

/** The manager's records, from his matches and his seasons. */
export function legacyRecords(world: World, matches: readonly OwnMatch[] = ownMatches(world),
  seasons: readonly LegacySeason[] = legacySeasons(world, matches)): LegacyRecords {
  let biggest: OwnMatch | null = null;
  let heaviest: OwnMatch | null = null;
  let run = 0;
  let runFrom = 0;
  let runClub = -1;
  let longestRun: LegacyRecords['longestRun'] = null;
  const points = new Map<string, number>();
  const wins = new Map<string, number>();
  let won = 0;
  for (const m of matches) {
    // A forfeit is no win to remember.
    const real = m.f.forfeit === undefined;
    if (m.won) won++;
    if (real && m.won && (biggest === null || margin(m) > margin(biggest))) biggest = m;
    if (real && !m.won && (heaviest === null || margin(m) < margin(heaviest))) heaviest = m;
    if (m.won && m.clubId === runClub) run++;
    else if (m.won) { run = 1; runFrom = m.f.day; runClub = m.clubId; } else { run = 0; runClub = -1; }
    if (run > 0 && (longestRun === null || run > longestRun.wins)) longestRun = { wins: run, clubId: m.clubId, from: runFrom, to: m.f.day };
    const season = Math.floor(m.f.day / DAYS_PER_SEASON);
    const key = `${season}:${m.clubId}`;
    if (m.won) wins.set(key, (wins.get(key) ?? 0) + 1);
    const comp = world.competitions[m.f.competitionId];
    if (comp?.kind === 'league' && m.f.round < PLAYOFF_ROUND_BASE) {
      const [w, l] = awardLeaguePoints(Math.max(m.sf, m.sa), Math.min(m.sf, m.sa));
      points.set(key, (points.get(key) ?? 0) + (m.won ? w : l));
    }
  }
  const best = (map: Map<string, number>): { n: number; season: number; clubId: number } | null => {
    let out: { n: number; season: number; clubId: number } | null = null;
    for (const [k, n] of map) {
      const [s, c] = k.split(':').map(Number);
      if (out === null || n > out.n || (n === out.n && s < out.season)) out = { n, season: s, clubId: c };
    }
    return out;
  };
  const p = best(points);
  const w = best(wins);
  const bestFinish = [...seasons].sort((a, b) => a.tier - b.tier || a.pos - b.pos || a.season - b.season)[0] ?? null;
  return {
    matches: matches.length, won, lost: matches.length - won,
    biggestWin: biggest !== null ? resultOf(biggest) : null,
    heaviestDefeat: heaviest !== null ? resultOf(heaviest) : null,
    longestRun,
    mostPoints: p !== null ? { points: p.n, season: p.season, clubId: p.clubId } : null,
    mostWins: w !== null ? { wins: w.n, season: w.season, clubId: w.clubId } : null,
    bestFinish,
  };
}

// ---- The players -----------------------------------------------------------------------

export interface LegacyPlayer {
  p: number;
  clubId: number;
  season: number;
  /** Debuts: the day. Developed: the ability before and after. */
  day?: number;
  from?: number;
  to?: number;
}

/** Was the manager in charge of a club on a day? */
function inCharge(world: World, clubId: number, day: number): boolean {
  return world.career.jobs.some((j) => j.clubId === clubId && j.startDay <= day && (j.endDay < 0 || j.endDay >= day));
}

/** The players he gave a senior debut to, the newest first. */
export function legacyDebuts(world: World): LegacyPlayer[] {
  const out: LegacyPlayer[] = [];
  for (const [p, events] of Object.entries(world.playerEvents ?? {})) {
    const d = events.find((e) => e.kind === 'debut');
    if (d !== undefined && inCharge(world, d.clubId, d.day)) out.push({ p: Number(p), clubId: d.clubId, season: d.season, day: d.day });
  }
  return out.sort((a, b) => (b.day ?? 0) - (a.day ?? 0) || a.p - b.p);
}

/** A player's ability as a season closed, from the history kept (see abilityHistory.ts) — or now, for this season. */
function abilityAt(world: World, p: number, season: number): number | undefined {
  if (season >= world.season) return world.players.currentAbility[p];
  const h = world.abilityHistory;
  const i = h?.seasons.indexOf(season) ?? -1;
  const v = i >= 0 ? h!.values[i][p] : undefined;
  return v !== undefined && v > 0 ? v : undefined;
}

/** How many developed players the page shows. */
const DEVELOPED = 10;

/**
 * The players who came on most in his hands: for each spell a player had at a
 * club of his while he was there, his ability before it and at its end.
 */
export function legacyDeveloped(world: World): LegacyPlayer[] {
  const jobs = world.career.jobs;
  if (jobs.length === 0 || world.clubSpells === undefined) return [];
  const clubs = new Set(jobs.map((j) => j.clubId));
  const best = new Map<number, LegacyPlayer & { gain: number }>();
  for (const p of world.clubSpells.keys()) {
    for (const s of spellsOf(world, p)) {
      if (!clubs.has(s.club) || s.apps === 0) continue;
      for (const j of jobs) {
        if (j.clubId !== s.club) continue;
        const jobFrom = Math.floor(j.startDay / DAYS_PER_SEASON);
        const jobTo = j.endDay < 0 ? world.season : Math.floor(j.endDay / DAYS_PER_SEASON);
        const from = Math.max(s.from, jobFrom);
        const to = Math.min(s.to, jobTo);
        if (from > to) continue;
        const before = abilityAt(world, p, from - 1) ?? abilityAt(world, p, from);
        const after = abilityAt(world, p, to);
        if (before === undefined || after === undefined || after <= before) continue;
        const gain = after - before;
        const had = best.get(p);
        if (had === undefined || gain > had.gain) best.set(p, { p, clubId: s.club, season: from, from: before, to: after, gain });
      }
    }
  }
  return [...best.values()].sort((a, b) => b.gain - a.gain || a.p - b.p).slice(0, DEVELOPED)
    .map(({ gain: _gain, ...rest }) => rest);
}

// ---- The timeline ----------------------------------------------------------------------

export type LegacyEventKind = 'job' | 'season' | 'trophy' | 'promoted' | 'relegated' | 'sacked' | 'left' | 'award' | 'national' | 'milestone';

export interface LegacyEvent {
  kind: LegacyEventKind;
  day: number;
  season: number;
  title: string;
  detail?: string;
  clubId?: number;
  nation?: number;
}

const EXIT_TEXT: Readonly<Record<string, string>> = {
  resigned: 'Resigned', moved: 'Left for a new job', expired: 'Contract ran out',
};

/** The round numbers of matches and wins worth a line. */
const MATCH_MILESTONES: readonly number[] = [1, 50, 100, 200, 300, 400, 500, 750, 1000];

/** His milestones: the achievements reached, and the round numbers of matches and wins. */
export function legacyMilestones(world: World, matches: readonly OwnMatch[] = ownMatches(world)): LegacyEvent[] {
  const out: LegacyEvent[] = [];
  for (const a of achievementList(world)) {
    if (a.day !== null) out.push({ kind: 'milestone', day: a.day, season: Math.floor(a.day / DAYS_PER_SEASON), title: a.title, detail: a.hint.replace(/\.$/, '') });
  }
  let won = 0;
  matches.forEach((m, i) => {
    const n = i + 1;
    const season = Math.floor(m.f.day / DAYS_PER_SEASON);
    if (MATCH_MILESTONES.includes(n) && n > 1) {
      out.push({ kind: 'milestone', day: m.f.day, season, title: `${n} matches in charge`, clubId: m.clubId });
    }
    if (m.won) {
      won++;
      // The first is an achievement of its own.
      if (MATCH_MILESTONES.includes(won) && won > 1) {
        out.push({ kind: 'milestone', day: m.f.day, season, title: `${won} wins`, clubId: m.clubId });
      }
    }
  });
  return out.sort((a, b) => b.day - a.day);
}

/** His career, the newest first: jobs, seasons, titles, ups and downs, awards. */
export function legacyTimeline(world: World, seasons: readonly LegacySeason[] = legacySeasons(world)): LegacyEvent[] {
  const out: LegacyEvent[] = [];
  const clubName = (id: number): string => world.clubs[id]?.name ?? '?';
  for (const j of world.career.jobs) {
    out.push({ kind: 'job', day: j.startDay, season: Math.floor(j.startDay / DAYS_PER_SEASON), clubId: j.clubId, title: `Appointed head coach of ${clubName(j.clubId)}` });
    if (j.endDay >= 0 && j.exit !== null) {
      out.push({
        kind: j.exit === 'sacked' ? 'sacked' : 'left', day: j.endDay, season: Math.floor(j.endDay / DAYS_PER_SEASON), clubId: j.clubId,
        title: j.exit === 'sacked' ? `Sacked by ${clubName(j.clubId)}` : `${EXIT_TEXT[j.exit] ?? 'Left'}: ${clubName(j.clubId)}`,
        detail: `${j.won}W ${j.lost}L, ${j.trophies.length} ${j.trophies.length === 1 ? 'trophy' : 'trophies'}`,
      });
    }
  }
  for (const n of world.career.nationalJobs ?? []) {
    out.push({ kind: 'national', day: n.startDay, season: Math.floor(n.startDay / DAYS_PER_SEASON), nation: n.nation, title: 'Took the national team job' });
  }
  for (const s of seasons) {
    const day = seasonEnd(s.season);
    const target = s.target > 0 ? `, target ${ordinal(s.target)}` : '';
    out.push({
      kind: 'season', day, season: s.season, clubId: s.clubId,
      title: `${s.pos === 1 ? 'Champions' : ordinal(s.pos)} of ${s.teams} in the ${s.league}`,
      detail: `${s.approx === true ? 'Regular season' : 'Final standing'}${target}${s.target > 0 ? (s.pos < s.target ? ', beaten' : s.pos === s.target ? ', met' : ', missed') : ''}`,
    });
    for (const id of s.trophies) {
      out.push({ kind: 'trophy', day, season: s.season, clubId: s.clubId, title: `Won the ${world.competitions[id]?.name ?? 'title'}` });
    }
    if (s.promoted === true) out.push({ kind: 'promoted', day, season: s.season, clubId: s.clubId, title: `Promoted with ${clubName(s.clubId)}` });
    if (s.relegated === true) out.push({ kind: 'relegated', day, season: s.season, clubId: s.clubId, title: `Relegated with ${clubName(s.clubId)}` });
  }
  for (const a of coachAccolades(world, -1)) {
    out.push({ kind: 'award', day: seasonEnd(a.season), season: a.season, clubId: a.clubId, title: accoladeTitle(world, a) });
  }
  const rank: Record<LegacyEventKind, number> = {
    sacked: 0, left: 0, award: 1, promoted: 2, relegated: 2, trophy: 3, season: 4, milestone: 5, national: 6, job: 7,
  };
  return out.sort((a, b) => b.day - a.day || rank[a.kind] - rank[b.kind]);
}

/** Everything on the legacy page, in one reading of the save. */
export interface Legacy {
  seasons: LegacySeason[];
  timeline: LegacyEvent[];
  records: LegacyRecords;
  debuts: LegacyPlayer[];
  developed: LegacyPlayer[];
  milestones: LegacyEvent[];
}

export function legacyOf(world: World): Legacy {
  const matches = ownMatches(world);
  const seasons = legacySeasons(world, matches);
  return {
    seasons,
    timeline: legacyTimeline(world, seasons),
    records: legacyRecords(world, matches, seasons),
    debuts: legacyDebuts(world),
    developed: legacyDeveloped(world),
    milestones: legacyMilestones(world, matches),
  };
}
