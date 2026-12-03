/**
 * Relationships in the dressing room: who gets on with whom.
 *
 * Every pair of team-mates has a bond, from bitter rivals to close friends.
 * It comes from what they share: a country, or at least a language; a
 * generation; the seasons they have spent at the club together. And from who
 * they are: two easy-going players get along, two short fuses do not, a
 * hothead grates on a stickler for discipline, and two ambitious players after
 * the same shirt are rivals before they are friends. Something of it is just
 * chemistry, the way two people take to each other or don't. What happens
 * between them adds to it, for a while: a bust-up on the training ground, a
 * manager who sat them down together.
 *
 * Friends gather into circles, the room's real cliques. And the bonds matter:
 * a player sees his close friend sold, or left out week after week, and is
 * the sadder for it; a leader calms the room after a bad run, or stirs it up,
 * as his temperament goes; a veteran takes a young player under his wing of
 * his own accord.
 */

import { hash01 } from './offerStance.ts';
import { dressingRoom, influenceOf, seasonsAtClub } from './dressingRoom.ts';
import { postMessage } from './inbox.ts';
import { menteesOf, mentorBlock, mentorOf, setMentor } from './mentoring.ts';
import { stillSettling } from './playerTalks.ts';
import { NATIONS } from './nations.ts';
import type { Club } from '../model/club.ts';
import type { World } from './world.ts';

export type BondKind = 'close' | 'friend' | 'neutral' | 'cool' | 'rival';

export interface Bond {
  /** The other player. */
  p: number;
  score: number;
  kind: BondKind;
  /** What it comes from, strongest first. */
  why: string[];
}

export const BOND_NAMES: Readonly<Record<BondKind, string>> = {
  close: 'Close friends', friend: 'Friends', neutral: 'Team-mates', cool: 'Don’t get on', rival: 'Rivals',
};

export const CLOSE = 40;
export const FRIEND = 22;
export const COOL = -15;
export const RIVAL = -30;

/** How long what happened between two players lingers, in days. */
const MEMORY_DAYS = 240;
/** The most a circle of friends holds. */
const MAX_CIRCLE = 6;

/** The room's own record: what happened between players, and what it has already done. */
export interface RelationsState {
  /** What happened between two players: a lift or a blow to their bond, and when. Keyed "a:b", the lower first. */
  history: Record<string, { v: number; day: number }>;
  /** Young players who found a mentor of their own accord: never twice. */
  naturalMentored: Record<number, number>;
  /** When a player was last said to be sore about a friend left out. */
  benchNoted: Record<number, number>;
  /** When the leaders last spoke up after a bad run, by club. */
  leadersSpoke: Record<number, number>;
}

export function relationsState(world: World): RelationsState {
  const r = (world.relations ??= { history: {}, naturalMentored: {}, benchNoted: {}, leadersSpoke: {} });
  r.history ??= {};
  r.naturalMentored ??= {};
  r.benchNoted ??= {};
  r.leadersSpoke ??= {};
  return r;
}

function pairKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

/** The languages of the game, by nation: a shared one brings two foreigners together. */
const LANGUAGE: Readonly<Record<string, string>> = {
  POR: 'pt', BRA: 'pt',
  ESP: 'es', ARG: 'es', CHI: 'es', COL: 'es', VEN: 'es', PER: 'es', URU: 'es', CUB: 'es', MEX: 'es', PUR: 'es', DOM: 'es',
  FRA: 'fr', BEL: 'fr', SUI: 'de', GER: 'de', AUT: 'de', CMR: 'fr', TUN: 'ar', MAR: 'ar', ALG: 'ar', EGY: 'ar', QAT: 'ar',
  USA: 'en', CAN: 'en', AUS: 'en', RSA: 'en', IND: 'en',
  SRB: 'sh', CRO: 'sh', BIH: 'sh', MNE: 'sh',
  RUS: 'ru', UKR: 'ru', KAZ: 'ru',
  CZE: 'cs', SVK: 'cs', DEN: 'nd', SWE: 'nd', NOR: 'nd',
};

/** The language a nation speaks, or null for one with its own. */
export function languageOf(nation: number): string | null {
  const code = NATIONS[nation]?.code;
  return code === undefined ? null : LANGUAGE[code] ?? null;
}

function kindOf(score: number): BondKind {
  return score >= CLOSE ? 'close' : score >= FRIEND ? 'friend' : score <= RIVAL ? 'rival' : score <= COOL ? 'cool' : 'neutral';
}

/** Whether a player is a short fuse: quick to anger, slow to let it go. */
export function hotHead(world: World, p: number): boolean {
  const store = world.players;
  return store.getAttr(p, 'temperament') <= 7 || store.getAttr(p, 'aggression') >= 16;
}

/** What happened between two players, as it stands now: faded with the months. */
export function bondHistory(world: World, a: number, b: number): number {
  const h = world.relations?.history?.[pairKey(a, b)];
  if (h === undefined) return 0;
  const left = 1 - (world.day - h.day) / MEMORY_DAYS;
  return left > 0 ? h.v * left : 0;
}

/** Something happens between two players: their bond takes it, on top of whatever still lingers. */
export function markBond(world: World, a: number, b: number, v: number): void {
  const r = relationsState(world);
  const now = bondHistory(world, a, b);
  r.history[pairKey(a, b)] = { v: Math.max(-60, Math.min(60, now + v)), day: world.day };
}

/**
 * The bond between two team-mates at a club, and what it comes from. `seasons`
 * gives each one's seasons at the club, when the caller knows them already.
 */
export function bondBetween(world: World, a: number, b: number, clubId: number, seasons?: (p: number) => number): { score: number; why: string[] } {
  const store = world.players;
  const parts: Array<[number, string]> = [];
  const na = store.nation[a];
  const nb = store.nation[b];
  if (na === nb) parts.push([16, `both from ${NATIONS[na]?.name ?? 'abroad'}`]);
  else {
    const la = languageOf(na);
    if (la !== null && la === languageOf(nb)) parts.push([9, 'share a language']);
  }
  const ageA = store.ageOn(a, world.year, 181);
  const ageB = store.ageOn(b, world.year, 181);
  if (Math.abs(ageA - ageB) <= 3) parts.push([6, 'the same generation']);
  else if (Math.abs(ageA - ageB) >= 11) parts.push([-3, 'years apart']);
  const s = seasons ?? ((p: number) => seasonsAtClub(world, p, clubId));
  const shared = Math.min(s(a), s(b));
  if (shared >= 2) parts.push([Math.min(20, (shared - 1) * 5), `${shared} seasons together`]);

  const at = (p: number, attr: Parameters<typeof store.getAttr>[1]): number => store.getAttr(p, attr);
  if (at(a, 'temperament') >= 13 && at(b, 'temperament') >= 13) parts.push([5, 'both easy-going']);
  const hotA = hotHead(world, a);
  const hotB = hotHead(world, b);
  if (hotA && hotB) parts.push([-14, 'two short fuses']);
  else if ((hotA && at(b, 'professionalism') >= 15) || (hotB && at(a, 'professionalism') >= 15)) parts.push([-8, 'a hothead and a stickler']);
  const social = Math.min(at(a, 'adaptability'), at(b, 'adaptability')) - 10;
  if (social >= 4) parts.push([social, 'both mix easily']);
  else if (social <= -5) parts.push([social, 'keeps to himself']);
  if (store.position[a] === store.position[b] && at(a, 'ambition') >= 14 && at(b, 'ambition') >= 14 &&
    Math.abs(store.currentAbility[a] - store.currentAbility[b]) <= Math.max(store.currentAbility[a], store.currentAbility[b]) * 0.15) {
    parts.push([-15, 'after the same shirt']);
  }
  // The way two people take to each other, or don't.
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const chemistry = (hash01(lo * 7919 + 13, hi) - 0.5) * 46;
  const past = bondHistory(world, a, b);
  if (Math.abs(past) >= 3) parts.push([past, past > 0 ? 'came through something together' : 'had a falling-out']);
  const score = Math.round(Math.max(-100, Math.min(100, chemistry + parts.reduce((t, [v]) => t + v, 0))));
  return { score, why: parts.filter(([v]) => Math.abs(v) >= 3).sort((x, y) => Math.abs(y[0]) - Math.abs(x[0])).map(([, w]) => w) };
}

/** A player's bonds with each of his team-mates, warmest first. */
export function bondsOf(world: World, p: number, club?: Club): Bond[] {
  const c = club ?? world.clubs[world.players.clubId[p]];
  if (c === undefined) return [];
  const store = world.players;
  const seasons = new Map<number, number>();
  const s = (q: number): number => {
    let v = seasons.get(q);
    if (v === undefined) { v = seasonsAtClub(world, q, c.id); seasons.set(q, v); }
    return v;
  };
  return c.players
    .filter((q) => q !== p && store.isActive(q))
    .map((q) => {
      const { score, why } = bondBetween(world, p, q, c.id, s);
      return { p: q, score, kind: kindOf(score), why };
    })
    .sort((x, y) => y.score - x.score);
}

export interface BondPair { a: number; b: number; score: number; kind: BondKind }

/** Every pair in a club's squad, with its bond. */
export function clubBonds(world: World, club: Club): BondPair[] {
  const store = world.players;
  const ps = club.players.filter((p) => store.isActive(p));
  const seasons = new Map(ps.map((p) => [p, seasonsAtClub(world, p, club.id)]));
  const s = (q: number): number => seasons.get(q) ?? 1;
  const out: BondPair[] = [];
  for (let i = 0; i < ps.length; i++) {
    for (let j = i + 1; j < ps.length; j++) {
      const score = bondBetween(world, ps[i], ps[j], club.id, s).score;
      out.push({ a: ps[i], b: ps[j], score, kind: kindOf(score) });
    }
  }
  return out;
}

/** A circle of friends: the room's real cliques. */
export interface Circle {
  key: string;
  label: string;
  /** Most influential first. */
  members: number[];
  /** The circle's average morale. */
  mood: number;
}

export interface SocialView {
  circles: Circle[];
  /** Players in no circle. */
  loners: number[];
  /** The squad's rivalries, worst first. */
  rivalries: BondPair[];
  /** Its closest friendships, closest first. */
  friendships: BondPair[];
}

/** A club's room as a social map: its circles, its loners, its rivalries and friendships. */
export function socialView(world: World, club: Club, pairs = clubBonds(world, club)): SocialView {
  const store = world.players;
  const ps = club.players.filter((p) => store.isActive(p));
  // Circles grow from the warmest pairs: a player joins one whose members he gets on with, all told; each is in one at most.
  const bond = new Map<string, number>(pairs.map((x) => [pairKey(x.a, x.b), x.score]));
  const between = (a: number, b: number): number => bond.get(pairKey(a, b)) ?? 0;
  const taken = new Set<number>();
  const groups: number[][] = [];
  for (const pr of [...pairs].filter((x) => x.score >= FRIEND).sort((x, y) => y.score - x.score)) {
    if (taken.has(pr.a) || taken.has(pr.b)) continue;
    const members = [pr.a, pr.b];
    taken.add(pr.a);
    taken.add(pr.b);
    for (;;) {
      if (members.length >= MAX_CIRCLE) break;
      let best = -1;
      let bestAvg = -Infinity;
      for (const q of ps) {
        if (taken.has(q)) continue;
        const scores = members.map((m) => between(q, m));
        const avg = scores.reduce((t, v) => t + v, 0) / scores.length;
        if (Math.max(...scores) >= FRIEND && Math.min(...scores) > COOL && avg >= FRIEND * 0.6 && avg > bestAvg) { best = q; bestAvg = avg; }
      }
      if (best < 0) break;
      members.push(best);
      taken.add(best);
    }
    groups.push(members);
  }
  const weight = new Map(ps.map((p) => [p, influenceOf(world, club, p)]));
  const age = (p: number): number => store.ageOn(p, world.year, 181);
  const circles: Circle[] = [];
  for (const members of groups) {
    members.sort((x, y) => (weight.get(y) ?? 0) - (weight.get(x) ?? 0));
    const nations = new Map<number, number>();
    for (const p of members) nations.set(store.nation[p], (nations.get(store.nation[p]) ?? 0) + 1);
    const [topNation, topCount] = [...nations].sort((x, y) => y[1] - x[1])[0];
    const young = members.filter((p) => age(p) <= 23).length;
    const old = members.filter((p) => age(p) >= 29).length;
    const fit = topCount >= members.length * 0.7 && members.length >= 2
      ? (topNation === club.nation ? 'The locals' : `The ${NATIONS[topNation]?.name ?? 'foreign'} group`)
      : young >= members.length * 0.7 ? 'The young ones'
        : old >= members.length * 0.7 ? 'The old guard'
          : '';
    const label = fit !== '' && !circles.some((c) => c.label === fit) ? fit : `${store.shortName(members[0])}'s circle`;
    const mood = members.reduce((t, p) => t + store.morale[p], 0) / members.length;
    circles.push({ key: `c${members[0]}`, label, members, mood });
  }
  circles.sort((x, y) => y.members.length - x.members.length);
  const rivalries = pairs.filter((x) => x.score <= COOL).sort((x, y) => x.score - y.score);
  const friendships = pairs.filter((x) => x.score >= CLOSE).sort((x, y) => y.score - x.score);
  return { circles, loners: ps.filter((p) => !taken.has(p)), rivalries, friendships };
}

const name = (world: World, p: number): string => world.players.fullName(p);

/**
 * A player is leaving his club: his friends feel it, the close ones most. At
 * the manager's club, his assistant says who is taking it hardest. Called by
 * noteDeparture, while the player is still on the books.
 */
export function friendsFeelDeparture(world: World, club: Club, p: number): void {
  const store = world.players;
  const bonds = bondsOf(world, p, club);
  const hurt: number[] = [];
  for (const b of bonds) {
    if (b.kind === 'close') { store.morale[b.p] = Math.max(0, store.morale[b.p] - 6); hurt.push(b.p); }
    else if (b.kind === 'friend') store.morale[b.p] = Math.max(0, store.morale[b.p] - 2);
    else if (b.kind === 'rival') store.morale[b.p] = Math.min(100, store.morale[b.p] + 1);
  }
  if (club.id !== world.userClubId || hurt.length === 0) return;
  const who = hurt.slice(0, 3).map((q) => name(world, q));
  const list = who.length === 1 ? who[0] : `${who.slice(0, -1).join(', ')} and ${who[who.length - 1]}`;
  postMessage(world, {
    category: 'news', from: 'Dressing room', playerIdx: hurt[0],
    subject: `${list} ${hurt.length === 1 ? 'is' : 'are'} sorry to see ${store.shortName(p)} go`,
    body: `${name(world, p)} was close to ${list}, and his leaving has hit ${hurt.length === 1 ? 'him' : 'them'} hard. ` +
      'Expect their mood to dip for a while: a word, or some games, would help.',
  });
}

/** How long a player sits out before his friend takes it to heart, and how often he is said to. */
const BENCH_NOTE_DAYS = 70;
/** Where a player counts as left out. */
const BENCHED = 25;

/** Fixtures a club has played, latest first: won or lost. */
function recentResults(world: World, clubId: number, n: number): boolean[] {
  const out: Array<[number, boolean]> = [];
  for (let d = world.day; d >= world.day - 60 && out.length < n; d--) {
    for (const fid of world.fixturesByDay.get(d) ?? []) {
      const f = world.fixtures[fid];
      if (!f.played || (f.home !== clubId && f.away !== clubId)) continue;
      out.push([d, (f.home === clubId) === (f.homeSets > f.awaySets)]);
    }
  }
  return out.slice(0, n).map(([, w]) => w);
}

/**
 * The week in the manager's dressing room, as its bonds play out: players sore
 * about a friend left out; the leaders after a bad run; a young player finding
 * a mentor of his own. Weekly.
 */
export function relationshipsWeek(world: World): void {
  const club = world.userClubId >= 0 ? world.clubs[world.userClubId] : undefined;
  if (club === undefined || club.players.length < 4) return;
  const store = world.players;
  const r = relationsState(world);
  const pairs = clubBonds(world, club);

  // A close friend left out: it weighs on him.
  const sore = new Map<number, number>();
  for (const pr of pairs) {
    if (pr.kind !== 'close') continue;
    for (const [me, friend] of [[pr.a, pr.b], [pr.b, pr.a]] as const) {
      if (store.playingTime[friend] >= BENCHED || store.injuryDaysLeft[friend] > 0 || stillSettling(world, friend)) continue;
      if (store.playingTime[me] < BENCHED) continue;
      store.morale[me] = Math.max(30, store.morale[me] - 1);
      if (!sore.has(me)) sore.set(me, friend);
    }
  }
  for (const [me, friend] of sore) {
    if (world.day - (r.benchNoted[me] ?? -999) < BENCH_NOTE_DAYS) continue;
    r.benchNoted[me] = world.day;
    postMessage(world, {
      category: 'staff', from: 'Assistant Coach', playerIdx: me,
      subject: `${name(world, me)} feels for ${store.shortName(friend)}`,
      body: `${name(world, me)} and ${name(world, friend)} are close, and it is getting to ${store.shortName(me)} that his friend ` +
        `hardly plays. It is not affecting his game yet, but his mood is down. A few minutes for ${store.shortName(friend)} would help them both.`,
    });
    break;
  }

  // A bad run: the leaders speak up, each as his nature goes.
  const results = recentResults(world, club.id, 5);
  const losses = results.filter((w) => !w).length;
  const badRun = (results.length >= 4 && results.slice(0, 4).filter((w) => !w).length >= 3) || losses >= 4;
  if (badRun && world.day - (r.leadersSpoke[club.id] ?? -999) >= 28) {
    r.leadersSpoke[club.id] = world.day;
    leadersAfterBadRun(world, club, pairs);
  }

  naturalMentor(world, club, pairs);
}

/** What the room's main voice makes of a bad run: a calm word, a rallying cry, or a row. */
export function leadersAfterBadRun(world: World, club: Club, pairs: readonly BondPair[]): 'calm' | 'fired' | 'stirred' | 'quiet' {
  const store = world.players;
  const room = dressingRoom(world, club);
  const voice = room.captain >= 0 ? room.captain : room.members[0]?.p ?? -1;
  if (voice < 0) return 'quiet';
  const temper = store.getAttr(voice, 'temperament');
  const pro = store.getAttr(voice, 'professionalism');
  const lead = store.getAttr(voice, 'leadership');
  const others = room.members.filter((m) => m.p !== voice).map((m) => m.p);
  const mine = club.id === world.userClubId;
  let outcome: 'calm' | 'fired' | 'stirred' | 'quiet';
  if (hotHead(world, voice)) outcome = hash01(world.day, voice) < 0.45 ? 'fired' : 'stirred';
  else if (temper >= 11 && (pro >= 12 || lead >= 14)) outcome = 'calm';
  else outcome = lead >= 15 ? 'fired' : 'quiet';
  const v = name(world, voice);
  if (outcome === 'calm') {
    for (const p of others) store.morale[p] = Math.min(80, store.morale[p] + 3);
    if (mine) {
      postMessage(world, {
        category: 'news', from: 'Dressing room', playerIdx: voice,
        subject: `${v} calls a players' meeting`,
        body: `After the run of defeats, ${v} got the squad together without the staff. Nobody is panicking: ` +
          'the message was to stick together and keep working. The room is calmer for it.',
      });
    }
  } else if (outcome === 'fired') {
    for (const p of others) store.morale[p] = Math.min(85, store.morale[p] + 2);
    if (mine) {
      postMessage(world, {
        category: 'news', from: 'Dressing room', playerIdx: voice,
        subject: `${v} lets the squad have it`,
        body: `${v} tore into his team-mates after the latest defeat. It was loud, but it seems to have woken them up: ` +
          'training has had a real edge to it since.',
      });
    }
  } else if (outcome === 'stirred') {
    // Those who don't get on with him take it badly, and some of it sticks.
    const hurt = pairs.filter((x) => (x.a === voice || x.b === voice) && x.score < FRIEND).map((x) => (x.a === voice ? x.b : x.a));
    for (const p of hurt) { store.morale[p] = Math.max(0, store.morale[p] - 3); markBond(world, voice, p, -6); }
    const shock = world.roomShock?.[club.id];
    const left = shock !== undefined ? shock.amount * Math.max(0, 1 - (world.day - shock.day) / 90) : 0;
    (world.roomShock ??= {})[club.id] = { day: world.day, amount: Math.max(4, left) };
    if (mine) {
      postMessage(world, {
        category: 'news', from: 'Dressing room', playerIdx: voice,
        subject: `${v}'s outburst splits the squad`,
        body: `${v} blew up at his team-mates after the latest defeat, and not everyone took it well: ` +
          `${hurt.length} of them felt it was aimed at them. The room is on edge.`,
      });
    }
  }
  return outcome;
}

/** A veteran takes a young player under his wing, unasked: the one who gets on best with him and leads. */
export function naturalMentor(world: World, club: Club, pairs: readonly BondPair[]): number | null {
  const store = world.players;
  const r = relationsState(world);
  const age = (p: number): number => store.ageOn(p, world.year, 181);
  const bond = new Map<string, number>(pairs.map((x) => [pairKey(x.a, x.b), x.score]));
  const young = club.players.filter((p) => store.isActive(p) && age(p) <= 21 && mentorOf(world, p) === null && r.naturalMentored[p] === undefined);
  let best: { mentor: number; mentee: number; score: number } | null = null;
  for (const y of young) {
    for (const v of club.players) {
      if (v === y || mentorBlock(world, v, y) !== null || store.getAttr(v, 'leadership') < 11 || menteesOf(world, v).length > 0) continue;
      const score = (bond.get(pairKey(v, y)) ?? 0) + (store.position[v] === store.position[y] ? 15 : 0) +
        store.getAttr(v, 'leadership') * 1.5 + store.getAttr(v, 'professionalism');
      if (score > 45 && (best === null || score > best.score)) best = { mentor: v, mentee: y, score };
    }
  }
  if (best === null || hash01(world.day, best.mentee) >= 0.3) return null;
  setMentor(world, best.mentee, best.mentor);
  r.naturalMentored[best.mentee] = world.day;
  if (club.id === world.userClubId) {
    postMessage(world, {
      category: 'staff', from: 'Assistant Coach', playerIdx: best.mentee,
      subject: `${name(world, best.mentor)} takes ${store.shortName(best.mentee)} under his wing`,
      body: `Nobody asked him to, but ${name(world, best.mentor)} has been looking after ${name(world, best.mentee)}: extra work after ` +
        'training, a word before matches. It is good for the lad. He is down as his mentor now; you can change that on the Training screen.',
    });
  }
  return best.mentor;
}
