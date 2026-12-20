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
