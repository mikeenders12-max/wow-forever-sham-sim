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
  meta: Meta;
}

export const BUFFS: Record<string, BuffDef> = {
  // Eigene Totems (Schamane in der Gruppe oder man selbst)
  strengthOfEarth1: { name: 'Strength of Earth Totem R1', minLevel: 10, stats: { str: 10 }, meta: { status: 'classic' } },
  strengthOfEarth2: { name: 'Strength of Earth Totem R2', minLevel: 24, stats: { str: 20 }, meta: { status: 'classic' } },
  strengthOfEarth3: { name: 'Strength of Earth Totem R3', minLevel: 38, stats: { str: 36 }, meta: { status: 'classic' } },
  strengthOfEarth4: { name: 'Strength of Earth Totem R4', minLevel: 52, stats: { str: 61 }, meta: { status: 'classic' } },
  strengthOfEarth5: { name: 'Strength of Earth Totem R5', minLevel: 60, stats: { str: 77 }, meta: { status: 'classic' } },
  graceOfAir1: { name: 'Grace of Air Totem R1', minLevel: 42, stats: { agi: 43 }, meta: { status: 'classic' } },
  graceOfAir3: { name: 'Grace of Air Totem R3', minLevel: 60, stats: { agi: 77 }, meta: { status: 'classic' } },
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
  // Wetzsteine stapeln in Forever mit Imbues (Blizzard Class Deep Dive)
  roughSharpeningStone: { name: 'Rough Sharpening/Weightstone', minLevel: 1, weaponDamage: 2, meta: { status: 'classic' } },
  coarseSharpeningStone: { name: 'Coarse Sharpening/Weightstone', minLevel: 15, weaponDamage: 3, meta: { status: 'classic' } },
  heavySharpeningStone: { name: 'Heavy Sharpening/Weightstone', minLevel: 25, weaponDamage: 4, meta: { status: 'classic' } },
  solidSharpeningStone: { name: 'Solid Sharpening/Weightstone', minLevel: 35, weaponDamage: 6, meta: { status: 'classic' } },
  denseSharpeningStone: { name: 'Dense Sharpening/Weightstone', minLevel: 45, weaponDamage: 8, meta: { status: 'classic' } },
};

/** Windfury Totem als Gruppenbuff (Forever). Werte aus Classic-Totem-Rängen. */
export const WINDFURY_TOTEM = {
  meta: { status: 'classic' } as Meta,
  procChance: 0.20,
  ranks: [
    { level: 32, ap: 122 },
    { level: 42, ap: 229 },
    { level: 52, ap: 315 },
  ],
};
