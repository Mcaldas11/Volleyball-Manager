/**
 * Club life between the matches: the things that turn up on a manager's desk
 * and ask him to decide.
 *
 * A player asks for time away for his family. A sponsor wants the squad for
 * an exhibition. Someone pulls up in training. A local youngster asks for a
 * trial. A player is seen out at a party the night before a match. A charity
 * asks for the players' time, the supporters for an open session, a journalist
 * is digging. Two players who never got on come to blows on the training ground.
 *
 * Each comes with two or three answers, and each answer has its price: the
 * player's mood, the squad's, the board's patience, the following, the money.
 * They come a few a month at most, never on a match day or the eve of one,
 * and the same kind of thing does not happen twice in quick succession. For a
 * national team, they come only while the squad is together.
 */

import { Rng } from '../core/rng.ts';
import { InjuryType, PlayerFlag } from '../model/players.ts';
import type { Club } from '../model/club.ts';
import { postMessage } from './inbox.ts';
import { nationName, squadOf } from './internationals.ts';
import { postNews } from './news.ts';
import { hash01 } from './offerStance.ts';
import { generatePlayer, rollPotential } from './playerGen.ts';
import { notePlayerEvent } from './playerTimeline.ts';
import { nationStrength } from './nations.ts';
import { fansOf } from './supporters.ts';
import type { FanBrief } from './fans.ts';
import { RIVAL, clubBonds, hotHead, markBond } from './relationships.ts';
import { euros, seasonEndDay, type MessageCategory, type World } from './world.ts';

export type ClubEventKind =
  | 'leave' | 'sponsorFriendly' | 'trainingInjury' | 'youthTrial' | 'party' | 'charity' | 'fanRequest' | 'journalist' | 'bustUp';

export interface ClubEvent {
  id: number;
  kind: ClubEventKind;
  /** The day it came up, and the last day to answer it. */
  day: number;
  expires: number;
  scope: 'club' | 'national';
  /** The club, or -1 for a national team's. */
  clubId: number;
  /** The nation, for a national team's; -1 for a club's. */
  nation: number;
  /** The player it is about, and a second one in it (a bust-up), or -1. */
  p: number;
  other: number;
  /** Money in it: the sponsor's fee, the specialist's bill. */
  amount: number;
  /** The manager's answer, once given. */
  choice?: string;
  /** Not answered in time: the club's default stood. */
  lapsed?: boolean;
  /** What came of it, in a line. */
  outcome?: string;
}

export interface ClubEventsState {
  list: ClubEvent[];
  nextId: number;
}

export interface EventChoice { id: string; label: string; hint: string }

/** The answers each kind of event offers; the last is what stands if nobody answers. */
export const EVENT_CHOICES: Readonly<Record<ClubEventKind, readonly EventChoice[]>> = {
  leave: [
    { id: 'grant', label: 'Give him the time', hint: 'He misses training this week; he and the squad will remember it' },
    { id: 'short', label: 'Two days, then back', hint: 'A compromise: he goes, but not for long' },
    { id: 'refuse', label: 'He is needed here', hint: 'He stays fresh for the matches, and resents it' },
  ],
  sponsorFriendly: [
    { id: 'accept', label: 'Play it', hint: 'The fee, a happy board and sponsor; tired legs' },
    { id: 'counter', label: 'Ask for more', hint: 'They may pay half as much again, or walk away' },
    { id: 'decline', label: 'Turn it down', hint: 'The squad rests; the sponsor is disappointed' },
  ],
  trainingInjury: [
    { id: 'rest', label: 'Rest him', hint: 'Out for a week or two, no risk' },
    { id: 'specialist', label: 'Send him to a specialist', hint: 'Costs money, gets him back sooner' },
    { id: 'play', label: 'Strap it up, he plays', hint: 'He is grateful; it might get much worse' },
  ],
  youthTrial: [
    { id: 'trial', label: 'Give him a trial', hint: 'A session with the academy: maybe a find, and the town likes it' },
    { id: 'scouts', label: 'Have the scouts watch him first', hint: 'No fuss; they may spot something' },
    { id: 'decline', label: 'Thank him, but no', hint: 'Nothing lost, nothing found' },
  ],
  party: [
    { id: 'fine', label: 'Fine him', hint: 'Discipline, done quietly' },
    { id: 'example', label: 'Make an example of him', hint: 'The board and the press approve; he is hurt' },
    { id: 'quiet', label: 'A quiet word', hint: 'He appreciates it; if it gets out, it looks soft' },
  ],
  charity: [
    { id: 'squad', label: 'Send the whole squad', hint: 'The town loves it; an afternoon off the training plan' },
    { id: 'captain', label: 'Send the captain and yourself', hint: 'A good gesture, at little cost' },
    { id: 'decline', label: 'Decline', hint: 'The training plan comes first; it will be noticed' },
  ],
  fanRequest: [
    { id: 'open', label: 'Open a training session', hint: 'The supporters will love it; less work done' },
    { id: 'signed', label: 'Send signed shirts', hint: 'A nice touch, no more' },
    { id: 'decline', label: 'Not this time', hint: 'They are disappointed' },
  ],
  journalist: [
    { id: 'exclusive', label: 'Give him an interview instead', hint: 'Steer the story; the player feels exposed' },
    { id: 'shield', label: 'Stand by your player in public', hint: 'He is grateful; the board would rather you kept quiet' },
    { id: 'nocomment', label: 'No comment', hint: 'The story may run, or may not' },
  ],
  bustUp: [
    { id: 'mediate', label: 'Sit them down together', hint: 'Clears the air between them, if it works' },
    { id: 'fine', label: 'Fine them both', hint: 'Discipline first; neither likes it' },
    { id: 'ignore', label: 'Let them sort it out', hint: 'It may fester, and the room feels it' },
  ],
};

/** No event within this many days of the last one. */
export const MIN_GAP_DAYS = 6;
/** At most this many in any thirty days. */
export const MAX_PER_MONTH = 3;
/** The same kind of event not again for this long. */
export const KIND_GAP_DAYS = 80;
/** The chance of one on a day that could have one. */
const DAILY_CHANCE = 0.13;
/** Days to answer. */
const ANSWER_DAYS = 5;

export function clubEventsState(world: World): ClubEventsState {
  const s = (world.clubEvents ??= { list: [], nextId: 1 });
  s.list ??= [];
  s.nextId ??= 1;
  return s;
}

export function clubEventOf(world: World, id: number): ClubEvent | undefined {
  return world.clubEvents?.list.find((e) => e.id === id);
}

/** Whether an event is still waiting on the manager. */
export function eventOpen(world: World, e: ClubEvent): boolean {
  return e.choice === undefined && e.expires >= world.day;
}

/** The squad an event's side has: the club's players, or the national team's while it is together. */
function sidePlayers(world: World, e: Pick<ClubEvent, 'scope' | 'clubId' | 'nation'>): number[] {
  if (e.scope === 'club') return world.clubs[e.clubId]?.players.filter((p) => world.players.isActive(p)) ?? [];
  return nationalSquad(world, e.nation)?.players ?? [];
}

/** The manager's national team while its squad is together: its tournament and players — or null. */
function nationalSquad(world: World, nation: number): { players: number[]; days: number[] } | null {
  if (nation < 0) return null;
  for (const t of world.internationals?.tournaments ?? []) {
    if (t.status !== 'called' && t.status !== 'pools' && t.status !== 'knockout') continue;
    if (!t.teams.includes(nation)) continue;
    const players = squadOf(t, nation).filter((p) => world.players.isActive(p));
    if (players.length === 0) continue;
    return { players, days: t.matches.filter((m) => m.home === nation || m.away === nation).map((m) => m.day) };
  }
  return null;
}

/** Days the manager's club plays, around today. */
function clubMatchDays(world: World, clubId: number, from: number, to: number): number[] {
  const out: number[] = [];
  for (let d = from; d <= to; d++) {
    for (const fid of world.fixturesByDay.get(d) ?? []) {
      const f = world.fixtures[fid];
      if (f.home === clubId || f.away === clubId) { out.push(d); break; }
    }
  }
  return out;
}

const clamp = (v: number): number => Math.max(0, Math.min(100, Math.round(v)));

/** A dice throw of its own for each question an event asks, so the world's dice are left alone. */
function roll(world: World, salt: number): number {
  return hash01(world.day * 131 + salt, world.clubs.length + world.season * 977 + (world.userClubId + 2) * 31);
}

/** Pick one of a list, weighted. */
function pickWeighted<T>(items: readonly T[], weight: (x: T) => number, r: number): T | undefined {
  const ws = items.map((x) => Math.max(0, weight(x)));
  const total = ws.reduce((a, b) => a + b, 0);
  if (total <= 0) return undefined;
  let t = r * total;
  for (let i = 0; i < items.length; i++) { t -= ws[i]; if (t < 0) return items[i]; }
  return items[items.length - 1];
}

/** What could come up today for a side, with its player picked: each kind's weight, or none. */
function candidates(world: World, scope: 'club' | 'national', clubId: number, nation: number, players: number[], playedLately: boolean):
Array<{ kind: ClubEventKind; weight: number; p: number; other: number }> {
  const store = world.players;
  const age = (p: number): number => store.ageOn(p, world.year, 181);
  const fit = players.filter((p) => store.injuryDaysLeft[p] === 0);
  const r = (salt: number): number => roll(world, salt);
  const out: Array<{ kind: ClubEventKind; weight: number; p: number; other: number }> = [];
  const any = pickWeighted(fit, () => 1, r(1));
  if (any !== undefined) out.push({ kind: 'leave', weight: 1, p: any, other: -1 });
  const injured = pickWeighted(fit, (p) => 1 + store.getAttr(p, 'injuryProneness') / 5, r(2));
  if (injured !== undefined) out.push({ kind: 'trainingInjury', weight: 1.2, p: injured, other: -1 });
  if (playedLately) {
    const partier = pickWeighted(fit, (p) => Math.max(0.2, (21 - store.getAttr(p, 'professionalism')) / 5) * (age(p) <= 26 ? 2 : 1), r(3));
    if (partier !== undefined) out.push({ kind: 'party', weight: 1, p: partier, other: -1 });
  }
  out.push({ kind: 'charity', weight: 0.9, p: -1, other: -1 });
  out.push({ kind: 'fanRequest', weight: 0.9, p: -1, other: -1 });
  const story = pickWeighted(players, (p) => store.currentAbility[p] / 200 + (21 - store.getAttr(p, 'mediaHandling')) / 10, r(4));
  if (story !== undefined) out.push({ kind: 'journalist', weight: 0.9, p: story, other: -1 });
  if (scope === 'club') {
    out.push({ kind: 'sponsorFriendly', weight: 0.8, p: -1, other: -1 });
    out.push({ kind: 'youthTrial', weight: 0.7, p: -1, other: -1 });
    const club = world.clubs[clubId];
    if (club !== undefined) {
      const feuds = clubBonds(world, club).filter((x) => x.score <= RIVAL && (hotHead(world, x.a) || hotHead(world, x.b)) &&
        store.injuryDaysLeft[x.a] === 0 && store.injuryDaysLeft[x.b] === 0);
      const feud = pickWeighted(feuds, (x) => -x.score, r(5));
      if (feud !== undefined) out.push({ kind: 'bustUp', weight: 1.6, p: feud.a, other: feud.b });
    }
  }
  void nation;
  return out;
}

/**
 * Every day: maybe something comes up at the manager's club, or with his
 * national team while it is together. Unanswered events lapse to their default.
 */
export function clubEventsDay(world: World): void {
  const s = clubEventsState(world);
  for (const e of s.list) if (e.choice === undefined && e.expires < world.day) settle(world, e, EVENT_CHOICES[e.kind][EVENT_CHOICES[e.kind].length - 1].id, true);
  if (s.list.length > 60) s.list.splice(0, s.list.length - 60);

  const last = s.list[s.list.length - 1];
  if (last !== undefined && world.day - last.day < MIN_GAP_DAYS) return;
  if (s.list.filter((e) => e.day > world.day - 30).length >= MAX_PER_MONTH) return;
  if (roll(world, 0) >= DAILY_CHANCE) return;

  // Which side: the club, or the national team while its squad is together.
  const clubId = world.userClubId;
  const club = clubId >= 0 ? world.clubs[clubId] : undefined;
  const nation = world.career?.nationalTeam ?? -1;
  const camp = nationalSquad(world, nation);
  const sides: Array<'club' | 'national'> = [];
  if (club !== undefined && club.players.length >= 6 && clubMatchDays(world, clubId, world.day, world.day + 1).length === 0) sides.push('club');
  if (camp !== null && !camp.days.some((d) => d === world.day || d === world.day + 1)) sides.push('national');
  // A club side whose national manager has his squad away: the club side waits for it.
  if (camp !== null && sides.includes('club')) sides.splice(sides.indexOf('club'), 1);
  if (sides.length === 0) return;
  const scope = sides[0];
  const players = scope === 'club' ? club!.players.filter((p) => world.players.isActive(p)) : camp!.players;
  if (players.length < 6) return;
  const playedLately = scope === 'club'
    ? clubMatchDays(world, clubId, world.day - 2, world.day - 1).length > 0
    : camp!.days.some((d) => d >= world.day - 2 && d < world.day);

  const recent = new Set(s.list.filter((e) => world.day - e.day < KIND_GAP_DAYS).map((e) => e.kind));
  const options = candidates(world, scope, scope === 'club' ? clubId : -1, scope === 'national' ? nation : -1, players, playedLately)
    .filter((c) => !recent.has(c.kind) && !s.list.some((e) => e.p >= 0 && e.p === c.p && world.day - e.day < 120));
  const pick = pickWeighted(options, (c) => c.weight, roll(world, 9));
  if (pick === undefined) return;
  raiseEvent(world, pick.kind, scope, pick.p, pick.other);
}

/** Something comes up: on the list, and in the inbox. Returns the event. */
export function raiseEvent(world: World, kind: ClubEventKind, scope: 'club' | 'national', p = -1, other = -1): ClubEvent {
  const s = clubEventsState(world);
  const club = world.clubs[world.userClubId];
  const nation = world.career?.nationalTeam ?? -1;
  const rep = club?.reputation ?? 3000;
  const amount = kind === 'sponsorFriendly' ? Math.round((12_000 + (rep / 10000) * 70_000) / 1000) * 1000
    : kind === 'trainingInjury' ? Math.round((4_000 + (rep / 10000) * 16_000) / 500) * 500 : 0;
  const e: ClubEvent = {
    id: s.nextId++, kind, day: world.day, expires: world.day + ANSWER_DAYS, scope,
    clubId: scope === 'club' ? world.userClubId : -1, nation: scope === 'national' ? nation : -1, p, other, amount,
  };
  s.list.push(e);
  const text = eventText(world, e);
  postMessage(world, {
    category: scope === 'national' ? 'international' : text.category, from: text.from, subject: text.subject, body: text.body,
    clubEventId: e.id, ...(p >= 0 ? { playerIdx: p } : {}), ...(scope === 'national' ? { aboutNation: nation } : {}),
  });
  return e;
}

/** The message an event comes as. */
function eventText(world: World, e: ClubEvent): { category: MessageCategory; from: string; subject: string; body: string } {
  const store = world.players;
  const n = e.p >= 0 ? store.fullName(e.p) : '';
  const sn = e.p >= 0 ? store.shortName(e.p) : '';
  const side = e.scope === 'club' ? (world.clubs[e.clubId]?.name ?? 'the club') : nationName(e.nation);
  const national = e.scope === 'national';
  switch (e.kind) {
    case 'leave':
      return {
        category: 'staff', from: n, subject: `${n} asks for compassionate leave`,
        body: `${n} has come to see you. Someone in his family is seriously ill and he would like to go home for a few days` +
          `${national ? ', leaving the camp' : ''}. He knows the timing is bad. What do you tell him?`,
      };
    case 'sponsorFriendly':
      return {
        category: 'finance', from: 'Commercial Department', subject: 'A sponsor wants an exhibition match',
        body: `One of the club's sponsors would like ${side} to play an exhibition match at their company's anniversary next week, ` +
          `and will pay ${euros(e.amount)} for it. The players would rather rest, but the board would like the money.`,
      };
    case 'trainingInjury':
      return {
        category: 'medical', from: 'Medical Department', subject: `${n} hurt in training`,
        body: `${n} pulled up in training this morning with a muscle strain. On its own it is a week or two out. ` +
          (national ? 'The federation has a specialist on call, or he can be strapped up and play through it. '
            : `A specialist could have him back sooner, at ${euros(e.amount)}; or he can be strapped up and play through it. `) +
          'He wants to play.',
      };
    case 'youthTrial':
      return {
        category: 'staff', from: 'Head of Youth Development', subject: 'A local youngster asks for a trial',
        body: `A teenager from the town has written to the club asking for a trial. He plays for a local school side, ` +
          'and his coach there swears by him. Nobody at the club has seen him play.',
      };
    case 'party':
      return {
        category: 'staff', from: 'Assistant Coach', subject: `${n} seen out partying before the match`,
        body: `Photos are going round of ${n} at a party in town the night before the last match, well past midnight. ` +
          `It is not in the papers yet. The squad knows, and they are waiting to see what you do.`,
      };
    case 'charity':
      return {
        category: 'news', from: 'Community Department', subject: 'A charity asks for the players’ time',
        body: `The children's hospital is holding a fundraising day and has asked whether ${side}'s players could come along ` +
          'for an afternoon. It would mean losing a training session.',
      };
    case 'fanRequest':
      return {
        category: 'news', from: 'Supporters’ Liaison', subject: 'The supporters ask for an open session',
        body: `The supporters' groups have asked whether they could watch the ${national ? 'team' : 'squad'} train one day this week. ` +
          'It would be good for the relationship; it would not be a proper session with them there.',
      };
    case 'journalist':
      return {
        category: 'interview', from: 'Press Office', subject: `A journalist is digging into ${sn}`,
        body: `A reporter has been asking around about ${n}'s private life, his friends, his nights out, his money. ` +
          'He wants a comment before he runs something. How do you want to handle it?',
      };
    case 'bustUp': {
      const o = store.fullName(e.other);
      return {
        category: 'staff', from: 'Assistant Coach', subject: `${sn} and ${store.shortName(e.other)} come to blows in training`,
        body: `It had been brewing for weeks: ${n} and ${o} have never got on, and this morning a tackle in a drill turned into ` +
          'pushing and shoving. The others pulled them apart. The whole squad saw it.',
      };
    }
  }
}

/** The manager's answer to an event. Returns what came of it. */
export function answerClubEvent(world: World, id: number, choice: string): string {
  const e = clubEventOf(world, id);
  if (e === undefined || !eventOpen(world, e)) return 'That has been dealt with.';
  if (!EVENT_CHOICES[e.kind].some((c) => c.id === choice)) return 'That is not one of the answers.';
  return settle(world, e, choice, false);
}

function settle(world: World, e: ClubEvent, choice: string, lapsed: boolean): string {
  e.choice = choice;
  if (lapsed) e.lapsed = true;
  const out = consequences(world, e, choice);
  e.outcome = lapsed ? `You never answered, so: ${out.charAt(0).toLowerCase()}${out.slice(1)}` : out;
  return e.outcome;
}

/** What an answer does. */
function consequences(world: World, e: ClubEvent, choice: string): string {
  const store = world.players;
  const club: Club | undefined = e.scope === 'club' ? world.clubs[e.clubId] : undefined;
  const squad = sidePlayers(world, e);
  const p = e.p;
  const mood = (q: number, d: number): void => { if (q >= 0) store.morale[q] = clamp(store.morale[q] + d); };
  const all = (d: number, except = -1): void => { for (const q of squad) if (q !== except) mood(q, d); };
  const tire = (d: number): void => { for (const q of squad) store.condition[q] = Math.max(40, store.condition[q] - d); };
  const board = (d: number): void => { if (club !== undefined) club.boardConfidence = clamp(club.boardConfidence + d); };
  const fans = (by: number): void => { if (club !== undefined) club.fans = Math.max(100, Math.round(fansOf(club) * by)); };
  const money = (d: number): void => {
    if (club === undefined) return;
    club.finances.balance += d;
    if (d > 0) club.finances.seasonIncome += d; else club.finances.seasonExpenditure -= d;
  };
  const injure = (days: number): void => {
    if (p < 0 || days <= 0) return;
    store.injuryDaysLeft[p] = Math.max(store.injuryDaysLeft[p], days);
    store.injuryType[p] = InjuryType.MuscleStrain;
    store.setFlag(p, PlayerFlag.Injured, true);
  };
  const r = (salt: number): number => roll(world, e.id * 17 + salt);
  const sn = p >= 0 ? store.shortName(p) : '';
  const nation = club?.nation ?? (e.nation >= 0 ? e.nation : 0);
  // What the fans make of a story about the club: the manager is the coach in it.
  const fanBrief = (): FanBrief => ({
    story: 'press', coach: `${world.manager.firstName} ${world.manager.lastName}`,
    ...(club !== undefined ? { club: club.id } : { nation: e.nation }), ...(p >= 0 ? { player: p } : {}),
  });
  switch (e.kind) {
    case 'leave':
      if (choice === 'grant') { mood(p, 12); all(1, p); store.condition[p] = Math.max(40, store.condition[p] - 15); return `${sn} goes home, grateful. The squad noticed how you handled it.`; }
      if (choice === 'short') { mood(p, 4); store.condition[p] = Math.max(40, store.condition[p] - 6); return `${sn} goes for two days and is back, a little torn.`; }
      mood(p, -15); all(-2, p);
      return `${sn} stays, and he is hurt. Some of the squad think it was harsh.`;
    case 'sponsorFriendly':
      if (choice === 'accept') { money(e.amount); board(2); tire(8); fans(1.004); return `The exhibition is played: ${euros(e.amount)} in, and some tired legs.`; }
      if (choice === 'counter') {
        if (r(1) < 0.5) { const fee = Math.round(e.amount * 1.5); money(fee); board(3); tire(8); return `They agreed: ${euros(fee)} for the exhibition. The board is impressed.`; }
        board(-2);
        return 'They felt you were pushing your luck and took their offer elsewhere. The board is not pleased.';
      }
      board(-1); all(1);
      return 'You turned the sponsor down. The players are glad of the rest.';
    case 'trainingInjury': {
      if (choice === 'rest') { const d = 8 + Math.floor(r(1) * 5); injure(d); return `${sn} rests: out for ${d} days.`; }
      if (choice === 'specialist') {
        if (club !== undefined) money(-e.amount);
        const d = 4 + Math.floor(r(1) * 3); injure(d);
        return `The specialist has ${sn} back in ${d} days${club !== undefined ? `, for ${euros(e.amount)}` : ''}.`;
      }
      mood(p, 3);
      if (r(2) < 0.4) { const d = 24 + Math.floor(r(3) * 10); injure(d); mood(p, -8); return `${sn} played through it, and it went: he is out for ${d} days now.`; }
      return `${sn} is strapped up and gets through it. A gamble that came off.`;
    }
    case 'youthTrial': {
      if (choice === 'decline') { fans(0.999); return 'You thanked him for his letter. That was the end of it.'; }
      const good = r(1) < (choice === 'trial' ? 0.35 : 0.22);
      if (choice === 'trial') fans(1.002);
      if (!good || club === undefined) return choice === 'trial' ? 'He trained with the academy for a day. Keen, but not good enough.' : 'The scouts watched him. Not one for us.';
      const rng = new Rng(`trial:${e.id}:${world.season}`);
      const kid = generatePlayer(store, rng, {
        nation: club.nation, age: rng.int(16, 17), potential: rollPotential(rng, nationStrength(club.nation), 1.05), currentYear: world.year, isRegen: true,
      });
      store.clubId[kid] = club.id;
      store.setFlag(kid, PlayerFlag.Youth, true);
      store.contractUntil[kid] = seasonEndDay(world.season + 3);
      store.wage[kid] = Math.round(6_000 + (club.reputation / 10000) * 20_000);
      club.youthPlayers.push(kid);
      notePlayerEvent(world, kid, { kind: 'academy', clubId: club.id });
      e.other = kid;
      return `${store.fullName(kid)} impressed: he has joined the academy.`;
    }
    case 'party':
      if (choice === 'fine') { mood(p, -8); board(1); return `${sn} is fined a week's wages. He accepts it.`; }
      if (choice === 'example') {
        mood(p, -14); board(3); all(1, p);
        postNews(world, { kind: 'press', headline: `${store.fullName(p)} disciplined after late-night party`, body: 'His manager made no secret of it: rules are rules.', nation, clubId: club?.id, fans: fanBrief(), playerIdx: p });
        return `The story is out, on your terms. ${sn} is stung; the board likes the firmness.`;
      }
      mood(p, 3);
      if (r(1) < 0.35) {
        board(-3); fans(0.997);
        postNews(world, { kind: 'press', headline: `${store.fullName(p)} out partying before the match`, body: 'Photos show him in town well past midnight. His manager let it go.', nation, clubId: club?.id, fans: fanBrief(), playerIdx: p });
        return `It got out anyway. The papers call you soft, and the board agrees.`;
      }
      return `${sn} was grateful for the quiet word, and nothing came of it.`;
    case 'charity':
      if (choice === 'squad') { fans(1.01); board(1); all(1); tire(3); return 'The squad spent the afternoon at the hospital. The town will not forget it.'; }
      if (choice === 'captain') { fans(1.004); return 'You and the captain went along. It was appreciated.'; }
      fans(0.995); board(-1);
      postNews(world, { kind: 'press', headline: `${club?.name ?? nationName(e.nation)} turn down children's charity`, body: 'The training plan came first, apparently.', nation, clubId: club?.id, fans: fanBrief() });
      return 'The charity was disappointed, and the local paper said so.';
    case 'fanRequest':
      if (choice === 'open') { fans(1.008); all(1); tire(3); return 'Hundreds came to watch. The players enjoyed it more than they expected.'; }
      if (choice === 'signed') { fans(1.002); return 'The signed shirts went down well.'; }
      fans(0.996);
      return 'The supporters are disappointed.';
    case 'journalist':
      if (choice === 'exclusive') { mood(p, -3); fans(1.002); return `You gave him something else to write about. ${sn} would rather you hadn't talked about him at all.`; }
      if (choice === 'shield') { mood(p, 8); board(-2); return `You stood by ${sn} in public. He won't forget it; the board would rather you had kept out of it.`; }
      if (r(1) < 0.5) {
        mood(p, -6); board(-1);
        postNews(world, { kind: 'press', headline: `The other side of ${store.fullName(p)}`, body: 'Late nights, bad company: a portrait of a player off the court.', nation, clubId: club?.id, fans: fanBrief(), playerIdx: p });
        return `The story ran. ${sn} is upset, and the board has read it too.`;
      }
      return 'The story never ran. Nothing more was heard of it.';
    case 'bustUp': {
      const o = e.other;
      const on = o >= 0 ? store.shortName(o) : '';
      if (choice === 'mediate') {
        const pro = (store.getAttr(p, 'temperament') + store.getAttr(o, 'temperament')) / 2;
        if (r(1) < 0.35 + pro / 40) { markBond(world, p, o, 25); mood(p, 2); mood(o, 2); return `${sn} and ${on} talked it out. They will never be friends, but it is over.`; }
        markBond(world, p, o, -8);
        return `You sat ${sn} and ${on} down, and it nearly started again. Nothing is settled.`;
      }
      if (choice === 'fine') { mood(p, -6); mood(o, -6); board(1); markBond(world, p, o, 5); return `${sn} and ${on} are fined. It has stopped, for now.`; }
      markBond(world, p, o, -15); all(-1);
      if (club !== undefined) {
        const was = world.roomShock?.[club.id];
        const left = was !== undefined ? was.amount * Math.max(0, 1 - (world.day - was.day) / 90) : 0;
        (world.roomShock ??= {})[club.id] = { day: world.day, amount: Math.max(4, left) };
      }
      return `You left ${sn} and ${on} to it. It is festering, and the room feels it.`;
    }
  }
}
