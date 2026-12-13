/**
 * Nationalities from flags. Some sources (plusliga.pl, the Peruvian league's
 * Wikipedia article) give no nationality on the player himself, and those
 * players were all taken for the league's own country. Wikipedia's season
 * articles put a flag before each name: that is read here.
 */
import type { RealLeague } from '../../src/data/real/realDb.ts';
import { NATIONS } from '../../src/engine/world/nations.ts';
import { getPage, nameKey } from './http.ts';

/** Country names as flag files spell them (English), to FIVB codes. */
const BY_NAME = new Map<string, string>(NATIONS.map((n) => [nameKey(n.name), n.code]));
for (const [name, code] of Object.entries({
  'United States': 'USA', 'Czech Republic': 'CZE', Turkey: 'TUR', 'South Korea': 'KOR', 'Bosnia and Herzegovina': 'BIH',
  'People s Republic of China': 'CHN', 'Republic of Macedonia': 'MKD', Belarus: 'BLR', Lithuania: 'LTU', Angola: 'ANG',
  'Cape Verde': 'CPV', Albania: 'ALB', Kosovo: 'KOS', Senegal: 'SEN', Nigeria: 'NGR', Mali: 'MLI', Kenya: 'KEN',
  'United Kingdom': 'GBR', England: 'GBR', Ireland: 'IRL', Iceland: 'ISL', Moldova: 'MDA', Cyprus: 'CYP', Ecuador: 'ECU',
  Honduras: 'HON', 'Trinidad and Tobago': 'TRI', 'The Bahamas': 'BAH', Bahamas: 'BAH', Pakistan: 'PAK', Botswana: 'BOT',
  'Republic of the Congo': 'CGO', Samoa: 'SAM', Philippines: 'PHI', Vietnam: 'VIE', 'New Zealand': 'NZL', Luxembourg: 'LUX',
  Georgia: 'GEO', Armenia: 'ARM', Azerbaijan: 'AZE', Panama: 'PAN', Guatemala: 'GUA', 'Costa Rica': 'CRC', Paraguay: 'PAR',
  Bolivia: 'BOL', 'El Salvador': 'ESA', Libya: 'LBA', Rwanda: 'RWA', Uganda: 'UGA', 'Ivory Coast': 'CIV', Ghana: 'GHA',
})) BY_NAME.set(nameKey(name), code);

/** "Flag_of_the_United_States", "Canada_(Pantone)", "Belgium_(civil)": the country's code. */
export function flagCode(file: string): string | null {
  const name = decodeURIComponent(file).replace(/_\([^)]*\)/g, '').replace(/^the_/i, '').replace(/_/g, ' ');
  return BY_NAME.get(nameKey(name)) ?? null;
}

/** Every flagged name on a page: name key to code. A name under two different flags is left out. */
export function flagNations(html: string): Map<string, string> {
  const out = new Map<string, string>();
  const clash = new Set<string>();
  // The flag's file, then the first link after it: the player it stands for.
  for (const m of html.matchAll(/Flag_of_([^/."]+?)(?:_\(\d+[^)]*\))?\.svg[\s\S]{0,700}?<a [^>]*title="([^"]+)"/g)) {
    const code = flagCode(m[1]);
    if (code === null) continue;
    const key = nameKey(m[2].replace(/\s*\(.*\)$/, ''));
    if (out.has(key) && out.get(key) !== code) clash.add(key);
    out.set(key, code);
  }
  for (const k of clash) out.delete(k);
  return out;
}

/**
 * The players a league still has no nationality for, from a flagged page: by
 * the full name, else by surname and first initial when only one flagged name
 * fits ("Wilfredo Leon Venero" is "Wilfredo León").
 */
export function fillFromFlags(league: RealLeague, flags: Map<string, string>): number {
  const keys = [...flags.keys()];
  let filled = 0;
  for (const club of league.clubs) {
    for (const p of club.players) {
      if (p.nation !== null) continue;
      const full = nameKey(`${p.first} ${p.last}`);
      let code = flags.get(full);
      if (code === undefined) {
        const words = full.split(' ');
        const initial = words[0]?.[0] ?? '';
        // Any of his names as the flagged surname, with the same first initial.
        const fits = keys.filter((k) => {
          const w = k.split(' ');
          return w[0]?.[0] === initial && w.slice(1).some((s) => s.length >= 3 && words.slice(1).includes(s));
        });
        if (fits.length === 1) code = flags.get(fits[0]);
      }
      if (code !== undefined) { p.nation = code; filled++; }
    }
  }
  return filled;
}

/** Where to look for a league's flags, when its own source gives none. */
const FLAG_PAGES: Record<string, string> = {
  'men:POL': 'https://pl.wikipedia.org/wiki/PlusLiga_(2026/2027)',
  'women:POL': 'https://pl.wikipedia.org/wiki/Tauron_Liga_(2026/2027)',
};

/** Fill what flags can for every league with players of unknown nationality. */
export async function fillNationsFromFlags(leagues: RealLeague[], women: boolean, log: (s: string) => void): Promise<void> {
  for (const league of leagues) {
    const missing = league.clubs.reduce((s, c) => s + c.players.filter((p) => p.nation === null).length, 0);
    if (missing === 0) continue;
    const url = FLAG_PAGES[`${women ? 'women' : 'men'}:${league.nation}`] ?? (/wikipedia\.org/.test(league.url ?? '') ? league.url : undefined);
    if (url === undefined) continue;
    try {
      const filled = fillFromFlags(league, flagNations(await getPage(url)));
      log(`  ${league.nation} ${league.name}: ${filled} of ${missing} nationalities from flags`);
    } catch (err) {
      log(`  ${league.nation} ${league.name}: no flags (${(err as Error).message})`);
    }
  }
}
