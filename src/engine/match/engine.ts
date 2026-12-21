/**
 * The rally engine.
 *
 * Every point in every match in the game world resolves through this file, one
 * contact at a time. Nothing here samples a scoreline directly: a set score of
 * 25-23 is what is left over after fifty-odd independent rallies, each of which
 * ran serve -> reception -> set -> attack -> block -> dig -> transition until
 * the ball hit the floor.
 *
 * That matters because it is what makes the management layer meaningful. A
 * middle blocker with a poor reach is not punished by a fudge factor applied to
 * their team's strength rating; they are punished because they are genuinely
 * late to the quick in rotations 2 and 5, and the box score at the end of the
 * night shows exactly that.
 *
 * Calibration targets, checked by `npm run vm validate`, are elite men's
 * indoor volleyball: side-out 62-68%, attack efficiency .250-.350, kill rate
 * 45-52%, reception positivity 60-70%, ace rate 5-8% of serves, serve errors
 * 10-16%, and roughly a fifth of matches going to five sets.
 */

import { Rng } from '../core/rng.ts';
import { selectionScore } from '../model/ability.ts';
import type { PlayerStore } from '../model/players.ts';
import { MAX_LIBEROS, Position } from '../model/positions.ts';
import { hasTrait, Trait } from '../model/traits.ts';
import {
  BACK_ROW_ZONES,
  effectivePlayerAt,
  receptionUnit,
  rotate,
  unrotate,
  rotationOf,
} from './court.ts';
import { coverage, coverEdge, defenceLayoutsOf, hitterAcross, type AttackSource } from './defence.ts';
import { ballMark, gapWords, landingFor, nearestLine, onLine, type BallMark, type CourtLine, type Landing } from './landing.ts';
import { pressureOf, rateRally, type Highlight } from './highlights.ts';
import { ReelTracker } from './reel.ts';
import {
  aggravate, drawInjury, injuryRiskPerRally, KNOCK_HAMPER, MATCH_INJURIES, AGGRAVATE_PER_RALLY, type MatchInjury,
} from './injury.ts';
import { matchRating, playedInMatch } from './playerRating.ts';
import { computeRatings, contest, type PlayerMatchRatings } from './ratings.ts';
import {
  overheadReception, receiveFit, receivePlansOf, serveKindOf, serveRating, serveStyleFor, type ServeStyle,
} from './serveReceive.ts';
import {
  intensityFatigue, matchFamiliarity, UNFAMILIAR_DEFENCE, UNFAMILIAR_SERVE, UNFAMILIAR_SET, type FamiliarityArea,
} from './tacticFamiliarity.ts';
import {
  AttackLane,
  lineupSlotPositions,
  BlockAssignment,
  BlockNumbers,
  blockGap,
  blockLean,
  blockPlansOf,
  type BlockTarget,
  DEFENSE_PROFILE,
  LANE_NAMES,
  OFFENSE_LANE_WEIGHTS,
  SERVE_PROFILE,
  ServeTarget,
  TEMPO_PROFILE,
  Formation,
  formationOf,
  COMBINATION_PROFILE,
  combinationsOf,
  isCombination,
  BackRowOption,
  MiddleOption,
  PinSet,
  passZone,
  type PlayCall,
  middleOptionFor,
  type ZonePlan,
  zonePlansOf,
  ZoneTarget,
  type TeamTactics,
  type RotationTactics,
  type RotationPlay,
  type PipeBall,
  ROTATION_PLAY_CALL,
  Combinations,
} from './tactics.ts';
import {
  newTeamStats,
  statsFor,
  type TeamMatchStats,
} from './stats.ts';

/** A hitter recycles only when the block is winning — when a stuff or an
 *  error is at least this much likelier than a kill — and then at most this
 *  often, a hitter with perfect touch, less the less he has. */
const RECYCLE_WHEN = 0.55;
const RECYCLE_RATE = 0.22;

/** How much more the setter looks for a zone plan's target. */
const ZONE_TARGET_PULL = 1.8;
/** A fast set to the pin beats the block a little and is a little harder to hit; a high one the other way round. */
const FAST_SET_BLOCK = 0.94;
/**
 * A combination the side has rehearsed in training: the decoy freezes the middle blocker and the
 * hitter swings at a block a beat late — better than the fast set it takes the place of. Not
 * rehearsed, it costs the timing instead (see the attack).
 */
const COMBO_EDGE = 0.1;
/** A combination the coach picked for a rotation is run this much more often than the side's others. */
const PICKED_PLAY_PULL = 1.5;
/**
 * The lane each picked combination is hit from: the outside at the setter's head (the between), just left
 * of the middle (the up and down), the opposite at the setter's head (the scissors), the outside from
 * zone 6 (the pipe).
 */
const PLAY_HITTER_LANE: Readonly<Record<Exclude<RotationPlay, 'auto'>, number>> = {
  between: AttackLane.OutsideHigh, upDown: AttackLane.SecondTempoOutside, scissors: AttackLane.OppositeRight, pipe: AttackLane.Pipe,
};
/** How much a setter–hitter pair's understanding (0-1, around a fair 0.5) puts the set on the hitter — see chemistry.ts. */
const CHEMISTRY_SET = 0.14;
const COMBO_BLOCK_EDGE = 0.07;
const FAST_SET_ERROR = 1.08;
const HIGH_BALL_BLOCK = 1.03;
const HIGH_BALL_ERROR = 0.95;

/** A left-hander's edge attacking from the right side. */
const LEFTY_EDGE = 1.03;
/** What a good other hand is worth to a hitter on a bad set — the ball off
 *  his line he can still swing at, or tip, with the other one. Centred on
 *  the usual weak other hand, so on average it changes nothing. */
const OFF_HAND_EDGE = 0.06;
/**
 * Out of system. A set this far off the net (0-1) can't be swung at: a hitter
 * with the head for it plays the ball over safe instead — a forearm pass or a
 * two-handed push deep — rather than hit it into the net or the block. How
 * often he does is up to his composure; the other side gets an easy ball.
 */
const FREE_BALL_SET = 0.46;
const FREE_BALL_RATE = 0.85;
/** How a free ball comes down on the other side: easy to pass. */
const FREE_BALL_PASS = 0.8;
/**
 * The setter's second ball: off a pass to the net, a front-row setter can
 * attack it himself — a tip or a push over into the hole behind the block —
 * instead of setting. At most this often, for one with the touch for it.
 */
const DUMP_RATE = 0.065;
/** The pass it takes: the setter has to be at the net, on top of the ball. */
const DUMP_PASS = 0.62;
/**
 * The libero's second ball inside the 3 m line, where the rules don't let him
 * set it overhead for an attack above the net: a forearm set is less
 * accurate, and too slow for a quick or a combination; a jump set, taking off
 * behind the line, a little harder than one with his feet on the floor.
 */
const BUMP_SET = 0.1;
const JUMP_SET = 0.04;
/** What a block set up on the shot the hitter favours is worth — and costs, set up on the one he doesn't. */
const FOCUS_BLOCK = 0.16;
/**
 * Against a pin or the pipe, each blocker more or less than the usual two
 * takes court away from the hitter — or gives it him — for the diggers behind.
 */
const CLOSE_COURT = 0.035;
/** Three up leaves the tip and the roll shot to fewer behind; one up keeps them back. */
const TRIPLE_DIG = 0.975;
/** A middle blocker committed to the quick: how much of its lateness is left, and what it is worth to the defence behind. */
const COMMIT_DELAY = 0.35;
const COMMIT_DIG = 1.09;
/** Off a dig, a side that sent one to block has hitters free to attack; one that sent three is still landing. */
const SINGLE_TRANSITION = 0.04;
const TRIPLE_TRANSITION = -0.03;
/** A block that read it wrong, or with its middle late: what is left of it. */
const MISREAD_BLOCK = 0.84;
const LATE_MIDDLE_BLOCK = 0.82;
const OFF_HAND_TYPICAL = 0.25;
/** Where each role blocks at the net once the side has switched: 0 its left, 1 the middle, 2 its right. */
const BLOCK_SPOT: Readonly<Record<Position, number>> = {
  [Position.OutsideHitter]: 0,
  [Position.MiddleBlocker]: 1,
  [Position.Libero]: 1,
  [Position.Opposite]: 2,
  [Position.Setter]: 2,
};

export enum MatchFormat {
  BestOf5 = 0,
  BestOf3 = 1,
  GoldenSet = 2,
}

export interface TeamSetup {
  clubId: number;
  name: string;
  /** Six starters in rotational order; index 0 starts in zone 1. */
  lineup: number[];
  /** Libero player index, or -1. With a second libero this is the reception
   *  libero: the one on court whenever the team is receiving serve. */
  libero: number;
  /**
   * Optional second libero, on court whenever the team is serving — the
   * defensive specialist. Teams that register two liberos swap them freely
   * between rallies, so one can be picked for passing and one for digging.
   * Omitted or -1: the one libero plays throughout.
   */
  defensiveLibero?: number;
  /** The reserves named for the match — with the six and the liberos, at most fourteen. */
  bench: number[];
  /** The liberos named for the match, at most two — see registeredLiberos. Absent: worked out from the rest. */
  liberos?: number[];
  tactics: TeamTactics;
  /**
   * How many rotations on from its sheet (the setter in zone 1, P1) the team starts each set, 0-5 —
   * see rotationSteps for the rotation a coach names.
   */
  startingRotation?: number;
  /**
   * How well the opposition has this side's tactic worked out, 0-1 — see
   * tacticRead.ts. A side that is read gets served where it hurts, blocked
   * where it attacks and dug where it hits. Absent: not at all.
   */
  read?: number;
  /** What the side worked on for this match in the days before it, each 0-1 — see training.ts. */
  prep?: { reception: number; transition: number; block: number; combinations?: number };
  /** Players the club has promised games — a loanee promised a starting
   *  place: an engine-run bench takes them off only when they are spent. */
  promised?: readonly number[];
  /** What the dressing room is worth on court, a multiplier — see dressingRoom.ts. Absent: 1. */
  roomEdge?: number;
  /** How well a setter and a hitter of the side understand each other, 0-1 — see chemistry.ts. Absent: a fair 0.5 for all. */
  chemistry?: (setter: number, hitter: number) => number;
}

export interface MatchSetup {
  home: TeamSetup;
  away: TeamSetup;
  format: MatchFormat;
  /** 0-1. Scales pressure: a dead rubber vs an Olympic final. */
  importance: number;
  neutralVenue: boolean;
  /** Set true to record a full point-by-point log. Costs memory; off for background sim. */
  collectLog: boolean;
  /** Keep the match's best point and best play, rally and all, to be shown
   *  again — see highlights.ts. */
  highlights?: boolean;
  /** Keep a highlight reel of the match: three or four rallies to watch again
   *  after it — see reel.ts. For the manager's own matches. */
  reel?: boolean;
  seed: number;
  /**
   * Sides whose bench the engine runs itself, [home, away]: changes during a
   * set and a new six at each set break, by the same judgement the AI coach
   * uses live. For matches nobody is watching — an instant result, or the
   * rest of a match skipped to the end. Off unless asked for.
   */
  autoCoach?: readonly [boolean, boolean];
  /** A friendly: played in full, but nothing of it goes on anyone's career record. */
  friendly?: boolean;
  /** Who serves first, when the coin was tossed before kickoff ([home 0, away 1]). Absent: the engine tosses it. */
  firstServe?: 0 | 1;
  /** The home crowd's lift on the night, a multiplier on the home edge: a full and happy arena more, an empty or angry one less (see arena.ts). Absent: 1. */
  crowdEdge?: number;
  /** A derby: more nerves for everyone, and composure counts for more. */
  derby?: boolean;
}

/**
 * Where an attack went, and how. Put away or dug: hard cross-court, down the
 * line, a short cut across the 3 m line by the sideline, a tip over the block,
 * an off-speed roll shot into the open court, between the blockers, deep to
 * the back line from the back row, a quick straight down — or off the block's
 * outside hand and out (`blockout`), or softly into it on purpose to play the
 * ball again (`recycle`). Missed: long, wide or into the net.
 */
export type Shot =
  | 'cross' | 'line' | 'shortLine' | 'cut' | 'tip' | 'roll' | 'seam' | 'deep' | 'quick' | 'blockout' | 'recycle'
  | 'long' | 'wide' | 'net';

export interface RallyContact {
  kind:
    | 'serve' | 'ace' | 'serveError'
    | 'reception' | 'receptionError'
    | 'set' | 'setError'
    | 'attack' | 'kill' | 'attackError' | 'blocked'
    | 'blockTouch' | 'dig' | 'digError' | 'freeball';
  team: 0 | 1;
  player: number;
  /** Lane for attacks, reception grade for passes; `jump`, `jumpFloat` or `float` for a serve. */
  detail?: string;
  /** A float received overhead, with the fingers, as the coach had the line take it. */
  overhead?: boolean;
  /** How good a pass or dig was, 0 to 1. */
  quality?: number;
  /** The ball's speed off the hand, km/h — serves and attacks. */
  speed?: number;
  /** How high the ball was struck, m — serves and attacks; a block touch's hands. */
  height?: number;
  /** Who stuffed a blocked attack, and how high his hands were. */
  by?: number;
  blockHeight?: number;
  /** Where an attack went, and how — see Shot. A dig marked `recycle` is a hitter's own side playing his recycled ball. */
  shot?: Shot;
  /** The play the setter called for an attack — and, for a combination, the middle who jumped for the quick as the decoy. */
  play?: PlayCall;
  decoy?: number;
  /** In a picked pipe: which of its balls — to the left, in the middle, behind the setter. */
  pipe?: PipeBall;
  /** How many went up to block it. */
  blockers?: number;
  /** Against a pin or the pipe: where the block set up — the coach's plan, or where it ended up when it read it wrong. */
  blockFocus?: 'read' | 'line' | 'cross';
  /** On an ace: the passer it beat. */
  passer?: number;
  /** The middle didn't get across in time: one fewer in the block, a seam in it. */
  lateMiddle?: boolean;
  /** The block read it wrong and went the other way. */
  misread?: boolean;
  /** Where an attack came down — or, on a close call, an ace — relative to the hitter: see landing.ts. */
  land?: Landing;
}

export interface RallyLogEntry {
  set: number;
  scoreBefore: [number, number];
  serveTeam: 0 | 1;
  winner: 0 | 1;
  homeRotation: number;
  awayRotation: number;
  contacts: RallyContact[];
  /** Home team's win probability after this rally. */
  homeWinProb: number;
  /** The call turned over on video: the point went the other way. */
  overturned?: boolean;
  /** A close call: what looked close — the line, a touch off the block, the net. */
  doubt?: ChallengeCheck;
  /** The receiving side's passers, when it lined up other than the usual three — see ReceptionFormation. */
  passers?: number[];
}

export interface MatchResult {
  homeSets: number;
  awaySets: number;
  setScores: Array<[number, number]>;
  stats: { home: TeamMatchStats; away: TeamMatchStats };
  log: RallyLogEntry[] | null;
  totalRallies: number;
  /** Match MVP: the winning side's best match rating. Player index, or -1. */
  mvp: number;
  /** The position each player in the two squads played — or would have, off the bench. */
  roles?: Map<number, Position>;
  /** Who began the match: the six of the first set and the liberos named for it. */
  starters?: ReadonlySet<number>;
  /** The positions each player was on court in, a bit per position — see positionsIn. */
  positionsPlayed?: ReadonlyMap<number, number>;
  /** The match's best point and best play, when asked for. */
  highlights?: Highlight[];
  /** The match's highlight reel, in the order played, when asked for — see reel.ts. */
  reel?: Highlight[];
  /** Who got hurt, and how it ended: came off for it, played on, got worse — see injury.ts. */
  injuries?: MatchInjury[];
  /** The match's last point, when the losing side gave it away: who erred, and how. */
  lastPoint?: { player: number; team: 0 | 1; kind: RallyContact['kind'] };
}

/**
 * A word from the touchline: lift the side, demand more of it, or settle it
 * down. Each works on its momentum — the swing a run of points gives a side —
 * and each has its moment: demanding more of a side that is ahead only makes
 * it tight, and there is nothing to calm in one that is flying.
 */
export type ShoutKind = 'encourage' | 'demand' | 'calm';

/** Why a coach made a change: a tired player, a bad night, or simply a better option. */
export type SubstitutionReason = 'fatigue' | 'form' | 'upgrade';

export interface SubstitutionPlan {
  outPlayerIdx: number;
  inPlayerIdx: number;
  reason: SubstitutionReason;
}

/** Reception grades, as they appear on a scoresheet. */
const enum Grade {
  Error = 0,
  Poor = 1,
  Positive = 2,
  Perfect = 3,
}

const GRADE_SYMBOL = ['/', '-', '+', '#'];

/**
 * Two scale-alignment constants, both fixed by `npm run vm calibrate`.
 *
 * Attack, reception and defence ratings are each built from a different blend
 * of attributes, and attack additionally carries a spike-reach bonus that
 * defence has no counterpart to. That makes their numeric zeros incomparable,
 * so a contest between them needs an explicit offset before the logistic curve
 * means anything. These are those offsets — not gameplay thumbs on the scale.
 *
 * SERVE_EDGE reflects that a professional serve is harder to handle than the
 * receiver's raw rating alone implies. ATTACK_DEFENCE_BALANCE is negative
 * because the attack scale sits roughly eight points above the defence scale
 * for equivalently skilled players.
 */
const SERVE_EDGE = 5;
const ATTACK_DEFENCE_BALANCE = -8;

/** Challenges each side has a set: one that is upheld is kept, one that is not is lost. */
export const CHALLENGES_PER_SET = 2;
/** Of the points a challenge could be made on — a kill, an ace, an attack called out, a block —
 *  how many were close, and of those how many the referee got wrong. */
const CLOSE_CALL = 0.3;
const WRONG_CALL = 0.32;

/**
 * What a side asks the video to look at, as under the FIVB's challenge
 * system: the ball in or out, a touch off the block, a touch of the net.
 * The engine plays the rally as it really happened; the referee can miss
 * one thing on a close call — and a challenge only turns it over if it asks
 * about that thing.
 */
export type ChallengeCheck = 'inOut' | 'blockTouch' | 'netTouch';

export const CHALLENGE_CHECK_NAMES: Readonly<Record<ChallengeCheck, string>> = {
  inOut: 'Ball in or out',
  blockTouch: 'Touch off the block',
  netTouch: 'Net touch',
};

/** What a call could have got wrong, the likeliest first: a kill landed out or
 *  the hitter touched the net — off the block and out, there was no touch; an
 *  ace was out; an attack called out was in, touched the block, or a blocker
 *  touched the net; a stuff block came with the blocker in the net. */
export function challengeChecksFor(call: LastCall['call'], blockout = false): readonly ChallengeCheck[] {
  switch (call) {
    case 'kill': return blockout ? ['blockTouch', 'netTouch'] : ['inOut', 'netTouch'];
    case 'ace': return ['inOut'];
    case 'attackError': return ['inOut', 'blockTouch', 'netTouch'];
    case 'blocked': return ['netTouch'];
  }
}

/** The point just played, as a video check sees it. */
export interface LastCall {
  winner: 0 | 1;
  /** What the referee gave: the ball in, the serve in, the attack out, the block. */
  call: 'kill' | 'ace' | 'attackError' | 'blocked';
  /** A kill off the block and out: the touch is what is in question. */
  blockout: boolean;
  /** Close enough that the bench saw it differently. */
  close: boolean;
  /** What looked close, on a close call: everyone saw it — not what the video will show. */
  doubt: ChallengeCheck | null;
  /** Already looked at. */
  challenged: boolean;
}

/** How a challenge went. */
export interface ChallengeResult {
  ok: boolean;
  /** Why it couldn't be made. */
  reason?: string;
  /** The call turned over: the point goes the other way. */
  overturned?: boolean;
  /** What the video showed, for the commentary. */
  verdict?: string;
  /** On a ball in or out: where it came down against the line, as the video measured it. */
  mark?: BallMark;
}

/** What the video showed when the call stands: on the thing asked about. */
function callStands(call: LastCall, check: ChallengeCheck, mark?: BallMark): string {
  if (!challengeChecksFor(call.call, call.blockout).includes(check)) return 'Nothing to see there, the call stands.';
  if (check === 'netTouch') return 'No net touch, the call stands.';
  if (check === 'blockTouch') return call.blockout ? 'Touch on the block, the call stands.' : 'No touch on the block, the call stands.';
  const how = mark !== undefined ? `, ${gapWords(mark.gap)}` : '';
  return call.call === 'attackError' ? `Out${how}. The call stands.` : `In${how}. The call stands.`;
}

/** How much more often the setter gives a hitter the ball he loves — see traits.ts. */
const PIPE_HITTER_PULL = 1.35;
const QUICK_HITTER_PULL = 1.2;

/** Substitutions each side may make in a set, as the FIVB rules have it. */
export const SUBS_PER_SET = 6;

/**
 * How a coach judges a substitution — see `suggestSubstitution()`. The margin
 * is the fraction by which the replacement's current value (selection score x
 * live condition x form) must beat the player coming off.
 */
const SUB_MARGIN = 0.04;
const SUB_MARGIN_PER_SUB_USED = 0.02;
/** Trailing by four or more lowers the bar by this much; leading raises it. */
const SUB_MARGIN_SCORE_SHIFT = 0.03;
/** Extra margin to undo a swap already made this set, so a coach doesn't flip-flop. */
const SUB_MARGIN_REVERSAL = 0.08;
/**
 * In a 4-2, the bar moves this much for an opposite to take a setter's place
 * — up, since it changes the system — and for a setter to take it back, down.
 * See `crossShift()`.
 */
const SYSTEM_CHANGE_MARGIN = 0.05;
/** A hitter attacking from the other side to his usual one — receiving in P1 — is a little less dangerous. */
const OFF_SIDE = 0.97;
/**
 * The same judgement for the six handed in at a set break — a lower bar than
 * a substitution, since it costs none, shifted up after a set won and down
 * after one lost.
 */
const LINEUP_MARGIN = 0.03;
const LINEUP_MARGIN_SCORE_SHIFT = 0.02;
/** Live condition at or below which a player is visibly tiring. */
const TIRED_FATIGUE = 0.94;
/** Rallies on court before a match rating says anything about form. */
const FORM_MIN_RALLIES = 30;
/** Match rating below which a player counts as having a bad night... */
const FORM_FLOOR = 5.4;
/** ...and how much of their value each rating point under it costs them. */
const FORM_PENALTY = 0.1;

/**
 * What reading a side's tactic completely is worth to the side facing it: its
 * serve, block and floor defence against that side, each this much stronger.
 * Together enough to turn an even match into one the reader wins about two
 * times in three — engine.test.ts pins it.
 */
const READ_SERVE = 0.04;
const READ_BLOCK = 0.06;
const READ_DIG = 0.06;

/** A side fully prepared for a part of the game is this much sharper at it. */
const PREP_EDGE = 0.03;

/**
 * The receive line. Two passers each cover more of the court and pass a
 * little worse; four cover less and pass a little better. The outside a
 * two-man line hides attacks the first ball fresher; the opposite in a
 * four-man line attacks it worse when he has just passed it.
 */
/** How fast the ball travels in the women's game, against the men's. */
export const WOMEN_BALL_SPEED = 0.8;
const TWO_PASSER_EDGE = 0.95;
const FOUR_PASSER_EDGE = 1.03;
const FREED_HITTER_EDGE = 1.045;
const PASSED_IT_COST = 0.95;

/**
 * Serving at a man: how often the serve finds the weakest passer or the
 * setter it was aimed at, and what aiming costs — a serve placed, not just
 * hit, has less margin for error. Together worth a few points a match, not
 * the match: engine.test.ts pins it.
 */
const AIMED_AT_PASSER = 0.6;
const AIMED_AT_SETTER = 0.2;
const AIMING_ERROR = 0.01;

/**
 * Each serve's power and risk: the jump serve the hardest and the likeliest
 * to be missed, the standing float the safest, the jump float in between.
 * The first and last are what the engine has always played.
 */
const SERVE_STYLE_POWER: Readonly<Record<ServeStyle, number>> = { jump: 1.06, jumpFloat: 1.0, float: 0.97 };
const SERVE_STYLE_RISK: Readonly<Record<ServeStyle, number>> = { jump: 0.022, jumpFloat: 0.004, float: -0.012 };

/** Rallies an engine-coached side lets a change settle before making another. */
const AUTO_SUB_COOLDOWN_RALLIES = 4;

/** A pass or dig this far off the net (quality below it) may be too far for the setter… */
const BAD_BALL = 0.22;
/** …and this often the libero goes for it instead. */
const BAD_BALL_LIBERO = 0.55;

/**
 * Upsets. A side's level on the night is not its ability alone: some nights
 * everything comes off and some nights nothing does, and a set can turn on a
 * bad patch. Each side draws a form for the match and a swing for every set,
 * both multipliers on its players' confidence, and the weaker side plays with
 * nothing to lose. Big enough that a lesser team can beat a better one on its
 * night — one clearly weaker, its best seven 100-150 below in ability, about
 * one match in three; one far weaker, 250 below, one in ten — and never so big
 * that ability stops deciding most matches. The curve — how often the
 * favourite wins at each gap — is pinned by engine.test.ts, and the background
 * quick sim gives the same one.
 *
 * Most of it is the underdog's lift, which narrows the gap rather than adding
 * chance: confidence multiplies every skill at once, so a few percent of it
 * either way runs away with whole sets. With more of the upsets left to the
 * dice, sets came out 25-12 and 10-25 one after the other, a fifth of them
 * lost with 12 points or fewer; as they are, the loser of a set takes about 20
 * and a set lost with 15 or fewer is one in ten — as in the top flights (see
 * the set-margin targets in cli/calibrate.ts).
 */
const DAY_FORM_SD = 0.02;
const SET_FORM_SD = 0.01;
/** The underdog's lift per 100 of squad-strength gap, and its ceiling. */
const UNDERDOG_LIFT = 0.075;
const UNDERDOG_LIFT_MAX = 0.3;
/** The best a side can be on its night — a lift the underdog can reach. */
const FORM_CAP = 1.35;
/** The home crowd's lift, and the away trip's cost. */
const HOME_EDGE = 1.01;
const AWAY_EDGE = 0.999;

/**
 * The liberos a side names for a match — never more than two: whoever plays
 * the libero roles, then the best natural libero among the reserves, as the
 * spare — unless the coach has him down to play in the six (`outfield`).
 * Anyone else in the squad, a third libero too, is down to play in the six.
 * A setup that names them itself is taken at its word.
 */
export function registeredLiberos(
  store: PlayerStore,
  setup: Pick<TeamSetup, 'libero' | 'defensiveLibero' | 'bench' | 'liberos'> & { outfield?: readonly number[] },
): number[] {
  if (setup.liberos !== undefined) return setup.liberos.filter((p) => p >= 0).slice(0, MAX_LIBEROS);
  const named = [setup.libero, setup.defensiveLibero ?? -1].filter((p) => p >= 0);
  const spares = setup.bench
    .filter((p) => store.position[p] === Position.Libero && !named.includes(p) && !(setup.outfield ?? []).includes(p))
    .sort((a, b) => store.currentAbility[b] - store.currentAbility[a]);
  return [...named, ...spares].slice(0, MAX_LIBEROS);
}

/** Per-team mutable state for the duration of one match. */
class TeamRuntime {
  court = new Int32Array(6);
  readonly ratings = new Map<number, PlayerMatchRatings>();
  readonly stats: TeamMatchStats = newTeamStats();
  setterIdx = -1;
  /** The libero on court for the rally being played — one of the two below. */
  liberoIdx = -1;
  /** Whether the side serves the rally being played: a middle in zone 1 serves it, or makes way for the libero. */
  onServe = false;
  receptionLibero = -1;
  defensiveLibero = -1;
  score = 0;
  setsWon = 0;
  momentum = 0;
  currentRun = 0;
  /**
   * How the side is playing tonight, each a multiplier on every player's
   * confidence: the venue (home crowd or away trip), the night's form, and
   * the swing of the set under way — see `DAY_FORM_SD`.
   */
  venue = 1;
  dayForm = 1;
  setForm = 1;
  /** How well the squad holds together — see dressingRoom.ts. */
  room = 1;
  /** The coach's words before the match, and at the last set break — see teamTalk.ts. */
  matchTalk = 1;
  setTalk = 1;
  /** Video challenges left this set. */
  challenges = CHALLENGES_PER_SET;

  /** All of them together. */
  get edge(): number {
    return this.venue * this.dayForm * this.setForm * this.room * this.matchTalk * this.setTalk;
  }
  /** The six who start each set, in rotational order — the coach may hand in a new sheet between sets. */
  startLineup: number[];
  /** Who began the match — startLineup moves on with the coach's sheets, this does not. */
  readonly starters = new Set<number>();
  /** The positions each player has been on court in, a bit per position. */
  readonly positionsPlayed = new Map<number, number>();
  /** How well the opposition reads this side's tactic, 0-1. */
  readonly read: number;
  /** What it prepared for. */
  readonly prep: { reception: number; transition: number; block: number; combinations?: number };
  /** How well it knows its tactic, each part 0-1, as the match starts — see tacticFamiliarity.ts. */
  readonly familiar: Readonly<Record<FamiliarityArea, number>>;
  /** How well each setter and hitter of the side know each other. */
  readonly chemistry: (setter: number, hitter: number) => number;
  /** The liberos named for the match: only they play libero, and they play nothing else. */
  readonly registeredLiberos: ReadonlySet<number>;
  /** Playing on with a knock: who, and what it is. */
  readonly knocked = new Map<number, MatchInjury>();
  /** Hurt too badly to go on: they come off before the next serve. */
  readonly mustLeave: MatchInjury[] = [];
  /** Off hurt: they take no further part in the match. */
  readonly outForMatch = new Set<number>();
  /** Knocks the engine's coach has already weighed up — and let him play on with. */
  readonly knockWeighed = new Set<MatchInjury>();
  /** How many rotations on from its sheet the side starts each set — see startingRotation. */
  startRotation: number;

  constructor(
    readonly setup: TeamSetup,
    private readonly store: PlayerStore,
    /** The position each player plays in this match, shared by both sides — see MatchSimulator.roles. */
    private readonly roles: Uint8Array,
  ) {
    this.startLineup = setup.lineup.slice();
    this.read = Math.min(1, Math.max(0, setup.read ?? 0));
    this.prep = setup.prep ?? { reception: 0, transition: 0, block: 0 };
    this.familiar = matchFamiliarity(setup.tactics);
    this.chemistry = setup.chemistry ?? (() => 0.5);
    this.startRotation = setup.startingRotation ?? 0;
    this.room = setup.roomEdge ?? 1;
    this.liberoIdx = setup.libero;
    this.receptionLibero = setup.libero;
    this.defensiveLibero = setup.defensiveLibero ?? -1;
    this.registeredLiberos = new Set(registeredLiberos(store, setup));
    // What the bench plays tonight, shirt and all, from the first whistle: a
    // libero named as one is a libero; a libero down to play in the six is an
    // outfield player — a receiver — and never wears the libero's shirt.
    for (const p of setup.bench) {
      if (p < 0) continue;
      if (this.registeredLiberos.has(p)) roles[p] = Position.Libero;
      else if (roles[p] === Position.Libero) roles[p] = Position.OutsideHitter;
    }

    // Ratings for everyone who might take the floor: the six and the liberos
    // in the positions they were picked for, the bench in what it plays tonight.
    const all = [...setup.lineup, ...setup.bench];
    if (setup.libero >= 0) all.push(setup.libero);
    if (this.defensiveLibero >= 0) all.push(this.defensiveLibero);
    for (const p of all) {
      if (p < 0) continue;
      this.ratings.set(p, computeRatings(store, p, roles[p] as Position));
    }
    this.takePositions(this.startLineup, setup.libero, this.defensiveLibero);

    this.resetForSet();
  }

  /** The six take the positions of the slots they start in, the liberos libero. */
  takePositions(lineup: readonly number[], libero: number, defensiveLibero: number): void {
    const slots = lineupSlotPositions(formationOf(this.setup.tactics));
    lineup.forEach((p, i) => { if (p >= 0) this.assign(p, slots[i]); });
    for (const l of [libero, defensiveLibero]) if (l >= 0) this.assign(l, Position.Libero);
  }

  /** A player takes a position for the rest of the match — his ratings for it, his evening so far kept. */
  assign(p: number, role: Position): void {
    const now = this.ratings.get(p);
    if (now === undefined || (this.roles[p] === role && now.role === role)) {
      this.roles[p] = role;
      return;
    }
    this.roles[p] = role;
    const fresh = computeRatings(this.store, p, role);
    Object.assign(now, fresh, { fatigue: now.fatigue, confidence: now.confidence });
  }

  get tactics(): TeamTactics {
    return this.setup.tactics;
  }

  resetForSet(): void {
    for (let i = 0; i < 6; i++) this.court[i] = this.startLineup[i];
    for (let r = 0; r < this.startRotation; r++) rotate(this.court);
    // Picked afresh every set: last set's setter may have been substituted,
    // or left out of this set's six altogether. In a 4-2 it is the first of
    // the two — the one the rotations are named for.
    this.setterIdx = -1;
    const fourTwo = formationOf(this.setup.tactics) === Formation.FourTwo;
    for (const p of this.startLineup) {
      if (this.roles[p] !== Position.Setter) continue;
      if (!fourTwo || this.setterIdx < 0) this.setterIdx = p;
    }
    if (this.setterIdx < 0) this.setterIdx = this.startLineup[0];
    this.score = 0;
    this.momentum = 0;
    this.currentRun = 0;
  }

  rate(playerIdx: number): PlayerMatchRatings {
    return this.ratings.get(playerIdx)!;
  }

  rotation(): number {
    return rotationOf(this.court, this.setterIdx);
  }

  /** True when the team plays a 4-2. */
  get fourTwo(): boolean {
    return formationOf(this.setup.tactics) === Formation.FourTwo;
  }

  /**
   * Who sets this rally. In a 5-1, the setter. In a 4-2, whichever setter is
   * in the back row — he comes up to the net to set, and the one already at
   * the net attacks on the right, as an opposite would.
   */
  settingIdx(): number {
    if (!this.fourTwo) return this.setterIdx;
    for (const z of BACK_ROW_ZONES) {
      if (this.roles[this.court[z]] === Position.Setter) return this.court[z];
    }
    return this.setterIdx;
  }
}

/**
 * The rotate() steps from a sheet (the setter in zone 1, P1) to the rotation a coach names — the setter in
 * zone r + 1 (Pr+1): each rotation walks him one zone down the numbers, so P6 is one step on, P2 five.
 */
export function rotationSteps(r: number): number {
  return (6 - (((r % 6) + 6) % 6)) % 6;
}

export class MatchSimulator {
  private readonly rng: Rng;
  /** Dice for what only shows — how fast a ball was struck, which of two
   *  near-equal rallies was better — so the match itself rolls the same. */
  private readonly flair: Rng;
  private readonly teams: [TeamRuntime, TeamRuntime];
  private readonly log: RallyLogEntry[] | null;
  /** Whether the contacts of each rally are written down — for the log or the highlights. */
  private readonly recording: boolean;
  /** The best point and play so far, when the match keeps them. */
  private readonly best: { point: Highlight | null; play: Highlight | null } | null;
  /** The match's highlight reel as it builds, when the match keeps one. */
  private readonly reel: ReelTracker | null;
  /** The rally just played, for the match's last point. */
  private lastEntry: RallyLogEntry | null = null;
  private readonly setScores: Array<[number, number]> = [];
  private contacts: RallyContact[] = [];
  private totalRallies = 0;
  private currentSet = 0;
  /** Scratch buffers, reused every rally to keep the loop allocation-free. */
  private readonly recvUnit = [0, 0, 0, 0];
  /** This rally's serve receive, when the side lined up other than the usual three: the outside it
   *  hid — free to attack the first ball — or the opposite it added, who passes and then has to hit. */
  private freedHitter = -1;
  private extraPasser = -1;
  private rallyPassers: number[] | null = null;
  private readonly laneWeights = new Float64Array(6);
  private readonly laneAttacker = new Int32Array(6);

  // ---- Stepped match state --------------------------------------------------
  // The match plays one rally per step() call rather than end-to-end in one
  // shot, so a live viewer can pace calls over time and substitute a player
  // between any two rallies — exactly where real volleyball allows a sub.
  private started = false;
  private matchOver = false;
  private serving: 0 | 1 = 0;
  private setTarget = 25;
  private setsToWin = 3;
  private maxSets = 5;
  /** Substitutions used this set, per team. Resets each set. */
  private readonly subsUsedThisSet: [number, number] = [0, 0];
  /**
   * Once a starter is replaced by a bench player, that pair is locked for the
   * rest of the set — the starter can only re-enter by swapping back in for
   * that same substitute, never a different one. Keyed by player id, both
   * directions, so a lookup works from whichever side is currently on court.
   * Resets each set.
   */
  private readonly subPairing: [Map<number, number>, Map<number, number>] = [new Map(), new Map()];
  /** Sides whose bench the engine runs — see `MatchSetup.autoCoach`. */
  private readonly autoCoached: [boolean, boolean];
  /** Everything that happened to anyone in the match, as it stands. */
  readonly injuries: MatchInjury[] = [];
  /** Injuries a live viewer has not been told of yet. */
  private freshInjuries: MatchInjury[] = [];
  /** Sides whose coach answers for his own hurt players — the engine waits for him. */
  private readonly ownInjuries: [boolean, boolean] = [false, false];
  /** Dice of their own: who gets hurt changes no rally's outcome. */
  private readonly hurtRng: Rng;
  /** The referee's close calls, on dice of their own so the rallies come out the same. */
  private readonly callRng: Rng;
  /** The last point, as it stands before the next serve: what a challenge would undo. */
  private last: {
    call: LastCall;
    wrong: boolean;
    entry: RallyLogEntry;
    serving: 0 | 1;
    momentum: [number, number];
    runs: [number, number];
    /** Each side's longest run before the point — it may have lengthened one. */
    longest: [number, number];
    /** The match's best point and play before this rally was weighed — it may have become one. */
    bestBefore: { point: Highlight | null; play: Highlight | null } | null;
  } | null = null;
  /**
   * A live match holds the end of a set: its last point is given, but the set
   * is only closed — see {@link closeSet} — once either bench has had the
   * chance to ask for the video on it. Off, the set ends with its last point.
   */
  holdSetEnds = false;
  /** The set is decided — its last point given — and waits to be closed. */
  private setEnding = false;
  /** The rally each engine-coached side last made a change on. */
  private readonly lastAutoSub: [number, number] = [-Infinity, -Infinity];

  /**
   * The position each player plays in this match, by player index: whatever
   * slot of the team sheet he was put in — an outside hitter in the
   * opposite's slot plays opposite, a libero picked as a setter sets — and a
   * substitute whichever position the player he replaced was playing. Bench
   * players are in their own position until they come on.
   */
  readonly roles: Uint8Array;

  /** Who served the first point of the match: the sets alternate from it. */
  private firstServer: 0 | 1 = 0;

  constructor(
    private readonly store: PlayerStore,
    private readonly setup: MatchSetup,
  ) {
    this.rng = new Rng(setup.seed);
    this.flair = new Rng((setup.seed ^ 0x5bd1e995) >>> 0);
    this.hurtRng = new Rng((setup.seed ^ 0x27d4eb2f) >>> 0);
    this.callRng = new Rng((setup.seed ^ 0x6a09e667) >>> 0);
    this.roles = store.position.slice(0, store.count);
    this.teams = [new TeamRuntime(setup.home, store, this.roles), new TeamRuntime(setup.away, store, this.roles)];
    this.log = setup.collectLog ? [] : null;
    this.best = setup.highlights === true ? { point: null, play: null } : null;
    this.reel = setup.reel === true ? new ReelTracker((p) => this.roles[p]) : null;
    this.recording = setup.collectLog || this.best !== null || this.reel !== null;
    this.autoCoached = [setup.autoCoach?.[0] ?? false, setup.autoCoach?.[1] ?? false];

    // Home advantage: a real but modest effect, applied as a confidence bump to
    // the home side. Worth roughly 3-4 percentage points of match win rate.
    if (!setup.neutralVenue) {
      this.teams[0].venue = HOME_EDGE * (setup.crowdEdge ?? 1);
      this.teams[1].venue = AWAY_EDGE;
    }
  }

  /** Play the whole match synchronously and return the result. */
  run(): MatchResult {
    this.startIfNeeded();
    this.finish();
    return this.buildResult();
  }

  /** Play every remaining rally to completion — the engine answers for anyone hurt from here. */
  finish(): void {
    this.ownInjuries[0] = false;
    this.ownInjuries[1] = false;
    while (!this.matchOver) this.step();
  }

  /**
   * The coach's talk: before the match, it colours all of it; at a set break,
   * the set to come. A multiplier on the side's play — see teamTalk.ts.
   */
  teamTalk(team: 0 | 1, multiplier: number, scope: 'match' | 'set'): void {
    this.startIfNeeded();
    const t = this.teams[team];
    if (scope === 'match') t.matchTalk = multiplier;
    else t.setTalk = multiplier;
  }

  /** A shout from the touchline, and what it did — for the commentary. */
  shout(team: 0 | 1, kind: ShoutKind): 'lifted' | 'flat' | 'tense' {
    this.startIfNeeded();
    const t = this.teams[team];
    const behind = t.score < this.teams[1 - team].score;
    if (kind === 'encourage') {
      t.momentum = Math.min(6, t.momentum + 1.5);
      return 'lifted';
    }
    if (kind === 'demand') {
      if (behind) {
        t.momentum = Math.min(6, t.momentum + 2.5);
        return 'lifted';
      }
      t.momentum = Math.max(-6, t.momentum - 1);
      return 'tense';
    }
    if (t.momentum < 0) {
      t.momentum *= 0.3;
      return 'lifted';
    }
    return 'flat';
  }

  /**
   * Hand a side's bench to the engine from here on — or take it back. Handed
   * over at a set break, the engine picks the coming set's six too.
   */
  setAutoCoach(team: 0 | 1, on: boolean): void {
    this.autoCoached[team] = on;
    const atSetBreak = this.started && !this.matchOver && this.currentSet > 0 &&
      this.teams[0].score === 0 && this.teams[1].score === 0;
    if (on && atSetBreak) this.coachSetBreak(team);
  }

  /**
   * Play exactly one rally and return its log entry, or null if the match is
   * already over. This is the one place set/match transitions happen, so it
   * is also the natural point a live caller checks for a set/match boundary.
   */
  step(): RallyLogEntry | null {
    this.startIfNeeded();
    // A set decided and held for the video: closed now, with play going on.
    if (this.setEnding) this.closeSet();
    if (this.matchOver) return null;
    // Nobody serves with a man down who has to come off: if his coach has not
    // answered for him, the engine does.
    for (const t of [0, 1] as const) if (this.teams[t].mustLeave.length > 0) this.coachInjuries(t);

    const serving = this.serving;
    const before = this.best !== null || this.reel !== null
      ? { court: this.snapshot(), sets: [this.teams[0].setsWon, this.teams[1].setsWon] as [number, number] }
      : null;
    const entry = this.playRally(serving);
    this.hurtInRally();
    const winner = entry.winner;
    const bestBefore = this.best !== null ? { ...this.best } : null;
    if (before !== null) this.weighHighlight(entry, before.court, before.sets);
    if (before !== null && this.reel !== null) {
      this.reel.add(entry, before.court, { sets: before.sets, setTarget: this.setTarget, setsToWin: this.setsToWin });
    }

    this.noteCall(entry, serving, bestBefore);
    this.lastEntry = entry;
    this.awardPoint(winner);
    // Anyone hurt: the engine's coach answers straight away; the live user's waits for him.
    if (!this.matchOver) for (const t of [0, 1] as const) if (!this.ownInjuries[t]) this.coachInjuries(t);

    return entry;
  }

  /** A point to `winner`: the score, the run, the momentum, the rotation — and the set, if it ends it. */
  private awardPoint(winner: 0 | 1): void {
    const serving = this.serving;
    this.teams[winner].score++;
    this.teams[winner].currentRun++;
    this.teams[1 - winner].currentRun = 0;
    const run = this.teams[winner].currentRun;
    if (run > this.teams[winner].stats.longestRun) {
      this.teams[winner].stats.longestRun = run;
    }

    // Momentum decays toward zero and swings with runs. Bounded so it
    // colours performance without ever deciding a match on its own.
    this.teams[winner].momentum = Math.min(6, this.teams[winner].momentum * 0.82 + 1);
    this.teams[1 - winner].momentum = Math.max(-6, this.teams[1 - winner].momentum * 0.82 - 1);

    if (winner !== serving) {
      // Side-out: the receiving team wins the ball and rotates before serving.
      rotate(this.teams[winner].court);
      this.serving = winner;
    }

    const a = this.teams[0].score;
    const b = this.teams[1].score;
    const setOver =
      ((a >= this.setTarget || b >= this.setTarget) && Math.abs(a - b) >= 2) ||
      // Safety valve: a deuce cannot run forever in a simulation.
      a > this.setTarget + 25 || b > this.setTarget + 25;

    if (setOver && this.holdSetEnds) {
      this.setEnding = true;
    } else if (setOver) {
      this.finishSet();
    } else {
      for (const t of [0, 1] as const) if (this.autoCoached[t]) this.coachRally(t);
    }
  }

  /** Whether the set's last point has been given and the set waits to be closed — see {@link holdSetEnds}. */
  setDecided(): boolean {
    return this.setEnding;
  }

  /** Close a set held for the video: the set — or the match — goes to the side that won it. */
  closeSet(): void {
    if (!this.setEnding) return;
    this.setEnding = false;
    this.finishSet();
  }

  /** The set is over: the sets, the scores, the break — and the match, if that was it. */
  private finishSet(): void {
    const a = this.teams[0].score;
    const b = this.teams[1].score;
    const setWinner = a > b ? 0 : 1;
    this.teams[setWinner].setsWon++;
    this.setScores.push([a, b]);
    this.teams[0].stats.pointsByset.push(a);
    this.teams[1].stats.pointsByset.push(b);
    this.recoverBetweenSets();

    // Serve alternates by set, from whoever won the toss's serve.
    this.serving = ((this.currentSet + 1) % 2 === 0 ? this.firstServer : 1 - this.firstServer) as 0 | 1;
    this.currentSet++;

    if (
      this.teams[0].setsWon >= this.setsToWin ||
      this.teams[1].setsWon >= this.setsToWin ||
      this.currentSet >= this.maxSets
    ) {
      this.teams[0].stats.setsWon = this.teams[0].setsWon;
      this.teams[1].stats.setsWon = this.teams[1].setsWon;
      if (this.setup.friendly !== true) this.commitCareerTotals();
      this.matchOver = true;
    } else {
      this.beginSet();
      for (const t of [0, 1] as const) if (this.autoCoached[t]) this.coachSetBreak(t);
    }
  }

  // ---- The video check -------------------------------------------------------------

  /** What the referee gave on the point just played, and whether it was close — kept for a challenge. */
  private noteCall(entry: RallyLogEntry, serving: 0 | 1, bestBefore: { point: Highlight | null; play: Highlight | null } | null): void {
    this.last = null;
    const end = entry.contacts[entry.contacts.length - 1];
    if (end === undefined || (end.kind !== 'kill' && end.kind !== 'ace' && end.kind !== 'attackError' && end.kind !== 'blocked')) return;
    const close = this.callRng.chance(CLOSE_CALL);
    const wrong = close && this.callRng.chance(WRONG_CALL);
    // What was close: usually the likeliest thing for that call, now and then another.
    const blockout = end.kind === 'kill' && end.shot === 'blockout';
    const checks = challengeChecksFor(end.kind, blockout);
    const doubt = !close ? null : checks.length === 1 || this.callRng.chance(0.65) ? checks[0]
      : checks[1 + this.callRng.int(0, checks.length - 2)];
    if (doubt !== null) entry.doubt = doubt;
    // A ball on the line: where it really came down, a few centimetres either
    // side of it — on the side the referee gave it, or, when he got it wrong,
    // the other. What the court shows and what the video measures are the same.
    if (doubt === 'inOut') {
      const calledIn = end.kind !== 'attackError';
      const truthIn = wrong ? !calledIn : calledIn;
      const gap = truthIn ? -this.callRng.range(0.002, 0.04) : this.callRng.range(0.003, 0.045);
      // A serve has no hitter's sideline: its spot is the receiving court's own.
      const base: Landing = end.land ?? { across: this.callRng.range(0.1, 0.9), deep: this.callRng.range(0.3, 0.95) };
      const line: CourtLine = end.kind === 'attackError' ? ballMark(base).line
        : end.kind === 'ace' && end.land === undefined ? (this.callRng.chance(0.6) ? 'end' : this.callRng.chance(0.5) ? 'ownSide' : 'farSide')
          : nearestLine(base);
      end.land = onLine(base, line, gap);
    }
    this.last = {
      call: { winner: entry.winner, call: end.kind, blockout, close, doubt, challenged: false },
      wrong,
      entry,
      serving,
      momentum: [this.teams[0].momentum, this.teams[1].momentum],
      runs: [this.teams[0].currentRun, this.teams[1].currentRun],
      longest: [this.teams[0].stats.longestRun, this.teams[1].stats.longestRun],
      bestBefore,
    };
  }

  /** The point just played, if a challenge could be made on it. */
  lastCall(): LastCall | null {
    return this.last?.call ?? null;
  }

  /** Every set finished so far, [home, away]. */
  setScoresSoFar(): ReadonlyArray<readonly [number, number]> {
    return this.setScores;
  }

  /** Challenges a side has left this set. */
  challengesLeft(team: 0 | 1): number {
    return this.teams[team].challenges;
  }

  /** Why a side can't challenge the last point, or null if it can. */
  challengeError(team: 0 | 1): string | null {
    const last = this.last;
    if (this.matchOver) return 'The match is over.';
    if (last === null) return 'There is nothing to challenge.';
    if (last.call.challenged) return 'That call has been looked at already.';
    if (last.call.winner === team) return 'You won that point.';
    if (this.teams[team].challenges <= 0) return 'No challenges left this set.';
    if (last.entry.set !== this.currentSet) return 'The set is over.';
    return null;
  }

  /**
   * Ask for the video on one thing — the ball in or out, a touch off the
   * block, the net. If the referee got exactly that wrong, the point goes the
   * other way — the score, the serve and the rotation put back, the box score
   * put right — and the challenge is kept. Anything else — he got it right,
   * or the side asked about the wrong thing — and the call stands and the
   * challenge is lost.
   */
  challenge(team: 0 | 1, check: ChallengeCheck): ChallengeResult {
    const reason = this.challengeError(team);
    if (reason !== null) return { ok: false, reason };
    const last = this.last!;
    last.call.challenged = true;
    const end = last.entry.contacts[last.entry.contacts.length - 1];
    // On a ball in or out, the video measures where it came down.
    const mark = check === 'inOut' && end.land !== undefined && end.kind !== 'blocked' ? ballMark(end.land) : undefined;
    if (!last.wrong || check !== last.call.doubt) {
      this.teams[team].challenges--;
      return { ok: true, overturned: false, verdict: callStands(last.call, check, mark), mark };
    }
    // Put the point back as it was before it was given: the score — and the set, if it decided it —
    // the serve and the rotation, the momentum and the runs...
    const won = last.call.winner;
    const t = this.teams[won];
    t.score--;
    this.setEnding = false;
    if (this.serving !== last.serving) {
      unrotate(t.court);
      this.serving = last.serving;
    }
    this.teams[0].momentum = last.momentum[0];
    this.teams[1].momentum = last.momentum[1];
    this.teams[0].currentRun = last.runs[0];
    this.teams[1].currentRun = last.runs[1];
    this.teams[0].stats.longestRun = last.longest[0];
    this.teams[1].stats.longestRun = last.longest[1];
    // ...the rotations' side-out and break points the other way...
    const entry = last.entry;
    const srv = this.teams[entry.serveTeam].stats.rotations[entry.serveTeam === 0 ? entry.homeRotation : entry.awayRotation];
    const rcv = this.teams[1 - entry.serveTeam].stats.rotations[entry.serveTeam === 0 ? entry.awayRotation : entry.homeRotation];
    if (won === entry.serveTeam) {
      srv.servePointsWon--;
      rcv.sideOutsWon++;
    } else {
      rcv.sideOutsWon--;
      srv.servePointsWon++;
    }
    // ...the best point and play, if it was this one...
    if (this.best !== null && last.bestBefore !== null) {
      if (this.best.point?.contacts === entry.contacts) this.best.point = last.bestBefore.point;
      if (this.best.play?.contacts === entry.contacts) this.best.play = last.bestBefore.play;
    }
    // ...put the box score right...
    const own = (side: 0 | 1, p: number) => statsFor(this.teams[side].stats, p);
    const lost = (1 - end.team) as 0 | 1;
    // Whoever set the attack, for his assist.
    const setter = [...entry.contacts].reverse().find((c) => c.kind === 'set' && c.team === end.team)?.player;
    let verdict = '';
    if (end.kind === 'kill') {
      // No point for the hitter, nor an assist for his setter: out, into the net, or off nobody's hands.
      own(end.team, end.player).attackKills--;
      own(end.team, end.player).attackErrors++;
      if (setter !== undefined) own(end.team, setter).setAssists--;
      this.teams[lost].stats.opponentErrors++;
      verdict = check === 'netTouch' ? 'The hitter touched the net, the call is overturned.'
        : check === 'blockTouch' ? 'No touch on the block, it was out. The call is overturned.'
          : `Out, ${mark !== undefined ? gapWords(mark.gap) : 'over the line'}. The call is overturned.`;
    } else if (end.kind === 'ace') {
      // The serve was out: no ace, and no pass missed — there was nothing to pass.
      own(end.team, end.player).serveAces--;
      own(end.team, end.player).serveErrors++;
      if (end.passer !== undefined) {
        own(lost, end.passer).receptionErrors--;
        own(lost, end.passer).receptionsTotal--;
      }
      this.teams[lost].stats.opponentErrors++;
      verdict = `The serve was out, ${mark !== undefined ? gapWords(mark.gap) : 'over the line'}. The call is overturned.`;
    } else if (end.kind === 'attackError') {
      own(end.team, end.player).attackErrors--;
      this.teams[lost].stats.opponentErrors--;
      // In, or off the block: his point, and his setter's assist. A blocker in the net: their fault, not his kill.
      if (check !== 'netTouch') {
        own(end.team, end.player).attackKills++;
        if (setter !== undefined) own(end.team, setter).setAssists++;
      } else {
        this.teams[end.team].stats.opponentErrors++;
      }
      verdict = check === 'netTouch' ? 'A blocker touched the net, the call is overturned.'
        : check === 'blockTouch' ? 'Touch off the block, the call is overturned.'
          : `In, ${mark !== undefined ? gapWords(mark.gap) : 'it caught the line'}. The call is overturned.`;
    } else {
      // The blocker in the net: no stuff block, but a fault — the hitter's side's point.
      own(end.team, end.player).attackBlocked--;
      if (end.by !== undefined) {
        own(won, end.by).blockPoints--;
        own(won, end.by).blockErrors++;
      }
      this.teams[end.team].stats.opponentErrors++;
      verdict = 'The blocker touched the net, the call is overturned.';
    }
    // ...and give it the other way.
    entry.winner = team;
    entry.overturned = true;
    this.last = null;
    this.awardPoint(team);
    return { ok: true, overturned: true, verdict, mark };
  }

  // ---- Getting hurt -------------------------------------------------------------------

  /** Leave a side's hurt players to its coach — or hand them back to the engine. */
  answerInjuriesFor(team: 0 | 1, own: boolean): void {
    this.ownInjuries[team] = own;
  }

  /** Injuries since the last call, for a live viewer — new ones, and knocks that got worse. */
  takeInjuries(): MatchInjury[] {
    const out = this.freshInjuries;
    this.freshInjuries = [];
    return out;
  }

  /** The first of a side's players who has to come off hurt before the next serve, if any. */
  injuryWaiting(team: 0 | 1): MatchInjury | null {
    return this.teams[team].mustLeave[0] ?? null;
  }

  /** A side's players carrying on with a knock. */
  knocks(team: 0 | 1): MatchInjury[] {
    return [...this.teams[team].knocked.values()];
  }

  /** Whether a player is off hurt and out of the match. */
  isOutHurt(team: 0 | 1, p: number): boolean {
    return this.teams[team].outForMatch.has(p);
  }

  /** The rally just played, for everyone on court: a knock that gets worse, or a new hurt — never in a friendly, which goes on no record. */
  private hurtInRally(): void {
    if (this.setup.friendly === true) return;
    for (const team of [0, 1] as const) {
      const t = this.teams[team];
      // Who was on the floor: a middle sitting out for the libero wasn't.
      const on = Array.from(t.court, (_, z) => effectivePlayerAt(t.court, z, this.roles, t.liberoIdx, t.onServe)).filter((p) => p >= 0);
      for (const p of on) {
        if (t.outForMatch.has(p) || t.mustLeave.some((i) => i.p === p)) continue;
        const r = t.ratings.get(p);
        const knock = t.knocked.get(p);
        if (knock !== undefined) {
          // Playing on with it: below himself, and it may go.
          if (r !== undefined) r.fatigue = Math.min(r.fatigue, KNOCK_HAMPER);
          if (this.hurtRng.chance(AGGRAVATE_PER_RALLY)) {
            aggravate(knock);
            t.knocked.delete(p);
            t.mustLeave.push(knock);
            this.freshInjuries.push(knock);
          }
          continue;
        }
        const tired = r === undefined ? 0 : 1 - r.fatigue;
        if (this.hurtRng.chance(injuryRiskPerRally(this.store, p, tired))) this.injure(team, p, drawInjury(this.hurtRng));
      }
    }
  }

  /** A player gets hurt — which of `MATCH_INJURIES` it is. The match's own dice call it; a test may too. */
  injure(team: 0 | 1, p: number, kind: number): MatchInjury {
    const t = this.teams[team];
    const k = MATCH_INJURIES[kind];
    const inj: MatchInjury = { p, team, set: this.currentSet, rally: this.totalRallies, kind, type: k.type, severity: k.severity };
    this.injuries.push(inj);
    this.freshInjuries.push(inj);
    if (k.severity === 'knock') {
      t.knocked.set(p, inj);
      const r = t.ratings.get(p);
      if (r !== undefined) r.fatigue = Math.min(r.fatigue, KNOCK_HAMPER);
    } else {
      t.mustLeave.push(inj);
    }
    return inj;
  }

  /**
   * The engine's coach and his hurt players: anyone who has to come off,
   * does — for the best of the bench in his position; a knock, he takes off
   * if there is a like-for-like change to make, and otherwise lets him play on.
   */
  private coachInjuries(team: 0 | 1): void {
    const t = this.teams[team];
    while (t.mustLeave.length > 0) {
      const inj = t.mustLeave[0];
      if (!this.injurySubstitute(team, inj.p, this.injuryReplacement(team, inj.p)).ok) {
        // Nobody left to bring on: he carries on as best he can.
        t.mustLeave.shift();
        t.knocked.set(inj.p, inj);
        t.knockWeighed.add(inj);
      }
    }
    for (const inj of [...t.knocked.values()]) {
      if (t.knockWeighed.has(inj)) continue;
      t.knockWeighed.add(inj);
      const inc = this.injuryReplacement(team, inj.p);
      const like = inc >= 0 && this.roles[inc] === this.roles[inj.p];
      if (like && this.substitutionError(team, inj.p, inc) === null) this.injurySubstitute(team, inj.p, inc);
    }
  }

  /**
   * Who a coach would bring on for a hurt player: for a libero, a spare named
   * for the match (-1 for none — the other libero carries on); for anyone
   * else, the best of the bench in his position, or failing that the best of
   * the bench.
   */
  injuryReplacement(team: 0 | 1, out: number): number {
    const t = this.teams[team];
    const free = (p: number): boolean => !t.court.includes(p) && !t.outForMatch.has(p) &&
      p !== t.receptionLibero && p !== t.defensiveLibero;
    if (out === t.receptionLibero || out === t.defensiveLibero) {
      return [...t.registeredLiberos].find((p) => free(p) && p !== out) ?? -1;
    }
    let best = -1;
    let bestScore = -Infinity;
    for (const p of t.ratings.keys()) {
      if (!free(p) || t.registeredLiberos.has(p)) continue;
      const score = this.currentValue(team, p) + (this.roles[p] === this.roles[out] ? 10_000 : 0);
      if (score > bestScore) { best = p; bestScore = score; }
    }
    return best;
  }

  /**
   * Take a hurt player off — he takes no further part in the match. A libero
   * makes way for a spare named for the match, or with none (`inc` -1) for
   * the other libero alone, or none at all. Anyone else makes way by an
   * ordinary substitution if the rules allow one; if not, by the exceptional
   * substitution the rules keep for an injury — anyone on the bench but a
   * libero, and it uses none of the side's five. Whoever comes on also starts
   * the sets to come in his place.
   */
  injurySubstitute(team: 0 | 1, out: number, inc: number): { ok: boolean; reason?: string } {
    const t = this.teams[team];
    const inj = t.mustLeave.find((i) => i.p === out) ?? t.knocked.get(out);
    if (inj === undefined) return { ok: false, reason: 'He is not hurt.' };
    if (out === t.receptionLibero || out === t.defensiveLibero) {
      if (inc >= 0 && (!t.registeredLiberos.has(inc) || t.outForMatch.has(inc) || t.court.includes(inc) ||
        inc === t.receptionLibero || inc === t.defensiveLibero)) {
        return { ok: false, reason: 'Only a libero named for the match can take his place.' };
      }
      if (inc >= 0) t.assign(inc, Position.Libero);
      if (out === t.receptionLibero) {
        t.receptionLibero = inc >= 0 ? inc : t.defensiveLibero;
        if (inc < 0) t.defensiveLibero = -1;
      } else {
        t.defensiveLibero = inc;
      }
      if (t.liberoIdx === out) t.liberoIdx = t.receptionLibero;
    } else {
      const zone = t.court.indexOf(out);
      if (zone < 0) return { ok: false, reason: 'He is not on court.' };
      if (inc < 0 || !t.ratings.has(inc) || t.court.includes(inc) || t.outForMatch.has(inc)) {
        return { ok: false, reason: 'Pick someone from the bench to come on.' };
      }
      if (t.registeredLiberos.has(inc)) return { ok: false, reason: 'A libero named for the match cannot play in the six.' };
      if (this.substitutionError(team, out, inc) === null) {
        this.substitute(team, out, inc);
      } else {
        // The exceptional substitution: it costs none of the five.
        t.assign(inc, this.roleFor(team, out, inc));
        t.court[zone] = inc;
        if (t.setterIdx === out) {
          const pos = this.roles;
          t.setterIdx = pos[inc] === Position.Setter ? inc : Array.from(t.court).find((p) => pos[p] === Position.Setter) ?? inc;
        }
      }
      // He cannot come back, so nobody is tied to him.
      this.subPairing[team].delete(out);
      this.subPairing[team].delete(inc);
      const start = t.startLineup.indexOf(out);
      if (start >= 0) t.startLineup[start] = inc;
    }
    t.outForMatch.add(out);
    t.knocked.delete(out);
    const at = t.mustLeave.indexOf(inj);
    if (at >= 0) t.mustLeave.splice(at, 1);
    inj.off = true;
    inj.replacedBy = inc;
    return { ok: true };
  }

  /**
   * Who may come on for a hurt player — for a libero, a spare named for the
   * match; for anyone else, anyone on the bench but a libero — and whether it
   * would be the exceptional substitution, that costs none of the five.
   */
  injuryOptions(team: 0 | 1, out: number): Array<{ p: number; exceptional: boolean }> {
    const t = this.teams[team];
    const libero = out === t.receptionLibero || out === t.defensiveLibero;
    const options: Array<{ p: number; exceptional: boolean }> = [];
    for (const p of t.ratings.keys()) {
      if (t.court.includes(p) || t.outForMatch.has(p) || p === t.receptionLibero || p === t.defensiveLibero) continue;
      if (libero !== t.registeredLiberos.has(p)) continue;
      options.push({ p, exceptional: !libero && this.substitutionError(team, out, p) !== null });
    }
    return options;
  }

  /** The coach lets a player carry on with his knock — the engine stops waiting on him. */
  playOnWithKnock(team: 0 | 1, p: number): void {
    const inj = this.teams[team].knocked.get(p);
    if (inj !== undefined) this.teams[team].knockWeighed.add(inj);
  }

  /** A rally just played, against the match's best point and best play so far. */
  private weighHighlight(entry: RallyLogEntry, court: ReturnType<MatchSimulator['snapshot']>, sets: [number, number]): void {
    const best = this.best;
    if (best === null) return;
    const pressure = pressureOf(entry.scoreBefore, sets, this.setTarget, this.setsToWin);
    const rated = rateRally(entry.contacts, pressure, this.flair.float() * 0.5);
    const make = (kind: 'point' | 'play', r: NonNullable<typeof rated.point>): Highlight => {
      const players = [...court.homeCourt, ...court.awayCourt, court.homeLibero, court.awayLibero].filter((p) => p >= 0);
      return {
        kind, what: r.what, score: r.score, set: entry.set, scoreBefore: entry.scoreBefore, setsBefore: sets,
        setTarget: this.setTarget, serveTeam: entry.serveTeam, winner: entry.winner,
        homeCourt: court.homeCourt, awayCourt: court.awayCourt, homeLibero: court.homeLibero, awayLibero: court.awayLibero,
        roles: players.map((p) => [p, this.roles[p]]),
        contacts: entry.contacts, star: r.star, starTeam: r.starTeam, speed: r.speed, height: r.height,
        attacks: rated.attacks, digs: rated.digs, ...(entry.passers !== undefined ? { passers: entry.passers } : {}),
      };
    };
    if (rated.point !== null && rated.point.score > (best.point?.score ?? -Infinity)) best.point = make('point', rated.point);
    if (rated.play !== null && rated.play.score > (best.play?.score ?? -Infinity)) best.play = make('play', rated.play);
  }

  /** How fast a spike leaves the hand, km/h: the hitter's power and reach, the
   *  kind of attack — a quick is snapped, not swung — and a ball put away hit hardest. */
  private spikeSpeed(ar: PlayerMatchRatings, lane: number, kill: boolean, shot?: Shot): number | undefined {
    if (!this.recording) return undefined;
    // The soft ones: a tip pushed over, a roll shot looped, a ball played into the block.
    if (shot === 'tip' || shot === 'recycle') return Math.round(clamp(30 + this.flair.gaussian(0, 4), 20, 42));
    if (shot === 'roll') return Math.round(clamp(55 + this.flair.gaussian(0, 5), 42, 70));
    const kind = lane === AttackLane.QuickMiddle ? -10 : lane === AttackLane.SecondTempoOutside ? -6
      : lane === AttackLane.Pipe || lane === AttackLane.BackRowRight ? -3 : 0;
    const angle = shot === 'cut' ? 0.92 : 1;
    const v = (82 + kind + 0.4 * ar.attackPower * ar.fatigue + 0.12 * ar.spikeReachEdge + this.flair.gaussian(0, 4) + (kill ? 3 : 0)) * angle;
    // The women's game hits about a fifth slower.
    return Math.round(clamp(v, 60, 134) * (this.store.women ? WOMEN_BALL_SPEED : 1));
  }

  /**
   * Where an attack went, given how it ended. A power hitter mostly hits
   * through it — cross-court, down the line, between the blockers; a
   * technician cuts it short, tips and rolls it, and uses the block, wiping
   * the ball off its outside hand; a bad set means more soft shots; a quick
   * goes straight down; the back row hits deep. Rolled on the match's own
   * dice for what only shows, so it changes nothing about how the rally ends.
   */
  /** Where a shot came down, for the record — on the match's dice for what
   *  only shows, so it changes nothing about how the rally ends. */
  private landing(shot: Shot | undefined, source: AttackSource): Landing | undefined {
    if (!this.recording) return undefined;
    return landingFor(shot, hitterAcross(source), () => this.flair.float());
  }

  private pickShot(
    lane: number, outcome: 'kill' | 'dug' | 'blocked' | 'error', blockers: number, setQuality: number, ar: PlayerMatchRatings,
    call?: PlayCall,
    /** How well the defence covers each shot: a point goes where it doesn't, a dug ball where it does. */
    covered?: Map<Shot, number>,
  ): Shot | undefined {
    if (!this.recording) return undefined;
    const style = clamp((ar.attackControl - ar.attackPower) / 20, -1, 1);
    const bad = 1 - setQuality;
    let w: Partial<Record<Shot, number>>;
    if (outcome === 'error') w = { long: 4.5, wide: 3.5 + style, net: 1 + bad * 2 };
    else if (outcome === 'blocked') w = { cross: 4, line: 3, seam: 3 };
    // Off the slide the middle is out at the right pin, the block chasing: the line, short or deep, and the cut back.
    else if (call === 'slide') w = { line: 2.4, shortLine: 1.4, cut: 1.2, cross: 1, tip: 0.5 + bad };
    // Behind the setter, the back quick goes straight down or down the line.
    else if (call === 'backQuick') w = { quick: 2.5, line: 1.5, cut: 1.2, tip: 0.8 + bad };
    else if (lane === AttackLane.QuickMiddle) w = { quick: 6, cut: 2 + style, tip: 1 + bad * 2, seam: 1 };
    else if (lane === AttackLane.Pipe || lane === AttackLane.BackRowRight) {
      w = { deep: 4, cross: 2.5, seam: 2, line: 1.5, roll: 0.5 + bad };
    } else {
      w = {
        cross: 3.2 - style * 0.6, line: 2.2 - style * 0.3, shortLine: 0.9 + style * 0.4, cut: 1.3 + style * 0.6,
        tip: 0.5 + bad * 1.2 + style * 0.3,
        roll: 0.5 + bad + style * 0.3, seam: 1 - style * 0.2,
        // Off the block and out: only a ball put away, and the bigger the block the likelier.
        blockout: outcome === 'kill' && blockers >= 1 ? (0.5 + blockers * 0.55) * (1 + style * 0.5) : 0,
      };
    }
    if (covered !== undefined && (outcome === 'kill' || outcome === 'dug')) {
      for (const [shot, c] of covered) {
        const v = w[shot];
        if (v !== undefined) w[shot] = v * (outcome === 'kill' ? 1.1 - 0.5 * c : 0.6 + 0.6 * c);
      }
    }
    const entries = Object.entries(w).filter(([, v]) => (v ?? 0) > 0) as Array<[Shot, number]>;
    let r = this.flair.float() * entries.reduce((s, [, v]) => s + v, 0);
    for (const [shot, v] of entries) {
      r -= v;
      if (r <= 0) return shot;
    }
    return entries[entries.length - 1]?.[0];
  }

  /**
   * The play the setter calls for an attack in `lane`: for the middle, his
   * kind of quick — as instructed, or mixed: mostly the quick in front, the
   * slide, and the back quick off a good pass; for a pin hitter or the pipe,
   * now and then a combination off the middle — if there is a middle up front
   * to jump for the quick, and a pass good enough to run one off.
   */
  private callPlay(
    atk: TeamRuntime, lane: number, setQuality: number, plan: ZonePlan, middle: MiddleOption, setterFront: boolean,
  ): PlayCall | undefined {
    const rng = this.rng;
    if (lane === AttackLane.QuickMiddle) {
      if (middle === MiddleOption.Quick) return 'quick';
      if (middle === MiddleOption.Gap) return 'gap';
      // The slide runs behind a setter at the net — only then is the right side free.
      if (middle === MiddleOption.Slide) return setterFront ? 'slide' : 'quick';
      if (middle === MiddleOption.BackQuick) return setQuality >= 0.45 ? 'backQuick' : 'quick';
      const slide = setterFront ? 0.25 : 0;
      const back = setQuality >= 0.55 ? 0.2 : 0;
      const roll = rng.float() * (0.55 + slide + back);
      return roll < 0.55 ? 'quick' : roll < 0.55 + slide ? 'slide' : 'backQuick';
    }
    const pin = lane === AttackLane.OutsideHigh || lane === AttackLane.OppositeRight || lane === AttackLane.SecondTempoOutside;
    const rate = plan.combos ? COMBINATION_PROFILE[combinationsOf(atk.tactics)].rate : 0;
    if (rate > 0 && setQuality >= 0.55 && this.laneAttacker[AttackLane.QuickMiddle] >= 0 && rng.chance(rate)) {
      switch (lane) {
        case AttackLane.OutsideHigh: return rng.chance(0.55) ? 'x' : 'shoot';
        case AttackLane.SecondTempoOutside: return 'x';
        case AttackLane.OppositeRight: return rng.chance(0.6) ? 'tandem' : 'shoot';
        case AttackLane.Pipe: return 'pipeQuick';
        default: break;
      }
    }
    // The pins: a fast, flat set as instructed — or, left to the setter, off a set good enough for one.
    if (pin && (plan.pins === PinSet.Fast || (plan.pins === PinSet.Mixed && setQuality >= 0.62))) return 'fastSet';
    return undefined;
  }

  /**
   * The combination the coach picked for this rotation, if the setter runs it on this ball: off a pass
   * the zone's plan allows combinations from and good enough for one, as often as the side runs
   * combinations — a little more, the coach having picked it — with the middle at the net to jump as
   * the decoy and its hitter where it is hit from. Null: the setter's own choice, as ever.
   */
  private rotationPlay(
    atk: TeamRuntime, rotTac: RotationTactics, setQuality: number, plan: ZonePlan,
  ): { lane: number; call: PlayCall } | null {
    const play = rotTac.play ?? 'auto';
    if (play === 'auto' || !plan.combos || setQuality < 0.55) return null;
    const middle = this.laneAttacker[AttackLane.QuickMiddle];
    if (middle < 0) return null;
    const lane = PLAY_HITTER_LANE[play];
    if (play === 'pipe') {
      // The pipe from wherever the outside stands in the back row — zone 5, 6 or 1 — if the zone's plan has the pipe on.
      if (plan.backRow !== BackRowOption.Both && plan.backRow !== BackRowOption.Pipe) return null;
      const pos = this.roles;
      for (const z of [5, 4, 0]) {
        const p = effectivePlayerAt(atk.court, z, pos, atk.liberoIdx, atk.onServe);
        if (p >= 0 && pos[p] === Position.OutsideHitter) { this.laneAttacker[AttackLane.Pipe] = p; break; }
      }
    }
    const hitter = this.laneAttacker[lane];
    if (hitter < 0 || hitter === middle) return null;
    // Only the hitter the play is drawn for: the outside for the between, the up and down and the pipe; for the
    // scissors whoever attacks on the right — the opposite, or in P1 the outside who keeps his place in zone 2.
    const role = this.roles[hitter];
    if (play === 'scissors' ? role !== Position.Opposite && role !== Position.OutsideHitter : role !== Position.OutsideHitter) return null;
    // Picked for this rotation, it is run even by a side that runs no others.
    const runs = combinationsOf(atk.tactics);
    const rate = Math.min(0.7, COMBINATION_PROFILE[runs === Combinations.Off ? Combinations.Some : runs].rate * PICKED_PLAY_PULL);
    if (!this.rng.chance(rate)) return null;
    return { lane, call: ROTATION_PLAY_CALL[play] };
  }

  /** Who covers a hitter's recycled ball: the libero if he is on, else whoever is behind the hitter in the back row. */
  private coverFor(atk: TeamRuntime, attacker: number): number {
    const pos = this.roles;
    const setter = atk.settingIdx();
    for (const z of [5, 4, 0, 1, 2, 3]) {
      const p = effectivePlayerAt(atk.court, z, pos, atk.liberoIdx, atk.onServe);
      if (p >= 0 && p !== attacker && p !== setter) return p;
    }
    return attacker;
  }

  /** How high a spike is struck, m: the hitter's reach, less what a poor set
   *  and tired legs cost him — a quick is hit at the top of the jump. */
  private spikeHeight(ar: PlayerMatchRatings, lane: number, setQuality: number): number | undefined {
    if (!this.recording) return undefined;
    const reach = this.store.spikeReachCm[ar.idx] / 100;
    const loss = (lane === AttackLane.QuickMiddle ? 0.03 : 0.06) + (1 - setQuality) * 0.16 +
      (1 - ar.fatigue) * 0.25 + Math.abs(this.flair.gaussian(0, 0.04));
    return round2(clamp(reach - loss, reach - 0.5, reach));
  }

  /** How high a serve is struck, m: a jump server near the top of his jump,
   *  a float server at full stretch, his feet on the floor — off a jump float, a
   *  short hop up. */
  private serveHeight(sr: PlayerMatchRatings, style: ServeStyle): number | undefined {
    if (!this.recording) return undefined;
    const p = sr.idx;
    if (style === 'jump') return round2(this.store.spikeReachCm[p] / 100 - 0.14 - Math.abs(this.flair.gaussian(0, 0.06)));
    const hop = style === 'jumpFloat' ? 0.32 : 0;
    return round2((this.store.heightCm[p] * 1.33) / 100 + 0.04 + hop + this.flair.gaussian(0, 0.03));
  }

  /** How high a blocker's hands are when the ball meets them, m. */
  private blockHeightOf(def: TeamRuntime, blocker: number): number | undefined {
    if (!this.recording) return undefined;
    const reach = this.store.blockReachCm[blocker] / 100;
    return round2(reach - 0.03 - (1 - def.rate(blocker).fatigue) * 0.2 - Math.abs(this.flair.gaussian(0, 0.04)));
  }

  /** How fast a serve leaves the hand, km/h: a jump serve driven, a float pushed — off a jump, a little harder. */
  private serveSpeed(sr: PlayerMatchRatings, style: ServeStyle): number | undefined {
    if (!this.recording) return undefined;
    const v = style === 'jump' ? 78 + 0.45 * sr.serveJump + this.flair.gaussian(0, 4)
      : style === 'jumpFloat' ? 62 + 0.18 * serveRating(sr, style) + this.flair.gaussian(0, 3)
        : 58 + 0.15 * sr.serveFloat + this.flair.gaussian(0, 3);
    return Math.round(clamp(v, 50, 132) * (this.store.women ? WOMEN_BALL_SPEED : 1));
  }

  /** An engine-coached side's change between rallies, if one is warranted and the last has settled. */
  private coachRally(team: 0 | 1): void {
    if (this.totalRallies - this.lastAutoSub[team] < AUTO_SUB_COOLDOWN_RALLIES) return;
    const plan = this.suggestSubstitution(team);
    if (plan !== null && this.substitute(team, plan.outPlayerIdx, plan.inPlayerIdx).ok) {
      this.lastAutoSub[team] = this.totalRallies;
    }
  }

  /** An engine-coached side's team sheet for the set about to start. */
  private coachSetBreak(team: 0 | 1): void {
    const plan = this.suggestStartingLineup(team);
    if (plan === null) return;
    const t = this.teams[team];
    this.setStartingLineup(team, plan.lineup, t.receptionLibero, t.defensiveLibero);
  }

  private startIfNeeded(): void {
    if (this.started) return;
    this.started = true;
    const format = this.setup.format;
    this.setsToWin = format === MatchFormat.BestOf5 ? 3 : format === MatchFormat.BestOf3 ? 2 : 1;
    this.maxSets = format === MatchFormat.BestOf5 ? 5 : format === MatchFormat.BestOf3 ? 3 : 1;
    // Coin toss for first serve.
    // Drawn either way, so the rest of the match's draws come in the same order.
    const coin: 0 | 1 = this.rng.chance(0.5) ? 0 : 1;
    this.serving = this.setup.firstServe ?? coin;
    this.firstServer = this.serving;
    this.drawForm();
    for (const t of this.teams) {
      for (const p of [...t.startLineup, t.liberoIdx, t.defensiveLibero]) if (p >= 0) t.starters.add(p);
    }
    this.beginSet();
  }

  /** Each side's form for the night — the weaker one lifted for having nothing to lose. */
  private drawForm(): void {
    const gap = sideStrength(this.store, this.teams[0]) - sideStrength(this.store, this.teams[1]);
    const lift = Math.min(UNDERDOG_LIFT_MAX, (Math.abs(gap) / 100) * UNDERDOG_LIFT);
    for (let t = 0; t < 2; t++) {
      const underdog = t === 0 ? gap < 0 : gap > 0;
      this.teams[t].dayForm = clamp(this.rng.gaussian(underdog ? 1 + lift : 1, DAY_FORM_SD), 0.82, FORM_CAP);
    }
  }

  private beginSet(): void {
    this.teams[0].resetForSet();
    this.teams[1].resetForSet();
    for (const t of this.teams) {
      t.setTalk = 1;
      t.challenges = CHALLENGES_PER_SET;
    }
    for (const t of this.teams) t.setForm = clamp(this.rng.gaussian(1, SET_FORM_SD), 0.85, 1.15);
    const format = this.setup.format;
    const isDecider =
      (format === MatchFormat.BestOf5 && this.currentSet === 4) ||
      (format === MatchFormat.BestOf3 && this.currentSet === 2) ||
      format === MatchFormat.GoldenSet;
    this.setTarget = isDecider ? 15 : 25;
    this.subsUsedThisSet[0] = 0;
    this.subsUsedThisSet[1] = 0;
    this.subPairing[0].clear();
    this.subPairing[1].clear();
  }

  buildResult(): MatchResult {
    return {
      homeSets: this.teams[0].setsWon,
      awaySets: this.teams[1].setsWon,
      setScores: this.setScores,
      stats: { home: this.teams[0].stats, away: this.teams[1].stats },
      log: this.log,
      totalRallies: this.totalRallies,
      mvp: this.findMvp(),
      roles: new Map([...this.teams[0].ratings.keys(), ...this.teams[1].ratings.keys()]
        .map((p) => [p, this.roles[p] as Position])),
      starters: new Set([...this.teams[0].starters, ...this.teams[1].starters]),
      positionsPlayed: new Map([...this.teams[0].positionsPlayed, ...this.teams[1].positionsPlayed]),
      injuries: this.injuries,
      highlights: this.best !== null
        ? [this.best.point, this.best.play].filter((h): h is Highlight => h !== null)
        : undefined,
      ...(this.reel !== null ? { reel: this.reel.pick(this.findMvp()) } : {}),
      lastPoint: this.lastPointLost(),
    };
  }

  /** The last rally, if the losing side gave it away: a serve, a pass, an attack or a set that went wrong. */
  private lastPointLost(): MatchResult['lastPoint'] {
    const e = this.lastEntry;
    if (!this.matchOver || e === null || e.overturned === true) return undefined;
    const c = e.contacts[e.contacts.length - 1];
    if (c === undefined || c.team === e.winner) return undefined;
    const errs: ReadonlyArray<RallyContact['kind']> = ['serveError', 'receptionError', 'attackError', 'blocked', 'setError', 'digError'];
    return errs.includes(c.kind) ? { player: c.player, team: c.team, kind: c.kind } : undefined;
  }

  /**
   * Bring a bench player on for one currently on court, if the rules allow
   * it — the substitute must be part of the matchday squad, the outgoing
   * player must actually be on court, each side gets six substitutions per
   * set, and once a pair has swapped, only that pair may swap again (a
   * starter who comes off can only return for the player who replaced them,
   * never a different bench player). No libero re-entry rules are modelled.
   */
  substitute(
    team: 0 | 1,
    outPlayerIdx: number,
    inPlayerIdx: number,
    /** The position he comes on to play: the replaced player's, unless the change is of system. */
    role?: Position,
  ): { ok: boolean; reason?: string } {
    const error = this.substitutionError(team, outPlayerIdx, inPlayerIdx);
    if (error !== null) return { ok: false, reason: error };

    const t = this.teams[team];
    const zone = t.court.indexOf(outPlayerIdx);
    const pairing = this.subPairing[team];
    const requiredPartner = pairing.get(outPlayerIdx);
    t.assign(inPlayerIdx, role ?? this.roleFor(team, outPlayerIdx, inPlayerIdx));
    t.court[zone] = inPlayerIdx;
    if (t.setterIdx === outPlayerIdx) {
      // A setter off for someone who isn't one: in a 4-2 the other setter
      // runs the offence from here — failing one, whoever came on has to.
      const pos = this.roles;
      t.setterIdx = pos[inPlayerIdx] === Position.Setter
        ? inPlayerIdx
        : Array.from(t.court).find((p) => pos[p] === Position.Setter) ?? inPlayerIdx;
    }
    this.subsUsedThisSet[team]++;
    if (requiredPartner === undefined) {
      pairing.set(outPlayerIdx, inPlayerIdx);
      pairing.set(inPlayerIdx, outPlayerIdx);
    }
    return { ok: true };
  }

  /**
   * The position a substitute plays: the one the player he replaces was
   * playing — except the 4-2's change of system, an opposite on for a setter
   * or a setter back on for him, where each plays his own.
   */
  private roleFor(team: 0 | 1, out: number, inc: number): Position {
    const was = this.roles[out] as Position;
    const own = this.store.position[inc] as Position;
    const swap = (was === Position.Setter && own === Position.Opposite) || (was === Position.Opposite && own === Position.Setter);
    return this.teams[team].fourTwo && swap ? own : was;
  }

  /** A player who has picked up a strain: he plays on, well below himself. */
  strain(team: 0 | 1, p: number): void {
    const r = this.teams[team].ratings.get(p);
    if (r !== undefined) r.fatigue = Math.min(r.fatigue, 0.74);
  }

  /** The position a player is playing in this match. */
  roleOf(p: number): Position {
    return this.roles[p] as Position;
  }

  /** Why substitute() would refuse this swap, or null if it is legal. */
  private substitutionError(team: 0 | 1, outPlayerIdx: number, inPlayerIdx: number): string | null {
    const t = this.teams[team];
    if (!t.court.includes(outPlayerIdx)) return 'That player is not on court.';
    if (!t.ratings.has(inPlayerIdx)) return 'That player is not part of the squad.';
    if (t.court.includes(inPlayerIdx)) return 'That player is already on court.';
    if (t.registeredLiberos.has(inPlayerIdx)) return 'A libero named for the match cannot play in the six.';
    if (t.outForMatch.has(inPlayerIdx)) return 'He went off hurt, he takes no further part.';
    if (this.subsUsedThisSet[team] >= SUBS_PER_SET) return 'No substitutions left this set.';

    const pairing = this.subPairing[team];
    const requiredPartner = pairing.get(outPlayerIdx);
    if (requiredPartner !== undefined && requiredPartner !== inPlayerIdx) {
      return 'That player can only be replaced by whoever substituted for them.';
    }
    const inPartner = pairing.get(inPlayerIdx);
    if (inPartner !== undefined && inPartner !== outPlayerIdx) {
      return 'That player can only come back on for the player they swapped with.';
    }
    return null;
  }

  /** Why `inPlayerIdx` can't come on for `outPlayerIdx` right now — null if he can. */
  substitutionCheck(team: 0 | 1, outPlayerIdx: number, inPlayerIdx: number): string | null {
    return this.substitutionError(team, outPlayerIdx, inPlayerIdx);
  }

  subsRemaining(team: 0 | 1): number {
    return SUBS_PER_SET - this.subsUsedThisSet[team];
  }

  /**
   * Whoever this player has swapped with this set — the only one he may now come on or go off for —
   * or undefined if he hasn't been part of a substitution this set.
   */
  subPartnerOf(team: 0 | 1, p: number): number | undefined {
    return this.subPairing[team].get(p);
  }

  /**
   * The change a coach would make right now, or null if the six on court are
   * still the best available. Drives the AI side of a live match.
   *
   * A swap has to be warranted, not merely possible: the replacement must play
   * the same position — or, in a 4-2, be an opposite for a setter who has to
   * come off (see `crossShift()`) — and be clearly more effective *at this
   * moment*: a fresh reserve against a starter who is running on empty, or
   * anyone against a starter who is having a nightmare. The margin required
   * grows as the set's six substitutions get used up and while the set is
   * going well, and shrinks when it is slipping away.
   */
  suggestSubstitution(team: 0 | 1): SubstitutionPlan | null {
    this.startIfNeeded();
    if (this.matchOver || this.subsUsedThisSet[team] >= SUBS_PER_SET) return null;
    const t = this.teams[team];
    const lead = t.score - this.teams[1 - team].score;
    let margin = SUB_MARGIN + this.subsUsedThisSet[team] * SUB_MARGIN_PER_SUB_USED;
    if (lead <= -4) margin -= SUB_MARGIN_SCORE_SHIFT;
    else if (lead >= 4) margin += SUB_MARGIN_SCORE_SHIFT;

    const pairing = this.subPairing[team];
    let best: SubstitutionPlan | null = null;
    let bestExcess = 0;
    for (const out of t.court) {
      if (this.keptOn(team, out)) continue;
      const outValue = this.currentValue(team, out);
      for (const inc of t.ratings.keys()) {
        const shift = this.crossShift(team, out, inc, t.court);
        if (shift === null) continue;
        if (this.substitutionError(team, out, inc) !== null) continue;
        const needed = margin + shift + (pairing.get(out) === inc ? SUB_MARGIN_REVERSAL : 0);
        const excess = this.currentValue(team, inc) / Math.max(1, outValue) - 1 - needed;
        if (excess <= bestExcess) continue;
        bestExcess = excess;
        best = { outPlayerIdx: out, inPlayerIdx: inc, reason: this.reasonToReplace(team, out) };
      }
    }
    return best;
  }

  /**
   * The six a coach would hand in for the coming set, with the changes from
   * the last set's, or null to keep them. The same judgement as
   * suggestSubstitution() — like for like (in a 4-2, an opposite for a setter
   * too), a starter who is tiring or having a bad night makes way for someone
   * who would do better right now — but a
   * new line-up sheet costs no substitution, so the bar is lower; it is
   * higher after a set won (nobody changes a winning team) and lower after
   * one lost. Only meaningful at a set break, before the first serve.
   */
  suggestStartingLineup(team: 0 | 1): { lineup: number[]; changes: SubstitutionPlan[] } | null {
    this.startIfNeeded();
    const t = this.teams[team];
    if (this.matchOver || t.score !== 0 || this.teams[1 - team].score !== 0) return null;
    let margin = LINEUP_MARGIN;
    const last = this.setScores[this.setScores.length - 1];
    if (last !== undefined) {
      const wonIt = team === 0 ? last[0] > last[1] : last[1] > last[0];
      margin += wonIt ? LINEUP_MARGIN_SCORE_SHIFT : -LINEUP_MARGIN_SCORE_SHIFT;
    }

    const lineup = t.startLineup.slice();
    const changes: SubstitutionPlan[] = [];
    for (let slot = 0; slot < lineup.length; slot++) {
      const starter = lineup[slot];
      if (this.keptOn(team, starter)) continue;
      const starterValue = Math.max(1, this.currentValue(team, starter));
      let pick = -1;
      let pickExcess = 0;
      for (const p of t.ratings.keys()) {
        if (lineup.includes(p) || t.registeredLiberos.has(p) || t.outForMatch.has(p)) continue;
        const shift = this.crossShift(team, starter, p, lineup);
        if (shift === null) continue;
        const excess = this.currentValue(team, p) / starterValue - 1 - margin - shift;
        if (excess > pickExcess) { pick = p; pickExcess = excess; }
      }
      if (pick === -1) continue;
      lineup[slot] = pick;
      changes.push({ outPlayerIdx: starter, inPlayerIdx: pick, reason: this.reasonToReplace(team, starter) });
    }
    return changes.length > 0 ? { lineup, changes } : null;
  }

  /**
   * How far a coach's bar moves for `inc` taking `out`'s place in `six`, or
   * null if he wouldn't consider it. Like for like, not at all. Across
   * positions only in a 4-2, and only for a setter: an opposite on for one
   * who has to come off — tired, or having a bad night, not merely bettered —
   * so long as the other setter stays on to set (the side plays on as a 5-1);
   * and a setter back on for that opposite, restoring the 4-2.
   */
  private crossShift(team: 0 | 1, out: number, inc: number, six: ArrayLike<number>): number | null {
    const pos = this.roles;
    if (pos[inc] === pos[out]) return 0;
    if (!this.teams[team].fourTwo) return null;
    let setters = 0;
    for (let i = 0; i < six.length; i++) if (pos[six[i]] === Position.Setter) setters++;
    if (pos[out] === Position.Setter && pos[inc] === Position.Opposite) {
      return setters >= 2 && this.reasonToReplace(team, out) !== 'upgrade' ? SYSTEM_CHANGE_MARGIN : null;
    }
    if (pos[out] === Position.Opposite && pos[inc] === Position.Setter && setters < 2) return -SYSTEM_CHANGE_MARGIN;
    return null;
  }

  /** A player promised his games stays on, unless he is spent. */
  private keptOn(team: 0 | 1, p: number): boolean {
    const promised = this.teams[team].setup.promised;
    return promised !== undefined && promised.includes(p) && this.reasonToReplace(team, p) !== 'fatigue';
  }

  /** What a player is worth on court right now, as a coach sees it. */
  private currentValue(team: 0 | 1, playerIdx: number): number {
    const fit = this.fitness(team, playerIdx);
    return selectionScore(this.store, playerIdx) * fit.fatigue * fit.form;
  }

  /** Why a coach would take this player off: tiredness, a bad night, or simply someone better. */
  private reasonToReplace(team: 0 | 1, playerIdx: number): SubstitutionReason {
    const fit = this.fitness(team, playerIdx);
    const tiredness = 1 - fit.fatigue;
    const slump = 1 - fit.form;
    return tiredness > 0 && tiredness >= slump ? 'fatigue' : slump > 0 ? 'form' : 'upgrade';
  }

  /**
   * How much of their ability a player can bring to the court right now:
   * `fatigue` is their live condition once they are visibly tiring (a little
   * wear early on worries no coach), `form` a discount for a bad night on the
   * scoresheet — applied only once there are enough rallies to judge.
   */
  private fitness(team: 0 | 1, playerIdx: number): { fatigue: number; form: number } {
    const t = this.teams[team];
    const condition = t.rate(playerIdx).fatigue;
    const fatigue = condition <= TIRED_FATIGUE ? condition : 1;
    const s = t.stats.players.get(playerIdx);
    if (s === undefined || s.ralliesPlayed < FORM_MIN_RALLIES) return { fatigue, form: 1 };
    const rating = matchRating(
      s, this.roles[playerIdx] as Position, t.setsWon, this.teams[1 - team].setsWon,
    );
    const form = rating >= FORM_FLOOR ? 1 : Math.max(0.6, 1 - (FORM_FLOOR - rating) * FORM_PENALTY);
    return { fatigue, form };
  }

  /**
   * The libero who takes the court for the next rally: the reception libero
   * while the team is receiving serve, the defensive libero (if one is
   * registered) while it is serving.
   */
  private activeLibero(team: 0 | 1): number {
    const t = this.teams[team];
    return team === this.serving && t.defensiveLibero >= 0 ? t.defensiveLibero : t.receptionLibero;
  }

  /** Both of a team's libero roles. `defence` is -1 when only one libero is used. */
  liberos(team: 0 | 1): { reception: number; defence: number } {
    const t = this.teams[team];
    return { reception: t.receptionLibero, defence: t.defensiveLibero };
  }

  /**
   * Change who plays libero, between rallies. Libero replacements are
   * unlimited and never count against the substitution allowance, but only a
   * registered libero from the matchday squad may take the role. Naming the
   * player who currently holds the other role swaps the two roles over;
   * passing -1 for the defensive role goes back to a single libero.
   */
  setLibero(
    team: 0 | 1,
    role: 'reception' | 'defence',
    playerIdx: number,
  ): { ok: boolean; reason?: string } {
    const t = this.teams[team];
    if (role === 'defence' && playerIdx === -1) {
      t.defensiveLibero = -1;
      return { ok: true };
    }
    if (!t.ratings.has(playerIdx)) return { ok: false, reason: 'That player is not part of the squad.' };
    if (t.court.includes(playerIdx)) return { ok: false, reason: 'That player is already on court.' };
    if (t.outForMatch.has(playerIdx)) return { ok: false, reason: 'He went off hurt, he takes no further part.' };
    if (!t.registeredLiberos.has(playerIdx)) return { ok: false, reason: 'Only the two liberos named for the match can play libero.' };
    // Whoever is named libero plays libero, whatever he is by trade.
    t.assign(playerIdx, Position.Libero);

    if (role === 'reception') {
      if (playerIdx === t.defensiveLibero) t.defensiveLibero = t.receptionLibero;
      t.receptionLibero = playerIdx;
    } else {
      if (playerIdx === t.receptionLibero) {
        if (t.defensiveLibero < 0) return { ok: false, reason: 'Name another libero for reception first.' };
        t.receptionLibero = t.defensiveLibero;
      }
      t.defensiveLibero = playerIdx;
    }
    return { ok: true };
  }

  /** The six a team starts the current set with, in rotational order (index 0 in zone 1). */
  startingLineup(team: 0 | 1): number[] {
    return this.teams[team].startLineup.slice();
  }

  /**
   * Hand in the line-up sheet for the coming set: the six who start it, in
   * rotational order, and the libero(s). Allowed only before the set's first
   * serve. Anyone from the matchday squad may start, and it is not a
   * substitution — the set's five are all still to come. The new six also
   * start every later set until another sheet replaces it.
   */
  setStartingLineup(
    team: 0 | 1,
    lineup: readonly number[],
    libero: number,
    defensiveLibero = -1,
    /** How many rotations on from the sheet the side starts the set — absent: as it started the last. */
    startingRotation?: number,
  ): { ok: boolean; reason?: string } {
    this.startIfNeeded();
    const t = this.teams[team];
    if (this.matchOver) return { ok: false, reason: 'The match is over.' };
    if (t.score !== 0 || this.teams[1 - team].score !== 0) {
      return { ok: false, reason: 'The set is already under way.' };
    }
    if (lineup.length !== 6 || new Set(lineup).size !== 6) {
      return { ok: false, reason: 'Pick six different players to start the set.' };
    }
    if (lineup.some((p) => !t.ratings.has(p))) return { ok: false, reason: 'That player is not part of the squad.' };
    if (lineup.some((p) => t.registeredLiberos.has(p))) return { ok: false, reason: 'A libero named for the match cannot play in the six.' };
    if ([...lineup, libero, defensiveLibero].some((p) => t.outForMatch.has(p))) {
      return { ok: false, reason: 'He went off hurt, he takes no further part.' };
    }
    for (const l of [libero, defensiveLibero]) {
      if (l < 0) continue;
      if (!t.ratings.has(l)) return { ok: false, reason: 'That player is not part of the squad.' };
      if (lineup.includes(l)) return { ok: false, reason: 'A libero cannot also start in the six.' };
      if (!t.registeredLiberos.has(l)) return { ok: false, reason: 'Only the two liberos named for the match can play libero.' };
    }
    if (defensiveLibero >= 0 && (libero < 0 || defensiveLibero === libero)) {
      return { ok: false, reason: 'Name a different libero for reception first.' };
    }

    t.startLineup = lineup.slice();
    if (startingRotation !== undefined) t.startRotation = ((startingRotation % 6) + 6) % 6;
    t.receptionLibero = libero;
    t.defensiveLibero = defensiveLibero;
    t.takePositions(t.startLineup, libero, defensiveLibero);
    t.resetForSet();
    this.subsUsedThisSet[team] = 0;
    this.subPairing[team].clear();
    return { ok: true };
  }

  /** Running box-score state for a live viewer, e.g. to rate players mid-match. */
  liveStats(): { home: TeamMatchStats; away: TeamMatchStats; homeSets: number; awaySets: number } {
    return {
      home: this.teams[0].stats,
      away: this.teams[1].stats,
      homeSets: this.teams[0].setsWon,
      awaySets: this.teams[1].setsWon,
    };
  }

  /** The matchday squad's bench for this team — not currently on court. */
  benchFor(team: 0 | 1): number[] {
    const t = this.teams[team];
    return t.setup.bench.filter((p) => !t.court.includes(p));
  }

  /** Everyone a team named for the match — the six it started with, the liberos and the bench. */
  squadFor(team: 0 | 1): number[] {
    const s = this.teams[team].setup;
    return [...new Set([...s.lineup, s.libero, s.defensiveLibero ?? -1, ...s.bench])].filter((p) => p >= 0);
  }

  /** The liberos a team named for the match. */
  registeredLiberosOf(team: 0 | 1): number[] {
    return [...this.teams[team].registeredLiberos];
  }

  /**
   * Read-only snapshot for a live viewer to render after each step(). The
   * libero fields name whoever takes the court for the *next* rally, which is
   * what the viewer is about to animate. Taking the first snapshot also makes
   * the coin toss, so it already knows who serves first — the random draws
   * happen in exactly the same order either way.
   */
  snapshot(): {
    homeCourt: number[];
    awayCourt: number[];
    homeLibero: number;
    awayLibero: number;
    homeScore: number;
    awayScore: number;
    homeSets: number;
    awaySets: number;
    set: number;
    serving: 0 | 1;
    matchOver: boolean;
    homeRotation: number;
    awayRotation: number;
  } {
    this.startIfNeeded();
    return {
      homeRotation: this.teams[0].rotation(),
      awayRotation: this.teams[1].rotation(),
      homeCourt: Array.from(this.teams[0].court),
      awayCourt: Array.from(this.teams[1].court),
      homeLibero: this.activeLibero(0),
      awayLibero: this.activeLibero(1),
      homeScore: this.teams[0].score,
      awayScore: this.teams[1].score,
      homeSets: this.teams[0].setsWon,
      awaySets: this.teams[1].setsWon,
      set: this.currentSet,
      serving: this.serving,
      matchOver: this.matchOver,
    };
  }

  // ---- Rally --------------------------------------------------------------

  private playRally(serving: 0 | 1): RallyLogEntry {
    const receiving = (1 - serving) as 0 | 1;
    const srv = this.teams[serving];
    const rcv = this.teams[receiving];

    this.contacts = [];
    // Two-libero teams send the reception specialist on to pass and the
    // defensive one on to dig; with a single libero both calls return it.
    srv.liberoIdx = this.activeLibero(serving);
    rcv.liberoIdx = this.activeLibero(receiving);
    srv.onServe = true;
    rcv.onServe = false;
    const scoreBefore: [number, number] = [this.teams[0].score, this.teams[1].score];
    const srvRot = srv.rotation();
    const rcvRot = rcv.rotation();

    // Rotation bookkeeping, so the rotation screen can show where points leak.
    srv.stats.rotations[srvRot].serveRallies++;
    rcv.stats.rotations[rcvRot].receiveRallies++;

    this.applyPressure();

    const winner = this.resolveRally(serving);

    if (winner === serving) srv.stats.rotations[srvRot].servePointsWon++;
    else rcv.stats.rotations[rcvRot].sideOutsWon++;

    this.totalRallies++;
    // Logged sets aren't extra work: every attack already implies one.
    let touches = 0;
    for (const c of this.contacts) if (c.kind !== 'set') touches++;
    this.applyFatigue(touches || 4);

    const entry: RallyLogEntry = {
      set: this.currentSet,
      scoreBefore,
      serveTeam: serving,
      winner,
      homeRotation: this.teams[0].rotation(),
      awayRotation: this.teams[1].rotation(),
      contacts: this.contacts,
      homeWinProb: this.estimateWinProbability(),
    };
    if (this.rallyPassers !== null) entry.passers = this.rallyPassers;
    if (this.log) this.log.push(entry);
    return entry;
  }

  /** Runs one rally from the serve to the moment the ball is dead. */
  private resolveRally(serving: 0 | 1): 0 | 1 {
    const srv = this.teams[serving];
    const rcv = this.teams[1 - serving];
    const rng = this.rng;
    // A new rally: nobody has lined up to receive yet.
    this.rallyPassers = null;
    this.freedHitter = -1;
    this.extraPasser = -1;

    // ---- Serve ----
    const server = srv.court[0];
    const sr = srv.rate(server);
    const sStats = statsFor(srv.stats, server);
    sStats.servesTotal++;

    const profile = SERVE_PROFILE[srv.tactics.serve];
    const defProfile = DEFENSE_PROFILE[srv.tactics.defense];

    // Jump serves are more dangerous but less reliable; a jump float sits
    // between them and the standing float. A server serves as the coach told
    // him to — or, left to himself, with whichever weapon he is better at.
    const style = serveStyleFor(srv.tactics, server, sr);
    const rawPower = serveRating(sr, style) * SERVE_STYLE_POWER[style];
    const serveStrength =
      rawPower * profile.power * defProfile.servePressure * sr.fatigue * sr.confidence;
    // A side that doesn't know its tactic yet serves it, and passes, a little worse.
    const serveAccuracy = sr.serveAccuracy * profile.accuracy * (1 - UNFAMILIAR_SERVE * (1 - srv.familiar.serve));

    const aimed = srvRotTactics(srv) === ServeTarget.WeakestPasser || srvRotTactics(srv) === ServeTarget.Setter;
    const errorProb = clamp(
      0.20 - 0.0018 * serveAccuracy + 0.0012 * (serveStrength - 50) + SERVE_STYLE_RISK[style] + (aimed ? AIMING_ERROR : 0),
      0.015,
      0.34,
    );
    const speed = this.serveSpeed(sr, style);
    const height = this.serveHeight(sr, style);
    if (rng.chance(errorProb)) {
      sStats.serveErrors++;
      rcv.stats.opponentErrors++;
      this.push({ kind: 'serveError', team: serving, player: server, detail: style, speed, height });
      return (1 - serving) as 0 | 1;
    }
    this.push({ kind: 'serve', team: serving, player: server, detail: style, speed, height });

    // ---- Reception ----
    const receiver = this.pickReceiver(rcv, srv.tactics, srvRotTactics(srv));
    const rr = rcv.rate(receiver);
    const rStats = statsFor(rcv.stats, receiver);
    rStats.receptionsTotal++;

    // Two passers cover more court each, four less.
    // (Set by pickReceiver just above — read afresh, not as the rally began.)
    const line = this.rallyPassers as number[] | null;
    const lineUp = line === null ? 1 : line.length === 2 ? TWO_PASSER_EDGE : FOUR_PASSER_EDGE;
    // Where the coach has the line stand against this kind of serve — and a
    // float he has them take overhead is played with the fingers.
    const kind = serveKindOf(style);
    const plans = receivePlansOf(rcv.tactics);
    const overhead = kind === 'float' && plans.float.overhead === true;
    const recvSkill =
      (overhead ? overheadReception(rr.reception, rr.setting) : rr.reception) * rr.fatigue * rr.confidence *
      DEFENSE_PROFILE[rcv.tactics.defense].receptionBonus * (1 + PREP_EDGE * rcv.prep.reception) * lineUp *
      receiveFit(plans, kind) * (1 - UNFAMILIAR_SERVE * (1 - rcv.familiar.serve));
    // SERVE_EDGE is the inherent difficulty of handling a professional serve,
    // independent of who is hitting it. The wide contest scale keeps a single
    // serve/reception mismatch from swinging the pass grade to an extreme —
    // without it the grade distribution develops fat tails and the same match
    // produces both too many perfect passes and too many aces.
    // A side whose patterns are known is served where it hurts — no harder,
    // so no likelier to go long, just aimed better.
    const pressure = contest(serveStrength * (1 + READ_SERVE * rcv.read) + SERVE_EDGE, recvSkill, 26);

    // Ace chance rises sharply with serve pressure but never becomes routine.
    // The high exponent means only a genuinely dominant serve aces; ordinary
    // pressure produces a bad pass, which is a different and lesser reward.
    const aceProb = 0.012 + 0.07 * Math.pow(pressure, 2.6);
    if (rng.chance(aceProb)) {
      sStats.serveAces++;
      rStats.receptionErrors++;
      this.push({ kind: 'ace', team: serving, player: server, passer: receiver });
      return serving;
    }

    const q = clamp(rng.gaussian(1 - pressure, 0.18), 0, 1);
    const grade = gradeOf(q);
    if (grade === Grade.Error) {
      sStats.serveAces++;
      rStats.receptionErrors++;
      this.push({ kind: 'receptionError', team: (1 - serving) as 0 | 1, player: receiver });
      return serving;
    }
    if (grade === Grade.Perfect) rStats.receptionPerfect++;
    else if (grade === Grade.Positive) rStats.receptionPositive++;
    else rStats.receptionPoor++;

    this.push({
      kind: 'reception',
      team: (1 - serving) as 0 | 1,
      player: receiver,
      detail: GRADE_SYMBOL[grade],
      quality: q,
      ...(overhead ? { overhead: true } : {}),
    });

    // ---- Offense / transition loop ----
    let attacking = (1 - serving) as 0 | 1;
    let quality = q;
    // Widened deliberately: `grade` is narrowed to the non-error grades above,
    // but transition balls reassign this from the full range.
    let grd: Grade = grade;
    let transition = false;
    // Who played the ball first — the passer, then each digger — since he can't play it twice.
    let firstTouch = receiver;

    for (let contact = 0; contact < 24; contact++) {
      const outcome = this.resolveOffense(attacking, quality, grd, transition, firstTouch);
      if (outcome.point !== -1) return outcome.point as 0 | 1;
      // Ball was dug; the other side now attacks off a transition ball — or,
      // played off the block on purpose, it is back with the side that hit it.
      if (outcome.again !== true) attacking = (1 - attacking) as 0 | 1;
      quality = outcome.nextQuality;
      grd = gradeOf(quality);
      transition = true;
      firstTouch = outcome.toucher;
    }
    // Absurdly long rally: award to whoever is fresher.
    return this.freshestTeam();
  }

  /**
   * One offensive sequence: set, attack selection, block, dig.
   * Returns the winning team, or -1 with a transition ball quality.
   */
  private resolveOffense(
    attacking: 0 | 1,
    quality: number,
    grade: Grade,
    transition: boolean,
    firstTouch: number,
  ): { point: number; nextQuality: number; toucher: number; again?: boolean } {
    const atk = this.teams[attacking];
    const def = this.teams[1 - attacking];
    const rng = this.rng;
    const rotTac = atk.tactics.rotations[atk.rotation()];
    const tempo = TEMPO_PROFILE[atk.tactics.tempo];

    // ---- Setting ----
    const setter = this.secondTouch(atk, firstTouch, quality);
    const setRatings = atk.rate(setter);
    const setterStats = statsFor(atk.stats, setter);

    // ---- The setter's second ball ----
    const setterAt = atk.court.indexOf(setter);
    if (this.roles[setter] === Position.Setter && setterAt >= 1 && setterAt <= 3 && quality >= DUMP_PASS &&
      rng.chance(DUMP_RATE * (0.45 + setRatings.attackControl / 100) * (transition ? 0.6 : 1))) {
      return this.setterDump(atk, def, attacking, setter, setRatings);
    }

    // The libero inside the 3 m line may not set the ball overhead for an attack
    // above the net: he bumps it — or, the ball by the line, takes off behind it
    // and sets it in the air. A ball beyond the line he sets as he likes.
    const hand = this.roles[setter] === Position.Libero ? liberoSet(quality, rng) : null;

    // A setter's job is to convert whatever pass they get into a hittable ball.
    // Good setters lose less off a poor pass, which is precisely their value.
    // A bump set is a passer's touch, not a setter's.
    const setSkill = (hand === 'bump' ? setRatings.reception * 0.6 + setRatings.setting * 0.4 : setRatings.setting) *
      setRatings.fatigue * setRatings.confidence;
    const setQuality = clamp(
      quality * 0.55 + (setSkill / 100) * 0.45 + rng.gaussian(0, 0.07) - (transition ? 0.06 : 0) -
        (hand === 'bump' ? BUMP_SET : hand === 'jump' ? JUMP_SET : 0) -
        // An attack the side doesn't know yet is run a little less sharply.
        UNFAMILIAR_SET * (1 - atk.familiar.attack),
      0,
      1,
    );
    const how = hand !== null ? { detail: hand } : {};

    const setErrorProb = clamp(0.012 - (setSkill - 55) * 0.00018 + (1 - quality) * 0.02, 0.002, 0.06) *
      (hand === 'bump' ? 1.3 : hand === 'jump' ? 1.15 : 1);
    if (rng.chance(setErrorProb * tempo.executionDifficulty)) {
      setterStats.setErrors++;
      this.push({ kind: 'setError', team: attacking, player: setter, ...how });
      return { point: 1 - attacking, nextQuality: 0, toucher: -1 };
    }
    setterStats.setsMade++;
    this.push({ kind: 'set', team: attacking, player: setter, ...how });

    // ---- Attack lane selection ----
    // What the setter may run depends on where the pass came down, and the coach's plan for that zone.
    // Off a bump set, nothing fast: no quick, no combination — a high ball to the pins.
    const zonePlan = zonePlansOf(atk.tactics)[passZone(quality)];
    const plan: ZonePlan = hand === 'bump'
      ? { ...zonePlan, middle: MiddleOption.None, middleBack: MiddleOption.None, combos: false, pins: PinSet.High }
      : zonePlan;
    // The setter setting it from the net (zones 2-4, P2-P4) leaves the right
    // side free behind him — for the slide. Not anyone else who has to set it.
    const setterZone = atk.court.indexOf(setter);
    const setterFront = this.roles[setter] === Position.Setter && setterZone >= 1 && setterZone <= 3;
    const middle = middleOptionFor(plan, setterFront);
    const chosen = this.chooseLane(atk, grade, rotTac, setQuality, setter, plan, middle);
    // The combination the coach picked for this rotation, run off a pass good enough for it.
    const planned = chosen === -1 ? null : this.rotationPlay(atk, rotTac, setQuality, plan);
    const lane = planned?.lane ?? chosen;
    if (lane === -1) {
      // No attacker available: send a free ball over and concede the initiative.
      this.push({ kind: 'freeball', team: attacking, player: setter });
      return { point: -1, nextQuality: 0.86, toucher: -1 };
    }
    const attacker = this.laneAttacker[lane];
    const ar = atk.rate(attacker);
    const aStats = statsFor(atk.stats, attacker);

    // ---- The play called ----
    // The middle hits the quick in front, the back quick or the slide; a pin
    // attack off a good pass may be run as a combination, the middle jumping
    // for the quick as the decoy. A combination beats the block if the side
    // has rehearsed it; if not, the timing goes, and the ball is hit off a
    // worse set.
    const call = planned?.call ?? this.callPlay(atk, lane, setQuality, plan, middle, setterFront);
    const combo = isCombination(call);
    const decoy = combo ? this.laneAttacker[AttackLane.QuickMiddle] : -1;
    const rehearsed = atk.prep.combinations ?? 0;
    const timing = combo ? 0.07 : call === 'slide' ? 0.04 : call === 'backQuick' ? 0.03 : 0;
    // A hitter who knows his setter is on the ball, a little more so on the quick, which is all timing.
    const chem = atk.chemistry(atk.settingIdx(), attacker);
    const understanding = CHEMISTRY_SET * (chem - 0.5) * (lane === AttackLane.QuickMiddle ? 1.5 : 1);
    const setOnIt = clamp(setQuality - timing * (1 - rehearsed) + understanding, 0, 1);

    // ---- Out of system: a free ball ----
    if (!combo && setOnIt < FREE_BALL_SET &&
      rng.chance(((FREE_BALL_SET - setOnIt) / FREE_BALL_SET) * FREE_BALL_RATE * (0.5 + ar.composure / 200))) {
      this.push({ kind: 'freeball', team: attacking, player: attacker, detail: LANE_NAMES[lane] });
      return { point: -1, nextQuality: clamp(rng.gaussian(FREE_BALL_PASS, 0.08), 0.55, 0.95), toucher: -1 };
    }
    aStats.attacksTotal++;

    // ---- Attack strength ----
    let attackBase: number;
    switch (lane) {
      case AttackLane.QuickMiddle:
        // A slide is swung at, not snapped: power counts as well as timing.
        attackBase = call === 'slide' ? ar.quickAttack * 0.65 + ar.attackPower * 0.35 : ar.quickAttack;
        break;
      case AttackLane.Pipe:
        attackBase = ar.pipeAttack;
        break;
      case AttackLane.BackRowRight:
        attackBase = ar.backRowAttack;
        break;
      case AttackLane.SecondTempoOutside:
        attackBase = ar.attackPower * 0.45 + ar.attackControl * 0.55;
        break;
      default:
        attackBase = ar.attackPower * 0.62 + ar.attackControl * 0.38;
    }
    // A left-hander on the right side takes the set without it crossing his
    // body, and swings at the line the block finds hardest to close.
    if (ar.leftHanded && (lane === AttackLane.OppositeRight || lane === AttackLane.BackRowRight)) attackBase *= LEFTY_EDGE;
    // Off the pass: an outside spared the serve gets to the ball fresh; an
    // opposite who has just passed it gets there late.
    const firstBall = transition ? 1
      : attacker === this.freedHitter ? FREED_HITTER_EDGE
        : attacker === this.extraPasser && attacker === firstTouch ? PASSED_IT_COST : 1;
    const attackRating =
      firstBall * attackBase * ar.fatigue * ar.confidence * (0.82 + 0.28 * setOnIt) *
      (1 + OFF_HAND_EDGE * (ar.offHand - OFF_HAND_TYPICAL) * (1 - setOnIt)) *
      (transition ? 1 + PREP_EDGE * atk.prep.transition : 1) *
      (combo ? 1 + COMBO_EDGE * rehearsed : 1) +
      rng.gaussian(0, (1 - ar.consistency) * 9);
    const height = this.spikeHeight(ar, lane, setOnIt);

    // ---- Block ----
    // The decoy takes a blocker with him; a slide runs away from the block, a
    // back quick goes up where the middle blocker isn't looking.
    let blockCount = combo
      ? Math.max(1, this.blockersFor(lane, grade, def, rotTac, transition) - 1)
      : this.blockersFor(lane, grade, def, rotTac, transition);
    // The coach's plan against this attack: how many go up, and which shot the block takes away.
    const target = blockTargetOf(lane);
    const bp = target !== null ? blockPlansOf(def.tactics)[target] : null;
    if (bp !== null && blockCount > 0) {
      if (bp.numbers === BlockNumbers.Single) blockCount = 1;
      else if (bp.numbers === BlockNumbers.Triple && blockCount < 3 && rng.chance(transition ? 0.35 : 0.6)) blockCount++;
    }
    // However good the plan, the block can get it wrong: the middle late across
    // to the pin — a fast set, a decoy, tired legs — or the block reading the
    // hitter wrong and shutting the shot he wasn't going to hit.
    let lateMiddle = false;
    let misread = false;
    if (target !== null && blockCount >= 2) {
      const mid = def.rate(def.court[2]);
      const pLate = clamp(
        0.08 + tempo.blockDelay * 0.5 + (combo ? 0.12 : 0) + (call === 'fastSet' ? 0.08 : 0) +
          (1 - mid.fatigue) * 0.6 - (mid.block - 50) / 500,
        0.03,
        0.35,
      );
      if (rng.chance(pLate)) {
        lateMiddle = true;
        blockCount--;
      }
    }
    // How far the block leans onto the line (+) or the cross (-): a preset all the way, a block the coach dragged as far as he put it.
    let lean = bp !== null && target !== null ? blockLean(bp, target) : 0;
    if (target !== null && blockCount > 0) {
      const lead = def.rate(this.pickBlocker(def, lane));
      const pMis = clamp(0.06 + (combo ? 0.06 : 0) + tempo.blockDelay * 0.2 - (lead.block - 50) / 600 - (lead.concentration - 50) / 800, 0.02, 0.2);
      if (rng.chance(pMis)) {
        misread = true;
        if (Math.abs(lean) >= 0.2) lean = -lean;
      }
    }
    // A block on the shot the hitter favours closes it; on the other one, it leaves him the court.
    // His favourite: the line for a hitter of control, the cross for one of power.
    const favours = clamp((ar.attackControl - ar.attackPower) / 20, -1, 1);
    const onHisShot = lean * favours;
    // Blockers dragged too far apart leave a seam between their hands; too close, they are in each other's way.
    const gap = bp !== null && blockCount >= 2 ? blockGap(bp) : 0.72;
    const spacing = gap > 0.9 ? Math.max(0.7, 1 - 0.35 * (gap - 0.9)) : gap < 0.5 ? 1 - 0.3 * (0.5 - gap) : 1;
    const planEdge = (1 + FOCUS_BLOCK * onHisShot) * spacing * (misread ? MISREAD_BLOCK : 1) * (lateMiddle ? LATE_MIDDLE_BLOCK : 1);
    const high = call === undefined && (lane === AttackLane.OutsideHigh || lane === AttackLane.OppositeRight);
    const beaten = combo ? 0.86 - COMBO_BLOCK_EDGE * rehearsed + 0.1 * atk.read : call === 'slide' ? 0.9 : call === 'backQuick' ? 0.95
      : call === 'fastSet' ? FAST_SET_BLOCK : high ? HIGH_BALL_BLOCK : 1;
    // A block that knows the attack's patterns is there before the ball.
    // One committed to the quick goes up with the middle, not after him: far less late, and the ball he
    // can't stop comes off slower, or where the defence is waiting.
    const committed = lane === AttackLane.QuickMiddle &&
      def.tactics.rotations[def.rotation()].blockAssignment === BlockAssignment.CommitMiddle;
    const blockRating =
      this.blockStrength(def, lane, blockCount) * (1 - tempo.blockDelay * (committed ? COMMIT_DELAY : 1)) * def.edge * (1 + READ_BLOCK * atk.read) *
      (1 + PREP_EDGE * def.prep.block) * beaten * planEdge * (1 - UNFAMILIAR_DEFENCE * (1 - def.familiar.defence));

    // ---- Dig ----
    // Where the coach has the defence stand against an attack from this side,
    // against where the shots from there come down.
    const source = sourceOf(lane);
    const layout = defenceLayoutsOf(def.tactics)[source];
    const digRating =
      this.digStrength(def) * DEFENSE_PROFILE[def.tactics.defense].digCoverage * def.edge * (1 + READ_DIG * atk.read) *
      coverEdge(layout, source, clamp((ar.attackControl - ar.attackPower) / 20, -1, 1)) *
      (target === null ? 1 : 1 + CLOSE_COURT * (blockCount - 2)) *
      (bp?.numbers === BlockNumbers.Triple ? TRIPLE_DIG : 1) *
      (committed ? COMMIT_DIG : 1) *
      (1 - UNFAMILIAR_DEFENCE * (1 - def.familiar.defence));
    const covered = this.recording ? coverage(layout, source) : undefined;

    // ---- Outcome ----
    // Blocked balls and attack errors are resolved first; whatever probability
    // is left over is split between a kill and a dug ball.
    const blockEdge = blockRating - attackRating;
    const pBlocked = clamp(0.03 + 0.09 * contest(blockEdge, 0, 16), 0.005, 0.30);

    const controlFactor = (ar.attackControl * ar.fatigue) / 100;
    const pError = clamp(
      (0.145 - controlFactor * 0.09) * tempo.executionDifficulty * (transition ? 1.12 : 1) *
        (combo ? 1.12 - 0.12 * rehearsed : call === 'slide' ? 1.06 : call === 'fastSet' ? FAST_SET_ERROR : high ? HIGH_BALL_ERROR : 1) +
        (1 - setOnIt) * 0.05,
      0.02,
      0.30,
    );
    // What every contact of this attack says about it.
    const tags = {
      play: call, decoy: decoy >= 0 ? decoy : undefined,
      pipe: planned !== null && call === 'pipeQuick' ? rotTac.pipeBall ?? 'middle' : undefined,
      blockers: blockCount,
      ...(target !== null ? { blockFocus: lean > 0.33 ? 'line' as const : lean < -0.33 ? 'cross' as const : 'read' as const } : {}),
      ...(lateMiddle ? { lateMiddle: true } : {}),
      ...(misread ? { misread: true } : {}),
    };

    const remaining = Math.max(0.05, 1 - pBlocked - pError);
    const pKillGivenLive = contest(attackRating + ATTACK_DEFENCE_BALANCE, digRating, 16);
    const pKill = remaining * pKillGivenLive;

    // ---- Recycle ----
    // Up against a big block on a ball he can't hit through it, a hitter with
    // the touch for it plays it softly into the block instead: it drops back on
    // his own side, his team-mates cover it, and they build the attack again.
    if (lane !== AttackLane.QuickMiddle && blockCount >= 2 && pBlocked + pError > pKill * RECYCLE_WHEN &&
      rng.chance(RECYCLE_RATE * (ar.attackControl / 100))) {
      this.push({
        kind: 'attack', team: attacking, player: attacker, detail: LANE_NAMES[lane], shot: 'recycle',
        speed: this.spikeSpeed(ar, lane, false, 'recycle'), height, ...tags,
      });
      const blocker = this.pickBlocker(def, lane);
      statsFor(def.stats, blocker).blockTouches++;
      this.push({ kind: 'blockTouch', team: (1 - attacking) as 0 | 1, player: blocker, height: this.blockHeightOf(def, blocker) });
      const cover = this.coverFor(atk, attacker);
      const coverQuality = clamp(rng.gaussian(0.62, 0.14), 0.2, 0.92);
      this.push({ kind: 'dig', team: attacking, player: cover, quality: coverQuality, shot: 'recycle' });
      return { point: -1, nextQuality: coverQuality, toucher: cover, again: true };
    }

    const roll = rng.float();
    if (roll < pBlocked) {
      aStats.attackBlocked++;
      const blocker = this.pickBlocker(def, lane);
      statsFor(def.stats, blocker).blockPoints++;
      const shot = this.pickShot(lane, 'blocked', blockCount, setOnIt, ar, call, covered);
      this.push({
        ...tags, kind: 'blocked', team: attacking, player: attacker, detail: LANE_NAMES[lane], shot,
        speed: this.spikeSpeed(ar, lane, false, shot), height, by: blocker, blockHeight: this.blockHeightOf(def, blocker),
      });
      return { point: 1 - attacking, nextQuality: 0, toucher: -1 };
    }
    if (roll < pBlocked + pError) {
      aStats.attackErrors++;
      def.stats.opponentErrors++;
      const shot = this.pickShot(lane, 'error', blockCount, setOnIt, ar, call, covered);
      this.push({
        ...tags, kind: 'attackError', team: attacking, player: attacker, detail: LANE_NAMES[lane], shot,
        speed: this.spikeSpeed(ar, lane, false, shot), height, land: this.landing(shot, source),
      });
      return { point: 1 - attacking, nextQuality: 0, toucher: -1 };
    }
    if (roll < pBlocked + pError + pKill) {
      aStats.attackKills++;
      setterStats.setAssists++;
      const shot = this.pickShot(lane, 'kill', blockCount, setOnIt, ar, call, covered);
      this.push({
        ...tags, kind: 'kill', team: attacking, player: attacker, detail: LANE_NAMES[lane], shot,
        speed: this.spikeSpeed(ar, lane, true, shot), height, land: this.landing(shot, source),
      });
      return { point: attacking, nextQuality: 0, toucher: -1 };
    }

    // ---- Dug: the rally continues ----
    const shot = this.pickShot(lane, 'dug', blockCount, setOnIt, ar, call, covered);
    this.push({
      ...tags, kind: 'attack', team: attacking, player: attacker, detail: LANE_NAMES[lane], shot,
      speed: this.spikeSpeed(ar, lane, false, shot), height, land: this.landing(shot, source),
    });
    const digger = this.pickDigger(def);
    const dr = def.rate(digger);
    statsFor(def.stats, digger).digsTotal++;

    // A block touch slows the ball down and makes the dig cleaner.
    const touched = rng.chance(0.28);
    if (touched) {
      const blocker = this.pickBlocker(def, lane);
      statsFor(def.stats, blocker).blockTouches++;
      this.push({ kind: 'blockTouch', team: (1 - attacking) as 0 | 1, player: blocker, height: this.blockHeightOf(def, blocker) });
    }
    // Transition balls are messier than serve reception, so the ceiling is lower.
    const transitionEdge = bp?.numbers === BlockNumbers.Single ? SINGLE_TRANSITION : bp?.numbers === BlockNumbers.Triple ? TRIPLE_TRANSITION : 0;
    const digQuality = clamp(
      rng.gaussian(0.30 + (dr.dig / 100) * 0.34 + (touched ? 0.08 : 0) + transitionEdge, 0.17),
      0.05,
      0.95,
    );
    this.push({ kind: 'dig', team: (1 - attacking) as 0 | 1, player: digger, quality: digQuality });
    return { point: -1, nextQuality: digQuality, toucher: digger };
  }

  /**
   * The setter attacks the second ball himself. A middle watching him is
   * there for it — a block, or a touch that lets it be dug; one who went with
   * a hitter isn't, and it drops.
   */
  private setterDump(
    atk: TeamRuntime,
    def: TeamRuntime,
    attacking: 0 | 1,
    setter: number,
    sr: PlayerMatchRatings,
  ): { point: number; nextQuality: number; toucher: number } {
    const rng = this.rng;
    const stats = statsFor(atk.stats, setter);
    stats.attacksTotal++;
    // The blocker across the net from him — their left side, facing the setter at the right.
    const blocker = this.pickBlocker(def, AttackLane.OppositeRight);
    const br = def.rate(blocker);
    const read = clamp(0.2 + (br.block - 50) / 250 + (br.concentration - 50) / 500 + READ_BLOCK * atk.read, 0.08, 0.45);
    const pError = clamp(0.09 - (sr.attackControl - 50) / 900, 0.03, 0.12);
    const pBlocked = read * 0.32;
    const pKill = (1 - pError - pBlocked) * clamp(0.6 - read * 0.6 + (sr.attackControl - 50) / 300, 0.25, 0.75);
    const shot: Shot = rng.chance(0.65) ? 'tip' : 'roll';
    const source: AttackSource = 'opp';
    const tags = { detail: SECOND_BALL, shot, speed: this.spikeSpeed(sr, AttackLane.OppositeRight, false, shot), height: this.dumpHeight(setter) };
    const roll = rng.float();
    if (roll < pBlocked) {
      stats.attackBlocked++;
      statsFor(def.stats, blocker).blockPoints++;
      this.push({ ...tags, kind: 'blocked', team: attacking, player: setter, by: blocker, blockers: 1, blockHeight: this.blockHeightOf(def, blocker) });
      return { point: 1 - attacking, nextQuality: 0, toucher: -1 };
    }
    if (roll < pBlocked + pError) {
      stats.attackErrors++;
      def.stats.opponentErrors++;
      this.push({ ...tags, kind: 'attackError', team: attacking, player: setter, shot: 'net' });
      return { point: 1 - attacking, nextQuality: 0, toucher: -1 };
    }
    if (roll < pBlocked + pError + pKill) {
      stats.attackKills++;
      this.push({ ...tags, kind: 'kill', team: attacking, player: setter, blockers: 0, land: this.landing(shot, source) });
      return { point: attacking, nextQuality: 0, toucher: -1 };
    }
    // Read and dug — a soft ball, easy enough to play.
    this.push({ ...tags, kind: 'attack', team: attacking, player: setter, blockers: 0, land: this.landing(shot, source) });
    const digger = this.pickDigger(def);
    statsFor(def.stats, digger).digsTotal++;
    const q = clamp(rng.gaussian(0.5 + (def.rate(digger).dig / 100) * 0.25, 0.14), 0.15, 0.95);
    this.push({ kind: 'dig', team: (1 - attacking) as 0 | 1, player: digger, quality: q });
    return { point: -1, nextQuality: q, toucher: digger };
  }

  /** How high the setter plays his second ball, m: at the top of his reach, on the jump. */
  private dumpHeight(setter: number): number | undefined {
    if (!this.recording) return undefined;
    return round2(this.store.spikeReachCm[setter] / 100 - 0.12);
  }

  // ---- Selection helpers --------------------------------------------------

  /**
   * Who takes the second ball. The setter — unless he played the first one:
   * then, in a 4-2, the other setter; in a 5-1, the libero. And on a ball
   * passed or dug well off the net he may not get there at all: the libero
   * goes for it instead. Failing a libero on court, the right-side hitter or
   * whoever else is free.
   */
  private secondTouch(atk: TeamRuntime, firstTouch: number, quality: number): number {
    const setter = atk.settingIdx();
    const pos = this.roles;
    const onCourt: number[] = [];
    for (let z = 0; z < 6; z++) onCourt.push(effectivePlayerAt(atk.court, z, pos, atk.liberoIdx, atk.onServe));
    const free = (p: number): boolean => p >= 0 && p !== firstTouch && onCourt.includes(p);
    const libero = free(atk.liberoIdx) ? atk.liberoIdx : -1;

    if (setter === firstTouch) {
      if (atk.fourTwo) {
        const other = onCourt.find((p) => pos[p] === Position.Setter && free(p));
        if (other !== undefined) return other;
      }
      if (libero >= 0) return libero;
      return onCourt.find((p) => pos[p] === Position.Opposite && free(p))
        ?? onCourt.find((p) => free(p)) ?? setter;
    }
    // A ball well off the net: the setter can't always reach it, and the libero takes it.
    if (quality < BAD_BALL && libero >= 0 && this.rng.chance(BAD_BALL_LIBERO)) return libero;
    return setter;
  }

  /**
   * Choose which receiver the serve is aimed at.
   *
   * Serving a weak passer is one of the highest-leverage instructions a coach
   * gives, so the tactic has to actually change who touches the ball.
   */
  private pickReceiver(rcv: TeamRuntime, srvTactics: TeamTactics, rotTac: ServeTarget): number {
    let n = receptionUnit(rcv.court, this.roles, rcv.liberoIdx, this.recvUnit);
    if (n === 0) return rcv.court[0];
    n = this.lineUpPassers(rcv, n);

    const target = rotTac !== ServeTarget.Auto ? rotTac : autoTarget(srvTactics);

    if (target === ServeTarget.WeakestPasser) {
      let worst = this.recvUnit[0];
      let worstScore = Infinity;
      for (let i = 0; i < n; i++) {
        const s = rcv.rate(this.recvUnit[i]).reception;
        if (s < worstScore) {
          worstScore = s;
          worst = this.recvUnit[i];
        }
      }
      // Even a targeted serve misses its man sometimes — and the passers
      // beside him close up to take what they can of it.
      return this.rng.chance(AIMED_AT_PASSER) ? worst : this.recvUnit[this.rng.int(0, n - 1)];
    }

    if (target === ServeTarget.Setter) {
      // Serving the setter disrupts the offense but they are usually hidden.
      return this.rng.chance(AIMED_AT_SETTER) ? rcv.settingIdx() : this.recvUnit[this.rng.int(0, n - 1)];
    }

    if (target === ServeTarget.BestAttacker) {
      let best = this.recvUnit[0];
      let bestScore = -Infinity;
      for (let i = 0; i < n; i++) {
        const s = rcv.rate(this.recvUnit[i]).attackPower;
        if (s > bestScore) {
          bestScore = s;
          best = this.recvUnit[i];
        }
      }
      return this.rng.chance(0.7) ? best : this.recvUnit[this.rng.int(0, n - 1)];
    }

    return this.recvUnit[this.rng.int(0, n - 1)];
  }

  /**
   * The receive line as the coach set it for this rotation: the usual three;
   * two, the weaker-passing outside hidden from the serve; or four, the
   * opposite on court passing as well. Returns how many are in the line.
   */
  private lineUpPassers(rcv: TeamRuntime, n: number): number {
    this.freedHitter = -1;
    this.extraPasser = -1;
    this.rallyPassers = null;
    const form = rcv.tactics.rotations[rcv.rotation()]?.receivers ?? 3;
    if (form === 3 || n !== 3) return n;
    const unit = this.recvUnit;
    if (form === 2) {
      // Only a line with the libero in it can do without an outside.
      if (rcv.liberoIdx < 0 || !unit.slice(0, 3).includes(rcv.liberoIdx)) return n;
      let hide = -1;
      for (let i = 0; i < 3; i++) {
        if (unit[i] === rcv.liberoIdx) continue;
        if (hide < 0 || rcv.rate(unit[i]).reception < rcv.rate(unit[hide]).reception) hide = i;
      }
      this.freedHitter = unit[hide];
      unit.splice(hide, 1);
      unit.push(0);
      this.rallyPassers = unit.slice(0, 2);
      return 2;
    }
    // Four: the opposite comes into the line.
    for (let z = 0; z < 6; z++) {
      const p = effectivePlayerAt(rcv.court, z, this.roles, rcv.liberoIdx, false);
      if (this.roles[p] !== Position.Opposite || unit.slice(0, 3).includes(p)) continue;
      unit[3] = p;
      this.extraPasser = p;
      this.rallyPassers = unit.slice(0, 4);
      return 4;
    }
    return n;
  }

  /**
   * Pick the attack lane.
   *
   * This is where the 5-1 system produces its characteristic rotation swings.
   * When the setter is front row only two attackers are available, so those
   * three rotations are structurally weaker — exactly the pattern a real
   * coach sees in their rotation report.
   *
   * Receiving with the setter in zone 1 and an outside hitter in zone 2, a
   * side doesn't switch: the outside passing from the right is too far from
   * the left to get there, so he attacks on the right — and whoever is in
   * zone 4, the opposite in a 5-1, the other setter in a 4-2, on the left —
   * and they stay that way until the side wins the point. A 5-1 is there in
   * P1; a 4-2 twice round, once for each of its outsides. The lane is where
   * he hits from, his share of the sets his own.
   */
  private chooseLane(
    atk: TeamRuntime,
    grade: Grade,
    rotTac: { preferredAttacker: Position | -1; setterTempoBias: number; transitionBackRow: number },
    setQuality: number,
    /** Whoever is setting this ball — he can't hit it too. */
    setter: number,
    /** The coach's plan for a pass in this zone. */
    plan: ZonePlan,
    /** What the middle may hit off it, where the setter stands. */
    middle: MiddleOption,
  ): number {
    const weights = this.laneWeights;
    const attackers = this.laneAttacker;
    weights.fill(0);
    attackers.fill(-1);

    const base = OFFENSE_LANE_WEIGHTS[atk.tactics.offense];
    const pos = this.roles;
    const fastBias = 0.6 + (rotTac.setterTempoBias / 100) * 0.8;
    const noSwitch = atk !== this.teams[this.serving] &&
      pos[atk.court[0]] === Position.Setter && pos[atk.court[1]] === Position.OutsideHitter;

    for (let z = 0; z < 6; z++) {
      const p = effectivePlayerAt(atk.court, z, pos, atk.liberoIdx, atk.onServe);
      if (p === setter) continue;
      const role = pos[p] as Position;
      const front = z >= 1 && z <= 3;
      const r = atk.rate(p);

      if (front) {
        if (role === Position.MiddleBlocker) {
          // Quick attacks need a pass the setter can work with — and the zone's plan to allow one.
          if (middle !== MiddleOption.None && setQuality > 0.35) {
            weights[AttackLane.QuickMiddle] = base[AttackLane.QuickMiddle] * fastBias * qual(r.quickAttack) *
              COMBINATION_PROFILE[combinationsOf(atk.tactics)].quickFeed *
              (hasTrait(r.traits, Trait.QuickHitter) ? QUICK_HITTER_PULL : 1);
            attackers[AttackLane.QuickMiddle] = p;
          }
        } else if (role === Position.OutsideHitter && noSwitch) {
          // On the right, off his wrong hand side: a touch less than from the left.
          weights[AttackLane.OppositeRight] = base[AttackLane.OutsideHigh] * qual(r.attackPower) * OFF_SIDE;
          attackers[AttackLane.OppositeRight] = p;
        } else if ((role === Position.Opposite || (role === Position.Setter && atk.fourTwo)) && noSwitch) {
          // The opposite — in a 4-2 the setter at the net — stays on the left.
          weights[AttackLane.OutsideHigh] = base[AttackLane.OppositeRight] * qual(r.attackPower) * OFF_SIDE;
          attackers[AttackLane.OutsideHigh] = p;
        } else if (role === Position.OutsideHitter) {
          weights[AttackLane.OutsideHigh] = base[AttackLane.OutsideHigh] * qual(r.attackPower);
          attackers[AttackLane.OutsideHigh] = p;
          weights[AttackLane.SecondTempoOutside] =
            base[AttackLane.SecondTempoOutside] * qual(r.attackControl);
          attackers[AttackLane.SecondTempoOutside] = p;
        } else if (role === Position.Opposite || (role === Position.Setter && atk.fourTwo)) {
          // In a 4-2 the setter at the net is the right-side hitter.
          weights[AttackLane.OppositeRight] = base[AttackLane.OppositeRight] * qual(r.attackPower);
          attackers[AttackLane.OppositeRight] = p;
        } else {
          // A non-attacker stranded in the front row can still put a ball over.
          if (attackers[AttackLane.SecondTempoOutside] === -1) {
            weights[AttackLane.SecondTempoOutside] = 0.35 * qual(r.attackControl);
            attackers[AttackLane.SecondTempoOutside] = p;
          }
        }
      } else {
        // Back-row attacks, where the zone's plan allows them: the pipe from 6
        // demands a good set and a real jumper; a high ball to the opposite in
        // 1 can be had off a worse one.
        const backBias = 0.7 + (rotTac.transitionBackRow / 100) * 0.7;
        const pipe = plan.backRow === BackRowOption.Both || plan.backRow === BackRowOption.Pipe;
        const one = plan.backRow === BackRowOption.Both || plan.backRow === BackRowOption.ZoneOne;
        if (pipe || one) {
          if (pipe && role === Position.OutsideHitter && z === 5 && setQuality > 0.42) {
            weights[AttackLane.Pipe] = base[AttackLane.Pipe] * backBias * qual(r.pipeAttack) *
              (hasTrait(r.traits, Trait.PipeHitter) ? PIPE_HITTER_PULL : 1);
            attackers[AttackLane.Pipe] = p;
          } else if (one && role === Position.Opposite && z === 0 && setQuality > (grade >= Grade.Positive ? 0.42 : 0.3)) {
            weights[AttackLane.BackRowRight] =
              base[AttackLane.BackRowRight] * backBias * qual(r.backRowAttack);
            attackers[AttackLane.BackRowRight] = p;
          }
        }
      }
    }

    // On a poor pass the fast game is hard; the ball goes high to the pin.
    if (grade === Grade.Poor) {
      weights[AttackLane.QuickMiddle] *= 0.25;
      weights[AttackLane.Pipe] *= 0.2;
      weights[AttackLane.BackRowRight] *= 0.2;
      weights[AttackLane.SecondTempoOutside] *= 2.2;
    }

    // Who the setter looks for first off a pass in this zone.
    const target: readonly number[] = plan.target === ZoneTarget.Outside ? [AttackLane.OutsideHigh, AttackLane.SecondTempoOutside]
      : plan.target === ZoneTarget.Opposite ? [AttackLane.OppositeRight]
        : plan.target === ZoneTarget.Middle ? [AttackLane.QuickMiddle]
          : plan.target === ZoneTarget.BackRow ? [AttackLane.Pipe, AttackLane.BackRowRight] : [];
    for (const l of target) weights[l] *= ZONE_TARGET_PULL;

    // The coach's per-rotation preference.
    if (rotTac.preferredAttacker !== -1) {
      for (let l = 0; l < 6; l++) {
        const p = attackers[l];
        if (p >= 0 && pos[p] === rotTac.preferredAttacker) weights[l] *= 1.7;
      }
    }

    let total = 0;
    for (let l = 0; l < 6; l++) total += weights[l];
    if (total <= 0) return -1;
    return this.rng.weightedIndex(weights, total);
  }

  /** How many blockers get up, given the lane and the defensive instruction. */
  private blockersFor(
    lane: number,
    grade: Grade,
    def: TeamRuntime,
    _rotTac: unknown,
    transition: boolean,
  ): number {
    const assignment = def.tactics.rotations[def.rotation()].blockAssignment;
    const pressure = DEFENSE_PROFILE[def.tactics.defense].blockPressure;

    // A well-run quick attack beats the block by tempo, not by height.
    let expected: number;
    if (lane === AttackLane.QuickMiddle) expected = 1.15;
    else if (lane === AttackLane.Pipe || lane === AttackLane.BackRowRight) expected = 1.7;
    else expected = grade === Grade.Poor ? 2.35 : 1.95;

    if (assignment === BlockAssignment.CommitMiddle) {
      expected += lane === AttackLane.QuickMiddle ? 0.55 : -0.3;
    } else if (assignment === BlockAssignment.SpreadBlock) {
      expected += lane === AttackLane.QuickMiddle ? 0.2 : -0.1;
    } else if (assignment === BlockAssignment.ReleaseToLine) {
      expected -= 0.15;
    }
    if (transition) expected -= 0.45; // less time to form up
    expected *= pressure;

    const floorN = Math.floor(expected);
    const frac = expected - floorN;
    const n = floorN + (this.rng.chance(frac) ? 1 : 0);
    return Math.max(0, Math.min(3, n));
  }

  /** Combined block rating: the primary blocker plus help. */
  private blockStrength(def: TeamRuntime, lane: number, count: number): number {
    if (count === 0) return 0;
    const primary = this.pickBlocker(def, lane);
    let total = def.rate(primary).block * def.rate(primary).fatigue;
    // Extra blockers close seams rather than adding their full rating.
    let helpers = 0;
    for (let z = 1; z <= 3 && helpers < count - 1; z++) {
      const p = def.court[z];
      if (p === primary) continue;
      total += def.rate(p).block * 0.28;
      helpers++;
    }
    return total / (1 + helpers * 0.28) + (count - 1) * 7.5;
  }

  /**
   * Who blocks an attack: the front-row player across the net from it, where
   * he stands once his side has switched — the right-side blocker (the
   * opposite, or the setter) against the outside, the outside against the
   * opposite, the middle against the quick and the pipe. A side receiving with
   * its setter in zone 1 and an outside in zone 2 doesn't switch: whoever is
   * in that column blocks.
   */
  private pickBlocker(def: TeamRuntime, lane: number): number {
    // In the defending side's own frame: 0 its left, 1 the middle, 2 its right.
    const across = lane === AttackLane.QuickMiddle || lane === AttackLane.Pipe ? 1
      : lane === AttackLane.OppositeRight || lane === AttackLane.BackRowRight ? 0 : 2;
    const pos = this.roles;
    const stays = def !== this.teams[this.serving] &&
      pos[def.court[0]] === Position.Setter && pos[def.court[1]] === Position.OutsideHitter;
    // Not switching: zone 4 (index 3) on the left, 3 in the middle, 2 (index 1) on the right.
    if (stays) return def.court[3 - across];
    // Each to his own spot at the net, the nearest free one if it is taken — as the court shows them.
    const front = [def.court[3], def.court[2], def.court[1]];
    const taken = [-1, -1, -1];
    for (const p of [...front].sort((a, b) => BLOCK_SPOT[pos[a] as Position] - BLOCK_SPOT[pos[b] as Position])) {
      const want = BLOCK_SPOT[pos[p] as Position];
      const spot = [want, want - 1, want + 1, want - 2, want + 2].find((s) => s >= 0 && s <= 2 && taken[s] < 0) ?? want;
      taken[spot] = p;
    }
    return taken[across] >= 0 ? taken[across] : def.court[3 - across];
  }

  /** Average digging strength of the players who can realistically get the ball up. */
  private digStrength(def: TeamRuntime): number {
    const pos = this.roles;
    let total = 0;
    let n = 0;
    for (const z of [0, 4, 5]) {
      const p = effectivePlayerAt(def.court, z, pos, def.liberoIdx, def.onServe);
      const r = def.rate(p);
      // The libero is the best defender on the floor and gets more balls.
      const weight = pos[p] === Position.Libero ? 1.6 : 1;
      total += r.dig * r.fatigue * weight;
      n += weight;
    }
    return n > 0 ? total / n : 40;
  }

  private pickDigger(def: TeamRuntime): number {
    const pos = this.roles;
    const zones = [0, 4, 5];
    const w = [1, 1, 1];
    for (let i = 0; i < 3; i++) {
      const p = effectivePlayerAt(def.court, zones[i], pos, def.liberoIdx, def.onServe);
      w[i] = pos[p] === Position.Libero ? 2.2 : 1;
    }
    const z = zones[this.rng.weightedIndex(w)];
    return effectivePlayerAt(def.court, z, pos, def.liberoIdx, def.onServe);
  }

  // ---- Match-state modifiers ---------------------------------------------

  /**
   * Pressure and momentum, applied to on-court players before each rally.
   *
   * Composure and Big Match Performance decide who grows and who shrinks. This
   * is deliberately a small effect — a few percent — because in real volleyball
   * nerves shade outcomes rather than dictating them.
   */
  private applyPressure(): void {
    const setNo = this.currentSet;
    const a = this.teams[0].score;
    const b = this.teams[1].score;
    const target = setNo === 4 ? 15 : 25;
    const lead = Math.abs(a - b);
    const closeness = Math.max(0, 1 - lead / 6);
    const lateness = Math.min(1, Math.max(a, b) / target);
    const decider = setNo >= (this.setup.format === MatchFormat.BestOf5 ? 4 : 2) ? 1.25 : 1;
    // A derby: the stands, the city, the bragging rights. Nerves from the first serve, more when it is tight.
    const derby = this.setup.derby === true;
    const pressure = (this.setup.importance + (derby ? 0.15 : 0)) * closeness * lateness * decider + (derby ? 0.12 : 0);

    for (let t = 0; t < 2; t++) {
      const team = this.teams[t];
      const momentumBoost = 1 + team.momentum * 0.006;
      const edge = team.edge;
      for (let z = 0; z < 6; z++) {
        const p = effectivePlayerAt(team.court, z, this.roles, team.liberoIdx, team.onServe);
        const r = team.rate(p);
        const clutch = derby
          ? (r.bigMatch - 0.5) * 0.4 + (r.composure - 0.5) * 0.75
          : (r.bigMatch - 0.5) * 0.5 + (r.composure - 0.5) * 0.5;
        r.confidence = clamp(edge * momentumBoost * (1 + clutch * pressure * 0.16), 0.72, 1.28);
      }
    }
  }

  /** Drain condition from everyone who was on court — the faster, the harder the side's tactic works them. */
  private applyFatigue(contacts: number): void {
    const rally = 0.00045 + contacts * 0.00007;
    for (let t = 0; t < 2; t++) {
      const team = this.teams[t];
      const intensity = rally * intensityFatigue(team.tactics);
      for (let z = 0; z < 6; z++) {
        const p = effectivePlayerAt(team.court, z, this.roles, team.liberoIdx, team.onServe);
        const r = team.rate(p);
        // Stamina buys endurance; a 20-stamina player fades roughly a third as
        // fast as a 5-stamina one.
        r.fatigue = Math.max(0.72, r.fatigue - intensity * (1.7 - r.stamina));
        statsFor(team.stats, p).ralliesPlayed++;
        team.positionsPlayed.set(p, (team.positionsPlayed.get(p) ?? 0) | (1 << this.roles[p]));
      }
    }
  }

  /** Players recover a little in the interval between sets. */
  private recoverBetweenSets(): void {
    for (const team of this.teams) {
      for (const r of team.ratings.values()) {
        r.fatigue = Math.min(1, r.fatigue + 0.012 + r.recovery * 0.022);
      }
    }
  }

  private freshestTeam(): 0 | 1 {
    let best = 0;
    let bestScore = -Infinity;
    for (let t = 0; t < 2; t++) {
      let sum = 0;
      for (let z = 0; z < 6; z++) sum += this.teams[t].rate(this.teams[t].court[z]).fatigue;
      if (sum > bestScore) {
        bestScore = sum;
        best = t;
      }
    }
    return best as 0 | 1;
  }

  // ---- Reporting ----------------------------------------------------------

  /**
   * Home win probability from the current match state. A closed-form estimate
   * rather than a nested simulation, so it is cheap enough to record on every
   * rally of a logged match.
   */
  private estimateWinProbability(): number {
    const setsToWin = this.setup.format === MatchFormat.BestOf5 ? 3 : 2;
    const hs = this.teams[0].setsWon;
    const as = this.teams[1].setsWon;
    if (hs >= setsToWin) return 1;
    if (as >= setsToWin) return 0;

    const target = this.currentSet === 4 ? 15 : 25;
    const a = this.teams[0].score;
    const b = this.teams[1].score;
    // Current-set win probability from the points still needed.
    const needA = Math.max(1, target - a);
    const needB = Math.max(1, target - b);
    const pSet = clamp(0.5 + (needB - needA) * 0.055, 0.02, 0.98);

    // Remaining sets are close to coin flips between evenly matched sides.
    const needSetsA = setsToWin - hs;
    const needSetsB = setsToWin - as;
    let p = 0;
    // Enumerate: win current set, or lose it, then treat the rest as fair.
    p += pSet * setsProb(needSetsA - 1, needSetsB);
    p += (1 - pSet) * setsProb(needSetsA, needSetsB - 1);
    return clamp(p, 0, 1);
  }

  private findMvp(): number {
    let best = -1;
    let bestScore = -Infinity;
    const winner = this.teams[0].setsWon > this.teams[1].setsWon ? 0 : 1;
    const won = this.teams[winner].setsWon;
    const lost = this.teams[1 - winner].setsWon;
    // The winning side's best player on the night: the best match rating — the pass, the dig and the errors
    // counted as well as the points — not simply the most points. Points made only break a tie.
    for (const s of this.teams[winner].stats.players.values()) {
      if (!playedInMatch(s)) continue;
      const score = matchRating(s, this.roles[s.playerIdx] as Position, won, lost, 'full') +
        (s.attackKills + s.serveAces + s.blockPoints) * 0.001;
      if (score > bestScore) {
        bestScore = score;
        best = s.playerIdx;
      }
    }
    return best;
  }

  /** Fold this match into each player's permanent career record. */
  private commitCareerTotals(): void {
    const st = this.store;
    for (const team of this.teams) {
      for (const s of team.stats.players.values()) {
        const i = s.playerIdx;
        if (s.ralliesPlayed === 0 && s.attacksTotal === 0) continue;
        st.careerMatches[i] = Math.min(65535, st.careerMatches[i] + 1);
        st.careerPoints[i] += s.attackKills + s.serveAces + s.blockPoints;
        st.careerAces[i] = Math.min(65535, st.careerAces[i] + s.serveAces);
        st.careerBlocks[i] = Math.min(65535, st.careerBlocks[i] + s.blockPoints);
      }
    }
  }

  private push(c: RallyContact): void {
    if (this.recording) this.contacts.push(c);
  }
}

// ---- Free functions -------------------------------------------------------

/**
 * How the libero plays the second ball: within the 3 m line — a pass in zone
 * A — he bumps it, or, the nearer the ball to the line the likelier, takes off
 * behind it and jump-sets; beyond the line (null), he sets it overhead.
 */
function liberoSet(quality: number, rng: Rng): 'bump' | 'jump' | null {
  if (passZone(quality) !== 'A') return null;
  // 0 with the ball at the net (a perfect pass), 1 with it on the 3 m line.
  const byLine = clamp((1 - quality) / (1 - 0.58), 0, 1);
  return byLine > 0.5 && rng.chance(((byLine - 0.5) / 0.5) * 0.85) ? 'jump' : 'bump';
}

/** What the log calls a setter's attack on the second ball. */
export const SECOND_BALL = 'Second ball';

/** The attack a block plan covers, for a lane — none for the quick, which the rotation's block assignment sees to. */
function blockTargetOf(lane: number): BlockTarget | null {
  if (lane === AttackLane.OutsideHigh || lane === AttackLane.SecondTempoOutside) return 'outside';
  if (lane === AttackLane.OppositeRight || lane === AttackLane.BackRowRight) return 'opposite';
  if (lane === AttackLane.Pipe) return 'pipe';
  return null;
}

/** Which side of the court an attack in a lane comes from, for the defence. */
function sourceOf(lane: number): AttackSource {
  if (lane === AttackLane.QuickMiddle || lane === AttackLane.Pipe) return 'mb';
  if (lane === AttackLane.OppositeRight || lane === AttackLane.BackRowRight) return 'opp';
  return 'oh';
}

/** To the centimetre. */
function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** A side's strength as the background sim reckons it: the six and the libero's average ability. */
function sideStrength(store: PlayerStore, t: TeamRuntime): number {
  let total = 0;
  let n = 0;
  for (const p of t.startLineup) {
    if (p < 0) continue;
    total += store.currentAbility[p];
    n++;
  }
  if (t.receptionLibero >= 0) {
    total += store.currentAbility[t.receptionLibero];
    n++;
  }
  return n > 0 ? total / n : 0;
}

/** Convert a rating into a selection weight; better attackers get more sets. */
function qual(rating: number): number {
  return Math.max(0.15, rating / 60);
}

function gradeOf(q: number): Grade {
  if (q >= 0.58) return Grade.Perfect;
  if (q >= 0.42) return Grade.Positive;
  if (q >= 0.10) return Grade.Poor;
  return Grade.Error;
}

function srvRotTactics(srv: TeamRuntime): ServeTarget {
  return srv.tactics.rotations[srv.rotation()].serveTarget;
}

/** Where a serve goes with no instruction for the rotation: anywhere. How hard is the serve strategy's business, not where. */
function autoTarget(_t: TeamTactics): ServeTarget {
  return ServeTarget.Auto;
}

/** Probability of winning a race to `a` more sets vs `b`, assuming fair sets. */
function setsProb(a: number, b: number): number {
  if (a <= 0) return 1;
  if (b <= 0) return 0;
  return 0.5 * setsProb(a - 1, b) + 0.5 * setsProb(a, b - 1);
}

/** Convenience entry point. */
export function simulateMatch(store: PlayerStore, setup: MatchSetup): MatchResult {
  return new MatchSimulator(store, setup).run();
}
