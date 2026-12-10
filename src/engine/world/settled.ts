/**
 * The ink still wet. A player who has just signed for a club, or just signed a
 * new contract with his own, has made his choice: for six months he turns down
 * every transfer, pre-contract and talk of yet another contract — and other
 * clubs, knowing it, don't bid.
 *
 * Unless he is unhappy: a player whose morale has gone, or who has asked to
 * leave, will listen. Loans are another matter: he can be signed and lent out
 * the next day, he still belongs to the club he chose.
 */

import { PlayerFlag } from '../model/players.ts';
import { loanOf } from './loans.ts';
import { DAYS_PER_SEASON, type World } from './world.ts';

/** How long a signature holds him: six months. */
export const SETTLED_DAYS = 183;
/** Below this morale he is unhappy, as in his contract demands. */
const UNHAPPY_MORALE = 40;
/** A player who was unhappy at his old club starts the new one at least this content. */
const FRESH_START = 55;

/** The day a player last put his name to a contract, and the club he signed it with. */
export interface Signature {
  day: number;
  clubId: number;
}

/** He has signed: for a new club, or a new deal with his own. */
export function noteSignature(world: World, p: number, clubId: number, newClub: boolean): void {
  (world.signatures ??= {})[p] = { day: world.day, clubId };
  const store = world.players;
  store.setFlag(p, PlayerFlag.Transferable, false);
  // Whatever he had against his old club, or wanted from this one, is behind him.
  delete world.transferRequests?.[p];
  delete world.unhappyWeeks?.[p];
  if (newClub) store.morale[p] = Math.max(store.morale[p], FRESH_START);
}

/** The signatures too old to hold anyone are forgotten. Called weekly. */
export function pruneSignatures(world: World): void {
  const all = world.signatures;
  if (all === undefined) return;
  for (const key of Object.keys(all)) {
    const p = Number(key);
    if (world.day - all[p].day >= SETTLED_DAYS) delete all[p];
  }
}

/** The day he signed for the club he belongs to now; undefined when it was too long ago to matter. */
function signedOn(world: World, p: number): number | undefined {
  // On loan he still belongs to the club that lent him.
  const owner = loanOf(world, p)?.parentClubId ?? world.players.clubId[p];
  if (owner < 0) return undefined;
  const s = world.signatures?.[p];
  if (s !== undefined) return s.clubId === owner ? s.day : undefined;
  // A career from before signatures were kept: the manager's own signings are in his transfer log.
  let day: number | undefined;
  for (const t of world.transferLog) if (t.playerIdx === p && t.toClub === owner) day = t.day;
  return day;
}

/** The day from which a player who has just signed will listen again — null when he listens already. */
export function settledUntil(world: World, p: number): number | null {
  const store = world.players;
  if (store.morale[p] < UNHAPPY_MORALE || world.transferRequests?.[p] !== undefined) return null;
  const day = signedOn(world, p);
  if (day === undefined || world.day - day >= SETTLED_DAYS) return null;
  return day + SETTLED_DAYS;
}

const MONTHS = ['July', 'August', 'September', 'October', 'November', 'December', 'January', 'February', 'March', 'April', 'May', 'June'];
const MONTH_DAYS = [31, 31, 30, 31, 30, 31, 31, 28, 31, 30, 31, 30];

/** "30 December 2026". */
function dateOf(world: World, day: number): string {
  const season = Math.floor(day / DAYS_PER_SEASON);
  let d = day - season * DAYS_PER_SEASON;
  let m = 0;
  while (d >= MONTH_DAYS[m]) d -= MONTH_DAYS[m++];
  return `${d + 1} ${MONTHS[m]} ${world.startYear + season + (m >= 6 ? 1 : 0)}`;
}

/** Why he won't hear of a move: he has only just signed. Null when he would listen. */
export function settledMoveBlock(world: World, p: number): string | null {
  const until = settledUntil(world, p);
  return until === null ? null
    : `${world.players.fullName(p)} has only just signed his contract, he is turning down every transfer until ${dateOf(world, until)}.`;
}

/** Why he won't talk about a new contract — unless the one he has runs out this season. */
export function settledRenewalBlock(world: World, p: number): string | null {
  const until = settledUntil(world, p);
  if (until === null || Math.floor(world.players.contractUntil[p] / DAYS_PER_SEASON) <= world.season) return null;
  return `${world.players.fullName(p)} has only just signed his contract, he won't talk about a new one until ${dateOf(world, until)}.`;
}
