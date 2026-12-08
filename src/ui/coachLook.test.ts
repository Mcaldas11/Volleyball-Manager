import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COACH_SKINS, DEFAULT_LOOK, cleanLook, dressFor, figureLook, fullLook, physique, randomLook } from './coachLook.ts';

const kit = { shirt: '#2a5bb8', shorts: '#f2f3f5', libero: '#d7a73f' };

test('the default is a polo in the club colours: short sleeves, the club\'s other colour across the shoulders', () => {
  const look = figureLook(DEFAULT_LOOK, kit, false);
  assert.equal(look.kit.shirt, kit.shirt);
  assert.equal(look.trim, kit.shorts);
  assert.equal(look.longSleeves, undefined);
  assert.equal(look.front?.kind, 'polo');
  assert.equal(look.number, 0, 'no number on a coach');
  assert.equal(look.trousers, true);
});

test('a suit: the jacket in its colour, long sleeves, the shirt and tie at the front, the chosen shoes', () => {
  const look = figureLook({ ...DEFAULT_LOOK, outfit: 'suit', top: '#22324f', shirt: '#cfe0f2', tie: '#9b1f2e', shoes: '#4a2e1a', skin: 5, beard: 2, glasses: true }, kit, false);
  assert.equal(look.kit.shirt, '#22324f');
  assert.equal(look.longSleeves, true);
  assert.deepEqual(look.front, { kind: 'jacket', shirt: '#cfe0f2', tie: '#9b1f2e' });
  assert.equal(look.trim, '#cfe0f2', 'the shirt collar at the neck');
  assert.equal(look.shoes, '#4a2e1a');
  assert.equal(look.skin, COACH_SKINS[5]);
  assert.equal(look.beard, 2);
  assert.equal(look.glasses, true);
});

test('a shirt and tie is the shirt itself; a tracksuit zips up; a woman has no beard', () => {
  const shirt = figureLook({ ...DEFAULT_LOOK, outfit: 'shirt', shirt: '#f4d7dc', tie: null }, kit, false);
  assert.equal(shirt.kit.shirt, '#f4d7dc');
  assert.deepEqual(shirt.front, { kind: 'shirt', tie: null });
  const track = figureLook({ ...DEFAULT_LOOK, outfit: 'tracksuit', top: 'club' }, kit, true);
  assert.equal(track.front?.kind, 'zip');
  assert.equal(track.longSleeves, true);
  assert.equal(track.women, true);
  assert.equal(figureLook({ ...DEFAULT_LOOK, beard: 2 }, kit, true).beard, 0);
});

test('a look from an old save fills in the rest: the usual height and weight, the old skin, nothing worn', () => {
  const old = { ...DEFAULT_LOOK, skin: 4, outfit: 'tracksuit' as const };
  const man = fullLook(old, false);
  assert.equal(man.height, 182);
  assert.equal(man.weight, 80);
  assert.equal(man.build, 1);
  assert.equal(man.skinTone, COACH_SKINS[4]);
  assert.equal(man.footwear, 'trainers', 'trainers with a tracksuit');
  assert.equal(man.legs, 'trousers');
  assert.equal(man.cap, null);
  assert.equal(man.whistle, false);
  assert.equal(fullLook(DEFAULT_LOOK, false).footwear, 'smart');
  const woman = fullLook(old, true);
  assert.equal(woman.height, 170);
  assert.equal(woman.weight, 64);
});

test('a broken look is put right: out of range numbers kept in range, bad colours replaced', () => {
  const look = fullLook({ ...DEFAULT_LOOK, height: 400, weight: -3, jaw: 9, hair: 'red', beard: 99, cap: 'blue' } as never, false);
  assert.equal(look.height, 210);
  assert.equal(look.weight, 45);
  assert.equal(look.jaw, 1);
  assert.equal(look.hair, DEFAULT_LOOK.hair);
  assert.equal(look.beard, 6);
  assert.equal(look.cap, null);
});

test('cleaning a kept look keeps only the fields that were kept', () => {
  const old = cleanLook({ ...DEFAULT_LOOK });
  assert.ok(old);
  assert.equal('height' in old, false);
  assert.equal('cap' in old, false);
  const kept = cleanLook({ ...DEFAULT_LOOK, height: 195, cap: 'club', whistle: true });
  assert.equal(kept?.height, 195);
  assert.equal(kept?.cap, 'club');
  assert.equal(kept?.whistle, true);
  assert.equal(cleanLook(null), undefined);
  assert.equal(cleanLook('look'), undefined);
});

test('heavier is broader with a belly; taller stands taller; athletic has the shoulders', () => {
  const usual = physique(182, 80, 1, false);
  const heavy = physique(182, 120, 1, false);
  assert.ok(heavy.girth > usual.girth);
  assert.ok(heavy.belly > usual.belly);
  assert.equal(usual.belly, 0);
  assert.ok(physique(200, 80, 1, false).stature > usual.stature);
  assert.ok(physique(182, 80, 2, false).shoulders > usual.shoulders);
  assert.ok(physique(182, 60, 1, false).girth < usual.girth);
});

test('what he wears reaches the figure: shorts, trainers, a club cap and scarf in the club colours', () => {
  const look = figureLook({ ...DEFAULT_LOOK, outfit: 'kit', legs: 'shorts', footwear: 'trainers', cap: 'club', scarf: 'club', watch: '#d4af37', glasses: true, glassesStyle: 4, moustache: 2, beard: 5 }, kit, false);
  const d = look.details!;
  assert.equal(look.front?.kind, 'jersey');
  assert.equal(d.shorts, true);
  assert.equal(d.trainers, true);
  assert.equal(d.cap, kit.shirt);
  assert.equal(d.capTrim, kit.shorts);
  assert.equal(d.scarf, kit.shirt);
  assert.equal(d.watch, '#d4af37');
  assert.equal(d.glasses, 4);
  assert.equal(d.moustache, 2);
  assert.equal(d.beard, 5);
  assert.equal(look.beard, 2, 'the plain figure only knows three beards');
  const none = figureLook({ ...DEFAULT_LOOK, glassesStyle: 3 }, kit, false).details!;
  assert.equal(none.glasses, 0, 'a style chosen but the glasses off');
});

test('changing outfit brings what goes with it; a random look is always a whole, valid one', () => {
  const suit = dressFor(DEFAULT_LOOK, 'suit');
  assert.notEqual(suit.top, 'club');
  assert.ok(suit.tie);
  assert.equal(dressFor(suit, 'tracksuit').footwear, 'trainers');
  assert.equal(dressFor({ ...DEFAULT_LOOK, outfit: 'kit', legs: 'shorts' }, 'suit').legs, 'trousers');
  for (let i = 0; i < 50; i++) {
    for (const women of [false, true]) {
      const r = randomLook(women);
      assert.deepEqual(cleanLook(r), r, 'nothing in a random look needs putting right');
      if (women) assert.equal(r.beard, 0);
    }
  }
});
