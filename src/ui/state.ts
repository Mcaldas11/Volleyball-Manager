/**
 * Game state for the UI.
 *
 * A deliberately thin layer: the engine owns the world and all the rules, and
 * this only holds what the *interface* needs — which club the user manages,
 * which screen is open, which player is selected, and the last match they
 * watched. Nothing here may contain simulation logic; if a rule lives in the
 * UI it cannot be tested headlessly or run in a fifty-season career.
 */

import { ageToday } from '../engine/world/world.ts';
import { triggerBuyClause } from '../engine/world/loanClauses.ts';
import { recommendBlock, recommendToSeniorCoach, type RecommendKind } from '../engine/world/under21Recommend.ts';
import { letUnder21PlayerGo, under21RenewalIsMine } from '../engine/world/under21Contracts.ts';
import { askForFirstTeamJob, firstTeamAskBlock } from '../engine/world/career.ts';
import { matchEvent } from './sound.ts';
import { deletePortraitsOf } from './portraits.ts';
import {
  addMission, cancelMission, isShortlisted, missionsOf, scoutEstimate, shortlistOf, toggleShortlist, type MissionSpec, type ScoutMission,
} from '../engine/world/recruitment.ts';
import { delegationOf, handlerAvailable, setDelegation, type DelegableTask, type Delegation, type Handler } from '../engine/world/delegation.ts';
import { cancelStaffHire, planStaffHires, setStaffHiringBrief, staffHiringDelegate, staffHiringOf, type StaffHiringBrief, type StaffHiringState } from '../engine/world/staffHiring.ts';
import {
  cancelDirectorTask, delegateDeal, directorBlock, directorOf, directorTaskFor, directorTasks, type DirectorTask,
} from '../engine/world/director.ts';
import { deadlineToday, type DeadlinePlan } from '../engine/world/deadline.ts';
import { agentProfile, preContractOf, type AgentProfile, type PreContract } from '../engine/world/agents.ts';
import { showUniqueFaces } from './uniqueFaces.ts';
import { isCameraMode, type CameraMode } from './courtCameras.ts';
import {
  addPlanTarget, firstGap, isPlanTarget, planCandidates, removePlanTarget, squadPlan, type SquadPlan,
} from '../engine/world/squadPlanner.ts';
import { acceptSuggestion, declineSuggestion, meetingsOf, type StaffMeeting } from '../engine/world/staffMeeting.ts';
import { applyPreferences, loadPreferences, savePreferences, type Preferences } from './preferences.ts';
import { loadManagerProfile, saveManagerProfile } from './managerProfile.ts';
import { playAroundTheLeague, type AroundTheLeague } from '../engine/season/aroundTheLeague.ts';
import { canWatch, commitWatched, intlFixture, nextWatchDayAll, spectatorSetup, watchableToday, watchAngle, watchListToday, type WatchAngle } from '../engine/season/spectator.ts';
import { bookCamp, type CampKind } from '../engine/world/camp.ts';
import { requestLowerTarget, requestWages } from '../engine/world/board.ts';
import { askBoardToBack, askBoardToBackStaff } from '../engine/world/boardBacking.ts';
import { setUiGame } from './gameGender.ts';
import { arrangeFriendly, frameOf, toggleFrame, toggleWatch } from '../engine/world/nationalExtras.ts';
import { recommendToYouthSide, sentDownTo, toggleSendDown } from '../engine/world/youthNational.ts';
import { spendTheRest, type CoachBackground } from '../engine/world/coachBackground.ts';
import { startCourse } from '../engine/world/courses.ts';
import { requestExpansion, requestRenovation } from '../engine/world/supporters.ts';
import { matchAtmosphere } from '../engine/world/arena.ts';
import { askOwner } from '../engine/world/owners.ts';
import { atRisk, chooseTreatment, type InjuryCase, type Treatment } from '../engine/world/treatment.ts';
import { menteesOf, mentorBlock, mentorOf, setMentor } from '../engine/world/mentoring.ts';
import { rivalryName, rivalsOf, type Rivalry } from '../engine/world/rivals.ts';
import { noteNationalAnalysis } from '../engine/world/analysis.ts';
import { useSyncExternalStore } from 'react';
import { applyPlan, suggestPlan, undoPlan, type GamePlan, type PlanSide } from '../engine/world/gamePlan.ts';
import type { InboxPrefs } from '../engine/world/world.ts';
import { careerFileName, careerFileStream, exportCareer, importCareer } from './saveFile.ts';
import { bidTurnedDown } from '../engine/world/offerStance.ts';
import { bareResult, reportResult } from '../engine/world/matchReports.ts';
import {
  MatchFormat, MatchSimulator, registeredLiberos, rotationSteps, simulateMatch, SUBS_PER_SET, type MatchResult, type RallyLogEntry, type ShoutKind,
  type SubstitutionPlan, type SubstitutionReason, type TeamSetup,
} from '../engine/match/engine.ts';
import { bestByAbility, refreshAbility } from '../engine/model/ability.ts';
import type { Club } from '../engine/model/club.ts';
import { matchRating, playedInMatch } from '../engine/match/playerRating.ts';
import type { PlayerMatchStats } from '../engine/match/stats.ts';
import { InjuryType, NO_CLUB, PlayerFlag } from '../engine/model/players.ts';
import { MATCHDAY_SQUAD, Position, POSITION_NAMES } from '../engine/model/positions.ts';
import { StaffRole, staffName, staffRating, type Staff } from '../engine/model/staff.ts';
import {
  backroomOf, compensationFor, longestContract, releaseStaff, roleCount, severanceFor, STAFF_SLOTS, staffBudgetRoom,
  staffInterest, staffMarket, staffOfferBlock, staffWageAsk, type StaffInterest, type StaffListing,
} from '../engine/world/staffMarket.ts';
import {
  answerStaffApproach, counterStaffApproach, openStaffTalks, setStaffListed, staffTalksBlock, staffTalksOf, staffTalksWith,
  submitStaffOffer, withdrawStaffTalks, type StaffTalks,
} from '../engine/world/staffDeals.ts';
import { cohesionEdge, cohesionOf, dressingRoom, setCaptain, setViceCaptain, type DressingRoom } from '../engine/world/dressingRoom.ts';
import { applyTalkMorale, favouriteness, giveTalk, type TalkMoment, type TalkResult, type TalkTone } from '../engine/world/teamTalk.ts';
import { answerTransferRequest, CHAT_LINES, chatBlock, chatOpening, talkToPlayer, type ChatTopic } from '../engine/world/playerTalks.ts';
import { congratulate as congratulatePlayers, congratulationBlock, honouredIn } from '../engine/world/congratulate.ts';
import {
  answerGrievance, grievanceOf, MOVE_REPLY_LINES, movePromiseOf, type MoveGrievance, type MovePromise, type MoveReply,
} from '../engine/world/blockedMoves.ts';
import { settledMoveBlock, settledRenewalBlock } from '../engine/world/settled.ts';
import { requestUpgrade, upgradeBlock, type FacilityKind } from '../engine/world/facilities.ts';
import { chooseSponsor, setTicketPrice } from '../engine/world/commercial.ts';
import { endAffiliation, proposeAffiliation } from '../engine/world/affiliates.ts';
import { loanToAffiliate, openPreContractTalks } from '../engine/world/deals.ts';
import { nextSeasonWageRoom, preContractBlock, preContractJoinDay } from '../engine/world/preContracts.ts';
import { challengeChecksFor, type ChallengeCheck, type ChallengeResult, type LastCall } from '../engine/match/engine.ts';
import type { BallMark } from '../engine/match/landing.ts';
import { offerStaffRole, persuadeToPlayOn, retirementPlan, willRetire, type RetirementPlan } from '../engine/world/retirement.ts';
import { interestedClubs, type ClubInterest } from '../engine/world/interest.ts';
import {
  advanceDay, applyMatchResult, forfeitIfShort, isSeasonOver, matchPrep, matchSquadClub, newSeasonContext, oppositionRead, pickLineup,
  playFixture, startSeason, toTeamSetup, type SeasonContext,
} from '../engine/season/seasonEngine.ts';
import { endSeason, type RolloverReport } from '../engine/season/rollover.ts';
import { calendarOf } from '../engine/world/calendar.ts';
import { generateWorld, type WorldScale } from '../engine/world/worldGen.ts';
import type { RealDb } from '../data/real/realDb.ts';
import {
  contractEndSeason, currentPhase, dayOfSeason, DAYS_PER_SEASON, euros, logTransfer, nextTransferWindow, seasonEndDay, SeasonPhase,
  transferWindowOn,
  type Fixture, type GameMessage, type ManagerLook, type ManagerProfile, type World,
} from '../engine/world/world.ts';
import { MAX_CONTRACT_YEARS, refusesToRenew, SquadRole, type IncomingOffer } from '../engine/world/negotiation.ts';
import { editorClearHistory, editorMovePlayer } from '../engine/world/godMode.ts';
import { releaseClauseOf, takeUpOption } from '../engine/world/contractTerms.ts';
import { defaultTactics, FORMATION_NAMES, formationOf, type Formation, type TeamTactics } from '../engine/match/tactics.ts';
import {
  activeTactic, addTactic, addTacticTarget, deleteTactic as deleteTacticSlot, loadTactic as loadTacticSlot, MAX_TACTICS,
  newTactic as newTacticSlot, renameTactic as renameTacticSlot, saveLoadedTactic, tacticSlots, type SavedTactic,
} from '../engine/model/tacticSlots.ts';
import { serialiseTacticFile, type TacticFile, tacticFromFile, tacticToFile } from '../engine/model/tacticFile.ts';
import {
  acceptNationalOffer, applyForNationalJob, applyIntlResult, askForSquad, canPlayForCountry, counterNationalOffer, declineNationalOffer,
  expressNationalInterest, nationalInterestBlock, type NationalCounter,
  askNationalContract, leaveNationalJob, matchImportance, nameSquad,
  nationalApplicationBlock, nationName, nationSetup, nextTournamentFor, postMatchReport, squadDue, squadOf,
  startNationalCareer, suggestSquad, userMatchToday, userNation, nationalTeamOf, findIntlMatch, type IntlMatch, type Tournament,
} from '../engine/world/internationals.ts';
import {
  answerOffers, applyForJobs, countHolidayDay, DEFAULT_HOLIDAY, returnDay, type HolidayPlan,
} from '../engine/world/holiday.ts';
import {
  acceptIncomingOffer, closeTalks, counterIncomingOffer, counterLoanOffer, openTalks, submitOffer, type Talks,
} from '../engine/world/deals.ts';
import {
  coachRequests, coachTalkBlock, loanOf, loansOutOf, loanStarters, MAX_SQUAD, recallFromLoan as recallPlayer,
  renewalRoom, requestLoanReport, squadSize, type LoanBuyClause, talkToLoanCoach, wageBill, wageRoom,
  type CoachTalkResult, type Loan, type LoanPlayingTime,
} from '../engine/world/loans.ts';
import {
  arrivalsFor, moveDay, pendingMoveOf, seasonOfDay, type PendingMove,
} from '../engine/world/moves.ts';
import { NATIONS } from '../engine/world/nations.ts';
import { baseNation, isYouthSide, sideAge, type YouthAge } from '../engine/world/sides.ts';
import { isCupFinal, trophyAtStake } from '../engine/season/cups.ts';
import { answerMindGame, type MindGameReply } from '../engine/world/mindGames.ts';
import { answerClubEvent } from '../engine/world/clubEvents.ts';
import { bondsOf, socialView, type Bond, type SocialView } from '../engine/world/relationships.ts';
import { startChallenge, type ChallengeId } from '../engine/world/challenges.ts';
import { createClub, draftAutoPick, draftPick, finishDraft, runDraftToUser, startDraft, type NewClub } from '../engine/world/createClub.ts';
import { rateRally } from '../engine/match/highlights.ts';
import { clubNumbers, setShirtNumber, shirtNumberOf } from '../engine/world/squadNumbers.ts';
import {
  boardArrangeFriendly, friendlyBlock, isFriendly, requestFriendly, withdrawFriendlyRequest,
} from '../engine/season/friendlies.ts';
import {
  beginTestCoaching, bookTestMatch, canBookTestMatch, endTestCoaching, settleTestMatch, testMatchToday as testFixtureToday, TEST_SIDE_NAME,
} from '../engine/season/testMatch.ts';
import {
  answerCupInvite as answerTournamentInvite, cancelCup, cupMatchTitle, hostBlock, hostCup, hostNationCup, type CupSize,
} from '../engine/season/preseasonCups.ts';
import {
  acceptContractOffer as signContractOffer, acceptJobOffer as takeJobOffer, appointManager, askForContract, startOutOfWork as startOutOfWorkCareer,
  approachClub, interestBlock, declineContractOffer as turnDownContractOffer,
  declineJobOffer as turnDownJobOffer, headCoachOf, isUnemployed, resign as resignFromClub,
} from '../engine/world/career.ts';
import { canMakeMain, justLearnt, learntPositions, makeMainPosition, positionTarget, setPositionTarget } from '../engine/world/training.ts';
import { effectivePlayerAt } from '../engine/match/court.ts';
import { injuryNotice, postMessage } from '../engine/world/inbox.ts';
import type { CourtSideline, InjuryPhase } from './courtMotion.ts';
import type { MatchInjury } from '../engine/match/injury.ts';
import type { Highlight } from '../engine/match/highlights.ts';
import {
  academyLoanBlock, academyLoanOffers, academyOffers, loanAcademyPlayer, releaseAcademyPlayer, sellAcademyPlayer,
  userYouthLeague, type AcademyLoanOffer, type AcademyOffer, type YouthLeague,
} from '../engine/world/youth.ts';
import {
  academyState, dismissCandidate, programmeBlock, programmeCost, searchBlock, searchCost, signBlock, signCandidate,
  startProgramme, startSearch, type AcademyCandidate, type AcademyState, type ProgrammeArea, type ProgrammeIntensity,
  type SearchScope,
} from '../engine/world/academy.ts';
import { notePlayerEvent, playerTimeline, type TimelineItem } from '../engine/world/playerTimeline.ts';
import { answerCallUp, answerMatchCall, askForSenior, callUpFromUnder21, managedSide, matchSquadPlayers, sendToUnder21, under21SideOf } from '../engine/world/under21.ts';
import { canRunReserves, isReserve, moveToReserves, recallFromReserves, reserveBlock } from '../engine/world/reserves.ts';
import { diagnose, emptyStats, mergeStats, opponentCounter, playStats, type Diagnosis, type Finding, type TacticChange } from '../engine/match/assistant.ts';
import { PREP_VARIANTS, runPrepLab, scoutOpponent, type LabResult, type ScoutedOpponent } from '../engine/world/prepLab.ts';
import { currentFamiliarity, overallFamiliarity } from '../engine/match/tacticFamiliarity.ts';
import { markUndone, noteDecision, type RecentPlay, type TacticDecision } from '../engine/world/tacticalDecisions.ts';
import { planAdvice, planOf, setCareerPlan, type CareerPath, type CareerPlan } from '../engine/world/academyPlans.ts';
import { seasonLabel as pastSeasonLabel } from '../engine/season/pastSeasons.ts';
import {
  answerInterviewQuestion as resolveInterviewAnswer,
  closeInterview as closeInterviewSession,
  conferenceMatch,
  declineInterview as declineInterviewSession,
  generateNationalPostMatchInterview,
  generatePostMatchInterview,
  interviewMessage,
  type AnswerResult,
  type InterviewSession,
} from '../engine/world/interviews.ts';
import { chemistryFor } from '../engine/world/chemistry.ts';
import { nationalChemistryFor } from '../engine/world/nationalChemistry.ts';
import {
  deleteSave as deleteSaveFromDb, listSaves, loadGame as readSaveWorld,
  newSaveId, saveGame as writeSaveWorld, type SaveMeta,
} from './persistence.ts';

/** One line of a one-to-one: the manager, the player, or what the room saw. */
export interface PlayerTalkLine {
  who: 'you' | 'him' | 'note';
  text: string;
  /** What it did to his morale, on a note. */
  morale?: number;
}

/** A video check under way: the point shown again, then the referee's verdict. */
export interface VideoReview {
  seq: number;
  /** The side that asked. */
  team: 0 | 1;
  /** The point being looked at, as it was played. */
  log: MatchdayLogEntry;
  /** What the referee gave. */
  call: LastCall['call'];
  /** What the side asked the video to look at. */
  check: ChallengeCheck;
  /** Null while the video is still running. */
  verdict: { overturned: boolean; text: string; mark?: BallMark } | null;
  /** Play goes on by itself once it is over — it was running when the video was asked for. */
  resume: boolean;
}

/** A one-to-one in progress. */
export interface PlayerTalk {
  p: number;
  lines: PlayerTalkLine[];
  /** What has been raised this time. */
  asked: ChatTopic[];
}

export type ScreenId =
  | 'home' | 'inbox' | 'calendar' | 'competitions' | 'squad' | 'lineup' | 'tactics' | 'rotations' | 'fixtures' | 'table'
  | 'transfers' | 'training' | 'finances' | 'staff' | 'scouting'
  | 'youth' | 'stats' | 'rankings' | 'halloffame' | 'career' | 'jobs' | 'news' | 'internationals'
  | 'dressing' | 'commercial' | 'arena' | 'facilities' |'affiliates' | 'analysis' | 'owner' | 'achievements' | 'courses' | 'editor'
  | 'planner' | 'meeting' | 'shortlist' | 'missions' | 'deadline' | 'director' | 'datahub' | 'social' | 'coaches'
  | 'diagnosis' | 'preplab' | 'legacy' | 'preview';

/** The screens that still make sense without a club — everything a manager
 *  between jobs can look at. */
export const CLUBLESS_SCREENS: ReadonlySet<ScreenId> = new Set<ScreenId>([
  'home', 'inbox', 'career', 'jobs', 'competitions', 'stats', 'rankings', 'halloffame', 'news', 'internationals',
  'achievements', 'courses', 'editor', 'social', 'coaches', 'legacy',
]);

/** The team screens a national team has as well as a club: its squad, its team sheet, its instructions, its rotations. */
export const NATIONAL_TEAM_SCREENS: ReadonlySet<ScreenId> = new Set<ScreenId>(['squad', 'lineup', 'tactics', 'rotations', 'analysis']);

/** Which of the manager's teams the team screens show, when he has a club and a country. */
export type TeamView = 'club' | 'national';

/** Whatever keeps a default team sheet and plays to instructions: a club, or a national team. */
interface SheetOwner {
  preferredLineup: number[];
  preferredLibero: number;
  preferredDefensiveLibero: number;
  preferredBench?: number[];
  preferredFormation?: Formation;
  tactics: TeamTactics;
}

export type MenuStage = 'main' | 'load' | 'createManager' | 'managerBackground' | 'managerLook' | 'worldSetup';

/** Something the game waits on — a save, a load, a career file in or out, a new world —
 *  shown in a window of its own while it runs. */
export interface GameTask {
  /** What is being done: "Saving the game". */
  title: string;
  /** Whose career and where it stands — or the file, or the world being made. */
  detail: string;
  /** The stages in order, and the one under way. */
  steps: string[];
  step: number;
  /** A big career or world: the window says it may take a while. */
  slow: boolean;
}

/** What a new career takes charge of: a club, a national team, or both. */
export type CareerMode = 'club' | 'national' | 'both';

export interface WatchedMatch {
  fixture: Fixture;
  result: MatchResult;
  homeName: string;
  awayName: string;
  /** A national team's match: the fixture's sides are nations, not clubs. */
  national?: NationalMatchRef;
}

/** One of the manager's national team's matches, at a tournament. */
export interface NationalMatchRef {
  tournamentId: number;
  matchId: number;
  /** The manager's nation. */
  nation: number;
  /** "EuroVolley 2026 · Quarter-final". */
  title: string;
}

/** One side of the match on the matchday screens: a club, or a nation. */
export interface MatchSide {
  /** Club id, or -1 for a national team. */
  clubId: number;
  /** Nation index for a national team, or -1. */
  nation: number;
  name: string;
  shortName: string;
  /** Everyone who could play for it today and their bench: the club's squad or the nation's fourteen. */
  players: number[];
}

/** The user's own club has just been crowned champion of something —
 *  triggers the trophy-lift celebration overlay. */
export interface TrophyCelebration {
  clubId: number;
  /** A national team's title: the nation, and no club. */
  nation?: number;
  competitionName: string;
}

/** The talks screen: a view onto one of `world.talks`, with the offer being
 *  drafted. The talks themselves — stage, demands, patience, any offer out
 *  for an answer — live in the world, and carry on while the screen is shut. */
export interface Negotiation {
  talksId: number;
  feeOffer: number;
  termsWage: number;
  termsRole: SquadRole;
  /** Seasons the contract runs, counting this one — it ends on 30 June. */
  termsYears: number;
  /** Loan talks: the share of his wage you offer to pay, 0-1. */
  loanShare: number;
  /** Loan talks: the playing time you promise him. */
  loanPlayingTime: LoanPlayingTime;
  /** Loan talks: a price on him, none, an option or an obligation to buy, and the fee. */
  loanClause: LoanClauseKind;
  loanClauseFee: number;
  /** Terms: the small print — see contractTerms.ts. 0 is none. */
  termsAppearance: number;
  termsTitleBonus: number;
  termsClause: number;
  termsOption: boolean;
  termsAgentFee: number;
  /** A problem with the offer itself (budget, window) before it is sent. */
  message: string | null;
}

/** The small print of an offer being put together. */
export type SmallPrint = Pick<Negotiation, 'termsAppearance' | 'termsTitleBonus' | 'termsClause' | 'termsOption' | 'termsAgentFee'>;

/** Where the browser remembers that the welcome tour has been seen. */
const WELCOME_KEY = 'vm.welcome';

/** A team talk the coach gave, and how it went. */
export interface GivenTalk {
  tone: TalkTone;
  result: TalkResult;
}

/** The staff talks screen: the offer being put together, before it is sent. */
export interface StaffNegotiation {
  talksId: number;
  /** Compensation to his club — while that is what is being agreed. */
  fee: number;
  wage: number;
  /** Seasons the contract runs, counting this one — it ends on 30 June. */
  years: number;
  /** A problem with the offer itself (budget, places) before it is sent. */
  message: string | null;
}

/** Narrowing controls for the Scouting screen's player pool. `null` on any
 *  bound means "no constraint" — the filter is simply not applied. */
export interface ScoutFilters {
  query: string;
  position: Position | null;
  ageMin: number | null;
  ageMax: number | null;
  heightMin: number | null;
  heightMax: number | null;
  /** 0 means no minimum — the ability scale never goes negative. */
  potentialMin: number;
  valueMax: number | null;
  freeAgentOnly: boolean;
  /** Only players whose contracts end this June — open to a pre-contract from 1 January. Absent in filters saved before it. */
  expiringOnly?: boolean;
}

export const DEFAULT_SCOUT_FILTERS: ScoutFilters = {
  query: '',
  position: null,
  ageMin: null,
  ageMax: null,
  heightMin: null,
  heightMax: null,
  potentialMin: 0,
  valueMax: null,
  freeAgentOnly: false,
  expiringOnly: false,
};

export interface IncomingOfferReview {
  offerId: number;
  playerIdx: number;
  buyingClubId: number;
  fee: number;
  counterFee: number;
  /** Loan offers: the terms being drafted to ask them for. */
  counterShare: number;
  counterPlayingTime: LoanPlayingTime;
  counterClause: LoanClauseKind;
  counterClauseFee: number;
  message: string | null;
  expiresOnDay: number;
}

/** A conversation with a loanee's coach about his playing time: what is being
 *  asked, how, and — once spoken — the coach's answer. */
export interface CoachTalk {
  playerIdx: number;
  request: LoanPlayingTime;
  firm: boolean;
  result: CoachTalkResult | null;
}

/** One step in the in-game back/forward history — which screen, and which
 *  player or club profile (if any) was open over it. */
interface NavEntry {
  screen: ScreenId;
  selectedPlayer: number | null;
  selectedClub: number | null;
  /** Inbox message whose season review is open full-screen. */
  selectedReview: number | null;
  /** Competition whose page is open. */
  selectedCompetition: number | null;
  /** Coach (staff id) whose profile is open. */
  selectedCoach?: number | null;
  /** Nation whose national team page is open. */
  selectedNation?: number | null;
}

function sameNav(a: NavEntry, b: NavEntry): boolean {
  return a.screen === b.screen && a.selectedPlayer === b.selectedPlayer &&
    a.selectedClub === b.selectedClub && a.selectedReview === b.selectedReview &&
    a.selectedCompetition === b.selectedCompetition && (a.selectedCoach ?? null) === (b.selectedCoach ?? null) &&
    (a.selectedNation ?? null) === (b.selectedNation ?? null);
}

/** How many steps back the header's back button remembers. */
const NAV_HISTORY_LIMIT = 50;

/** How long each day stays on screen while Continue runs the calendar on —
 *  long enough to watch the date tick over, short enough that a quiet month
 *  passes in a second or two. */
/** Something to answer before the day moves on — see GameState.pendingDecision. */
export interface PendingDecision {
  kind: 'interview' | 'offer' | 'squad';
  /** What the Continue button says while it waits. */
  label: string;
  /** Why the day can't move on yet. */
  reason: string;
  /** The press conference waiting, by its id. */
  interviewId: number | null;
  offerId: number | null;
  /** The inbox message to answer it from. */
  messageId: number | null;
}

const DAY_TICK_MS = 45;
/** A holiday runs a little quicker — the days are the assistant's. */
const HOLIDAY_TICK_MS = 110;
/** The processing window: how long the day stands before it turns, and the least time the window
 *  stays up for a single day: a glance when nothing came in, longer when there is post to see. */
const PROCESS_LEAD_MS = 60;
const PROCESS_MIN_MS = 320;
const PROCESS_POST_MS = 700;

/** Rallies the AI lets a substitution settle before it considers another. */
const AI_SUB_COOLDOWN_RALLIES = 4;
/** Chance, each rally, that the AI acts on a substitution it judges warranted. */
const AI_SUB_CHANCE = 0.5;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface MatchdaySnapshot {
  homeCourt: number[];
  awayCourt: number[];
  /** -1 if that side has no libero on the floor. */
  homeLibero: number;
  awayLibero: number;
  homeScore: number;
  awayScore: number;
  homeSets: number;
  awaySets: number;
  set: number;
  serving: 0 | 1;
  matchOver: boolean;
  /** The rotation each side stands in, P1 to P6 as 0-5; absent on a match saved before it was kept. */
  homeRotation?: number;
  awayRotation?: number;
}

/** A revealed rally, plus the court arrangement that was in effect while it
 *  was played (rotation only changes between rallies), so the live view can
 *  place each contact in its true zone for the ball animation. */
/** Someone down hurt in the live match, as the viewer plays the stoppage out. */
export interface LiveInjury {
  seq: number;
  /** The engine's own record of it — it learns whether he came off, and for whom. */
  inj: MatchInjury;
  /** The user's own player: the call is his. */
  ours: boolean;
  phase: InjuryPhase;
}

export interface MatchdayLogEntry {
  entry: RallyLogEntry;
  homeCourt: number[];
  awayCourt: number[];
  homeLibero: number;
  awayLibero: number;
  /** Sets won by each side before this rally — so a viewer still showing the
   *  rally can show the scoreboard as it stood. */
  setsBefore: [number, number];
}

/**
 * A double switch, planned: as the setter reaches zone 4 with the opposite in zone 1, a setter from the
 * bench comes on for the opposite and an opposite for the setter — three hitters at the net, the new
 * setter setting from the back row — and three rotations later, as the setter who came on reaches
 * zone 4 in his turn, the two who went off come back.
 */
export interface DoubleSwitchPlan {
  /** The bench setter and the bench opposite who come on. */
  setter: number;
  opposite: number;
  /** Made whenever its moment comes — or, called off, only the switch back still to make. */
  armed: boolean;
  /** While they are on: the setter and the opposite they replaced, and the set it was made in. */
  on: { setter: number; opposite: number; set: number } | null;
}

/** A serving specialist, planned: on for a middle blocker as he goes back to serve, and the middle back on once the serve is lost. */
export interface ServeSubPlan {
  server: number;
  armed: boolean;
  /** While he is on: the middle he replaced, and the set. */
  on: { middle: number; set: number } | null;
}

/**
 * A reception specialist, planned: on for an outside once he is in the back row and the side is to receive
 * — he serves himself first — and off for him again the moment the specialist comes round to the net.
 */
export interface ReceiveSubPlan {
  /** The outside he comes on for, and the bench player who comes on to pass. */
  hitter: number;
  receiver: number;
  armed: boolean;
  /** While he is on: the set it was made in. */
  on: { set: number } | null;
}

/**
 * The user's planned substitutions — set up in the Substitutions panel, made by themselves when their moment
 * comes, for the set they are set up in only: the next starts with none.
 */
export interface SubPlans {
  /** The set they were set up for. Absent on matches from before: the set under way. */
  set?: number;
  doubleSwitch: DoubleSwitchPlan | null;
  serveSub: ServeSubPlan | null;
  /** Absent on matches from before it. */
  receiveSub?: ReceiveSubPlan | null;
}

/** The tactic as it stood at kickoff — the side's, with its saved tactics and team sheet — to go back to once the match is over. */
interface TacticsAtKickoff {
  tactics: TeamTactics;
  slots?: SavedTactic[];
  active?: number;
  preferredLineup?: number[];
  preferredLibero?: number;
  preferredDefensiveLibero?: number;
  preferredFormation?: Formation;
}

export interface MatchdayState {
  /** The tactic as it stood at kickoff: whatever is changed during the match is for the match only. */
  tacticsAtKickoff?: TacticsAtKickoff;
  fixture: Fixture;
  /** The rest of the round in the competition, played at kick-off to unfold alongside — see aroundTheLeague.ts. */
  around?: AroundTheLeague;
  /** Home and away, as the screens show them. */
  sides: [MatchSide, MatchSide];
  /** The competition, as the banner shows it. */
  title: string;
  /** Set when the match is the manager's national team's. */
  national: NationalMatchRef | null;
  /** Team selection before kickoff, the match itself, or the break between
   *  two sets, where the user picks the six to start the next one. */
  stage: 'lineup' | 'live' | 'setBreak';
  /** Set once a set has been won; the break opens as soon as the viewer has
   *  shown that final point. */
  setBreakPending: boolean;
  /** What the AI side changed in its six for the set about to start — shown
   *  at the set break. Empty when it kept the same team. */
  opponentChanges: SubstitutionPlan[];
  userIsHome: boolean;
  /** The user's side, regardless of home/away; edited pre-kickoff and again
   *  at every set break. */
  homeLineup: number[];
  /**
   * Before the first serve: the starting sixes shown, the home side's and then the away side's — the match
   * waits on it. Absent once it is over (or on matches from before it).
   */
  intro?: 0 | 1;
  /** The introduction has been shown: it is not shown again, at a set break or after a reload. */
  introShown?: boolean;
  /** The rotation the user's side starts each set in (0 for P1) — its coach's to pick on the team sheet. Absent: P1. */
  startRotation?: number;
  /**
   * The coin toss before the match: who won it, and whether the user's side serves the first point
   * (null while the user, having won it, has still to choose). Absent until tossed.
   */
  toss?: { userWon: boolean; userServes: boolean | null };
  /** The reception libero — the only libero, unless a defensive one is named. */
  homeLibero: number;
  /** Second libero who plays whenever the team serves, or -1. */
  homeDefensiveLibero: number;
  /** The reserves named for the match: with the six and the liberos, the fourteen. */
  homeBench: number[];
  /** The liberos named for the match, fixed at kickoff — at most two. */
  homeLiberos?: number[];
  /** Reserve liberos the coach has down to play in the six rather than as the spare libero — until kickoff. */
  homeOutfieldLiberos?: number[];
  speed: 1 | 1.5 | 2;
  paused: boolean;
  /** Wall-clock ms; once reached the rally loop auto-resumes — a substitution stoppage, not a real pause. */
  pauseUntil: number | null;
  /** Rallies revealed so far, for the live commentary feed and ball animation. */
  log: MatchdayLogEntry[];
  /** Latest read from liveSim.snapshot(), refreshed after every rally. */
  snapshot: MatchdaySnapshot | null;
  /** Per team (0=home, 1=away). Resets each set, same as the engine's own limit. */
  timeoutsUsed: [number, number];
  /** Which team's timeout is currently open (pausing play for tactics/subs), or null. */
  timeoutActive: 0 | 1 | null;
  /** A side has asked for a timeout with the ball in play: the referee gives it at the next dead ball. */
  timeoutRequest?: 0 | 1 | null;
  /** A rally has been played and is still being shown: the ball is in play. */
  ballInPlay?: boolean;
  /** The set's last point has been given: the set is closed once either bench has had the chance to challenge it. */
  setEnding?: boolean;
  /** When the referee closes the decided set, wall-clock ms — once its last point has been shown. */
  setEndsAt?: number | null;
  /** The most recent substitution, either side — drives the live "X off, Y on" banner.
   *  `libero` marks a libero change rather than a regular substitution;
   *  `reason` is set when the AI made it, so the banner can say why. */
  lastSubstitution: {
    team: 0 | 1;
    outPlayerIdx: number;
    inPlayerIdx: number;
    seq: number;
    libero?: 'reception' | 'defence';
    reason?: SubstitutionReason;
    /** A planned substitution, by name — and, for a double switch, the second change made with it. */
    plan?: string;
    also?: { outPlayerIdx: number; inPlayerIdx: number };
  } | null;
  /** The user's planned substitutions — see SubPlans. */
  subPlans?: SubPlans;
  /** The user's last shout from the touchline and how it landed, for the banner;
   *  `rally` is the log length it was made at, for the wait before the next. */
  lastShout?: { kind: ShoutKind; effect: 'lifted' | 'flat' | 'tense'; seq: number; rally: number } | null;
  /** How warm each of the user's players is, 0-1: everyone warmed up before the
   *  match; on court they stay warm, on the bench they cool. Missing: warm. */
  warmth?: Map<number, number>;
  /** The user's substitutes sent to warm up. */
  warming?: Set<number>;
  /** The talks the coach has given: before the match, and at each set break, by the set it was for. */
  talks?: { prematch?: GivenTalk; sets: Record<number, GivenTalk> };
  /** The last video check, either side's, for the banner. */
  lastChallenge?: { seq: number; team: 0 | 1; overturned: boolean; verdict: string } | null;
  /** The stoppage under way is for the video, not a substitution. */
  videoCheck?: boolean;
  /** The video being looked at: the point played again on the court, then the verdict. */
  videoReview?: VideoReview | null;
  /** The coach has a panel open — the substitutions, or one player's options: play holds until it is closed. */
  coachPanel?: boolean;
  /** Play was running when he opened it: closing it starts it again. */
  pausedForPanel?: boolean;
  /** Paused by the replay of a point: play goes on once it is closed. */
  pausedForReplay?: boolean;
  /** Injuries still to be shown, each once the rally it came in has been played out. */
  injuryQueue?: LiveInjury[];
  /** The trophy this match decides — a final's — by its competition's name; null or absent for any other. */
  final?: string | null;
  /** The final won: the side lifting the trophy on the court, and who holds it — before the report. */
  trophy?: { team: 0 | 1; captain: number | null } | null;
  /** The stoppage for someone hurt under way — null when there is none. */
  injury?: LiveInjury | null;
  /** What the other bench has changed against the manager's side this match: the set it came before, and what it was. */
  opponentMoves?: Array<{ set: number; id: string; message: string; during?: boolean }>;
  /** The changes made on the assistant's word this match: change id → the decision noted, and the tactic before it. */
  assistantApplied?: Record<string, { decision: number; before: TeamTactics }>;
  /** Coaching mode has stopped play at a moment worth a look: why. The view opens the assistant on it. */
  assistantPrompt?: string | null;
  /** The moments coaching mode has stopped for already, so as not to stop twice for one. */
  assistantStops?: string[];
  /**
   * Another club's match, watched from the stands (see spectator.ts): nobody's
   * bench is the manager's — the engine coaches both sides — and at full time
   * the view goes back to `back`, where it was opened from.
   */
  spectator?: { back: NavEntry; intl?: { tournamentId: number; matchId: number } };
}

const COACHING_MODE_KEY = 'vm.coachingMode';
/** Most changes the other bench makes in a match. */
const MAX_OPPONENT_MOVES = 3;

/** Coaching mode as last chosen: off unless it was turned on. */
function readCoachingMode(): boolean {
  try {
    return window.localStorage.getItem(COACHING_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Rallies' worth of warm-up from cold to ready, and how fast a substitute cools on the bench. */
const WARM_PER_RALLY = 0.2;
const COOL_PER_RALLY = 0.02;
/** Warm enough to come on without risk. */
export const WARM_READY = 0.7;
/** How many can be warming up at once. */
export const MAX_WARMING = 4;
/** The chance of a strain coming on stone cold — less the warmer he is, none once ready. */
const COLD_STRAIN = 0.18;

const COURT_VIEW_KEY = 'vm.courtView';
const COURT_CAMERA_KEY = 'vm.courtCamera';

function readCourtCamera(): CameraMode {
  try {
    const v = window.localStorage.getItem(COURT_CAMERA_KEY);
    return isCameraMode(v) ? v : 'broadcast';
  } catch {
    return 'broadcast';
  }
}

function readCourtView(): '3d' | '2d' {
  try {
    return window.localStorage.getItem(COURT_VIEW_KEY) === '2d' ? '2d' : '3d';
  } catch {
    return '3d';
  }
}

const EXPORTED_KEY = 'vm.exported';
const BACKUP_EVERY_MS = 7 * 24 * 60 * 60 * 1000;

/** When each career was last exported as a file, by save id. */
function exportedTimes(): Record<string, number> {
  try {
    return JSON.parse(window.localStorage.getItem(EXPORTED_KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

function noteExported(id: string): void {
  try {
    window.localStorage.setItem(EXPORTED_KEY, JSON.stringify({ ...exportedTimes(), [id]: Date.now() }));
  } catch {
    // Storage blocked: the reminder simply comes again.
  }
}

/** A week or more since this career was exported — or it never has been, and it is a week old. */
function backupDue(id: string): boolean {
  const times = exportedTimes();
  const last = times[id];
  if (last === undefined) {
    // First seen now: the week counts from here, rather than nagging a brand-new career.
    noteExported(id);
    return false;
  }
  return Date.now() - last > BACKUP_EVERY_MS;
}

/** Rallies between one shout from the touchline and the next. */
export const SHOUT_COOLDOWN = 6;

/** A loan's price on the player, as the forms pick it. */
export type LoanClauseKind = 'none' | 'option' | 'obligation';

function clauseKind(c: LoanBuyClause | undefined): LoanClauseKind {
  return c === undefined ? 'none' : c.mandatory ? 'obligation' : 'option';
}

function toClause(kind: LoanClauseKind, fee: number): LoanBuyClause | undefined {
  return kind === 'none' || fee <= 0 ? undefined : { fee, mandatory: kind === 'obligation' };
}

class Game {
  world: World | null = null;
  ctx: SeasonContext = newSeasonContext();
  screen: ScreenId = 'home';
  /** The message open in the Inbox's reading pane. */
  inboxSelected: number | null = null;
  /** True while Continue is running the calendar on, day by day. */
  processing = false;
  /** The holiday options dialog, open — with the return date it offers first. */
  holidayDialog: { returnDay: number | null } | null = null;
  /** The dialog to invite a club to a friendly, while it is open. */
  friendlyDialog = false;
  /** The pre-season tournaments' window — host one, answer invitations, the brackets — while it is open. */
  cupsDialog = false;
  /** A point or play being shown again, and what it is. */
  replay: { highlight: Highlight; title: string; reel?: Highlight[]; index?: number } | null = null;
  /** The instructions left last time, offered again next time. */
  holidayPlan: HolidayPlan = DEFAULT_HOLIDAY;
  /** The processing window, up while days pass — one on Continue, many on
   *  holiday — with the inbox as it stood when it opened. */
  processingView: { kind: 'day' | 'holiday'; firstMessage: number; firstNews: number } | null = null;
  /** Away on holiday: since when, until when (null for indefinitely), and a
   *  request to come back early. */
  holiday: { since: number; until: number | null; cutShort: boolean } | null = null;
  /** The user's match that has just finished: its result stays on screen
   *  until they continue, which brings in the rest of the matchday. */
  postMatch: number | null = null;
  selectedPlayer: number | null = null;
  selectedClub: number | null = null;
  /** A coach's profile, open over the screen — a staff id. */
  selectedCoach: number | null = null;
  /** A national team's page, open over the screen — a nation index. */
  selectedNation: number | null = null;
  /** Id of the inbox message whose season review is open full-screen, if any. */
  selectedReview: number | null = null;
  /** Competition whose page is open over the current screen, if any. */
  selectedCompetition: number | null = null;
  /** Tournament the International screen should open on. */
  focusTournament: number | null = null;
  /** Player the Scouting screen should jump to next time it opens; consumed once. */
  scoutingFocus: number | null = null;
  negotiation: Negotiation | null = null;
  /** The player the open profile is being compared with — see Compare.tsx. */
  compareTo: number | null = null;
  /** Players whose profiles were opened lately, the latest first. */
  recentPlayers: number[] = [];
  staffNegotiation: StaffNegotiation | null = null;
  /** The help, open over whatever is on screen. */
  helpOpen = false;
  /** A new manager's first look round — see help.tsx. */
  welcomeOpen = false;
  incomingOffer: IncomingOfferReview | null = null;
  /** A word with the coach of a club playing one of ours on loan. */
  coachTalk: CoachTalk | null = null;
  /** A one-to-one with one of the squad, in his office. */
  playerTalk: PlayerTalk | null = null;
  /** Fixture id of the press conference currently open full-screen, if any. */
  /** The press conference on screen, by its id. */
  activeInterviewId: number | null = null;
  /** The player's own settings — see preferences.ts — and whether their window is open. */
  prefs: Preferences = loadPreferences();
  settingsOpen = false;
  matchday: MatchdayState | null = null;
  private liveSim: MatchSimulator | null = null;
  /** Distinguishes each substitution for React, even if the same two players swap twice. */
  private subSeq = 0;
  /** Index into matchday.log at the last timeout (either side) — a simple anti-spam cooldown for the AI. */
  private lastTimeoutAtRally = -Infinity;
  /** Index into matchday.log at the AI's last substitution, so it lets a change settle before the next. */
  private lastAISubAtRally = -Infinity;
  watched: WatchedMatch | null = null;
  /** The manager's national team's last match, for its result screen. */
  private lastNational: WatchedMatch | null = null;
  /** The report open is shown in a window over the screen: a match opened from a tournament, a nation's page or the calendar. */
  reportOverlay = false;
  lastRollover: RolloverReport | null = null;
  /** Set right after a rollover the user's own club won a league title in —
   *  cleared once the celebration has been shown. */
  trophyCelebration: TrophyCelebration | null = null;
  /** The awards night of the season just ended, open full-screen over everything — see awardsCeremony.ts. */
  ceremonyOpen = false;
  busy = false;
  notice = '';
  /** Where the header's back/forward buttons lead — browser-style: any fresh
   *  navigation pushes onto `backStack` and discards `forwardStack`. */
  private backStack: NavEntry[] = [];
  private forwardStack: NavEntry[] = [];

  // ---- Menu / save-game flow --------------------------------------------
  menuStage: MenuStage = 'main';
  /** What the game is busy with — a save, a load, a career file, a new world — under a window saying so. */
  task: GameTask | null = null;
  /** What the career being created takes charge of. */
  careerMode: CareerMode = 'club';
  /** Club and country: the club is taken, the nation still to pick. */
  private nationStepPending = false;
  /** With a club and a country, which of the two the team screens are about. */
  teamView: TeamView = 'club';
  pendingManager: ManagerProfile | null = null;
  /** A quick start: the manager taken from the saved profile as he is, the steps about him skipped. */
  private quick = false;
  /** The manager profile kept in this browser, made from the main menu — see managerProfile.ts. */
  managerProfile: ManagerProfile | null = loadManagerProfile();
  currentScale: WorldScale | null = null;
  saves: SaveMeta[] = [];
  currentSaveId: string | null = null;
  saveCreatedAt: number | null = null;

  private version = 0;
  private listeners = new Set<() => void>();

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): number => this.version;

  private emit(): void {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  // ---- Lifecycle --------------------------------------------------------

  newGame(scale: WorldScale, seed: number, gender: 'men' | 'women' = 'men'): void {
    const manager = this.pendingManager;
    if (manager === null) return;
    this.beginCareer(generateWorld({ seed, startYear: 2026, scale, manager, gender }), scale, gender);
  }

  /** A new career's world, built under the processing window: the world, then its first season. */
  async createWorld(scale: WorldScale, seed: number, gender: 'men' | 'women' = 'men', real?: RealDb): Promise<void> {
    const manager = this.pendingManager;
    if (manager === null || this.task !== null) return;
    const size = `${scale[0].toUpperCase()}${scale.slice(1)}`;
    await this.beginTask('Building the world', `${size} world · the ${gender === 'women' ? "women's" : "men's"} game${real !== undefined ? ' · real database' : ''}`,
      ['Nations, clubs and players', 'The season ahead'], scale !== 'small');
    try {
      const world = generateWorld({ seed, startYear: 2026, scale, manager, gender, real });
      await this.taskStep(1);
      this.beginCareer(world, scale, gender);
    } catch (err) {
      this.notice = `Could not build the world, ${err instanceof Error ? err.message : String(err)}`;
    }
    this.endTask();
    this.emit();
  }

  /** A freshly made world, its season under way, taken up as the career in play. */
  private beginCareer(world: World, scale: WorldScale, gender: 'men' | 'women'): void {
    // Every new career offers the tutorial — its first card has the way out for those who know the game.
    this.welcomeOpen = true;
    setUiGame(gender);
    showUniqueFaces(world);
    this.ctx = newSeasonContext();
    startSeason(world, this.ctx);
    this.world = world;
    this.teamView = 'club';
    this.watched = null;
    this.lastRollover = null;
    this.trophyCelebration = null;
    this.ceremonyOpen = false;
    this.notice = '';
    this.screen = 'home';
    this.inboxSelected = null;
    this.postMatch = null;
    this.processing = false;
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.negotiation = null;
    this.staffNegotiation = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.matchday = null;
    this.liveSim = null;
    this.pendingManager = null;
    this.nationStepPending = false;
    this.currentScale = scale;
    this.currentSaveId = newSaveId();
    this.saveCreatedAt = Date.now();
    this.resetHistory();
    this.emit();
  }

  // ---- Menu / save-game flow --------------------------------------------

  goToMenu(stage: MenuStage): void {
    this.menuStage = stage;
    this.emit();
  }

  /** The manager profile made from the main menu: kept, and every new career starts from it. */
  setManagerProfile(profile: ManagerProfile): void {
    this.managerProfile = profile;
    saveManagerProfile(profile);
    this.emit();
  }

  /** A new career of this kind straight away: with the saved manager profile, on to the world — or, with none, to making one. */
  quickStart(mode: CareerMode): void {
    this.careerMode = mode;
    const saved = this.managerProfile;
    this.pendingManager = saved !== null ? { ...saved } : null;
    // A profile from before backgrounds: that step is asked, then straight on to the world.
    this.quick = saved !== null;
    this.menuStage = saved === null ? 'createManager' : saved.background !== undefined ? 'worldSetup' : 'managerBackground';
    this.emit();
  }

  setPendingManager(manager: ManagerProfile): void {
    // Whatever look was chosen already is kept, should the details be changed.
    const p = this.pendingManager;
    this.pendingManager = { ...manager, look: p?.look, portrait: p?.portrait, background: p?.background ?? this.managerProfile?.background };
    this.quick = false;
    this.menuStage = 'managerBackground';
    this.emit();
  }

  /** The new manager's background: playing days, badges, attributes. Then the look, or the world on a quick start. */
  setPendingBackground(background: CoachBackground): void {
    if (this.pendingManager === null) return;
    this.pendingManager = { ...this.pendingManager, background: spendTheRest(background) };
    this.menuStage = this.quick ? 'worldSetup' : 'managerLook';
    this.emit();
  }

  /** The look chosen for the new manager — and the portrait made from it — then on to the world. */
  setPendingLook(look: ManagerLook, portrait: string | null): void {
    if (this.pendingManager === null) return;
    this.pendingManager = { ...this.pendingManager, look, portrait: portrait ?? undefined };
    this.menuStage = 'worldSetup';
    this.emit();
  }

  /** From his profile: a new look for the manager, and a new portrait with it. */
  /** The manager's own photo, cropped in the portrait editor — null to go back to the one he had. */
  setManagerPhoto(data: string | null): void {
    const world = this.world;
    if (world === null) return;
    if (data === null) delete world.manager.customPortrait;
    else world.manager.customPortrait = data;
    this.notice = data === null ? 'Your previous photo is back.' : 'Photo saved.';
    this.emit();
  }

  setManagerLook(look: ManagerLook, portrait: string | null): void {
    const world = this.world;
    if (world === null) return;
    world.manager.look = look;
    if (portrait !== null) world.manager.portrait = portrait;
    this.notice = 'Your new look is ready for the next match.';
    this.emit();
  }

  async refreshSaves(): Promise<void> {
    try {
      this.saves = await listSaves();
    } catch {
      this.notice = 'Could not read saved careers.';
    }
    this.emit();
  }

  async loadGame(id: string): Promise<void> {
    if (this.task !== null) return;
    const saved = this.saves.find((s) => s.id === id);
    await this.beginTask('Loading the career', saved !== undefined ? careerLine(saved) : '',
      ['Reading the save', 'Setting up the world'], isBigCareer(saved));
    try {
      const { world, season } = await readSaveWorld(id, () => this.taskStep(1));
      // A loaded career rolls new dice: leave a match you lost, load the save and play it again,
      // and it is a new match — the story is not written in the save.
      freshDice(world);
      // A save written in the middle of the practice match: the side lent for it goes back.
      endTestCoaching(world);
      this.world = world;
      setUiGame(world.gender ?? 'men');
      showUniqueFaces(world);
      this.teamView = 'club';
      this.ctx = season;
      this.watched = null;
      this.lastRollover = null;
      this.trophyCelebration = null;
      this.ceremonyOpen = false;
      this.notice = '';
      this.screen = 'home';
      this.inboxSelected = null;
      this.postMatch = null;
      this.processing = false;
      this.selectedPlayer = null;
      this.selectedClub = null;
      this.selectedCoach = null;
      this.selectedNation = null;
      this.selectedReview = null;
      this.selectedCompetition = null;
      this.negotiation = null;
      this.staffNegotiation = null;
      this.incomingOffer = null;
      this.coachTalk = null;
      this.playerTalk = null;
      this.matchday = null;
      this.liveSim = null;
      this.currentSaveId = id;
      this.nationStepPending = false;
      const meta = this.saves.find((s) => s.id === id);
      this.currentScale = meta?.scale ?? null;
      this.saveCreatedAt = meta?.createdAt ?? Date.now();
      this.resetHistory();
    } catch {
      this.notice = 'Could not load that save.';
    }
    this.endTask();
    this.emit();
  }

  /** Puts the task's window up, and lets it paint before the work starts — the work may hold the page. */
  private async beginTask(title: string, detail: string, steps: string[], slow: boolean): Promise<void> {
    this.task = { title, detail, steps, step: 0, slow };
    setTaskProgress(null);
    this.busy = true;
    this.emit();
    await nextPaint();
  }

  /** On to the task's next stage, shown before it starts. */
  private async taskStep(step: number, detail?: string): Promise<void> {
    if (this.task === null) return;
    this.task = { ...this.task, step, detail: detail ?? this.task.detail };
    setTaskProgress(null);
    this.emit();
    await nextPaint();
  }

  /** The task done: its window comes down with the next emit. */
  private endTask(): void {
    this.task = null;
    setTaskProgress(null);
    this.busy = false;
  }

  /** The summary a save of the career as it stands is listed by. */
  private currentMeta(world: World, id: string): SaveMeta {
    const nationalTeam = world.career.nationalTeam ?? -1;
    return {
      id,
      managerName: `${world.manager.firstName} ${world.manager.lastName}`,
      nationCode: NATIONS[world.manager.nation]?.code ?? '???',
      clubName: this.club?.name ?? (nationalTeam >= 0 ? `${nationName(nationalTeam)} national team` : 'Unemployed'),
      clubNationCode: this.club ? NATIONS[this.club.nation].code : nationalTeam >= 0 ? NATIONS[baseNation(nationalTeam)]?.code ?? '' : '',
      scale: this.currentScale ?? 'standard',
      inGameDate: this.dateLabel(),
      season: world.season,
      createdAt: this.saveCreatedAt ?? Date.now(),
      updatedAt: Date.now(),
      schemaVersion: 1,
      ...(world.gender === 'women' ? { gender: 'women' as const } : {}),
    };
  }

  /** Hand the browser a file to save. */
  private download(blob: Blob, name: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  /** Where an exported career goes: a place the player picks, where the browser
   *  lets them — asked first, while the click still counts as theirs — and
   *  otherwise the downloads folder (null). 'cancelled' when they close the dialog. */
  private async pickCareerFile(name: string): Promise<FileSystemFileHandle | null | 'cancelled'> {
    const pick = (window as unknown as { showSaveFilePicker?: (options: object) => Promise<FileSystemFileHandle> }).showSaveFilePicker;
    if (typeof pick !== 'function') return null;
    // Opera has the dialog but never answers it: there, straight to the downloads.
    if (/OPR\//.test(navigator.userAgent)) return null;
    const asked = Date.now();
    try {
      return await pick.call(window, {
        suggestedName: name,
        types: [{ description: 'Volleyball Manager career', accept: { 'application/octet-stream': ['.vmcareer'] } }],
      });
    } catch (err) {
      // Closed by the player: cancelled. Refused by the browser (an embedded page, or one like Opera that
      // turns the dialog down at once, with the same error a player's Cancel gives): it downloads instead.
      const cancelled = err instanceof DOMException && err.name === 'AbortError' && Date.now() - asked > 600;
      return cancelled ? 'cancelled' : null;
    }
  }

  /** A career out to a file, written a piece at a time: straight into the place
   *  picked, or downloaded. The game waits while it is written. The last of
   *  `steps` is the writing; `load` takes the task through any before it. */
  private async exportTo(meta: SaveMeta, steps: string[], load: () => Promise<{ world: World; season: SeasonContext }>): Promise<void> {
    if (this.task !== null) {
      this.notice = 'Something is still being saved or loaded: try the export again in a moment.';
      this.emit();
      return;
    }
    const name = careerFileName(meta);
    const target = await this.pickCareerFile(name);
    if (target === 'cancelled') return;
    await this.beginTask('Exporting the career', careerLine(meta), steps, isBigCareer(meta));
    try {
      const { world, season } = await load();
      await this.taskStep(steps.length - 1);
      const written = progressEvery((bytes: number) => ({ fraction: null, label: `${(bytes / 1e6).toFixed(1)} MB` }));
      if (target !== null) {
        await careerFileStream(meta, world, season, written).pipeTo(await target.createWritable());
      } else {
        this.download(await exportCareer(meta, world, season, written), name);
      }
      this.notice = 'Career exported, keep the file somewhere safe.';
    } catch (err) {
      this.notice = `Could not export the career, ${err instanceof Error ? err.message : String(err)}`;
    }
    this.endTask();
    this.emit();
  }

  /** The career as it stands, as a file to keep — a copy outside the browser. */
  async exportCurrentCareer(): Promise<void> {
    const world = this.world;
    if (world === null) return;
    const season = this.ctx;
    const meta = this.currentMeta(world, this.currentSaveId ?? newSaveId());
    await this.exportTo(meta, ['Writing the file'], async () => ({ world, season }));
    noteExported(meta.id);
  }

  /** A saved career, straight from the list, as a file. */
  async exportSavedCareer(id: string): Promise<void> {
    const meta = this.saves.find((s) => s.id === id);
    if (meta === undefined) return;
    await this.exportTo(meta, ['Reading the save', 'Setting up the world', 'Writing the file'], () => readSaveWorld(id, () => this.taskStep(1)));
    noteExported(id);
    // Reading a save sets its game up: back to the one in play.
    if (this.world !== null) {
      setUiGame(this.world.gender ?? 'men');
      showUniqueFaces(this.world);
    }
  }

  /** A career file brought in: saved as a career of its own, and listed. */
  async importCareerFile(file: File): Promise<void> {
    if (this.task !== null) return;
    await this.beginTask('Importing the career', file.name, ['Reading the file', 'Saving the career'], file.size > 20_000_000);
    try {
      const read = progressEvery((fraction: number) => ({ fraction, label: `${Math.round(fraction * 100)}%` }));
      const { meta, world, season } = await importCareer(file, read);
      await this.taskStep(1, careerLine(meta));
      const id = newSaveId();
      await writeSaveWorld(id, { ...meta, id, updatedAt: Date.now() }, world, season);
      this.notice = `Imported ${meta.managerName}'s career, ${meta.clubName}, ${meta.inGameDate}.`;
      await this.refreshSaves();
    } catch (err) {
      this.notice = err instanceof Error ? err.message : 'Could not import that file.';
    }
    if (this.world !== null) {
      setUiGame(this.world.gender ?? 'men');
      showUniqueFaces(this.world);
    }
    this.endTask();
    this.emit();
  }

  /** The career in play written to its save. False, with the reason as the notice, when it could not be. */
  private async writeCurrentSave(world: World, meta: SaveMeta): Promise<boolean> {
    try {
      await writeSaveWorld(meta.id, meta, world, this.ctx);
      // A save lives in this browser only: now and then, a word about keeping a copy outside it.
      this.notice = backupDue(meta.id)
        ? 'Game saved. It is a week since this career was last exported, keep a copy outside the browser: Export career file, in the menu by your name.'
        : 'Game saved.';
      return true;
    } catch (err) {
      this.notice = err instanceof Error ? err.message : 'Could not save this career.';
      return false;
    }
  }

  /** A quiet save, with no word about it: one already under way is not started again. */
  private autoSaving = false;

  /**
   * Saved without a word, when the game is put aside: a phone may close a game it isn't showing
   * whenever it likes, and a career shouldn't go with it. Not while something else is under way.
   */
  async autoSave(): Promise<void> {
    const world = this.world;
    if (world === null || this.task !== null || this.autoSaving) return;
    this.autoSaving = true;
    try {
      if (this.currentSaveId === null) this.currentSaveId = newSaveId();
      await writeSaveWorld(this.currentSaveId, this.currentMeta(world, this.currentSaveId), world, this.ctx);
    } catch {
      // Not saved this time: the next time it is put aside, or the coach's own save.
    } finally {
      this.autoSaving = false;
    }
  }

  async saveCurrentGame(): Promise<void> {
    const world = this.world;
    if (world === null || this.task !== null) return;
    if (this.currentSaveId === null) this.currentSaveId = newSaveId();
    const meta = this.currentMeta(world, this.currentSaveId);
    await this.beginTask('Saving the game', careerLine(meta), ['Writing the save'], isBigCareer(meta));
    await this.writeCurrentSave(world, meta);
    this.endTask();
    this.emit();
  }

  /** Saved, then back to the main menu — unless the save failed: then the career stays open, not lost. */
  async exitToMenu(): Promise<void> {
    const world = this.world;
    if (world === null || this.task !== null) return;
    if (this.currentSaveId === null) this.currentSaveId = newSaveId();
    const meta = this.currentMeta(world, this.currentSaveId);
    await this.beginTask('Saving and exiting', careerLine(meta), ['Writing the save', 'Back to the main menu'], isBigCareer(meta));
    if (!(await this.writeCurrentSave(world, meta))) {
      this.endTask();
      this.emit();
      return;
    }
    await this.taskStep(1);
    this.resetHistory();
    this.world = null;
    this.currentSaveId = null;
    this.saveCreatedAt = null;
    this.currentScale = null;
    this.menuStage = 'main';
    // Said at once: a render already under way must not find the world gone while it still thinks it's there.
    this.emit();
    await this.refreshSaves();
    this.endTask();
    this.emit();
  }

  async deleteSave(id: string): Promise<void> {
    try {
      await deleteSaveFromDb(id);
      // Its portraits go with it.
      await deletePortraitsOf(id).catch(() => {});
    } catch {
      this.notice = 'Could not delete that save.';
    }
    await this.refreshSaves();
  }

  setCareerMode(mode: CareerMode): void {
    this.careerMode = mode;
    this.emit();
  }

  /** The step of a new career still to take — its club, or its nation — or
   *  null once it has begun. A career between jobs has begun. */
  setupStep(): 'club' | 'nation' | null {
    const world = this.world;
    if (world === null) return null;
    if (this.nationStepPending) return 'nation';
    // Begun: a club, a nation, or one of them once — out of work now is still a career.
    const begun = world.userClubId >= 0 || this.unemployed || world.career.nationalTeam !== undefined ||
      (world.career.nationalJobs?.length ?? 0) > 0;
    if (begun) return null;
    return this.careerMode === 'national' ? 'nation' : 'club';
  }

  /** Begin the career out of work: no club, the Job Centre to apply from. */
  startOutOfWork(): void {
    const world = this.world;
    if (world === null) return;
    startOutOfWorkCareer(world);
    this.screen = 'jobs';
    this.resetHistory();
    this.notice = 'You are out of work. Apply for the vacancies here, or wait for a club to call.';
    this.emit();
  }

  /** Take charge, with a challenge set for the career. */
  takeChargeWithChallenge(clubId: number, challenge: ChallengeId): void {
    if (this.world === null) return;
    this.takeCharge(clubId);
    startChallenge(this.world, challenge, clubId);
    this.emit();
  }

  /** Make the manager's own club in a league — and, if asked, draft its squad from the league's players. */
  createOwnClub(spec: NewClub, draft: boolean): void {
    const world = this.world;
    if (world === null) return;
    const id = createClub(world, spec);
    if (id === undefined) return;
    this.takeCharge(id);
    if (draft) {
      startDraft(world, spec.compId);
      runDraftToUser(world);
    }
    this.emit();
  }

  /** The manager's pick in the draft — or the assistant's for him, or the rest of it left to him. */
  draftPick(p: number): void {
    if (this.world === null) return;
    draftPick(this.world, p);
    this.emit();
  }

  draftAutoPick(): void {
    if (this.world === null) return;
    draftAutoPick(this.world);
    this.emit();
  }

  draftAutoAll(): void {
    const world = this.world;
    const d = world?.draft;
    if (world === null || d === undefined) return;
    for (let i = 0; i < 40 && !d.done; i++) draftAutoPick(world);
    finishDraft(world);
    this.emit();
  }

  /** The draft over: on with the career. */
  closeDraft(): void {
    const world = this.world;
    if (world === null) return;
    world.draft = undefined;
    this.screen = 'squad';
    this.emit();
  }

  /** Reply to a rival coach's words. */
  answerMindGame(fixtureId: number, reply: MindGameReply): void {
    if (this.world === null) return;
    this.notice = answerMindGame(this.world, fixtureId, reply);
    this.emit();
  }

  /** A rally of the live match, played again on the court: the point picked from the log. */
  replayRally(i: number): void {
    const md = this.matchday;
    const world = this.world;
    const l = md?.log[i];
    if (md == null || world === null || l === undefined) return;
    const e = l.entry;
    const rating = rateRally(e.contacts, 0, 0);
    const best = rating.point ?? rating.play;
    const last = e.contacts[e.contacts.length - 1];
    const roles = this.liveRoles();
    const people = [...l.homeCourt, ...l.awayCourt, l.homeLibero, l.awayLibero].filter((p) => p >= 0);
    const h: Highlight = {
      kind: 'point', what: best?.what ?? 'rally', score: 0, set: e.set, scoreBefore: e.scoreBefore, setsBefore: l.setsBefore,
      setTarget: e.set >= 4 ? 15 : 25, serveTeam: e.serveTeam, winner: e.winner,
      homeCourt: l.homeCourt, awayCourt: l.awayCourt, homeLibero: l.homeLibero, awayLibero: l.awayLibero,
      roles: people.map((p) => [p, roles[p] ?? world.players.position[p]] as [number, number]),
      contacts: e.contacts, star: best?.star ?? last?.player ?? people[0], starTeam: best?.starTeam ?? e.winner,
      speed: best?.speed, height: best?.height, attacks: rating.attacks, digs: rating.digs, passers: e.passers,
      fixtureId: md.fixture.id, competitionId: md.fixture.competitionId, day: md.fixture.day,
      home: md.sides[0].clubId >= 0 ? md.sides[0].clubId : undefined, away: md.sides[1].clubId >= 0 ? md.sides[1].clubId : undefined,
    };
    // Play holds while it is shown, and goes on once it is closed.
    if (!md.paused) {
      this.pause();
      md.pausedForReplay = true;
    }
    const score = `${e.scoreBefore[0] + (e.winner === 0 ? 1 : 0)}-${e.scoreBefore[1] + (e.winner === 1 ? 1 : 0)}`;
    this.openReplay(h, `${md.sides[0].shortName} v ${md.sides[1].shortName} · set ${e.set + 1}, ${score}`);
  }

  takeCharge(clubId: number): void {
    if (this.world === null) return;
    appointManager(this.world, clubId);
    // Club and country: the nation is next.
    this.nationStepPending = this.careerMode === 'both' && this.world.career.nationalTeam === undefined;
    this.screen = 'home';
    this.resetHistory();
    this.emit();
  }

  /** Take over a national team as the career begins — on its own, or after the club. */
  takeChargeOfNation(nation: number): void {
    const world = this.world;
    if (world === null) return;
    startNationalCareer(world, nation);
    this.nationStepPending = false;
    this.screen = 'home';
    this.resetHistory();
    this.emit();
  }

  /** Club and country after all — just the club. */
  skipNationStep(): void {
    this.nationStepPending = false;
    this.emit();
  }

  get club(): Club | null {
    if (this.world === null || this.world.userClubId < 0) return null;
    return this.world.clubs[this.world.userClubId];
  }

  /** Out of work between jobs — not the same as not having picked a first club. */
  get unemployed(): boolean {
    return this.world !== null && isUnemployed(this.world);
  }

  // ---- Career -----------------------------------------------------------

  /**
   * The manager's club has changed under the interface — he was sacked, or
   * resigned, or took another job. Whatever was open on the old club closes,
   * and the history (full of the old club's screens) starts again.
   */
  private employmentChanged(): void {
    this.negotiation = null;
    this.staffNegotiation = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedCompetition = null;
    this.watched = null;
    this.postMatch = null;
    this.activeInterviewId = null;
    if (this.club === null && !CLUBLESS_SCREENS.has(this.screen) &&
      !(this.nationalView() && NATIONAL_TEAM_SCREENS.has(this.screen))) this.screen = 'home';
    // Club and country no longer: the team screens are about the one that is left.
    if (this.club === null) this.teamView = 'national';
    else if (this.world !== null && userNation(this.world) < 0) this.teamView = 'club';
    this.resetHistory();
  }

  /** Walk out on the club. */
  resign(): void {
    const world = this.world;
    if (world === null || this.matchday !== null || this.postMatch !== null || this.processing) return;
    const name = this.club?.name ?? 'the club';
    if (!resignFromClub(world)) return;
    this.employmentChanged();
    this.screen = 'career';
    this.notice = `You have resigned from ${name}.`;
    this.emit();
  }

  /** Apply for a club's head coach's job — a vacancy, or an approach to a club with a coach in post. */
  applyForJob(clubId: number, interview?: number): void {
    const world = this.world;
    if (world === null) return;
    const problem = interestBlock(world, clubId);
    const app = problem === null ? approachClub(world, clubId, interview) : null;
    const name = world.clubs[clubId]?.name ?? 'the club';
    this.notice = app === null
      ? problem ?? 'You cannot apply for that job.'
      : app.speculative === true
        ? `Your interest has been passed to the ${name} board, expect an answer by ${this.dateLabelForDay(app.answerOn)}.`
        : `Application sent to ${name}, expect an answer by ${this.dateLabelForDay(app.answerOn)}.`;
    this.emit();
  }

  /** Take a job on offer — leaving the current club, if there is one. */
  acceptJobOffer(offerId: number): void {
    const world = this.world;
    if (world === null || this.matchday !== null || this.postMatch !== null || this.processing) return;
    const offer = world.career.offers.find((o) => o.id === offerId);
    if (offer === undefined || !takeJobOffer(world, offerId)) {
      this.notice = 'That offer is no longer on the table.';
      this.emit();
      return;
    }
    this.employmentChanged();
    this.screen = 'home';
    this.inboxSelected = null;
    this.notice = `You are the new head coach of ${world.clubs[offer.clubId]?.name ?? 'the club'}.`;
    this.emit();
  }

  /** Turn a job offer down. */
  declineJobOffer(offerId: number): void {
    const world = this.world;
    if (world === null) return;
    const offer = world.career.offers.find((o) => o.id === offerId);
    turnDownJobOffer(world, offerId);
    if (offer !== undefined) this.notice = `You turned down ${world.clubs[offer.clubId]?.name ?? 'the club'}.`;
    this.emit();
  }

  // ---- Navigation -------------------------------------------------------

  private navEntry(): NavEntry {
    return {
      screen: this.screen,
      selectedPlayer: this.selectedPlayer,
      selectedClub: this.selectedClub,
      selectedReview: this.selectedReview,
      selectedCompetition: this.selectedCompetition,
      selectedCoach: this.selectedCoach,
      selectedNation: this.selectedNation,
    };
  }

  /** Remember where we are before moving somewhere new. Closing a profile is
   *  deliberately not recorded — only moves *to* somewhere are. */
  private pushHistory(next: NavEntry): void {
    const current = this.navEntry();
    if (sameNav(current, next)) return;
    this.backStack.push(current);
    if (this.backStack.length > NAV_HISTORY_LIMIT) this.backStack.shift();
    this.forwardStack = [];
  }

  private resetHistory(): void {
    this.backStack = [];
    this.forwardStack = [];
  }

  private restoreNav(entry: NavEntry): void {
    this.screen = entry.screen;
    this.selectedPlayer = entry.selectedPlayer;
    this.selectedClub = entry.selectedClub;
    this.selectedReview = entry.selectedReview;
    this.selectedCompetition = entry.selectedCompetition;
    this.selectedCoach = entry.selectedCoach ?? null;
    this.selectedNation = entry.selectedNation ?? null;
    this.negotiation = null;
    this.staffNegotiation = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  /** Whether the back/forward buttons would actually lead anywhere — entries
   *  identical to the current view (left behind by closing a profile) don't count. */
  canGoBack(): boolean {
    const current = this.navEntry();
    return this.backStack.some((e) => !sameNav(e, current));
  }

  canGoForward(): boolean {
    const current = this.navEntry();
    return this.forwardStack.some((e) => !sameNav(e, current));
  }

  back(): void {
    const current = this.navEntry();
    while (this.backStack.length > 0) {
      const entry = this.backStack.pop()!;
      if (sameNav(entry, current)) continue;
      this.forwardStack.push(current);
      this.restoreNav(entry);
      return;
    }
  }

  forward(): void {
    const current = this.navEntry();
    while (this.forwardStack.length > 0) {
      const entry = this.forwardStack.pop()!;
      if (sameNav(entry, current)) continue;
      this.backStack.push(current);
      this.restoreNav(entry);
      return;
    }
  }

  go(screen: ScreenId): void {
    this.pushHistory({ screen, selectedPlayer: null, selectedClub: null, selectedReview: null, selectedCompetition: null });
    this.screen = screen;
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    // Navigating away must always work, even mid-negotiation — the deal
    // itself is untouched (it lives in world.incomingOffers), only the
    // full-screen prompt for it closes.
    this.negotiation = null;
    this.staffNegotiation = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  select(playerIdx: number | null): void {
    if (playerIdx !== null) {
      this.pushHistory({ screen: this.screen, selectedPlayer: playerIdx, selectedClub: null, selectedReview: null, selectedCompetition: null });
      // Remembered, to compare him with later.
      this.recentPlayers = [playerIdx, ...this.recentPlayers.filter((p) => p !== playerIdx)].slice(0, 12);
    }
    this.selectedPlayer = playerIdx;
    this.compareTo = null;
    if (playerIdx !== null) {
      this.selectedClub = null;
      this.selectedCoach = null;
      this.selectedNation = null;
      this.selectedReview = null;
      this.selectedCompetition = null;
      this.incomingOffer = null;
      this.coachTalk = null;
      this.playerTalk = null;
    }
    this.emit();
  }

  selectClub(clubId: number | null): void {
    if (clubId !== null) {
      this.pushHistory({ screen: this.screen, selectedPlayer: null, selectedClub: clubId, selectedReview: null, selectedCompetition: null });
    }
    this.selectedClub = clubId;
    if (clubId !== null) {
      this.selectedCoach = null;
      this.selectedNation = null;
      this.selectedPlayer = null;
      this.selectedReview = null;
      this.selectedCompetition = null;
      this.incomingOffer = null;
      this.coachTalk = null;
      this.playerTalk = null;
    }
    this.emit();
  }

  /** Open a coach's profile — any club's head coach, or one of the staff. */
  selectCoach(staffId: number | null): void {
    if (staffId !== null) {
      this.pushHistory({
        screen: this.screen, selectedPlayer: null, selectedClub: null, selectedReview: null, selectedCompetition: null,
        selectedCoach: staffId,
      });
      this.selectedPlayer = null;
      this.selectedClub = null;
      this.selectedReview = null;
      this.selectedCompetition = null;
      this.incomingOffer = null;
      this.coachTalk = null;
      this.playerTalk = null;
    }
    this.selectedCoach = staffId;
    if (staffId !== null) this.selectedNation = null;
    this.emit();
  }

  /** Open a national team's page — any nation's. */
  selectNation(nation: number | null): void {
    if (nation !== null) {
      this.pushHistory({
        screen: this.screen, selectedPlayer: null, selectedClub: null, selectedReview: null, selectedCompetition: null,
        selectedNation: nation,
      });
      this.selectedPlayer = null;
      this.selectedClub = null;
      this.selectedCoach = null;
      this.selectedReview = null;
      this.selectedCompetition = null;
      this.incomingOffer = null;
      this.coachTalk = null;
      this.playerTalk = null;
    }
    this.selectedNation = nation;
    this.emit();
  }

  /** Open the International screen on one tournament. */
  openTournament(id: number): void {
    this.focusTournament = id;
    this.go('internationals');
  }

  /** Open a competition's page: its groups, bracket and results. */
  openCompetition(compId: number): void {
    // A national teams' competition opens on its latest tournament.
    const comp = this.world?.competitions[compId];
    if (comp?.kind === 'international') {
      const latest = [...(this.world?.internationals?.tournaments ?? [])].reverse().find((t) => t.competitionId === compId);
      this.focusTournament = latest?.id ?? null;
      this.go('internationals');
      return;
    }
    this.pushHistory({
      screen: this.screen, selectedPlayer: null, selectedClub: null, selectedReview: null, selectedCompetition: compId,
    });
    this.selectedCompetition = compId;
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.negotiation = null;
    this.staffNegotiation = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  /** Clear the toast, but only if it still shows `text` — a newer notice
   *  that replaced it in the meantime keeps its own full display time. */
  dismissNotice(text?: string): void {
    if (text !== undefined && this.notice !== text) return;
    if (this.notice === '') return;
    this.notice = '';
    this.emit();
  }

  /** Mark an inbox message as opened — idempotent, and a no-op if it's gone. */
  /** Open an end-of-season review full-screen, from its inbox message. */
  openSeasonReview(messageId: number): void {
    const world = this.world;
    if (world === null) return;
    const msg = world.messages.find((m) => m.id === messageId);
    if (msg?.seasonReview === undefined) return;
    msg.read = true;
    this.pushHistory({ screen: this.screen, selectedPlayer: null, selectedClub: null, selectedReview: messageId, selectedCompetition: null });
    this.selectedReview = messageId;
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.negotiation = null;
    this.staffNegotiation = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  /** Close the full-screen season review — like closing a profile, not a step in the history. */
  closeSeasonReview(): void {
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.emit();
  }

  markMessageRead(messageId: number): void {
    const world = this.world;
    if (world === null) return;
    const m = world.messages.find((x) => x.id === messageId);
    if (m === undefined || m.read === true) return;
    m.read = true;
    this.emit();
  }

  // ---- Inbox ------------------------------------------------------------

  /** Open a message in the Inbox, from anywhere — it counts as read. */
  openMessage(messageId: number): void {
    const world = this.world;
    if (world === null) return;
    const m = world.messages.find((x) => x.id === messageId);
    if (m === undefined) return;
    this.pushHistory({ screen: 'inbox', selectedPlayer: null, selectedClub: null, selectedReview: null, selectedCompetition: null });
    this.screen = 'inbox';
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.negotiation = null;
    this.staffNegotiation = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.inboxSelected = messageId;
    m.read = true;
    this.emit();
  }

  /** Show a message in the reading pane (or clear it) without leaving the Inbox. */
  /** The manager's own players a message honours — a milestone, an award, a team of the month or season. */
  honouredBy(messageId: number): number[] {
    const world = this.world;
    const m = world?.messages.find((x) => x.id === messageId);
    return world === null || m === undefined ? [] : honouredIn(world, m);
  }

  /** Why the players a message honours can't be congratulated now, or null if they can. */
  congratulationBlockFor(messageId: number): string | null {
    const world = this.world;
    const m = world?.messages.find((x) => x.id === messageId);
    return world === null || m === undefined ? 'Nothing to congratulate.' : congratulationBlock(world, m);
  }

  /** Call in the players a message honours and congratulate them — one, or the group together. */
  congratulate(messageId: number): void {
    const world = this.world;
    const club = this.club;
    const m = world?.messages.find((x) => x.id === messageId);
    if (world === null || club === null || m === undefined) return;
    const r = congratulatePlayers(world, club, m);
    this.notice = r.ok ? `${r.text} “${r.reply}”` : r.text;
    this.emit();
  }

  selectMessage(messageId: number | null): void {
    this.inboxSelected = messageId;
    if (messageId !== null) {
      const m = this.world?.messages.find((x) => x.id === messageId);
      if (m !== undefined) m.read = true;
    }
    this.emit();
  }

  /** Unread messages still in the inbox, oldest first — the order they are worked through. */
  unreadMessages(): GameMessage[] {
    return this.world?.messages.filter((m) => m.read !== true && m.archived !== true) ?? [];
  }

  /** Open the oldest unread message — what the big button does while the inbox has any. */
  nextUnread(): void {
    const next = this.unreadMessages()[0];
    if (next !== undefined) this.openMessage(next.id);
  }

  markAllRead(): void {
    for (const m of this.world?.messages ?? []) m.read = true;
    this.emit();
  }

  toggleStar(messageId: number): void {
    const m = this.world?.messages.find((x) => x.id === messageId);
    if (m === undefined) return;
    m.starred = m.starred !== true;
    this.emit();
  }

  /** Move a message to the Archive folder, or back into the inbox. */
  toggleArchive(messageId: number): void {
    const m = this.world?.messages.find((x) => x.id === messageId);
    if (m === undefined) return;
    m.archived = m.archived !== true;
    m.read = true;
    this.emit();
  }

  /** Open the full-screen press conference the user chose to attend — a
   *  no-op if it is no longer open. */
  openInterview(sessionId: number): void {
    const world = this.world;
    if (world === null) return;
    const session = world.pendingInterviews.find((s) => s.id === sessionId);
    if (session === undefined) return;
    const msg = interviewMessage(world, session);
    if (msg !== undefined) msg.read = true;
    this.activeInterviewId = sessionId;
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  /** Skip a press conference entirely — always safe: no morale risk, but no
   *  boost either. */
  declineInterview(sessionId: number): void {
    const world = this.world;
    if (world === null) return;
    const session = world.pendingInterviews.find((s) => s.id === sessionId);
    const msg = session === undefined ? undefined : interviewMessage(world, session);
    if (!declineInterviewSession(world, sessionId)) return;
    if (msg !== undefined) msg.read = true;
    this.notice = 'You declined the press conference.';
    this.emit();
  }

  /** Answer the current question of the open press conference. Nudges both
   *  squads' morale, updates that journalist's body language, and advances
   *  to the next question (or finishes the conference). */
  answerInterviewQuestion(sessionId: number, optionIndex: number): AnswerResult | null {
    const world = this.world;
    if (world === null) return null;
    const result = resolveInterviewAnswer(world, sessionId, optionIndex);
    if (result === null) return null;
    // Answering is itself reading the message — without this, a manager who
    // goes straight into the conference from the notification would still
    // see it flagged unread afterwards.
    const session = world.pendingInterviews.find((s) => s.id === sessionId);
    const msg = session === undefined ? undefined : interviewMessage(world, session);
    if (msg !== undefined) msg.read = true;
    this.emit();
    return result;
  }

  /** The press conference after a match, still open: offered on its result screen. */
  postMatchInterview(fixtureId: number): InterviewSession | null {
    return this.world?.pendingInterviews.find((s) => s.kind === 'post' && s.fixtureId === fixtureId) ?? null;
  }

  /** Close a finished press conference's summary and return to the game. */
  closeInterview(): void {
    const world = this.world;
    const sessionId = this.activeInterviewId;
    if (world !== null && sessionId !== null) closeInterviewSession(world, sessionId);
    this.activeInterviewId = null;
    this.emit();
  }

  /** Jump to the Scouting screen with a specific player already selected. */
  focusScouting(playerIdx: number): void {
    this.pushHistory({ screen: 'scouting', selectedPlayer: null, selectedClub: null, selectedReview: null, selectedCompetition: null });
    this.scoutingFocus = playerIdx;
    this.screen = 'scouting';
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  /** Called by the Scouting screen once it has read scoutingFocus on mount. */
  clearScoutingFocus(): void {
    this.scoutingFocus = null;
  }

  // ---- Time -------------------------------------------------------------

  /**
   * The big button: on to the next day. New post opens in the Inbox, the way
   * a manager's day starts with the desk. Longer jumps — to a match, to a
   * date — are a holiday (see goOnHoliday). `maxDays` runs on further, a day
   * at a time, until something happens: news, or one of the user's matches.
   */
  async continueGame(maxDays = 1): Promise<void> {
    const world = this.world;
    // Not while the career is being written to a file: it is read as it goes.
    if (world === null || this.processing || this.task !== null || this.matchday !== null || this.activeInterviewId !== null) return;
    if (this.postMatch !== null) {
      this.finishPostMatch();
      return;
    }
    if (this.ownFixtureToday() !== null || this.testMatchToday() !== null) {
      this.openMatchday();
      return;
    }
    if (userMatchToday(world) !== null) {
      this.openNationalMatchday();
      return;
    }
    if (this.openPendingDecision()) return;

    this.processing = true;
    const before = world.messages.length;
    const opened = Date.now();
    // The processing window: the day as it stands, then turning over, and
    // whatever came in with it, before it closes on its own.
    this.processingView = { kind: 'day', firstMessage: before, firstNews: world.nextNewsId };
    this.emit();
    await this.processingPause(PROCESS_LEAD_MS);
    for (let d = 0; d < maxDays; d++) {
      if (this.world !== world) break;
      this.stepDay();
      this.emit();
      if (this.world !== world) break;
      if (world.messages.length > before || this.ownFixtureToday() !== null || userMatchToday(world) !== null ||
        this.trophyCelebration !== null) break;
      await sleep(DAY_TICK_MS);
    }
    const least = world.messages.length > before ? PROCESS_POST_MS : PROCESS_MIN_MS;
    await this.processingPause(least - (Date.now() - opened));
    this.processingView = null;
    this.processing = false;

    // A season review opened by the rollover keeps the screen; otherwise the
    // first of the new post is waiting in the inbox — news of the manager's
    // own job before anything else.
    if (this.world === world && world.messages.length > before && this.selectedReview === null) {
      const fresh = world.messages.slice(before);
      this.openMessage((fresh.find((m) => m.category === 'career') ?? fresh[0]).id);
    }
    this.emit();
  }

  /**
   * What must be answered before the day can move on or a match be played,
   * the way a manager can't walk past the press or leave a bid sitting on
   * the desk: a press conference neither faced nor declined, or a bid for one
   * of the players not yet accepted, countered or turned down. The press
   * conference comes first — it is for the next match.
   */
  pendingDecision(): PendingDecision | null {
    const world = this.world;
    if (world === null) return null;
    for (const s of world.pendingInterviews) {
      // Only a conference before a match holds the day up; the one after it can wait.
      if (s.finished || s.kind !== 'pre' || conferenceMatch(world, s)?.played !== false) continue;
      const msg = interviewMessage(world, s);
      return {
        kind: 'interview', label: 'Press conference', interviewId: s.id, offerId: null, messageId: msg?.id ?? null,
        reason: 'The press are waiting, attend the press conference or decline it before you go on.',
      };
    }
    for (const o of world.incomingOffers) {
      if ((o.status ?? 'open') !== 'open') continue;
      const msg = world.messages.find((m) => m.offerId === o.id);
      const club = world.clubs[o.buyingClubId]?.name ?? 'A club';
      return {
        kind: 'offer', label: 'Respond to offer', interviewId: null, offerId: o.id, messageId: msg?.id ?? null,
        reason: `${club} want an answer about ${world.players.fullName(o.playerIdx)}, accept, counter or reject the offer before you go on.`,
      };
    }
    const due = squadDue(world);
    if (due !== undefined) {
      return {
        kind: 'squad', label: 'Name your squad', interviewId: null, offerId: null, messageId: null,
        reason: `${nationName(userNation(world))} need your fourteen for the ${due.name}, name the squad before you go on.`,
      };
    }
    return null;
  }

  /** Take the manager to what needs answering, and say why he can't go on
   *  yet. False if nothing does. */
  openPendingDecision(): boolean {
    const d = this.pendingDecision();
    if (d === null) return false;
    if (d.kind === 'squad') {
      // The squad is named in the federation's message.
      const m = this.world === null ? undefined : askForSquad(this.world);
      if (m !== undefined) this.openMessage(m.id);
    } else if (d.kind === 'interview' && d.interviewId !== null) {
      // "Press conference": straight into the room — it can still be declined from its message.
      this.openInterview(d.interviewId);
    } else if (d.messageId !== null) this.openMessage(d.messageId);
    else if (d.interviewId !== null) this.openInterview(d.interviewId);
    else if (d.offerId !== null) this.openOffer(d.offerId);
    this.notice = d.reason;
    this.emit();
    return true;
  }

  /** Wait up to `ms` with the processing window up — less if it is closed. */
  private async processingPause(ms: number): Promise<void> {
    const until = Date.now() + ms;
    while (this.processingView !== null && Date.now() < until) await sleep(Math.min(50, until - Date.now()));
  }

  /** Close the processing window: at once on Continue; on holiday, by coming
   *  back at the end of the day in progress. */
  closeProcessing(): void {
    if (this.holiday !== null) {
      this.returnFromHoliday();
      return;
    }
    this.processingView = null;
    this.emit();
  }

  // ---- Holidays -----------------------------------------------------------

  /** Open the holiday options, offering `day` as the return date. */
  openHoliday(day: number | null = null): void {
    if (this.world === null || this.processing || this.matchday !== null || this.postMatch !== null) return;
    this.holidayDialog = { returnDay: day };
    this.emit();
  }

  closeHoliday(): void {
    this.holidayDialog = null;
    this.emit();
  }

  // ---- Friendlies -------------------------------------------------------

  /** Show a point or play again, on the live court. */
  openReplay(highlight: Highlight, title: string): void {
    this.replay = { highlight, title };
    this.emit();
  }

  /** One rally of a match's highlight reel, or of a player's, played again — the rest of the reel a click away. */
  openReel(reel: Highlight[], index: number, title: string): void {
    const highlight = reel[index];
    if (highlight === undefined) return;
    this.replay = { highlight, title, reel, index };
    this.emit();
  }

  closeReplay(): void {
    this.replay = null;
    const md = this.matchday;
    if (md !== null && md.pausedForReplay === true) {
      md.pausedForReplay = false;
      if (md.paused && md.pauseUntil === null && md.timeoutActive === null && md.injury == null && md.videoReview == null && md.coachPanel !== true) md.paused = false;
    }
    this.emit();
  }

  openFriendlyDialog(): void {
    if (this.club === null) return;
    this.friendlyDialog = true;
    this.emit();
  }

  closeFriendlyDialog(): void {
    this.friendlyDialog = false;
    this.emit();
  }

  // ---- Pre-season tournaments ---------------------------------------------------------------

  openCupsDialog(): void {
    if (this.world === null) return;
    this.cupsDialog = true;
    this.emit();
  }

  closeCupsDialog(): void {
    this.cupsDialog = false;
    this.emit();
  }

  /** Host a tournament: the invitations go out, and each club answers within a few days. */
  hostTournament(size: CupSize, startDay: number, invitees: readonly number[]): boolean {
    const world = this.world;
    if (world === null) return false;
    const problem = hostBlock(world, size, startDay, invitees);
    const cup = problem === null ? hostCup(world, size, startDay, invitees) : null;
    this.notice = cup !== null
      ? `Invitations sent for the ${cup.name}, the clubs answer within a few days.`
      : problem ?? 'That tournament cannot be arranged.';
    this.emit();
    return cup !== null;
  }

  /** The national team hosts a friendly tournament. */
  hostNationalTournament(size: CupSize, startDay: number, invitees: readonly number[]): boolean {
    const world = this.world;
    if (world === null) return false;
    const r = hostNationCup(world, size, startDay, invitees);
    this.notice = r.text;
    this.emit();
    return r.ok;
  }

  /** Accept or turn down an invitation to a tournament. */
  answerCupInvite(inviteId: number, accept: boolean): void {
    const world = this.world;
    if (world === null) return;
    this.notice = answerTournamentInvite(world, inviteId, accept).text;
    this.emit();
  }

  /** Call off the club's own tournament before it starts. */
  cancelTournament(cupId: number): void {
    const world = this.world;
    if (world === null) return;
    this.notice = cancelCup(world, cupId) ? 'The tournament is called off.' : 'It is too late to call it off.';
    this.emit();
  }

  // ---- The tutorial's practice match --------------------------------------------------------

  /** The practice match, while it waits to be played today. */
  testMatchToday(): Fixture | null {
    return this.world === null ? null : testFixtureToday(this.world);
  }

  /**
   * The tutorial reaches its matchday: a practice match today against the Tutorial XI, so that
   * nobody has to wait weeks for a first match — unless a real one is on today already.
   */
  ensureTutorialMatch(): void {
    const world = this.world;
    if (world === null || this.matchday !== null || this.postMatch !== null || this.processing || this.task !== null) return;
    if (!canBookTestMatch(world)) return;
    if (this.ownFixtureToday() !== null || userMatchToday(world) !== null) return;
    const f = bookTestMatch(world);
    if (f === null) return;
    const side = world.clubs[f.home];
    postMessage(world, {
      subject: `A practice match today: ${side?.name ?? 'your side'} v ${TEST_SIDE_NAME}`,
      body: `To get a feel for the bench before the real thing, a practice match has been arranged for today against the ${TEST_SIDE_NAME}. ` +
        (world.userClubId < 0
          ? `You take ${side?.name ?? 'a side'} for the day. `
          : '') +
        'Pick the team, toss the coin, kick off and coach it live. It counts for nothing: no table, no statistics, no records, and nobody gets tired.',
      from: 'Assistant',
      category: 'matchday',
      clubId: f.home,
    });
    this.emit();
  }

  /** Invite a club to a friendly; its answer comes to the inbox. */
  inviteToFriendly(clubId: number, day: number, home: boolean): boolean {
    const world = this.world;
    if (world === null) return false;
    const problem = friendlyBlock(world, clubId, day);
    const req = problem === null ? requestFriendly(world, clubId, day, home) : null;
    const name = world.clubs[clubId]?.name ?? 'The club';
    this.notice = req !== null
      ? `Invitation sent, ${name} will answer by ${this.dateLabelForDay(req.answerOn)}.`
      : problem ?? 'That friendly cannot be arranged.';
    if (req !== null) this.friendlyDialog = false;
    this.emit();
    return req !== null;
  }

  /** Have the board fix up a friendly — booked at once. */
  boardFriendly(): void {
    const world = this.world;
    if (world === null) return;
    const f = boardArrangeFriendly(world);
    if (f === null) {
      this.notice = 'The board could not find a club free to play before the pre-season ends.';
    } else {
      const home = f.home === world.userClubId;
      const opp = world.clubs[home ? f.away : f.home]?.name ?? 'a club';
      this.notice = `The board has arranged a friendly ${home ? 'at home to' : 'away at'} ${opp} on ${this.dateLabelForDay(f.day)}.`;
      this.friendlyDialog = false;
    }
    this.emit();
  }

  /** Take back an invitation not yet answered. */
  withdrawFriendly(requestId: number): void {
    const world = this.world;
    if (world === null) return;
    withdrawFriendlyRequest(world, requestId);
    this.emit();
  }

  // ---- The manager's contract ---------------------------------------------

  /** Ask the board for a new contract — its answer comes back at once. */
  askForNewContract(): void {
    const world = this.world;
    if (world === null || this.club === null) return;
    this.notice = askForContract(world);
    this.emit();
  }

  acceptContractOffer(): void {
    const world = this.world;
    if (world === null) return;
    this.notice = signContractOffer(world) ? 'New contract signed.' : 'That offer is no longer on the table.';
    this.emit();
  }

  declineContractOffer(): void {
    const world = this.world;
    if (world === null) return;
    turnDownContractOffer(world);
    this.notice = 'You turned down the board’s offer. You can still ask for a new contract later.';
    this.emit();
  }

  /**
   * Go on holiday: day after day runs on without the manager until the date
   * he set — or, sooner, until something needs him: a job offer, the sack,
   * the season's end. Each day his assistant answers the bids for his players
   * and applies for jobs as instructed, and plays any match that comes up,
   * with the manager's own tactics and team or his own. The news that came
   * in waits in the inbox.
   */
  async goOnHoliday(plan: HolidayPlan): Promise<void> {
    const world = this.world;
    if (world === null || this.processing || this.matchday !== null || this.postMatch !== null) return;
    const until = returnDay(world, plan.until);
    if (until !== null && until <= world.day) return;
    this.holidayPlan = plan;
    this.holidayDialog = null;
    this.holiday = { since: world.day, until, cutShort: false };
    this.processingView = { kind: 'holiday', firstMessage: world.messages.length, firstNews: world.nextNewsId };
    this.processing = true;
    this.emit();

    const before = world.messages.length;
    const clubId = world.userClubId;
    const season = world.season;
    const offers = world.career.offers.length;
    const nationalOffers = (): number => world.internationals?.offers?.length ?? 0;
    const nationalBefore = nationalOffers();
    const contractOffer = world.career.contractOffer?.id;
    let why: string | null = null;
    while (until === null || world.day < until) {
      if (this.holiday.cutShort) { why = 'you cut it short'; break; }
      this.holidayDay(plan);
      if (this.world !== world) break;
      if (world.userClubId !== clubId) { why = world.userClubId < 0 ? 'the board has let you go' : 'you have a new job'; break; }
      if (world.career.offers.length > offers) { why = 'a club has offered you a job'; break; }
      if (nationalOffers() > nationalBefore) { why = 'a national team has offered you its job'; break; }
      if (world.career.contractOffer != null && world.career.contractOffer.id !== contractOffer) {
        why = 'the board has offered you a new contract';
        break;
      }
      if (world.season !== season) { why = 'the season is over'; break; }
      this.emit();
      await sleep(HOLIDAY_TICK_MS);
      if (this.world !== world) break;
    }
    const away = world.day - this.holiday.since;
    this.holiday = null;
    this.processingView = null;
    this.processing = false;
    const news = world.messages.length - before;
    this.notice = `Back from holiday after ${away} day${away === 1 ? '' : 's'}${why !== null ? `, ${why}` : ''}.` +
      (news > 0 ? ` ${news} new message${news === 1 ? '' : 's'} in the inbox.` : '');
    // The season's review keeps the screen; otherwise, back to the desk.
    if (this.selectedReview === null && news > 0) this.go('inbox');
    this.emit();
  }

  /** Come back early — the holiday ends at the end of the day in progress. */
  returnFromHoliday(): void {
    if (this.holiday === null) return;
    this.holiday.cutShort = true;
    this.emit();
  }

  /** One day away: the bids and the job market dealt with as instructed, and
   *  any match played by the assistant. */
  private holidayDay(plan: HolidayPlan): void {
    const world = this.world;
    if (world === null) return;
    answerOffers(world, plan.offers, plan.onlyListed);
    if (plan.jobs !== null) applyForJobs(world, plan.jobs);
    // The press get the assistant instead.
    for (const s of [...world.pendingInterviews]) {
      const msg = interviewMessage(world, s);
      if (s.finished || !declineInterviewSession(world, s.id)) continue;
      if (msg !== undefined) msg.body = 'Your assistant faced the press while you were on holiday.';
    }
    countHolidayDay(world);
    // The national squad, if it is due: the assistant's fourteen.
    if (squadDue(world) !== undefined) nameSquad(world, suggestSquad(world, userNation(world)));
    const match = this.ownFixtureToday();
    const club = this.club;
    if (match === null || club === null) {
      this.stepDay();
      return;
    }
    // The assistant's own tactics and team, unless told to keep the manager's.
    const tactics = club.tactics;
    const lineup = club.preferredLineup;
    if (!plan.useTactics) club.tactics = defaultTactics();
    if (!plan.useSelection) club.preferredLineup = [];
    try {
      this.stepDay();
    } finally {
      club.tactics = tactics;
      club.preferredLineup = lineup;
    }
    if (match.played) this.checkChampionshipWin(world, match);
  }

  /** One day of the world — or, once the season is over, the rollover into the next. */
  private stepDay(): void {
    const world = this.world;
    if (world === null) return;
    const clubId = world.userClubId;
    if (isSeasonOver(world)) {
      this.rollover();
    } else {
      // The user's own matches always run through the full rally engine.
      advanceDay(world, this.ctx, {
        detailedClubs: clubId >= 0 ? new Set([clubId]) : undefined,
      });
      // Keep the most recent of the user's matches available to review.
      const played = this.fixtureOn(world.day - 1);
      if (played !== null && played.played) this.captureWatched(played);
    }
    if (world.userClubId !== clubId) this.employmentChanged();
  }

  /** The user's match today, if it is still to be played. */
  ownFixtureToday(): Fixture | null {
    const world = this.world;
    if (world === null) return null;
    const f = this.fixtureOn(world.day);
    return f !== null && !f.played ? f : null;
  }

  /**
   * Play today's match without watching it — the full rally engine, straight
   * to the result screen.
   */
  instantResult(): void {
    const world = this.world;
    const f = this.ownFixtureToday();
    if (world !== null && f === null && !this.processing && userMatchToday(world) !== null) {
      this.instantNationalResult();
      return;
    }
    if (world === null || f === null || this.processing) return;
    if (this.openPendingDecision()) return;
    if (world.testMatch?.fixtureId === f.id) world.testMatch.coached = true;
    playFixture(world, this.ctx, f, true);
    this.captureWatched(f);
    this.checkChampionshipWin(world, f);
    this.showPostMatch(f);
  }

  /** The match over: the tactic goes back to how it stood at kickoff — what was changed during it was for it alone. */
  private restoreKickoffTactics(): void {
    const md = this.matchday;
    const was = md?.tacticsAtKickoff;
    if (md == null || was === undefined) return;
    md.tacticsAtKickoff = undefined;
    if (md.national != null) {
      const sheet = this.nationalSheet();
      if (sheet !== null) sheet.tactics = was.tactics;
      return;
    }
    const club = this.club;
    if (club === null) return;
    club.tactics = was.tactics;
    club.tacticSlots = was.slots;
    club.activeTactic = was.active;
    if (was.preferredLineup !== undefined) club.preferredLineup = was.preferredLineup;
    if (was.preferredLibero !== undefined) club.preferredLibero = was.preferredLibero;
    if (was.preferredDefensiveLibero !== undefined) club.preferredDefensiveLibero = was.preferredDefensiveLibero;
    club.preferredFormation = was.preferredFormation;
  }

  private showPostMatch(f: Fixture): void {
    this.restoreKickoffTactics();
    // The press want the manager's reaction — offered from the result screen; not after a match never played.
    if (this.world !== null && f.forfeit === undefined) generatePostMatchInterview(this.world, f);
    this.postMatch = f.id;
    this.matchday = null;
    this.liveSim = null;
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.negotiation = null;
    this.staffNegotiation = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  /**
   * Leave the result screen: the rest of the matchday is played, the day
   * rolls over, and the league's round-up — or whatever else came in — opens
   * in the inbox.
   */
  finishPostMatch(): void {
    const world = this.world;
    if (world === null || this.postMatch === null) return;
    this.postMatch = null;
    // The practice match over: the side lent for it goes back, and so do its made-up players.
    endTestCoaching(world);
    settleTestMatch(world);
    // The club's and the nation's matches on the one day: the other one next.
    if (this.ownFixtureToday() !== null) {
      this.openMatchday();
      return;
    }
    if (userMatchToday(world) !== null) {
      this.openNationalMatchday();
      return;
    }
    const before = world.messages.length;
    const clubId = world.userClubId;
    advanceDay(world, this.ctx, { detailedClubs: clubId >= 0 ? new Set([clubId]) : undefined });
    if (world.userClubId !== clubId) this.employmentChanged();
    const fresh = world.messages.slice(before);
    // The sack, if that result was one too many; otherwise the round-up.
    const first = fresh.find((m) => m.category === 'career') ?? fresh.find((m) => m.roundup !== undefined) ?? fresh[0];
    if (first !== undefined) this.openMessage(first.id);
    else this.go('home');
  }

  private rollover(): void {
    const world = this.world;
    if (world === null) return;
    // The day this season closes on — the new one's calendar may differ.
    const closesOn = calendarOf(world).rollover;
    this.lastRollover = endSeason(world, this.ctx);
    // The league's and the club's awards night, before anything else of the new summer.
    const night = world.awardsCeremony;
    this.ceremonyOpen = night !== undefined && night.season === world.season - 1 && night.seen !== true;
    this.notice = `Season ${world.year} complete.`;

    // The season just ended opens as its full-screen review, the way FM
    // closes a season; it stays in the inbox to come back to.
    const reviewMsg = [...world.messages].reverse().find((m) => m.seasonReview !== undefined);
    if (reviewMsg !== undefined && reviewMsg.seasonReview?.season === world.season - 1) {
      this.openSeasonReview(reviewMsg.id);
    }

    // world.history's last entry is the season that just ended — check it for
    // a title win before anything else (like relegation reshuffling leagues)
    // makes "which competition did we just win" harder to answer. A
    // playoff-decided title was already celebrated the instant the final was
    // won (see checkChampionshipWin), so only pick up titles decided by the
    // plain table (leagues too small to run playoffs) here.
    const record = world.history[world.history.length - 1];
    const title = record?.champions.find((c) => {
      if (c.winner !== world.userClubId) return false;
      const comp = world.competitions[c.competitionId];
      return comp !== undefined && comp.kind === 'league' && !comp.hasPlayoffs;
    });
    if (title !== undefined) {
      const comp = world.competitions[title.competitionId];
      this.trophyCelebration = { clubId: world.userClubId, competitionName: comp?.name ?? 'the league' };
    }

    // Step into the new season.
    while (dayOfSeason(world) >= closesOn) {
      world.day++;
      if (world.day % DAYS_PER_SEASON === 0) world.year++;
    }
  }

  /** Sit through the last awards night again. */
  openCeremony(): void {
    if (this.world?.awardsCeremony === undefined) return;
    this.ceremonyOpen = true;
    this.emit();
  }

  /** The awards night over, sat through or skipped. */
  closeCeremony(): void {
    const night = this.world?.awardsCeremony;
    if (night !== undefined) night.seen = true;
    this.ceremonyOpen = false;
    this.emit();
  }

  /** Close the trophy celebration overlay. */
  dismissTrophyCelebration(): void {
    this.trophyCelebration = null;
    this.emit();
  }

  private captureWatched(fixture: Fixture): void {
    const world = this.world;
    if (world === null) return;
    const result = this.ctx.detailedResults.get(fixture.id);
    if (result === undefined) return;
    this.watched = {
      fixture,
      result,
      homeName: world.clubs[fixture.home]?.name ?? '?',
      awayName: world.clubs[fixture.away]?.name ?? '?',
    };
  }

  // ---- Fixtures ---------------------------------------------------------

  private fixtureOn(day: number): Fixture | null {
    const world = this.world;
    if (world === null || world.userClubId < 0) return null;
    const ids = world.fixturesByDay.get(day);
    if (ids === undefined) return null;
    for (const id of ids) {
      const f = world.fixtures[id];
      if (f.home === world.userClubId || f.away === world.userClubId) return f;
    }
    return null;
  }

  nextFixture(): Fixture | null {
    const world = this.world;
    if (world === null || world.userClubId < 0) return null;
    let best: Fixture | null = null;
    for (const f of world.fixtures) {
      if (f.played) continue;
      if (f.home !== world.userClubId && f.away !== world.userClubId) continue;
      if (f.day < world.day) continue;
      if (best === null || f.day < best.day) best = f;
    }
    return best;
  }

  /** All of the user's fixtures this season, in order. */
  ownFixtures(): Fixture[] {
    const world = this.world;
    if (world === null || world.userClubId < 0) return [];
    return world.fixtures
      .filter((f) => f.home === world.userClubId || f.away === world.userClubId)
      .sort((a, b) => a.day - b.day);
  }

  /**
   * Every match of every club the manager has been in charge of, while he
   * was — the whole career, in order. A club given by hand, with no job on
   * the record, counts throughout.
   */
  private careerFixtures(): Fixture[] {
    const world = this.world;
    if (world === null) return [];
    const jobs = world.career.jobs;
    const mine = (f: Fixture): boolean => {
      if (jobs.length === 0) return f.home === world.userClubId || f.away === world.userClubId;
      return jobs.some((j) => (f.home === j.clubId || f.away === j.clubId) && f.day >= j.startDay && (j.endDay < 0 || f.day <= j.endDay));
    };
    return world.fixtures.filter((f) => world.competitions[f.competitionId]?.kind !== 'international' && mine(f))
      .sort((a, b) => a.day - b.day);
  }

  /** The seasons the manager has had matches in, the latest first — this one always. */
  managerSeasons(): number[] {
    const world = this.world;
    if (world === null) return [];
    const seasons = new Set<number>([world.season]);
    for (const f of this.careerFixtures()) seasons.add(Math.floor(f.day / DAYS_PER_SEASON));
    return [...seasons].sort((a, b) => b - a);
  }

  /** The manager's matches in one season, in order: his club's, and any other he had charge of that season. */
  managerFixtures(season: number): Fixture[] {
    return this.careerFixtures().filter((f) => Math.floor(f.day / DAYS_PER_SEASON) === season);
  }

  /** Replay the user's most recent completed match through the full engine. */
  reviewLast(): WatchedMatch | null {
    return this.watched;
  }

  /**
   * Open the report of a match already played: in full — the rally log too —
   * while it is still in memory; its box score and rotations from the save
   * once it isn't; the score and the sets for one played before reports were kept.
   */
  openMatchReport(fixtureId: number, overlay = false): void {
    if (fixtureId < 0) {
      this.openIntlReport(-1 - fixtureId, overlay);
      return;
    }
    const world = this.world;
    const fixture = world?.fixtures[fixtureId];
    if (world === null || fixture === undefined || !fixture.played) return;
    const detailed = this.ctx.detailedResults.get(fixture.id);
    const kept = world.matchReports?.get(fixture.id);
    this.reportOverlay = overlay;
    this.watched = {
      fixture,
      result: detailed ?? (kept !== undefined ? reportResult(fixture, kept) : bareResult(fixture)),
      homeName: world.clubs[fixture.home]?.name ?? '?',
      awayName: world.clubs[fixture.away]?.name ?? '?',
    };
    this.emit();
  }

  /**
   * Open the report of a national team's match already played — anyone's,
   * at a tournament still kept: its box score and rotations, the rally log
   * too while it is in memory (a match watched or coached live).
   */
  openIntlReport(matchId: number, overlay = false): void {
    const world = this.world;
    const found = world !== null ? findIntlMatch(world, matchId) : null;
    if (world === null || found === null || !found.m.played) return;
    const { t, m } = found;
    const fixture = intlFixture(t, m);
    const kept = t.reports?.[m.id];
    const mine = userNation(world);
    const live = this.ctx.detailedResults.get(fixture.id);
    this.watched = {
      fixture,
      result: live ?? (kept !== undefined ? reportResult(fixture, kept) : bareResult(fixture)),
      homeName: nationName(m.home),
      awayName: nationName(m.away),
      national: { tournamentId: t.id, matchId: m.id, nation: m.home === mine || m.away === mine ? mine : -1, title: `${t.name} · ${m.stage}` },
    };
    this.reportOverlay = overlay;
    this.emit();
  }

  /**
   * The national teams' matches the manager had charge of in a season —
   * senior or youth, the job he holds and any before it — in date order,
   * each with the side that was his.
   */
  managerNationalMatches(season: number): Array<{ t: Tournament; m: IntlMatch; side: number }> {
    const world = this.world;
    if (world === null) return [];
    const jobs = world.career.nationalJobs ?? [];
    const mine = userNation(world);
    const sideOn = (m: IntlMatch): number => {
      for (const j of jobs) {
        if ((m.home === j.nation || m.away === j.nation) && m.day >= j.startDay && (j.endDay < 0 || m.day <= j.endDay)) return j.nation;
      }
      // A national team given at the start, with no job on the record.
      return jobs.length === 0 && mine >= 0 && (m.home === mine || m.away === mine) ? mine : -1;
    };
    const out: Array<{ t: Tournament; m: IntlMatch; side: number }> = [];
    for (const t of world.internationals?.tournaments ?? []) {
      for (const m of t.matches) {
        if (Math.floor(m.day / DAYS_PER_SEASON) !== season) continue;
        const side = sideOn(m);
        if (side >= 0) out.push({ t, m, side });
      }
    }
    return out.sort((a, b) => a.m.day - b.m.day || a.m.id - b.m.id);
  }

  /** The scouts' plan against a club. */
  gamePlanAgainst(oppId: number): GamePlan | null {
    const world = this.world;
    const club = this.club;
    const opp = world?.clubs[oppId];
    return world === null || club === null || opp === undefined ? null : suggestPlan(world, club, opp);
  }

  /** Put the scouts' plan into every rotation's instructions. */
  applyGamePlan(oppId: number, fixtureId: number): void {
    const world = this.world;
    const club = this.club;
    const plan = this.gamePlanAgainst(oppId);
    if (world === null || club === null || plan === null) return;
    applyPlan(world, club, plan, fixtureId);
    this.notice = `The plan for ${world.clubs[oppId]?.name ?? 'the match'} is in, every rotation.`;
    this.emit();
  }

  /** A national team as the scouts' plan sees it: the fourteen for the match, its sheet, its instructions.
   *  Its id is -1 - the nation, so it is never taken for a club's. */
  private nationPlanSide(nation: number, fixtureId: number): PlanSide | null {
    const world = this.world;
    if (world === null) return null;
    const own = nation === userNation(world);
    const team = own ? this.nationalSheet() : nationalTeamOf(world, nation);
    if (team === null || team === undefined) return null;
    const matchId = -1 - fixtureId;
    const t = world.internationals?.tournaments.find((x) => x.matches.some((m) => m.id === matchId));
    const named = t !== undefined ? squadOf(t, nation) : [];
    const players = named.length > 0 ? named : own ? this.nationalPlayers() : suggestSquad(world, nation);
    return { id: -1 - nation, players, preferredLineup: team.preferredLineup ?? [], tactics: team.tactics ?? defaultTactics() };
  }

  /** The national team scouts' plan against a nation, for the match `fixtureId` (-1 - its id). */
  nationalGamePlan(oppNation: number, fixtureId: number): GamePlan | null {
    const world = this.world;
    if (world === null || userNation(world) < 0) return null;
    const own = this.nationPlanSide(userNation(world), fixtureId);
    const opp = this.nationPlanSide(oppNation, fixtureId);
    return own === null || opp === null ? null : suggestPlan(world, own, opp);
  }

  /** Put the national team scouts' plan into every rotation of its instructions. */
  applyNationalGamePlan(oppNation: number, fixtureId: number): void {
    const world = this.world;
    const sheet = this.nationalSheet();
    const plan = this.nationalGamePlan(oppNation, fixtureId);
    if (world === null || sheet === null || plan === null) return;
    applyPlan(world, { id: -1 - userNation(world), tactics: sheet.tactics }, plan, fixtureId);
    this.notice = `The plan for ${nationName(oppNation)} is in, every rotation of the national team.`;
    this.emit();
  }

  /** Take the national team's plan back out. */
  undoNationalGamePlan(): void {
    const world = this.world;
    const sheet = this.nationalSheet();
    if (world === null || sheet === null) return;
    this.notice = undoPlan(world, { id: -1 - userNation(world), tactics: sheet.tactics })
      ? 'The national team\'s instructions are back as they were.' : 'Nothing to undo.';
    this.emit();
  }

  /** Take the plan back out. */
  undoGamePlan(): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    this.notice = undoPlan(world, club) ? 'Your instructions are back as they were.' : 'Nothing to undo.';
    this.emit();
  }

  /** Change one of the manager's preferences for the post. */
  setInboxPref<K extends keyof InboxPrefs>(key: K, value: InboxPrefs[K]): void {
    const world = this.world;
    if (world === null) return;
    world.inboxPrefs = { ...(world.inboxPrefs ?? {}), [key]: value };
    this.emit();
  }

  /** Close the match report beside the fixtures. */
  closeMatchReport(): void {
    this.watched = null;
    this.reportOverlay = false;
    this.emit();
  }

  // ---- Matchday -----------------------------------------------------------

  /** Open the pre-match lineup screen for today's match. A match further
   *  off is reached by going on holiday until its day. */
  openMatchday(): void {
    // The tutorial's practice match with a side lent for the day: the manager takes it first.
    if (this.world !== null && this.testMatchToday() !== null) beginTestCoaching(this.world);
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    const next = this.nextFixture();
    if (next === null) return;
    if (world.day < next.day) {
      this.openHoliday(next.day);
      return;
    }
    // The tutorial's practice match, taken: it is not booked again.
    if (world.testMatch?.fixtureId === next.id) world.testMatch.coached = true;
    if (this.openPendingDecision()) return;
    // Six to put on the court — either side short, and it is decided by default before it starts.
    if (forfeitIfShort(world, this.ctx, next)) {
      this.captureWatched(next);
      this.checkChampionshipWin(world, next);
      this.showPostMatch(next);
      return;
    }
    // The club's match: its squad, team sheet and instructions are the ones to see.
    this.teamView = 'club';
    // A profile left open goes; one opened during the match shows over it.
    this.selectedPlayer = null;

    const { lineup, libero, defensiveLibero, bench } = pickLineup(world.players, matchSquadClub(world, club)!);
    const side = (id: number): MatchSide => {
      const c = world.clubs[id];
      // An under-21 side's players for the day take in the senior club's young ones (see matchSquadPlayers).
      return { clubId: id, nation: -1, name: c?.name ?? '—', shortName: c?.shortName ?? '—', players: c !== undefined ? matchSquadPlayers(world, c) : [] };
    };
    this.matchday = {
      fixture: next,
      sides: [side(next.home), side(next.away)],
      title: world.testMatch?.fixtureId === next.id ? 'Practice match'
        : cupMatchTitle(world, next) ?? ((world.competitions[next.competitionId]?.name ?? 'Match') + (rivalryName(world, next) !== null ? ` · ${rivalryName(world, next)}` : '')),
      national: null,
      final: trophyAtStake(world, next),
      stage: 'lineup',
      setBreakPending: false,
      opponentChanges: [],
      userIsHome: next.home === club.id,
      homeLineup: lineup,
      homeLibero: libero,
      homeDefensiveLibero: defensiveLibero,
      homeBench: bench,
      speed: 1,
      paused: false,
      pauseUntil: null,
      log: [],
      snapshot: null,
      timeoutsUsed: [0, 0],
      timeoutActive: null,
      lastSubstitution: null,
      lastShout: null,
    };
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.negotiation = null;
    this.staffNegotiation = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  /** Today's matches of other clubs the manager could watch from the stands, the likeliest first. */
  watchableMatches(): Fixture[] {
    const world = this.world;
    return world === null ? [] : watchableToday(world);
  }

  /** The same, each with why he might go. */
  /** The next day with another club's match to watch from the stands, today included — null when none is left. */
  nextWatchDay(): number | null {
    const world = this.world;
    return world === null ? null : nextWatchDayAll(world);
  }

  watchList(): Array<{ fixture: Fixture; angle: WatchAngle }> {
    const world = this.world;
    return world === null ? [] : watchListToday(world);
  }

  /** Whether a match can be watched live from the stands now. */
  canWatchMatch(f: Fixture): boolean {
    const world = this.world;
    return world !== null && !this.processing && this.matchday === null && this.postMatch === null && canWatch(world, f);
  }

  /** Why he might be there — for the button's hint. */
  watchReason(f: Fixture): WatchAngle | null {
    return this.world === null ? null : watchAngle(this.world, f);
  }

  /**
   * Go and watch another club's match: straight into the live view, in the
   * stands — no team sheet, no bench, no say in it. The match is the season's
   * own (see spectator.ts), kept at full time and never played again.
   */
  watchMatch(fixtureId: number): void {
    const world = this.world;
    if (world !== null && fixtureId < 0) {
      this.watchNationalMatch(-1 - fixtureId);
      return;
    }
    const f = world?.fixtures[fixtureId];
    if (world == null || f === undefined || !this.canWatchMatch(f)) return;
    // Six to put on the court — either side short, and it is decided by default before it starts.
    if (forfeitIfShort(world, this.ctx, f)) {
      this.notice = `${world.clubs[f.home]?.name ?? '?'} v ${world.clubs[f.away]?.name ?? '?'} was decided by default.`;
      this.emit();
      return;
    }
    const back = this.navEntry();
    const side = (id: number): MatchSide => {
      const c = world.clubs[id];
      // An under-21 side's players for the day take in the senior club's young ones (see matchSquadPlayers).
      return { clubId: id, nation: -1, name: c?.name ?? '—', shortName: c?.shortName ?? '—', players: c !== undefined ? matchSquadPlayers(world, c) : [] };
    };
    this.matchday = {
      fixture: f,
      sides: [side(f.home), side(f.away)],
      title: (world.competitions[f.competitionId]?.name ?? 'Match') + (rivalryName(world, f) !== null ? ` · ${rivalryName(world, f)}` : ''),
      national: null,
      final: trophyAtStake(world, f),
      stage: 'lineup',
      setBreakPending: false,
      opponentChanges: [],
      // Nobody's side is his: the home side plays at the near end.
      userIsHome: true,
      homeLineup: [],
      homeLibero: -1,
      homeDefensiveLibero: -1,
      homeBench: [],
      speed: 1,
      paused: false,
      pauseUntil: null,
      log: [],
      snapshot: null,
      timeoutsUsed: [0, 0],
      timeoutActive: null,
      lastSubstitution: null,
      lastShout: null,
      opponentMoves: [],
      assistantApplied: {},
      assistantPrompt: null,
      assistantStops: [],
      spectator: { back },
    };
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.negotiation = null;
    this.staffNegotiation = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.watched = null;
    this.liveSim = new MatchSimulator(world.players, spectatorSetup(world, f));
    this.startLive();
  }

  /**
   * Go and watch a national team's match at a tournament, from the stands:
   * the match the day would have played, kept at full time in the
   * tournament's results and never played again (see spectator.ts).
   */
  private watchNationalMatch(matchId: number): void {
    const world = this.world;
    const found = world !== null ? findIntlMatch(world, matchId) : null;
    if (world === null || found === null) return;
    const { t, m } = found;
    const f = intlFixture(t, m);
    if (!this.canWatchMatch(f)) return;
    this.matchday = {
      fixture: f,
      sides: [this.nationalSide(t, m.home), this.nationalSide(t, m.away)],
      title: `${t.name} · ${m.stage}`,
      national: null,
      final: m.stage === 'Final' && t.kind !== 'friendly' ? t.name : null,
      stage: 'lineup',
      setBreakPending: false,
      opponentChanges: [],
      userIsHome: true,
      homeLineup: [],
      homeLibero: -1,
      homeDefensiveLibero: -1,
      homeBench: [],
      speed: 1,
      paused: false,
      pauseUntil: null,
      log: [],
      snapshot: null,
      timeoutsUsed: [0, 0],
      timeoutActive: null,
      lastSubstitution: null,
      lastShout: null,
      opponentMoves: [],
      assistantApplied: {},
      assistantPrompt: null,
      assistantStops: [],
      spectator: { back: this.navEntry(), intl: { tournamentId: t.id, matchId: m.id } },
    };
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.negotiation = null;
    this.staffNegotiation = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.watched = null;
    const setup = spectatorSetup(world, f);
    this.spectatorTactics = setup.home.tactics;
    this.liveSim = new MatchSimulator(world.players, setup);
    this.startLive();
  }

  /** Leave the stands before the end: nothing is kept — the day plays the match as it would have. */
  leaveWatching(): void {
    const md = this.matchday;
    if (md?.spectator === undefined) return;
    this.matchday = null;
    this.liveSim = null;
    this.restoreNav(md.spectator.back);
  }

  /** Full time in the stands: the result goes into the world, the papers have their story, and back to where he was. */
  private finishWatching(md: MatchdayState, result: MatchResult): void {
    const world = this.world;
    if (world === null || md.spectator === undefined) return;
    const story = commitWatched(world, this.ctx, md.fixture, result);
    this.matchday = null;
    this.liveSim = null;
    this.spectatorTactics = null;
    if (md.spectator.intl !== undefined) {
      const ref = md.spectator.intl;
      this.watched = {
        fixture: md.fixture, result, homeName: nationName(md.fixture.home), awayName: nationName(md.fixture.away),
        national: { tournamentId: ref.tournamentId, matchId: ref.matchId, nation: -1, title: md.title },
      };
    } else this.captureWatched(md.fixture);
    this.notice = story !== null ? `In the news: ${story.headline}.` : '';
    this.restoreNav(md.spectator.back);
  }

  /** Swap a starter on the team sheet — before kickoff or at a set break. */
  setMatchdayPlayer(zoneIdx: number, playerIdx: number): void {
    const md = this.matchday;
    if (md === null || md.stage === 'live') return;
    if (md.homeLiberos?.includes(playerIdx)) {
      this.notice = 'A libero named for the match cannot play in the six.';
      this.emit();
      return;
    }
    const was = md.homeLineup[zoneIdx];
    md.homeLineup[zoneIdx] = playerIdx;
    this.trade(md, playerIdx, was);
    this.emit();
  }

  /**
   * One of the fourteen has taken a place on the sheet from `was`: off the
   * bench, `was` sits down in his place; from outside the squad, the two
   * simply swap, and the squad stays as it was in size.
   */
  private trade(md: MatchdayState, incoming: number, was: number): void {
    const at = md.homeBench.indexOf(incoming);
    if (at >= 0) {
      if (was >= 0) md.homeBench[at] = was;
      else md.homeBench.splice(at, 1);
    }
  }

  /** Name a player in the matchday squad — while there is room in the fourteen. */
  addToMatchdaySquad(playerIdx: number): void {
    const md = this.matchday;
    if (md === null || md.stage !== 'lineup' || md.homeBench.includes(playerIdx)) return;
    if (this.matchdaySquad().length >= MATCHDAY_SQUAD) {
      this.notice = `Only ${MATCHDAY_SQUAD} can be named, leave someone out first.`;
    } else md.homeBench.push(playerIdx);
    this.emit();
  }

  /** Leave a reserve out of the matchday squad. */
  dropFromMatchdaySquad(playerIdx: number): void {
    const md = this.matchday;
    if (md === null || md.stage !== 'lineup') return;
    md.homeBench = md.homeBench.filter((p) => p !== playerIdx);
    this.emit();
  }

  /** The user's fourteen for today: the six, the liberos and the bench. */
  matchdaySquad(): number[] {
    const md = this.matchday;
    if (md === null) return [];
    if (md.stage !== 'lineup' && this.liveSim !== null) return this.liveSim.squadFor(md.userIsHome ? 0 : 1);
    return [...md.homeLineup, md.homeLibero, md.homeDefensiveLibero, ...md.homeBench].filter((p) => p >= 0);
  }

  /** The user's fit players left out of today's squad — before kickoff. */
  matchdayLeftOut(): number[] {
    const md = this.matchday;
    if (md === null || md.stage !== 'lineup') return [];
    const named = new Set(this.matchdaySquad());
    return md.sides[md.userIsHome ? 0 : 1].players
      .filter((p) => this.matchAvailable(p) && !named.has(p))
      .sort((a, b) => this.world!.players.currentAbility[b] - this.world!.players.currentAbility[a]);
  }

  /** Either side's fourteen in the match under way. */
  matchSquadOf(team: 0 | 1): number[] {
    const md = this.matchday;
    if (md !== null && md.stage === 'lineup' && team === (md.userIsHome ? 0 : 1)) return this.matchdaySquad();
    return this.liveSim?.squadFor(team) ?? [];
  }

  /** The liberos either side named for the match under way. */
  matchLiberosOf(team: 0 | 1): number[] {
    return this.liveSim?.registeredLiberosOf(team) ?? [];
  }

  /** Swap two starting zones' players — dragging one starter onto another on the team sheet. */
  swapMatchdayPlayers(zoneA: number, zoneB: number): void {
    const md = this.matchday;
    if (md === null || md.stage === 'live') return;
    const a = md.homeLineup[zoneA];
    md.homeLineup[zoneA] = md.homeLineup[zoneB];
    md.homeLineup[zoneB] = a;
    this.emit();
  }

  /** Change the (reception) libero on the pre-match lineup screen. Naming the
   *  defensive libero swaps the two roles over. */
  setMatchdayLibero(playerIdx: number): void {
    const md = this.matchday;
    if (md === null || md.stage === 'live' || !this.mayPlayLibero(md, playerIdx)) return;
    if (playerIdx === md.homeDefensiveLibero) md.homeDefensiveLibero = md.homeLibero;
    else this.trade(md, playerIdx, md.homeLibero);
    md.homeLibero = playerIdx;
    this.emit();
  }

  /** Name (or with -1, drop) the second libero who plays whenever the team serves. */
  setMatchdayDefensiveLibero(playerIdx: number): void {
    const md = this.matchday;
    if (md === null || md.stage === 'live' || (playerIdx >= 0 && !this.mayPlayLibero(md, playerIdx))) return;
    const was = md.homeDefensiveLibero;
    if (playerIdx >= 0 && playerIdx === md.homeLibero) {
      if (was < 0) return;
      md.homeLibero = was;
    } else if (playerIdx >= 0) {
      this.trade(md, playerIdx, was);
    } else if (was >= 0 && md.stage === 'lineup') {
      // One libero from now on: the other stays in the squad, on the bench.
      md.homeBench.push(was);
    }
    md.homeDefensiveLibero = playerIdx;
    this.emit();
  }

  /** Whether a player may take a libero role: before kickoff anyone, after it only a libero named for the match. */
  private mayPlayLibero(md: MatchdayState, playerIdx: number): boolean {
    const problem = md.homeLineup.includes(playerIdx) ? 'He is in the six, bring someone else on for him first.'
      : md.homeLiberos !== undefined && !md.homeLiberos.includes(playerIdx) ? 'Only the two liberos named for the match can play libero.'
        : null;
    if (problem === null) return true;
    this.notice = problem;
    this.emit();
    return false;
  }

  /**
   * Edit the club's saved starting lineup directly — from the Squad screen,
   * any time, not just right before kickoff. `pickLineup` reads this first
   * and only falls back to auto-picking whichever slots it doesn't cover
   * (empty, or a name who's since left or gotten hurt), so this is a genuine
   * default rather than a one-off arrangement that gets thrown away.
   */
  setPreferredLineupSlot(slot: number, playerIdx: number): void {
    const club = this.sheet();
    if (club === null) return;
    const before = this.lineup()?.lineup[slot] ?? -1;
    while (club.preferredLineup.length <= slot) club.preferredLineup.push(-1);
    // Whoever he was, he moves to this slot.
    const was = club.preferredLineup.indexOf(playerIdx);
    if (was >= 0 && was !== slot) club.preferredLineup[was] = -1;
    club.preferredLineup[slot] = playerIdx;
    club.preferredFormation = formationOf(club.tactics);
    this.tradePreferred(playerIdx, before);
    this.emit();
  }

  /** The default bench once `incoming` has taken `was`'s place on the sheet: off the bench, `was` sits down in his place. */
  private tradePreferred(incoming: number, was: number): void {
    const bench = this.sheet()?.preferredBench;
    if (bench === undefined) return;
    const at = bench.indexOf(incoming);
    if (at < 0) return;
    if (was >= 0) bench[at] = was;
    else bench.splice(at, 1);
  }

  /** Name a player in the default matchday squad — while there is room in the fourteen. */
  addToPreferredSquad(playerIdx: number): void {
    const club = this.sheet();
    const picked = this.lineup();
    if (club === null || picked === null) return;
    const named = picked.lineup.length + (picked.libero >= 0 ? 1 : 0) + (picked.defensiveLibero >= 0 ? 1 : 0) + picked.bench.length;
    if (named >= MATCHDAY_SQUAD) this.notice = `Only ${MATCHDAY_SQUAD} can be named, leave someone out first.`;
    else club.preferredBench = [...picked.bench, playerIdx];
    this.emit();
  }

  /** Leave a reserve out of the default matchday squad. */
  dropFromPreferredSquad(playerIdx: number): void {
    const club = this.sheet();
    const picked = this.lineup();
    if (club === null || picked === null) return;
    club.preferredBench = picked.bench.filter((p) => p !== playerIdx);
    this.emit();
  }

  swapPreferredLineupSlots(slotA: number, slotB: number): void {
    const club = this.sheet();
    if (club === null) return;
    while (club.preferredLineup.length < 6) club.preferredLineup.push(-1);
    const a = club.preferredLineup[slotA];
    club.preferredLineup[slotA] = club.preferredLineup[slotB];
    club.preferredLineup[slotB] = a;
    club.preferredFormation = formationOf(club.tactics);
    this.emit();
  }

  /** Set the default (reception) libero; naming the defensive one swaps the roles. */
  setPreferredLibero(playerIdx: number): void {
    const club = this.sheet();
    const picked = this.lineup();
    if (club === null || picked === null) return;
    if (playerIdx === picked.defensiveLibero) club.preferredDefensiveLibero = picked.libero;
    else this.tradePreferred(playerIdx, picked.libero);
    club.preferredLibero = playerIdx;
    this.emit();
  }

  /** Name the default defensive libero, or -1 to play one libero throughout. */
  setPreferredDefensiveLibero(playerIdx: number): void {
    const club = this.sheet();
    const picked = this.lineup();
    if (club === null || picked === null) return;
    if (playerIdx >= 0 && playerIdx === picked.libero) {
      if (picked.defensiveLibero < 0) return;
      club.preferredLibero = picked.defensiveLibero;
    } else if (playerIdx >= 0) {
      this.tradePreferred(playerIdx, picked.defensiveLibero);
    } else if (picked.defensiveLibero >= 0 && club.preferredBench !== undefined) {
      // One libero from now on: the other stays in the squad, on the bench.
      club.preferredBench.push(picked.defensiveLibero);
    }
    club.preferredDefensiveLibero = playerIdx;
    this.emit();
  }

  /** Clear the saved lineup so every slot — and the bench — goes back to auto-picking the best available player. */
  resetPreferredLineup(): void {
    const club = this.sheet();
    if (club === null) return;
    club.preferredLineup = [];
    club.preferredLibero = -1;
    club.preferredDefensiveLibero = -1;
    club.preferredBench = undefined;
    this.emit();
  }

  /** Confirm the lineup and start the live match. */
  /**
   * Before the match the referee tosses the coin. The winner picks: to serve, or to receive. The
   * other side's coach picks as most do, to receive more often than not — the side-out is the easier point.
   */
  tossCoin(): void {
    const md = this.matchday;
    if (md === null || md.stage !== 'lineup' || md.toss !== undefined) return;
    const userWon = Math.random() < 0.5;
    md.toss = { userWon, userServes: userWon ? null : Math.random() < 0.6 };
    this.emit();
  }

  /** Having won the toss: serve first, or receive. */
  chooseFirstServe(serve: boolean): void {
    const md = this.matchday;
    if (md === null || md.stage !== 'lineup' || md.toss?.userWon !== true) return;
    md.toss = { userWon: true, userServes: serve };
    this.emit();
  }

  /** Who serves first by the toss, home 0 or away 1 — undefined if none was made (the engine then tosses). */
  private firstServeOf(md: MatchdayState): 0 | 1 | undefined {
    const serves = md.toss?.userServes;
    if (serves === undefined || serves === null) return undefined;
    const user: 0 | 1 = md.userIsHome ? 0 : 1;
    return serves ? user : (1 - user) as 0 | 1;
  }

  kickOff(): void {
    const world = this.world;
    const md = this.matchday;
    if (md?.national != null) {
      this.kickOffNational();
      return;
    }
    const club = this.club;
    if (world === null || md === null || club === null) return;
    const homeClub = world.clubs[md.fixture.home];
    const awayClub = world.clubs[md.fixture.away];
    if (homeClub === undefined || awayClub === undefined) return;

    this.handInSquad(md, (p) => world.players.isAvailable(p));
    // Changes made during the match are for the match: afterwards the tactic is as it was at kickoff.
    md.tacticsAtKickoff = {
      tactics: structuredClone(club.tactics),
      slots: club.tacticSlots !== undefined ? structuredClone(club.tacticSlots) : undefined,
      active: club.activeTactic,
      preferredLineup: [...club.preferredLineup],
      preferredLibero: club.preferredLibero,
      preferredDefensiveLibero: club.preferredDefensiveLibero,
      preferredFormation: club.preferredFormation,
    };
    const userSetup: TeamSetup = {
      clubId: club.id,
      name: club.name,
      lineup: md.homeLineup,
      startingRotation: rotationSteps(md.startRotation ?? 0),
      libero: md.homeLibero,
      defensiveLibero: md.homeDefensiveLibero,
      bench: md.homeBench,
      liberos: md.homeLiberos,
      tactics: club.tactics,
      // A friendly teaches the opposition nothing.
      read: isFriendly(world, md.fixture) ? 0 : oppositionRead(world, club),
      prep: matchPrep(world, club, md.fixture.day),
      roomEdge: cohesionEdge(cohesionOf(world, club.id)),
      chemistry: chemistryFor(world),
    };
    // The other side keeps any promise of games it has made a loanee — and
    // comes having prepared for the match, as it would anywhere else.
    const theirs = (c: Club): TeamSetup => {
      const setup = toTeamSetup(world.players, c, loanStarters(world, c));
      return {
        ...setup,
        // A copy: what its bench changes against the manager during the match is for the match.
        tactics: structuredClone(setup.tactics),
        prep: matchPrep(world, c, md.fixture.day),
        roomEdge: cohesionEdge(cohesionOf(world, c.id)), chemistry: chemistryFor(world),
      };
    };
    // An under-21 opponent brings the senior club's young players its coach has called down.
    const homeSetup = md.userIsHome ? userSetup : theirs(matchSquadClub(world, homeClub)!);
    const awaySetup = md.userIsHome ? theirs(matchSquadClub(world, awayClub)!) : userSetup;
    this.opponentTactics = (md.userIsHome ? awaySetup : homeSetup).tactics;
    md.opponentMoves = [];
    md.assistantApplied = {};
    md.assistantPrompt = null;
    md.assistantStops = [];

    this.liveSim = new MatchSimulator(world.players, {
      home: homeSetup,
      away: awaySetup,
      format: md.fixture.format,
      importance: md.fixture.importance,
      neutralVenue: md.fixture.neutralVenue,
      // The home crowd tonight, and a derby's nerves — see arena.ts.
      ...matchAtmosphere(world, md.fixture),
      collectLog: true,
      // A league match's best point and play go in the running for the month's awards.
      highlights: !isFriendly(world, md.fixture),
      // The manager's own match: its best rallies kept, to watch again after it.
      reel: true,
      seed: world.rng.next(),
      friendly: isFriendly(world, md.fixture),
      firstServe: this.firstServeOf(md),
    });
    const talk = md.talks?.prematch;
    if (talk !== undefined) this.liveSim.teamTalk(md.userIsHome ? 0 : 1, talk.result.multiplier, 'match');
    // The rest of the round is played alongside.
    md.around = playAroundTheLeague(world, this.ctx, md.fixture) ?? undefined;
    this.startLive();
  }

  /**
   * The team sheet handed in at kickoff: the bench as named — nobody twice,
   * nobody who can't play, never more than the fourteen — and the liberos
   * named for the match, fixed from here on.
   */
  private handInSquad(md: MatchdayState, canPlay: (p: number) => boolean): void {
    const store = this.world!.players;
    const sheet = new Set([...md.homeLineup, md.homeLibero, md.homeDefensiveLibero]);
    const room = MATCHDAY_SQUAD - [...sheet].filter((p) => p >= 0).length;
    md.homeBench = [...new Set(md.homeBench)].filter((p) => canPlay(p) && !sheet.has(p)).slice(0, Math.max(0, room));
    md.homeLiberos = registeredLiberos(store, {
      libero: md.homeLibero, defensiveLibero: md.homeDefensiveLibero, bench: md.homeBench, outfield: md.homeOutfieldLiberos,
    });
  }

  /**
   * Before kickoff: a libero among the reserves is either the spare libero —
   * who plays libero and nothing else — or down to play in the six, an
   * outfield player who may never take a libero's place. This turns him from
   * the one into the other.
   */
  toggleReserveLibero(playerIdx: number): void {
    const md = this.matchday;
    if (md === null || md.stage !== 'lineup' || !md.homeBench.includes(playerIdx)) return;
    const outfield = md.homeOutfieldLiberos ?? [];
    md.homeOutfieldLiberos = outfield.includes(playerIdx) ? outfield.filter((p) => p !== playerIdx) : [...outfield, playerIdx];
    this.emit();
  }

  /** The match under way, from the first serve. */
  private startLive(): void {
    const md = this.matchday;
    if (md === null || this.liveSim === null) return;
    // Watching from the stands, the engine has both benches and plays the
    // match exactly as the season would — sets close on their last point.
    if (md.spectator === undefined) {
      // His own hurt players are his to answer for: the engine waits on him.
      this.liveSim.answerInjuriesFor(md.userIsHome ? 0 : 1, true);
      // A set's last point can be challenged: the set is closed only once the benches have had their look.
      this.liveSim.holdSetEnds = true;
    }
    md.setEnding = false;
    md.setEndsAt = null;
    md.timeoutRequest = null;
    md.ballInPlay = false;
    md.injuryQueue = [];
    md.injury = null;
    md.stage = 'live';
    md.log = [];
    matchEvent('match:start', { userIsHome: md.userIsHome });
    md.timeoutsUsed = [0, 0];
    // Both cooldowns count rallies in md.log, which starts again from zero.
    this.lastTimeoutAtRally = -Infinity;
    this.lastAISubAtRally = -Infinity;
    md.snapshot = this.liveSim.snapshot();
    // The teams come out: the home side's six, then the away side's, before the first serve.
    if (md.introShown !== true) {
      md.introShown = true;
      md.intro = 0;
      md.paused = true;
      md.pauseUntil = null;
    }
    this.emit();
  }

  /** On from one side's starting six to the other's — and, after the away side's, to the first serve. */
  nextIntro(): void {
    const md = this.matchday;
    if (md === null || md.intro === undefined) return;
    if (md.intro === 0) {
      md.intro = 1;
    } else {
      md.intro = undefined;
      if (md.paused && md.pauseUntil === null && md.timeoutActive === null && md.injury == null && md.coachPanel !== true) md.paused = false;
    }
    this.emit();
  }

  /**
   * A side as it comes out, for the introduction: its name, its six where they start the set, its libero(s), its
   * bench and its head coach.
   */
  introSheet(team: 0 | 1): {
    side: MatchSide; court: number[]; liberos: number[]; bench: number[]; coach: string | null;
  } | null {
    const md = this.matchday;
    const sim = this.liveSim;
    const world = this.world;
    if (md === null || sim === null || world === null) return null;
    const snap = md.snapshot ?? sim.snapshot();
    const court = [...(team === 0 ? snap.homeCourt : snap.awayCourt)];
    const lib = sim.liberos(team);
    const liberos = [lib.reception, lib.defence].filter((p) => p >= 0);
    const bench = sim.squadFor(team).filter((p) => !court.includes(p) && !liberos.includes(p));
    const side = md.sides[team];
    const userSide = md.spectator === undefined && team === (md.userIsHome ? 0 : 1);
    const club = side.clubId >= 0 ? world.clubs[side.clubId] : undefined;
    const staff = club !== undefined && !userSide ? headCoachOf(world, club) : undefined;
    const coach = userSide ? `${world.manager.firstName} ${world.manager.lastName}` : staff !== undefined ? `${staff.firstName} ${staff.lastName}` : null;
    return { side, court, liberos, bench, coach };
  }

  setSpeed(speed: 1 | 1.5 | 2): void {
    const md = this.matchday;
    if (md === null) return;
    md.speed = speed;
    this.emit();
  }

  /** Whether the touchline can be heard again yet — and in how many rallies, if not. */
  shoutWait(): number {
    const md = this.matchday;
    if (md === null || md.lastShout == null) return 0;
    return Math.max(0, SHOUT_COOLDOWN - (md.log.length - md.lastShout.rally));
  }

  /** A word from the touchline to the user's side. */
  shout(kind: ShoutKind): void {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null || md.stage !== 'live' || this.shoutWait() > 0) return;
    const team: 0 | 1 = md.userIsHome ? 0 : 1;
    const effect = sim.shout(team, kind);
    md.lastShout = { kind, effect, seq: ++this.subSeq, rally: md.log.length };
    this.emit();
  }

  /** How the user watches the court: from the stand in 3D, or from above in 2D — remembered between matches. */
  courtView: '3d' | '2d' = readCourtView();

  /** The camera the 3D court is watched through — remembered between matches. */
  courtCamera: CameraMode = readCourtCamera();

  setCourtCamera(camera: CameraMode): void {
    this.courtCamera = camera;
    try {
      window.localStorage.setItem(COURT_CAMERA_KEY, camera);
    } catch {
      // A private window: the choice lasts the session.
    }
    this.emit();
  }

  setCourtView(view: '3d' | '2d'): void {
    this.courtView = view;
    try {
      window.localStorage.setItem(COURT_VIEW_KEY, view);
    } catch {
      // A private window: the choice lasts the session.
    }
    this.emit();
  }

  pause(): void {
    const md = this.matchday;
    if (md === null) return;
    // Paused during the video: it stays paused after the verdict too.
    if (md.videoReview != null) md.videoReview.resume = false;
    md.paused = true;
    md.pauseUntil = null; // a manual pause is indefinite, not a timed stoppage
    md.pausedForPanel = false; // his own pause: closing a panel doesn't undo it
    md.pausedForReplay = false;
    matchEvent('match:pause', { manual: true });
    this.emit();
  }

  /** Play on — `manual` when the coach pressed for it himself. */
  resume(manual = false): void {
    const md = this.matchday;
    // Not while the referee is at the screen: the video runs to its verdict first.
    if (md === null || md.videoReview != null) return;
    if (manual) matchEvent('match:resume', { manual: true });
    md.paused = false;
    md.pauseUntil = null;
    md.videoCheck = false;
    md.pausedForPanel = false;
    this.emit();
  }

  /**
   * Play exactly one rally and reveal it. The live view calls this itself,
   * pacing repeated calls to animate the ball through each rally's contacts
   * — state.ts has no timer of its own; pacing is a presentation concern.
   * Returns the revealed rally, or null if the match was already over.
   */
  playNextRally(): MatchdayLogEntry | null {
    const md = this.matchday;
    const sim = this.liveSim;
    // A decided set is closed first — see closeDecidedSet.
    if (md === null || sim === null || md.stage !== 'live' || md.setBreakPending || md.setEnding === true) return null;

    const preSnap = sim.snapshot();
    const entry = sim.step();
    if (entry === null) return null;
    const userTeam: 0 | 1 = md.userIsHome ? 0 : 1;
    const watching = md.spectator !== undefined;
    for (const inj of sim.takeInjuries()) {
      (md.injuryQueue ??= []).push({ seq: ++this.subSeq, inj, ours: !watching && inj.team === userTeam, phase: 'down' });
    }

    const logEntry: MatchdayLogEntry = {
      entry, homeCourt: preSnap.homeCourt, awayCourt: preSnap.awayCourt,
      homeLibero: preSnap.homeLibero, awayLibero: preSnap.awayLibero,
      setsBefore: [preSnap.homeSets, preSnap.awaySets],
    };
    md.log.push(logEntry);
    md.snapshot = sim.snapshot();
    md.ballInPlay = true;
    if (watching) {
      // The engine has closed the set already; the screen holds its last point a moment, as it would its own.
      const now = md.snapshot;
      md.setEnding = now.homeSets + now.awaySets !== preSnap.homeSets + preSnap.awaySets;
      const last = sim.setScoresSoFar().at(-1);
      if (md.setEnding && last !== undefined) md.snapshot = { ...preSnap, homeScore: last[0], awayScore: last[1], serving: entry.winner };
      md.setEndsAt = null;
      this.emit();
      return logEntry;
    }
    this.warmUpBench();
    // The set's last point: given, but the set — or the match — is closed only
    // once the point has been shown and either bench has had the chance to ask
    // for the video on it. The view calls closeDecidedSet then.
    md.setEnding = sim.setDecided();
    md.setEndsAt = null;
    this.emit();
    return logEntry;
  }

  /**
   * The rally just played has been shown: the ball is dead. A timeout asked
   * for while it was in play is given now, and the other bench makes its
   * changes now — never with the ball in the air. On the set's last point,
   * the window for the video opens instead: longer when the call was close
   * and went against the user, who may want it looked at.
   */
  deadBall(): void {
    const md = this.matchday;
    if (md === null || md.ballInPlay !== true) return;
    md.ballInPlay = false;
    if (md.setEnding === true) {
      const call = this.liveSim?.lastCall();
      const hot = call?.close === true && this.challengeError() === null;
      md.setEndsAt = Date.now() + (hot ? 4200 : 2600) / md.speed;
      this.emit();
      return;
    }
    // In the stands: the benches are the engine's, and it has made its changes already.
    if (md.spectator !== undefined) {
      this.emit();
      return;
    }
    this.grantTimeoutRequest();
    // Planned changes are made at the dead ball they are due — a time-out at it too, as the rules allow.
    if (md.videoReview == null && md.injury == null) this.runSubPlans();
    if (md.timeoutActive === null && md.videoReview == null && md.injury == null) this.maybeAIAct();
    if (this.coachingMode) this.coachingModeCheck();
    this.emit();
  }

  // ---- Between matches: the tactical diagnosis and the preparation lab -----------------

  /** The last change made from the Analysis, and the tactic before it — for its undo. */
  private analysisUndo: { decision: number; changeId: string; before: TeamTactics } | null = null;
  /** The lab's results, by fixture and variant. */
  private labResults = new Map<string, LabResult>();

  /** The assistant's reading of the last few matches, and the matches it is read from. */
  seasonDiagnosis(): { d: Diagnosis | null; matches: RecentPlay[] } {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return { d: null, matches: [] };
    const matches = world.recentPlay ?? [];
    if (matches.length === 0) return { d: null, matches };
    const ours = matches.reduce((s, m) => mergeStats(s, m.ours), emptyStats());
    const theirs = matches.reduce((s, m) => mergeStats(s, m.theirs), emptyStats());
    const store = world.players;
    const d = diagnose(ours, club.tactics, {
      positionOf: (p) => store.position[p] as Position,
      nameOf: (p) => store.shortName(p),
      eye: this.assistantEye(),
      seed: Math.floor(world.day / 7),
      live: false,
    }, theirs);
    return { d, matches };
  }

  /** What making a change would cost in familiarity, points overall (0-100). */
  familiarityCost(change: TacticChange): number {
    const club = this.club;
    if (club === null) return 0;
    const before = overallFamiliarity(currentFamiliarity(club.tactics));
    const t = structuredClone(club.tactics);
    change.apply(t);
    return Math.max(0, before - overallFamiliarity(currentFamiliarity(t)));
  }

  /** Make a change to the tactic from the Analysis — for good, until changed again. */
  applyTacticChange(finding: string, change: TacticChange): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null || (this.matchday !== null && this.matchday.stage !== 'lineup')) return;
    const before = structuredClone(club.tactics);
    change.apply(club.tactics);
    const decision = noteDecision(world, { where: 'analysis', finding, change: change.label, changeId: change.id });
    this.analysisUndo = { decision, changeId: change.id, before };
    this.labResults.clear();
    this.notice = `${change.label}, in the tactic from now on.`;
    this.emit();
  }

  /** The change from the Analysis that can still be undone. */
  undoableAnalysisChange(): string | null {
    return this.analysisUndo?.changeId ?? null;
  }

  undoAnalysisChange(): void {
    const world = this.world;
    const club = this.club;
    const u = this.analysisUndo;
    if (world === null || club === null || u === null) return;
    club.tactics = u.before;
    markUndone(world, u.decision);
    this.labResults.clear();
    this.analysisUndo = null;
    this.notice = 'Changed back.';
    this.emit();
  }

  /** Every change made on the assistant's word, newest first. */
  tacticDecisions(): TacticDecision[] {
    return [...(this.world?.tacticDecisions ?? [])].reverse();
  }

  /** How well the staff read an opponent, 0-1: the best of the assistant, the analyst and the scouts. */
  private scoutingAccuracy(): number {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return 0.4;
    let best = this.assistantEye() * 20;
    for (const sid of club.staff) {
      const st = world.staff[sid];
      if (st !== undefined && (st.role === StaffRole.Scout || st.role === StaffRole.HeadScout || st.role === StaffRole.RecruitmentAnalyst)) best = Math.max(best, staffRating(st));
    }
    return best / 20;
  }

  /** The next opponent, as the staff read him — the lab's subject. */
  prepOpponent(): { fixture: Fixture; opp: Club; scouted: ScoutedOpponent } | null {
    const world = this.world;
    const club = this.club;
    const fixture = this.nextFixture();
    if (world === null || club === null || fixture === null) return null;
    const opp = world.clubs[fixture.home === club.id ? fixture.away : fixture.home];
    if (opp === undefined || opp.players.length < 7) return null;
    return { fixture, opp, scouted: scoutOpponent(world, opp, this.scoutingAccuracy(), fixture.id * 977 + club.id) };
  }

  /** The lab's result for a variant against the next opponent, if it has been run. */
  labResult(variantId: string): LabResult | null {
    const prep = this.prepOpponent();
    return prep === null ? null : this.labResults.get(`${prep.fixture.id}:${variantId}`) ?? null;
  }

  /** Play the practice matches for a variant. */
  runPrepLab(variantId: string): LabResult | null {
    const world = this.world;
    const club = this.club;
    const prep = this.prepOpponent();
    const variant = PREP_VARIANTS.find((v) => v.id === variantId);
    if (world === null || club === null || prep === null || variant === undefined) return null;
    const result = runPrepLab(world, club, prep.opp, prep.scouted, variant);
    this.labResults.set(`${prep.fixture.id}:${variantId}`, result);
    this.emit();
    return result;
  }

  // ---- The other bench, and the assistant ------------------------------------------------

  /** The tactic the other side is playing this match — a copy of its own, its bench's to change. */
  private opponentTactics: TeamTactics | null = null;
  /** In the stands at a national team's match: the home side's tactics, as the engine plays them. */
  private spectatorTactics: TeamTactics | null = null;

  /**
   * The other bench reads the manager's side — where it attacks, whom its
   * serve finds weakest — and may move its block or its serve onto it: once a
   * set at most, three times a match, the surer the better its coach. Returns
   * what the manager's side sees, or null.
   */
  private opponentReacts(): string | null {
    const md = this.matchday;
    const world = this.world;
    const theirs = this.opponentTactics;
    if (md === null || world === null || theirs === null) return null;
    const moves = (md.opponentMoves ??= []);
    // At a set break, before the next set; at its timeout, during this one.
    const during = md.stage === 'live' && md.setBreakPending !== true;
    const set = (md.snapshot?.set ?? 0) + 1;
    if (moves.length >= MAX_OPPONENT_MOVES || moves.some((m) => m.set === set)) return null;
    const userTeam: 0 | 1 = md.userIsHome ? 0 : 1;
    let quality = 0.5;
    if (md.national != null) {
      // A national bench: as sharp as the nation is strong.
      const other = md.sides[md.userIsHome ? 1 : 0];
      const nation = NATIONS.findIndex((n) => n.name === other.name.replace(/ U(21|19)$/, ''));
      quality = nation >= 0 ? Math.min(1, 0.3 + (NATIONS[nation].strength / 100) * 0.6) : 0.5;
    } else {
      const theirClub = world.clubs[md.userIsHome ? md.fixture.away : md.fixture.home];
      const coach = theirClub !== undefined ? headCoachOf(world, theirClub) : undefined;
      quality = coach !== undefined ? staffRating(coach) / 20 : 0.5;
    }
    const stats = playStats(md.log.map((l) => l.entry), userTeam);
    const move = opponentCounter(stats, theirs, quality, md.fixture.id * 131 + set * 17 + md.log.length, new Set(moves.map((m) => m.id)));
    if (move === null) return null;
    move.apply(theirs);
    moves.push({ set, id: move.id, message: move.message, ...(during ? { during: true } : {}) });
    return move.message;
  }

  /** What the other bench has changed this match. */
  opponentMovesThisMatch(): Array<{ set: number; id: string; message: string; during?: boolean }> {
    return this.matchday?.opponentMoves ?? [];
  }

  /** How good the manager's assistant is at reading a match, 0-1: his best assistant or analyst. */
  assistantEye(): number {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return 0.4;
    let best = 7;
    for (const sid of club.staff) {
      const st = world.staff[sid];
      if (st !== undefined && (st.role === StaffRole.AssistantCoach || st.role === StaffRole.PerformanceAnalyst)) best = Math.max(best, staffRating(st));
    }
    return best / 20;
  }

  /** The assistant's reading of the match so far. Null outside a live match. */
  liveDiagnosis(): Diagnosis | null {
    const md = this.matchday;
    const world = this.world;
    const sim = this.liveSim;
    const t = this.matchTactics();
    if (md === null || world === null || sim === null || t === null || md.stage === 'lineup') return null;
    const userTeam: 0 | 1 = md.userIsHome ? 0 : 1;
    const log = md.log.map((l) => l.entry);
    const roles = sim.roles;
    const store = world.players;
    return diagnose(playStats(log, userTeam), t, {
      positionOf: (p) => (roles[p] ?? store.position[p]) as Position,
      nameOf: (p) => store.shortName(p),
      eye: this.assistantEye(),
      seed: md.fixture.id * 31 + (md.snapshot?.set ?? 0),
      live: true,
    }, playStats(log, (1 - userTeam) as 0 | 1));
  }

  /** Make a change the assistant suggested — for this match, as any change made during one. */
  applyAssistantChange(f: Finding): void {
    const md = this.matchday;
    const world = this.world;
    const t = this.matchTactics();
    if (md === null || world === null || t === null || f.change === undefined) return;
    const applied = (md.assistantApplied ??= {});
    if (applied[f.change.id] !== undefined) return;
    const before = structuredClone(t);
    f.change.apply(t);
    const decision = noteDecision(world, {
      where: 'live', fixtureId: md.fixture.id, set: (md.snapshot?.set ?? 0) + 1,
      finding: f.title, change: f.change.label, changeId: f.change.id,
    });
    applied[f.change.id] = { decision, before };
    this.notice = `${f.change.label}, from the next rally, for this match.`;
    this.emit();
  }

  /** Undo a change made on the assistant's word this match: the tactic as it was before it. */
  undoAssistantChange(changeId: string): void {
    const md = this.matchday;
    const world = this.world;
    const t = this.matchTactics();
    const entry = md?.assistantApplied?.[changeId];
    if (md === null || world === null || t === null || entry === undefined) return;
    // The engine holds the tactic itself: put it back as it was, in place.
    for (const key of Object.keys(t) as Array<keyof TeamTactics>) delete t[key];
    Object.assign(t, structuredClone(entry.before));
    // Anything changed after it went with it.
    for (const [id, e] of Object.entries(md.assistantApplied!)) {
      if (e.decision >= entry.decision) {
        delete md.assistantApplied![id];
        markUndone(world, e.decision);
      }
    }
    this.notice = 'Changed back.';
    this.emit();
  }

  /** Coaching mode: the assistant stops play at the moments worth a look. Remembered between matches. */
  coachingMode: boolean = readCoachingMode();

  setCoachingMode(on: boolean): void {
    this.coachingMode = on;
    try {
      window.localStorage.setItem(COACHING_MODE_KEY, on ? '1' : '0');
    } catch {
      // A private window: the choice lasts the session.
    }
    this.emit();
  }

  /** The moment coaching mode stopped for has been looked at. */
  clearAssistantPrompt(): void {
    const md = this.matchday;
    if (md === null) return;
    md.assistantPrompt = null;
    this.emit();
  }

  /**
   * After a dead ball, in coaching mode: a run of four against, or a tight
   * finish to a set, stops play and opens the assistant — once for each.
   */
  private coachingModeCheck(): void {
    const md = this.matchday;
    if (md === null || md.stage !== 'live' || md.setEnding === true || md.assistantPrompt != null || md.timeoutActive !== null) return;
    const userTeam: 0 | 1 = md.userIsHome ? 0 : 1;
    const set = md.snapshot?.set ?? 0;
    const stops = (md.assistantStops ??= []);
    const recent = md.log.slice(-4);
    const run = recent.length === 4 && recent.every((l) => l.entry.winner !== userTeam);
    const runTag = `${set}:run:${Math.floor(md.log.length / 8)}`;
    if (run && !stops.includes(runTag)) {
      stops.push(runTag);
      md.assistantPrompt = 'Four points in a row against us.';
      return;
    }
    const snap = md.snapshot;
    if (snap != null) {
      const ours = userTeam === 0 ? snap.homeScore : snap.awayScore;
      const theirs = userTeam === 0 ? snap.awayScore : snap.homeScore;
      const target = set >= 4 ? 15 : 25;
      const tight = Math.max(ours, theirs) >= target - 5 && Math.abs(ours - theirs) <= 2;
      const tag = `${set}:tight`;
      if (tight && !stops.includes(tag)) {
        stops.push(tag);
        md.assistantPrompt = 'A tight finish to the set.';
      }
    }
  }

  /** A timeout asked for with the ball in play, given now the ball is dead — if nothing else has play stopped. */
  private grantTimeoutRequest(): void {
    const md = this.matchday;
    if (md === null) return;
    const team = md.timeoutRequest;
    if (team == null || md.ballInPlay === true || md.videoReview != null || md.injury != null || md.timeoutActive !== null
      || md.setEnding === true || md.setBreakPending || md.stage !== 'live') return;
    md.timeoutRequest = null;
    if (md.timeoutsUsed[team] < 2) this.startTimeout(team);
  }

  /**
   * Close the set decided by its last point, the window for the video over:
   * 'match' at full time, 'set' with the break between sets to come — and
   * null if there was nothing to close (a challenge turned the point over).
   */
  closeDecidedSet(): 'match' | 'set' | null {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null || md.setEnding !== true) return null;
    if (md.spectator !== undefined) {
      // The set was closed by the engine on its last point: the real score now, and a break before the next.
      md.setEnding = false;
      md.setEndsAt = null;
      md.snapshot = sim.snapshot();
      if (md.snapshot.matchOver) {
        this.emit();
        return 'match';
      }
      md.timeoutsUsed = [0, 0];
      md.paused = true;
      md.pauseUntil = Date.now() + 6000 / md.speed;
      matchEvent('match:set-break');
      this.emit();
      return null;
    }
    sim.closeSet();
    md.setEnding = false;
    md.setEndsAt = null;
    md.timeoutRequest = null;
    md.snapshot = sim.snapshot();
    if (md.snapshot.matchOver) {
      this.emit();
      return 'match';
    }
    // Fresh timeouts for the new set — and the other side hands in its line-up for it.
    md.timeoutsUsed = [0, 0];
    md.setBreakPending = true;
    this.aiPicksNextSet();
    this.opponentReacts();
    this.emit();
    return 'set';
  }

  // ---- Help ------------------------------------------------------------------------------

  openHelp(): void {
    this.helpOpen = true;
    this.emit();
  }

  closeHelp(): void {
    this.helpOpen = false;
    this.emit();
  }

  startWelcome(): void {
    this.welcomeOpen = true;
    this.emit();
  }

  closeWelcome(): void {
    this.welcomeOpen = false;
    try {
      window.localStorage.setItem(WELCOME_KEY, 'seen');
    } catch {
      // Without storage it shows again next time.
    }
    this.emit();
  }

  // ---- The tutorial -----------------------------------------------------------------------

  /** Where the tutorial's step began: which step, what it compares against, the day. */
  tutorialStart: { step: number; snap: string; day: number } = { step: -1, snap: '', day: 0 };

  /** Start the tutorial from the beginning — kept with the career, so it goes on after a reload. */
  startTutorial(): void {
    const world = this.world;
    if (world === null) return;
    world.tutorial = 0;
    this.tutorialStart = { step: -1, snap: '', day: world.day };
    this.helpOpen = false;
    this.emit();
  }

  /** Move the tutorial to a step. */
  tutorialGoTo(step: number): void {
    const world = this.world;
    if (world === null || world.tutorial === undefined) return;
    world.tutorial = Math.max(0, step);
    this.emit();
  }

  /** Note what a step began from — without a redraw: the step waits on the player. */
  markTutorialStart(step: number, snap: string): void {
    this.tutorialStart = { step, snap, day: this.world?.day ?? 0 };
  }

  /** The tutorial is over — finished or left. */
  endTutorial(): void {
    if (this.world !== null) this.world.tutorial = undefined;
    this.closeWelcome();
  }

  // ---- Team talks --------------------------------------------------------------------

  /** The moment for a team talk now — before the match or at a set break — or null if there isn't one. */
  talkMoment(): TalkMoment | null {
    const md = this.matchday;
    if (md === null) return null;
    if (md.stage === 'lineup') return md.talks?.prematch === undefined ? 'prematch' : null;
    if (md.stage === 'setBreak') return md.talks?.sets[md.snapshot?.set ?? -1] === undefined ? 'setbreak' : null;
    return null;
  }

  /** The talk already given at this moment, if any — to show how it went. */
  givenTalk(): GivenTalk | null {
    const md = this.matchday;
    if (md === null) return null;
    if (md.stage === 'lineup') return md.talks?.prematch ?? null;
    if (md.stage === 'setBreak') return md.talks?.sets[md.snapshot?.set ?? -1] ?? null;
    return null;
  }

  /** Give the team talk: how each player takes it, and what it is worth on court. */
  giveTeamTalk(tone: TalkTone): void {
    const world = this.world;
    const md = this.matchday;
    const moment = this.talkMoment();
    if (world === null || md === null || moment === null) return;
    const userTeam: 0 | 1 = md.userIsHome ? 0 : 1;
    const side = md.sides[userTeam];
    const club = side.clubId >= 0 ? world.clubs[side.clubId] : undefined;
    const store = world.players;
    const players = moment === 'prematch'
      ? [...md.homeLineup, md.homeLibero, md.homeDefensiveLibero, ...md.homeBench].filter((p) => p >= 0)
      : [...(this.liveSim?.squadFor(userTeam) ?? [])];
    const avg = (ps: readonly number[]): number => ps.length === 0 ? 0 : ps.reduce((s, p) => s + store.currentAbility[p], 0) / ps.length;
    const best6 = (ps: readonly number[]): number[] => [...ps].sort((a, b) => store.currentAbility[b] - store.currentAbility[a]).slice(0, 6);
    const own = avg(md.homeLineup.filter((p) => p >= 0));
    const theirs = avg(best6(md.sides[1 - userTeam].players));
    const snap = md.snapshot;
    const setsFor = snap === null ? 0 : userTeam === 0 ? snap.homeSets : snap.awaySets;
    const setsAgainst = snap === null ? 0 : userTeam === 0 ? snap.awaySets : snap.homeSets;
    const lastScores = md.stage === 'setBreak' ? this.liveSim?.setScoresSoFar().at(-1) : undefined;
    const lastSet = lastScores === undefined ? undefined : {
      won: lastScores[userTeam] > lastScores[1 - userTeam], margin: Math.abs(lastScores[0] - lastScores[1]),
    };
    const previous = md.stage === 'setBreak'
      ? md.talks?.sets[(snap?.set ?? 0) - 1] ?? (snap?.set === 1 ? md.talks?.prematch : undefined)
      : undefined;
    // A national match is the national team's: not the club's dressing room, which may not even exist.
    const result = giveTalk(world, club ?? null, players, tone, {
      moment, favourite: favouriteness(own, theirs), setsFor, setsAgainst, lastSet, importance: md.fixture.importance,
    }, previous?.tone === tone, (snap?.set ?? 0) + (md.log.length << 3));
    md.talks ??= { sets: {} };
    if (moment === 'prematch') {
      md.talks.prematch = { tone, result };
      applyTalkMorale(world, result);
    } else {
      md.talks.sets[snap?.set ?? 0] = { tone, result };
      this.liveSim?.teamTalk(userTeam, result.multiplier, 'set');
    }
    this.emit();
  }

  // ---- The video check ------------------------------------------------------------------

  /** The point just played, if it could be challenged. */
  lastCall(): LastCall | null {
    return this.liveSim?.lastCall() ?? null;
  }

  /** Why the user can't challenge the last point, or null if he can. */
  challengeError(): string | null {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null) return 'No match.';
    if (md.spectator !== undefined) return 'You are in the stands.';
    if (md.videoReview != null) return 'The video is being looked at.';
    return sim.challengeError(md.userIsHome ? 0 : 1);
  }

  /** Challenges the user's side has left this set. */
  challengesLeft(): number {
    const md = this.matchday;
    return md === null || this.liveSim === null ? 0 : this.liveSim.challengesLeft(md.userIsHome ? 0 : 1);
  }

  /**
   * The point just shown went against the other side on a close call: their
   * bench may ask for the video. Called by the live view once the point has
   * been played out on the court — never before anyone has seen it.
   */
  aiConsidersChallenge(): void {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null || md.timeoutActive !== null || md.videoReview != null || md.spectator !== undefined) return;
    const aiTeam: 0 | 1 = md.userIsHome ? 1 : 0;
    const call = sim.lastCall();
    if (call !== null && call.close && call.doubt !== null && call.winner !== aiTeam && sim.challengeError(aiTeam) === null
      && Math.random() < 0.45) {
      // Their bench asks about what looked close, as a rule — now and then about something else.
      const others = challengeChecksFor(call.call, call.blockout).filter((c) => c !== call.doubt);
      const check = others.length === 0 || Math.random() < 0.85 ? call.doubt : others[Math.floor(Math.random() * others.length)];
      this.requestVideo(aiTeam, check);
    }
  }

  /** Ask for the video on the last point, about one thing: the line, a touch off the block, the net. */
  challenge(check: ChallengeCheck): void {
    const md = this.matchday;
    if (md === null) return;
    this.requestVideo(md.userIsHome ? 0 : 1, check);
  }

  /**
   * A side asks for the video: play stops, and the point is shown again on
   * the court — the live view plays it, then calls {@link finishVideoReview}.
   * Nothing is decided until the video has been seen.
   */
  private requestVideo(team: 0 | 1, check: ChallengeCheck): void {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null || md.videoReview != null) return;
    const call = sim.lastCall();
    const why = sim.challengeError(team);
    const log = md.log[md.log.length - 1];
    if (why !== null || call === null || log === undefined) {
      this.notice = why ?? 'There is nothing to challenge.';
      this.emit();
      return;
    }
    md.videoReview = { seq: ++this.subSeq, team, log, call: call.call, check, verdict: null, resume: !md.paused || md.pausedForPanel === true };
    matchEvent('match:review:start', { team, userIsHome: md.userIsHome, seq: md.videoReview.seq });
    md.paused = true;
    md.pauseUntil = null;
    md.videoCheck = true;
    this.emit();
  }

  /** The video has been seen: the referee gives his verdict. */
  finishVideoReview(): void {
    const md = this.matchday;
    const review = md?.videoReview;
    if (md == null || review == null || review.verdict !== null) return;
    const result = this.resolveChallenge(review.team, review.check);
    review.verdict = result?.ok === true
      ? { overturned: result.overturned === true, text: result.verdict ?? '', mark: result.mark }
      : { overturned: false, text: result?.reason ?? 'The call stands.' };
    matchEvent('match:review:result', { team: review.team, userIsHome: md.userIsHome, overturned: review.verdict.overturned, seq: review.seq });
    this.emit();
  }

  /** The verdict has been given: play goes on — unless the coach has it stopped. */
  closeVideoReview(): void {
    const md = this.matchday;
    const review = md?.videoReview;
    if (md == null || review == null) return;
    if (review.verdict === null) this.finishVideoReview();
    md.videoReview = null;
    matchEvent('match:review:end', { seq: review.seq });
    if (review.resume && md.coachPanel === true) {
      // A panel opened during the video holds play until it is closed.
      md.pausedForPanel = true;
      md.pauseUntil = null;
    } else if (review.resume) {
      md.pauseUntil = Date.now() + 400;
    } else {
      md.videoCheck = false;
    }
    this.grantTimeoutRequest();
    this.emit();
  }

  /** A side's challenge: the call looked at, and the match put right if it was wrong. */
  private resolveChallenge(team: 0 | 1, check: ChallengeCheck): ChallengeResult | null {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null) return null;
    const result = sim.challenge(team, check);
    if (!result.ok) {
      this.notice = result.reason ?? 'No challenge.';
      this.emit();
      return result;
    }
    md.lastChallenge = { seq: ++this.subSeq, team, overturned: result.overturned === true, verdict: result.verdict ?? '' };
    // The referee goes to the screen: a moment's stoppage.
    if (!md.paused) {
      md.paused = true;
      md.pauseUntil = Date.now() + 2500;
      md.videoCheck = true;
    }
    md.snapshot = sim.snapshot();
    if (result.overturned === true) {
      // Turned over on the set's last point, the set goes on; the point given back may decide it instead.
      md.setEnding = sim.setDecided();
      md.setEndsAt = md.setEnding ? Date.now() + 1200 : null;
    }
    this.emit();
    return result;
  }

  // ---- The dressing room ------------------------------------------------------------------

  // ---- The squad planner and the staff meeting ------------------------------------------------

  /** The squad by position over this season and the next two, with its gaps and targets. */
  squadPlan(): SquadPlan | null {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? null : squadPlan(world, club);
  }

  /** Players worth marking for a position's gap, the scouts' order. */
  planCandidates(position: Position, season: number): number[] {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? [] : planCandidates(world, club, position, 40, season);
  }

  /** Mark a player as a target for a gap: a position, in a season. */
  addPlanTarget(p: number, position: Position, season: number): void {
    const world = this.world;
    if (world === null) return;
    addPlanTarget(world, p, position, season);
    const y = world.startYear + season;
    this.notice = `${world.players.fullName(p)} is on the squad plan as a target for ${y}/${String((y + 1) % 100).padStart(2, "0")}.`;
    this.emit();
  }

  removePlanTarget(p: number): void {
    const world = this.world;
    if (world === null) return;
    removePlanTarget(world, p);
    this.emit();
  }

  isPlanTarget(p: number): boolean {
    return this.world !== null && isPlanTarget(this.world, p);
  }

  /** A player's shirt number at his club; null for a free agent. */
  shirtNumber(p: number): number | null {
    return this.world === null ? null : shirtNumberOf(this.world, p);
  }

  /** The manager's squad and the number each wears. */
  squadNumbers(): Map<number, number> {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? new Map() : clubNumbers(world, club);
  }

  /** Give one of the squad a number — a team-mate wearing it takes his old one. */
  setShirtNumber(p: number, n: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    this.notice = setShirtNumber(world, club, p, n).text;
    this.emit();
  }

  /** From a player's profile: on the plan for his position's first gap (this season's if there is none), or off it. */
  togglePlanTarget(p: number): void {
    const world = this.world;
    if (world === null) return;
    if (isPlanTarget(world, p)) {
      this.removePlanTarget(p);
      this.notice = `${world.players.fullName(p)} is off the squad plan.`;
      this.emit();
      return;
    }
    const plan = this.squadPlan();
    const position = world.players.position[p] as Position;
    const season = plan !== null ? firstGap(plan, position) ?? world.season : world.season;
    this.addPlanTarget(p, position, season);
  }

  // ---- Recruitment, delegation, the Director of Football, deadline day -----------------------

  shortlist(): number[] {
    return this.world === null ? [] : shortlistOf(this.world);
  }

  isShortlisted(p: number): boolean {
    return this.world !== null && isShortlisted(this.world, p);
  }

  toggleShortlist(p: number): void {
    const world = this.world;
    if (world === null) return;
    const on = toggleShortlist(world, p);
    this.notice = `${world.players.fullName(p)} is ${on ? 'on' : 'off'} your shortlist.`;
    this.emit();
  }

  scoutMissions(): ScoutMission[] {
    return this.world === null ? [] : missionsOf(this.world);
  }

  addScoutMission(spec: MissionSpec): boolean {
    const world = this.world;
    if (world === null) return false;
    const r = addMission(world, spec);
    this.notice = r.text;
    this.emit();
    return r.ok;
  }

  cancelScoutMission(id: number): void {
    if (this.world === null) return;
    cancelMission(this.world, id);
    this.emit();
  }

  /** The scouts' rating of a player, 0-2000. */
  scoutEstimate(p: number): number {
    return this.world === null ? 0 : scoutEstimate(this.world, p);
  }

  delegation(): Delegation | null {
    return this.world === null ? null : delegationOf(this.world);
  }

  canDelegateTo(handler: Handler): boolean {
    return this.world !== null && handlerAvailable(this.world, handler);
  }

  setDelegation(task: DelegableTask, handler: Handler): void {
    const world = this.world;
    if (world === null) return;
    this.notice = setDelegation(world, task, handler);
    // The staff hiring handed over: he looks over the backroom at once.
    if (task === 'staff' && delegationOf(world).staff === handler && handler !== 'manager') {
      const n = planStaffHires(world).length;
      if (n > 0) this.notice += ` ${n === 1 ? 'One hire' : `${n} hires`} lined up, see Staff hires.`;
    }
    this.emit();
  }

  staffHiring(): StaffHiringState | null {
    return this.world === null ? null : staffHiringOf(this.world);
  }

  /** Who the staff hiring is with, or null while it is the manager's. */
  staffHiringDelegate(): Staff | null {
    return this.world === null ? null : staffHiringDelegate(this.world) ?? null;
  }

  setStaffHiringBrief(brief: Partial<StaffHiringBrief>): void {
    if (this.world === null) return;
    setStaffHiringBrief(this.world, brief);
    this.emit();
  }

  cancelStaffHire(id: number): void {
    if (this.world === null) return;
    this.notice = cancelStaffHire(this.world, id);
    this.emit();
  }

  director(): Staff | undefined {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? undefined : directorOf(world, club);
  }

  directorTasks(): DirectorTask[] {
    return this.world === null ? [] : [...directorTasks(this.world)].reverse();
  }

  directorTaskFor(p: number): DirectorTask | undefined {
    return this.world === null ? undefined : directorTaskFor(this.world, p);
  }

  directorBlock(p: number, kind: DirectorTask['kind']): string | null {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? 'No club.' : directorBlock(world, club, p, kind);
  }

  /** Hand a deal to the Director of Football, with the most he may spend. */
  delegateDeal(p: number, kind: DirectorTask['kind'], maxFee: number, maxWage: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    this.notice = delegateDeal(world, club, p, kind, maxFee, maxWage).text;
    this.emit();
  }

  cancelDirectorTask(id: number): void {
    if (this.world === null) return;
    cancelDirectorTask(this.world, id);
    this.emit();
  }

  deadlineToday(): DeadlinePlan | undefined {
    return this.world === null ? undefined : deadlineToday(this.world);
  }

  agentProfile(p: number): AgentProfile | null {
    return this.world === null ? null : agentProfile(this.world, p);
  }

  /** The summer move an agent has lined up for one of ours, if one stands. */
  preContractOf(p: number): PreContract | undefined {
    return this.world === null ? undefined : preContractOf(this.world, p);
  }

  /** The staff meetings, the latest last. */
  staffMeetings(): StaffMeeting[] {
    return this.world === null ? [] : meetingsOf(this.world);
  }

  /** Take a staff suggestion: done on the spot, or — talks, a word with the player — opened for the manager. */
  acceptSuggestion(meetingId: number, itemId: number): void {
    const world = this.world;
    if (world === null) return;
    const item = acceptSuggestion(world, meetingId, itemId);
    if (item === undefined) return;
    if (item.kind === 'renew' && item.p !== undefined) {
      this.startRenewal(item.p);
      return;
    }
    if (item.kind === 'morale' && item.p !== undefined) {
      this.openPlayerTalk(item.p);
      return;
    }
    if (item.outcome !== undefined) this.notice = item.outcome;
    this.emit();
  }

  declineSuggestion(meetingId: number, itemId: number): void {
    const world = this.world;
    if (world === null) return;
    declineSuggestion(world, meetingId, itemId);
    this.emit();
  }

  /** The club's room as a social map: circles, loners, rivalries, friendships. */
  socialView(): SocialView | null {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? null : socialView(world, club);
  }

  /** A player's bonds with his team-mates, warmest first. */
  bondsOf(p: number): Bond[] {
    return this.world === null ? [] : bondsOf(this.world, p);
  }

  /** Answer a club-life event in the inbox. */
  answerClubEvent(id: number, choice: string): void {
    if (this.world === null) return;
    this.notice = answerClubEvent(this.world, id, choice);
    this.emit();
  }

  /** The club's dressing room as it stands. */
  dressingRoom(): DressingRoom | null {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? null : dressingRoom(world, club);
  }

  /** A player's career as a timeline: clubs and loans, seasons, titles, awards and the moments noted along the way. */
  playerTimeline(p: number): TimelineItem[] {
    const world = this.world;
    return world === null ? [] : playerTimeline(world, p, (s) => pastSeasonLabel(world, s));
  }

  /** Give one of the squad the armband. */
  makeCaptain(p: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    setCaptain(club, p);
    if (club.captain === p) notePlayerEvent(world, p, { kind: 'captain', clubId: club.id });
    this.notice = `${world.players.fullName(p)} is the new captain.`;
    this.emit();
  }

  /** How one of the manager's injured players is being treated, if he was asked. */
  injuryCase(p: number): InjuryCase | null {
    return this.world?.injuryCases?.[p] ?? null;
  }

  /** The manager's call on an injured player's treatment. */
  chooseTreatment(p: number, treatment: Treatment): void {
    if (this.world === null) return;
    this.notice = chooseTreatment(this.world, p, treatment).text;
    this.emit();
  }

  /** Whether a player rushed back from an injury may still break down. */
  atRisk(p: number): boolean {
    return this.world !== null && atRisk(this.world, p);
  }

  /** The open profile's player, side by side with this one. */
  compareWith(p: number | null): void {
    this.compareTo = p;
    this.emit();
  }

  /** A young player's mentor, and who a veteran mentors. */
  mentorOf(p: number): number | null {
    return this.world === null ? null : mentorOf(this.world, p);
  }

  menteesOf(p: number): number[] {
    return this.world === null ? [] : menteesOf(this.world, p);
  }

  /** The veterans who could take a young player under their wing. */
  mentorCandidates(mentee: number): number[] {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return [];
    return club.players.filter((p) => mentorBlock(world, p, mentee) === null);
  }

  setMentor(mentee: number, mentor: number | null): void {
    if (this.world === null) return;
    this.notice = setMentor(this.world, mentee, mentor);
    this.emit();
  }

  makeViceCaptain(p: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    setViceCaptain(club, p);
    this.notice = `${world.players.fullName(p)} is the vice-captain: the armband is his if the captain goes.`;
    this.emit();
  }

  // ---- One-to-one talks -------------------------------------------------------------------

  /** Why the manager can't have this talk with a player now, or null if he can. */
  chatBlock(p: number, topic: ChatTopic): string | null {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? 'No club.' : chatBlock(world, club, p, topic);
  }

  /** Call one of the squad in for a word: the conversation opens with him answering the door. */
  openPlayerTalk(p: number): void {
    const world = this.world;
    if (world === null || this.club === null || !this.club.players.includes(p)) return;
    this.playerTalk = { p, lines: [{ who: 'him', text: chatOpening(world, p) }], asked: [] };
    this.negotiation = null;
    this.staffNegotiation = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.emit();
  }

  /** Say it: he answers there and then, and it shows in his morale. */
  sayToPlayer(topic: ChatTopic): void {
    const world = this.world;
    const club = this.club;
    const t = this.playerTalk;
    if (world === null || club === null || t === null) return;
    const result = talkToPlayer(world, club, t.p, topic);
    if (!result.ok) {
      this.notice = result.text;
      this.emit();
      return;
    }
    t.lines.push({ who: 'you', text: CHAT_LINES[topic] });
    t.lines.push({ who: 'him', text: result.reply });
    // How he took it, as the room would have seen it; his mood needs no telling twice.
    if (topic !== 'mood') t.lines.push({ who: 'note', text: result.text, morale: result.morale });
    t.asked.push(topic);
    this.emit();
  }

  closePlayerTalk(): void {
    this.playerTalk = null;
    this.emit();
  }

  /** A player waiting for a word about a move the club blocked. */
  moveGrievance(p: number): MoveGrievance | undefined {
    return this.world === null ? undefined : grievanceOf(this.world, p);
  }

  /** What the manager told him about the move, to be held to. */
  movePromise(p: number): MovePromise | undefined {
    return this.world === null ? undefined : movePromiseOf(this.world, p);
  }

  /** Answer him about the move he wanted: he says his piece, and it shows in his morale. */
  answerMoveTalk(reply: MoveReply): void {
    const world = this.world;
    const club = this.club;
    const t = this.playerTalk;
    if (world === null || club === null || t === null) return;
    const result = answerGrievance(world, club, t.p, reply);
    if (result === null) return;
    t.lines.push({ who: 'you', text: MOVE_REPLY_LINES[reply] });
    t.lines.push({ who: 'him', text: result.reply });
    t.lines.push({ who: 'note', text: result.text, morale: result.morale });
    this.emit();
  }

  /** Answer a player's request to leave. */
  answerTransferRequest(p: number, answer: 'list' | 'promise' | 'refuse'): void {
    const world = this.world;
    if (world === null) return;
    this.notice = answerTransferRequest(world, p, answer);
    this.emit();
  }

  // ---- Facilities, tickets, sponsors, affiliates ---------------------------------------------

  /** Why the manager can't ask for this upgrade now, or null if he can. */
  upgradeBlock(kind: FacilityKind): string | null {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? 'No club.' : upgradeBlock(world, club, kind);
  }

  /** Ask the board for a better facility. */
  /** The national coach's extras: a friendly, the provisional squad, a club match to watch. */
  arrangeFriendly(opp: number, day: number, home: boolean): boolean {
    if (this.world === null) return false;
    const r = arrangeFriendly(this.world, opp, day, home);
    this.notice = r.text;
    this.emit();
    return r.ok;
  }

  toggleFrame(p: number): void {
    if (this.world === null) return;
    this.notice = toggleFrame(this.world, p);
    this.emit();
  }

  toggleWatch(p: number): void {
    if (this.world === null) return;
    this.notice = toggleWatch(this.world, p);
    this.emit();
  }

  /** As senior national coach: send a young player down to the U21s or U19s, or take back the word. */
  toggleSendDown(p: number, age: YouthAge): void {
    if (this.world === null) return;
    this.notice = toggleSendDown(this.world, p, age);
    this.emit();
  }

  /** As senior national coach: bring a youth player up — into the provisional squad, and off the youth side's list. */
  promoteFromYouth(p: number): void {
    const world = this.world;
    if (world === null) return;
    const side = sentDownTo(world, p);
    if (side >= 0) toggleSendDown(world, p, sideAge(side) as YouthAge);
    this.notice = frameOf(world).includes(p) ? `${world.players.fullName(p)} is already in the provisional squad.` : toggleFrame(world, p);
    this.emit();
  }

  /** As the under-21 coach: put one of his players forward to the senior coach, for the first team or a contract. */
  recommendToSeniorCoach(p: number, kind: RecommendKind): void {
    if (this.world === null) return;
    this.notice = recommendToSeniorCoach(this.world, p, kind).text;
    this.emit();
  }

  /** Why a player can't be put forward to the senior coach now, or null. */
  seniorRecommendBlock(p: number, kind: RecommendKind): string | null {
    return this.world === null ? 'No game.' : recommendBlock(this.world, p, kind);
  }

  /** As the senior club's manager: let an under-21 player at the age limit go when his contract ends. */
  letUnder21PlayerGo(p: number): void {
    if (this.world === null) return;
    this.notice = letUnder21PlayerGo(this.world, p).text;
    this.emit();
  }

  /** As the club's manager: put a prospect forward to his youth side's coach. */
  recommendToYouthSide(p: number): void {
    if (this.world === null) return;
    this.notice = recommendToYouthSide(this.world, p).text;
    this.emit();
  }

  /** Enrol on a coaching course. */
  startCourse(id: string): void {
    if (this.world === null) return;
    this.notice = startCourse(this.world, id).text;
    this.emit();
  }

  /** Ask the board for a new stand. */
  requestExpansion(seats: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    this.notice = requestExpansion(world, club, seats);
    this.emit();
  }

  /** Ask the board to renovate the arena. */
  requestRenovation(): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    this.notice = requestRenovation(world, club);
    this.emit();
  }

  /** Go to the owner for money for transfers. */
  /** The world changed by hand in the editor: marked, and shown again. */
  markEdited(): void {
    if (this.world !== null) this.world.edited = true;
    this.emit();
  }

  /** A club's colours changed in the kit designer: shown again — but no advantage gained, so the career still earns achievements. */
  markKitChanged(): void {
    this.emit();
  }

  /** The player the editor should open on, from his page's Edit button; taken by the editor as it opens. */
  editorTarget: number | null = null;

  /** Open the editor on a player, from his page. */
  editPlayer(p: number): void {
    if (this.world === null || this.matchday !== null) return;
    this.editorTarget = p;
    this.go('editor');
  }

  /** The editor moves a player to a club, or out of work with -1. An edit like any other. */
  editorMove(p: number, clubId: number): void {
    const world = this.world;
    if (world === null) return;
    editorMovePlayer(world, p, clubId);
    this.markEdited();
  }

  /** The editor wipes a player's past: clubs, transfers, season numbers, timeline. */
  editorClearHistory(p: number): void {
    const world = this.world;
    if (world === null) return;
    editorClearHistory(world, p);
    this.markEdited();
  }

  openSettings(): void {
    this.settingsOpen = true;
    this.emit();
  }

  closeSettings(): void {
    this.settingsOpen = false;
    this.emit();
  }

  /** Change the player's settings: kept in this browser, and put on the page at once. */
  setPreferences(p: Preferences): void {
    this.prefs = p;
    savePreferences(p);
    applyPreferences(p);
    this.emit();
  }

  /** Book the pre-season training camp. */
  bookCamp(kind: CampKind, start: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    this.notice = bookCamp(world, club, kind, start);
    this.emit();
  }

  /** Put a case to the board: more money for wages, or a target the squad can reach. */
  boardRequest(kind: 'wages' | 'target'): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    this.notice = kind === 'wages' ? requestWages(world, club) : requestLowerTarget(world, club);
    this.emit();
  }

  askOwner(amount: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    this.notice = askOwner(world, club, amount);
    this.emit();
  }

  requestUpgrade(kind: FacilityKind): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    this.notice = requestUpgrade(world, club, kind);
    this.emit();
  }

  setTicketPrice(price: number): void {
    const club = this.club;
    if (club === null) return;
    setTicketPrice(club, price);
    this.emit();
  }

  /** Sign one of this summer's sponsorship offers. */
  chooseSponsor(index: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    this.notice = chooseSponsor(world, club, index);
    this.emit();
  }

  proposeAffiliation(clubId: number): void {
    const world = this.world;
    const club = this.club;
    const target = world?.clubs[clubId];
    if (world === null || club === null || target === undefined) return;
    this.notice = proposeAffiliation(world, club, target);
    this.emit();
  }

  endAffiliation(clubId: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    endAffiliation(club, clubId);
    this.notice = `${world.clubs[clubId]?.name ?? 'They'} are no longer an affiliate.`;
    this.emit();
  }

  /** Send one of the squad to an affiliate on loan. */
  loanToAffiliate(p: number, affiliateId: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    this.notice = loanToAffiliate(world, club, p, affiliateId);
    this.emit();
  }

  // ---- The coach's panels ---------------------------------------------------------

  /** The coach opens a panel — the substitutions, or a player's options: play stops after the rally under way, and stays stopped. */
  openCoachPanel(): void {
    const md = this.matchday;
    if (md === null || md.stage !== 'live') return;
    md.coachPanel = true;
    if (!md.paused && md.timeoutActive === null && md.injury == null) {
      md.paused = true;
      md.pauseUntil = null;
      md.pausedForPanel = true;
    }
    this.emit();
  }

  /**
   * The panel is closed: play starts again if it was the panel that stopped
   * it — once the stoppage for any change made from it is over (the view's
   * loop sees to that).
   */
  closeCoachPanel(): void {
    const md = this.matchday;
    if (md === null) return;
    const restart = md.pausedForPanel === true;
    md.coachPanel = false;
    md.pausedForPanel = false;
    // The video is still running: play restarts once it is over.
    if (restart && md.videoReview != null) md.videoReview.resume = true;
    else if (restart && md.paused && md.pauseUntil === null && md.timeoutActive === null && md.injury == null) {
      md.paused = false;
    }
    this.emit();
  }

  /**
   * Who could come on for one of the user's players on court, those who can
   * first, like for like first — and why any of the rest can't: for a
   * libero, the other liberos named for the match.
   */
  subOptionsFor(out: number): Array<{ p: number; why: string | null }> {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null) return [];
    const team: 0 | 1 = md.userIsHome ? 0 : 1;
    const snap = md.snapshot;
    const onCourt = new Set([...(team === 0 ? snap?.homeCourt : snap?.awayCourt) ?? []]);
    const liberos = sim.liberos(team);
    const named = new Set(sim.registeredLiberosOf(team));
    const isLibero = out === liberos.reception || out === liberos.defence;
    const store = this.world!.players;
    const role = sim.roles[out];
    const options = sim.squadFor(team)
      .filter((p) => p !== out && !onCourt.has(p) && p !== liberos.reception && p !== liberos.defence &&
        this.matchAvailable(p) && !sim.isOutHurt(team, p) && named.has(p) === isLibero)
      .map((p) => ({ p, why: isLibero ? null : sim.substitutionCheck(team, out, p) }));
    return options.sort((a, b) => Number(a.why !== null) - Number(b.why !== null) ||
      Number(sim.roles[b.p] === role) - Number(sim.roles[a.p] === role) ||
      store.currentAbility[b.p] - store.currentAbility[a.p]);
  }

  // ---- Someone hurt ------------------------------------------------------------------

  /** The next stoppage for someone hurt — the rally it came in has been shown — and play halts for it. */
  beginInjuryStoppage(): LiveInjury | null {
    const md = this.matchday;
    if (md === null || (md.injuryQueue?.length ?? 0) === 0) return null;
    const live = md.injuryQueue!.shift()!;
    live.phase = 'down';
    md.injury = live;
    md.paused = true;
    md.pauseUntil = null;
    this.emit();
    return live;
  }

  /** Where the stoppage has got to. */
  setInjuryPhase(phase: InjuryPhase): void {
    const md = this.matchday;
    if (md?.injury == null) return;
    md.injury.phase = phase;
    this.emit();
  }

  /** Whether the call is the user's to make: his own player, not yet off — one who must come off, or a knock not yet answered. */
  injuryNeedsCall(live: LiveInjury): boolean {
    const sim = this.liveSim;
    if (sim === null || !live.ours || live.inj.off === true) return false;
    if (live.inj.severity === 'serious') return sim.injuryWaiting(live.inj.team)?.p === live.inj.p;
    return sim.knocks(live.inj.team).some((k) => k.p === live.inj.p) && !this.knocksAnswered.has(live.inj);
  }

  /** Knocks the user has let a player carry on with. */
  private knocksAnswered = new Set<MatchInjury>();

  /** Who may come on for the user's hurt player, the assistant's choice first, and whether each would be the exceptional substitution. */
  injuryOptions(): Array<{ p: number; exceptional: boolean; pick: boolean }> {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md?.injury == null || sim === null) return [];
    const team = md.injury.inj.team;
    const best = sim.injuryReplacement(team, md.injury.inj.p);
    return sim.injuryOptions(team, md.injury.inj.p)
      .map((o) => ({ ...o, pick: o.p === best }))
      .sort((a, b) => Number(b.pick) - Number(a.pick));
  }

  /** Take the user's hurt player off for `inc` — -1 for a libero the side goes on without. */
  injuryTakeOff(inc: number): void {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md?.injury == null || sim === null) return;
    const live = md.injury;
    const result = sim.injurySubstitute(live.inj.team, live.inj.p, inc);
    if (!result.ok) {
      this.notice = result.reason ?? 'That change is not allowed.';
      this.emit();
      return;
    }
    md.snapshot = sim.snapshot();
    live.phase = 'off';
    this.emit();
  }

  /** The user lets his player carry on with a knock — below himself, and at a risk. */
  injuryPlayOn(): void {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md?.injury == null || sim === null || md.injury.inj.severity !== 'knock') return;
    sim.playOnWithKnock(md.injury.inj.team, md.injury.inj.p);
    this.knocksAnswered.add(md.injury.inj);
    md.injury.phase = 'up';
    this.emit();
  }

  /** Nobody left to bring on for a man who should come off: he carries on as best he can. */
  injuryCarryOn(): void {
    const md = this.matchday;
    if (md?.injury == null) return;
    md.injury.phase = 'up';
    this.emit();
  }

  /** The stoppage is over: play on. */
  endInjuryStoppage(): void {
    const md = this.matchday;
    if (md === null) return;
    md.injury = null;
    md.paused = false;
    md.pauseUntil = null;
    if (this.liveSim !== null) md.snapshot = this.liveSim.snapshot();
    this.grantTimeoutRequest();
    this.emit();
  }

  /** The user's players carrying on with a knock in the live match. */
  liveKnocks(): Set<number> {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null) return new Set();
    return new Set([...sim.knocks(0), ...sim.knocks(1)].map((k) => k.p));
  }

  /**
   * Open the break between sets, once the set's last point has been shown:
   * the team sheet comes back, filled in with the six who started the set
   * just finished and the liberos playing now, for the user to keep or change.
   */
  openSetBreak(): void {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null || !md.setBreakPending) return;
    this.resetSetBreakSheet();
    matchEvent('match:set-break');
    md.stage = 'setBreak';
    md.setBreakPending = false;
    md.timeoutActive = null;
    md.paused = false;
    md.pauseUntil = null;
    // So the live view, when it comes back, doesn't re-announce an old change.
    md.lastSubstitution = null;
    this.emit();
  }

  /**
   * The AI side hands in its line-up sheet for the coming set: the same six
   * again, unless a starter is tiring or having a bad night and a reserve in
   * the same position would do better. What it changed is kept for the set
   * break to show.
   */
  private aiPicksNextSet(): void {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null) return;
    const aiTeam: 0 | 1 = md.userIsHome ? 1 : 0;
    md.opponentChanges = [];
    const plan = sim.suggestStartingLineup(aiTeam);
    if (plan === null) return;
    const liberos = sim.liberos(aiTeam);
    if (sim.setStartingLineup(aiTeam, plan.lineup, liberos.reception, liberos.defence).ok) {
      md.opponentChanges = plan.changes;
      md.snapshot = sim.snapshot();
    }
  }

  /** The user's line-up sheet as the last set started it: its six and the liberos playing now. */
  lastSetSheet(): { lineup: number[]; libero: number; defensiveLibero: number } | null {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null) return null;
    const team: 0 | 1 = md.userIsHome ? 0 : 1;
    const liberos = sim.liberos(team);
    return { lineup: sim.startingLineup(team), libero: liberos.reception, defensiveLibero: liberos.defence };
  }

  /** Put the set-break team sheet back to the last set's — "the same team again". */
  resetSetBreakSheet(): void {
    const md = this.matchday;
    const sheet = this.lastSetSheet();
    if (md === null || sheet === null) return;
    md.homeLineup = sheet.lineup;
    md.homeLibero = sheet.libero;
    md.homeDefensiveLibero = sheet.defensiveLibero;
    this.emit();
  }

  /** The rotation the user's side starts each set in, from the next to be played (0 for P1). */
  setStartRotation(r: number): void {
    const md = this.matchday;
    if (md === null || md.stage === 'live') return;
    md.startRotation = ((r % 6) + 6) % 6;
    this.emit();
  }

  /** Hand in the team sheet from the set break and play on. */
  startNextSet(): void {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null || md.stage !== 'setBreak') return;
    const team: 0 | 1 = md.userIsHome ? 0 : 1;
    const result = sim.setStartingLineup(team, md.homeLineup, md.homeLibero, md.homeDefensiveLibero, rotationSteps(md.startRotation ?? 0));
    if (!result.ok) {
      this.notice = result.reason ?? 'That line-up is not allowed.';
      this.emit();
      return;
    }
    md.snapshot = sim.snapshot();
    md.stage = 'live';
    this.emit();
  }

  /** Close a match whose last point has been played and shown — commits the
   *  result and moves on to the report. A no-op until the match is over. */
  completeMatchday(): void {
    const md = this.matchday;
    if (md === null || this.liveSim === null || md.snapshot?.matchOver !== true) return;
    this.finalizeMatchday();
  }

  /** A final's last point played: the winners lift the trophy on the court, and the report waits for it. */
  liftTrophy(): void {
    const md = this.matchday;
    const snap = md?.snapshot;
    if (md == null || snap == null || !snap.matchOver || md.final == null || md.trophy != null) return;
    const team: 0 | 1 = snap.homeSets > snap.awaySets ? 0 : 1;
    md.trophy = { team, captain: this.trophyCaptain(md, team) };
    this.emit();
  }

  /** Who lifts it: the club's captain. A nation's, or a captain not in the squad: the court picks one of the six. */
  private trophyCaptain(md: MatchdayState, team: 0 | 1): number | null {
    const world = this.world;
    const side = md.sides[team];
    const club = world !== null && side.clubId >= 0 ? world.clubs[side.clubId] : undefined;
    if (world === null || club === undefined) return null;
    const captain = dressingRoom(world, club).captain;
    return captain >= 0 ? captain : null;
  }

  /**
   * Skip straight to the result without watching the rest of the match. The
   * engine takes both benches from here — the user's changes as the
   * assistant would make them, the opponent's as its coach would.
   */
  finishMatchdayNow(): void {
    const md = this.matchday;
    if (md === null || this.liveSim === null) return;
    // The trophy already up: on to the report.
    if (md.trophy != null) {
      this.finalizeMatchday();
      return;
    }
    this.liveSim.setAutoCoach(0, true);
    this.liveSim.setAutoCoach(1, true);
    this.liveSim.finish();
    // A final skipped to its end still has its trophy lifted.
    if (md.final != null) {
      md.snapshot = this.liveSim.snapshot();
      this.liftTrophy();
      return;
    }
    this.finalizeMatchday();
  }

  /**
   * Play out the rest of this set without watching it, the engine on both
   * benches, and stop at the set break with the match his again. The set
   * that ends the match goes on to its report, or its trophy.
   */
  finishSetNow(): void {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null || md.stage !== 'live' || md.setBreakPending || md.trophy != null || md.videoReview != null) return;
    if (sim.snapshot().matchOver) return;
    this.closeCoachPanel();
    const watching = md.spectator !== undefined;
    const userTeam: 0 | 1 = md.userIsHome ? 0 : 1;
    // Whoever is down hurt is the assistant's to answer for, as for the rest of the set.
    md.injury = null;
    md.injuryQueue = [];
    md.timeoutActive = null;
    md.timeoutRequest = null;
    md.assistantPrompt = null;
    md.intro = undefined;
    md.ballInPlay = false;
    md.paused = false;
    md.pauseUntil = null;
    if (!watching) sim.answerInjuriesFor(userTeam, false);
    const setNow = sim.snapshot().set;
    const over = (): boolean => sim.setDecided() || sim.snapshot().set !== setNow || sim.snapshot().matchOver;
    for (let first = true; !over(); first = false) {
      const pre = sim.snapshot();
      const entry = sim.step();
      if (entry === null) break;
      sim.takeInjuries();
      md.log.push({
        entry, homeCourt: pre.homeCourt, awayCourt: pre.awayCourt, homeLibero: pre.homeLibero, awayLibero: pre.awayLibero,
        setsBefore: [pre.homeSets, pre.awaySets],
      });
      if (watching) continue;
      this.warmUpBench();
      // The benches handed over only once the set is under way: at 0-0 the engine would pick the six again.
      if (first) for (const t of [0, 1] as const) sim.setAutoCoach(t, true);
    }
    if (!watching) {
      for (const t of [0, 1] as const) sim.setAutoCoach(t, false);
      sim.answerInjuriesFor(userTeam, true);
    }
    md.snapshot = sim.snapshot();
    md.setEnding = true;
    const closed = this.closeDecidedSet();
    if (closed === 'match') {
      if (md.final != null) this.liftTrophy();
      else this.completeMatchday();
    } else if (closed === 'set') this.openSetBreak();
  }

  /**
   * The shared core of every substitution, either side: applies it to the
   * live sim, then triggers the ~3-second real-stoppage pause and the "X off,
   * Y on" banner. Both the user's own substitute() and the AI's use this.
   */
  private performSubstitution(
    team: 0 | 1,
    outPlayerIdx: number,
    inPlayerIdx: number,
    why?: SubstitutionReason,
    /** The position he comes on to play, when it isn't the replaced player's — a change of system. */
    role?: Position,
  ): { ok: boolean; reason?: string } {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null) return { ok: false };
    // Playing on with a knock: off now, he is off hurt — out of the match.
    const knocked = sim.knocks(team).some((k) => k.p === outPlayerIdx);
    const result = knocked ? sim.injurySubstitute(team, outPlayerIdx, inPlayerIdx) : sim.substitute(team, outPlayerIdx, inPlayerIdx, role);
    if (result.ok) {
      md.snapshot = sim.snapshot();
      md.paused = true;
      md.pauseUntil = Date.now() + 3000;
      md.lastSubstitution = { team, outPlayerIdx, inPlayerIdx, seq: ++this.subSeq, reason: why };
    }
    return result;
  }

  // ---- Planned substitutions ---------------------------------------------------------

  /** Plan a double switch — the bench setter and opposite to bring on — or, with null, call it off. */
  planDoubleSwitch(setter: number | null, opposite: number | null): void {
    const md = this.matchday;
    if (md === null) return;
    md.subPlans ??= { doubleSwitch: null, serveSub: null, receiveSub: null };
    // Plans are for the set under way: any left from an earlier one go.
    const setNow = md.snapshot?.set ?? 0;
    if ((md.subPlans.set ?? setNow) !== setNow) md.subPlans = { doubleSwitch: null, serveSub: null, receiveSub: null };
    md.subPlans.set = setNow;
    const was = md.subPlans.doubleSwitch;
    if (setter === null || opposite === null) {
      // Called off: anything still on comes back as planned, nothing new is made.
      md.subPlans.doubleSwitch = was?.on != null ? { ...was, armed: false } : null;
    } else {
      md.subPlans.doubleSwitch = was?.on != null ? { ...was, armed: true } : { setter, opposite, armed: true, on: null };
      this.warmUpForPlan([setter, opposite]);
    }
    this.emit();
  }

  /** Plan a serving sub for the middles — the server to bring on — or, with null, call it off. */
  planServeSub(server: number | null): void {
    const md = this.matchday;
    if (md === null) return;
    md.subPlans ??= { doubleSwitch: null, serveSub: null, receiveSub: null };
    // Plans are for the set under way: any left from an earlier one go.
    const setNow = md.snapshot?.set ?? 0;
    if ((md.subPlans.set ?? setNow) !== setNow) md.subPlans = { doubleSwitch: null, serveSub: null, receiveSub: null };
    md.subPlans.set = setNow;
    const was = md.subPlans.serveSub;
    if (server === null) {
      md.subPlans.serveSub = was?.on != null ? { ...was, armed: false } : null;
    } else {
      md.subPlans.serveSub = was?.on != null ? { ...was, armed: true } : { server, armed: true, on: null };
      this.warmUpForPlan([server]);
    }
    this.emit();
  }

  /** Plan a reception specialist for an outside — the outside and the passer to bring on for him — or, with null, call it off. */
  planReceiveSub(hitter: number | null, receiver: number | null): void {
    const md = this.matchday;
    if (md === null) return;
    md.subPlans ??= { doubleSwitch: null, serveSub: null, receiveSub: null };
    // Plans are for the set under way: any left from an earlier one go.
    const setNow = md.snapshot?.set ?? 0;
    if ((md.subPlans.set ?? setNow) !== setNow) md.subPlans = { doubleSwitch: null, serveSub: null, receiveSub: null };
    md.subPlans.set = setNow;
    const was = md.subPlans.receiveSub ?? null;
    if (hitter === null || receiver === null) {
      md.subPlans.receiveSub = was?.on != null ? { ...was, armed: false } : null;
    } else {
      md.subPlans.receiveSub = was?.on != null ? { ...was, armed: true } : { hitter, receiver, armed: true, on: null };
      this.warmUpForPlan([receiver]);
    }
    this.emit();
  }

  /** Those a plan will bring on are sent to warm up, as far as there is room. */
  private warmUpForPlan(players: number[]): void {
    const md = this.matchday;
    if (md === null) return;
    md.warming ??= new Set();
    for (const p of players) {
      if (this.warmthOf(p) >= 1 || md.warming.has(p) || md.warming.size >= MAX_WARMING) continue;
      md.warming.add(p);
    }
  }

  /** Where a planned substitution stands, in a few words, for the panel. */
  subPlanStatus(kind: keyof SubPlans): string {
    const md = this.matchday;
    const sim = this.liveSim;
    const plan = md?.subPlans?.[kind] ?? null;
    if (md === null || sim === null || plan === null) return 'Not planned';
    const team: 0 | 1 = md.userIsHome ? 0 : 1;
    const store = this.world!.players;
    if (kind === 'doubleSwitch') {
      const ds = plan as DoubleSwitchPlan;
      if (ds.on !== null) return `On, ${store.shortName(ds.on.setter)} and ${store.shortName(ds.on.opposite)} come back as ${store.shortName(ds.setter)} reaches zone 4`;
      if (sim.subsRemaining(team) < 4) return 'Waiting, it needs 4 substitutions left this set, to switch back';
      return 'Armed, made as your setter reaches zone 4 with the opposite in zone 1';
    }
    if (kind === 'receiveSub') {
      const rs = plan as ReceiveSubPlan;
      if (rs.on !== null) return `On, ${store.shortName(rs.hitter)} comes back as ${store.shortName(rs.receiver)} reaches the net`;
      if (sim.subsRemaining(team) < 2) return 'Waiting, it needs 2 substitutions left this set';
      // One of the two already swapped with someone else this set: it can't be made until the next.
      const tied = [rs.hitter, rs.receiver].find((p) => { const q = sim.subPartnerOf(team, p); return q !== undefined && q !== rs.hitter && q !== rs.receiver; });
      if (tied !== undefined) return `Waiting, ${store.shortName(tied)} swapped with someone else this set; made from the next`;
      return `Armed, made once ${store.shortName(rs.hitter)} is in the back row and you are to receive`;
    }
    const ss = plan as ServeSubPlan;
    if (ss.on !== null) return `On, ${store.shortName(ss.on.middle)} comes back once you lose the serve`;
    if (sim.subsRemaining(team) < 2) return 'Waiting, it needs 2 substitutions left this set';
    return 'Armed, made as a middle blocker goes back to serve';
  }

  /** The planned substitutions whose moment has come, made at the dead ball before the serve. */
  private runSubPlans(): void {
    const md = this.matchday;
    const sim = this.liveSim;
    const plans = md?.subPlans;
    const snap = md?.snapshot;
    if (md == null || sim === null || plans == null || snap == null || snap.matchOver || md.stage !== 'live' || md.setBreakPending) return;
    const team: 0 | 1 = md.userIsHome ? 0 : 1;
    const court = team === 0 ? snap.homeCourt : snap.awayCourt;
    // A new set starts from its team sheet: nothing planned is on any more.
    const ds = plans.doubleSwitch;
    const ss = plans.serveSub;
    // Set up for one set only: the next starts with nothing planned.
    plans.set ??= snap.set;
    if (plans.set !== snap.set) {
      md.subPlans = { doubleSwitch: null, serveSub: null, receiveSub: null, set: snap.set };
      return;
    }
    const rs = plans.receiveSub ?? null;
    if (ds?.on != null && ds.on.set !== snap.set) ds.on = null;
    if (ss?.on != null && ss.on.set !== snap.set) ss.on = null;
    if (rs?.on != null && rs.on.set !== snap.set) rs.on = null;

    if (ds != null) {
      if (ds.on !== null) {
        // Three rotations on, the setter who came on is in zone 4 and the opposite who came on in 1: the two who went off come back.
        if (court[3] === ds.setter && court[0] === ds.opposite &&
          this.planSwaps(team, [[ds.opposite, ds.on.setter, Position.Setter], [ds.setter, ds.on.opposite, Position.Opposite]], 'Double switch back')) {
          ds.on = null;
          if (!ds.armed) plans.doubleSwitch = null;
        }
      } else if (ds.armed) {
        const setter = court[3];
        const opposite = court[0];
        // Four to make it and switch back — and one kept for a serving sub to come off, if one is on.
        if (sim.roles[setter] === Position.Setter && sim.roles[opposite] === Position.Opposite &&
          sim.subsRemaining(team) >= 4 + (ss?.on != null ? 1 : 0) &&
          this.planSwaps(team, [[opposite, ds.setter, Position.Setter], [setter, ds.opposite, Position.Opposite]], 'Double switch')) {
          ds.on = { setter, opposite, set: snap.set };
        }
      }
    }

    if (ss != null) {
      const now = md.snapshot!;
      const courtNow = team === 0 ? now.homeCourt : now.awayCourt;
      if (ss.on !== null) {
        // The serve lost: the middle back on for him.
        if (now.serving !== team && courtNow.includes(ss.server) &&
          this.planSwaps(team, [[ss.server, ss.on.middle, Position.MiddleBlocker]], 'Serving sub, back on')) {
          ss.on = null;
          if (!ss.armed) plans.serveSub = null;
        }
      } else if (ss.armed) {
        const middle = courtNow[0];
        // Two to bring him on and off — and two kept for a double switch on court to switch back.
        if (now.serving === team && sim.roles[middle] === Position.MiddleBlocker &&
          sim.subsRemaining(team) >= 2 + (plans.doubleSwitch?.on != null ? 2 : 0) &&
          this.planSwaps(team, [[middle, ss.server, Position.MiddleBlocker]], 'Serving sub')) {
          ss.on = { middle, set: now.set };
        }
      }
    }

    if (rs != null) {
      const now = md.snapshot!;
      const courtNow = team === 0 ? now.homeCourt : now.awayCourt;
      if (rs.on !== null) {
        // Round to the net: the outside back on for him.
        const z = courtNow.indexOf(rs.receiver);
        if (z >= 1 && z <= 3 &&
          this.planSwaps(team, [[rs.receiver, rs.hitter, Position.OutsideHitter]], 'Reception sub, back on')) {
          rs.on = null;
          if (!rs.armed) plans.receiveSub = null;
        }
      } else if (rs.armed) {
        // The outside in the back row, his serve gone, the side to receive: the specialist on to pass. Two to
        // bring him on and off — and those the other plans on court still need to come back.
        const z = courtNow.indexOf(rs.hitter);
        const reserved = (plans.doubleSwitch?.on != null ? 2 : 0) + (plans.serveSub?.on != null ? 1 : 0);
        if ((z === 0 || z >= 4) && now.serving !== team && sim.roles[rs.hitter] === Position.OutsideHitter &&
          sim.subsRemaining(team) >= 2 + reserved &&
          this.planSwaps(team, [[rs.hitter, rs.receiver, Position.OutsideHitter]], 'Reception sub')) {
          rs.on = { set: now.set };
        }
      }
    }
  }

  /**
   * Make one or two changes of a plan together — all of them, or, should any not be allowed (a player
   * not fit, a pairing broken), none — each played in the position given, the banner naming the plan.
   * One who hasn't warmed up risks a strain, as on any change.
   */
  private planSwaps(team: 0 | 1, swaps: ReadonlyArray<readonly [number, number, Position]>, plan: string): boolean {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null || sim.subsRemaining(team) < swaps.length) return false;
    const snap = md.snapshot;
    const court = new Set((team === 0 ? snap?.homeCourt : snap?.awayCourt) ?? []);
    for (const [out, inc] of swaps) {
      if (!court.has(out) || court.has(inc) || !this.matchAvailable(inc) || sim.isOutHurt(team, inc)) return false;
      if (sim.substitutionCheck(team, out, inc) !== null) return false;
    }
    for (const [out, inc, role] of swaps) {
      const warmth = this.warmthOf(inc);
      if (!this.performSubstitution(team, out, inc, undefined, role).ok) return false;
      if (warmth < WARM_READY && Math.random() < ((WARM_READY - warmth) / WARM_READY) * COLD_STRAIN) this.coldStrain(team, inc);
    }
    const [first, second] = swaps;
    md.lastSubstitution = {
      team, outPlayerIdx: first[0], inPlayerIdx: first[1], seq: ++this.subSeq, plan,
      also: second !== undefined ? { outPlayerIdx: second[0], inPlayerIdx: second[1] } : undefined,
    };
    return true;
  }

  /** Bring on a bench player for the user's own side, mid-match — one who
   *  hasn't warmed up risks a strain. */
  substitute(outPlayerIdx: number, inPlayerIdx: number): void {
    const md = this.matchday;
    // Once a set is won, changes wait for the set break's team sheet.
    if (md === null || md.stage !== 'live' || md.setBreakPending) return;
    // The rally on screen has been played already: on its last point the match (or the set) is over
    // in the engine, and a man brought on now would never play a ball, though the court shows him on.
    const sim = this.liveSim;
    if (sim !== null && (sim.snapshot().matchOver || sim.setDecided())) {
      this.notice = sim.snapshot().matchOver
        ? 'The last point has been played: no more changes in this match.'
        : 'This point ends the set: make the change on the team sheet at the set break.';
      this.emit();
      return;
    }
    const teamIdx = md.userIsHome ? 0 : 1;
    const warmth = this.warmthOf(inPlayerIdx);
    if (this.matchday !== null) this.matchday.videoCheck = false;
    const result = this.performSubstitution(teamIdx, outPlayerIdx, inPlayerIdx);
    if (!result.ok) this.notice = result.reason ?? 'That substitution is not allowed.';
    else if (warmth < WARM_READY && Math.random() < ((WARM_READY - warmth) / WARM_READY) * COLD_STRAIN) {
      this.coldStrain(teamIdx, inPlayerIdx);
    }
    this.emit();
  }

  /** On cold, and it went: a strain — he plays on hampered, and misses the days after. */
  private coldStrain(team: 0 | 1, p: number): void {
    const world = this.world;
    const sim = this.liveSim;
    if (world === null || sim === null) return;
    const store = world.players;
    const days = 5 + Math.floor(Math.random() * 12);
    store.injuryDaysLeft[p] = Math.max(store.injuryDaysLeft[p], days);
    store.injuryType[p] = InjuryType.MuscleStrain;
    sim.strain(team, p);
    injuryNotice(world, p, InjuryType.MuscleStrain, days);
    this.notice = `${store.shortName(p)} came on without warming up and has felt a muscle, he is struggling, ` +
      `and will be out for about ${Math.max(1, Math.round(days / 7))} week${days >= 11 ? 's' : ''} after the match.`;
  }

  /** How warm one of the user's players is, 0-1. */
  warmthOf(p: number): number {
    return this.matchday?.warmth?.get(p) ?? 1;
  }

  /** Whether one of the user's substitutes is warming up. */
  isWarming(p: number): boolean {
    return this.matchday?.warming?.has(p) ?? false;
  }

  /** Send a substitute to warm up — or bring him back to stand. */
  toggleWarmup(p: number): void {
    const md = this.matchday;
    if (md === null || md.stage !== 'live') return;
    md.warming ??= new Set();
    if (md.warming.has(p)) md.warming.delete(p);
    else if (md.warming.size >= MAX_WARMING) this.notice = `Only ${MAX_WARMING} players can warm up at once.`;
    else md.warming.add(p);
    this.emit();
  }

  /** After every rally: those on court stay warm, those warming up get warmer, the rest of the bench cools. */
  private warmUpBench(): void {
    const md = this.matchday;
    const snap = md?.snapshot;
    if (md === null || snap === null || snap === undefined) return;
    md.warmth ??= new Map();
    md.warming ??= new Set();
    const team: 0 | 1 = md.userIsHome ? 0 : 1;
    const court = new Set([...(team === 0 ? snap.homeCourt : snap.awayCourt), team === 0 ? snap.homeLibero : snap.awayLibero]);
    for (const p of md.sides[team].players) {
      if (court.has(p)) {
        md.warmth.set(p, 1);
        md.warming.delete(p);
        continue;
      }
      const w = md.warmth.get(p) ?? 1;
      md.warmth.set(p, md.warming.has(p) ? Math.min(1, w + WARM_PER_RALLY) : Math.max(0, w - COOL_PER_RALLY));
    }
  }

  /**
   * Who is off the court for each side, for the bench side of the live
   * court: the substitutes, in the warm-up area; a libero, or the middle he
   * has replaced, waiting by the bench; and who is warming up — the user's
   * as he sent them, the other side's best two.
   */
  liveSideline(): CourtSideline | null {
    const md = this.matchday;
    const sim = this.liveSim;
    const snap = md?.snapshot;
    if (md === null || sim === null || snap === null || snap === undefined) return null;
    const out: CourtSideline = { bench: [[], []], waiting: [[], []], warming: new Set(md.warming ?? []), hurt: [[], []] };
    const store = this.world!.players;
    for (const team of [0, 1] as const) {
      const court = team === 0 ? snap.homeCourt : snap.awayCourt;
      const libero = team === 0 ? snap.homeLibero : snap.awayLibero;
      const floor = new Set(court.map((_, z) => effectivePlayerAt(court, z, sim.roles, libero, snap.serving === team)));
      const liberos = sim.liberos(team);
      // Off hurt: by the bench, out of it.
      out.hurt![team] = sim.squadFor(team).filter((p) => sim.isOutHurt(team, p));
      const hurt = new Set(out.hurt![team]);
      for (const p of [...court, liberos.reception, liberos.defence]) {
        if (p >= 0 && !floor.has(p) && !hurt.has(p) && !out.waiting[team].includes(p)) out.waiting[team].push(p);
      }
      out.bench[team] = sim.benchFor(team).filter((p) => !floor.has(p) && !hurt.has(p) && !out.waiting[team].includes(p));
    }
    const other: 0 | 1 = md.userIsHome ? 1 : 0;
    const warmers = [...out.bench[other]].sort((a, b) => store.currentAbility[b] - store.currentAbility[a]).slice(0, 2);
    for (const p of warmers) (out.warming as Set<number>).add(p);
    return out;
  }

  /**
   * Change one of the user's liberos mid-match. Libero changes are unlimited
   * and never use up a substitution, so play carries straight on — only the
   * announcement banner marks it.
   */
  changeLibero(role: 'reception' | 'defence', playerIdx: number): void {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null || md.stage !== 'live') return;
    const team: 0 | 1 = md.userIsHome ? 0 : 1;
    const before = sim.liberos(team);
    const result = sim.setLibero(team, role, playerIdx);
    if (!result.ok) {
      this.notice = result.reason ?? 'That libero change is not allowed.';
      this.emit();
      return;
    }
    md.snapshot = sim.snapshot();
    if (playerIdx >= 0) {
      md.lastSubstitution = {
        team,
        outPlayerIdx: role === 'reception' ? before.reception : before.defence,
        inPlayerIdx: playerIdx,
        seq: ++this.subSeq,
        libero: role,
      };
    }
    this.emit();
  }

  /** The position one of the user's players is learning in training, if any. */
  positionTraining(p: number): Position | null {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? null : positionTarget(world, club, p);
  }

  /** Have a player learn another position in training — null to stop. */
  setPositionTraining(p: number, pos: Position | null): void {
    const club = this.club;
    if (club === null) return;
    setPositionTarget(club, p, pos);
    this.emit();
  }

  /** The positions one of the user's players has learnt in full, that could become his main one. */
  learntPositions(p: number): Position[] {
    const world = this.world;
    if (world === null || world.players.clubId[p] !== world.userClubId) return [];
    return learntPositions(world, p);
  }

  /** The position one of the user's players has just finished learning in training, if it could become his main one. */
  justLearnt(p: number): Position | null {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? null : justLearnt(world, club, p);
  }

  /** Make a learnt position one of the user's players' main one; the old one stays his secondary. */
  makeMainPosition(p: number, pos: Position): void {
    const world = this.world;
    if (world === null || world.players.clubId[p] !== world.userClubId || !canMakeMain(world, p, pos)) return;
    makeMainPosition(world, p, pos);
    this.notice = `${world.players.fullName(p)} is now a ${POSITION_NAMES[pos].toLowerCase()}.`;
    this.emit();
  }

  /** The position each player is playing in the live match — his own, if there is no match on. */
  liveRoles(): Uint8Array {
    return this.liveSim?.roles ?? this.world?.players.position ?? new Uint8Array();
  }

  /** The user's two libero roles in the live match; `defence` is -1 with one libero. */
  liveLiberos(): { reception: number; defence: number } {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null) return { reception: -1, defence: -1 };
    return sim.liberos(md.userIsHome ? 0 : 1);
  }

  /** Every player's match rating so far, both sides — recomputed after each rally. */
  liveRatings(): Map<number, number> {
    const out = new Map<number, number>();
    const sim = this.liveSim;
    const world = this.world;
    if (sim === null || world === null) return out;
    const live = sim.liveStats();
    const sides = [
      [live.home, live.homeSets, live.awaySets],
      [live.away, live.awaySets, live.homeSets],
    ] as const;
    for (const [team, setsFor, setsAgainst] of sides) {
      for (const [p, st] of team.players) {
        if (!playedInMatch(st)) continue;
        out.set(p, matchRating(st, world.players.position[p] as Position, setsFor, setsAgainst));
      }
    }
    return out;
  }

  /** One side's players in the match so far, as the box score will list them — those who have been on court. */
  livePlayerStats(team: 0 | 1): PlayerMatchStats[] {
    const sim = this.liveSim;
    if (sim === null) return [];
    const live = sim.liveStats();
    return [...(team === 0 ? live.home : live.away).players.values()].filter((st) => playedInMatch(st));
  }

  /**
   * Whoever this player of the user's side has swapped with this set — the one man he may still come on
   * for — or undefined if he has been part of no substitution this set.
   */
  subPartner(p: number): number | undefined {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null) return undefined;
    return sim.subPartnerOf(md.userIsHome ? 0 : 1, p);
  }

  /** Substitutions left this set for the user's own side — the engine resets this every set. */
  subsRemaining(): number {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null) return SUBS_PER_SET;
    return sim.subsRemaining(md.userIsHome ? 0 : 1);
  }

  /** The shared core of calling a timeout, either side. */
  private startTimeout(team: 0 | 1): void {
    const md = this.matchday;
    if (md === null) return;
    md.timeoutsUsed[team]++;
    md.timeoutActive = team;
    md.paused = true;
    md.pauseUntil = null;
    this.lastTimeoutAtRally = md.log.length;
    this.emit();
  }

  /**
   * Call one of the user's two 30-second timeouts this set. Pauses play and
   * opens the timeout window — resumeFromTimeout() ends it.
   */
  callTimeout(): void {
    const md = this.matchday;
    if (md === null || md.stage !== 'live' || md.setBreakPending || md.setEnding === true || md.timeoutActive !== null) return;
    const teamIdx = md.userIsHome ? 0 : 1;
    if (md.timeoutsUsed[teamIdx] >= 2) return;
    // Asked again before it was given: withdrawn.
    if (md.timeoutRequest === teamIdx) {
      md.timeoutRequest = null;
      this.emit();
      return;
    }
    // The ball in play — or the referee busy with the video or someone hurt: given at the next dead ball.
    if (md.ballInPlay === true || md.videoReview != null || md.injury != null) {
      md.timeoutRequest = teamIdx;
      this.emit();
      return;
    }
    this.startTimeout(teamIdx);
  }

  resumeFromTimeout(): void {
    const md = this.matchday;
    if (md === null) return;
    md.timeoutActive = null;
    // With a coach's panel still open, play waits for it to be closed.
    if (md.coachPanel === true) md.pausedForPanel = true;
    else md.paused = false;
    this.emit();
  }

  /**
   * The AI side's bench decisions: call a timeout after conceding an
   * unanswered run, and make a substitution whenever the engine's coaching
   * judgement says one is needed — a starter running on empty or having a
   * bad night, with a same-position reserve who would do better right now.
   * A new change waits a few rallies for the last to settle, and a warranted
   * one isn't always made on the very next whistle. Deliberately uses
   * Math.random(), not the world's seeded rng — this is real-time UI
   * flavour, not part of the deterministic world simulation.
   */
  private maybeAIAct(): void {
    const md = this.matchday;
    const sim = this.liveSim;
    if (md === null || sim === null || md.timeoutActive !== null) return;

    const aiTeam: 0 | 1 = md.userIsHome ? 1 : 0;

    const recent = md.log.slice(-3);
    const concededRun = recent.length === 3 && recent.every((l) => l.entry.winner !== aiTeam);
    if (
      concededRun && md.timeoutsUsed[aiTeam] < 2 &&
      md.log.length - this.lastTimeoutAtRally >= 6 && Math.random() < 0.4
    ) {
      this.startTimeout(aiTeam);
      // A timeout is also a chance to change something.
      const move = this.opponentReacts();
      if (move !== null) this.notice = move;
      return;
    }

    if (md.log.length - this.lastAISubAtRally < AI_SUB_COOLDOWN_RALLIES) return;
    const plan = sim.suggestSubstitution(aiTeam);
    if (plan === null || Math.random() >= AI_SUB_CHANCE) return;
    const result = this.performSubstitution(aiTeam, plan.outPlayerIdx, plan.inPlayerIdx, plan.reason);
    if (result.ok) this.lastAISubAtRally = md.log.length;
  }

  private finalizeMatchday(): void {
    const world = this.world;
    const md = this.matchday;
    const sim = this.liveSim;
    if (world === null || md === null || sim === null) return;

    const result = sim.buildResult();
    if (md.spectator !== undefined) {
      this.finishWatching(md, result);
      return;
    }
    if (md.national !== null) {
      this.finishNationalMatch(md.national, md.fixture, result);
      return;
    }
    applyMatchResult(world, this.ctx, md.fixture, result);
    this.ctx.detailedResults.set(md.fixture.id, result);
    this.watched = {
      fixture: md.fixture,
      result,
      homeName: world.clubs[md.fixture.home]?.name ?? '?',
      awayName: world.clubs[md.fixture.away]?.name ?? '?',
    };
    this.checkChampionshipWin(world, md.fixture);
    this.showPostMatch(md.fixture);
  }

  /**
   * Fires the trophy celebration the instant the user's club wins a
   * championship playoff final — rather than waiting for the end-of-season
   * rollover, which can be many days later and, for a title decided by a
   * playoff, is really just confirming what already happened here.
   */
  private checkChampionshipWin(world: World, fixture: Fixture): void {
    if (fixture.home !== world.userClubId && fixture.away !== world.userClubId) return;
    const comp = world.competitions[fixture.competitionId];
    // A cup final — national, continental or the world championship.
    if (comp !== undefined && isCupFinal(world, fixture)) {
      const winner = fixture.homeSets > fixture.awaySets ? fixture.home : fixture.away;
      if (winner === world.userClubId) this.trophyCelebration = { clubId: world.userClubId, competitionName: comp.name };
      return;
    }
    const champGroup = comp?.playoffGroups.find((g) => g.id === 'championship');
    if (champGroup === undefined) return;
    const finalRound = champGroup.rounds[champGroup.rounds.length - 1];
    if (finalRound === undefined || finalRound.length !== 1 || finalRound[0].fixtureId !== fixture.id) return;

    const winnerClubId = fixture.homeSets > fixture.awaySets ? fixture.home : fixture.away;
    if (winnerClubId === world.userClubId) {
      this.trophyCelebration = { clubId: world.userClubId, competitionName: comp.name };
    }
  }

  // ---- The national team --------------------------------------------------

  /** The manager's nation's match today and its tournament, if it is still to be played. */
  /**
   * The national team's next dates — the day its squad is due, if it is still to be named, and its
   * next match (the tournament's first day while the draw is still to come) — or null with none ahead.
   */
  nationalDates(): { tournament: string; callUp: number | null; match: number | null; opponent: number } | null {
    const world = this.world;
    if (world === null) return null;
    const nation = userNation(world);
    if (nation < 0) return null;
    const t = nextTournamentFor(world, nation);
    if (t === undefined) return null;
    const next = t.matches
      .filter((m) => !m.played && (m.home === nation || m.away === nation) && m.day >= world.day)
      .sort((a, b) => a.day - b.day)[0];
    const match = next?.day ?? (t.startDay >= world.day ? t.startDay : null);
    const named = world.internationals?.chosen?.tournamentId === t.id;
    return {
      tournament: t.name,
      callUp: t.status === 'planned' && !named && t.callUpDay > world.day ? t.callUpDay : null,
      match,
      opponent: next === undefined ? -1 : next.home === nation ? next.away : next.home,
    };
  }

  nationalMatchToday(): { t: Tournament; m: IntlMatch } | null {
    return this.world === null ? null : userMatchToday(this.world);
  }

  /** Whether a player can play in the match on the matchday screens: fit and
   *  at the club — or, for a national team, fit. */
  matchAvailable(p: number): boolean {
    const world = this.world;
    if (world === null) return false;
    return this.matchday?.national != null ? canPlayForCountry(world, p) : world.players.isAvailable(p);
  }

  /** The tactics the user's side plays in the match on screen — the very
   *  object the live engine reads, so a change at a timeout applies at once. */
  matchTactics(): TeamTactics | null {
    const md = this.matchday;
    if (md?.national != null) return this.nationalTactics();
    // In the stands, the near side is the home club.
    if (md?.spectator?.intl !== undefined) return this.spectatorTactics;
    if (md?.spectator !== undefined) return this.world?.clubs[md.fixture.home]?.tactics ?? null;
    return this.club?.tactics ?? null;
  }

  /** The national team's tactics, made from the defaults the first time. */
  nationalTactics(): TeamTactics | null {
    return this.nationalSheet()?.tactics ?? null;
  }

  /** The national team's tactics and default team sheet, made the first time they are looked at. */
  private nationalSheet(): SheetOwner | null {
    const world = this.world;
    const nation = world === null ? -1 : userNation(world);
    const team = world === null ? undefined : nationalTeamOf(world, nation);
    if (team === undefined) return null;
    team.tactics ??= defaultTactics();
    team.preferredLineup ??= [];
    team.preferredLibero ??= -1;
    team.preferredDefensiveLibero ??= -1;
    return team as SheetOwner;
  }

  /** Whether the team screens are about the national team: chosen, with a club as well — or the only team there is. */
  nationalView(): boolean {
    const world = this.world;
    if (world === null || userNation(world) < 0) return false;
    return this.club === null || this.teamView === 'national';
  }

  /**
   * How well each setter and hitter of the team on screen understand each other: for the
   * country on the national side's sheet or matchday — kept apart from the club's — the
   * club's otherwise. `matchday`: the match being prepared or played, rather than the view.
   */
  pairChemistry(matchday = false): (setter: number, hitter: number) => number {
    const world = this.world;
    if (world === null) return () => 0;
    const nation = matchday ? (this.matchday?.national?.nation ?? -1) : this.nationalView() ? userNation(world) : -1;
    return nation >= 0 ? nationalChemistryFor(world, nation) : chemistryFor(world);
  }

  /** Look at the club, or at the national team. A screen the other has no use for gives way to the squad. */
  setTeamView(view: TeamView): void {
    const world = this.world;
    if (world === null || (view === 'national' && userNation(world) < 0) || (view === 'club' && this.club === null)) return;
    this.teamView = view;
    // The club-only screens (its training ground, academy and the league analysts' tools) give way to the squad.
    if (view === 'national' && ['training', 'youth'].includes(this.screen)) this.screen = 'squad';
    if (view === 'national' && ['diagnosis', 'preplab', 'datahub'].includes(this.screen)) this.screen = 'analysis';
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.emit();
  }

  /** The team sheet the team screens edit: the club's, or the national team's. */
  private sheet(): SheetOwner | null {
    return this.nationalView() ? this.nationalSheet() : this.club;
  }

  /** The instructions of the team being looked at. */
  activeTactics(): TeamTactics | null {
    return this.sheet()?.tactics ?? null;
  }

  /** Whether the team being looked at has a team sheet of the manager's own, rather than the auto-pick. */
  hasPreferredSheet(): boolean {
    const s = this.sheet();
    return s !== null && (s.preferredLineup.some((p) => p >= 0) || s.preferredLibero >= 0 ||
      s.preferredDefensiveLibero >= 0 || s.preferredBench !== undefined);
  }

  /**
   * The national team's players as things stand: the squad at the tournament
   * under way, the fourteen named for the next — or the assistant's, before then.
   */
  nationalPlayers(): number[] {
    const world = this.world;
    const nation = world === null ? -1 : userNation(world);
    if (world === null || nation < 0) return [];
    const t = nextTournamentFor(world, nation);
    if (t !== undefined && t.status !== 'planned') {
      const squad = squadOf(t, nation);
      if (squad.length > 0) return squad;
    }
    const chosen = world.internationals?.chosen;
    if (t !== undefined && chosen?.tournamentId === t.id) return [...chosen.players];
    return suggestSquad(world, nation);
  }

  /** The result screen's match: the national team's, if that was the last one played. */
  resultShown(): WatchedMatch | null {
    if (this.postMatch !== null && this.postMatch < 0) return this.lastNational;
    return this.watched;
  }

  private nationalSide(t: Tournament, nation: number): MatchSide {
    const code = NATIONS[baseNation(nation)]?.code ?? '?';
    return { clubId: -1, nation, name: nationName(nation), shortName: isYouthSide(nation) ? `${code}${sideAge(nation)}` : code, players: squadOf(t, nation) };
  }

  /** The national team's match as a fixture, for the matchday screens. */
  private nationalFixture(t: Tournament, m: IntlMatch): Fixture {
    return {
      id: -1 - m.id, competitionId: t.competitionId, day: m.day, home: m.home, away: m.away, round: m.round,
      format: MatchFormat.BestOf5, importance: matchImportance(m), neutralVenue: m.home !== t.host,
      played: false, homeSets: 0, awaySets: 0, setScores: [], mvp: -1,
    };
  }

  /** Open the team sheet for the national team's match today. */
  openNationalMatchday(): void {
    const world = this.world;
    const found = this.nationalMatchToday();
    if (world === null || found === null || this.processing || this.matchday !== null) return;
    if (this.openPendingDecision()) return;
    const { t, m } = found;
    const nation = userNation(world);
    const squad = squadOf(t, nation);
    // The national team's match: from now its squad, team sheet and instructions are the ones to see.
    this.teamView = 'national';
    this.selectedPlayer = null;
    // Its own team sheet, as the manager left it.
    const sheet = this.nationalSheet();
    const { lineup, libero, defensiveLibero, bench } = pickLineup(
      world.players,
      sheet !== null
        ? { ...sheet, players: squad }
        : { players: squad, preferredLineup: [], preferredLibero: -1, preferredDefensiveLibero: -1 },
      undefined,
      (p) => canPlayForCountry(world, p),
    );
    const fixture = this.nationalFixture(t, m);
    const title = `${t.name} · ${m.stage}`;
    this.matchday = {
      fixture,
      sides: [this.nationalSide(t, m.home), this.nationalSide(t, m.away)],
      title,
      national: { tournamentId: t.id, matchId: m.id, nation, title },
      final: m.stage === 'Final' && t.kind !== 'friendly' ? t.name : null,
      stage: 'lineup',
      setBreakPending: false,
      opponentChanges: [],
      userIsHome: m.home === nation,
      homeLineup: lineup,
      homeLibero: libero,
      homeDefensiveLibero: defensiveLibero,
      homeBench: bench,
      speed: 1,
      paused: false,
      pauseUntil: null,
      log: [],
      snapshot: null,
      timeoutsUsed: [0, 0],
      timeoutActive: null,
      lastSubstitution: null,
      lastShout: null,
    };
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.negotiation = null;
    this.staffNegotiation = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  /** The tournament and match a national matchday refers to. */
  private nationalMatch(ref: NationalMatchRef): { t: Tournament; m: IntlMatch } | null {
    const t = this.world?.internationals?.tournaments.find((x) => x.id === ref.tournamentId);
    const m = t?.matches.find((x) => x.id === ref.matchId);
    return t !== undefined && m !== undefined ? { t, m } : null;
  }

  private kickOffNational(): void {
    const world = this.world;
    const md = this.matchday;
    const found = md?.national != null ? this.nationalMatch(md.national) : null;
    const tactics = this.nationalTactics();
    if (world === null || md === null || md.national === null || found === null || tactics === null) return;
    const { t, m } = found;
    const nation = md.national.nation;
    this.handInSquad(md, (p) => canPlayForCountry(world, p));
    // Changes made during the match are for the match: afterwards the tactic is as it was at kickoff.
    md.tacticsAtKickoff = { tactics: structuredClone(tactics) };
    const userSetup: TeamSetup = {
      clubId: -1,
      name: nationName(nation),
      lineup: md.homeLineup,
      startingRotation: rotationSteps(md.startRotation ?? 0),
      libero: md.homeLibero,
      defensiveLibero: md.homeDefensiveLibero,
      bench: md.homeBench,
      liberos: md.homeLiberos,
      tactics,
      chemistry: nationalChemistryFor(world, nation),
    };
    const opponent = nationSetup(world, t, md.userIsHome ? m.away : m.home);
    // A copy: what the other bench changes against the manager is for the match.
    opponent.tactics = structuredClone(opponent.tactics);
    this.opponentTactics = opponent.tactics;
    md.opponentMoves = [];
    md.assistantApplied = {};
    md.assistantPrompt = null;
    md.assistantStops = [];
    this.liveSim = new MatchSimulator(world.players, {
      home: md.userIsHome ? userSetup : opponent,
      away: md.userIsHome ? opponent : userSetup,
      format: MatchFormat.BestOf5,
      importance: matchImportance(m),
      neutralVenue: m.home !== t.host,
      collectLog: true,
      seed: world.rng.next(),
      firstServe: this.firstServeOf(md),
    });
    this.startLive();
  }

  /** A national team's match is over: into the tournament, and on to the result. */
  private finishNationalMatch(ref: NationalMatchRef, fixture: Fixture, result: MatchResult): void {
    const world = this.world;
    const found = this.nationalMatch(ref);
    if (world === null || found === null) return;
    const { t, m } = found;
    const stats = applyIntlResult(world, t, m, result);
    postMatchReport(world, t, [m], stats);
    // The analyst keeps the national team's matches too: its own screens when the national team is on.
    const home = m.home === ref.nation;
    noteNationalAnalysis(world, ref.nation, home, home ? m.away : m.home, m.day, result);
    fixture.played = true;
    fixture.homeSets = result.homeSets;
    fixture.awaySets = result.awaySets;
    fixture.setScores = result.setScores;
    fixture.mvp = result.mvp;
    this.lastNational = {
      fixture, result, homeName: nationName(m.home), awayName: nationName(m.away), national: ref,
    };
    // The rally log, while it is in memory: the report opened again from the fixtures has it.
    if (result.log !== null) this.ctx.detailedResults.set(fixture.id, result);
    // The press want the manager's reaction, as after a club's match.
    generateNationalPostMatchInterview(world, t, m);
    // A final won: the nation's title, celebrated as a club's is.
    const winner = m.homeSets > m.awaySets ? m.home : m.away;
    if (m.stage === 'Final' && t.kind !== 'friendly' && winner === ref.nation) {
      this.trophyCelebration = { clubId: -1, nation: ref.nation, competitionName: t.name };
    }
    this.showPostMatch(fixture);
  }

  /** The national team's match today, played without watching it. */
  private instantNationalResult(): void {
    const world = this.world;
    const found = this.nationalMatchToday();
    if (world === null || found === null) return;
    if (this.openPendingDecision()) return;
    const { t, m } = found;
    const nation = userNation(world);
    const result = simulateMatch(world.players, {
      home: nationSetup(world, t, m.home),
      away: nationSetup(world, t, m.away),
      format: MatchFormat.BestOf5,
      importance: matchImportance(m),
      neutralVenue: m.home !== t.host,
      collectLog: false,
      seed: world.rng.next(),
      autoCoach: [true, true],
    });
    const title = `${t.name} · ${m.stage}`;
    this.finishNationalMatch({ tournamentId: t.id, matchId: m.id, nation, title }, this.nationalFixture(t, m), result);
  }

  /** Name the national squad for the next tournament. */
  nameNationalSquad(players: readonly number[]): boolean {
    const world = this.world;
    if (world === null) return false;
    const problem = nameSquad(world, players);
    this.notice = problem ?? 'Squad named, the players will be told on call-up day.';
    this.emit();
    return problem === null;
  }

  /** The assistant's fourteen for the manager's nation. */
  suggestedNationalSquad(): number[] {
    const world = this.world;
    return world === null || userNation(world) < 0 ? [] : suggestSquad(world, userNation(world));
  }

  /** Apply for a national team's head coach's job. */
  applyForNationalJob(nation: number): void {
    const world = this.world;
    if (world === null) return;
    const problem = nationalApplicationBlock(world, nation);
    const answerOn = problem === null ? applyForNationalJob(world, nation) : null;
    this.notice = answerOn !== null
      ? `Application sent to the ${nationName(nation)} Volleyball Federation, expect an answer by ${this.dateLabelForDay(answerOn)}.`
      : problem ?? 'You cannot apply for that job.';
    this.emit();
  }

  /** Tell a federation the manager would like its job, open or not. */
  expressNationalInterest(nation: number): void {
    const world = this.world;
    if (world === null) return;
    const problem = nationalInterestBlock(world, nation);
    const answerOn = problem === null ? expressNationalInterest(world, nation) : null;
    this.notice = answerOn !== null
      ? `You have told the ${nationName(nation)} Volleyball Federation you are interested, expect an answer by ${this.dateLabelForDay(answerOn)}.`
      : problem ?? 'You cannot do that now.';
    this.emit();
  }

  /** Put the manager's terms to a federation; its answer is returned for the talks on screen. */
  counterNationalOffer(offerId: number, wage: number, untilSeason: number): NationalCounter {
    const world = this.world;
    if (world === null) return { outcome: 'withdrawn', text: 'That offer has lapsed.' };
    const r = counterNationalOffer(world, offerId, wage, untilSeason);
    if (r.outcome === 'withdrawn') this.notice = r.text;
    this.emit();
    return r;
  }

  /** Open the federation's message where the squad for the next tournament is named. False if there is none yet. */
  openSquadMessage(): boolean {
    const m = this.world === null ? undefined : askForSquad(this.world);
    if (m === undefined) return false;
    this.openMessage(m.id);
    return true;
  }

  /** Take a federation's offer of its national team job. */
  acceptNationalOffer(offerId: number): void {
    const world = this.world;
    if (world === null) return;
    const nation = world.internationals?.offers.find((o) => o.id === offerId)?.nation;
    this.notice = acceptNationalOffer(world, offerId) && nation !== undefined
      ? `You are the new head coach of ${nationName(nation)}.`
      : 'That offer has lapsed.';
    this.emit();
  }

  /** Turn a federation down. */
  declineNationalOffer(offerId: number): void {
    const world = this.world;
    if (world === null) return;
    declineNationalOffer(world, offerId);
    this.notice = 'Offer declined.';
    this.emit();
  }

  /** The system the team being looked at plays; its team sheet follows it (see pickLineup). */
  setFormation(formation: Formation): void {
    const sheet = this.sheet();
    if (sheet === null) return;
    sheet.tactics.formation = formation;
    this.emit();
  }

  /** The system the user's side plays in today's match — a club's or a nation's —
   *  with the six re-picked for it before kickoff, or for the next set at a set break. */
  setMatchdayFormation(formation: Formation): void {
    const tactics = this.matchTactics();
    const stage = this.matchday?.stage;
    if ((stage !== 'lineup' && stage !== 'setBreak') || tactics === null) return;
    tactics.formation = formation;
    this.repickMatchdaySix();
  }

  /**
   * Change the system mid-rally-flow, from the next rally — with the
   * substitution it takes, when it takes one: a second setter on for the
   * opposite to play a 4-2, an opposite on for one of the two setters to go
   * back to a 5-1.
   */
  changeLiveFormation(formation: Formation, change?: { out: number; in: number }): void {
    const md = this.matchday;
    const tactics = this.matchTactics();
    if (md === null || tactics === null || md.stage !== 'live' || md.setBreakPending) return;
    if (change !== undefined) {
      // Each plays his own position: the setter sets, the opposite hits.
      const own = this.world?.players.position[change.in] as Position | undefined;
      const result = this.performSubstitution(md.userIsHome ? 0 : 1, change.out, change.in, undefined, own);
      if (!result.ok) {
        this.notice = result.reason ?? 'That substitution is not allowed.';
        this.emit();
        return;
      }
    }
    tactics.formation = formation;
    this.notice = `Now playing a ${FORMATION_NAMES[formation]}.`;
    this.emit();
  }

  /** Pick the six again — before kickoff, or for the next set — for the system and team sheet now loaded. */
  private repickMatchdaySix(): void {
    const world = this.world;
    const md = this.matchday;
    const tactics = this.matchTactics();
    if (world === null || md === null || (md.stage !== 'lineup' && md.stage !== 'setBreak') || tactics === null) return;
    const mine = md.sides[md.userIsHome ? 0 : 1];
    const club = this.club;
    const pick = md.national !== null || club === null
      ? pickLineup(
        world.players,
        { players: mine.players, preferredLineup: [], preferredLibero: -1, preferredDefensiveLibero: -1, tactics },
        undefined,
        (p) => this.matchAvailable(p),
      )
      : pickLineup(world.players, club);
    md.homeLineup = pick.lineup;
    md.homeLibero = pick.libero;
    md.homeDefensiveLibero = pick.defensiveLibero;
    md.homeBench = pick.bench;
    this.emit();
  }

  // ---- Saved tactics ------------------------------------------------------

  /** The club's saved tactics, and which one is loaded. */
  savedTactics(): { slots: SavedTactic[]; active: number } | null {
    const club = this.club;
    if (club === null) return null;
    return { slots: tacticSlots(club), active: activeTactic(club) };
  }

  /** Load a saved tactic — before kickoff, the six is picked again for it. */
  loadTactic(index: number): void {
    const club = this.club;
    if (club === null || (this.matchday !== null && this.matchday.stage !== 'lineup')) return;
    if (!loadTacticSlot(club, index)) return;
    this.notice = `${tacticSlots(club)[index].name} loaded.`;
    if (this.matchday !== null && this.matchday.national === null) this.repickMatchdaySix();
    this.emit();
  }

  /**
   * Load a saved tactic during the match: its instructions apply from the
   * next rally. The engine holds on to the tactics it kicked off with, so they
   * go into that same object; the system stays as it is, since changing it
   * takes a substitution — the system the loaded tactic plays is returned for
   * the caller to offer it.
   */
  loadTacticInMatch(index: number): Formation | null {
    const club = this.club;
    const md = this.matchday;
    if (club === null || md === null || md.national !== null || (md.stage !== 'live' && md.stage !== 'setBreak')) return null;
    const live = club.tactics;
    const playing = formationOf(live);
    if (!loadTacticSlot(club, index)) return null;
    const loaded = club.tactics;
    Object.assign(live, loaded, { formation: playing });
    club.tactics = live;
    this.notice = `${tacticSlots(club)[index].name} loaded, its instructions apply from the next rally.`;
    this.emit();
    return formationOf(loaded);
  }

  /** A new tactic, from the defaults, and loaded — before kickoff, the six is picked again for it. */
  newTactic(): void {
    const club = this.club;
    if (club === null || (this.matchday !== null && this.matchday.stage !== 'lineup')) return;
    const i = newTacticSlot(club);
    this.notice = i === null
      ? `You can keep ${MAX_TACTICS} tactics, delete one to make room.`
      : `${tacticSlots(club)[i].name} created from the defaults, make it your own.`;
    if (i !== null && this.matchday !== null && this.matchday.national === null) this.repickMatchdaySix();
    this.emit();
  }

  renameTactic(index: number, name: string): void {
    const club = this.club;
    if (club === null) return;
    renameTacticSlot(club, index, name);
    this.emit();
  }

  deleteTactic(index: number): void {
    const club = this.club;
    if (club === null || this.matchday !== null) return;
    const name = tacticSlots(club)[index]?.name;
    if (deleteTacticSlot(club, index)) this.notice = `${name} deleted.`;
    this.emit();
  }

  /** The loaded tactic as a tactic file, named `name` — see tacticFile.ts. */
  loadedTacticFile(name: string): string | null {
    const club = this.club;
    const world = this.world;
    if (club === null || world === null) return null;
    saveLoadedTactic(club);
    const slot = tacticSlots(club)[activeTactic(club)];
    const clean = name.trim().slice(0, 32) || slot.name;
    return serialiseTacticFile(tacticToFile({ ...slot, name: clean }, world.players, club.name));
  }

  /** What became of a tactic file written, in a notice. */
  tacticFileSaved(text: string): void {
    this.notice = text;
    this.emit();
  }

  /** Whether a tactic from a file can be loaded now, and the tactic it would replace, if any. */
  tacticFileTarget(): { allowed: boolean; replaces: string | null } {
    const club = this.club;
    if (club === null) return { allowed: false, replaces: null };
    return { allowed: this.matchday === null || this.matchday.stage === 'lineup', replaces: addTacticTarget(club) };
  }

  /** A tactic from a file, saved and loaded — its players found in the squad, the rest picked as usual. */
  loadTacticFile(file: TacticFile): void {
    const club = this.club;
    const world = this.world;
    if (club === null || world === null || (this.matchday !== null && this.matchday.stage !== 'lineup')) return;
    const { tactic, found, named } = tacticFromFile(file, club.players, world.players);
    const { replaced } = addTactic(club, tactic);
    const players = named === 0 ? '' : found === named ? ', with its team sheet' : `, ${found} of its ${named} players found in your squad`;
    this.notice = `${tactic.name} loaded${replaced !== null ? ` in place of ${replaced}` : ''}${players}.`;
    if (this.matchday !== null && this.matchday.national === null) this.repickMatchdaySix();
    this.emit();
  }

  /** Ask the federation for a new contract — its answer in a notice, and in the inbox. */
  askNationalContract(): void {
    const world = this.world;
    if (world === null || this.processing) return;
    this.notice = askNationalContract(world).text;
    this.emit();
  }

  /** Step down as national team coach. */
  resignNationalJob(): void {
    const world = this.world;
    if (world === null || this.matchday !== null || this.postMatch !== null || this.processing) return;
    const nation = userNation(world);
    if (nation < 0) return;
    leaveNationalJob(world, false);
    this.notice = `You have stepped down as head coach of ${nationName(nation)}.`;
    this.emit();
  }

  // ---- Squad ------------------------------------------------------------

  /** The default team sheet of the team being looked at — the club's, or the national team's. */
  lineup(): { lineup: number[]; libero: number; defensiveLibero: number; bench: number[]; out: number[] } | null {
    const world = this.world;
    if (world === null) return null;
    if (this.nationalView()) {
      const sheet = this.nationalSheet();
      const players = this.nationalPlayers();
      if (sheet === null || players.length === 0) return null;
      return pickLineup(world.players, { ...sheet, players }, undefined, (p) => canPlayForCountry(world, p));
    }
    return this.clubLineup();
  }

  /** The club's default team sheet, whichever team is being looked at. */
  clubLineup(): { lineup: number[]; libero: number; defensiveLibero: number; bench: number[]; out: number[] } | null {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return null;
    // An under-21 side's sheet takes in the senior club's young players, who play on its match days too.
    return pickLineup(world.players, { ...club, players: matchSquadPlayers(world, club) });
  }

  /** Senior squad, sorted by ability. */
  squad(): number[] {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return [];
    return matchSquadPlayers(world, club).sort(
      (a, b) => world.players.currentAbility[b] - world.players.currentAbility[a],
    );
  }

  /** Who would take one of the academy's players, and what they'd pay. */
  academyOffers(p: number): AcademyOffer[] {
    return this.world === null ? [] : academyOffers(this.world, p);
  }

  /** Sell an academy player to a club that offered for him. */
  sellAcademyPlayer(p: number, buyerId: number): void {
    const world = this.world;
    if (world === null) return;
    this.notice = sellAcademyPlayer(world, p, buyerId).text;
    this.emit();
  }

  /** The clubs who would take an academy player on loan for senior games, and the games they promise. */
  academyLoanOffers(p: number): AcademyLoanOffer[] {
    return this.world === null ? [] : academyLoanOffers(this.world, p);
  }

  /** Why an academy player can't go out on loan now, or null. */
  academyLoanBlock(p: number): string | null {
    return this.world === null ? null : academyLoanBlock(this.world, p);
  }

  /** Lend an academy player to a club that offered, to the end of the season. */
  loanAcademyPlayer(p: number, clubId: number): void {
    const world = this.world;
    if (world === null) return;
    this.notice = loanAcademyPlayer(world, p, clubId).text;
    this.emit();
  }

  /** Release an academy player. */
  releaseAcademyPlayer(p: number): void {
    const world = this.world;
    if (world === null) return;
    this.notice = releaseAcademyPlayer(world, p).text;
    this.emit();
  }

  // ---- The academy's programmes, searches and facilities (academy.ts) ----

  /** The academy's programmes, searches and finds as they stand. */
  academyState(): AcademyState | null {
    return this.world === null ? null : academyState(this.world);
  }

  programmeCost(intensity: ProgrammeIntensity): number {
    return this.club === null ? 0 : programmeCost(this.club, intensity);
  }

  programmeBlock(p: number, intensity: ProgrammeIntensity): string | null {
    return this.world === null ? null : programmeBlock(this.world, p, intensity);
  }

  startProgramme(p: number, area: ProgrammeArea, intensity: ProgrammeIntensity, secondary?: ProgrammeArea): void {
    if (this.world === null) return;
    this.notice = startProgramme(this.world, p, area, intensity, secondary).text;
    this.emit();
  }

  searchCost(scope: SearchScope): number {
    return this.club === null ? 0 : searchCost(this.club, scope);
  }

  searchBlock(scope: SearchScope): string | null {
    return this.world === null ? null : searchBlock(this.world, scope);
  }

  startSearch(scope: SearchScope, position: number): void {
    if (this.world === null) return;
    this.notice = startSearch(this.world, scope, position).text;
    this.emit();
  }

  signBlock(c: AcademyCandidate): string | null {
    return this.world === null ? null : signBlock(this.world, c);
  }

  signCandidate(p: number): void {
    if (this.world === null) return;
    this.notice = signCandidate(this.world, p).text;
    this.emit();
  }

  dismissCandidate(p: number): void {
    if (this.world === null) return;
    dismissCandidate(this.world, p);
    this.emit();
  }

  /** A prospect's career plan, and the head of youth's advice for him. */
  careerPlan(p: number): CareerPlan | undefined {
    return this.world === null ? undefined : planOf(this.world, p);
  }

  careerAdvice(p: number): { path: CareerPath; reason: string } | null {
    return this.world === null ? null : planAdvice(this.world, p);
  }

  setCareerPlan(p: number, path: CareerPath | null): void {
    if (this.world === null) return;
    this.notice = setCareerPlan(this.world, p, path);
    this.emit();
  }

  /** The academy's prospects out on loan. */
  academyLoans(): Loan[] {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? [] : loansOutOf(world, club.id).filter((l) => l.academy === true);
  }

  /** The manager's academy side's league this season. */
  youthLeague(): YouthLeague | undefined {
    return this.world === null ? undefined : userYouthLeague(this.world);
  }

  youthSquad(): number[] {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return [];
    return [...club.youthPlayers].sort(
      (a, b) => world.players.potentialAbility[b] - world.players.potentialAbility[a],
    );
  }

  /** Free agents the club could realistically sign. */
  transferTargets(limit = 120): number[] {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return [];
    const store = world.players;
    const out: number[] = [];
    for (let i = 0; i < store.count && out.length < limit * 4; i++) {
      if (!store.isActive(i) || store.clubId[i] >= 0) continue;
      if (store.hasFlag(i, PlayerFlag.Youth)) continue;
      out.push(i);
    }
    return out
      .sort((a, b) => store.currentAbility[b] - store.currentAbility[a])
      .slice(0, limit);
  }

  /**
   * Players worth researching — anyone active outside the club, free agent or
   * not. A text query searches the whole player pool by name; with no query,
   * this is simply the best players in the world you don't already know.
   * `filters` narrows the pool by position, age, height, potential and price
   * so a scout can hunt for a specific profile rather than scrolling names.
   */
  scoutingPool(filters: ScoutFilters, limit = 150): number[] {
    const world = this.world;
    const club = this.club;
    if (world === null) return [];
    const store = world.players;
    const q = filters.query.trim().toLowerCase();
    // Our own players out on loan, looked up once rather than for every player in the world.
    const ours = new Set(club !== null ? world.loans.filter((l) => l.parentClubId === club.id).map((l) => l.playerIdx) : []);
    const out: number[] = [];
    for (let i = 0; i < store.count; i++) {
      if (!store.isActive(i)) continue;
      if (club !== null && store.clubId[i] === club.id) continue;
      if (store.hasFlag(i, PlayerFlag.Youth)) continue;
      if (ours.has(i)) continue;
      if (q !== '' && !store.fullName(i).toLowerCase().includes(q)) continue;
      if (filters.position !== null && store.position[i] !== filters.position) continue;
      if (filters.freeAgentOnly && store.clubId[i] !== NO_CLUB) continue;
      if (filters.expiringOnly === true && (store.clubId[i] === NO_CLUB || contractEndSeason(store.contractUntil[i]) !== world.season)) continue;

      const age = ageToday(world, i);
      if (filters.ageMin !== null && age < filters.ageMin) continue;
      if (filters.ageMax !== null && age > filters.ageMax) continue;

      const height = store.heightCm[i];
      if (filters.heightMin !== null && height < filters.heightMin) continue;
      if (filters.heightMax !== null && height > filters.heightMax) continue;

      if (filters.potentialMin > 0 && store.potentialAbility[i] < filters.potentialMin) continue;
      if (filters.valueMax !== null && store.value[i] > filters.valueMax) continue;

      out.push(i);
    }
    return bestByAbility(out, store.currentAbility, limit);
  }

  /** Dispatch a scout to watch a player; the report arrives in a week. */
  scoutPlayer(playerIdx: number): void {
    const world = this.world;
    if (world === null) return;
    if (world.scoutingQueue.some((t) => t.playerIdx === playerIdx)) {
      this.notice = 'Already scouting this player, check back in a week.';
      this.emit();
      return;
    }
    world.scoutingQueue.push({ playerIdx, completesOnDay: world.day + 7, matches: 5 });
    this.notice = `Scouts dispatched to watch ${world.players.fullName(playerIdx)}. Report in a week.`;
    this.emit();
  }

  /** Whether a player walked out of talks recently and won't negotiate yet. */
  talksBlocked(playerIdx: number): boolean {
    const until = this.world?.talksBlockedUntil.get(playerIdx);
    return until !== undefined && this.world !== null && until > this.world.day;
  }

  /** The day a player signed today would arrive: today for a free agent or
   *  while a window is open; otherwise the day the next window opens. Talks
   *  themselves are open all year. */
  joinDay(playerIdx: number): number {
    const world = this.world;
    if (world === null) return 0;
    return world.players.clubId[playerIdx] < 0 ? world.day : moveDay(world);
  }

  /** The season a player signed today would join in — contracts are counted from it. */
  joinSeason(playerIdx: number): number {
    return seasonOfDay(this.joinDay(playerIdx));
  }

  /** The deal a player has agreed and is waiting on the window for, if any. */
  pendingMoveOf(playerIdx: number): PendingMove | null {
    const world = this.world;
    return world === null ? null : pendingMoveOf(world, playerIdx) ?? null;
  }

  /** Players who have agreed to join and are waiting on the window. */
  arrivals(): PendingMove[] {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? [] : arrivalsFor(world, club.id);
  }

  /** What the club can pay one of its own players to stay (see renewalRoom). */
  renewalRoom(p: number): number {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? 0 : renewalRoom(world, club, p);
  }

  /** Room left in the wage budget, with players who have agreed to join already paid for. */
  wageRoom(): number {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? 0 : wageRoom(world, club);
  }

  /** Why a player can't be approached at all right now, or null if he can: on
   *  loan, or already committed to a move waiting on the window. */
  private unavailableReason(playerIdx: number): string | null {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return null;
    const name = world.players.fullName(playerIdx);
    const move = pendingMoveOf(world, playerIdx);
    if (move !== undefined) {
      return move.toClubId === club.id
        ? `${name} has already agreed to join, he arrives on ${this.dateLabelForDay(move.movesOn)}.`
        : `${name} has already agreed a move to ${world.clubs[move.toClubId]?.name ?? 'another club'}.`;
    }
    const loan = loanOf(world, playerIdx);
    // On loan here: his club can be asked to sell him to you.
    if (loan !== undefined && loan.loanClubId !== club.id) return `${name} is on loan, he can't move until he is back at his club.`;
    return null;
  }

  /** The window open today, or when the next one opens — for the UI to say so. */
  transferWindowStatus(): { open: boolean; label: string; untilDay: number } {
    const world = this.world;
    if (world === null) return { open: false, label: '', untilDay: 0 };
    const w = transferWindowOn(world.day);
    if (w !== null) {
      const closes = world.day - (world.day % DAYS_PER_SEASON) + w.closes;
      return { open: true, label: w.name === 'summer' ? 'Summer window' : 'January window', untilDay: closes };
    }
    const next = nextTransferWindow(world.day);
    return { open: false, label: next.window.name === 'summer' ? 'Summer window' : 'January window', untilDay: next.day };
  }

  /** The talks the open screen is showing, if any. */
  currentTalks(): Talks | null {
    const n = this.negotiation;
    if (n === null || this.world === null) return null;
    return this.world.talks.find((t) => t.id === n.talksId) ?? null;
  }

  /** Talks in progress with a player, of either kind. */
  talksWith(playerIdx: number, kind?: Talks['kind']): Talks | null {
    return this.world?.talks.find((t) => t.playerIdx === playerIdx && (kind === undefined || t.kind === kind)) ?? null;
  }

  /** Open the screen onto talks already in progress. */
  openTalksView(talksId: number): void {
    const t = this.world?.talks.find((x) => x.id === talksId);
    if (t === undefined) {
      this.notice = 'Those talks are over.';
      this.emit();
      return;
    }
    this.negotiation = {
      talksId,
      feeOffer: t.lastOffer.fee,
      termsWage: t.lastOffer.wage,
      termsRole: t.lastOffer.role,
      termsYears: t.lastOffer.years,
      loanShare: t.lastOffer.wageShare ?? 0.5,
      loanPlayingTime: t.lastOffer.playingTime ?? 'rotation',
      loanClause: clauseKind(t.lastOffer.buyClause),
      loanClauseFee: t.lastOffer.buyClause?.fee ?? Math.round((this.world?.players.value[t.playerIdx] ?? 0) / 5000) * 5000,
      termsAppearance: t.lastOffer.appearanceBonus ?? 0,
      termsTitleBonus: t.lastOffer.titleBonus ?? 0,
      termsClause: t.lastOffer.releaseClause ?? 0,
      termsOption: t.lastOffer.option ?? false,
      termsAgentFee: t.lastOffer.agentFee ?? 0,
      message: null,
    };
    this.staffNegotiation = null;
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  /** Open talks to sign a player — a fee with his club first if he's contracted. */
  startNegotiation(playerIdx: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    const existing = this.talksWith(playerIdx, 'transfer');
    if (existing !== null) {
      this.openTalksView(existing.id);
      return;
    }
    const unavailable = this.unavailableReason(playerIdx);
    if (unavailable !== null) {
      this.notice = unavailable;
      this.emit();
      return;
    }
    // Only just signed for his club — unless he is here on loan and has asked to stay.
    const settled = this.settledMoveBlock(playerIdx);
    if (settled !== null) {
      this.notice = settled;
      this.emit();
      return;
    }
    // A loanee bought by the club he plays for takes no new place in the squad.
    if (squadSize(world, club) >= MAX_SQUAD && loanOf(world, playerIdx)?.loanClubId !== club.id) {
      this.notice = 'The squad is full, release a player first.';
      this.emit();
      return;
    }
    const store = world.players;
    if (this.talksBlocked(playerIdx)) {
      this.notice = `${store.fullName(playerIdx)} is not willing to talk to you right now.`;
      this.emit();
      return;
    }
    this.openTalksView(openTalks(world, club, playerIdx, 'transfer').id);
  }

  /** Why a player won't hear of a transfer: he has only just signed — see settled.ts. Null when he would. */
  settledMoveBlock(playerIdx: number): string | null {
    const world = this.world;
    if (world === null || loanOf(world, playerIdx)?.wantsToStay !== undefined) return null;
    return settledMoveBlock(world, playerIdx);
  }

  /** Why a player won't talk about a new contract: he has only just signed the one he has. */
  settledRenewalBlock(playerIdx: number): string | null {
    return this.world === null ? null : settledRenewalBlock(this.world, playerIdx);
  }

  /** Why the manager can't approach a player for a pre-contract today — null when he can. */
  preContractBlock(playerIdx: number): string | null {
    const world = this.world;
    if (world === null) return 'No game loaded.';
    if (this.club === null) return world.career.nationalTeam !== undefined ? "A national team coach can't sign club players." : 'You need a club to sign players.';
    return preContractBlock(world, playerIdx);
  }

  /** The day a pre-contract signed today is honoured: 1 July. */
  preContractJoinDay(): number {
    return this.world === null ? 0 : preContractJoinDay(this.world);
  }

  /** Next season's wage room — what a pre-contract signing has to fit in. */
  nextSeasonWageRoom(): number {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? 0 : nextSeasonWageRoom(world, club);
  }

  /** Go straight to a player in the last six months of his contract: his terms, no fee — he joins on a free in July. */
  startPreContract(playerIdx: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    const existing = this.talksWith(playerIdx, 'transfer');
    if (existing !== null) {
      if (existing.preContract !== true) {
        this.notice = `You are already in transfer talks with ${world.players.fullName(playerIdx)}'s club, withdraw them first.`;
        this.emit();
        return;
      }
      this.openTalksView(existing.id);
      return;
    }
    const block = this.preContractBlock(playerIdx);
    if (block !== null) {
      this.notice = block;
      this.emit();
      return;
    }
    this.openTalksView(openPreContractTalks(world, club, playerIdx).id);
  }

  /** Open contract talks with one of the user's own players. */
  startRenewal(playerIdx: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    // Ours, whether here or out on loan — not a player here on loan, whose
    // contract is with his own club.
    // Coaching an under-21 side: its contracts are the senior club's, never the side's coach's.
    if (club.under21Of !== undefined) {
      this.notice = "Contracts at an under-21 side are the senior club's decision. Recommend him to the senior coach instead.";
      this.emit();
      return;
    }
    const loan = loanOf(world, playerIdx);
    // At the under-21 side, his age limit reached: the first team's to sign.
    const ours = (loan === undefined ? club.players.includes(playerIdx) : loan.parentClubId === club.id) || under21RenewalIsMine(world, playerIdx);
    if (!ours) return;
    if (pendingMoveOf(world, playerIdx) !== undefined) {
      this.notice = `${world.players.fullName(playerIdx)} has agreed to leave, there is nothing to renew.`;
      this.emit();
      return;
    }
    // A player stopping at the end of the season has no use for a contract — talking him round comes first.
    if (willRetire(world, playerIdx)) {
      this.notice = `${world.players.fullName(playerIdx)} is retiring at the end of the season, there is nothing to renew.`;
      this.emit();
      return;
    }
    const existing = this.talksWith(playerIdx, 'renewal');
    if (existing !== null) {
      this.openTalksView(existing.id);
      return;
    }
    const store = world.players;
    const name = store.fullName(playerIdx);
    if (this.talksBlocked(playerIdx)) {
      this.notice = `${name} is not willing to talk about a new contract right now.`;
      this.emit();
      return;
    }
    const settled = settledRenewalBlock(world, playerIdx);
    if (settled !== null) {
      this.notice = settled;
      this.emit();
      return;
    }
    if (refusesToRenew(world, club, playerIdx)) {
      this.notice = `${name} doesn't want to discuss a new contract, he feels he has outgrown the club.`;
      this.emit();
      return;
    }
    this.openTalksView(openTalks(world, club, playerIdx, 'renewal').id);
  }

  /** The loan a player is on, into or out of the club, if any. */
  loanOf(playerIdx: number): Loan | null {
    const world = this.world;
    return world === null ? null : loanOf(world, playerIdx) ?? null;
  }

  /** What the club pays its players this season — loans split as agreed. */
  wageBill(): number {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? 0 : wageBill(world, club);
  }

  /** Players the club answers for against the 16-man limit, loaned-out ones included. */
  squadSize(): number {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? 0 : squadSize(world, club);
  }

  /** The club's own players out on loan elsewhere. */
  loanedOut(): Loan[] {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? [] : loansOutOf(world, club.id);
  }

  /** Whether a player can be asked for on loan: he is under contract elsewhere,
   *  not on loan and not committed to a move. Any day of the year — a loan
   *  agreed with the window shut starts when it opens. */
  canBorrow(playerIdx: number): boolean {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return false;
    const owner = world.players.clubId[playerIdx];
    return owner >= 0 && owner !== club.id && this.unavailableReason(playerIdx) === null;
  }

  /** When a deal done on a listing would go through: now, or once the next window opens. */
  private listingNote(): string {
    const w = this.transferWindowStatus();
    return w.open
      ? 'other clubs will be told he is available.'
      : `other clubs will be told he is available; any deal goes through when the ${w.label.toLowerCase()} opens on ${this.dateLabelForDay(w.untilDay)}.`;
  }

  /** Whether one of the club's own players can be listed — not someone only
   *  here on loan, nor one who has already agreed to leave. */
  private ownContracted(playerIdx: number): boolean {
    const world = this.world;
    const club = this.club;
    return world !== null && club !== null && club.players.includes(playerIdx) &&
      loanOf(world, playerIdx) === undefined && pendingMoveOf(world, playerIdx) === undefined;
  }

  /** Put one of your players on the transfer list, or take him off it. */
  toggleTransferList(playerIdx: number): void {
    const world = this.world;
    if (world === null || !this.ownContracted(playerIdx)) return;
    const store = world.players;
    const on = !store.hasFlag(playerIdx, PlayerFlag.Transferable);
    const settled = on ? settledMoveBlock(world, playerIdx) : null;
    if (settled !== null) {
      this.notice = settled;
      this.emit();
      return;
    }
    store.setFlag(playerIdx, PlayerFlag.Transferable, on);
    this.notice = on
      ? `${store.fullName(playerIdx)} is on the transfer list, ${this.listingNote()}`
      : `${store.fullName(playerIdx)} is off the transfer list.`;
    this.emit();
  }

  /** Offer one of your players out on loan, or withdraw the offer. */
  toggleLoanList(playerIdx: number): void {
    const world = this.world;
    if (world === null || !this.ownContracted(playerIdx)) return;
    const store = world.players;
    const on = !store.hasFlag(playerIdx, PlayerFlag.LoanListed);
    store.setFlag(playerIdx, PlayerFlag.LoanListed, on);
    this.notice = on
      ? `${store.fullName(playerIdx)} is available for loan, ${this.listingNote()}`
      : `${store.fullName(playerIdx)} is no longer available for loan.`;
    this.emit();
  }

  /** Ask another club to loan you one of its players until the end of the season. */
  startLoanRequest(playerIdx: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null) return;
    const existing = this.talksWith(playerIdx, 'loan');
    if (existing !== null) {
      this.openTalksView(existing.id);
      return;
    }
    const store = world.players;
    const name = store.fullName(playerIdx);
    const owner = store.clubId[playerIdx];
    let problem: string | null = null;
    if (owner < 0 || owner === club.id) problem = 'Only players under contract at another club can be loaned.';
    else if (this.unavailableReason(playerIdx) !== null) problem = this.unavailableReason(playerIdx);
    else if (squadSize(world, club) >= MAX_SQUAD) problem = 'The squad is full, release a player first.';
    else if (this.talksBlocked(playerIdx)) problem = `${name} is not willing to talk to you right now.`;
    if (problem !== null) {
      this.notice = problem;
      this.emit();
      return;
    }
    this.openTalksView(openTalks(world, club, playerIdx, 'loan').id);
  }

  setLoanShare(share: number): void {
    if (this.negotiation === null) return;
    this.negotiation.loanShare = share;
    // A new share: the last one's complaint no longer stands.
    this.negotiation.message = null;
    this.emit();
  }

  /** A price on a player you want on loan: none, an option or an obligation to buy, and the fee. */
  setLoanClause(change: { kind?: LoanClauseKind; fee?: number }): void {
    if (this.negotiation === null) return;
    if (change.kind !== undefined) this.negotiation.loanClause = change.kind;
    if (change.fee !== undefined) this.negotiation.loanClauseFee = Math.max(0, Math.round(change.fee));
    this.negotiation.message = null;
    this.emit();
  }

  /** Loan offers: the price on him to ask them for. */
  setCounterClause(change: { kind?: LoanClauseKind; fee?: number }): void {
    if (this.incomingOffer === null) return;
    if (change.kind !== undefined) this.incomingOffer.counterClause = change.kind;
    if (change.fee !== undefined) this.incomingOffer.counterClauseFee = Math.max(0, Math.round(change.fee));
    this.incomingOffer.message = null;
    this.emit();
  }

  /** Pay the clause in the loan of a player on loan at your club, and sign him. */
  triggerBuyClause(playerIdx: number): void {
    const world = this.world;
    if (world === null) return;
    this.notice = triggerBuyClause(world, playerIdx);
    this.emit();
  }

  /** The playing time to promise a player you want on loan. */
  setLoanPlayingTime(playingTime: LoanPlayingTime): void {
    if (this.negotiation === null) return;
    this.negotiation.loanPlayingTime = playingTime;
    this.emit();
  }

  /** Send the loan request to his club. Their answer comes back in a few days. */
  submitLoanRequest(): void {
    const n = this.negotiation;
    const t = this.currentTalks();
    const world = this.world;
    const club = this.club;
    if (n === null || t === null || world === null || club === null || t.kind !== 'loan' || t.pending !== null) return;
    const lender = world.clubs[t.sellingClubId];
    if (lender === undefined) return;
    const cost = world.players.wage[t.playerIdx] * n.loanShare;
    // Paying none of his wage asks nothing of the budget, however stretched it is.
    if (t.boardBacked !== true && cost > 0 && cost > wageRoom(world, club)) {
      n.message = 'Not enough room in the wage budget for that share of his wage.';
      this.emit();
      return;
    }
    const buyClause = toClause(n.loanClause, n.loanClauseFee);
    if (t.boardBacked !== true && buyClause?.mandatory === true && buyClause.fee > club.finances.transferBudget + Math.max(0, club.finances.balance)) {
      n.message = 'The club could never find that much by the end of the loan.';
      this.emit();
      return;
    }
    const due = submitOffer(world, t, {
      ...t.lastOffer, wageShare: n.loanShare, playingTime: n.loanPlayingTime, buyClause,
    });
    this.notice = `Loan request sent to ${lender.name}, they will reply by ${this.dateLabelForDay(due)}.`;
    this.negotiation = null;
    this.emit();
  }

  setFeeOffer(amount: number): void {
    if (this.negotiation === null) return;
    this.negotiation.feeOffer = amount;
    this.emit();
  }

  setTermsWage(amount: number): void {
    if (this.negotiation === null) return;
    this.negotiation.termsWage = amount;
    this.emit();
  }

  setTermsRole(role: SquadRole): void {
    if (this.negotiation === null) return;
    this.negotiation.termsRole = role;
    this.emit();
  }

  setTermsYears(years: number): void {
    if (this.negotiation === null) return;
    this.negotiation.termsYears = years;
    // An option can't take a contract past the longest anyone signs.
    if (years >= MAX_CONTRACT_YEARS) this.negotiation.termsOption = false;
    this.emit();
  }

  /** Change the small print of the offer being put together. */
  setSmallPrint(patch: Partial<SmallPrint>): void {
    if (this.negotiation === null) return;
    Object.assign(this.negotiation, patch);
    this.negotiation.message = null;
    this.emit();
  }

  /** A club's rivals: its city's other clubs, and its classic rival. */
  rivalsOf(clubId: number): Array<{ clubId: number; kind: Rivalry }> {
    return this.world === null ? [] : rivalsOf(this.world, clubId);
  }

  /** The release clause in a player's contract, if he has one. */
  releaseClause(playerIdx: number): number | null {
    return this.world === null ? null : releaseClauseOf(this.world, playerIdx);
  }

  /** Bid exactly his release clause — his club can't refuse it. */
  payReleaseClause(): void {
    const n = this.negotiation;
    const t = this.currentTalks();
    if (n === null || t === null || this.world === null) return;
    const clause = releaseClauseOf(this.world, t.playerIdx);
    if (clause === null) return;
    n.feeOffer = clause;
    this.submitFeeOffer();
  }

  /** Take up the club's option on one more season of a player's contract. */
  takeUpOption(playerIdx: number): void {
    if (this.world === null) return;
    this.notice = takeUpOption(this.world, playerIdx).text;
    this.emit();
  }

  /** Fill the offer in with exactly what the player is asking for. */
  matchDemands(): void {
    const n = this.negotiation;
    const t = this.currentTalks();
    if (n === null || t === null) return;
    n.termsWage = t.demands.wage;
    n.termsRole = t.demands.role;
    n.termsYears = Math.min(t.demands.maxYears, Math.max(t.demands.minYears, n.termsYears));
    // His agent's fee, and the way out he asks for — a lower clause than he asks is fine by him.
    n.termsAgentFee = t.demands.agentFee ?? 0;
    const max = t.demands.clauseMax ?? null;
    if (max !== null && (n.termsClause <= 0 || n.termsClause > max)) n.termsClause = max;
    n.termsOption = false;
    n.message = null;
    this.emit();
  }

  /** Send the bid to the selling club. Their answer comes back in a few days. */
  submitFeeOffer(): void {
    const n = this.negotiation;
    const t = this.currentTalks();
    const world = this.world;
    const club = this.club;
    if (n === null || t === null || world === null || club === null || t.stage !== 'fee' || t.pending !== null) return;
    const seller = world.clubs[t.sellingClubId];
    if (seller === undefined) return;
    if (t.boardBacked !== true && n.feeOffer > Math.min(club.finances.transferBudget, club.finances.balance)) {
      n.message = 'That exceeds your transfer budget.';
      this.emit();
      return;
    }
    const due = submitOffer(world, t, {
      fee: n.feeOffer, wage: n.termsWage, role: n.termsRole, years: n.termsYears,
    });
    this.notice = `Bid sent to ${seller.name}, they will reply by ${this.dateLabelForDay(due)}.`;
    this.negotiation = null;
    this.emit();
  }

  /** Send the terms to the player. His answer — weighed against any rival
   *  offers — comes back in a few days; a renewal takes two at least. */
  submitTermsOffer(): void {
    const n = this.negotiation;
    const t = this.currentTalks();
    const world = this.world;
    const club = this.club;
    if (n === null || t === null || world === null || club === null || t.stage !== 'terms' || t.pending !== null) return;
    const store = world.players;
    const p = t.playerIdx;

    // A renewal's new wage replaces what he earns now.
    const room = t.kind === 'renewal' ? renewalRoom(world, club, p) : wageRoom(world, club);
    if (t.boardBacked !== true && n.termsWage > room) {
      n.message = 'Not enough room in the wage budget for that contract.';
      this.emit();
      return;
    }
    if (t.boardBacked !== true && n.termsAgentFee > club.finances.balance - (t.kind === 'transfer' ? t.agreedFee : 0)) {
      n.message = 'The club can\'t afford that agent\'s fee.';
      this.emit();
      return;
    }
    const due = submitOffer(world, t, {
      fee: t.agreedFee, wage: n.termsWage, role: n.termsRole, years: n.termsYears,
      appearanceBonus: n.termsAppearance, titleBonus: n.termsTitleBonus, releaseClause: n.termsClause,
      option: n.termsOption && n.termsYears < MAX_CONTRACT_YEARS, agentFee: n.termsAgentFee,
    });
    const name = store.fullName(p);
    this.notice = t.kind === 'renewal'
      ? `Offer made to ${name}, he will give his answer by ${this.dateLabelForDay(due)}.`
      : `Terms sent to ${name}'s agent, expect a reply by ${this.dateLabelForDay(due)}.`;
    this.negotiation = null;
    this.emit();
  }

  /** How far the offer on the talks screen goes past what the club can pay: fee, wage and agent together. 0 when it fits. */
  dealOverBudget(): number {
    const n = this.negotiation;
    const t = this.currentTalks();
    const world = this.world;
    const club = this.club;
    if (n === null || t === null || world === null || club === null) return 0;
    const f = club.finances;
    if (t.kind === 'loan') {
      const cost = world.players.wage[t.playerIdx] * n.loanShare;
      const clause = n.loanClause === 'obligation' ? Math.max(0, n.loanClauseFee - (f.transferBudget + Math.max(0, f.balance))) : 0;
      return Math.round(Math.max(0, Math.min(cost, cost - wageRoom(world, club))) + clause);
    }
    if (t.stage === 'fee') return Math.max(0, n.feeOffer - Math.min(f.transferBudget, f.balance));
    const room = t.kind === 'renewal' ? renewalRoom(world, club, t.playerIdx) : wageRoom(world, club);
    const agent = Math.max(0, n.termsAgentFee - Math.max(0, f.balance - (t.kind === 'transfer' ? t.agreedFee : 0)));
    return Math.round(Math.max(0, Math.min(n.termsWage, n.termsWage - room)) + agent);
  }

  /** Take the deal on the talks screen to the board: if it agrees, the club pays past the budget. */
  askBoardForDeal(): void {
    const n = this.negotiation;
    const t = this.currentTalks();
    const world = this.world;
    const club = this.club;
    if (n === null || t === null || world === null || club === null) return;
    n.message = null;
    this.notice = askBoardToBack(world, club, t, this.dealOverBudget());
    this.emit();
  }

  /** Close the talks screen — the talks themselves carry on. */
  cancelNegotiation(): void {
    this.negotiation = null;
    this.emit();
  }

  /** Walk away from the talks for good. */
  withdrawTalks(): void {
    const t = this.currentTalks();
    const world = this.world;
    if (t !== null && world !== null) {
      closeTalks(world, t);
      this.notice = `You have ended talks with ${world.players.fullName(t.playerIdx)}.`;
    }
    this.negotiation = null;
    this.emit();
  }

  /** Open a bid for one of your players. */
  openOffer(offerId: number): void {
    const world = this.world;
    if (world === null) return;
    const offer = world.incomingOffers.find((o) => o.id === offerId);
    if (offer === undefined) {
      this.notice = 'That offer is no longer on the table.';
      this.emit();
      return;
    }
    this.incomingOffer = {
      offerId,
      playerIdx: offer.playerIdx,
      buyingClubId: offer.buyingClubId,
      fee: offer.fee,
      counterFee: offer.counterFee ?? offer.fee,
      counterShare: offer.counterLoan?.wageShare ?? offer.loan?.wageShare ?? 0,
      counterPlayingTime: offer.counterLoan?.playingTime ?? offer.loan?.playingTime ?? 'rotation',
      counterClause: clauseKind(offer.counterLoan?.buyClause ?? offer.loan?.buyClause),
      counterClauseFee: (offer.counterLoan?.buyClause ?? offer.loan?.buyClause)?.fee ??
        Math.round(world.players.value[offer.playerIdx] * 1.2 / 5000) * 5000,
      message: null,
      expiresOnDay: offer.expiresOnDay,
    };
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.negotiation = null;
    this.staffNegotiation = null;
    this.emit();
  }

  setCounterFee(amount: number): void {
    if (this.incomingOffer === null) return;
    this.incomingOffer.counterFee = amount;
    this.emit();
  }

  /** Loan offers: the share of his wage to ask them to pay. */
  setCounterShare(share: number): void {
    if (this.incomingOffer === null) return;
    this.incomingOffer.counterShare = share;
    this.incomingOffer.message = null;
    this.emit();
  }

  /** Loan offers: the playing time to ask them to promise. */
  setCounterPlayingTime(playingTime: LoanPlayingTime): void {
    if (this.incomingOffer === null) return;
    this.incomingOffer.counterPlayingTime = playingTime;
    this.incomingOffer.message = null;
    this.emit();
  }

  /** Ask a club that wants one of yours on loan for better terms. They answer in a day or two. */
  counterLoanOffer(): void {
    const n = this.incomingOffer;
    const world = this.world;
    const offer = this.reviewedOffer();
    if (n === null || world === null || offer === null || offer.loan === undefined || (offer.status ?? 'open') !== 'open') return;
    const buyClause = toClause(n.counterClause, n.counterClauseFee);
    const was = offer.loan.buyClause;
    const same = n.counterShare === offer.loan.wageShare && n.counterPlayingTime === (offer.loan.playingTime ?? 'rotation') &&
      buyClause?.fee === was?.fee && buyClause?.mandatory === was?.mandatory;
    if (same) {
      n.message = 'Those are the terms they have offered, ask for more, or simply accept.';
      this.emit();
      return;
    }
    const due = counterLoanOffer(world, offer, { wageShare: n.counterShare, playingTime: n.counterPlayingTime, buyClause });
    const buyer = world.clubs[offer.buyingClubId];
    this.notice = `Your terms have gone to ${buyer?.name ?? 'the club'}, they will answer by ${this.dateLabelForDay(due)}.`;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  /** Sit down with the coach of a club playing one of yours on loan too little. */
  openCoachTalk(playerIdx: number): void {
    const world = this.world;
    if (world === null) return;
    const problem = coachTalkBlock(world, playerIdx);
    const requests = coachRequests(world, playerIdx);
    if (problem !== null || requests.length === 0) {
      this.notice = problem ?? 'There is nothing to ask his coach for.';
      this.emit();
      return;
    }
    this.coachTalk = { playerIdx, request: requests[0], firm: false, result: null };
    this.negotiation = null;
    this.staffNegotiation = null;
    this.incomingOffer = null;
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.emit();
  }

  setCoachRequest(request: LoanPlayingTime): void {
    if (this.coachTalk === null || this.coachTalk.result !== null) return;
    this.coachTalk.request = request;
    this.emit();
  }

  setCoachFirm(firm: boolean): void {
    if (this.coachTalk === null || this.coachTalk.result !== null) return;
    this.coachTalk.firm = firm;
    this.emit();
  }

  /** Say it: the coach answers there and then. */
  speakToCoach(): void {
    const t = this.coachTalk;
    const world = this.world;
    if (t === null || world === null || t.result !== null) return;
    const result = talkToLoanCoach(world, t.playerIdx, t.request, t.firm);
    if (result === null) {
      this.notice = coachTalkBlock(world, t.playerIdx) ?? 'That is not something to ask him for.';
      this.coachTalk = null;
      this.playerTalk = null;
    } else {
      t.result = result;
    }
    this.emit();
  }

  closeCoachTalk(): void {
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  /** Recall one of your players from a loan whose club hasn't given him the games it promised. */
  recallFromLoan(playerIdx: number): void {
    const world = this.world;
    if (world === null) return;
    const name = world.players.fullName(playerIdx);
    this.notice = recallPlayer(world, playerIdx)
      ? `${name} is back from his loan.`
      : `${name} can't be recalled, his loan club is giving him the games it promised.`;
    this.emit();
  }

  /**
   * Have the staff compile the matches of one of your players out on loan:
   * the report lands in the inbox at once, and opens.
   */
  compileLoanMatches(playerIdx: number): void {
    const world = this.world;
    if (world === null) return;
    const message = requestLoanReport(world, playerIdx);
    if (message === null) {
      this.notice = `${world.players.fullName(playerIdx)} is no longer out on loan.`;
      this.emit();
      return;
    }
    this.openMessage(message.id);
  }

  private reviewedOffer(): IncomingOffer | null {
    const n = this.incomingOffer;
    return n === null ? null : this.world?.incomingOffers.find((o) => o.id === n.offerId) ?? null;
  }

  /** Agree to the fee as offered; the player then takes a few days to decide. */
  acceptOffer(): void {
    const world = this.world;
    const offer = this.reviewedOffer();
    if (world === null || offer === null || (offer.status ?? 'open') !== 'open') return;
    const due = acceptIncomingOffer(world, offer);
    const buyer = world.clubs[offer.buyingClubId];
    const name = world.players.fullName(offer.playerIdx);
    this.notice = offer.loan !== undefined
      ? `Loan agreed with ${buyer?.name ?? 'them'}, ${name} will decide by ${this.dateLabelForDay(due)}.`
      : `${name} is talking terms with ${buyer?.name ?? 'them'}, he will decide by ${this.dateLabelForDay(due)}.`;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  /** Ask for more; the buying club answers in a day or two. */
  counterOffer(): void {
    const n = this.incomingOffer;
    const world = this.world;
    const offer = this.reviewedOffer();
    if (n === null || world === null || offer === null || (offer.status ?? 'open') !== 'open') return;
    if (offer.loan !== undefined) return; // a loan's terms go through counterLoanOffer
    if (n.counterFee <= offer.fee) {
      n.message = 'Ask for more than they have offered, or simply accept.';
      this.emit();
      return;
    }
    const due = counterIncomingOffer(world, offer, n.counterFee);
    const buyer = world.clubs[offer.buyingClubId];
    this.notice = `Asking price sent to ${buyer?.name ?? 'the club'}, they will answer by ${this.dateLabelForDay(due)}.`;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  /** Reject the offer outright — the buying club walks away for good, and the player has his feelings about it. */
  declineOffer(): void {
    const n = this.incomingOffer;
    const world = this.world;
    if (n === null || world === null) return;
    const offer = world.incomingOffers.find((o) => o.id === n.offerId);
    world.incomingOffers = world.incomingOffers.filter((o) => o.id !== n.offerId);
    if (offer !== undefined) bidTurnedDown(world, offer, 'declined');
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.notice = 'You turned down the offer.';
    this.emit();
  }

  /** Close the offer sheet without deciding — it stays pending and can be reopened later. */
  closeOfferView(): void {
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  /**
   * The board sets one combined envelope for wages and transfers each season;
   * moving money into one side takes it from the other.
   */
  setWageBudget(amount: number): void {
    const club = this.club;
    if (club === null) return;
    const total = club.finances.wageBudget + club.finances.transferBudget;
    const wage = Math.max(0, Math.min(total, amount));
    club.finances.wageBudget = wage;
    club.finances.transferBudget = total - wage;
    this.emit();
  }

  setTransferBudget(amount: number): void {
    const club = this.club;
    if (club === null) return;
    const total = club.finances.wageBudget + club.finances.transferBudget;
    const transfer = Math.max(0, Math.min(total, amount));
    club.finances.transferBudget = transfer;
    club.finances.wageBudget = total - transfer;
    this.emit();
  }

  releasePlayer(playerIdx: number): void {
    const world = this.world;
    const club = this.club;
    if (world === null || club === null || !club.players.includes(playerIdx)) return;
    if (loanOf(world, playerIdx) !== undefined) {
      this.notice = `${world.players.fullName(playerIdx)} is here on loan, he goes back at the end of the season.`;
      this.emit();
      return;
    }
    if (pendingMoveOf(world, playerIdx) !== undefined) {
      this.notice = `${world.players.fullName(playerIdx)} has agreed a move, he leaves when the window opens.`;
      this.emit();
      return;
    }
    club.players = club.players.filter((p) => p !== playerIdx);
    world.players.clubId[playerIdx] = -1;
    world.players.setFlag(playerIdx, PlayerFlag.Transferable, false);
    world.players.setFlag(playerIdx, PlayerFlag.LoanListed, false);
    logTransfer(world, playerIdx, club.id, -1, 0);
    this.notice = `${world.players.fullName(playerIdx)} has been released.`;
    this.emit();
  }

  /** The club's under-21 side, when it has one (a real-data world). */
  under21Side(): Club | undefined {
    return this.world !== null && this.club !== null ? under21SideOf(this.world, this.club) : undefined;
  }

  /** Bring an under-21 player into the first team. */
  callUpFromUnder21(p: number): void {
    if (this.world === null || this.club === null) return;
    this.notice = callUpFromUnder21(this.world, this.club, p).text;
    this.emit();
  }

  /** Answer the under-21 coach's call for the first team's young players for a match. */
  answerMatchCall(id: number, letGo: boolean): void {
    if (this.world === null) return;
    this.notice = answerMatchCall(this.world, id, letGo);
    this.emit();
  }

  /** Answer the senior club's request for one of the side's players. */
  answerCallUp(id: number, yes: boolean): void {
    if (this.world === null) return;
    this.notice = answerCallUp(this.world, id, yes);
    this.emit();
  }

  /** As the under-21 coach: ask the senior club for one of its young players. */
  askForSenior(p: number): void {
    if (this.world === null) return;
    this.notice = askForSenior(this.world, p).text;
    this.emit();
  }

  /** As the under-21 coach: ask the board for the first-team job. */
  askForFirstTeamJob(): void {
    if (this.world === null) return;
    this.notice = askForFirstTeamJob(this.world).text;
    this.emit();
  }

  /** Why the first-team job cannot be asked for now, or null. */
  firstTeamAskBlock(): string | null {
    return this.world === null ? 'No career.' : firstTeamAskBlock(this.world);
  }

  /** As the under-21 coach: the side and the club above it. */
  managedSide(): { side: Club; senior: Club } | null {
    return this.world === null ? null : managedSide(this.world);
  }

  /** Send a young first-team player to the under-21 side. */
  sendToUnder21(p: number): void {
    if (this.world === null || this.club === null) return;
    this.notice = sendToUnder21(this.world, this.club, p).text;
    this.emit();
  }

  /** Whether the club can run reserves: it has no under-21 side (see reserves.ts). */
  canRunReserves(): boolean {
    return this.world !== null && this.club !== null && canRunReserves(this.world, this.club);
  }

  /** Whether a player is in the club's reserves. */
  isReserve(p: number): boolean {
    return this.world !== null && isReserve(this.world, p);
  }

  /** Why a player cannot drop to the reserves, or null. */
  reserveBlock(p: number): string | null {
    return this.world === null || this.club === null ? 'No club.' : reserveBlock(this.world, this.club, p);
  }

  /** Move a player between the first team and the reserves. */
  toggleReserve(p: number): void {
    if (this.world === null || this.club === null) return;
    this.notice = (isReserve(this.world, p) ? recallFromReserves : moveToReserves)(this.world, this.club, p).text;
    this.emit();
  }

  /** The youth player whose promotion is being decided: the position he goes up in. */
  promoting: number | null = null;

  /** Ask where a youth player will play before he goes up. */
  askPromote(playerIdx: number): void {
    this.promoting = playerIdx;
    this.emit();
  }

  cancelPromote(): void {
    this.promoting = null;
    this.emit();
  }

  /**
   * Promote a youth player into the senior squad, contract and all — in `position`
   * when one is chosen, his old one kept as his second.
   */
  promotePlayer(playerIdx: number, position?: Position): void {
    const world = this.world;
    const club = this.club;
    this.promoting = null;
    if (world === null || club === null) return;
    const store = world.players;
    if (position !== undefined && position !== store.position[playerIdx]) {
      const old = store.position[playerIdx];
      store.position[playerIdx] = position;
      store.secondary[playerIdx] = old;
      store.setFamiliarity(playerIdx, old, 100);
      refreshAbility(store, playerIdx);
    }
    club.youthPlayers = club.youthPlayers.filter((p) => p !== playerIdx);
    club.players.push(playerIdx);
    world.players.setFlag(playerIdx, PlayerFlag.Youth, false);
    world.players.contractUntil[playerIdx] = seasonEndDay(world.season + 2);
    notePlayerEvent(world, playerIdx, { kind: 'promoted', clubId: club.id });
    this.notice = `${world.players.fullName(playerIdx)} has been promoted to the first team.`;
    this.emit();
  }

  // ---- Staff -------------------------------------------------------------

  /** The club's backroom — everyone but the head coach, who is the manager. */
  backroom(): Staff[] {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? [] : backroomOf(world, club);
  }

  /** Who the club could hire for a role: out of work, or in work at other clubs. */
  staffMarket(role: StaffRole, employed: boolean): StaffListing[] {
    const world = this.world;
    const club = this.club;
    return world === null || club === null ? [] : staffMarket(world, club, role, employed);
  }

  /** What one of the staff, or someone on the market, asks of the club — and how he feels about it. */
  staffTerms(staffId: number): { ask: number; interest: StaffInterest; fee: number; longest: number; block: string | null; room: number } | null {
    const world = this.world;
    const club = this.club;
    const s = world?.staff[staffId];
    if (world === null || club === null || s === undefined) return null;
    const own = s.clubId === club.id;
    return {
      ask: staffWageAsk(world, s, club),
      interest: staffInterest(world, s, club),
      fee: own ? 0 : compensationFor(world, s),
      longest: longestContract(world, s, club),
      block: staffOfferBlock(world, club, s),
      room: staffBudgetRoom(world, club, own ? s : undefined),
    };
  }

  /** Let one of the staff go, paying up the rest of his contract. */
  releaseStaffMember(staffId: number): void {
    const world = this.world;
    const club = this.club;
    const s = world?.staff[staffId];
    if (world === null || club === null || s === undefined) return;
    const cost = releaseStaff(world, club, s);
    this.notice = `${staffName(s)} has left the club${cost > 0 ? `, ${euros(cost)} paid up on his contract` : ''}.`;
    this.emit();
  }

  /** What releasing one of the staff would cost now. */
  staffSeverance(staffId: number): number {
    const world = this.world;
    const s = world?.staff[staffId];
    return world === null || s === undefined ? 0 : severanceFor(world, s);
  }

  /** Every staff negotiation under way. */
  staffTalks(): StaffTalks[] {
    return this.world === null ? [] : staffTalksOf(this.world);
  }

  /** Talks under way with one man, if any. */
  staffTalksWith(staffId: number): StaffTalks | null {
    return this.world === null ? null : staffTalksWith(this.world, staffId) ?? null;
  }

  /** The staff talks the open screen is showing, if any. */
  currentStaffTalks(): StaffTalks | null {
    const n = this.staffNegotiation;
    return n === null || this.world === null ? null : staffTalksOf(this.world).find((t) => t.id === n.talksId) ?? null;
  }

  /**
   * Talk to a member of staff — to hire him, or to keep one of the club's own
   * — the way it is done with players: talks already under way pick up where
   * they are.
   */
  openStaffTalks(staffId: number): void {
    const world = this.world;
    const club = this.club;
    const s = world?.staff[staffId];
    if (world === null || club === null || s === undefined) return;
    const existing = staffTalksWith(world, staffId);
    if (existing !== undefined) {
      this.openStaffTalksView(existing.id);
      return;
    }
    const block = staffTalksBlock(world, club, s);
    if (block !== null) {
      this.notice = block;
      this.emit();
      return;
    }
    this.openStaffTalksView(openStaffTalks(world, club, s).id);
  }

  /** Show talks already under way. */
  openStaffTalksView(talksId: number): void {
    const t = this.world === null ? undefined : staffTalksOf(this.world).find((x) => x.id === talksId);
    if (t === undefined) {
      this.notice = 'Those talks are over.';
      this.emit();
      return;
    }
    this.staffNegotiation = { talksId, fee: t.lastOffer.fee, wage: t.lastOffer.wage, years: t.lastOffer.years, message: null };
    this.negotiation = null;
    this.selectedPlayer = null;
    this.selectedClub = null;
    this.selectedCoach = null;
    this.selectedNation = null;
    this.selectedReview = null;
    this.selectedCompetition = null;
    this.incomingOffer = null;
    this.coachTalk = null;
    this.playerTalk = null;
    this.emit();
  }

  setStaffFee(fee: number): void {
    if (this.staffNegotiation === null) return;
    this.staffNegotiation.fee = fee;
    this.staffNegotiation.message = null;
    this.emit();
  }

  setStaffWage(wage: number): void {
    if (this.staffNegotiation === null) return;
    this.staffNegotiation.wage = wage;
    this.staffNegotiation.message = null;
    this.emit();
  }

  setStaffYears(years: number): void {
    if (this.staffNegotiation === null) return;
    this.staffNegotiation.years = years;
    this.emit();
  }

  /** Fill the offer in with exactly what he is asking for. */
  matchStaffDemands(): void {
    const n = this.staffNegotiation;
    const t = this.currentStaffTalks();
    if (n === null || t === null) return;
    n.wage = t.demands.wage;
    n.years = Math.min(t.demands.maxYears, Math.max(t.demands.minYears, n.years));
    n.message = null;
    this.emit();
  }

  /** Put the compensation to his club. Their answer comes back in a few days. */
  submitStaffFee(): void {
    const n = this.staffNegotiation;
    const t = this.currentStaffTalks();
    const world = this.world;
    const club = this.club;
    if (n === null || t === null || world === null || club === null || t.stage !== 'fee' || t.pending !== null) return;
    if (t.boardBacked !== true && n.fee > club.finances.balance) {
      n.message = 'The club can\'t find that much.';
      this.emit();
      return;
    }
    const due = submitStaffOffer(world, t, { fee: n.fee, wage: n.wage, years: n.years });
    this.notice = `Approach made to ${world.clubs[t.fromClubId]?.name ?? 'his club'}, they will reply by ${this.dateLabelForDay(due)}.`;
    this.staffNegotiation = null;
    this.emit();
  }

  /** Put the terms to him. His answer — weighed against any rival offers — comes back in a few days. */
  submitStaffTerms(): void {
    const n = this.staffNegotiation;
    const t = this.currentStaffTalks();
    const world = this.world;
    const club = this.club;
    const s = t !== null ? world?.staff[t.staffId] : undefined;
    if (n === null || t === null || world === null || club === null || s === undefined || t.stage !== 'terms' || t.pending !== null) return;
    const renewal = t.kind === 'renewal';
    if (!renewal && roleCount(world, club, s.role).have >= STAFF_SLOTS[s.role]) {
      n.message = 'Every place in his role is taken, release someone first.';
      this.emit();
      return;
    }
    if (t.boardBacked !== true && n.wage > staffBudgetRoom(world, club, renewal ? s : undefined)) {
      n.message = 'Not enough room in the staff budget for that wage.';
      this.emit();
      return;
    }
    const due = submitStaffOffer(world, t, { fee: t.agreedFee, wage: n.wage, years: n.years });
    this.notice = `Offer made to ${staffName(s)}, he will give his answer by ${this.dateLabelForDay(due)}.`;
    this.staffNegotiation = null;
    this.emit();
  }

  /** How far the offer on the staff talks screen goes past what the club can pay. 0 when it fits. */
  staffOverBudget(): number {
    const n = this.staffNegotiation;
    const t = this.currentStaffTalks();
    const world = this.world;
    const club = this.club;
    const s = t !== null ? world?.staff[t.staffId] : undefined;
    if (n === null || t === null || world === null || club === null || s === undefined) return 0;
    if (t.stage === 'fee') return Math.max(0, n.fee - Math.max(0, club.finances.balance));
    // Only what this deal adds: a budget already overspent is not his to answer for.
    return Math.max(0, Math.min(n.wage, n.wage - staffBudgetRoom(world, club, t.kind === 'renewal' ? s : undefined)));
  }

  /** Take the staff deal to the board: if it agrees, the club pays past the budget. */
  askBoardForStaff(): void {
    const n = this.staffNegotiation;
    const t = this.currentStaffTalks();
    const world = this.world;
    const club = this.club;
    const s = t !== null ? world?.staff[t.staffId] : undefined;
    if (n === null || t === null || world === null || club === null || s === undefined) return;
    n.message = null;
    this.notice = askBoardToBackStaff(world, club, t, staffName(s), this.staffOverBudget());
    this.emit();
  }

  /** Close the staff talks screen — the talks themselves carry on. */
  closeStaffNegotiation(): void {
    this.staffNegotiation = null;
    this.emit();
  }

  /** Walk away from the staff talks for good. */
  withdrawStaffTalks(): void {
    const t = this.currentStaffTalks();
    const world = this.world;
    if (t !== null && world !== null) {
      withdrawStaffTalks(world, t);
      const s = world.staff[t.staffId];
      this.notice = `You have ended talks with ${s !== undefined ? staffName(s) : 'him'}.`;
    }
    this.staffNegotiation = null;
    this.emit();
  }

  /** Make one of the staff available to other clubs, or take him off the list. */
  toggleStaffListed(staffId: number): void {
    const world = this.world;
    const club = this.club;
    const s = world?.staff[staffId];
    if (world === null || club === null || s === undefined || s.clubId !== club.id) return;
    setStaffListed(club, s, s.listed !== true);
    this.notice = s.listed === true
      ? `${staffName(s)} is available, other clubs will be told, and can come in for him.`
      : `${staffName(s)} is no longer available.`;
    this.emit();
  }

  // ---- Retirement ---------------------------------------------------------

  /** A player's plan to stop at the end of this season, if he has one. */
  retirementPlan(p: number): RetirementPlan | undefined {
    return this.world === null ? undefined : retirementPlan(this.world, p);
  }

  /** Try to talk one of the club's retiring players into another season. */
  persuadeToPlayOn(p: number): void {
    const world = this.world;
    if (world === null) return;
    this.notice = persuadeToPlayOn(world, p);
    this.emit();
  }

  /** Ask one of the club's retiring players to join the staff as he stops. */
  offerStaffRole(p: number, role: StaffRole): void {
    const world = this.world;
    if (world === null) return;
    this.notice = offerStaffRole(world, p, role);
    this.emit();
  }

  /** The clubs interested in a player, as his profile lists them. */
  interestedClubs(p: number): ClubInterest[] {
    return this.world === null ? [] : interestedClubs(this.world, p);
  }

  /** Answer another club's approach for one of the staff: let them talk to him — he then decides — or keep him. */
  answerStaffApproach(approachId: number, accept: boolean): void {
    const world = this.world;
    if (world === null) return;
    this.notice = answerStaffApproach(world, approachId, accept);
    this.emit();
  }

  /** Ask a club that wants one of the staff for more. */
  counterStaffApproach(approachId: number, fee: number): void {
    const world = this.world;
    if (world === null) return;
    this.notice = counterStaffApproach(world, approachId, fee);
    this.emit();
  }

  /** Called by tactics screens after mutating club.tactics in place. */
  touch(): void {
    this.emit();
  }

  // ---- Calendar ---------------------------------------------------------

  phase(): SeasonPhase {
    return this.world === null ? SeasonPhase.OffSeason : currentPhase(this.world);
  }

  dateLabel(): string {
    const world = this.world;
    if (world === null) return '';
    return this.dateLabelForDay(world.day);
  }

  /** Calendar date label for any absolute world day, past or future. */
  dateLabelForDay(day: number): string {
    const date = this.calendarDate(day);
    if (date === null) return '';
    return formatDate(date, 'dayMonthYear');
  }

  /** Short weekday name ("Sat") for an absolute world day — for the header's date block. */
  weekdayLabelForDay(day: number): string {
    const date = this.calendarDate(day);
    if (date === null) return '';
    return formatDate(date, 'weekday');
  }

  /** "Mon, 11 January 2027" — the header's full date. */
  longDateLabel(day: number): string {
    const date = this.calendarDate(day);
    if (date === null) return '';
    return `${formatDate(date, 'weekday')}, ${String(date.getUTCDate()).padStart(2, '0')} ${formatDate(date, 'month')} ${date.getUTCFullYear()}`;
  }

  /** The calendar date (UTC) an absolute world day falls on. */
  calendarDate(day: number): Date | null {
    const world = this.world;
    if (world === null) return null;
    // The save begins on 1 July, so season day 0 is calendar day 181. Each
    // season spans two calendar years: from 1 January (season day 184) on,
    // the date is in the year after the one the season started in.
    const seasonDay = ((day % DAYS_PER_SEASON) + DAYS_PER_SEASON) % DAYS_PER_SEASON;
    const doy = (seasonDay + 181) % 365;
    const year = world.startYear + Math.floor(day / DAYS_PER_SEASON) + (seasonDay >= 184 ? 1 : 0);
    // Seasons are 365 days, so the day and month come from a non-leap year —
    // otherwise every date after February drifts a day in leap years.
    const md = new Date(Date.UTC(2001, 0, 1));
    md.setUTCDate(md.getUTCDate() + doy);
    return new Date(Date.UTC(year, md.getUTCMonth(), md.getUTCDate()));
  }
}

/**
 * The ways the game writes a date, each formatter made once: toLocaleDateString
 * builds a new one on every call, slow enough to hold up a screen that writes
 * a date for every day in a long list, as the inbox does.
 */
const DATE_FORMATS = {
  weekday: new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }),
  month: new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }),
  monthShort: new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }),
  monthYear: new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
  dayMonthYear: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }),
  dayLongMonthYear: new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
  weekdayDayMonth: new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }),
};

/** A calendar date (UTC) written one of the game's ways: "Sat", "January", "Jan", "January 2027", "11 Jan 2027",
 *  "11 January 2027", "Sat 11 Jan". */
export function formatDate(date: Date, how: keyof typeof DATE_FORMATS): string {
  return DATE_FORMATS[how].format(date);
}

/** A world's random stream started again from real entropy — nothing to do with what the save held. */
function freshDice(world: World): void {
  const r = new Uint32Array(2);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(r);
  else { r[0] = (Math.random() * 2 ** 32) >>> 0; r[1] = (Date.now() ^ (Math.random() * 2 ** 32)) >>> 0; }
  world.rng.setState([r[0], r[1]]);
}

export const game = new Game();

/** The career saved, quietly, each time the game is put aside (another app, the phone locked, a window minimised). */
export function watchAutoSave(): void {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void game.autoSave();
  });
}

/** Re-render on any game state change. */
export function useGame(): Game {
  useSyncExternalStore(game.subscribe, game.getSnapshot, game.getSnapshot);
  return game;
}

/** How far the task under way has got, when that can be told: a share done, or a running count. */
export interface TaskProgress {
  /** 0 to 1; null when the whole is not known. */
  fraction: number | null;
  label: string;
}

// Kept apart from the game's store: a tick re-renders the task's window, not the whole game.
let taskProgress: TaskProgress | null = null;
const progressListeners = new Set<() => void>();

function setTaskProgress(progress: TaskProgress | null): void {
  taskProgress = progress;
  for (const listener of progressListeners) listener();
}

function subscribeTaskProgress(listener: () => void): () => void {
  progressListeners.add(listener);
  return () => {
    progressListeners.delete(listener);
  };
}

export function useTaskProgress(): TaskProgress | null {
  return useSyncExternalStore(subscribeTaskProgress, () => taskProgress, () => taskProgress);
}

/** A progress report, passed on a few times a second at most — and always at the end. */
function progressEvery<T>(toProgress: (value: T) => TaskProgress): (value: T) => void {
  let last = 0;
  return (value) => {
    const progress = toProgress(value);
    const now = Date.now();
    if (now - last < 120 && progress.fraction !== 1) return;
    last = now;
    setTaskProgress(progress);
  };
}

/** Resolves once what the page shows now has been painted — so a window put up before work
 *  that holds the page is on screen, its animations running, before the work starts. */
function nextPaint(): Promise<void> {
  if (typeof requestAnimationFrame !== 'function') return Promise.resolve();
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    // A hidden tab paints nothing: don't wait on it.
    setTimeout(resolve, 150);
  });
}

/** A saved career in a line: the club and the date. */
function careerLine(meta: SaveMeta): string {
  return `${meta.clubName} · ${meta.inGameDate}`;
}

/** A large world, or one some seasons in: its window says it may take a while. */
function isBigCareer(meta: SaveMeta | undefined): boolean {
  return meta !== undefined && (meta.scale === 'large' || meta.season >= 4);
}

export const PHASE_NAMES: Record<SeasonPhase, string> = {
  [SeasonPhase.PreSeason]: 'Pre-season',
  [SeasonPhase.RegularSeason]: 'Regular season',
  [SeasonPhase.Playoffs]: 'Playoffs',
  [SeasonPhase.NationalTeam]: 'International window',
  [SeasonPhase.OffSeason]: 'Off-season',
};
