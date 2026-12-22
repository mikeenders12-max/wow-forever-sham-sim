/** Typen der Dungeon-/Raid-Lootdatenbank (src/data/loot.json, erzeugt von tools/build-loot.ts). */
import type { Stats } from '../types.ts';

/**
 * Herkunft der Itemdaten:
 * - forever: in Forevers Spieldaten (Wowhead-Forever-Datenbank), aus Classic übernommen oder verändert
 * - forever-neu: von Forever neu hinzugefügt (meist IDs über 200000)
 * - classic: nur Classic-Daten bekannt, Forever hat das Item evtl. ersetzt
 * - forever-unbestätigt: datamined, noch keinem Boss zugeordnet
 */
export type LootItemSource = 'forever' | 'forever-neu' | 'classic' | 'forever-unbestätigt';

/** Slot-Schlüssel wie im Addon-Export (GetInventorySlotInfo-Namen, klein). */
export type LootSlot =
  | 'head' | 'neck' | 'shoulder' | 'back' | 'chest' | 'wrist' | 'hands' | 'waist' | 'legs' | 'feet'
  | 'finger' | 'trinket' | 'twoHand' | 'mainHand' | 'oneHand' | 'offHand' | 'shield' | 'heldInOffHand'
  | 'relic' | 'ranged';

export interface LootItem {
  name: string;
  quality: number;
  slot: LootSlot;
  /** Rüstungs-/Waffentyp: cloth, leather, mail, plate, axe, mace, … */
  sub?: string;
  reqLevel?: number;
  source: LootItemSource;
  /** Woher die Itemdaten stammen (Wowhead, wowtbc.gg, …) */
  sites: string;
  stats: Partial<Stats>;
  weapon?: { min: number; max: number; speed: number };
  /** Effekte, die nicht in die Bewertung eingehen (Procs, Use, Resistenzen, Defense …) */
  extra?: string[];
  /** Nur für diese Klassen (Wowhead-Klassen-IDs, 7 = Schamane) */
  classes?: number[];
  unique?: boolean;
  /** „of the Bear“ usw.: Werte werden erst beim Drop ausgewürfelt und fehlen hier */
  randomSuffix?: boolean;
}

export interface LootBoss {
  name: string;
  wing?: string;
  /** „Rare spawn“, „Event boss“, „Summoned“, … */
  tag?: string;
  trash?: boolean;
  /** Datamined, noch keinem Boss zugeordnet */
  unconfirmed?: boolean;
  loot: number[];
  /** Classic-Dropchance in % (nur wo bekannt) */
  pct?: Record<string, number>;
}

export interface LootQuest {
  id: number;
  name: string;
  level?: number;
  /** Mindestlevel zum Annehmen */
  req?: number;
  /** 1 Allianz, 2 Horde, 3 beide */
  side?: number;
  /** Nur für diese Klassen (Bitmaske, 64 = Schamane) */
  classMask?: number;
  items: number[];
}

export interface LootInstance {
  key: string;
  name: string;
  kind: 'dungeon' | 'raid';
  minLevel: number;
  maxLevel: number;
  isNew?: boolean;
  wings?: Record<string, [number, number]>;
  bosses: LootBoss[];
  quests: LootQuest[];
}
