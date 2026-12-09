/**
 * Going to the board for one signing. A deal the budget will not stretch to
 * can still be done if the board puts its weight behind it: the manager makes
 * the case, the board answers there and then, and if it says yes, the club
 * pays the fee, the wage and the agent whatever the budget and the bank say,
 * into the red if need be. One ask a deal; the answer stands.
 */

import type { Club } from '../model/club.ts';
import type { Talks } from './deals.ts';
import type { StaffTalks } from './staffDeals.ts';
import { postMessage } from './inbox.ts';
import { ownerOf } from './owners.ts';
import { euros, type World } from './world.ts';

/** Why the board can't be asked about these talks, or null if it can. */
export function boardBackingBlock(t: BackableDeal): string | null {
  if (t.boardBacked === true) return 'The board is already behind this deal.';
  if (t.boardAsked === true) return 'The board has already said no to this deal.';
  return null;
}

/** How keen the board is, 0-1: trust in the manager, the player, the owner's pocket, and how far over it goes. */
export function boardBackingChance(world: World, club: Club, t: Talks, over: number): number {
  if (club.boardConfidence < 35) return 0;
  const store = world.players;
  const p = t.playerIdx;
  const squad = club.players.filter((x) => x !== p).map((x) => store.currentAbility[x]).sort((a, b) => b - a).slice(0, 7);
  const best = squad.length > 0 ? squad.reduce((s, x) => s + x, 0) / squad.length : store.currentAbility[p];
  const quality = (store.currentAbility[p] - best) / 20;
  const age = store.ageOn(p, world.year, world.day);
  const youth = age <= 23 ? 0.1 : age >= 31 ? -0.1 : 0;
  const wealth = (ownerOf(world, club).wealth - 3) * 0.06;
  const scale = Math.max(1, club.finances.wageBudget + Math.max(0, club.finances.transferBudget));
  const stretch = Math.min(0.6, (over / scale) * 1.5);
  const chance = 0.25 + (club.boardConfidence - 50) / 100 + quality + youth + wealth - stretch;
  return Math.max(0.05, Math.min(0.9, chance));
}

/** A deal the board can be asked to fund: player talks or staff talks. */
export interface BackableDeal {
  boardBacked?: boolean;
  boardAsked?: boolean;
}

/** The board hears the case for one deal, `over` past the budget, and answers. */
function boardDecides(world: World, club: Club, deal: BackableDeal, over: number, name: string, chance: number,
  extra: { playerIdx?: number; staffId?: number }): string {
  const block = boardBackingBlock(deal);
  if (block !== null) return block;
  deal.boardAsked = true;
  const yes = club.boardConfidence >= 35 && world.rng.chance(chance);
  if (yes) deal.boardBacked = true;
  const answer = yes
    ? `The board agreed: they will find the money for ${name}, ${euros(over)} past the budget, even if it puts the club in the red. Close the deal.`
    : club.boardConfidence < 35
      ? `The board would not hear of it: with things as they are, they are not putting money they don't have into ${name}.`
      : `The board said no: ${name} is not worth ${euros(over)} past the budget to them. Bring the deal within it.`;
  postMessage(world, { category: 'board', from: 'The Board', subject: `Board meeting: ${name}`, body: answer, ...extra });
  return answer;
}

/** The manager asks the board to back the deal, `over` the amount past the budget. Returns the board's answer. */
export function askBoardToBack(world: World, club: Club, t: Talks, over: number): string {
  return boardDecides(world, club, t, over, world.players.fullName(t.playerIdx), boardBackingChance(world, club, t, over), { playerIdx: t.playerIdx });
}

/** The same for a member of staff: the board weighs only its trust, the owner's pocket and the sum. */
export function askBoardToBackStaff(world: World, club: Club, t: StaffTalks, name: string, over: number): string {
  if (club.boardConfidence < 35) return boardDecides(world, club, t, over, name, 0, { staffId: t.staffId });
  const scale = Math.max(1, club.finances.wageBudget);
  const chance = 0.3 + (club.boardConfidence - 50) / 100 + (ownerOf(world, club).wealth - 3) * 0.06 - Math.min(0.6, (over / scale) * 3);
  return boardDecides(world, club, t, over, name, Math.max(0.05, Math.min(0.9, chance)), { staffId: t.staffId });
}
