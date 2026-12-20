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
  meta: { status: 'geschätzt', quelle: 'Level 52 = 1323 aus Export (3548 Mana bei 167 Int); Level 60 = 1520 laut wowsims/forever; übrige Punkte geschätzt' } as Meta,
  points: [[1, 55], [10, 230], [20, 470], [30, 740], [40, 1010], [52, 1323], [60, 1520]] as [number, number][],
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
    meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 60 (2026-12-20), zurückgerechnet: Grundwert = Tooltip / 1,05 (Concussion) − 0,386 · 120 Zauberschaden, Mana = Tooltip / 0,55 (Shamanistic Focus). R7 = Classic, passt zum Kampflog. Alte Tabelle R1-R6 enthielt den Zauberschaden von Level 52 schon' } as Meta,
    coeff: 0.386,
    ranks: [
      { level: 4, min: 21, max: 24, mana: 29 },
      { level: 8, min: 38, max: 41, mana: 51 },
      { level: 14, min: 69, max: 74, mana: 85 },
      { level: 24, min: 131, max: 140, mana: 145 },
      { level: 36, min: 241, max: 256, mana: 240 },
      { level: 48, min: 379, max: 402, mana: 345 },
      { level: 60, min: 517, max: 545, mana: 450 },
    ] as DamageRank[],
  },
  flameShock: {
    meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 60 (2026-12-20), zurückgerechnet: Sofortschaden = Tooltip / 1,15 (Call of Flame 3/3) − 0,214 · 120 Zauberschaden; DoT = Tooltip / 1,15 / (21/12) − 0,1 · 120 (Grundwert für 12 s, Call of Flame verlängert um 3 s je Punkt); Mana = Tooltip / 0,55 (Shamanistic Focus)' } as Meta,
    coeff: 0.214,
    dotCoeff: 0.1,
    dotDuration: 12,
    dotTicks: 4,
    ranks: [
      { level: 10, min: 28, max: 28, dot: 64, mana: 51 },
      { level: 18, min: 55, max: 55, dot: 84, mana: 91 },
      { level: 28, min: 100, max: 100, dot: 132, mana: 155 },
      { level: 40, min: 171, max: 171, dot: 204, mana: 245 },
      { level: 52, min: 253, max: 253, dot: 292, mana: 340 },
    ],
  },
  lightningBolt: {
    meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 60 ohne Maelstrom-Stapel (2026-12-20), zurückgerechnet: Grundwert = Tooltip / 1,05 (Concussion 5/5) − Zauberzeit/3,5 · 120 Zauberschaden. R1-R3 = Classic. Die alte Tabelle (Tooltip Level 52) enthielt den damaligen Zauberschaden schon und zählte ihn doppelt' } as Meta,
    ranks: [
      { level: 1, min: 15, max: 18, mana: 10, cast: 1.5 },
      { level: 8, min: 28, max: 33, mana: 25, cast: 2.0 },
      { level: 14, min: 49, max: 58, mana: 40, cast: 2.5 },
      { level: 20, min: 70, max: 81, mana: 55, cast: 2.5 },
      { level: 26, min: 105, max: 120, mana: 80, cast: 2.5 },
      { level: 32, min: 144, max: 163, mana: 105, cast: 2.5 },
      { level: 38, min: 188, max: 210, mana: 130, cast: 2.5 },
      { level: 44, min: 233, max: 262, mana: 155, cast: 2.5 },
      { level: 50, min: 286, max: 320, mana: 185, cast: 2.5 },
      { level: 56, min: 342, max: 381, mana: 215, cast: 2.5 },
    ],
  },
  lightningShield: {
    meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52 (R1-R6); interne Abklingzeit aus Kampflog 2026-12-20: Treffer nach 3,16 s löste nicht aus, nach 3,47 s schon → 3,3 s; Koeffizient 0,1 aus Tooltip Level 60 (R7 210 bei 120 Zauberschaden, Grundwert 198), Kampflog 212-221' } as Meta,
    coeff: 0.1,
    charges: 3,
    duration: 600,
    internalCooldown: 3.3,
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
    meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 60 (2026-12-20), zurückgerechnet: Grundwert = Tooltip / (1,15 Call of Flame · 1,2 Trial by Fire) − 0,214 · 120 Zauberschaden; 10 s CD (Trial by Fire −2 s je Punkt); Lernlevel R5 geschätzt' } as Meta,
    cooldown: 10,
    coeff: 0.214,
    ranks: [
      { level: 12, min: 23, max: 30, mana: 65 },
      { level: 22, min: 45, max: 54, mana: 120 },
      { level: 32, min: 118, max: 134, mana: 210 },
      { level: 42, min: 165, max: 187, mana: 290 },
      { level: 52, min: 224, max: 250, mana: 375 },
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
  shamanisticFocus: { name: 'Shamanistic Focus', tree: 'enhancement', maxRank: 1, requiresTreePoints: 11, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 52: Shocks und Lightning Shield 45 % billiger' } },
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
  concussion: { name: 'Concussion', tree: 'elemental', maxRank: 5, meta: { status: 'classic', quelle: '+1 % Schaden von Shocks und LB pro Punkt' } },
  callOfFlame: { name: 'Call of Flame', tree: 'elemental', maxRank: 3, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 60: 3/3 = +15 % Feuertotems, Flame Shock und Fire Nova, Flame Shock +9 s. Searing-Tooltips zeigen allerdings genau ×1,2 gegenüber den Grundwerten (offen)' } },
  trialByFire: { name: 'Trial by Fire', tree: 'elemental', maxRank: 2, meta: { status: 'bestätigt', quelle: 'Tooltip-Export Level 60: 2/2 = Fire Nova +20 % Schaden und −4 s Abklingzeit, Magma Totem +20 s' } },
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
  /** Call of Flame verlängert Flame Shock um 3 s je Punkt (Tooltip 3/3: 21 s) */
  callOfFlameFlameShockSec: 3,
  trialByFireNovaPerRank: 0.1,
  trialByFireNovaCdPerRank: 2,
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
