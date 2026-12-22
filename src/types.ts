/** Herkunft eines Datenwerts. Jede Zahl in src/data soll eine davon tragen. */
export type DataStatus =
  | 'bestätigt' // im Forever-Spiel geprüft (Tooltip, Log)
  | 'forever-quelle' // von Blizzard/Guides für Forever genannt, aber nicht im Spiel geprüft
  | 'classic' // Classic-1.12-Wert, für Forever unbestätigt
  | 'geschätzt'; // Annahme, bitte prüfen

export interface Meta {
  status: DataStatus;
  quelle?: string;
}

export type Race = 'orc' | 'tauren' | 'troll' | 'dwarf' | 'skyborne';

/** Primär- und Sekundärwerte. Prozentwerte in Prozentpunkten (1 = 1 %). */
export interface Stats {
  str: number;
  agi: number;
  sta: number;
  int: number;
  spi: number;
  ap: number;
  crit: number; // Nahkampf-Crit %
  hit: number; // Nahkampf-Hit %
  spellPower: number;
  /** Nur Naturzauber (Earth Shock, Lightning Bolt, Lightning Shield) */
  natureSpellPower: number;
  /** Nur Feuerzauber (Flame Shock, Searing Totem, Fire Nova, Flametongue) */
  fireSpellPower: number;
  spellCrit: number; // %
  spellHit: number; // %
  mp5: number;
  expertise: number;
  /** Nahkampftempo in % (z. B. Benutzen-Effekte, gemittelt) */
  haste: number;
  /** Zauberdurchschlag („Your spells pierce N Magical Resistance“) */
  spellPen: number;
  /** Rüstung von Items (Grundrüstung und Bonusrüstung), nur für die Überlebenswerte */
  armor: number;
}

export const EMPTY_STATS: Stats = {
  str: 0, agi: 0, sta: 0, int: 0, spi: 0, ap: 0, crit: 0, hit: 0,
  spellPower: 0, natureSpellPower: 0, fireSpellPower: 0, spellCrit: 0, spellHit: 0, mp5: 0, expertise: 0, haste: 0, spellPen: 0, armor: 0,
};

export type WeaponType = 'axe' | 'mace' | 'dagger' | 'fist' | 'staff';

/** „Chance on hit“-Effekt einer Waffe */
export interface WeaponProc {
  /** Originaltext aus dem Tooltip */
  text: string;
  kind: 'direct' | 'dot';
  school: 'physical' | 'nature' | 'fire' | 'frost' | 'shadow' | 'arcane' | 'holy';
  /** Direktschaden: min/max; DoT: Gesamtschaden in min=max */
  min: number;
  max: number;
  /** DoT: Dauer und Tick-Abstand in s */
  duration?: number;
  interval?: number;
  /** Eigene Rate (Procs/min): Benutzen-Schaden alle N s oder bekannte Item-Rate; sonst die eingestellte Waffen-Proc-Rate */
  ppm?: number;
  /** Feste Chance pro Treffer (0..1), falls das Item so auslöst */
  chance?: number;
  /** Benutzen-Effekt (kein Treffer-Proc) */
  use?: boolean;
  /** Herkunft der Rate */
  rateSource?: string;
  /** Auslöser; leer = jeder Nahkampftreffer */
  on?: ProcTrigger[];
  /** Interne Abklingzeit in s */
  icd?: number;
  /** Zusätzlicher DoT nach dem Direktschaden (Gesamtschaden, Dauer und Tick-Abstand in s) */
  extraDot?: { total: number; duration: number; interval: number };
}

/**
 * Wodurch ein Proc ausgelöst wird: weißer Schlag, Fähigkeit (Stormstrike), Windfury-Weapon-Treffer,
 * Windfury-Totem-Treffer, Zauber mit Manakosten (cast), jeder Schadenszauber auch ohne Manakosten (spell)
 * oder getroffen werden. Ohne Angabe: jeder Nahkampftreffer.
 */
export type ProcTrigger = 'white' | 'ability' | 'wfWeapon' | 'wfTotem' | 'cast' | 'spell' | 'struck';

/** „Chance on hit“-Buff (Tempo/AP/Werte auf Zeit), wird im Kampf gewürfelt */
export interface ProcBuff {
  text: string;
  stats: Partial<Stats>;
  duration: number;
  ppm?: number;
  chance?: number;
  use?: boolean;
  rateSource?: string;
  /** Auslöser; leer = jeder Nahkampftreffer */
  on?: ProcTrigger[];
  /** Nur diese Zauber lösen aus (bei on: cast) */
  castSpells?: ('lightningBolt' | 'shock')[];
  /** Interne Abklingzeit in s */
  icd?: number;
  /** Sofort-Mana statt Werte-Buff */
  mana?: number;
}

/** Modifikatoren aus Set-Boni und Items, die keine Werte sind */
export interface SetMods {
  /** Stormstrike-Abklingzeit in s (negativ = kürzer) */
  stormstrikeCd?: number;
  /** Lightning-Mastery-Abklingzeit in s (negativ = kürzer), nur Elementar */
  lightningMasteryCd?: number;
  /** Zaubertempo in %, soweit es nicht schon über Tempo (gilt für Nahkampf und Zauber) kommt */
  spellHaste?: number;
  /** Mehr Schaden der Schocks bzw. von Stormstrike in % */
  shockDamage?: number;
  stormstrikeDamage?: number;
  /** Zusätzliche Krit-Chance in % je Zauber */
  spellCritBonus?: Partial<Record<'lightningBolt' | 'chainLightning' | 'earthShock' | 'flameShock', number>>;
  /** Schaden gegen Gegnertyp in % */
  damageVs?: Partial<Record<CreatureType, number>>;
  /** Anteil der Mana-Regeneration, der beim Zaubern weiterläuft, in % */
  castRegen?: number;
}

export interface Weapon {
  min: number;
  max: number;
  speed: number; // Sekunden
  twoHand: boolean;
  type: WeaponType;
  procs?: WeaponProc[];
}

export type KnownRankKey =
  | 'earthShock' | 'flameShock' | 'lightningBolt' | 'chainLightning' | 'lightningShield' | 'searingTotem' | 'fireNova'
  | 'rockbiter' | 'windfuryWeapon' | 'windfuryTotem' | 'flametongue'
  | 'strengthOfEarth' | 'graceOfAir' | 'manaSpring';

export type Imbue = 'none' | 'rockbiter' | 'flametongue' | 'windfury';

export type Spec = 'enhancement' | 'elemental';

/** Einstellungen der Elementar-Rotation */
export interface EleOptions {
  /** Chain Lightning außerhalb von Lightning Mastery nutzen, solange Mana über diesem Anteil (0..1); 0 = immer, 1 = nie */
  clMinMana?: number;
  /** In Lightning Mastery: 'chainLightning' spammen (keine Abklingzeit) oder 'lightningBolt' */
  lmSpell?: 'chainLightning' | 'lightningBolt';
  /** Flame Shock aufrechterhalten */
  flameShock?: boolean;
  /** Searing Totem stellen */
  searingTotem?: boolean;
  /** Unter diesem Mana-Anteil (0..1) Lightning Bolt zwei Ränge tiefer zaubern; 0 = aus */
  downrankBelow?: number;
}

export interface Profile {
  name?: string;
  /** Spezialisierung: Verstärkung (Nahkampf, Standard) oder Elementar (Zauber aus der Distanz) */
  spec?: Spec;
  /** Nur Elementar: Rotationseinstellungen */
  ele?: EleOptions;
  /** Flacher Bonusschaden auf Lightning Bolt und Chain Lightning (Totem of the Storm: 33) */
  lightningBonus?: number;
  level: number;
  race: Race;
  /** Optional: nackte Grundwerte aus dem Spiel (Addon-Export). Überschreibt die geschätzte Tabelle. */
  baseStats?: Partial<Stats>;
  weapon: Weapon;
  /** Summe aller Werte von angelegten Items (ohne Waffenschaden). */
  gear: Partial<Stats>;
  talents: Record<string, number>;
  /**
   * Höchster gelernter Rang je Spell (aus dem Export). In Forever gibt es höhere Ränge teils nur
   * über Tafeln, daher reicht das Level allein nicht. Leer = alle Ränge bis zum Level.
   */
  knownRanks?: Partial<Record<KnownRankKey, number>>;
  /** Zusätzliche Talentpunkte (Forever-Legacy-System) */
  bonusTalentPoints?: number;
  imbue: Imbue;
  buffs: string[];
  consumables: string[];
  /** Prioritätsliste der Fähigkeiten. Leer = Standardrotation. */
  rotation?: string[];
  /** Procs pro Minute für „Chance on hit“-Effekte der Waffe (Classic-Annahme 1,0) */
  weaponProcPpm?: number;
  /** Bedingte Werte aus Items (nur gegen bestimmte Gegnertypen oder in Wald/Grasland) */
  conditional?: ConditionalStats[];
  /** Flache Mana-Ersparnis je Zauber (z. B. Totem-Relikte) */
  costReduction?: Partial<Record<CostKey, number>>;
  /** Kampf mit Lightning Bolt aus der Distanz eröffnen (Leveln). */
  pullWithLightningBolt?: boolean;
  /** Proc-Buffs von Waffe, Schmuck und Rüstung (Tempo/AP/Werte auf Zeit), werden im Kampf gewürfelt */
  procBuffs?: ProcBuff[];
  /** Angelegte Teile je Item-Set (Set-ID -> Anzahl); die Boni rechnet src/sets.ts ein */
  itemSets?: Record<string, number>;
  /** Modifikatoren aus Items (applyGear) und Set-Boni (withSetBonuses) */
  setMods?: SetMods;
  /** Ausweichen/Parieren in % laut Charakterbogen (Export). Wichtig für Improved Stormstrike (Reset bei Ausweichen/Parieren). */
  avoidance?: { dodge: number; parry: number };
  /**
   * Für Ausdauer-/Rüstungs-Gewichte (aus dem Export): Lebenspunkte ohne Ausdauer
   * (HP − 10 · Ausdauer, ohne HP-Buffs) und Rüstung, die nicht von Items oder Beweglichkeit kommt.
   */
  survival?: { baseHealth: number; extraArmor: number };
}

export type EncounterKind = 'mob' | 'elite' | 'boss';

export type CostKey = 'stormstrike' | 'earthShock' | 'flameShock' | 'lightningShield' | 'searingTotem' | 'lightningBolt' | 'fireNova';

export type CreatureType = 'humanoid' | 'beast' | 'undead' | 'demon' | 'elemental' | 'dragonkin' | 'giant' | 'mechanical';

export interface ConditionalStats {
  text: string;
  stats: Partial<Stats>;
  creature?: CreatureType;
  /** Gilt nur in Wald- und Graslandgebieten */
  forest?: boolean;
}

export interface Encounter {
  kind: EncounterKind;
  targetLevel: number;
  /** Rüstung; leer = Schätzung nach Level und Typ */
  targetArmor?: number;
  /** Lebenspunkte; Kampf endet beim Tod. Leer bei Boss = feste Dauer. */
  targetHealth?: number;
  /** Feste Kampfdauer in s (Boss) bzw. Obergrenze */
  duration: number;
  /** Stehst du hinter dem Gegner? (kein Parry/Block) */
  behind: boolean;
  /** Greift der Gegner dich an? (Lightning Shield, du tankst beim Leveln) */
  targetAttacksYou: boolean;
  targetSwingSpeed: number;
  /** Anteil der Gegner-Angriffe, die dich treffen (nicht ausgewichen/geblockt) */
  targetHitChance: number;
  /** Questen: so viele Mobs nacheinander, Mana wird mitgenommen */
  chainCount?: number;
  /** Sekunden Laufweg zwischen zwei Mobs */
  chainGap?: number;
  /** Mana pro Sekunde beim Trinken; fehlendes Mana am Ende kostet Trinkzeit */
  drinkManaPerSec?: number;
  /** Raid-Instanz: Weltbuffs wirken nicht */
  raid?: boolean;
  /** Curse of the Elements auf dem Ziel (Forever, Spieldaten 1311680): alle Magieschulen +10 % Schaden, Resistenzen -75 */
  curseOfElements?: boolean;
  /** Gegnertyp (für Items wie „+X gegen Untote“) */
  creatureType?: CreatureType;
  /** Kampf in Wald-/Graslandgebiet (Forever-Items mit verdreifachtem Effekt) */
  forest?: boolean;
}
