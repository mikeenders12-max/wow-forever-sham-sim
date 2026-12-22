/** Werte aus Mikes Kampflog vom 2026-12-20 (Level 60, Hyjal, erweitertes Kampflog) */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { estimateArmor, estimateHealth } from '../src/data/mobs.ts';
import { SPELLS, rankDamage } from '../src/data/shaman.ts';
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

test('Lightning Shield: interne Abklingzeit passt zum Kampflog (3,16 s nein, 3,47 s ja; Spieldaten 3,5 s)', () => {
  assert.ok(SPELLS.lightningShield.internalCooldown > 3.16 && SPELLS.lightningShield.internalCooldown <= 3.6);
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

test('Export Level 60: Ausweichen/Parieren übernommen', () => {
  const p = importExport(readFileSync(new URL('./fixtures/export-troll-60-2026-12-20.json', import.meta.url), 'utf8')).profile;
  assert.deepEqual(p.avoidance, { dodge: 5.1468, parry: 4.84 });
  assert.equal(p.level, 60);
});

test('Spieldaten ergeben Mikes Tooltips auf Level 60 (120 Zauberschaden, Concussion, Call of Flame, Trial by Fire)', () => {
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 1, `${a} statt ${b}`);
  const tip = (r: Parameters<typeof rankDamage>[0], coeff: number, mult: number) => {
    const d = rankDamage(r, 60);
    return [(d.min + coeff * 120) * mult, (d.max + coeff * 120) * mult];
  };
  const lb = tip(SPELLS.lightningBolt.ranks[9], SPELLS.lightningBolt.coeff, 1.05);
  near(lb[0], 449); near(lb[1], 490);
  // drei Maelstrom-Stapel (+15 % je Stapel, multiplikativ): 651-710
  near(lb[0] * 1.45, 651); near(lb[1] * 1.45, 710);
  const es = tip(SPELLS.earthShock.ranks[6], SPELLS.earthShock.coeff, 1.05);
  near(es[0], 591); near(es[1], 621);
  near(tip(SPELLS.flameShock.ranks[4], SPELLS.flameShock.coeff, 1.15)[0], 321);
  const fn = tip(SPELLS.fireNova.blast[4], SPELLS.fireNova.coeff, 1.15 * 1.2);
  near(fn[0], 344); near(fn[1], 381);
  near(tip(SPELLS.lightningShield.orb[6], SPELLS.lightningShield.coeff, 1)[0], 210);
});
