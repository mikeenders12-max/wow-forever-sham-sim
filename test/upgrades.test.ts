import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LOOT } from '../src/data/loot.ts';
import { parseItemTooltip } from '../src/import.ts';
import {
  gearFromExport, lootSources, scoreItem, suggestUpgrades, WEIGHTS_MIKE_52_BOSS, WEIGHTS_MIKE_52_QUESTEN,
} from '../src/upgrades.ts';

const exportJson = readFileSync(new URL('./fixtures/export-troll-52-v2.json', import.meta.url), 'utf8');

test('Lootdatenbank: alle Dungeons, Forever-eigene Items und Quellen', () => {
  const dungeons = LOOT.instances.filter((i) => i.kind === 'dungeon');
  assert.ok(dungeons.length >= 28);
  for (const key of ['HOT', 'DROWN', 'BMH', 'BRD', 'STRAT', 'SCHOLO']) assert.ok(dungeons.some((d) => d.key === key), key);
  const items = Object.entries(LOOT.items);
  assert.ok(items.length > 2000);
  assert.ok(items.some(([id, it]) => Number(id) > 200000 && it.source === 'forever-neu'));
  assert.ok(items.some(([, it]) => it.source === 'classic'));
  const gator = LOOT.items['17730'];
  assert.deepEqual(gator.weapon, { min: 117, max: 176, speed: 3.2 });
  assert.equal(gator.slot, 'twoHand');
  assert.equal(gator.reqLevel, 48);
});

test('Tooltip-Parser: Classic-Formulierungen, Expertise, Spell-Hit, negative Werte, kein Heilungs-only', () => {
  const s = parseItemTooltip([
    '-5 Spirit', '+10 Strength',
    'Equip: Increases healing done by up to 15 and damage done by up to 5 for all magical spells and effects.',
    'Equip: Increases healing done by magical spells and effects by up to 66.',
    'Equip: Improves your chance to hit with spells by 1%.',
    'Equip: Improves your chance to get a critical strike with spells by 1%.',
    'Equip: Reduces chance to be Dodged or Parried by 0.5%.',
    'Equip: +30 Attack Power against Undead.',
    'Restores +4 mana per 5 sec.',
  ]);
  assert.deepEqual(s, { spi: -5, str: 10, spellPower: 5, spellHit: 1, spellCrit: 1, expertise: 2, mp5: 4 });
});

test('Bewertung: AP-Äquivalent aus Stat Weights', () => {
  const w = { str: 2, crit: 25, weaponDps: 12, expertise: 40 };
  assert.equal(scoreItem({ stats: { str: 10, crit: 1, expertise: 4 } }, w), 20 + 25 + 40);
  assert.equal(scoreItem({ stats: {}, weapon: { min: 100, max: 200, speed: 3 } }, w), 50 * 12);
});

test('Gear aus Export: Verzauberungen zählen nicht zum Item', () => {
  const gear = gearFromExport(exportJson);
  const chest = gear.find((g) => g.slot === 'chest')!;
  assert.equal(chest.id, 274639);
  assert.equal(chest.stats.sta, undefined);
  assert.equal(chest.stats.ap, 34);
  assert.equal(gear.find((g) => g.slot === 'mainHand')?.twoHand, true);
});

test('Quellen: Quests anderer Klassen und Fraktionen fallen weg', () => {
  const horde = lootSources({ faction: 'horde' });
  // Five Thunders (Schamane, T0.5) ja, Feralheart (Druide) nein
  const fiveThunders = Object.entries(LOOT.items).find(([, i]) => i.name === 'Boots of The Five Thunders')!;
  const feral = Object.entries(LOOT.items).find(([, i]) => i.name === 'Feralheart Boots')!;
  assert.ok((horde.get(Number(fiveThunders[0])) ?? []).length > 0);
  assert.equal((horde.get(Number(feral[0])) ?? []).length, 0);
});

test('Upgrades für Mike (Level 52): Level-Filter, nur nutzbare Items, Gewinn > 0', () => {
  const gear = gearFromExport(exportJson);
  for (const weights of [WEIGHTS_MIKE_52_QUESTEN, WEIGHTS_MIKE_52_BOSS]) {
    const res = suggestUpgrades(gear, weights, { level: 52, faction: 'horde', perSlot: 5 });
    assert.ok(res.length >= 14);
    for (const slot of res) {
      for (const u of slot.upgrades) {
        assert.ok(u.gain >= 1, `${u.name} gain`);
        assert.ok((u.reqLevel ?? 0) <= 52, `${u.name} Level ${u.reqLevel}`);
        assert.ok(u.where.every((w) => w.minLevel <= 52), `${u.name} Quelle zu hoch`);
        assert.notEqual(u.sub, 'plate');
        assert.notEqual(u.sub, 'sword');
        assert.notEqual(u.sub, 'polearm');
        assert.equal(u.where.some((w) => w.kind === 'raid'), false);
      }
    }
    assert.ok(res.some((s) => s.upgrades.length > 0));
  }
  // Vorlauf zeigt höhere Items
  const ahead = suggestUpgrades(gear, WEIGHTS_MIKE_52_QUESTEN, { level: 52, lookahead: 6 });
  assert.ok(ahead.some((s) => s.upgrades.some((u) => (u.reqLevel ?? 0) > 52)));
});
