/**
 * The deal screen, the way a football manager lays one out: who is moving and
 * between which clubs across the top; the terms on the table side by side with
 * what you ask for, and the clauses under them; the player, the money and the
 * staff's advice down the side; and the decision along the bottom. Used for
 * bids and loan offers in both directions.
 */

import { ageToday } from '../engine/world/world.ts';
import type { JSX, ReactNode } from 'react';
import type { Club } from '../engine/model/club.ts';
import type { Position } from '../engine/model/positions.ts';
import type { LoanBuyClause } from '../engine/world/loans.ts';
import { ClubCrest, ClubLink, MoneyInput, PlayerFace, Pos, Segmented, StarMeter } from './components.tsx';
import { Icon, type IconName } from './icons.tsx';
import { useGame, type LoanClauseKind } from './state.ts';

export type DealTone = 'open' | 'waiting' | 'agreed' | 'off';

export function DealSheet({
  kicker, playerIdx, fromClubId, toClubId, route = true, status, tone = 'open', onClose, main, side, actions,
}: {
  kicker: string;
  playerIdx: number;
  /** The club he leaves, and the one he would join; -1 for none. */
  fromClubId: number;
  toClubId: number;
  /** Show the From → To route; a renewal has none. */
  route?: boolean;
  status: ReactNode;
  tone?: DealTone;
  onClose: () => void;
  main: ReactNode;
  side: ReactNode;
  actions: ReactNode;
}): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const store = world.players;
  const from = fromClubId >= 0 ? world.clubs[fromClubId] : undefined;
  const to = toClubId >= 0 ? world.clubs[toClubId] : undefined;
  const age = ageToday(world, playerIdx);
  return (
    <div className="deal">
      <header className="deal-head">
        <PlayerFace playerId={store.id[playerIdx]} name={store.fullName(playerIdx)} size={64} />
        <div className="deal-who">
          <span className="deal-kicker">{kicker}</span>
          <h2 className="deal-name player-link" onClick={() => g.select(playerIdx)}>{store.fullName(playerIdx)}</h2>
          <span className="deal-meta">
            <Pos pos={store.position[playerIdx] as Position} /> {age} years old
            <StarMeter value={store.currentAbility[playerIdx]} size={12} />
          </span>
        </div>
        {route && <div className="deal-route">
          <DealClub club={from} label="From" />
          <span className="deal-arrow"><Icon name="forward" size={18} /></span>
          <DealClub club={to} label="To" />
        </div>}
        <span className={`deal-status ${tone}`}>{status}</span>
        <button className="icon-btn deal-close" title="Close" onClick={onClose}><Icon name="close" size={16} /></button>
      </header>
      <div className="deal-body">
        <div className="deal-main">{main}</div>
        <aside className="deal-side">{side}</aside>
      </div>
      <footer className="deal-actions">{actions}</footer>
    </div>
  );
}

function DealClub({ club: c, label }: { club: Club | undefined; label: string }): JSX.Element {
  return (
    <span className="deal-club">
      {c !== undefined ? <ClubCrest club={c} size={34} /> : <span className="deal-club-none"><Icon name="user" size={16} /></span>}
      <span className="deal-club-text">
        <small>{label}</small>
        {c !== undefined ? <ClubLink id={c.id} crest={false} /> : <b>No club</b>}
      </span>
    </span>
  );
}

/** A block of the deal: the terms, the clauses, with a heading and maybe a control beside it. */
export function DealSection({ title, icon, action, children }: {
  title: string; icon?: IconName; action?: ReactNode; children: ReactNode;
}): JSX.Element {
  return (
    <section className="deal-section">
      <div className="deal-section-head">
        <h3>{icon !== undefined && <Icon name={icon} size={14} />} {title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** The terms side by side: a column of labels, then one column per party. */
export function DealTable({ columns, children }: { columns: [string, string]; children: ReactNode }): JSX.Element {
  return (
    <div className="deal-table" role="table">
      <div className="deal-tr deal-th" role="row">
        <span />
        <span>{columns[0]}</span>
        <span>{columns[1]}</span>
      </div>
      {children}
    </div>
  );
}

export function DealRow({ label, hint, theirs, yours, changed = false }: {
  label: string; hint?: ReactNode; theirs: ReactNode; yours: ReactNode; changed?: boolean;
}): JSX.Element {
  return (
    <div className={`deal-tr${changed ? ' changed' : ''}`} role="row">
      <span className="deal-td-label">{label}{hint !== undefined && <small>{hint}</small>}</span>
      <span className="deal-td">{theirs}</span>
      <span className="deal-td yours">{yours}</span>
    </div>
  );
}

/** A side card: a title and a few facts. */
export function DealCard({ title, icon, children }: { title: string; icon?: IconName; children: ReactNode }): JSX.Element {
  return (
    <div className="deal-card">
      <h4>{icon !== undefined && <Icon name={icon} size={13} />} {title}</h4>
      {children}
    </div>
  );
}

export function DealFact({ k, children, tone }: { k: string; children: ReactNode; tone?: 'good' | 'bad' | 'warn' }): JSX.Element {
  return (
    <div className="deal-fact">
      <span>{k}</span>
      <b className={tone}>{children}</b>
    </div>
  );
}

/** The assistant's word on the deal. */
export function DealAdvice({ children }: { children: ReactNode }): JSX.Element {
  return (
    <div className="deal-advice">
      <Icon name="press" size={14} />
      <p>{children}</p>
    </div>
  );
}

/** A note across the terms: an answer awaited, a refusal, a warning. */
export function DealNote({ icon = 'alert', tone, children }: { icon?: IconName; tone?: 'warn' | 'bad' | 'info'; children: ReactNode }): JSX.Element {
  return (
    <div className={`deal-note ${tone ?? ''}`}>
      <Icon name={icon} size={16} />
      <span>{children}</span>
    </div>
  );
}

/** "Option to buy" or "Obligation to buy". */
export function clauseLabel(c: LoanBuyClause): string {
  return c.mandatory ? 'Obligation to buy' : 'Option to buy';
}

/** A loan's buy clause, as it is set: none, an option or an obligation, and its fee. */
export function BuyClausePicker({ kind, fee, worth, onChange }: {
  kind: LoanClauseKind;
  fee: number;
  /** His market value, to set the fee against. */
  worth: number;
  onChange: (change: { kind?: LoanClauseKind; fee?: number }) => void;
}): JSX.Element {
  const ratio = worth > 0 ? fee / worth : 0;
  return (
    <span className="deal-clause">
      <Segmented
        size="sm"
        value={kind}
        onChange={(v) => onChange({ kind: v })}
        options={[['none', 'None'], ['option', 'Option'], ['obligation', 'Obligation']] as const}
      />
      {kind !== 'none' && (
        <span className="deal-clause-fee">
          <MoneyInput value={fee} onChange={(v) => onChange({ fee: v })} />
          <small className={ratio >= 1 ? 'good' : 'warn'}>{ratio.toFixed(1)}× his value</small>
        </span>
      )}
    </span>
  );
}
