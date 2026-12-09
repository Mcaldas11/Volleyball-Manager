import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SQUAD } from '../model/positions.ts';
import { generateWorld } from './worldGen.ts';
import { stubManager, type World } from './world.ts';
import { openTalks, processDeals, submitOffer } from './deals.ts';
import { askBoardToBack, boardBackingBlock, boardBackingChance } from './boardBacking.ts';

type Club = World['clubs'][number];

function setup(seed: number): { world: World; club: Club; target: number } {
  const world = generateWorld({ seed, startYear: 2026, scale: 'small', manager: stubManager() });
  const club = world.clubs.find((c) => c.tier === 1 && c.players.length >= 10 && c.players.length < MAX_SQUAD - 1)!;
  world.userClubId = club.id;
  const seller = world.clubs.find((c) => c.id !== club.id && c.players.length >= 10)!;
  const store = world.players;
  const target = seller.players.slice().sort((a, b) => store.currentAbility[b] - store.currentAbility[a])[0]!;
  // No money at all: the deal can only go through on the board's word.
  club.finances.balance = -100_000;
  club.finances.transferBudget = 0;
  return { world, club, target };
}

test('a club with no faith in its manager will not back a deal', () => {
  const { world, club, target } = setup(11);
  club.boardConfidence = 20;
  const t = openTalks(world, club, target, 'transfer');
  assert.equal(boardBackingChance(world, club, t, 500_000), 0);
  const answer = askBoardToBack(world, club, t, 500_000);
  assert.match(answer, /would not hear of it/);
  assert.equal(t.boardBacked, undefined);
  assert.match(boardBackingBlock(t) ?? '', /already said no/);
});

test('the board answers once a deal', () => {
  const { world, club, target } = setup(12);
  club.boardConfidence = 90;
  const t = openTalks(world, club, target, 'transfer');
  askBoardToBack(world, club, t, 1);
  assert.equal(t.boardAsked, true);
  const again = askBoardToBack(world, club, t, 1);
  assert.match(again, /already/);
  assert.ok(world.messages.some((m) => m.subject.startsWith('Board meeting:')));
});

test('a deal the board backs goes through with the club in the red', () => {
  let done = false;
  for (let seed = 20; seed < 40 && !done; seed++) {
    const { world, club, target } = setup(seed);
    club.boardConfidence = 95;
    const t = openTalks(world, club, target, 'transfer');
    askBoardToBack(world, club, t, 300_000);
    if (t.boardBacked !== true) continue;
    // Fee agreed and terms that meet his demands, all of it past the budget.
    t.stage = 'terms';
    t.agreedFee = 300_000;
    const d = t.demands;
    submitOffer(world, t, { fee: t.agreedFee, wage: d.wage, role: d.role, years: d.minYears, agentFee: d.agentFee ?? 0, releaseClause: d.clauseMax ?? 0 });
    for (let i = 0; i < 10 && world.players.clubId[target] !== club.id; i++) { world.day++; processDeals(world); }
    if (world.players.clubId[target] !== club.id) continue;
    assert.ok(club.finances.balance < -300_000, 'the fee is paid from an empty bank');
    done = true;
  }
  assert.ok(done, 'some seed should give a backed deal he signs');
});

test('the board can back a staff hire past the staff budget, once', async () => {
  const { openStaffTalks } = await import('./staffDeals.ts');
  const { askBoardToBackStaff } = await import('./boardBacking.ts');
  const { topUpStaffPool } = await import('./staffMarket.ts');
  const { world, club } = setup(13);
  topUpStaffPool(world);
  club.boardConfidence = 90;
  const s = world.staff.find((x) => x !== undefined && x.clubId < 0)!;
  const t = openStaffTalks(world, club, s);
  askBoardToBackStaff(world, club, t, 'him', 50_000);
  assert.equal(t.boardAsked, true);
  assert.match(askBoardToBackStaff(world, club, t, 'him', 50_000), /already/);
  club.boardConfidence = 10;
  const other = world.staff.find((x) => x !== undefined && x.clubId < 0 && x.id !== s.id)!;
  const t2 = openStaffTalks(world, club, other);
  assert.match(askBoardToBackStaff(world, club, t2, 'him', 50_000), /would not hear of it/);
  assert.equal(t2.boardBacked, undefined);
});
