import { formerPlayer } from '../backgroundEditor.tsx';
import { InterestButton } from '../nationCoach.tsx';
import { listPage, useListPages, tierName } from '../components.tsx';
import { nationalContractAskBlock, nationalCoachName, nationName, rankingFor } from '../../engine/world/internationals.ts';
import { baseNation, sideAge, type YouthAge } from '../../engine/world/sides.ts';
import { useMemo, useState, type JSX } from 'react';
import type { Club } from '../../engine/model/club.ts';
import {
  applicationBlock, boardMood, contractAskBlock, contractEndYear, contractTerms, currentJob, headCoachOf, hiringChance,
  interestBlock, interestChance, lastJobEnded, vacancyAt, type JobExit,
} from '../../engine/world/career.ts';
import { ordinal } from '../../engine/world/inbox.ts';
import {
  nationalHiringChance, nationalRecord, nextTournamentFor, worldRanking,
} from '../../engine/world/internationals.ts';
import type { World } from '../../engine/world/world.ts';
import { NATIONS, type Confederation } from '../../engine/world/nations.ts';
import {
  Bar, Card, ClubCrest, clubThemeStyle, Empty, Flag, KV, managerPhotoUrl, money, PersonFace, Segmented, StarMeter,
} from '../components.tsx';
import { StaffRole } from '../../engine/model/staff.ts';
import { AccoladeList, AllHonoursButton, HonourList, honourOf, type Honour } from '../honours.tsx';
import { coachAccolades } from '../../engine/world/accolades.ts';
import { StaffSheet, TeamStyle } from './CoachProfile.tsx';
import { Icon } from '../icons.tsx';
import { WatchLiveMenu } from '../watchLive.tsx';
import { useGame } from '../state.ts';
import { EditLookDialog } from '../lookEditor.tsx';
import { ManagerPortraitButton } from '../portraitEditor.tsx';
import { InterviewDialog } from './Insights.tsx';
import { clubKit } from '../kits.ts';
import { Dropdown } from '../dropdown.tsx';

const EXIT_LABEL: Readonly<Record<JobExit, string>> = {
  resigned: 'Resigned',
  sacked: 'Sacked',
  moved: 'Moved on',
  expired: 'Contract expired',
};

const CONTINENTS: ReadonlyArray<readonly [Confederation | 'all', string]> = [
  ['all', 'All continents'],
  ['CEV', 'Europe'],
  ['CSV', 'South America'],
  ['NORCECA', 'North & Central America'],
  ['AVC', 'Asia & Oceania'],
  ['CAVB', 'Africa'],
];

/** How keen a club is likely to be, in the words an agent would use. */
function interestOf(chance: number): { label: string; cls: 'good' | 'warn' | 'bad' } {
  if (chance >= 0.65) return { label: 'Strong', cls: 'good' };
  if (chance >= 0.4) return { label: 'Good', cls: 'good' };
  if (chance >= 0.2) return { label: 'Slim', cls: 'warn' };
  return { label: 'Unlikely', cls: 'bad' };
}

function moodClass(confidence: number): string {
  if (confidence >= 60) return 'good';
  if (confidence >= 45) return '';
  if (confidence >= 35) return 'warn';
  return 'bad';
}

// ---- Shared pieces ---------------------------------------------------------------

/** Jobs on the table, each with its answer buttons. */
function OffersList(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const busy = g.processing || g.matchday !== null || g.postMatch !== null;
  const offers = world.career.offers;
  if (offers.length === 0) return <Empty>No club has offered you a job.</Empty>;
  return (
    <div className="job-list">
      {offers.map((o) => {
        const c = world.clubs[o.clubId];
        if (c === undefined) return null;
        return (
          <div className="job-item" key={o.id}>
            <ClubCrest club={c} size={34} />
            <div className="job-item-main">
              <strong className="player-link" onClick={() => g.selectClub(c.id)}>{c.name}</strong>
              <span className="faint">{world.competitions[c.leagueId]?.name ?? tierName(c.tier)} · until {g.dateLabelForDay(o.expiresOn)}</span>
              {o.contract !== undefined && <span className="faint">{contractTerms(world, o.contract)}</span>}
            </div>
            <div className="job-item-actions">
              <button className="primary sm" disabled={busy} onClick={() => g.acceptJobOffer(o.id)}>Accept</button>
              <button className="sm" onClick={() => g.declineJobOffer(o.id)}>Decline</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Applications waiting on an answer. */
function ApplicationsList(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const apps = world.career.applications;
  if (apps.length === 0) return <Empty>No applications waiting on an answer.</Empty>;
  return (
    <div className="job-list">
      {apps.map((a) => {
        const c = world.clubs[a.clubId];
        if (c === undefined) return null;
        return (
          <div className="job-item" key={a.clubId}>
            <ClubCrest club={c} size={30} />
            <div className="job-item-main">
              <strong className="player-link" onClick={() => g.selectClub(c.id)}>{c.name}</strong>
              <span className="faint">Answer by {g.dateLabelForDay(a.answerOn)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** What the user can do about one vacancy: apply, or where things stand. */
export function VacancyAction({ club }: { club: Club }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const career = world.career;
  if (career.offers.some((o) => o.clubId === club.id)) {
    return <button className="sm" onClick={() => g.go('career')}>Offer received</button>;
  }
  const app = career.applications.find((a) => a.clubId === club.id);
  if (app !== undefined) return <span className="faint">{app.speculative === true ? 'Approached' : 'Applied'}</span>;
  const problem = interestBlock(world, club.id);
  if (problem !== null) return <span className="faint" title={problem}>Unavailable</span>;
  return <ApplyButton club={club} approach={vacancyAt(world, club.id) === undefined} />;
}

/** Apply — or, at a club with a coach in post, make your interest known. The board sits down with you first. */
function ApplyButton({ club, approach = false }: { club: Club; approach?: boolean }): JSX.Element {
  const [interview, setInterview] = useState(false);
  return (
    <>
      <button
        className={approach ? 'sm' : 'primary sm'}
        onClick={() => setInterview(true)}
        title={approach
          ? 'The club has a head coach: tell the board you want the job. It offers it only if it is ready to make a change'
          : 'An interview with the board, then your application'}
      >
        {approach ? 'Approach' : 'Apply'}
      </button>
      {interview && <InterviewDialog club={club} onClose={() => setInterview(false)} />}
    </>
  );
}

/** One spell in a job — at a club or at the head of a nation — as the history lists it. */
interface Spell {
  key: string;
  club?: Club;
  nation?: number;
  from: number;
  to: number;
  won: number;
  lost: number;
  trophies: number;
  /** How it ended; null while it lasts. */
  exit: string | null;
  sacked: boolean;
}

/** Every job the manager has held, clubs and nations together, most recent first. */
function careerSpells(world: World): Spell[] {
  const clubs = world.career.jobs.map((j): Spell => ({
    key: `c${j.clubId}-${j.startDay}`, club: world.clubs[j.clubId], from: j.startDay, to: j.endDay,
    won: j.won, lost: j.lost, trophies: j.trophies.length,
    exit: j.exit === null ? null : EXIT_LABEL[j.exit], sacked: j.exit === 'sacked',
  }));
  const nations = (world.career.nationalJobs ?? []).map((j): Spell => {
    const r = nationalRecord(world, j.nation, j.startDay, j.endDay);
    return {
      key: `n${j.nation}-${j.startDay}`, nation: j.nation, from: j.startDay, to: j.endDay,
      won: r.won, lost: r.lost, trophies: r.titles.length,
      exit: j.endDay < 0 ? null : j.exit === 'sacked' ? 'Sacked' : 'Resigned', sacked: j.exit === 'sacked',
    };
  });
  return [...clubs, ...nations].sort((a, b) => b.from - a.from || (a.to < 0 ? -1 : 1));
}

/** The titles the manager won in charge of his nations. */
function nationalTitles(world: World): Honour[] {
  return (world.career.nationalJobs ?? [])
    .flatMap((j) => nationalRecord(world, j.nation, j.startDay, j.endDay).titles
      .map((t) => honourOf(world, t.competitionId, t.year, NATIONS[baseNation(j.nation)]?.code, { nation: j.nation })))
    .filter((h): h is Honour => h !== null);
}

/** Every club and nation the manager has coached, most recent first. */
function HistoryTable({ limit }: { limit?: number }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const spells = careerSpells(world).slice(0, limit);
  if (spells.length === 0) return <Empty>No jobs yet.</Empty>;
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            <th>Team</th>
            <th>From</th>
            <th>To</th>
            <th className="num">W</th>
            <th className="num">L</th>
            <th className="num">Win %</th>
            <th className="num">Trophies</th>
            <th>Left</th>
          </tr>
        </thead>
        <tbody>
          {spells.map((s) => {
            const n = s.won + s.lost;
            const open = (): void => {
              if (s.club !== undefined) g.selectClub(s.club.id);
              else if (s.nation !== undefined) g.selectNation(s.nation);
            };
            return (
              <tr key={s.key} className="clickable" onClick={open}>
                <td>
                  <span className="name-cell">
                    {s.club !== undefined && <><ClubCrest club={s.club} size={22} /><span className="strong">{s.club.name}</span></>}
                    {s.nation !== undefined && (
                      <>
                        <Flag nation={s.nation} />
                        <span className="strong">{nationName(s.nation) ?? '—'}</span>
                        <span className="role-tag national">National team</span>
                      </>
                    )}
                  </span>
                </td>
                <td className="dim">{g.dateLabelForDay(s.from)}</td>
                <td className="dim">{s.to < 0 ? 'Present' : g.dateLabelForDay(s.to)}</td>
                <td className="num">{s.won}</td>
                <td className="num">{s.lost}</td>
                <td className="num dim">{n === 0 ? '—' : `${Math.round((s.won / n) * 100)}%`}</td>
                <td className={`num${s.trophies > 0 ? ' gold-text' : ' dim'}`}>{s.trophies}</td>
                <td>
                  {s.exit === null
                    ? <span className="your-club-tag">Current</span>
                    : <span className={s.sacked ? 'bad' : 'dim'}>{s.exit}</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Every club and nation the manager has coached, most recent first, as rows along the foot of his profile. */
function HistoryRows(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const spells = careerSpells(world);
  if (spells.length === 0) return <Empty>No jobs yet.</Empty>;
  return (
    <div className="cp-hist">
      {spells.map((s) => {
        const n = s.won + s.lost;
        const open = (): void => {
          if (s.club !== undefined) g.selectClub(s.club.id);
          else if (s.nation !== undefined) g.selectNation(s.nation);
        };
        return (
          <div key={s.key} className="cp-hist-row clickable" onClick={open}>
            <span className="dim">{g.dateLabelForDay(s.from)} – {s.to < 0 ? 'present' : g.dateLabelForDay(s.to)}</span>
            <span className="cp-hist-club">
              {s.club !== undefined && <><ClubCrest club={s.club} size={18} /> {s.club.name}</>}
              {s.nation !== undefined && <><Flag nation={s.nation} /> {nationName(s.nation) ?? '—'} <span className="role-tag national">National team</span></>}
            </span>
            <span className="dim">Head Coach · {s.won}W {s.lost}L{n > 0 ? ` (${Math.round((s.won / n) * 100)}%)` : ''}</span>
            <span className={s.trophies > 0 ? 'gold-text' : 'dim'}>{s.trophies > 0 ? `${s.trophies} trophies` : ''}</span>
            <span className={s.exit === null ? 'good' : s.sacked ? 'bad' : 'dim'}>{s.exit ?? 'Current'}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Every club and nation he has coached, in a window of its own: the History box only has room for a few. */
function AllHistoryButton({ owner }: { owner: string }): JSX.Element | null {
  const g = useGame();
  const [open, setOpen] = useState(false);
  const spells = careerSpells(g.world!);
  if (spells.length === 0) return null;
  const clubs = new Set(spells.filter((s) => s.club !== undefined).map((s) => s.club!.id)).size;
  const nations = new Set(spells.filter((s) => s.nation !== undefined).map((s) => s.nation)).size;
  const won = spells.reduce((n, s) => n + s.won, 0);
  const lost = spells.reduce((n, s) => n + s.lost, 0);
  return (
    <>
      <button className="sm cp-title-btn" onClick={() => setOpen(true)}>View all</button>
      {open && (
        <div className="hol-overlay" onClick={() => setOpen(false)}>
          <div className="hol-card hall-card cp-history-card" role="dialog" aria-label="Career history" onClick={(e) => e.stopPropagation()}>
            <header className="hol-top">
              <span className="hol-crumbs">{owner} <Icon name="chevronRight" size={12} /> <b>Career history</b></span>
              <button className="icon-btn" onClick={() => setOpen(false)} title="Close"><Icon name="close" size={16} /></button>
            </header>
            <h2 className="hol-title">Career History</h2>
            <p className="hol-sub">
              {clubs} {clubs === 1 ? 'club' : 'clubs'} · {nations} {nations === 1 ? 'national team' : 'national teams'} · {won}W {lost}L
            </p>
            <div className="hall-list" onClick={() => setOpen(false)}>
              <HistoryRows />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ---- Profile ---------------------------------------------------------------------

/**
 * The manager's own page, laid out as Football Manager lays out a member of staff — the same as any
 * coach's profile: who he is, his contract and his reputation along the top; the roles and his
 * attributes; the job he holds (and the door out of it), the offers on the table; and along the foot
 * every club and nation he has coached, and what he has won.
 */
export function CareerScreen(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const career = world.career;
  const m = world.manager;
  const name = `${m.firstName} ${m.lastName}`;
  const [editingLook, setEditingLook] = useState(false);
  const club = g.club;
  const jobs = career.jobs;
  const spells = careerSpells(world);
  const won = spells.reduce((s, j) => s + j.won, 0);
  const lost = spells.reduce((s, j) => s + j.lost, 0);
  const trophies = jobs.flatMap((j) => j.trophies.map((t) => ({ ...t, clubId: j.clubId })));
  const titles = nationalTitles(world);
  const honours = [
    ...trophies
      .map((t) => honourOf(
        world, t.competitionId, world.startYear + t.season + 1,
        new Set(jobs.map((j) => j.clubId)).size > 1 || titles.length > 0 ? world.clubs[t.clubId]?.shortName : undefined,
        { clubId: t.clubId },
      ))
      .filter((h): h is Honour => h !== null),
    ...titles,
  ];
  const accolades = coachAccolades(world, -1);
  const contract = currentJob(world)?.contract;
  const nationalTeam = career.nationalTeam;

  return (
    <div className="club-profile cp bureau-profile" data-pronouns="keep">
      {editingLook && (
        <EditLookDialog
          initial={m.look}
          women={m.gender === 'female'}
          kit={club !== null ? clubKit(club) : undefined}
          onSave={(look, portrait) => { g.setManagerLook(look, portrait); setEditingLook(false); }}
          onClose={() => setEditingLook(false)}
        />
      )}
      <header className="cp-head" style={club !== null ? clubThemeStyle(club) : undefined}>
        <span className="cp-photo profile-face">
          <PersonFace photoUrl={managerPhotoUrl(m)} name={name} size={58} />
          <ManagerPortraitButton name={name} current={m.customPortrait} fallback={managerPhotoUrl({ ...m, customPortrait: undefined })}
            onSave={(data) => g.setManagerPhoto(data)} />
        </span>
        <div className="cp-who">
          <h2>{name}</h2>
          <span>{world.year - m.birthYear} years old (born {m.birthYear})</span>
          <span><Flag nation={m.nation} /> {NATIONS[m.nation]?.name ?? '—'}</span>
          {formerPlayer(m.background) !== null && <span>{formerPlayer(m.background)}</span>}
        </div>
        <div className="cp-contract">
          {club !== null ? (
            <>
              <span className="cp-kicker">Contracted to <span className="club-link" onClick={() => g.selectClub(club.id)}><ClubCrest club={club} size={16} /> {club.name}</span></span>
              <b>Head Coach{nationalTeam !== undefined ? ` · ${nationName(nationalTeam) ?? ''} national team` : ''}</b>
              <span>{contract !== undefined ? `${money(contract.wage)} a season until 30 June ${contractEndYear(world, contract)}` : 'No contract on record'}</span>
            </>
          ) : nationalTeam !== undefined ? (
            <>
              <span className="cp-kicker">National team</span>
              <b><Flag nation={nationalTeam} /> {nationName(nationalTeam) ?? '—'}</b>
              <span>Head coach, no club job alongside it</span>
            </>
          ) : (
            <>
              <span className="cp-kicker">Out of work</span>
              <b>Free agent</b>
              <span>Since {g.dateLabelForDay(lastJobEnded(world))}</span>
            </>
          )}
        </div>
        <div className="cp-rep">
          <Icon name="star" size={18} />
          <span>
            <span className="cp-kicker">Reputation</span>
            <StarMeter value={career.reputation} max={10000} size={15} />
            <small>{career.reputation.toLocaleString()}</small>
          </span>
        </div>
        <div className="cp-actions">
          <button onClick={() => setEditingLook(true)} title="Change how you look on the touchline"><Icon name="user" size={14} /> Your look</button>
        </div>
      </header>

      <div className="bureau-profile-content">
      <div className="cp-body">
        {career.attributes !== undefined ? (
          <StaffSheet
            attributes={career.attributes}
            current={StaffRole.HeadCoach}
            record={[
              ['Clubs coached', new Set(jobs.map((j) => j.clubId)).size],
              ['Matches', won + lost],
              ['Won – lost', `${won}–${lost}`],
              ['Win rate', won + lost === 0 ? '—' : `${Math.round((won / (won + lost)) * 100)}%`],
              ['Trophies', <span className={honours.length > 0 ? 'gold-text' : ''}>{honours.length}</span>],
              ['Sackings', jobs.filter((j) => j.exit === 'sacked').length],
            ]}
            style={club !== null ? <TeamStyle tactics={club.tactics} /> : undefined}
          />
        ) : (
          <section className="cp-panel cp-noattrs"><Empty>No attributes on record for this career.</Empty></section>
        )}
        <div className="cp-side-stack">
          <CurrentJobCard />
          {/* Only when there is one: an empty card here was squeezed half out of the column. */}
          {career.offers.length > 0 && <Card title={`Job Offers (${career.offers.length})`} icon="offer"><OffersList /></Card>}
          {career.applications.length > 0 && (
            <Card title="Applications" icon="contract"><ApplicationsList /></Card>
          )}
        </div>
      </div>

      <div className="cp-foot">
        <section className="cp-panel cp-history">
          <div className="cp-title-row">
            <h3 className="cp-title"><Icon name="career" size={14} /> History</h3>
            <AllHistoryButton owner={name} />
          </div>
          <HistoryRows />
        </section>
        <section className="cp-panel cp-honours">
          <div className="cp-title-row">
            <h3 className="cp-title"><Icon name="trophy" size={14} /> Trophies ({honours.length})</h3>
            <AllHonoursButton owner={name} honours={honours} accolades={accolades} world={world} />
          </div>
          <div className="cp-honours-list">
            <HonourList honours={honours} empty="No trophies yet." />
            {accolades.length > 0 && <AccoladeList accolades={accolades} world={world} />}
          </div>
        </section>
      </div>
      </div>
    </div>
  );
}

/** The job he holds: how the board sees him, and the way out. */
function CurrentJobCard(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const club = g.club;
  const job = currentJob(world);
  const [confirming, setConfirming] = useState(false);
  const [view, setView] = useState<'club' | 'national'>('club');
  const busy = g.processing || g.matchday !== null || g.postMatch !== null;

  const nationalTeam = world.career.nationalTeam;
  if (club === null && nationalTeam !== undefined) {
    return (
      <Card title="Current Job" icon="world">
        <NationalJobBlock nation={nationalTeam} />
        <p className="career-note">No club job alongside it. Clubs looking for a head coach are listed in the Job Centre, apply, or wait for one to call.</p>
        <button className="primary block" onClick={() => g.go('jobs')}><Icon name="search" size={14} /> Job Centre</button>
      </Card>
    );
  }

  if (club === null) {
    return (
      <Card title="Current Job" icon="club">
        <p className="career-note">You are out of work. Clubs looking for a head coach are listed in the Job Centre, apply, or wait for one to call.</p>
        <button className="primary block" onClick={() => g.go('jobs')}><Icon name="search" size={14} /> Open the Job Centre</button>
      </Card>
    );
  }

  const conf = club.boardConfidence;
  if (nationalTeam !== undefined && view === 'national') {
    return (
      <Card title="Current Job" icon="world" actions={<JobTabs club={club.shortName} nation={nationalTeam} view={view} onView={setView} />}>
        <NationalJobBlock nation={nationalTeam} />
      </Card>
    );
  }
  return (
    <Card title="Current Job" icon="club" actions={nationalTeam !== undefined ? <JobTabs club={club.shortName} nation={nationalTeam} view={view} onView={setView} /> : undefined}>
      <div className="coach-row career-job-head">
        <ClubCrest club={club} size={40} />
        <div className="coach-row-text">
          <strong>{club.name}</strong>
          <span className="faint">{job !== undefined ? `Since ${g.dateLabelForDay(job.startDay)}` : 'Head coach'}</span>
        </div>
      </div>
      <KV k="Board confidence"><span className={moodClass(conf)}>{boardMood(conf)}</span></KV>
      <div className="career-meter"><Bar value={conf} wide /></div>
      <KV k="Board target">Finish {ordinal(club.boardExpectation)} or better</KV>
      {job !== undefined && <KV k="Record">{job.won}W {job.lost}L</KV>}
      {job?.contract !== undefined && <ContractBlock />}
      {!confirming ? (
        <button className="danger block career-resign" disabled={busy} onClick={() => setConfirming(true)}>
          <Icon name="exit" size={14} /> Resign
        </button>
      ) : (
        <div className="career-confirm">
          <p>Resign as head coach of <b>{club.name}</b>? You leave at once, and the club will not consider you again for a season.</p>
          <div className="career-confirm-actions">
            <button className="danger" disabled={busy} onClick={() => { setConfirming(false); g.resign(); }}>Confirm resignation</button>
            <button className="ghost" onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        </div>
      )}
    </Card>
  );
}

/** Club and country: which of the two jobs the card is about. */
function JobTabs({ club, nation, view, onView }: { club: string; nation: number; view: 'club' | 'national'; onView: (v: 'club' | 'national') => void }): JSX.Element {
  return (
    <Segmented<'club' | 'national'> size="sm" value={view} onChange={onView}
      options={[['club', club], ['national', NATIONS[nation]?.code ?? 'National']]} />
  );
}

/** His contract: what it pays and when it ends — and the board's offer of a new one, or the way to ask. */
function ContractBlock(): JSX.Element | null {
  const g = useGame();
  const world = g.world!;
  const contract = currentJob(world)?.contract;
  if (contract === undefined) return null;
  const offer = world.career.contractOffer;
  const lastSeason = contract.untilSeason <= world.season;
  const blocked = contractAskBlock(world);
  return (
    <div className="career-contract">
      <KV k="Contract"><span className={lastSeason ? 'warn' : undefined}>Until 30 June {contractEndYear(world, contract)}</span></KV>
      <KV k="Wage">{money(contract.wage)} a season</KV>
      {offer != null ? (
        <div className="career-offer">
          <span className="career-offer-kicker">New contract offered</span>
          <strong>{contractTerms(world, offer.terms)}</strong>
          <span className="faint">The offer stands until {g.dateLabelForDay(offer.expiresOn)}.</span>
          <div className="career-confirm-actions">
            <button className="primary sm" onClick={() => g.acceptContractOffer()}><Icon name="check" size={13} /> Sign</button>
            <button className="sm" onClick={() => g.declineContractOffer()}>Decline</button>
          </div>
        </div>
      ) : (
        <button className="block career-ask" disabled={blocked !== null} title={blocked ?? undefined} onClick={() => g.askForNewContract()}>
          <Icon name="contract" size={14} /> Ask for a new contract
        </button>
      )}
    </div>
  );
}

/** The national team he coaches, and the way out of it. */
function NationalJobBlock({ nation }: { nation: number }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const [confirming, setConfirming] = useState(false);
  const busy = g.processing || g.matchday !== null || g.postMatch !== null;
  const rank = worldRanking(world).indexOf(nation) + 1;
  const job = world.career.nationalJobs?.find((j) => j.nation === nation && j.endDay < 0);
  const since = job?.startDay;
  const record = since !== undefined ? nationalRecord(world, nation, since, -1) : null;
  const games = record !== null ? record.won + record.lost : 0;
  const rate = games > 0 ? record!.won / games : 0;
  const contract = job?.contract;
  const askBlock = nationalContractAskBlock(world);
  return (
    <div className="career-national">
      <div className="coach-row career-job-head">
        <Flag nation={nation} />
        <div className="coach-row-text">
          <strong>{nationName(nation)} national team</strong>
          <span className="faint">Head coach{since !== undefined ? ` since ${g.dateLabelForDay(since)}` : ''} · #{rank} in the world</span>
        </div>
      </div>
      {record !== null && (
        <>
          <KV k="Federation's mood">
            <span className={games < 5 ? undefined : rate >= 0.6 ? 'good' : rate >= 0.5 ? undefined : 'bad'}>
              {games < 5 ? 'Waiting to see' : rate >= 0.75 ? 'Delighted' : rate >= 0.6 ? 'Pleased' : rate >= 0.5 ? 'Satisfied' : 'Unhappy'}
            </span>
          </KV>
          <div className="career-meter"><Bar value={games < 5 ? 50 : Math.round(rate * 100)} wide /></div>
          <KV k="Record">{record.won}W {record.lost}L{record.titles.length > 0 ? ` · ${record.titles.length} title${record.titles.length === 1 ? '' : 's'}` : ''}</KV>
        </>
      )}
      {contract !== undefined && (
        <div className="career-contract">
          <KV k="Contract">Until June {contractEndYear(world, contract)}</KV>
          <KV k="Wage">{money(contract.wage)} a season</KV>
          <button className="block career-ask" disabled={askBlock !== null || busy} title={askBlock ?? undefined} onClick={() => g.askNationalContract()}>
            <Icon name="contract" size={14} /> Ask for a new contract
          </button>
        </div>
      )}
      {!confirming ? (
        <button className="danger block career-resign" disabled={busy} onClick={() => setConfirming(true)}>
          <Icon name="exit" size={14} /> Step down as national coach
        </button>
      ) : (
        <div className="career-confirm">
          <p>Step down as head coach of <b>{nationName(nation)}</b>? The federation will look for someone else.</p>
          <div className="career-confirm-actions">
            <button className="danger" disabled={busy} onClick={() => { setConfirming(false); g.resignNationalJob(); }}>Step down</button>
            <button className="ghost" onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---- Job Centre ------------------------------------------------------------------

type Scope = 'suitable' | 'all' | 'world';

/** The Job Centre's filters, kept while the game runs: back from another screen, they are as he left them. */
const keptFilters = new Map<string, unknown>();
function useKept<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => (keptFilters.has(key) ? keptFilters.get(key) as T : initial));
  return [value, (v: T) => { keptFilters.set(key, v); setValue(v); }];
}
type Level = 'all' | 'top' | 'level' | 'smaller';
type Status = 'any' | 'vacant' | 'taken';

/**
 * Every club in the world looking for a head coach, with how keen each is
 * likely to be on the user — and the offers and applications he has going.
 */
export function JobCentreScreen(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const career = world.career;
  const [scope, setScope] = useKept<Scope>('scope', 'suitable');
  const [conf, setConf] = useKept<Confederation | 'all'>('conf', 'all');
  const [query, setQuery] = useKept('query', '');
  const [kind, setKind] = useKept<'clubs' | 'national'>('kind', 'clubs');

  const q = query.trim().toLowerCase();
  const rep = career.reputation;
  const rows = world.vacancies
    .map((v) => ({ v, club: world.clubs[v.clubId] }))
    .filter((r): r is { v: typeof r.v; club: Club } => r.club !== undefined && r.club.id !== world.userClubId)
    .filter(({ club }) => scope === 'all' || (club.reputation <= rep * 1.3 && club.reputation >= rep * 0.3))
    .filter(({ club }) => conf === 'all' || NATIONS[club.nation]?.confederation === conf)
    .filter(({ club }) => q === '' || club.name.toLowerCase().includes(q))
    .sort((a, b) => b.club.reputation - a.club.reputation);

  return (
    <div className="club-profile">
      <div className="comp-bar">
        <div className="comp-bar-title">
          <span className="comp-bar-name">Job Centre</span>
          <span className="faint">
            {world.vacancies.length} club{world.vacancies.length === 1 ? ' is' : 's are'} and {world.internationals?.vacancies.length ?? 0} national
            team{(world.internationals?.vacancies.length ?? 0) === 1 ? ' is' : 's are'} looking for a head coach
          </span>
        </div>
        <div className="jobs-filters">
          <Segmented options={[['clubs', 'Clubs'], ['national', 'National teams']] as const} value={kind} onChange={setKind} />
          {kind === 'clubs' && (
            <Segmented
              options={[['suitable', 'Suited to you'], ['all', 'All vacancies'], ['world', 'All clubs']] as const}
              value={scope}
              onChange={setScope}
            />
          )}
          <Dropdown
            size="sm"
            value={conf}
            onChange={setConf}
            options={CONTINENTS.map(([c, label]) => ({ value: c, label, icon: <Icon name="world" size={14} /> }))}
          />
          <span className="search-mini">
            <Icon name="search" size={14} />
            <input placeholder="Club name" value={query} onChange={(e) => setQuery(e.target.value)} />
          </span>
        </div>
      </div>

      <div className="club-grid">
        {kind === 'national' ? <NationalVacancies /> : scope === 'world' ? <AllClubs conf={conf} query={q} /> : (
        <Card title={`Vacancies (${rows.length})`} icon="career" flush>
          {rows.length === 0 ? <Empty>No vacancies match, try all vacancies, or another continent.</Empty> : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Club</th>
                    <th>League</th>
                    <th>Reputation</th>
                    <th className="num">Target</th>
                    <th>Vacant since</th>
                    <th>Interest</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ v, club }) => {
                    const interest = interestOf(hiringChance(world, club));
                    const league = world.competitions[club.leagueId];
                    return (
                      <tr key={club.id} className="clickable" onClick={() => g.selectClub(club.id)}>
                        <td>
                          <span className="name-cell">
                            <ClubCrest club={club} size={24} />
                            <span className="strong">{club.name}</span>
                          </span>
                        </td>
                        <td className="dim"><Flag nation={club.nation} /> {league?.name ?? tierName(club.tier)}</td>
                        <td><StarMeter value={club.reputation} max={10000} size={11} /></td>
                        <td className="num dim">{ordinal(club.boardExpectation)}</td>
                        <td className="dim">{g.dateLabelForDay(v.since)}</td>
                        <td className={interest.cls}>{interest.label}</td>
                        <td className="num" onClick={(e) => e.stopPropagation()}><VacancyAction club={club} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        )}

        <div className="stack club-side">
          <Card title="Your Standing" icon="user">
            <KV k="Reputation"><StarMeter value={rep} max={10000} size={14} /></KV>
            <KV k="Status">{g.club !== null ? `Head coach of ${g.club.name}` : 'Out of work'}</KV>
            <p className="career-note">
              Clubs answer an application within a week. The bigger the club next to your name, the slimmer your chances,
              success and trophies are what make a name. A club with a coach in post can be approached too: its board
              offers you the job only if it is ready to part with him.
            </p>
          </Card>
          <Card title={`Job Offers (${career.offers.length})`} icon="offer"><OffersList /></Card>
          <Card title={`Applications (${career.applications.length})`} icon="contract"><ApplicationsList /></Card>
        </div>
      </div>
    </div>
  );
}

/**
 * Every club in the world, vacancy or not, narrowed by nation, division, standing and whether the job
 * is free — and any of them open to an application or an approach.
 */
function AllClubs({ conf, query }: { conf: Confederation | 'all'; query: string }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const rep = world.career.reputation;
  const [nation, setNation] = useKept('nation', -1);
  const [tier, setTier] = useKept('tier', 0);
  const [level, setLevel] = useKept<Level>('level', 'all');
  const [status, setStatus] = useKept<Status>('status', 'any');

  const userClubId = world.userClubId;
  const clubs = useMemo(() => world.clubs.filter((c) => c.players.length > 0 && c.id !== userClubId), [world, userClubId]);
  // The top clubs: the best-known twentieth of the world, and never fewer than twenty.
  const topLine = useMemo(() => {
    const reps = clubs.map((c) => c.reputation).sort((a, b) => b - a);
    return reps[Math.min(reps.length - 1, Math.max(19, Math.floor(reps.length * 0.05)))] ?? 0;
  }, [clubs]);
  const nations = useMemo(() => [...new Set(clubs.map((c) => c.nation))]
    .sort((a, b) => (NATIONS[a]?.name ?? '').localeCompare(NATIONS[b]?.name ?? '')), [clubs]);
  const inConf = (n: number): boolean => conf === 'all' || NATIONS[n]?.confederation === conf;
  const nationShown = nation >= 0 && inConf(nation) ? nation : -1;
  const tiers = [...new Set(clubs.filter((c) => nationShown < 0 || c.nation === nationShown).map((c) => c.tier))].sort((a, b) => a - b);
  const tierShown = tiers.includes(tier) ? tier : 0;
  const tierLabel = (t: number): string => {
    if (nationShown < 0) return t === 1 ? 'Top divisions' : `Division ${t}`;
    const club = clubs.find((c) => c.nation === nationShown && c.tier === t);
    return world.competitions[club?.leagueId ?? -1]?.name ?? `Division ${t}`;
  };

  const rows = clubs
    .filter((c) => inConf(c.nation) && (nationShown < 0 || c.nation === nationShown) && (tierShown === 0 || c.tier === tierShown))
    .filter((c) => level === 'all'
      || (level === 'top' && c.reputation >= topLine)
      || (level === 'level' && c.reputation <= rep * 1.3 && c.reputation >= rep * 0.6)
      || (level === 'smaller' && c.reputation < rep * 0.6))
    .filter((c) => {
      if (status === 'any') return true;
      const vacant = vacancyAt(world, c.id) !== undefined || headCoachOf(world, c) === undefined;
      return status === 'vacant' ? vacant : !vacant;
    })
    .filter((c) => query === '' || c.name.toLowerCase().includes(query))
    .sort((a, b) => b.reputation - a.reputation);
  const { shown, more } = useListPages(rows, `world-${conf}-${nationShown}-${tierShown}-${level}-${status}-${query}`, -1, 7, listPage(44));

  return (
    <Card title={`All clubs (${rows.length})`} icon="club" flush className="jobs-world">
      <div className="jobs-world-filters">
        <Dropdown
          size="sm"
          value={nationShown}
          menuWidth={220}
          onChange={(n) => { setNation(n); setTier(0); }}
          options={[
            { value: -1, label: 'All nations', icon: <Icon name="world" size={14} /> },
            ...nations.filter(inConf).map((n) => ({ value: n, label: NATIONS[n]?.name ?? '?', icon: <Flag nation={n} /> })),
          ]}
        />
        <Dropdown
          size="sm"
          value={tierShown}
          menuWidth={260}
          onChange={setTier}
          options={[
            { value: 0, label: 'Every division', icon: <Icon name="trophy" size={14} /> },
            ...tiers.map((t) => ({ value: t, label: tierLabel(t), hint: tierName(t), icon: <Icon name="trophy" size={14} /> })),
          ]}
        />
        <Segmented
          size="sm"
          options={[['all', 'Any size'], ['top', 'Top clubs'], ['level', 'Your level'], ['smaller', 'Smaller']] as const}
          value={level}
          onChange={setLevel}
        />
        <Segmented
          size="sm"
          options={[['any', 'Any job'], ['vacant', 'Vacant'], ['taken', 'Coach in post']] as const}
          value={status}
          onChange={setStatus}
        />
      </div>
      {rows.length === 0 ? <Empty>No clubs match, widen the filters.</Empty> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Club</th>
                <th>League</th>
                <th>Reputation</th>
                <th>Head coach</th>
                <th>Board</th>
                <th>Interest</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((club) => {
                const coach = vacancyAt(world, club.id) === undefined ? headCoachOf(world, club) : undefined;
                const interest = interestOf(interestChance(world, club));
                const league = world.competitions[club.leagueId];
                return (
                  <tr key={club.id} className="clickable" onClick={() => g.selectClub(club.id)}>
                    <td>
                      <span className="name-cell">
                        <ClubCrest club={club} size={24} />
                        <span className="strong">{club.name}</span>
                      </span>
                    </td>
                    <td className="dim"><Flag nation={club.nation} /> {league?.name ?? tierName(club.tier)}</td>
                    <td><StarMeter value={club.reputation} max={10000} size={11} /></td>
                    <td className="dim">{coach !== undefined ? `${coach.firstName} ${coach.lastName}` : <span className="warn">Vacant</span>}</td>
                    <td className={coach !== undefined ? moodClass(club.boardConfidence) : 'dim'}>{coach !== undefined ? boardMood(club.boardConfidence) : '—'}</td>
                    <td className={interest.cls}>{interest.label}</td>
                    <td className="num" onClick={(e) => e.stopPropagation()}><VacancyAction club={club} /></td>
                  </tr>
                );
              })}
              {more}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/** The national teams and their coaches, any of them open to a word — an offer, if one comes, arrives in the inbox. */
function NationalVacancies(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const I = world.internationals;
  // The seniors, or the nations' U21s or U19s — one national job at a time, alongside a club.
  const [level, setLevel] = useState<0 | YouthAge>(0);
  const ranking = rankingFor(world, level);
  const vacant = new Set((I?.vacancies ?? []).map((v) => v.nation).filter((n) => sideAge(n) === level));
  // Those looking for a coach first, then the rest by their place in the world.
  const rows = [...ranking].sort((a, b) => Number(vacant.has(b)) - Number(vacant.has(a)) || ranking.indexOf(a) - ranking.indexOf(b));
  const { shown, more } = useListPages(rows, `nations-${level}`, -1, 6);
  return (
    <Card title={`National teams (${vacant.size} looking for a coach)`} icon="world" flush
      actions={<Segmented<0 | YouthAge> size="sm" options={[[0, 'Senior'], [21, 'U21'], [19, 'U19']]} value={level} onChange={setLevel} />}>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr><th>Nation</th><th className="num">{level === 0 ? 'World rank' : `U${level} rank`}</th><th>Head coach</th><th>Next tournament</th><th>Interest</th><th /></tr>
          </thead>
          <tbody>
            {shown.map((n) => {
              const chance = nationalHiringChance(world, n) * (vacant.has(n) ? 1 : 0.5);
              const interest = interestOf(chance);
              const next = nextTournamentFor(world, n);
              const coach = nationalCoachName(world, n);
              return (
                <tr key={n}>
                  <td><span className="name-cell"><Flag nation={n} /> <span className="strong">{nationName(n)}</span></span></td>
                  <td className="num">{ranking.indexOf(n) + 1}</td>
                  <td>{coach ?? <span className="warn">Vacant</span>}</td>
                  <td className="dim">{next !== undefined ? `${next.name} · ${g.dateLabelForDay(next.startDay)}` : '—'}</td>
                  <td className={interest.cls}>{interest.label}</td>
                  <td className="num"><InterestButton nation={n} /></td>
                </tr>
              );
            })}
            {more}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// ---- Out of work --------------------------------------------------------------------

/**
 * The landing page between jobs: how long it has been, the offers and
 * applications in hand, the vacancies that fit, and the career so far.
 */
export function UnemployedHome(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const career = world.career;
  const m = world.manager;
  const since = lastJobEnded(world);
  const days = Math.max(0, world.day - since);
  const rep = career.reputation;
  const lastJob = career.jobs[career.jobs.length - 1];
  const lastClub = lastJob !== undefined ? world.clubs[lastJob.clubId] : undefined;
  const suggested = world.vacancies
    .map((v) => world.clubs[v.clubId])
    .filter((c): c is Club => c !== undefined && applicationBlock(world, c.id) === null)
    .sort((a, b) => Math.abs(a.reputation - rep * 0.95) - Math.abs(b.reputation - rep * 0.95))
    .slice(0, 6);

  return (
    <div className="home-page">
      <section className="hm-banner">
        <div className="hm-banner-main">
          <div className="hm-kicker">Out of work · <span>{m.firstName} {m.lastName}</span></div>
          <div className="hm-teams">
            <PersonFace photoUrl={managerPhotoUrl(m)} name={`${m.firstName} ${m.lastName}`} size={54} />
            <span className="hm-team-name">Looking for a club</span>
          </div>
          <div className="hm-sub">
            Out of work since {g.dateLabelForDay(since)} · {days === 1 ? '1 day' : `${days} days`}.
            Apply for a vacancy, or keep the calendar running until a club calls.
          </div>
        </div>
        <div className="hm-banner-side">
          <span className="hm-chip">Offers <b>{career.offers.length}</b></span>
          <WatchLiveMenu />
          <button className="primary" onClick={() => g.go('jobs')}><Icon name="search" size={14} /> Job Centre</button>
        </div>
      </section>

      <div className="home-row career-home-row">
        <section className="hm-card">
          <header className="hm-card-head"><h3 className="gold">Job offers</h3></header>
          <div className="hm-scroll"><OffersList /></div>
        </section>
        <section className="hm-card">
          <header className="hm-card-head">
            <h3>Vacancies for you</h3>
            <button className="hm-link" onClick={() => g.go('jobs')}>All <Icon name="arrowRight" size={13} /></button>
          </header>
          <div className="hm-scroll">
            {suggested.length === 0 ? <p className="hm-empty">No vacancies at your level right now.</p> : (
              <div className="job-list">
                {suggested.map((c) => {
                  const interest = interestOf(hiringChance(world, c));
                  return (
                    <div className="job-item" key={c.id}>
                      <ClubCrest club={c} size={30} />
                      <div className="job-item-main">
                        <strong className="player-link" onClick={() => g.selectClub(c.id)}>{c.name}</strong>
                        <span className="faint">
                          {world.competitions[c.leagueId]?.name ?? tierName(c.tier)} · <span className={interest.cls}>{interest.label}</span>
                        </span>
                      </div>
                      <div className="job-item-actions"><VacancyAction club={c} /></div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
        <section className="hm-card">
          <header className="hm-card-head"><h3>Applications</h3></header>
          <div className="hm-scroll"><ApplicationsList /></div>
        </section>
      </div>

      <div className="home-row career-home-row-2">
        <section className="hm-card">
          <header className="hm-card-head">
            <h3>Career</h3>
            <button className="hm-link" onClick={() => g.go('career')}>Profile <Icon name="arrowRight" size={13} /></button>
          </header>
          <div className="hm-scroll"><HistoryTable limit={5} /></div>
        </section>
        <section className="hm-card">
          <header className="hm-card-head"><h3>Reputation</h3></header>
          <div className="career-rep">
            <StarMeter value={rep} max={10000} size={22} />
            <b>{rep.toLocaleString()}</b>
          </div>
          <p className="career-note">
            Boards look at your name before they look at your application. Clubs around your level are the likeliest to say yes.
          </p>
          {lastClub !== undefined && (
            <KV k="Last job">
              <span className="name-cell"><ClubCrest club={lastClub} size={18} /> {lastClub.name}</span>
            </KV>
          )}
        </section>
      </div>
    </div>
  );
}
