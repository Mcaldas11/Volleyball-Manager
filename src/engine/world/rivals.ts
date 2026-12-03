/**
 * Rivalries.
 *
 * Clubs from the same city play a derby: the city's bragging rights, a full
 * house, a board that takes the result to heart and a dressing room that
 * feels it for days. So do clubs of the same region (the Silesian derby, the
 * Emilian one), and the handful of old rivalries everybody knows, whatever
 * the map says. A country's two leading clubs are rivals too, the classic,
 * picked once, from where they stood the first time anyone asked, and kept
 * for good.
 *
 * Every meeting of rivals, and every match of the manager's club, is kept:
 * the head-to-head the papers and the preview quote.
 */

import type { Club } from '../model/club.ts';
import { cityBankFor } from './cities.ts';
import { NATIONS } from './nations.ts';
import type { Fixture, World } from './world.ts';

export type Rivalry = 'derby' | 'classic';

/** Clubs' cities, worked out once a world: a club's name never changes. */
const cities = new WeakMap<World, Map<number, string | null>>();

/** "BUDAPEST" → "Budapest"; "Hussein Dey , Algiers" → "Hussein Dey". */
function tidyCity(raw: string): string | null {
  const first = raw.split(',')[0].trim();
  if (first === '' || /\d/.test(first)) return null;
  return first === first.toUpperCase() ? first.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : first;
}

/** The city a club is from: the real data's, or as its name says. Null when nothing says. */
export function clubCity(world: World, club: Club): string | null {
  let known = cities.get(world);
  if (known === undefined) cities.set(world, (known = new Map()));
  const hit = known.get(club.id);
  if (hit !== undefined) return hit;
  let city = club.city !== undefined ? tidyCity(club.city) : null;
  if (city === null) {
    const def = NATIONS[club.nation];
    const bank = def !== undefined ? cityBankFor(def.cityGroup ?? def.nameGroup) : undefined;
    // The longest city that fits: "Vibo Valentia", not "Valentia".
    city = bank?.cities
      .filter((c) => new RegExp(`(^| )${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( |$)`).test(club.name))
      .sort((a, b) => b.length - a.length)[0] ?? null;
  }
  known.set(club.id, city);
  return city;
}

/** Regions whose clubs play a derby of their own, by the cities in them. */
const REGIONS: ReadonlyArray<{ name: string; cities: readonly string[] }> = [
  { name: 'Silesian', cities: ['Katowice', 'Kędzierzyn-Koźle', 'Zawiercie', 'Częstochowa', 'Nysa', 'Jastrzębie-Zdrój'] },
  { name: 'Emilian', cities: ['Modena', 'Piacenza', 'Ravenna', 'Reggio Emilia', 'Parma', 'Bologna'] },
  { name: 'Lombard', cities: ['Milano', 'Monza', 'Bergamo', 'Brescia'] },
  { name: 'Venetian', cities: ['Verona', 'Padova', 'Belluno', 'Treviso', 'Vicenza'] },
  { name: 'Lazio', cities: ['Latina', 'Cisterna', 'Roma'] },
  { name: 'Minho', cities: ['Braga', 'Guimarães', 'Viana do Castelo'] },
  { name: 'Canary', cities: ['Las Palmas', 'Las Palmas de Gran Canaria', 'San Cristobal de La Laguna', 'Arona', 'Santa María de Guía'] },
  { name: 'Bavarian', cities: ['München', 'Unterhaching', 'Herrsching'] },
  { name: 'Mineiro', cities: ['Belo Horizonte', 'Contagem', 'Uberlândia'] },
  { name: 'Riviera', cities: ['Nice', 'Cannes'] },
];

const regionOfCity = new Map(REGIONS.flatMap((r) => r.cities.map((c) => [c, r.name] as const)));

/** The old rivalries everybody knows, by the clubs' names, within one country. */
const HISTORIC: ReadonlyArray<{ a: RegExp; b: RegExp; kind: Rivalry; title: string }> = [
  { a: /Olympiak/i, b: /Panathinaik/i, kind: 'derby', title: 'the derby of the eternal enemies' },
  { a: /P\.?A\.?O\.?K/i, b: /\bAris\b/i, kind: 'derby', title: 'the Thessaloniki derby' },
  { a: /Fenerbah/i, b: /Galatasaray/i, kind: 'derby', title: 'the İstanbul derby' },
  { a: /ZAKSA/i, b: /Jastrz/i, kind: 'derby', title: 'the Silesian derby' },
  { a: /Crvena|Zvezda/i, b: /Partizan/i, kind: 'derby', title: 'the eternal derby' },
  { a: /Dinamo Bucuresti/i, b: /Steaua/i, kind: 'derby', title: 'the eternal derby' },
  { a: /CSKA/i, b: /Levski/i, kind: 'derby', title: 'the eternal derby' },
  { a: /Benfica/i, b: /Sporting/i, kind: 'derby', title: 'the Lisbon derby' },
  { a: /Benfica/i, b: /Porto/i, kind: 'classic', title: 'O Clássico' },
  { a: /Cruzeiro/i, b: /Minas/i, kind: 'derby', title: 'the Mineiro derby' },
  { a: /Berlin/i, b: /Friedrichshafen/i, kind: 'classic', title: 'the classic' },
];

/** The old rivalries among a world's clubs, worked out once. */
const historics = new WeakMap<World, Map<string, { kind: Rivalry; title: string }>>();

const pairKey = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

function historicPairs(world: World): Map<string, { kind: Rivalry; title: string }> {
  let known = historics.get(world);
  if (known !== undefined) return known;
  known = new Map();
  for (const h of HISTORIC) {
    const as = world.clubs.filter((c) => h.a.test(c.name) && !c.exhibition);
    const bs = world.clubs.filter((c) => h.b.test(c.name) && !c.exhibition);
    for (const x of as) {
      for (const y of bs) {
        if (x.id !== y.id && x.nation === y.nation && !known.has(pairKey(x.id, y.id))) known.set(pairKey(x.id, y.id), { kind: h.kind, title: h.title });
      }
    }
  }
  historics.set(world, known);
  return known;
}

/** Each country's classic: its two leading clubs, paired the first time it is asked, and kept. */
function classics(world: World): ReadonlyArray<readonly [number, number]> {
  if (world.classics !== undefined) return world.classics;
  const pairs: Array<[number, number]> = [];
  const byNation = new Map<number, Club[]>();
  for (const c of world.clubs) {
    if (c.tier !== 1 || c.players.length === 0) continue;
    const list = byNation.get(c.nation) ?? [];
    list.push(c);
    byNation.set(c.nation, list);
  }
  for (const list of byNation.values()) {
    if (list.length < 4) continue;
    const [a, b] = [...list].sort((x, y) => y.reputation - x.reputation);
    pairs.push([a.id, b.id]);
  }
  world.classics = pairs;
  return pairs;
}

/** What two clubs are to each other, and what it is called: "the Kraków derby", "the Silesian derby", "the classic". */
export function rivalryInfo(world: World, a: number, b: number): { kind: Rivalry; title: string; place: string | null } | null {
  if (a === b || a < 0 || b < 0) return null;
  const ca = world.clubs[a];
  const cb = world.clubs[b];
  if (ca === undefined || cb === undefined || ca.nation !== cb.nation) return null;
  // An under-21 side and a first team never meet in a competition: no derby between them.
  if ((ca.under21Of !== undefined) !== (cb.under21Of !== undefined)) return null;
  const old = historicPairs(world).get(pairKey(a, b));
  const city = clubCity(world, ca);
  const other = clubCity(world, cb);
  if (old !== undefined) return { kind: old.kind, title: old.title, place: old.kind === 'derby' ? city === other ? city : null : null };
  if (city !== null && city === other) return { kind: 'derby', title: `the ${city} derby`, place: city };
  const region = city !== null ? regionOfCity.get(city) : undefined;
  if (region !== undefined && other !== null && regionOfCity.get(other) === region) return { kind: 'derby', title: `the ${region} derby`, place: region };
  return classics(world).some(([x, y]) => (x === a && y === b) || (x === b && y === a)) ? { kind: 'classic', title: 'the classic', place: null } : null;
}

/** What two clubs are to each other: a derby, the classic, or nothing in particular. */
export function rivalryOf(world: World, a: number, b: number): Rivalry | null {
  return rivalryInfo(world, a, b)?.kind ?? null;
}

/** A club's rivals: its derbies (its city, its region, the old ones), and its classic rival. */
export function rivalsOf(world: World, clubId: number): Array<{ clubId: number; kind: Rivalry }> {
  const club = world.clubs[clubId];
  if (club === undefined) return [];
  return world.clubs
    .filter((c) => c.id !== clubId && c.nation === club.nation && c.players.length > 0)
    .map((c) => ({ clubId: c.id, kind: rivalryOf(world, clubId, c.id) }))
    .filter((r): r is { clubId: number; kind: Rivalry } => r.kind !== null)
    .sort((x, y) => (x.kind === y.kind ? 0 : x.kind === 'derby' ? -1 : 1));
}

/** The rivalry a competitive match is played under, if any. */
export function fixtureRivalry(world: World, f: Fixture): Rivalry | null {
  const comp = world.competitions[f.competitionId];
  if (comp === undefined || comp.kind === 'friendly' || comp.kind === 'international') return null;
  return rivalryOf(world, f.home, f.away);
}

/** What the papers call it: "the Kraków derby", "the classic". */
export function rivalryName(world: World, f: Fixture): string | null {
  if (fixtureRivalry(world, f) === null) return null;
  return rivalryInfo(world, f.home, f.away)?.title ?? null;
}

// ---- Head to head ----------------------------------------------------------------------------

/** How many meetings of a pair are kept. */
const MEETINGS_KEPT = 12;

/** A competitive match played: kept, when it is between rivals or the manager's club played it. */
export function noteMeeting(world: World, f: Fixture): void {
  if (f.forfeit !== undefined) return;
  const comp = world.competitions[f.competitionId];
  if (comp === undefined || comp.kind === 'friendly' || comp.kind === 'international') return;
  const mine = world.userClubId >= 0 && (f.home === world.userClubId || f.away === world.userClubId);
  if (!mine && rivalryOf(world, f.home, f.away) === null) return;
  const book = (world.meetings ??= {});
  const key = pairKey(f.home, f.away);
  const list = (book[key] ??= []);
  if (list.some((m) => m[1] === f.day && m[2] === f.home)) return;
  list.push([world.season, f.day, f.home, f.homeSets, f.awaySets, f.competitionId]);
  if (list.length > MEETINGS_KEPT) list.splice(0, list.length - MEETINGS_KEPT);
}

export interface Meeting {
  season: number;
  day: number;
  home: number;
  homeSets: number;
  awaySets: number;
  competitionId: number;
  /** Whether the first club of the pair asked about won. */
  won: boolean;
}

export interface HeadToHead {
  played: number;
  wins: number;
  losses: number;
  setsFor: number;
  setsAgainst: number;
  /** The latest first. */
  meetings: Meeting[];
}

/** Club `a`'s record against club `b`, as far back as it is kept. */
export function headToHead(world: World, a: number, b: number): HeadToHead {
  const list = world.meetings?.[pairKey(a, b)] ?? [];
  const meetings = list.map(([season, day, home, homeSets, awaySets, competitionId]): Meeting => ({
    season, day, home, homeSets, awaySets, competitionId, won: (home === a) === (homeSets > awaySets),
  })).reverse();
  let setsFor = 0;
  let setsAgainst = 0;
  for (const m of meetings) {
    setsFor += m.home === a ? m.homeSets : m.awaySets;
    setsAgainst += m.home === a ? m.awaySets : m.homeSets;
  }
  const wins = meetings.filter((m) => m.won).length;
  return { played: meetings.length, wins, losses: meetings.length - wins, setsFor, setsAgainst, meetings };
}
