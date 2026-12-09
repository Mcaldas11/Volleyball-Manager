import type { JSX } from 'react';
import {
  LOAN_PLAYING_TIMES, LOAN_WAGE_SHARES, PLAYING_TIME_NAMES, PLAYING_TIME_SHARE, type LoanBuyClause,
} from '../../engine/world/loans.ts';
import { contractEndSeason } from '../../engine/world/world.ts';
import { ClubLink, money, moraleLabel, MoneyInput } from '../components.tsx';
import { Icon } from '../icons.tsx';
import { useGame } from '../state.ts';
import { STANCE_NAMES, stanceOf } from '../../engine/world/offerStance.ts';
import { Dropdown } from '../dropdown.tsx';
import {
  BuyClausePicker, clauseLabel, DealAdvice, DealCard, DealFact, DealNote, DealRow, DealSection, DealSheet, DealTable,
} from '../dealSheet.tsx';

/**
 * The reverse of NegotiationScreen: another club wants one of ours. Their
 * terms sit beside yours, as on any deal screen: answer them as they stand,
 * or change what you would take and send it back. Nothing is settled on the
 * spot — an asking price goes off to their board, and an accepted bid leaves
 * the player a few days to decide — so the screen also shows where a deal in
 * motion stands.
 */
export function IncomingOfferScreen(): JSX.Element | null {
  const g = useGame();
  const world = g.world!;
  const n = g.incomingOffer;
  if (n === null) return null;

  const store = world.players;
  const p = n.playerIdx;
  const buyingClub = world.clubs[n.buyingClubId];
  const offer = world.incomingOffers.find((o) => o.id === n.offerId);
  if (buyingClub === undefined) return null;
  const fee = offer?.fee ?? n.fee;
  const status = offer === undefined ? 'gone' : offer.status ?? 'open';
  const value = store.value[p];
  const wage = store.wage[p];
  const rivals = world.incomingOffers.filter((o) => o.playerIdx === p && o.id !== n.offerId);
  // How he takes it: keen to go, happy to stay, or either way.
  const stance = offer !== undefined ? stanceOf(world, offer) : 'open';
  // Offers can be taken any day; with the window shut he only goes once it opens.
  const joinDay = g.joinDay(p);
  const shut = joinDay > world.day;
  const until = `30 Jun ${world.startYear + contractEndSeason(store.contractUntil[p]) + 1}`;
  const loanEnds = `30 Jun ${world.startYear + world.season + 1}`;
  const morale = moraleLabel(store.morale[p]);
  const open = status === 'open';

  const chip = status === 'gone' ? 'Withdrawn'
    : status === 'countered' ? <>Awaiting reply · {g.dateLabelForDay(offer?.resolvesOn ?? world.day)}</>
      : status === 'accepted' ? <>Agreed · he decides by {g.dateLabelForDay(offer?.resolvesOn ?? world.day)}</>
        : <>Expires {g.dateLabelForDay(n.expiresOnDay)}</>;
  const tone = status === 'gone' ? 'off' : status === 'countered' ? 'waiting' : status === 'accepted' ? 'agreed' : 'open';

  const playerCard = (
    <DealCard title="The player" icon="user">
      <DealFact k="Market value">{money(value)}</DealFact>
      <DealFact k="Wage">{money(wage)}</DealFact>
      <DealFact k="Contract">{until}</DealFact>
      <DealFact k="Morale" tone={morale.cls === 'good' ? 'good' : morale.cls === 'bad' ? 'bad' : undefined}>{morale.label}</DealFact>
      <DealFact k="His view" tone={stance === 'keen' ? 'warn' : stance === 'staying' ? 'good' : undefined}>{STANCE_NAMES[stance]}</DealFact>
    </DealCard>
  );

  const pendingNotes = (
    <>
      {status === 'gone' && <DealNote tone="bad">This offer is no longer on the table.</DealNote>}
      {shut && open && (
        <DealNote icon="calendar" tone="info">
          The transfer window is shut: if this goes through he stays with you until {g.dateLabelForDay(joinDay)}, and goes then.
        </DealNote>
      )}
      {n.message !== null && <DealNote tone="warn">{n.message}</DealNote>}
    </>
  );

  if (offer?.loan !== undefined) {
    const loan = offer.loan;
    const asked = offer.counterLoan;
    const theirClause = loan.buyClause;
    const yourShare = open ? n.counterShare : asked?.wageShare ?? loan.wageShare;
    const yourMinutes = open ? n.counterPlayingTime : asked?.playingTime ?? loan.playingTime ?? 'rotation';
    const yourClause: LoanBuyClause | undefined = open
      ? n.counterClause === 'none' ? undefined : { fee: n.counterClauseFee, mandatory: n.counterClause === 'obligation' }
      : asked !== undefined ? asked.buyClause : theirClause;
    const changed = open && (
      n.counterShare !== loan.wageShare || n.counterPlayingTime !== (loan.playingTime ?? 'rotation') ||
      yourClause?.fee !== theirClause?.fee || yourClause?.mandatory !== theirClause?.mandatory);

    return (
      <DealSheet
        kicker="Loan offer"
        playerIdx={p}
        fromClubId={world.userClubId}
        toClubId={buyingClub.id}
        status={chip}
        tone={tone}
        onClose={() => g.closeOfferView()}
        main={(
          <>
            <DealSection title="Loan terms" icon="contract">
              <DealTable columns={[`${buyingClub.shortName} offer`, open ? 'Your request' : 'Your terms']}>
                <DealRow label="Duration" theirs={<>To {loanEnds}</>} yours={<>To {loanEnds}</>} />
                <DealRow
                  label="Playing time"
                  hint="what they promise him"
                  changed={yourMinutes !== (loan.playingTime ?? 'rotation')}
                  theirs={loan.playingTime !== undefined
                    ? <><b className="gold-text">{PLAYING_TIME_NAMES[loan.playingTime]}</b><small>about {Math.round(PLAYING_TIME_SHARE[loan.playingTime] * 100)}% of their play</small></>
                    : <span className="faint">Not agreed</span>}
                  yours={open
                    ? <Dropdown value={n.counterPlayingTime} onChange={(v) => g.setCounterPlayingTime(v)}
                        options={LOAN_PLAYING_TIMES.map((t) => ({ value: t, label: PLAYING_TIME_NAMES[t], hint: `about ${Math.round(PLAYING_TIME_SHARE[t] * 100)}%` }))} />
                    : <b>{PLAYING_TIME_NAMES[yourMinutes]}</b>}
                />
                <DealRow
                  label="Wage they pay"
                  changed={yourShare !== loan.wageShare}
                  theirs={<><b className="gold-text">{Math.round(loan.wageShare * 100)}%</b><small>{money(Math.round(wage * loan.wageShare))}</small></>}
                  yours={open
                    ? <Dropdown value={n.counterShare} onChange={(v) => g.setCounterShare(v)}
                        options={LOAN_WAGE_SHARES.map((s) => ({ value: s, label: `${Math.round(s * 100)}% of his wage`, hint: money(Math.round(wage * s)) }))} />
                    : <b>{Math.round(yourShare * 100)}%</b>}
                />
                <DealRow
                  label="You still pay"
                  theirs={money(Math.round(wage * (1 - loan.wageShare)))}
                  yours={money(Math.round(wage * (1 - yourShare)))}
                />
              </DealTable>
            </DealSection>

            <DealSection title="Clauses" icon="offer">
              <DealTable columns={[`${buyingClub.shortName} offer`, open ? 'Your request' : 'Your terms']}>
                <DealRow
                  label="Buy clause"
                  hint={yourClause?.mandatory === true ? 'paid on 30 June, he leaves for good' : yourClause !== undefined ? 'theirs to use at any time, or never' : 'none'}
                  changed={yourClause?.fee !== theirClause?.fee || yourClause?.mandatory !== theirClause?.mandatory}
                  theirs={theirClause !== undefined
                    ? <><b className="gold-text">{clauseLabel(theirClause)}</b><small>{money(theirClause.fee)}</small></>
                    : <span className="faint">None</span>}
                  yours={open
                    ? <BuyClausePicker kind={n.counterClause} fee={n.counterClauseFee} worth={value}
                        onChange={(c) => g.setCounterClause(c)} />
                    : yourClause !== undefined ? <><b>{clauseLabel(yourClause)}</b><small>{money(yourClause.fee)}</small></> : <span className="faint">None</span>}
                />
              </DealTable>
            </DealSection>
            {pendingNotes}
          </>
        )}
        side={(
          <>
            {playerCard}
            <DealCard title="The money" icon="finances">
              <DealFact k="His wage">{money(wage)}</DealFact>
              <DealFact k="You save" tone="good">{money(Math.round(wage * yourShare))}</DealFact>
              {yourClause !== undefined && <DealFact k={yourClause.mandatory ? 'Fee due 30 June' : 'If they buy him'}>{money(yourClause.fee)}</DealFact>}
            </DealCard>
            <DealAdvice>
              {yourClause?.mandatory === true
                ? `An obligation to buy is a sale with the money later: ${buyingClub.shortName} pay ${money(yourClause.fee)} when the loan ends and he is theirs.`
                : yourClause !== undefined
                  ? `With an option they can sign him for ${money(yourClause.fee)} whenever he is doing well. Set it high if you want him back.`
                  : 'He stays your player: he comes back on 30 June and still counts towards your 16. A loan is for games, the more he plays, the more he develops.'}
            </DealAdvice>
          </>
        )}
        actions={open
          ? (
            <>
              <button className="danger" onClick={() => g.declineOffer()}>Reject</button>
              <span className="flex-spacer" />
              <button onClick={() => g.closeOfferView()}>Close</button>
              <button className="accent" disabled={!changed} title={changed ? 'Send your terms back to them' : 'Change a term to propose your own'}
                onClick={() => g.counterLoanOffer()}>
                <Icon name="transfers" size={14} /> Propose terms
              </button>
              <button className="primary" onClick={() => g.acceptOffer()}>Accept loan</button>
            </>
          )
          : <><span className="flex-spacer" /><button onClick={() => g.closeOfferView()}>Close</button></>}
      />
    );
  }

  const asking = open ? n.counterFee : offer?.counterFee ?? fee;
  const vs = (x: number): JSX.Element => {
    const pct = value > 0 ? Math.round(((x - value) / value) * 100) : 0;
    return <small className={pct >= 0 ? 'good' : 'bad'}>{pct >= 0 ? '+' : ''}{pct}% vs value</small>;
  };

  return (
    <DealSheet
      kicker={offer?.clause === true ? 'Release clause paid' : 'Transfer offer'}
      playerIdx={p}
      fromClubId={world.userClubId}
      toClubId={buyingClub.id}
      status={chip}
      tone={tone}
      onClose={() => g.closeOfferView()}
      main={(
        <>
          <DealSection title="Transfer fee" icon="coin">
            <DealTable columns={[`${buyingClub.shortName} offer`, offer?.clause === true ? 'Release clause' : open ? 'Your asking price' : 'You asked']}>
              <DealRow
                label="Fee"
                hint="paid up front"
                changed={asking !== fee}
                theirs={<><b className="gold-text">{money(fee)}</b>{vs(fee)}</>}
                yours={open && offer?.clause !== true
                  ? <><MoneyInput value={n.counterFee} onChange={(v) => g.setCounterFee(v)} />{vs(n.counterFee)}</>
                  : <><b>{money(asking)}</b>{vs(asking)}</>}
              />
              <DealRow label="Market value" theirs={money(value)} yours={money(value)} />
            </DealTable>
          </DealSection>

          {rivals.length > 0 && (
            <DealSection title="Other bids" icon="offer">
              <div className="deal-bids">
                {rivals.map((o) => (
                  <span key={o.id} className="deal-bid">
                    <ClubLink id={o.buyingClubId} short />
                    <b>{o.loan !== undefined ? 'Loan' : money(o.fee)}</b>
                  </span>
                ))}
              </div>
            </DealSection>
          )}

          {status === 'accepted' && offer !== undefined && (
            <DealNote icon="clock" tone="info">
              {offer.clause === true ? 'The release clause has been met, the club can\'t refuse it. ' : 'Fee agreed. '}
              {store.fullName(p)} is talking terms with {buyingClub.name} and will decide by {g.dateLabelForDay(offer.resolvesOn ?? world.day)}.
            </DealNote>
          )}
          {status === 'countered' && offer !== undefined && (
            <DealNote icon="clock" tone="info">
              You asked {buyingClub.name} for {money(offer.counterFee ?? fee)}. Their answer comes by {g.dateLabelForDay(offer.resolvesOn ?? world.day)}.
            </DealNote>
          )}
          {pendingNotes}
        </>
      )}
      side={(
        <>
          {playerCard}
          <DealAdvice>
            {stance === 'keen'
              ? `${store.surname(p)} wants this move. Turn it down and he may ask to leave.`
              : stance === 'staying'
                ? `${store.surname(p)} is happy here: even if you accept, he may refuse to go.`
                : fee >= value * 1.2
                  ? 'This is well above his value. Few bids will beat it.'
                  : fee < value * 0.85
                    ? 'This is below what he is worth. Ask for more.'
                    : 'A fair bid for his value. There may be room to ask for a little more.'}
          </DealAdvice>
        </>
      )}
      actions={open && offer !== undefined
        ? (
          <>
            <button className="danger" onClick={() => g.declineOffer()}>Reject</button>
            <span className="flex-spacer" />
            <button onClick={() => g.closeOfferView()}>Close</button>
            {offer.clause !== true && (
              <button className="accent" disabled={n.counterFee === fee} onClick={() => g.counterOffer()}>
                <Icon name="transfers" size={14} /> Counter-offer
              </button>
            )}
            <button className="primary" onClick={() => g.acceptOffer()}>Accept offer</button>
          </>
        )
        : <><span className="flex-spacer" /><button onClick={() => g.closeOfferView()}>Close</button></>}
    />
  );
}
