import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { makeEncounter } from '../src/encounters.ts';
import { applyGear, type GearItem } from '../src/gear.ts';
import { countSetPieces, setBonuses, withSetBonuses } from '../src/sets.ts';
import { simulate, simulateLog } from '../src/sim.ts';
import { computeStats } from '../src/stats.ts';
import type { Profile } from '../src/types.ts';

const raid = JSON.parse(readFileSync(new URL('../profiles/orc-lvl60-raid.json', import.meta.url), 'utf8')) as Profile;
const boss = makeEncounter('raidboss', 60, 3);

// The Five Thunders (wowsims ItemSetTheFiveThundersReissue, Set 1679)
const FIVE_THUNDERS = [227017, 227018, 227019, 227021, 227022, 227023, 227024];

test('Set-Teile werden je Item-ID gezählt, doppelte IDs nur einmal', () => {
  assert.deepEqual(countSetPieces([...FIVE_THUNDERS.slice(0, 6), 227017, 19323, undefined]), { 1679: 6 });
});

test('The Five Thunders: 3P Mana/5, 4P The Furious Storm (1 PPM, weißer Schlag + Zauber mit Mana), 6P Zaubermacht', () => {
  const r = setBonuses({ 1679: 6 });
  assert.equal(r.stats.mp5, 8);
  assert.equal(r.stats.spellPower, 23);
  assert.equal(r.procBuffs.length, 1);
  const fs = r.procBuffs[0];
  assert.deepEqual(fs.stats, { spellPower: 65 });
  assert.equal(fs.duration, 10);
  assert.equal(fs.ppm, 1);
  assert.deepEqual([...fs.on!].sort(), ['cast', 'white']);
  assert.deepEqual(r.unmodeled, []);
  // 3 Teile: nur Mana/5
  const three = setBonuses({ 1679: 3 });
  assert.deepEqual(three.stats, { mp5: 8 });
  assert.equal(three.procBuffs.length, 0);
});

test('The Spiritcaller\'s Rage: Tempo, AP, AP gegen Elementare, Stormstrike −0,5 s', () => {
  const r = setBonuses({ 2110: 5 });
  assert.equal(r.stats.haste, 1);
  assert.equal(r.stats.ap, 24);
  // Zaubertempo steckt schon im normalen Tempo und darf nicht ein zweites Mal zählen
  assert.deepEqual(r.mods, { stormstrikeCd: -0.5 });
  assert.ok(r.conditional.some((c) => c.creature === 'elemental' && c.stats.ap === 36));
  const four = setBonuses({ 2110: 4 });
  assert.equal(four.mods.stormstrikeCd, undefined);
});

test('Bloodmail Regalia: 3P Blutung 70 über 10 s, 10,7 % je weißem Schlag und Windfury-Weapon-Treffer', () => {
  const r = setBonuses({ 123: 5 });
  assert.equal(r.stats.ap, 10);
  assert.equal(r.stats.crit, 1.5);
  assert.equal(r.procs.length, 1);
  const p = r.procs[0];
  assert.equal(p.kind, 'dot');
  assert.equal(p.min, 70);
  assert.equal(p.duration, 10);
  assert.equal(p.chance, 0.107);
  assert.deepEqual(p.on, ['white', 'wfWeapon']);
});

test('Sets ohne hinterlegte Boni werden als nicht simuliert gemeldet', () => {
  const r = setBonuses({ 441: 3 });
  assert.equal(r.unmodeled.length, 1);
  assert.match(r.unmodeled[0], /nicht hinterlegt/);
});

test('withSetBonuses rechnet feste Werte ins Gear und entfernt itemSets', () => {
  const p = withSetBonuses({ ...raid, itemSets: { 1679: 6 } });
  assert.equal(p.itemSets, undefined);
  assert.equal(p.gear.spellPower, (raid.gear.spellPower ?? 0) + 23);
  assert.equal(p.procBuffs?.length, 1);
  // Werte aus computeStats: einmal eingerechnet, nicht doppelt
  const a = computeStats({ ...raid, itemSets: { 1679: 6 } }).stats;
  const b = computeStats(raid).stats;
  assert.equal(Math.round(a.spNature - b.spNature), 23);
});

test('Spiritcaller 5P: Stormstrike öfter, mehr DPS', () => {
  const p = { ...raid, talents: { ...raid.talents } };
  const count = (prof: Profile) => simulateLog(prof, boss, 3).log.filter((e) => e.type === 'cast' && e.name === 'stormstrike').length;
  assert.ok(count({ ...p, itemSets: { 2110: 5 } }) > count({ ...p, itemSets: { 2110: 4 } }));
});

test('The Furious Storm erhöht die DPS und löst auch ohne Zauber über weiße Schläge aus', () => {
  const with4 = simulate({ ...raid, itemSets: { 1679: 4 } }, boss, 3000, 11).dps;
  const with3 = simulate({ ...raid, itemSets: { 1679: 3 } }, boss, 3000, 11).dps;
  assert.ok(with4 > with3, `${with4} > ${with3}`);
  const log = simulateLog({ ...raid, itemSets: { 1679: 4 }, rotation: ['stormstrike'] }, boss, 5).log;
  assert.ok(log.some((e) => e.name === 'procBuff'));
});

test('applyGear zählt Set-Teile aus den Item-IDs', () => {
  const piece = (id: number, kind: GearItem['kind']): GearItem => ({ key: String(id), itemId: String(id), name: String(id), kind, stats: {}, where: 'manual', unmodeled: [] });
  const p = applyGear(raid, { shoulder: piece(227019, 'shoulder'), chest: piece(227024, 'chest'), wrist: piece(227017, 'wrist'), hands: piece(227022, 'hands') });
  assert.deepEqual(p.itemSets, { 1679: 4 });
  const q = applyGear(raid, { shoulder: piece(227019, 'shoulder') });
  assert.equal(q.itemSets, undefined);
});
