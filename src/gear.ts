/**
 * Ausrüstung als einzelne Items: aus Tooltips lesen, zu Werten aufsummieren und den
 * Gear-Optimierer („bestes Gear aus den Taschen“) rechnen.
 */
import { handledEffectTexts, mayAffectDamage, parseConditional, parseItemMods, parseProcBuffs, type ProcBuff, parseCostReduction, parseUseDamage, parseUseEffects, useAverageStats, type UseEffect } from './effects.ts';
import { parseItemTooltip, parseProcs, parseWeaponTooltip } from './import.ts';
import { applyItemRate } from './data/procRates.ts';
import { countSetPieces, mergeMods, setOfItem } from './sets.ts';
import { simulate } from './sim.ts';
import type { ConditionalStats, CostKey, Encounter, Profile, SetMods, Stats, Weapon, WeaponProc } from './types.ts';

export const GEAR_SLOTS = [
  'head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet',
  'finger1', 'finger2', 'trinket1', 'trinket2', 'mainHand', 'offHand', 'ranged',
] as const;
export type GearSlot = (typeof GEAR_SLOTS)[number];

export const SLOT_LABELS: Record<GearSlot, string> = {
  head: 'Kopf', neck: 'Hals', shoulder: 'Schultern', back: 'Rücken', chest: 'Brust', wrist: 'Handgelenke',
  hands: 'Hände', waist: 'Taille', legs: 'Beine', feet: 'Füße', finger1: 'Ring 1', finger2: 'Ring 2',
  trinket1: 'Schmuck 1', trinket2: 'Schmuck 2', mainHand: 'Waffe', offHand: 'Schildhand', ranged: 'Totem',
};

export type ItemKind =
  | 'head' | 'neck' | 'shoulder' | 'back' | 'chest' | 'wrist' | 'hands' | 'waist' | 'legs' | 'feet'
  | 'finger' | 'trinket' | 'twoHand' | 'oneHand' | 'offHand' | 'relic';

export interface GearItem {
  /** Eindeutig je Exemplar */
  key: string;
  itemId?: string;
  name: string;
  kind: ItemKind;
  stats: Partial<Stats>;
  weapon?: Weapon;
  reqLevel?: number;
  /** Unique-Equipped: nur einmal gleichzeitig tragbar */
  unique?: boolean;
  where: 'equipped' | 'bag' | 'bank' | 'manual';
  /** Grund, warum der Schamane es nicht tragen kann */
  unusable?: string;
  /** Effekte, die der Sim nicht abbildet (Procs, Benutzen-Effekte) */
  unmodeled: string[];
  /** „Chance on hit“-Procs an Nicht-Waffen (Schmuck, Ringe, Rüstung) */
  procs?: WeaponProc[];
  /** „Use:“-Effekte mit Werte-Buff (Durchschnitt über die Abklingzeit) */
  uses?: UseEffect[];
  /** Temporäre Werte aus „Chance on hit“ (Tempo, AP), gemittelt mit der Proc-Rate */
  procBuffs?: ProcBuff[];
  /** Werte nur gegen Gegnertyp X oder in Wald/Grasland */
  conditional?: ConditionalStats[];
  /** Mana-Ersparnis für Zauber (Totem-Relikte) */
  costReduction?: Partial<Record<CostKey, number>>;
  /** Prozentboni auf einzelne Zauber */
  mods?: SetMods;
  tooltip?: string[];
}

export type Equipped = Partial<Record<GearSlot, GearItem>>;

const EQUIP_LOC: Record<string, ItemKind | null> = {
  INVTYPE_HEAD: 'head', INVTYPE_NECK: 'neck', INVTYPE_SHOULDER: 'shoulder', INVTYPE_CLOAK: 'back',
  INVTYPE_CHEST: 'chest', INVTYPE_ROBE: 'chest', INVTYPE_WRIST: 'wrist', INVTYPE_HAND: 'hands',
  INVTYPE_WAIST: 'waist', INVTYPE_LEGS: 'legs', INVTYPE_FEET: 'feet', INVTYPE_FINGER: 'finger',
  INVTYPE_TRINKET: 'trinket', INVTYPE_2HWEAPON: 'twoHand', INVTYPE_WEAPON: 'oneHand',
  INVTYPE_WEAPONMAINHAND: 'oneHand', INVTYPE_SHIELD: 'offHand', INVTYPE_HOLDABLE: 'offHand',
  INVTYPE_RELIC: 'relic', INVTYPE_WEAPONOFFHAND: null, INVTYPE_RANGED: null, INVTYPE_RANGEDRIGHT: null,
  INVTYPE_THROWN: null, INVTYPE_BODY: null, INVTYPE_TABARD: null,
};

const SLOT_KIND: Record<GearSlot, ItemKind> = {
  head: 'head', neck: 'neck', shoulder: 'shoulder', back: 'back', chest: 'chest', wrist: 'wrist',
  hands: 'hands', waist: 'waist', legs: 'legs', feet: 'feet', finger1: 'finger', finger2: 'finger',
  trinket1: 'trinket', trinket2: 'trinket', mainHand: 'oneHand', offHand: 'offHand', ranged: 'relic',
};

/** Welche Slots ein Item-Typ belegen kann */
export function slotsFor(kind: ItemKind): GearSlot[] {
  switch (kind) {
    case 'finger': return ['finger1', 'finger2'];
    case 'trinket': return ['trinket1', 'trinket2'];
    case 'twoHand': case 'oneHand': return ['mainHand'];
    case 'offHand': return ['offHand'];
    case 'relic': return ['ranged'];
    default: return [kind];
  }
}

function kindFromTooltip(lines: string[]): ItemKind | null | undefined {
  for (const l of lines.slice(1, 6)) {
    const first = l.split('|')[0].trim();
    switch (first) {
      case 'Head': return 'head';
      case 'Neck': return 'neck';
      case 'Shoulder': return 'shoulder';
      case 'Back': return 'back';
      case 'Chest': return 'chest';
      case 'Wrist': return 'wrist';
      case 'Hands': return 'hands';
      case 'Waist': return 'waist';
      case 'Legs': return 'legs';
      case 'Feet': return 'feet';
      case 'Finger': return 'finger';
      case 'Trinket': return 'trinket';
      case 'Two-Hand': return 'twoHand';
      case 'One-Hand': case 'Main Hand': return 'oneHand';
      case 'Off Hand': return /Shield/i.test(l) ? 'offHand' : null;
      case 'Held In Off-hand': return 'offHand';
      case 'Relic': return 'relic';
      case 'Ranged': case 'Thrown': return null;
    }
  }
  return undefined;
}

/** Kann ein Schamane auf diesem Level das Item tragen? (Grund oder undefined) */
function unusableReason(lines: string[], kind: ItemKind, level: number): string | undefined {
  const typeLine = lines.slice(1, 6).find((l) => l.includes('|') && !/Durability|Damage/.test(l)) ?? '';
  const sub = typeLine.split('|')[1]?.trim() ?? '';
  if (/^Plate$/i.test(sub)) return 'Platte';
  if (/^Mail$/i.test(sub) && level < 40) return 'Schwere Rüstung erst ab Level 40';
  if (/^(Sword|Polearm|Bow|Gun|Crossbow|Wand|Thrown|Libram|Idol|Fishing Poles?)$/i.test(sub)) return `${sub} kann der Schamane nicht benutzen`;
  if (kind === 'relic' && sub && !/Totem/i.test(sub)) return 'kein Totem';
  const cls = lines.find((l) => /^Classes:/i.test(l));
  if (cls && !/Shaman/i.test(cls)) return cls;
  return undefined;
}

let manualCounter = 0;

/**
 * Ein Item aus Tooltip-Zeilen lesen. `equipLoc` (aus dem Addon) oder `slot` (angelegtes Item)
 * legen den Typ fest, sonst wird er aus dem Tooltip gelesen. Liefert undefined für Items,
 * die keinen Schamanen-Slot haben (Fernkampf, Hemd, Wappenrock).
 */
export function parseItem(opts: {
  tooltip: string[] | undefined;
  link?: string;
  equipLoc?: string;
  slot?: GearSlot;
  where: GearItem['where'];
  level: number;
  index?: number;
}): GearItem | undefined {
  const lines = opts.tooltip ?? [];
  if (lines.length === 0) return undefined;
  let kind: ItemKind | null | undefined = opts.equipLoc !== undefined ? EQUIP_LOC[opts.equipLoc] : undefined;
  if (kind === undefined) kind = kindFromTooltip(lines);
  if (kind === undefined && opts.slot) kind = SLOT_KIND[opts.slot];
  if (!kind) return undefined;
  if (opts.slot === 'mainHand' && kind !== 'twoHand') kind = 'oneHand';

  const itemId = opts.link?.split(':')[0];
  const req = lines.map((l) => l.match(/^Requires Level (\d+)/i)).find(Boolean);
  const reqLevel = req ? Number(req[1]) : undefined;
  const weapon = kind === 'twoHand' || kind === 'oneHand' ? parseWeaponTooltip(lines) : undefined;
  if (weapon?.procs) applyItemRate(weapon.procs, itemId, weapon.speed);
  const { procs, uses, procBuffs, conditional, costReduction, mods, unmodeled } = itemEffects(lines, weapon, itemId);
  let unusable = unusableReason(lines, kind, opts.level);
  if (!unusable && reqLevel && reqLevel > opts.level) unusable = `erst ab Level ${reqLevel}`;
  return {
    key: `${opts.where}:${opts.slot ?? opts.index ?? ++manualCounter}:${opts.link ?? lines[0]}`,
    itemId,
    name: lines[0],
    kind,
    stats: parseItemTooltip(lines),
    weapon,
    reqLevel,
    unique: lines.some((l) => /^Unique/i.test(l)),
    where: opts.where,
    unusable,
    unmodeled,
    ...(procs.length ? { procs } : {}),
    ...(uses.length ? { uses } : {}),
    ...(procBuffs.length ? { procBuffs } : {}),
    ...(conditional.length ? { conditional } : {}),
    ...(Object.keys(costReduction).length ? { costReduction } : {}),
    ...(Object.keys(mods).length ? { mods } : {}),
    tooltip: lines,
  };
}

/** Effekte eines Items: Procs (außer Waffen-Procs, die stecken in weapon.procs), Benutzen-Buffs, Rest. */
export function itemEffects(lines: string[], weapon?: Weapon, itemId?: string | number): { procs: WeaponProc[]; uses: UseEffect[]; procBuffs: ProcBuff[]; conditional: ConditionalStats[]; costReduction: Partial<Record<CostKey, number>>; mods: SetMods; unmodeled: string[] } {
  const procBuffs = applyItemRate(parseProcBuffs(lines), itemId, weapon?.speed);
  const procs = [...(weapon ? [] : applyItemRate(parseProcs(lines), itemId)), ...parseUseDamage(lines)];
  const uses = parseUseEffects(lines);
  const conditional = parseConditional(lines);
  const costs = parseCostReduction(lines);
  const costReduction: Partial<Record<CostKey, number>> = {};
  for (const c of costs) for (const [k, v] of Object.entries(c.red) as [CostKey, number][]) costReduction[k] = (costReduction[k] ?? 0) + v;
  const handled = handledEffectTexts([...(weapon?.procs ?? []), ...procs], uses);
  const itemMods = parseItemMods(lines);
  const mods: SetMods = {};
  for (const m of itemMods) mergeMods(mods, m.mods);
  for (const c of [...conditional, ...costs, ...procBuffs, ...itemMods]) handled.add(c.text);
  // Jede Equip-, Use- und Chance-on-hit-Zeile, aus der kein Parser etwas gelesen hat, wird gemeldet
  const unmodeled = lines.filter((l) => !handled.has(l.trim()) && mayAffectDamage(l) && Object.keys(parseItemTooltip([l])).length === 0);
  return { procs, uses, procBuffs, conditional, costReduction, mods, unmodeled };
}

/** Effekte eines gespeicherten Items neu einlesen (nach Parser-Updates). */
export function refreshItem(it: GearItem): void {
  if (!it.tooltip) return;
  // Ältere gespeicherte Items: Werte, die der Parser inzwischen zusätzlich liest
  it.stats = parseItemTooltip(it.tooltip);
  if (it.weapon) { const p = applyItemRate(parseProcs(it.tooltip), it.itemId, it.weapon.speed); if (p.length) it.weapon.procs = p; else delete it.weapon.procs; }
  const fx = itemEffects(it.tooltip, it.weapon, it.itemId);
  it.unmodeled = fx.unmodeled;
  if (fx.procs.length) it.procs = fx.procs; else delete it.procs;
  if (fx.uses.length) it.uses = fx.uses; else delete it.uses;
  if (fx.procBuffs.length) it.procBuffs = fx.procBuffs; else delete it.procBuffs;
  if (fx.conditional.length) it.conditional = fx.conditional; else delete it.conditional;
  if (Object.keys(fx.costReduction).length) it.costReduction = fx.costReduction; else delete it.costReduction;
  if (Object.keys(fx.mods).length) it.mods = fx.mods; else delete it.mods;
}

/** Summe der Werte aller angelegten Items */
export function gearStats(eq: Equipped): Partial<Stats> {
  const out: Partial<Stats> = {};
  for (const it of Object.values(eq)) {
    if (!it) continue;
    for (const [k, v] of Object.entries(it.stats) as [keyof Stats, number][]) out[k] = (out[k] ?? 0) + v;
    if (it.uses) for (const [k, v] of Object.entries(useAverageStats(it.uses)) as [keyof Stats, number][]) out[k] = (out[k] ?? 0) + v;
  }
  return out;
}

/** Profil mit diesem Gear: Werte = Items + Korrektur, Waffe aus dem Waffenslot. */
export function applyGear(profile: Profile, eq: Equipped, extra: Partial<Stats> = {}): Profile {
  const gear = gearStats(eq);
  for (const [k, v] of Object.entries(extra) as [keyof Stats, number][]) gear[k] = (gear[k] ?? 0) + (v ?? 0);
  const w = eq.mainHand?.weapon;
  const weapon = w ? { ...w, twoHand: eq.mainHand!.kind === 'twoHand' } : { ...profile.weapon };
  // Procs von Schmuck, Ringen und Rüstung lösen wie Waffen-Procs bei Nahkampftreffern aus
  const extraProcs = Object.values(eq).flatMap((it) => it?.procs ?? []);
  if (extraProcs.length) weapon.procs = [...(w ? w.procs ?? [] : (profile.weapon.procs ?? []).filter((p) => !extraProcs.some((x) => x.text === p.text))), ...extraProcs];
  const items = Object.values(eq).filter((x): x is GearItem => !!x);
  // Proc-Buffs (Tempo/AP auf Zeit) werden im Kampf gewürfelt (jeder Nahkampftreffer, auch Windfury und Stormstrike)
  const procBuffs = items.flatMap((it) => it.procBuffs ?? []);
  const conditional = items.flatMap((it) => it.conditional ?? []);
  const costReduction: Partial<Record<CostKey, number>> = {};
  for (const it of items) for (const [k, v] of Object.entries(it.costReduction ?? {}) as [CostKey, number][]) costReduction[k] = (costReduction[k] ?? 0) + v;
  const mods = items.reduce<SetMods>((a, it) => mergeMods(a, it.mods ?? {}), {});
  const out: Profile = { ...profile, gear, weapon };
  if (Object.keys(mods).length) out.setMods = mods; else delete out.setMods;
  // Set-Boni: Teile je Set aus den Item-IDs, eingerechnet in computeStats/Sim (src/sets.ts)
  const itemSets = countSetPieces(items.map((it) => it.itemId));
  if (Object.values(itemSets).some((n) => n >= 2)) out.itemSets = itemSets; else delete out.itemSets;
  if (conditional.length) out.conditional = conditional; else delete out.conditional;
  if (procBuffs.length) out.procBuffs = procBuffs; else delete out.procBuffs;
  if (Object.keys(costReduction).length) out.costReduction = costReduction; else delete out.costReduction;
  return out;
}

const it2h = (items: (GearItem | undefined)[]) => items.some((it) => it?.kind === 'twoHand');

const sig = (eq: Equipped) => GEAR_SLOTS.map((s) => eq[s]?.key ?? '').join('|');

/** Verletzt die Kombination Unique-Equipped oder ein Exemplar doppelt? */
function conflicts(eq: Equipped): boolean {
  const keys = new Set<string>();
  const uniq = new Set<string>();
  for (const it of Object.values(eq)) {
    if (!it) continue;
    if (keys.has(it.key)) return true;
    keys.add(it.key);
    if (it.unique) {
      const id = it.itemId ?? it.name;
      if (uniq.has(id)) return true;
      uniq.add(id);
    }
  }
  if (eq.mainHand?.kind === 'twoHand' && eq.offHand) return true;
  return false;
}

export interface GearChange { slot: GearSlot; from?: GearItem; to?: GearItem }

export interface GearOptResult {
  equipped: Equipped;
  baseDps: number;
  bestDps: number;
  stdErr: number;
  changes: GearChange[];
  evaluated: number;
}

/**
 * Koordinatensuche: Slot-Gruppe für Slot-Gruppe (Ringe und Schmuck als Paar, Waffe mit
 * Schildhand) die beste Wahl suchen, bis sich nichts mehr ändert. Alle Kandidaten werden mit
 * denselben Zufallszahlen simuliert, kleine Unterschiede sind dadurch belastbar.
 */
export function optimizeGear(
  profile: Profile,
  current: Equipped,
  pool: GearItem[],
  enc: Encounter,
  opts: { iter: number; finalIter: number; targetRelErr?: number; extra?: Partial<Stats>; onProgress?: (done: number, note: string) => void } = { iter: 400, finalIter: 3000 },
): GearOptResult {
  const items = [...Object.values(current).filter((x): x is GearItem => !!x), ...pool].filter((it) => !it.unusable);
  const uniqueItems = [...new Map(items.map((it) => [it.key, it])).values()];
  const ofKind = (...k: ItemKind[]) => uniqueItems.filter((it) => k.includes(it.kind));

  const cache = new Map<string, number>();
  let evaluated = 0;
  const score = (eq: Equipped) => {
    const s = sig(eq);
    let v = cache.get(s);
    if (v === undefined) {
      v = conflicts(eq) ? -Infinity : simulate(applyGear(profile, eq, opts.extra), enc, opts.iter, 4242).dps;
      cache.set(s, v);
      evaluated++;
      if (evaluated % 5 === 0) opts.onProgress?.(evaluated, '');
    }
    return v;
  };

  type Group = { slots: GearSlot[]; options: (GearItem | undefined)[][] };
  const groups: Group[] = [];
  for (const s of ['head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet'] as const) {
    groups.push({ slots: [s], options: [[undefined], ...ofKind(s).map((it) => [it])] });
  }
  groups.push({ slots: ['ranged'], options: [[undefined], ...ofKind('relic').map((it) => [it])] });
  for (const [k, slots] of [['finger', ['finger1', 'finger2']], ['trinket', ['trinket1', 'trinket2']]] as const) {
    const c: (GearItem | undefined)[] = [undefined, ...ofKind(k)];
    const opt: (GearItem | undefined)[][] = [];
    for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) opt.push([c[i], c[j]]);
    if (c.length === 1) opt.push([undefined, undefined]);
    groups.push({ slots: [...slots], options: opt });
  }
  {
    const opt: (GearItem | undefined)[][] = [];
    for (const w of ofKind('twoHand')) opt.push([w, undefined]);
    for (const w of ofKind('oneHand')) for (const o of [undefined, ...ofKind('offHand')]) opt.push([w, o]);
    if (opt.length === 0) opt.push([current.mainHand, current.offHand]);
    groups.push({ slots: ['mainHand', 'offHand'], options: opt });
  }

  const put = (eq: Equipped, s: GearSlot, it: GearItem | undefined) => { if (it) eq[s] = it; else delete eq[s]; };

  // Set-Boni wirken erst ab mehreren Teilen; Slot für Slot findet die Suche sie nicht. Darum je Set eine
  // Gruppe, die alle verfügbaren Teile auf einmal anlegt (danach verfeinert die normale Suche).
  const slotsOf: Partial<Record<ItemKind, GearSlot[]>> = {
    head: ['head'], neck: ['neck'], shoulder: ['shoulder'], back: ['back'], chest: ['chest'], wrist: ['wrist'], hands: ['hands'],
    waist: ['waist'], legs: ['legs'], feet: ['feet'], finger: ['finger1', 'finger2'], trinket: ['trinket1', 'trinket2'],
    twoHand: ['mainHand'], oneHand: ['mainHand'], offHand: ['offHand'], relic: ['ranged'],
  };
  const bySet = new Map<number, GearItem[]>();
  for (const it of uniqueItems) {
    const sid = setOfItem(it.itemId);
    if (sid !== undefined) bySet.set(sid, [...(bySet.get(sid) ?? []), it]);
  }
  for (const pieces of bySet.values()) {
    if (new Set(pieces.map((p) => p.itemId)).size < 2) continue;
    const slots: GearSlot[] = [];
    const opt: (GearItem | undefined)[] = [];
    for (const it of pieces) {
      const free = (slotsOf[it.kind] ?? []).find((sl) => !slots.includes(sl));
      if (!free || opt.some((o) => o?.itemId === it.itemId)) continue;
      slots.push(free);
      opt.push(it);
    }
    if (it2h(opt) && !slots.includes('offHand')) { slots.push('offHand'); opt.push(undefined); }
    groups.push({ slots, options: [opt] });
  }
  let best: Equipped = { ...current };
  let bestScore = score(best);
  for (let pass = 0; pass < 4; pass++) {
    let improved = false;
    for (const g of groups) {
      for (const o of g.options) {
        const cand: Equipped = { ...best };
        g.slots.forEach((s, i) => put(cand, s, o[i]));
        const v = score(cand);
        if (v > bestScore + 1e-9) { best = cand; bestScore = v; improved = true; }
      }
    }
    opts.onProgress?.(evaluated, `Durchgang ${pass + 1}`);
    if (!improved) break;
  }

  // Ringe und Schmuck in der alten Reihenfolge lassen, wenn eines davon bleibt
  for (const [a, b] of [['finger1', 'finger2'], ['trinket1', 'trinket2']] as const) {
    const x = best[a];
    const y = best[b];
    if ((y && y.key === current[a]?.key) || (x && x.key === current[b]?.key)) { put(best, a, y); put(best, b, x); }
  }

  const fin = (eq: Equipped, what: string) => simulate(applyGear(profile, eq, opts.extra), enc, opts.finalIter, 777, {
    targetRelErr: opts.targetRelErr,
    onProgress: (n, rel) => { if (n % 5000 === 0) opts.onProgress?.(evaluated, `${what}: ${n} Durchläufe, ±${(rel * 100).toFixed(3)} %`); },
  });
  const base = fin(current, 'Endrechnung aktuelles Gear');
  const top = sig(best) === sig(current) ? base : fin(best, 'Endrechnung neues Gear');
  const changes: GearChange[] = [];
  for (const s of GEAR_SLOTS) if ((best[s]?.key ?? '') !== (current[s]?.key ?? '')) changes.push({ slot: s, from: current[s], to: best[s] });
  return { equipped: best, baseDps: base.dps, bestDps: top.dps, stdErr: top.dpsStdErr, changes, evaluated };
}
