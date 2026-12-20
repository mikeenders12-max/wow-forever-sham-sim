#!/usr/bin/env node
/**
 * Erzeugt src/data/itemSets.json aus wowsims/forever
 * (https://github.com/wowsims/forever, MIT-Lizenz, Copyright (c) 2022 wowsims team).
 *
 * Gelesen werden:
 *  - assets/database/db.json: welche Items zu welchem Set gehören, gemessene Proc-Raten der Set-Boni
 *    (setBonusProcRates)
 *  - sim/common/forever/item_sets_auto_gen.go, sim/common/forever/items_sets.go und
 *    sim/<klasse>/item_sets.go: welche Spells ein Set bei wie vielen Teilen gibt
 *  - sim/core/spelldata/spells_auto_gen.go: die Effekte dieser Spells (Aura, Wert, Proc-Daten)
 *
 * Gedeutet werden die Effekte erst zur Laufzeit in src/sets.ts. Hier stehen nur die Rohdaten, damit
 * ein neuer wowsims-Stand mit einem Lauf übernommen werden kann.
 *
 *   node tools/build-item-sets.ts <pfad/zu/wowsims-forever>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];
if (!root) throw new Error('Pfad zum wowsims-forever-Repo fehlt');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

interface DbItem { id: number; name: string; setId?: number; setName?: string; type?: number; armorType?: number; classAllowlist?: number[] }
interface DbRate { setId: number; pieces: number; rate: { kind?: number; rate?: number; status?: number; icdMs?: number; spells?: number[] } }
const db = JSON.parse(read('assets/database/db.json')) as { items: DbItem[]; setBonusProcRates?: DbRate[] };

const SHAMAN = 7;
const wearable = (it: DbItem) => (!it.classAllowlist?.length || it.classAllowlist.includes(SHAMAN)) && (it.armorType ?? 0) <= 3;

// ------------------------------------------------------------------ Set-Mitglieder
const members = new Map<number, { name: string; items: number[]; wearable: boolean }>();
for (const it of db.items) {
  if (!it.setId) continue;
  const m = members.get(it.setId) ?? { name: it.setName ?? '', items: [], wearable: false };
  m.items.push(it.id);
  if (wearable(it)) m.wearable = true;
  members.set(it.setId, m);
}

// ------------------------------------------------------------------ Spells
export interface RawEffect { type: string; aura?: string; base?: number; variance?: number; periodMs?: number; misc?: number; trigger?: number; mask?: Record<string, number>; family?: number }
export interface RawSpell { id: number; name: string; school?: number; durationMs?: number; procChance?: number; rppm?: number; icdMs?: number; procFlags?: string; family?: number; effects: RawEffect[]; override?: string }
const spells = new Map<number, RawSpell>();
{
  const lines = read('sim/core/spelldata/spells_auto_gen.go').split('\n');
  let cur: RawSpell | undefined;
  const num = (s: string, re: RegExp) => { const m = s.match(re); return m ? Number(m[1]) : undefined; };
  for (const line of lines) {
    const h = line.match(/^\t\{ID: (\d+), Name: "((?:[^"\\]|\\.)*)"/);
    if (h) {
      cur = {
        id: Number(h[1]), name: h[2].replace(/\\"/g, '"'), effects: [],
        school: num(line, /School: (\d+)/), durationMs: num(line, /DurationMs: (-?\d+)/), procChance: num(line, /ProcChance: (\d+)/), rppm: num(line, /RPPM: ([\d.]+)/),
        icdMs: num(line, /ICDMs: (\d+)/), family: num(line, /ClassFlags: core\.ClassFlags\{Family: (\d+)/),
      };
      const pf = line.match(/ProcFlags: \[2\]uint32\{([^}]*)\}/);
      if (pf) cur.procFlags = pf[1];
      for (const k of Object.keys(cur) as (keyof RawSpell)[]) if (cur[k] === undefined) delete cur[k];
      spells.set(cur.id, cur);
      continue;
    }
    if (!cur) continue;
    if (/^\t\t\t\{ID: \d+, SpellID: /.test(line)) {
      const e: RawEffect = { type: line.match(/Type: dbcenums\.(\w+)/)?.[1] ?? '?' };
      const a = line.match(/Aura: dbcenums\.(\w+)/);
      if (a) e.aura = a[1];
      const b = num(line, /BasePoints: (-?\d+)/);
      if (b !== undefined) e.base = b;
      const va = num(line, /Variance: ([\d.]+)/);
      if (va !== undefined) e.variance = va;
      const pm = num(line, /PeriodMs: (\d+)/);
      if (pm !== undefined) e.periodMs = pm;
      const mi = num(line, /Misc: (-?\d+)/);
      if (mi !== undefined) e.misc = mi;
      const tr = num(line, /TriggerID: (\d+)/);
      if (tr !== undefined) e.trigger = tr;
      const cf = line.match(/ClassFlags: core\.ClassFlags\{Family: (\d+)(?:, Mask: \[4\]uint32\{([^}]*)\})?/);
      if (cf) {
        e.family = Number(cf[1]);
        if (cf[2]) e.mask = Object.fromEntries(cf[2].split(',').map((p) => p.trim().split(':').map((x) => x.trim())).filter((p) => p.length === 2).map(([k, v]) => [k, Number(v)]));
      }
      cur.effects.push(e);
      continue;
    }
    const ov = line.match(/^\t\t\}\}, \/\/ override: (.*)$/);
    if (ov) cur.override = ov[1];
  }
}

// ------------------------------------------------------------------ Boni aus dem Go-Code
export interface RawBonus { pieces: number; spells: number[]; text: string; kind: 'parsed' | 'inert' | 'custom' | 'unsupported'; helper?: string; chance?: number }
const bonuses = new Map<number, RawBonus[]>();

// Automatisch erzeugte Sets: shared.NewParsedItemSet(id, "Name", slots, map[int32][]int32{ N: {ids}, // N: {ids} })
{
  const src = read('sim/common/forever/item_sets_auto_gen.go');
  const re = /shared\.NewParsedItemSet\((\d+), "(?:[^"\\]|\\.)*", [^\n]*\{\n([\s\S]*?)\n\t\}\)/g;
  for (const m of src.matchAll(re)) {
    const id = Number(m[1]);
    const list: RawBonus[] = [];
    let comment: string[] = [];
    for (const raw of m[2].split('\n')) {
      const line = raw.trim();
      const act = line.match(/^(\/\/ )?(\d+): \{([\d, ]+)\},?$/);
      if (act) {
        const text = comment.filter((c) => c && !/^TODO|^https?:|^unsupported:/.test(c)).join(' ').trim();
        list.push({ pieces: Number(act[2]), spells: act[3].split(',').map((x) => Number(x.trim())), text, kind: act[1] ? 'unsupported' : 'parsed' });
        comment = [];
      } else if (line.startsWith('//')) comment.push(line.replace(/^\/\/ ?/, ''));
      else if (!line) comment = [];
    }
    bonuses.set(id, list);
  }
}

// Handgeschriebene Sets: core.NewItemSet(core.ItemSet{ ID: n, Name: "x", ..., Bonuses: map[int32]core.ApplySetBonus{ N: ... } })
function handWritten(file: string) {
  const src = read(file);
  const vars = new Map<string, number>();
  for (const m of src.matchAll(/(\w+)\s*=\s*spelldata\.MustFind\((\d+)\)/g)) vars.set(m[1], Number(m[2]));
  const consts = new Map<string, number>();
  for (const m of src.matchAll(/const (\w+)\s*=\s*([\d.]+)/g)) consts.set(m[1], Number(m[2]));
  // Körper einer Hilfsfunktion (func name(...) { ... }), damit ihre Spells und Chancen mitkommen
  const helperBody = (name: string) => {
    const i = src.search(new RegExp(`\\nfunc ${name}\\(`));
    if (i < 0) return '';
    const end = src.indexOf('\n}\n', i);
    return src.slice(i, end < 0 ? undefined : end);
  };
  const re = /core\.NewItemSet\(core\.ItemSet\{([\s\S]*?)\n\}\)/g;
  for (const m of src.matchAll(re)) {
    const body = m[1];
    const id = Number(body.match(/ID:\s*(\d+)/)?.[1]);
    if (!id) continue;
    const bstart = body.indexOf('Bonuses:');
    if (bstart < 0) continue;
    const lines = body.slice(bstart).split('\n').slice(1);
    const list: RawBonus[] = [];
    let cur: { pieces: number; head: string; body: string[]; comment: string[] } | undefined;
    let comment: string[] = [];
    const flush = () => {
      if (!cur) return;
      const headName = cur.head.match(/^(\w+)/)?.[1];
      const all = [cur.head, ...cur.body, headName && !/^shared$/.test(headName) ? helperBody(headName) : ''].join('\n');
      const ids = new Set<number>();
      for (const x of all.matchAll(/MustFind\((\d+)\)/g)) ids.add(Number(x[1]));
      for (const [v, sid] of vars) if (new RegExp(`\\b${v}\\b`).test(all)) ids.add(sid);
      for (const x of all.matchAll(/ExposeToAPL\((\d+)\)/g)) ids.add(Number(x[1]));
      let kind: RawBonus['kind'] = 'custom';
      let helper: string | undefined;
      if (/^shared\.ParsedSetBonus\(/.test(cur.head)) kind = 'parsed';
      else if (/^shared\.InertSetBonus\(/.test(cur.head)) kind = 'inert';
      else helper = cur.head.match(/^(\w+)/)?.[1];
      let chance: number | undefined;
      const ch = all.match(/spelldata\.Chance\((\w+|[\d.]+)\)/);
      if (ch) chance = consts.get(ch[1]) ?? (Number(ch[1]) || undefined);
      const statBuff = all.match(/AttachStatBuff\(stats\.(\w+), (-?\d+)\)/);
      if (statBuff) helper = `stat:${statBuff[1]}:${statBuff[2]}`;
      const tail = cur.head.match(/\/\/ (.*)$/)?.[1];
      // Vom Kommentar über dem Bonus nur den Tooltip-Satz (bis zur ersten Zeile mit Punkt am Ende), keine Code-Notizen
      const lead: string[] = [];
      for (const c of cur.comment.filter((x) => !/^TODO|^https?:/.test(x))) { lead.push(c); if (/\.$/.test(c)) break; }
      const text = [...lead, ...(tail ? [tail] : [])].join(' ').trim();
      list.push({ pieces: cur.pieces, spells: [...ids], text, kind, ...(helper && kind === 'custom' ? { helper } : {}), ...(chance !== undefined && kind === 'custom' ? { chance } : {}) });
      cur = undefined;
    };
    for (const raw of lines) {
      const line = raw.trim();
      const b = line.match(/^(\d+): (.*)$/);
      if (b) { flush(); cur = { pieces: Number(b[1]), head: b[2], body: [], comment }; comment = []; continue; }
      if (line.startsWith('//')) { (cur && cur.body.length ? cur.body : comment).push(line.replace(/^\/\/ ?/, '')); if (cur && !cur.body.length) { /* Kommentar vor dem nächsten Bonus */ } continue; }
      if (cur) cur.body.push(line);
    }
    flush();
    bonuses.set(id, list);
  }
}
handWritten('sim/common/forever/items_sets.go');
handWritten('sim/shaman/item_sets.go');

// ------------------------------------------------------------------ Ausgabe
const out: { meta: Record<string, string>; sets: Record<string, unknown>; spells: Record<string, RawSpell> } = {
  meta: {
    quelle: 'wowsims/forever: assets/database/db.json, sim/common/forever/item_sets*.go, sim/shaman/item_sets.go, sim/core/spelldata/spells_auto_gen.go',
    lizenz: 'MIT, Copyright (c) 2022 wowsims team – https://github.com/wowsims/forever',
    erzeugt: new Date().toISOString().slice(0, 10),
  },
  sets: {},
  spells: {},
};
const need = new Set<number>();
const addSpell = (id: number, depth = 0) => {
  if (need.has(id) || depth > 3) return;
  const s = spells.get(id);
  if (!s) return;
  need.add(id);
  for (const e of s.effects) if (e.trigger) addSpell(e.trigger, depth + 1);
};
let n = 0;
for (const [id, m] of [...members].sort((a, b) => a[0] - b[0])) {
  if (!m.wearable) continue;
  const list = bonuses.get(id) ?? [];
  const rates = (db.setBonusProcRates ?? []).filter((r) => r.setId === id);
  for (const b of list) for (const s of b.spells) addSpell(s);
  out.sets[id] = {
    name: m.name,
    items: m.items.sort((a, b) => a - b),
    bonuses: list.sort((a, b) => a.pieces - b.pieces),
    ...(rates.length ? { procRates: rates.map((r) => ({ pieces: r.pieces, ...r.rate })) } : {}),
  };
  n++;
}
for (const id of [...need].sort((a, b) => a - b)) out.spells[id] = spells.get(id)!;
writeFileSync(new URL('../src/data/itemSets.json', import.meta.url), JSON.stringify(out, null, 0).replace(/},"(\d+)":/g, '},\n"$1":') + '\n');
console.log(n, 'Sets,', need.size, 'Spells');
