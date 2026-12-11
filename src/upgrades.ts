/**
 * Gear-Upgrades aus Dungeon-Loot: Jedes Item bekommt einen Wert in „AP-Äquivalent“
 * (Summe aus Stat × Stat Weight) und wird je Slot mit dem angelegten Item verglichen.
 * Das ist bewusst keine Simulation: Procs, Use-Effekte, Waffentempo und Caps gehen nicht ein
 * und werden als Hinweis angezeigt.
 */
import { COMBAT_CONSTANTS } from './data/shaman.ts';
import { LOOT, type LootItem, type LootSlot } from './data/loot.ts';
import { parseItemTooltip, parseProcs, parseWeaponTooltip } from './import.ts';
import { applyItemRate } from './data/procRates.ts';
import { parseProcBuffs, parseUseDamage, parseUseEffects, procAverage, procBuffAverage, useAverageStats, type ProcBuff, type UseEffect } from './effects.ts';
import { simulate } from './sim.ts';
import type { Encounter, Profile, Stats, WeaponProc, WeaponType } from './types.ts';
import type { WeightResult } from './weights.ts';

/** Gewicht je Punkt in AP. Prozentwerte (crit, hit, spellCrit, spellHit, expertise) je 1 %. */
export type ItemWeights = Partial<Record<keyof Stats | 'weaponDps' | 'procDps' | 'procPpm' | 'weaponSpeed', number>>;
// procDps: AP-Äquivalent je 1 DPS aus Procs (= 1 / DPS je AP); procPpm: Proc-Rate der Waffen-Procs (Standard 1)

/**
 * Mikes Weights, Troll Level 52, Questen (aus der Sim, Stand 2026-12-04).
 * mp5 ist aus Spirit abgeleitet (mp5 wirkt immer, Spirit nur außerhalb der 5-Sekunden-Regel:
 * 1 mp5 = 0,2 Mana/s, 1 Spirit = 0,125 Mana/s → 5,4 × 8/5 ≈ 8,6). Expertise aus der Boss-Sim.
 */
export const WEIGHTS_MIKE_52_QUESTEN: ItemWeights = {
  ap: 1, str: 2.0, agi: 1.4, int: 2.6, spi: 5.4, crit: 25, hit: 0, weaponDps: 12,
  spellPower: 2.9, natureSpellPower: 2.9, fireSpellPower: 0, mp5: 8.6, expertise: 39, spellCrit: 0, spellHit: 0, sta: 0,
};

/** Wie Questen, aber Hit zählt gegen Bosse (+3 Level) bis zum Cap mit 19 AP je 1 %. */
export const WEIGHTS_MIKE_52_BOSS: ItemWeights = { ...WEIGHTS_MIKE_52_QUESTEN, hit: 19 };

/** Übernimmt Weights aus statWeights() (Wert relativ zu 1 AP). */
export function weightsFromSim(results: WeightResult[]): ItemWeights {
  const w: ItemWeights = {};
  for (const r of results) w[r.stat] = Math.max(0, r.perAp);
  return w;
}

/** Waffen-DPS ohne Boni */
export const weaponDps = (wp: { min: number; max: number; speed: number }) => (wp.min + wp.max) / 2 / wp.speed;

export interface ScoredStats { stats: Partial<Stats>; weapon?: { min: number; max: number; speed: number }; procs?: WeaponProc[]; uses?: UseEffect[]; procBuffs?: ProcBuff[] }

/** Wert in AP-Äquivalent. */
export function scoreItem(item: ScoredStats, w: ItemWeights): number {
  let sum = 0;
  for (const [k, v] of Object.entries(item.stats) as [keyof Stats, number][]) {
    // stats.expertise ist in Punkten, das Gewicht je 1 %
    const val = k === 'expertise' ? v * COMBAT_CONSTANTS.expertisePerPoint : v;
    sum += val * (w[k] ?? 0);
  }
  if (item.weapon) sum += weaponDps(item.weapon) * (w.weaponDps ?? 0);
  // Benutzen-Effekte als Durchschnitt, Schadens-Procs über DPS je AP
  if (item.uses?.length) sum += scoreItem({ stats: useAverageStats(item.uses) }, w);
  if (item.procBuffs?.length) sum += scoreItem({ stats: procBuffAverage(item.procBuffs, w.procPpm ?? 1, w.weaponSpeed ?? 3) }, w);
  if (item.procs?.length && w.procDps) {
    for (const p of item.procs) sum += ((p.ppm ?? (p.chance !== undefined ? (p.chance * 60) / (w.weaponSpeed ?? 3) : w.procPpm ?? 1)) / 60) * procAverage(p) * w.procDps;
  }
  return sum;
}

/** Procs und Benutzen-Effekte aus Tooltip-Zeilen (für die Bewertung). */
export function effectsOf(lines: string[] | undefined, itemId?: number | string, weaponSpeed?: number): { procs?: WeaponProc[]; uses?: UseEffect[]; procBuffs?: ProcBuff[] } {
  const procs = [...applyItemRate(parseProcs(lines), itemId, weaponSpeed), ...parseUseDamage(lines)];
  const uses = parseUseEffects(lines);
  const procBuffs = applyItemRate(parseProcBuffs(lines), itemId, weaponSpeed);
  return { ...(procs.length ? { procs } : {}), ...(uses.length ? { uses } : {}), ...(procBuffs.length ? { procBuffs } : {}) };
}

// ---------------------------------------------------------------- angelegte Ausrüstung

/** Slots wie im Export (GetInventorySlotInfo) */
export type GearSlot =
  | 'head' | 'neck' | 'shoulder' | 'back' | 'chest' | 'wrist' | 'hands' | 'waist' | 'legs' | 'feet'
  | 'finger1' | 'finger2' | 'trinket1' | 'trinket2' | 'mainHand' | 'offHand' | 'ranged';

export interface EquippedItem extends ScoredStats {
  slot: GearSlot;
  id?: number;
  name: string;
  twoHand?: boolean;
}

/** Liest die angelegten Items aus einem /enhexport-JSON. */
export function gearFromExport(json: string | { gear?: Record<string, { link?: string; tooltip?: string[] }> }): EquippedItem[] {
  const d = typeof json === 'string' ? JSON.parse(json) : json;
  const out: EquippedItem[] = [];
  for (const [slot, it] of Object.entries(d.gear ?? {}) as [GearSlot, { link?: string; tooltip?: string[] }][]) {
    const lines = (it.tooltip ?? []).map((l) => l.replace(/\|c[0-9a-fA-F]{8}|\|r/g, ''));
    const wp = parseWeaponTooltip(lines);
    const id = Number(it.link?.match(/(?:item:)?(\d+)/)?.[1]);
    out.push({
      slot,
      ...(id ? { id } : {}),
      name: lines[0] ?? '?',
      // Verzauberungen bleiben beim Itemwechsel nicht erhalten, deshalb ohne „Enchanted:“ bewerten
      stats: parseItemTooltip(lines.filter((l) => !/^(Enchanted|Verzaubert):/i.test(l))),
      ...(wp ? { weapon: { min: wp.min, max: wp.max, speed: wp.speed }, twoHand: wp.twoHand } : {}),
      ...effectsOf(lines, id || undefined, wp?.speed),
    });
  }
  return out;
}

// ---------------------------------------------------------------- Vorschläge

export interface UpgradeOptions {
  level: number;
  /** Auch Items vorschlagen, die bis zu N Level über dir liegen (Vorausplanen). Standard 0. */
  lookahead?: number;
  /** Erlaubte Rüstungstypen. Standard: Stoff, Leder, Schwere Rüstung (ab Level 40). */
  armorTypes?: string[];
  /** Zweihand (Standard, wenn eine Zweihandwaffe angelegt ist) oder Einhand + Schild/Nebenhand */
  weaponMode?: 'twoHand' | 'oneHand';
  /** Raids einbeziehen (Standard: nein) */
  includeRaids?: boolean;
  /** Items, die nur aus Classic-Daten bekannt sind (Standard: ja, markiert) */
  includeClassic?: boolean;
  /** Mindest-Qualität (2 = grün, 3 = blau, 4 = episch). Standard 2. */
  minQuality?: number;
  /** Fraktion für Quest-Belohnungen. Standard: aus der Rasse, sonst beide. */
  faction?: 'horde' | 'alliance';
  /** Nur diese Instanzen (Schlüssel wie BRD, SCHOLO …) */
  instances?: string[];
  /** Vorschläge je Slot. Standard 3. */
  perSlot?: number;
  /** Mindestgewinn in AP-Äquivalent. Standard 1. */
  minGain?: number;
}

export interface LootSource {
  instance: string;
  instanceKey: string;
  kind: 'dungeon' | 'raid';
  /** Boss oder „Quest: …“ */
  from: string;
  wing?: string;
  tag?: string;
  /** Classic-Dropchance in %, falls bekannt */
  chance?: number;
  /** Ab welchem Level erreichbar: Instanz/Flügel bzw. Quest-Mindestlevel */
  minLevel: number;
}

export interface UpgradeSuggestion {
  id: number;
  name: string;
  quality: number;
  sub?: string;
  reqLevel?: number;
  score: number;
  /** Gewinn gegenüber dem ersetzten Item in AP-Äquivalent */
  gain: number;
  /** Welches angelegte Item ersetzt würde */
  replaces?: string;
  replacesSlot?: GearSlot;
  source: LootItem['source'];
  where: LootSource[];
  stats: Partial<Stats>;
  weapon?: { min: number; max: number; speed: number; dps: number };
  /** Nicht bewertete Effekte und Hinweise */
  notes: string[];
}

export interface SlotUpgrades {
  slot: string;
  current: { name: string; score: number }[];
  upgrades: UpgradeSuggestion[];
}

const SHAMAN_CLASS_ID = 7;
const SHAMAN_WEAPONS = new Set(['axe', 'mace', 'dagger', 'fist', 'staff']);

const SHAMAN_CLASS_MASK = 64;

/** Wo droppt ein Item? (Item-ID → Quellen) Quests anderer Klassen und Fraktionen fallen weg. */
export function lootSources(opts: { includeRaids?: boolean; faction?: 'horde' | 'alliance' } = {}): Map<number, LootSource[]> {
  const map = new Map<number, LootSource[]>();
  const push = (id: number, src: LootSource) => {
    const list = map.get(id) ?? [];
    if (!list.some((x) => x.instanceKey === src.instanceKey && x.from === src.from)) list.push(src);
    map.set(id, list);
  };
  const sideOk = (side?: number) =>
    !opts.faction || side === undefined || side === 3 || side === (opts.faction === 'alliance' ? 1 : 2);
  for (const inst of LOOT.instances) {
    if (inst.kind === 'raid' && !(opts.includeRaids ?? true)) continue;
    const base = { instance: inst.name, instanceKey: inst.key, kind: inst.kind };
    for (const b of inst.bosses) {
      const minLevel = (b.wing && inst.wings?.[b.wing]?.[0]) || inst.minLevel;
      for (const id of b.loot) {
        push(id, {
          ...base, from: b.trash ? 'Trash' : b.unconfirmed ? 'Boss unbestätigt' : b.name, minLevel,
          ...(b.wing ? { wing: b.wing } : {}), ...(b.tag ? { tag: b.tag } : {}),
          ...(b.pct?.[id] !== undefined ? { chance: b.pct[id] } : {}),
        });
      }
    }
    for (const q of inst.quests) {
      if (q.classMask && !(q.classMask & SHAMAN_CLASS_MASK)) continue;
      if (!sideOk(q.side)) continue;
      for (const id of q.items) push(id, { ...base, from: `Quest: ${q.name}`, minLevel: q.req ?? q.level ?? inst.minLevel });
    }
  }
  return map;
}

function usable(item: LootItem, o: Required<Pick<UpgradeOptions, 'level' | 'lookahead' | 'minQuality' | 'includeClassic'>> & { armorTypes: string[] }): boolean {
  if (item.quality < o.minQuality) return false;
  if (!o.includeClassic && item.source === 'classic') return false;
  if ((item.reqLevel ?? 0) > o.level + o.lookahead) return false;
  if (item.classes && !item.classes.includes(SHAMAN_CLASS_ID)) return false;
  switch (item.slot) {
    case 'ranged': return false;
    case 'relic': return item.sub === 'totem';
    case 'head': case 'shoulder': case 'chest': case 'wrist': case 'hands': case 'waist': case 'legs': case 'feet':
      return item.sub === undefined || o.armorTypes.includes(item.sub);
    case 'twoHand': case 'mainHand': case 'oneHand': case 'offHand':
      return SHAMAN_WEAPONS.has(item.sub ?? '');
    default: return true;
  }
}

/** Welche Loot-Slots füllen welchen Ausrüstungsplatz? */
function slotGroups(mode: 'twoHand' | 'oneHand'): { key: string; gear: GearSlot[]; loot: LootSlot[] }[] {
  const g: { key: string; gear: GearSlot[]; loot: LootSlot[] }[] = [
    'head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet',
  ].map((s) => ({ key: s, gear: [s as GearSlot], loot: [s as LootSlot] }));
  g.push({ key: 'finger', gear: ['finger1', 'finger2'], loot: ['finger'] });
  g.push({ key: 'trinket', gear: ['trinket1', 'trinket2'], loot: ['trinket'] });
  if (mode === 'twoHand') g.push({ key: 'twoHand', gear: ['mainHand'], loot: ['twoHand'] });
  else {
    g.push({ key: 'mainHand', gear: ['mainHand'], loot: ['mainHand', 'oneHand'] });
    g.push({ key: 'offHand', gear: ['offHand'], loot: ['shield', 'heldInOffHand'] });
  }
  g.push({ key: 'relic', gear: ['ranged'], loot: ['relic'] });
  return g;
}

function resolveOptions(equipped: EquippedItem[], opts: UpgradeOptions) {
  return {
    lookahead: 0, minQuality: 2, includeClassic: true, includeRaids: false, perSlot: 3, minGain: 1,
    armorTypes: opts.level >= 40 ? ['cloth', 'leather', 'mail'] : ['cloth', 'leather'],
    weaponMode: equipped.find((e) => e.slot === 'mainHand')?.twoHand === false ? 'oneHand' as const : 'twoHand' as const,
    ...opts,
  };
}
type Resolved = ReturnType<typeof resolveOptions>;

/** Alle nutzbaren Kandidaten einer Slotgruppe mit Gewinn gegenüber dem (schwächeren) angelegten Item. */
function collectCandidates(
  group: { key: string; gear: GearSlot[]; loot: LootSlot[] }, equipped: EquippedItem[], weights: ItemWeights,
  o: Resolved, sources: Map<number, LootSource[]>,
): { current: { slot: GearSlot; name: string; score: number }[]; candidates: UpgradeSuggestion[] } {
  const maxLevel = o.level + o.lookahead;
  const equippedIds = new Set(equipped.map((e) => e.id).filter(Boolean));
  const current = group.gear.map((s) => {
    const e = equipped.find((x) => x.slot === s);
    // Ein leerer Slot zählt 0
    return { slot: s, name: e?.name ?? '(leer)', score: e ? scoreItem(e, weights) : 0 };
  });
  // Ringe/Schmuck: das schwächere Teil wird ersetzt
  const weakest = current.reduce((a, b) => (b.score < a.score ? b : a));
  const curWeapon = equipped.find((e) => e.slot === 'mainHand')?.weapon;
  const candidates: UpgradeSuggestion[] = [];
  for (const [idStr, item] of Object.entries(LOOT.items)) {
    const id = Number(idStr);
    if (!group.loot.includes(item.slot) || equippedIds.has(id)) continue;
    const where = (sources.get(id) ?? [])
      .filter((s) => (!o.instances || o.instances.includes(s.instanceKey)) && s.minLevel <= maxLevel)
      .sort((a, b) => a.minLevel - b.minLevel);
    if (where.length === 0 || !usable(item, o)) continue;
    const fx = effectsOf(item.extra, id, item.weapon?.speed);
    const score = scoreItem({ ...item, ...fx }, weights);
    const notes = [...(item.extra ?? [])];
    if (fx.procs || fx.uses || fx.procBuffs) notes.unshift('Effekt eingerechnet: ' + [...(fx.procs ?? []).map((p) => p.use ? 'Benutzen-Schaden' : p.rateSource ? `Proc (${p.ppm !== undefined ? p.ppm.toFixed(2).replace('.', ',') + '/min' : Math.round((p.chance ?? 0) * 100) + ' %'}, ${p.rateSource})` : 'Proc'), ...(fx.uses ?? []).map(() => 'Benutzen-Buff (Durchschnitt)'), ...(fx.procBuffs ?? []).map(() => 'Proc-Buff (Durchschnitt)')].join(', '));
    if (item.source === 'classic') notes.unshift('Nur Classic-Daten: in Forever evtl. ersetzt oder geändert');
    if (item.source === 'forever-unbestätigt') notes.unshift('Datamined, Boss noch nicht bestätigt');
    if (item.randomSuffix) notes.unshift('Zufallswerte („of the …“): Bewertung ohne Bonuswerte');
    if ((item.reqLevel ?? 0) > o.level) notes.unshift(`Erst ab Level ${item.reqLevel}`);
    if (item.weapon && curWeapon && Math.abs(curWeapon.speed - item.weapon.speed) >= 0.3) {
      notes.push(`Tempo ${item.weapon.speed.toFixed(2)} statt ${curWeapon.speed.toFixed(2)}`);
    }
    candidates.push({
      id, name: item.name, quality: item.quality, ...(item.sub ? { sub: item.sub } : {}),
      ...(item.reqLevel ? { reqLevel: item.reqLevel } : {}),
      score, gain: score - weakest.score, replaces: weakest.name, replacesSlot: weakest.slot, source: item.source, where,
      stats: item.stats, ...(item.weapon ? { weapon: { ...item.weapon, dps: weaponDps(item.weapon) } } : {}),
      notes,
    });
  }
  return { current, candidates };
}

function topUnique(c: UpgradeSuggestion[], n: number, minGain: number): UpgradeSuggestion[] {
  // Gleichnamige Items (z. B. Quest- und Bossversion) nur einmal
  const seen = new Set<string>();
  return [...c].sort((a, b) => b.gain - a.gain).filter((x) => x.gain >= minGain && !seen.has(x.name) && seen.add(x.name)).slice(0, n);
}

/**
 * Schlägt je Slot die besten Dungeon-Items vor, die besser sind als das angelegte.
 * Bei Ringen und Schmuck wird gegen das schwächere der beiden verglichen.
 */
export function suggestUpgrades(equipped: EquippedItem[], weights: ItemWeights, opts: UpgradeOptions): SlotUpgrades[] {
  const o = resolveOptions(equipped, opts);
  const sources = lootSources({ includeRaids: o.includeRaids, faction: o.faction });
  const result: SlotUpgrades[] = [];
  for (const group of slotGroups(o.weaponMode)) {
    const { current, candidates } = collectCandidates(group, equipped, weights, o, sources);
    result.push({ slot: group.key, current: current.map(({ name, score }) => ({ name, score })), upgrades: topUnique(candidates, o.perSlot, o.minGain) });
  }
  return result.sort((a, b) => (b.upgrades[0]?.gain ?? 0) - (a.upgrades[0]?.gain ?? 0));
}

/**
 * Waffen genauer: Die besten `pool` Waffen (nach Stat Weights) werden mit der Sim verglichen,
 * weil Tempo, Stormstrike und Windfury in den Weights nicht stecken. Gewinn = DPS-Plus
 * umgerechnet in AP-Äquivalent (DPS je AP aus derselben Sim). Ersetzt den Waffen-Eintrag.
 */
export function simWeaponUpgrades(
  equipped: EquippedItem[], weights: ItemWeights, opts: UpgradeOptions, profile: Profile, enc: Encounter,
  { pool = 12, iterations = 2000 } = {},
): { slot: SlotUpgrades; baseDps: number } | undefined {
  const o = resolveOptions(equipped, opts);
  const group = slotGroups(o.weaponMode).find((g) => g.key === 'twoHand' || g.key === 'mainHand')!;
  const cur = equipped.find((e) => e.slot === 'mainHand');
  if (!cur?.weapon) return undefined;
  const sources = lootSources({ includeRaids: o.includeRaids, faction: o.faction });
  const { current, candidates } = collectCandidates(group, equipped, weights, o, sources);
  const dpsOf = (p: Profile) => simulate(p, enc, iterations).dps;
  const baseDps = dpsOf(profile);
  const dpsPerAp = (dpsOf({ ...profile, gear: { ...profile.gear, ap: (profile.gear.ap ?? 0) + 100 } }) - baseDps) / 100;
  if (dpsPerAp <= 0) return undefined;
  const sims = topUnique(candidates, pool, -Infinity).map((c) => {
    const gear = { ...profile.gear };
    for (const k of new Set([...Object.keys(cur.stats), ...Object.keys(c.stats)]) as Set<keyof Stats>) {
      gear[k] = (gear[k] ?? 0) - (cur.stats[k] ?? 0) + (c.stats[k] ?? 0);
    }
    const type = (['axe', 'mace', 'dagger', 'fist', 'staff'] as WeaponType[]).find((t) => t === c.sub) ?? 'mace';
    // Procs anderer Items behalten, die der alten Waffe ersetzen; Benutzen-Werte der neuen Waffe als Durchschnitt
    const keep = (profile.weapon.procs ?? []).filter((x) => !(cur.procs ?? []).some((y) => y.text === x.text));
    const fx = effectsOf(c.notes, c.id, c.weapon?.speed);
    const procs = [...keep, ...(fx.procs ?? [])];
    for (const [k, v] of Object.entries(useAverageStats(fx.uses ?? [])) as [keyof Stats, number][]) gear[k] = (gear[k] ?? 0) + v;
    for (const [k, v] of Object.entries(useAverageStats(cur.uses ?? [])) as [keyof Stats, number][]) gear[k] = (gear[k] ?? 0) - v;
    const ppm = profile.weaponProcPpm ?? 1;
    for (const [k, v] of Object.entries(procBuffAverage(fx.procBuffs ?? [], ppm, c.weapon?.speed)) as [keyof Stats, number][]) gear[k] = (gear[k] ?? 0) + v;
    for (const [k, v] of Object.entries(procBuffAverage(cur.procBuffs ?? [], ppm, cur.weapon?.speed)) as [keyof Stats, number][]) gear[k] = (gear[k] ?? 0) - v;
    const p: Profile = { ...profile, gear, weapon: { min: c.weapon!.min, max: c.weapon!.max, speed: c.weapon!.speed, twoHand: group.key === 'twoHand', type, ...(procs.length ? { procs } : {}) } };
    const dps = dpsOf(p);
    return { ...c, gain: (dps - baseDps) / dpsPerAp, notes: [`Sim: ${((dps - baseDps >= 0 ? '+' : '') + (dps - baseDps).toFixed(1)).replace('.', ',')} DPS`, ...c.notes] };
  });
  return {
    baseDps,
    slot: { slot: group.key, current: current.map(({ name }) => ({ name, score: 0 })), upgrades: topUnique(sims, o.perSlot, o.minGain) },
  };
}
