/** Werte aus Mikes Kampflog vom 2026-12-20 (Level 60, Hyjal, erweitertes Kampflog) */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { estimateArmor, estimateHealth } from '../src/data/mobs.ts';
import { SPELLS } from '../src/data/shaman.ts';
import { importExport } from '../src/import.ts';
import { simulate } from '../src/sim.ts';
import { makeEncounter } from '../src/encounters.ts';

const mike = () => importExport(readFileSync(new URL('./fixtures/export-troll-52-v2.json', import.meta.url), 'utf8')).profile;

test('Mob-Rüstung und -Leben ab 56 wie im Kampflog', () => {
  assert.equal(estimateArmor(56, 'mob'), 3348);
  assert.equal(estimateArmor(57, 'mob'), 3403); // gemessen 3402
  assert.equal(estimateArmor(59, 'mob'), 3512);
  assert.equal(estimateArmor(61, 'mob'), 3622);
  assert.equal(estimateArmor(63, 'boss'), 3732); // Classic-Raidboss 3731
  assert.equal(estimateHealth(56, 'mob'), 4694);
  assert.equal(estimateHealth(57, 'mob'), 4894); // gemessen 4886
  // unter 56 stetig angeschlossen und steigend
  assert.ok(estimateArmor(55, 'mob') < 3348 && estimateArmor(55, 'mob') > 3200);
  assert.ok(estimateHealth(55, 'mob') < 4694 && estimateHealth(55, 'mob') > 4400);
});

test('Lightning Shield: 3,3 s interne Abklingzeit', () => {
  assert.equal(SPELLS.lightningShield.internalCooldown, 3.3);
});

test('Improved Stormstrike: Ausweichen/Parieren setzt Stormstrike zurück', () => {
  const p = mike();
  assert.equal(p.talents.improvedStormstrike, 2);
  const enc = { ...makeEncounter('mob', 52, 0), targetHealth: undefined, duration: 300 };
  const none = simulate({ ...p, avoidance: { dodge: 0, parry: 0 } }, enc, 200, 4);
  const lots = simulate({ ...p, avoidance: { dodge: 7.5, parry: 7.5 } }, enc, 200, 4);
  const ss = (r: typeof none) => r.bySource['Stormstrike'].count;
  assert.ok(ss(lots) > ss(none) * 1.1, `SS ${ss(none)} -> ${ss(lots)}`);
});

test('Export Level 60: Ausweichen/Parieren übernommen, Lightning Shield wie im Tooltip (210)', () => {
  const p = importExport(readFileSync(new URL('./fixtures/export-troll-60-2026-12-20.json', import.meta.url), 'utf8')).profile;
  assert.deepEqual(p.avoidance, { dodge: 5.1468, parry: 4.84 });
  assert.equal(p.level, 60);
  const ls = SPELLS.lightningShield;
  assert.equal(Math.round(ls.ranks[6].dmg + ls.coeff * 120), 210);
});

test('Lightning Bolt und Earth Shock ergeben die Tooltips von Level 60 (120 Zauberschaden, Concussion 5/5)', () => {
  const tip = (min: number, max: number, coeff: number, mult: number) => [Math.round((min + coeff * 120) * mult), Math.round((max + coeff * 120) * mult)];
  const lb = SPELLS.lightningBolt.ranks[9];
  assert.deepEqual(tip(lb.min, lb.max, lb.cast / 3.5, 1.05), [449, 490]);
  // drei Maelstrom-Stapel (Rang 5: +15 % je Stapel, multiplikativ): Tooltip 651-710
  const mw3 = tip(lb.min, lb.max, lb.cast / 3.5, 1.05 * 1.45);
  assert.ok(Math.abs(mw3[0] - 651) <= 1 && Math.abs(mw3[1] - 710) <= 1, String(mw3));
  const es = SPELLS.earthShock.ranks[6];
  assert.deepEqual(tip(es.min, es.max, SPELLS.earthShock.coeff, 1.05), [591, 621]);
});

test('Flame Shock und Fire Nova ergeben die Tooltips von Level 60 (Call of Flame 3/3, Trial by Fire 2/2)', () => {
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 1, `${a} statt ${b}`);
  const fs = SPELLS.flameShock;
  const r5 = fs.ranks[4];
  near((r5.min + fs.coeff * 120) * 1.15, 321);
  near((r5.dot + fs.dotCoeff * 120) * (21 / 12) * 1.15, 611);
  const fn = SPELLS.fireNova;
  const n5 = fn.ranks[4];
  near((n5.min + fn.coeff * 120) * 1.15 * 1.2, 344);
  near((n5.max + fn.coeff * 120) * 1.15 * 1.2, 381);
});

test('Call of Flame verlängert Flame Shock, Trial by Fire verkürzt Fire Nova', () => {
  const p = mike();
  const enc = { ...makeEncounter('boss', 52, 0), targetHealth: undefined, duration: 300 };
  const rot = { rotation: ['flameShock'] };
  const ticksPerCast = (cof: number) => {
    const r = simulate({ ...p, ...rot, talents: { ...p.talents, callOfFlame: cof } }, enc, 50, 3);
    return r.bySource['Flame Shock (DoT)'].count / (r.bySource['Flame Shock'].count + r.bySource['Flame Shock'].misses);
  };
  // 12 s = 4 Ticks, mit Call of Flame 3/3 21 s = 7 Ticks je Flame Shock
  assert.ok(Math.abs(ticksPerCast(0) - 4) < 0.3 && Math.abs(ticksPerCast(3) - 7) < 0.4, `${ticksPerCast(0)} / ${ticksPerCast(3)}`);
  // Trial by Fire 2/2: 6 s statt 10 s Abklingzeit
  const novas = (tbf: number) => simulate({ ...p, rotation: ['searingTotem', 'fireNova'], talents: { ...p.talents, trialByFire: tbf } }, { ...enc, duration: 40 }, 30, 3).bySource['Fire Nova'].count;
  assert.ok(novas(2) > novas(0) * 1.4, `${novas(0)} -> ${novas(2)}`);
});
