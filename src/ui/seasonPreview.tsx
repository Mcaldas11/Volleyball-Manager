/**
 * The season preview: the papers' look at the manager's league as it begins.
 * In the inbox, a short sheet with the way to the full screen; the screen, the
 * tips table, the favourites, dark horses and relegation picks, the summer's
 * big signings, the board's view, the players to watch, and in a real-data
 * world the real table.
 */

import type { JSX } from 'react';
import { POSITION_SHORT, type Position } from '../engine/model/positions.ts';
import { seasonLabel } from '../engine/season/pastSeasons.ts';
import { ordinal } from '../engine/world/inbox.ts';
import type { SeasonPreview } from '../engine/world/seasonPreview.ts';
import { Card, ClubCrest, Empty, money, PlayerFace, StatTile } from './components.tsx';
import { Icon } from './icons.tsx';
import { useGame } from './state.ts';

/** The newest preview in the inbox, if any. */
function latestPreview(g: ReturnType<typeof useGame>): SeasonPreview | undefined {
  const msgs = g.world?.messages ?? [];
  for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].seasonPreview !== undefined) return msgs[i].seasonPreview;
  return undefined;
}

/** In the inbox: the verdict, the top three, and the way to the full preview. */
export function SeasonPreviewSheet({ preview }: { preview: SeasonPreview }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const mine = preview.clubs.find((c) => c.clubId === preview.clubId);
  return (
    <div className="paper-report sp-sheet">
      <div className="paper-label">{world.competitions[preview.leagueId]?.name ?? 'League'} · {seasonLabel(world, preview.season)} preview</div>
      <div className="sp-mini">
        {preview.favourites.map((id, i) => {
          const club = world.clubs[id];
          return club === undefined ? null : (
            <span key={id} className={`sp-mini-row${id === preview.clubId ? ' ours' : ''}`}>
              <b>{i + 1}</b> <ClubCrest club={club} size={16} /> {club.name}
            </span>
          );
        })}
        {mine !== undefined && mine.tipped > 3 && (
          <span className="sp-mini-row ours"><b>{mine.tipped}</b> <ClubCrest club={world.clubs[mine.clubId]} size={16} /> {world.clubs[mine.clubId].name}</span>
        )}
      </div>
      <button className="primary sm" onClick={() => g.go('preview')}><Icon name="news" size={14} /> Open the Season Preview</button>
    </div>
  );
}

function Tag({ kind }: { kind: 'fav' | 'dark' | 'drop' }): JSX.Element {
  const text = kind === 'fav' ? 'Favourite' : kind === 'dark' ? 'Dark horse' : 'Relegation pick';
  return <span className={`sp-tag ${kind}`}>{text}</span>;
}

/** The full preview, on a screen of its own. */
export function SeasonPreviewScreen(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const pv = latestPreview(g);
  if (pv === undefined) {
    return (
      <Card title="Season Preview" icon="news">
        <Empty>The papers print their preview of your league a few days before its first match.</Empty>
      </Card>
    );
  }
  const store = world.players;
  const league = world.competitions[pv.leagueId];
  const mine = pv.clubs.find((c) => c.clubId === pv.clubId);
  const tagOf = (id: number): 'fav' | 'dark' | 'drop' | null =>
    pv.favourites.includes(id) ? 'fav' : pv.darkHorses.includes(id) ? 'dark' : pv.relegation.includes(id) ? 'drop' : null;
  const clubOf = (id: number): JSX.Element | null => {
    const c = world.clubs[id];
    return c === undefined ? <span className="dim">Free agent</span> : (
      <span className="club-link" onClick={(e) => { e.stopPropagation(); g.selectClub(id); }}><ClubCrest club={c} size={16} /> {c.shortName}</span>
    );
  };
  return (
    <div className="sp-page">
      <div className="tiles sp-tiles">
        <StatTile label="Tipped" value={mine !== undefined ? `${ordinal(mine.tipped)} of ${pv.clubs.length}` : '—'} sub={league?.name} />
        <StatTile label="Board target" value={`${ordinal(pv.board.target)} or better`} sub={seasonLabel(world, pv.season)} />
        <StatTile label="Squad on paper" value={mine !== undefined ? ordinal(mine.strength) : '—'} sub="by the best seven" />
        <StatTile label="Summer" value={mine !== undefined ? `${mine.ins} in · ${mine.outs} out` : '—'} />
      </div>
      <div className="sp-grid">
        <Card title={`The tips · ${league?.name ?? 'League'}`} icon="trophy" flush className="sp-table-card">
          <p className="sp-verdict pad">{pv.verdict}</p>
          <div className="sp-scroll">
            <table className="data-table sp-table">
              <thead>
                <tr><th className="num">#</th><th>Club</th><th className="num">On paper</th><th className="num">In</th><th className="num">Out</th><th /></tr>
              </thead>
              <tbody>
                {pv.clubs.map((c) => {
                  const club = world.clubs[c.clubId];
                  const tag = tagOf(c.clubId);
                  if (club === undefined) return null;
                  return (
                    <tr key={c.clubId} className={`clickable${c.clubId === pv.clubId ? ' sp-ours' : ''}`} onClick={() => g.selectClub(c.clubId)}>
                      <td className="num strong">{c.tipped}</td>
                      <td><span className="name-cell"><ClubCrest club={club} size={20} /><span className="strong">{club.name}</span></span></td>
                      <td className="num dim">{ordinal(c.strength)}</td>
                      <td className="num">{c.ins}</td>
                      <td className="num">{c.outs}</td>
                      <td>{tag !== null && <Tag kind={tag} />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="sp-col">
          <Card title="The board" icon="board" className="sp-board">
            <p>{pv.board.text}</p>
            {pv.board.principles.length > 0 && (
              <p className="dim">They will also judge the season on: {pv.board.principles.map((t) => t.toLowerCase()).join('; ')}.</p>
            )}
          </Card>
          <Card title="Players to watch" icon="star" flush className="sp-watch">
            <div className="sp-scroll">
              {pv.watch.map((w) => (
                <div key={w.p} className={`sp-person clickable${w.clubId === pv.clubId ? ' ours' : ''}`} onClick={() => g.select(w.p)}>
                  <PlayerFace playerId={store.id[w.p]} name={store.fullName(w.p)} size={34} />
                  <span className="sp-person-main">
                    <b>{store.fullName(w.p)} <span className="dim">{POSITION_SHORT[store.position[w.p] as Position]}</span></b>
                    <span className="dim">{w.why}</span>
                  </span>
                  {clubOf(w.clubId)}
                </div>
              ))}
            </div>
          </Card>
        </div>
        <div className="sp-col">
          <Card title="The big signings" icon="transfers" flush className="sp-signings">
            <div className="sp-scroll">
              {pv.signings.length === 0 ? <Empty>A quiet summer: nobody of note moved.</Empty> : pv.signings.map((s, i) => (
                <div key={`${s.p}-${i}`} className="sp-person clickable" onClick={() => g.select(s.p)}>
                  <PlayerFace playerId={store.id[s.p]} name={store.fullName(s.p)} size={30} />
                  <span className="sp-person-main">
                    <b>{store.fullName(s.p)}</b>
                    <span className="sp-move">{clubOf(s.from)} <Icon name="chevronRight" size={11} /> {clubOf(s.to)}</span>
                  </span>
                  <span className={s.fee > 0 ? 'gold-text' : 'dim'}>{s.fee > 0 ? money(s.fee) : 'Free'}</span>
                </div>
              ))}
            </div>
          </Card>
          {pv.real !== undefined && (
            <Card title="The real table today" icon="world" flush className="sp-real">
              <div className="sp-scroll">
                {pv.real.map((r) => {
                  const club = world.clubs[r.clubId];
                  const tipped = pv.clubs.find((c) => c.clubId === r.clubId)?.tipped ?? 0;
                  return club === undefined ? null : (
                    <div key={r.clubId} className={`sp-real-row${r.clubId === pv.clubId ? ' ours' : ''}`}>
                      <b>{r.place}</b><ClubCrest club={club} size={16} /><span>{club.name}</span>
                      <span className="dim">tipped {ordinal(tipped)}</span>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
