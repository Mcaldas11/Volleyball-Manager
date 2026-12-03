import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newSeasonContext, startSeason } from '../season/seasonEngine.ts';
import { appointManager } from './career.ts';
import {
  answerClubEvent, clubEventOf, clubEventsDay, clubEventsState, EVENT_CHOICES, KIND_GAP_DAYS, MAX_PER_MONTH, MIN_GAP_DAYS, raiseEvent,
} from './clubEvents.ts';
import { noteDeparture } from './dressingRoom.ts';
import { messageNeedsAction } from './inbox.ts';
import { mentorOf, setMentor } from './mentoring.ts';
import {
  bondBetween, bondHistory, bondsOf, clubBonds, CLOSE, leadersAfterBadRun, markBond, naturalMentor, relationshipsWeek, socialView,
} from './relationships.ts';
import { generateWorld } from './worldGen.ts';
import { stubManager, type World } from './world.ts';

function managed(seed: number): { world: World; club: World['clubs'][number] } {
  const world = generateWorld({ seed, startYear: 2026, scale: 'small', manager: stubManager() });
  startSeason(world, newSeasonContext());
  const club = world.clubs.filter((c) => c.tier === 1 && c.players.length >= 12).sort((a, b) => b.reputation - a.reputation)[1];
  appointManager(world, club.id);
  return { world, club };
}

/** Make a player calm and sociable, or a short fuse. */
function temper(world: World, p: number, kind: 'calm' | 'hot'): void {
  const s = world.players;
  s.setAttr(p, 'temperament', kind === 'calm' ? 16 : 4);
  s.setAttr(p, 'aggression', kind === 'calm' ? 6 : 18);
  s.setAttr(p, 'adaptability', kind === 'calm' ? 16 : 6);
  s.setAttr(p, 'professionalism', 12);
  s.setAttr(p, 'ambition', 10);
}

test('bonds: a shared country, a generation and calm natures make friends; two short fuses from far apart do not', () => {
  const { world, club } = managed(301);
  const store = world.players;
  const [a, b] = club.players;
  store.nation[a] = store.nation[b] = club.nation;
  store.birthYear[a] = store.birthYear[b] = world.year - 25;
  temper(world, a, 'calm');
  temper(world, b, 'calm');
  const friendly = bondBetween(world, a, b, club.id);
  assert.ok(friendly.why.some((w) => w.startsWith('both from')));
  assert.ok(friendly.why.includes('both easy-going'));
  // The same pair, now from countries with nothing in common, a generation apart, both hot-headed.
  store.nation[a] = 0; // Poland
  store.nation[b] = 46; // Japan
  store.birthYear[b] = world.year - 37;
  temper(world, a, 'hot');
  temper(world, b, 'hot');
  const sour = bondBetween(world, a, b, club.id);
  assert.ok(sour.why.includes('two short fuses'));
  assert.ok(friendly.score - sour.score >= 35, `${friendly.score} vs ${sour.score}`);
  // The same answer every time, and the same from either side.
  assert.equal(bondBetween(world, b, a, club.id).score, sour.score);
  // A falling-out lowers it, and fades with the months.
  const before = bondBetween(world, a, b, club.id).score;
  markBond(world, a, b, -20);
  assert.ok(bondBetween(world, a, b, club.id).score <= before - 15);
  world.day += 300;
  assert.equal(bondHistory(world, a, b), 0);
});

test('the social view: friends gather into circles, rivalries are listed worst first, every player is in a circle or alone', () => {
  const { world, club } = managed(302);
  const view = socialView(world, club);
  const inCircles = new Set(view.circles.flatMap((c) => c.members));
  for (const p of club.players) assert.ok(inCircles.has(p) !== view.loners.includes(p), 'in a circle, or a loner');
  for (let i = 1; i < view.rivalries.length; i++) assert.ok(view.rivalries[i - 1].score <= view.rivalries[i].score);
  const bonds = bondsOf(world, club.players[0], club);
  assert.equal(bonds.length, club.players.length - 1);
  assert.ok(bonds[0].score >= bonds[bonds.length - 1].score);
});

test('a close friend sold: his friend\'s morale drops, and the manager hears of it', () => {
  const { world, club } = managed(303);
  const store = world.players;
  const [a, b] = club.players;
  store.nation[a] = store.nation[b] = club.nation;
  store.birthYear[a] = store.birthYear[b] = world.year - 26;
  temper(world, a, 'calm');
  temper(world, b, 'calm');
  markBond(world, a, b, 40);
  assert.ok(bondBetween(world, a, b, club.id).score >= CLOSE);
  store.morale[b] = 70;
  noteDeparture(world, club, a);
  assert.ok(store.morale[b] <= 64, 'his close friend feels it');
  assert.ok(world.messages.some((m) => m.subject.includes('sorry to see')));
});

test('a close friend left out week after week weighs on him', () => {
  const { world, club } = managed(304);
  const store = world.players;
  const [a, b] = club.players;
  store.nation[a] = store.nation[b] = club.nation;
  temper(world, a, 'calm');
  temper(world, b, 'calm');
  markBond(world, a, b, 45);
  store.playingTime[a] = 90;
  store.playingTime[b] = 5;
  store.injuryDaysLeft[b] = 0;
  world.day += 200; // Long settled in.
  markBond(world, a, b, 45);
  store.morale[a] = 70;
  relationshipsWeek(world);
  assert.ok(store.morale[a] < 70, 'his friend on the bench gets to him');
  assert.ok(world.messages.some((m) => m.subject.includes('feels for')));
});

test('after a bad run the captain speaks: a calm one settles the room, a hothead fires it up or splits it', () => {
  const { world, club } = managed(305);
  const store = world.players;
  const captain = club.players[0];
  club.captain = captain;
  temper(world, captain, 'calm');
  store.setAttr(captain, 'professionalism', 16);
  const others = club.players.filter((p) => p !== captain);
  for (const p of others) store.morale[p] = 50;
  assert.equal(leadersAfterBadRun(world, club, clubBonds(world, club)), 'calm');
  assert.ok(others.every((p) => store.morale[p] >= 53));
  temper(world, captain, 'hot');
  assert.ok(['fired', 'stirred'].includes(leadersAfterBadRun(world, club, clubBonds(world, club))));
});

test('a young player finds a natural mentor: a veteran who leads, once and only once', () => {
  const { world, club } = managed(306);
  const store = world.players;
  const [kid, vet] = club.players;
  for (const p of club.players) store.birthYear[p] = world.year - 25;
  store.birthYear[kid] = world.year - 19;
  store.birthYear[vet] = world.year - 32;
  store.nation[kid] = store.nation[vet] = club.nation;
  store.position[vet] = store.position[kid];
  temper(world, kid, 'calm');
  temper(world, vet, 'calm');
  store.setAttr(vet, 'leadership', 18);
  store.setAttr(vet, 'professionalism', 17);
  let found: number | null = null;
  for (let i = 0; i < 60 && found === null; i++) {
    world.day += 7;
    found = naturalMentor(world, club, clubBonds(world, club));
  }
  assert.equal(found, vet);
  assert.equal(mentorOf(world, kid), vet);
  assert.ok(world.messages.some((m) => m.subject.includes('under his wing')));
  // The manager ends it: it is not made again of its own accord.
  setMentor(world, kid, null);
  for (let i = 0; i < 30; i++) { world.day += 7; assert.equal(naturalMentor(world, club, clubBonds(world, club)), null); }
});

test('no job, no events: a manager out of work has nothing put to him', () => {
  const { world } = managed(309);
  world.userClubId = -1;
  for (let i = 0; i < 120; i++) { clubEventsDay(world); world.day++; }
  assert.equal(clubEventsState(world).list.length, 0);
});

test('club-life events: a few a month at most, spaced out, never on a match day or its eve, no kind twice in quick succession', () => {
  const { world, club } = managed(307);
  const matchDays = new Set<number>();
  for (const f of world.fixtures) if (f.home === club.id || f.away === club.id) matchDays.add(f.day);
  const start = world.day;
  for (let i = 0; i < 240; i++) {
    clubEventsDay(world);
    world.day++;
  }
  const list = clubEventsState(world).list;
  assert.ok(list.length >= 4, `some happened: ${list.length}`);
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    assert.ok(!matchDays.has(e.day) && !matchDays.has(e.day + 1), 'not on a match day or its eve');
    if (i > 0) assert.ok(e.day - list[i - 1].day >= MIN_GAP_DAYS);
    assert.ok(list.filter((x) => x.day > e.day - 30 && x.day <= e.day).length <= MAX_PER_MONTH);
    const same = list.slice(0, i).filter((x) => x.kind === e.kind);
    if (same.length > 0) assert.ok(e.day - same[same.length - 1].day >= KIND_GAP_DAYS, `${e.kind} again too soon`);
    assert.ok(e.choice !== undefined, 'all answered or lapsed by the end');
  }
  assert.ok(world.day - start === 240);
});

test('an event\'s answers have their consequences; one left unanswered lapses to its default', () => {
  const { world, club } = managed(308);
  const store = world.players;
  const [a, b] = club.players;
  store.morale[a] = 60;
  const refused = raiseEvent(world, 'leave', 'club', a);
  const msg = world.messages.find((m) => m.clubEventId === refused.id)!;
  assert.ok(messageNeedsAction(world, msg));
  answerClubEvent(world, refused.id, 'refuse');
  assert.ok(store.morale[a] < 60);
  assert.ok(!messageNeedsAction(world, msg));
  assert.match(answerClubEvent(world, refused.id, 'grant'), /dealt with/);

  store.morale[b] = 60;
  const granted = raiseEvent(world, 'leave', 'club', b);
  answerClubEvent(world, granted.id, 'grant');
  assert.ok(store.morale[b] > 60);

  const balance = club.finances.balance;
  const sponsor = raiseEvent(world, 'sponsorFriendly', 'club');
  answerClubEvent(world, sponsor.id, 'accept');
  assert.equal(club.finances.balance, balance + sponsor.amount);

  const injury = raiseEvent(world, 'trainingInjury', 'club', a);
  answerClubEvent(world, injury.id, 'rest');
  assert.ok(store.injuryDaysLeft[a] >= 8);

  const fight = raiseEvent(world, 'bustUp', 'club', a, b);
  world.day += 6;
  clubEventsDay(world);
  const lapsed = clubEventOf(world, fight.id)!;
  assert.equal(lapsed.choice, EVENT_CHOICES.bustUp[EVENT_CHOICES.bustUp.length - 1].id);
  assert.ok(lapsed.lapsed === true);
  assert.ok(bondHistory(world, a, b) < 0, 'left to fester');
});
