/**
 * Buffs, Totems und Verbrauchsgüter. `minLevel` = ab wann man ihn bekommen/nutzen kann.
 * `stats` wird auf die Charakterwerte addiert. Sondereffekte stehen in `special`.
 */
import type { Meta, Stats } from '../types.ts';

export interface BuffDef {
  name: string;
  minLevel: number;
  stats?: Partial<Stats>;
  /** Multiplikator auf Str/Agi/Sta/Int/Spi (z. B. Blessing of Kings) */
  statMultiplier?: number;
  /** Bonus-Schaden pro Waffentreffer (Wetzsteine/Gewichtssteine) */
  weaponDamage?: number;
  special?: 'windfuryTotem';
  /** Manatrank: stellt min-max Mana wieder her, 2 min Cooldown */
  manaPotion?: { min: number; max: number };
  meta: Meta;
}

export const BUFFS: Record<string, BuffDef> = {
  // Eigene Totems (Schamane in der Gruppe oder man selbst)
  strengthOfEarth1: { name: 'Strength of Earth Totem R1', minLevel: 10, stats: { str: 7 }, meta: { status: 'bestätigt', quelle: 'Tooltip-Export' } },
  strengthOfEarth2: { name: 'Strength of Earth Totem R2', minLevel: 24, stats: { str: 14 }, meta: { status: 'bestätigt', quelle: 'Tooltip-Export' } },
  strengthOfEarth3: { name: 'Strength of Earth Totem R3', minLevel: 38, stats: { str: 25 }, meta: { status: 'bestätigt', quelle: 'Tooltip-Export' } },
  strengthOfEarth4: { name: 'Strength of Earth Totem R4', minLevel: 52, stats: { str: 61 }, meta: { status: 'classic' } },
  strengthOfEarth5: { name: 'Strength of Earth Totem R5', minLevel: 60, stats: { str: 77 }, meta: { status: 'classic' } },
  graceOfAir1: { name: 'Grace of Air Totem R1', minLevel: 42, stats: { agi: 49 }, meta: { status: 'bestätigt', quelle: 'Tooltip-Export' } },
  graceOfAir3: { name: 'Grace of Air Totem R3', minLevel: 60, stats: { agi: 77 }, meta: { status: 'classic' } },
  manaSpring1: { name: 'Mana Spring Totem R1', minLevel: 26, stats: { mp5: 10 }, meta: { status: 'classic' } },
  manaSpring2: { name: 'Mana Spring Totem R2', minLevel: 36, stats: { mp5: 15 }, meta: { status: 'classic' } },
  manaSpring3: { name: 'Mana Spring Totem R3', minLevel: 46, stats: { mp5: 20 }, meta: { status: 'classic' } },
  manaSpring4: { name: 'Mana Spring Totem R4', minLevel: 56, stats: { mp5: 25 }, meta: { status: 'classic' } },
  blessingOfWisdom: { name: 'Blessing of Wisdom R6', minLevel: 60, stats: { mp5: 33 }, meta: { status: 'classic' } },
  windfuryTotem: { name: 'Windfury Totem (Gruppenbuff)', minLevel: 32, special: 'windfuryTotem', meta: { status: 'forever-quelle', quelle: 'Forever: Gruppenbuff, nicht mit Windfury Weapon oder Grace of Air kombinierbar' } },

  // Andere Klassen
  markOfTheWild7: { name: 'Mark of the Wild R7', minLevel: 60, stats: { str: 12, agi: 12, sta: 12, int: 12, spi: 12 }, meta: { status: 'classic' } },
  markOfTheWild4: { name: 'Mark of the Wild R4', minLevel: 30, stats: { str: 6, agi: 6, sta: 6, int: 6, spi: 6 }, meta: { status: 'classic' } },
  battleShout7: { name: 'Battle Shout R7', minLevel: 60, stats: { ap: 232 }, meta: { status: 'classic' } },
  battleShout4: { name: 'Battle Shout R4', minLevel: 30, stats: { ap: 85 }, meta: { status: 'classic' } },
  blessingOfMight7: { name: 'Blessing of Might R7', minLevel: 60, stats: { ap: 185 }, meta: { status: 'classic' } },
  blessingOfKings: { name: 'Blessing of Kings', minLevel: 20, statMultiplier: 1.10, meta: { status: 'classic' } },
  arcaneIntellect: { name: 'Arcane Intellect R5', minLevel: 56, stats: { int: 31 }, meta: { status: 'classic' } },

  // Weltbuffs
  rallyingCry: { name: 'Rallying Cry of the Dragonslayer', minLevel: 1, stats: { ap: 140, crit: 5, spellCrit: 10 }, meta: { status: 'classic' } },
  songflower: { name: 'Songflower Serenade', minLevel: 1, stats: { str: 15, agi: 15, sta: 15, int: 15, spi: 15, crit: 5, spellCrit: 5 }, meta: { status: 'classic' } },
};

export const CONSUMABLES: Record<string, BuffDef> = {
  elixirOfMinorAgility: { name: 'Elixir of Minor Agility', minLevel: 2, stats: { agi: 4 }, meta: { status: 'classic' } },
  elixirOfLionsStrength: { name: "Elixir of Lion's Strength", minLevel: 1, stats: { str: 4 }, meta: { status: 'classic' } },
  elixirOfLesserAgility: { name: 'Elixir of Lesser Agility', minLevel: 18, stats: { agi: 8 }, meta: { status: 'classic' } },
  elixirOfOgresStrength: { name: "Elixir of Ogre's Strength", minLevel: 20, stats: { str: 8 }, meta: { status: 'classic' } },
  elixirOfAgility: { name: 'Elixir of Agility', minLevel: 27, stats: { agi: 15 }, meta: { status: 'classic' } },
  elixirOfGreaterAgility: { name: 'Elixir of Greater Agility', minLevel: 38, stats: { agi: 25 }, meta: { status: 'classic' } },
  elixirOfTheMongoose: { name: 'Elixir of the Mongoose', minLevel: 46, stats: { agi: 25, crit: 2 }, meta: { status: 'classic' } },
  elixirOfGiants: { name: 'Elixir of the Giants', minLevel: 46, stats: { str: 25 }, meta: { status: 'classic' } },
  jujuPower: { name: 'Juju Power', minLevel: 55, stats: { str: 30 }, meta: { status: 'classic' } },
  jujuMight: { name: 'Juju Might', minLevel: 55, stats: { ap: 40 }, meta: { status: 'classic' } },
  winterfallFirewater: { name: 'Winterfall Firewater', minLevel: 45, stats: { ap: 35 }, meta: { status: 'classic' } },
  scrollOfStrength2: { name: 'Scroll of Strength II', minLevel: 15, stats: { str: 9 }, meta: { status: 'classic' } },
  scrollOfAgility2: { name: 'Scroll of Agility II', minLevel: 15, stats: { agi: 9 }, meta: { status: 'classic' } },
  smokedDesertDumplings: { name: 'Smoked Desert Dumplings', minLevel: 45, stats: { str: 20 }, meta: { status: 'classic' } },
  roastedKodo: { name: 'Roasted Kodo Meat (Agi-Food)', minLevel: 10, stats: { agi: 4 }, meta: { status: 'geschätzt' } },
  minorManaPotion: { name: 'Minor Mana Potion', minLevel: 5, manaPotion: { min: 140, max: 180 }, meta: { status: 'classic' } },
  lesserManaPotion: { name: 'Lesser Mana Potion', minLevel: 14, manaPotion: { min: 280, max: 360 }, meta: { status: 'classic' } },
  manaPotion: { name: 'Mana Potion', minLevel: 22, manaPotion: { min: 455, max: 585 }, meta: { status: 'classic' } },
  greaterManaPotion: { name: 'Greater Mana Potion', minLevel: 31, manaPotion: { min: 700, max: 900 }, meta: { status: 'classic' } },
  superiorManaPotion: { name: 'Superior Mana Potion', minLevel: 41, manaPotion: { min: 900, max: 1500 }, meta: { status: 'classic' } },
  majorManaPotion: { name: 'Major Mana Potion', minLevel: 49, manaPotion: { min: 1350, max: 2250 }, meta: { status: 'classic' } },
  // Wetzsteine stapeln in Forever mit Imbues (Blizzard Class Deep Dive)
  roughSharpeningStone: { name: 'Rough Sharpening/Weightstone', minLevel: 1, weaponDamage: 2, meta: { status: 'classic' } },
  coarseSharpeningStone: { name: 'Coarse Sharpening/Weightstone', minLevel: 15, weaponDamage: 3, meta: { status: 'classic' } },
  heavySharpeningStone: { name: 'Heavy Sharpening/Weightstone', minLevel: 25, weaponDamage: 4, meta: { status: 'classic' } },
  solidSharpeningStone: { name: 'Solid Sharpening/Weightstone', minLevel: 35, weaponDamage: 6, meta: { status: 'classic' } },
  denseSharpeningStone: { name: 'Dense Sharpening/Weightstone', minLevel: 45, weaponDamage: 8, meta: { status: 'classic' } },
};

/** Windfury Totem als Gruppenbuff (Forever). Werte aus Classic-Totem-Rängen. */
export const WINDFURY_TOTEM = {
  meta: { status: 'bestätigt', quelle: 'Tooltip-Export: 20 %, 1 Extra-Angriff, R1 95 / R2 179 / R3 246 AP; Lernlevel Classic' } as Meta,
  procChance: 0.20,
  ranks: [
    { level: 32, ap: 95 },
    { level: 42, ap: 179 },
    { level: 52, ap: 246 },
  ],
};
