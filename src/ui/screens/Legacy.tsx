/**
 * The manager's legacy, a Career page that grows each season: the timeline of
 * his career, his seasons, his records, the players he gave a debut to and
 * the ones he developed, and his milestones.
 */

import { useMemo, useState, type JSX } from 'react';
import { seasonLabel } from '../../engine/season/pastSeasons.ts';
import { ordinal } from '../../engine/world/inbox.ts';
import { legacyOf, type LegacyEvent, type LegacyResult } from '../../engine/world/legacy.ts';
import { Card, ClubCrest, Empty, PlayerFace, StatTile } from '../components.tsx';
import { Icon, type IconName } from '../icons.tsx';
import { useGame } from '../state.ts';

/** "1 club", "3 clubs". */
const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

const EVENT_ICON: Readonly<Record<LegacyEvent['kind'], IconName>> = {
  job: 'contract', season: 'stats', trophy: 'trophy', promoted: 'arrowRight', relegated: 'alert', sacked: 'exit',
  left: 'exit', award: 'star', national: 'world', milestone: 'check',
};

function Result({ r, label }: { r: LegacyResult | null; label: string }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const opp = r !== null ? world.clubs[r.opponent] : undefined;
  return (
    <div className="lg-record">
      <span className="lg-record-label">{label}</span>
      {r === null ? <span className="dim">—</span> : (
        <>
          <b>{r.score}</b>
          <span className="dim">v {opp !== undefined ? <span className="club-link" onClick={() => g.selectClub(opp.id)}>{opp.name}</span> : '?'} · {g.dateLabelForDay(r.day)}</span>
        </>
      )}
    </div>
  );
}

export function LegacyScreen(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const store = world.players;
  // Read once a day: the page reads every match of the career.
  const legacy = useMemo(() => legacyOf(world), [world, world.day, world.career.jobs.length]);
  const [players, setPlayers] = useState<'debuts' | 'developed'>('debuts');
  const { seasons, timeline, records, debuts, developed, milestones } = legacy;
  const trophies = world.career.jobs.reduce((n, j) => n + j.trophies.length, 0);
  const promotions = seasons.filter((s) => s.promoted === true).length;
  const sackings = world.career.jobs.filter((j) => j.exit === 'sacked').length;
  const club = (id: number): JSX.Element | null => {
    const c = world.clubs[id];
    return c === undefined ? null : <span className="club-link" onClick={() => g.selectClub(id)}><ClubCrest club={c} size={16} /> {c.shortName}</span>;
  };
  const list = players === 'debuts' ? debuts : developed;
  return (
    <div className="lg-page">
      <div className="tiles lg-tiles">
        <StatTile label="Seasons" value={seasons.length} sub={count(new Set(world.career.jobs.map((j) => j.clubId)).size, 'club')} />
        <StatTile label="Matches" value={records.matches} sub={`${records.won}W ${records.lost}L`} />
        <StatTile label="Trophies" value={trophies} tone={trophies > 0 ? 'gold' : undefined} />
        <StatTile label="Promotions" value={promotions} tone={promotions > 0 ? 'good' : undefined} />
        <StatTile label="Sackings" value={sackings} tone={sackings > 0 ? 'bad' : undefined} />
        {world.awardsCeremony !== undefined && (
          <button className="lg-night" onClick={() => g.openCeremony()}>
            <Icon name="star" size={16} />
            <span><b>Awards night</b><small>{seasonLabel(world, world.awardsCeremony.season)}, watch it again</small></span>
          </button>
        )}
      </div>
      <div className="lg-grid">
        <Card title="Timeline" icon="career" flush className="lg-card">
          <div className="lg-scroll">
            {timeline.length === 0 ? <Empty>Your story starts with your first job.</Empty> : timeline.map((e, i) => (
              <div key={i} className={`lg-event ${e.kind}`}>
                <span className="lg-event-icon"><Icon name={EVENT_ICON[e.kind]} size={13} /></span>
                <span className="lg-event-main">
                  <b>{e.title}</b>
                  {e.detail !== undefined && <span className="dim">{e.detail}</span>}
                </span>
                <span className="lg-event-side">
                  {e.clubId !== undefined && club(e.clubId)}
                  <span className="dim">{e.kind === 'season' ? seasonLabel(world, e.season) : g.dateLabelForDay(e.day)}</span>
                </span>
              </div>
            ))}
          </div>
        </Card>
        <div className="lg-col">
          <Card title="Seasons" icon="stats" flush className="lg-card">
            <div className="lg-scroll">
              {seasons.length === 0 ? <Empty>Your first season goes on the record when it ends.</Empty> : (
                <table className="data-table lg-seasons">
                  <thead><tr><th>Season</th><th>Club</th><th>League</th><th className="num">Pos</th><th className="num">Target</th><th /></tr></thead>
                  <tbody>
                    {[...seasons].reverse().map((s) => (
                      <tr key={s.season}>
                        <td className="dim">{seasonLabel(world, s.season)}</td>
                        <td>{club(s.clubId)}</td>
                        <td className="dim lg-league">{s.league}</td>
                        <td className={`num strong${s.pos === 1 ? ' gold-text' : ''}`}>{ordinal(s.pos)}<span className="dim">/{s.teams}</span></td>
                        <td className={`num ${s.target === 0 ? 'dim' : s.pos <= s.target ? 'good' : 'bad'}`}>{s.target > 0 ? ordinal(s.target) : '—'}</td>
                        <td className="lg-marks">
                          {s.trophies.length > 0 && <span className="gold-text" title={s.trophies.map((t) => world.competitions[t]?.name).join(', ')}><Icon name="trophy" size={12} />{s.trophies.length}</span>}
                          {s.promoted === true && <span className="good">Up</span>}
                          {s.relegated === true && <span className="bad">Down</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Card>
          <Card title="Records" icon="trophy" className="lg-records">
            <Result r={records.biggestWin} label="Biggest win" />
            <Result r={records.heaviestDefeat} label="Heaviest defeat" />
            <div className="lg-record">
              <span className="lg-record-label">Longest winning run</span>
              {records.longestRun === null ? <span className="dim">—</span> : (
                <><b>{count(records.longestRun.wins, 'win')}</b><span className="dim">{world.clubs[records.longestRun.clubId]?.name} · {g.dateLabelForDay(records.longestRun.from)} to {g.dateLabelForDay(records.longestRun.to)}</span></>
              )}
            </div>
            <div className="lg-record">
              <span className="lg-record-label">Most league points</span>
              {records.mostPoints === null ? <span className="dim">—</span> : (
                <><b>{records.mostPoints.points} {records.mostPoints.points === 1 ? 'pt' : 'pts'}</b><span className="dim">{world.clubs[records.mostPoints.clubId]?.name} · {seasonLabel(world, records.mostPoints.season)}</span></>
              )}
            </div>
            <div className="lg-record">
              <span className="lg-record-label">Most wins in a season</span>
              {records.mostWins === null ? <span className="dim">—</span> : (
                <><b>{records.mostWins.wins}</b><span className="dim">{world.clubs[records.mostWins.clubId]?.name} · {seasonLabel(world, records.mostWins.season)}</span></>
              )}
            </div>
          </Card>
        </div>
        <div className="lg-col">
          <Card title="Your players" icon="squad" flush className="lg-card"
            actions={(
              <div className="seg sm">
                <button className={players === 'debuts' ? 'on' : ''} onClick={() => setPlayers('debuts')}>Debuts ({debuts.length})</button>
                <button className={players === 'developed' ? 'on' : ''} onClick={() => setPlayers('developed')}>Developed</button>
              </div>
            )}>
            <div className="lg-scroll">
              {list.length === 0
                ? <Empty>{players === 'debuts' ? 'Nobody has made a senior debut under you yet.' : 'Nobody has come on in your hands yet.'}</Empty>
                : list.map((x) => (
                  <div key={`${x.p}-${x.clubId}`} className="lg-player clickable" onClick={() => g.select(x.p)}>
                    <PlayerFace playerId={store.id[x.p]} name={store.fullName(x.p)} size={30} />
                    <span className="lg-player-main">
                      <b>{store.fullName(x.p)}</b>
                      <span className="dim">{players === 'debuts' ? `Debut ${g.dateLabelForDay(x.day ?? 0)}` : `Ability ${x.from ?? 0} to ${x.to ?? 0}`}</span>
                    </span>
                    {players === 'developed' && <span className="good">+{(x.to ?? 0) - (x.from ?? 0)}</span>}
                    {club(x.clubId)}
                  </div>
                ))}
            </div>
          </Card>
          <Card title={`Milestones (${milestones.length})`} icon="check" flush className="lg-card">
            <div className="lg-scroll">
              {milestones.length === 0 ? <Empty>Your milestones will be here.</Empty> : milestones.map((m, i) => (
                <div key={i} className="lg-event milestone">
                  <span className="lg-event-icon"><Icon name="check" size={13} /></span>
                  <span className="lg-event-main"><b>{m.title}</b>{m.detail !== undefined && <span className="dim">{m.detail}</span>}</span>
                  <span className="lg-event-side dim">{g.dateLabelForDay(m.day)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
