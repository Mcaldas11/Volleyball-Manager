/**
 * The manager profile kept in this browser, made from the main menu: who you are — name, date of
 * birth, nation — and how you look on the touchline. It stands on the menu, and every new career
 * starts from it: filled in already, or, by a quick start, taken as it is.
 */

import { cleanBackground } from '../engine/world/coachBackground.ts';
import { NATIONS } from '../engine/world/nations.ts';
import type { ManagerProfile } from '../engine/world/world.ts';
import { cleanLook } from './coachLook.ts';

const KEY = 'vm.managerProfile';


export function loadManagerProfile(): ManagerProfile | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw === null) return null;
    const v = JSON.parse(raw) as Partial<ManagerProfile>;
    if (typeof v.firstName !== 'string' || typeof v.lastName !== 'string' || v.firstName.trim() === '' || v.lastName.trim() === '') return null;
    return {
      firstName: v.firstName,
      lastName: v.lastName,
      birthYear: Number.isInteger(v.birthYear) ? v.birthYear! : 1985,
      birthDay: Number.isInteger(v.birthDay) ? Math.max(0, Math.min(364, v.birthDay!)) : 0,
      gender: v.gender === 'female' ? 'female' : 'male',
      nation: Number.isInteger(v.nation) && v.nation! >= 0 && v.nation! < NATIONS.length ? v.nation! : 0,
      background: cleanBackground(v.background) ?? undefined,
      look: cleanLook(v.look),
      portrait: typeof v.portrait === 'string' && v.portrait.startsWith('data:image/') ? v.portrait : undefined,
    };
  } catch {
    return null;
  }
}

export function saveManagerProfile(p: ManagerProfile): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Storage full or blocked: it lasts as long as the page.
  }
}
