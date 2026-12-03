/**
 * The arena: its seats and its state, the crowds it has drawn, the building
 * work the board can be asked for, and how the supporters feel. Also the
 * small pieces other screens borrow: the supporters' mood, and a
 * head-to-head.
 */

import type { JSX } from 'react';
import { arenaConditionOf, conditionWord, renovationOption, seasonAverage, seatsOpen } from '../../engine/world/arena.ts';
import { projectedGate, ticketPriceOf, TICKET_PRICES } from '../../engine/world/commercial.ts';
import { fanMoodOf, fanMoodWord, supportersGroup } from '../../engine/world/fanMood.ts';
import { headToHead, rivalryInfo, rivalsOf } from '../../engine/world/rivals.ts';
import { expansionBlock, expansionOptions, fansOf } from '../../engine/world/supporters.ts';
import type { Club } from '../../engine/model/club.ts';
import { Bar, Card, ClubLink, Empty, KV, money, Paged, RivalTag, StatTile, formatInt } from '../components.tsx';
import { Icon } from '../icons.tsx';
import { useGame } from '../state.ts';

const pct = (a: number, b: number): number => Math.round((a / Math.max(1, b)) * 100);

/** The tone a mood is shown in. */
function moodTone(m: number): 'good' | 'warn' | 'bad' | undefined {
  return m >= 65 ? 'good' : m < 30 ? 'bad' : m < 45 ? 'warn' : undefined;
}

export function ArenaScreen(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const club = g.club!;
  const cond = arenaConditionOf(club);
  const mood = fanMoodOf(club);
  const avg = seasonAverage(world, club);
  const price = ticketPriceOf(club);
  const open = seatsOpen(club);
  const gates = [...(club.gates ?? [])].reverse();
  const season = gates.filter((x) => x.season === world.season);
  const best = season.reduce((b, x) => (x.crowd > b ? x.crowd : b), 0);
  return (
    <div className="arena-page">
      <div className="tiles">
        <StatTile label="Arena" value={formatInt(club.arenaCapacity)} sub={<>{club.arenaName}{open < club.arenaCapacity ? `, ${formatInt(open)} open during the works` : ''}</>} />
        <StatTile label="Condition" value={conditionWord(cond)} tone={cond < 40 ? 'warn' : undefined} sub={<Bar value={cond} wide />} />
        <StatTile label="Tickets" value={TICKET_PRICES.find(([p]) => p === price)?.[1] ?? `${Math.round(price * 100)}%`}
          sub={<span className="link" onClick={() => g.go('commercial')}>Set the prices</span>} />
        <StatTile label="Average crowd" value={avg > 0 ? formatInt(avg) : '—'}
          sub={avg > 0 ? `${pct(avg, club.arenaCapacity)}% full this season${best > 0 ? `, best ${formatInt(best)}` : ''}` : `about ${formatInt(projectedGate(world, club).crowd)} expected`} />
        <StatTile label="Supporters' mood" value={fanMoodWord(mood)} tone={moodTone(mood)} sub={<Bar value={mood} wide />} />
        <StatTile label="Following" value={formatInt(fansOf(club))} sub={`${(fansOf(club) / Math.max(1, club.arenaCapacity)).toFixed(1)} for every seat`} />
      </div>
      <div className="arena-grid">
        <Card title="Home crowds" icon="club" flush className="arena-history">
          {gates.length === 0 ? <Empty>No home match yet. Every crowd is counted here.</Empty> : (
            <Paged className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Date</th><th>Opponent</th><th>Competition</th><th className="num">Crowd</th><th className="num">Full</th><th className="num">Gate</th></tr></thead>
                <tbody>
                  {gates.map((x) => (
                    <tr key={`${x.day}-${x.opp}`} className={x.derby ? 'arena-derby' : undefined}>
                      <td className="dim">{g.dateLabelForDay(x.day)}</td>
                      <td className="strong"><ClubLink id={x.opp} />{x.derby && <RivalTag kind={rivalryInfo(world, club.id, x.opp)?.kind ?? 'derby'} />}</td>
                      <td className="dim">{world.competitions[x.competitionId]?.name ?? ''}</td>
                      <td className="num">{formatInt(x.crowd)}</td>
                      <td className="num"><span className="arena-fill"><i style={{ width: `${pct(x.crowd, x.seats)}%` }} /></span> {pct(x.crowd, x.seats)}%</td>
                      <td className="num">{money(x.gate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Paged>
          )}
        </Card>
        <div className="arena-col">
          <ArenaWorksCard />
          <LeagueCrowdsCard club={club} />
        </div>
        <div className="arena-col">
          <FanMoodCard full />
          <RivalsCard club={club} />
        </div>
      </div>
    </div>
  );
}

/** The building work the board can be asked for: a new stand, or the old place done up. */
function ArenaWorksCard(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const club = g.club!;
  const project = club.arenaProject;
  const block = expansionBlock(world, club);
  const reno = renovationOption(club);
  return (
    <Card title="Building work" icon="board" className="arena-works">
      {project !== undefined ? (
        <p className="biz-status">
          {project.stage === 'asked'
            ? `${project.kind === 'renovate' ? 'Renovation' : `${formatInt(project.seats)} new seats`} with the board, answer by ${g.dateLabelForDay(project.until)}`
            : project.kind === 'renovate'
              ? `Renovation under way, done ${g.dateLabelForDay(project.until)}. ${formatInt(project.closed ?? 0)} seats closed meanwhile.`
              : `${formatInt(project.seats)} seats being built, open ${g.dateLabelForDay(project.until)}. ${formatInt(project.closed ?? 0)} seats closed meanwhile.`}
        </p>
      ) : (
        <p className="biz-note">The board pays up front if the club has well over the cost in the bank and they trust you. Some seats close while the builders are in.</p>
      )}
      <div className="arena-options">
        {expansionOptions(club).map((o) => (
          <button key={o.seats} className="sm" disabled={block !== null}
            title={block ?? `${money(o.cost)}, about ${Math.round(o.days / 30)} months' work, ${formatInt(o.closed)} seats closed meanwhile`}
            onClick={() => g.requestExpansion(o.seats)}>
            <Icon name="board" size={13} /> New stand +{formatInt(o.seats)} · {money(o.cost)}
          </button>
        ))}
        <button className="sm" disabled={block !== null || reno === null}
          title={block ?? (reno === null ? 'The arena is in fine shape.' : `${money(reno.cost)}, about ${Math.max(1, Math.round(reno.days / 30))} months' work, ${formatInt(reno.closed)} seats closed meanwhile`)}
          onClick={() => g.requestRenovation()}>
          <Icon name="club" size={13} /> Renovate{reno !== null ? ` · ${money(reno.cost)}` : ''}
        </button>
      </div>
      {block !== null && project === undefined && <span className="faint biz-why">{block}</span>}
    </Card>
  );
}

/** The league's crowds this season, biggest first. */
function LeagueCrowdsCard({ club }: { club: Club }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const comp = world.competitions[club.leagueId];
  const rows = (comp?.participants ?? []).map((id) => world.clubs[id]).filter((c): c is Club => c !== undefined)
    .map((c) => ({ c, avg: seasonAverage(world, c) }))
    .sort((a, b) => b.avg - a.avg || b.c.arenaCapacity - a.c.arenaCapacity);
  return (
    <Card title="Crowds in the league" icon="stats" flush className="arena-league">
      <Paged className="table-wrap">
        <table className="data-table">
          <thead><tr><th>#</th><th>Club</th><th className="num">Average</th><th className="num">Seats</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.c.id} className={r.c.id === club.id ? 'me' : undefined}>
                <td className="dim">{i + 1}</td>
                <td className="strong"><ClubLink id={r.c.id} short /></td>
                <td className="num">{r.avg > 0 ? formatInt(r.avg) : '—'}</td>
                <td className="num dim">{formatInt(r.c.arenaCapacity)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Paged>
    </Card>
  );
}

/** The club's rivals, and how it has done against them. */
function RivalsCard({ club }: { club: Club }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const rivals = rivalsOf(world, club.id).slice(0, 6);
  return (
    <Card title="Rivals" icon="swap" className="arena-rivals">
      {rivals.length === 0 ? <Empty>No derby for this club: no other club in its city or region.</Empty> : (
        <div className="arena-rival-list">
          {rivals.map((r) => {
            const h = headToHead(world, club.id, r.clubId);
            return (
              <div key={r.clubId} className="arena-rival">
                <span><ClubLink id={r.clubId} /> <RivalTag kind={r.kind} /></span>
                <span className="faint">{h.played === 0 ? 'No meetings yet' : `W${h.wins} L${h.losses}`}</span>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

/** How the supporters feel, and what moved them lately. `full` adds the list. */
export function FanMoodCard({ full = false }: { full?: boolean }): JSX.Element | null {
  const g = useGame();
  const club = g.club;
  if (club === null) return null;
  const mood = fanMoodOf(club);
  const log = [...(club.fanLog ?? [])].reverse().slice(0, full ? 8 : 2);
  return (
    <Card title="The supporters" icon="squad" className={`fan-mood${full ? ' full' : ''}`}>
      <div className="fan-mood-head">
        <b className={`fan-mood-word tone-${moodTone(mood) ?? 'plain'}`}>{fanMoodWord(mood)}</b>
        <span className="faint">{supportersGroup(club)}</span>
      </div>
      <div className="fan-mood-bar"><i style={{ left: `calc(${mood}% - 1px)` }} /></div>
      {log.length === 0
        ? <p className="faint fan-mood-none">Nothing has stirred them yet this season.</p>
        : (
          <ul className="fan-mood-log">
            {log.map((e, i) => (
              <li key={i}>
                <span className={e.delta >= 0 ? 'good' : 'bad'}>{e.delta >= 0 ? '▲' : '▼'}</span>
                <span>{e.text}</span>
                <small className="faint">{g.dateLabelForDay(e.day)}</small>
              </li>
            ))}
          </ul>
        )}
      {full && <KV k="What it does">Bigger crowds, a louder arena, a lift in the dressing room, and the board notice</KV>}
    </Card>
  );
}

/** The head-to-head of two clubs, the first's side first: the record and the last meetings. */
export function HeadToHeadPanel({ a, b, limit = 5 }: { a: number; b: number; limit?: number }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const h = headToHead(world, a, b);
  const info = rivalryInfo(world, a, b);
  const ca = world.clubs[a];
  const cb = world.clubs[b];
  return (
    <div className="paper-report h2h">
      <div className="paper-label">Head to head{info !== null ? `, ${info.title}` : ''}</div>
      {h.played === 0 ? <p className="faint">No meetings on record yet.</p> : (
        <>
          <div className="h2h-record">
            <span><b>{h.wins}</b> {ca?.shortName ?? ''}</span>
            <span className="faint">{h.played} played · sets {h.setsFor}-{h.setsAgainst}</span>
            <span>{cb?.shortName ?? ''} <b>{h.losses}</b></span>
          </div>
          <div className="h2h-split"><i style={{ width: `${pct(h.wins, h.played)}%` }} /></div>
          <ul className="h2h-list">
            {h.meetings.slice(0, limit).map((m) => (
              <li key={`${m.day}-${m.home}`}>
                <small className="faint">{g.dateLabelForDay(m.day)}</small>
                <span>{world.clubs[m.home]?.shortName ?? ''} <b>{m.homeSets}-{m.awaySets}</b> {world.clubs[m.home === a ? b : a]?.shortName ?? ''}</span>
                <i className={m.won ? 'w' : 'l'}>{m.won ? 'W' : 'L'}</i>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
