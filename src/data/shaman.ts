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
  /**
   * Mana-Regeneration pro Sekunde außerhalb der 5-Sekunden-Regel.
   * Export Level 52 (Spi 143, Int 167): GetManaRegen = 24,126/s, beim Zaubern 12,06 (Mindfulness 50 %).
   * Zwei Modelle passen auf diesen einen Punkt; ein zweiter Export mit anderem Spi/Int entscheidet:
   *  - 'classic': (Spi/5 + 17)/2 × classicScale  (Classic-Form, um 5,8 % angepasst)
   *  - 'sqrtInt':  sqrt(Int) × Spi × sqrtIntK     (TBC-Form, Int zählt mit)
   */
  regenModel: 'classic' as 'classic' | 'sqrtInt',
  classicScale: 24.126 / ((143 / 5 + 17) / 2),
  sqrtIntK: 24.126 / (Math.sqrt(167) * 143),
  shockCooldown: 6,
  gcd: 1.5,
  totemGcd: 1.0, // Forever: 1,0 s (Blizzard Class Deep Dive)
};

// ---------------------------------------------------------------- Spells

export interface DamageRank { level: number; min: number; max: number; mana: number }

/**
 * Quelle „Export Level 52“: Tooltips aus Mikes Addon-Export (Client 1.60.1, 2026-12-04).
 * Manakosten im Tooltip sind schon um Talente reduziert; hier stehen die zurückgerechneten
 * Grundkosten (Shamanistic Focus 45 %, Convection 10 %, Totem-Relikt -5 geprüft).
 * Zauberzeiten im Export waren um 15 % Tempo verkürzt (unbekannter Buff), hier ohne Tempo.
 * Lernlevel der Ränge sind Classic-Werte; höhere Ränge kommen in Forever teils von Tafeln (Tablets).
 */

export const SPELLS = {
  earthShock: {
    meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52 (R1-R6); R7 Classic' } as Meta,
    coeff: 0.386,
    ranks: [
      { level: 4, min: 50, max: 53, mana: 30 },
      { level: 8, min: 67, max: 70, mana: 50 },
      { level: 14, min: 98, max: 103, mana: 85 },
      { level: 24, min: 160, max: 169, mana: 145 },
      { level: 36, min: 270, max: 285, mana: 240 },
      { level: 48, min: 407, max: 430, mana: 345 },
      { level: 60, min: 517, max: 545, mana: 450 },
    ] as DamageRank[],
  },
  flameShock: {
    meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52 (R1-R4); R5 Classic, evtl. nur per Tafel' } as Meta,
    coeff: 0.214,
    dotCoeff: 0.1,
    dotDuration: 12,
    dotTicks: 4,
    ranks: [
      { level: 10, min: 45, max: 45, dot: 58, mana: 55 },
      { level: 18, min: 72, max: 72, dot: 78, mana: 95 },
      { level: 28, min: 117, max: 117, dot: 126, mana: 160 },
      { level: 40, min: 187, max: 187, dot: 198, mana: 250 },
      { level: 54, min: 292, max: 292, dot: 320, mana: 385 },
    ],
  },
  lightningBolt: {
    meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52 (R1-R9); R10 Classic' } as Meta,
    ranks: [
      { level: 1, min: 48, max: 51, mana: 15, cast: 1.5 },
      { level: 8, min: 71, max: 76, mana: 30, cast: 2.0 },
      { level: 14, min: 103, max: 112, mana: 45, cast: 2.5 },
      { level: 20, min: 124, max: 135, mana: 60, cast: 2.5 },
      { level: 26, min: 159, max: 174, mana: 85, cast: 2.5 },
      { level: 32, min: 198, max: 217, mana: 110, cast: 2.5 },
      { level: 38, min: 242, max: 265, mana: 135, cast: 2.5 },
      { level: 44, min: 287, max: 316, mana: 160, cast: 2.5 },
      { level: 50, min: 335, max: 370, mana: 190, cast: 2.5 },
      { level: 56, min: 428, max: 477, mana: 265, cast: 2.5 },
    ],
  },
  lightningShield: {
    meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52 (R1-R6); „nur eine Kugel alle paar Sekunden“ = 3 s angenommen' } as Meta,
    coeff: 0.267,
    charges: 3,
    duration: 600,
    internalCooldown: 3,
    ranks: [
      { level: 8, dmg: 33, mana: 45 },
      { level: 16, dmg: 44, mana: 80 },
      { level: 24, dmg: 60, mana: 125 },
      { level: 32, dmg: 84, mana: 180 },
      { level: 40, dmg: 116, mana: 240 },
      { level: 48, dmg: 154, mana: 305 },
      { level: 56, dmg: 198, mana: 370 },
    ],
  },
  stormstrike: {
    meta: { status: 'bestätigt', quelle: 'Tooltip: 106 Mana (= 8 % Grund-Mana auf 52), 8 s CD, 100 % Waffenschaden, +20 % auf nächsten LB/CL/ES für 12 s' } as Meta,
    cooldown: 8,
    buffDuration: 12,
    buffBonus: 0.20,
    manaPctOfBase: 0.08,
  },
  searingTotem: {
    meta: { status: 'bestätigt', quelle: 'Tooltip-Export (R1-R5); Intervall 2,5 s Classic' } as Meta,
    interval: 2.5,
    coeff: 0.08,
    ranks: [
      { level: 10, min: 10, max: 13, mana: 25, duration: 30 },
      { level: 20, min: 14, max: 19, mana: 45, duration: 35 },
      { level: 30, min: 20, max: 27, mana: 75, duration: 40 },
      { level: 40, min: 27, max: 36, mana: 110, duration: 45 },
      { level: 50, min: 34, max: 47, mana: 145, duration: 50 },
      { level: 60, min: 40, max: 54, mana: 170, duration: 55 },
    ],
  },
  fireNova: {
    meta: { status: 'bestätigt', quelle: 'Tooltip-Export (R1-R4, 10 s CD); Lernlevel geschätzt' } as Meta,
    cooldown: 10,
    coeff: 0.214,
    ranks: [
      { level: 12, min: 42, max: 49, mana: 65 },
      { level: 22, min: 64, max: 73, mana: 120 },
      { level: 32, min: 137, max: 154, mana: 210 },
      { level: 42, min: 184, max: 207, mana: 290 },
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
  internalCooldown: 0,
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
  shamanisticFocus: { name: 'Shamanistic Focus', tree: 'enhancement', maxRank: 1, requiresTreePoints: 11, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: Shocks und Lightning Shield 45 % billiger' } },
  flurry: { name: 'Flurry', tree: 'enhancement', maxRank: 5, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 5/5 = +30 % Tempo für 3 Schläge' } },
  stormstrike: { name: 'Stormstrike', tree: 'enhancement', maxRank: 1, requiresTreePoints: 16, meta: { status: 'bestätigt' } },
  improvedStormstrike: { name: 'Improved Stormstrike', tree: 'enhancement', maxRank: 2, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 2/2 = nach SS 15 s lang 50 % Regeneration beim Zaubern; CD-Reset bei eigenem Dodge/Parry (nicht simuliert)' } },
  maelstromWeapon: { name: 'Maelstrom Weapon', tree: 'enhancement', maxRank: 5, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 1/5 = 32 % (tempoabhängig) pro Treffer, -20 % Zauberzeit/Mana für LB je Stapel; noch nicht simuliert' } },
  spiritWeapons: { name: 'Spirit Weapons', tree: 'enhancement', maxRank: 1, requiresTreePoints: 21, meta: { status: 'bestätigt', quelle: 'Parry und Bedrohung, kein DPS' } },
  improvedGhostWolf: { name: 'Improved Ghost Wolf', tree: 'enhancement', maxRank: 2, meta: { status: 'bestätigt', quelle: 'kein DPS' } },
  toughness: { name: 'Toughness', tree: 'enhancement', maxRank: 5, meta: { status: 'forever-quelle', quelle: 'Ausdauer statt Rüstung; kein DPS' } },
  anticipation: { name: 'Anticipation', tree: 'enhancement', maxRank: 3, meta: { status: 'bestätigt', quelle: 'Dodge; kein DPS' } },
  rageOfTheFarseer: { name: 'Rage of the Farseer', tree: 'enhancement', maxRank: 1, requiresTreePoints: 31, meta: { status: 'forever-quelle' } },
  elementalDevastation: { name: 'Elemental Devastation', tree: 'elemental', maxRank: 3, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 3/3 = nach Zauber-Crit +9 % Nahkampf-Crit für 10 s' } },
  convection: { name: 'Convection', tree: 'elemental', maxRank: 5, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 5/5 = Shocks, LB, CL 10 % billiger' } },
  reverberation: { name: 'Reverberation', tree: 'elemental', maxRank: 5, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 2/5 = Shock-CD -0,4 s (Tooltip 5,6 s)' } },
  elementalFocus: { name: 'Elemental Focus', tree: 'elemental', maxRank: 1, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: 10 % Clearcasting nach Schadenszauber, nächster Schadenszauber kostenlos' } },
  concussion: { name: 'Concussion', tree: 'elemental', maxRank: 5, meta: { status: 'classic', quelle: '+1 % Schaden von Shocks und LB pro Punkt' } },
  callOfFlame: { name: 'Call of Flame', tree: 'elemental', maxRank: 3, meta: { status: 'classic', quelle: '+5 % Feuertotem-Schaden pro Punkt' } },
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
  tidalFocusHitPerRank: 1,
  mindfulnessPerRank: 0.5 / 3,
  improvedStormstrikeRegen: 0.5,
  /** Maelstrom Weapon: Export 1/5 mit 3,2er Waffe = 32 % → 6 Procs pro Minute je Rang (Rang-Skalierung geschätzt) */
  maelstromPpmPerRank: 6,
  maelstromMaxStacks: 5,
  maelstromDuration: 30,
  maelstromReductionPerStack: 0.20,
  improvedStormstrikeDuration: 15,
};

// ---------------------------------------------------------------- Rassen-Fähigkeiten

export const RACIALS = {
  bloodFury: { meta: { status: 'classic', quelle: 'Classic: +25 % Grund-AP für 15 s, 2 min CD' } as Meta, cooldown: 120, duration: 15, baseApPct: 0.25 },
  berserking: { meta: { status: 'bestätigt', quelle: 'Tooltip-Export: +10 % Angriffs- und Zaubertempo für 15 s, 3 min CD' } as Meta, cooldown: 180, duration: 15, haste: 0.10 },
};
