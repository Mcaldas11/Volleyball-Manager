import { PortraitButton } from '../portraitEditor.tsx';
import { useRef, useState, type JSX, type ReactNode } from 'react';
import { DirectorDialog } from './Recruitment.tsx';
import { PlayerCompare } from './Compare.tsx';
import { AbilityChart } from '../abilityChart.tsx';
import { feeText, youthRound, youthRoundDay, youthTable, type YouthLeague } from '../../engine/world/youth.ts';
import { Dropdown, type DropOption } from '../dropdown.tsx';
import { ConfirmDialog } from '../confirmDialog.tsx';
import { PATH_NAMES } from '../../engine/world/academyPlans.ts';
import type { TimelineItem } from '../../engine/world/playerTimeline.ts';
import { AcademyDevelopment, AcademyFacilities, AcademyInternationals, AcademyPlans, AcademyRecruitment, AcademyTraining, AcademyUnder21 } from './AcademyPlus.tsx';
import {
  ATTR_LABELS, HIDDEN_ATTR_SET, MENTAL_ATTRS, PHYSICAL_ATTRS, TECHNICAL_ATTRS,
  type AttributeName,
} from '../../engine/model/attributes.ts';
import {
  MAX_SQUAD, POSITION_NAMES, POSITION_SHORT, POSITIONS, familiarityLabel, Position,
} from '../../engine/model/positions.ts';
import { PlayerFlag, type PlayerStore } from '../../engine/model/players.ts';
import { TRAIT_HINTS, TRAIT_NAMES, traitsOf } from '../../engine/model/traits.ts';
import { NATIONS } from '../../engine/world/nations.ts';
import { secondNation, tiedNation } from '../../engine/world/internationals.ts';
import { canRecall, coachTalkBlock, PLAYING_TIME_NAMES } from '../../engine/world/loans.ts';
import { buyClauseBlock } from '../../engine/world/loanClauses.ts';
import { appsLabel, averageRating, positionsPlayed, seasonRecords, seasonTotals, type CompetitionRecord } from '../../engine/world/records.ts';
import { accoladeTitle, playerAccolades } from '../../engine/world/accolades.ts';
import { STAFF_ROLE_NAMES } from '../../engine/model/staff.ts';
import { contractEndSeason, type World, ageToday } from '../../engine/world/world.ts';
import { AGENT_STYLE_NAMES, agentOf, extrasOf, optionBlock } from '../../engine/world/contractTerms.ts';
import {
  abilityClass, attrClass, Bar, Card, ClubCrest, ClubLink, Empty, Flag, KV, money, Morale, PlayerFace, Pos,
  ListPager, RatingBadge, Segmented, SortTh, StarMeter, StatTile, Status, sortBy, useDismiss, useFitGrid, useFitList, useSort,
} from '../components.tsx';
import { Icon, type IconName } from '../icons.tsx';
import { ClubHistoryCard } from '../clubHistory.tsx';
import { affiliatesOf } from '../../engine/world/affiliates.ts';
import { useGame } from '../state.ts';
import { hasPlayerHighlights, PlayerHighlights } from '../highlightReel.tsx';
import { ShirtNumber } from '../shirtNumber.tsx';
import { BondRow } from './DressingRoom.tsx';
import { reserveAppsOf } from '../../engine/world/reserves.ts';
import { matchFitness } from '../../engine/world/congestion.ts';

type SquadSort =
  | 'number' | 'name' | 'pos' | 'age' | 'height' | 'spike' | 'block' | 'ability' | 'potential'
  | 'condition' | 'morale' | 'wage' | 'contract' | 'apps' | 'rating';

/** "2026/27" for a 0-based season index. */
export function seasonLabel(world: World, season: number): string {
  const y = world.startYear + season;
  return `${y}/${String((y + 1) % 100).padStart(2, '0')}`;
}


type SquadView = 'sport' | 'physical' | 'contract';

/** What the squad screen was showing, per career: the player picked, the search, the filter, the view. */
const SQUAD_VIEW = new WeakMap<World, { selected: number; query: string; position: number; view: SquadView }>();

const SQUAD_POS_FILTER: ReadonlyArray<readonly [number, string]> = [[-1, 'All'], ...POSITIONS.map((p) => [p, POSITION_SHORT[p]] as const)];

/** The four attributes the dossier shows for a player of each kind. */
function keyAttrsFor(pos: Position): AttributeName[] {
  if (pos === Position.Setter) return ['setting', 'ballControl', 'servingAccuracy', 'composure'];
  if (pos === Position.Libero) return ['reception', 'digging', 'ballControl', 'agility'];
  return ['spikeTechnique', 'blocking', 'servingPower', 'verticalJump'];
}

/**
 * The first team as a workspace: the starting six on a court on the left, the
 * roster in the middle (sporting, physical or contract view), and the player
 * picked in it on the right — a click inspects him, a double-click opens him.
 */
export function SquadScreen(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const club = g.club!;
  const store = world.players;
  const squad = g.squad();
  const selection = g.clubLineup();
  const starters = new Set(selection?.lineup ?? []);
  const away = g.loanedOut();
  const awayAt = new Map(away.map((l) => [l.playerIdx, l]));
  const arriving = g.arrivals();
  const arrivingAt = new Map(arriving.map((m) => [m.playerIdx, m]));
  const borrowed = new Set(squad.filter((p) => g.loanOf(p) !== null));
  const everyone = [...new Set([...squad, ...awayAt.keys(), ...arrivingAt.keys()])];
  const totals = new Map(everyone.map((p) => [p, seasonTotals(world, p)]));
  const remembered = SQUAD_VIEW.get(world);
  const [posFilter, setPosFilter] = useState(remembered?.position ?? -1);
  const [query, setQuery] = useState(remembered?.query ?? '');
  const [view, setView] = useState<SquadView>(remembered?.view ?? 'sport');
  const [picked, setPicked] = useState(() => remembered?.selected ?? squad[0] ?? -1);
  const [sort, onSort] = useSort<SquadSort>('ability');
  SQUAD_VIEW.set(world, { selected: picked, query, position: posFilter, view });
  const wrapRef = useRef<HTMLDivElement>(null);
  const shown = everyone.filter((p) => (posFilter < 0 || store.position[p] === posFilter) &&
    store.fullName(p).toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const fit = useFitList(wrapRef, shown.length, { min: 26, max: 46 });

  if (squad.length === 0) return <Empty>No players under contract.</Empty>;

  const sel = everyone.includes(picked) ? picked : squad[0];
  const age = (p: number): number => ageToday(world, p);
  const avgRating = (p: number): number => averageRating(totals.get(p)!);
  const injured = squad.filter((p) => store.injuryDaysLeft[p] > 0).length;
  const avgAge = squad.reduce((s, p) => s + age(p), 0) / squad.length;
  const avgAbility = Math.round(squad.reduce((s, p) => s + store.currentAbility[p], 0) / squad.length);
  const wageBill = g.wageBill();
  const endsThisSeason = (p: number): boolean => contractEndSeason(store.contractUntil[p]) <= world.season;
  const expiring = [...squad, ...awayAt.keys()].filter((p) => !borrowed.has(p) && endsThisSeason(p)).length;
  const sorter = (p: number, k: SquadSort): number | string => {
    switch (k) {
      case 'number': return g.shirtNumber(p) ?? 100;
      case 'name': return store.fullName(p);
      case 'pos': return store.position[p];
      case 'age': return age(p);
      case 'height': return store.heightCm[p];
      case 'spike': return store.spikeReachCm[p];
      case 'block': return store.blockReachCm[p];
      case 'potential': return store.potentialAbility[p];
      case 'condition': return store.condition[p];
      case 'morale': return store.morale[p];
      case 'wage': return store.wage[p];
      case 'contract': return store.contractUntil[p];
      case 'apps': return totals.get(p)!.apps;
      case 'rating': return avgRating(p);
      default: return store.currentAbility[p];
    }
  };
  const rows = sortBy(shown, sort, sorter);
  const keyAttrs = keyAttrsFor(store.position[sel] as Position);
  const liberos = selection === null ? [] : [selection.libero, selection.defensiveLibero].filter((p, i, a) => p >= 0 && a.indexOf(p) === i);

  return (
    <div className="athlete-workspace">
      <header className="athlete-heading">
        <div>
          <span className="athlete-eyebrow">SPORTING DEPARTMENT</span>
          <h1>Your team. Your decisions.</h1>
          <p>
            <ClubCrest club={club} size={20} /> <span translate="no">{club.name}</span> <span>·</span>{' '}
            <span>{squad.length} players</span> <span>·</span> <span>{squad.length - injured} available</span>
            {squad.some((p) => g.isReserve(p)) && <><span>·</span> <span>{squad.filter((p) => g.isReserve(p)).length} in the reserves</span></>}
          </p>
        </div>
        <div className="athlete-head-actions">
          <button onClick={() => g.go('youth')}><Icon name="youth" size={16} /> Academy</button>
          <button onClick={() => g.go('planner')}><Icon name="calendar" size={16} /> Squad plan</button>
        </div>
      </header>

      <div className="athlete-summary">
        <div>
          <span>Squad size</span>
          <b>{g.squadSize()}<small> / {MAX_SQUAD}</small></b>
          <small>{arriving.length} arriving · {away.length} out on loan</small>
        </div>
        <div>
          <span>Average ability</span>
          <b>{avgAbility}</b>
          <small><StarMeter value={avgAbility} size={12} /></small>
        </div>
        <div>
          <span>Average age</span>
          <b>{avgAge.toFixed(1)}</b>
          <small>years</small>
        </div>
        <div>
          <span>Wage bill</span>
          <b className={wageBill > club.finances.wageBudget ? 'neg' : ''}>{money(wageBill)}</b>
          <small>of {money(club.finances.wageBudget)} budget</small>
        </div>
        <button onClick={() => { setView('contract'); if (sort.key !== 'contract') onSort('contract'); }}>
          <span>Expiring contracts</span>
          <b>{expiring}</b>
          <small>Review commitments <Icon name="arrowRight" size={12} /></small>
        </button>
      </div>

      <div className="athlete-roster-grid">
        <aside className="athlete-lineup">
          <header>
            <div>
              <span className="athlete-eyebrow">MATCH PREPARATION</span>
              <h2>Starting six</h2>
            </div>
            <button className="icon-btn" onClick={() => g.go('lineup')} title="Edit team sheet"><Icon name="tactics" size={18} /></button>
          </header>
          {selection !== null ? (
            <>
              <div className="athlete-court" aria-label="Starting six on court">
                <span className="athlete-net" />
                <span className="athlete-attack-line" />
                {[3, 2, 1, 4, 5, 0].map((zone) => {
                  const p = selection.lineup[zone];
                  return p >= 0 ? (
                    <button key={zone} className={`athlete-court-player${sel === p ? ' selected' : ''}`} onClick={() => setPicked(p)} title={store.fullName(p)}>
                      <small className="athlete-zone">{zone + 1}</small>
                      <PlayerFace playerId={store.id[p]} name={store.fullName(p)} size={48} />
                      <strong>{store.surname(p)}</strong>
                      <Pos pos={store.position[p] as Position} />
                    </button>
                  ) : <span key={zone} className="athlete-empty-zone">{zone + 1}</span>;
                })}
              </div>
              <div className="athlete-libero-strip">
                <span>Libero</span>
                {liberos.map((p) => (
                  <button key={p} className={sel === p ? 'selected' : ''} onClick={() => setPicked(p)}>
                    <PlayerFace playerId={store.id[p]} name={store.fullName(p)} size={28} />
                    <b>{store.surname(p)}</b>
                    <Pos pos={Position.Libero} />
                  </button>
                ))}
              </div>
            </>
          ) : <Empty>No team sheet selected.</Empty>}
          <p className="athlete-court-note">The libero replaces a back-row player.</p>
          <button className="primary athlete-wide" onClick={() => g.go('lineup')}>Edit team sheet <Icon name="arrowRight" size={15} /></button>
          <div className="athlete-availability">
            <span>Squad availability</span>
            <b>{squad.length - injured}/{squad.length}</b>
            <Bar value={((squad.length - injured) / squad.length) * 100} wide />
            {injured > 0 && <small className="warn-text">{injured} players injured</small>}
          </div>
          <button className="athlete-wide" onClick={() => g.go('training')}><Icon name="training" size={16} /> Individual training</button>
        </aside>

        <section className="athlete-roster">
          <header className="athlete-roster-head">
            <h2>First team</h2>
            <span>{rows.length} / {everyone.length}</span>
            <Dropdown<SquadView>
              value={view}
              onChange={setView}
              searchable={false}
              size="sm"
              options={[
                { value: 'sport', label: 'Sporting view' },
                { value: 'physical', label: 'Physical profile' },
                { value: 'contract', label: 'Contracts and status' },
              ]}
            />
          </header>
          <div className="athlete-toolbar">
            <label className="athlete-search">
              <Icon name="search" size={15} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a player" aria-label="Find a player" />
            </label>
            <Segmented size="sm" options={SQUAD_POS_FILTER} value={posFilter} onChange={setPosFilter} />
          </div>
          <div className="table-wrap athlete-table-wrap" ref={wrapRef}>
            <table className={`data-table athlete-roster-table view-${view}`}>
              <thead>
                <tr>
                  <SortTh k="number" sort={sort} onSort={onSort} title="Shirt number, click one to change it">No.</SortTh>
                  <SortTh k="name" sort={sort} onSort={onSort}>Player</SortTh>
                  <SortTh k="pos" sort={sort} onSort={onSort}>Pos</SortTh>
                  {view === 'sport' && (
                    <>
                      <SortTh k="ability" sort={sort} onSort={onSort} num>Ability</SortTh>
                      <SortTh k="potential" sort={sort} onSort={onSort} num>Pot</SortTh>
                      <SortTh k="condition" sort={sort} onSort={onSort}>Cond</SortTh>
                      <SortTh k="morale" sort={sort} onSort={onSort}>Morale</SortTh>
                      <SortTh k="apps" sort={sort} onSort={onSort} num title="Matches this season: started, and off the bench in brackets">Apps</SortTh>
                      <SortTh k="rating" sort={sort} onSort={onSort} num title="Average match rating this season">Av Rat</SortTh>
                    </>
                  )}
                  {view === 'physical' && (
                    <>
                      <SortTh k="age" sort={sort} onSort={onSort} num>Age</SortTh>
                      <th>Nat</th>
                      <SortTh k="height" sort={sort} onSort={onSort} num>Height</SortTh>
                      <SortTh k="spike" sort={sort} onSort={onSort} num title="Spike reach">Spike</SortTh>
                      <SortTh k="block" sort={sort} onSort={onSort} num title="Block reach">Block</SortTh>
                      <SortTh k="condition" sort={sort} onSort={onSort}>Cond</SortTh>
                    </>
                  )}
                  {view === 'contract' && (
                    <>
                      <SortTh k="wage" sort={sort} onSort={onSort} num>Wage</SortTh>
                      <SortTh k="contract" sort={sort} onSort={onSort} num title="Contract ends on 30 June of">Ends</SortTh>
                      <th>Status</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.slice(fit.from, fit.to).map((p) => {
                  const out = awayAt.get(p);
                  const incoming = arrivingAt.get(p);
                  return (
                    <tr
                      key={p}
                      className={`clickable${sel === p ? ' selected' : ''}${out !== undefined || incoming !== undefined ? ' row-away' : ''}`}
                      onClick={() => setPicked(p)}
                      onDoubleClick={() => g.select(p)}
                      aria-selected={sel === p}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <ShirtNumber p={p} editable={out === undefined && incoming === undefined && !borrowed.has(p)} />
                      </td>
                      <td>
                        <button className="athlete-player-cell" onClick={() => setPicked(p)}>
                          <PlayerFace playerId={store.id[p]} name={store.fullName(p)} size={34} />
                          <span>
                            <b translate="no">
                              {store.fullName(p)}
                              {store.clubId[p] !== club.id && club.under21Of !== undefined && (
                                <span className="u21-first-team" title="On the senior club's books: he plays for you on your match days">1st team</span>
                              )}
                              {g.isReserve(p) && <span className="reserve-tag" title="In the reserves: he plays for them each week and is left out of the first team">Res</span>}
                            </b>
                            <small>
                              {age(p)} <span>years</span>
                              {starters.has(p) && <span className="athlete-starter">VI</span>}
                              <MarketTags p={p} borrowed={borrowed.has(p)} />
                            </small>
                          </span>
                        </button>
                      </td>
                      <td><Pos pos={store.position[p] as Position} /></td>
                      {view === 'sport' && (
                        <>
                          <td className={`num athlete-rating ${abilityClass(store.currentAbility[p])}`}>{store.currentAbility[p]}</td>
                          <td className="num athlete-potential">{store.potentialAbility[p]}</td>
                          <td><span className="cond-cell"><Bar value={store.condition[p]} /><span>{store.condition[p]}%</span></span></td>
                          <td><Morale value={store.morale[p]} /></td>
                          <td className="num dim">{appsLabel(seasonRecords(world, p, world.season))}</td>
                          <td className="num"><RatingBadge value={avgRating(p)} size="sm" /></td>
                        </>
                      )}
                      {view === 'physical' && (
                        <>
                          <td className="num">{age(p)}</td>
                          <td><Flag nation={store.nation[p]} /></td>
                          <td className="num">{store.heightCm[p]} <small>cm</small></td>
                          <td className="num">{store.spikeReachCm[p]} <small>cm</small></td>
                          <td className="num">{store.blockReachCm[p]} <small>cm</small></td>
                          <td><span className="cond-cell"><Bar value={store.condition[p]} /><span>{store.condition[p]}%</span></span></td>
                        </>
                      )}
                      {view === 'contract' && (
                        <>
                          <td className="num">{money(incoming?.kind === 'transfer' ? incoming.wage : store.wage[p])}</td>
                          <td className={`num ${endsThisSeason(p) ? 'warn-text' : ''}`}>
                            {incoming?.kind === 'loan' || borrowed.has(p)
                              ? 'Loan'
                              : world.startYear + contractEndSeason(incoming?.kind === 'transfer' ? incoming.contractEnd : store.contractUntil[p]) + 1}
                          </td>
                          <td>
                            {out !== undefined
                              ? <span className="status-tag status-loan">On loan · {world.clubs[out.loanClubId]?.shortName}</span>
                              : incoming !== undefined
                                ? <span className="status-tag status-loan">Joins {g.dateLabelForDay(incoming.movesOn)}</span>
                                : <Status store={store} i={p} />}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
                {rows.length === 0 && <tr><td colSpan={9}><Empty>No players match your search.</Empty></td></tr>}
              </tbody>
            </table>
          </div>
          <footer className="athlete-roster-footer">
            <span>Click to inspect · double-click for the full profile</span>
            <ListPager page={fit.page} pages={fit.pages} setPage={fit.setPage} />
            <span><b>VI</b> Starting six</span>
          </footer>
        </section>

        <aside key={store.id[sel]} className="athlete-dossier">
          <div className="athlete-dossier-hero">
            <span className="athlete-eyebrow">SELECTED PLAYER</span>
            <span className="athlete-dossier-number">{g.shirtNumber(sel) ?? ''}</span>
            <PlayerFace playerId={store.id[sel]} name={store.fullName(sel)} size={136} />
            <h2 translate="no">{store.fullName(sel)}</h2>
            <p>
              <Pos pos={store.position[sel] as Position} /> <span>{POSITION_NAMES[store.position[sel] as Position]}</span> · {age(sel)} <span>years</span>
            </p>
            <span><Flag nation={store.nation[sel]} /> {NATIONS[store.nation[sel]]?.name}</span>
          </div>
          <div className="athlete-dossier-ratings">
            <div><span>Ability</span><b>{store.currentAbility[sel]}</b></div>
            <div><span>Potential</span><b>{store.potentialAbility[sel]}</b></div>
            <div><span>Av Rat</span><RatingBadge value={avgRating(sel)} size="lg" /></div>
          </div>
          <div className="athlete-dossier-actions">
            <button className="primary athlete-wide" data-tour="open-profile" onClick={() => g.select(sel)}>Open full profile <Icon name="arrowRight" size={15} /></button>
            {g.canRunReserves() && club.players.includes(sel) && !store.hasFlag(sel, PlayerFlag.Youth) && (
              <button
                className="athlete-wide reserve-toggle"
                disabled={g.processing || (!g.isReserve(sel) && g.reserveBlock(sel) !== null)}
                title={g.isReserve(sel) ? 'Bring him back into the first team' : g.reserveBlock(sel) ?? 'He plays for the reserves each week, stays match fit, and is left out of the first team'}
                onClick={() => g.toggleReserve(sel)}
              >
                <Icon name="swap" size={15} /> {g.isReserve(sel) ? 'Back to the first team' : 'Move to the reserves'}
              </button>
            )}
            <Dropdown<number>
              value={null}
              placeholder="Compare with…"
              searchable
              menuWidth={260}
              options={everyone.filter((p) => p !== sel).map((p) => ({ value: p, label: store.fullName(p), hint: POSITION_SHORT[store.position[p] as Position] }))}
              onChange={(p) => { g.select(sel); g.compareWith(p); }}
            />
          </div>
          <section className="athlete-key-attributes">
            <h3>Key attributes</h3>
            {keyAttrs.map((a) => (
              <div key={a}>
                <span>{ATTR_LABELS[a]}</span>
                <span className="athlete-attribute-track"><i style={{ width: `${store.getAttr(sel, a) * 5}%` }} /></span>
                <b>{store.getAttr(sel, a)}</b>
              </div>
            ))}
          </section>
          <div className="athlete-dossier-condition">
            <span>Condition <b>{store.condition[sel]}%</b></span>
            <Bar value={store.condition[sel]} wide />
            <span>Morale <Morale value={store.morale[sel]} /></span>
            <Status store={store} i={sel} />
            {matchFitness(world, sel) < 100 && (
              <span className="match-fitness-line" title="Weeks without a match: his condition is held short of full until he plays again. The reserves keep fringe players sharp.">
                Match fitness <b className="warn-text">{matchFitness(world, sel)}%</b>
              </span>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Axes of the attribute polygon: each one a volleyball skill rolled up from
 *  the raw attributes that feed it. Serving takes the player's best serve
 *  type rather than averaging all three — a float specialist isn't a weak
 *  server just because they never jump-serve. */
const RADAR_AXES: ReadonlyArray<readonly [string, (a: (n: AttributeName) => number) => number]> = [
  ['Serving', (a) => (Math.max(a('floatServe'), a('jumpServe'), a('powerServe')) + a('servingAccuracy') + a('servingPower')) / 3],
  ['Attacking', (a) => (a('spikeTechnique') * 2 + Math.max(a('quickAttack'), a('backRowAttack'), a('pipeAttack'))) / 3],
  ['Blocking', (a) => a('blocking')],
  ['Reception', (a) => (a('reception') * 2 + a('ballControl')) / 3],
  ['Defence', (a) => a('digging')],
  ['Setting', (a) => (a('setting') * 2 + a('ballControl')) / 3],
  ['Athleticism', (a) => (a('verticalJump') + a('acceleration') + a('agility')) / 3],
  ['Mentality', (a) => (a('composure') + a('concentration') + a('determination') + a('pressureHandling')) / 4],
];

/** The attribute polygon: one spoke per skill on the 1-20 scale. */
function AttributeRadar({ store, p }: { store: PlayerStore; p: number }): JSX.Element {
  const size = 280;
  const c = size / 2;
  const r = 92;
  const n = RADAR_AXES.length;
  const get = (name: AttributeName): number => store.getAttr(p, name);
  const values = RADAR_AXES.map(([, f]) => Math.max(1, Math.min(20, f(get))));
  const point = (i: number, v: number): [number, number] => {
    const angle = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return [c + Math.cos(angle) * r * (v / 20), c + Math.sin(angle) * r * (v / 20)];
  };
  const ring = (v: number): string => Array.from({ length: n }, (_, i) => point(i, v).join(',')).join(' ');
  const shape = values.map((v, i) => point(i, v).join(',')).join(' ');

  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="radar" role="img" aria-label="Attribute profile">
      {[5, 10, 15, 20].map((v) => <polygon key={v} points={ring(v)} className="radar-ring" />)}
      {RADAR_AXES.map((_, i) => {
        const [x, y] = point(i, 20);
        return <line key={i} x1={c} y1={c} x2={x} y2={y} className="radar-spoke" />;
      })}
      <polygon points={shape} className="radar-shape" />
      {values.map((v, i) => {
        const [x, y] = point(i, v);
        return <circle key={i} cx={x} cy={y} r={2.6} className="radar-dot" />;
      })}
      {RADAR_AXES.map(([label], i) => {
        const [x, y] = point(i, 25.5);
        return (
          <text key={label} x={x} y={y} className="radar-label" textAnchor="middle" dominantBaseline="middle">
            {label}
            <tspan x={x} dy="12" className="radar-value">{values[i].toFixed(0)}</tspan>
          </text>
        );
      })}
    </svg>
  );
}

/**
 * Where each position stands on his side of the net, the net at the top: the
 * front row in zones 4, 3 and 2, the setter's base in 1, the libero's in 5.
 */
const COURT_SPOTS: Readonly<Record<Position, readonly [number, number]>> = {
  [Position.OutsideHitter]: [20.7, 24.7],
  [Position.MiddleBlocker]: [50, 24.7],
  [Position.Opposite]: [79.3, 24.7],
  [Position.Setter]: [79.3, 68.7],
  [Position.Libero]: [20.7, 68.7],
};

/** Positions the FM way: his half of the court, a dot where each position plays, coloured by how well he knows it. */
function PositionsCourt({ store, p }: { store: PlayerStore; p: number }): JSX.Element {
  const natural = store.position[p] as Position;
  return (
    <svg viewBox="0 0 100 104" className="pos-court" role="img" aria-label="Positions on court">
      <rect x={6} y={10} width={88} height={88} rx={1.5} className="pos-court-floor" />
      <line x1={6} y1={39.3} x2={94} y2={39.3} className="pos-court-line" />
      <line x1={1} y1={10} x2={99} y2={10} className="pos-court-net" />
      {POSITIONS.map((pos) => {
        const [x, y] = COURT_SPOTS[pos];
        const known = store.familiarityWith(p, pos);
        const fam = familiarityLabel(known, pos === natural);
        return (
          <g key={pos} className={`pos-spot ${fam.cls}${pos === natural ? ' natural' : ''}`}>
            <title>{`${POSITION_NAMES[pos]}: ${fam.label} (${known}/100)`}</title>
            <circle cx={x} cy={y} r={pos === natural ? 9 : 7.5} />
            <text x={x} y={y} textAnchor="middle" dominantBaseline="central">{POSITION_SHORT[pos]}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Each kind of moment in a career: its icon and its colour. */
const TIMELINE_LOOK: Readonly<Record<TimelineItem['kind'], { icon: IconName; tone: string }>> = {
  club: { icon: 'club', tone: 'club' }, loan: { icon: 'transfers', tone: 'loan' }, season: { icon: 'stats', tone: 'season' },
  title: { icon: 'trophy', tone: 'title' }, award: { icon: 'star', tone: 'award' }, debut: { icon: 'whistle', tone: 'debut' },
  injury: { icon: 'medical', tone: 'injury' }, captain: { icon: 'board', tone: 'captain' }, promoted: { icon: 'youth', tone: 'debut' },
  academy: { icon: 'youth', tone: 'club' },
};

/** A player's career, season by season: clubs, loans, titles, awards and the moments noted along the way — newest first. */
function CareerTimeline({ p }: { p: number }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const items = g.playerTimeline(p);
  // Season by season, the newest at the top.
  const seasons = [...new Set(items.map((i) => i.season))].sort((a, b) => b - a);
  const titles = items.filter((i) => i.kind === 'title').length;
  const awards = items.filter((i) => i.kind === 'award').length;
  const clubs = new Set(items.filter((i) => i.kind === 'club').map((i) => i.clubId)).size;
  return (
    <Card title="Career Timeline" icon="career" flush className="timeline-card"
      actions={<span className="faint">{clubs} club{clubs === 1 ? '' : 's'} · {titles} title{titles === 1 ? '' : 's'} · {awards} award{awards === 1 ? '' : 's'}</span>}>
      {items.length === 0 ? <Empty>Nothing on the record yet, his story starts with his first match.</Empty> : (
        <div className="timeline">
          {seasons.map((season) => (
            <section key={season} className="tl-season">
              <h4 className="tl-season-head">{seasonLabel(world, season)}</h4>
              <ol className="tl-list">
                {items.filter((i) => i.season === season).reverse().map((i, k) => {
                  const look = TIMELINE_LOOK[i.kind];
                  return (
                    <li key={k} className={`tl-item tl-${look.tone}`}>
                      <span className="tl-dot"><Icon name={look.icon} size={13} /></span>
                      <span className="tl-text">
                        <b>{i.title}</b>
                        {i.detail !== undefined && <span className="faint">{i.detail}</span>}
                      </span>
                      {i.clubId !== undefined && world.clubs[i.clubId] !== undefined && <span className="tl-club"><ClubLink id={i.clubId} short /></span>}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      )}
    </Card>
  );
}

/** The player profile's tabs — one screen each, the way FM splits a profile. */
type ProfileTab = 'overview' | 'stats' | 'timeline' | 'details' | 'highlights';
const PROFILE_TABS: ReadonlyArray<[ProfileTab, string, IconName]> = [
  ['overview', 'Overview', 'user'],
  ['stats', 'Statistics', 'stats'],
  ['timeline', 'Career', 'career'],
  ['details', 'Contract & Career', 'finances'],
  ['highlights', 'Highlights', 'star'],
];

/** How good a hand is, 1-20, in the words FM uses for a foot — and how many of the six pips it lights. */
const HAND_LEVELS: ReadonlyArray<[top: number, label: string]> = [
  [4, 'Very Weak'], [8, 'Weak'], [11, 'Reasonable'], [14, 'Fairly Strong'], [17, 'Strong'], [20, 'Very Strong'],
];

function handLevel(v: number): { label: string; pips: number } {
  const i = HAND_LEVELS.findIndex(([top]) => v <= top);
  const at = i < 0 ? HAND_LEVELS.length - 1 : i;
  return { label: HAND_LEVELS[at][1], pips: at + 1 };
}

/** His two arms: the one he hits with, and how well he can play with the other. */
function ArmsPanel({ store, p }: { store: PlayerStore; p: number }): JSX.Element {
  const lefty = store.hasFlag(p, PlayerFlag.LeftHanded);
  const off = store.offHand[p];
  const arms: Array<[string, number]> = [['Left Arm', lefty ? 20 : off], ['Right Arm', lefty ? off : 20]];
  return (
    <div className="arms">
      {arms.map(([name, v]) => {
        const { label, pips } = handLevel(v);
        return (
          <div key={name} className="arm" title={`${name}: ${label}`}>
            <span className="arm-name">{name}</span>
            <span className={`arm-box lvl-${pips}`}>
              {label}
              <span className="arm-pips">
                {HAND_LEVELS.map((_, i) => <i key={i} className={i < pips ? 'on' : ''} />)}
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** How comfortable a player is in a role, in the words a coach would use. */
/** The transfer actions on one of your own players: the transfer list, the loan list, and release. */
function TransferMenu({ p }: { p: number }): JSX.Element {
  const g = useGame();
  const store = g.world!.players;
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const listed = store.hasFlag(p, PlayerFlag.Transferable);
  const loanListed = store.hasFlag(p, PlayerFlag.LoanListed);
  const act = (f: () => void) => (): void => { setOpen(false); f(); };
  const affiliates = g.club !== null ? affiliatesOf(g.world!, g.club) : [];
  return (
    <div className="profile-menu" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Icon name="transfers" size={14} /> Transfer <Icon name="chevronDown" size={13} />
      </button>
      {open && (
        <div className="menu-pop menu-pop-right">
          <button disabled={!listed && g.settledMoveBlock(p) !== null} title={listed ? undefined : g.settledMoveBlock(p) ?? undefined}
            onClick={act(() => g.toggleTransferList(p))}>
            <Icon name="transfers" size={15} />
            <span className="menu-pop-stack">
              <span>{listed ? 'Remove from transfer list' : 'Add to transfer list'}</span>
              <span className="faint">{listed ? 'No more bids invited' : 'Other clubs are invited to bid'}</span>
            </span>
          </button>
          <button onClick={act(() => g.toggleLoanList(p))}>
            <Icon name="swap" size={15} />
            <span className="menu-pop-stack">
              <span>{loanListed ? 'Withdraw from loan list' : 'Offer out on loan'}</span>
              <span className="faint">{loanListed ? 'He stays at the club' : 'Clubs can borrow him until 30 June'}</span>
            </span>
          </button>
          {affiliates.map((a) => (
            <button key={a.id} onClick={act(() => g.loanToAffiliate(p, a.id))}>
              <Icon name="club" size={15} />
              <span className="menu-pop-stack">
                <span>Loan to {a.name}</span>
                <span className="faint">Your affiliate: regular games, half his wage paid</span>
              </span>
            </button>
          ))}
          <div className="menu-sep" />
          <button className="menu-danger" onClick={act(() => { g.releasePlayer(p); g.select(null); })}>
            <Icon name="close" size={15} /> Release
          </button>
        </div>
      )}
    </div>
  );
}

/** Short tags for where a player stands in the market: listed for transfer or loan, or here on loan. */
export function MarketTags({ p, borrowed }: { p: number; borrowed: boolean }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const store = world.players;
  const move = g.pendingMoveOf(p);
  const leaving = move !== null && move.fromClubId === world.userClubId;
  return (
    <>
      {borrowed && <span className="role-tag loan" title="Here on loan from another club">LOAN</span>}
      {leaving && (
        <span
          className="role-tag leaving"
          title={`Agreed to ${move.kind === 'loan' ? 'go on loan to' : 'join'} ${world.clubs[move.toClubId]?.name ?? 'another club'}, leaves ${g.dateLabelForDay(move.movesOn)}`}
        >
          OUT
        </span>
      )}
      {store.hasFlag(p, PlayerFlag.Transferable) && <span className="role-tag listed" title="Transfer listed">TL</span>}
      {store.hasFlag(p, PlayerFlag.LoanListed) && <span className="role-tag listed" title="Available for loan">LL</span>}
    </>
  );
}

/**
 * Full player profile.
 *
 * Own players are shown exact attributes — a coach knows their own squad.
 * Anyone else goes through the scouting screen, where the numbers are ranges.
 */
/** Compare him with another: someone looked at lately, one of the squad, one of his own club. */
function CompareMenu({ p }: { p: number }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const store = world.players;
  const seen = new Set<number>([p]);
  const option = (q: number, group: string): { value: number; label: string; text: string; hint: string; group: string } => {
    seen.add(q);
    return { value: q, label: store.fullName(q), text: store.fullName(q), hint: POSITION_SHORT[store.position[q] as Position], group };
  };
  const options = [
    ...g.recentPlayers.filter((q) => !seen.has(q) && store.isActive(q)).map((q) => option(q, 'Looked at lately')),
    ...(g.club?.players ?? []).filter((q) => !seen.has(q)).map((q) => option(q, 'Your squad')),
    ...(store.clubId[p] >= 0 ? world.clubs[store.clubId[p]].players : []).filter((q) => !seen.has(q)).map((q) => option(q, 'His club')),
  ];
  return (
    <Dropdown<number>
      className="profile-compare"
      value={null}
      placeholder="Compare"
      searchable
      menuWidth={260}
      options={options}
      onChange={(q) => g.compareWith(q)}
    />
  );
}

export function PlayerDetail(): JSX.Element | null {
  const g = useGame();
  const world = g.world!;
  const store = world.players;
  const p = g.selectedPlayer;
  const [tab, setTab] = useState<ProfileTab>('overview');
  // A deal being handed to the Director of Football: which kind.
  const [toDirector, setToDirector] = useState<'transfer' | 'renewal' | null>(null);
  if (p === null) return null;
  if (g.compareTo !== null && g.compareTo !== p) return <PlayerCompare a={p} b={g.compareTo} />;

  const age = ageToday(world, p);
  const club = store.clubId[p] >= 0 ? world.clubs[store.clubId[p]] : null;
  const natural = store.position[p] as Position;
  const secondary = store.secondary[p] as Position | -1;
  const ca = store.currentAbility[p];
  const pa = store.potentialAbility[p];
  const loan = g.loanOf(p);
  // Borrowed from another club, or one of ours out on loan elsewhere.
  const borrowed = loan !== null && loan.loanClubId === world.userClubId;
  const lentOut = loan !== null && loan.parentClubId === world.userClubId;
  const isOwn = club?.id === world.userClubId && !borrowed;
  // The manager coaches an under-21 side: its contracts are the senior club's.
  const u21Coach = isOwn && club?.under21Of !== undefined;
  // Only a manager with a club to sign him for can make an offer.
  const managing = g.club !== null;
  const elsewhere = managing && club !== null && club.id !== world.userClubId && !lentOut;
  const loanEnds = loan !== null ? g.dateLabelForDay(loan.endsOn) : '';
  const loanPct = loan !== null ? `${Math.round(loan.wageShare * 100)}%` : '';
  const transferTalks = g.talksWith(p, 'transfer');
  const loanTalks = g.talksWith(p, 'loan');
  // A deal agreed with the window shut: he moves when it opens.
  const move = g.pendingMoveOf(p);
  const joinsLater = g.joinDay(p) > world.day;
  const isYouth = isOwn && club !== null && club.youthPlayers.includes(p);
  const season = seasonTotals(world, p);
  const form = world.ratingForm.get(p) ?? [];
  const contractEnds = contractEndSeason(store.contractUntil[p]);
  const contractLabel = `30 Jun ${world.startYear + contractEnds + 1}`;
  const seasonsLeft = contractEnds - world.season + 1;
  const expiring = club !== null && contractEnds <= world.season;
  const renewalTalks = g.talksWith(p, 'renewal');
  // The small print: the club's own on ours, a release clause on anyone's; and who speaks for him.
  const extras = club !== null ? extrasOf(world, p) : undefined;
  const clause = g.releaseClause(p);
  const agent = agentOf(world, p);
  const optionNow = isOwn && extras?.option === true ? optionBlock(world, p) : 'none';
  const plan = g.retirementPlan(p);
  const retiring = plan !== undefined && plan.persuaded !== true;
  // The message he came to see the manager about, where the talks are.
  const retirementMessage = isOwn && plan !== undefined ? world.messages.find((m) => m.retirementOf === p) : undefined;
  // Opened from a match: shown over it, to be read and closed.
  const inMatch = g.matchday !== null;

  const group = (attrs: readonly AttributeName[], title: string): JSX.Element => (
    <div className="attr-col">
      <h4 className="attr-col-title">{title}</h4>
      {attrs.filter((a) => !HIDDEN_ATTR_SET.has(a)).map((a) => {
        const v = store.getAttr(p, a);
        return (
          <div className="attr" key={a}>
            <span className="name">{ATTR_LABELS[a]}</span>
            <span className={`attr-val ${attrClass(v)}`}>{v}</span>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="profile">
      <div className="profile-hero">
        <span className="profile-face">
          <PlayerFace playerId={store.id[p]} name={store.fullName(p)} size={104} />
          <PortraitButton playerId={store.id[p]} name={store.fullName(p)} hasPlayer={(id) => store.id.subarray(0, store.count).includes(id)} />
        </span>
        <div className="profile-id">
          <div className="profile-tags">
            <Pos pos={natural} />
            <span className="profile-role">{POSITION_NAMES[natural]}</span>
            {secondary !== -1 && <span className="faint">· also {POSITION_NAMES[secondary]}</span>}
            {traitsOf(store, p).map((t) => <span key={t} className="trait-tag" title={TRAIT_HINTS[t]}>{TRAIT_NAMES[t]}</span>)}
            {store.hasFlag(p, PlayerFlag.Transferable) && <span className="list-tag">Transfer listed</span>}
            {store.hasFlag(p, PlayerFlag.LoanListed) && <span className="list-tag loan">Available for loan</span>}
            {plan !== undefined && (
              <span className={`list-tag ${plan.persuaded === true ? 'loan' : 'retire'}`}
                title={plan.persuaded === true ? 'He meant to stop, but has been talked into another season' : 'He has announced this season is his last'}>
                {plan.persuaded === true ? 'Playing on another season' : 'Retiring at the end of the season'}
                {plan.staffRole !== undefined && ` · then joins the staff as ${STAFF_ROLE_NAMES[plan.staffRole].toLowerCase()}`}
              </span>
            )}
          </div>
          <h2 className="profile-name">
            {club !== null && <ShirtNumber p={p} size="lg" editable={isOwn && loan === null} />}
            {store.fullName(p)}
          </h2>
          <div className="profile-sub">
            <span>
              <Flag nation={store.nation[p]} /> {NATIONS[store.nation[p]].name}
              {secondNation(world, p) >= 0 && <> · <Flag nation={secondNation(world, p)} /> {NATIONS[secondNation(world, p)].name}</>}
            </span>
            <span title={`Born ${birthDate(store.birthYear[p], store.birthDay[p])}`}>{age} years old · born {birthDate(store.birthYear[p], store.birthDay[p])}</span>
            <span>{store.heightCm[p]} cm</span>
            <span title="The hand he hits with">{store.offHand[p] >= 19 ? 'Ambidextrous' : store.hasFlag(p, PlayerFlag.LeftHanded) ? 'Left-handed' : 'Right-handed'}</span>
            <span>{club !== null ? <ClubLink id={club.id} /> : 'Free agent'}</span>
            {loan !== null && (
              <span className="loan-note">
                <Icon name="swap" size={13} /> On loan from <ClubLink id={loan.parentClubId} short /> until {loanEnds}
                {loan.playingTime !== undefined && <> · {PLAYING_TIME_NAMES[loan.playingTime].toLowerCase()}</>}
                {loan.buyClause !== undefined && (
                  <> · {loan.buyClause.mandatory ? 'obligation' : 'option'} to buy {money(loan.buyClause.fee)}</>
                )}
              </span>
            )}
            {loan !== null && loan.wantsToStay !== undefined && (
              <span className="loan-note loan-stay" title={`He is happy at ${world.clubs[loan.loanClubId]?.name ?? 'his loan club'} and wants to stay for good`}>
                <Icon name="star" size={13} /> Wants to stay at <ClubLink id={loan.loanClubId} short />
              </span>
            )}
            {move !== null && (
              <span className="loan-note">
                <Icon name="clock" size={13} />
                {move.kind === 'loan' ? 'Joins' : move.preContract === true ? 'Pre-contract: joins' : 'Agreed to join'} <ClubLink id={move.toClubId} short />
                {move.kind === 'loan' ? ' on loan' : move.preContract === true ? ' on a free' : ''} on {g.dateLabelForDay(move.movesOn)}
              </span>
            )}
          </div>
        </div>
        <div className="profile-ratings">
          <div className="profile-rating">
            <span className="profile-rating-label">Current ability</span>
            <StarMeter value={ca} size={20} />
            <span className={`profile-rating-num ${abilityClass(ca)}`}>{ca}</span>
          </div>
          <div className="profile-rating">
            <span className="profile-rating-label">Potential</span>
            <StarMeter value={pa} size={20} />
            <span className={`profile-rating-num ${abilityClass(pa)}`}>{pa}</span>
          </div>
        </div>
      </div>
      {toDirector !== null && <DirectorDialog p={p} kind={toDirector} onClose={() => setToDirector(null)} />}

      <div className="tiles">
        <StatTile label="Value" value={money(store.value[p])} />
        <StatTile
          label="Wage"
          value={money(store.wage[p])}
          sub={borrowed ? `you pay ${loanPct} · on loan to ${loanEnds}`
            : lentOut ? `${club?.shortName ?? 'they'} pay ${loanPct} · back ${loanEnds}`
              : club !== null ? `per season · to ${contractLabel}` : 'per season'}
          tone={expiring ? 'warn' : undefined}
        />
        <StatTile label="Condition" value={`${store.condition[p]}%`} sub={<Bar value={store.condition[p]} wide />} />
        <StatTile label="Morale" value={<Morale value={store.morale[p]} />} sub={<Bar value={store.morale[p]} wide />} />
        <StatTile label="Status" value={<Status store={store} i={p} />}
          sub={g.atRisk(p) ? <span className="warn-text">rushed back, may break down</span> : undefined} />
        <StatTile
          label="Average rating"
          value={<RatingBadge value={averageRating(season)} size="lg" />}
          sub={`${appsLabel(seasonRecords(world, p, world.season))} app${season.apps === 1 ? '' : 's'} this season`}
        />
      </div>

      <div className="profile-tabs">
        <div className="profile-tablist" role="tablist">
          {/* His plays on a reel: only when there are some. */}
          {PROFILE_TABS.filter(([id]) => id !== 'highlights' || hasPlayerHighlights(world, p)).map(([id, label, icon]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              className={`panel-tab${tab === id ? ' active' : ''}`}
              onClick={() => setTab(id)}
            >
              <Icon name={icon} size={14} /> {label}
            </button>
          ))}
        </div>
        <div className="profile-actions">
          {/* In a match there is only the reading of him: deals and talks wait for it to end. */}
          {!inMatch && (
            <>
              {isYouth && (
                <button className="primary" onClick={() => { g.select(null); g.askPromote(p); }}>
                  Promote to first team
                </button>
              )}
              {/* Coaching an under-21 side: no contracts of his own, a word with the senior coach instead. */}
              {u21Coach && isOwn && (['firstTeam', 'contract'] as const).map((kind) => {
                const block = g.seniorRecommendBlock(p, kind);
                return (
                  <button key={kind} disabled={block !== null} title={block ?? (kind === 'firstTeam' ? 'Tell the senior coach he is ready for the first team' : 'Ask the senior club to give him a first-team contract')}
                    onClick={() => g.recommendToSeniorCoach(p, kind)}>
                    <Icon name="press" size={14} /> {kind === 'firstTeam' ? 'Recommend to the first team' : 'Recommend a new contract'}
                  </button>
                );
              })}
              {((isOwn && !isYouth && !u21Coach) || lentOut) && move === null && !retiring && (
                <button className={expiring ? 'primary' : ''} disabled={renewalTalks === null && g.settledRenewalBlock(p) !== null}
                  title={renewalTalks === null ? g.settledRenewalBlock(p) ?? undefined : undefined} onClick={() => g.startRenewal(p)}>
                  <Icon name="finances" size={14} />
                  {renewalTalks === null ? 'Renew contract' : renewalTalks.pending !== null ? 'Awaiting his answer' : 'Contract talks'}
                </button>
              )}
              {((isOwn && !isYouth && !u21Coach) || lentOut) && move === null && !retiring && g.director() !== undefined && (
                g.directorTaskFor(p) !== undefined
                  ? <span className="profile-chip"><Icon name="contract" size={13} /> Director on it</span>
                  : <button onClick={() => setToDirector('renewal')} title="Let the Director of Football agree a new contract, within a wage you set">
                    <Icon name="contract" size={14} /> Director: renew
                  </button>
              )}
              {isOwn && !isYouth && (
                <button onClick={() => g.openPlayerTalk(p)} title="Call him in for a word" data-tour="talk">
                  <Icon name="press" size={14} /> Talk
                </button>
              )}
              {isOwn && !isYouth && move === null && <TransferMenu p={p} />}
              {retirementMessage !== undefined && plan?.persuaded !== true && plan?.staffRole === undefined && (
                <button className="primary" onClick={() => g.openMessage(retirementMessage.id)}>
                  <Icon name="press" size={14} /> His retirement
                </button>
              )}
              {lentOut && (
                <button onClick={() => g.compileLoanMatches(p)}>
                  <Icon name="stats" size={14} /> Compile matches
                </button>
              )}
              {lentOut && (
                <button
                  disabled={coachTalkBlock(world, p) !== null}
                  title={coachTalkBlock(world, p) ?? 'Ask his loan club\'s coach to play him more'}
                  onClick={() => g.openCoachTalk(p)}
                >
                  <Icon name="press" size={14} /> Talk to the coach
                </button>
              )}
              {lentOut && canRecall(world, p) && (
                <button className="danger" title="His loan club has not given him the games it promised" onClick={() => g.recallFromLoan(p)}>
                  <Icon name="back" size={14} /> Recall from loan
                </button>
              )}
              {borrowed && move === null && loan.buyClause !== undefined && (() => {
                const block = buyClauseBlock(world, p);
                const c = loan.buyClause;
                return (
                  <button
                    className="primary"
                    disabled={block !== null}
                    title={block ?? (c.mandatory
                      ? `The ${money(c.fee)} is due when the loan ends anyway: pay it now and he is yours at once`
                      : `Pay ${money(c.fee)} to ${world.clubs[loan.parentClubId]?.name ?? 'his club'} and sign him for good`)}
                    onClick={() => g.triggerBuyClause(p)}
                  >
                    <Icon name="contract" size={14} /> {c.mandatory ? 'Pay the fee now' : 'Take up option'} ({money(c.fee)})
                  </button>
                );
              })()}
              {borrowed && move === null && loan.buyClause?.mandatory !== true && (
                <button
                  className={loan.buyClause === undefined ? 'primary' : undefined}
                  title={`Make ${world.clubs[loan.parentClubId]?.name ?? 'his club'} an offer to sign him for good`}
                  onClick={() => g.startNegotiation(p)}
                >
                  <Icon name="transfers" size={14} /> {transferTalks !== null ? 'Transfer talks' : 'Offer to sign'}
                </button>
              )}
              {elsewhere && move === null && expiring && (() => {
                const block = transferTalks?.preContract === true ? null : g.preContractBlock(p);
                return (
                  <button
                    className="primary"
                    disabled={block !== null}
                    title={block ?? `His contract ends on ${contractLabel}: agree terms with him now, no fee, and he joins on a free on ${g.dateLabelForDay(g.preContractJoinDay())}`}
                    onClick={() => g.startPreContract(p)}
                  >
                    <Icon name="contract" size={14} />
                    {transferTalks?.preContract === true ? 'Pre-contract talks' : 'Approach (free)'}
                  </button>
                );
              })()}
              {(elsewhere || (managing && club === null && store.isActive(p))) && move === null && transferTalks?.preContract !== true && (
                <button
                  className={elsewhere && expiring ? undefined : 'primary'}
                  disabled={transferTalks === null && g.settledMoveBlock(p) !== null}
                  title={transferTalks === null && g.settledMoveBlock(p) !== null ? g.settledMoveBlock(p)! : joinsLater ? `The window is shut, agree a deal now and he joins on ${g.dateLabelForDay(g.joinDay(p))}` : undefined}
                  onClick={() => g.startNegotiation(p)}
                >
                  <Icon name="transfers" size={14} />
                  {transferTalks !== null ? 'Transfer talks' : club === null ? 'Offer contract' : 'Make offer'}
                </button>
              )}
              {elsewhere && move === null && (
                <button
                  disabled={!g.canBorrow(p) && loanTalks === null}
                  title={!g.canBorrow(p) ? 'Not available for loan right now'
                    : joinsLater ? `The window is shut, a loan agreed now starts on ${g.dateLabelForDay(g.joinDay(p))}`
                      : 'Borrow him until the end of the season'}
                  onClick={() => g.startLoanRequest(p)}
                >
                  <Icon name="swap" size={14} />
                  {loanTalks === null ? 'Request loan' : loanTalks.pending !== null ? 'Awaiting their answer' : 'Loan talks'}
                </button>
              )}
              {(elsewhere || (managing && club === null && store.isActive(p))) && move === null && (
                <button
                  className={g.isPlanTarget(p) ? 'on' : ''}
                  title={g.isPlanTarget(p) ? 'Take him off the squad plan' : 'Mark him as a target on the squad plan, for his position\'s first gap'}
                  onClick={() => g.togglePlanTarget(p)}
                >
                  <Icon name={g.isPlanTarget(p) ? 'check' : 'squad'} size={14} />
                  {g.isPlanTarget(p) ? 'On the plan' : 'Squad plan'}
                </button>
              )}
              {(elsewhere || (managing && club === null && store.isActive(p))) && (
                <button className={g.isShortlisted(p) ? 'on' : ''} onClick={() => g.toggleShortlist(p)}
                  title={g.isShortlisted(p) ? 'Take him off your shortlist' : 'Add him to your shortlist'}>
                  <Icon name="star" size={14} className={g.isShortlisted(p) ? 'icon-filled' : undefined} />
                  {g.isShortlisted(p) ? 'Shortlisted' : 'Shortlist'}
                </button>
              )}
              {(elsewhere || (managing && club === null && store.isActive(p))) && move === null && g.director() !== undefined && (
                g.directorTaskFor(p) !== undefined
                  ? <span className="profile-chip"><Icon name="contract" size={13} /> Director on it</span>
                  : <button onClick={() => setToDirector('transfer')} title="Let the Director of Football do the deal, within limits you set">
                    <Icon name="contract" size={14} /> Director
                  </button>
              )}
            </>
          )}
          <CompareMenu p={p} />
          {store.isActive(p) && g.matchday === null && (
            <button onClick={() => g.editPlayer(p)} title="Change his club, name, age, position or any attribute in the editor, an edited career earns no achievements">
              <Icon name="pencil" size={14} /> Edit
            </button>
          )}
          <button onClick={() => g.select(null)}><Icon name="close" size={14} /> Close</button>
        </div>
      </div>

      {tab === 'stats' && (
        <div className="profile-stats-grid">
          <SeasonStatsCard world={world} p={p} form={form} />
          {reserveAppsOf(world, p).length > 0 ? (
            <div className="profile-side-stack">
              <Card title="Development" icon="stats" className="profile-dev">
                <AbilityChart p={p} potential={isOwn ? store.potentialAbility[p] : undefined} />
              </Card>
              <ReserveCard world={world} p={p} />
            </div>
          ) : (
            <Card title="Development" icon="stats" className="profile-dev">
              <AbilityChart p={p} potential={isOwn ? store.potentialAbility[p] : undefined} />
            </Card>
          )}
        </div>
      )}

      {tab === 'timeline' && <CareerTimeline p={p} />}

      {tab === 'highlights' && (
        <Card title="Highlights" icon="star" className="profile-highlights">
          <PlayerHighlights p={p} />
        </Card>
      )}

      {tab === 'overview' && (
        <div className="profile-grid">
          <Card title="Positions" icon="tactics" className="profile-positions">
            <PositionsCourt store={store} p={p} />
            <div className="fam-list">
              {POSITIONS.map((pos) => {
                const learnt = club?.id === world.userClubId ? g.learntPositions(p) : [];
                const known = store.familiarityWith(p, pos);
                const fam = familiarityLabel(known, pos === natural);
                const learning = club?.id === world.userClubId ? g.positionTraining(p) === pos : false;
                return (
                  <div className="fam-row" key={pos} title={`${POSITION_NAMES[pos]}: ${known}/100, how much he plays like one${learning ? ' (training there)' : ''}`}>
                    <Pos pos={pos} />
                    <span className="fam-meter">
                      <span className={`fam-bar ${fam.cls}`}><span style={{ width: `${known}%` }} /></span>
                      {learning && <span className="fam-learning">Training</span>}
                      {learnt.includes(pos) && (
                        <button
                          type="button"
                          className="tr-make-main fam-make-main"
                          title={`Make ${POSITION_NAMES[pos]} his main position, ${POSITION_NAMES[natural]} stays his secondary`}
                          onClick={() => g.makeMainPosition(p, pos)}
                        >
                          Make main
                        </button>
                      )}
                    </span>
                    <span className={`fam-label ${fam.cls}`}>{fam.label}</span>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card
            title="Attributes"
            icon="stats"
            className="profile-attrs"
            actions={(
              <span
                className="attr-hidden-hint"
                title="Hidden attributes, injury proneness, consistency, big-match performance, loyalty, ambition and the rest, are never shown as numbers. They are inferred from scout reports and from how the player actually behaves."
              >
                <Icon name="help" size={13} /> Hidden attributes
              </span>
            )}
          >
            <div className="attr-cols">
              {group(TECHNICAL_ATTRS, 'Technical')}
              {group(MENTAL_ATTRS, 'Mental')}
              {group(PHYSICAL_ATTRS, 'Physical')}
            </div>
          </Card>

          <div className="stack profile-side">
            <Card title="Attribute Profile" icon="star" className="profile-shape">
              <AttributeRadar store={store} p={p} />
              <ArmsPanel store={store} p={p} />
            </Card>
          </div>
        </div>
      )}

      {tab === 'details' && (
        <div className="grid3 profile-details">
          <div className="stack">
            <Card title="Physical Profile" icon="user">
              <KV k="Height">{store.heightCm[p]} cm</KV>
              <KV k="Weight">{store.weightKg[p]} kg</KV>
              <KV k="Preferred hand">
                {store.hasFlag(p, PlayerFlag.LeftHanded) ? 'Left' : 'Right'}
                {store.hasFlag(p, PlayerFlag.LeftHanded) && store.position[p] === Position.Opposite && (
                  <span className="faint"> · a left-hander on the right side</span>
                )}
              </KV>
              <KV k="Spike reach">{store.spikeReachCm[p]} cm</KV>
              <KV k="Block reach">{store.blockReachCm[p]} cm</KV>
            </Card>
            <ClubHistoryCard world={world} p={p} />
          </div>
          <div className="stack">
          <Card title="Career" icon="trophy">
            <KV k="Matches">{store.careerMatches[p].toLocaleString()}</KV>
            <KV k="Points">{store.careerPoints[p].toLocaleString()}</KV>
            <KV k="Aces">{store.careerAces[p].toLocaleString()}</KV>
            <KV k="Blocks">{store.careerBlocks[p].toLocaleString()}</KV>
            <KV k="Titles">{store.careerTitles[p]}</KV>
            <KV k="International caps">{store.nationalCaps[p]}</KV>
            <InternationalHonours p={p} />
            <PlayerAwards p={p} />
          </Card>
          {club !== null && <PlayerRelationships p={p} />}
          </div>
          <Card title="Contract" icon="finances">
            <KV k="Club">{club !== null ? <ClubLink id={club.id} /> : 'Free agent'}</KV>
            {club !== null && (
              <KV k="Contract until" cls={expiring ? 'warn-text' : undefined}>
                {contractLabel} · {seasonsLeft <= 1 ? 'expires this season' : `${seasonsLeft} seasons left`}
              </KV>
            )}
            {loan !== null && (
              <KV k="Loan">
                At <ClubLink id={loan.loanClubId} short /> until {loanEnds} · they pay {loanPct} of his wage
              </KV>
            )}
            <KV k="Market value">{money(store.value[p])}</KV>
            <KV k="Wage">{money(store.wage[p])}</KV>
            {clause !== null && <KV k="Release clause">{money(clause)}</KV>}
            {extras !== undefined && ((extras.appearanceBonus ?? 0) > 0 || (extras.titleBonus ?? 0) > 0) && (
              <KV k="Bonuses">
                {[
                  (extras.appearanceBonus ?? 0) > 0 ? `${money(extras.appearanceBonus!)} a match` : null,
                  (extras.titleBonus ?? 0) > 0 ? `${money(extras.titleBonus!)} a trophy` : null,
                ].filter((x) => x !== null).join(' · ')}
              </KV>
            )}
            {extras?.option === true && (
              <KV k="Club option">
                <span className="kv-action">
                  One more season
                  {isOwn && optionNow === null && (
                    <button className="sm" onClick={() => g.takeUpOption(p)}>Take it up</button>
                  )}
                  {isOwn && optionNow !== null && optionNow !== 'none' && <span className="faint" title={optionNow}>· not yet</span>}
                </span>
              </KV>
            )}
            {g.mentorOf(p) !== null && <KV k="Mentor"><span className="player-link" onClick={() => g.select(g.mentorOf(p)!)}>{store.fullName(g.mentorOf(p)!)}</span></KV>}
            {g.menteesOf(p).length > 0 && (
              <KV k="Mentoring">{g.menteesOf(p).map((m) => store.shortName(m)).join(', ')}</KV>
            )}
            <KV k="Agent">
              <span title={agent.agency}>{agent.name}</span>
              <span className={agent.style === 'hardball' ? 'warn-text' : 'faint'}> · {AGENT_STYLE_NAMES[agent.style]}</span>
              {(() => {
                const prof = g.agentProfile(p);
                if (prof === null) return null;
                return (
                  <span className="faint" title={`${prof.agency}. His cut: ${Math.round(prof.commission * 100)}% of a season's wage on a new deal, ${Math.round(prof.renewalCommission * 100)}% on a renewal.${prof.wantsClauses ? ' He has his clients ask for a release clause.' : ''} Contacts: ${prof.network === 'international' ? 'clubs everywhere' : 'his own country'}. Takes clients elsewhere when their contracts run out: ${prof.poaching}.`}>
                    {' '}· {Math.round(prof.commission * 100)}% fee{prof.wantsClauses ? ' · wants clauses' : ''}{prof.network === 'international' ? ' · international' : ''}
                  </span>
                );
              })()}
            </KV>
            {isOwn && g.preContractOf(p) !== undefined && (
              <KV k="Summer move">
                <span className="warn-text">
                  {world.clubs[g.preContractOf(p)!.clubId]?.name} have offered him a contract from July, renew him, or he goes.
                </span>
              </KV>
            )}
            <InterestedClubs p={p} />
            <KV k="Nationality"><Flag nation={store.nation[p]} /> {NATIONS[store.nation[p]].name}</KV>
            {secondNation(world, p) >= 0 && (
              <KV k="Second nationality">
                <Flag nation={secondNation(world, p)} /> {NATIONS[secondNation(world, p)].name}
                {tiedNation(world, p) !== undefined && (
                  <span className="faint"> · committed to {NATIONS[tiedNation(world, p)!].name}</span>
                )}
              </KV>
            )}
            {store.fivbId[p] > 0 && <KV k="FIVB ID" cls="mono faint">{store.fivbId[p]}</KV>}
          </Card>
        </div>
      )}
    </div>
  );
}

/**
 * A player's season, split by competition — appearances, points, and the
 * average match rating in each — with last season one click away.
 */
/** His reserve matches this season: how many, how well, and the last few. */
function ReserveCard({ world, p }: { world: World; p: number }): JSX.Element {
  const g = useGame();
  const apps = reserveAppsOf(world, p);
  const avg = apps.reduce((sum, a) => sum + a.rating, 0) / apps.length;
  const won = apps.filter((a) => a.won).length;
  return (
    <Card title="Reserves" icon="squad" className="profile-reserves">
      <div className="reserve-summary">
        <span><small>Matches</small><b>{apps.length}</b></span>
        <span><small>Won</small><b>{won}</b></span>
        <span><small>Av Rat</small><RatingBadge value={avg} size="sm" /></span>
        <span><small>Best</small><b>{Math.max(...apps.map((a) => a.rating)).toFixed(1)}</b></span>
      </div>
      <ul className="reserve-apps">
        {apps.slice(-3).reverse().map((a) => (
          <li key={a.day}>
            <span className="faint">{g.dateLabelForDay(a.day)}</span>
            <span>{a.won ? 'W' : 'L'} v {a.opp}</span>
            <RatingBadge value={a.rating} size="sm" />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function SeasonStatsCard({ world, p, form }: { world: World; p: number; form: number[] }): JSX.Element {
  const [which, setWhich] = useState(world.season);
  const lines = seasonRecords(world, p, which);
  const hasLast = world.season > 0 && seasonRecords(world, p, world.season - 1).length > 0;
  const total = lines.reduce(
    (acc, l) => ({
      apps: acc.apps + l.apps,
      ratingSum: acc.ratingSum + l.ratingSum,
      points: acc.points + l.points,
      aces: acc.aces + l.aces,
      blocks: acc.blocks + l.blocks,
      mvps: acc.mvps + l.mvps,
      best: Math.max(acc.best, l.best),
    }),
    { apps: 0, ratingSum: 0, points: 0, aces: 0, blocks: 0, mvps: 0, best: 0 },
  );

  return (
    <Card
      title="Statistics"
      icon="stats"
      flush
      className="profile-stats"
      actions={(
        <>
          {form.length > 0 && (
            <span className="rating-form" title="Last match ratings, oldest first">
              <span className="faint">Form</span>
              {form.map((r, i) => <RatingBadge key={i} value={r} size="sm" />)}
            </span>
          )}
          {hasLast && (
            <Segmented
              size="sm"
              options={[
                [world.season, seasonLabel(world, world.season)],
                [world.season - 1, seasonLabel(world, world.season - 1)],
              ]}
              value={which}
              onChange={setWhich}
            />
          )}
        </>
      )}
    >
      {lines.length === 0 ? (
        <Empty>No competitive matches played in {seasonLabel(world, which)} yet.</Empty>
      ) : (
        <table className="data-table">
          <thead>
            <tr>
              <th>Competition</th>
              <th className="num" title="Matches started, and off the bench in brackets">Apps</th>
              <th className="num" title="Points (kills + aces + blocks)">Pts</th>
              <th className="num">Aces</th>
              <th className="num">Blocks</th>
              <th className="num" title="Player of the match">PoM</th>
              <th className="num" title="Best single-match rating">Best</th>
              <th className="num" title="Average match rating">Av Rat</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.competitionId}>
                <td className="strong">{world.competitions[l.competitionId]?.name ?? 'Competition'}</td>
                <td className="num">{appsLabel([l])}</td>
                <td className="num">{l.points}</td>
                <td className="num dim">{l.aces}</td>
                <td className="num dim">{l.blocks}</td>
                <td className="num">{l.mvps > 0 ? <span className="gold-text">{l.mvps}</span> : <span className="faint">0</span>}</td>
                <td className="num"><RatingBadge value={l.best} size="sm" /></td>
                <td className="num"><RatingBadge value={averageRating(l)} /></td>
              </tr>
            ))}
            {lines.length > 1 && (
              <tr className="total-row">
                <td>Total</td>
                <td className="num">{appsLabel(lines)}</td>
                <td className="num">{total.points}</td>
                <td className="num">{total.aces}</td>
                <td className="num">{total.blocks}</td>
                <td className="num">{total.mvps}</td>
                <td className="num"><RatingBadge value={total.best} size="sm" /></td>
                <td className="num"><RatingBadge value={averageRating(total)} /></td>
              </tr>
            )}
          </tbody>
        </table>
      )}
      <PositionsPlayed lines={lines} natural={world.players.position[p] as Position} />
    </Card>
  );
}

/** The positions a player's season was played in: just the one, or which and how often. */
function PositionsPlayed({ lines, natural }: { lines: CompetitionRecord[]; natural: Position }): JSX.Element | null {
  const played = positionsPlayed(lines);
  if (played.length === 0) return null;
  return (
    <div className="positions-played" title="Matches in each position. A match played in two positions counts in both.">
      <span className="faint">Positions played</span>
      {played.map(({ position, matches }) => (
        <span className="positions-played-one" key={position}>
          <Pos pos={position} />
          <span>{POSITION_NAMES[position]}</span>
          <b>{matches}</b>
          {position !== natural && <span className="faint">out of position</span>}
        </span>
      ))}
      <span className="positions-played-count">{played.length === 1 ? 'Only this position' : `${played.length} positions`}</span>
    </div>
  );
}

function assessment(pa: number): { text: string; cls: string } {
  if (pa > 1550) return { text: 'Potentially exceptional', cls: 'elite' };
  if (pa > 1250) return { text: 'Could play at the top level', cls: 'good' };
  if (pa > 950) return { text: 'Solid professional prospect', cls: '' };
  return { text: 'Unlikely to make the grade', cls: 'dim' };
}

type AcademyTab = 'players' | 'u21' | 'training' | 'plans' | 'development' | 'recruitment' | 'facilities' | 'intl' | 'league';

/**
 * The academy: its prospects — what they might become, how their season in
 * the U19 side is going, promotion to the first team or a sale to a club that
 * wants them — and the U19 side's league.
 */
export function YouthScreen(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const store = world.players;
  const club = g.club!;
  const youth = g.youthSquad();
  const league = g.youthLeague();
  const [tab, setTab] = useState<AcademyTab>('players');
  const [releasing, setReleasing] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [posFilter, setPosFilter] = useState(-1);
  const prospects = youth.filter((p) => (posFilter < 0 || store.position[p] === posFilter) &&
    store.fullName(p).toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const lent = g.academyLoans();
  const bestPotential = youth.length > 0 ? store.potentialAbility[youth[0]] : 0;

  /** The actions menu: who would buy him, who would take him on loan, and letting him go. */
  const academyActions = (p: number, offers: ReturnType<typeof g.academyOffers>): Array<DropOption<number>> => {
    const crest = (id: number): JSX.Element | undefined => {
      const c = world.clubs[id];
      return c !== undefined ? <ClubCrest club={c} size={16} /> : undefined;
    };
    const sell: Array<DropOption<number>> = offers.length > 0
      ? offers.map((o) => ({ value: o.clubId, group: 'Sell to', label: world.clubs[o.clubId]?.name ?? '?', icon: crest(o.clubId), hint: feeText(o.fee) }))
      : [{ value: NO_SALE, group: 'Sell to', label: 'No club has made an offer', disabled: true }];
    const block = g.academyLoanBlock(p);
    const loans = block === null ? g.academyLoanOffers(p) : [];
    const loan: Array<DropOption<number>> = loans.length > 0
      ? loans.map((o) => ({
        value: LOAN_BASE + o.clubId, group: 'Loan to, senior games, to the end of the season',
        label: world.clubs[o.clubId]?.name ?? '?', icon: crest(o.clubId), hint: PLAYING_TIME_NAMES[o.playingTime],
      }))
      : [{ value: NO_LOAN, group: 'Loan to, senior games, to the end of the season', label: block ?? 'No club can promise him games', disabled: true }];
    return [...sell, ...loan, { value: RELEASE, group: 'Let him go', label: 'Release from the academy' }];
  };
  const stats = world.youth?.stats;
  const position = league !== undefined ? youthTable(league).findIndex((r) => r.clubId === club.id) + 1 : 0;

  return (
    <div className="academy athlete-academy">
      <header className="athlete-heading">
        <div>
          <span className="athlete-eyebrow">TOMORROW'S FIRST TEAM</span>
          <h1>Talent takes time. Give it a direction.</h1>
          <p>
            <span translate="no">{club.name}</span><span>·</span><span>{youth.length} prospects</span><span>·</span><span>{lent.length} on loan</span>
          </p>
        </div>
        <div className="athlete-head-actions">
          <button onClick={() => setTab('recruitment')}><Icon name="scouting" size={16} /> Youth search</button>
          <button className="primary" onClick={() => setTab('plans')}>Career plans <Icon name="arrowRight" size={16} /></button>
        </div>
      </header>
      <div className="athlete-academy-summary">
        <div><b>{club.youthFacilities}<small>/20</small></b><span>Youth facilities<Bar value={club.youthFacilities} max={20} wide /></span></div>
        <div><b>{club.youthRecruitment}<small>/20</small></b><span>Recruitment reach<Bar value={club.youthRecruitment} max={20} wide /></span></div>
        <div><b>{bestPotential || '—'}</b><span>Best potential<StarMeter value={bestPotential} size={12} /></span></div>
        <div>
          <b>{league !== undefined && league.round > 0 ? `${position}${ordinalSuffix(position)}` : '—'}</b>
          <span>U19 league<small>{league?.name ?? 'no youth league'}</small></span>
        </div>
      </div>

      <div className="academy-tabs">
        <Segmented<AcademyTab> options={[['players', 'Academy players'], ...(g.managedSide() !== null ? [['u21', 'Senior club'] as const] : g.under21Side() !== undefined ? [['u21', 'U21 side'] as const] : []), ['training', 'Training'], ['plans', 'Career plans'], ['development', 'Development'], ['recruitment', 'Recruitment'], ['facilities', 'Facilities'], ['intl', 'Internationals'], ['league', 'U19 league']]} value={tab} onChange={setTab} />
        <span className="faint">
          {tab === 'players'
            ? 'A new intake arrives each summer. Who plays for the U19s gets the minutes that make training stick.'
            : tab === 'u21' ? 'The under-21 side: its squad, its league, and the call-ups between it and the first team.'
            : tab === 'training' ? "The academy's week: train with the first team, or on its own focus and intensity."
            : tab === 'plans' ? 'The path each prospect is on, and the head of youth seeing it through.'
            : tab === 'development' ? 'Money and weeks put into one prospect at a time, no promise of a star.'
            : tab === 'recruitment' ? "The scouts paid to find youngsters in other clubs' academies."
            : tab === 'facilities' ? 'What the academy is built on, asked of the board.'
            : tab === 'intl' ? "Your young players and their countries' U19 and U21 sides, call-ups, caps and a word in the coach's ear."
            : "Your academy side against the other clubs', a round every week from late August."}
        </span>
      </div>

      {tab === 'u21' ? <AcademyUnder21 />
        : tab === 'training' ? <AcademyTraining />
        : tab === 'plans' ? <AcademyPlans />
        : tab === 'development' ? <AcademyDevelopment />
        : tab === 'recruitment' ? <AcademyRecruitment />
        : tab === 'facilities' ? <AcademyFacilities />
        : tab === 'intl' ? <AcademyInternationals />
        : tab === 'players' ? (
        <AcademyPlayersCard
          prospects={prospects}
          empty={youth.length === 0}
          toolbar={(pager) => (
            <div className="athlete-toolbar">
              <label className="athlete-search">
                <Icon name="search" size={15} />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a prospect" aria-label="Find a prospect" />
              </label>
              <Segmented size="sm" options={SQUAD_POS_FILTER} value={posFilter} onChange={setPosFilter} />
              {pager}
            </div>
          )}
          render={(p) => {
                  const pa = store.potentialAbility[p];
                  const ca = store.currentAbility[p];
                  const a = assessment(pa);
                  const line = stats?.get(p);
                  const offers = g.academyOffers(p);
                  const plan = g.careerPlan(p);
                  const mentor = g.mentorOf(p);
                  const start = g.ctx.seasonStartAbility.get(p);
                  return (
                    <article key={p} className="athlete-prospect">
                      <header className="athlete-prospect-head">
                        <PlayerFace playerId={store.id[p]} name={store.fullName(p)} size={64} />
                        <div>
                          <span className="athlete-eyebrow">ACADEMY PROSPECT</span>
                          <h3 className="player-link" onClick={() => g.select(p)} translate="no">{store.fullName(p)}</h3>
                          <p><Pos pos={store.position[p] as Position} />{ageToday(world, p)} <span>years</span><Flag nation={store.nation[p]} /></p>
                        </div>
                      </header>
                      <div className="athlete-prospect-abilities">
                        <div>
                          <span>Current ability</span>
                          <b>{ca}</b>
                          <div className="athlete-prospect-track"><i style={{ width: `${ca / 20}%` }} /></div>
                        </div>
                        <div>
                          <span>Potential</span>
                          <b className={abilityClass(pa)}>{pa}</b>
                          <StarMeter value={pa} size={12} />
                        </div>
                      </div>
                      <div className="athlete-prospect-notes">
                        <div><span>Assessment</span><b className={a.cls}>{a.text}</b></div>
                        <div><span>Career plan</span><b>{plan !== undefined ? PATH_NAMES[plan.path] : 'No plan'}</b></div>
                        <div><span>Mentor</span><b>{mentor === null ? 'No mentor' : store.shortName(mentor)}</b></div>
                        <div><span>Season progress</span><b className={start !== undefined && ca > start ? 'pos' : ''}>{start === undefined ? '—' : `${ca - start > 0 ? '+' : ''}${ca - start}`}</b></div>
                      </div>
                      <div className="athlete-prospect-stats">
                        <div><span>U19 matches</span><b>{line?.[0] ?? 0}</b></div>
                        <div><span>Points</span><b>{line?.[1] ?? 0}</b></div>
                        <div><span>Average rating</span>{line !== undefined && line[0] > 0 ? <RatingBadge value={line[2] / line[0]} size="sm" /> : <b className="dim">—</b>}</div>
                      </div>
                      <footer onClick={(e) => e.stopPropagation()}>
                        <button className="sm" onClick={() => g.select(p)}>Open profile <Icon name="arrowRight" size={13} /></button>
                        <button className="sm primary" onClick={() => g.askPromote(p)}>Promote</button>
                        <Dropdown<number>
                          size="sm"
                          className="academy-more"
                          placeholder="Actions"
                          value={null}
                          menuWidth={290}
                          searchable={false}
                          title="Sell him, send him on loan for senior games, or let him go"
                          onChange={(v) => {
                            if (v === RELEASE) setReleasing(p);
                            else if (v >= LOAN_BASE) g.loanAcademyPlayer(p, v - LOAN_BASE);
                            else if (v >= 0) g.sellAcademyPlayer(p, v);
                          }}
                          options={academyActions(p, offers)}
                        />
                      </footer>
                    </article>
                  );
          }}
        />
      ) : league === undefined
        ? <Empty>Your club has no youth league this season.</Empty>
        : <YouthLeagueView league={league} />}

      {tab === 'players' && lent.length > 0 && (
        <Card title="On Loan" icon="transfers" flush className="academy-card academy-loans"
          actions={<span className="faint">Senior games elsewhere, back in the academy in the summer</span>}>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th />
                  <th>Name</th>
                  <th>Pos</th>
                  <th>At</th>
                  <th>Promised</th>
                  <th className="num" title="Matches played of the club's matches">Apps</th>
                  <th className="num" title="Average rating">Avg</th>
                  <th className="num" title="Ability now, and since he went">Ability</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {lent.map((l) => {
                  const p = l.playerIdx;
                  const s = l.stats;
                  const now = store.currentAbility[p];
                  const gain = now - (l.startAbility ?? now);
                  const at = world.clubs[l.loanClubId];
                  return (
                    <tr key={p} className="clickable" onClick={() => g.select(p)}>
                      <td className="face-cell"><PlayerFace playerId={store.id[p]} name={store.fullName(p)} size={28} /></td>
                      <td className="strong">{store.fullName(p)}</td>
                      <td><Pos pos={store.position[p] as Position} /></td>
                      <td>{at !== undefined ? <ClubLink id={at.id} /> : '—'}</td>
                      <td>{l.playingTime !== undefined ? PLAYING_TIME_NAMES[l.playingTime] : '—'}</td>
                      <td className="num">{s !== undefined ? `${s.apps}/${s.clubMatches}` : '—'}</td>
                      <td className="num">{s !== undefined && s.apps > 0 ? <RatingBadge value={s.ratingSum / s.apps} size="sm" /> : <span className="dim">—</span>}</td>
                      <td className={`num ${abilityClass(now)}`}>
                        {now}{gain !== 0 && <span className={gain > 0 ? 'pos' : 'neg'}> {gain > 0 ? '+' : ''}{gain}</span>}
                      </td>
                      <td className="num" onClick={(e) => e.stopPropagation()}>
                        <button className="sm" disabled={!canRecall(world, p)} onClick={() => g.recallFromLoan(p)}
                          title={canRecall(world, p) ? 'They have not given him the games they promised' : 'You can recall him if they don\'t give him the games they promised'}>
                          Recall
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {releasing !== null && (
        <ConfirmDialog
          title="Release from the academy"
          icon="youth"
          message={`Release ${store.fullName(releasing)}?`}
          detail="He leaves the club and is free to join anyone. This can't be undone."
          confirmLabel="Release"
          onConfirm={() => { g.releaseAcademyPlayer(releasing); setReleasing(null); }}
          onCancel={() => setReleasing(null)}
        />
      )}
    </div>
  );
}

/**
 * The academy's prospects as cards, a page at a time, in the academy's card. Its own component so
 * the grid is measured afresh each time the section is opened, not left measuring the one before.
 */
function AcademyPlayersCard({ prospects, empty, toolbar, render }: {
  prospects: number[];
  empty: boolean;
  toolbar: (pager: JSX.Element) => ReactNode;
  render: (p: number) => JSX.Element;
}): JSX.Element {
  const gridRef = useRef<HTMLDivElement>(null);
  const grid = useFitGrid(gridRef, prospects.length, { minWidth: 250, height: 200 });
  return (
    <Card title="Academy Players" icon="youth" className="academy-card acx-card acx-players"
      actions={toolbar(<ListPager page={grid.page} pages={grid.pages} setPage={grid.setPage} />)}>
      {empty
        ? <Empty>No youth players yet. The next intake arrives at the end of the season.</Empty>
        : (
          <div className="athlete-prospect-grid" ref={gridRef} style={{ gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))` }}>
            {prospects.slice(grid.from, grid.to).map(render)}
          </div>
        )}
    </Card>
  );
}

/** A birthday from its year and day of the year (0 = 1 January): "15 Sep 1993". */
function birthDate(year: number, day: number): string {
  const d = new Date(Date.UTC(year, 0, 1 + day));
  return `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** The actions menu's values: a club's id to sell to it, LOAN_BASE + its id to lend to it. */
const LOAN_BASE = 1_000_000;
const RELEASE = -1;
const NO_SALE = -2;
const NO_LOAN = -3;

function ordinalSuffix(n: number): string {
  return n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
}

/** The U19 league: the table, and the academy side's results and matches to come. */
function YouthLeagueView({ league }: { league: YouthLeague }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const store = world.players;
  const mine = world.userClubId;
  const table = youthTable(league);
  const results = (world.youth?.results ?? []).filter((r) => r.home === mine || r.away === mine).slice().reverse();
  const upcoming: Array<{ round: number; home: number; away: number }> = [];
  for (let r = league.round; r < league.rounds && upcoming.length < 6; r++) {
    const pair = youthRound(league, r).find(([h, a]) => h === mine || a === mine);
    if (pair !== undefined) upcoming.push({ round: r, home: pair[0], away: pair[1] });
  }
  const opponent = (h: number, a: number): number => (h === mine ? a : h);
  const status = league.champion >= 0
    ? `Champions: ${world.clubs[league.champion]?.name ?? '?'}`
    : `Round ${Math.min(league.round, league.rounds)} of ${league.rounds}`;
  return (
    <div className="academy-league">
      <Card title={league.name} icon="trophy" flush className="academy-card" actions={<span className="faint">{status}</span>}>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th className="num">#</th>
                <th>Club</th>
                <th className="num">P</th>
                <th className="num">W</th>
                <th className="num">L</th>
                <th className="num">Sets</th>
                <th className="num">Pts</th>
              </tr>
            </thead>
            <tbody>
              {table.map((row, i) => (
                <tr key={row.clubId} className={row.clubId === mine ? 'mine' : ''}>
                  <td className="num dim">{i + 1}</td>
                  <td className="strong"><ClubLink id={row.clubId} /></td>
                  <td className="num">{row.played}</td>
                  <td className="num">{row.won}</td>
                  <td className="num">{row.lost}</td>
                  <td className="num dim">{row.setsFor}-{row.setsAgainst}</td>
                  <td className="num strong">{row.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="stack academy-side">
        <Card title="Results" icon="ball" flush className="academy-card">
          {results.length === 0
            ? <Empty>No matches played yet, the first round is in late August.</Empty>
            : (
              <div className="academy-results">
                {results.map((r) => {
                  const home = r.home === mine;
                  const own = home ? r.homeSets : r.awaySets;
                  const opp = home ? r.awaySets : r.homeSets;
                  return (
                    <div key={r.round} className={`academy-result ${own > opp ? 'won' : 'lost'}`}>
                      <b>{own > opp ? 'W' : 'L'}</b>
                      <span className="academy-result-score">{own}-{opp}</span>
                      <span className="academy-result-opp">{home ? 'vs' : 'at'} <ClubLink id={opponent(r.home, r.away)} /></span>
                      {r.mvp >= 0 && store.clubId[r.mvp] === mine && <span className="faint">MVP {store.shortName(r.mvp)}</span>}
                    </div>
                  );
                })}
              </div>
            )}
        </Card>
        <Card title="Coming up" icon="calendar" flush className="academy-card">
          {upcoming.length === 0
            ? <Empty>The season's youth matches are all played.</Empty>
            : (
              <div className="academy-results">
                {upcoming.map((m) => (
                  <div key={m.round} className="academy-result">
                    <span className="faint">{g.dateLabelForDay(youthRoundDay(world, m.round))}</span>
                    <span className="academy-result-opp">{m.home === mine ? 'vs' : 'at'} <ClubLink id={opponent(m.home, m.away)} /></span>
                  </div>
                ))}
              </div>
            )}
        </Card>
      </div>
    </div>
  );
}

/** The clubs interested in him: who has bid, who the papers say is after him, who is keeping tabs. */
function InterestedClubs({ p }: { p: number }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const list = g.interestedClubs(p);
  const plan = g.retirementPlan(p);
  const retiring = plan !== undefined && plan.persuaded !== true;
  const why = { bid: 'bid', loan: 'loan offer', rumour: 'in the papers', watching: 'keeping tabs' } as const;
  return (
    <KV k="Interested clubs">
      {list.length === 0 ? <span className="faint">{retiring ? 'None, he is retiring' : 'None that we know of'}</span> : (
        <span className="interest-list">
          {list.map((i) => (
            <span key={i.clubId} className={`interest-tag ${i.why}`}>
              <ClubCrest club={world.clubs[i.clubId]} size={14} />
              <span className="player-link" onClick={() => g.selectClub(i.clubId)}>{world.clubs[i.clubId].shortName}</span>
              <span className="faint">{i.fee !== undefined ? money(i.fee) : why[i.why]}</span>
            </span>
          ))}
        </span>
      )}
    </KV>
  );
}

/** Honours and awards on a profile: the latest few, the rest behind a count. */
const TAGS_SHOWN = 3;

function MoreTags({ rest }: { rest: string[] }): JSX.Element | null {
  if (rest.length === 0) return null;
  return <span className="intl-medal-tag more" title={rest.join('\n')}>+{rest.length} more</span>;
}

/** A player's individual awards — the players of the year, the teams of the season — newest first. */
/** Who he gets on with at his club, and who he doesn't. */
function PlayerRelationships({ p }: { p: number }): JSX.Element {
  const g = useGame();
  const bonds = g.bondsOf(p);
  const friends = bonds.filter((b) => b.kind === 'close' || b.kind === 'friend').slice(0, 3);
  const foes = bonds.filter((b) => b.kind === 'rival' || b.kind === 'cool').reverse().slice(0, 2);
  return (
    <Card title="Relationships" icon="squad" className="profile-relations">
      {friends.length + foes.length === 0
        ? <span className="faint">Gets on with everyone, close to no one.</span>
        : [...friends, ...foes].map((b) => <BondRow key={b.p} b={b} onPick={(q) => g.select(q)} />)}
    </Card>
  );
}

function PlayerAwards({ p }: { p: number }): JSX.Element | null {
  const g = useGame();
  const world = g.world!;
  const awards = playerAccolades(world, p);
  if (awards.length === 0) return null;
  const label = (a: (typeof awards)[number]): string => `${accoladeTitle(world, a)} ${world.startYear + a.season + 1}`;
  return (
    <KV k="Awards">
      <span className="intl-honours-list">
        {awards.slice(0, TAGS_SHOWN).map((a, i) => (
          <span key={i} className={`intl-medal-tag ${a.kind === 'team' ? 'silver' : 'gold'}`}>{label(a)}</span>
        ))}
        <MoreTags rest={awards.slice(TAGS_SHOWN).map(label)} />
      </span>
    </KV>
  );
}

/** The medals a player has won with his country — and his country's call, if he is with it now. */
function InternationalHonours({ p }: { p: number }): JSX.Element | null {
  const g = useGame();
  const world = g.world!;
  const I = world.internationals;
  if (I === undefined) return null;
  const medals = I.history.flatMap((h) => {
    const at = h.medallists.findIndex(([, squad]) => squad.includes(p));
    return at < 0 ? [] : [{ name: h.name, medal: ['Gold', 'Silver', 'Bronze'][at], mvp: h.mvp === p }];
  });
  const away = I.tournaments.find((t) => t.status !== 'done' && t.status !== 'planned'
    && t.squads.some(([n, squad]) => squad.includes(p) && !t.out.includes(n)));
  if (medals.length === 0 && away === undefined) return null;
  return (
    <>
      {away !== undefined && <KV k="International duty" cls="accent-text">At the {away.name}</KV>}
      {medals.length > 0 && (
        <KV k="International honours">
          <span className="intl-honours-list">
            {medals.slice(0, TAGS_SHOWN).map((m) => (
              <span key={m.name} className={`intl-medal-tag ${m.medal.toLowerCase()}`}>
                {m.medal} · {m.name}{m.mvp ? ' · MVP' : ''}
              </span>
            ))}
            <MoreTags rest={medals.slice(TAGS_SHOWN).map((m) => `${m.medal} · ${m.name}${m.mvp ? ' · MVP' : ''}`)} />
          </span>
        </KV>
      )}
    </>
  );
}
