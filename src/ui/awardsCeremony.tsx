/**
 * The awards night, full-screen, as the season closes: the league's and the
 * club's awards presented one by one, the nominees first and then the
 * winner, with a "Next" to move on and a way to skip to the roll of winners.
 */

import { useEffect, useState, type JSX } from 'react';
import { seasonLabel } from '../engine/season/pastSeasons.ts';
import { nomineeName } from '../engine/world/accolades.ts';
import type { CeremonyAward } from '../engine/world/awardsCeremony.ts';
import { DreamCourt, NomineeRow } from './awardsSheet.tsx';
import { ClubCrest } from './components.tsx';
import { Icon } from './icons.tsx';
import { useGame } from './state.ts';

/** How long the envelope takes to open, ms. */
const REVEAL_MS = 1100;

function AwardStage({ award, revealed }: { award: CeremonyAward; revealed: boolean }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  if (award.team !== undefined) {
    const ours = award.team.filter((d) => d.clubId === world.userClubId).length;
    return (
      <div className={`ac-stage${revealed ? ' revealed' : ''}`}>
        <div className="ac-team">{revealed ? <DreamCourt picks={award.team} /> : <div className="ac-envelope"><Icon name="star" size={34} /></div>}</div>
        {revealed && ours > 0 && <p className="ac-note">{ours === 1 ? 'One of your players makes it.' : `${ours} of your players make it.`}</p>}
      </div>
    );
  }
  const [winner, ...rest] = award.shortlist;
  const you = winner?.coach === -1 || winner?.clubId === world.userClubId;
  return (
    <div className={`ac-stage${revealed ? ' revealed' : ''}`}>
      <div className="ac-nominees">
        <span className="ac-label">{revealed ? 'The winner' : 'The nominees'}</span>
        {revealed && winner !== undefined
          ? <div className={`ac-winner${you ? ' ours' : ''}`}><NomineeRow n={winner} winner /></div>
          : <div className="ac-envelope"><Icon name="trophy" size={34} /></div>}
        <div className="ac-rest">
          {(revealed ? rest : award.shortlist).map((n, i) => <NomineeRow key={i} n={n} winner={false} />)}
        </div>
      </div>
    </div>
  );
}

/** The roll of the night's winners, once it is over or skipped. */
function Roll({ awards }: { awards: CeremonyAward[] }): JSX.Element {
  const g = useGame();
  const world = g.world!;
  return (
    <div className="ac-roll">
      {awards.map((a) => {
        const w = a.shortlist[0];
        const club = w !== undefined ? world.clubs[w.clubId] : undefined;
        const ours = w !== undefined && (w.coach === -1 || w.clubId === world.userClubId);
        return (
          <div key={a.key} className={`ac-roll-row${ours ? ' ours' : ''}${a.by === 'club' ? ' club' : ''}`}>
            <span className="ac-roll-title">{a.title}</span>
            {a.team !== undefined
              ? <b>{a.team.length} players · {a.team.filter((d) => d.clubId === world.userClubId).length} of yours</b>
              : <b className="ac-roll-name">{club !== undefined && <ClubCrest club={club} size={16} />} {w !== undefined ? nomineeName(world, w) : ''}</b>}
            <span className="dim">{w?.value ?? ''}</span>
          </div>
        );
      })}
    </div>
  );
}

export function AwardsCeremonyOverlay(): JSX.Element | null {
  const g = useGame();
  const world = g.world;
  const night = world?.awardsCeremony;
  const open = g.ceremonyOpen && night !== undefined;
  const [at, setAt] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const count = night?.awards.length ?? 0;
  const done = at >= count;

  // Each award: the nominees, then the envelope opens.
  useEffect(() => {
    if (!open || done) return;
    setRevealed(false);
    const t = window.setTimeout(() => setRevealed(true), REVEAL_MS);
    return () => window.clearTimeout(t);
  }, [open, at, done]);
  useEffect(() => { if (open) setAt(0); }, [open]);

  const next = (): void => {
    if (done) { g.closeCeremony(); return; }
    if (!revealed) { setRevealed(true); return; }
    setAt((x) => x + 1);
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Enter' || e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); next(); }
      if (e.key === 'Escape') { e.preventDefault(); if (done) g.closeCeremony(); else setAt(count); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!open || world === null || night === undefined) return null;
  const award = night.awards[at];
  const league = world.competitions[night.leagueId]?.name ?? 'League';
  const club = world.clubs[night.clubId];
  return (
    <div className="ac-overlay" role="dialog" aria-label="Awards night">
      <div className="ac-lights" />
      <header className="ac-head">
        <span className="ac-kicker">{league} · {seasonLabel(world, night.season)}</span>
        <h1>Awards Night</h1>
        <div className="ac-dots">
          {night.awards.map((a, i) => <span key={a.key} className={`ac-dot${i < at ? ' past' : i === at ? ' now' : ''}${a.by === 'club' ? ' club' : ''}`} />)}
        </div>
      </header>
      <main className="ac-main">
        {done ? (
          <>
            <h2 className="ac-title">The winners</h2>
            <Roll awards={night.awards} />
          </>
        ) : (
          <>
            <span className={`ac-by ${award.by}`}>
              {award.by === 'club' && club !== undefined ? <><ClubCrest club={club} size={18} /> {club.name}'s own awards</> : `The ${league} awards`}
              <i>{at + 1} of {count}</i>
            </span>
            <h2 className="ac-title" key={award.key}>{award.title}</h2>
            <AwardStage key={`s-${award.key}`} award={award} revealed={revealed} />
          </>
        )}
      </main>
      <footer className="ac-foot">
        {!done && <button className="ac-skip" onClick={() => setAt(count)}>Skip to the winners</button>}
        <button className="primary ac-next" onClick={next}>
          {done ? 'Continue' : !revealed ? 'Open the envelope' : at === count - 1 ? 'See all the winners' : 'Next award'}
          <Icon name="chevronRight" size={14} />
        </button>
      </footer>
    </div>
  );
}
