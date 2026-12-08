/**
 * What a loan can turn into: a permanent move.
 *
 * A loan may carry a price on the player (see LoanBuyClause in loans.ts). An
 * option can be taken up by the borrowing club at any time while he is there,
 * and costs nothing if it never is. An obligation is paid when the loan ends,
 * and he signs for good then: the way a club without the money now gets a
 * player and pays for him later.
 *
 * And a loanee who plays, plays well and is happy where he is says so: he
 * wants to stay. The club playing him can try to sign him, clause or not.
 */

import type { Club } from '../model/club.ts';
import { TYPICAL_RATING } from '../match/playerRating.ts';
import { fitMatches, loanOf, promiseShare, type Loan } from './loans.ts';
import { completeTransfer } from './negotiation.ts';
import { seasonOfDay } from './moves.ts';
import { contractEndSeason, euros, seasonEndDay, seasonEndYear, type GameMessage, type World } from './world.ts';

function say(world: World, msg: Omit<GameMessage, 'id' | 'day' | 'year'>): void {
  world.messages.push({ id: world.messages.length, day: world.day, year: world.year, ...msg });
}

/** His average match rating on the loan, or the typical one before he has played. */
function loanRating(loan: Loan): number {
  const st = loan.stats;
  return st !== undefined && st.apps > 0 ? st.ratingSum / st.apps : TYPICAL_RATING;
}

/** The contract he signs when a clause makes him the borrowing club's: what
 *  was left of his own, and never less than two more seasons. */
function clauseContractEnd(world: World, loan: Loan): number {
  const until = world.players.contractUntil[loan.playerIdx];
  return Math.max(until, seasonEndDay(seasonOfDay(Math.max(world.day, loan.endsOn)) + 2));
}

/** The clause is paid and he signs for the club he is on loan at. */
function signOnClause(world: World, loan: Loan, early: boolean): void {
  const store = world.players;
  const p = loan.playerIdx;
  const fee = loan.buyClause?.fee ?? 0;
  const buyer = world.clubs[loan.loanClubId];
  const parent = world.clubs[loan.parentClubId];
  if (buyer === undefined) return;
  // completeTransfer sends him home first, then sells him from there.
  completeTransfer(world, buyer, p, store.wage[p], fee, clauseContractEnd(world, loan));
  const name = store.fullName(p);
  const how = loan.buyClause?.mandatory === true && !early ? 'the obligation to buy in his loan' : 'the option to buy in his loan';
  if (loan.loanClubId === world.userClubId) {
    say(world, {
      subject: `${name} signs permanently`,
      body: `You have paid ${parent?.name ?? 'his club'} ${euros(fee)}, ${how}, and ${name} is now your player, ` +
        `under contract to 30 June ${seasonEndYear(world, contractEndSeason(store.contractUntil[p]))}.`,
      playerIdx: p,
      clubId: parent?.id,
      category: 'offer',
    });
  } else if (loan.parentClubId === world.userClubId) {
    say(world, {
      subject: `${name} joins ${buyer.name} permanently`,
      body: `${buyer.name} have paid ${euros(fee)}, ${how}, and ${name} is now their player.`,
      playerIdx: p,
      clubId: buyer.id,
      from: buyer.name,
      category: 'offer',
    });
  }
}

/** Why the user can't take up the clause in a loanee's deal now, or null if he can. */
export function buyClauseBlock(world: World, playerIdx: number): string | null {
  const loan = loanOf(world, playerIdx);
  if (loan === undefined || loan.loanClubId !== world.userClubId) return 'He is not on loan at your club.';
  if (loan.buyClause === undefined) return 'His loan carries no option to buy.';
  const club = world.clubs[world.userClubId];
  if (club === undefined) return 'You have no club.';
  if (club.finances.transferBudget < loan.buyClause.fee) {
    return `The ${euros(loan.buyClause.fee)} is more than your transfer budget of ${euros(club.finances.transferBudget)}.`;
  }
  return null;
}

/** The user pays the clause in a loanee's deal, an option or an obligation
 *  settled early, and signs him. Returns what happened. */
export function triggerBuyClause(world: World, playerIdx: number): string {
  const block = buyClauseBlock(world, playerIdx);
  if (block !== null) return block;
  const loan = loanOf(world, playerIdx)!;
  signOnClause(world, loan, true);
  return `${world.players.fullName(playerIdx)} is now your player.`;
}

/**
 * The season is over: every loan carrying an obligation to buy is settled
 * before the loans go home: the fee is paid, whatever the club has in the
 * bank, and he stays where he is. Called by the rollover, before returnLoans.
 */
export function settleLoanObligations(world: World): void {
  for (const loan of [...world.loans]) {
    if (loan.buyClause?.mandatory !== true || !world.players.isActive(loan.playerIdx)) continue;
    if (world.clubs[loan.loanClubId] === undefined) continue;
    signOnClause(world, loan, false);
  }
}

/** Matches, rating and morale a loanee needs before he asks to stay. */
const STAY_MIN_APPS = 6;
const STAY_MIN_SHARE = 0.55;
const STAY_MIN_RATING = 6.6;
const STAY_MIN_MORALE = 60;

/** Whether a loanee has played enough, well enough and happily enough to want to stay. */
export function wantsToStayNow(world: World, loan: Loan): boolean {
  const st = loan.stats;
  if (st === undefined || st.apps < STAY_MIN_APPS || fitMatches(st) < STAY_MIN_APPS) return false;
  return promiseShare(st) >= STAY_MIN_SHARE && loanRating(loan) >= STAY_MIN_RATING &&
    world.players.morale[loan.playerIdx] >= STAY_MIN_MORALE;
}

/**
 * Once a week: loanees who are thriving say they want to stay, and the AI
 * clubs playing one of the user's on an option decide whether to take it up.
 */
export function reviewLoanFutures(world: World): void {
  const store = world.players;
  for (const loan of [...world.loans]) {
    const p = loan.playerIdx;
    const name = store.fullName(p);
    const borrower = world.clubs[loan.loanClubId];
    const parent = world.clubs[loan.parentClubId];
    if (borrower === undefined || parent === undefined) continue;

    if (loan.wantsToStay === undefined && loan.academy !== true && wantsToStayNow(world, loan)) {
      loan.wantsToStay = world.day;
      if (loan.loanClubId === world.userClubId) {
        const clause = loan.buyClause;
        say(world, {
          subject: `${name} wants to stay`,
          body: `${name} has come to see you: he is playing, he is happy here and he would like to stay at ${borrower.name} ` +
            'for good. ' + (clause === undefined
            ? `He is ${parent.name}'s player; make them an offer from his profile if you want to keep him.`
            : clause.mandatory ? `He will: the obligation to buy him for ${euros(clause.fee)} is paid when the loan ends.`
              : `You can take up the option to buy him for ${euros(clause.fee)} from his profile at any time.`),
          from: name,
          playerIdx: p,
          clubId: parent.id,
          category: 'offer',
        });
      } else if (loan.parentClubId === world.userClubId) {
        say(world, {
          subject: `${name} would like to stay at ${borrower.name}`,
          body: `${name} is thriving on loan at ${borrower.name}, and has told the press he would like to stay there for good.` +
            (loan.buyClause !== undefined && !loan.buyClause.mandatory
              ? ` They hold an option to buy him for ${euros(loan.buyClause.fee)}.` : ''),
          from: 'Loan Manager',
          playerIdx: p,
          clubId: borrower.id,
          loanOut: true,
          category: 'offer',
        });
      }
    }

    // An AI club with an option on a player doing well takes it up when it can afford to.
    if (loan.loanClubId !== world.userClubId && loan.buyClause !== undefined && !loan.buyClause.mandatory &&
      aiTakesOption(world, loan, borrower)) {
      signOnClause(world, loan, true);
    }
  }
}

function aiTakesOption(world: World, loan: Loan, borrower: Club): boolean {
  const fee = loan.buyClause?.fee ?? 0;
  if (borrower.finances.transferBudget < fee || borrower.finances.balance < fee) return false;
  const st = loan.stats;
  if (st === undefined || st.apps < STAY_MIN_APPS) return false;
  const rating = loanRating(loan);
  if (rating < 6.5) return false;
  // A bargain is snapped up sooner; and late in the loan, it is now or never.
  const bargain = world.players.value[loan.playerIdx] / Math.max(1, fee);
  const late = loan.endsOn - world.day <= 35 ? 2 : 1;
  const chance = (0.05 + (rating - 6.5) * 0.15 + (loan.wantsToStay !== undefined ? 0.08 : 0)) * Math.min(1.5, bargain) * late;
  return world.rng.chance(Math.min(0.6, chance));
}
