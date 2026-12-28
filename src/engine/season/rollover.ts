/**
 * The season rollover.
 *
 * Everything that happens between the last match of one season and the first
 * of the next: titles awarded, clubs promoted and relegated, books balanced,
 * players developed and aged, careers ended, a new generation brought in, and
 * the transfer market run.
 *
 * This is the function that has to hold up fifty times in a row. Any bias here
 * compounds — if relegation is slightly too punishing or youth intake slightly
 * too generous, the world will have visibly drifted by season twenty.
 */

import { settleUnder21Contracts, under21ContractEnd } from '../world/under21Contracts.ts';
import { growUniquePlayers, MIN_SIGNING_AGE } from '../world/uniquePlayers.ts';
import { notePlayerEvent } from '../world/playerTimeline.ts';
import { challengeSeasonEnd } from '../world/challenges.ts';
import { honourPreContract } from '../world/agents.ts';
import { noteSignature } from '../world/settled.ts';
import { judgePhilosophy } from '../world/board.ts';
import { summerPress } from '../world/pressRoom.ts';
import { predictionVerdicts } from '../world/predictions.ts';
import { summerChemistry } from '../world/chemistry.ts';
import { summerNationalChemistry } from '../world/nationalChemistry.ts';
import { fansTrophy } from '../world/supporters.ts';
import { newsChampions, newsExtension, newsSignings } from '../world/news.ts';
import { competitionReviewsDay, withCompetitionLines } from '../world/competitionReview.ts';
import { seasonAwards } from '../world/accolades.ts';
import { holdAwardsCeremony } from '../world/awardsCeremony.ts';
import { noteLegacySeason } from '../world/legacy.ts';
import { staffSeasonEnd } from '../world/staffMarket.ts';
import { compareTableRows, sponsorshipFor, tvRightsFor, type Club } from '../model/club.ts';
import { PlayerFlag } from '../model/players.ts';
import { rollTraits } from '../model/traits.ts';
import { MAX_SQUAD, Position, SQUAD_TARGET } from '../model/positions.ts';
import { finalStandingsOrder } from './playoffs.ts';
import { applyPromotionRelegation } from './pyramid.ts';
import { nextSeasonSponsorship, sponsorBonus } from '../world/commercial.ts';
import { affiliateFee, affiliatesOf } from '../world/affiliates.ts';
import { under21SeasonEnd } from '../world/under21.ts';
import { under21PromotionRelegation } from '../world/under21Leagues.ts';
import { openSeasonSpells } from '../world/clubHistory.ts';
import { isCupCompetition, qualifyForCups } from './cups.ts';
import {
  applyAgeing, generateYouthIntake, processRetirements, revalueSquads, revisePotential,
} from '../world/progression.ts';
import { selectAllNationalSquads } from '../world/worldGen.ts';
import { generatePlayer, rollPotential } from '../world/playerGen.ts';
import { nationStrength } from '../world/nations.ts';
import {
  DAYS_PER_SEASON, logTransfer, seasonEndDay, seasonEndYear,
  type HallOfFameEntry, type SeasonAwardLine, type SeasonRecord, type World,
} from '../world/world.ts';
import { startSeason, type SeasonContext } from './seasonEngine.ts';
import { pruneCompetitionRecords } from '../world/records.ts';
import { payTitleBonuses, pruneExtras } from '../world/contractTerms.ts';
import { recordAbilities } from '../world/abilityHistory.ts';
import { noteTrophy, ownerSeasonEnd } from '../world/owners.ts';
import { returnLoans, wageBill } from '../world/loans.ts';
import { settleLoanObligations } from '../world/loanClauses.ts';
import { completeDueMoves } from '../world/deals.ts';
import { clubBooks, settlement } from './books.ts';
import { beginSeasonReview, postSeasonReview } from './seasonReview.ts';
import { captureFinishes, seasonObjectives, seasonReckoning } from '../world/career.ts';

export interface RolloverReport {
  season: number;
  year: number;
  champions: Array<{ competition: string; winner: string }>;
  promoted: number;
  relegated: number;
  retired: number;
  youthIntake: number;
  transfers: number;
  bankruptcies: string[];
  inductees: string[];
}

export function endSeason(world: World, ctx: SeasonContext): RolloverReport {
  // Any competition of the manager's not reviewed yet gets its review before the season is wiped.
  withCompetitionLines(world, () => competitionReviewsDay(world, true));
  // Pairs split up are forgotten; the rest lose a little over the break.
  summerChemistry(world);
  // A national side's pairs hardly fade: they meet again next summer.
  summerNationalChemistry(world);
  // The papers look back at their tips, and the board at the manager's finish against them.
  predictionVerdicts(world);
  // The press's grudges and friendships soften over the summer.
  summerPress(world);
  const report: RolloverReport = {
    season: world.season,
    year: world.year,
    champions: [],
    promoted: 0,
    relegated: 0,
    retired: 0,
    youthIntake: 0,
    transfers: 0,
    bankruptcies: [],
    inductees: [],
  };

  const record: SeasonRecord = {
    season: world.season,
    year: world.year,
    champions: [],
    playerOfTheYear: -1,
    topScorer: { player: -1, points: 0 },
    youngPlayerOfTheYear: -1,
    mostImproved: { player: -1, gain: 0 },
    youngestPlayer: -1,
    dissolved: [],
  };

  // Everyone's ability as the season closes, for the charts.
  recordAbilities(world);
  awardTitles(world, report, record);
  // The season's individual awards — the leagues' and the world's — while
  // everyone is still where he played it.
  recordSeasonAwards(world, ctx, record);
  withCompetitionLines(world, () => {
    const nights = seasonAwards(world, record, seasonAwardLines(world, record));
    // The manager's league and club hold their awards night, for the ceremony.
    holdAwardsCeremony(world, nights);
  });
  // The user's season review reads the tables and books before they are settled.
  const review = beginSeasonReview(world, ctx);
  // Next season's continental places and super cups go on this season's results.
  qualifyForCups(world);
  settleFinances(world, report, record);
  // The owner's verdict on his wish — and his money, if the club ended in the red.
  ownerSeasonEnd(world);
  // The board weigh the season against what the club stands for.
  judgePhilosophy(world);
  const finishes = captureFinishes(world);
  // The manager's club and league as the season ended, for his legacy: before anyone goes up or down.
  const legacyClub = world.userClubId;
  const legacyLeague = world.clubs[legacyClub]?.leagueId ?? -1;
  applyPromotionRelegation(world, report);
  // The under-21 divisions trade their sides too: the promotion playoff's first two up, the last two down.
  under21PromotionRelegation(world);
  // Every board judges its coach's season — before the summer's contracts
  // run out, so a club that parts with the user renews its own players.
  seasonReckoning(world, record, finishes);
  // The season on the manager's record, now the boards have judged it.
  noteLegacySeason(world, finishes, legacyClub, legacyLeague);
  // A challenge the career began with: done, failed, or still on.
  challengeSeasonEnd(world, world.season);

  revisePotential(world, ctx.stats);
  applyAgeing(world);
  // The real players still growing put on their inches.
  growUniquePlayers(world);
  // A summer's growth can earn a player a trait.
  for (let i = 0; i < world.players.count; i++) if (world.players.isActive(i)) rollTraits(world.players, i);

  const retired = processRetirements(world);
  report.retired = retired.length;
  inductHallOfFame(world, retired, report);

  // Deals done since the winter window shut go through as the summer one
  // opens — after retirements, before contracts run out and squads are trimmed.
  completeDueMoves(world, (world.season + 1) * DAYS_PER_SEASON);

  promoteYouth(world);
  report.youthIntake = generateYouthIntake(world).length;

  // Surplus players are released before the window opens, so they have a
  // chance to be picked up by someone else rather than simply vanishing.
  trimSquads(world);
  report.transfers = runTransferWindow(world);
  // Under-21 sides lose their 22-year-olds every summer and the free list rarely has enough to replace them.
  topUpUnder21Sides(world);
  // Small print on contracts that ran out, or on players who moved, goes.
  pruneExtras(world);
  // The backrooms too: contracts up, the old retiring, places filled.
  staffSeasonEnd(world);
  revalueSquads(world);
  selectAllNationalSquads(world);

  if (review !== null) postSeasonReview(world, review);
  world.history.push(record);

  // Reset for the new season.
  world.season++;
  pruneCompetitionRecords(world);
  world.transferLog = world.transferLog.filter((t) => t.season >= world.season - 1);
  ctx.stats.clear();
  ctx.detailedResults.clear();
  startSeason(world, ctx);
  // Everyone's spell at his club runs on into the new season — or starts with it.
  openSeasonSpells(world);
  seasonObjectives(world);

  return report;
}

// ---- Titles ---------------------------------------------------------------

function awardTitles(world: World, report: RolloverReport, record: SeasonRecord): void {
  for (const comp of world.competitions) {
    if (comp.kind !== 'league' || comp.table.length === 0) continue;
    const sorted = [...comp.table].sort(compareTableRows);
    if (sorted[0].played === 0) continue;

    // Where a championship playoff was contested, its winner is champion —
    // not necessarily whoever topped the regular-season table.
    const finalOrder = finalStandingsOrder(comp);
    const winner = finalOrder[0];
    comp.champion = winner;
    record.champions.push({ competitionId: comp.id, winner });

    const club = world.clubs[winner];
    if (club !== undefined) {
      club.titlesWon++;
      payTitleBonuses(world, club.id, comp.name);
      noteTrophy(world, club.id);
      fansTrophy(world, club.id);
      // Winning raises a club's standing, which raises the players it can sign.
      club.reputation = Math.min(10000, Math.round(club.reputation * 1.035 + 60));
      if (comp.tier === 1) {
        report.champions.push({ competition: comp.name, winner: club.name });
        for (const p of club.players) {
          world.players.careerTitles[p] = Math.min(65535, world.players.careerTitles[p] + 1);
        }
      }
    }

    // Prize money down the final standings (playoff-adjusted where applicable).
    finalOrder.forEach((clubId, i) => {
      const c = world.clubs[clubId];
      if (c === undefined) return;
      const share = comp.prizePool * Math.pow(0.82, i);
      c.finances.prizeMoney += Math.round(share);
      c.finances.balance += Math.round(share);
      c.finances.seasonIncome += Math.round(share);
    });
  }

  // Cup winners were crowned — and paid — the day of their final; the season
  // record and the trophy cabinets catch up here — and the papers report the lot.
  for (const comp of world.competitions) {
    const bracket = comp.cup?.bracket;
    if (!isCupCompetition(comp) || comp.cup?.season !== world.season || bracket == null || !bracket.resolved) continue;
    const winner = bracket.finalOrder[0];
    record.champions.push({ competitionId: comp.id, winner });
    const club = world.clubs[winner];
    if (club === undefined) continue;
    // Into the club's trophy cabinet — but not a player's career titles,
    // which are league titles (the Hall of Fame is calibrated on those).
    club.titlesWon++;
    if (comp.kind === 'continental' || comp.kind === 'clubworld') {
      report.champions.push({ competition: comp.name, winner: club.name });
    }
  }
  newsChampions(world, record.champions);
}

// ---- Finances -------------------------------------------------------------

/**
 * Balance the books.
 *
 * Income is sponsorship, television, merchandise and whatever gate receipts
 * accumulated during the season; expenditure is wages plus running costs.
 * Clubs that lose money for three consecutive seasons are dissolved — which is
 * rare, but real, and is what stops the user from being able to overspend
 * indefinitely.
 */
function settleFinances(world: World, report: RolloverReport, record: SeasonRecord): void {
  const store = world.players;
  const dissolved: Club[] = [];

  const user = world.userClubId >= 0 ? world.clubs[world.userClubId] : undefined;
  if (user !== undefined) {
    // The sponsor pays for where the club finished; the affiliates are paid their fee.
    const league = world.competitions[user.leagueId];
    const finish = league !== undefined ? finalStandingsOrder(league).indexOf(user.id) + 1 : 0;
    if (finish > 0) sponsorBonus(world, user, finish);
    for (const a of affiliatesOf(world, user)) a.finances.balance += affiliateFee(user);
  }

  for (const club of world.clubs) {
    const f = club.finances;
    const books = clubBooks(world, club);
    const income = books.totalIncome;

    f.balance += settlement(books, f);

    if (f.balance < 0) f.seasonsInDebt++;
    else f.seasonsInDebt = 0;

    // The board recalculates next season's budget from what the club can bear.
    f.wageBudget = Math.max(60_000, Math.round((income * 0.7 + Math.max(0, f.balance) * 0.2)));
    f.transferBudget = Math.max(0, Math.round(f.balance * 0.25));
    f.seasonIncome = 0;
    f.seasonExpenditure = 0;
    f.prizeMoney = 0;
    f.bonuses = 0;

    // Sponsorship follows reputation, so success compounds and decline bites —
    // unless the club has a deal that runs on.
    f.sponsorshipIncome = club === user ? nextSeasonSponsorship(world, club) : sponsorshipFor(club.reputation);
    f.tvRightsIncome = tvRightsFor(club.reputation);

    if (f.seasonsInDebt >= 3 && f.balance < -500_000) dissolved.push(club);
  }

  // The season's wages are settled, loans split and all: everyone out on loan
  // goes home — before a club that has gone under can take them down with it.
  // Obligations to buy are paid first: those players stay where they are.
  settleLoanObligations(world);
  returnLoans(world);

  for (const club of dissolved) {
    report.bankruptcies.push(club.name);
    record.dissolved.push(club.id);
    // Players are released rather than deleted; they become free agents.
    for (const p of [...club.players, ...club.youthPlayers]) {
      store.clubId[p] = -1;
    }
    club.players = [];
    club.youthPlayers = [];
    // The club restarts in the lowest division with minimal resources.
    club.reputation = Math.round(club.reputation * 0.45);
    club.finances.balance = 50_000;
    club.finances.seasonsInDebt = 0;
  }
}

// ---- Youth and squads -----------------------------------------------------

// Squads are capped at MAX_SQUAD: without a cap, clubs absorb every academy
// graduate every year and squads grow without bound — which quietly doubles
// the world's player population over a couple of decades.

/** Move youth players who have come of age into the senior squad. */
function promoteYouth(world: World): void {
  const store = world.players;
  for (const club of world.clubs) {
    const staying: number[] = [];
    for (const p of club.youthPlayers) {
      const age = store.ageOn(p, world.year, 181);
      if (age >= 19) {
        // Only prospects worth a contract, and only if there is room.
        const worthKeeping =
          (store.potentialAbility[p] > 700 && club.players.length < MAX_SQUAD) ||
          club.players.length < 12;
        if (worthKeeping) {
          club.players.push(p);
          notePlayerEvent(world, p, { kind: 'promoted', clubId: club.id });
          store.setFlag(p, PlayerFlag.Youth, false);
          store.contractUntil[p] = seasonEndDay(world.season + 2);
        } else {
          store.clubId[p] = -1;
          store.setFlag(p, PlayerFlag.Youth, false);
        }
      } else {
        staying.push(p);
      }
    }
    club.youthPlayers = staying;
  }
}

/**
 * Release players a club has no room for, weakest first, while keeping enough
 * cover at every position to field a team.
 */
function trimSquads(world: World): void {
  const store = world.players;
  for (const club of world.clubs) {
    if (club.players.length <= MAX_SQUAD) continue;

    const ranked = [...club.players].sort(
      (a, b) => store.currentAbility[b] - store.currentAbility[a],
    );
    const kept: number[] = [];
    const counts = new Map<number, number>();

    for (const p of ranked) {
      const pos = store.position[p] as Position;
      const have = counts.get(pos) ?? 0;
      // Never release below the minimum cover a position needs.
      const minimum = pos === Position.Libero || pos === Position.Setter ? 2 : 2;
      if (kept.length < MAX_SQUAD || have < minimum) {
        kept.push(p);
        counts.set(pos, have + 1);
      } else {
        store.clubId[p] = -1;
        logTransfer(world, p, club.id, -1, 0);
      }
    }
    club.players = kept;
  }
}

/**
 * The transfer window.
 *
 * Contracts that have expired put players on the market; clubs then fill their
 * weakest positions with the best player they can afford, richest club first.
 * Volleyball transfers are overwhelmingly free agency at contract end, so
 * that is what is modelled rather than a fee-driven market.
 */
function runTransferWindow(world: World): number {
  const store = world.players;
  let moves = 0;

  // Expire contracts: every one that runs out on 30 June this season.
  const freeAgents: number[] = [];
  const userLeavers: number[] = [];
  // Where each player let go came from, and who signed whom — for the papers.
  const leftFrom = new Map<number, number>();
  const signings: Array<{ playerIdx: number; from: number; to: number }> = [];
  const lastDay = seasonEndDay(world.season);
  // Under-21 sides' contracts run to the age limit: there, the senior club keeps a player or lets him go.
  for (const p of settleUnder21Contracts(world)) leftFrom.set(p, -1);
  for (let i = 0; i < store.count; i++) {
    if (!store.isActive(i) || store.hasFlag(i, PlayerFlag.Youth)) continue;
    if (store.clubId[i] < 0) {
      // A boy without a club waits until he is old enough for one to sign him.
      if (store.ageOn(i, world.year, 181) >= MIN_SIGNING_AGE) freeAgents.push(i);
      continue;
    }
    if (store.contractUntil[i] <= lastDay) {
      const club = world.clubs[store.clubId[i]];
      // The user renews their own players by negotiating; anyone left
      // unsigned walks out on a free.
      if (club !== undefined && club.id === world.userClubId) {
        // His agent lined a move up while he went unrenewed: he goes there, not onto the free list.
        if (honourPreContract(world, i)) {
          userLeavers.push(i);
          continue;
        }
        club.players = club.players.filter((p) => p !== i);
        logTransfer(world, i, club.id, -1, 0);
        store.clubId[i] = -1;
        freeAgents.push(i);
        userLeavers.push(i);
        continue;
      }
      const loyalty = store.getAttr(i, 'loyalty') / 20;
      const ambition = store.getAttr(i, 'ambition') / 20;
      // A player at a club well below their level moves on; a loyal one stays.
      const clubLevel = club !== undefined ? club.reputation / 10000 : 0;
      const playerLevel = store.currentAbility[i] / 2000;
      const wantsOut = playerLevel > clubLevel + 0.12 ? ambition * 0.9 : 0.25;

      if (world.rng.chance(Math.min(0.92, wantsOut * (1.25 - loyalty * 0.6)))) {
        if (club !== undefined) club.players = club.players.filter((p) => p !== i);
        // Leaving at the end of the contract is part of the season just ended.
        logTransfer(world, i, store.clubId[i], -1, 0);
        leftFrom.set(i, store.clubId[i]);
        store.clubId[i] = -1;
        freeAgents.push(i);
      } else {
        store.contractUntil[i] = seasonEndDay(world.season + world.rng.int(1, 3));
        if (club !== undefined) {
          noteSignature(world, i, club.id, false);
          newsExtension(world, club, i);
        }
      }
    }
  }
  if (userLeavers.length > 0) {
    const names = userLeavers.map((p) => store.fullName(p));
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
    world.messages.push({
      id: world.messages.length,
      day: world.day,
      year: world.year,
      subject: userLeavers.length > 1 ? 'Players leave on free transfers' : 'Player leaves on a free transfer',
      body: `${list} ${userLeavers.length > 1 ? 'have' : 'has'} left the club: ${userLeavers.length > 1 ? 'their contracts' : 'the contract'} ran out on 30 June ${seasonEndYear(world, world.season)} without being renewed.`,
      category: 'contract',
    });
  }

  // An under-21 side's players move up at 22: to the senior club when it has room, onto the free list when not.
  let movedUpFromManaged = 0;
  // Eligible next season: no older than 21 in the year it starts.
  const nextStart = world.startYear + world.season + 1;
  const under21Next = (p: number): boolean => nextStart - store.birthYear[p] <= 20;
  for (const club of world.clubs) {
    if (club.under21Of === undefined) continue;
    const senior = world.clubs[club.under21Of];
    for (const p of [...club.players]) {
      if (under21Next(p)) continue;
      club.players = club.players.filter((x) => x !== p);
      club.preferredLineup = club.preferredLineup.filter((x) => x !== p);
      if (club.preferredLibero === p) club.preferredLibero = -1;
      if (senior !== undefined && senior.players.length < MAX_SQUAD) {
        if (club.id === world.userClubId) movedUpFromManaged++;
        senior.players.push(p);
        store.clubId[p] = senior.id;
        logTransfer(world, p, club.id, senior.id, 0);
      } else {
        store.clubId[p] = -1;
        logTransfer(world, p, club.id, -1, 0);
        leftFrom.set(p, club.id);
        freeAgents.push(p);
      }
    }
  }

  // The board of an under-21 side the manager coaches judges the year by who went up.
  under21SeasonEnd(world, movedUpFromManaged);

  // Clubs shop in order of standing — twice round: first every club fills out
  // its core, then the depth behind it, from whoever is left. Otherwise the
  // richest would take the players who start elsewhere to sit on their bench.
  const shoppers = [...world.clubs].sort((a, b) => b.reputation - a.reputation);
  const available = new Set(freeAgents);
  // Everyone free, by position, best first — sorted once, not for every club's every need.
  const byPosition = new Map<number, number[]>();
  for (const p of available) {
    const list = byPosition.get(store.position[p]);
    if (list === undefined) byPosition.set(store.position[p], [p]);
    else list.push(p);
  }
  for (const list of byPosition.values()) list.sort((a, b) => store.currentAbility[b] - store.currentAbility[a]);

  for (const [pass, club] of [...shoppers.map((c) => [0, c] as const), ...shoppers.map((c) => [1, c] as const)]) {
    let wageRoom = club.finances.wageBudget - wageBill(world, club);

    for (const posKey of [
      Position.Setter, Position.Opposite, Position.OutsideHitter,
      Position.MiddleBlocker, Position.Libero,
    ]) {
      const have = club.players.filter((p) => store.position[p] === posKey).length;
      const target = pass === 0 && posKey !== Position.Libero ? SQUAD_TARGET[posKey] - 1 : SQUAD_TARGET[posKey];
      let need = target - have;
      if (need <= 0) continue;

      const room = wageRoom;
      for (const p of byPosition.get(posKey) ?? []) {
        if (need <= 0 || club.players.length >= MAX_SQUAD) break;
        if (!available.has(p) || store.wage[p] > room || (club.under21Of !== undefined && !under21Next(p))) continue;
        // A player will not drop far below their level for no reason.
        const playerLevel = store.currentAbility[p] / 2000;
        const clubLevel = club.reputation / 10000;
        if (playerLevel > clubLevel + 0.22 && world.rng.chance(0.85)) continue;

        club.players.push(p);
        store.clubId[p] = club.id;
        // An under-21 side signs him to his age limit.
        store.contractUntil[p] = club.under21Of !== undefined
          ? under21ContractEnd(world, p, world.season + 1)
          : seasonEndDay(world.season + world.rng.int(1, 4));
        noteSignature(world, p, club.id, true);
        // A summer signing belongs to the season about to start.
        logTransfer(world, p, -1, club.id, 0, world.season + 1);
        signings.push({ playerIdx: p, from: leftFrom.get(p) ?? -1, to: club.id });
        available.delete(p);
        wageRoom -= store.wage[p];
        need--;
        moves++;
      }
    }

    // Rebuild the preferred lineup around whoever is now at the club.
    if (pass === 1) refreshPreferredLineup(world, club);
  }

  newsSignings(world, signings);
  return moves;
}

/**
 * Every under-21 side starts the season with a squad: whatever the summer left it short of, at each
 * position, is made up with youngsters from its region (generated, as an academy intake is), signed
 * to their age limit. Without this the sides empty out within a few seasons and lose every match by
 * default.
 */
export function topUpUnder21Sides(world: World): number[] {
  const store = world.players;
  const created: number[] = [];
  for (const club of world.clubs) {
    if (club.under21Of === undefined) continue;
    let added = false;
    for (const pos of [Position.Setter, Position.Opposite, Position.OutsideHitter, Position.MiddleBlocker, Position.Libero]) {
      const target = pos === Position.Libero ? SQUAD_TARGET[pos] : SQUAD_TARGET[pos] - 1;
      let need = target - club.players.filter((p) => store.position[p] === pos).length;
      while (need-- > 0 && club.players.length < MAX_SQUAD) {
        const idx = generatePlayer(store, world.rng, {
          nation: club.nation,
          age: world.rng.int(16, 18),
          potential: rollPotential(world.rng, nationStrength(club.nation)),
          position: pos,
          currentYear: world.year,
          isRegen: true,
        });
        store.clubId[idx] = club.id;
        store.wage[idx] = Math.round(6_000 + (club.reputation / 10000) * 20_000);
        store.contractUntil[idx] = under21ContractEnd(world, idx, world.season + 1);
        notePlayerEvent(world, idx, { kind: 'academy', clubId: club.id });
        club.players.push(idx);
        created.push(idx);
        added = true;
      }
    }
    if (added) refreshPreferredLineup(world, club);
  }
  return created;
}

export function refreshPreferredLineup(world: World, club: Club): void {
  const store = world.players;
  const best = (pos: Position): number[] =>
    club.players
      .filter((p) => store.position[p] === pos)
      .sort((a, b) => store.currentAbility[b] - store.currentAbility[a]);

  const s = best(Position.Setter);
  const o = best(Position.Opposite);
  const oh = best(Position.OutsideHitter);
  const mb = best(Position.MiddleBlocker);
  const li = best(Position.Libero);

  if (s.length && o.length && oh.length >= 2 && mb.length >= 2) {
    club.preferredLineup = [s[0], oh[0], mb[0], o[0], oh[1], mb[1]];
  }
  if (li.length) club.preferredLibero = li[0];
}

// ---- Records --------------------------------------------------------------

/** Minimum appearances for a performance-based season award to mean anything. */
const MIN_MATCHES_FOR_AWARD = 8;

function recordSeasonAwards(world: World, ctx: SeasonContext, record: SeasonRecord): void {
  const store = world.players;
  let bestScore = -Infinity;
  let bestPoints = 0;
  let bestYoungScore = -Infinity;
  let youngestAge = Infinity;

  for (const [p, line] of ctx.stats) {
    if (line.matches < MIN_MATCHES_FOR_AWARD) continue;
    const points = line.attackKills + line.serveAces + line.blockPoints;
    if (points > bestPoints) {
      bestPoints = points;
      record.topScorer = { player: p, points };
    }
    // Player of the year weighs efficiency as well as volume.
    const efficiency = line.attacksTotal > 0
      ? (line.attackKills - line.attackErrors - line.attackBlocked) / line.attacksTotal
      : 0;
    const score = points * (0.75 + efficiency);
    if (score > bestScore) {
      bestScore = score;
      record.playerOfTheYear = p;
    }

    // The breakthrough award: same merit, restricted to young players.
    const age = store.ageOn(p, world.year, 181);
    if (age <= 21 && score > bestYoungScore) {
      bestYoungScore = score;
      record.youngPlayerOfTheYear = p;
    }
    if (age < youngestAge) {
      youngestAge = age;
      record.youngestPlayer = p;
    }
  }

  // Most improved: the biggest rise in current ability since the season
  // began, among players who actually took the field for it.
  for (const [p, startCA] of ctx.seasonStartAbility) {
    const line = ctx.stats.get(p);
    if (line === undefined || line.matches < MIN_MATCHES_FOR_AWARD) continue;
    const gain = store.currentAbility[p] - startCA;
    if (gain > record.mostImproved.gain) {
      record.mostImproved = { player: p, gain };
    }
  }
}

/** The world's other honours of the season, for its awards night: the top scorer, the most improved, the youngest regular. */
function seasonAwardLines(world: World, record: SeasonRecord): SeasonAwardLine[] {
  const store = world.players;
  const describe = (p: number): string => {
    const club = store.clubId[p] >= 0 ? world.clubs[store.clubId[p]] : undefined;
    return club !== undefined ? `${store.fullName(p)} (${club.name})` : store.fullName(p);
  };

  const lines: SeasonAwardLine[] = [];
  if (record.topScorer.player >= 0) {
    lines.push({
      label: 'Top Scorer', playerIdx: record.topScorer.player,
      detail: `${describe(record.topScorer.player)}, ${record.topScorer.points} pts`,
    });
  }
  if (record.mostImproved.player >= 0) {
    lines.push({
      label: 'Most Improved', playerIdx: record.mostImproved.player,
      detail: `${describe(record.mostImproved.player)}, ability +${record.mostImproved.gain}`,
    });
  }
  if (record.youngestPlayer >= 0) {
    const age = store.ageOn(record.youngestPlayer, world.year, 181);
    lines.push({
      label: 'Youngest Player', playerIdx: record.youngestPlayer,
      detail: `${describe(record.youngestPlayer)}, age ${age}`,
    });
  }
  return lines;
}

/**
 * Hall of Fame induction.
 *
 * Deliberately strict. A Hall of Fame that admits every competent professional
 * is worthless by season thirty; this one should admit a handful a year, so
 * that appearing on the list still means something after four decades.
 */
function inductHallOfFame(world: World, retired: number[], report: RolloverReport): void {
  const store = world.players;
  for (const p of retired) {
    const points = store.careerPoints[p];
    const titles = store.careerTitles[p];
    const caps = store.nationalCaps[p];
    const peak = store.potentialAbility[p];

    const score = points / 90 + titles * 22 + caps * 0.9 + (peak > 1650 ? 55 : 0);
    if (score < 175) continue;

    const citation = titles >= 6
      ? `${titles}-time national champion`
      : peak > 1750
        ? 'One of the finest players of their generation'
        : titles > 0
          ? `${titles}-time champion and long-serving professional`
          : 'A career of sustained excellence';

    const entry: HallOfFameEntry = {
      player: p,
      inductedYear: world.year,
      careerPoints: points,
      titles,
      caps,
      citation,
    };
    world.hallOfFame.push(entry);
    store.setFlag(p, PlayerFlag.HallOfFame, true);
    report.inductees.push(store.fullName(p));
  }
}
