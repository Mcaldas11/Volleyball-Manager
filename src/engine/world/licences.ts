/** The coaching licences, lowest to highest: earned on the Courses page (courses.ts), or held as a career begins (coachBackground.ts). */

/** L2, L1 and Pro are what saves from before the full ladder hold; they kept their places in it. */
export type Licence = 'N1' | 'L2' | 'L1' | 'F1' | 'F2' | 'Pro';

export const LICENCE_ORDER: readonly Licence[] = ['N1', 'L2', 'L1', 'F1', 'F2', 'Pro'];

export const LICENCE_NAMES: Readonly<Record<Licence, string>> = {
  N1: 'National Level I', L2: 'National Level II', L1: 'National Level III',
  F1: 'FIVB Level I', F2: 'FIVB Level II', Pro: 'FIVB Level III',
};
