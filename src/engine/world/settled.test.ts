import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SQUAD } from '../model/positions.ts';
import { PlayerFlag } from '../model/players.ts';
import { generateWorld } from './worldGen.ts';
import { seasonEndDay, stubManager, type World } from './world.ts';
import { completeTransfer, generateIncomingOffers, generateListedBids, offerMatching, type IncomingOffer } from './negotiation.ts';
import { acceptIncomingOffer, openTalks, processDeals, submitOffer } from './deals.ts';
import { loanOf, startLoan } from './loans.ts';
import { pruneSignatures, SETTLED_DAYS, settledMoveBlock, settledRenewalBlock, settledUntil } from './settled.ts';
import { stanceOf } from './offerStance.ts';

function setup(): { world: World; club: World['clubs'][number]; p: number; other: World['clubs'][number] } {
  const world = generateWorld({ seed: 57, startYear: 2026, scale: 'small', manager: stubManager() });
  const store = world.players;
  const club = world.clubs.find((c) => c.tier === 1 && c.players.length >= 12 && c.players.length < MAX_SQUAD)!;
  world.userClubId = club.id;
  for (const c of world.clubs) { c.finances.balance = 50_000_000; c.finances.transferBudget = 50_000_000; c.finances.wageBudget = 50_000_000; }
  const seller = world.clubs.find((c) => c.id !== club.id && c.players.length >= 12)!;
  const other = world.clubs.find((c) => c.id !== club.id && c.id !== seller.id && c.players.length >= 12)!;
  // Room in the squad, so a club is never ruled out for being full.
  other.players.length = Math.min(other.players.length, 12);
  const p = seller.players.find((x) => !store.hasFlag(x, PlayerFlag.Youth))!;
  store.morale[p] = 70;
  world.day = 10;
  return { world, club, p, other };
}

test('a new signing turns every transfer down for six months, then listens again', () => {
  const { world, club, p, other } = setup();
  assert.equal(settledUntil(world, p), null);
  completeTransfer(world, club, p, 50_000, 100_000, seasonEndDay(2));
  assert.equal(settledUntil(world, p), 10 + SETTLED_DAYS);
  assert.match(settledMoveBlock(world, p)!, /until 10 January 2027\./);
  assert.match(settledRenewalBlock(world, p)!, /won't talk about a new one/);

  // A bid accepted all the same: he says no, every time.
  for (let i = 0; i < 10; i++) {
    const o: IncomingOffer = { id: world.nextOfferId++, playerIdx: p, buyingClubId: other.id, fee: 9_000_000, expiresOnDay: world.day + 14, status: 'open', stance: 'keen' };
    world.incomingOffers.push(o);
    assert.equal(stanceOf(world, o), 'staying');
    const due = acceptIncomingOffer(world, o);
    while (world.day < due) { world.day++; processDeals(world); }
    assert.ok(!world.incomingOffers.includes(o));
    assert.equal(world.players.clubId[p], club.id);
    // Being put up for sale against his will hurts: often enough, and he would want to go.
    world.players.morale[p] = 70;
  }
  // Nor do clubs bid for him, listed or not.
  world.day = 12;
  world.players.setFlag(p, PlayerFlag.Transferable, true);
  for (let i = 0; i < 60; i++) { generateListedBids(world); generateIncomingOffers(world); }
  assert.ok(!world.incomingOffers.some((o) => o.playerIdx === p));

  world.day = 10 + SETTLED_DAYS;
  assert.equal(settledUntil(world, p), null);
  for (let i = 0; i < 60; i++) generateListedBids(world);
  assert.ok(world.incomingOffers.some((o) => o.playerIdx === p));
  pruneSignatures(world);
  assert.equal(world.signatures![p], undefined);
});

test('a renewal holds him too; one in the last season of his deal may still renew', () => {
  const { world, club } = setup();
  const store = world.players;
  const p = club.players.find((x) => store.ageOn(x, world.year, 181) < 30)!;
  store.morale[p] = 70;
  const t = openTalks(world, club, p, 'renewal');
  submitOffer(world, t, { fee: 0, ...offerMatching(t.demands, t.demands.maxYears), wage: t.demands.wage * 2 });
  for (let i = 0; i < 10 && world.signatures?.[p] === undefined; i++) { world.day++; processDeals(world); }
  assert.equal(world.signatures?.[p]?.clubId, club.id);
  assert.notEqual(settledMoveBlock(world, p), null);
  store.contractUntil[p] = seasonEndDay(world.season + 2);
  assert.notEqual(settledRenewalBlock(world, p), null);
  store.contractUntil[p] = seasonEndDay(world.season);
  assert.equal(settledRenewalBlock(world, p), null);
});

test('an unhappy player listens, and a new signing can go straight out on loan', () => {
  const { world, club, p, other } = setup();
  world.players.morale[p] = 20;
  completeTransfer(world, club, p, 50_000, 100_000, seasonEndDay(2));
  // Whatever upset him was at his old club.
  assert.notEqual(settledUntil(world, p), null);
  world.players.morale[p] = 30;
  assert.equal(settledUntil(world, p), null);
  world.players.morale[p] = 70;
  world.transferRequests = { [p]: { day: world.day, status: 'open' } };
  assert.equal(settledUntil(world, p), null);
  world.transferRequests = {};
  startLoan(world, club, other, p, 0.5);
  assert.equal(loanOf(world, p)?.loanClubId, other.id);
  // Lent out, he still belongs to the club he chose.
  assert.notEqual(settledMoveBlock(world, p), null);
});

test('a career from before signatures were kept goes by the transfer log', () => {
  const { world, club, p } = setup();
  completeTransfer(world, club, p, 50_000, 100_000, seasonEndDay(2));
  delete world.signatures;
  assert.equal(settledUntil(world, p), 10 + SETTLED_DAYS);
});
