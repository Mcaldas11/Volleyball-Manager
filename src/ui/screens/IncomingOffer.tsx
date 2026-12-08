import type { JSX } from 'react';
import {
  LOAN_PLAYING_TIMES, LOAN_WAGE_SHARES, PLAYING_TIME_NAMES, PLAYING_TIME_SHARE,
} from '../../engine/world/loans.ts';
import { ClubLink, ContractPaper, ContractRow, money, MoneyInput } from '../components.tsx';
import { Icon } from '../icons.tsx';
import { useGame } from '../state.ts';
import { STANCE_NAMES, stanceOf } from '../../engine/world/offerStance.ts';
import { Dropdown } from '../dropdown.tsx';

/**
 * The reverse of NegotiationScreen: another club wants one of ours, presented
 * as the bid sheet it is. Nothing is settled here on the spot — an asking
 * price goes off to their board, and an accepted bid leaves the player a few
 * days to decide — so the sheet also shows where a deal in motion stands.
 */
export function IncomingOfferScreen(): JSX.Element | null {
  const g = useGame();
  const world = g.world!;
  const n = g.incomingOffer;
  if (n === null) return null;

  const store = world.players;
  const buyingClub = world.clubs[n.buyingClubId];
  const offer = world.incomingOffers.find((o) => o.id === n.offerId);
  if (buyingClub === undefined) return null;
  const fee = offer?.fee ?? n.fee;
  const status = offer?.status ?? 'open';
  const value = store.value[n.playerIdx];
  const vsValue = value > 0 ? Math.round(((fee - value) / value) * 100) : 0;
  const rivals = world.incomingOffers.filter((o) => o.playerIdx === n.playerIdx && o.id !== n.offerId);
  // How he takes it: keen to go, happy to stay, or either way.
  const stance = offer !== undefined ? stanceOf(world, offer) : 'open';
  // Offers can be taken any day; with the window shut he only goes once it opens.
  const joinDay = g.joinDay(n.playerIdx);
  const shutNote = joinDay > world.day && (
    <p className="contract-hint">
      The transfer window is shut: if this goes through he stays with you until {g.dateLabelForDay(joinDay)}, and goes then.
    </p>
  );

  if (offer?.loan !== undefined) {
    const wage = store.wage[n.playerIdx];
    const share = offer.loan.wageShare;
    const minutes = offer.loan.playingTime;
    const asked = offer.counterLoan;
    return (
      <ContractPaper
        kicker="Loan offer"
        title={store.fullName(n.playerIdx)}
        subtitle={`${buyingClub.name} want to borrow him`}
        playerId={store.id[n.playerIdx]}
        onClose={() => g.closeOfferView()}
      >
        <ContractRow label="From"><ClubLink id={buyingClub.id} /></ContractRow>
        <ContractRow label="Loan until">30 Jun {world.startYear + world.season + 1} <span className="faint">· the end of the season</span></ContractRow>
        <ContractRow label="Playing time">
          {minutes !== undefined
            ? <><span className="gold-text">{PLAYING_TIME_NAMES[minutes]}</span> <span className="faint">· about {Math.round(PLAYING_TIME_SHARE[minutes] * 100)}% of their play</span></>
            : <span className="faint">Not agreed</span>}
        </ContractRow>
        <ContractRow label="They pay">
          <span className="gold-text">{Math.round(share * 100)}% of his wage</span> <span className="faint">· {money(Math.round(wage * share))}</span>
        </ContractRow>
        <ContractRow label="You pay">{money(Math.round(wage * (1 - share)))} <span className="faint">of his {money(wage)}</span></ContractRow>
        <ContractRow label="Buy clause">
          {offer.loan.buyClause === undefined
            ? <span className="faint">None</span>
            : <><span className="gold-text">{offer.loan.buyClause.mandatory ? 'Obligation to buy' : 'Option to buy'} · {money(offer.loan.buyClause.fee)}</span>
              {' '}<span className="faint">· {offer.loan.buyClause.mandatory ? 'paid on 30 June, he leaves for good' : 'they can pay it any time during the loan'}</span></>}
        </ContractRow>
        {status === 'open' && <ContractRow label="Expires">{g.dateLabelForDay(n.expiresOnDay)}</ContractRow>}
        <p className="contract-hint">
          He stays your player: he comes back on 30 June, and still counts towards your 16. A loan is for games,
          the more he plays, the more he develops. You can compile his matches there at any time.
        </p>
        {shutNote}

        {status === 'countered' && asked !== undefined && (
          <div className="contract-awaiting">
            <Icon name="clock" size={18} />
            <span>
              <b>Awaiting their answer</b>, due {g.dateLabelForDay(offer.resolvesOn ?? world.day)}. You asked for playing time
              as a {PLAYING_TIME_NAMES[asked.playingTime].toLowerCase()} and {Math.round(asked.wageShare * 100)}% of his wage
              {asked.buyClause !== undefined
                ? `, with ${asked.buyClause.mandatory ? 'an obligation' : 'an option'} to buy him for ${money(asked.buyClause.fee)}.`
                : ', with no buy clause.'}
            </span>
          </div>
        )}
        {status === 'accepted' && (
          <div className="contract-awaiting">
            <Icon name="clock" size={18} />
            <span>
              <b>Loan agreed</b>, {store.fullName(n.playerIdx)} will decide by {g.dateLabelForDay(offer.resolvesOn ?? world.day)}
              {' '}whether to go.
            </span>
          </div>
        )}

        {status === 'open' && (
          <>
            <div className="contract-offer">
              <ContractRow label="Ask for playing time">
                <Dropdown
                  value={n.counterPlayingTime}
                  onChange={(v) => g.setCounterPlayingTime(v)}
                  options={LOAN_PLAYING_TIMES.map((t) => ({ value: t, label: PLAYING_TIME_NAMES[t] }))}
                />
              </ContractRow>
              <ContractRow label="Ask them to pay">
                <Dropdown
                  value={n.counterShare}
                  onChange={(v) => g.setCounterShare(v)}
                  options={LOAN_WAGE_SHARES.map((s) => ({
                    value: s, label: `${Math.round(s * 100)}% of his wage`, hint: money(Math.round(wage * s)),
                  }))}
                />
              </ContractRow>
              <ContractRow label="Buy clause">
                <Dropdown
                  value={n.counterClause}
                  onChange={(v) => g.setCounterClause({ kind: v })}
                  options={[
                  { value: 'none' as const, label: 'No buy clause' },
                  { value: 'option' as const, label: 'Option to buy', hint: 'pay it any time during the loan, or never' },
                  { value: 'obligation' as const, label: 'Obligation to buy', hint: 'paid when the loan ends, he signs for good' },
                ]}
                />
              </ContractRow>
              {n.counterClause !== 'none' && (
                <ContractRow label="Clause fee">
                  <MoneyInput value={n.counterClauseFee} onChange={(v) => g.setCounterClause({ fee: v })} />
                  <span className="faint"> · valued at {money(store.value[n.playerIdx])}</span>
                </ContractRow>
              )}
              <div className="contract-footer">
                <button className="accent" onClick={() => g.counterLoanOffer()}>
                  <Icon name="transfers" size={14} /> Propose terms
                </button>
              </div>
            </div>
            {n.message !== null && <p className="contract-note"><Icon name="alert" size={15} /> {n.message}</p>}
          </>
        )}

        <div className="contract-actions">
          {status === 'open'
            ? (
              <>
                <button className="danger" onClick={() => g.declineOffer()}>Reject</button>
                <button className="primary" onClick={() => g.acceptOffer()}>Accept loan</button>
              </>
            )
            : <button onClick={() => g.closeOfferView()}>Close</button>}
        </div>
      </ContractPaper>
    );
  }

  return (
    <ContractPaper
      kicker="Transfer offer"
      title={store.fullName(n.playerIdx)}
      subtitle={`Bid received from ${buyingClub.name}`}
      playerId={store.id[n.playerIdx]}
      onClose={() => g.closeOfferView()}
    >
      <ContractRow label="From"><ClubLink id={buyingClub.id} /></ContractRow>
      <ContractRow label={offer?.clause === true ? 'Release clause paid' : 'Offer'}>
        <span className="gold-text">{money(fee)}</span>
        <span className={`contract-delta ${vsValue >= 0 ? 'good' : 'bad'}`}>
          {vsValue >= 0 ? '+' : ''}{vsValue}% vs value
        </span>
      </ContractRow>
      <ContractRow label="Market value">{money(value)}</ContractRow>
      <ContractRow label="The player">
        <span className={stance === 'keen' ? 'warn' : stance === 'staying' ? 'good' : 'faint'}>{STANCE_NAMES[stance]}</span>
        <span className="faint">
          {stance === 'keen' ? ' · turn it down and he may ask to leave' : stance === 'staying' ? ' · he may refuse to go' : ''}
        </span>
      </ContractRow>
      {status === 'open' && shutNote}
      {status === 'open' && <ContractRow label="Expires">{g.dateLabelForDay(n.expiresOnDay)}</ContractRow>}
      {rivals.length > 0 && (
        <p className="contract-rivals">
          <Icon name="offer" size={14} /> Other bids:
          {rivals.map((o) => (
            <span key={o.id} className="contract-rival-bid">
              <ClubLink id={o.buyingClubId} short /> {money(o.fee)}
            </span>
          ))}
        </p>
      )}

      {offer === undefined && <p className="contract-note"><Icon name="alert" size={15} /> This offer is no longer on the table.</p>}
      {status === 'countered' && offer !== undefined && (
        <div className="contract-awaiting">
          <Icon name="clock" size={18} />
          <span>
            <b>Awaiting their answer</b>, due {g.dateLabelForDay(offer.resolvesOn ?? world.day)}. You asked
            {' '}{buyingClub.name} for {money(offer.counterFee ?? fee)}.
          </span>
        </div>
      )}
      {status === 'accepted' && offer !== undefined && (
        <div className="contract-awaiting">
          <Icon name="clock" size={18} />
          <span>
            <b>{offer.clause === true ? 'Release clause met' : 'Fee agreed'}</b>,{' '}
            {offer.clause === true && <>the club can't refuse it. </>}
            {store.fullName(n.playerIdx)} is talking terms with {buyingClub.name} and will decide
            by {g.dateLabelForDay(offer.resolvesOn ?? world.day)}.
          </span>
        </div>
      )}

      {status === 'open' && offer !== undefined && (
        <>
          <div className="contract-offer">
            <ContractRow label="Your asking price">
              <MoneyInput value={n.counterFee} onChange={(v) => g.setCounterFee(v)} />
            </ContractRow>
            <div className="contract-footer">
              <button className="accent" onClick={() => g.counterOffer()}>
                <Icon name="transfers" size={14} /> Send counter-offer
              </button>
            </div>
          </div>
          {n.message !== null && <p className="contract-note"><Icon name="alert" size={15} /> {n.message}</p>}
        </>
      )}

      <div className="contract-actions">
        {status === 'open' && offer !== undefined
          ? (
            <>
              <button className="danger" onClick={() => g.declineOffer()}>Reject</button>
              <button className="primary" onClick={() => g.acceptOffer()}>Accept offer</button>
            </>
          )
          : <button onClick={() => g.closeOfferView()}>Close</button>}
      </div>
    </ContractPaper>
  );
}
