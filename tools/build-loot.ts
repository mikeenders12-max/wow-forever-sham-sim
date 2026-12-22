#!/usr/bin/env node
/**
 * Baut src/data/loot.json aus den Lootdaten des Addons „Forever Loot“
 * (github.com/eelliott4517/forever-loot, Datei ForeverLoot/Data.lua).
 *
 * Diese Datei bündelt Forever-Loottabellen von Wowhead (Forever-Datenbank), wowtbc.gg und
 * warcraft.wiki.gg und kennzeichnet je Item, ob es in Forevers Spieldaten steckt oder nur
 * Classic-Daten vorliegen. Die Item-Werte werden hier mit demselben Tooltip-Parser gelesen wie
 * dein Ausrüstungs-Export (src/import.ts), damit Vergleiche fair sind.
 *
 *   node tools/build-loot.ts                 # lädt Data.lua von GitHub
 *   node tools/build-loot.ts pfad/Data.lua   # lokale Kopie
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseItemTooltip, parseWeaponTooltip } from '../src/import.ts';
import type { LootBoss, LootInstance, LootItem, LootItemSource, LootSlot } from '../src/data/lootTypes.ts';

const SOURCE_URL = 'https://raw.githubusercontent.com/eelliott4517/forever-loot/main/ForeverLoot/Data.lua';
const OUT = new URL('../src/data/loot.json', import.meta.url);

// ---------------------------------------------------------------- Lua-Tabellen lesen

type LuaValue = string | number | boolean | null | LuaTable;
interface LuaTable { arr: LuaValue[]; map: Record<string, LuaValue> }

function parseLua(src: string): Record<string, LuaValue> {
  let i = 0;
  const ws = () => {
    for (;;) {
      while (i < src.length && /\s/.test(src[i])) i++;
      if (src.startsWith('--', i)) { while (i < src.length && src[i] !== '\n') i++; continue; }
      return;
    }
  };
  const str = (): string => {
    const q = src[i++];
    let out = '';
    while (src[i] !== q) {
      if (src[i] === '\\') {
        const c = src[i + 1];
        out += c === 'n' ? '\n' : c === 't' ? '\t' : c;
        i += 2;
      } else out += src[i++];
    }
    i++;
    return out;
  };
  const value = (): LuaValue => {
    ws();
    const c = src[i];
    if (c === '{') return table();
    if (c === '"' || c === "'") return str();
    const m = /^-?\d+(\.\d+)?/.exec(src.slice(i, i + 32));
    if (m) { i += m[0].length; return Number(m[0]); }
    const id = /^[A-Za-z_]\w*/.exec(src.slice(i, i + 64));
    if (!id) throw new Error(`Lua: unerwartetes Zeichen bei ${i}: ${src.slice(i, i + 40)}`);
    i += id[0].length;
    return id[0] === 'true' ? true : id[0] === 'false' ? false : null;
  };
  const table = (): LuaTable => {
    const t: LuaTable = { arr: [], map: {} };
    i++; // {
    for (;;) {
      ws();
      if (src[i] === '}') { i++; return t; }
      if (src[i] === '[') {
        i++;
        const k = value();
        ws(); i++; // ]
        ws(); i++; // =
        t.map[String(k)] = value();
      } else {
        const save = i;
        const id = /^[A-Za-z_]\w*\s*=(?!=)/.exec(src.slice(i, i + 80));
        if (id) {
          i += id[0].length;
          t.map[id[0].replace(/\s*=$/, '')] = value();
        } else {
          i = save;
          t.arr.push(value());
        }
      }
      ws();
      if (src[i] === ',' || src[i] === ';') i++;
    }
  };
  const out: Record<string, LuaValue> = {};
  for (;;) {
    ws();
    if (i >= src.length) return out;
    const m = /^ns\.(\w+)\s*=\s*/.exec(src.slice(i, i + 80));
    if (m) { i += m[0].length; out[m[1]] = value(); continue; }
    while (i < src.length && src[i] !== '\n') i++; // andere Zeilen (local …) überspringen
  }
}

const T = (v: LuaValue | undefined): LuaTable => (v && typeof v === 'object' ? v : { arr: [], map: {} });
const nums = (v: LuaValue | undefined): number[] => T(v).arr.filter((x): x is number => typeof x === 'number');
const S = (v: LuaValue | undefined): string | undefined => (typeof v === 'string' ? v : undefined);
const N = (v: LuaValue | undefined): number | undefined => (typeof v === 'number' ? v : undefined);

// ---------------------------------------------------------------- Items umwandeln


const SLOT_WORDS: Record<string, LootSlot> = {
  Head: 'head', Neck: 'neck', Shoulder: 'shoulder', Back: 'back', Chest: 'chest', Wrist: 'wrist',
  Hands: 'hands', Waist: 'waist', Legs: 'legs', Feet: 'feet', Finger: 'finger', Trinket: 'trinket',
  'Two-Hand': 'twoHand', 'Main Hand': 'mainHand', 'One-Hand': 'oneHand', 'Off Hand': 'offHand',
  Shield: 'shield', 'Held In Off-hand': 'heldInOffHand', Relic: 'relic',
  Bow: 'ranged', Gun: 'ranged', Crossbow: 'ranged', Thrown: 'ranged', Wand: 'ranged',
};

function slotAndType(type: string): { slot?: LootSlot; sub?: string } {
  if (type === 'Shield' || type === 'Held In Off-hand') return { slot: SLOT_WORDS[type] };
  if (SLOT_WORDS[type]) return { slot: SLOT_WORDS[type], sub: SLOT_WORDS[type] === 'ranged' ? type.toLowerCase() : undefined };
  const armor = /^(Cloth|Leather|Mail|Plate) (\w+)$/.exec(type);
  if (armor && SLOT_WORDS[armor[2]]) return { slot: SLOT_WORDS[armor[2]], sub: armor[1].toLowerCase() };
  const relic = /^Relic (\w+)$/.exec(type);
  if (relic) return { slot: 'relic', sub: relic[1].toLowerCase() };
  const weapon = /^(Two-Hand|Main Hand|One-Hand|Off Hand) (.+)$/.exec(type);
  if (weapon) {
    const sub = weapon[2].replace(' Weapon', '').toLowerCase(); // axe, mace, sword, dagger, fist, staff, polearm
    return { slot: SLOT_WORDS[weapon[1]], sub };
  }
  return {};
}

const FLAG_SOURCE: LootItemSource[] = ['forever', 'forever-neu', 'classic', 'forever-unbestätigt'];


/** Zeilen, die parseItemTooltip ebenfalls liest, damit sie nicht als „extra“ auftauchen */
const RATED = [
  /^[+-]\d+ (Strength|Agility|Stamina|Intellect|Spirit|Armor)$/,
  /^Equip: \+\d+ Attack Power\.?$/, /critical strike (with spells )?by/, /chance to hit (with spells )?by/,
  /(magical|Nature|Fire) spells and effects by up to \d+\.?$/, /mana per 5 sec/i, /Dodged or Parried/,
  /healing done by up to \d+ and damage done by up to/, /spell damage and healing by up to/,
];
const IGNORE = [
  /^Binds /, /^Unique/, /^Durability/, /^Requires Level/, /^\(\d/, /Damage$/, /^Speed /, /^\d+ Armor$/,
  /^Classes:/, /^<Random enchantment>$/, /^Ranged/, /^\d+ Block$/, /^Two-Hand|^Main Hand|^One-Hand|^Off Hand|^Held In|^Relic/, /^(Head|Neck|Shoulder|Back|Chest|Wrist|Hands|Waist|Legs|Feet|Finger|Trinket|Shield)\b/,
  /^"/, /^Set:|^\(\d\) Set|^Equipment Sets/, /Charges$/, /^Sell Price/, /^Item Level/, /^Quest Item/,
];

function convertItem(row: LuaTable): LootItem | undefined {
  const [name, quality, type, flag, sites, , tip, classes] = row.arr;
  const { slot, sub } = slotAndType(S(type) ?? '');
  if (!slot) return undefined; // Rezepte, Questitems, Taschen, Munition
  const lines = T(tip).arr.filter((x): x is string => typeof x === 'string')
    .map((l) => l.replace(/\|c[0-9a-fA-F]{8}/g, '').replace(/\|r/g, '').replace(/\t/g, ' | ').trim());
  const stats = parseItemTooltip(lines);
  const weapon = parseWeaponTooltip(lines);
  const req = lines.map((l) => /^Requires Level (\d+)/.exec(l)?.[1]).find(Boolean);
  // Set-Abschnitt (Name (n/m), Teile, Boni) gehört nicht zum Item selbst
  const setStart = lines.findIndex((l) => /\(\d+\/\d+\)$/.test(l));
  const own = setStart >= 0 ? lines.slice(0, setStart) : lines;
  const extra = own.filter((l) => !RATED.some((r) => r.test(l)) && !IGNORE.some((r) => r.test(l)));
  // "+N Weapon Damage" erhöht den Waffenschaden, wird über die Waffen-DPS gewertet
  const wd = lines.map((l) => /Equip: \+(\d+) Weapon Damage/.exec(l)?.[1]).find(Boolean);
  const item: LootItem = {
    name: S(name) ?? '?',
    quality: N(quality) ?? 0,
    slot,
    ...(sub ? { sub } : {}),
    ...(req ? { reqLevel: Number(req) } : {}),
    source: FLAG_SOURCE[N(flag) ?? 0] ?? 'forever',
    sites: S(sites) ?? '',
    stats,
    ...(weapon ? { weapon: { min: weapon.min + Number(wd ?? 0), max: weapon.max + Number(wd ?? 0), speed: weapon.speed } } : {}),
    ...(extra.length ? { extra } : {}),
    ...(nums(classes).length ? { classes: nums(classes) } : {}),
    ...(lines.some((l) => /^Unique/.test(l)) ? { unique: true } : {}),
    ...(lines.includes('<Random enchantment>') ? { randomSuffix: true } : {}),
  };
  return item;
}

// ---------------------------------------------------------------- Instanzen




function convertInstance(t: LuaTable, kind: 'dungeon' | 'raid', questInfo: LuaTable): LootInstance {
  const m = t.map;
  const wings: Record<string, [number, number]> = {};
  for (const [k, v] of Object.entries(T(m.wings).map)) wings[k] = nums(v) as [number, number];
  return {
    key: S(m.key)!,
    name: S(m.name)!,
    kind,
    minLevel: N(m.minLevel) ?? 0,
    maxLevel: N(m.maxLevel) ?? 0,
    ...(m.isNew ? { isNew: true } : {}),
    ...(Object.keys(wings).length ? { wings } : {}),
    bosses: T(m.bosses).arr.map((b) => {
      const bm = T(b).map;
      const pct: Record<string, number> = {};
      for (const [k, v] of Object.entries(T(bm.pct).map)) if (typeof v === 'number') pct[k] = v;
      return {
        name: S(bm.name)!,
        ...(S(bm.wing) ? { wing: S(bm.wing) } : {}),
        ...(S(bm.tag) ? { tag: S(bm.tag) } : {}),
        ...(bm.trash ? { trash: true } : {}),
        ...(bm.unconfirmed ? { unconfirmed: true } : {}),
        loot: nums(bm.loot),
        ...(Object.keys(pct).length ? { pct } : {}),
      };
    }),
    quests: T(m.quests).arr.map((q) => {
      const qm = T(q).map;
      // QuestInfo kennt Fraktion und Klassen genauer (Klassen als Bitmaske, 64 = Schamane)
      const info = T(questInfo.map[String(N(qm.id))]).map;
      const classes = N(info.classes);
      return {
        id: N(qm.id)!, name: S(qm.name)!, level: N(qm.level), req: N(qm.req), side: N(info.side) ?? N(qm.side),
        ...(classes ? { classMask: classes } : {}),
        items: [...nums(qm.choices), ...nums(qm.rewards)],
      };
    }),
  };
}

// ---------------------------------------------------------------- Hauptprogramm

const file = process.argv[2];
const lua = file ? readFileSync(file, 'utf8') : await (await fetch(SOURCE_URL)).text();
const ns = parseLua(lua);
const instances = [
  ...T(ns.Dungeons).arr.map((d) => convertInstance(T(d), 'dungeon', T(ns.QuestInfo))),
  ...T(ns.Raids).arr.map((d) => convertInstance(T(d), 'raid', T(ns.QuestInfo))),
];
const wanted = new Set<number>();
for (const inst of instances) {
  for (const b of inst.bosses) b.loot.forEach((id) => wanted.add(id));
  for (const q of inst.quests) q.items.forEach((id) => wanted.add(id));
}
const items: Record<string, LootItem> = {};
for (const [id, row] of Object.entries(T(ns.Items).map)) {
  if (!wanted.has(Number(id))) continue;
  const it = convertItem(T(row));
  if (it) items[id] = it;
}
// Nicht ausrüstbare Items aus den Listen entfernen
for (const inst of instances) {
  for (const b of inst.bosses) b.loot = b.loot.filter((id) => items[id]);
  for (const q of inst.quests) q.items = q.items.filter((id) => items[id]);
  inst.quests = inst.quests.filter((q) => q.items.length > 0);
}

const out = {
  meta: {
    quelle: 'Forever Loot (github.com/eelliott4517/forever-loot), ForeverLoot/Data.lua',
    datenstand: S(ns.DATA_DATE),
    erzeugt: new Date().toISOString().slice(0, 10),
    hinweis: 'Loottabellen aus Wowhead (Forever-Datenbank), wowtbc.gg und warcraft.wiki.gg. ' +
      'source: forever = in Forevers Spieldaten, forever-neu = von Forever neu hinzugefügt, ' +
      'classic = nur Classic-Daten (in Forever evtl. ersetzt), forever-unbestätigt = datamined, Boss unklar.',
  },
  instances,
  items,
};
writeFileSync(OUT, JSON.stringify(out));
console.error(`${instances.length} Instanzen, ${Object.keys(items).length} Items -> ${OUT.pathname}`);
