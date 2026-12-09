import { nationalOfferTerms } from '../../engine/world/internationals.ts';
import { releasedByManager, under21RenewalIsMine } from '../../engine/world/under21Contracts.ts';
import { NegotiateNationalOffer } from '../nationCoach.tsx';
import { memo, useCallback, useEffect, useRef, useState, type CSSProperties, type JSX, type ReactNode } from 'react';
import { MIND_GAME_REPLIES } from '../../engine/world/mindGames.ts';
import { EVENT_CHOICES } from '../../engine/world/clubEvents.ts';
import { MatchReviewSheet } from '../matchReviewSheet.tsx';
import { ContextSheet, RichBody } from '../inboxSheets.tsx';
import { MeetingSheet } from '../staffMeeting.tsx';
import { relapseChance, TREATMENT_NAMES, treatmentWeeks, type Treatment } from '../../engine/world/treatment.ts';
import { INJURY_NAMES } from '../../engine/model/players.ts';
import { POSITION_NAMES, type Position } from '../../engine/model/positions.ts';
import { messageNeedsAction, messageSender, injuryDuration, ordinal } from '../../engine/world/inbox.ts';
import {
  contractEndSeason, inboxPrefsOf, messageCategory, type GameMessage, type InboxPrefs, type MessageCategory, type ReportTable,
  type World, ageToday } from '../../engine/world/world.ts';
import {
  canRecall, coachTalkBlock, fitMatches, promiseShare, PLAYING_TIME_NAMES, PLAYING_TIME_SHARE, type LoanReport,
  type LoanStats,
} from '../../engine/world/loans.ts';
import {
  ClubCrest, ClubLink, Flag, initials, money, MoneyInput, PlayerFace, PlayerLink, RatingBadge, Segmented, StarMeter,
  useListPages,
} from '../components.tsx';
import { Icon, type IconName } from '../icons.tsx';
import { SeasonReviewPreview } from '../seasonReview.tsx';
import { IntlReportSheet } from '../intlReport.tsx';
import { nextTournamentFor, userNation, worldRanking } from '../../engine/world/internationals.ts';
import { conferenceMatch, conferenceMatchFor } from '../../engine/world/interviews.ts';
import { contractEndYear, currentJob } from '../../engine/world/career.ts';
import { describeHighlight, type MonthAward } from '../../engine/world/monthAwards.ts';
import { CompetitionReviewSheet } from '../competitionReviewSheet.tsx';
import { SeasonPreviewSheet } from '../seasonPreview.tsx';
import { AwardsNightSheet, TeamOfSeasonSheet } from '../awardsSheet.tsx';
import { RetirementSheet } from '../retirementSheet.tsx';
import { NATIONS } from '../../engine/world/nations.ts';
import { baseNation, sideName } from '../../engine/world/sides.ts';
import { useGame } from '../state.ts';
import { fanNameIn, previewReplies, type MatchPreview } from '../../engine/world/matchPreview.ts';
import { HeadToHeadPanel } from './Arena.tsx';
import type { FanComment } from '../../engine/world/fans.ts';
import { clubMatchKits } from '../kits.ts';
import { followsPlan } from '../../engine/world/gamePlan.ts';
import { BLOCK_OPTIONS, SERVE_OPTIONS, SERVE_TARGET_OPTIONS, SHAPE_OPTIONS } from './Manage.tsx';

/** How each kind of message is filed and badged — the folder it lives in,
 *  its icon and the colour of its stripe down the list. */
export const CATEGORY_META: Readonly<Record<MessageCategory, { label: string; icon: IconName; color: string }>> = {
  offer: { label: 'Transfers', icon: 'transfers', color: '#e3a82b' },
  contract: { label: 'Contracts', icon: 'contract', color: '#e0823a' },
  task: { label: 'Scouting', icon: 'scouting', color: '#e56b5d' },
  medical: { label: 'Medical', icon: 'medical', color: '#e5484d' },
  matchday: { label: 'Matchday', icon: 'trophy', color: '#3dbb5c' },
  interview: { label: 'Media', icon: 'press', color: '#a684f0' },
  news: { label: 'Club & Season', icon: 'news', color: '#3fb0c9' },
  board: { label: 'Board', icon: 'board', color: '#4f8dff' },
  finance: { label: 'Finance', icon: 'coin', color: '#d9b43c' },
  career: { label: 'Career', icon: 'career', color: '#2fbf9b' },
  international: { label: 'International', icon: 'world', color: '#5fb8ff' },
  awards: { label: 'Awards', icon: 'star', color: '#f2c94c' },
  staff: { label: 'Staff', icon: 'staff', color: '#7fb3a8' },
};

const FOLDER_ORDER: readonly MessageCategory[] = [
  'career', 'offer', 'contract', 'staff', 'task', 'medical', 'matchday', 'awards', 'international', 'interview', 'news', 'board', 'finance',
];

type Folder = 'inbox' | 'starred' | 'archive' | MessageCategory;
type Filter = 'all' | 'unread' | 'action';

const FOLDER_TITLE: Readonly<Record<'inbox' | 'starred' | 'archive', string>> = {
  inbox: 'Inbox', starred: 'Starred', archive: 'Archive',
};

function inFolder(m: GameMessage, folder: Folder): boolean {
  if (folder === 'archive') return m.archived === true;
  if (m.archived === true) return false;
  if (folder === 'inbox') return true;
  if (folder === 'starred') return m.starred === true;
  return messageCategory(m) === folder;
}

function catStyle(cat: MessageCategory): CSSProperties {
  return { '--cat': CATEGORY_META[cat].color } as CSSProperties;
}

/**
 * The manager's inbox, laid out like a mail client: folders on the left, the
 * post grouped by day in the middle, and the open message on the right as a
 * sheet of paper — who sent it, what it concerns, and a button for whatever
 * it asks of you.
 */
export function InboxScreen(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const [folder, setFolder] = useState<Folder>('inbox');
  const [filter, setFilter] = useState<Filter>('all');
  const listRef = useRef<HTMLDivElement>(null);
  const open = useCallback((id: number) => g.selectMessage(id), [g]);

  const selected = g.inboxSelected !== null ? world.messages.find((m) => m.id === g.inboxSelected) : undefined;

  // A message opened from elsewhere (Next unread, a round-up after a match)
  // must be findable: show the folder it lives in.
  useEffect(() => {
    if (selected !== undefined && !inFolder(selected, folder)) setFolder(selected.archived === true ? 'archive' : 'inbox');
  }, [g.inboxSelected]);

  // …and scrolled into view.
  useEffect(() => {
    const row = listRef.current?.querySelector('.mail-row.active');
    if (row instanceof HTMLElement) row.scrollIntoView({ block: 'nearest' });
  }, [g.inboxSelected, folder]);

  const inThisFolder = world.messages.filter((m) => inFolder(m, folder));
  const shown = inThisFolder
    .filter((m) => {
      if (filter === 'unread') return m.read !== true;
      if (filter === 'action') return messageNeedsAction(world, m);
      return true;
    })
    .reverse();
  // Drawn a page at a time — always as far down as the open message.
  const { shown: drawn, more } = useListPages(shown, `${folder}/${filter}`,
    selected !== undefined ? shown.indexOf(selected) : -1);

  // Newest first, under a heading for each day.
  const groups: Array<{ day: number; items: GameMessage[] }> = [];
  for (const m of drawn) {
    const last = groups[groups.length - 1];
    if (last !== undefined && last.day === m.day) last.items.push(m);
    else groups.push({ day: m.day, items: [m] });
  }

  const unreadIn = (f: Folder): number => world.messages.filter((m) => m.read !== true && inFolder(m, f)).length;
  const title = folder === 'inbox' || folder === 'starred' || folder === 'archive'
    ? FOLDER_TITLE[folder]
    : CATEGORY_META[folder].label;

  const folderButton = (f: Folder, label: string, color: string): JSX.Element => {
    const unread = f === 'archive' ? 0 : unreadIn(f);
    return (
      <button
        key={f}
        className={`mail-folder${folder === f ? ' active' : ''}`}
        style={{ '--cat': color } as CSSProperties}
        onClick={() => setFolder(f)}
      >
        <span className="mail-folder-dot" />
        <span className="mail-folder-label">{label}</span>
        {unread > 0 && <span className="mail-folder-count">{unread}</span>}
      </button>
    );
  };

  return (
    <div className="mail">
      <nav className="mail-folders">
        {folderButton('inbox', 'Inbox', 'var(--gold)')}
        {folderButton('starred', 'Starred', '#8f9bb0')}
        <div className="mail-folders-label">Categories</div>
        {FOLDER_ORDER.map((c) => folderButton(c, CATEGORY_META[c].label, CATEGORY_META[c].color))}
        <div className="mail-folders-sep" />
        {folderButton('archive', 'Archive', '#8f9bb0')}
        <InboxSettings />
      </nav>

      <section className="mail-list">
        <header className="mail-list-head">
          <h2 className="mail-list-title">{title}</h2>
          <span className="mail-list-count">{inThisFolder.length} message{inThisFolder.length === 1 ? '' : 's'}</span>
        </header>
        <div className="mail-filters" role="tablist">
          {([['all', 'All'], ['unread', 'Unread'], ['action', 'Action needed']] as const).map(([f, label]) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              className={`mail-filter${filter === f ? ' active' : ''}`}
              onClick={() => setFilter(f)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mail-list-scroll" ref={listRef}>
          {groups.length === 0 && (
            <div className="mail-list-empty">
              {filter === 'action' ? 'Nothing is waiting on you.' : filter === 'unread' ? 'All caught up.' : 'No messages here.'}
            </div>
          )}
          {groups.map((grp) => (
            <div key={`${grp.day}-${grp.items[0].id}`} className="mail-day">
              <div className="mail-day-head">{g.longDateLabel(grp.day)}</div>
              {grp.items.map((m) => (
                <MailRow
                  key={m.id}
                  message={m} world={world} day={world.day} subject={m.subject} body={m.body}
                  active={g.inboxSelected === m.id} unread={m.read !== true} starred={m.starred === true}
                  needsAction={messageNeedsAction(world, m)} onOpen={open}
                />
              ))}
            </div>
          ))}
          {more}
        </div>
      </section>

      <section className="mail-reader">
        {selected === undefined
          ? (
            <div className="paper paper-empty">
              <Icon name="inbox" size={30} />
              <strong>Select a message</strong>
              <span>Pick a message from the list to read it here.</span>
            </div>
          )
          : <MessageSheet key={selected.id} message={selected} />}
      </section>
    </div>
  );
}

/**
 * One message in the list. It is handed everything it shows that can change,
 * so a click redraws the rows it changes — the one opened, the one left —
 * not the whole post; and every row once a day, for the faces.
 */
const MailRow = memo(function MailRow({
  message: m, world, subject, body, active, unread, starred, needsAction, onOpen,
}: {
  message: GameMessage; world: World; day: number; subject: string; body: string;
  active: boolean; unread: boolean; starred: boolean; needsAction: boolean; onOpen: (id: number) => void;
}): JSX.Element {
  const cat = messageCategory(m);
  return (
    <button
      className={`mail-row${active ? ' active' : ''}${unread ? ' unread' : ''}`}
      data-pronouns={m.staffId !== undefined || m.staffTalksId !== undefined || m.staffApproachId !== undefined ||
        cat === 'career' || cat === 'board' ? 'keep' : undefined}
      style={catStyle(cat)}
      onClick={() => onOpen(m.id)}
    >
      <AvatarIn world={world} message={m} size={40} />
      <span className="mail-row-main">
        <span className="mail-row-from">{messageSender(m)}</span>
        <span className="mail-row-subject">{subject}</span>
        <span className="mail-row-snippet">{body}</span>
      </span>
      <span className="mail-row-marks">
        {starred && <Icon name="star" size={13} className="icon-filled mail-row-star" />}
        {needsAction && <span className="mail-row-action" title="Action needed" />}
      </span>
    </button>
  );
});

/** The face beside a message: the player it is about, the club it comes
 *  from, or the office's own badge. */
export function MessageAvatar({ message, size }: { message: GameMessage; size: number }): JSX.Element {
  const g = useGame();
  return <AvatarIn world={g.world!} message={message} size={size} />;
}

/** {@link MessageAvatar} for a world in hand — without following the game, so a memoised row stays put. */
function AvatarIn({ world, message: m, size }: { world: World; message: GameMessage; size: number }): JSX.Element {
  const store = world.players;
  const cat = messageCategory(m);
  if (m.playerIdx !== undefined && store.isActive(m.playerIdx) && cat !== 'offer' && m.clubId === undefined) {
    return <PlayerFace playerId={store.id[m.playerIdx]} name={store.fullName(m.playerIdx)} size={size} />;
  }
  const club = m.clubId !== undefined ? world.clubs[m.clubId] : undefined;
  if (club !== undefined) {
    return <span className="mail-avatar mail-avatar-crest" style={{ width: size, height: size }}><ClubCrest club={club} size={size * 0.72} /></span>;
  }
  if (m.aboutNation !== undefined && NATIONS[baseNation(m.aboutNation)] !== undefined) {
    return <span className="mail-avatar mail-avatar-flag" style={{ width: size, height: size }}><Flag nation={m.aboutNation} /></span>;
  }
  if (m.playerIdx !== undefined && store.isActive(m.playerIdx)) {
    return <PlayerFace playerId={store.id[m.playerIdx]} name={store.fullName(m.playerIdx)} size={size} />;
  }
  return (
    <span className="mail-avatar" style={{ ...catStyle(cat), width: size, height: size }}>
      <Icon name={CATEGORY_META[cat].icon} size={Math.round(size * 0.45)} />
    </span>
  );
}

/** The open message, as a sheet of paper. */
function MessageSheet({ message: m }: { message: GameMessage }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const cat = messageCategory(m);
  const sender = messageSender(m);
  const needsAction = messageNeedsAction(world, m);

  return (
    <article className="paper" style={catStyle(cat)}
      data-pronouns={m.staffId !== undefined || m.staffTalksId !== undefined || m.staffApproachId !== undefined ||
        cat === 'career' || cat === 'board' ? 'keep' : undefined}>
      <div className="paper-toolbar">
        <button
          className={`paper-tool${m.starred === true ? ' on' : ''}`}
          title={m.starred === true ? 'Unstar' : 'Star'}
          onClick={() => g.toggleStar(m.id)}
        >
          <Icon name="star" size={16} className={m.starred === true ? 'icon-filled' : undefined} />
        </button>
        <button
          className={`paper-tool${m.archived === true ? ' on' : ''}`}
          title={m.archived === true ? 'Move back to the inbox' : 'Archive'}
          onClick={() => g.toggleArchive(m.id)}
        >
          <Icon name="archive" size={16} />
        </button>
        <span className="flex-spacer" />
        {needsAction && <span className="paper-flag">Action needed</span>}
      </div>

      <div className="paper-scroll">
        <div className="paper-cat">{CATEGORY_META[cat].label}</div>
        <h2 className="paper-title">{m.subject}</h2>
        <div className="paper-from">
          <span className="paper-from-badge">{initials(sender)}</span>
          <strong>{sender}</strong>
          <span className="paper-date">{g.longDateLabel(m.day)}</span>
        </div>

        {/* A player who means to retire has his own sheet, face and all, below. */}
        {m.intl === undefined && m.retirementOf === undefined && <PlayerContext message={m} />}
        {/* A drawn report says the player-by-player part better than the text. */}
        {m.review === undefined && <RichBody text={m.intl !== undefined ? intlIntro(m.body) : m.body} />}
        <MessageDetail message={m} />
      </div>

      <MessageActions message={m} />
    </article>
  );
}

/** An international message's text without its player-by-player lines,
 *  which the drawn report shows instead. */
function intlIntro(body: string): string {
  return body.split('\n').filter((l) => !l.startsWith('• ')).join('\n').replace(/:\n/g, '.\n').replace(/:$/, '.');
}

/** "Current player context" — who the message is about, as he stands today. */
function PlayerContext({ message: m }: { message: GameMessage }): JSX.Element | null {
  const g = useGame();
  const world = g.world!;
  const store = world.players;
  const p = m.playerIdx;
  if (p === undefined || !store.isActive(p)) return null;
  const clubId = store.clubId[p];
  const club = clubId >= 0 ? world.clubs[clubId] : undefined;
  const ours = clubId === world.userClubId;
  return (
    <div className="paper-context">
      <div className="paper-label">Current player context</div>
      <div className="paper-context-body">
        <PlayerFace playerId={store.id[p]} name={store.fullName(p)} size={84} />
        <div className="paper-context-grid">
          <strong className="paper-context-name player-link" onClick={() => g.select(p)}>{store.fullName(p)}</strong>
          <Field label="Position">{POSITION_NAMES[store.position[p] as Position]}</Field>
          <Field label="Age">{ageToday(world, p)}</Field>
          <Field label="Current club">{club?.name ?? 'Free agent'}</Field>
          <Field label="Market value">{money(store.value[p])}</Field>
          <Field label="Current ability"><StarMeter value={store.currentAbility[p]} size={15} /></Field>
          <Field label="Potential">
            {ours ? <StarMeter value={store.potentialAbility[p]} size={15} /> : <span className="paper-muted">Scout to assess</span>}
          </Field>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <div className="paper-field">
      <span>{label}</span>
      <b>{children}</b>
    </div>
  );
}

function ReportRow({ k, children, tone }: { k: string; children: ReactNode; tone?: 'good' | 'bad' }): JSX.Element {
  return (
    <div className="paper-report-row">
      <span>{k}</span>
      <b className={tone ?? ''}>{children}</b>
    </div>
  );
}

/** Whatever a message carries beyond its text: a medical report, the month's
 *  books, a matchday's results and table, the offer on the table. */
function MessageDetail({ message: m }: { message: GameMessage }): JSX.Element | null {
  const g = useGame();
  const world = g.world!;
  const store = world.players;
  const cat = messageCategory(m);

  if (m.intl !== undefined) return <IntlReportSheet report={m.intl} />;

  if (m.preview !== undefined) return <PreviewSheet preview={m.preview} />;

  if (m.review !== undefined) return <MatchReviewSheet note={m.review} />;

  if (m.meetingId !== undefined) {
    const meeting = g.staffMeetings().find((x) => x.id === m.meetingId);
    return meeting !== undefined ? <div className="paper-embed"><MeetingSheet meeting={meeting} /></div> : null;
  }

  if (m.tables !== undefined && m.tables.length > 0 || m.gamePlanFor !== undefined) {
    return (
      <>
        {m.tables !== undefined && m.tables.length > 0 && <ReportTables tables={m.tables} />}
        {m.gamePlanFor !== undefined && m.fixtureId !== undefined && <GamePlanSheet oppId={m.gamePlanFor} fixtureId={m.fixtureId} />}
      </>
    );
  }

  if (m.award !== undefined) return <AwardSheet award={m.award} />;

  if (m.competitionReview !== undefined) return <CompetitionReviewSheet review={m.competitionReview} />;

  if (m.awardsNight !== undefined) return <AwardsNightSheet night={m.awardsNight} />;

  if (m.seasonPreview !== undefined) return <SeasonPreviewSheet preview={m.seasonPreview} />;

  if (m.retirementOf !== undefined) return <RetirementSheet p={m.retirementOf} />;

  if (m.teamOfSeason !== undefined) return <TeamOfSeasonSheet team={m.teamOfSeason} />;

  if (m.nationalOffer !== undefined) {
    const offer = world.internationals?.offers.find((o) => o.id === m.nationalOffer!.id);
    const nation = m.nationalOffer.nation;
    const next = nextTournamentFor(world, nation);
    const accepted = offer === undefined && world.career.nationalJobs?.some((j) => j.nation === nation && j.startDay >= m.day) === true;
    return (
      <div className="paper-report">
        <div className="paper-label">The national team job</div>
        <ReportRow k="Nation"><Flag nation={nation} /> {sideName(nation)}</ReportRow>
        <ReportRow k="World ranking">{worldRanking(world).indexOf(nation) + 1}</ReportRow>
        <ReportRow k="Next tournament">{next !== undefined ? `${next.name} · ${g.longDateLabel(next.startDay)}` : '—'}</ReportRow>
        <ReportRow k="Status" tone={offer !== undefined || accepted ? 'good' : undefined}>
          {offer !== undefined ? 'Awaiting your answer' : accepted ? 'Accepted' : 'Closed'}
        </ReportRow>
        {offer !== undefined && <ReportRow k="Wage">{money(nationalOfferTerms(world, offer).wage)} a season</ReportRow>}
        {offer !== undefined && <ReportRow k="Contract">Until June {world.startYear + nationalOfferTerms(world, offer).untilSeason + 1}</ReportRow>}
        {offer !== undefined && <ReportRow k="Offer stands until">{g.longDateLabel(offer.expiresOn)}</ReportRow>}
      </div>
    );
  }

  if (cat === 'medical' && m.playerIdx !== undefined) {
    const p = m.playerIdx;
    const out = store.injuryDaysLeft[p];
    return (
      <div className="paper-report">
        {m.treatmentFor !== undefined && <TreatmentChoice p={m.treatmentFor} />}
        <div className="paper-label">Medical report</div>
        {m.injury !== undefined && (
          <>
            <ReportRow k="Diagnosis">{INJURY_NAMES[m.injury.type] ?? 'Injury'}</ReportRow>
            <ReportRow k="Expected absence">{injuryDuration(m.injury.days)}</ReportRow>
            <ReportRow k="Expected return">{g.longDateLabel(m.day + m.injury.days)}</ReportRow>
          </>
        )}
        <ReportRow k="Availability" tone={out > 0 ? 'bad' : 'good'}>
          {out > 0 ? `Injured, ${injuryDuration(out)} to go` : 'Available'}
        </ReportRow>
      </div>
    );
  }

  if (m.statement !== undefined) {
    const s = m.statement;
    const change = s.opening === null ? null : s.balance - s.opening;
    return (
      <div className="paper-report">
        <div className="paper-label">Monthly statement · {s.month}</div>
        <ReportRow k="Closing balance" tone={s.balance < 0 ? 'bad' : undefined}>{money(s.balance)}</ReportRow>
        {change !== null && (
          <ReportRow k="Change on last statement" tone={change >= 0 ? 'good' : 'bad'}>
            {change >= 0 ? '+' : '−'}{money(Math.abs(change))}
          </ReportRow>
        )}
        <ReportRow k="Transfer budget">{money(s.transferBudget)}</ReportRow>
        <ReportRow k="Squad wages">{money(s.wageBill)} a season · {money(s.wageBill / 12)} a month</ReportRow>
        <ReportRow k="Wage budget" tone={s.wageBill > s.wageBudget ? 'bad' : undefined}>{money(s.wageBudget)}</ReportRow>
        <ReportRow k="Gate receipts, season to date">{money(s.gateReceipts)}</ReportRow>
        <ReportRow k="Travel, season to date">{money(s.travel)}</ReportRow>
      </div>
    );
  }

  if (m.roundup !== undefined) return <Roundup message={m} />;

  if (m.loanReport !== undefined) return <LoanReportSheet report={m.loanReport} />;

  if (m.jobOfferId !== undefined && m.clubId !== undefined) {
    const club = world.clubs[m.clubId];
    if (club === undefined) return null;
    const offer = world.career.offers.find((o) => o.id === m.jobOfferId);
    const league = world.competitions[club.leagueId];
    const avg = club.players.length > 0
      ? club.players.reduce((s, p) => s + store.currentAbility[p], 0) / club.players.length
      : 0;
    const status = offer !== undefined ? 'Awaiting your answer'
      : world.userClubId === club.id ? 'Accepted' : 'Closed';
    return (
      <div className="paper-report">
        <div className="paper-label">The job</div>
        <ReportRow k="Club">{club.name}</ReportRow>
        {league !== undefined && <ReportRow k="League">{league.name} · Tier {league.tier}</ReportRow>}
        <ReportRow k="Reputation"><StarMeter value={club.reputation} max={10000} size={14} /></ReportRow>
        <ReportRow k="Board target">Finish {ordinal(club.boardExpectation)} or better</ReportRow>
        <ReportRow k="Squad average"><StarMeter value={avg} size={14} /></ReportRow>
        <ReportRow k="Transfer budget">{money(club.finances.transferBudget)}</ReportRow>
        <ReportRow k="Wage budget">{money(club.finances.wageBudget)} a season</ReportRow>
        {offer?.contract !== undefined && (
          <>
            <ReportRow k="Your wage">{money(offer.contract.wage)} a season</ReportRow>
            <ReportRow k="Contract until">30 June {contractEndYear(world, offer.contract)}</ReportRow>
          </>
        )}
        <ReportRow k="Status" tone={offer !== undefined || status === 'Accepted' ? 'good' : undefined}>{status}</ReportRow>
        {offer !== undefined && <ReportRow k="Offer stands until">{g.longDateLabel(offer.expiresOn)}</ReportRow>}
      </div>
    );
  }

  if (m.contractOfferId !== undefined) {
    const offer = world.career.contractOffer?.id === m.contractOfferId ? world.career.contractOffer : null;
    const now = currentJob(world)?.contract;
    return (
      <div className="paper-report">
        <div className="paper-label">The contract</div>
        {offer !== null && (
          <>
            <ReportRow k="Wage offered">{money(offer.terms.wage)} a season</ReportRow>
            <ReportRow k="Until">30 June {contractEndYear(world, offer.terms)}</ReportRow>
          </>
        )}
        {now !== undefined && (
          <ReportRow k={offer !== null ? 'Your contract now' : 'Your contract'}>
            {money(now.wage)} a season, to 30 June {contractEndYear(world, now)}
          </ReportRow>
        )}
        <ReportRow k="Status" tone={offer !== null ? 'good' : undefined}>
          {offer !== null ? 'Awaiting your signature' : 'Answered'}
        </ReportRow>
        {offer !== null && <ReportRow k="Offer stands until">{g.longDateLabel(offer.expiresOn)}</ReportRow>}
      </div>
    );
  }

  if (m.offerId !== undefined) {
    const offer = world.incomingOffers.find((o) => o.id === m.offerId);
    const buyer = offer !== undefined ? world.clubs[offer.buyingClubId] : undefined;
    const status = offer === undefined ? 'Closed' : offer.status === 'countered'
      ? 'Your asking price is with them'
      : offer.status === 'accepted' ? 'Agreed, the player is deciding' : 'Awaiting your answer';
    return (
      <div className="paper-report">
        <div className="paper-label">The offer</div>
        {buyer !== undefined && <ReportRow k={offer?.loan !== undefined ? 'Borrowing club' : 'Bidding club'}>{buyer.name}</ReportRow>}
        {offer !== undefined && offer.loan !== undefined && (
          <ReportRow k="Loan">To 30 June · they pay {Math.round(offer.loan.wageShare * 100)}% of his wage</ReportRow>
        )}
        {offer !== undefined && offer.loan?.buyClause !== undefined && (
          <ReportRow k={offer.loan.buyClause.mandatory ? 'Obligation to buy' : 'Option to buy'}>
            {money(offer.loan.buyClause.fee)}{offer.loan.buyClause.mandatory ? ' · paid on 30 June' : ' · any time during the loan'}
          </ReportRow>
        )}
        {offer !== undefined && offer.loan === undefined && <ReportRow k="Fee offered">{money(offer.fee)}</ReportRow>}
        {offer !== undefined && <ReportRow k="Market value">{money(store.value[offer.playerIdx])}</ReportRow>}
        <ReportRow k="Status" tone={offer === undefined ? undefined : 'good'}>{status}</ReportRow>
        {offer !== undefined && (offer.status ?? 'open') === 'open' && (
          <ReportRow k="Expires">{g.longDateLabel(offer.expiresOnDay)}</ReportRow>
        )}
      </div>
    );
  }

  if (m.staffApproachId !== undefined) {
    const a = world.staffApproaches?.find((x) => x.id === m.staffApproachId);
    const suitor = a !== undefined ? world.clubs[a.clubId] : undefined;
    const status = a === undefined ? 'Closed' : {
      open: 'Awaiting your answer', countered: 'Your asking price is with them', deciding: 'Agreed, he is deciding',
      accepted: 'He has gone', rejected: 'You kept him', declined: 'He chose to stay', expired: 'Lapsed',
    }[a.status];
    return (
      <div className="paper-report">
        <div className="paper-label">The approach</div>
        {suitor !== undefined && <ReportRow k="Club">{suitor.name}</ReportRow>}
        {a !== undefined && <ReportRow k="Compensation offered">{money(a.fee)}</ReportRow>}
        {a?.status === 'countered' && a.counterFee !== undefined && <ReportRow k="You asked for">{money(a.counterFee)}</ReportRow>}
        {a !== undefined && <ReportRow k="His wage there">{money(a.wage)} a season</ReportRow>}
        <ReportRow k="Status" tone={a?.status === 'open' ? 'good' : undefined}>{status}</ReportRow>
        {a?.status === 'open' && <ReportRow k="Expires">{g.longDateLabel(a.expiresOn)}</ReportRow>}
      </div>
    );
  }

  if (m.staffTalksId !== undefined) {
    const t = world.staffNegotiations?.find((x) => x.id === m.staffTalksId);
    return (
      <div className="paper-report">
        <div className="paper-label">Staff negotiation</div>
        <ReportRow k="Stage">
          {t === undefined ? 'Over' : t.kind === 'renewal' ? 'A new contract' : t.stage === 'fee' ? 'Agreeing his compensation with his club' : 'Personal terms'}
        </ReportRow>
        {t !== undefined && (
          <ReportRow k="Next move" tone={t.pending === null ? 'good' : undefined}>
            {t.pending === null ? 'Yours' : `Their answer by ${g.longDateLabel(t.pending.resolvesOn)}`}
          </ReportRow>
        )}
      </div>
    );
  }

  if (m.talksId !== undefined) {
    const t = world.talks.find((x) => x.id === m.talksId);
    return (
      <div className="paper-report">
        <div className="paper-label">Negotiation</div>
        <ReportRow k="Stage">
          {t === undefined ? 'Over' : t.kind === 'loan' ? 'Asking his club for a loan'
            : t.stage === 'fee' ? 'Agreeing a fee with the club' : 'Personal terms'}
        </ReportRow>
        {t !== undefined && (
          <ReportRow k="Next move" tone={t.pending === null ? 'good' : undefined}>
            {t.pending === null ? 'Yours' : `Their answer by ${g.longDateLabel(t.pending.resolvesOn)}`}
          </ReportRow>
        )}
      </div>
    );
  }

  if (cat === 'interview' && m.fixtureId !== undefined) {
    const session = m.interviewId !== undefined ? world.pendingInterviews.find((s) => s.id === m.interviewId) : undefined;
    // A club's match or a nation's — from the conference while it is open, from the message's fixture after.
    const cm = session !== undefined ? conferenceMatch(world, session) : conferenceMatchFor(world, m.fixtureId);
    const after = session?.kind === 'post' || (cm?.played === true && m.day >= cm.day);
    return (
      <div className="paper-report">
        <div className="paper-label">{after ? 'Post-match press conference' : 'Press conference'}</div>
        {cm !== null && (
          <ReportRow k={after ? 'After' : 'Ahead of'}>
            {after ? `${cm.ownSets}-${cm.oppSets} ` : ''}
            {cm.home || cm.neutral ? 'vs' : 'at'} {cm.oppName} · {g.longDateLabel(cm.day)}
          </ReportRow>
        )}
        {session !== undefined && <ReportRow k="Occasion">{session.occasion}</ReportRow>}
        {session !== undefined && <ReportRow k="In the room">{session.crowd} journalists</ReportRow>}
        <ReportRow k="Questions">{session?.questions.length ?? '—'}</ReportRow>
        <ReportRow k="Status">
          {session === undefined ? 'Closed' : session.finished ? 'Done' : session.currentIndex > 0 ? 'In progress' : 'Waiting for you'}
          {session !== undefined && !session.finished && (
            <button className="paper-inline-btn" onClick={() => g.openInterview(session.id)}>
              {session.currentIndex > 0 ? 'Go back in' : 'Go in'} <Icon name="arrowRight" size={13} />
            </button>
          )}
        </ReportRow>
      </div>
    );
  }

  if (m.seasonReview !== undefined) {
    return <div className="paper-embed"><SeasonReviewPreview messageId={m.id} review={m.seasonReview} /></div>;
  }

  if (m.seasonAwards !== undefined) {
    return (
      <div className="paper-report">
        <div className="paper-label">Season awards</div>
        {m.seasonAwards.map((a, i) => (
          <div key={i} className="paper-report-row clickable" onClick={() => g.select(a.playerIdx)}>
            <span>{a.label}</span>
            <b>{a.detail}</b>
          </div>
        ))}
      </div>
    );
  }

  return <ContextSheet message={m} />;
}

function pct(n: number, of: number): string {
  return of > 0 ? `${Math.round((n / of) * 100)}%` : '—';
}

/** A loan compiled: the games he has had against the ones promised, what he
 *  did in them, and how he has come on — with the month just gone on its own,
 *  in a monthly update. */
function LoanReportSheet({ report: r }: { report: LoanReport }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const st = r.stats;
  const club = world.clubs[r.loanClubId];
  const fit = fitMatches(st);
  const share = promiseShare(st);
  const promised = r.playingTime !== undefined ? PLAYING_TIME_SHARE[r.playingTime] : null;
  const kept = promised === null || fit < 4 || share >= promised - 0.15;
  const gain = r.abilityNow - r.abilityStart;
  const avg = st.apps > 0 ? st.ratingSum / st.apps : 0;
  const injured = st.clubMatches - fit;
  return (
    <div className="paper-roundup">
      {r.month !== undefined && <LoanMonth label={r.month.label} stats={r.month.stats} abilityChange={r.month.abilityChange} />}
      <div className="paper-report">
        <div className="paper-label">
          {r.final ? 'Final loan report' : r.month !== undefined ? 'The loan so far' : 'Loan report'} · {club?.name ?? 'Loan club'} · {g.longDateLabel(r.fromDay)} – {g.longDateLabel(r.toDay)}
        </div>
        <ReportRow k="Playing time agreed">{r.playingTime !== undefined ? PLAYING_TIME_NAMES[r.playingTime] : 'Not agreed'}</ReportRow>
        <ReportRow k="Appearances">{st.apps} of {st.clubMatches} match{st.clubMatches === 1 ? '' : 'es'}</ReportRow>
        {injured > 0 && <ReportRow k="Missed injured" tone="bad">{injured} match{injured === 1 ? '' : 'es'}</ReportRow>}
        <ReportRow k="Time on court when fit" tone={fit === 0 ? undefined : kept ? 'good' : 'bad'}>
          {fit === 0 ? '—' : `${Math.round(share * 100)}% of the play`}
          {promised !== null && fit > 0 ? ` · ${Math.round(promised * 100)}% promised` : ''}
        </ReportRow>
        <ReportRow k="Average rating">
          {avg > 0 ? <><RatingBadge value={avg} size="sm" /> <span className="paper-muted">best {st.best.toFixed(1)}</span></> : '—'}
        </ReportRow>
        <ReportRow k="Player of the match">{st.mvps}</ReportRow>
        <ReportRow k="Ability" tone={gain >= 8 ? 'good' : gain <= -8 ? 'bad' : undefined}>
          {r.abilityStart} → {r.abilityNow} ({gain >= 0 ? '+' : '−'}{Math.abs(gain)})
        </ReportRow>
        {r.form.length > 0 && (
          <ReportRow k="Recent form">
            <span className="paper-form">{r.form.map((v, i) => <RatingBadge key={i} value={v} size="sm" />)}</span>
          </ReportRow>
        )}
      </div>
      <div className="paper-report">
        <div className="paper-label">Statistics</div>
        <ReportRow k="Points">{st.points}{st.apps > 0 ? ` · ${(st.points / st.apps).toFixed(1)} a match` : ''}</ReportRow>
        {st.attacks > 0 && (
          <ReportRow k="Attack">
            {st.kills} kills · {pct(st.kills, st.attacks)} kill rate · efficiency {pct(st.kills - st.attackFaults, st.attacks)}
          </ReportRow>
        )}
        <ReportRow k="Serve">{st.aces} aces</ReportRow>
        <ReportRow k="Block">{st.blocks} blocks</ReportRow>
        {st.receptions > 0 && <ReportRow k="Reception">{pct(st.goodReceptions, st.receptions)} positive · {st.receptions} passes</ReportRow>}
        <ReportRow k="Defence">{st.digs} digs</ReportRow>
        {st.assists > 0 && <ReportRow k="Setting">{st.assists} assists</ReportRow>}
      </div>
      <div className="paper-report">
        <div className="paper-label">Staff verdict</div>
        <p className="paper-verdict">{r.verdict}</p>
      </div>
    </div>
  );
}

/** What the regular post brings, and how often — the manager's call. */
function InboxSettings(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const [open, setOpen] = useState(false);
  const prefs = inboxPrefsOf(world);
  const national = (world.career.nationalTeam ?? -1) >= 0;
  const club = world.userClubId >= 0;
  const often = <K extends 'assistant' | 'nationalForm'>(key: K, label: string, auto: boolean): JSX.Element => (
    <div className="inbox-pref">
      <span>{label}</span>
      <Segmented<string>
        size="sm"
        options={[...(auto ? [['auto', 'Auto'] as const] : []), ['weekly', 'Weekly'], ['fortnightly', '2 weeks'], ['off', 'Off']]}
        value={prefs[key]}
        onChange={(v) => g.setInboxPref(key, v as InboxPrefs[K])}
      />
    </div>
  );
  const toggle = (key: 'scouting' | 'nationalInjuries' | 'ranking' | 'roundups' | 'statements' | 'milestones', label: string): JSX.Element => (
    <label className="inbox-pref">
      <span>{label}</span>
      <input type="checkbox" checked={prefs[key]} onChange={(e) => g.setInboxPref(key, e.target.checked)} />
    </label>
  );
  return (
    <div className="inbox-settings">
      <button className={`mail-folder${open ? ' active' : ''}`} onClick={() => setOpen(true)} title="Which reports come in, and how often">
        <Icon name="board" size={13} /> <span className="mail-folder-label">Inbox settings</span>
      </button>
      {open && (
        <div className="hol-overlay" onClick={() => setOpen(false)}>
        <div className="hol-card inbox-settings-card" role="dialog" aria-label="Inbox settings" onClick={(e) => e.stopPropagation()}>
          <header className="hol-top">
            <span className="hol-crumbs"><Icon name="inbox" size={13} /> <b>Inbox settings</b></span>
            <button className="icon-btn" onClick={() => setOpen(false)} title="Close"><Icon name="close" size={16} /></button>
          </header>
          <div className="inbox-pref-head">The staff's reports</div>
          {club && often('assistant', 'Assistant\'s report', false)}
          {club && toggle('scouting', 'Scouting report before each match')}
          {club && toggle('roundups', 'Matchday round-ups')}
          {club && toggle('statements', 'Monthly accounts')}
          {club && toggle('milestones', 'Players\' milestones')}
          {national && often('nationalForm', 'National squad\'s club form', true)}
          {national && toggle('nationalInjuries', 'National squad injuries')}
          {national && toggle('ranking', 'World ranking each month')}
          <p className="inbox-pref-note">Offers, contracts, injuries at your club and anything waiting on you always come in.</p>
        </div>
        </div>
      )}
    </div>
  );
}

/** How an injured player is to be treated: the three ways, and what each costs. Once chosen, what was. */
function TreatmentChoice({ p }: { p: number }): JSX.Element | null {
  const g = useGame();
  const world = g.world!;
  const c = g.injuryCase(p);
  if (c === null || world.players.injuryDaysLeft[p] <= 0) return null;
  if (c.decided) {
    return (
      <div className="treat-done">
        <Icon name="check" size={13} /> {TREATMENT_NAMES[c.treatment]}
        <span className="paper-muted">, back {g.longDateLabel(world.day + world.players.injuryDaysLeft[p])}</span>
      </div>
    );
  }
  const weeks = treatmentWeeks(world, p);
  const club = world.clubs[world.players.clubId[p]];
  const risk = Math.round(relapseChance(world, club, c.days) * 100);
  const options: Array<[Treatment, string]> = [
    ['rush', `About ${weeks.rush} wk. Not fully fit, and a ${risk}% chance he breaks down again in each match for five weeks.`],
    ['normal', `About ${weeks.normal} wk. Back short of match fitness.`],
    ['rest', `About ${weeks.rest} wk. Back fit, with no risk of it going again.`],
  ];
  return (
    <div className="treat">
      <div className="paper-label">How do you want him treated?</div>
      <div className="treat-options">
        {options.map(([t, what]) => (
          <button key={t} className={`treat-option ${t}`} onClick={() => g.chooseTreatment(p, t)}>
            <b>{TREATMENT_NAMES[t]}</b>
            <span>{what}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The scouts' plan for the match: each instruction as it is and as they would have it, and why — and the button to put it in. */
function GamePlanSheet({ oppId, fixtureId }: { oppId: number; fixtureId: number }): JSX.Element | null {
  const g = useGame();
  const world = g.world!;
  const club = g.club;
  // A national team's match is filed below zero: the plan is then the national team's, against a nation.
  const national = fixtureId < 0;
  const plan = national ? g.nationalGamePlan(oppId, fixtureId) : g.gamePlanAgainst(oppId);
  const played = national ? conferenceMatchFor(world, fixtureId)?.played : world.fixtures[fixtureId]?.played;
  const tactics = national ? g.nationalTactics() : club?.tactics;
  const ownerId = national ? -1 - userNation(world) : club?.id;
  if (tactics == null || plan === null || played === undefined) return null;
  const t = tactics;
  const name = (opts: ReadonlyArray<readonly [number, string]>, v: number): string => opts.find(([x]) => x === v)?.[1] ?? '—';
  const now = (what: 'serve' | 'serveTarget' | 'block' | 'shape'): string => {
    if (what === 'serve') return name(SERVE_OPTIONS, t.serve);
    const key = what === 'serveTarget' ? 'serveTarget' : what === 'block' ? 'blockAssignment' : 'defensiveShape';
    const values = new Set(t.rotations.map((r) => r[key]));
    if (values.size > 1) return 'Varies by rotation';
    const v = t.rotations[0][key];
    return name(what === 'serveTarget' ? SERVE_TARGET_OPTIONS : what === 'block' ? BLOCK_OPTIONS : SHAPE_OPTIONS, v);
  };
  const LABEL = { serve: 'Serve', serveTarget: 'Serve at', block: 'Block', shape: 'Defence' } as const;
  const to = (what: 'serve' | 'serveTarget' | 'block' | 'shape', v: number): string =>
    name(what === 'serve' ? SERVE_OPTIONS : what === 'serveTarget' ? SERVE_TARGET_OPTIONS : what === 'block' ? BLOCK_OPTIONS : SHAPE_OPTIONS, v);
  const inPlace = followsPlan(t, plan);
  const canUndo = world.planUndo?.fixtureId === fixtureId && world.planUndo.clubId === ownerId;
  return (
    <div className="paper-report gameplan">
      <div className="paper-label">The scouts' plan</div>
      {plan.parts.map((part) => (
        <div key={part.what} className="gameplan-row">
          <b>{LABEL[part.what]}</b>
          <span className="gameplan-change">
            {now(part.what) === to(part.what, part.value)
              ? <><strong>{to(part.what, part.value)}</strong> <span className="gameplan-same">as now</span></>
              : <>{now(part.what)} → <strong>{to(part.what, part.value)}</strong></>}
          </span>
          <span className="gameplan-why">{part.why}</span>
        </div>
      ))}
      {!played && (
        <div className="gameplan-actions">
          {inPlace
            ? <span className="gameplan-done"><Icon name="check" size={13} /> The plan is in</span>
            : <button className="paper-btn" onClick={() => (national ? g.applyNationalGamePlan(oppId, fixtureId) : g.applyGamePlan(oppId, fixtureId))}>
              <Icon name="tactics" size={14} /> Apply to every rotation
            </button>}
          {canUndo && <button className="paper-btn" onClick={() => (national ? g.undoNationalGamePlan() : g.undoGamePlan())}><Icon name="back" size={14} /> Undo</button>}
        </div>
      )}
    </div>
  );
}

/** A staff report's tables: a player's name opens him, his club's opens the club. */
function ReportTables({ tables }: { tables: readonly ReportTable[] }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  return (
    <div className="paper-roundup">
      {tables.map((t, i) => (
        <div key={i} className="paper-report">
          <div className="paper-label">{t.label}</div>
          <table className="data-table paper-table report-table">
            <thead>
              <tr>{t.columns.map((c, j) => <th key={j}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {t.rows.map((r, k) => (
                <tr key={k} className={r.tone ?? ''}>
                  {r.cells.map((c, j) => (
                    <td key={j} className={typeof c === 'number' ? 'num' : ''}>
                      {j === 0 && r.p !== undefined ? <PlayerLink idx={r.p} />
                        : j === 1 && r.clubId !== undefined && world.clubs[r.clubId] !== undefined ? <ClubLink id={r.clubId} short />
                          : c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

/** One month of a loan, on its own. */
function LoanMonth({ label, stats: m, abilityChange }: { label: string; stats: LoanStats; abilityChange: number }): JSX.Element {
  const avg = m.apps > 0 ? m.ratingSum / m.apps : 0;
  const injured = m.clubMatches - fitMatches(m);
  return (
    <div className="paper-report">
      <div className="paper-label">{label}</div>
      <ReportRow k="Appearances">{m.apps} of {m.clubMatches} match{m.clubMatches === 1 ? '' : 'es'}</ReportRow>
      {injured > 0 && <ReportRow k="Missed injured" tone="bad">{injured} match{injured === 1 ? '' : 'es'}</ReportRow>}
      <ReportRow k="Average rating">{avg > 0 ? <RatingBadge value={avg} size="sm" /> : '—'}</ReportRow>
      <ReportRow k="Points">
        {m.points} · {m.kills} kills · {m.aces} aces · {m.blocks} blocks
      </ReportRow>
      {m.mvps > 0 && <ReportRow k="Player of the match">{m.mvps}</ReportRow>}
      <ReportRow k="Ability this month" tone={abilityChange > 0 ? 'good' : abilityChange < 0 ? 'bad' : undefined}>
        {abilityChange > 0 ? '+' : abilityChange < 0 ? '−' : ''}{Math.abs(abilityChange)}
      </ReportRow>
    </div>
  );
}
/** What each monthly honour is called. */
const AWARD_TITLES: Readonly<Record<MonthAward['kind'], string>> = {
  point: 'Point of the Month',
  play: 'Play of the Month',
  player: 'Player of the Month',
};

/** A monthly honour's shortlist: the winner on top, every point and play on it there to watch. */
function AwardSheet({ award: a }: { award: MonthAward }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const store = world.players;
  const label = AWARD_TITLES[a.kind];
  const comp = world.competitions[a.competitionId];
  const rank = (i: number): JSX.Element => (
    <span className={`award-rank${i === 0 ? ' first' : ''}`}>{i === 0 ? <Icon name="trophy" size={15} /> : i + 1}</span>
  );
  const clubTag = (clubId: number | undefined): JSX.Element | null => {
    const club = clubId !== undefined ? world.clubs[clubId] : undefined;
    return club !== undefined ? <span className="award-club"><ClubCrest club={club} size={14} /> {club.name}</span> : null;
  };

  return (
    <div className="paper-report award-sheet">
      <div className="paper-label">{label} · {a.month} · {comp?.name ?? 'League'}</div>
      {a.highlights?.map((h, i) => {
        const clubId = h.starTeam === 0 ? h.home : h.away;
        const what = describeHighlight(world, h);
        return (
          <div key={i} className={`award-row${i === 0 ? ' winner' : ''}${clubId === world.userClubId ? ' ours' : ''}`}>
            {rank(i)}
            <PlayerFace playerId={store.id[h.star]} name={store.fullName(h.star)} size={40} />
            <div className="award-main">
              <strong className="player-link" onClick={() => g.select(h.star)}>{store.fullName(h.star)}</strong>
              {clubTag(clubId)}
              <span className="award-desc">{what.charAt(0).toUpperCase() + what.slice(1)}.</span>
            </div>
            {(h.speed !== undefined && h.what !== 'block') || h.height !== undefined ? (
              <span className="award-speed">
                {h.speed !== undefined && h.what !== 'block' && <>{h.speed} km/h</>}
                {h.speed !== undefined && h.what !== 'block' && h.height !== undefined && <i> · </i>}
                {h.height !== undefined && <>{h.what === 'block' ? 'Block ' : ''}{h.height.toFixed(2)} m</>}
              </span>
            ) : <span />}
            <button className="paper-btn primary-dark award-watch" onClick={() => g.openReplay(h, `${label} · ${a.month}`)}>
              <Icon name="play" size={13} /> Watch
            </button>
          </div>
        );
      })}
      {a.players?.map((l, i) => (
        <div key={l.p} className={`award-row${i === 0 ? ' winner' : ''}${l.clubId === world.userClubId ? ' ours' : ''}`}>
          {rank(i)}
          <PlayerFace playerId={store.id[l.p]} name={store.fullName(l.p)} size={40} />
          <div className="award-main">
            <strong className="player-link" onClick={() => g.select(l.p)}>{store.fullName(l.p)}</strong>
            {clubTag(l.clubId)}
            <span className="award-desc">
              {POSITION_NAMES[store.position[l.p] as Position]} · {l.apps} matches · {l.points} points
            </span>
          </div>
          <RatingBadge value={l.avg} />
        </div>
      ))}
    </div>
  );
}

/** A league matchday: every result, and the table as it left it. */
function Roundup({ message: m }: { message: GameMessage }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const r = m.roundup!;
  const comp = world.competitions[r.competitionId];
  const fixtures = (comp?.fixtureIds ?? []).map((id) => world.fixtures[id]).filter((f) => f.round === r.round);
  const me = world.userClubId;

  return (
    <div className="paper-roundup">
      <div className="paper-report">
        <div className="paper-label">Results · {comp?.name ?? 'League'}</div>
        {fixtures.map((f) => {
          const home = world.clubs[f.home];
          const away = world.clubs[f.away];
          const homeWon = f.homeSets > f.awaySets;
          const ours = f.home === me || f.away === me;
          return (
            <div key={f.id} className={`paper-result${ours ? ' ours' : ''}`}>
              <span className={`paper-result-team${homeWon ? ' won' : ''}`}>
                {home !== undefined && <ClubCrest club={home} size={18} />} {home?.name ?? '—'}
              </span>
              <span className="paper-result-score">{f.played ? `${f.homeSets}–${f.awaySets}` : 'v'}</span>
              <span className={`paper-result-team right${f.played && !homeWon ? ' won' : ''}`}>
                {away?.name ?? '—'} {away !== undefined && <ClubCrest club={away} size={18} />}
              </span>
            </div>
          );
        })}
      </div>
      <div className="paper-report">
        <div className="paper-label">Table after matchday {r.round + 1}</div>
        <table className="paper-table">
          <thead>
            <tr><th className="num">#</th><th>Club</th><th className="num">P</th><th className="num">W</th><th className="num">L</th><th className="num">Pts</th></tr>
          </thead>
          <tbody>
            {r.table.map(([clubId, played, won, lost, points], i) => {
              const club = world.clubs[clubId];
              return (
                <tr key={clubId} className={clubId === me ? 'me' : ''}>
                  <td className="num">{i + 1}</td>
                  <td>{club !== undefined && <ClubCrest club={club} size={16} />} {club?.name ?? '—'}</td>
                  <td className="num">{played}</td>
                  <td className="num">{won}</td>
                  <td className="num">{lost}</td>
                  <td className="num"><b>{points}</b></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * A match preview: who the analysts and the fans think wins, every result's chance, both sides'
 * form, and the fans' calls — and, once it has been played, the result, who called it and what the
 * fans made of it.
 */
function PreviewSheet({ preview: pv }: { preview: MatchPreview }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const home = world.clubs[pv.home];
  const away = world.clubs[pv.away];
  const f = world.fixtures[pv.fixtureId];
  const played = f !== undefined && f.played;
  const [hk, ak] = clubMatchKits(home, away);
  const colour = (homeSide: boolean): string => (homeSide ? hk.shirt : ak.shirt);
  const top = Math.max(1, ...pv.results.map((r) => r.pct));
  const likeliest = pv.results.reduce((a, b) => (b.pct > a.pct ? b : a));
  const isFinal = (s: readonly [number, number]): boolean => played && s[0] === f.homeSets && s[1] === f.awaySets;
  const replies = played ? previewReplies(world, pv) : [];
  const called = played ? pv.comments.filter((c) => isFinal(c.call)).length : 0;
  const crest = (club: typeof home, size: number): JSX.Element | null => (club !== undefined ? <ClubCrest club={club} size={size} /> : null);
  const split = (homePct: number, label: string, title: string): JSX.Element => (
    <div className="pv-row" title={title}>
      <span>{label}</span>
      <b className="r">{homePct}%</b>
      <span className="pv-split">
        <i style={{ width: `${homePct}%`, background: colour(true) }} />
        <i style={{ width: `${100 - homePct}%`, background: colour(false) }} />
      </span>
      <b>{100 - homePct}%</b>
    </div>
  );

  let verdict = '';
  if (played) {
    const homeWon = f.homeSets > f.awaySets;
    const chance = homeWon ? pv.homeWin : 100 - pv.homeWin;
    const winner = homeWon ? home : away;
    verdict = chance < 35 ? `An upset: the analysts gave ${winner?.name ?? 'them'} ${chance}%.`
      : chance > 65 ? `As the analysts expected: ${chance}% for ${winner?.name ?? 'them'}.`
      : `The analysts had it close: ${chance}% for ${winner?.name ?? 'them'}.`;
  }

  return (
    <div className="pv">
      {played && (
        <div className="pv-final">
          <span className="pv-final-tag">Full time</span>
          <span className="pv-final-score">
            {crest(home, 22)} {home?.name} <b>{f.homeSets}–{f.awaySets}</b> {away?.name} {crest(away, 22)}
          </span>
          <small>{verdict}</small>
        </div>
      )}

      <div className="paper-report pv-odds">
        <div className="paper-label">Who wins?</div>
        <div className="pv-sides">
          <span className="pv-side">{crest(home, 30)}<span>{home?.name ?? '—'}</span></span>
          <span className="pv-v">v</span>
          <span className="pv-side right"><span>{away?.name ?? '—'}</span>{crest(away, 30)}</span>
        </div>
        {split(pv.homeWin, 'Analysts', `The match played ${400} times over: ${home?.name} win ${pv.homeWin}%, ${away?.name} ${100 - pv.homeWin}%`)}
        {split(pv.poll, "Fans' poll", `Of the fans who voted, ${pv.poll}% back ${home?.name}`)}
        <div className="pv-row pv-form">
          <span>Form</span>
          <span className="pv-chips">{pv.form[0].length > 0 ? pv.form[0].map((w, i) => <i key={i} className={w ? 'w' : 'l'}>{w ? 'W' : 'L'}</i>) : <em>—</em>}</span>
          <span />
          <span className="pv-chips right">{pv.form[1].length > 0 ? pv.form[1].map((w, i) => <i key={i} className={w ? 'w' : 'l'}>{w ? 'W' : 'L'}</i>) : <em>—</em>}</span>
        </div>
      </div>

      <HeadToHeadPanel a={pv.home} b={pv.away} limit={3} />

      <div className="paper-report pv-results">
        <div className="paper-label">Every result</div>
        {pv.results.map((r) => {
          const homeWon = r.score[0] > r.score[1];
          const final = isFinal(r.score);
          return (
            <div key={`${r.score[0]}-${r.score[1]}`} className={`pv-result${final ? ' final' : ''}`}
              title={`${homeWon ? home?.name : away?.name} win ${Math.max(...r.score)}-${Math.min(...r.score)}: ${r.pct}%`}>
              <span className="pv-result-score">{crest(homeWon ? home : away, 16)} {r.score[0]}–{r.score[1]}</span>
              <span className="pv-result-track"><i style={{ width: `${(r.pct / top) * 100}%`, background: colour(homeWon) }} /></span>
              <b>{r.pct}%</b>
              <em>{final ? 'Final' : r === likeliest && !played ? 'Likeliest' : ''}</em>
            </div>
          );
        })}
      </div>

      <section className="pv-fans">
        <header className="pv-fans-head">
          What the fans say
          <span>{played ? (called > 0 ? `${called} called it` : 'Nobody called it') : `${pv.comments.length} calls`}</span>
        </header>
        {pv.comments.map((c, i) => (
          <PreviewFan key={i} comment={c} pv={pv}>
            <span className={`pv-call${played ? (isFinal(c.call) ? ' hit' : ' miss') : ''}`} title="The score called">
              {played && isFinal(c.call) ? <><Icon name="check" size={12} /> Called it</> : <>{crest(home, 14)} {c.call[0]}–{c.call[1]} {crest(away, 14)}</>}
            </span>
          </PreviewFan>
        ))}
        {replies.length > 0 && (
          <>
            <header className="pv-fans-head after">After the final whistle <span>{replies.length} comments</span></header>
            {replies.map((c, i) => <PreviewFan key={i} comment={c} pv={pv} />)}
          </>
        )}
      </section>
    </div>
  );
}

/** One fan's say, under a preview. */
function PreviewFan({ comment: c, pv, children }: { comment: FanComment; pv: MatchPreview; children?: ReactNode }): JSX.Element {
  const g = useGame();
  const clubs = g.world!.clubs;
  const club = c.clubId !== undefined ? clubs[c.clubId] : undefined;
  const other = club !== undefined ? clubs[club.id === pv.home ? pv.away : pv.home] : undefined;
  return (
    <div className={`pv-fan mood-${c.mood}`}>
      <span className="pv-fan-badge">
        {club !== undefined ? <ClubCrest club={club} size={26} /> : c.nation !== undefined ? <Flag nation={c.nation} /> : <Icon name="user" size={16} />}
      </span>
      <div className="pv-fan-main">
        <div className="pv-fan-top">
          <b>{c.handle}</b>
          <span>{club !== undefined ? `${other !== undefined ? fanNameIn(club, other) : club.name} fan` : 'Neutral'}</span>
          {children}
        </div>
        <p>{c.text}</p>
      </div>
      <span className="pv-fan-likes" title={`${c.likes} likes`}>
        <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
          <path fill="currentColor" d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.2 4.3 2.4.7-1.2 2.2-2.4 4.3-2.4 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" />
        </svg>
        {c.likes}
      </span>
    </div>
  );
}

/** An approach for one of the staff: let them talk to him for what they offer, ask for more, or keep him. */
function StaffApproachActions({ id, fee }: { id: number; fee: number }): JSX.Element {
  const g = useGame();
  const [ask, setAsk] = useState(Math.round(fee * 1.3 / 1000) * 1000);
  return (
    <span className="staff-approach-actions">
      <button className="paper-btn primary-dark" onClick={() => g.answerStaffApproach(id, true)}>Let him go, {money(fee)}</button>
      <span className="staff-approach-ask">
        <MoneyInput value={ask} onChange={setAsk} min={fee} />
        <button className="paper-btn" onClick={() => g.counterStaffApproach(id, ask)}>Ask for more</button>
      </span>
      <button className="paper-btn" onClick={() => g.answerStaffApproach(id, false)}>Not for sale</button>
    </span>
  );
}

/** The buttons along the foot of a message — whatever it lets the manager do next. */
function MessageActions({ message: m }: { message: GameMessage }): JSX.Element | null {
  const g = useGame();
  const world = g.world!;
  const store = world.players;
  const cat = messageCategory(m);
  const out: JSX.Element[] = [];
  const p = m.playerIdx;

  // Deadline day: the day as it unfolds, on its own screen.
  if (m.deadlineDay === true && g.deadlineToday() !== undefined) {
    out.push(<button key="deadline" className="paper-btn primary-dark" onClick={() => g.go('deadline')}>Open Deadline Day</button>);
  }
  // A staff meeting's scouting mission report, or an agent's client: the shortlist and the profile.
  if (m.subject.startsWith('Scouting mission:') && (m.tables?.length ?? 0) > 0) {
    out.push(<button key="shortlist" className="paper-btn" onClick={() => g.go('shortlist')}>Open the shortlist</button>);
  }

  // Another club wants one of the staff: let them talk to him, ask for more, or keep him — and maybe give him a new deal.
  const approach = m.staffApproachId !== undefined ? world.staffApproaches?.find((a) => a.id === m.staffApproachId) : undefined;
  if (approach !== undefined && approach.status === 'open') {
    out.push(<StaffApproachActions key="approach" id={approach.id} fee={approach.fee} />);
  } else if (approach !== undefined) {
    out.push(
      <span key="answered" className="paper-note">
        {{
          countered: 'Your asking price is with them.', deciding: 'Agreed, he is deciding.', accepted: 'He has gone.',
          rejected: 'You kept him.', declined: 'He chose to stay.', expired: 'The approach lapsed.', open: '',
        }[approach.status]}
      </span>,
    );
  }
  // Club life: a decision, with its answers.
  const clubEvent = m.clubEventId !== undefined ? world.clubEvents?.list.find((e) => e.id === m.clubEventId) : undefined;
  if (clubEvent !== undefined) {
    if (clubEvent.choice === undefined && clubEvent.expires >= world.day) {
      EVENT_CHOICES[clubEvent.kind].forEach((c, i) => {
        out.push(<button key={`ev-${c.id}`} className={`paper-btn${i === 0 ? ' primary-dark' : ''}`} title={c.hint} onClick={() => g.answerClubEvent(clubEvent.id, c.id)}>{c.label}</button>);
      });
    } else if (clubEvent.outcome !== undefined) {
      out.push(<span key="ev-done" className="paper-note">{clubEvent.outcome}</span>);
    }
  }
  // A rival coach's words before a big match: the reply.
  if (m.mindGameOf !== undefined) {
    const mg = world.mindGames?.find((x) => x.fixtureId === m.mindGameOf);
    if (mg !== undefined && mg.reply === undefined && world.fixtures[mg.fixtureId]?.played !== true) {
      for (const r of MIND_GAME_REPLIES) {
        out.push(<button key={`mg-${r.id}`} className={`paper-btn${r.id === 'fire' ? ' primary-dark' : ''}`} title={`${r.line}, ${r.hint}`} onClick={() => g.answerMindGame(mg.fixtureId, r.id)}>{r.name}</button>);
      }
    } else if (mg?.reply !== undefined) {
      out.push(<span key="mg-done" className="paper-note">You replied: {MIND_GAME_REPLIES.find((r) => r.id === mg.reply)?.name.toLowerCase()}.</span>);
    }
  }
  // A player who wants a word about a move the club blocked: call him in.
  if (m.moveTalkOf !== undefined) {
    const mp = m.moveTalkOf;
    out.push(g.moveGrievance(mp) !== undefined
      ? <button key="move-talk" className="paper-btn primary-dark" onClick={() => g.openPlayerTalk(mp)}><Icon name="press" size={15} /> Talk to him</button>
      : <span key="move-talk" className="paper-note">You have had your word with him.</span>);
  }
  // A player asking to leave: let him go, promise him games, or keep him.
  const request = m.transferRequestOf !== undefined ? world.transferRequests?.[m.transferRequestOf] : undefined;
  if (m.transferRequestOf !== undefined && request !== undefined) {
    const rp = m.transferRequestOf;
    if (request.status === 'open') {
      out.push(
        <button key="req-list" className="paper-btn primary-dark" onClick={() => g.answerTransferRequest(rp, 'list')}>Put him on the list</button>,
        <button key="req-promise" className="paper-btn" onClick={() => g.answerTransferRequest(rp, 'promise')}>Promise him games</button>,
        <button key="req-refuse" className="paper-btn" onClick={() => g.answerTransferRequest(rp, 'refuse')}>He is staying</button>,
      );
    } else {
      out.push(<span key="req-done" className="paper-note">{request.status === 'listed' ? 'He is on the list.' : request.status === 'promised' ? 'You promised him games.' : 'You told him he is staying.'}</span>);
    }
  }
  if (m.sponsorOffers === true) {
    out.push(<button key="sponsor" className="paper-btn primary-dark" onClick={() => g.go('commercial')}><Icon name="contract" size={15} /> See the offers</button>);
  }
  const staffTalks = m.staffTalksId !== undefined ? world.staffNegotiations?.find((t) => t.id === m.staffTalksId) : undefined;
  if (staffTalks !== undefined) {
    out.push(
      <button key="staff-talks" className="paper-btn primary-dark" onClick={() => g.openStaffTalksView(staffTalks.id)}>
        <Icon name="contract" size={15} /> {staffTalks.pending !== null ? 'View talks' : 'Continue talks'}
      </button>,
    );
  } else if (m.staffId !== undefined) {
    const s = world.staff[m.staffId];
    out.push(s !== undefined && s.clubId === world.userClubId
      ? <button key="staff" className="paper-btn" onClick={() => g.openStaffTalks(s.id)}><Icon name="contract" size={15} /> Offer a new contract</button>
      : <button key="staff" className="paper-btn" onClick={() => g.go('staff')}><Icon name="staff" size={15} /> Staff</button>);
  }

  const session = m.interviewId !== undefined ? world.pendingInterviews.find((s) => s.id === m.interviewId) : undefined;
  if (session !== undefined) {
    if (session.currentIndex === 0 && !session.finished) {
      out.push(
        <button key="attend" className="paper-btn primary-dark" onClick={() => g.openInterview(session.id)}>
          <Icon name="press" size={15} /> Attend press conference
        </button>,
        <button key="decline" className="paper-btn" onClick={() => g.declineInterview(session.id)}>Decline interview</button>,
      );
    } else {
      out.push(
        <button key="resume" className="paper-btn primary-dark" onClick={() => g.openInterview(session.id)}>
          {session.finished ? 'View summary' : 'Resume conference'}
        </button>,
      );
    }
  }

  const nationalOffer = m.nationalOffer !== undefined
    ? world.internationals?.offers.find((o) => o.id === m.nationalOffer!.id)
    : undefined;
  if (nationalOffer !== undefined) {
    out.push(
      <button key="accept-nation" className="paper-btn primary-dark" onClick={() => g.acceptNationalOffer(nationalOffer.id)}>
        <Icon name="check" size={15} /> Accept job
      </button>,
      <NegotiateNationalOffer key="talks-nation" offer={nationalOffer} />,
      <button key="decline-nation" className="paper-btn" onClick={() => g.declineNationalOffer(nationalOffer.id)}>Decline</button>,
    );
  }

  if (m.callUpRequestId !== undefined && (world.under21?.requests ?? []).some((r) => r.id === m.callUpRequestId)) {
    out.push(
      <button key="callup-yes" className="paper-btn primary-dark" onClick={() => g.answerCallUp(m.callUpRequestId!, true)}>
        <Icon name="check" size={15} /> Let him go up
      </button>,
      <button key="callup-no" className="paper-btn" onClick={() => g.answerCallUp(m.callUpRequestId!, false)}>Keep him</button>,
    );
  }

  if (m.matchCallId !== undefined && (world.under21?.matchCalls ?? []).some((c) => c.id === m.matchCallId && !c.answered && c.day >= world.day)) {
    out.push(
      <button key="matchcall-yes" className="paper-btn primary-dark" onClick={() => g.answerMatchCall(m.matchCallId!, true)}>
        <Icon name="check" size={15} /> Let them play
      </button>,
      <button key="matchcall-no" className="paper-btn" onClick={() => g.answerMatchCall(m.matchCallId!, false)}>Keep them</button>,
    );
  }

  const cupInvite = m.cupInviteId !== undefined
    ? world.preseasonCups?.invites.find((i) => i.id === m.cupInviteId && i.answered === undefined && i.expiresOn >= world.day)
    : undefined;
  if (cupInvite !== undefined) {
    out.push(
      <button key="accept-cup" className="paper-btn primary-dark" onClick={() => g.answerCupInvite(cupInvite.id, true)}>
        <Icon name="check" size={15} /> Accept invitation
      </button>,
      <button key="decline-cup" className="paper-btn" onClick={() => g.answerCupInvite(cupInvite.id, false)}>Decline</button>,
    );
  }
  if (m.cupInviteId !== undefined) {
    out.push(
      <button key="cups" className="paper-btn" onClick={() => g.openCupsDialog()}>
        <Icon name="calendar" size={15} /> Tournaments
      </button>,
    );
  }

  if (m.positionLearnt !== undefined && p !== undefined && store.clubId[p] === world.userClubId
    && g.learntPositions(p).includes(m.positionLearnt as Position)) {
    out.push(
      <button key="make-main" className="paper-btn primary-dark" onClick={() => g.makeMainPosition(p, m.positionLearnt as Position)}>
        <Icon name="check" size={15} /> Make main position
      </button>,
    );
  }

  if (m.contractOfferId !== undefined && world.career.contractOffer?.id === m.contractOfferId) {
    out.push(
      <button key="sign" className="paper-btn primary-dark" onClick={() => g.acceptContractOffer()}>
        <Icon name="check" size={15} /> Sign contract
      </button>,
      <button key="decline-contract" className="paper-btn" onClick={() => g.declineContractOffer()}>Decline</button>,
    );
  }

  const jobOffer = m.jobOfferId !== undefined ? world.career.offers.find((o) => o.id === m.jobOfferId) : undefined;
  if (jobOffer !== undefined) {
    const busy = g.processing || g.matchday !== null || g.postMatch !== null;
    out.push(
      <button key="accept-job" className="paper-btn primary-dark" disabled={busy} onClick={() => g.acceptJobOffer(jobOffer.id)}>
        <Icon name="check" size={15} /> Accept job
      </button>,
      <button key="decline-job" className="paper-btn" onClick={() => g.declineJobOffer(jobOffer.id)}>Decline</button>,
    );
  }
  if (cat === 'career' && m.clubId !== undefined && world.clubs[m.clubId] !== undefined) {
    out.push(<button key="club" className="paper-btn" onClick={() => g.selectClub(m.clubId!)}>View club</button>);
  }
  if (cat === 'career' && jobOffer === undefined && g.unemployed) {
    out.push(<button key="jobs" className="paper-btn" onClick={() => g.go('jobs')}>Job Centre</button>);
  }
  if (m.intl !== undefined && world.internationals?.tournaments.some((t) => t.id === m.intl!.tournamentId)) {
    out.push(
      <button key="tournament" className="paper-btn" onClick={() => g.openTournament(m.intl!.tournamentId)}>
        <Icon name="trophy" size={15} /> View tournament
      </button>,
    );
  }

  if (m.offerId !== undefined && world.incomingOffers.some((o) => o.id === m.offerId)) {
    out.push(
      <button key="offer" className="paper-btn primary-dark" onClick={() => g.openOffer(m.offerId!)}>
        <Icon name="offer" size={15} /> Review offer
      </button>,
    );
  }

  const talks = m.talksId !== undefined ? world.talks.find((t) => t.id === m.talksId) : undefined;
  if (talks !== undefined) {
    out.push(
      <button key="talks" className="paper-btn primary-dark" onClick={() => g.openTalksView(talks.id)}>
        <Icon name="transfers" size={15} /> {talks.pending !== null ? 'View talks' : 'Continue talks'}
      </button>,
    );
  }

  // Only while his contract is still running out — not after he has re-signed.
  const contractTalk = cat === 'contract' && p !== undefined && store.clubId[p] === world.userClubId && m.retirementOf === undefined &&
    contractEndSeason(store.contractUntil[p]) <= world.season && talks === undefined;
  // An under-21 side's player at the age limit: the first team's to sign, or to let go.
  const u21Call = m.under21Contract === true && p !== undefined && under21RenewalIsMine(world, p) && talks === undefined;
  if ((contractTalk || u21Call) && p !== undefined) {
    out.push(
      <button key="renew" className="paper-btn primary-dark" onClick={() => g.startRenewal(p)}>
        <Icon name="contract" size={15} /> Open contract talks
      </button>,
    );
  }
  if (u21Call && p !== undefined && !releasedByManager(world, p)) {
    out.push(
      <button key="letgo" className="paper-btn" onClick={() => g.letUnder21PlayerGo(p)}>
        Let him go
      </button>,
    );
  }

  if (cat === 'task' && p !== undefined && out.length === 0) {
    out.push(
      <button key="scout" className="paper-btn primary-dark" onClick={() => g.focusScouting(p)}>
        <Icon name="scouting" size={15} /> Open scouting report
      </button>,
    );
  }

  // One of ours out on loan: have his matches there compiled, as often as you like.
  const lentOut = p !== undefined ? world.loans.find((l) => l.playerIdx === p && l.parentClubId === world.userClubId) : undefined;
  if ((m.loanOut === true || m.loanReport !== undefined) && lentOut !== undefined && p !== undefined) {
    out.push(
      <button key="compile" className="paper-btn primary-dark" onClick={() => g.compileLoanMatches(p)}>
        <Icon name="stats" size={15} /> {m.loanReport !== undefined ? 'Compile again' : 'Compile matches'}
      </button>,
    );
  }
  // Playing too little: have a word with his coach.
  if ((m.loanOut === true || m.loanReport !== undefined) && lentOut !== undefined && p !== undefined &&
    coachTalkBlock(world, p) === null) {
    out.push(
      <button key="coach" className="paper-btn" onClick={() => g.openCoachTalk(p)}>
        <Icon name="press" size={15} /> Talk to the coach
      </button>,
    );
  }
  // A loan club short-changing him on games: he can be brought home.
  if (m.loanRecall === true && p !== undefined && canRecall(world, p)) {
    out.push(
      <button key="recall" className="paper-btn" onClick={() => g.recallFromLoan(p)}>
        <Icon name="back" size={15} /> Recall from loan
      </button>,
    );
  }

  if (m.roundup !== undefined) {
    out.push(<button key="table" className="paper-btn primary-dark" onClick={() => g.go('table')}>Full table</button>);
  }
  const compId = m.competitionReview?.competitionId ?? m.teamOfSeason?.competitionId
    ?? (typeof m.awardsNight?.scope === 'number' ? m.awardsNight.scope : undefined);
  if (compId !== undefined) {
    out.push(<button key="comp" className="paper-btn primary-dark" onClick={() => g.openCompetition(compId)}>Open the competition</button>);
  }
  const winner = m.award?.highlights?.[0];
  if (m.award !== undefined && winner !== undefined) {
    out.push(
      <button key="watch" className="paper-btn primary-dark" onClick={() => g.openReplay(winner, `${AWARD_TITLES[m.award!.kind]} · ${m.award!.month}`)}>
        <Icon name="play" size={15} /> Watch the {m.award.kind === 'point' ? 'point' : 'play'}
      </button>,
    );
  }
  if (m.statement !== undefined) {
    out.push(<button key="books" className="paper-btn primary-dark" onClick={() => g.go('finances')}>View finances</button>);
  }

  // Our own players honoured: call them in and say well done — one, or the group together.
  const honoured = g.honouredBy(m.id);
  if (honoured.length > 0) {
    const done = g.congratulationBlockFor(m.id) !== null;
    out.push(
      <button key="congrats" className="paper-btn primary-dark" disabled={done} onClick={() => g.congratulate(m.id)}
        title={honoured.map((x) => store.fullName(x)).join(', ')}>
        <Icon name={done ? 'check' : 'star'} size={15} />{' '}
        {done ? 'Congratulated' : honoured.length === 1 ? `Congratulate ${store.shortName(honoured[0])}` : `Congratulate the ${honoured.length} players`}
      </button>,
    );
  }
  if (p !== undefined && store.isActive(p)) {
    out.push(<button key="player" className="paper-btn" onClick={() => g.select(p)}>View player</button>);
  }
  return out.length > 0 ? <div className="paper-actions">{out}</div> : null;
}
