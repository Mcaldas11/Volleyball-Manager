import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PlayerFlag } from '../model/players.ts';
import { MAX_SQUAD, Position } from '../model/positions.ts';
import { generateWorld } from './worldGen.ts';
import { seasonEndDay, stubManager, type World } from './world.ts';
import { newSeasonContext, startSeason } from '../season/seasonEngine.ts';
import { endSeason } from '../season/rollover.ts';
import { acceptIncomingOffer, counterLoanOffer, openTalks, processDeals, submitOffer } from './deals.ts';
import {
  evaluateLoanCounter, evaluateLoanRequest, generateLoanOffers, loanOf, newLoanStats, startLoan, type Loan,
} from './loans.ts';
import { buyClauseBlock, reviewLoanFutures, settleLoanObligations, triggerBuyClause, wantsToStayNow } from './loanClauses.ts';

type Club = World['clubs'][number];

function setup(seed: number): { world: World; club: Club } {
  const world = generateWorld({ seed, startYear: 2026, scale: 'small', manager: stubManager() });
  const club = world.clubs.find((c) => c.tier === 1 && c.players.length >= 12 && c.players.length < MAX_SQUAD)!;
  world.userClubId = club.id;
  club.finances.balance = 20_000_000;
  club.finances.transferBudget = 20_000_000;
  club.finances.wageBudget = 50_000_000;
  return { world, club };
}

function outsides(world: World, club: Club): number[] {
  const store = world.players;
  return club.players
    .filter((p) => store.position[p] === Position.OutsideHitter)
    .sort((a, b) => store.currentAbility[b] - store.currentAbility[a]);
}

function lenderWithFringeOutside(world: World, club: Club): { lender: Club; p: number } {
  const lender = world.clubs.find((c) => c.id !== club.id && c.players.length < MAX_SQUAD && outsides(world, c).length >= 4)!;
  assert.ok(lender !== undefined, 'this test needs a club with four outside hitters');
  return { lender, p: outsides(world, lender)[3] };
}

/** A loan that has gone well: a regular, rated highly, and happy. */
function thriving(world: World, loan: Loan): void {
  const st = loan.stats ??= newLoanStats();
  st.clubMatches = 10; st.fitMatches = 10; st.clubRallies = 1000; st.fitRallies = 1000;
  st.apps = 10; st.rallies = 900; st.ratingSum = 72;
  world.players.morale[loan.playerIdx] = 80;
}

test('an option to buy can be taken up at any time: the fee is paid and he signs for good', () => {
  const { world, club } = setup(141);
  const { lender, p } = lenderWithFringeOutside(world, club);
  const loan = startLoan(world, lender, club, p, 0.5, undefined, 'rotation', { fee: 300_000, mandatory: false });
  assert.deepEqual(loan.buyClause, { fee: 300_000, mandatory: false });
  assert.equal(buyClauseBlock(world, p), null);
  const ours = club.finances.balance;
  const theirs = lender.finances.balance;

  triggerBuyClause(world, p);
  assert.equal(loanOf(world, p), undefined);
  assert.equal(world.players.clubId[p], club.id);
  assert.ok(club.players.includes(p) && !lender.players.includes(p));
  assert.equal(club.finances.balance, ours - 300_000);
  assert.equal(lender.finances.balance, theirs + 300_000);
  assert.ok(world.players.contractUntil[p] >= seasonEndDay(world.season + 2), 'he signs a contract that outlasts the loan');
  assert.ok(world.messages.some((m) => m.subject === `${world.players.fullName(p)} signs permanently`));
});

test('an option not taken up costs nothing: he goes home at the end of the season', () => {
  const { world, club } = setup(142);
  const ctx = newSeasonContext();
  startSeason(world, ctx);
  const { lender, p } = lenderWithFringeOutside(world, club);
  world.players.contractUntil[p] = seasonEndDay(world.season + 2);
  startLoan(world, lender, club, p, 0.5, undefined, 'rotation', { fee: 300_000, mandatory: false });
  const before = lender.finances.balance;
  settleLoanObligations(world);
  assert.equal(loanOf(world, p)?.loanClubId, club.id, 'an option is never settled for you');
  assert.equal(lender.finances.balance, before);
  endSeason(world, ctx);
  assert.equal(world.players.clubId[p], lender.id);
});

test('a club cannot take up an option it cannot afford, nor one that is not there', () => {
  const { world, club } = setup(143);
  const { lender, p } = lenderWithFringeOutside(world, club);
  startLoan(world, lender, club, p, 0.5);
  assert.notEqual(buyClauseBlock(world, p), null);
  world.loans = [];
  lender.players.push(p); club.players = club.players.filter((q) => q !== p); world.players.clubId[p] = lender.id;
  startLoan(world, lender, club, p, 0.5, undefined, 'rotation', { fee: 50_000_000, mandatory: false });
  assert.match(buyClauseBlock(world, p) ?? '', /transfer budget/);
  assert.match(triggerBuyClause(world, p), /transfer budget/);
  assert.equal(loanOf(world, p)?.loanClubId, club.id);
});

test('an obligation to buy is paid when the loan ends, and he stays', () => {
  const { world, club } = setup(144);
  const ctx = newSeasonContext();
  startSeason(world, ctx);
  const { lender, p } = lenderWithFringeOutside(world, club);
  world.players.contractUntil[p] = seasonEndDay(world.season);
  startLoan(world, lender, club, p, 0.5, undefined, 'rotation', { fee: 400_000, mandatory: true });
  const theirs = lender.finances.balance;
  endSeason(world, ctx);
  assert.equal(world.loans.length, 0);
  assert.equal(world.players.clubId[p], club.id, 'he stays, signed for good');
  assert.ok(club.players.includes(p) && !lender.players.includes(p));
  assert.ok(lender.finances.balance >= theirs + 400_000 - 1, 'the fee reached his old club');
  assert.ok(world.players.contractUntil[p] > seasonEndDay(world.season), 'his new contract runs past the summer');
});

test('an obligation is paid even by a club short of money: that is what it is for', () => {
  const { world, club } = setup(145);
  const { lender, p } = lenderWithFringeOutside(world, club);
  startLoan(world, lender, club, p, 0.5, undefined, 'rotation', { fee: 400_000, mandatory: true });
  club.finances.balance = 100_000;
  club.finances.transferBudget = 0;
  settleLoanObligations(world);
  assert.equal(world.players.clubId[p], club.id);
  assert.equal(club.finances.balance, -300_000);
});

test('an obligation at his worth wins over a club that would never lend a first-choice player', () => {
  const { world, club } = setup(146);
  const lender = world.clubs.find((c) => c.id !== club.id && outsides(world, c).length >= 3)!;
  const star = outsides(world, lender)[0];
  const worth = world.players.value[star];
  assert.equal(evaluateLoanRequest(world, lender, star, 1, 'starter').accepted, false);
  assert.equal(evaluateLoanRequest(world, lender, star, 1, 'starter', { fee: worth * 1.3, mandatory: false }).final, true,
    'an option is still only a loan');
  let yes = 0;
  for (let i = 0; i < 60; i++) {
    if (evaluateLoanRequest(world, lender, star, 0.5, 'starter', { fee: Math.round(worth * 1.3), mandatory: true }).accepted) yes++;
  }
  assert.ok(yes >= 30, `a fair obligation to buy should mostly be accepted, was ${yes}/60`);
});

test('a cheap option puts the lender off; a fair obligation brings them round', () => {
  const { world, club } = setup(147);
  const { lender, p } = lenderWithFringeOutside(world, club);
  const worth = Math.max(1, world.players.value[p]);
  const count = (clause?: { fee: number; mandatory: boolean }): number => {
    let yes = 0;
    for (let i = 0; i < 300; i++) if (evaluateLoanRequest(world, lender, p, 0.25, 'rotation', clause).accepted) yes++;
    return yes;
  };
  const none = count();
  const cheap = count({ fee: Math.round(worth * 0.4), mandatory: false });
  const obliged = count({ fee: Math.round(worth * 1.1), mandatory: true });
  assert.ok(cheap < none, `cheap option ${cheap} vs none ${none}`);
  assert.ok(obliged > none, `obligation ${obliged} vs none ${none}`);
});

test('loan talks carry the clause into the loan', () => {
  const { world, club } = setup(148);
  const { lender, p } = lenderWithFringeOutside(world, club);
  const t = openTalks(world, club, p, 'loan');
  const fee = Math.round(world.players.value[p] * 1.2);
  const offer = { ...t.lastOffer, wageShare: 1, buyClause: { fee, mandatory: true } };
  submitOffer(world, t, offer);
  for (let attempt = 0; attempt < 10 && loanOf(world, p) === undefined; attempt++) {
    for (let i = 0; i < 6 && t.pending !== null; i++) { world.day++; processDeals(world); }
    if (world.talks.includes(t) && t.pending === null) submitOffer(world, t, offer);
  }
  const loan = loanOf(world, p);
  assert.ok(loan !== undefined, 'the loan should have gone through');
  assert.equal(loan.parentClubId, lender.id);
  assert.deepEqual(loan.buyClause, { fee, mandatory: true });
});

test('clubs asking to borrow one of yours sometimes offer a clause, and it can be countered', () => {
  const { world, club } = setup(44);
  const store = world.players;
  const cands = club.players.filter((p) => store.contractUntil[p] > seasonEndDay(world.season));
  const listed = cands.sort((a, b) => store.value[a] - store.value[b]).slice(0, 4);
  let clauses = 0;
  let offers = 0;
  for (let round = 0; round < 80 && clauses === 0; round++) {
    world.incomingOffers = [];
    for (const p of listed) store.setFlag(p, PlayerFlag.LoanListed, true);
    generateLoanOffers(world);
    offers += world.incomingOffers.length;
    clauses += world.incomingOffers.filter((o) => o.loan?.buyClause !== undefined).length;
  }
  assert.ok(offers > 0, 'the listed players should draw loan offers');
  assert.ok(clauses > 0, 'some loan offers should carry a buy clause');
  const offer = world.incomingOffers.find((o) => o.loan?.buyClause !== undefined)!;
  const borrower = world.clubs[offer.buyingClubId];
  // An obligation no club could ever pay is refused outright.
  const never = evaluateLoanCounter(world, borrower, offer.playerIdx,
    { wageShare: offer.loan!.wageShare, playingTime: 'backup', buyClause: offer.loan!.buyClause },
    { wageShare: offer.loan!.wageShare, playingTime: 'backup', buyClause: { fee: 900_000_000, mandatory: true } });
  assert.equal(never.accepted, false);
  assert.match(never.reason, /never find/);
  counterLoanOffer(world, offer, { wageShare: offer.loan!.wageShare, playingTime: offer.loan!.playingTime ?? 'rotation' });
  assert.equal(offer.counterLoan?.buyClause, undefined);
  acceptIncomingOffer(world, offer);
});


test('a loanee who thrives says he wants to stay, once; one who does not, does not', () => {
  const { world, club } = setup(150);
  const { lender, p } = lenderWithFringeOutside(world, club);
  const loan = startLoan(world, lender, club, p, 0.5, undefined, 'rotation');
  assert.equal(wantsToStayNow(world, loan), false, 'not before he has played');
  reviewLoanFutures(world);
  assert.equal(loan.wantsToStay, undefined);

  thriving(world, loan);
  world.players.morale[p] = 30;
  assert.equal(wantsToStayNow(world, loan), false, 'not while he is unhappy');
  world.players.morale[p] = 80;
  reviewLoanFutures(world);
  assert.equal(loan.wantsToStay, world.day);
  const said = world.messages.filter((m) => m.subject === `${world.players.fullName(p)} wants to stay`);
  assert.equal(said.length, 1);
  assert.match(said[0].body, /make them an offer/);
  reviewLoanFutures(world);
  assert.equal(world.messages.filter((m) => m.subject === `${world.players.fullName(p)} wants to stay`).length, 1, 'he says it once');
});

test('one of yours thriving elsewhere: you hear he wants to stay, and a club with an option takes it up', () => {
  const { world, club } = setup(151);
  const store = world.players;
  const p = outsides(world, club)[outsides(world, club).length - 1];
  const borrower = world.clubs.find((c) => c.id !== club.id && c.players.length < MAX_SQUAD)!;
  borrower.finances.balance = 50_000_000;
  borrower.finances.transferBudget = 50_000_000;
  const loan = startLoan(world, club, borrower, p, 0.5, undefined, 'starter', { fee: Math.max(10_000, Math.round(store.value[p] * 0.8)), mandatory: false });
  thriving(world, loan);
  loan.endsOn = world.day + 20; // late in the loan: now or never
  reviewLoanFutures(world);
  assert.ok(world.messages.some((m) => m.subject === `${store.fullName(p)} would like to stay at ${borrower.name}`));
  for (let week = 0; week < 30 && loanOf(world, p) !== undefined; week++) reviewLoanFutures(world);
  assert.equal(loanOf(world, p), undefined, 'they took up the option');
  assert.equal(store.clubId[p], borrower.id);
  assert.ok(world.messages.some((m) => m.subject === `${store.fullName(p)} joins ${borrower.name} permanently`));
});

test('a player on loan at your club can be bid for: talks go to the club that owns him', () => {
  const { world, club } = setup(152);
  const { lender, p } = lenderWithFringeOutside(world, club);
  startLoan(world, lender, club, p, 0.5);
  const t = openTalks(world, club, p, 'transfer');
  assert.equal(t.sellingClubId, lender.id);
  assert.equal(t.stage, 'fee');
  submitOffer(world, t, { ...t.lastOffer, fee: world.players.value[p] * 3 });
  for (let i = 0; i < 10 && t.pending !== null; i++) { world.day++; processDeals(world); }
  assert.ok(world.talks.includes(t), 'the talks are still alive');
  assert.equal(t.stage, 'terms', 'a generous bid is accepted by his own club');
});
