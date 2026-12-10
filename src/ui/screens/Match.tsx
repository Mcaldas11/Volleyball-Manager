import { useEffect, useMemo, useRef, useState, type JSX, type CSSProperties } from 'react';
import { playoffGroupsShown, under21Division, under21Zones } from '../../engine/world/under21Leagues.ts';
import { championOf, pastLeagueTable, pastSeasonsOf } from '../../engine/season/pastSeasons.ts';
import { predictionFor } from '../../engine/world/predictions.ts';
import { RivalTag, Paged } from '../components.tsx';
import { fixtureRivalry, rivalryName } from '../../engine/world/rivals.ts';
import { compareTableRows, setRatio } from '../../engine/model/club.ts';
import { SECOND_BALL, type RallyContact, type RallyLogEntry, type Shot } from '../../engine/match/engine.ts';
import { PLAY_NAMES } from '../../engine/match/tactics.ts';
import { monsterSpikeKmh } from '../gameGender.ts';
import { matchRating } from '../../engine/match/playerRating.ts';
import { aggregateTeam, sideOutPct, breakPointPct } from '../../engine/match/stats.ts';
import type { Position } from '../../engine/model/positions.ts';
import { playoffBandSizes, seriesScore } from '../../engine/season/playoffs.ts';
import { cupKnockoutRounds, cupRoundName, knockoutRounds, stageLabel } from '../../engine/season/cups.ts';
import type { Competition, Fixture, PlayoffGroup, PlayoffTie, World } from '../../engine/world/world.ts';
import {
  Card, ClubCrest, ClubLink, Empty, Flag, FormGuide, PlayerLink, RatingBadge, Segmented, StatTile,
} from '../components.tsx';
import { findIntlMatch, userNation, type IntlMatch, type Tournament } from '../../engine/world/internationals.ts';
import { intlFixture } from '../../engine/season/spectator.ts';
import { sideCode, sideName } from '../../engine/world/sides.ts';
import { useGame, type WatchedMatch } from '../state.ts';
import { CompetitionStatsView } from '../competitionStats.tsx';
import { Dropdown } from '../dropdown.tsx';
import { Icon } from '../icons.tsx';
import { WatchLiveMenu } from '../watchLive.tsx';
import { seasonLabel } from './Squad.tsx';
import { MatchHighlightsStrip } from '../highlightReel.tsx';

type NameLookup = { shortName: (i: number) => string };

/** One row of the manager's schedule: a club match, or a national team's (its fixture's id below zero). */
type ScheduleRow =
  | { kind: 'club'; f: Fixture; ours: number }
  | { kind: 'national'; f: Fixture; t: Tournament; m: IntlMatch; ours: number };

type ScheduleFilter = 'all' | 'club' | 'national';

/**
 * The manager's matches, a season at a time — this one first, any before it
 * a pick away: his club's and his national team's together, in date order,
 * each marked by its crest or flag. A match already played opens its report
 * beside the list.
 */
export function FixturesScreen(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const intlSeasons = [...new Set((world.internationals?.tournaments ?? []).map((t) => t.season))];
  const seasons = [...new Set([...g.managerSeasons(), ...intlSeasons.filter((s) => g.managerNationalMatches(s).length > 0)])]
    .sort((a, b) => b - a);
  const [season, setSeason] = useState(world.season);
  const [filter, setFilter] = useState<ScheduleFilter>('all');
  const clubFixtures = g.managerFixtures(season);
  const nationalMatches = g.managerNationalMatches(season);
  const hasNational = nationalMatches.length > 0 || userNation(world) >= 0;
  const watched = g.reviewLast();
  // Which side of each match was his: the club he had charge of then.
  const jobs = world.career.jobs;
  const oursAt = (f: Fixture): number => {
    const job = jobs.find((j) => (f.home === j.clubId || f.away === j.clubId) && f.day >= j.startDay && (j.endDay < 0 || f.day <= j.endDay));
    return job?.clubId ?? world.userClubId;
  };
  const allRows: ScheduleRow[] = [
    ...clubFixtures.map((f): ScheduleRow => ({ kind: 'club', f, ours: oursAt(f) })),
    ...nationalMatches.map(({ t, m, side }): ScheduleRow => ({ kind: 'national', f: intlFixture(t, m), t, m, ours: side })),
  ].sort((a, b) => a.f.day - b.f.day || (a.kind === b.kind ? 0 : a.kind === 'club' ? -1 : 1));
  const rows = allRows.filter((r) => filter === 'all' || r.kind === filter);
  const isWin = (r: ScheduleRow): boolean => (r.f.home === r.ours ? r.f.homeSets > r.f.awaySets : r.f.awaySets > r.f.homeSets);
  const played = rows.filter((r) => r.f.played);
  const wins = played.filter(isWin).length;
  const current = season === world.season;
  const nextIdx = current ? rows.findIndex((r) => !r.f.played) : -1;
  // Opened at the next match, the ones just played above it.
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = scrollRef.current?.querySelector('tr.next-fixture');
    const box = scrollRef.current;
    if (row instanceof HTMLElement && box !== null) box.scrollTop = Math.max(0, row.offsetTop - box.clientHeight / 2);
  }, [season, filter]);
  const what = filter === 'club' ? 'club matches' : filter === 'national' ? 'national team matches' : 'matches';

  return (
    <>
      <div className="tiles">
        <StatTile label="Played" value={`${played.length}/${rows.length}`}
          sub={current ? `${what} this season` : `${what} in ${seasonLabel(world, season)}`} />
        <StatTile label="Won" value={wins} tone="good" />
        <StatTile label="Lost" value={played.length - wins} tone={played.length - wins > 0 ? 'bad' : undefined} />
        <StatTile
          label="Win rate"
          value={played.length > 0 ? `${Math.round((wins / played.length) * 100)}%` : '—'}
        />
      </div>

      <div className={`fixtures-layout${watched !== null ? ' with-report' : ''}`}>
        <Card title="Schedule" icon="schedule" flush
          actions={(
            <>
              {hasNational && (
                <Segmented<ScheduleFilter> size="sm" value={filter} onChange={setFilter}
                  options={[['all', 'All'], ['club', 'Club'], ['national', 'National']]} />
              )}
              <WatchLiveMenu />
              <Dropdown<number>
                size="sm"
                value={season}
                onChange={setSeason}
                title="Season"
                options={seasons.map((s) => ({ value: s, label: s === world.season ? `${seasonLabel(world, s)} · this season` : seasonLabel(world, s) }))}
              />
            </>
          )}>
          <div className="table-wrap fixtures-scroll" ref={scrollRef}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  {hasNational && <th className="fx-team" title="Club or national team">Team</th>}
                  <th>Competition</th>
                  <th className="fx-stage">Stage</th>
                  <th>Venue</th>
                  <th>Opponent</th>
                  <th>Result</th>
                  <th className="fx-sets">Sets</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr><td colSpan={hasNational ? 8 : 7} className="faint">No {what} that season.</td></tr>
                )}
                {rows.map((r, i) => {
                  const f = r.f;
                  const isHome = f.home === r.ours;
                  const opp = isHome ? f.away : f.home;
                  const comp = world.competitions[f.competitionId];
                  const won = f.played && isWin(r);
                  const open = watched?.fixture.id === f.id;
                  const national = r.kind === 'national';
                  // A national team plays at home only in its own country.
                  const venue = !national ? (isHome ? 'home' : 'away') : r.t.host === r.ours ? 'home' : r.t.host === opp ? 'away' : 'neutral';
                  return (
                    <tr key={`${r.kind}-${f.id}`}
                      className={`${i === nextIdx ? 'next-fixture' : ''}${f.played ? ' clickable' : ''}${open ? ' selected' : ''}${national ? ' fx-national' : ''}`}
                      title={f.played ? 'Open the match report' : undefined}
                      onClick={f.played ? () => g.openMatchReport(f.id) : undefined}>
                      <td className="dim">
                        {g.weekdayLabelForDay(f.day)} {g.dateLabelForDay(f.day)}
                        {i === nextIdx && <span className="next-tag">Next</span>}
                      </td>
                      {hasNational && (
                        <td className="fx-team">
                          {r.kind === 'national'
                            ? <span className="fx-team-tag national" title={`${sideName(r.ours)}, national team`}><Flag nation={r.ours} /> {sideCode(r.ours)}</span>
                            : (
                              <span className="fx-team-tag club" title={`${world.clubs[r.ours]?.name ?? ''}, club`}>
                                {world.clubs[r.ours] !== undefined && <ClubCrest club={world.clubs[r.ours]} size={16} />} {world.clubs[r.ours]?.shortName ?? ''}
                              </span>
                            )}
                        </td>
                      )}
                      <td className={national || comp?.kind !== 'league' ? 'strong' : 'faint'} title={r.kind === 'national' ? r.t.name : comp?.name}>{r.kind === 'national' ? r.t.name : comp?.name ?? ''}</td>
                      <td className="faint fx-stage">{r.kind === 'national' ? r.m.stage : stageLabel(world, f)}</td>
                      <td><span className={`venue-tag ${venue === 'neutral' ? 'away' : venue}`}>{venue === 'home' ? 'Home' : venue === 'away' ? 'Away' : 'Neutral'}</span></td>
                      <td>
                        {national
                          ? <span className="intl-nation"><Flag nation={opp} /> {sideName(opp)}</span>
                          : <>{world.clubs[opp] !== undefined ? <ClubLink id={opp} /> : '—'}<RivalTag kind={fixtureRivalry(world, f)} /></>}
                      </td>
                      <td>
                        {f.played
                          ? (
                            <span className={`result-badge ${won ? 'win' : 'loss'}`}>
                              {won ? 'W' : 'L'} {isHome ? f.homeSets : f.awaySets}-{isHome ? f.awaySets : f.homeSets}
                            </span>
                          )
                          : <span className="faint">—</span>}
                      </td>
                      <td className="faint mono fx-sets">
                        {f.setScores.map(([h, a]) => `${isHome ? h : a}-${isHome ? a : h}`).join('  ')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        {watched !== null && <MatchScreen key={watched.fixture.id} onClose={() => g.closeMatchReport()} />}
      </div>
    </>
  );
}

type ReportTab = 'log' | 'box' | 'rotations';

/**
 * The match viewer.
 *
 * This is where the rally engine earns its keep: every point can be read back
 * contact by contact, with the running win probability and the full box score
 * alongside. If a set was lost in rotation 3, the rotation table says so.
 */
export function MatchScreen({ onClose }: { onClose?: () => void } = {}): JSX.Element {
  const g = useGame();
  const watched = g.reviewLast();
  const hasLog = (watched?.result.log?.length ?? 0) > 0;
  const hasBox = watched !== null && watched.result.stats.home.players.size + watched.result.stats.away.players.size > 0;
  const [tab, setTab] = useState<ReportTab>(hasLog ? 'log' : 'box');
  if (watched === null) return <Empty>No match has been played yet.</Empty>;

  const { result, homeName, awayName } = watched;
  const world = g.world!;
  // A national team's match: its sides are nations, its competition the tournament.
  const national = watched.national !== undefined;
  const homeClub = national ? undefined : world.clubs[watched.fixture.home];
  const awayClub = national ? undefined : world.clubs[watched.fixture.away];
  const homeWon = result.homeSets > result.awaySets;
  const comp = world.competitions[watched.fixture.competitionId];
  const intl = national ? findIntlMatch(world, watched.national!.matchId) : null;
  const side = (id: number): JSX.Element => national
    ? <span className="report-nation"><b>{sideName(id)}</b></span>
    : <ClubLink id={id} crest={false} />;
  // The rally log only while it is still in memory; the box score kept for good.
  const tabs: Array<readonly [ReportTab, string]> = [
    ...(hasLog ? [['log', 'Rally log'] as const] : []),
    ...(hasBox ? [['box', 'Box score'] as const, ['rotations', 'Rotation analysis'] as const] : []),
  ];

  return (
    <Card
      title="Match Report"
      icon="stats"
      className="match-report"
      actions={(
        <>
          {tabs.length > 1 && <Segmented<ReportTab> size="sm" options={tabs} value={tab} onChange={setTab} />}
          {onClose !== undefined && (
            <button className="icon-btn" title="Close the report" onClick={onClose}><Icon name="close" size={15} /></button>
          )}
        </>
      )}
    >
      <div className="report-when faint">
        {national
          ? <>{intl !== null ? `${intl.t.name} · ${intl.m.stage}` : watched.national!.title}</>
          : <>{comp?.name ?? ''} · {stageLabel(world, watched.fixture)}{rivalryName(world, watched.fixture) !== null && <> · {rivalryName(world, watched.fixture)}</>}</>}
        {' · '}{g.weekdayLabelForDay(watched.fixture.day)} {g.dateLabelForDay(watched.fixture.day)}
      </div>
      <div className="report-score">
        <div className={`report-team${homeWon ? ' won' : ''}`}>
          {homeClub !== undefined && <ClubCrest club={homeClub} size={44} />}
          {national && <span className="side-flag report-flag"><Flag nation={watched.fixture.home} /></span>}
          {side(watched.fixture.home)}
        </div>
        <div className="report-center">
          <div className="report-sets">
            <span className={homeWon ? 'won' : ''}>{result.homeSets}</span>
            <span className="report-sep">–</span>
            <span className={!homeWon ? 'won' : ''}>{result.awaySets}</span>
          </div>
          <div className="set-chips">
            {result.setScores.map(([h, a], i) => (
              <span key={i} className="set-chip">
                <span className={h > a ? 'won' : ''}>{h}</span>
                <span className={a > h ? 'won' : ''}>{a}</span>
              </span>
            ))}
          </div>
        </div>
        <div className={`report-team right${!homeWon ? ' won' : ''}`}>
          {side(watched.fixture.away)}
          {national && <span className="side-flag report-flag"><Flag nation={watched.fixture.away} /></span>}
          {awayClub !== undefined && <ClubCrest club={awayClub} size={44} />}
        </div>
      </div>
      <div className="report-meta">
        {result.mvp >= 0 && <span className="mvp-tag">MVP</span>}
        {result.mvp >= 0 && <PlayerLink idx={result.mvp} />}
        {result.mvp >= 0 && <MvpRating />}
        <span className="faint">{result.totalRallies} rallies</span>
      </div>

      {!national && <MatchHighlightsStrip fixtureId={watched.fixture.id} title={`${homeName} v ${awayName}`} />}

      <div className="report-body">
        {!hasBox && (
          <p className="report-note">
            Only the score was kept of this match: it was played before match reports were saved. Every match from now on
            keeps its box score and rotations{national ? ", national teams' too" : ''}.
          </p>
        )}
        {tab === 'log' && hasLog && (
          <RallyLog
            log={result.log ?? []}
            homeCode={national ? sideCode(watched.fixture.home) : homeClub?.shortName ?? homeName.slice(0, 3).toUpperCase()}
            awayCode={national ? sideCode(watched.fixture.away) : awayClub?.shortName ?? awayName.slice(0, 3).toUpperCase()}
          />
        )}
        {tab === 'box' && hasBox && <BoxScore />}
        {tab === 'rotations' && hasBox && <RotationAnalysis />}
      </div>
    </Card>
  );
}

function RallyLog({
  log, homeCode, awayCode,
}: {
  log: RallyLogEntry[];
  homeCode: string;
  awayCode: string;
}): JSX.Element {
  const g = useGame();
  const store = g.world!.players;
  // Only the last set is shown by default; a full five-setter is 200+ rallies.
  const [setFilter, setSetFilter] = useState<number>(-1);
  const sets = [...new Set(log.map((r) => r.set))];
  const shown = setFilter < 0 ? log.slice(-60) : log.filter((r) => r.set === setFilter);

  return (
    <>
      <div className="toolbar">
        <Segmented
          size="sm"
          options={[[-1, 'Last 60'], ...sets.map((s) => [s, `Set ${s + 1}`] as const)]}
          value={setFilter}
          onChange={setSetFilter}
        />
      </div>
      <Paged className="ticker-scroll" items=".ticker-entry">
        <RallyTicker entries={shown} store={store} homeCode={homeCode} awayCode={awayCode} showProb />
      </Paged>
    </>
  );
}

/**
 * A live-ticker style feed: one card per rally, the scoring team's code, and
 * a short headline built around whoever decided the point.
 */
export function RallyTicker({
  entries, store, homeCode, awayCode, showProb = false,
}: {
  entries: RallyLogEntry[];
  store: NameLookup;
  homeCode: string;
  awayCode: string;
  showProb?: boolean;
}): JSX.Element {
  return (
    <div className="ticker">
      {entries.map((r, i) => {
        const { before, player, after } = describeRallyHighlight(r, store);
        const isHome = r.winner === 0;
        return (
          <div key={i} className={`ticker-entry ${isHome ? 'home-point' : 'away-point'}`}>
            {/* The score after the point, as the scoreboard shows it. */}
            <span className="ticker-score mono">
              {r.scoreBefore[0] + (isHome ? 1 : 0)}-{r.scoreBefore[1] + (isHome ? 0 : 1)}
            </span>
            <span className={`ticker-pill ${isHome ? 'home' : 'away'}`}>{isHome ? homeCode : awayCode}</span>
            <span className="ticker-text">
              {before}
              {player !== '' && <strong className="ticker-player">{player}</strong>}
              {after}
            </span>
            {showProb && (
              <span className="ticker-prob" title="Home win probability">
                {(r.homeWinProb * 100).toFixed(0)}%
              </span>
            )}
          </div>
        );
      })}
      {entries.length === 0 && <div className="ticker-entry dim">No rallies recorded.</div>}
    </div>
  );
}

/** Turn a rally's contacts into a sentence a volleyball person would recognise. */
export function describeRally(r: RallyLogEntry, store: NameLookup): string {
  const parts: string[] = [];
  for (const c of r.contacts) {
    parts.push(describeContact(c, store));
  }
  const text = parts.filter((p) => p !== '').join(' → ');
  return text === '' ? 'Rally' : text;
}

/** What went wrong for the block, when something did: told after the attack. */
function blockNote(c: RallyContact): string {
  if (c.lateMiddle === true) return ', the middle was late';
  if (c.misread === true) return ', the block went the wrong way';
  return '';
}

function describeContact(c: RallyContact, store: NameLookup): string {
  const who = store.shortName(c.player);
  if (c.detail === SECOND_BALL && (c.kind === 'attack' || c.kind === 'kill' || c.kind === 'blocked' || c.kind === 'attackError')) {
    if (c.kind === 'kill') return `KILL ${who}, setter dump on the second ball`;
    if (c.kind === 'blocked') return `${who} dumps the second ball, STUFFED`;
    if (c.kind === 'attackError') return `${who} dumps the second ball into the net`;
    return `${who} dumps the second ball`;
  }
  switch (c.kind) {
    case 'serve': return `${who} serves (${c.detail})`;
    case 'ace': return `ACE ${who}`;
    case 'serveError': return `${who} serve error`;
    case 'reception': return `${who} passes ${c.detail}`;
    case 'receptionError': return `${who} shanks the pass, an ace`;
    case 'set': return c.detail === 'bump' ? `${who} bump-sets it (inside the 3 m)` : c.detail === 'jump' ? `${who} jump-sets from behind the 3 m line` : '';
    case 'setError': return c.detail === 'bump' ? `${who} bump set goes astray` : `${who} setting error`;
    case 'attack': return `${who} attacks (${c.detail})${blockNote(c)}`;
    case 'kill': return `KILL ${who} (${c.detail})${blockNote(c)}`;
    case 'attackError': return `${who} attack error`;
    case 'blocked': return `${who} STUFFED`;
    case 'blockTouch': return `${who} touch`;
    case 'dig': return `${who} digs`;
    case 'freeball': return c.detail !== undefined ? `${who} can't swing at it, free ball over` : 'free ball over';
    default: return '';
  }
}

/** How each shot is told in the ticker. */
const SHOT_VERBS: Readonly<Record<Shot, string>> = {
  cross: 'hammers it cross-court', line: 'rips it down the line', shortLine: 'drops it down the line, short at the 3 m line',
  cut: 'cuts it short across the 3 m line',
  tip: 'tips it over the block', roll: 'rolls it into the open court', seam: 'splits the block',
  deep: 'drives it to the back line', quick: 'slams the quick straight down', blockout: 'wipes it off the block and out',
  recycle: 'plays it back off the block', long: 'hits it long', wide: 'puts it wide', net: 'hits it into the net',
};
const SHOT_TITLES: Partial<Record<Shot, string>> = {
  tip: 'Tip', roll: 'Roll shot', cut: 'Cut shot', line: 'Line shot', shortLine: 'Short line', blockout: 'Block-out', seam: 'Kill',
  quick: 'Quick',
};

/** One-line headline for a rally, built around whoever decided the point — for the live ticker. */
const HIGHLIGHT_TEMPLATES: Partial<Record<RallyContact['kind'], [string, string]>> = {
  ace: ['Ace, ', ' serves it straight through.'],
  kill: ['Kill, ', ' finishes it off.'],
  blocked: ['Stuffed at the net, ', "'s attack goes nowhere."],
  attackError: ['Attack error, ', ' puts it wide.'],
  serveError: ['Serve error, ', ' into the net.'],
  receptionError: ['Reception error, ', ' shanks the pass.'],
  setError: ['Setting error, ', ' the set goes astray.'],
  digError: ['Dig error, ', " can't keep it up."],
};

export function describeRallyHighlight(
  r: RallyLogEntry,
  store: NameLookup,
): { before: string; player: string; after: string } {
  const last = r.contacts[r.contacts.length - 1];
  const reading = (speed?: number, height?: number): string =>
    [speed !== undefined ? `${speed} km/h` : '', height !== undefined ? `${height.toFixed(2)} m` : ''].filter((x) => x !== '').join(', ');
  if (last?.kind === 'kill' && last.speed !== undefined) {
    const shot = last.shot;
    const monster = last.speed >= monsterSpikeKmh() && shot !== 'tip' && shot !== 'roll';
    const play = last.play !== undefined && last.play !== 'quick' && last.play !== 'fastSet' ? last.play : undefined;
    const title = monster ? 'Monster spike' : play !== undefined ? PLAY_NAMES[play] : shot !== undefined ? SHOT_TITLES[shot] ?? 'Kill' : 'Kill';
    const how = shot !== undefined ? SHOT_VERBS[shot] : monster ? 'hammers it down' : 'finishes it off';
    const off = play !== undefined && !monster ? '' : play !== undefined ? ` off the ${PLAY_NAMES[play].toLowerCase()}` : '';
    return { before: `${title}, `, player: store.shortName(last.player), after: ` ${how}${off} (${reading(last.speed, last.height)}).` };
  }
  if (last?.kind === 'attackError' && last.shot !== undefined) {
    return { before: 'Attack error, ', player: store.shortName(last.player), after: ` ${SHOT_VERBS[last.shot]}.` };
  }
  if (last?.kind === 'blocked' && last.by !== undefined) {
    return {
      before: 'Stuffed at the net, ', player: store.shortName(last.by),
      after: ` blocks ${store.shortName(last.player)}${last.blockHeight !== undefined ? `, hands at ${last.blockHeight.toFixed(2)} m` : ''}.`,
    };
  }
  const serve = r.contacts[0];
  // Shanked off the pass: the server's ace.
  if (last?.kind === 'receptionError' && serve !== undefined) {
    const read = reading(serve.speed, serve.height);
    return {
      before: 'Ace, ', player: store.shortName(serve.player),
      after: `, ${store.shortName(last.player)} shanks the pass${read !== '' ? ` (${read})` : ''}.`,
    };
  }
  if (last?.kind === 'ace' && serve?.speed !== undefined) {
    return {
      before: 'Ace, ', player: store.shortName(last.player),
      after: ` ${serve.detail === 'jump' ? 'jump-serves' : 'floats'} it through (${reading(serve.speed, serve.height)}).`,
    };
  }
  const template = last !== undefined ? HIGHLIGHT_TEMPLATES[last.kind] : undefined;
  if (last === undefined || template === undefined) {
    return { before: describeRally(r, store), player: '', after: '' };
  }
  return { before: template[0], player: store.shortName(last.player), after: template[1] };
}

/** The match MVP's rating, read off the same stat line as the box score. */
function MvpRating(): JSX.Element | null {
  const g = useGame();
  const watched = g.reviewLast();
  if (watched === null) return null;
  const { result } = watched;
  const store = g.world!.players;
  const homeLine = result.stats.home.players.get(result.mvp);
  const line = homeLine ?? result.stats.away.players.get(result.mvp);
  if (line === undefined) return null;
  const [setsFor, setsAgainst] = homeLine !== undefined
    ? [result.homeSets, result.awaySets]
    : [result.awaySets, result.homeSets];
  return <RatingBadge value={matchRating(line, store.position[result.mvp] as Position, setsFor, setsAgainst)} />;
}

/**
 * Every player's line from the match, one side at a time — the way FM's match
 * stats switch between the teams — so the table always has the panel's full
 * width, however narrow the report is.
 */
export function BoxScore({ watched: shown }: { watched?: WatchedMatch } = {}): JSX.Element {
  const g = useGame();
  const watched = shown ?? g.reviewLast()!;
  const world = g.world!;
  const store = world.players;
  const national = watched.national !== undefined;
  const mine = national ? watched.national!.nation : world.userClubId;
  const [side, setSide] = useState<0 | 1>(watched.fixture.away === mine ? 1 : 0);
  const homeCode = (national ? undefined : world.clubs[watched.fixture.home]?.shortName) ?? watched.homeName;
  const awayCode = (national ? undefined : world.clubs[watched.fixture.away]?.shortName) ?? watched.awayName;

  const table = (
    teamStats: typeof watched.result.stats.home,
    setsFor: number,
    setsAgainst: number,
  ): JSX.Element => {
    const rows = [...teamStats.players.values()]
      .filter((s) => s.attacksTotal > 0 || s.servesTotal > 0 || s.receptionsTotal > 0)
      .sort((a, b) =>
        (b.attackKills + b.serveAces + b.blockPoints) - (a.attackKills + a.serveAces + a.blockPoints));
    const total = aggregateTeam(teamStats);
    return (
      <div className="box-table">
        <table className="data-table">
          <thead>
            <tr>
              <th>Player</th>
              <th className="num" title="Match rating">Rat</th>
              <th className="num" title="Total points">Pts</th>
              <th className="num" title="Kills / attempts">K/Att</th>
              <th className="num" title="Attack efficiency">Eff</th>
              <th className="num" title="Aces">Ace</th>
              <th className="num" title="Block points">Blk</th>
              <th className="num" title="Errors">Err</th>
              <th className="num" title="Reception positivity">Rec+</th>
              <th className="num" title="Digs">Dig</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const eff = s.attacksTotal > 0
                ? (s.attackKills - s.attackErrors - s.attackBlocked) / s.attacksTotal : 0;
              const recPos = s.receptionsTotal > 0
                ? (s.receptionPerfect + s.receptionPositive) / s.receptionsTotal : 0;
              return (
                <tr key={s.playerIdx} className="clickable" onClick={() => g.select(s.playerIdx)}>
                  <td className="strong" title={`${store.fullName(s.playerIdx)}, open his profile`}><span className="player-link">{store.shortName(s.playerIdx)}</span></td>
                  <td className="num">
                    <RatingBadge
                      value={matchRating(s, store.position[s.playerIdx] as Position, setsFor, setsAgainst)}
                      size="sm"
                    />
                  </td>
                  <td className="num"><strong>{s.attackKills + s.serveAces + s.blockPoints}</strong></td>
                  <td className="num dim">{s.attackKills}/{s.attacksTotal}</td>
                  <td className={`num ${eff > 0.3 ? 'good' : eff < 0.1 ? 'bad' : ''}`}>
                    {s.attacksTotal > 0 ? eff.toFixed(3) : '—'}
                  </td>
                  <td className="num">{s.serveAces}</td>
                  <td className="num">{s.blockPoints}</td>
                  <td className="num bad">{s.attackErrors + s.serveErrors + s.receptionErrors}</td>
                  <td className="num dim">
                    {s.receptionsTotal > 0 ? `${(recPos * 100).toFixed(0)}%` : '—'}
                  </td>
                  <td className="num dim">{s.digsTotal}</td>
                </tr>
              );
            })}
            <tr className="total-row">
              <td>Team</td>
              <td />
              <td className="num">{total.attackKills + total.serveAces + total.blockPoints}</td>
              <td className="num dim">{total.attackKills}/{total.attacksTotal}</td>
              <td className="num">
                {total.attacksTotal > 0
                  ? ((total.attackKills - total.attackErrors - total.attackBlocked) / total.attacksTotal).toFixed(3)
                  : '—'}
              </td>
              <td className="num">{total.serveAces}</td>
              <td className="num">{total.blockPoints}</td>
              <td className="num bad">{total.attackErrors + total.serveErrors + total.receptionErrors}</td>
              <td className="num dim">
                {total.receptionsTotal > 0
                  ? `${(((total.receptionPerfect + total.receptionPositive) / total.receptionsTotal) * 100).toFixed(0)}%`
                  : '—'}
              </td>
              <td className="num dim">{total.digsTotal}</td>
            </tr>
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="box-score">
      <div className="toolbar">
        <Segmented<0 | 1>
          size="sm"
          options={[[0, watched.homeName], [1, watched.awayName]]}
          value={side}
          onChange={setSide}
        />
        <span className="faint">{side === 0 ? homeCode : awayCode} · click a player for their profile</span>
      </div>
      {side === 0
        ? table(watched.result.stats.home, watched.result.homeSets, watched.result.awaySets)
        : table(watched.result.stats.away, watched.result.awaySets, watched.result.homeSets)}
    </div>
  );
}

/**
 * Per-rotation breakdown — the screen that tells a coach *where* a match was
 * lost, rather than merely that it was.
 */
function RotationAnalysis(): JSX.Element {
  const g = useGame();
  const watched = g.reviewLast()!;

  const table = (label: string, stats: typeof watched.result.stats.home): JSX.Element => (
    <div className="box-score">
      <h4 className="section-label">{label}</h4>
      <div className="box-table">
        <table className="data-table">
          <thead>
            <tr>
              <th>Rotation</th>
              <th className="num" title="Rallies played receiving">Rec</th>
              <th className="num" title="Side-out percentage">Side-out</th>
              <th className="num" title="Rallies played serving">Srv</th>
              <th className="num" title="Break-point percentage">Break</th>
              <th className="num">Net</th>
            </tr>
          </thead>
          <tbody>
            {stats.rotations.map((r, i) => {
              const so = sideOutPct(r);
              const bp = breakPointPct(r);
              const net = (r.sideOutsWon + r.servePointsWon) -
                ((r.receiveRallies - r.sideOutsWon) + (r.serveRallies - r.servePointsWon));
              return (
                <tr key={i}>
                  <td className="strong">P{i + 1}</td>
                  <td className="num dim">{r.receiveRallies}</td>
                  <td className={`num ${so > 0.68 ? 'good' : so < 0.55 ? 'bad' : ''}`}>
                    {r.receiveRallies > 0 ? `${(so * 100).toFixed(0)}%` : '—'}
                  </td>
                  <td className="num dim">{r.serveRallies}</td>
                  <td className={`num ${bp > 0.42 ? 'good' : bp < 0.30 ? 'bad' : ''}`}>
                    {r.serveRallies > 0 ? `${(bp * 100).toFixed(0)}%` : '—'}
                  </td>
                  <td className="num">
                    <span className={`net-badge ${net > 0 ? 'pos' : net < 0 ? 'neg' : ''}`}>
                      {net > 0 ? `+${net}` : net}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <>
      <div className="box-pair">
        {table(watched.homeName, watched.result.stats.home)}
        {table(watched.awayName, watched.result.stats.away)}
      </div>
      <p className="footnote">
        Rotations are named for the zone the setter occupies. Side-out above 68% is strong; below 55%
        is a rotation that needs a different first-ball option, change it under Tactics › Rotations.
      </p>
    </>
  );
}

/** Each club's last five results in a competition, oldest first. */
function formByClub(comp: Competition, world: World): Map<number, Array<'W' | 'L'>> {
  const form = new Map<number, Array<'W' | 'L'>>();
  const played = comp.fixtureIds
    .map((id) => world.fixtures[id])
    .filter((f) => f !== undefined && f.played)
    .sort((a, b) => a.day - b.day);
  for (const f of played) {
    const homeWon = f.homeSets > f.awaySets;
    for (const [club, won] of [[f.home, homeWon], [f.away, !homeWon]] as const) {
      const list = form.get(club) ?? [];
      list.push(won ? 'W' : 'L');
      if (list.length > 5) list.shift();
      form.set(club, list);
    }
  }
  return form;
}

export function TableScreen(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const comp = world.competitions[g.club!.leagueId];
  if (comp === undefined) return <Empty>No league assigned.</Empty>;
  return <LeagueTableView comp={comp} />;
}

/** Any league's table — and its playoff brackets once drawn. `titled` heads it with the league's name. */
export function LeagueTableView({ comp, titled = true }: { comp: Competition; titled?: boolean }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const me = world.userClubId;
  const [tab, setTab] = useState('table');
  /** A finished season's table to look at, or -1 for this one. */
  const [past, setPast] = useState(-1);
  const seasons = useMemo(() => pastSeasonsOf(world, comp.id), [world, comp.id, world.season]);

  const rows = [...comp.table].sort(compareTableRows);
  const { championship: champSize, relegation: relegationSize } = playoffBandSizes(comp);
  // The under-21 divisions (under21Leagues.ts): the last two of the first straight down, the second's playoff for promotion.
  const u21 = under21Zones(world, comp);
  const groups = playoffGroupsShown(world, comp);
  const activeGroup = groups.find((grp) => grp.id === tab);
  const form = formByClub(comp, world);
  // The press's tips for the table, once printed.
  const tips = predictionFor(world, comp.id);

  return (
    <>
      {(titled || groups.length > 0) && <div className="comp-bar">
        {titled && (
          <div className="comp-bar-title">
            <span className="comp-bar-name">{comp.name}</span>
            <span className="faint">Tier {comp.tier} · {comp.participants.length} clubs</span>
          </div>
        )}
        {(titled || groups.length > 0) && (
          <Segmented
            options={[
              ['table', 'Table'],
              ...groups.map((grp) => [grp.id, grp.label] as const),
              // The competition's own page has its statistics a tab of their own.
              ...(titled ? [['stats', 'Stats'] as const] : []),
            ]}
            value={tab}
            onChange={setTab}
          />
        )}
      </div>}

      {tab === 'stats' ? (
        <CompetitionStatsView comp={comp} />
      ) : activeGroup !== undefined ? (
        <Card title={activeGroup.label} icon="trophy">
          <BracketView group={activeGroup} world={world} />
        </Card>
      ) : (
        <Card
          title="League Table"
          icon="trophy"
          flush
          actions={(
            <span className="league-table-actions">
              <span className="faint">3 pts for a 3-0 or 3-1 win, 2 for 3-2, 1 for losing 2-3</span>
              {seasons.length > 0 && (
                <Dropdown size="sm" value={past} onChange={setPast} options={[
                  { value: -1, label: `${seasonLabel(world, world.season)} · this season` },
                  ...seasons.map((s) => ({ value: s, label: seasonLabel(world, s) })),
                ]} />
              )}
            </span>
          )}
        >
          {past >= 0 ? <PastTable comp={comp} season={past} /> : <div className="table-wrap">
            <table className="data-table league-table" style={{ '--rows': rows.length } as CSSProperties}>
              <thead>
                <tr>
                  <th className="num">Pos</th>
                  <th>Club</th>
                  <th className="num">P</th>
                  <th className="num">W</th>
                  <th className="num">L</th>
                  <th className="num">Sets</th>
                  <th className="num">Ratio</th>
                  <th>Form</th>
                  {tips !== undefined && <th className="num" title="Where the press tipped them before the season">Tip</th>}
                  <th className="num">Pts</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const zone = i < champSize ? 'zone-champ' : i >= rows.length - relegationSize ? 'zone-releg'
                    : i < u21.up ? 'zone-up' : i < u21.up + u21.playoffUp ? 'zone-po'
                      : i >= rows.length - u21.down ? 'zone-releg' : i >= rows.length - u21.down - u21.playoffDown ? 'zone-po' : '';
                  return (
                    <tr key={r.clubId} className={`${zone}${r.clubId === me ? ' me' : ''}`}>
                      <td className="num pos-cell">{i + 1}</td>
                      <td><ClubLink id={r.clubId} /></td>
                      <td className="num dim">{r.played}</td>
                      <td className="num">{r.won}</td>
                      <td className="num">{r.lost}</td>
                      <td className="num dim">{r.setsFor}:{r.setsAgainst}</td>
                      <td className="num dim">{setRatio(r).toFixed(2)}</td>
                      <td><FormGuide results={form.get(r.clubId) ?? []} /></td>
                      {tips !== undefined && (() => {
                        const tip = tips.order.indexOf(r.clubId) + 1;
                        const diff = r.played >= 3 && tip > 0 ? tip - (i + 1) : 0;
                        return (
                          <td className={`num tip-cell${diff >= 2 ? ' above' : diff <= -2 ? ' below' : ''}`}
                            title={tip > 0 ? `Tipped ${tip}${diff > 0 ? `, ${diff} above it` : diff < 0 ? `, ${-diff} below it` : ''}` : undefined}>
                            {tip > 0 ? tip : '–'}{diff >= 2 ? ' ▲' : diff <= -2 ? ' ▼' : ''}
                          </td>
                        );
                      })()}
                      <td className="num pts-cell">{r.points}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>}
        </Card>
      )}
      {tab !== 'stats' && activeGroup === undefined && past < 0 && champSize === 0 && u21.up + u21.down > 0 && (
        <p className="legend">
          {u21.up > 0 && <><span className="zone-key up" /> Champions, promoted</>}
          {u21.playoffUp + u21.playoffDown > 0 && <><span className="zone-key po" /> Promotion playoff, best of three</>}
          {u21.down > 0 && <><span className="zone-key releg" /> Last, relegated</>}
        </p>
      )}
      {tab !== 'stats' && activeGroup === undefined && past < 0 && champSize > 0 && (
        <p className="legend">
          <span className="zone-key champ" /> {under21Division(comp) === 2
            ? `Top ${champSize}, promotion playoff, the two finalists go up`
            : `Top ${champSize}, championship playoff`}
          {u21.down > 0 && <><span className="zone-key releg" /> {`Last ${u21.down}, relegated`}</>}
          {relegationSize > 0 && (
            <><span className="zone-key releg" /> {`Bottom ${relegationSize}, relegation playoff`}</>
          )}
        </p>
      )}
    </>
  );
}


/** A finished season's table, as the regular season left it, with who took the title. */
function PastTable({ comp, season }: { comp: Competition; season: number }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const rows = useMemo(() => pastLeagueTable(world, comp.id, season), [world, comp.id, season]);
  const champion = championOf(world, comp.id, season);
  return (
    <div className="table-wrap">
      <table className="data-table league-table">
        <thead>
          <tr>
            <th className="num">Pos</th><th>Club</th><th className="num">P</th><th className="num">W</th><th className="num">L</th>
            <th className="num">Sets</th><th className="num">Ratio</th><th className="num">Pts</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.clubId} className={r.clubId === world.userClubId ? 'me' : ''}>
              <td className="num pos-cell">{i + 1}</td>
              <td>
                <span className="past-club">
                  <ClubLink id={r.clubId} />
                  {r.clubId === champion && <span className="gold-text" title="Champions"><Icon name="trophy" size={13} /></span>}
                </span>
              </td>
              <td className="num dim">{r.played}</td>
              <td className="num">{r.won}</td>
              <td className="num">{r.lost}</td>
              <td className="num dim">{r.setsFor}:{r.setsAgainst}</td>
              <td className="num dim">{setRatio(r).toFixed(2)}</td>
              <td className="num pts-cell">{r.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {champion >= 0 && rows[0]?.clubId !== champion && (
        <p className="legend">The regular season's table, the trophy marks the champions, who took the title in the playoffs.</p>
      )}
    </div>
  );
}

/** A single-elimination bracket: one column per round, filled in as results
 *  come in. Rounds not yet reached show as empty "TBD" placeholders so the
 *  whole shape of the playoff is visible from the day it is drawn. */
export function BracketView({ group, world, comp }: { group: PlayoffGroup; world: World; comp?: Competition }): JSX.Element {
  // A cup's qualifying stops short of a final: only the rounds it plays.
  const totalRounds = cupKnockoutRounds(comp, group.seeds.length);

  return (
    <div className="bracket">
      {Array.from({ length: totalRounds }, (_, ri) => {
        const round = group.rounds[ri];
        const tieCount = 2 ** (knockoutRounds(group.seeds.length) - ri - 1);
        return (
          <div className="bracket-round" key={ri}>
            <div className="bracket-round-label">{cupRoundName(comp, ri, group.seeds.length)}</div>
            <div className="bracket-ties">
              {round !== undefined
                ? round.map((tie, ti) => (
                  <BracketTie key={ti} tie={tie} group={group} world={world} />
                ))
                : Array.from({ length: tieCount }, (_, ti) => (
                  <div className="bracket-tie bracket-tie-pending" key={ti}>
                    <span className="faint">TBD</span>
                  </div>
                ))}
              {/* The beaten semi-finalists play for third alongside the final. */}
              {ri === totalRounds - 1 && group.thirdPlace !== undefined && (
                <div className="bracket-third">
                  <div className="bracket-round-label">3rd place</div>
                  <BracketTie tie={group.thirdPlace} group={group} world={world} />
                </div>
              )}
            </div>
          </div>
        );
      })}
      {group.resolved && (
        <div className="bracket-round bracket-round-winner">
          <div className="bracket-round-label">Winner</div>
          <div className="bracket-tie">
            <div className="bracket-slot winner">
              <ClubLink id={group.finalOrder[0]} short />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function BracketTie({
  tie, group, world,
}: {
  tie: PlayoffTie;
  group: PlayoffGroup;
  world: World;
}): JSX.Element {
  const series = tie.games !== undefined;
  const fixture = tie.fixtureId >= 0 ? world.fixtures[tie.fixtureId] : undefined;
  const played = fixture !== undefined && fixture.played;
  // A series shows the games won; a single match, its sets — each against the right club.
  const wins = series ? seriesScore(world, group, tie) : null;
  const games = (tie.games ?? []).map((id) => world.fixtures[id]).filter((f) => f !== undefined && f.played);
  const scoreOf = (seed: number): number | string => {
    if (wins !== null) return games.length > 0 ? wins[seed === tie.homeSeed ? 0 : 1] : '';
    if (!played || fixture === undefined) return '';
    return fixture.home === group.seeds[seed] ? fixture.homeSets : fixture.awaySets;
  };

  const slot = (seed: number): JSX.Element | null => {
    if (seed === -1) return null;
    const clubId = group.seeds[seed];
    return (
      <div className={`bracket-slot${tie.winnerSeed === seed ? ' winner' : ''}`}>
        <span className="bracket-seed">{seed + 1}</span>
        <ClubLink id={clubId} short />
        <span className="bracket-score">{scoreOf(seed)}</span>
      </div>
    );
  };

  return (
    <div className="bracket-tie">
      {slot(tie.homeSeed)}
      {tie.awaySeed === -1
        ? <div className="bracket-slot bracket-bye"><span className="faint">Bye</span></div>
        : slot(tie.awaySeed)}
      {series && (
        <div className="bracket-games" title="Best of three: first to two wins">
          {games.length === 0
            ? <span className="faint">Best of 3</span>
            : games.map((f, i) => {
              const mine = f.home === group.seeds[tie.homeSeed];
              return <span key={i}>{mine ? f.homeSets : f.awaySets}-{mine ? f.awaySets : f.homeSets}</span>;
            })}
        </div>
      )}
    </div>
  );
}
