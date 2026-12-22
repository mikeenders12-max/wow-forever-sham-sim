/** Tests aus der Code-Prüfung 2026-12-05 (Fehler, die gefunden und behoben wurden) */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { armorReduction, levelResistReduction } from '../src/combat.ts';
import { resolveBuff } from '../src/data/buffs.ts';
import { importExport } from '../src/import.ts';
import { simulate } from '../src/sim.ts';
import { computeStats } from '../src/stats.ts';
import { makeEncounter } from '../src/encounters.ts';
import type { Profile } from '../src/types.ts';

const mike = () => importExport(readFileSync(new URL('./fixtures/export-troll-52-v2.json', import.meta.url), 'utf8')).profile;

test('Rüstung auf Level 60 mit Classic-Konstante 5500 (nicht TBC 5882,5)', () => {
  assert.ok(Math.abs(armorReduction(3731, 60) - 3731 / (3731 + 5500)) < 1e-12);
  assert.ok(Math.abs(armorReduction(2000, 52) - 2000 / (2000 + 400 + 85 * 52)) < 1e-12);
});

test('Trueshot Aura hat Ränge (50/75/100 AP)', () => {
  assert.equal(resolveBuff('trueshotAura', 45).def?.stats?.ap, 50);
  assert.equal(resolveBuff('trueshotAura', 52).def?.stats?.ap, 75);
  assert.equal(resolveBuff('trueshotAura', 60).def?.stats?.ap, 100);
});

test('Eigene Totems: höchstens der gelernte Rang aus dem Zauberbuch', () => {
  const p = mike();
  assert.equal(p.knownRanks?.strengthOfEarth, 3);
  const withSoe: Profile = { ...p, buffs: ['strengthOfEarth'] };
  const s = computeStats(withSoe).stats.str - computeStats({ ...p, buffs: [] }).stats.str;
  assert.equal(s, 25); // R3 laut Tooltip, nicht R4
  // ohne Zauberbuch-Info: Rang nach Level
  const noKr: Profile = { ...withSoe, knownRanks: undefined };
  assert.equal(computeStats(noKr).stats.str - computeStats({ ...noKr, buffs: [] }).stats.str, 43);
});

test('Int wird nach Ancestral Knowledge gerundet: Mana wie im Spiel (3548)', () => {
  const s = computeStats(mike()).stats;
  assert.equal(s.int, 167);
  assert.equal(s.maxMana, 3548);
});

test('Benutzen-Schaden nur bei Abklingzeit, nicht öfter', () => {
  const p = mike();
  const prof: Profile = { ...p, weapon: { ...p.weapon, procs: [{ text: 'Use: Blitz', kind: 'direct', school: 'nature', min: 100, max: 100, ppm: 60 / 120, use: true }] } };
  const enc = { ...makeEncounter('boss', 52, 0), targetHealth: undefined, duration: 300 };
  const r = simulate(prof, enc, 200, 1);
  const uses = (r.bySource['Benutzen (nature)']?.count ?? 0);
  // 300 s Kampf, 120 s Abklingzeit: bei 0, 120, 240 s = 3 Mal
  assert.ok(Math.abs(uses - 3) < 1e-9, `Benutzungen ${uses}`);
});

test('Proc-Buffs werden im Kampf gewürfelt (Tempo-Proc bringt mehr Schläge)', () => {
  const p = mike();
  const enc = { ...makeEncounter('boss', 52, 0), targetHealth: undefined, duration: 120 };
  const base = simulate(p, enc, 300, 2);
  const withProc = simulate({ ...p, procBuffs: [{ text: 'Chance on hit: +20 % Tempo', stats: { haste: 20 }, duration: 10, ppm: 2 }] }, enc, 300, 2);
  assert.ok(withProc.bySource['Nahkampf'].count > base.bySource['Nahkampf'].count * 1.04);
});

test('Level-Resistenz: Boss +3 auf 60 mindert Zauber um 6 %, gleiches Level gar nicht', () => {
  assert.ok(Math.abs(levelResistReduction(60, 63) - 0.06) < 1e-12);
  assert.equal(levelResistReduction(52, 52), 0);
  assert.equal(levelResistReduction(52, 50), 0);
});
