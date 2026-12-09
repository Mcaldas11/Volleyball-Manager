import type { JSX } from 'react';
import {
  LOAN_PLAYING_TIMES, LOAN_WAGE_SHARES, PLAYING_TIME_NAMES, PLAYING_TIME_SHARE, type LoanBuyClause,
} from '../../engine/world/loans.ts';
import {
  BuyClausePicker, clauseLabel, DealAdvice, DealCard, DealFact, DealNote, DealRow, DealSection, DealSheet, DealTable,
} from '../dealSheet.tsx';
import {
  EXPECTED_APPS, MAX_CONTRACT_YEARS, SQUAD_ROLE_NAMES, SquadRole, TALKS_PATIENCE, yearsLeft,
} from '../../engine/world/negotiation.ts';
import { AGENT_STYLE_NAMES, agentOf, agentPatience } from '../../engine/world/contractTerms.ts';
import { contractEndSeason } from '../../engine/world/world.ts';
import {
  ClubLink, money, MoneyInput,
} from '../components.tsx';
import { Icon } from '../icons.tsx';
import { useGame } from '../state.ts';
import { Dropdown } from '../dropdown.tsx';

const ROLE_OPTIONS = (Object.values(SquadRole) as Array<SquadRole | string>)
  .filter((r): r is SquadRole => typeof r === 'number');

/**
 * Contract talks. Signing a player under contract is two steps: a transfer
 * fee with his club, then personal terms with him (free agents skip the fee);
 * keeping one of your own is personal terms alone; borrowing one is a single
 * question to his club — how much of his wage you will pay until the end of
 * the season. The player states his demands up front. Every offer goes off
 * for an answer that comes back days later in the inbox — while other clubs
 * chasing him make their own offers.
 */
export function NegotiationScreen(): JSX.Element | null {
  const g = useGame();
  const world = g.world!;
  const club = g.club!;
  const n = g.negotiation;
  const t = g.currentTalks();
  if (n === null || t === null) return null;

  const store = world.players;
  const player = t.playerIdx;
  const renewal = t.kind === 'renewal';
  // A pre-contract: no fee, no talks with his club — he joins on a free when his contract runs out.
  const pre = t.preContract === true;
  const sellingClub = !renewal && t.sellingClubId >= 0 ? world.clubs[t.sellingClubId] ?? null : null;
  const ceiling = Math.min(club.finances.transferBudget, club.finances.balance);
  const steps = sellingClub !== null && !pre ? ['Transfer fee', 'Personal terms'] : [renewal ? 'New contract' : 'Personal terms'];
  const currentStep = t.stage === 'fee' && sellingClub !== null ? 0 : steps.length - 1;
  const endsLabel = (season: number): string => `30 Jun ${world.startYear + season + 1}`;
  const txWindow = g.transferWindowStatus();
  // Talks run all year, but a player under contract only moves in a window:
  // agreed now, he joins on this day — and his contract counts from that season.
  const joinDay = pre ? g.preContractJoinDay() : g.joinDay(player);
  const joinsLater = !renewal && joinDay > world.day;
  const startSeason = renewal ? world.season : pre ? world.season + 1 : g.joinSeason(player);
  const pending = t.pending;
  const rivals = t.rivals.map((r) => r.clubId).filter((id) => world.clubs[id] !== undefined);
  const clause = !renewal ? g.releaseClause(player) : null;
  const agent = agentOf(world, player);

  const stepper = steps.length > 1 && (
    <div className="contract-steps">
      {steps.map((s, i) => (
        <span key={s} className={`contract-step${i === currentStep ? ' current' : i < currentStep ? ' done' : ''}`}>
          <span className="contract-step-num">{i < currentStep ? <Icon name="check" size={12} /> : i + 1}</span>
          {s}
        </span>
      ))}
    </div>
  );

  // Bids and loan requests: the deal screen, their side beside yours.
  const chip = pending !== null ? <>Awaiting reply · {g.dateLabelForDay(pending.resolvesOn)}</>
    : t.reply === 'feeRejected' ? 'Turned down' : 'Your move';
  const tone = pending !== null ? 'waiting' as const : t.reply === 'feeRejected' ? 'off' as const : 'open' as const;
  const playerCard = (
    <DealCard title="The player" icon="user">
      <DealFact k="Market value">{money(store.value[player])}</DealFact>
      <DealFact k="Wage">{money(store.wage[player])}</DealFact>
      <DealFact k="Contract">{endsLabel(contractEndSeason(store.contractUntil[player]))}</DealFact>
      {clause !== null && <DealFact k="Release clause">{money(clause)}</DealFact>}
    </DealCard>
  );
  const rivalsCard = rivals.length > 0 && (
    <DealCard title="Also after him" icon="alert">
      <div className="deal-bids">{rivals.map((id) => <span key={id} className="deal-bid"><ClubLink id={id} short /></span>)}</div>
    </DealCard>
  );
  // Past the budget: the board can be asked to pay for it anyway, once a deal.
  const over = pending === null ? g.dealOverBudget() : 0;
  const boardBox = t.boardBacked === true ? (
    <div className="deal-board backed">
      <Icon name="check" size={14} />
      <p><b>The board is backing this deal.</b> The club pays, past the budget and into the red if need be.</p>
    </div>
  ) : over > 0 ? (
    <div className="deal-board">
      <p><b>{money(over)} past your budget.</b> {t.boardAsked === true ? 'The board has already said no to this deal.' : 'Make the case to the board: if they agree, the club pays it anyway.'}</p>
      {t.boardAsked !== true && <button className="sm" onClick={() => g.askBoardForDeal()}><Icon name="press" size={13} /> Talk to the board</button>}
    </div>
  ) : null;
  const dealActions = (label: string, submit: () => void): JSX.Element => (
    <>
      <button className="danger" onClick={() => g.withdrawTalks()}>Withdraw</button>
      <span className="flex-spacer" />
      <button onClick={() => g.cancelNegotiation()}>Close</button>
      {pending === null && <button className="primary" onClick={submit}>{label}</button>}
    </>
  );

  if (t.kind === 'loan' && sellingClub !== null) {
    const wage = store.wage[player];
    const shown = pending?.offer ?? null;
    const share = shown?.wageShare ?? n.loanShare;
    const minutes = shown?.playingTime ?? n.loanPlayingTime;
    const yourClause: LoanBuyClause | undefined = shown !== null ? shown.buyClause
      : n.loanClause === 'none' ? undefined : { fee: n.loanClauseFee, mandatory: n.loanClause === 'obligation' };
    const cost = Math.round(wage * share);
    const wageRoom = g.wageRoom();
    const loanTo = <>{joinsLater && <>{g.dateLabelForDay(joinDay)} to </>}{endsLabel(startSeason)}</>;
    return (
      <DealSheet
        kicker="Loan request"
        playerIdx={player}
        fromClubId={sellingClub.id}
        toClubId={club.id}
        status={chip}
        tone={tone}
        onClose={() => g.cancelNegotiation()}
        main={(
          <>
            <DealSection title="Loan terms" icon="contract">
              <DealTable columns={[`At ${sellingClub.shortName}`, pending !== null ? 'Your offer (sent)' : 'Your offer']}>
                <DealRow label="Duration" hint={joinsLater ? 'from when the window opens' : 'to the end of the season'}
                  theirs={<span className="faint">Under contract to {endsLabel(contractEndSeason(store.contractUntil[player]))}</span>}
                  yours={loanTo} />
                <DealRow label="Playing time" hint="what you promise him"
                  theirs={<span className="faint">Their call</span>}
                  yours={pending === null
                    ? <Dropdown value={n.loanPlayingTime} onChange={(v) => g.setLoanPlayingTime(v)}
                        options={LOAN_PLAYING_TIMES.map((pt) => ({ value: pt, label: PLAYING_TIME_NAMES[pt], hint: `about ${Math.round(PLAYING_TIME_SHARE[pt] * 100)}% of the play` }))} />
                    : <b>{PLAYING_TIME_NAMES[minutes]}</b>} />
                <DealRow label="Wage you pay"
                  theirs={<>{money(wage)}<small>all of it, now</small></>}
                  yours={pending === null
                    ? <Dropdown value={n.loanShare} onChange={(v) => g.setLoanShare(v)}
                        options={LOAN_WAGE_SHARES.map((s) => ({ value: s, label: `${Math.round(s * 100)}% of his wage`, hint: money(Math.round(wage * s)) }))} />
                    : <><b>{Math.round(share * 100)}%</b><small>{money(cost)}</small></>} />
                <DealRow label={`${sellingClub.shortName} pay`} theirs={money(wage)} yours={money(wage - cost)} />
              </DealTable>
            </DealSection>
            <DealSection title="Clauses" icon="offer">
              <DealTable columns={[`At ${sellingClub.shortName}`, pending !== null ? 'Your offer (sent)' : 'Your offer']}>
                <DealRow label="Buy clause"
                  hint={yourClause?.mandatory === true ? 'you pay it on 30 June, he is yours' : yourClause !== undefined ? 'yours to use at any time, or never' : 'none'}
                  theirs={<><span className="faint">Valued at</span><small>{money(store.value[player])}</small></>}
                  yours={pending === null
                    ? <BuyClausePicker kind={n.loanClause} fee={n.loanClauseFee} worth={store.value[player]} onChange={(c) => g.setLoanClause(c)} />
                    : yourClause !== undefined ? <><b>{clauseLabel(yourClause)}</b><small>{money(yourClause.fee)}</small></> : <span className="faint">None</span>} />
              </DealTable>
            </DealSection>
            {pending !== null && (
              <DealNote icon="clock" tone="info">
                {sellingClub.name} are considering it. Keep playing, the answer will come to your inbox.
              </DealNote>
            )}
            {pending === null && n.message !== null && <DealNote tone="warn">{n.message}</DealNote>}
            {pending === null && n.message === null && t.reply === 'feeRejected' && (
              <DealNote tone="bad">
                They turned down lending him with you paying {Math.round((t.lastOffer.wageShare ?? 0.5) * 100)}% of his wage.
                {' '}Covering more of it, more games or a buy clause may change their mind.
              </DealNote>
            )}
          </>
        )}
        side={(
          <>
            {playerCard}
            <DealCard title="Your club" icon="finances">
              <DealFact k="Wage room" tone={cost > 0 && wageRoom < cost ? 'bad' : undefined}>{money(wageRoom)}</DealFact>
              <DealFact k="Transfer budget">{money(ceiling)}</DealFact>
              <DealFact k="Window">{txWindow.open ? `closes ${g.dateLabelForDay(txWindow.untilDay)}` : `opens ${g.dateLabelForDay(joinDay)}`}</DealFact>
            </DealCard>
            {boardBox}
            {rivalsCard}
            <DealAdvice>
              {yourClause?.mandatory === true
                ? `An obligation to buy at his value can pry loose even a first-choice player: you take him now and pay ${money(yourClause.fee)} when the loan ends.`
                : yourClause !== undefined && yourClause.fee < store.value[player]
                  ? 'An option below his value puts them off: they could lose him cheaply.'
                  : `Clubs lend players to see them play. Promise games and keep the promise, or ${sellingClub.shortName} will complain, then recall him.`}
            </DealAdvice>
          </>
        )}
        actions={dealActions('Request loan', () => g.submitLoanRequest())}
      />
    );
  }

  if (t.stage === 'fee' && sellingClub !== null) {
    const bid = pending?.offer.fee ?? n.feeOffer;
    const value = store.value[player];
    const pct = value > 0 ? Math.round(((bid - value) / value) * 100) : 0;
    return (
      <DealSheet
        kicker="Transfer bid"
        playerIdx={player}
        fromClubId={sellingClub.id}
        toClubId={club.id}
        status={chip}
        tone={tone}
        onClose={() => g.cancelNegotiation()}
        main={(
          <>
            {stepper}
            <DealSection title="Transfer fee" icon="coin">
              <DealTable columns={[`${sellingClub.shortName} valuation`, pending !== null ? 'Your bid (sent)' : 'Your bid']}>
                <DealRow label="Fee" hint="paid up front"
                  theirs={t.valuation !== null
                    ? <><b className="gold-text">{money(t.valuation)}</b><small>their price</small></>
                    : <><span className="faint">Unknown</span><small>bid to find out</small></>}
                  yours={pending === null
                    ? <><MoneyInput value={n.feeOffer} onChange={(v) => g.setFeeOffer(v)} /><small className={pct >= 0 ? 'good' : 'bad'}>{pct >= 0 ? '+' : ''}{pct}% vs value</small></>
                    : <b>{money(bid)}</b>} />
                <DealRow label="Market value" theirs={money(value)} yours={money(value)} />
                {t.rivalBid !== undefined && (
                  <DealRow label="Rival bid" hint={<>beat it by {g.dateLabelForDay(t.rivalBid.until)}</>}
                    theirs={<><b className="warn-text">{money(t.rivalBid.fee)}</b><small><ClubLink id={t.rivalBid.clubId} short /></small></>}
                    yours={<small className={bid > t.rivalBid.fee ? 'good' : 'bad'}>{bid > t.rivalBid.fee ? 'Beats it' : 'Below it'}</small>} />
                )}
              </DealTable>
            </DealSection>
            {clause !== null && (
              <DealSection title="Clauses" icon="offer" action={pending === null && (
                <button className="sm" disabled={clause > ceiling}
                  title={clause > ceiling ? 'More than your transfer budget' : 'Bid the clause: his club cannot refuse it'}
                  onClick={() => g.payReleaseClause()}>
                  Pay the clause
                </button>
              )}>
                <DealTable columns={['His contract', '']}>
                  <DealRow label="Release clause" hint="they can't refuse it" theirs={<b className="gold-text">{money(clause)}</b>} yours={null} />
                </DealTable>
              </DealSection>
            )}
            {pending !== null && (
              <DealNote icon="clock" tone="info">
                {sellingClub.name} are considering your bid. Keep playing, the answer will come to your inbox.
              </DealNote>
            )}
            {pending === null && n.message !== null && <DealNote tone="warn">{n.message}</DealNote>}
            {pending === null && n.message === null && t.reply === 'feeRejected' && (
              <DealNote tone="bad">
                They turned down {money(t.lastOffer.fee)}{t.valuation !== null && <>, they value him at around <b>{money(t.valuation)}</b></>}.
              </DealNote>
            )}
          </>
        )}
        side={(
          <>
            {playerCard}
            <DealCard title="Your club" icon="finances">
              <DealFact k="Transfer budget" tone={bid > ceiling ? 'bad' : undefined}>{money(ceiling)}</DealFact>
              <DealFact k="Window">{txWindow.open ? `closes ${g.dateLabelForDay(txWindow.untilDay)}` : `he joins ${g.dateLabelForDay(joinDay)}`}</DealFact>
            </DealCard>
            {boardBox}
            {rivalsCard}
            <DealAdvice>
              {t.valuation !== null
                ? `${sellingClub.shortName} want around ${money(t.valuation)}. Bid that, and the next step is his personal terms.`
                : `He is valued at ${money(value)}. A first bid under it lets you see where they stand.`}
            </DealAdvice>
          </>
        )}
        actions={dealActions('Make bid', () => g.submitFeeOffer())}
      />
    );
  }

  // Terms. A renewal has to run past the current deal.
  const minOption = renewal ? yearsLeft(world, player) + 1 : 1;
  const yearOptions: number[] = [];
  for (let y = minOption; y <= Math.max(minOption, MAX_CONTRACT_YEARS); y++) yearOptions.push(y);
  const d = t.demands;
  const demandYears = d.minYears === d.maxYears ? `${d.minYears}` : `${d.minYears}–${d.maxYears}`;
  const demandDates = d.minYears === d.maxYears
    ? endsLabel(startSeason + d.minYears - 1)
    : `${endsLabel(startSeason + d.minYears - 1)} – ${endsLabel(startSeason + d.maxYears - 1)}`;
  // A renewal's new wage replaces what he earns now.
  // A pre-contract signing is paid from next season, when those leaving have gone.
  const wageRoom = pre ? g.nextSeasonWageRoom() : renewal ? g.renewalRoom(player) : g.wageRoom();

  const sent = pending?.offer ?? null;
  const offerWage = sent?.wage ?? n.termsWage;
  const offerRole = sent?.role ?? n.termsRole;
  const offerYears = sent?.years ?? n.termsYears;
  const offerClause = sent !== null ? sent.releaseClause ?? 0 : n.termsClause;
  const offerAgentFee = sent !== null ? sent.agentFee ?? 0 : n.termsAgentFee;
  const offerApp = sent !== null ? sent.appearanceBonus ?? 0 : n.termsAppearance;
  const offerTitle = sent !== null ? sent.titleBonus ?? 0 : n.termsTitleBonus;
  const offerOption = sent !== null ? sent.option === true : n.termsOption;
  const yearsOk = offerYears >= d.minYears && offerYears <= d.maxYears;
  const clauseOk = d.clauseMax === undefined || d.clauseMax === null || (offerClause > 0 && offerClause <= d.clauseMax);
  const yoursCol = pending !== null ? 'Your offer (sent)' : 'Your offer';
  const termsChip = pending !== null ? <>Awaiting reply · {g.dateLabelForDay(pending.resolvesOn)}</>
    : t.reply === 'close' ? 'Close' : t.reply === 'far' ? 'Far apart' : 'Your move';
  const termsTone = pending !== null ? 'waiting' as const : t.reply === 'far' ? 'off' as const : t.reply === 'close' ? 'agreed' as const : 'open' as const;
  const patienceMax = Math.max(t.patience, renewal || t.kind === 'transfer' ? agentPatience(agent.style) : TALKS_PATIENCE);
  const yearCount = (y: number): string => `${y} season${y === 1 ? '' : 's'}`;

  return (
    <DealSheet
      kicker={renewal ? 'Contract renewal' : pre ? 'Pre-contract' : 'Personal terms'}
      playerIdx={player}
      fromClubId={sellingClub?.id ?? -1}
      route={!renewal}
      toClubId={club.id}
      status={termsChip}
      tone={termsTone}
      onClose={() => g.cancelNegotiation()}
      main={(
        <>
          {stepper}
          <DealSection title="Contract" icon="contract" action={pending === null && (
            <button className="sm" onClick={() => g.matchDemands()}><Icon name="check" size={13} /> Match his demands</button>
          )}>
            <DealTable columns={['His demands', yoursCol]}>
              <DealRow label="Annual wage" changed={offerWage < d.wage}
                hint={renewal ? <>now {money(store.wage[player])}</> : undefined}
                theirs={<b>{money(d.wage)}</b>}
                yours={pending === null
                  ? <><MoneyInput value={n.termsWage} onChange={(v) => g.setTermsWage(v)} /><small className={offerWage >= d.wage ? 'good' : 'bad'}>{offerWage >= d.wage ? 'meets it' : `${money(d.wage - offerWage)} short`}</small></>
                  : <b>{money(offerWage)}</b>} />
              <DealRow label="Squad role" changed={offerRole < d.role}
                theirs={SQUAD_ROLE_NAMES[d.role]}
                yours={pending === null
                  ? <Dropdown value={n.termsRole} onChange={(v) => g.setTermsRole(v)}
                      options={ROLE_OPTIONS.map((r) => ({ value: r, label: SQUAD_ROLE_NAMES[r] }))} />
                  : <b>{SQUAD_ROLE_NAMES[offerRole]}</b>} />
              <DealRow label="Contract until" changed={!yearsOk}
                hint={joinsLater ? <>joins {g.dateLabelForDay(joinDay)}</> : undefined}
                theirs={<>{demandYears} season{d.maxYears === 1 ? '' : 's'}<small>{demandDates}</small></>}
                yours={pending === null
                  ? <Dropdown value={n.termsYears} onChange={(v) => g.setTermsYears(v)}
                      options={yearOptions.map((y) => ({ value: y, label: endsLabel(startSeason + y - 1), hint: yearCount(y) }))} />
                  : <><b>{endsLabel(startSeason + offerYears - 1)}</b><small>{yearCount(offerYears)}</small></>} />
              <DealRow label="Agent's fee" hint="paid on signing" changed={offerAgentFee < (d.agentFee ?? 0)}
                theirs={money(d.agentFee ?? 0)}
                yours={pending === null
                  ? <MoneyInput value={n.termsAgentFee} onChange={(v) => g.setSmallPrint({ termsAgentFee: v })} />
                  : <b>{money(offerAgentFee)}</b>} />
            </DealTable>
          </DealSection>
          <DealSection title="Clauses and bonuses" icon="offer">
            <DealTable columns={['His demands', yoursCol]}>
              <DealRow label="Release clause" changed={!clauseOk}
                hint={offerClause > 0 ? `${(offerClause / Math.max(1, store.value[player])).toFixed(1)}× his value` : 'none'}
                theirs={d.clauseMax !== undefined && d.clauseMax !== null ? <>At most {money(d.clauseMax)}</> : <span className="faint">Not asked for</span>}
                yours={pending === null
                  ? <MoneyInput value={n.termsClause} onChange={(v) => g.setSmallPrint({ termsClause: v })} />
                  : offerClause > 0 ? <b>{money(offerClause)}</b> : <span className="faint">None</span>} />
            </DealTable>
            <div className="deal-bonus-grid">
              <label className="deal-bonus">
                <span>Appearance bonus</span>
                {pending === null ? <MoneyInput value={n.termsAppearance} onChange={(v) => g.setSmallPrint({ termsAppearance: v })} /> : <b>{money(offerApp)}</b>}
                <small>a match · ~{EXPECTED_APPS[offerRole]} a season</small>
              </label>
              <label className="deal-bonus">
                <span>Title bonus</span>
                {pending === null ? <MoneyInput value={n.termsTitleBonus} onChange={(v) => g.setSmallPrint({ termsTitleBonus: v })} /> : <b>{money(offerTitle)}</b>}
                <small>for each trophy won</small>
              </label>
              <div className="deal-bonus">
                <span>One-year option</span>
                {pending === null
                  ? (
                    <label className={`contract-option${n.termsYears >= MAX_CONTRACT_YEARS ? ' disabled' : ''}`}
                      title={n.termsYears >= MAX_CONTRACT_YEARS ? 'Not on a five-season deal' : 'Yours to take up by 1 May of the last season'}>
                      <input type="checkbox" checked={n.termsOption} disabled={n.termsYears >= MAX_CONTRACT_YEARS}
                        onChange={(e) => g.setSmallPrint({ termsOption: e.target.checked })} />
                      +1 season
                    </label>
                  )
                  : <b>{offerOption ? 'Yes' : 'No'}</b>}
                <small>the club may add a season</small>
              </div>
            </div>
          </DealSection>
          {pending !== null && (
            <DealNote icon="clock" tone="info">
              {renewal ? 'He is' : 'He and his agent are'} considering it. Keep playing, the answer will come to your inbox.
            </DealNote>
          )}
          {pending === null && n.message !== null && <DealNote tone="warn">{n.message}</DealNote>}
          {pending === null && n.message === null && t.reply === 'close' && <DealNote tone="info" icon="check">Close: he would sign for this.</DealNote>}
          {pending === null && n.message === null && t.reply === 'far' && <DealNote tone="bad">Nowhere near: what you see is what he wants.</DealNote>}
        </>
      )}
      side={(
        <>
          <DealCard title={renewal ? 'Current contract' : 'The player'} icon="user">
            <DealFact k="Wage">{money(store.wage[player])}</DealFact>
            {(renewal || store.clubId[player] >= 0) && <DealFact k="Contract">{endsLabel(contractEndSeason(store.contractUntil[player]))}</DealFact>}
            {pre ? <DealFact k="Fee" tone="good">None, free</DealFact>
              : sellingClub !== null ? <DealFact k="Agreed fee" tone="good">{money(t.agreedFee)}</DealFact>
                : <DealFact k="Market value">{money(store.value[player])}</DealFact>}
          </DealCard>
          <DealCard title="His agent" icon="press">
            <DealFact k="Agent">{agent.name}</DealFact>
            <DealFact k="Style" tone={agent.style === 'hardball' ? 'warn' : undefined}>{AGENT_STYLE_NAMES[agent.style]}</DealFact>
            <div className="deal-fact" title="Rejected offers he will still sit through before walking out">
              <span>Patience</span>
              <span className="patience-dots">
                {Array.from({ length: patienceMax }, (_, i) => (
                  <span key={i} className={`patience-dot${i < t.patience ? ' on' : ''}${t.patience <= 1 ? ' low' : ''}`} />
                ))}
              </span>
            </div>
          </DealCard>
          <DealCard title="Your club" icon="finances">
            <DealFact k={pre ? 'Wage room next season' : 'Wage room'} tone={wageRoom < offerWage ? 'bad' : undefined}>{money(wageRoom)}</DealFact>
            {!renewal && <DealFact k="Joins">{pre || joinsLater ? g.dateLabelForDay(joinDay) : 'Now'}</DealFact>}
          </DealCard>
          {boardBox}
          {rivalsCard}
          {boardBox === null && <DealAdvice>
            {wageRoom < offerWage && t.boardBacked !== true
              ? 'That wage is more than the room in the budget. Bring it down, or talk to the board.'
              : offerWage < d.wage
                ? `Short of what he asks. ${agent.style === 'hardball' ? 'His agent is hard to move: ' : ''}a better role or the bonuses may make up the rest.`
                : !yearsOk ? `He wants ${demandYears} season${d.maxYears === 1 ? '' : 's'}; the length is where he will push back.`
                  : 'This meets his demands. Offer it and he should sign.'}
          </DealAdvice>}
        </>
      )}
      actions={(
        <>
          <button className="danger" onClick={() => g.withdrawTalks()}>{renewal ? 'End talks' : 'Withdraw'}</button>
          <span className="flex-spacer" />
          <button onClick={() => g.cancelNegotiation()}>Close</button>
          {pending === null && <button className="primary" onClick={() => g.submitTermsOffer()}>Offer contract</button>}
        </>
      )}
    />
  );
}
