#!/usr/bin/env node
/**
 * Erzeugt addon/EnhSimExport/LootData.lua aus src/data/loot.json: alle Dungeon-/Raid-Items, die ein
 * Schamane tragen kann, mit denselben Werten wie im Sim (inkl. Benutzen-Effekten als Durchschnitt und
 * Schadens-Procs). Das Addon bewertet sie im Spiel mit den importierten Stat Weights.
 *
 *   node tools/build-addon-loot.ts
 */
import { writeFileSync } from 'node:fs';
import { LOOT } from '../src/data/loot.ts';
import { parseConditional, parseProcBuffs, parseUseDamage, parseUseEffects, procAverage, useAverageStats } from '../src/effects.ts';
import { parseProcs } from '../src/import.ts';
import { applyItemRate } from '../src/data/procRates.ts';
import type { Stats } from '../src/types.ts';

const OUT = new URL('../addon/EnhSimExport/LootData.lua', import.meta.url);
const SHAMAN = 7;
const ARMOR = new Set(['cloth', 'leather', 'mail']);
const WEAPONS = new Set(['axe', 'mace', 'dagger', 'fist', 'staff']);

function usable(it: (typeof LOOT.items)[string]): boolean {
  if (it.classes && !it.classes.includes(SHAMAN)) return false;
  switch (it.slot) {
    case 'ranged': return false;
    case 'relic': return it.sub === 'totem';
    case 'head': case 'shoulder': case 'chest': case 'wrist': case 'hands': case 'waist': case 'legs': case 'feet':
      return it.sub === undefined || ARMOR.has(it.sub);
    case 'twoHand': case 'mainHand': case 'oneHand': case 'offHand':
      return WEAPONS.has(it.sub ?? '');
    default: return true;
  }
}

const lstr = (s: string) => JSON.stringify(s); // JSON-Strings sind gültige Lua-Strings (ohne \u-Escapes)
const num = (x: number) => String(Math.round(x * 1000) / 1000);

const used = new Set<number>();
const items: string[] = [];
for (const [idStr, it] of Object.entries(LOOT.items)) {
  if (!usable(it)) continue;
  const id = Number(idStr);
  const stats: Partial<Stats> = { ...it.stats };
  for (const [k, v] of Object.entries(useAverageStats(parseUseEffects(it.extra))) as [keyof Stats, number][]) stats[k] = (stats[k] ?? 0) + v;
  const procs = [...applyItemRate(parseProcs(it.extra), id, it.weapon?.speed), ...parseUseDamage(it.extra)];
  const forest = parseConditional(it.extra).filter((c) => c.forest);
  const st = Object.entries(stats).filter(([, v]) => v).map(([k, v]) => `${k}=${num(v as number)}`).join(',');
  const fr = forest.flatMap((c) => Object.entries(c.stats)).map(([k, v]) => `${k}=${num(v as number)}`).join(',');
  // Feste Chance je Treffer (z. B. Zusatzschaden bei jedem Schlag) als Procs pro Minute, ohne Waffentempo mit 3 s
  const pr = procs.map((p) => `{${num(procAverage(p))},${num(p.ppm ?? (p.chance !== undefined ? (p.chance * 60) / (it.weapon?.speed ?? 3) : 0))}}`).join(',');
  const bf = applyItemRate(parseProcBuffs(it.extra), id, it.weapon?.speed).map((b) => `{${b.duration},{${Object.entries(b.stats).map(([k, v]) => `${k}=${num(v as number)}`).join(',')}},${num(b.ppm ?? 0)}}`).join(',');
  const w = it.weapon ? `{${it.weapon.min},${it.weapon.max},${it.weapon.speed}}` : 'nil';
  items.push(`[${id}]={${lstr(it.name)},${it.quality},${lstr(it.slot)},${it.reqLevel ?? 0},{${st}},${w},{${pr}},${lstr(it.sub ?? '')},{${fr}},{${bf}}}`);
  used.add(id);
}

const inst: string[] = [];
for (const i of LOOT.instances) {
  const bosses: string[] = [];
  for (const b of i.bosses) {
    const ids = b.loot.filter((id) => used.has(id));
    if (ids.length) bosses.push(`{${lstr(b.trash ? 'Trash' : b.name)},{${ids.join(',')}}}`);
  }
  const quests = i.quests.filter((q) => !q.classMask || q.classMask & 64).flatMap((q) => q.items.filter((id) => used.has(id)));
  if (quests.length) bosses.push(`{${lstr('Quests')},{${[...new Set(quests)].join(',')}}}`);
  if (bosses.length) inst.push(`{${lstr(i.name)},${lstr(i.kind)},${i.minLevel},${i.maxLevel ?? i.minLevel},{${bosses.join(',')}}}`);
}

const lua = `-- Erzeugt von tools/build-addon-loot.ts aus src/data/loot.json (${LOOT.meta.quelle ?? ''}, Stand ${LOOT.meta.datenstand ?? ''}).
-- items[id] = { Name, Qualität, Slot, Benötigtes Level, Werte, Waffe {min,max,tempo}, Procs {{Ø Schaden, feste PPM oder 0}}, Typ, Wald/Grasland-Bonus, Proc-Buffs {{Dauer, Werte}} }
-- instances = { { Name, "dungeon"/"raid", MinLevel, MaxLevel, { { Boss, {ItemIDs} } } } }
EnhSimLoot = {
items = {
${items.join(',\n')}
},
instances = {
${inst.join(',\n')}
},
}
`;
writeFileSync(OUT, lua);
console.log(`LootData.lua: ${items.length} Items, ${inst.length} Instanzen, ${(lua.length / 1024).toFixed(0)} KB`);
