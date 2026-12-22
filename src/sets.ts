/**
 * Set-Boni: welche Sets wie viele Teile angelegt haben und was das bringt.
 *
 * Die Daten (Set-Mitglieder, Boni je Teilezahl, Spell-Effekte, gemessene Proc-Raten) kommen aus
 * wowsims/forever (src/data/itemSets.json, erzeugt mit tools/build-item-sets.ts). Hier werden die
 * Spell-Effekte in das Modell der Sim übersetzt:
 *  - feste Werte (AP, Zaubermacht, Hit, Crit, Tempo, Mana/5, Attribute, Rating) -> Gear-Werte
 *  - Werte nur gegen bestimmte Gegnertypen -> bedingte Werte
 *  - Procs (Buff auf Zeit, Schaden, DoT, Mana) -> Proc-Buffs bzw. Item-Procs mit Rate und Auslöser
 *  - Schamanen-Modifikatoren (Stormstrike-Abklingzeit, Zaubertempo) -> setMods
 * Was die Sim nicht abbildet, steht mit Text in `unmodeled`, damit es in der Oberfläche sichtbar ist.
 */
import SETS_JSON from './data/itemSets.json' with { type: 'json' };
import type { ConditionalStats, CreatureType, ProcBuff, ProcTrigger, Profile, SetMods, Stats, WeaponProc } from './types.ts';

interface RawEffect { type: string; aura?: string; base?: number; variance?: number; periodMs?: number; misc?: number; trigger?: number; mask?: Record<string, number>; family?: number }
interface RawSpell { id: number; name: string; school?: number; durationMs?: number; procChance?: number; rppm?: number; icdMs?: number; procFlags?: string; family?: number; effects: RawEffect[]; override?: string }
interface RawBonus { pieces: number; spells: number[]; text: string; kind: 'parsed' | 'inert' | 'custom' | 'unsupported'; helper?: string; chance?: number }
interface RawRate { pieces: number; kind?: number; rate?: number; status?: number; icdMs?: number; spells?: number[] }
interface RawSet { name: string; items: number[]; bonuses: RawBonus[]; procRates?: RawRate[] }

const DATA = SETS_JSON as unknown as { meta: Record<string, string>; sets: Record<string, RawSet>; spells: Record<string, RawSpell> };

/** Set je Item-ID */
const SET_OF_ITEM = new Map<number, number>();
for (const [id, s] of Object.entries(DATA.sets)) for (const it of s.items) SET_OF_ITEM.set(it, Number(id));

export function setOfItem(itemId: number | string | undefined): number | undefined {
  if (itemId === undefined) return undefined;
  return SET_OF_ITEM.get(Number(itemId));
}

export function setName(setId: number | string): string | undefined {
  return DATA.sets[String(setId)]?.name;
}

/** Teile je Set aus den angelegten Item-IDs (jede ID zählt einmal, wie im Spiel) */
export function countSetPieces(itemIds: (number | string | undefined)[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const id of new Set(itemIds.filter((x) => x !== undefined).map(Number))) {
    const s = SET_OF_ITEM.get(id);
    if (s !== undefined) out[s] = (out[s] ?? 0) + 1;
  }
  return out;
}

export interface ActiveBonus { pieces: number; text: string; modeled: boolean; note?: string }
export interface ActiveSet { id: number; name: string; pieces: number; bonuses: ActiveBonus[] }

export interface SetBonusResult {
  stats: Partial<Stats>;
  conditional: ConditionalStats[];
  procBuffs: ProcBuff[];
  procs: WeaponProc[];
  mods: SetMods;
  active: ActiveSet[];
  /** Aktive Boni, die die Sim nicht abbildet (Text für die Oberfläche) */
  unmodeled: string[];
}

const add = (o: Partial<Stats>, k: keyof Stats, v: number) => { o[k] = (o[k] ?? 0) + v; };

// Forever: 10 Hit-, 14 Crit-, 10 Tempo- und 10 Expertise-Rating je 1 % (wowsims base_stats_auto_gen.go)
const RATING = { hit: 10, crit: 14, haste: 10, expertise: 10 };
const RATING_BITS = { hitMelee: 0x20, hitSpell: 0x80, critMelee: 0x100, critSpell: 0x400, hasteMelee: 0x20000, expertise: 0x800000 };
/** Classic-Reihenfolge der Attribute in A_MOD_STAT */
const STAT_MISC: (keyof Stats)[] = ['str', 'agi', 'sta', 'int', 'spi'];
const CREATURE_BITS: [number, CreatureType][] = [[1, 'beast'], [2, 'dragonkin'], [4, 'demon'], [8, 'elemental'], [16, 'giant'], [32, 'undead'], [64, 'humanoid'], [256, 'mechanical']];
const SCHOOL: Record<number, WeaponProc['school']> = { 1: 'physical', 2: 'holy', 4: 'fire', 8: 'nature', 16: 'frost', 32: 'shadow', 64: 'arcane' };
/** Schamanen-Zauber, die die Sim wirkt, nach Klassenmaske (Familie 11, aus den Spieldaten in wowsims) */
type SimSpell = 'stormstrike' | 'lightningMastery' | 'lightningBolt' | 'chainLightning' | 'earthShock' | 'flameShock' | 'lightningShield' | 'searingTotem' | 'fireNova';
const SHAMAN_MASKS: { word: string; bits: number; spell: SimSpell }[] = [
  { word: '1', bits: 16, spell: 'stormstrike' },
  { word: '1', bits: 0x4000, spell: 'lightningMastery' },
  { word: '0', bits: 0x1, spell: 'lightningBolt' },
  { word: '0', bits: 0x2, spell: 'chainLightning' },
  { word: '0', bits: 0x100000, spell: 'earthShock' },
  { word: '0', bits: 0x10000000, spell: 'flameShock' },
  { word: '0', bits: 0x400, spell: 'lightningShield' },
  { word: '0', bits: 0x10, spell: 'searingTotem' },
  { word: '0', bits: 0x8000000, spell: 'fireNova' },
];
const simSpells = (e: RawEffect): SimSpell[] => SHAMAN_MASKS.filter((x) => ((e.mask?.[x.word] ?? 0) & x.bits) !== 0).map((x) => x.spell);

/** Was ein Aura-Effekt fest bringt. ignore = für den Schamanen im Kampf ohne Wirkung (Heilung, Resistenzen …). */
interface AuraOut { stats?: Partial<Stats>; conditional?: ConditionalStats[]; mods?: SetMods; ignore?: boolean; unknown?: boolean; note?: string }

function spellPowerKey(mask: number): keyof Stats | undefined {
  if ((mask & 126) === 126 || (mask & 12) === 12) return 'spellPower';
  if (mask & 8) return 'natureSpellPower';
  if (mask & 4) return 'fireSpellPower';
  return undefined;
}

function creatures(mask: number): CreatureType[] {
  return CREATURE_BITS.filter(([b]) => mask & b).map(([, c]) => c);
}

function auraOut(e: RawEffect, text: string): AuraOut {
  const v = e.base ?? 0;
  const misc = e.misc ?? 0;
  switch (e.aura) {
    case 'A_MOD_ATTACK_POWER': return { stats: { ap: v } };
    case 'A_MOD_DAMAGE_DONE': {
      const k = spellPowerKey(misc);
      return k ? { stats: { [k]: v } } : { ignore: true };
    }
    case 'A_MOD_STAT': {
      if (misc < 0 || e.misc === undefined) return { stats: { str: v, agi: v, sta: v, int: v, spi: v } };
      const k = STAT_MISC[misc];
      return k ? { stats: { [k]: v } } : { unknown: true };
    }
    case 'A_MOD_HIT_CHANCE': return { stats: { hit: v } };
    case 'A_MOD_SPELL_HIT_CHANCE': return { stats: { spellHit: v } };
    case 'A_MOD_WEAPON_CRIT_PERCENT': return { stats: { crit: v } };
    case 'A_MOD_SPELL_CRIT_CHANCE': return { stats: { spellCrit: v } };
    case 'A_MOD_CRIT_PCT': return { stats: { crit: v, spellCrit: v } };
    case 'A_MOD_MELEE_RANGED_HASTE_2':
    case 'A_MOD_MELEE_HASTE_3':
    case 'A_MOD_ATTACKSPEED': return { stats: { haste: v } };
    case 'A_MOD_CASTING_SPEED_NOT_STACK': return { mods: { spellHaste: v } };
    case 'A_MOD_POWER_REGEN': return misc === 0 ? { stats: { mp5: v } } : { ignore: true };
    case 'A_MOD_RATING': {
      const s: Partial<Stats> = {};
      if (misc & (RATING_BITS.hitMelee | RATING_BITS.hitSpell)) { add(s, 'hit', v / RATING.hit); add(s, 'spellHit', v / RATING.hit); }
      if (misc & (RATING_BITS.critMelee | RATING_BITS.critSpell)) { add(s, 'crit', v / RATING.crit); add(s, 'spellCrit', v / RATING.crit); }
      if (misc & RATING_BITS.hasteMelee) add(s, 'haste', v / RATING.haste);
      // Sim-Einheit Expertise: Punkte zu 0,25 % (COMBAT_CONSTANTS.expertisePerPoint)
      if (misc & RATING_BITS.expertise) add(s, 'expertise', v / RATING.expertise / 0.25);
      return Object.keys(s).length ? { stats: s } : { ignore: true };
    }
    case 'A_MOD_MELEE_ATTACK_POWER_VERSUS':
      return { conditional: creatures(misc).map((c) => ({ text, stats: { ap: v }, creature: c })) };
    case 'A_MOD_DAMAGE_DONE_CREATURE':
    case 'A_MOD_FLAT_SPELL_DAMAGE_VERSUS':
      return { conditional: creatures(misc).map((c) => ({ text, stats: { spellPower: v }, creature: c })) };
    case 'A_ADD_FLAT_MODIFIER':
    case 'A_ADD_PCT_MODIFIER': {
      if (e.family !== 11) return { unknown: true };
      const hit = simSpells(e);
      // Betrifft nur Zauber, die die Sim nicht wirkt (Heilung, Frost Shock …)
      if (!hit.length) return { ignore: true, note: 'betrifft keinen Zauber der Rotation' };
      // Reichweite (5), Radius (6) und Schaden je Sprung (20) ändern gegen ein Ziel nichts
      if (misc === 5 || misc === 6 || misc === 20) return { ignore: true };
      if (e.aura === 'A_ADD_FLAT_MODIFIER' && misc === 11 && hit.length === 1 && hit[0] === 'stormstrike') return { mods: { stormstrikeCd: v / 1000 } };
      if (e.aura === 'A_ADD_FLAT_MODIFIER' && misc === 11 && hit.length === 1 && hit[0] === 'lightningMastery') return { mods: { lightningMasteryCd: v / 1000 } };
      if (e.aura === 'A_ADD_FLAT_MODIFIER' && misc === 7) {
        const c: NonNullable<SetMods['spellCritBonus']> = {};
        for (const h of hit) if (h === 'lightningBolt' || h === 'chainLightning' || h === 'earthShock' || h === 'flameShock') c[h] = v;
        return Object.keys(c).length ? { mods: { spellCritBonus: c } } : { unknown: true };
      }
      return { unknown: true };
    }
    case 'A_MOD_DAMAGE_DONE_VERSUS': {
      const d: NonNullable<SetMods['damageVs']> = {};
      for (const c of creatures(misc)) d[c] = v;
      return { mods: { damageVs: d } };
    }
    case 'A_MOD_MANA_REGEN_INTERRUPT': return { mods: { castRegen: v } };
    // Ohne Wirkung auf den Schaden eines Schamanen im Kampf
    case 'A_MOD_HEALING_DONE':
    case 'A_MOD_RANGED_ATTACK_POWER':
    case 'A_MOD_RANGED_ATTACK_POWER_VERSUS':
    case 'A_MOD_RESISTANCE':
    case 'A_MOD_ARMOR_NO_MODS':
    case 'A_MOD_INCREASE_SPEED':
    case 'A_MOD_SPEED_ALWAYS':
    case 'A_MOD_MOUNTED_SPEED_ALWAYS':
    case 'A_MOD_INCREASE_SWIM_SPEED':
    case 'A_DUMMY':
      return { ignore: true };
  }
  return { unknown: true };
}

/** Auslöser aus den Proc-Flags (Wort 0) */
function triggersOf(flags: string | undefined): ProcTrigger[] {
  const m = flags?.match(/0: 0x([0-9a-f]+)/i);
  const f = m ? parseInt(m[1], 16) : 0;
  const out = new Set<ProcTrigger>();
  if ((f & 0x14) === 0x14) { out.add('white'); out.add('ability'); out.add('wfWeapon'); out.add('wfTotem'); }
  else {
    if (f & 0x4) out.add('white');
    if (f & 0x10) out.add('ability');
  }
  if (f & (0x1000 | 0x4000 | 0x10000)) out.add('cast');
  if (f & 0x222a8 && !out.size) out.add('struck');
  return [...out];
}

/** Rate eines Set-Procs: gemessene Rate aus wowsims vor Chance im Code vor Spieldaten */
function rateOf(set: RawSet, b: RawBonus, proc: RawSpell): { ppm?: number; chance?: number; icd?: number; source: string } {
  const STATUS = ['unbekannt', 'gemessen', 'Spieldateien', 'beobachtet', 'TBC-Übernahme', 'Classic-Übernahme'];
  const r = set.procRates?.find((x) => x.pieces === b.pieces && (!x.spells?.length || x.spells.includes(proc.id))) ?? set.procRates?.find((x) => x.pieces === b.pieces);
  const icd = (r?.icdMs ?? proc.icdMs) ? (r?.icdMs ?? proc.icdMs)! / 1000 : undefined;
  if (r?.rate) {
    const source = `wowsims, ${STATUS[r.status ?? 0] ?? 'unbekannt'}`;
    return r.kind === 1 ? { ppm: r.rate, icd, source } : { chance: r.rate / 100, icd, source };
  }
  if (b.chance !== undefined) return { chance: b.chance, icd, source: 'wowsims (Code)' };
  if (proc.rppm) return { ppm: proc.rppm, icd, source: 'Spieldateien' };
  if (proc.procChance !== undefined && proc.procChance < 100) return { chance: proc.procChance / 100, icd, source: 'Spieldateien' };
  return { chance: 1, icd, source: 'Spieldateien' };
}

/** Wirkung eines ausgelösten Spells: Buff, Schaden, DoT oder Mana */
function procEffect(spell: RawSpell, text: string, rate: ReturnType<typeof rateOf>, on: ProcTrigger[]): { buff?: ProcBuff; proc?: WeaponProc; note?: string } {
  const base = { text, ...(rate.ppm !== undefined ? { ppm: rate.ppm } : {}), ...(rate.chance !== undefined ? { chance: rate.chance } : {}), ...(rate.icd ? { icd: rate.icd } : {}), rateSource: rate.source, on };
  const dmg = spell.effects.find((e) => e.type === 'E_SCHOOL_DAMAGE');
  if (dmg) {
    const v = dmg.base ?? 0;
    const half = (dmg.variance ?? 0) / 2;
    return { proc: { ...base, kind: 'direct', school: SCHOOL[spell.school ?? 1] ?? 'physical', min: Math.round(v * (1 - half)), max: Math.round(v * (1 + half)) } };
  }
  const dot = spell.effects.find((e) => e.aura === 'A_PERIODIC_DAMAGE');
  if (dot && spell.durationMs) {
    const iv = (dot.periodMs ?? 3000) / 1000;
    const ticks = Math.floor(spell.durationMs / 1000 / iv);
    return { proc: { ...base, kind: 'dot', school: SCHOOL[spell.school ?? 1] ?? 'physical', min: (dot.base ?? 0) * ticks, max: (dot.base ?? 0) * ticks, duration: spell.durationMs / 1000, interval: iv } };
  }
  const energize = spell.effects.find((e) => e.type === 'E_ENERGIZE');
  if (energize) {
    if ((energize.misc ?? 0) !== 0) return { note: 'gibt Energie/Wut, für Schamanen ohne Wirkung' };
    return { buff: { ...base, stats: {}, duration: 0, mana: energize.base ?? 0 } };
  }
  if (spell.durationMs && spell.durationMs > 0) {
    const stats: Partial<Stats> = {};
    let unknown = false;
    for (const e of spell.effects) {
      if (e.type !== 'E_APPLY_AURA') continue;
      const o = auraOut(e, text);
      if (o.stats) for (const [k, v] of Object.entries(o.stats) as [keyof Stats, number][]) add(stats, k, v);
      else if (o.unknown || o.conditional || o.mods) unknown = true;
    }
    if (Object.keys(stats).length) return { buff: { ...base, stats, duration: spell.durationMs / 1000 }, ...(unknown ? { note: 'nur teilweise simuliert' } : {}) };
  }
  return { note: `Effekt von „${spell.name}“ nicht simuliert` };
}

/** Sonderfälle, die wowsims im Code statt in den Spieldaten regelt */
const OVERRIDES: Record<string, (r: { buff?: ProcBuff; proc?: WeaponProc }) => void> = {
  // Bloodmail Regalia 3P: auch Windfury-Weapon-Treffer lösen aus (wowsims bloodmailWound, EV-0167)
  '123:3': (r) => { if (r.proc) r.proc.on = ['white', 'wfWeapon']; },
  // Defias Enforcer's Garb 5P: nur gelandete Nahkampftreffer (wowsims defiasJuggernautCrit, landedHits(ProcMaskMelee))
  '2136:5': (r) => { if (r.buff) r.buff.on = ['white', 'ability', 'wfWeapon', 'wfTotem']; },
  // Stormcaller's Garb 3P: nur Lightning Bolt, Chain Lightning und Schocks (wowsims item_sets.go)
  '501:3': (r) => { if (r.buff) { r.buff.on = ['cast']; r.buff.castSpells = ['lightningBolt', 'shock']; } },
};

/** Modifikatoren zusammenzählen (Zahlen addieren, Tabellen je Schlüssel addieren) */
export function mergeMods(into: SetMods, add: SetMods): SetMods {
  const t = into as Record<string, number | Record<string, number>>;
  for (const [k, v] of Object.entries(add) as [string, number | Record<string, number>][]) {
    if (typeof v === 'number') t[k] = ((t[k] as number | undefined) ?? 0) + v;
    else {
      const o = ((t[k] as Record<string, number> | undefined) ??= {});
      for (const [kk, vv] of Object.entries(v)) o[kk] = (o[kk] ?? 0) + vv;
    }
  }
  return into;
}

/**
 * Krit, Treffer und Tempo im Gear gelten schon für Nahkampf UND Zauber (computeStats). Ein gemeinsamer Bonus kommt
 * aus den Spieldaten aber als Nahkampf- und Zauberteil. Vom Zauberteil bleibt nur, was über den gemeinsamen hinausgeht.
 * Gilt nur für feste Werte: Proc-Buffs rechnet die Sim für Nahkampf und Zauber getrennt.
 */
function dropSharedSpellPart(s: Partial<Stats>, mods: SetMods): void {
  const rest = (spell: number | undefined, shared: number | undefined) => Math.max(0, (spell ?? 0) - Math.max(0, shared ?? 0));
  for (const [spell, shared] of [['spellCrit', 'crit'], ['spellHit', 'hit']] as const) {
    if (s[spell] === undefined) continue;
    const r = rest(s[spell], s[shared]);
    if (r > 0) s[spell] = r; else delete s[spell];
  }
  if (mods.spellHaste !== undefined) {
    const r = rest(mods.spellHaste, s.haste);
    if (r > 0) mods.spellHaste = r; else delete mods.spellHaste;
  }
}

const cache = new Map<string, SetBonusResult>();

/** Boni für die angegebenen Teilezahlen (setId -> Teile) */
export function setBonuses(pieces: Record<string, number> | undefined): SetBonusResult {
  const key = JSON.stringify(pieces ?? {});
  const hit = cache.get(key);
  if (hit) return hit;
  const res: SetBonusResult = { stats: {}, conditional: [], procBuffs: [], procs: [], mods: {}, active: [], unmodeled: [] };
  for (const [id, n] of Object.entries(pieces ?? {})) {
    const set = DATA.sets[id];
    if (!set || n < 2) continue;
    const act: ActiveSet = { id: Number(id), name: set.name, pieces: n, bonuses: [] };
    if (!set.bonuses.length) {
      act.bonuses.push({ pieces: 0, text: 'Boni in wowsims nicht hinterlegt', modeled: false });
      res.unmodeled.push(`${set.name}: Boni in wowsims nicht hinterlegt`);
    }
    for (const b of set.bonuses) {
      if (b.pieces > n) continue;
      const label = b.text || [...new Set(b.spells.map((s) => DATA.spells[s]?.name ?? String(s)))].join(', ');
      const text = `${set.name} (${b.pieces}): ${label}`;
      const ab: ActiveBonus = { pieces: b.pieces, text: label, modeled: true };
      const fail = (note: string) => { ab.modeled = false; ab.note = note; res.unmodeled.push(`${text} – ${note}`); };
      if (b.kind === 'inert') { ab.modeled = false; ab.note = 'ohne Wirkung im Kampf'; act.bonuses.push(ab); continue; }
      if (b.kind === 'unsupported') { fail('in wowsims nicht umgesetzt'); act.bonuses.push(ab); continue; }
      const notes: string[] = [];
      const notesInfo: string[] = [];
      let anyEffect = false;
      const fixed: Partial<Stats> = {};
      const mods: SetMods = {};
      for (const sid of b.spells) {
        const sp = DATA.spells[sid];
        if (!sp) continue;
        const procFx = sp.effects.find((e) => e.aura === 'A_PROC_TRIGGER_SPELL' && e.trigger);
        if (procFx) {
          const target = DATA.spells[procFx.trigger!];
          if (!target) { notes.push(`Proc-Ziel ${procFx.trigger} fehlt`); continue; }
          const on = triggersOf(sp.procFlags);
          if (on.includes('struck') || !on.length) { notes.push('löst nur aus, wenn du getroffen wirst – im Bosskampf nicht simuliert'); continue; }
          const r = procEffect(target, text, rateOf(set, b, sp), on);
          OVERRIDES[`${id}:${b.pieces}`]?.(r);
          if (r.buff) { res.procBuffs.push(r.buff); anyEffect = true; }
          if (r.proc) { res.procs.push(r.proc); anyEffect = true; }
          if (r.note) notes.push(r.note);
          continue;
        }
        // Nur als Bedingung genannt (z. B. der Windfury-Weapon-Treffer bei Bloodmail), kein eigener Effekt
        if (sp.effects.every((e) => e.type === 'E_WEAPON_DAMAGE')) continue;
        // Teil eines Procs, den ein anderer Spell dieses Bonus auslöst (z. B. der Buff selbst)
        if (b.spells.some((o) => o !== sid && DATA.spells[o]?.effects.some((e) => e.trigger === sid))) continue;
        for (const e of sp.effects) {
          if (e.type !== 'E_APPLY_AURA') { if (e.type !== 'E_DUMMY') notes.push(`${sp.name}: ${e.type} nicht simuliert`); continue; }
          const o = auraOut(e, text);
          if (o.stats) { for (const [k, v] of Object.entries(o.stats) as [keyof Stats, number][]) add(fixed, k, v); anyEffect = true; }
          if (o.conditional) { res.conditional.push(...o.conditional); anyEffect = true; }
          if (o.mods) { mergeMods(mods, o.mods); anyEffect = true; }
          if (o.note) notesInfo.push(o.note);
          if (o.unknown) notes.push(`${sp.name}: ${e.aura} nicht simuliert`);
        }
      }
      dropSharedSpellPart(fixed, mods);
      for (const [k, v] of Object.entries(fixed) as [keyof Stats, number][]) add(res.stats, k, v);
      mergeMods(res.mods, mods);
      if (notes.length) fail(notes.join('; '));
      else if (!anyEffect) { ab.modeled = false; ab.note = notesInfo[0] ?? 'ohne Wirkung auf den Schaden'; }
      act.bonuses.push(ab);
    }
    res.active.push(act);
  }
  cache.set(key, res);
  return res;
}

/**
 * Profil mit eingerechneten Set-Boni. `itemSets` wird danach entfernt, damit nichts doppelt zählt.
 * Feste Werte gehen in gear, Procs in procBuffs bzw. weapon.procs, Modifikatoren in setMods.
 */
export function withSetBonuses(p: Profile): Profile {
  if (!p.itemSets || !Object.keys(p.itemSets).length) return p;
  const r = setBonuses(p.itemSets);
  const gear: Partial<Stats> = { ...p.gear };
  for (const [k, v] of Object.entries(r.stats) as [keyof Stats, number][]) gear[k] = (gear[k] ?? 0) + v;
  const out: Profile = { ...p, gear };
  delete out.itemSets;
  if (r.procBuffs.length) out.procBuffs = [...(p.procBuffs ?? []), ...r.procBuffs];
  if (r.procs.length) out.weapon = { ...p.weapon, procs: [...(p.weapon.procs ?? []), ...r.procs] };
  if (r.conditional.length) out.conditional = [...(p.conditional ?? []), ...r.conditional];
  const mods: SetMods = mergeMods(structuredClone(p.setMods ?? {}), r.mods);
  if (Object.keys(mods).length) out.setMods = mods;
  return out;
}

export const ITEM_SETS_META = DATA.meta;
