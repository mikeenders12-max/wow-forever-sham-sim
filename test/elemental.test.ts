import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { makeEncounter } from '../src/encounters.ts';
import { EleFight } from '../src/elemental.ts';
import { SPELLS, rankDamage } from '../src/data/shaman.ts';
import { simulate, spellCritMult } from '../src/sim.ts';
import { computeStats, rankAt } from '../src/stats.ts';
import type { Profile } from '../src/types.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../profiles/${f}`, import.meta.url), 'utf8')) as Profile;

test('Spieldaten + Zauberschaden ergeben Mikes Tooltips (Level 52, 76 Zauberschaden)', () => {
  const sp = 76;
  const es = rankDamage(rankAt(SPELLS.earthShock.ranks, 52, 6)!, 52);
  assert.equal(Math.round(es.min + 0.386 * sp), 407);
  assert.equal(Math.round(es.max + 0.386 * sp), 430);
  const lb = rankDamage(rankAt(SPELLS.lightningBolt.ranks, 52, 9)!, 52);
  assert.ok(Math.abs(lb.min + 0.714 * sp - 335) <= 1, `LB min ${lb.min + 0.714 * sp}`);
  assert.ok(Math.abs(lb.max + 0.714 * sp - 370) <= 1, `LB max ${lb.max + 0.714 * sp}`);
  // Mikes Profil: 30 % von 167 Int + 26 Zauberschaden von Items = 76
  assert.equal(Math.round(computeStats(load('mike-troll-52.json')).stats.spNature), 76);
});

test('Elemental Fury 5/5 verdoppelt Zauberkrits', () => {
  assert.equal(spellCritMult(0), 1.5);
  assert.equal(spellCritMult(5), 2.0);
});

test('Elementar: Call of Thunder halbiert LB/CL-Kosten, Convection -10 %', () => {
  const p = load('lvl60-ele-prebis.json');
  const f = new EleFight(p, makeEncounter('raidboss', 60), 1);
  assert.equal(f.boltCost(220, 'lightningBolt'), 220 * 0.9 * 0.5);
  assert.equal(f.boltCost(495, 'chainLightning'), 495 * 0.9 * 0.5);
});

test('Elementar: Überladung ~30 % der gelandeten Blitze, Lightning Mastery alle 2 min', () => {
  const p = load('lvl60-ele-prebis.json');
  const r = simulate({ ...p, ele: { clMinMana: 1.01, lmSpell: 'lightningBolt' } }, { ...makeEncounter('raidboss', 60), duration: 300 }, 300, 3);
  const lb = r.bySource['Lightning Bolt'];
  const ol = r.bySource['Lightning Bolt (Überladung)'];
  const landed = lb.count - lb.misses;
  assert.ok(Math.abs(ol.count / landed - 0.3) < 0.02, `Überladungsrate ${ol.count / landed}`);
  assert.ok(r.dps > 500 && r.dps < 1000, `DPS ${r.dps}`);
  assert.equal(r.bySource['Chain Lightning'], undefined);
});

test('Elementar: Curse of the Elements hebt Level-Resistenz auf und gibt +10 %', () => {
  const p = load('lvl60-ele-prebis.json');
  const enc = { ...makeEncounter('raidboss', 60), duration: 180 };
  const a = simulate(p, enc, 400, 5).dps;
  const b = simulate(p, { ...enc, curseOfElements: true }, 400, 5).dps;
  // 1,1 / 0,94 ≈ +17 % auf Direktschaden, DoT nur +10 %
  assert.ok(b / a > 1.13 && b / a < 1.18, `Verhältnis ${b / a}`);
});
