/**
 * Item-Effekte, die nicht als feste Werte im Tooltip stehen:
 * - „Use:“ mit Werte-Buff (z. B. +260 AP für 20 s, 2 min Abklingzeit) → als Durchschnitt über die Abklingzeit
 * - „Chance on hit“-Procs (auch „Equip: Chance on hit“ an Rüstung/Schmuck) → werden im Sim gewürfelt
 */
import { parseItemTooltip } from './import.ts';
import type { ConditionalStats, CostKey, CreatureType, SetMods, Stats, WeaponProc } from './types.ts';

export interface UseEffect {
  text: string;
  stats: Partial<Stats>;
  duration: number;
  cooldown: number;
}

const USE_STATS: [RegExp, keyof Stats, boolean][] = [
  [/attack power by (\d+)/i, 'ap', false],
  [/(\d+) attack power/i, 'ap', false],
  [/strength by (\d+)/i, 'str', false],
  [/agility by (\d+)/i, 'agi', false],
  [/intellect by (\d+)/i, 'int', false],
  [/spirit by (\d+)/i, 'spi', false],
  [/critical strike (?:chance )?(?:against them )?by (\d+)%/i, 'crit', true],
  [/spell hit chance by (\d+)%/i, 'spellHit', true],
  [/chance to hit by (\d+)%/i, 'hit', true],
  [/attack speed by (\d+)%/i, 'haste', true],
  [/restoring (\d+) mana every/i, 'mp5', false],
  [/damage (?:and healing )?done by (?:magical spells and effects by )?(?:up to )?(\d+)/i, 'spellPower', false],
];

/** Plural-Escapes des Clients („10 |4Min:Min;“) auflösen */
const clean = (t: string) => t.replace(/\|4([^:;]+):[^;]*;/g, '$1');

function cooldownSec(raw: string): number | undefined {
  const text = clean(raw);
  // „(1 Min, 30 Sec Cooldown)“
  const both = text.match(/(\d+) Min, (\d+) Sec Cooldown/i);
  if (both) return Number(both[1]) * 60 + Number(both[2]);
  const m = text.match(/\((\d+(?:[.,]\d+)?) (Min|Sec|Hour)s?\.? Cooldown\)/i) ?? text.match(/(\d+(?:[.,]\d+)?) (min|sec|hour)s?\.? cooldown/i);
  if (!m) return undefined;
  const v = Number(m[1].replace(',', '.'));
  return /^min/i.test(m[2]) ? v * 60 : /^hour/i.test(m[2]) ? v * 3600 : v;
}

/** „Use:“-Effekte mit Werte-Buff. Die Abklingzeit kann auch in einer eigenen Zeile stehen. */
export function parseUseEffects(lines: string[] | undefined): UseEffect[] {
  const all = lines ?? [];
  const out: UseEffect[] = [];
  all.forEach((raw, i) => {
    const text = raw.trim();
    if (!/^Use:/i.test(text)) return;
    const dur = text.match(/for (\d+) sec/i);
    if (!dur) return;
    const stats: Partial<Stats> = {};
    for (const [re, k] of USE_STATS) {
      const m = text.match(re);
      if (m && stats[k] === undefined) stats[k] = Number(m[1]);
    }
    // Mana alle N s → mp5
    const every = text.match(/restoring (\d+) mana every (\d+) sec/i);
    if (every) stats.mp5 = (Number(every[1]) / Number(every[2])) * 5;
    if (Object.keys(stats).length === 0) return;
    const cd = cooldownSec(text) ?? cooldownSec(all[i + 1] ?? '');
    if (!cd) return;
    out.push({ text, stats, duration: Number(dur[1]), cooldown: cd });
  });
  return out;
}

/** Durchschnittswerte: Buff läuft `duration` von `cooldown` Sekunden (sofort und immer bei Abklingzeit benutzt). */
export function useAverageStats(effects: UseEffect[]): Partial<Stats> {
  const out: Partial<Stats> = {};
  for (const e of effects) {
    const up = Math.min(1, e.duration / e.cooldown);
    for (const [k, v] of Object.entries(e.stats) as [keyof Stats, number][]) out[k] = (out[k] ?? 0) + v * up;
  }
  return out;
}

/** Durchschnittlicher Schaden pro Proc (ohne Rüstung, Krit oder Resistenz). */
export function procAverage(p: WeaponProc): number {
  return (p.min + p.max) / 2 + (p.extraDot?.total ?? 0);
}

/** Zeilen, die ein Effekt-Parser erfasst hat (für „Effekt nicht simuliert“). */
export function handledEffectTexts(procs: WeaponProc[], uses: UseEffect[]): Set<string> {
  return new Set([...procs.map((p) => p.text), ...uses.map((u) => u.text)]);
}

const SCHOOL_RE = /(?:causing|dealing|inflicts?|burning .*? for) (\d+)(?: to (\d+))? (?:total )?(Shadow|Fire|Frost|Nature|Arcane|Holy|Physical)? ?damage/i;

/**
 * „Use:“-Effekte mit Direktschaden (z. B. Blitz für 189-209 Natur, 5 min Abklingzeit).
 * Als Proc mit fester Rate 60/Abklingzeit: im Mittel gleich oft wie „immer bei Abklingzeit benutzt“.
 */
export function parseUseDamage(lines: string[] | undefined): WeaponProc[] {
  const all = lines ?? [];
  const out: WeaponProc[] = [];
  all.forEach((raw, i) => {
    const text = raw.trim();
    if (!/^Use:/i.test(text) || /\bheals?\b|restores|restoring/i.test(text)) return;
    const cd = cooldownSec(text) ?? cooldownSec(all[i + 1] ?? '');
    if (!cd) return;
    // DoT/Wolke: „140 Nature damage every 2 sec … Lasts for 20 sec“
    const dot = text.match(/(\d+) (Shadow|Fire|Frost|Nature|Arcane|Holy|Physical)? ?damage every (\d+) sec/i);
    const lasts = text.match(/(?:lasts for|for) (\d+) sec/i);
    if (dot && lasts) {
      const iv = Number(dot[3]); const dur = Number(lasts[1]);
      const total = Number(dot[1]) * Math.floor(dur / iv);
      out.push({ text, kind: 'dot', school: (dot[2]?.toLowerCase() ?? 'physical') as WeaponProc['school'], min: total, max: total, duration: dur, interval: iv, ppm: 60 / cd, use: true });
      return;
    }
    const m = text.match(SCHOOL_RE);
    if (!m) return;
    const lo = Number(m[1]);
    const extra = text.match(/additional (\d+)(?: \w+)? damage over (\d+) sec/i);
    out.push({
      text, kind: 'direct', school: (m[3]?.toLowerCase() ?? 'physical') as WeaponProc['school'], min: lo, max: m[2] ? Number(m[2]) : lo, ppm: 60 / cd, use: true,
      ...(extra ? { extraDot: { total: Number(extra[1]), duration: Number(extra[2]), interval: 2 } } : {}),
    });
  });
  return out;
}

const CREATURES: Record<string, CreatureType> = {
  humanoid: 'humanoid', humanoids: 'humanoid', beast: 'beast', beasts: 'beast', undead: 'undead', demon: 'demon', demons: 'demon',
  elemental: 'elemental', elementals: 'elemental', dragonkin: 'dragonkin', giant: 'giant', giants: 'giant', mechanical: 'mechanical',
};

/**
 * Bedingte Werte: „tripled in Forest and Grassland areas“ (die einfache Menge steckt schon in den Item-Werten,
 * hier kommt das Doppelte dazu) und „gegen Untote/Humanoide …“.
 */
export function parseConditional(lines: string[] | undefined): ConditionalStats[] {
  const out: ConditionalStats[] = [];
  for (const raw of lines ?? []) {
    const text = raw.trim();
    if (/tripled in Forest and Grassland/i.test(text)) {
      const base = parseItemTooltip([text.replace(/\s*This effect is tripled.*$/i, '')]);
      const stats: Partial<Stats> = {};
      for (const [k, v] of Object.entries(base) as [keyof Stats, number][]) stats[k] = 2 * v;
      if (Object.keys(stats).length) out.push({ text, stats, forest: true });
      continue;
    }
    let m = text.match(/damage done to (\w+) by magical spells and effects by up to (\d+)/i);
    if (m && CREATURES[m[1].toLowerCase()]) { out.push({ text, stats: { spellPower: Number(m[2]) }, creature: CREATURES[m[1].toLowerCase()] }); continue; }
    m = text.match(/\+(\d+) Attack Power, (doubled|tripled) against (\w+)/i);
    if (m && CREATURES[m[3].toLowerCase()]) { out.push({ text, stats: { ap: Number(m[1]) * (/doubled/i.test(m[2]) ? 1 : 2) }, creature: CREATURES[m[3].toLowerCase()] }); continue; }
    // Der Client schreibt „against“, ältere Tooltips „when fighting“
    m = text.match(/\+(\d+) Attack Power (?:when fighting|against) (\w+)/i);
    if (m && CREATURES[m[2].toLowerCase()]) { out.push({ text, stats: { ap: Number(m[1]) }, creature: CREATURES[m[2].toLowerCase()] }); continue; }
  }
  return out;
}

/** Prozentboni auf einzelne Zauber („Increases the damage of your Shock spells by 2%“) */
export function parseItemMods(lines: string[] | undefined): { text: string; mods: SetMods }[] {
  const out: { text: string; mods: SetMods }[] = [];
  for (const raw of lines ?? []) {
    const text = raw.trim();
    let m = text.match(/increases the damage (?:of|dealt by) your shock spells by (\d+(?:\.\d+)?)%/i);
    if (m) out.push({ text, mods: { shockDamage: Number(m[1]) } });
    m = text.match(/increases the damage (?:of|dealt by) your stormstrike(?: ability)? by (\d+(?:\.\d+)?)%/i);
    if (m) out.push({ text, mods: { stormstrikeDamage: Number(m[1]) } });
  }
  return out;
}

/** Zeilen, die für den Schaden eines Schamanen sicher nichts bringen und deshalb nicht als „nicht simuliert“ gemeldet werden */
const NO_DAMAGE_RE = new RegExp([
  'Increased (Defense|Fishing|Herbalism|Mining|Skinning|Daggers|Swords|Two-handed Swords|Bows|Crossbows|Guns|Feral Combat|Axes|Maces|Fist Weapons|Staves)\\b', 'Skinning \\+', 'Lockpicking',
  'Block', 'chance to (Dodge|Parry)', 'hit chance of .* effects? against you', 'reduces the duration of', 'threat generated', 'stealth',
  '^(Equip|Use|Chance on hit): (Increases|Minor increase|Swim speed)[^,]*(movement|mount|running|run|swim|swimming) speed', '(Movement|Swim) speed (in|de)creased', 'Underwater Breath', 'with ranged weapons', 'ranged attack power', 'in Cat, Bear',
  'health (per|every) 5', 'healing done by ((magical )?spells and effects by )?up to \\d+( for all magical spells and effects)?\\.?$', 'damage from falling', 'Immune to', 'Unable to be tracked',
  'damage done by (Arcane|Frost|Shadow|Holy) spells', 'reduces?d? .*damage taken', 'Pick Pocket', 'Cooking', 'when you are the victim',
  'Your healing spells|Healing spells have', '(Libram|Judgement|Healing Touch|Regrowth|Rejuvenation|Power Word|Purify|Cleanse|Riptide|Healing Wave|Healing Stream)', 'by your pet',
].join('|'), 'i');

/** Kann diese Tooltip-Zeile den Schaden beeinflussen (Equip, Use, Chance on hit)? */
export function mayAffectDamage(line: string): boolean {
  const t = line.trim();
  return /^((Equip|Use): |Chance on (melee )?hit)/i.test(t) && !NO_DAMAGE_RE.test(t);
}

const COST_NAMES: Record<string, CostKey> = {
  'stormstrike': 'stormstrike', 'earth shock': 'earthShock', 'flame shock': 'flameShock', 'lightning shield': 'lightningShield',
  'searing totem': 'searingTotem', 'lightning bolt': 'lightningBolt', 'fire nova totem': 'fireNova', 'fire nova': 'fireNova',
};

/** „Reduces the mana cost of Flame Shock and Lightning Bolt by 5 Mana“ */
export function parseCostReduction(lines: string[] | undefined): { text: string; red: Partial<Record<CostKey, number>> }[] {
  const out: { text: string; red: Partial<Record<CostKey, number>> }[] = [];
  for (const raw of lines ?? []) {
    const text = raw.trim();
    const m = text.match(/reduces the mana cost of (?:your )?(.+?) (?:spells )?by (\d+)(?: mana)?\.?$/i);
    if (!m) continue;
    const red: Partial<Record<CostKey, number>> = {};
    for (const n of m[1].split(/,\s*|\s+and\s+/i)) {
      const k = COST_NAMES[n.trim().toLowerCase()];
      if (k) red[k] = Number(m[2]);
    }
    if (Object.keys(red).length) out.push({ text, red });
  }
  return out;
}

/** „Chance on hit: Increases your attack speed by 15% for 10 sec.“ / „… Attack Power by 102 and melee attack speed by 6% for 15 sec.“ */
export type { ProcBuff } from './types.ts';
import type { ProcBuff } from './types.ts';

export function parseProcBuffs(lines: string[] | undefined): ProcBuff[] {
  const out: ProcBuff[] = [];
  for (const raw of lines ?? []) {
    const text = raw.trim();
    const m0 = text.match(/^(?:Equip:\s*)?Chance on (?:melee )?hit:?\s*(.*)$/i);
    if (!m0) continue;
    const t = m0[1];
    if (/enemy's|target's|reduc|slow/i.test(t)) continue; // Debuffs am Gegner
    const dur = t.match(/for (\d+) sec/i);
    if (!dur) continue;
    const stats: Partial<Stats> = {};
    const haste = t.match(/attack speed by (\d+)%/i);
    if (haste) stats.haste = Number(haste[1]);
    const ap = t.match(/attack power by (\d+)/i);
    if (ap) stats.ap = Number(ap[1]);
    const str = t.match(/strength by (\d+)/i);
    if (str) stats.str = Number(str[1]);
    const agi = t.match(/agility by (\d+)/i);
    if (agi) stats.agi = Number(agi[1]);
    if (Object.keys(stats).length) out.push({ text, stats, duration: Number(dur[1]) });
  }
  return out;
}

/** Mittlere Laufzeit eines Proc-Buffs bei `ppm` Procs pro Minute (Erneuern verlängert): 1 - e^(-ppm·Dauer/60). */
export function procBuffAverage(buffs: ProcBuff[], ppm: number, weaponSpeed = 3): Partial<Stats> {
  const out: Partial<Stats> = {};
  for (const b of buffs) {
    const rate = b.ppm ?? (b.chance !== undefined ? (b.chance * 60) / weaponSpeed : ppm);
    const up = 1 - Math.exp((-rate * b.duration) / 60);
    for (const [k, v] of Object.entries(b.stats) as [keyof Stats, number][]) out[k] = (out[k] ?? 0) + v * up;
  }
  return out;
}
