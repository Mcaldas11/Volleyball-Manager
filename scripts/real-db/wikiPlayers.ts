/**
 * Players one at a time, from their own pages on the Italian Wikipedia: for the clubs no source
 * gives a squad for (Türkiye, Japan, Russia, Greece, Puerto Rico, the United States, Azerbaijan...).
 *
 * Asked through the site's search for the pages of players with a club they are still at; their
 * heights and reaches from their English page. Kept in `data/local/wiki-players.json` (git-ignored)
 * for thirty days, so running the import again asks nothing. The text is CC BY-SA; only facts are kept.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RealClub, RealLeague, RealPlayer, RealPosition } from '../../src/data/real/realDb.ts';

const FILE = join('data', 'local', 'wiki-players.json');
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;
const AGENT = 'VolleyballManagerLocalImport/0.1 (personal, offline use)';
/** Seconds between two requests: the site turns quicker ones away. */
const GAP_S = 5;
/** Open since this season or later: an older entry is more likely a page nobody updated. */
const SINCE = 2024;
const SEASON = 2026;

interface Page { t: string; en?: string; e?: string }
interface Store { at: number; pages: Record<string, Page> }

const sleep = (s: number): Promise<void> => new Promise((r) => setTimeout(r, s * 1000));

async function api(lang: string, params: Record<string, string>): Promise<Record<string, never>> {
  const q = new URLSearchParams({ ...params, format: 'json', formatversion: '2', maxlag: '5' });
  for (let i = 0; i < 12; i++) {
    const res = await fetch(`https://${lang}.wikipedia.org/w/api.php?${q}`, { headers: { 'User-Agent': AGENT } });
    if (res.ok) {
      const body = await res.json() as Record<string, never> & { error?: unknown };
      await sleep(GAP_S);
      if (body.error === undefined) return body;
    } else await sleep(20 + Number(res.headers.get('retry-after') ?? 0));
  }
  throw new Error(`${lang}.wikipedia.org did not answer`);
}

type ApiPage = { title: string; revisions?: { slots: { main: { content: string } } }[]; langlinks?: { title: string }[] };
type ApiBody = { query?: { pages?: ApiPage[] }; continue?: Record<string, string> };

async function gather(log: (s: string) => void): Promise<Store> {
  if (existsSync(FILE)) {
    const kept = JSON.parse(readFileSync(FILE, 'utf8')) as Store;
    if (Date.now() - kept.at < MAX_AGE_MS) return kept;
  }
  const pages: Record<string, Page> = {};
  for (let year = SEASON; year >= SINCE; year--) {
    let more: Record<string, string> = {};
    for (;;) {
      const body = await api('it', {
        action: 'query', generator: 'search', gsrlimit: '50', gsrsearch: `insource:"Disciplina = Pallavolo" insource:/\\|${year}-\\|/`,
        prop: 'revisions|langlinks', rvprop: 'content', rvslots: 'main', lllang: 'en', lllimit: '500', ...more,
      }) as ApiBody;
      for (const p of body.query?.pages ?? []) {
        const e = (pages[p.title] ??= { t: '' });
        if (p.revisions !== undefined) e.t = p.revisions[0].slots.main.content.slice(0, 7000);
        if (p.langlinks !== undefined) e.en = p.langlinks[0].title;
      }
      if (body.continue === undefined) break;
      more = body.continue;
    }
    log(`  Wikipedia: ${Object.keys(pages).length} players with a club since ${year} or later`);
  }
  const byEnglish = new Map(Object.values(pages).filter((p) => p.en !== undefined).map((p) => [p.en!, p]));
  const titles = [...byEnglish.keys()];
  for (let i = 0; i < titles.length; i += 40) {
    let more: Record<string, string> = {};
    for (;;) {
      const body = await api('en', { action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', rvsection: '0', titles: titles.slice(i, i + 40).join('|'), ...more }) as ApiBody;
      for (const p of body.query?.pages ?? []) {
        const mine = byEnglish.get(p.title);
        if (mine !== undefined && p.revisions !== undefined) mine.e = p.revisions[0].slots.main.content.slice(0, 6000);
      }
      if (body.continue === undefined) break;
      more = body.continue;
    }
  }
  const store = { at: Date.now(), pages };
  mkdirSync(join('data', 'local'), { recursive: true });
  writeFileSync(FILE, JSON.stringify(store));
  return store;
}

// ---- One page ---------------------------------------------------------------

export interface WikiPlayer {
  player: RealPlayer;
  women: boolean;
  /** The club's name in the site's own shorthand ("Ordu", "Fenerbahce"). */
  club: string;
  since: number;
}

const ROLES: [RegExp, RealPosition][] = [[/palleggia/i, 'S'], [/oppost/i, 'OP'], [/libero/i, 'L'], [/centrale/i, 'MB'], [/schiacciat|laterale|ricevitor/i, 'OH']];
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
/** Codes the site writes its own way. */
const CODES: Record<string, string> = { IRN: 'IRI', LVA: 'LAT', NLD: 'NED', DEU: 'GER', GRC: 'GRE', HRV: 'CRO', SVN: 'SLO', BGR: 'BUL', PRT: 'POR', PRI: 'PUR', CHE: 'SUI', DNK: 'DEN', ROM: 'ROU', SCG: 'SRB', YUG: 'SRB', URS: 'RUS', SAU: 'KSA', ARE: 'UAE', TCH: 'CZE' };

function field(text: string, name: string): string {
  return new RegExp(`\\|\\s*${name}\\s*=[ \\t]*([^\\n]*(?:\\n(?!\\s*\\||\\s*\\}\\})[^\\n]*)*)`).exec(text)?.[1].trim() ?? '';
}

/** Japanese names with their long vowels marked, as the rest of the data writes them. */
const plain = (s: string): string => s.replace(/[āĀēĒīĪōŌūŪ]/g, (c) => c.normalize('NFD').charAt(0)).replace(/[ʻʼ’]/g, "'").replace(/\s*\([^)]*\)\s*$/, '').trim();
const key = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/đ/g, 'd').replace(/ı/g, 'i').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();

function clubOf(raw: string): string {
  const t = /\{\{\s*Volley?\s+([^|}]+)/.exec(raw)?.[1] ?? /\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/.exec(raw)?.[1] ?? raw;
  return t.replace(/<.*$/, '').replace(/^femminile\s+/i, '').replace(/\s*\(pallavolo[^)]*\)/i, '').trim();
}

export function readPage(title: string, page: Page): WikiPlayer | null {
  const text = page.t;
  const rows = [...(/\|\s*Squadre\s*=\s*\{\{Carriera sportivo([\s\S]*?)\n\s*\}\}/.exec(text)?.[1] ?? '')
    .matchAll(/\|\s*(\d{4})(-?)(\d{4})?\s*\|((?:\{\{[^}]*\}\}|\[\[[^\]]*\]\]|[^|\n])*)\|/g)]
    .map((m) => ({ from: Number(m[1]), to: m[3] !== undefined ? Number(m[3]) : m[2] === '-' ? null : Number(m[1]), club: clubOf(m[4]) }));
  const now = rows.filter((r) => r.to === null).pop();
  const club = clubOf(field(text, 'Squadra'));
  if (now === undefined || now.from < SINCE || club === '') return null;

  // The name he goes by, split where his surname begins ("Ricardo Lucarelli", of the Lucarelli Santos de Souza).
  const known = plain(field(text, 'Nome').replace(/<.*$/, '')) || plain(title);
  const surname = new Set(key(plain(field(text, 'Cognome'))).split(' '));
  const words = known.split(/\s+/);
  let cut = words.findIndex((w, i) => i > 0 && key(w).split(' ').some((x) => surname.has(x)));
  if (cut < 0) cut = Math.max(1, words.length - 1);
  const born = /(\d{1,2})[º°]?\s+([a-z]+)/i.exec(field(text, 'GiornoMeseNascita'));
  const year = Number(/\d{4}/.exec(field(text, 'AnnoNascita'))?.[0] ?? 0);
  const month = born !== null ? MONTHS.indexOf(born[2].toLowerCase()) : -1;
  const day = month >= 0 ? Math.min(364, Math.round((Date.UTC(2025, month, Number(born![1])) - Date.UTC(2025, 0, 1)) / 86400000)) : null;
  // His country: the national team he plays for now, else the last flag on his page.
  const team = [...text.matchAll(/\|\s*\d{4}-\s*\|\s*\{\{Naz\|PV\|([A-Z]{3})(?:\|[MF])?\}\}/g)].pop()?.[1];
  const flag = [...field(text, 'CodiceNazione').matchAll(/\{\{([A-Z]{3})\}\}/g)].pop()?.[1];
  const code = team ?? flag ?? null;
  const en = page.e ?? '';
  const cm = (names: string, lo: number, hi: number): number | null => {
    const raw = new RegExp(`\\|\\s*(?:${names})\\s*=\\s*([^\\n]*)`, 'i').exec(en)?.[1] ?? '';
    const m = /(\d)[.,](\d{2})\s*(?:\||m)/.exec(raw) ?? null;
    const v = m !== null ? Number(m[1]) * 100 + Number(m[2]) : Number(/\d{3}/.exec(raw)?.[0] ?? 0);
    return v >= lo && v <= hi ? v : null;
  };
  const career: NonNullable<RealPlayer['career']> = [];
  for (const r of rows) for (let y = r.from; y < Math.max(r.from + 1, r.to ?? SEASON + 1); y++) if (r.club !== '' && career.length < 40) career.push({ year: y, club: r.club });
  const role = field(text, 'Ruolo');
  return {
    women: /^F/i.test(field(text, 'Sesso')), club, since: now.from,
    player: {
      first: words.slice(0, cut).join(' '), last: words.slice(cut).join(' '),
      position: ROLES.find(([re]) => re.test(role))?.[1] ?? null,
      nation: code !== null ? (CODES[code] ?? code) : null,
      birthYear: year > 1960 ? year : null, birthDay: year > 1960 ? day : null,
      heightCm: cm('height', 150, 225), weightKg: null, spikeReachCm: cm('spike', 250, 390), blockReachCm: cm('block', 240, 370),
      shirt: null, photo: null, career,
      ...(team !== undefined ? { capped: true } : {}),
    },
  };
}

// ---- Onto the clubs ---------------------------------------------------------

/** The site's shorthand for clubs the words of the name do not find: "nation: club's name". */
const ALIASES: Record<'men' | 'women', Record<string, string>> = {
  men: {
    Ordu: 'AZE: Ordu VK', Xilasedici: 'AZE: Khilasedijlar', 'Ziraat Bankasi': 'TUR: ZİRAAT BANKKART', Fenerbahce: 'TUR: FENERBAHÇE MEDICANA', Galatasaray: 'TUR: GALATASARAY MADEŞ MOBİLYA', Alanya: 'TUR: ON HOTELS ALANYA BELEDİYESPOR',
    'Istanbul Genclik': 'TUR: İSTANBUL GENÇLİK', 'Istanbul BB': 'TUR: İBB SPOR KULÜBÜ', Olympiakos: 'GRE: Olympiakos S.F.P.', PAOK: 'GRE: P.A.O.K.', 'OFI Creta': 'GRE: O.F.H.', Panionios: 'GRE: Panionios GSS Betsson', Milon: 'GRE: A.O.N.S.Milon', Floisvos: 'GRE: Floisvos Palaiou Falirou',
    'Zenit San Pietroburgo': 'RUS: Zenit SP', 'Dinamo Mosca': 'RUS: Dinamo Moscow', 'Dinamo-LO': 'RUS: Dynamo-LO', NOVA: 'RUS: Nova Novokuybyshevsk', 'Sakai Blazers': 'JPN: Nippon Steel Sakai Blazers', Orion: 'NED: Orion Stars', Huizen: 'NED: PDK Huizen',
    'Al-Arabi': 'QAT: Al-Arabi', 'Al-Ain': 'UAE: Al-Ain', 'Al-Nasr (UAE)': 'UAE: Al-Nasr', 'Al-Ahly': 'EGY: Al Ahly', 'Al-Rayyan': 'QAT: Al-Rayyan', 'Al-Rayyan Sports Club': 'QAT: Al-Rayyan', Hartberg: 'AUT: TSV Hartberg', Guibertin: 'BEL: Shanks Guibertin', Roeselare: 'BEL: Knack Roeselare',
    'Ceske Budejovice': 'CZE: VK Ceské Budejovice', Sada: 'BRA: Sada Cruzeiro', Minas: 'BRA: Itambé/Minas', Sesi: 'BRA: Sesi Bauru', 'Volei Pro': 'BRA: Vôlei Renata/Campinas', Ciudad: 'ARG: Club Ciudad', 'Caribes de San Sebastian': 'PUR: +Caribes de San Sebastián', 'Mets de Guaynabo': 'PUR: +Mets de Guaynabo',
  },
  women: {
    'Turan': 'AZE: Turan Tovuz', DH: 'AZE: DH Volley', Azerrail: 'AZE: Azerrail Baku', Vakifbank: 'TUR: VAKIFBANK', Eczacibasi: 'TUR: ECZACIBAŞI PERON İSTANBUL', Fenerbahce: 'TUR: FENERBAHÇE MEDICANA', Galatasaray: 'TUR: GALATASARAY DAIKIN', 'Turk Hava Yollari': 'TUR: TÜRK HAVA YOLLARI', Besiktas: 'TUR: BEŞİKTAŞ',
    Goztepe: 'TUR: GÖZTEPE YUPPO', Nilufer: 'TUR: NİLÜFER BELEDİYESPOR EKER', Ilbank: 'TUR: İLBANK', 'Manisa BB': 'TUR: MANİSA BÜYÜKŞEHİR BELEDİYE SPOR', Afyon: 'TUR: SİNNADA HOTELS AFYON BELEDİYE YÜNTAŞ', 'Aydin BB': 'TUR: AYDIN BÜYÜKŞEHİR BELEDİYE SPOR', Bahcelievler: 'TUR: BAHÇELİEVLER BELEDİYE SPOR',
    'Los Angeles Orbit': 'USA: LOVB Los Angeles', 'San Francisco Signal': 'USA: LOVB San Francisco', 'Dallas Pulse': 'USA: +Dallas Pulse', Beijing: 'CHN: Beijing Arctic Ocean', Shanghai: 'CHN: Shanghai Bright Ubest', Tianjin: 'CHN: Tianjin Bohai Bank', Liaoning: 'CHN: Liaoning Donggang Strawberry',
    'Red Sparks': 'KOR: Daejeon KGC', 'SAGA Springs': 'JPN: Saga Hisamitsu Springs', 'PFU BlueCats Kahoku': 'JPN: PFU BlueCats Ishikawa Kahoku', 'Red Rockets Kawasaki': 'JPN: NEC Red Rockets Kawasaki', Tulica: 'RUS: Tulitsa', 'Zarechie Odincovo': 'RUS: Zarechie Odintsovo',
    'RC Cannes': 'FRA: Cannes', 'Virtus Le Cannet': 'FRA: Le Cannet', 'Neptunes de Nantes': 'FRA: Nantes', Bauru: 'BRA: Vôlei Bauru', 'Rio de Janeiro': 'BRA: Flamengo', Barueri: 'BRA: Barueri VC', 'Developres Rzeszow': 'POL: KS Developres Rzeszów', 'LKS Lodz': 'POL: ŁKS Commercecon Łódź', 'Budowlani Lodz': 'POL: PGE Budowlani Łódź', Wroclaw: 'POL: #VolleyWrocław', 'UNI Opole': 'POL: UNI Opole',
    Lemesos: 'CYP: Lemesos Volleyball', "Sm'Aesch Pfeffingen": "SUI: Sm'Aesch Pfeffingen", 'Tapatias de Jalisco': 'MEX: Tapatías de Jalisco', Prostejov: 'CZE: VK Prostějov', Olomouc: 'CZE: Šantovka Olomouc', 'Deportivo Geminis': 'PER: Géminis', 'Changas de Naranjito': 'PUR: +Changas de Naranjito', 'Osaka Marvelous': 'JPN: Osaka Marvelous',
    AGIL: 'ITA: AGIL Volley', Imoco: 'ITA: Volley Conegliano', 'Pro Victoria': 'ITA: Pro Victoria Pallavolo', Megavolley: 'ITA: Megavolley', 'Adolfo Consolini': 'ITA: Consolini Volley', 'Helvia Recina': 'ITA: Helvia Recina', "Bergamo 1991": 'ITA: Volley Bergamo', UYBA: 'ITA: Busto Arsizio Volley', 'Savino Del Bene': 'ITA: Volley Scandicci', Firenze: 'ITA: Azzurra Volley Firenze',
  },
};

const GENERIC = new Set(['volley', 'club', 'spor', 'belediye', 'belediyespor', 'belediyesi', 'sc', 'vc', 'vk', 'ac', 'as', 'cs', 'de', 'the', 'and', 'women', 'volleyball', 'dinamo', 'dynamo', 'zenit', 'deportivo', 'sokol', 'union', 'al', 'san', 'city', 'lovb', 'mets', 'st', 'roma', 'porto', 'madrid', 'milano', 'trentino', 'benfica']);
const tokens = (s: string): string[] => key(s).split(' ').filter((w) => w.length >= 3 && !GENERIC.has(w));

/** A squad this long came from the league itself: whoever is not on it is not at the club. */
const FULL_SQUAD = 10;

export async function addWikiPlayers(leagues: RealLeague[], women: boolean, log: (s: string) => void): Promise<number> {
  const store = await gather(log);
  const aliases = ALIASES[women ? 'women' : 'men'];
  // Everyone already on a roster, by name and by surname with the year of birth.
  const known = new Set<string>();
  const mark = (p: RealPlayer): void => {
    known.add(key(`${p.first} ${p.last}`));
    if (p.birthYear !== null) for (const w of key(p.last).split(' ')) if (w.length > 3) known.add(`${w} ${p.birthYear} ${key(p.first).charAt(0)}`);
  };
  for (const l of leagues) for (const c of l.clubs) for (const p of [...c.players, ...(c.youth ?? [])]) mark(p);
  const onRoster = (p: RealPlayer): boolean => known.has(key(`${p.first} ${p.last}`))
    || (p.birthYear !== null && key(p.last).split(' ').some((w) => known.has(`${w} ${p.birthYear} ${key(p.first).charAt(0)}`)));

  const find = (club: string): RealClub | null => {
    const to = aliases[club];
    if (to !== undefined) {
      const [nation, rest] = to.split(': ');
      const top = leagues.filter((l) => l.nation === nation);
      const name = rest.replace(/^\+/, '');
      const has = top.flatMap((l) => l.clubs).find((c) => key(c.name) === key(name));
      if (has !== undefined) return has;
      // A club the league's own page has not caught up with.
      const league = top.find((l) => (women && nation === 'USA' ? l.clubs.some((c) => c.name === 'Omaha Supernovas') : l.tier === 1));
      if (rest.startsWith('+') && league !== undefined) {
      const made: RealClub = { name, shortName: name.split(' ').map((w) => w.charAt(0)).join('').slice(0, 3).toUpperCase(), city: null, arena: null, standing: null, logo: null, coaches: [], players: [] };
      league.clubs.push(made);
      return made;
      }
    }
    const same = leagues.flatMap((l) => l.clubs).filter((c) => key(c.name) === key(club));
    if (same.length === 1) return same[0];
    // Every word of the shorthand in the club's name, in one club only.
    const want = tokens(club);
    if (want.length === 0) return null;
    const hits = leagues.flatMap((l) => l.clubs).filter((c) => { const has = tokens(c.name); return want.every((w) => has.includes(w)); });
    return hits.length === 1 ? hits[0] : null;
  };

  const full = new Set(leagues.flatMap((l) => l.clubs).filter((c) => c.players.length >= FULL_SQUAD));
  const lost = new Map<string, string[]>();
  let added = 0;
  const everyone = Object.entries(store.pages).map(([title, page]) => readPage(title, page))
    .filter((w): w is WikiPlayer => w !== null && w.women === women).sort((a, b) => b.since - a.since);
  for (const w of everyone) {
    if (onRoster(w.player)) continue;
    const club = find(w.club);
    if (club === null) { lost.set(w.club, [...(lost.get(w.club) ?? []), w.player.last]); continue; }
    if (full.has(club)) continue;
    // His career names his clubs as the data does, where it knows them.
    for (const c of w.player.career ?? []) c.club = find(c.club)?.name ?? c.club;
    club.players.push(w.player);
    mark(w.player);
    added++;
  }
  log(`  ${added} players from their own Wikipedia pages`);
  if (lost.size > 0) log(`  clubs not in the data: ${[...lost].map(([c, l]) => `${c} (${l.join(', ')})`).join('; ')}`);
  return added;
}
