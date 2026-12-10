/**
 * Who the manager was before the career, laid out as Football Manager's: how high he played and in
 * which position, the badges he holds, and beside them what the two make of him, live: his
 * reputation, the clubs that would have him, how he would be received, and his attributes, with
 * points of his own to place. Used as a step of a new career and on the profile from the main menu.
 */

import type { CSSProperties, JSX } from 'react';
import { Position, POSITION_NAMES } from '../engine/model/positions.ts';
import type { StaffAttributes } from '../engine/model/staff.ts';
import {
  attributeCap, attributesOf, ATTRIBUTE_MIN, backgroundReputation, BADGES, coachStanding, nudgeAttribute, PLAYING_LEVELS,
  pointsLeft, reachOf, spendTheRest, type Badge, type CoachBackground, type PlayingLevel,
} from '../engine/world/coachBackground.ts';
import { attrClass, StarMeter } from './components.tsx';
import { Icon } from './icons.tsx';

type Attr = keyof StaffAttributes;
const GROUPS: ReadonlyArray<readonly [string, ReadonlyArray<readonly [Attr, string]>]> = [
  ['Coaching', [
    ['coachAttacking', 'Attacking'], ['coachBlocking', 'Blocking'], ['coachServing', 'Serving'], ['coachReception', 'Reception'],
    ['coachSetting', 'Setting'], ['coachTactical', 'Tactical'], ['coachMental', 'Mental'], ['coachFitness', 'Fitness'],
  ]],
  ['People and knowledge', [
    ['manManagement', 'Man management'], ['motivating', 'Motivating'], ['discipline', 'Discipline'], ['workingWithYouth', 'Working with youth'],
    ['judgingAbility', 'Judging ability'], ['potentialAssessment', 'Judging potential'], ['sportsScience', 'Sports science'], ['physiotherapy', 'Physiotherapy'],
  ]],
];

/** The positions, as the list of them runs: setter first, libero last. */
const PICKS: ReadonlyArray<readonly [Position, string]> = [
  [Position.Setter, 'S'], [Position.Opposite, 'OPP'], [Position.OutsideHitter, 'OH'], [Position.MiddleBlocker, 'MB'], [Position.Libero, 'L'],
];

const clubsFor = (reach: number): string => (reach === Infinity ? 'Any club in the world'
  : reach >= 6000 ? 'All but the giants'
    : reach >= 3800 ? 'Most clubs, not the big names'
      : reach >= 2200 ? 'Modest clubs'
        : 'Small clubs only');
const boardFor = (rep: number): string => (rep >= 6000 ? 'Patient, they chose a name' : rep >= 2200 ? 'Ready to back you' : 'Wants early results');
const playersFor = (rep: number): string => (rep >= 6000 ? 'Look up to you' : rep >= 2200 ? 'Know your name' : 'You will have to earn it');

/** A list to pick one from: what it is, and a line on it. */
function Ladder<T extends string>({ title, items, value, onPick }: {
  title: string;
  items: ReadonlyArray<{ id: T; name: string; text: string }>;
  value: T;
  onPick: (id: T) => void;
}): JSX.Element {
  return (
    <div className="bg-ladder" role="radiogroup" aria-label={title}>
      {items.map((i) => (
        <button key={i.id} type="button" role="radio" aria-checked={value === i.id} className={`bg-rung${value === i.id ? ' on' : ''}`} onClick={() => onPick(i.id)}>
          <span className="bg-dot" />
          <span className="bg-rung-text"><b>{i.name}</b><small>{i.text}</small></span>
        </button>
      ))}
    </div>
  );
}

export function BackgroundEditor({ value: b, onChange }: { value: CoachBackground; onChange: (b: CoachBackground) => void }): JSX.Element {
  const rep = backgroundReputation(b);
  const attrs = attributesOf(b);
  const left = pointsLeft(b);
  const cap = attributeCap(b);
  // Another past makes another coach: his attributes are suggested afresh.
  const become = (over: Partial<CoachBackground>): void => onChange({ ...b, ...over, attributes: undefined });
  const pickPlaying = (playing: PlayingLevel): void => become({
    playing, position: playing === 'none' ? null : b.position ?? Position.OutsideHitter,
  });
  return (
    <div className="bg-editor" data-pronouns="keep">
      <section className="bg-panel">
        <h3 className="bg-title">Playing experience</h3>
        <Ladder title="Playing experience" items={PLAYING_LEVELS} value={b.playing} onPick={pickPlaying} />
        <div className="bg-position">
          <span className="bg-label">Your position</span>
          <div className="bg-position-pick">
            {PICKS.map(([p, short]) => (
              <button key={p} type="button" title={POSITION_NAMES[p]} disabled={b.playing === 'none'} className={b.position === p ? 'on' : ''} onClick={() => become({ position: p })}>
                {short}
              </button>
            ))}
          </div>
        </div>
      </section>
      <section className="bg-panel">
        <h3 className="bg-title">Coaching qualifications</h3>
        <Ladder<Badge> title="Coaching qualifications" items={BADGES} value={b.badge} onPick={(badge) => become({ badge })} />
      </section>
      <section className="bg-panel bg-result">
        <div className="bg-rep">
          <div className="bg-rep-name">
            <span className="bg-label">Starting reputation</span>
            <b>{coachStanding(rep)}</b>
            <StarMeter value={rep} max={10000} size={17} />
          </div>
          <dl className="bg-rep-means">
            <div><dt>Clubs</dt><dd>{clubsFor(reachOf(b))}</dd></div>
            <div><dt>Board</dt><dd>{boardFor(rep)}</dd></div>
            <div><dt>Players</dt><dd>{playersFor(rep)}</dd></div>
          </dl>
          <span className="bg-rep-bar" style={{ '--fill': `${rep / 100}%` } as CSSProperties} />
        </div>
        <div className="bg-attrs">
          {GROUPS.map(([title, rows]) => (
            <div key={title} className="bg-attr-col">
              <span className="bg-label">{title}</span>
              {rows.map(([k, label]) => (
                <div key={k} className="bg-attr">
                  <span>{label}</span>
                  <button type="button" aria-label={`${label}, one less`} disabled={attrs[k] <= ATTRIBUTE_MIN} onClick={() => onChange(nudgeAttribute(b, k, -1))}>−</button>
                  <b className={`attr-val ${attrClass(attrs[k])}`}>{attrs[k]}</b>
                  <button type="button" aria-label={`${label}, one more`} disabled={left <= 0 || attrs[k] >= cap} onClick={() => onChange(nudgeAttribute(b, k, 1))}>+</button>
                </div>
              ))}
            </div>
          ))}
        </div>
        <footer className="bg-foot">
          <span className={`bg-left${left > 0 ? ' some' : ''}`}><b>{left}</b> <span>points to spend</span></span>
          <button type="button" className="sm" disabled={b.attributes === undefined} onClick={() => become({})}><Icon name="swap" size={13} /> Reset</button>
          <button type="button" className="sm" disabled={left <= 0} title="Any points left when you continue are spent this way" onClick={() => onChange(spendTheRest(b))}>
            <Icon name="check" size={13} /> Spend for me
          </button>
        </footer>
      </section>
    </div>
  );
}

/** Playing days in a line, for the manager's profile. Null without any. */
export function formerPlayer(b: CoachBackground | undefined): string | null {
  if (b === undefined || b.playing === 'none') return null;
  const level = PLAYING_LEVELS.find((l) => l.id === b.playing)?.name ?? '';
  return b.position === null ? `Played: ${level}` : `Former ${POSITION_NAMES[b.position].toLowerCase()} · ${level}`;
}
