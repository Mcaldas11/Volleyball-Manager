/**
 * Long-term progression: development, ageing, injuries, retirement, regens.
 *
 * This is what makes a fifty-season career different from fifty separate
 * seasons. Players improve toward a potential that is itself uncertain and can
 * be revised; they peak, decline, and retire; and the world replaces them with
 * a new generation drawn from the same national distributions, so that forty
 * years in, none of the original players remain but the world still looks like
 * a volleyball world.
 *
 * Development is deliberately *not* a straight climb toward potential. Playing
 * time, coaching, facilities and personality all gate it, which is why a
 * wonderkid rotting on a bench is a genuine waste and why a good youth setup
 * is worth paying for.
 */

import { loadInjuryFactor } from './congestion.ts';
import { newsInjury } from './news.ts';
import { medicalQuality } from './staffMarket.ts';
import { ageAtSeasonEnd, farewell, plansThisSeason, retirementHazard, willRetire } from './retirement.ts';
import { Rng } from '../core/rng.ts';
import {
  AGGRAVATE_PER_RALLY, aggravate, drawInjury, injuryOutcome, injuryRiskPerRally, MATCH_INJURIES, type MatchInjury,
} from '../match/injury.ts';
import type { PlayerMatchStats } from '../match/stats.ts';
import {
  AGE_DECAY_WEIGHT, ATTRIBUTES, LATE_GROWTH_WEIGHT, PERSONALITY_ATTR_SET, type AttributeName,
} from '../model/attributes.ts';
import { AGEING_RESISTANCE, abilityFractionAtAge, refreshAbility, weightsFor } from '../model/ability.ts';
import { ATTR_INDEX } from '../model/attributes.ts';
import { InjuryType, PlayerFlag, type PlayerStore } from '../model/players.ts';
import { Position } from '../model/positions.ts';
import { coachingRating, StaffRole, staffRating } from '../model/staff.ts';
import type { SeasonStats } from '../season/seasonEngine.ts';
import { nationStrength } from './nations.ts';
import { estimateValue, generatePlayer, rollPotential } from './playerGen.ts';
import { injuryNotice } from './inbox.ts';
import { notePlayerEvent, SERIOUS_INJURY_DAYS } from './playerTimeline.ts';
import { loanOf } from './loans.ts';
import { seasonEndDay, type World } from './world.ts';
import { clubWeek, weekEffect, weekInjury, youthWeek, type ClubWeek } from './training.ts';

/** Injuries a player can pick up, with duration in days and severity. */
interface InjuryDef {
  type: InjuryType;
  minDays: number;
  maxDays: number;
  /** Permanent ability cost on recovery, as a fraction of current ability. */
  permanentCost: number;
  weight: number;
}

/**
 * Volleyball's injury profile is distinctive: shoulders and knees from the
 * jumping and hitting load, fingers from blocking, ankles from landing under
 * the net. ACL and Achilles ruptures are rare but career-altering, which is
 * why their permanent cost is so much higher than everything else.
 */
const INJURIES: readonly InjuryDef[] = [
  { type: InjuryType.Fatigue, minDays: 3, maxDays: 10, permanentCost: 0, weight: 30 },
  { type: InjuryType.AnkleSprain, minDays: 7, maxDays: 35, permanentCost: 0.002, weight: 24 },
  { type: InjuryType.FingerFracture, minDays: 14, maxDays: 45, permanentCost: 0.003, weight: 14 },
  { type: InjuryType.Shoulder, minDays: 21, maxDays: 120, permanentCost: 0.018, weight: 16 },
  { type: InjuryType.Back, minDays: 14, maxDays: 90, permanentCost: 0.015, weight: 10 },
  { type: InjuryType.KneeCartilage, minDays: 40, maxDays: 160, permanentCost: 0.030, weight: 5 },
  { type: InjuryType.AchillesTear, minDays: 180, maxDays: 300, permanentCost: 0.075, weight: 0.6 },
  { type: InjuryType.ACLTear, minDays: 200, maxDays: 330, permanentCost: 0.085, weight: 0.9 },
];

/**
 * Roll for injuries across the world. Called once per week of the season
 * rather than per match, so the cost does not scale with fixture volume.
 */
export function rollInjuries(world: World): void {
  const store = world.players;
  const rng = world.rng;
  const medical = new Float64Array(world.clubs.length);
  // The facilities and the doctor and physios who work in them.
  for (const c of world.clubs) medical[c.id] = 1.25 - medicalQuality(world, c) * 0.5;

  const weights = INJURIES.map((i) => i.weight);
  const weeks = new Map<number, ClubWeek>();

  for (let i = 0; i < store.count; i++) {
    if (!store.isActive(i) || store.injuryDaysLeft[i] > 0) continue;
    const club = store.clubId[i];
    if (club < 0) continue;

    const age = store.ageOn(i, world.year, 181);
    const proneness = store.getAttr(i, 'injuryProneness') / 20;
    const durability = store.getAttr(i, 'durability') / 20;
    const fatigue = 1 - store.condition[i] / 100;

    // Every player carries the load of the week his club planned for him — the academy's, for an academy player.
    const youth = store.hasFlag(i, PlayerFlag.Youth);
    const key = youth ? -1 - club : club;
    let week = weeks.get(key);
    if (week === undefined) {
      week = (youth ? youthWeek(world, world.clubs[club]) : null) ?? clubWeek(world, world.clubs[club]);
      weeks.set(key, week);
    }
    const planned = weekInjury(world, world.clubs[club], i, week);
    // Base weekly risk, modulated by the things that actually drive it — less
    // what matches now do to players themselves (see applyMatchInjuries).
    const risk = planned *
      0.0069 *
      (0.55 + proneness * 1.1) *
      (1.35 - durability * 0.7) *
      (1 + fatigue * 1.3) *
      (age > 30 ? 1 + (age - 30) * 0.07 : 1) *
      // A crowded run of matches in the legs (see congestion.ts).
      loadInjuryFactor(world, i) *
      medical[club];

    if (!rng.chance(risk)) continue;

    const def = INJURIES[rng.weightedIndex(weights)];
    const days = rng.int(def.minDays, def.maxDays);
    store.injuryDaysLeft[i] = days;
    store.injuryType[i] = def.type;
    store.setFlag(i, PlayerFlag.Injured, true);
    store.morale[i] = Math.max(10, store.morale[i] - rng.int(5, 20));
    newsInjury(world, i, def.type, days);
    if (days >= SERIOUS_INJURY_DAYS) notePlayerEvent(world, i, { kind: 'injury', clubId: club, injury: def.type, days });
    if (club === world.userClubId) {
      injuryNotice(world, i, def.type, days);
    } else if (world.loans.length > 0 && world.userClubId >= 0 && loanOf(world, i)?.parentClubId === world.userClubId) {
      // One of the user's out on loan.
      injuryNotice(world, i, def.type, days, world.clubs[club]);
    }

    // Serious injuries take something permanent out of a career.
    if (def.permanentCost > 0) {
      applyPermanentInjuryCost(store, i, def.permanentCost, rng);
    }
  }
}

/** A match's own dice for what it did to its players — the world's are left as they were. */
export function matchInjuryRng(world: World, fixtureId: number, day: number): Rng {
  return new Rng((world.seed ^ Math.imul(fixtureId + 0x9e37, 0x2c1b3c6d) ^ Math.imul(day + 1, 0x297a2d39)) >>> 0);
}

/**
 * What a match did to its players, now it is over: each knock and injury
 * comes to so many days out — none for a knock he came off with straight
 * away, a few for one he played on with, the full injury for one that got
 * worse — and the manager hears of his own.
 */
export function applyMatchInjuries(world: World, injuries: readonly MatchInjury[], rng: Rng): void {
  const store = world.players;
  for (const inj of injuries) {
    const out = injuryOutcome(inj, rng);
    if (out.days <= 0 || store.injuryDaysLeft[inj.p] >= out.days) continue;
    store.injuryDaysLeft[inj.p] = out.days;
    store.injuryType[inj.p] = out.type;
    store.setFlag(inj.p, PlayerFlag.Injured, true);
    store.morale[inj.p] = Math.max(10, store.morale[inj.p] - (inj.severity === 'serious' ? rng.int(5, 15) : rng.int(0, 4)));
    newsInjury(world, inj.p, out.type, out.days);
    const club = store.clubId[inj.p];
    if (out.days >= SERIOUS_INJURY_DAYS && club >= 0) notePlayerEvent(world, inj.p, { kind: 'injury', clubId: club, injury: out.type, days: out.days });
    if (club >= 0 && club === world.userClubId) {
      injuryNotice(world, inj.p, out.type, out.days);
    } else if (club >= 0 && world.loans.length > 0 && world.userClubId >= 0 && loanOf(world, inj.p)?.parentClubId === world.userClubId) {
      injuryNotice(world, inj.p, out.type, out.days, world.clubs[club]);
    }
    if (out.cost > 0) applyPermanentInjuryCost(store, inj.p, out.cost, rng);
  }
}

/**
 * The same risks for a match nobody watched, played by the quick engine:
 * each player, for the rallies he was on court, may have been hurt; a knock
 * his coach took him off for, or let him play on with — and that may have
 * got worse.
 */
export function quickMatchInjuries(
  world: World,
  sides: ReadonlyArray<ReadonlyMap<number, PlayerMatchStats>>,
  rng: Rng,
): MatchInjury[] {
  const store = world.players;
  const out: MatchInjury[] = [];
  sides.forEach((stats, team) => {
    for (const [p, s] of stats) {
      const rallies = s.ralliesPlayed;
      if (rallies <= 0) continue;
      const tired = 1 - store.condition[p] / 100;
      if (!rng.chance(1 - Math.pow(1 - injuryRiskPerRally(store, p, tired * 0.5), rallies))) continue;
      const kind = drawInjury(rng);
      const k = MATCH_INJURIES[kind];
      const inj: MatchInjury = { p, team: team as 0 | 1, set: 0, rally: 0, kind, type: k.type, severity: k.severity };
      if (k.severity === 'serious') inj.off = true;
      else if (rng.chance(0.6)) inj.off = true;
      else if (rng.chance(1 - Math.pow(1 - AGGRAVATE_PER_RALLY, rallies * rng.float()))) aggravate(inj);
      out.push(inj);
    }
  });
  return out;
}

/**
 * A long injury does not merely cost time — it costs ceiling. Potential is
 * reduced, and explosive physical attributes take the damage first, which is
 * why a knee injury ends more careers than a shoulder does.
 */
function applyPermanentInjuryCost(
  store: PlayerStore,
  i: number,
  cost: number,
  rng: Rng,
): void {
  store.potentialAbility[i] = Math.round(store.potentialAbility[i] * (1 - cost));
  const physical: AttributeName[] = ['verticalJump', 'acceleration', 'agility', 'durability', 'stamina'];
  for (const attr of physical) {
    if (rng.chance(0.55)) {
      store.setAttr(i, attr, store.getAttr(i, attr) - rng.int(1, Math.max(1, Math.round(cost * 40))));
    }
  }
  refreshAbility(store, i);
}

/**
 * Weekly training. Small, frequent nudges toward the player's ceiling.
 */
export function weeklyTraining(world: World): void {
  const store = world.players;
  const rng = world.rng;
  const coaching = coachingQualityByClub(world);
  // Each club's week, worked out once for its whole squad.
  const weeks = new Map<number, ClubWeek>();

  for (let i = 0; i < store.count; i++) {
    if (!store.isActive(i)) continue;
    const club = store.clubId[i];
    if (club < 0) continue;
    // Injured players cannot train, and lose sharpness.
    if (store.injuryDaysLeft[i] > 0) {
      store.condition[i] = Math.max(30, store.condition[i] - 1);
      continue;
    }

    const age = store.ageOn(i, world.year, 181);
    const ca = store.currentAbility[i];
    const pa = store.potentialAbility[i];
    const ceiling = pa * abilityFractionAtAge(age);

    // Personality decides how much of the available improvement is captured.
    const professionalism = store.getAttr(i, 'professionalism') / 20;
    const workEthic = store.getAttr(i, 'workEthic') / 20;
    const coachability = store.getAttr(i, 'coachability') / 20;
    const determination = store.getAttr(i, 'determination') / 20;
    const drive = 0.25 + (professionalism + workEthic + coachability + determination) / 4 * 0.95;

    const facilities = world.clubs[club].trainingFacilities / 20;
    const quality = 0.45 + coaching[club] * 0.6 + facilities * 0.35;
    // Every club trains to its plan: the week's sessions and the player's own programme.
    const c = world.clubs[club];
    // An academy player trains to the academy's week when the manager has set one.
    const youth = store.hasFlag(i, PlayerFlag.Youth);
    const key = youth ? -1 - club : club;
    let week = weeks.get(key);
    if (week === undefined) {
      week = (youth ? youthWeek(world, c) : null) ?? clubWeek(world, c);
      weeks.set(key, week);
    }
    const plan = weekEffect(world, c, i, week);

    // Games are where training sticks. A young player who plays comes on far
    // quicker than one watching from the bench — the reason to send him out
    // on loan; an established one needs them less.
    const minutes = store.playingTime[i] / 100;
    const games = age <= 24 ? 0.6 + minutes * 0.8 : 0.85 + minutes * 0.3;

    const gap = ceiling - ca;
    // Weekly movement is tiny; a season of it is what shows.
    const rate = gap > 0 ? 0.012 : 0.006;
    const planned = gap > 0 ? plan.dev : 1;
    const delta = gap * rate * drive * quality * planned * (gap > 0 ? games : 1) + rng.gaussian(0, 0.7);

    // A player already at his ceiling who works for it, plays and is well coached now and then
    // breaks through it: his potential moves up, and the weeks after carry him past where it was.
    if (gap <= 0 && age >= 19 && age <= 30 && minutes > 0.3) {
      const chance = BREAKTHROUGH_WEEKLY * drive * quality * minutes;
      if (weekRoll(store.id[i], world.day) < chance) {
        store.potentialAbility[i] = Math.min(1990, pa + 15 + Math.round(weekRoll(store.id[i], world.day + 7919) * 35));
      }
    }

    // A slump, at any age: a run of poor matches, or months without playing, can cost a player some of
    // what he has, a 23-year-old as much as a veteran. Who he is (professional, driven) fights it off;
    // back in form, training brings it back. (A week's change is a whole attribute point, about seven of
    // ability, so the slump is a chance of losing one: a season at 5.0 costs a professional about 35.)
    const form = world.ratingForm.get(i);
    let slump = 0;
    if (form !== undefined && form.length >= 3) {
      const avg = form.reduce((sum, r) => sum + r, 0) / form.length;
      if (avg < 5.8) slump += (5.8 - avg) * 0.22;
    }
    if (age >= 21 && !youth && minutes < 0.12) slump += 0.06;
    if (slump > 0 && rng.chance(Math.min(0.35, slump * (1.25 - drive * 0.75)))) {
      applyAbilityDelta(store, i, -6, age, rng);
    }

    if (Math.abs(delta) < 0.05) continue;
    applyAbilityDelta(store, i, delta, age, rng, plan.bias);
  }
}

/** A week's chance of breaking through one's potential, for a driven regular under good coaching. */
const BREAKTHROUGH_WEEKLY = 0.006;

/** A number in [0, 1) for a player and a day, drawn without touching the world's dice. */
function weekRoll(id: number, day: number): number {
  let h = Math.imul(id ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(day + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/**
 * One step of development beyond the week's training — a mentor's doing — for
 * a player with room left to grow at his age. Returns whether he took it.
 */
export function extraDevelopment(world: World, i: number): boolean {
  const store = world.players;
  const age = store.ageOn(i, world.year, 181);
  if (store.potentialAbility[i] * abilityFractionAtAge(age) <= store.currentAbility[i]) return false;
  applyAbilityDelta(store, i, 8, age, world.rng);
  return true;
}

/**
 * A step of development pointed at some attributes — an academy programme's
 * doing — for a player still short of his potential (never past it): `pull`
 * multiplies the weight of the attributes named. Returns whether he took it.
 */
export function focusedDevelopment(world: World, i: number, attrs: readonly AttributeName[], pull = 6): boolean {
  const store = world.players;
  const age = store.ageOn(i, world.year, 181);
  if (store.currentAbility[i] >= store.potentialAbility[i]) return false;
  const bias = new Float64Array(ATTRIBUTES.length).fill(0.2);
  for (const a of attrs) bias[ATTR_INDEX[a]] = pull;
  applyAbilityDelta(store, i, 4, age, world.rng, bias);
  return true;
}

/** How well a club coaches, 0-1: its best coach — the user himself at his own club. */
export function clubCoaching(world: World, clubId: number): number {
  return coachingQualityByClub(world)[clubId] ?? 0.3;
}

function coachingQualityByClub(world: World): Float64Array {
  const out = new Float64Array(world.clubs.length);
  for (const club of world.clubs) {
    let best = 6;
    for (const sid of club.staff) {
      const s = world.staff[sid];
      if (s === undefined) continue;
      if (s.role === StaffRole.AssistantCoach || s.role === StaffRole.HeadCoach ||
          s.role === StaffRole.StrengthCoach || s.role === StaffRole.YouthCoach) {
        best = Math.max(best, staffRating(s));
      }
    }
    // The user is his club's head coach, and trains it as one.
    const own = world.career?.attributes;
    if (club.id === world.userClubId && own !== undefined) best = Math.max(best, coachingRating(own));
    out[club.id] = best / 20;
  }
  return out;
}

/**
 * Translate a change in ability into changes in actual attributes.
 *
 * Improvement goes preferentially into the attributes that matter for the
 * player's position and that have room left. Decline takes the explosive
 * physical qualities first and leaves technique and reading largely intact,
 * which is why veteran setters and liberos stay useful long after the
 * opposites they came through with have retired.
 */
/** Each attribute's late-career growth weight, decline weight and whether it is
 *  part of who the man is — by attribute index, for the hot loop below. */
const LATE_GROWTH_BY_IDX = Float64Array.from(ATTRIBUTES, (name) => LATE_GROWTH_WEIGHT[name] ?? 0);
const DECAY_BY_IDX = Float64Array.from(ATTRIBUTES, (name) => AGE_DECAY_WEIGHT[name] ?? 0.12);
const PERSONALITY_BY_IDX = Uint8Array.from(ATTRIBUTES, (name) => (PERSONALITY_ATTR_SET.has(name) ? 1 : 0));
/** Scratch space for the weighted pick, reused rather than allocated for every player every week. */
const PICK_FROM = new Int32Array(ATTRIBUTES.length);
const PICK_WEIGHT = new Float64Array(ATTRIBUTES.length);

function applyAbilityDelta(
  store: PlayerStore,
  i: number,
  deltaCA: number,
  age: number,
  rng: Rng,
  /** Training's pull towards some attributes — a multiplier on their weight, by attribute index. */
  bias?: ArrayLike<number>,
): void {
  const pos = store.position[i] as Position;
  const w = weightsFor(pos);
  const improving = deltaCA > 0;
  // Roughly how many attribute points correspond to this ability change (an old man's season can take more).
  const steps = Math.min(deltaCA < 0 ? 12 : 6, Math.max(1, Math.round(Math.abs(deltaCA) / 8)));
  const row = i * ATTRIBUTES.length;
  const attrs = store.attrs;

  for (let s = 0; s < steps; s++) {
    let n = 0;
    for (let a = 0; a < ATTRIBUTES.length; a++) {
      const value = attrs[row + a];
      if (improving) {
        if (value >= 20) continue;
        // Positional relevance, plus a late-career bias toward the technical
        // and mental attributes that keep improving past physical peak.
        let weight = w[a];
        if (age >= 28) weight += LATE_GROWTH_BY_IDX[a] * 1.4;
        // Training can bring on an attribute the position has no use for.
        const pull = bias?.[a] ?? 1;
        if (weight <= 0 && pull <= 1) continue;
        PICK_FROM[n] = a;
        PICK_WEIGHT[n++] = (Math.max(weight, 0.05) * pull) * (20 - value) / 19;
      } else {
        if (value <= 1) continue;
        const decay = DECAY_BY_IDX[a];
        if (decay <= 0) continue;
        PICK_FROM[n] = a;
        PICK_WEIGHT[n++] = decay * (value / 20);
      }
    }

    if (n === 0) break;
    // A weighted pick among them — the same draw `Rng.weightedIndex` makes.
    let sum = 0;
    for (let k = 0; k < n; k++) sum += PICK_WEIGHT[k];
    let chosen = 0;
    if (sum > 0) {
      let r = rng.float() * sum;
      chosen = n - 1;
      for (let k = 0; k < n; k++) {
        r -= PICK_WEIGHT[k];
        if (r <= 0) { chosen = k; break; }
      }
    }
    const pick = PICK_FROM[chosen];
    // Age and a bad week wear the body and the touch, not the man: who he is —
    // his professionalism, his loyalty, how long he means to go on — does not
    // fade. (The step that lands there is simply not taken, so the rest
    // declines as ever.)
    if (!improving && PERSONALITY_BY_IDX[pick] === 1) continue;
    const base = row + pick;
    attrs[base] = Math.max(1, Math.min(20, attrs[base] + (improving ? 1 : -1)));
  }

  refreshAbility(store, i);
}

/**
 * Annual ageing, applied at the season rollover.
 */
export function applyAgeing(world: World): void {
  const store = world.players;
  const rng = world.rng;

  for (let i = 0; i < store.count; i++) {
    if (!store.isActive(i)) continue;
    const age = store.ageOn(i, world.year, 181);
    // In volleyball the decline only sets in at 35.
    if (age < 35) continue;

    const pos = store.position[i] as Position;
    const resistance = AGEING_RESISTANCE[pos];
    const durability = store.getAttr(i, 'durability') / 20;
    const professionalism = store.getAttr(i, 'professionalism') / 20;

    // From 35, and faster each season: a veteran can still be among the best, but each season takes
    // more from him (about 25 points at 35, 60 at 36, 100 at 37, 150 at 38).
    const severity = Math.pow(Math.max(0, age - 34), 1.3) * 25 * resistance;
    const mitigation = 0.62 + durability * 0.28 + professionalism * 0.22;
    const loss = severity / mitigation * rng.range(0.7, 1.3);

    if (loss > 0.5) applyAbilityDelta(store, i, -loss, age, rng);
  }
}

/**
 * Retirement.
 *
 * Driven by age, how far a player has fallen from their peak, and the hidden
 * Retirement Preference attribute — see retirement.ts, where players make it
 * known in January. Players who are still good rarely retire; players whose
 * ability has collapsed do so quickly, whatever their age.
 */
export function processRetirements(world: World): number[] {
  const store = world.players;
  const rng = world.rng;
  const retiredNow: number[] = [];

  const plans = plansThisSeason(world);
  for (let i = 0; i < store.count; i++) {
    if (!store.isActive(i)) continue;
    const age = store.ageOn(i, world.year, 181);

    // Whoever said in January this season was his last goes now — unless he
    // was talked round — whether or not he still has a club.
    if (plans !== null && willRetire(world, i)) {
      farewell(world, i);
      retirePlayer(world, i);
      retiredNow.push(i);
      continue;
    }

    // Players who spent a full season without finding a club mostly leave the
    // sport, whatever their age. Without this the world silently accumulates
    // every academy player ever released, and the active population grows
    // without bound across a long career.
    if (store.clubId[i] < 0 && !store.hasFlag(i, PlayerFlag.Youth) && age >= 19) {
      // The better the player, the more likely someone eventually calls.
      const quality = store.currentAbility[i] / 2000;
      const persistence = store.getAttr(i, 'determination') / 20;
      const stays = Math.min(0.85, quality * 1.5 + persistence * 0.18);
      if (rng.chance(1 - stays)) {
        retirePlayer(world, i);
        retiredNow.push(i);
      }
      continue;
    }

    // Nobody else stops — except on a save from before the plans were made
    // public, which rolls the same dice there and then.
    if (plans !== null || ageAtSeasonEnd(world, i) < 29) continue;
    if (rng.chance(retirementHazard(world, i))) {
      farewell(world, i);
      retirePlayer(world, i);
      retiredNow.push(i);
    }
  }
  return retiredNow;
}

export function retirePlayer(world: World, i: number): void {
  const store = world.players;
  store.setFlag(i, PlayerFlag.Retired, true);
  store.retiredYear[i] = world.year;
  const club = store.clubId[i];
  if (club >= 0) {
    const c = world.clubs[club];
    c.players = c.players.filter((p) => p !== i);
    c.youthPlayers = c.youthPlayers.filter((p) => p !== i);
  }
  store.clubId[i] = -1;
  world.retired.push(i);
}

/**
 * Annual youth intake.
 *
 * Every club produces a handful of prospects each year, their quality set by
 * the club's youth recruitment reach, its facilities, and the strength of its
 * nation's volleyball culture. The tail is deliberately long and thin: a
 * genuine future international should be a rare and memorable event, not an
 * annual occurrence.
 */
export function generateYouthIntake(world: World, rng: Rng = world.rng, skip?: ReadonlySet<number>): number[] {
  const store = world.players;
  const created: number[] = [];

  for (const club of world.clubs) {
    // A club whose academy is already its real under-21s (a real-data world's first intake).
    if (skip?.has(club.id)) continue;
    const count = 1 + Math.round((club.youthRecruitment / 20) * 3 * rng.range(0.6, 1.4));

    for (let n = 0; n < count; n++) {
      // Recruitment reach and facilities raise the ceiling of what turns up.
      const reach = club.youthRecruitment / 20;
      const facilities = club.youthFacilities / 20;
      const eliteBias = 0.72 + reach * 0.34 + facilities * 0.18;

      // The rare "golden generation" prospect.
      const golden = rng.chance(0.006 * (0.4 + reach));
      const potential = rollPotential(
        rng,
        nationStrength(club.nation),
        golden ? eliteBias * 1.55 : eliteBias,
      );

      const idx = generatePlayer(store, rng, {
        nation: club.nation,
        age: rng.int(15, 18),
        potential,
        currentYear: world.year,
        isRegen: true,
      });
      store.clubId[idx] = club.id;
      store.setFlag(idx, PlayerFlag.Youth, true);
      notePlayerEvent(world, idx, { kind: 'academy', clubId: club.id });
      store.contractUntil[idx] = seasonEndDay(world.season + rng.int(2, 4));
      store.wage[idx] = Math.round(8_000 + (club.reputation / 10000) * 30_000);
      club.youthPlayers.push(idx);
      created.push(idx);
    }
  }
  return created;
}

/**
 * Potential is dynamic.
 *
 * A young player who has been developing faster than expected has their
 * ceiling revised upward; one who has stalled has it revised down. This is
 * what makes scouting a judgement rather than a lookup — the number a scout
 * is estimating is itself moving.
 */
export function revisePotential(world: World, seasonStats: SeasonStats): void {
  const store = world.players;
  const rng = world.rng;

  for (let i = 0; i < store.count; i++) {
    if (!store.isActive(i)) continue;
    const age = store.ageOn(i, world.year, 181);
    if (age > 28 || age < 16) continue;

    const line = seasonStats.get(i);
    const played = line?.matches ?? 0;
    const expected = store.potentialAbility[i] * abilityFractionAtAge(age);
    const actual = store.currentAbility[i];
    const surplus = (actual - expected) / Math.max(1, store.potentialAbility[i]);

    let delta = surplus * 240 * rng.range(0.5, 1.5);
    // Playing regularly at a high level is itself evidence of a higher ceiling.
    if (played >= 15) delta += rng.range(0, 28);
    else if (played <= 2) delta -= rng.range(0, 22);

    // From 26 a ceiling only moves up, for one still outgrowing it; it no longer comes down.
    if (age > 25 && delta < 0) continue;
    const next = Math.round(store.potentialAbility[i] + delta);
    store.potentialAbility[i] = Math.max(actual, Math.min(1990, next));
  }
}

/** Refresh every player's market value and wage demand. */
export function revalueSquads(world: World): void {
  const store = world.players;
  for (let i = 0; i < store.count; i++) {
    if (!store.isActive(i)) continue;
    const age = store.ageOn(i, world.year, 181);
    store.value[i] = estimateValue(store, i, age);
    store.reputation[i] = Math.round(
      Math.min(10000, (store.currentAbility[i] / 2000) ** 1.6 * 9000),
    );
  }
  void ATTR_INDEX;
}
