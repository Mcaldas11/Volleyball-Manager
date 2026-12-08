/**
 * The dressing room: who the squad listens to, how well it holds together,
 * and who wears the armband.
 */

import { useState, type JSX } from 'react';
import type { Position } from '../../engine/model/positions.ts';
import { NEUTRAL_COHESION, ROOM_TIER_NAMES, type DressingRoom, type RoomMember, type RoomTier } from '../../engine/world/dressingRoom.ts';
import { BOND_NAMES, type Bond, type BondKind } from '../../engine/world/relationships.ts';
import { Bar, Card, Empty, Morale, PlayerFace, Pos, StatTile, Paged } from '../components.tsx';
import { Icon } from '../icons.tsx';
import { useGame } from '../state.ts';

function cohesionWord(c: number): { label: string; tone?: 'good' | 'bad' | 'warn' } {
  if (c >= 80) return { label: 'Very tight', tone: 'good' };
  if (c >= 65) return { label: 'Tight', tone: 'good' };
  if (c >= 50) return { label: 'Settled' };
  if (c >= 35) return { label: 'Unsettled', tone: 'warn' };
  return { label: 'Fractured', tone: 'bad' };
}

export function DressingRoomScreen(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const store = world.players;
  const room = g.dressingRoom();
  const [view, setView] = useState<'hierarchy' | 'social'>('hierarchy');
  if (room === null || room.members.length === 0) return <Empty>No squad.</Empty>;
  const word = cohesionWord(room.cohesion);
  const edge = Math.round(Math.max(-1, Math.min(1, (room.cohesion - NEUTRAL_COHESION) / 40)) * 25) / 10;
  const top = Math.max(...room.members.map((m) => m.influence));
  const tier = (t: RoomTier): RoomMember[] => room.members.filter((m) => m.tier === t);

  return (
    <>
      <div className="tiles">
        <StatTile label="Cohesion" value={`${room.cohesion}`} tone={word.tone} sub={<>{word.label} <Bar value={room.cohesion} wide /></>} />
        <StatTile label="On court" value={`${edge > 0 ? '+' : ''}${edge.toFixed(1)}%`} tone={edge > 0 ? 'good' : edge < 0 ? 'bad' : undefined}
          sub="what the room is worth to the side's play" />
        <StatTile label="Captain" value={room.captain >= 0 ? store.shortName(room.captain) : '—'}
          sub={room.viceCaptain >= 0 ? `vice-captain: ${store.shortName(room.viceCaptain)}` : 'no vice-captain named'} />
        <StatTile label="Leaders' mood" value={<Morale value={Math.round(room.leaderMorale)} />} sub="the room follows them" />
        <StatTile label="New faces" value={room.newcomers} tone={room.newcomers >= 5 ? 'warn' : undefined} sub="in their first season here" />
      </div>
      <div className="room-views" role="tablist">
        {([['hierarchy', 'Hierarchy', 'star'], ['social', 'Relationships', 'squad']] as const).map(([id, label, icon]) => (
          <button key={id} role="tab" aria-selected={view === id} className={`panel-tab${view === id ? ' active' : ''}`} onClick={() => setView(id)}>
            <Icon name={icon} size={14} /> {label}
          </button>
        ))}
      </div>
      {view === 'social' ? <SocialRoom room={room} /> : <>
      <div className="room-grid">
        {(['leader', 'influential', 'other'] as const).map((t) => (
          <Card key={t} title={ROOM_TIER_NAMES[t]} icon={t === 'leader' ? 'star' : t === 'influential' ? 'press' : 'squad'} flush className="room-card">
            <Paged className="room-list" items=".room-row">
              {tier(t).map((m) => (
                <div key={m.p} className="room-row">
                  <PlayerFace playerId={store.id[m.p]} name={store.fullName(m.p)} size={30} />
                  <div className="room-who">
                    <span className="player-link" onClick={() => g.select(m.p)}>{store.fullName(m.p)}
                      {(() => {
                        const loan = g.loanOf(m.p);
                        if (loan === null || loan.loanClubId !== world.userClubId) return null;
                        return loan.wantsToStay !== undefined
                          ? <span className="room-loan stay" title="On loan here, and he wants to stay for good: make his club an offer, or take up the option in his loan">Wants to stay</span>
                          : <span className="room-loan" title="On loan here">On loan</span>;
                      })()}
                    </span>
                    <span className="faint">
                      {room.captain === m.p && <span className="room-captain" title="Captain">C</span>}
                      {room.viceCaptain === m.p && <span className="room-captain vice" title="Vice-captain">VC</span>}
                      <Pos pos={store.position[m.p] as Position} /> <span title="Seasons at the club">{m.seasons} season{m.seasons === 1 ? '' : 's'}</span>
                    </span>
                  </div>
                  <span className="room-influence" title="How much the room listens to him"><Bar value={(m.influence / top) * 100} /></span>
                  <span className="room-morale"><Morale value={store.morale[m.p]} /></span>
                  {room.captain !== m.p && t !== 'other'
                    ? (
                      <span className="room-armband">
                        <button className="sm icon-btn" title="Make him captain" onClick={() => g.makeCaptain(m.p)}><Icon name="star" size={13} /></button>
                        {room.viceCaptain !== m.p && (
                          <button className="sm icon-btn room-vc" title="Make him vice-captain" onClick={() => g.makeViceCaptain(m.p)}>VC</button>
                        )}
                      </span>
                    )
                    : <span />}
                </div>
              ))}
            </Paged>
          </Card>
        ))}
      </div>
      <div className="room-groups card">
        <span className="room-groups-title"><Icon name="squad" size={13} /> Groups</span>
        <div className="room-groups-body">
          <div className="room-group-list">
            {room.groups.map((grp) => (
              <span key={grp.key} className={`room-group ${grp.kind}`} title={grp.members.map((p) => store.fullName(p)).join(', ')}>
                <b>{grp.label}</b>
                <span className="faint">{grp.members.length}</span>
                <Morale value={Math.round(grp.mood)} />
              </span>
            ))}
            {room.isolated.map((p) => (
              <span key={p} className="room-group isolated" title="A foreigner in his first season here, with nobody from his country">
                <b className="player-link" onClick={() => g.select(p)}>{store.shortName(p)}</b>
                <span className="faint">on his own</span>
              </span>
            ))}
          </div>
          <div className="room-effects" title="What the groups do to the room's cohesion">
            {room.effects.length === 0
              ? <span className="faint">The groups get along: nothing to add or take away.</span>
              : room.effects.map((e) => (
                <span key={e.why} className={`room-effect ${e.points > 0 ? 'good' : 'bad'}`}>
                  <b>{e.points > 0 ? '+' : ''}{e.points}</b> {e.why}
                </span>
              ))}
          </div>
        </div>
      </div>
      </>}
    </>
  );
}

const TIER_SHORT: Readonly<Record<RoomTier, string>> = { leader: 'Leader', influential: 'Influential', other: 'Squad' };

/** A bond's tone, for its badge. */
export function bondTone(kind: BondKind): string {
  return kind === 'close' || kind === 'friend' ? 'good' : kind === 'rival' || kind === 'cool' ? 'bad' : '';
}

/** One relation: the team-mate, what they are, and why. */
export function BondRow({ b, onPick }: { b: Bond; onPick: (p: number) => void }): JSX.Element {
  const g = useGame();
  const store = g.world!.players;
  return (
    <div className="bond-row">
      <PlayerFace playerId={store.id[b.p]} name={store.fullName(b.p)} size={26} />
      <div className="bond-who">
        <span className="player-link" onClick={() => onPick(b.p)}>{store.fullName(b.p)}</span>
        <span className="faint">{b.why.slice(0, 2).join(', ') || 'nothing much in common'}</span>
      </div>
      <span className={`bond-kind ${bondTone(b.kind)}`}>{BOND_NAMES[b.kind]}</span>
    </div>
  );
}

/** The room as people: its circles, one player's relations, its friendships and feuds. */
function SocialRoom({ room }: { room: DressingRoom }): JSX.Element {
  const g = useGame();
  const store = g.world!.players;
  const social = g.socialView();
  const [picked, setPicked] = useState<number>(room.captain >= 0 ? room.captain : room.members[0].p);
  const me = room.members.some((m) => m.p === picked) ? picked : room.members[0].p;
  const member = room.members.find((m) => m.p === me)!;
  const bonds = g.bondsOf(me);
  const shown = bonds.filter((b) => b.kind !== 'neutral');
  const neutral = bonds.length - shown.length;
  const tierOf = new Map(room.members.map((m) => [m.p, m.tier]));
  if (social === null) return <Empty>No squad.</Empty>;
  const chip = (p: number): JSX.Element => (
    <button key={p} className={`social-chip${p === me ? ' on' : ''}${tierOf.get(p) === 'leader' ? ' leader' : ''}`} onClick={() => setPicked(p)}
      title={`${store.fullName(p)}: ${ROOM_TIER_NAMES[tierOf.get(p) ?? 'other']}`}>
      {room.captain === p && <span className="room-captain">C</span>}
      {store.shortName(p)}
    </button>
  );
  return (
    <div className="social-grid">
      <Card title="Circles" icon="squad" flush className="room-card social-circles">
        <div className="room-list">
          {social.circles.length === 0 && <span className="faint">No real friendships yet: a squad of strangers.</span>}
          {social.circles.map((c) => (
            <div key={c.key} className="social-circle">
              <div className="social-circle-head"><b>{c.label}</b><span className="faint">{c.members.length}</span><Morale value={Math.round(c.mood)} /></div>
              <div className="social-chips">{c.members.map(chip)}</div>
            </div>
          ))}
          {social.loners.length > 0 && (
            <div className="social-circle loners">
              <div className="social-circle-head"><b>Outside the circles</b><span className="faint">{social.loners.length}</span></div>
              <div className="social-chips">{social.loners.map(chip)}</div>
            </div>
          )}
        </div>
      </Card>
      <Card title={store.fullName(me)} icon="user" flush className="room-card social-player"
        actions={<span className="player-link faint" onClick={() => g.select(me)}>Profile</span>}>
        <div className="social-player-head">
          <PlayerFace playerId={store.id[me]} name={store.fullName(me)} size={40} />
          <div className="room-who">
            <span>{room.captain === me ? 'Captain' : room.viceCaptain === me ? 'Vice-captain' : TIER_SHORT[member.tier]}</span>
            <span className="faint"><Pos pos={store.position[me] as Position} /> {member.seasons} season{member.seasons === 1 ? '' : 's'} here</span>
          </div>
          <Morale value={store.morale[me]} />
        </div>
        <div className="room-list">
          {shown.map((b) => <BondRow key={b.p} b={b} onPick={setPicked} />)}
          <span className="faint social-neutral">{neutral > 0 ? `Gets on well enough with ${neutral} other${neutral === 1 ? '' : 's'}.` : ''}</span>
        </div>
      </Card>
      <Card title="Friendships and feuds" icon="press" flush className="room-card social-pairs">
        <div className="room-list">
          {social.friendships.slice(0, 6).map((x) => (
            <div key={`f${x.a}-${x.b}`} className="social-pair">
              <span className="bond-kind good">{BOND_NAMES[x.kind]}</span>
              <span><span className="player-link" onClick={() => setPicked(x.a)}>{store.shortName(x.a)}</span> and <span className="player-link" onClick={() => setPicked(x.b)}>{store.shortName(x.b)}</span></span>
            </div>
          ))}
          {social.rivalries.slice(0, 6).map((x) => (
            <div key={`r${x.a}-${x.b}`} className="social-pair">
              <span className="bond-kind bad">{BOND_NAMES[x.kind]}</span>
              <span><span className="player-link" onClick={() => setPicked(x.a)}>{store.shortName(x.a)}</span> and <span className="player-link" onClick={() => setPicked(x.b)}>{store.shortName(x.b)}</span></span>
            </div>
          ))}
          {social.friendships.length + social.rivalries.length === 0 && <span className="faint">No strong feelings either way.</span>}
        </div>
      </Card>
    </div>
  );
}
