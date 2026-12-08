import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestByAbility, computeCurrentAbility } from './ability.ts';
import { ATTR_COUNT } from './attributes.ts';
import { PlayerStore } from './players.ts';

test('the best by ability: what sorting them all would give, ties in the order they came', () => {
  let seed = 7;
  const random = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let t = 0; t < 500; t++) {
    // Now and then only a few levels, so that many are level on the cut.
    const levels = t % 3 === 0 ? 4 : 2000;
    const ability = Uint16Array.from({ length: 300 }, () => Math.floor(random() * levels));
    const players = [...ability.keys()].filter(() => random() < 0.7);
    for (const limit of [0, 1, 10, 150, 400]) {
      const sorted = [...players].sort((a, b) => ability[b] - ability[a]).slice(0, limit);
      assert.deepEqual(bestByAbility(players, ability, limit), sorted);
    }
  }
  assert.deepEqual(bestByAbility([], new Uint16Array(0), 5), []);
});

test('every attribute at 20 is a 2000 at any position, however short his reach', () => {
  const store = new PlayerStore(1);
  store.attrs.fill(20, 0, ATTR_COUNT);
  for (let pos = 0; pos < 5; pos++) {
    store.position[0] = pos;
    for (const reach of [280, 320, 360]) {
      store.spikeReachCm[0] = reach;
      assert.equal(computeCurrentAbility(store, 0), 2000);
    }
  }
  // Below the top, reach still counts: the same player a little short of 20 is better reaching higher.
  store.attrs.fill(15, 0, ATTR_COUNT);
  store.position[0] = 3;
  store.spikeReachCm[0] = 320;
  const low = computeCurrentAbility(store, 0);
  store.spikeReachCm[0] = 360;
  assert.ok(computeCurrentAbility(store, 0) > low + 100);
});
