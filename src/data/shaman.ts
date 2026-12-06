/**
 * Alle Spielwerte des Schamanen an einer Stelle.
 *
 * WICHTIG: Für WoW: Forever sind viele Zahlen öffentlich noch nicht bekannt.
 * Jeder Eintrag trägt deshalb `meta.status`. Werte mit 'classic' oder 'geschätzt'
 * sollen per Addon-Export (Tooltips) oder Kampflog geprüft und hier ersetzt werden.
 */
import type { Meta, Race, Stats } from '../types.ts';
import { SPELL_DB, damageEffect, effectRange, type DbRank, type DbSpellKey } from './spellDb.ts';

// ---------------------------------------------------------------- Grundwerte

/** Klassen-Grundwerte (ohne Rasse) auf Level 1 und 60, dazwischen linear. */
export const SHAMAN_BASE = {
  meta: { status: 'bestätigt', quelle: 'Level 52: Troll-Export 2026-12-04 (Str 77, Agi 48, Sta 82, Int 71, Spi 87) minus Troll-Bonus; Level 60: Zwergen-Schamane laut Kampflogs (wowsims/forever EV-0181: 90/48/98/86/99) minus Zwergen-Bonus; Level 1 geschätzt' } as Meta,
  points: [
    { level: 1, str: 21, agi: 20, sta: 21, int: 21, spi: 22 },
    { level: 52, str: 76, agi: 46, sta: 82, int: 75, spi: 86 },
    { level: 60, str: 88, agi: 52, sta: 95, int: 87, spi: 100 },
  ],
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
  meta: { status: 'geschätzt', quelle: 'Level 52 = 1323 (3548 Mana bei 167 Int) und 55 = 1395 (3860 Mana bei 183 Int) aus Exporten; Level 60 = 1520 laut wowsims/forever; übrige Punkte geschätzt' } as Meta,
  points: [[1, 55], [10, 230], [20, 470], [30, 740], [40, 1010], [52, 1323], [55, 1395], [60, 1520]] as [number, number][],
};

export const COMBAT_CONSTANTS = {
  meta: { status: 'classic', quelle: 'Classic-1.12-Formeln; Forever nutzt Expertise statt Waffenskill' } as Meta,
  baseMeleeCrit: 1.7,
  /** Zauber-Grundkrit Schamane: wowsims/forever ExtraClassBaseStats 2,3 (Classic 2,2) */
  baseSpellCrit: 2.3,
  /** Agilität pro 1 % Crit auf Level 60; darunter skaliert (siehe stats.ts) */
  agiPerCritAt60: 20,
  /**
   * Gemessen aus Mikes Exporten (Charakterfenster, Krit-Items zählen für Nahkampf und Zauber):
   * Level 52: 92 Agi -> 5,087 % (18,09 Agi je 1 %), 167 Int -> 3,34 % (50,0 Int je 1 %)
   * Level 55: 67 Agi -> 3,445 % (19,45), 183 Int -> 3,404 % (53,76)
   * Die Kurve ist nicht linear; zwischen den Messpunkten und Level 60 wird interpoliert, darunter skaliert.
   */
  agiPerCritPoints: [[52, 18.086], [55, 19.448], [60, 20]] as [number, number][],
  intPerSpellCritPoints: [[52, 50.0], [55, 53.763], [60, 1 / 0.0169]] as [number, number][],
  /** 0,0169 % Zauberkrit je Int auf 60 (Spieldaten PlayerExpectedStat über wowsims/forever) = 59,17 Int je 1 % */
  intPerSpellCritAt60: 1 / 0.0169,
  /** Expertise: % weniger Dodge/Parry pro Punkt (Annahme nach TBC-Logik) */
  expertisePerPoint: 0.25,
  meleeCritMultiplier: 2.0,
  /** Normalisiertes Waffentempo (Stormstrike), wie in wowsims/forever */
  normalizedSpeed: { twoHand: 3.3, oneHand: 2.4, dagger: 1.7 },
  spellCritMultiplier: 1.5,
  /**
   * Waffenbeherrschung ist in Forever Grundfähigkeit, erhöht aber NICHT den Waffenschaden:
   * Export Level 52 zeigt 245-304 = Waffe 117-176 + AP/14*3,2 exakt, Faktor 1,0 (bestätigt).
   */
  weaponMasteryBaseline: 0,
  /**
   * Mana-Regeneration pro Sekunde außerhalb der 5-Sekunden-Regel (bestätigt, Level 52):
   *   Spi 143 / Int 167 -> 24,126/s;  ohne Helm Spi 126 / Int 149 -> 22,001/s.
   * Exakt: 0,001 + Spi/8 + 6,25  (= pro 2 s: Spi/4 + 12,5). Int spielt keine Rolle.
   * Der Grundwert 6,25 wächst NICHT mit dem Level (wowsims/forever EV-0253: Level 18-60 gleich).
   */
  regenPerSpirit: 1 / 8,
  regenBase: 6.25 + 0.001,
  /** Bis 50 Willenskraft gilt Spi/4 pro Sekunde (wowsims/forever EV-0253, Level 10-60 geprüft, gleich für alle Level) */
  regenSpiritThreshold: 50,
  regenPerSpiritLow: 1 / 4,
  shockCooldown: 6,
  gcd: 1.5,
  totemGcd: 1.0, // Forever: 1,0 s (Blizzard Class Deep Dive)
};

// ---------------------------------------------------------------- Spells

/** Ein Zauberrang: Lernlevel, Grundkosten und Zauberzeit aus den Spieldaten, Schaden über `db` (levelabhängig). */
export interface SpellRank { level: number; rank: number; mana: number; cast: number; db: DbRank }

function ranksOf(key: DbSpellKey): SpellRank[] {
  return SPELL_DB[key].map((r) => ({ level: r.level, rank: r.rank, mana: r.cost ?? 0, cast: (r.castMs ?? 0) / 1000, db: r }));
}

/** Schadensspanne eines Rangs auf einem Spielerlevel (ohne Zauberschaden) */
export function rankDamage(r: SpellRank | DbRank, level: number): { min: number; max: number } {
  const db = 'db' in r ? r.db : r;
  const e = damageEffect(db);
  return e ? effectRange(e, level) : { min: 0, max: 0 };
}

const DB_META: Meta = {
  status: 'forever-quelle',
  quelle: 'Forever-Spieldaten Build 1.60.1.71139 (über wowsims/forever): Grundschaden + PPL je Level bis MaxLevel, Streuung, Koeffizient, Kosten, Zauberzeit. Abgeglichen mit Mikes Tooltips Level 52 (Tooltip = Spieldaten + Koeffizient x 76 Zauberschaden)',
};

/**
 * Alle Ränge, Kosten, Zauberzeiten und Schadenswerte stammen aus den Forever-Spieldaten (src/data/spellDb.json).
 * Bis 2026-12-05 standen hier Tooltip-Werte aus Mikes Export; die enthielten den Zauberschaden schon
 * (76 Punkte), der Sim hat ihn dann noch einmal addiert. Lernlevel ebenfalls aus den Spieldaten;
 * höhere Ränge kommen in Forever teils von Tafeln (Tablets), dafür gibt es profile.knownRanks.
 */
export const SPELLS = {
  earthShock: { meta: DB_META, coeff: 0.386, ranks: ranksOf('earthShock') },
  flameShock: {
    meta: DB_META,
    coeff: 0.214,
    /** Koeffizient je Tick (Spieldaten-Konvention, wie wowsims: BonusCoefficient pro Tick) */
    dotCoeffPerTick: 0.1,
    tickInterval: 3,
    dotDuration: 12,
    ranks: ranksOf('flameShock'),
  },
  frostShock: { meta: DB_META, coeff: 0.386, ranks: ranksOf('frostShock') },
  lightningBolt: {
    meta: DB_META,
    coeff: 0.714,
    ranks: ranksOf('lightningBolt'),
    /** Lightning Overload: eigener Zauber je Rang mit halbem Schaden und halbem Koeffizienten, kostet nichts */
    overload: SPELL_DB.lightningBoltOverload,
  },
  chainLightning: {
    meta: DB_META,
    coeff: 0.714,
    ranks: ranksOf('chainLightning'),
    overload: SPELL_DB.chainLightningOverload,
    cooldown: 6,
    targets: 3,
    jumpMult: 0.7,
  },
  lightningShield: {
    meta: { ...DB_META, quelle: `${DB_META.quelle}; 3 Kugeln, höchstens eine alle 3,5 s (ICD aus den Spieldaten)` } as Meta,
    coeff: 0.267,
    charges: 3,
    duration: 600,
    internalCooldown: 3.5,
    ranks: ranksOf('lightningShield'),
    orb: SPELL_DB.lightningShieldTriggered,
  },
  stormstrike: {
    meta: { status: 'bestätigt', quelle: 'Tooltip: 106 Mana (= 8 % Grund-Mana auf 52), 8 s CD, 100 % Waffenschaden, +20 % auf nächsten LB/CL/ES für 12 s' } as Meta,
    cooldown: 8,
    buffDuration: 12,
    buffBonus: 0.20,
    manaPctOfBase: 0.08,
  },
  searingTotem: {
    meta: { ...DB_META, quelle: `${DB_META.quelle}; Angriff 2,2 s Zauber + 0,225 s Pause = alle 2,425 s, erster Treffer nach 2,2 s (wowsims/forever EV-0010, EV-0011)` } as Meta,
    interval: 2.425,
    firstAttack: 2.2,
    coeff: 0.017,
    ranks: ranksOf('searingTotem'),
    attack: SPELL_DB.searingTotemTriggered,
  },
  fireNova: {
    meta: { ...DB_META, quelle: `${DB_META.quelle}; Forever-Fire-Nova (Zauber 408341-408345), 10 s CD` } as Meta,
    cooldown: 10,
    coeff: 0.143,
    ranks: ranksOf('fireNova'),
    blast: SPELL_DB.fireNovaTriggered,
  },
  lightningMastery: {
    meta: { status: 'forever-quelle', quelle: 'Spieldaten 16166: 15 s lang LB/CL ohne Zauberzeit (-5 s), Chain Lightning ohne Abklingzeit; 2 min CD (Hotfix 2026-12-05, schon in den Spieldaten). Kampflog wowsims/forever EV-0137: kein Zauber verbraucht den Buff' } as Meta,
    cooldown: 120,
    duration: 15,
  },
  rageOfTheFarseer: {
    meta: { status: 'forever-quelle', quelle: 'Blizzard Class Deep Dive' } as Meta,
    cooldown: 180,
    duration: 25,
    haste: 0.30,
  },
};

// ---------------------------------------------------------------- Waffen-Imbues

/**
 * Rockbiter: AP-Bonus wächst innerhalb eines Rangs mit dem Level bis zu `max`.
 * Export Level 52 (mit Elemental Weapons +20 %): R1 59, R2 94, R3 141, R4 232, R5 426
 * => Höchstwerte ohne Talent 49 / 78 / 118 / 193 / 355. R6/R7 hatte Mike auf 52 nicht (Tafel?).
 */
export const ROCKBITER = {
  meta: { status: 'bestätigt', quelle: 'Höchstwerte R1-R5 aus Export; Startwerte/Steigung R4-R6 Spielerangaben; R6-R7 geschätzt' } as Meta,
  ranks: [
    { level: 1, ap: 25, perLevel: 4, max: 49 },
    { level: 8, ap: 46, perLevel: 5, max: 78 },
    { level: 16, ap: 85, perLevel: 5, max: 118 },
    { level: 24, ap: 129, perLevel: 8, max: 193 },
    { level: 34, ap: 211, perLevel: 18, max: 355 },
    { level: 44, ap: 393, perLevel: 16, max: 521 },
    { level: 54, ap: 560, perLevel: 12, max: 632 },
  ],
};

/** Windfury Weapon in Forever: 20 % Chance auf 2 Extra-Angriffe. Export-Werte inkl. Elemental Weapons +40 %. */
export const WINDFURY_WEAPON = {
  meta: { status: 'bestätigt', quelle: 'Tooltip-Export: R1 145, R2 309, R3 371 AP mit EW 3/3 (+40 %); Lernlevel Classic' } as Meta,
  procChance: 0.20,
  extraAttacks: 2,
  /** 1,5 s interne Abklingzeit (Spieldaten 439431 ICDMs 1500, wowsims/forever) */
  internalCooldown: 1.5,
  ranks: [
    { level: 30, ap: 104 },
    { level: 40, ap: 221 },
    { level: 50, ap: 265 },
    { level: 60, ap: 333 },
  ],
};

/**
 * Flametongue: Feuerschaden pro Treffer hängt linear vom Waffentempo ab.
 * Tooltip nennt Spanne (min bei schnellster, max bei langsamster Waffe), inkl. EW +15 %.
 * Annahme: Spanne gilt für Tempo 1,5 bis 4,0.
 */
export const FLAMETONGUE = {
  meta: { status: 'bestätigt', quelle: 'Spannen aus Export (R1-R4, inkl. EW +15 %); Tempo-Zuordnung 1,5-4,0 geschätzt' } as Meta,
  coeff: 0.1,
  speedLow: 1.5,
  speedHigh: 4.0,
  tooltipIncludesEw: 1.15,
  ranks: [
    { level: 10, min: 13, max: 26 },
    { level: 18, min: 16, max: 35 },
    { level: 26, min: 21, max: 51 },
    { level: 36, min: 30, max: 78 },
    { level: 46, min: 40, max: 104 },
    { level: 56, min: 50, max: 130 },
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
  thunderingStrikes: { name: 'Thundering Strikes', tree: 'enhancement', maxRank: 5, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 5/5 = +5 % Crit für alle Zauber und Angriffe' } },
  ancestralKnowledge: { name: 'Ancestral Knowledge', tree: 'enhancement', maxRank: 5, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 2/5 = +4 % Int' } },
  mentalDexterity: { name: 'Mental Dexterity', tree: 'enhancement', maxRank: 3, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 3/3 = 100 % der Int als AP' } },
  mentalQuickness: { name: 'Mental Quickness', tree: 'enhancement', maxRank: 2, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 2/2 = 30 % der Int als Zauberschaden' } },
  improvedLightningShield: { name: 'Improved Lightning Shield', tree: 'enhancement', maxRank: 3, meta: { status: 'classic', quelle: '+5 % pro Punkt' } },
  elementalWeapons: { name: 'Elemental Weapons', tree: 'enhancement', maxRank: 3, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 3/3 = Rockbiter +20 %, Windfury +40 %, Flametongue +15 %' } },
  shamanisticFocus: { name: 'Shamanistic Focus', tree: 'enhancement', maxRank: 1, requiresTreePoints: 10, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: Shocks und Lightning Shield 45 % billiger' } },
  flurry: { name: 'Flurry', tree: 'enhancement', maxRank: 5, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 5/5 = +30 % Tempo für 3 Schläge' } },
  stormstrike: { name: 'Stormstrike', tree: 'enhancement', maxRank: 1, requiresTreePoints: 16, meta: { status: 'bestätigt' } },
  improvedStormstrike: { name: 'Improved Stormstrike', tree: 'enhancement', maxRank: 2, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 2/2 = nach SS 15 s lang 50 % Regeneration beim Zaubern; CD-Reset bei eigenem Dodge/Parry (nicht simuliert)' } },
  maelstromWeapon: { name: 'Maelstrom Weapon', tree: 'enhancement', maxRank: 5, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 1/5 = 32 % (tempoabhängig) pro Treffer, -20 % Zauberzeit/Mana für LB je Stapel; Hotfix 2026-12-05: +1/3/5/7/9 % Zauber-Hit, +3..15 % LB-Schaden je Stapel; 5/5 ≈ 10 Procs/min laut wowsims/forever EV-0009' } },
  spiritWeapons: { name: 'Spirit Weapons', tree: 'enhancement', maxRank: 1, requiresTreePoints: 21, meta: { status: 'bestätigt', quelle: 'Parry und Bedrohung, kein DPS' } },
  improvedGhostWolf: { name: 'Improved Ghost Wolf', tree: 'enhancement', maxRank: 2, meta: { status: 'bestätigt', quelle: 'kein DPS' } },
  toughness: { name: 'Toughness', tree: 'enhancement', maxRank: 5, meta: { status: 'forever-quelle', quelle: 'Ausdauer statt Rüstung; kein DPS' } },
  anticipation: { name: 'Anticipation', tree: 'enhancement', maxRank: 3, meta: { status: 'bestätigt', quelle: 'Dodge; kein DPS' } },
  rageOfTheFarseer: { name: 'Rage of the Farseer', tree: 'enhancement', maxRank: 1, requiresTreePoints: 31, meta: { status: 'forever-quelle' } },
  elementalDevastation: { name: 'Elemental Devastation', tree: 'elemental', maxRank: 3, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 3/3 = nach Zauber-Crit +9 % Nahkampf-Crit für 10 s' } },
  convection: { name: 'Convection', tree: 'elemental', maxRank: 5, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 5/5 = Shocks, LB, CL 10 % billiger' } },
  reverberation: { name: 'Reverberation', tree: 'elemental', maxRank: 5, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 2/5 = Shock-CD -0,4 s (Tooltip 5,6 s)' } },
  elementalFocus: { name: 'Elemental Focus', tree: 'elemental', maxRank: 1, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 10 % Clearcasting nach Schadenszauber, nächster Schadenszauber kostenlos' } },
  concussion: { name: 'Concussion', tree: 'elemental', maxRank: 5, meta: { status: 'forever-quelle', quelle: 'Spieldaten 16035: +1 % je Punkt auf Lightning Bolt, Chain Lightning und Earth Shock (in Forever NICHT Flame Shock)' } },
  callOfFlame: { name: 'Call of Flame', tree: 'elemental', maxRank: 3, meta: { status: 'forever-quelle', quelle: 'Spieldaten 16038: je Punkt +5 % Flame Shock (Treffer und DoT), +3 s Flame-Shock-Dauer, +5 % Searing-Totem- und Fire-Nova-Treffer' } },
  elementalAlacrity: { name: 'Elemental Alacrity', tree: 'elemental', maxRank: 3, meta: { status: 'forever-quelle', quelle: 'Spieldaten 16578: Zauberzeit LB/CL -0,17/-0,33/-0,5 s' } },
  elementalWarding: { name: 'Elemental Warding', tree: 'elemental', maxRank: 3, meta: { status: 'forever-quelle', quelle: 'Schadensminderung, kein DPS' } },
  trialByFire: { name: 'Trial by Fire', tree: 'elemental', maxRank: 2, meta: { status: 'forever-quelle', quelle: 'Spieldaten 16086: Fire Nova +10/20 % Schaden und -2/-4 s CD, Magma Totem +10/20 s' } },
  eyeOfTheStorm: { name: 'Eye of the Storm', tree: 'elemental', maxRank: 3, meta: { status: 'forever-quelle', quelle: 'Schutz vor Zauberverzögerung, kein DPS gegen Bosse' } },
  earthbound: { name: 'Earthbound', tree: 'elemental', maxRank: 1, meta: { status: 'forever-quelle', quelle: 'Earthbind wurzelt, kein DPS' } },
  elementalReach: { name: 'Elemental Reach', tree: 'elemental', maxRank: 2, meta: { status: 'forever-quelle', quelle: 'Reichweite, kein DPS' } },
  callOfThunder: { name: 'Call of Thunder', tree: 'elemental', maxRank: 1, meta: { status: 'forever-quelle', quelle: 'Spieldaten 16120: +5 % Krit für LB/CL; Hotfix 2026-12-05: LB/CL kosten 50 % weniger Mana (schon in den Spieldaten)' } },
  lightningOverload: { name: 'Lightning Overload', tree: 'elemental', maxRank: 3, meta: { status: 'bestätigt', quelle: 'Spieldaten 408438: 10/20/30 % je gelandetem LB, CL je Ziel ein Drittel davon; Kampflogs wowsims/forever EV-0137 (30,5 % bei 3/3). Überladung = halber Schaden, halber Koeffizient, kostet nichts' } },
  elementalFury: { name: 'Elemental Fury', tree: 'elemental', maxRank: 5, meta: { status: 'forever-quelle', quelle: 'Spieldaten 16089: Krit-Bonus von Zaubern und Feuertotems +20 % je Punkt (5/5: Krit x2,0 statt x1,5)' } },
  lightningMastery: { name: 'Lightning Mastery', tree: 'elemental', maxRank: 1, requiresTreePoints: 31, meta: { status: 'forever-quelle', quelle: 'Spieldaten 16166 (siehe SPELLS.lightningMastery)' } },
  tidalFocus: { name: 'Tidal Focus', tree: 'restoration', maxRank: 5, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 5/5 = +5 % Trefferchance (Zauber und Angriffe)' } },
  mindfulness: { name: 'Mindfulness', tree: 'restoration', maxRank: 3, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 3/3 = 50 % Mana-Regeneration beim Zaubern' } },
};

export const TALENT_EFFECTS = {
  ancestralKnowledgeIntPct: 0.02,
  mentalDexterityPerRank: 1 / 3,
  mentalQuicknessPerRank: 0.15,
  improvedLightningShieldPerRank: 0.05,
  elementalWeaponsRockbiter: [0, 0.07, 0.14, 0.20],
  elementalWeaponsWindfury: [0, 0.13, 0.27, 0.40],
  elementalWeaponsFlametongue: [0, 0.05, 0.10, 0.15],
  shamanisticFocusManaReduction: 0.45,
  convectionPerRank: 0.02,
  reverberationPerRank: 0.2,
  elementalFocusChance: 0.10,
  flurryPerRank: 0.06,
  flurryCharges: 3,
  elementalDevastationPerRank: 3,
  elementalDevastationDuration: 10,
  concussionPerRank: 0.01,
  callOfFlamePerRank: 0.05,
  /** Call of Flame: +3 s Flame-Shock-Dauer je Punkt (Spieldaten 16038, Effekt 3) */
  callOfFlameFsDurationPerRank: 3,
  /** Elemental Alacrity: Zauberzeit LB/CL in s (Spieldaten 16578) */
  elementalAlacrity: [0, 0.17, 0.33, 0.5],
  trialByFirePerRank: 0.10,
  trialByFireCdPerRank: 2,
  callOfThunderCrit: 5,
  callOfThunderCostReduction: 0.5,
  lightningOverloadPerRank: 0.10,
  /** Elemental Fury: Krit-Bonus +20 % je Punkt (Bonus 50 % -> bis 100 %) */
  elementalFuryPerRank: 0.20,
  tidalFocusHitPerRank: 1,
  mindfulnessPerRank: 0.5 / 3,
  improvedStormstrikeRegen: 0.5,
  /**
   * Maelstrom Weapon: Export 1/5 mit 3,2er Waffe = 32 % → 6 Procs/min auf Rang 1.
   * wowsims/forever EV-0009: 5/5 trifft ~0,59 je Schlag bei 3,4-3,5 s → ~10 Procs/min.
   * Dazwischen linear (+1 je Rang) angenommen.
   */
  maelstromPpmRank1: 6,
  maelstromPpmPerExtraRank: 1,
  /** Flurry: höchstens eine Ladung pro 0,5 s (Spieldaten 16257, wowsims/forever EV-0010) */
  flurryChargeIcd: 0.5,
  maelstromMaxStacks: 5,
  maelstromDuration: 30,
  maelstromReductionPerStack: 0.20,
  /** Hotfix 2026-12-05 (angekündigt): Maelstrom Weapon gibt +1/3/5/7/9 % Zauber-Hit je Rang */
  maelstromSpellHit: [0, 1, 3, 5, 7, 9],
  /** Hotfix 2026-12-05 (angekündigt): +3/6/9/12/15 % Lightning-Bolt-Schaden pro Maelstrom-Stapel je Rang */
  maelstromBoltDmgPerStack: [0, 0.03, 0.06, 0.09, 0.12, 0.15],
  improvedStormstrikeDuration: 15,
};

// ---------------------------------------------------------------- Rassen-Fähigkeiten

export const RACIALS = {
  bloodFury: { meta: { status: 'classic', quelle: 'Classic: +25 % Grund-AP für 15 s, 2 min CD' } as Meta, cooldown: 120, duration: 15, baseApPct: 0.25 },
  berserking: { meta: { status: 'bestätigt', quelle: 'Tooltip-Export: +10 % Angriffs- und Zaubertempo für 15 s, 3 min CD' } as Meta, cooldown: 180, duration: 15, haste: 0.10 },
};
