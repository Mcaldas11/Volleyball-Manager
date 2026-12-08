/**
 * The manager's look on the touchline: what can be chosen — his build, his face, his hair and
 * facial hair, what he wears and what he has on besides — and how it is dressed on the 3D figure
 * that stands at the bench.
 *
 * Looks kept before the fuller editor (Dec 2026) have only the outfit, its colours, skin, hair, a
 * beard and glasses: `fullLook` fills in everything else from the defaults, so they load as they were.
 */

import type { ManagerLook } from '../engine/world/world.ts';
import type { Kit, Look } from './figure3d.ts';
import type { CoachDetails } from './volleyballPlayer3d.ts';

/** The skin tones of the first editor, lightest first: `ManagerLook.skin` is an index into these. */
export const COACH_SKINS: readonly string[] = ['#f3d4b8', '#eac29d', '#dcaa80', '#c18a60', '#99653f', '#6e472c', '#553622'];

/** Every skin tone on offer now, lightest first: the first editor's among them. */
export const SKIN_TONES: readonly string[] = [
  '#f8e0cb', '#f3d4b8', '#eecaa9', '#eac29d', '#e3b68d', '#dcaa80', '#cf9a6f', '#c18a60', '#ad774e',
  '#99653f', '#835535', '#6e472c', '#5f3d26', '#553622', '#432a1a',
];

export const OUTFITS: ReadonlyArray<{ id: ManagerLook['outfit']; name: string; hint: string }> = [
  { id: 'suit', name: 'Suit', hint: 'Jacket and tie' },
  { id: 'shirt', name: 'Shirt & tie', hint: 'No jacket' },
  { id: 'jumper', name: 'Jumper', hint: 'Over a shirt' },
  { id: 'polo', name: 'Polo', hint: 'Short sleeves' },
  { id: 'tracksuit', name: 'Tracksuit', hint: 'Zip and stripes' },
  { id: 'hoodie', name: 'Hoodie', hint: 'Hood and pocket' },
  { id: 'tee', name: 'T-shirt', hint: 'Plain and casual' },
  { id: 'kit', name: 'Club kit', hint: 'Playing shirt' },
];

/** Colours for a jacket, a top or trousers. */
export const CLOTH_COLOURS: readonly string[] = [
  '#1b2130', '#22324f', '#2f3b52', '#3a3f47', '#5b616b', '#0e0f12', '#c7b89a', '#6b4b2e', '#7a1f2b', '#f2f3f5',
  '#1f3d7a', '#2f6b45', '#4b5a2a', '#8a8f98',
];
export const SHIRT_COLOURS: readonly string[] = ['#f4f6f8', '#cfe0f2', '#f4d7dc', '#e8e2d2', '#1d2026', '#8fa9c7', '#d9e8d5', '#3a4558'];
export const TIE_COLOURS: readonly string[] = ['#9b1f2e', '#1f3d7a', '#0f1218', '#d7a73f', '#2f6b45', '#6a2c7a', '#c0c4cc', '#c2562a'];
export const SHOE_COLOURS: readonly string[] = ['#15181e', '#4a2e1a', '#6b4b2e', '#f6f7f9', '#2a5bb8', '#9a9a9a'];
export const HAIR_COLOURS: readonly string[] = [
  '#0e0b09', '#16110d', '#2e1f16', '#4a3020', '#5e3a1f', '#7a5230', '#9a6a3c', '#b48a55', '#d8c08c', '#e8d4a8',
  '#8c3b1e', '#b0532d', '#6d6d6d', '#9a9a9a', '#c9c9c9', '#e8e6e1',
];
export const EYE_COLOURS: ReadonlyArray<readonly [string, string]> = [
  ['#4a2c18', 'Brown'], ['#2b1a10', 'Dark brown'], ['#6b4a2a', 'Hazel'], ['#56692c', 'Green'], ['#3d6b5a', 'Teal'],
  ['#3f6ea8', 'Blue'], ['#7fa3c7', 'Light blue'], ['#6c7a86', 'Grey'],
];
export const FRAME_COLOURS: readonly string[] = ['#1b1d22', '#5b3a22', '#8a8f98', '#c9a24a', '#7a1f2b', '#22324f', '#e8e6e1'];
export const WATCHES: ReadonlyArray<readonly [string, string]> = [['#c9ced6', 'Silver'], ['#d4af37', 'Gold'], ['#c98f7a', 'Rose gold'], ['#1c1f25', 'Black']];
export const ACCESSORY_COLOURS: readonly string[] = ['#0f1218', '#22324f', '#1f3d7a', '#9b1f2e', '#c2562a', '#d7a73f', '#2f6b45', '#5b616b', '#f2f3f5'];

/** The hair styles for a man's frame and a woman's, by `ManagerLook.hairStyle`. */
export const HAIR_STYLES: Readonly<Record<'men' | 'women', readonly string[]>> = {
  men: ['Cropped', 'Short', 'Shaved', 'Receding', 'Balding', 'Slicked back', 'Curly', 'Long', 'Man bun', 'Bald', 'Spiky'],
  women: ['Ponytail', 'Bun', 'Bob', 'Pixie', 'Long', 'Curly', 'Cropped', 'Shaved'],
};
export const BEARDS: readonly string[] = ['None', 'Stubble', 'Full', 'Goatee', 'Chin strap', 'Short boxed', 'Long'];
export const MOUSTACHES: readonly string[] = ['None', 'Classic', 'Pencil', 'Handlebar', 'Horseshoe'];
export const BROWS: readonly string[] = ['Natural', 'Straight', 'Arched', 'Thick', 'Thin', 'Bushy'];
export const GLASSES: readonly string[] = ['None', 'Thin', 'Thick', 'Round', 'Sunglasses'];
export const BUILDS: readonly string[] = ['Slim', 'Average', 'Athletic', 'Stocky'];

/** Each face shape as a width, a jaw, a chin's length and how square — the sliders adjust from there. */
export const FACE_SHAPES: ReadonlyArray<{ name: string; width: number; jaw: number; chin: number; square: number }> = [
  { name: 'Oval', width: 1, jaw: 0, chin: 0, square: 0 },
  { name: 'Round', width: 1.05, jaw: 0.06, chin: -0.2, square: -0.3 },
  { name: 'Square', width: 1.03, jaw: 0.2, chin: -0.05, square: 0.6 },
  { name: 'Long', width: 0.94, jaw: -0.02, chin: 0.32, square: 0.1 },
  { name: 'Heart', width: 1.02, jaw: -0.24, chin: 0.08, square: -0.15 },
];

/** As the career begins: a polo in the club's colours, as every coach has worn until now. */
export const DEFAULT_LOOK: ManagerLook = {
  outfit: 'polo', top: 'club', shirt: '#f4f6f8', tie: null, trousers: '#1b2130', shoes: '#15181e',
  skin: 2, hair: '#2e1f16', hairStyle: 1, beard: 0, glasses: false,
};

/** A look with every field there. */
export type FullLook = Required<ManagerLook>;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const num = (v: unknown, d: number, lo: number, hi: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d;
const int = (v: unknown, d: number, hi: number): number => Math.round(num(v, d, 0, hi));
const colour = (v: unknown, d: string): string => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
/** A colour, 'club', or nothing at all. */
const worn = (v: unknown): string | null => (v === 'club' ? 'club' : typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : null);
const casual = (outfit: ManagerLook['outfit']): boolean => outfit === 'tracksuit' || outfit === 'kit' || outfit === 'hoodie';

/** Height and weight to begin from, for a man's frame or a woman's. */
export function usualSize(women: boolean): { height: number; weight: number } {
  return women ? { height: 170, weight: 64 } : { height: 182, weight: 80 };
}

/** Every field of a look, the missing or broken ones from the defaults. */
export function fullLook(look: Partial<ManagerLook> | undefined, women: boolean): FullLook {
  const v = look ?? {};
  const outfit = OUTFITS.some((o) => o.id === v.outfit) ? v.outfit! : DEFAULT_LOOK.outfit;
  const skin = int(v.skin, DEFAULT_LOOK.skin, COACH_SKINS.length - 1);
  const size = usualSize(women);
  return {
    outfit,
    top: v.top === 'club' || v.top === undefined ? 'club' : colour(v.top, CLOTH_COLOURS[1]),
    shirt: colour(v.shirt, DEFAULT_LOOK.shirt),
    tie: typeof v.tie === 'string' ? colour(v.tie, TIE_COLOURS[0]) : null,
    trousers: colour(v.trousers, DEFAULT_LOOK.trousers),
    shoes: colour(v.shoes, DEFAULT_LOOK.shoes),
    skin,
    hair: colour(v.hair, DEFAULT_LOOK.hair),
    hairStyle: int(v.hairStyle, DEFAULT_LOOK.hairStyle, HAIR_STYLES[women ? 'women' : 'men'].length - 1),
    beard: int(v.beard, 0, BEARDS.length - 1),
    glasses: v.glasses === true,
    height: Math.round(num(v.height, size.height, 150, 210)),
    weight: Math.round(num(v.weight, size.weight, 45, 150)),
    build: int(v.build, 1, BUILDS.length - 1),
    skinTone: colour(v.skinTone, COACH_SKINS[skin]),
    faceShape: int(v.faceShape, 0, FACE_SHAPES.length - 1),
    faceWidth: num(v.faceWidth, 0, -1, 1),
    jaw: num(v.jaw, 0, -1, 1),
    chin: num(v.chin, 0, -1, 1),
    eyeColour: colour(v.eyeColour, EYE_COLOURS[0][0]),
    eyeSize: num(v.eyeSize, 0, -1, 1),
    eyeSpacing: num(v.eyeSpacing, 0, -1, 1),
    brows: int(v.brows, 0, BROWS.length - 1),
    browColour: typeof v.browColour === 'string' ? colour(v.browColour, HAIR_COLOURS[2]) : null,
    noseWidth: num(v.noseWidth, 0, -1, 1),
    noseLength: num(v.noseLength, 0, -1, 1),
    noseBridge: num(v.noseBridge, 0, -1, 1),
    mouthWidth: num(v.mouthWidth, 0, -1, 1),
    lips: num(v.lips, 0, -1, 1),
    earSize: num(v.earSize, 0, -1, 1),
    earsOut: num(v.earsOut, 0, -1, 1),
    moustache: int(v.moustache, 0, MOUSTACHES.length - 1),
    facialHair: typeof v.facialHair === 'string' ? colour(v.facialHair, HAIR_COLOURS[2]) : null,
    legs: v.legs === 'shorts' ? 'shorts' : 'trousers',
    footwear: v.footwear === 'trainers' || v.footwear === 'smart' ? v.footwear : casual(outfit) ? 'trainers' : 'smart',
    glassesStyle: int(v.glassesStyle, 1, GLASSES.length - 1) || 1,
    glassesColour: colour(v.glassesColour, FRAME_COLOURS[0]),
    cap: worn(v.cap),
    watch: worn(v.watch) === 'club' ? null : worn(v.watch),
    lanyard: worn(v.lanyard),
    scarf: worn(v.scarf),
    whistle: v.whistle === true,
    clipboard: v.clipboard === true,
  };
}

/** A look as it was kept — in this browser's profile or a save — with anything missing or broken put right. */
export function cleanLook(v: unknown): ManagerLook | undefined {
  if (v === undefined || v === null || typeof v !== 'object') return undefined;
  const full = fullLook(v as Partial<ManagerLook>, false);
  const out: ManagerLook = {
    outfit: full.outfit, top: full.top, shirt: full.shirt, tie: full.tie, trousers: full.trousers, shoes: full.shoes,
    skin: full.skin, hair: full.hair, hairStyle: Math.round(num((v as ManagerLook).hairStyle, DEFAULT_LOOK.hairStyle, 0, 10)),
    beard: full.beard, glasses: full.glasses,
  };
  // The rest only if it was kept: missing, it is filled in for the frame when he is drawn.
  for (const k of Object.keys(full) as Array<keyof FullLook>) {
    if (!(k in out) && k in v) (out as unknown as Record<string, unknown>)[k] = full[k];
  }
  return out;
}

/** The body for a height and weight, and a build: how thick all round, the belly, the shoulders and arms. */
export function physique(height: number, weight: number, build: number, women: boolean): Pick<CoachDetails, 'stature' | 'girth' | 'belly' | 'shoulders' | 'muscle'> {
  const bmi = weight / (height / 100) ** 2;
  const b = [
    { girth: 0.96, shoulders: 0.95, muscle: 0.9, belly: 1 },
    { girth: 1, shoulders: 1, muscle: 1, belly: 1 },
    { girth: 1, shoulders: 1.07, muscle: 1.14, belly: 0.4 },
    { girth: 1.05, shoulders: 1.05, muscle: 1.06, belly: 1.3 },
  ][build] ?? { girth: 1, shoulders: 1, muscle: 1, belly: 1 };
  return {
    stature: height / 182,
    girth: clamp(Math.sqrt(bmi / (women ? 22.1 : 24.2)), 0.8, 1.42) * b.girth,
    belly: clamp((bmi - (women ? 25 : 26.5)) * 0.0068 * b.belly, 0, 0.1) + (build === 3 ? 0.01 : 0),
    shoulders: b.shoulders,
    muscle: b.muscle,
  };
}

/** Dress the touchline figure: `kit` for the club's colours, `women` for a woman's frame. */
export function figureLook(raw: ManagerLook, kit: Kit, women: boolean): Look {
  const look = fullLook(raw, women);
  const top = look.top === 'club' ? kit.shirt : look.top;
  // The second colour for a polo's or a tracksuit's shoulders: the club's other one, or a light one on a dark top.
  const accent = look.top === 'club' ? kit.shorts : '#f2f3f5';
  const club = (c: string | null): string | null => (c === 'club' ? kit.shirt : c);
  const face = FACE_SHAPES[look.faceShape];
  const details: CoachDetails = {
    ...physique(look.height, look.weight, look.build, women),
    faceWidth: face.width + look.faceWidth * 0.08,
    jaw: face.jaw + look.jaw * 0.3,
    chin: face.chin + look.chin * 0.28,
    square: face.square,
    eyeSize: 1 + look.eyeSize * 0.2,
    eyeSpacing: 1 + look.eyeSpacing * 0.12,
    brows: look.brows,
    browColour: look.browColour,
    noseWidth: 1 + look.noseWidth * 0.3,
    noseLength: 1 + look.noseLength * 0.2,
    noseBridge: 1 + look.noseBridge * 0.5,
    mouthWidth: 1 + look.mouthWidth * 0.2,
    lips: 1 + look.lips * 0.4,
    earSize: 1 + look.earSize * 0.25,
    earsOut: 1 + look.earsOut * 0.6,
    beard: women ? 0 : look.beard,
    moustache: women ? 0 : look.moustache,
    facialHair: look.facialHair,
    glasses: look.glasses ? look.glassesStyle : 0,
    glassesColour: look.glassesColour,
    cap: club(look.cap),
    capTrim: look.cap === 'club' ? kit.shorts : '#f2f3f5',
    watch: look.watch,
    lanyard: club(look.lanyard),
    scarf: club(look.scarf),
    scarfStripe: look.scarf === 'club' ? kit.shorts : '#f2f3f5',
    whistle: look.whistle,
    clipboard: look.clipboard,
    shorts: look.legs === 'shorts',
    trainers: look.footwear === 'trainers',
  };
  const base = {
    libero: false, number: 0, skin: look.skinTone, hair: look.hair, hairStyle: look.hairStyle, trousers: true, women,
    beard: women ? 0 as const : Math.min(2, look.beard) as 0 | 1 | 2, glasses: look.glasses, shoes: look.shoes, eyes: look.eyeColour, details,
  };
  switch (look.outfit) {
    case 'suit':
      return {
        ...base, kit: { shirt: top, shorts: look.trousers, libero: top }, trim: look.shirt, longSleeves: true,
        front: { kind: 'jacket', shirt: look.shirt, tie: look.tie },
      };
    case 'shirt':
      return {
        ...base, kit: { shirt: look.shirt, shorts: look.trousers, libero: look.shirt }, trim: look.shirt, longSleeves: true,
        front: { kind: 'shirt', tie: look.tie },
      };
    case 'jumper':
      return {
        ...base, kit: { shirt: top, shorts: look.trousers, libero: top }, trim: look.shirt, longSleeves: true,
        front: { kind: 'jumper', shirt: look.shirt, tie: look.tie },
      };
    case 'tracksuit':
      return { ...base, kit: { shirt: top, shorts: look.trousers, libero: top }, trim: accent, longSleeves: true, front: { kind: 'zip' } };
    case 'hoodie':
      return { ...base, kit: { shirt: top, shorts: look.trousers, libero: top }, trim: accent, longSleeves: true, front: { kind: 'hoodie' } };
    case 'tee':
      return { ...base, kit: { shirt: top, shorts: look.trousers, libero: top }, trim: accent, front: { kind: 'tee' } };
    case 'kit':
      return { ...base, kit: { shirt: top, shorts: look.trousers, libero: top }, trim: accent, front: { kind: 'jersey' } };
    default:
      return { ...base, kit: { shirt: top, shorts: look.trousers, libero: top }, trim: accent, front: { kind: 'polo' } };
  }
}

const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
const spread = (): number => Math.round((Math.random() * 2 - 1) * 0.7 * 20) / 20;

/** A look picked at random from everything on offer. */
export function randomLook(women: boolean): ManagerLook {
  const outfit = pick(OUTFITS).id;
  const size = usualSize(women);
  const height = Math.round(size.height + (Math.random() * 2 - 1) * 12);
  const hairStyles = HAIR_STYLES[women ? 'women' : 'men'];
  return {
    outfit,
    top: Math.random() < 0.35 || outfit === 'kit' ? 'club' : pick(CLOTH_COLOURS),
    shirt: pick(SHIRT_COLOURS),
    tie: Math.random() < 0.25 ? null : pick(TIE_COLOURS),
    trousers: pick(CLOTH_COLOURS.slice(0, 8)),
    shoes: casual(outfit) ? '#f6f7f9' : pick(SHOE_COLOURS.slice(0, 3)),
    skin: Math.floor(Math.random() * COACH_SKINS.length),
    skinTone: pick(SKIN_TONES),
    hair: pick(HAIR_COLOURS),
    hairStyle: Math.floor(Math.random() * hairStyles.length),
    beard: women ? 0 : pick([0, 0, 1, 2, 3, 4, 5, 6]),
    moustache: women ? 0 : pick([0, 0, 0, 1, 2, 3, 4]),
    glasses: Math.random() < 0.3,
    glassesStyle: 1 + Math.floor(Math.random() * 4),
    glassesColour: pick(FRAME_COLOURS),
    height,
    weight: Math.round((height / 100) ** 2 * (women ? 20 + Math.random() * 8 : 21.5 + Math.random() * 9)),
    build: Math.floor(Math.random() * BUILDS.length),
    faceShape: Math.floor(Math.random() * FACE_SHAPES.length),
    faceWidth: spread(), jaw: spread(), chin: spread(),
    eyeColour: pick(EYE_COLOURS)[0], eyeSize: spread(), eyeSpacing: spread(),
    brows: Math.floor(Math.random() * BROWS.length), browColour: null,
    noseWidth: spread(), noseLength: spread(), noseBridge: spread(),
    mouthWidth: spread(), lips: spread(), earSize: spread(), earsOut: spread(),
    facialHair: null,
    legs: outfit === 'kit' && Math.random() < 0.6 ? 'shorts' : 'trousers',
    footwear: casual(outfit) ? 'trainers' : 'smart',
    cap: Math.random() < 0.15 ? 'club' : null,
    watch: Math.random() < 0.5 ? pick(WATCHES)[0] : null,
    lanyard: Math.random() < 0.25 ? 'club' : null,
    scarf: Math.random() < 0.12 ? 'club' : null,
    whistle: Math.random() < 0.2,
    clipboard: Math.random() < 0.25,
  };
}

/** Changing outfit, what goes with it: dark shoes with smart clothes, trainers with casual ones; a
 *  jacket a suit's colour and a tie with it, unless chosen already. */
export function dressFor(look: ManagerLook, outfit: ManagerLook['outfit']): ManagerLook {
  const smart = (o: ManagerLook['outfit']): boolean => o === 'suit' || o === 'shirt' || o === 'jumper';
  const nowCasual = casual(outfit);
  const wasCasual = casual(look.outfit);
  return {
    ...look,
    outfit,
    top: outfit === 'suit' && look.top === 'club' ? CLOTH_COLOURS[1] : outfit === 'kit' ? 'club' : look.top,
    tie: smart(outfit) && !smart(look.outfit) && look.tie === null ? TIE_COLOURS[0] : look.tie,
    ...(nowCasual !== wasCasual
      ? { footwear: nowCasual ? 'trainers' : 'smart', shoes: nowCasual ? '#f6f7f9' : '#15181e' }
      : {}),
    ...(outfit !== 'kit' && look.legs === 'shorts' && smart(outfit) ? { legs: 'trousers' as const } : {}),
  };
}
