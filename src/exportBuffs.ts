/**
 * Aktive Buffs im Addon-Export erkennen.
 *
 * Der Import ist von Buffs unabhängig: Grundwerte kommen aus „Gesamt − grüner Bonus“ (UnitStat), Gear-Werte aus den
 * Item-Tooltips. Buffs, Elixiere und Imbue ändern also nichts an Grund- oder Gear-Werten. Hier werden die Buffs nur
 * erkannt (damit man sie mit einem Klick in die Sim übernehmen kann) und die Gesamtwerte aus dem Spiel mit der Sim
 * verglichen. Weicht etwas ab, wirkt ein Buff, den die Sim nicht kennt (oder eine Formel stimmt nicht).
 */
import { BUFFS, CONSUMABLES, RANKED_BUFFS } from './data/buffs.ts';
import { computeStats } from './stats.ts';
import type { Imbue, Profile } from './types.ts';

/** Aura-Name (englischer Client) → Buff (Präfix bei Rängen) bzw. Verbrauchsgut */
const AURA_BUFFS: Record<string, string> = {
  'strength of earth': 'strengthOfEarth',
  'grace of air': 'graceOfAir',
  'windfury totem': 'windfuryTotem',
  'mana spring': 'manaSpring',
  'mark of the wild': 'markOfTheWild',
  'gift of the wild': 'markOfTheWild',
  'battle shout': 'battleShout',
  'blessing of might': 'blessingOfMight',
  'greater blessing of might': 'blessingOfMight',
  'blessing of wisdom': 'blessingOfWisdom',
  'greater blessing of wisdom': 'blessingOfWisdom',
  'blessing of kings': 'blessingOfKings',
  'greater blessing of kings': 'blessingOfKings',
  'arcane intellect': 'arcaneIntellect',
  'arcane brilliance': 'arcaneIntellect',
  'divine spirit': 'divineSpirit',
  'prayer of spirit': 'divineSpirit',
  'trueshot aura': 'trueshotAura',
  'leader of the pack': 'leaderOfThePack',
  'moonkin aura': 'moonkinAura',
  'rallying cry of the dragonslayer': 'rallyingCry',
  'songflower serenade': 'songflower',
  'spirit of zandalar': 'spiritOfZandalar',
  "warchief's blessing": 'warchiefsBlessing',
  "fengus' ferocity": 'fengusFerocity',
  "slip'kik's savvy": 'slipkiksSavvy',
};

const AURA_CONSUMABLES: Record<string, string> = {
  'elixir of the mongoose': 'elixirOfTheMongoose',
  'greater agility': 'elixirOfGreaterAgility',
  'elixir of the giants': 'elixirOfGiants',
  'juju power': 'jujuPower',
  'juju might': 'jujuMight',
  'winterfall firewater': 'winterfallFirewater',
  'elixir of brute force': 'elixirOfBruteForce',
  'rage of ages': 'roids',
  'strike of the scorpok': 'groundScorpok',
  'infallible mind': 'cerebralCortex',
  'arcane elixir': 'arcaneElixir',
  'greater arcane elixir': 'greaterArcaneElixir',
  'greater firepower': 'elixirOfGreaterFirepower',
  'mana regeneration': 'mageblood',
  'spirit of zanza': 'spiritOfZanza',
  'supreme power': 'flaskOfSupremePower',
  "rumsey rum black label": 'rumseyRum',
};

/** Kurzzeitige Kampf-Effekte: verfälschen den Werte-Abgleich, sind aber kein Buff für die Sim */
const COMBAT_AURAS = new Set([
  'flurry', 'elemental devastation', 'berserking', 'blood fury', 'rage of the farseer', 'maelstrom weapon',
  'clearcasting', 'stormstrike', 'improved stormstrike',
]);

/** Auren ohne Einfluss auf Werte (werden still ignoriert) */
const NEUTRAL_AURAS = new Set(['ghost wolf', 'lightning shield', 'water walking', 'water breathing', 'resurrection sickness', 'well rested', 'honorless target']);

/** Classic-Verzauberungs-IDs der Imbues (Fallback, falls der Tooltip den Namen nicht zeigt) */
const IMBUE_ENCHANT_IDS: Record<number, Imbue> = {
  29: 'rockbiter', 6: 'rockbiter', 1: 'rockbiter', 503: 'rockbiter', 1663: 'rockbiter', 683: 'rockbiter', 1664: 'rockbiter',
  5: 'flametongue', 4: 'flametongue', 3: 'flametongue', 523: 'flametongue', 1665: 'flametongue', 1666: 'flametongue',
  283: 'windfury', 284: 'windfury', 525: 'windfury', 1669: 'windfury',
};

const STONES: Record<number, string> = { 2: 'roughSharpeningStone', 3: 'coarseSharpeningStone', 4: 'heavySharpeningStone', 6: 'solidSharpeningStone', 8: 'denseSharpeningStone' };
const OILS: [RegExp, string][] = [[/Brilliant Wizard Oil/i, 'brilliantWizardOil'], [/Lesser Wizard Oil/i, 'lesserWizardOil'], [/Wizard Oil/i, 'wizardOil']];

export interface DetectedBuffs {
  /** Für profile.buffs (gerankte Buffs als Präfix) */
  buffs: string[];
  consumables: string[];
  /** Imbue auf der Waffe beim Export (undefined = keiner erkannt) */
  imbue?: Imbue;
  /** Essen („Well Fed“): welches, verrät die Aura nicht */
  wellFed: boolean;
  /** Kurzzeitige Kampf-Effekte, die gerade liefen */
  combat: string[];
  /** Auren, die die Sim nicht kennt (mit Tooltip-Text ab Addon 0.6.1) */
  unknown: string[];
  unknownTips: Record<string, string>;
}

export type AuraEntry = string | { name?: string; spellID?: number; stacks?: number; tip?: string[] };

export function detectBuffs(auras: AuraEntry[] | undefined, weaponTooltip: string[] | undefined, enchantId?: number): DetectedBuffs {
  const out: DetectedBuffs = { buffs: [], consumables: [], wellFed: false, combat: [], unknown: [], unknownTips: {} };
  for (const a of auras ?? []) {
    const name = (typeof a === 'string' ? a : a.name ?? '').trim();
    if (!name) continue;
    const k = name.toLowerCase();
    if (AURA_BUFFS[k]) { if (!out.buffs.includes(AURA_BUFFS[k])) out.buffs.push(AURA_BUFFS[k]); continue; }
    if (AURA_CONSUMABLES[k]) { if (!out.consumables.includes(AURA_CONSUMABLES[k])) out.consumables.push(AURA_CONSUMABLES[k]); continue; }
    if (k === 'well fed') { out.wellFed = true; continue; }
    if (COMBAT_AURAS.has(k)) { out.combat.push(name); continue; }
    if (NEUTRAL_AURAS.has(k)) continue;
    out.unknown.push(name);
    const tip = typeof a === 'string' ? undefined : a.tip?.slice(1).join(' ').trim();
    if (tip) out.unknownTips[name] = tip;
  }
  // Imbue, Wetzstein, Öl aus dem Waffen-Tooltip (Zeilen wie „Rockbiter 3 (60 min)“ oder „Sharpened (+8 Damage)“)
  for (const raw of weaponTooltip ?? []) {
    const line = raw.trim();
    if (/^(Chance on hit|Equip|Use):/i.test(line)) continue;
    const im = line.match(/^(Rockbiter|Flametongue|Windfury)\b/i);
    if (im && !out.imbue) out.imbue = im[1].toLowerCase() as Imbue;
    const st = line.match(/^(?:Sharpened|Weighted) \(\+(\d+) Damage\)/i);
    if (st && STONES[Number(st[1])]) out.consumables.push(STONES[Number(st[1])]);
    for (const [re, id] of OILS) if (re.test(line) && !/^Use:/i.test(line)) { out.consumables.push(id); break; }
  }
  if (!out.imbue && enchantId && IMBUE_ENCHANT_IDS[enchantId]) out.imbue = IMBUE_ENCHANT_IDS[enchantId];
  return out;
}

export interface ExportTotals {
  ap?: number;
  meleeCrit?: number;
  mana?: number;
  /** Mana/s außerhalb der 5-Sekunden-Regel */
  regen?: number;
  /** Angriffstempo der Haupthand in s */
  attackSpeed?: number;
  spellCrit?: number;
}

export interface TotalCheck { name: string; game: number; sim: number; ok: boolean }

/**
 * Vergleicht die Gesamtwerte aus dem Charakterfenster (mit den Buffs, die beim Export liefen) mit der Sim,
 * gerechnet mit denselben erkannten Buffs. Abweichungen zeigen unbekannte Buffs oder Formelfehler.
 */
export function checkTotals(profile: Profile, det: DetectedBuffs, game: ExportTotals): TotalCheck[] {
  const p: Profile = { ...profile, buffs: det.buffs, consumables: det.consumables, imbue: det.imbue ?? 'none' };
  // Items „verdreifacht in Wald und Grasland“: das Gebiet beim Export kennen wir nicht, also beides prüfen
  const plain = computeStats(p).stats;
  const forest = computeStats(p, { forest: true }).stats;
  const s = profile.conditional?.some((c) => c.forest) && game.ap !== undefined && Math.abs(game.ap - forest.ap) < Math.abs(game.ap - plain.ap) ? forest : plain;
  const out: TotalCheck[] = [];
  const add = (name: string, g: number | undefined, sim: number, tol: number) => {
    if (g === undefined || !Number.isFinite(g)) return;
    out.push({ name, game: g, sim, ok: Math.abs(g - sim) <= tol });
  };
  add('Angriffskraft', game.ap, s.ap, 2);
  add('Nahkampf-Krit', game.meleeCrit, s.meleeCrit, 0.1);
  add('Zauberkrit', game.spellCrit, s.spellCrit, 0.1);
  add('Mana', game.mana, s.maxMana, 2);
  add('Mana/s ohne Zaubern', game.regen, s.spiritRegen + s.mp5 / 5, 0.05);
  add('Angriffstempo', game.attackSpeed, p.weapon.speed / s.meleeHaste, 0.005);
  return out;
}

/** Lesbarer Name eines erkannten Buffs/Verbrauchsguts */
export function buffLabel(id: string): string {
  if (RANKED_BUFFS[id]) return BUFFS[RANKED_BUFFS[id][0]].name.replace(/ R\d+$/, '');
  return (BUFFS[id] ?? CONSUMABLES[id])?.name ?? id;
}
