import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { armorReduction, attackTable, spellHitChance } from '../src/combat.ts';
import { makeEncounter } from '../src/encounters.ts';
import { availableAbilities, simulate } from '../src/sim.ts';
import { computeStats, rockbiterAp } from '../src/stats.ts';
import type { Profile } from '../src/types.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../profiles/${f}`, import.meta.url), 'utf8')) as Profile;

test('Treffertabelle gegen +3-Boss entspricht Classic-Werten', () => {
  const t = attackTable({ attackerLevel: 60, targetLevel: 63, hitPct: 0, critPct: 20, expertise: 0, behind: true, white: true });
  assert.ok(Math.abs(t.miss - 0.08) < 1e-9);
  assert.ok(Math.abs(t.dodge - 0.065) < 1e-9);
  assert.equal(t.parry, 0);
  assert.ok(Math.abs(t.glance - 0.4) < 1e-9);
  assert.ok(Math.abs(t.glanceFactor - 0.65) < 1e-9);
});

test('Gleiches Level: kaum Streifschläge, von vorne Parry möglich', () => {
  const t = attackTable({ attackerLevel: 20, targetLevel: 20, hitPct: 0, critPct: 5, expertise: 0, behind: false, white: true });
  assert.ok(Math.abs(t.glance - 0.1) < 1e-9);
  assert.ok(t.parry > 0);
});

test('Rüstung und Zaubertreffer', () => {
  assert.ok(Math.abs(armorReduction(3731, 60) - 3731 / (3731 + 5882.5)) < 1e-9);
  assert.ok(Math.abs(spellHitChance(60, 63, 0) - 0.83) < 1e-9);
  assert.ok(Math.abs(spellHitChance(30, 30, 0) - 0.96) < 1e-9);
});

test('Rockbiter wächst innerhalb des Rangs (Spielerangaben Rang 4-6)', () => {
  assert.equal(rockbiterAp(24), 129);
  assert.equal(rockbiterAp(32), 193);
  assert.equal(rockbiterAp(34), 211);
  assert.equal(rockbiterAp(44), 393);
});

test('Talentvalidierung erkennt fehlende Baumpunkte und zu viele Punkte', () => {
  const p = load('orc-lvl25-2h.json');
  const { warnings } = computeStats({ ...p, talents: { stormstrike: 1 } });
  assert.ok(warnings.some((w) => w.includes('Stormstrike braucht 16')));
  const w2 = computeStats({ ...p, level: 12, talents: { thunderingStrikes: 5 } }).warnings;
  assert.ok(w2.some((w) => w.includes('nur 3')));
});

test('Fähigkeiten hängen am Level', () => {
  const p = load('orc-lvl25-2h.json');
  const low = availableAbilities({ ...p, level: 6, talents: {} });
  assert.ok(low.includes('earthShock'));
  assert.ok(!low.includes('flameShock'));
  assert.ok(!low.includes('stormstrike'));
});

test('Sim ist deterministisch und tötet normale Mobs', () => {
  const p = load('orc-lvl25-2h.json');
  const enc = makeEncounter('mob', p.level);
  const a = simulate(p, enc, 200, 5);
  const b = simulate(p, enc, 200, 5);
  assert.equal(a.dps, b.dps);
  assert.equal(a.killRate, 1);
  assert.ok(a.dps > 20 && a.dps < 500);
});

test('Mehr Stärke bringt mehr DPS (gleiche Seeds)', () => {
  const p = load('orc-lvl60-raid.json');
  const enc = makeEncounter('raidboss', 60);
  const a = simulate(p, enc, 300, 1).dps;
  const b = simulate({ ...p, gear: { ...p.gear, str: (p.gear.str ?? 0) + 50 } }, enc, 300, 1).dps;
  assert.ok(b > a);
});

test('Level-60-Beispielprofil ist gültig', () => {
  assert.deepEqual(computeStats(load('orc-lvl60-raid.json')).warnings, []);
});

test('Addon-Export wird in ein Profil umgewandelt', async () => {
  const { importExport } = await import('../src/import.ts');
  const json = JSON.stringify({
    level: 34, race: 'Orc', class: 'SHAMAN',
    stats: { str: { base: 60, total: 85 }, agi: { base: 35, total: 40 }, sta: { base: 60, total: 80 }, int: { base: 55, total: 62 }, spi: { base: 60, total: 60 } },
    attackPower: { base: 200, pos: 0, neg: 0 },
    gear: { mainHand: { tooltip: ['Rockhide Strongarm', 'Two-Hand | Mace', '61 - 92 Damage | Speed 3.30'] } },
    talents: [{ name: 'Enhancement', talents: [{ name: 'Thundering Strikes', rank: 5 }, { name: 'Brand New Talent', rank: 1 }] }],
    spells: [{ name: 'Rockbiter Weapon', rank: 'Rank 5', tooltip: ['Rockbiter Weapon', 'Increases attack power by 211.'] }],
  });
  const r = importExport(json);
  assert.equal(r.profile.level, 34);
  assert.equal(r.profile.race, 'orc');
  assert.equal(r.profile.gear.str, 25);
  assert.equal(r.profile.baseStats?.str, 60);
  assert.deepEqual(r.profile.weapon, { min: 61, max: 92, speed: 3.3, twoHand: true, type: 'mace' });
  assert.equal(r.profile.talents.thunderingStrikes, 5);
  assert.ok(r.warnings.some((w) => w.includes('Brand New Talent')));
  assert.equal(r.spellTooltips[0].text, 'Rockbiter Weapon / Increases attack power by 211.');
});
