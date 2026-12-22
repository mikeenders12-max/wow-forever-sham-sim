import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { makeEncounter } from '../src/encounters.ts';
import { applyGear, optimizeGear, parseItem } from '../src/gear.ts';
import { importExport } from '../src/import.ts';

const v2 = JSON.parse(readFileSync(new URL('./fixtures/export-troll-52-v2.json', import.meta.url), 'utf8'));

test('Items: Typ und Tragbarkeit aus dem Tooltip', () => {
  const plate = parseItem({ tooltip: ['Iron Helm', 'Head | Plate', '+20 Strength'], where: 'bag', level: 52 });
  assert.equal(plate?.kind, 'head');
  assert.equal(plate?.unusable, 'Platte');
  const sword = parseItem({ tooltip: ['Big Sword', 'Two-Hand | Sword', '100 - 150 Damage | Speed 3.50'], where: 'bag', level: 52 });
  assert.ok(sword?.unusable);
  const axe = parseItem({ tooltip: ['Big Axe', 'Two-Hand | Axe', '150 - 220 Damage | Speed 3.60', '+10 Strength'], equipLoc: 'INVTYPE_2HWEAPON', where: 'bag', level: 52 });
  assert.equal(axe?.kind, 'twoHand');
  assert.deepEqual(axe?.weapon, { min: 150, max: 220, speed: 3.6, twoHand: true, type: 'axe' });
  assert.equal(parseItem({ tooltip: ['Bow', 'Ranged | Bow'], equipLoc: 'INVTYPE_RANGED', where: 'bag', level: 52 }), undefined);
  const high = parseItem({ tooltip: ['Ring', 'Finger', '+5 Agility', 'Requires Level 58'], where: 'bag', level: 52 });
  assert.equal(high?.unusable, 'erst ab Level 58');
});

test('Import: Taschen-Items und angelegtes Gear', () => {
  const exp = { ...v2, bags: [
    { link: '1:', equipLoc: 'INVTYPE_FINGER', where: 'bag', tooltip: ['Ring of Power', 'Finger', '+30 Strength'] },
    { link: '2:', equipLoc: 'INVTYPE_BAG', where: 'bag', tooltip: ['Bag', 'Bag'] },
  ] };
  const r = importExport(JSON.stringify(exp));
  assert.equal(r.bagItems.length, 1);
  assert.equal(r.bagItems[0].kind, 'finger');
  assert.equal(r.equipped.mainHand?.name, 'Gatorbite Axe');
  assert.deepEqual(applyGear(r.profile, r.equipped).gear, r.profile.gear);
});

test('Gear-Optimierer nimmt klar bessere Items aus der Tasche', () => {
  const exp = { ...v2, bags: [
    { link: '1:', equipLoc: 'INVTYPE_FINGER', where: 'bag', tooltip: ['Ring of Power', 'Finger', '+40 Strength'] },
    { link: '2:', equipLoc: 'INVTYPE_2HWEAPON', where: 'bag', tooltip: ['Bad Axe', 'Two-Hand | Axe', '20 - 30 Damage | Speed 3.00'] },
    { link: '3:', equipLoc: 'INVTYPE_HEAD', where: 'bag', tooltip: ['Plate Helm', 'Head | Plate', '+90 Strength'] },
  ] };
  const r = importExport(JSON.stringify(exp));
  const res = optimizeGear(r.profile, r.equipped, r.bagItems, makeEncounter('elite', 52, 0), { iter: 150, finalIter: 400 });
  const names = res.changes.map((c) => c.to?.name);
  assert.ok(names.includes('Ring of Power'), `Änderungen: ${names.join(', ')}`);
  assert.ok(!names.includes('Bad Axe'));
  assert.ok(!names.includes('Plate Helm'));
  assert.ok(res.bestDps > res.baseDps);
});

test('Waffen-Procs: Tooltip lesen und im Sim Schaden machen', async () => {
  const { parseProcs } = await import('../src/import.ts');
  const { simulate } = await import('../src/sim.ts');
  const p = parseProcs([
    'Chance on hit: Sends a shadowy bolt at the enemy causing 67 to 101 Shadow damage.',
    'Chance on hit: Poisons target for 36 Nature damage every 3 sec for 12 sec.',
    'Chance on hit: Heals wielder of 42 damage.',
    'Chance on hit: Reduces target enemy\'s attack power by 84 for 30 sec.',
  ]);
  assert.deepEqual(p.map((x) => [x.kind, x.school, x.min, x.max]), [['direct', 'shadow', 67, 101], ['dot', 'nature', 144, 144]]);
  const r = importExport(JSON.stringify(v2));
  const enc = makeEncounter('raidboss', 52, 0);
  const withProc = simulate(r.profile, enc, 400, 3);
  const noProc = simulate({ ...r.profile, weapon: { ...r.profile.weapon, procs: [] } }, enc, 400, 3);
  assert.ok((withProc.bySource['Waffen-Proc (DoT)']?.damage ?? 0) > 0);
  assert.ok(withProc.dps > noProc.dps);
});

test('Windfury Totem wirkt zusätzlich zu Rockbiter und Windfury Weapon', async () => {
  const { simulate } = await import('../src/sim.ts');
  const r = importExport(JSON.stringify(v2));
  const enc = makeEncounter('raidboss', 52, 0);
  const rb = simulate(r.profile, enc, 400, 3);
  const rbTotem = simulate({ ...r.profile, buffs: [...r.profile.buffs, 'windfuryTotem'] }, enc, 400, 3);
  assert.ok((rbTotem.bySource['Windfury Totem']?.count ?? 0) > 0);
  assert.ok(rbTotem.dps > rb.dps);
  const wfBoth = simulate({ ...r.profile, imbue: 'windfury', buffs: ['windfuryTotem'] }, enc, 400, 3);
  assert.ok((wfBoth.bySource['Windfury Totem']?.count ?? 0) > 0 && (wfBoth.bySource['Windfury Weapon']?.count ?? 0) > 0);
});
