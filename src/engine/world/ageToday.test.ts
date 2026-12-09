import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateWorld } from './worldGen.ts';
import { ageToday, calendarYear, stubManager } from './world.ts';

test('ages count from today, birthday included, in the second half of a season too', () => {
  const world = generateWorld({ seed: 5, startYear: 2026, scale: 'small', manager: stubManager() });
  const p = world.clubs[0]!.players[0]!;
  // Born 11 May 2006: day of year 130.
  world.players.birthYear[p] = 2006;
  world.players.birthDay[p] = 130;
  // 1 July 2026, the first day of the save.
  assert.equal(calendarYear(world), 2026);
  assert.equal(ageToday(world, p), 20);
  // 1 June 2027: the season still says 2026, the calendar 2027, and he turned 21 in May.
  world.day = 335;
  assert.equal(world.year, 2026);
  assert.equal(calendarYear(world), 2027);
  assert.equal(ageToday(world, p), 21);
  // 1 May 2027: not yet.
  world.day = 304;
  assert.equal(ageToday(world, p), 20);
});
