/**
 * Alle Spielwerte des Schamanen an einer Stelle.
 *
 * WICHTIG: Für WoW: Forever sind viele Zahlen öffentlich noch nicht bekannt.
 * Jeder Eintrag trägt deshalb `meta.status`. Werte mit 'classic' oder 'geschätzt'
 * sollen per Addon-Export (Tooltips) oder Kampflog geprüft und hier ersetzt werden.
 */
import type { Meta, Race, Stats } from '../types.ts';

// ---------------------------------------------------------------- Grundwerte

/** Klassen-Grundwerte (ohne Rasse) auf Level 1 und 60, dazwischen linear. */
export const SHAMAN_BASE = {
  meta: { status: 'geschätzt', quelle: 'Level 60 so kalibriert, dass Troll Level 52 (Export 2026-12-04: Str 77, Agi 48, Sta 82, Int 71, Spi 87) passt' } as Meta,
  level1: { str: 21, agi: 20, sta: 21, int: 21, spi: 22 },
  level60: { str: 85, agi: 50, sta: 92, int: 84, spi: 96 },
};

/** Rassen-Abweichung von den Klassen-Grundwerten. */
export const RACE_MODS: Record<Race, { meta: Meta; str: number; agi: number; sta: number; int: number; spi: number }> = {
  orc: { meta: { status: 'classic' }, str: 3, agi: -3, sta: 1, int: -3, spi: 2 },
  tauren: { meta: { status: 'classic' }, str: 5, agi: -4, sta: 1, int: -4, spi: 2 },
  troll: { meta: { status: 'classic' }, str: 1, agi: 2, sta: 0, int: -4, spi: 1 },
  dwarf: { meta: { status: 'classic' }, str: 2, agi: -4, sta: 3, int: -1, spi: -1 },
  skyborne: { meta: { status: 'geschätzt', quelle: 'neue Forever-Rasse, Werte unbekannt' }, str: 0, agi: 1, sta: 0, int: 1, spi: 0 },
};

/** Grund-Mana des Schamanen nach Level (Stützpunkte, dazwischen linear). */
export const BASE_MANA = {
  meta: { status: 'geschätzt', quelle: 'Level 52 = 1323 aus Export (3548 Mana bei 167 Int); übrige Punkte geschätzt' } as Meta,
  points: [[1, 55], [10, 230], [20, 470], [30, 740], [40, 1010], [52, 1323], [60, 1500]] as [number, number][],
};

export const COMBAT_CONSTANTS = {
  meta: { status: 'classic', quelle: 'Classic-1.12-Formeln; Forever nutzt Expertise statt Waffenskill' } as Meta,
  baseMeleeCrit: 1.7,
  baseSpellCrit: 2.2,
  /** Agilität pro 1 % Crit auf Level 60; darunter skaliert (siehe stats.ts) */
  agiPerCritAt60: 20,
  intPerSpellCritAt60: 59.5,
  /** Expertise: % weniger Dodge/Parry pro Punkt (Annahme nach TBC-Logik) */
  expertisePerPoint: 0.25,
  meleeCritMultiplier: 2.0,
  spellCritMultiplier: 1.5,
  /**
   * Waffenbeherrschung ist in Forever Grundfähigkeit, erhöht aber NICHT den Waffenschaden:
   * Export Level 52 zeigt 245-304 = Waffe 117-176 + AP/14*3,2 exakt, Faktor 1,0 (bestätigt).
   */
  weaponMasteryBaseline: 0,
  shockCooldown: 6,
  gcd: 1.5,
  totemGcd: 1.0, // Forever: 1,0 s (Blizzard Class Deep Dive)
};

// ---------------------------------------------------------------- Spells

export interface DamageRank { level: number; min: number; max: number; mana: number }

export const SPELLS = {
  earthShock: {
    meta: { status: 'classic' } as Meta,
    coeff: 0.386,
    ranks: [
      { level: 4, min: 19, max: 22, mana: 30 },
      { level: 8, min: 35, max: 38, mana: 50 },
      { level: 14, min: 65, max: 69, mana: 85 },
      { level: 24, min: 126, max: 134, mana: 145 },
      { level: 36, min: 235, max: 249, mana: 240 },
      { level: 48, min: 372, max: 394, mana: 345 },
      { level: 60, min: 517, max: 545, mana: 450 },
    ] as DamageRank[],
  },
  flameShock: {
    meta: { status: 'classic' } as Meta,
    coeff: 0.214,
    dotCoeff: 0.1,
    dotDuration: 12,
    dotTicks: 4,
    ranks: [
      { level: 10, min: 25, max: 25, dot: 28, mana: 55 },
      { level: 18, min: 51, max: 51, dot: 48, mana: 95 },
      { level: 28, min: 95, max: 95, dot: 96, mana: 160 },
      { level: 40, min: 164, max: 164, dot: 168, mana: 250 },
      { level: 52, min: 292, max: 292, dot: 320, mana: 385 },
    ],
  },
  lightningBolt: {
    meta: { status: 'forever-quelle', quelle: 'Forever: ab Rang 4 Zauberzeit 2,5 s; Schaden Classic' } as Meta,
    ranks: [
      { level: 1, min: 15, max: 17, mana: 15, cast: 1.5 },
      { level: 8, min: 28, max: 33, mana: 30, cast: 2.0 },
      { level: 14, min: 48, max: 57, mana: 45, cast: 2.5 },
      { level: 20, min: 88, max: 100, mana: 75, cast: 2.5 },
      { level: 26, min: 131, max: 149, mana: 105, cast: 2.5 },
      { level: 32, min: 179, max: 202, mana: 135, cast: 2.5 },
      { level: 38, min: 235, max: 264, mana: 165, cast: 2.5 },
      { level: 44, min: 291, max: 326, mana: 195, cast: 2.5 },
      { level: 50, min: 357, max: 400, mana: 230, cast: 2.5 },
      { level: 56, min: 428, max: 477, mana: 265, cast: 2.5 },
    ],
  },
  lightningShield: {
    meta: { status: 'classic' } as Meta,
    coeff: 0.267,
    charges: 3,
    duration: 600,
    ranks: [
      { level: 8, dmg: 13, mana: 45 },
      { level: 16, dmg: 29, mana: 80 },
      { level: 24, dmg: 51, mana: 125 },
      { level: 32, dmg: 80, mana: 180 },
      { level: 40, dmg: 114, mana: 240 },
      { level: 48, dmg: 154, mana: 305 },
      { level: 56, dmg: 198, mana: 370 },
    ],
  },
  stormstrike: {
    meta: { status: 'forever-quelle', quelle: 'Blizzard Class Deep Dive: 8 s CD, +20 % auf nächsten LB/CL/ES; Manakosten geschätzt' } as Meta,
    cooldown: 8,
    buffDuration: 12,
    buffBonus: 0.20,
    manaPctOfBase: 0.08,
  },
  searingTotem: {
    meta: { status: 'classic' } as Meta,
    interval: 2.5,
    coeff: 0.08,
    ranks: [
      { level: 10, min: 9, max: 11, mana: 25, duration: 30 },
      { level: 20, min: 13, max: 17, mana: 45, duration: 35 },
      { level: 30, min: 19, max: 25, mana: 75, duration: 40 },
      { level: 40, min: 26, max: 34, mana: 110, duration: 45 },
      { level: 50, min: 33, max: 45, mana: 145, duration: 50 },
      { level: 60, min: 40, max: 54, mana: 170, duration: 55 },
    ],
  },
  fireNova: {
    meta: { status: 'geschätzt', quelle: 'Forever: neuer Spell am aktiven Feuertotem; Werte von Classic Fire Nova Totem' } as Meta,
    cooldown: 15,
    coeff: 0.214,
    ranks: [
      { level: 12, min: 53, max: 62, mana: 95 },
      { level: 22, min: 110, max: 124, mana: 170 },
      { level: 32, min: 195, max: 219, mana: 280 },
      { level: 42, min: 295, max: 331, mana: 395 },
      { level: 52, min: 413, max: 459, mana: 520 },
    ],
  },
  rageOfTheFarseer: {
    meta: { status: 'forever-quelle', quelle: 'Blizzard Class Deep Dive' } as Meta,
    cooldown: 180,
    duration: 25,
    haste: 0.30,
  },
};

// ---------------------------------------------------------------- Waffen-Imbues

/** Rockbiter: AP-Bonus wächst innerhalb eines Rangs mit dem Level (Classic Era). */
export const ROCKBITER = {
  meta: { status: 'classic', quelle: 'Rang 4-6 aus Spielerangaben (EU-Forum, Wowhead); Rang 1-3 und 7 geschätzt' } as Meta,
  ranks: [
    { level: 1, ap: 15, perLevel: 4 },
    { level: 8, ap: 46, perLevel: 5 },
    { level: 16, ap: 85, perLevel: 5 },
    { level: 24, ap: 129, perLevel: 8 },
    { level: 34, ap: 211, perLevel: 18 },
    { level: 44, ap: 393, perLevel: 16 },
    { level: 54, ap: 560, perLevel: 12 },
  ],
};

export const WINDFURY_WEAPON = {
  meta: { status: 'geschätzt', quelle: 'Classic-Erinnerungswerte; Forever unbekannt' } as Meta,
  procChance: 0.20,
  extraAttacks: 1,
  internalCooldown: 0,
  ranks: [
    { level: 30, ap: 46 },
    { level: 40, ap: 119 },
    { level: 50, ap: 249 },
    { level: 60, ap: 333 },
  ],
};

/** Flametongue: Feuerschaden pro Treffer = perSpeed * Waffentempo */
export const FLAMETONGUE = {
  meta: { status: 'geschätzt' } as Meta,
  coeff: 0.1,
  ranks: [
    { level: 10, perSpeed: 2 },
    { level: 18, perSpeed: 3.5 },
    { level: 26, perSpeed: 5.5 },
    { level: 36, perSpeed: 8 },
    { level: 46, perSpeed: 11 },
    { level: 56, perSpeed: 13.5 },
  ],
};

// ---------------------------------------------------------------- Talente

export interface TalentDef {
  name: string;
  tree: 'elemental' | 'enhancement' | 'restoration';
  maxRank: number;
  /** Benötigte Punkte im Baum (Forever-Meilensteine 11/16/21/31) */
  requiresTreePoints?: number;
  meta: Meta;
}

export const TALENTS: Record<string, TalentDef> = {
  thunderingStrikes: { name: 'Thundering Strikes', tree: 'enhancement', maxRank: 5, meta: { status: 'forever-quelle', quelle: '+1 % Crit pro Punkt für alle Angriffe und Zauber (Höhe aus Classic)' } },
  ancestralKnowledge: { name: 'Ancestral Knowledge', tree: 'enhancement', maxRank: 5, meta: { status: 'geschätzt', quelle: 'Forever: Int statt Mana; +2 % pro Punkt angenommen' } },
  mentalDexterity: { name: 'Mental Dexterity', tree: 'enhancement', maxRank: 3, meta: { status: 'bestätigt', quelle: '3/3 = 100 % der Int als AP; Export Level 52: AP 513 = 2*52 + 2*131 - 20 + 167 Int' } },
  mentalQuickness: { name: 'Mental Quickness', tree: 'enhancement', maxRank: 3, meta: { status: 'bestätigt', quelle: '3/3 = 30 % der Int als Zauberschaden; Export Level 52: 76 SP = 26 Items + 50 (167 Int)' } },
  improvedLightningShield: { name: 'Improved Lightning Shield', tree: 'enhancement', maxRank: 3, meta: { status: 'classic', quelle: '+5 % pro Punkt' } },
  elementalWeapons: { name: 'Elemental Weapons', tree: 'enhancement', maxRank: 3, meta: { status: 'classic', quelle: 'Rockbiter +7/14/20 %, Flametongue +5/10/15 %' } },
  shamanisticFocus: { name: 'Shamanistic Focus', tree: 'enhancement', maxRank: 1, requiresTreePoints: 11, meta: { status: 'geschätzt', quelle: 'Forever: Shocks und LS „stark“ billiger; 40 % angenommen' } },
  flurry: { name: 'Flurry', tree: 'enhancement', maxRank: 5, meta: { status: 'forever-quelle', quelle: '5 % Tempo pro Punkt, 3 Aufladungen' } },
  stormstrike: { name: 'Stormstrike', tree: 'enhancement', maxRank: 1, requiresTreePoints: 16, meta: { status: 'forever-quelle' } },
  improvedStormstrike: { name: 'Improved Stormstrike', tree: 'enhancement', maxRank: 2, meta: { status: 'geschätzt', quelle: 'Effekt (Mana, CD-Reset) noch nicht simuliert' } },
  spiritWeapons: { name: 'Spirit Weapons', tree: 'enhancement', maxRank: 1, requiresTreePoints: 21, meta: { status: 'forever-quelle', quelle: 'nur Bedrohung, kein DPS' } },
  toughness: { name: 'Toughness', tree: 'enhancement', maxRank: 5, meta: { status: 'forever-quelle', quelle: 'Ausdauer statt Rüstung; kein DPS' } },
  anticipation: { name: 'Anticipation', tree: 'enhancement', maxRank: 5, meta: { status: 'forever-quelle', quelle: 'Dodge; kein DPS' } },
  rageOfTheFarseer: { name: 'Rage of the Farseer', tree: 'enhancement', maxRank: 1, requiresTreePoints: 31, meta: { status: 'forever-quelle' } },
  elementalDevastation: { name: 'Elemental Devastation', tree: 'elemental', maxRank: 3, meta: { status: 'classic', quelle: 'nach Zauber-Crit +3/6/9 % Nahkampf-Crit für 10 s' } },
  concussion: { name: 'Concussion', tree: 'elemental', maxRank: 5, meta: { status: 'classic', quelle: '+1 % Schaden von Shocks und LB pro Punkt' } },
  callOfFlame: { name: 'Call of Flame', tree: 'elemental', maxRank: 3, meta: { status: 'classic', quelle: '+5 % Feuertotem-Schaden pro Punkt' } },
};

export const TALENT_EFFECTS = {
  ancestralKnowledgeIntPct: 0.02,
  mentalDexterityPerRank: 1 / 3,
  mentalQuicknessPerRank: 0.10,
  improvedLightningShieldPerRank: 0.05,
  elementalWeaponsRockbiter: [0, 0.07, 0.14, 0.20],
  elementalWeaponsFlametongue: [0, 0.05, 0.10, 0.15],
  shamanisticFocusManaReduction: 0.40,
  flurryPerRank: 0.05,
  flurryCharges: 3,
  elementalDevastationPerRank: 3,
  elementalDevastationDuration: 10,
  concussionPerRank: 0.01,
  callOfFlamePerRank: 0.05,
};

// ---------------------------------------------------------------- Rassen-Fähigkeiten

export const RACIALS = {
  bloodFury: { meta: { status: 'classic', quelle: 'Classic: +25 % Grund-AP für 15 s, 2 min CD' } as Meta, cooldown: 120, duration: 15, baseApPct: 0.25 },
  berserking: { meta: { status: 'classic', quelle: '10-30 % Tempo je nach Leben; 10 % angenommen (volles Leben)' } as Meta, cooldown: 180, duration: 10, haste: 0.10 },
};
