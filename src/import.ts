/**
 * Wandelt den JSON-Text aus dem Addon (/enhexport) in ein Sim-Profil um.
 * Buffs, Elixiere und Imbue dürfen beim Export aktiv sein: Grundwerte = Gesamt − grüner Bonus (UnitStat),
 * Gear-Werte kommen aus den Item-Tooltips. Aktive Buffs werden erkannt (siehe exportBuffs.ts).
 */
import { applyItemRate } from './data/procRates.ts';
import { COMBAT_CONSTANTS, TALENTS } from './data/shaman.ts';
import { buffLabel, checkTotals, detectBuffs, type AuraEntry, type DetectedBuffs, type TotalCheck } from './exportBuffs.ts';
import { GEAR_SLOTS, gearStats, parseItem, type Equipped, type GearItem, type GearSlot } from './gear.ts';
import type { KnownRankKey, ProcTrigger, Profile, Race, Stats, Weapon, WeaponProc, WeaponType } from './types.ts';

interface ExportStat { base?: number; total?: number; pos?: number; neg?: number }
interface ExportTalent { name?: string; rank?: number }
interface ExportData {
  level?: number;
  race?: string;
  class?: string;
  stats?: Record<string, ExportStat>;
  attackPower?: { base?: number; pos?: number; neg?: number };
  /** Lebenspunkte (Maximum) und Rüstung aus dem Charakterfenster */
  health?: number;
  armor?: number;
  meleeHit?: number;
  spellHit?: number;
  spellPowerNature?: number;
  gear?: Record<string, { link?: string; tooltip?: string[] }>;
  talents?: { name?: string; talents?: ExportTalent[] }[];
  spells?: { name: string; rank?: string; tooltip?: string[] }[];
  auras?: AuraEntry[];
  meleeCrit?: number;
  dodge?: number;
  parry?: number;
  spellCritNature?: number;
  mana?: number;
  manaRegen?: { base?: number; casting?: number };
  attackSpeed?: { main?: number };
  weaponEnchant?: { hasMain?: boolean; mainId?: number; mainName?: string };
  bags?: ExportBagItem[];
  bank?: ExportBagItem[];
}
interface ExportBagItem { link?: string; equipLoc?: string; where?: string; tooltip?: string[] }

const RACE_MAP: Record<string, Race> = { Orc: 'orc', Tauren: 'tauren', Troll: 'troll', Dwarf: 'dwarf', Skyborne: 'skyborne' };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

const SCHOOLS: Record<string, WeaponProc['school']> = {
  shadow: 'shadow', fire: 'fire', frost: 'frost', nature: 'nature', arcane: 'arcane', holy: 'holy', holyfire: 'holy', physical: 'physical',
};

const MELEE_AND_SPELL: ProcTrigger[] = ['white', 'ability', 'wfWeapon', 'wfTotem', 'spell'];

/** Auslöser vor der Wirkung; `on` leer = jeder Nahkampftreffer */
const PROC_TRIGGERS: { re: RegExp; on?: ProcTrigger[]; always?: boolean }[] = [
  { re: /^(?:Equip:\s*)?Chance on (?:melee )?hit:?\s*(?:to\s+)?(.*)$/i },
  { re: /^Equip:\s*(?:Your\s+)?(?:melee (?:and ranged )?)?attacks have a chance to (.*)$/i },
  { re: /^Equip:\s*Chance to ((?:discharge|decapitate)\b.*)$/i },
  { re: /^Equip:\s*Chance on (?:harmful spell ?cast|landing a damaging spell) to (.*)$/i, on: ['spell'] },
  { re: /^Equip:\s*Harmful spell casts have a chance to (.*)$/i, on: ['spell'] },
  // Fester Zusatzschaden bei jedem Treffer bzw. Zauber
  { re: /^Equip:\s*Melee attacks with this weapon (deal \d.*)$/i, always: true },
  { re: /^Equip:\s*Your melee weapon attacks (deal \d.*)$/i, always: true },
  { re: /^Equip:\s*(Adds \d+ \w+ damage) to your melee attacks/i, always: true },
  { re: /^Equip:\s*Harmful spell casts (sear the target for \d.*)$/i, on: ['spell'], always: true },
  { re: /^Equip:\s*Spells and attacks (deal \d.*)$/i, on: MELEE_AND_SPELL, always: true },
];

const SCHOOL_WORDS = '(?:(Shadow|Fire|Frost|Nature|Arcane|Holyfire|Holy|Physical)(?: or \\w+)? )?';
const DOT_RE = new RegExp(`(\\d+) ${SCHOOL_WORDS}damage every (\\d+) sec\\b.*? for (\\d+) sec`, 'i');
const DIRECT_RE = new RegExp(`(\\d+)(?: to (\\d+))? ${SCHOOL_WORDS}damage`, 'i');

/** Feste Chance und interne Abklingzeit aus „(Proc chance: 15%, 3s cooldown)“ */
function procLimits(text: string): Pick<WeaponProc, 'chance' | 'icd'> {
  const chance = text.match(/Proc chance: (\d+(?:\.\d+)?)%/i);
  const cd = text.match(/(\d+(?:\.\d+)?)(ms|s|m) cooldown\)/i);
  const unit: Record<string, number> = { ms: 0.001, s: 1, m: 60 };
  return {
    ...(chance ? { chance: Number(chance[1]) / 100 } : {}),
    ...(cd ? { icd: Number(cd[1]) * unit[cd[2].toLowerCase()] } : {}),
  };
}

/** Schaden aus dem Wirkungstext. Nur der erste Satz zählt, danach folgen Boni gegen einzelne Gegner. */
function procDamage(body: string): Omit<WeaponProc, 'text'> | undefined {
  const t = body.replace(/\s*\([^()]*(?:cooldown|proc chance)[^()]*\)/ig, '').split(/\.\s+(?=[A-Z])/)[0];
  // Heilung, Debuffs, Stuns usw. sind kein Schaden
  if (/\bheals?\b|restores|reduces|absorb|^increas/i.test(t)) return undefined;
  const dot = (school: WeaponProc['school'], total: number, duration: number, interval: number) => ({ kind: 'dot' as const, school, min: total, max: total, duration, interval });
  const school = (s: string | undefined) => SCHOOLS[(s ?? 'physical').toLowerCase()] ?? 'physical';
  let m = t.match(/bleed for (\d+) damage over (\d+) sec/i);
  if (m) return dot('physical', Number(m[1]), Number(m[2]), 1);
  m = t.match(DOT_RE);
  if (m) return dot(school(m[2]), Number(m[1]) * Math.floor(Number(m[4]) / Number(m[3])), Number(m[4]), Number(m[3]));
  // Lebensentzug ist Schattenschaden
  m = t.match(/(\d+) (?:health|life)(?: and mana)? every (\d+) sec\w*\b.*? for (\d+) sec/i);
  if (m) return dot('shadow', Number(m[1]) * Math.floor(Number(m[3]) / Number(m[2])), Number(m[3]), Number(m[2]));
  m = t.match(/steals? (\d+)(?: to (\d+))? life(?:.*? over (\d+) sec)?/i);
  if (m) {
    if (m[3]) return dot('shadow', Number(m[1]), Number(m[3]), 2);
    return { kind: 'direct', school: 'shadow', min: Number(m[1]), max: Number(m[2] ?? m[1]) };
  }
  m = t.match(DIRECT_RE);
  if (!m) return undefined;
  // „51 Fire damage and an additional 12 damage over 6 sec“ (Tick-Abstand steht nicht dabei: 2 s angenommen)
  const extra = t.match(/additional (\d+)(?: \w+)? damage over (\d+) sec/i);
  return {
    kind: 'direct', school: school(m[3]), min: Number(m[1]), max: Number(m[2] ?? m[1]),
    ...(extra ? { extraDot: { total: Number(extra[1]), duration: Number(extra[2]), interval: 2 } } : {}),
  };
}

/** Liest Schadens-Procs („Chance on hit: …“, „… have a chance to deal …“, fester Schaden je Treffer). Heilung und Debuffs bleiben außen vor. */
export function parseProcs(lines: string[] | undefined): WeaponProc[] {
  const out: WeaponProc[] = [];
  for (const raw of lines ?? []) {
    const text = raw.trim();
    for (const trig of PROC_TRIGGERS) {
      const m = text.match(trig.re);
      if (!m) continue;
      const dmg = procDamage(m[1]);
      if (dmg) out.push({ text, ...dmg, ...(trig.on ? { on: trig.on } : {}), ...procLimits(text), ...(trig.always ? { chance: 1 } : {}) });
      break;
    }
  }
  return out;
}

export function parseWeaponTooltip(lines: string[] | undefined): Weapon | undefined {
  if (!lines) return undefined;
  const text = lines.join('\n');
  const dmg = text.match(/(\d+)\s*-\s*(\d+)\s+(?:Damage|Schaden)/i);
  const speed = text.match(/(?:Speed|Tempo|Geschwindigkeit)\s+(\d+[.,]\d+)/i);
  if (!dmg || !speed) return undefined;
  const twoHand = /Two-Hand|Zweihändig|Zweihand/i.test(text);
  let type: WeaponType = 'mace';
  if (/\b(Axe|Axt)\b/i.test(text)) type = 'axe';
  else if (/\b(Dagger|Dolch)\b/i.test(text)) type = 'dagger';
  else if (/\b(Fist|Faustwaffe)\b/i.test(text)) type = 'fist';
  else if (/\b(Staff|Stab)\b/i.test(text)) type = 'staff';
  const procs = parseProcs(lines);
  return { min: Number(dmg[1]), max: Number(dmg[2]), speed: Number(speed[1].replace(',', '.')), twoHand, type, ...(procs.length ? { procs } : {}) };
}

const STAT_WORDS: Record<string, 'str' | 'agi' | 'sta' | 'int' | 'spi' | 'armor'> = {
  strength: 'str', stärke: 'str', agility: 'agi', beweglichkeit: 'agi', stamina: 'sta', ausdauer: 'sta',
  intellect: 'int', intelligenz: 'int', spirit: 'spi', willenskraft: 'spi', armor: 'armor', rüstung: 'armor',
};

/** Liest Werte aus den Tooltip-Zeilen eines Items (englischer Client; deutsche Begriffe teilweise). */
export function parseItemTooltip(lines: string[] | undefined): Partial<Stats> {
  const out: Partial<Stats> = {};
  const add = (k: keyof Stats, v: number) => { out[k] = (out[k] ?? 0) + v; };
  for (const raw of lines ?? []) {
    const line = raw.trim();
    let m = line.match(/^([+-])(\d+) ([A-Za-zäöü]+)$/);
    if (m && STAT_WORDS[m[3].toLowerCase()]) { add(STAT_WORDS[m[3].toLowerCase()], Number(m[2]) * (m[1] === '-' ? -1 : 1)); continue; }
    // Grundrüstung des Items („235 Armor“)
    m = line.match(/^(\d+) (Armor|Rüstung)$/i);
    if (m) { add('armor', Number(m[1])); continue; }
    if (/^(Enchanted|Verzaubert):/i.test(line)) {
      for (const e of line.matchAll(/([A-Za-zäöü]+) \+(\d+)/g)) {
        const k = STAT_WORDS[e[1].toLowerCase()];
        if (k) add(k, Number(e[2]));
      }
      m = line.match(/\+(\d+) Attack Power/i);
      if (m) add('ap', Number(m[1]));
      continue;
    }
    m = line.match(/^Restores \+?(\d+) mana per 5 sec/i);
    if (m) { add('mp5', Number(m[1])); continue; }
    if (!/^(Equip|Anlegen):/i.test(line)) continue;
    m = line.match(/\+(\d+) Attack Power/i);
    // „+30 Attack Power, doubled against X“: die einfache Menge gilt immer, den Rest liest parseConditional
    if (m && (/Attack Power, (?:doubled|tripled) against/i.test(line) || !/when fighting|in Cat|Bear|against|ranged/i.test(line))) add('ap', Number(m[1]));
    m = line.match(/critical strike by (\d+(?:\.\d+)?)%/i);
    if (m && !/spells/i.test(line)) add('crit', Number(m[1]));
    // Nur Nahkampf und Distanz: Krit im Gear gilt sonst auch für Zauber, der negative Zauberteil hebt das auf
    m = line.match(/critical strike with melee and ranged attacks by (\d+(?:\.\d+)?)%/i);
    if (m) { add('crit', Number(m[1])); add('spellCrit', -Number(m[1])); }
    m = line.match(/critical strike with spells by (\d+(?:\.\d+)?)%/i);
    if (m) add('spellCrit', Number(m[1]));
    m = line.match(/chance to hit by (\d+(?:\.\d+)?)%/i);
    if (m && !/ranged|spells/i.test(line)) add('hit', Number(m[1]));
    m = line.match(/chance to hit with spells by (\d+(?:\.\d+)?)%/i);
    if (m) add('spellHit', Number(m[1]));
    // Forever: Expertise steht als „weniger Dodge/Parry in %“ auf den Items
    m = line.match(/to be Dodged or Parried by (\d+(?:\.\d+)?)%/i);
    if (m) add('expertise', Number(m[1]) / COMBAT_CONSTANTS.expertisePerPoint);
    m = line.match(/magical spells and effects by up to (\d+)/i);
    if (m && !/Humanoids|Undead|Demons|Beasts|Elementals|Dragonkin/i.test(line) && !/Increases healing done by/i.test(line)) {
      add('spellPower', Number(m[1]));
    }
    m = line.match(/increases your attack speed and casting speed by (\d+(?:\.\d+)?)%/i);
    if (m) add('haste', Number(m[1]));
    m = line.match(/your spells pierce (\d+) magical resistance/i);
    if (m) add('spellPen', Number(m[1]));
    m = line.match(/decreases the magical resistances of your spell targets by (\d+)/i);
    if (m) add('spellPen', Number(m[1]));
    m = line.match(/damage and healing done by up to (\d+) for all magical spells/i);
    if (m) add('spellPower', Number(m[1]));
    // Ältere Classic-Formulierungen
    m = line.match(/healing done by up to \d+ and damage done by up to (\d+)/i);
    if (m) add('spellPower', Number(m[1]));
    m = line.match(/Increases spell damage and healing by up to (\d+)/i);
    if (m) add('spellPower', Number(m[1]));
    m = line.match(/Nature spells and effects by up to (\d+)/i);
    if (m) add('natureSpellPower', Number(m[1]));
    m = line.match(/Fire spells and effects by up to (\d+)/i);
    if (m) add('fireSpellPower', Number(m[1]));
    m = line.match(/Restores (\d+) mana per 5 sec/i);
    if (m) add('mp5', Number(m[1]));
  }
  return out;
}

export interface ImportResult {
  profile: Profile;
  warnings: string[];
  /** Angelegte Items je Slot */
  equipped: Equipped;
  /** Anlegbare Items aus Taschen und Bank (Addon 0.4) */
  bagItems: GearItem[];
  /** Tooltips der gelernten Spells, zum Abgleich der Datentabellen */
  spellTooltips: { name: string; rank?: string; text: string }[];
  /** Beim Export aktive Buffs, Verbrauchsgüter und Imbue */
  detected: DetectedBuffs;
  /** Gesamtwerte Spiel vs. Sim mit den erkannten Buffs */
  totals: TotalCheck[];
}

export function importExport(json: string): ImportResult {
  // Steuerzeichen (z. B. Tabs/Zeilenumbrüche aus Tooltips) sind in JSON-Strings verboten, außerhalb nur Leerraum
  const d = JSON.parse(json.replace(/[\u0000-\u001f]/g, " ")) as ExportData;
  const warnings: string[] = [];
  if (d.class && d.class !== 'SHAMAN') warnings.push(`Klasse ist ${d.class}, nicht Schamane`);

  const race = RACE_MAP[d.race ?? ''] ?? 'skyborne';
  if (!RACE_MAP[d.race ?? '']) warnings.push(`Rasse „${d.race}“ als Skyborne übernommen`);

  // UnitStat liefert Gesamtwert und grünen Bonus (pos). Nackter Grundwert = Gesamt − pos + neg.
  const baseStats: Partial<Stats> = {};
  for (const k of ['str', 'agi', 'sta', 'int', 'spi'] as const) {
    const s = d.stats?.[k];
    const total = s?.total ?? s?.base;
    if (total !== undefined) baseStats[k] = total - (s?.pos ?? 0) + (s?.neg ?? 0);
  }

  // Ausrüstungswerte direkt aus den Item-Tooltips (genauer als pos, das auch Talente enthält)
  const level = d.level ?? 60;
  const equipped: Equipped = {};
  const gearSlots = d.gear && !Array.isArray(d.gear) ? d.gear : {};
  for (const [slot, item] of Object.entries(gearSlots)) {
    if (!(GEAR_SLOTS as readonly string[]).includes(slot)) continue;
    const it = parseItem({ tooltip: item.tooltip, link: item.link, slot: slot as GearSlot, where: 'equipped', level: 999 });
    if (it) equipped[slot as GearSlot] = it;
  }
  const gear: Partial<Stats> = gearStats(equipped);
  const bagItems: GearItem[] = [];
  [...(Array.isArray(d.bags) ? d.bags : []), ...(Array.isArray(d.bank) ? d.bank : [])].forEach((b, i) => {
    const it = parseItem({ tooltip: b.tooltip, link: b.link, equipLoc: b.equipLoc, where: b.where === 'bank' ? 'bank' : 'bag', level, index: i });
    if (it) bagItems.push(it);
  });

  const talents: Record<string, number> = {};
  const byName = new Map(Object.entries(TALENTS).map(([id, t]) => [norm(t.name), id]));
  const talentTabs = Array.isArray(d.talents) ? d.talents : [];
  if (talentTabs.length === 0) warnings.push('Keine Talente im Export – bitte Addon 0.2 nutzen oder Talente im Profil eintragen');
  for (const tab of talentTabs) {
    for (const t of tab.talents ?? []) {
      if (!t.name || !t.rank) continue;
      const id = byName.get(norm(t.name));
      if (id) talents[id] = t.rank;
      else warnings.push(`Talent „${t.name}“ (${t.rank}) ist im Sim noch nicht abgebildet`);
    }
  }

  // GetHitModifier enthält im Forever-Client nur Talent-Hit (Tidal Focus), keine Item-Werte.
  // Ohne Talentliste übernehmen wir ihn direkt, sonst rechnet die Sim ihn über Tidal Focus.
  if (talentTabs.length === 0 && d.meleeHit) {
    gear.hit = (gear.hit ?? 0) + d.meleeHit;
    gear.spellHit = (gear.spellHit ?? 0) + (d.spellHit ?? 0);
    warnings.push(`${d.meleeHit} % Hit aus Talenten übernommen (Talentliste fehlt)`);
  }
  const spent = Object.values(talents).reduce((a, b) => a + b, 0);
  const bonusTalentPoints = Math.max(0, spent - Math.max(0, (d.level ?? 60) - 9));

  // Höchster gelernter Rang je Spell
  const RANK_NAMES: Record<string, KnownRankKey> = {
    'Earth Shock': 'earthShock', 'Flame Shock': 'flameShock', 'Lightning Bolt': 'lightningBolt', 'Chain Lightning': 'chainLightning',
    'Lightning Shield': 'lightningShield', 'Searing Totem': 'searingTotem', 'Fire Nova': 'fireNova',
    'Rockbiter Weapon': 'rockbiter', 'Windfury Weapon': 'windfuryWeapon', 'Windfury Totem': 'windfuryTotem',
    'Flametongue Weapon': 'flametongue',
    'Strength of Earth Totem': 'strengthOfEarth', 'Grace of Air Totem': 'graceOfAir', 'Mana Spring Totem': 'manaSpring',
  };
  const knownRanks: Partial<Record<KnownRankKey, number>> = {};
  for (const sp of Array.isArray(d.spells) ? d.spells : []) {
    const key = RANK_NAMES[sp.name];
    if (!key) continue;
    const n = Number(sp.rank?.match(/(\d+)/)?.[1] ?? 1);
    knownRanks[key] = Math.max(knownRanks[key] ?? 0, n);
  }
  // Spellbuch vorhanden, Spell fehlt = nicht gelernt
  if (Array.isArray(d.spells) && d.spells.length > 0) {
    for (const key of Object.values(RANK_NAMES)) knownRanks[key] ??= 0;
  }

  const weapon = parseWeaponTooltip(d.gear?.mainHand?.tooltip);
  // Bekannte Proc-Rate der Waffe (wowsims/forever, gemessen) statt der Standard-Rate
  if (weapon?.procs) applyItemRate(weapon.procs, d.gear?.mainHand?.link?.match(/(?:item:)?(\d+)/)?.[1], weapon.speed);
  if (!weapon) warnings.push('Waffe konnte nicht aus dem Tooltip gelesen werden, bitte im Profil eintragen');

  const profile: Profile = {
      name: `Import Level ${d.level}`,
      level: d.level ?? 60,
      race,
      baseStats,
      weapon: weapon ?? { min: 50, max: 80, speed: 3.5, twoHand: true, type: 'mace' },
      gear,
      talents,
      ...(bonusTalentPoints > 0 ? { bonusTalentPoints } : {}),
      ...(Object.keys(knownRanks).length > 0 ? { knownRanks } : {}),
      imbue: 'rockbiter',
      buffs: [],
      consumables: [],
      pullWithLightningBolt: true,
      ...(typeof d.dodge === 'number' && typeof d.parry === 'number' ? { avoidance: { dodge: d.dodge, parry: d.parry } } : {}),
  };
  if (Object.keys(equipped).length) {
    const items = Object.values(equipped);
    const cond = items.flatMap((it) => it?.conditional ?? []);
    if (cond.length) profile.conditional = cond;
  }

  // Buffs beim Export: Grund- und Gear-Werte sind davon unabhängig, wir merken sie uns nur und prüfen die Gesamtwerte
  const detected = detectBuffs(d.auras, d.gear?.mainHand?.tooltip, d.weaponEnchant?.hasMain ? d.weaponEnchant.mainId : undefined);
  const all = [...detected.buffs, ...detected.consumables].map(buffLabel);
  if (detected.imbue) all.push(`Imbue ${detected.imbue}`);
  if (detected.wellFed) all.push('Well Fed (Essen unbekannt)');
  if (all.length) warnings.push(`Beim Export aktiv: ${all.join(', ')}. Werte wurden ohne sie übernommen; im Reiter Buffs kannst du sie übernehmen.`);
  // Überleben: HP ohne Ausdauer und Rüstung, die nicht von Items/Beweglichkeit kommt
  const staTotal = d.stats?.sta?.total ?? d.stats?.sta?.base;
  const agiTotal = d.stats?.agi?.total ?? d.stats?.agi?.base;
  if (typeof d.health === 'number' && staTotal !== undefined) {
    // Warchief's Blessing gibt +300 HP (Export Level 52: 2300 -> 2600 bei gleicher Ausdauer)
    const buffHp = detected.buffs.includes('warchiefsBlessing') ? 300 : 0;
    const armor = typeof d.armor === 'number' ? d.armor - (gear.armor ?? 0) - 2 * (agiTotal ?? 0) : 0;
    profile.survival = { baseHealth: d.health - buffHp - 10 * staTotal, extraArmor: Math.max(0, armor) };
  }
  const apTotal = d.attackPower ? (d.attackPower.base ?? 0) + (d.attackPower.pos ?? 0) - (d.attackPower.neg ?? 0) : undefined;
  let totals: TotalCheck[] = [];
  if (detected.combat.length) {
    if (detected.unknown.length) warnings.push(`Unbekannte Buffs beim Export: ${detected.unknown.join(', ')}`);
    warnings.push(`Kampf-Effekte liefen beim Export (${detected.combat.join(', ')}), Werte-Abgleich übersprungen`);
  } else if (detected.wellFed) {
    if (detected.unknown.length) warnings.push(`Unbekannte Buffs beim Export: ${detected.unknown.join(', ')}`);
  } else {
    totals = checkTotals(profile, detected, { ap: apTotal, meleeCrit: d.meleeCrit, mana: d.mana, regen: d.manaRegen?.base, attackSpeed: d.attackSpeed?.main, spellCrit: d.spellCritNature });
    const bad = totals.filter((t) => !t.ok);
    if (detected.unknown.length) {
      const list = detected.unknown.map((n) => detected.unknownTips[n] ? `${n} („${detected.unknownTips[n]}“)` : n).join(', ');
      warnings.push(bad.length
        ? `Unbekannte Buffs beim Export (wirken nicht in der Sim): ${list}`
        : `Buffs ohne Einfluss auf deine Werte (Reittier, Forever-Auren o. Ä.; AP, Krit, Mana, Regeneration und Tempo stimmen trotzdem): ${list}`);
    }
    if (bad.length) warnings.push(`Abgleich mit dem Charakterfenster weicht ab: ${bad.map((t) => `${t.name} Spiel ${+t.game.toFixed(2)} / Sim ${+t.sim.toFixed(2)}`).join(', ')}. Ein Buff ist der Sim unbekannt oder eine Formel stimmt nicht.`);
  }

  return {
    profile,
    warnings,
    equipped,
    bagItems,
    spellTooltips: (Array.isArray(d.spells) ? d.spells : []).map((s) => ({ name: s.name, rank: s.rank, text: (s.tooltip ?? []).join(' / ') })),
    detected,
    totals,
  };
}
