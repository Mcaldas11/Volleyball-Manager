/**
 * A match's best rallies, as a strip of cards: what each was remembered for,
 * when it came, and whose it was. A card played again on the live court, the
 * rest of the strip a click away there (replay.tsx). On the full-time screen,
 * in the match report, and, for a player, in his profile.
 */

import type { JSX } from 'react';
import type { Highlight } from '../engine/match/highlights.ts';
import { playerHighlights, reelOf, reelTitle } from '../engine/world/matchReels.ts';
import { Icon } from './icons.tsx';
import { useGame } from './state.ts';

/** When it came: the set and the score before it. */
function whenOf(h: Highlight): string {
  const set = h.setTarget === 15 ? 'Tie-break' : `Set ${h.set + 1}`;
  return `${set} · ${h.scoreBefore[0]}-${h.scoreBefore[1]}`;
}

/** A reading worth a line on the card: the speed of a spike or an ace, the length of a rally. */
function readingOf(h: Highlight): string | null {
  if (h.what === 'rally' || h.tag === 'longRally') return `${h.attacks} attacks, ${h.digs} digs`;
  if (h.speed !== undefined && h.what !== 'block') return `${h.speed} km/h`;
  if (h.what === 'block' && h.height !== undefined) return `hands at ${h.height.toFixed(2)} m`;
  return null;
}

function ReelCard({ h, onOpen, withMatch }: { h: Highlight; onOpen: () => void; withMatch?: boolean }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const home = h.home !== undefined ? world.clubs[h.home] : undefined;
  const away = h.away !== undefined ? world.clubs[h.away] : undefined;
  const reading = readingOf(h);
  return (
    <button className={`hl-card hl-${h.tag ?? h.what}`} onClick={onOpen} title="Watch it again">
      <span className="hl-play"><Icon name="play" size={13} /></span>
      <span className="hl-text">
        <b className="hl-title">{reelTitle(h)}</b>
        <span className="hl-star">{world.players.fullName(h.star)}</span>
        <span className="hl-when faint">
          {withMatch === true && home !== undefined && away !== undefined ? `${home.shortName} v ${away.shortName} · ` : ''}
          {whenOf(h)}{reading !== null ? ` · ${reading}` : ''}
        </span>
      </span>
    </button>
  );
}

/** The full-time screen's and the match report's strip: the match's reel, if it kept one. */
export function MatchHighlightsStrip({ fixtureId, title }: { fixtureId: number; title: string }): JSX.Element | null {
  const g = useGame();
  const reel = reelOf(g.world!, fixtureId);
  if (reel.length === 0) return null;
  return (
    <section className="mr-card hl-strip" aria-label="Highlights">
      <header className="mr-head"><span><Icon name="star" size={12} /> Highlights</span><span className="faint">{reel.length} rallies</span></header>
      <div className="hl-row">
        {reel.map((h, i) => <ReelCard key={i} h={h} onOpen={() => g.openReel(reel, i, title)} />)}
      </div>
    </section>
  );
}

/** A player's plays: every rally of his kept on a reel, the latest first. */
export function PlayerHighlights({ p }: { p: number }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const plays = playerHighlights(world, p);
  if (plays.length === 0) {
    return <p className="faint hl-empty">None of his plays are on a reel yet: the best rallies of your club's matches are kept this season, and every final.</p>;
  }
  const title = `${world.players.fullName(p)} · highlights`;
  return (
    <div className="hl-grid">
      {plays.map((h, i) => <ReelCard key={i} h={h} withMatch onOpen={() => g.openReel(plays, i, title)} />)}
    </div>
  );
}

/** Whether a player has plays to show. */
export function hasPlayerHighlights(world: Parameters<typeof playerHighlights>[0], p: number): boolean {
  for (const k of world.matchReels?.values() ?? []) for (const h of k.reel) if (h.star === p) return true;
  return false;
}
