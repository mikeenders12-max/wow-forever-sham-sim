// Regressionstests zu den Befunden aus dem Code-Audit vom 22.12.2026
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LOOT } from '../src/data/loot.ts';
import { mayAffectDamage, parseConditional, parseUseDamage, procAverage } from '../src/effects.ts';
import { EleFight } from '../src/elemental.ts';
import { makeEncounter } from '../src/encounters.ts';
import { parseItem } from '../src/gear.ts';
import { parseItemTooltip, parseProcs } from '../src/import.ts';
import { setBonuses } from '../src/sets.ts';
import { remainingTime, simulate, simulateLog } from '../src/sim.ts';
import { computeStats } from '../src/stats.ts';
import { weightProfiles } from '../src/survival.ts';
import type { Profile, WeaponProc } from '../src/types.ts';
import { scoreItem, simWeaponUpgrades, suggestUpgrades, type EquippedItem } from '../src/upgrades.ts';
import { statWeights } from '../src/weights.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../profiles/${f}`, import.meta.url), 'utf8')) as Profile;
const enh = load('orc-lvl60-raid.json');
const ele = load('lvl60-ele-prebis.json');
const boss = makeEncounter('raidboss', 60, 3);
const questen = makeEncounter('questen', 60);

test('Nr. 2: Elementar bekommt Set-Procs und Lightning-Mastery-Abklingzeit', () => {
  const dps = (n: number) => simulate({ ...ele, itemSets: { 1679: n } }, boss, 3000, 7).dps;
  assert.ok(dps(4) > dps(3) + 0.5, `${dps(4)} > ${dps(3)}`);
  assert.equal(setBonuses({ 2111: 5 }).mods.lightningMasteryCd, -30);
});

test('Nr. 3: gemeinsames Krit und Hit aus Sets zählt für Zauber nur einmal', () => {
  const base = computeStats(enh).stats;
  const blood = computeStats({ ...enh, itemSets: { 123: 5 } }).stats;
  assert.ok(Math.abs(blood.spellCrit - base.spellCrit - 1.5) < 0.01, `Bloodmail ${blood.spellCrit - base.spellCrit}`);
  const dev = computeStats({ ...enh, itemSets: { 143: 2 } }).stats;
  assert.ok(Math.abs(dev.spellHit - base.spellHit - 2) < 0.01, `Devilsaur ${dev.spellHit - base.spellHit}`);
});

test('Nr. 4: Werte gegen Gegnertypen im Wortlaut des Clients', () => {
  for (const line of ['Equip: +33 Attack Power against Undead.', 'Equip: +33 Attack Power when fighting Undead.']) {
    const c = parseConditional([line]);
    assert.equal(c.length, 1, line);
    assert.equal(c[0].creature, 'undead');
    assert.equal(c[0].stats.ap, 33);
    assert.equal(parseItemTooltip(['X', line]).ap, undefined);
  }
  const doubled = ['Equip: +30 Attack Power, doubled against Mechanical.'];
  assert.equal(parseItemTooltip(['X', ...doubled]).ap, 30);
  assert.deepEqual(parseConditional(doubled).map((c) => [c.creature, c.stats.ap]), [['mechanical', 30]]);
});

test('Nr. 4: Items aus dem Audit werden gelesen', () => {
  const item = (name: string) => Object.values(LOOT.items).find((i) => i.name === name)!;
  const avg = (name: string) => [...parseProcs(item(name).extra), ...parseUseDamage(item(name).extra)].map(procAverage);
  for (const name of ['Heart of Wyrmthalak', "Galgann's Firehammer", 'Iceblade Hacker', "Excavator's Brand"]) assert.ok(avg(name).some((x) => x > 0), name);
  assert.ok(parseProcs(item("Excavator's Brand").extra)[0].extraDot, 'Zusatz-DoT');
  // Werte, die loot.json noch nicht enthält, kommen beim Laden aus dem Rohtext
  assert.equal(item('Cloak of Wild Majesty').stats.haste, 1);
  assert.equal(item('Vest of Elements').stats.spellPen, 2);
  // Nur Nahkampf: Krit ohne Zauberkrit
  const bb = item("Blackhand's Breadth").stats;
  assert.equal((bb.crit ?? 0) + (bb.spellCrit ?? 0), 0);
});

test('Nr. 4: unbekannte Wirkungen werden gemeldet, harmlose nicht', () => {
  const it = parseItem({ slot: 'trinket1', where: 'manual', level: 60, tooltip: ['Testding', 'Trinket', 'Equip: Summons a storm that shatters enemies.', 'Equip: Increases healing done by magical spells and effects by up to 20.'] });
  assert.ok(it?.unmodeled.some((x) => x.includes('Summons a storm')), JSON.stringify(it));
  assert.ok(!it?.unmodeled.some((x) => x.includes('healing done')));
  assert.equal(mayAffectDamage('Equip: Summons a storm that shatters enemies.'), true);
});

test('Nr. 5: Zauberkrit hat ein Gewicht', () => {
  const w = statWeights(ele, boss, 800).weights.find((x) => x.stat === 'spellCrit');
  assert.ok(w && w.perAp > 2, `${w?.perAp}`);
});

test('Nr. 6: zwei verschiedene DoTs laufen nebeneinander', () => {
  const dot = (min: number, text: string): WeaponProc => ({ text, kind: 'dot', school: 'physical', min, max: min, duration: 12, interval: 3, ppm: 6 } as WeaponProc);
  const enc = { ...boss, duration: 300 };
  const dmg = (procs: WeaponProc[]) => {
    const r = simulate({ ...enh, weapon: { ...enh.weapon, procs } }, enc, 300, 5);
    return r.bySource['Waffen-Proc (DoT)'].damage;
  };
  const [a, b] = [dot(210, 'A'), dot(70, 'B')];
  const ratio = dmg([a, b]) / (dmg([a]) + dmg([b]));
  assert.ok(Math.abs(ratio - 1) < 0.05, `Verhältnis ${ratio}`);
});

test('Nr. 7: Restzeit zählt je Mob, Flame Shock und Totems kommen auch bei späten Mobs', () => {
  assert.ok(remainingTime(questen, 5, 1000, 1000) > 0);
  const enc = { ...questen, chainCount: 10 };
  const late: Record<string, number> = {};
  for (let seed = 1; seed <= 60; seed++) {
    let mob = 0;
    for (const e of simulateLog(enh, enc, seed).log) {
      if (e.type === 'mob') mob++;
      else if (e.type === 'cast' && mob >= 5) late[e.name] = (late[e.name] ?? 0) + 1;
    }
  }
  assert.ok((late.flameShock ?? 0) + (late.searingTotem ?? 0) + (late.fireNova ?? 0) > 0, JSON.stringify(late));
  // Beim zweiten Mob ist die Dauer schon beim Pull bekannt
  assert.equal(remainingTime(questen, 0, 0, 1000, { time: 10, dealt: 1000 }), 10);
});

test('Nr. 8: Elementar-Uhr läuft beim Mob-Wechsel nie zurück', () => {
  const enc = { ...questen, chainCount: 10 };
  for (let seed = 1; seed <= 150; seed++) {
    let last = 0;
    for (const e of simulateLog(ele, enc, seed).log) {
      assert.ok(e.t >= last - 1e-6, `Seed ${seed}: ${last} -> ${e.t}`);
      last = e.t;
    }
  }
});

test('Nr. 8: abgebrochener Zauber kostet nichts', () => {
  const f = new EleFight(ele, questen, 1);
  f.mana = 1000;
  f.cast = { id: 'lightningBolt', end: 2, rank: 1, free: false, lowRank: false, cost: 100, before: { manaMin: 1100, lastSpend: -99 } } as never;
  f.abortCast();
  assert.equal(f.cast, null);
  assert.equal(f.mana, 1100);
  assert.equal(f.lastSpend, -99);
});

test('Nr. 9: Set-Boni in den Upgrades, Bedingungen nach Gegnertyp', () => {
  // Zwei Teile Cadaverous Garb angelegt, das dritte bringt 500 Punkte
  const eq = ([[14637, 'chest'], [14640, 'hands'], [1, 'feet']] as const).map(([id, slot]) => ({ id, slot, name: String(id), stats: {} }) as EquippedItem);
  const w = { ap: 1 };
  const setValue = (p: Record<string, number>) => ((p['121'] ?? 0) >= 3 ? 500 : (p['121'] ?? 0) >= 2 ? 100 : 0);
  const feet = suggestUpgrades(eq, w, { level: 60, setValue }).find((x) => x.slot === 'feet')!.upgrades[0];
  assert.equal(feet.name, 'Cadaverous Walkers');
  assert.ok(feet.gain >= 400, `Gewinn ${feet.gain}`);
  assert.ok(feet.notes.some((n) => /Set-Boni eingerechnet: neu .*\(3\)/.test(n)), JSON.stringify(feet.notes));
  // Wer ein Teil gegen ein anderes Item tauscht, verliert den 2er-Bonus (100 Punkte)
  const chest = (v: typeof setValue | (() => number)) => suggestUpgrades(eq, w, { level: 60, perSlot: 500, minGain: -1e9, setValue: v }).find((x) => x.slot === 'chest')!.upgrades;
  const plain = new Map(chest(() => 0).map((u) => [u.id, u.gain]));
  for (const u of chest(setValue)) if (plain.has(u.id) && u.id !== 14637) assert.ok(Math.abs(plain.get(u.id)! - u.gain - 100) < 1e-6, `${u.name}`);
  const it = { stats: {}, conditional: [{ text: 'x', stats: { ap: 33 }, creature: 'undead' as const }] };
  assert.equal(scoreItem(it, w), 0);
  assert.equal(scoreItem(it, w, { creature: 'undead' }), 33);
});

test('Nr. 9: beim Waffentausch fällt der Proc der alten Waffe weg', () => {
  const proc: WeaponProc = { text: 'Chance on hit: Testproc', kind: 'direct', school: 'physical', min: 3000, max: 3000, ppm: 6 } as WeaponProc;
  const weapon = { min: 100, max: 150, speed: 3.2 };
  const cur = { id: 1, slot: 'mainHand', name: 'Alt', twoHand: true, stats: {}, weapon, procs: [proc] } as unknown as EquippedItem;
  const p: Profile = { ...enh, weapon: { ...enh.weapon, ...weapon, procs: [proc] } };
  const r = simWeaponUpgrades([cur], { ap: 1, str: 2, weaponDps: 12 }, { level: 60, minGain: -1e9, perSlot: 3 }, p, boss, { pool: 3, iterations: 200 })!;
  // Der Proc macht 300 DPS, ohne ihn ist jede Dungeon-Waffe schlechter
  assert.ok(r.slot.upgrades.length > 0 && r.slot.upgrades.every((u) => u.gain < 0), JSON.stringify(r.slot.upgrades.map((u) => u.gain)));
});

test('Nr. 10: Ausdauer und Rüstung haben bei Elementar ein Gewicht', () => {
  const run = statWeights(ele, questen, 400);
  const profs = weightProfiles(ele, questen, computeStats(ele, questen).stats, run);
  const sta = profs.map((x) => x.weights.find((y) => y.stat === 'sta')?.perAp ?? 0);
  assert.equal(sta[0], 0);
  assert.ok(sta[2] > sta[1] && sta[1] > 0, sta.join(' '));
  assert.ok((profs[0].weights.find((y) => y.stat === 'armor')?.perAp ?? 0) > 0);
});

test('Nr. 11: LootData.lua passt zur Proc-Rate der Gatorbite Axe', () => {
  const lua = readFileSync(new URL('../addon/EnhSimExport/LootData.lua', import.meta.url), 'utf8');
  assert.match(lua, /\[17730\]=\{"Gatorbite Axe".*\{\{210,2\.07\}\}/);
});
