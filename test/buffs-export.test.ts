/** Export mit aktiven Buffs: Grund- und Gear-Werte bleiben gleich, Buffs werden erkannt und gegengeprüft */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { importExport } from '../src/import.ts';
import { detectBuffs } from '../src/exportBuffs.ts';

const raw = readFileSync(new URL('./fixtures/export-troll-52-v4.json', import.meta.url), 'utf8').replace(/[\u0000-\u001f]/g, ' ');

/** Simuliert einen Export mit Strength of Earth R3, Elixir of the Mongoose und Rockbiter auf der Waffe */
function buffed(extraAura?: { name: string; ap: number }) {
  const d = JSON.parse(raw);
  d.auras = [...d.auras, { name: 'Strength of Earth', spellID: 8161 }, { name: 'Elixir of the Mongoose', spellID: 17538 }];
  d.stats.str = { base: 156, total: 156, pos: 79, neg: 0 };
  d.stats.agi = { base: 117, total: 117, pos: 69, neg: 0 };
  d.attackPower.pos += 426 + 50; // Rockbiter R5 mit Elemental Weapons, 25 Stärke
  d.meleeCrit += 25 / 18 + 2;
  d.gear.mainHand.tooltip.splice(5, 0, 'Rockbiter 5 (60 min)');
  d.weaponEnchant = { hasMain: true, mainId: 1663 };
  if (extraAura) { d.auras.push({ name: extraAura.name }); d.attackPower.pos += extraAura.ap; }
  return JSON.stringify(d);
}

test('Export mit Buffs ergibt dieselben Grund- und Gear-Werte wie ohne', () => {
  const plain = importExport(raw);
  const withBuffs = importExport(buffed());
  assert.deepEqual(withBuffs.profile.baseStats, plain.profile.baseStats);
  assert.deepEqual(withBuffs.profile.gear, plain.profile.gear);
  assert.deepEqual(withBuffs.profile.weapon, plain.profile.weapon);
});

test('Aktive Buffs, Verbrauchsgüter und Imbue werden erkannt und stimmen mit dem Charakterfenster', () => {
  const r = importExport(buffed());
  assert.deepEqual(r.detected.buffs.sort(), ['strengthOfEarth', 'warchiefsBlessing']);
  assert.deepEqual(r.detected.consumables, ['elixirOfTheMongoose']);
  assert.equal(r.detected.imbue, 'rockbiter');
  assert.ok(r.totals.length >= 4 && r.totals.every((t) => t.ok), JSON.stringify(r.totals));
  assert.ok(!r.warnings.some((w) => w.includes('weicht ab')));
});

test('Unbekannter Buff mit AP fällt im Abgleich auf', () => {
  const r = importExport(buffed({ name: 'Mystery Might', ap: 100 }));
  assert.deepEqual(r.detected.unknown, ['Mystery Might']);
  assert.ok(r.warnings.some((w) => w.includes('Angriffskraft Spiel')));
});

test('Kampf-Effekte beim Export überspringen den Abgleich', () => {
  const d = detectBuffs([{ name: 'Flurry' }, { name: 'Ghost Wolf' }], undefined);
  assert.deepEqual(d.combat, ['Flurry']);
  assert.deepEqual(d.unknown, []);
});

test('Export Level 55 mit Warchief, Windfury-Imbue, Reittier und Forever-Auren: alles stimmt', () => {
  const r = importExport(readFileSync(new URL('./fixtures/export-troll-55-v6.json', import.meta.url), 'utf8'));
  assert.equal(r.detected.imbue, 'windfury');
  assert.deepEqual(r.detected.buffs, ['warchiefsBlessing']);
  assert.deepEqual(r.detected.unknown, ['Emerald Raptor', 'Authority', 'Stolen Power']);
  assert.equal(r.totals.length, 6);
  assert.ok(r.totals.every((t) => t.ok), JSON.stringify(r.totals));
  assert.ok(r.warnings.some((w) => w.startsWith('Buffs ohne Einfluss')));
});

test('Addon 0.6.1: Aura-Tooltips im Export, Werte außerhalb des Waldes stimmen ebenfalls', () => {
  const r = importExport(readFileSync(new URL('./fixtures/export-troll-55-v61.json', import.meta.url), 'utf8'));
  assert.deepEqual(r.detected.unknown, []);
  assert.ok(r.totals.every((t) => t.ok), JSON.stringify(r.totals));
  assert.equal(r.totals.find((t) => t.name === 'Angriffskraft')?.game, 611);
});
