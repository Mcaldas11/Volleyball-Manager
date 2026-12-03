// Throwaway: a real-data career for capturing TikTok shots. Deleted afterwards.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './src/ui/App.tsx';
import './src/ui/styles.css';
import './src/ui/redesign.css';
import './src/ui/redesign-fit.css';
import { watchWindowFit } from './src/ui/fitWindow.ts';
import { game } from './src/ui/state.ts';
import { stubManager } from './src/engine/world/world.ts';
import db from './src/data/real/public/real-db.json';

watchWindowFit();
const g = game as any;
const q = new URLSearchParams(location.search);
(window as any).__g = g;
(window as any).__day = (): any => {
  const w = g.world;
  const before = w.messages.length;
  const out: any = { day: w.day, did: '' };
  if (g.ceremonyOpen) { out.did = 'ceremony'; }
  else if (g.selectedReview !== null) { g.closeSeasonReview(); out.did = 'review-closed'; }
  else if (g.trophyCelebration !== null) { g.dismissTrophyCelebration(); out.did = 'trophy'; }
  else if (g.activeInterviewId !== null) { const id = g.activeInterviewId; g.closeInterview(); g.declineInterview(id); out.did = 'interview'; }
  else if (g.postMatch !== null) { g.finishPostMatch(); out.did = 'post-match-done'; }
  else if (g.matchday !== null) { g.instantResult(); out.did = 'match'; }
  else if (g.ownFixtureToday() !== null) { g.openMatchday(); out.did = 'matchday'; }
  else {
    const d = g.pendingDecision();
    if (d?.kind === 'interview') { g.declineInterview(d.interviewId); out.did = 'interview'; }
    else if (d?.kind === 'offer') { g.openOffer(d.offerId); g.declineOffer(); out.did = 'offer'; }
    else if (d !== null) { out.did = 'blocked:' + d.kind; }
    else { g.stepDay(); out.did = 'step'; }
  }
  out.fresh = w.messages.slice(before).map((m: any) => ({ id: m.id, s: m.subject, ev: m.clubEventId ?? null }));
  g.notice = '';
  g.emit();
  return out;
};
(async () => {
  g.pendingManager = stubManager();
  await g.createWorld('standard', Number(q.get('seed') ?? 20261203), 'men', db as any);
  const want = q.get('club') ?? 'Benfica';
  const club = g.world.clubs.find((c: any) => c.name.includes(want) && c.under21Of === undefined);
  g.takeCharge(club.id);
  g.welcomeOpen = false;
  g.notice = '';
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
  (window as any).__ready = true;
})();
