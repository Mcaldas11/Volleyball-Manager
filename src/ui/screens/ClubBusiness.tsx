/**
 * The club's business: the ticket prices and the sponsor, the facilities and
 * the board's money for them, and the affiliate clubs.
 */

import { ageToday } from '../../engine/world/world.ts';
import { expansionBlock, expansionOptions, fansOf } from '../../engine/world/supporters.ts';
import { askBlock, DEMAND_TEXT, demandProgress, OWNER_KIND_NAMES, ownerMeans, ownerOf } from '../../engine/world/owners.ts';
import { meetingBlock, paperRank, PHILOSOPHY_TEXT, philosophyOf, principleProgress } from '../../engine/world/board.ts';
import type { JSX } from 'react';
import type { Position } from '../../engine/model/positions.ts';
import {
  affiliateCandidates, affiliateFee, affiliateProspects, affiliatesOf, MAX_AFFILIATES, proposalBlock,
} from '../../engine/world/affiliates.ts';
import {
  projectedGate, SPONSOR_KIND_NAMES, ticketPriceOf, TICKET_PRICES, type SponsorOffer,
} from '../../engine/world/commercial.ts';
import {
  buildDays, FACILITY_EFFECTS, FACILITY_KINDS, FACILITY_NAMES, facilityLevel, upgradeCost,
} from '../../engine/world/facilities.ts';
import { NATIONS } from '../../engine/world/nations.ts';
import { Bar, Card, ClubCrest, ClubLink, Empty, Flag, KV, money, PlayerFace, Pos, StarMeter, StatTile, Paged, formatInt } from '../components.tsx';
import { Icon } from '../icons.tsx';
import { useGame } from '../state.ts';

// ---- Tickets and sponsors ----------------------------------------------------------------

export function CommercialScreen(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const club = g.club!;
  const price = ticketPriceOf(club);
  const now = projectedGate(world, club, price);
  const homeGames = Math.max(1, (world.competitions[club.leagueId]?.participants.length ?? 12) - 1);
  const offers = world.sponsorOffers?.season === world.season && world.sponsorOffers.clubId === club.id ? world.sponsorOffers : undefined;
  const deal = club.sponsor;

  return (
    <>
      <div className="tiles">
        <StatTile label="Ticket price" value={TICKET_PRICES.find(([p]) => p === price)?.[1] ?? `${Math.round(price * 100)}%`}
          sub={`${Math.round(price * 100)}% of the normal price`} />
        <StatTile label="Crowd" value={now.crowd.toLocaleString()} sub={`of ${club.arenaCapacity.toLocaleString()} seats, on an average night`} />
        <StatTile label="Gate a match" value={money(now.gate)} sub={`about ${money(now.gate * homeGames)} a season`} />
        <StatTile label="Sponsor" value={deal !== undefined ? deal.name : '—'} sub={deal !== undefined ? `${money(deal.base)} a season` : 'no deal signed'} />
        <StatTile label="Supporters" value={fansOf(club).toLocaleString('en-GB')}
          sub={`${(fansOf(club) / Math.max(1, club.arenaCapacity)).toFixed(1)} for every seat`} />
        <StatTile label="Merchandise" value={money(club.finances.merchandiseIncome)} sub="a season, as the following stands" />
      </div>
      <div className="biz-grid">
        <Card title="Ticket prices" icon="coin" flush>
          <p className="biz-note">Cheaper tickets fill the arena; dearer ones take more from fewer people. A club that sells out can charge more.</p>
          <table className="data-table biz-prices">
            <thead><tr><th>Price</th><th className="num">Crowd</th><th className="num">Full</th><th className="num">Gate a match</th><th /></tr></thead>
            <tbody>
              {TICKET_PRICES.map(([p, label]) => {
                const at = projectedGate(world, club, p);
                return (
                  <tr key={p} className={p === price ? 'me' : ''}>
                    <td className="strong">{label} <span className="faint">{Math.round(p * 100)}%</span></td>
                    <td className="num">{formatInt(at.crowd)}</td>
                    <td className="num dim">{Math.round((at.crowd / Math.max(1, club.arenaCapacity)) * 100)}%</td>
                    <td className="num">{money(at.gate)}</td>
                    <td className="num">
                      {p === price ? <span className="faint">Now</span> : <button className="sm" onClick={() => g.setTicketPrice(p)}>Set</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        <Card title="Shirt sponsor" icon="contract">
          {deal !== undefined && (
            <div className="biz-deal">
              <b>{deal.name}</b>
              <span className="faint">{SPONSOR_KIND_NAMES[deal.kind]} · until 30 June {world.startYear + deal.untilSeason + 1}</span>
              <KV k="A season">{money(deal.base)}</KV>
              {deal.titleBonus > 0 && <KV k="Title bonus">{money(deal.titleBonus)}</KV>}
              {deal.podiumBonus > 0 && <KV k="Top-three bonus">{money(deal.podiumBonus)}</KV>}
            </div>
          )}
          {deal === undefined && offers !== undefined && offers.chosen === undefined && (
            <div className="biz-offers">
              {offers.offers.map((o, i) => <SponsorCard key={o.name} offer={o} onSign={() => g.chooseSponsor(i)} />)}
            </div>
          )}
          {deal === undefined && (offers === undefined || offers.chosen !== undefined) && (
            <Empty>The offers for the season come in shortly.</Empty>
          )}
        </Card>
      </div>
    </>
  );
}

function SponsorCard({ offer, onSign }: { offer: SponsorOffer; onSign: () => void }): JSX.Element {
  return (
    <div className="biz-offer">
      <span className="biz-offer-kind">{SPONSOR_KIND_NAMES[offer.kind]}</span>
      <b>{offer.name}</b>
      <KV k="A season">{money(offer.base)}</KV>
      {offer.titleBonus > 0 && <KV k="Title bonus">{money(offer.titleBonus)}</KV>}
      {offer.podiumBonus > 0 && <KV k="Top three">{money(offer.podiumBonus)}</KV>}
      <KV k="Length">{offer.seasons} season{offer.seasons > 1 ? 's' : ''}</KV>
      <button className="primary sm" onClick={onSign}><Icon name="contract" size={13} /> Sign</button>
    </div>
  );
}

// ---- Facilities -------------------------------------------------------------------------

function levelWord(v: number): string {
  return v >= 18 ? 'State of the art' : v >= 15 ? 'Excellent' : v >= 12 ? 'Good' : v >= 9 ? 'Adequate' : v >= 6 ? 'Basic' : 'Poor';
}

export function FacilitiesScreen(): JSX.Element {
  const g = useGame();
  const club = g.club!;
  const project = club.facilityProject;
  return (
    <>
      <div className="tiles">
        <StatTile label="Balance" value={money(club.finances.balance)} tone={club.finances.balance < 0 ? 'bad' : undefined} sub="what the board has to spend" />
        <StatTile label="Board confidence" value={`${Math.round(club.boardConfidence)}%`} tone={club.boardConfidence < 40 ? 'warn' : undefined}
          sub={club.boardConfidence < 40 ? 'too low to spend on you' : 'enough to ask'} />
        <StatTile label="Project" value={project === undefined ? 'None' : FACILITY_NAMES[project.kind]}
          sub={project === undefined ? 'one at a time' : project.stage === 'asked' ? `the board answers by ${g.dateLabelForDay(project.until)}` : `done ${g.dateLabelForDay(project.until)}`} />
      </div>
      <div className="biz-facilities">
        <ArenaCard />
        {FACILITY_KINDS.map((kind) => {
          const level = facilityLevel(club, kind);
          const block = g.upgradeBlock(kind);
          const mine = project?.kind === kind;
          return (
            <Card key={kind} title={FACILITY_NAMES[kind]} icon="club">
              <div className="biz-level">
                <b>{level}</b><span className="faint">/ 20</span>
                <span className="biz-level-word">{levelWord(level)}</span>
              </div>
              <Bar value={(level / 20) * 100} wide />
              <p className="biz-note">{FACILITY_EFFECTS[kind]}</p>
              {level < 20 && <KV k="Next level">{money(upgradeCost(club, kind))} · about {Math.round(buildDays(club, kind) / 30)} months' work</KV>}
              {mine && project !== undefined && (
                <p className="biz-status">{project.stage === 'asked' ? `With the board, answer by ${g.dateLabelForDay(project.until)}` : `Being built, done ${g.dateLabelForDay(project.until)}`}</p>
              )}
              <div className="biz-foot">
                <button className="sm" disabled={block !== null} title={block ?? 'Ask the board to pay for it'} onClick={() => g.requestUpgrade(kind)}>
                  <Icon name="board" size={13} /> Request upgrade
                </button>
                {block !== null && !mine && <span className="faint biz-why">{block}</span>}
              </div>
            </Card>
          );
        })}
      </div>
      <p className="footnote">The board says yes if the club has well over the cost in the bank and they trust you. Upkeep rises a little with each level.</p>
    </>
  );
}

/** The arena: how full the following keeps it, and a bigger one to ask for. */
function ArenaCard(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const club = g.club!;
  const project = club.arenaProject;
  const block = expansionBlock(world, club);
  const crowd = projectedGate(world, club).crowd;
  return (
    <Card title="Arena" icon="club">
      <div className="biz-level">
        <b>{club.arenaCapacity.toLocaleString('en-GB')}</b><span className="faint">seats</span>
        <span className="biz-level-word">{Math.round((crowd / Math.max(1, club.arenaCapacity)) * 100)}% full</span>
      </div>
      <Bar value={(crowd / Math.max(1, club.arenaCapacity)) * 100} wide />
      <p className="biz-note">
        {fansOf(club).toLocaleString('en-GB')} supporters. A bigger following than the arena fills it; a new stand pays only if they come.
      </p>
      {project !== undefined && (
        <p className="biz-status">{project.stage === 'asked' ? `With the board, answer by ${g.dateLabelForDay(project.until)}` : `${project.seats.toLocaleString('en-GB')} seats being built, open ${g.dateLabelForDay(project.until)}`}</p>
      )}
      <div className="biz-foot biz-arena">
        {expansionOptions(club).map((o) => (
          <button key={o.seats} className="sm" disabled={block !== null}
            title={block ?? `${money(o.cost)} · about ${Math.round(o.days / 30)} months' work`}
            onClick={() => g.requestExpansion(o.seats)}>
            <Icon name="board" size={13} /> +{o.seats.toLocaleString('en-GB')} · {money(o.cost)}
          </button>
        ))}
        {block !== null && project === undefined && <span className="faint biz-why">{block}</span>}
      </div>
    </Card>
  );
}

// ---- Affiliates -------------------------------------------------------------------------

export function AffiliatesScreen(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const club = g.club!;
  const store = world.players;
  const mine = affiliatesOf(world, club);
  const candidates = affiliateCandidates(world, club);
  const pending = new Set((world.affiliateTalks ?? []).map((t) => t.clubId));
  return (
    <div className="biz-affiliates">
      <Card title={`Your affiliates (${mine.length}/${MAX_AFFILIATES})`} icon="club" flush className="biz-aff-card">
        {mine.length === 0 && <Empty>No affiliates yet. Smaller clubs will take your young players on loan and play them, and let theirs come to you cheaply.</Empty>}
        <div className="biz-aff-list">
          {mine.map((a) => {
            const comp = world.competitions[a.leagueId];
            return (
              <div key={a.id} className="biz-aff">
                <div className="biz-aff-head">
                  <ClubCrest club={a} size={34} />
                  <div>
                    <ClubLink id={a.id} crest={false} />
                    <span className="faint"><Flag nation={a.nation} /> {comp?.name ?? '—'} · {money(affiliateFee(club))} a season</span>
                  </div>
                  <button className="sm danger" onClick={() => g.endAffiliation(a.id)}>End</button>
                </div>
                <span className="section-label">Their best young players, a quarter off for you</span>
                {affiliateProspects(world, a).map((p) => (
                  <div key={p} className="biz-prospect">
                    <PlayerFace playerId={store.id[p]} name={store.fullName(p)} size={24} />
                    <span className="player-link" onClick={() => g.select(p)}>{store.fullName(p)}</span>
                    <Pos pos={store.position[p] as Position} />
                    <span className="faint">{ageToday(world, p)}</span>
                    <StarMeter value={store.potentialAbility[p]} size={11} />
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </Card>
      <Card title="Find an affiliate" icon="search" flush className="biz-aff-card">
        <Paged className="table-wrap" items="tbody > tr">
          <table className="data-table">
            <thead><tr><th>Club</th><th>Nation</th><th className="num">Tier</th><th>Standing</th><th /></tr></thead>
            <tbody>
              {candidates.map((c) => {
                const block = proposalBlock(world, club, c);
                return (
                  <tr key={c.id}>
                    <td className="strong"><ClubLink id={c.id} /></td>
                    <td className="dim"><Flag nation={c.nation} /> {NATIONS[c.nation]?.name}</td>
                    <td className="num dim">{c.tier}</td>
                    <td><StarMeter value={c.reputation} max={10000} size={11} /></td>
                    <td className="num">
                      {pending.has(c.id)
                        ? <span className="faint">Considering</span>
                        : <button className="sm" disabled={block !== null} title={block ?? 'Propose an affiliation'} onClick={() => g.proposeAffiliation(c.id)}>Propose</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Paged>
      </Card>
    </div>
  );
}

// ---- The owner -----------------------------------------------------------------------------

/** One to five, as pips. */
function Pips({ n }: { n: number }): JSX.Element {
  return <span className="own-pips">{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= n ? 'on' : ''} />)}</span>;
}

/** What the board say the club stands for this season, and how the side is living up to it. */
function PhilosophyCard(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const club = g.club!;
  const p = philosophyOf(world, club);
  return (
    <Card title="What the club stands for" icon="board">
      <p className="biz-note">The board judge every season on these too, beyond the results: each kept counts for you, each ignored against you.</p>
      <div className="phil-list">
        {p.kinds.map((k) => {
          const pr = principleProgress(world, club, k);
          return (
            <div key={k} className={`phil-row${pr.done ? ' done' : ''}`}>
              <div className="phil-head">
                <b>{PHILOSOPHY_TEXT[k].title}</b>
                <span className={pr.done ? 'good' : 'faint'}>{pr.done ? 'On track' : 'Not yet'}</span>
              </div>
              <div className="faint phil-aim">{PHILOSOPHY_TEXT[k].aim}</div>
              <div className="phil-bar"><i style={{ width: `${Math.round(pr.share * 100)}%` }} /></div>
              <div className="phil-now">{pr.text}</div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/** A meeting with the board: a case for more wages, or for a target the squad can reach. */
function BoardMeetingCard(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const club = g.club!;
  const block = meetingBlock(world, club);
  const rank = paperRank(world, club);
  return (
    <Card title="Board meeting" icon="board">
      <p className="biz-note">Put a case to the board, once every six weeks. They answer on the spot, from their confidence in you and the books.</p>
      <KV k="Season target">{club.boardExpectation === 1 ? 'Win the league' : `${club.boardExpectation}th or better`}</KV>
      <KV k="The squad on paper">{rank === 1 ? 'Strongest in the league' : `${rank}${rank === 2 ? 'nd' : rank === 3 ? 'rd' : 'th'} strongest in the league`}</KV>
      <KV k="Wage budget">{money(club.finances.wageBudget)} a season</KV>
      <div className="own-asks">
        <button className="sm" disabled={block !== null} title={block ?? 'Ask the board for more money for wages'} onClick={() => g.boardRequest('wages')}>
          <Icon name="coin" size={13} /> More for wages
        </button>
        <button className="sm" disabled={block !== null} title={block ?? 'Ask the board to expect less this season, it will cost you some of their confidence'} onClick={() => g.boardRequest('target')}>
          <Icon name="trophy" size={13} /> A lower target
        </button>
      </div>
      {block !== null && <p className="faint biz-why">{block}</p>}
    </Card>
  );
}

export function OwnerScreen(): JSX.Element {
  const g = useGame();
  const world = g.world!;
  const club = g.club!;
  const o = ownerOf(world, club);
  const means = ownerMeans(world, club);
  const d = club.ownerDemand;
  const progress = demandProgress(world, club);
  const block = askBlock(world, club);
  const asks = [Math.round(means * 0.4 / 10_000) * 10_000, Math.round(means * 0.75 / 10_000) * 10_000, means];
  return (
    <>
      <div className="tiles">
        <StatTile label="Owner" value={o.name} sub={`${OWNER_KIND_NAMES[o.kind]} · since ${world.startYear + o.since}`} />
        <StatTile label="His goodwill" value={`${Math.round(o.goodwill)}`} tone={o.goodwill < 35 ? 'warn' : o.goodwill >= 70 ? 'good' : undefined}
          sub={<><Bar value={o.goodwill} wide /></>} />
        <StatTile label="Board confidence" value={`${Math.round(club.boardConfidence)}%`} tone={club.boardConfidence < 40 ? 'warn' : undefined} sub="he listens to the board" />
        <StatTile label="Balance" value={money(club.finances.balance)} tone={club.finances.balance < 0 ? 'bad' : undefined} sub="in the bank" />
      </div>
      <div className="own-grid">
        <Paged className="own-col" items=":scope > *">
        <Card title="The man behind the club" icon="board">
          <KV k="Means"><Pips n={o.wealth} /></KV>
          <KV k="Ambition"><Pips n={o.ambition} /></KV>
          <KV k="Patience"><Pips n={o.patience} /></KV>
          <p className="biz-note">
            {o.kind === 'members' ? 'The members own the club: there is little money to call on, but all the patience in the world.'
              : o.kind === 'local' ? 'A local man who loves the club: some money, and a feeling for its young players.'
                : o.kind === 'tycoon' ? 'Big money and big ideas, and he wants to see it on the trophy shelf, soon.'
                  : 'Investors: there is money, and they want it to make money.'}
            {o.wealth >= 3 ? ' He will not let the club end a season in the red.' : ''}
          </p>
        </Card>
        <Card title="Ask him for money" icon="coin">
          <p className="biz-note">For the transfer budget. He gives what his means allow, to a manager he believes in, and every euro costs some of his goodwill.</p>
          <div className="own-asks">
            {asks.map((a) => (
              <button key={a} className="sm" disabled={block !== null} title={block ?? `Ask him for ${money(a)}`} onClick={() => g.askOwner(a)}>
                <Icon name="coin" size={13} /> {money(a)}
              </button>
            ))}
          </div>
          {club.ownerAsk !== undefined && <p className="biz-status">Asked for {money(club.ownerAsk.amount)}, he answers by {g.dateLabelForDay(club.ownerAsk.until)}.</p>}
          {block !== null && club.ownerAsk === undefined && <p className="faint biz-why">{block}</p>}
        </Card>
        </Paged>
        <Paged className="own-col" items=":scope > *">
        <Card title="His wish for the season" icon="trophy">
          {d === undefined ? <Empty>He will tell you soon.</Empty> : (
            <>
              <p className="own-wish">{DEMAND_TEXT[d.kind]}</p>
              <KV k="So far" cls={progress.done ? 'good' : undefined}>{progress.text}</KV>
              <KV k="If it happens">The board's confidence up, his goodwill up</KV>
              <KV k="If it doesn't">{o.patience <= 2 ? 'He will not forget it quickly' : 'A mark against you'}</KV>
            </>
          )}
        </Card>
        <BoardMeetingCard />
        </Paged>
        <Paged className="own-col" items=":scope > *">
        <PhilosophyCard />
        </Paged>
      </div>
    </>
  );
}
