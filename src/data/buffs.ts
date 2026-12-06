/**
 * Buffs, Totems und Verbrauchsgüter. `minLevel` = ab wann man ihn bekommen/nutzen kann.
 * `stats` wird auf die Charakterwerte addiert. Sondereffekte stehen in `special`.
 */
import type { Meta, Stats } from '../types.ts';

export type BuffCategory = 'totem' | 'gruppe' | 'welt' | 'essen' | 'elixier' | 'trank' | 'waffe';

export const BUFF_CATEGORY_LABELS: Record<BuffCategory, string> = {
  totem: 'Eigene Totems',
  gruppe: 'Gruppen- und Raidbuffs',
  welt: 'Weltbuffs',
  essen: 'Essen',
  elixier: 'Elixiere und Schriftrollen',
  trank: 'Tränke',
  waffe: 'Waffe (Steine, Öle)',
};

export interface BuffDef {
  name: string;
  minLevel: number;
  /** Für die Oberfläche */
  cat: BuffCategory;
  /** Buffs derselben Gruppe stapeln nicht, nur einer gilt */
  group?: string;
  stats?: Partial<Stats>;
  /** Multiplikator auf Str/Agi/Sta/Int/Spi (z. B. Blessing of Kings) */
  statMultiplier?: number;
  /** Bonus-Schaden pro Waffentreffer (Wetzsteine/Gewichtssteine) */
  weaponDamage?: number;
  special?: 'windfuryTotem';
  /** Nahkampftempo (0,15 = +15 %) */
  meleeHaste?: number;
  /** Zaubertempo (0.15 = +15 %) */
  spellHaste?: number;
  /** Manatrank: stellt min-max Mana wieder her, 2 min Cooldown */
  manaPotion?: { min: number; max: number };
  /** Dämonische/Dunkle Rune: min-max Mana, eigene 2-min-Abklingzeit (getrennt von Tränken) */
  manaRune?: { min: number; max: number };
  meta: Meta;
}

const CL: Meta = { status: 'classic' };
const OK: Meta = { status: 'bestätigt', quelle: 'Tooltip-Export' };

/** Ränge eines Buffs erzeugen: [Rang, Level, Werte] */
function ranks(prefix: string, name: string, cat: BuffCategory, list: [number, number, Partial<Stats>][], meta: Meta = CL): Record<string, BuffDef> {
  const out: Record<string, BuffDef> = {};
  for (const [r, lvl, stats] of list) out[`${prefix}${r}`] = { name: `${name} R${r}`, minLevel: lvl, cat, group: prefix, stats, meta };
  return out;
}

export const BUFFS: Record<string, BuffDef> = {
  // Eigene Totems (Schamane in der Gruppe oder man selbst)
  strengthOfEarth1: { name: 'Strength of Earth Totem R1', minLevel: 10, cat: 'totem', group: 'strengthOfEarth', stats: { str: 7 }, meta: OK },
  strengthOfEarth2: { name: 'Strength of Earth Totem R2', minLevel: 24, cat: 'totem', group: 'strengthOfEarth', stats: { str: 14 }, meta: OK },
  strengthOfEarth3: { name: 'Strength of Earth Totem R3', minLevel: 38, cat: 'totem', group: 'strengthOfEarth', stats: { str: 25 }, meta: OK },
  // Forever R1-R3 sind 70 % der Classic-Werte (10/20/36 -> 7/14/25); R4/R5 daher geschätzt (Classic 61/77 x 0,7)
  strengthOfEarth4: { name: 'Strength of Earth Totem R4', minLevel: 52, cat: 'totem', group: 'strengthOfEarth', stats: { str: 43 }, meta: { status: 'geschätzt', quelle: 'Classic 61 x 0,7 wie R1-R3; bitte Tooltip prüfen' } },
  strengthOfEarth5: { name: 'Strength of Earth Totem R5', minLevel: 60, cat: 'totem', group: 'strengthOfEarth', stats: { str: 54 }, meta: { status: 'geschätzt', quelle: 'Classic 77 x 0,7 wie R1-R3; bitte Tooltip prüfen' } },
  graceOfAir1: { name: 'Grace of Air Totem R1', minLevel: 42, cat: 'totem', group: 'airTotem', stats: { agi: 49 }, meta: OK },
  graceOfAir2: { name: 'Grace of Air Totem R2', minLevel: 56, cat: 'totem', group: 'airTotem', stats: { agi: 67 }, meta: CL },
  graceOfAir3: { name: 'Grace of Air Totem R3', minLevel: 60, cat: 'totem', group: 'airTotem', stats: { agi: 77 }, meta: CL },
  windfuryTotem: { name: 'Windfury Totem (20 % für 1 Extra-Angriff, Rang nach Level)', minLevel: 32, cat: 'totem', group: 'windfuryTotem', special: 'windfuryTotem', meta: { status: 'bestätigt', quelle: 'Tooltip-Export R1 95 / R2 179 / R3 246 AP; stapelt laut Mike mit allen Waffen-Imbues' } },
  manaSpring1: { name: 'Mana Spring Totem R1', minLevel: 26, cat: 'totem', group: 'manaSpring', stats: { mp5: 10 }, meta: CL },
  manaSpring2: { name: 'Mana Spring Totem R2', minLevel: 36, cat: 'totem', group: 'manaSpring', stats: { mp5: 15 }, meta: CL },
  manaSpring3: { name: 'Mana Spring Totem R3', minLevel: 46, cat: 'totem', group: 'manaSpring', stats: { mp5: 20 }, meta: CL },
  manaSpring4: { name: 'Mana Spring Totem R4', minLevel: 56, cat: 'totem', group: 'manaSpring', stats: { mp5: 25 }, meta: CL },

  // Andere Klassen (Level = Lernlevel des Zaubernden)
  ...ranks('markOfTheWild', 'Mark of the Wild', 'gruppe', [
    [2, 10, { str: 2, agi: 2, sta: 2, int: 2, spi: 2 }], [3, 20, { str: 4, agi: 4, sta: 4, int: 4, spi: 4 }],
    [4, 30, { str: 6, agi: 6, sta: 6, int: 6, spi: 6 }], [5, 40, { str: 8, agi: 8, sta: 8, int: 8, spi: 8 }],
    [6, 50, { str: 10, agi: 10, sta: 10, int: 10, spi: 10 }], [7, 60, { str: 12, agi: 12, sta: 12, int: 12, spi: 12 }],
  ]),
  ...ranks('battleShout', 'Battle Shout (Krieger)', 'gruppe', [
    [1, 1, { ap: 20 }], [2, 12, { ap: 40 }], [3, 22, { ap: 57 }], [4, 32, { ap: 93 }], [5, 42, { ap: 138 }], [6, 52, { ap: 193 }], [7, 60, { ap: 232 }],
  ]),
  ...ranks('blessingOfMight', 'Blessing of Might (Paladin)', 'gruppe', [
    [1, 4, { ap: 20 }], [2, 12, { ap: 35 }], [3, 22, { ap: 55 }], [4, 32, { ap: 85 }], [5, 42, { ap: 115 }], [6, 52, { ap: 155 }], [7, 60, { ap: 185 }],
  ]),
  ...ranks('blessingOfWisdom', 'Blessing of Wisdom (Paladin)', 'gruppe', [
    [1, 14, { mp5: 10 }], [2, 24, { mp5: 15 }], [3, 34, { mp5: 20 }], [4, 44, { mp5: 25 }], [5, 54, { mp5: 30 }], [6, 60, { mp5: 33 }],
  ]),
  blessingOfKings: { name: 'Blessing of Kings (Paladin, +10 % Werte)', minLevel: 20, cat: 'gruppe', group: 'kings', statMultiplier: 1.10, meta: CL },
  ...ranks('arcaneIntellect', 'Arcane Intellect (Magier)', 'gruppe', [
    [2, 14, { int: 7 }], [3, 28, { int: 15 }], [4, 42, { int: 22 }], [5, 56, { int: 31 }],
  ]),
  ...ranks('divineSpirit', 'Divine Spirit (Priester)', 'gruppe', [
    [1, 30, { spi: 17 }], [2, 40, { spi: 23 }], [3, 50, { spi: 33 }], [4, 60, { spi: 40 }],
  ]),
  // Classic: Rang 1 (40) +50, Rang 2 (50) +75, Rang 3 (60) +100 AP
  ...ranks('trueshotAura', 'Trueshot Aura (Jäger)', 'gruppe', [[1, 40, { ap: 50 }], [2, 50, { ap: 75 }], [3, 60, { ap: 100 }]]),
  leaderOfThePack: { name: 'Leader of the Pack (Druide, +3 % Krit)', minLevel: 40, cat: 'gruppe', group: 'lotp', stats: { crit: 3 }, meta: CL },
  moonkinAura: { name: 'Moonkin Aura (Druide, +3 % Zauberkrit)', minLevel: 40, cat: 'gruppe', group: 'moonkin', stats: { spellCrit: 3 }, meta: CL },

  // Weltbuffs
  rallyingCry: { name: 'Rallying Cry of the Dragonslayer', minLevel: 1, cat: 'welt', group: 'rallyingCry', stats: { ap: 140, crit: 5, spellCrit: 10 }, meta: CL },
  songflower: { name: 'Songflower Serenade', minLevel: 1, cat: 'welt', group: 'songflower', stats: { str: 15, agi: 15, sta: 15, int: 15, spi: 15, crit: 5, spellCrit: 5 }, meta: CL },
  spiritOfZandalar: { name: 'Spirit of Zandalar (+15 % Werte)', minLevel: 1, cat: 'welt', group: 'zandalar', statMultiplier: 1.15, meta: CL },
  warchiefsBlessing: { name: "Warchief's Blessing (+15 % Tempo, +10 mp5)", minLevel: 1, cat: 'welt', group: 'warchief', meleeHaste: 0.15, spellHaste: 0.15, stats: { mp5: 10 }, meta: { status: 'bestätigt', quelle: 'Export 2026-12-04: Angriffstempo 3,2 -> 2,783 (= /1,15), Regeneration +2/s (= 10 mp5); Export 2026-12-06: Lightning Bolt 2,5 -> 2,2 s, 1,5 -> 1,3 s, 2,0 -> 1,7 s (= /1,15, Zaubertempo abgeleitet)' } },
  fengusFerocity: { name: "Fengus' Ferocity (+200 AP)", minLevel: 1, cat: 'welt', group: 'fengus', stats: { ap: 200 }, meta: CL },
  slipkiksSavvy: { name: "Slip'kik's Savvy (+3 % Zauberkrit)", minLevel: 1, cat: 'welt', group: 'slipkik', stats: { spellCrit: 3 }, meta: CL },
};

export const CONSUMABLES: Record<string, BuffDef> = {
  // Elixiere: gleiche Gruppe stapelt nicht
  elixirOfMinorAgility: { name: 'Elixir of Minor Agility (+4 Agi)', minLevel: 2, cat: 'elixier', group: 'agiElixir', stats: { agi: 4 }, meta: CL },
  elixirOfLesserAgility: { name: 'Elixir of Lesser Agility (+8 Agi)', minLevel: 18, cat: 'elixier', group: 'agiElixir', stats: { agi: 8 }, meta: CL },
  elixirOfAgility: { name: 'Elixir of Agility (+15 Agi)', minLevel: 27, cat: 'elixier', group: 'agiElixir', stats: { agi: 15 }, meta: CL },
  elixirOfGreaterAgility: { name: 'Elixir of Greater Agility (+25 Agi)', minLevel: 38, cat: 'elixier', group: 'agiElixir', stats: { agi: 25 }, meta: CL },
  elixirOfTheMongoose: { name: 'Elixir of the Mongoose (+25 Agi, +2 % Krit)', minLevel: 46, cat: 'elixier', group: 'agiElixir', stats: { agi: 25, crit: 2 }, meta: CL },
  elixirOfLionsStrength: { name: "Elixir of Lion's Strength (+4 Str)", minLevel: 1, cat: 'elixier', group: 'strElixir', stats: { str: 4 }, meta: CL },
  elixirOfOgresStrength: { name: "Elixir of Ogre's Strength (+8 Str)", minLevel: 20, cat: 'elixier', group: 'strElixir', stats: { str: 8 }, meta: CL },
  elixirOfGiants: { name: 'Elixir of the Giants (+25 Str)', minLevel: 46, cat: 'elixier', group: 'strElixir', stats: { str: 25 }, meta: CL },
  jujuPower: { name: 'Juju Power (+30 Str)', minLevel: 55, cat: 'elixier', group: 'strElixir', stats: { str: 30 }, meta: CL },
  elixirOfBruteForce: { name: 'Elixir of Brute Force (+18 Str, +18 Sta)', minLevel: 50, cat: 'elixier', group: 'bruteForce', stats: { str: 18, sta: 18 }, meta: CL },
  rumseyRum: { name: 'Rumsey Rum Black Label (+15 Sta)', minLevel: 1, cat: 'elixier', group: 'rum', stats: { sta: 15 }, meta: CL },
  jujuMight: { name: 'Juju Might (+40 AP)', minLevel: 55, cat: 'elixier', group: 'apElixir', stats: { ap: 40 }, meta: CL },
  winterfallFirewater: { name: 'Winterfall Firewater (+35 AP)', minLevel: 45, cat: 'elixier', group: 'apElixir', stats: { ap: 35 }, meta: CL },
  roids: { name: 'R.O.I.D.S. (+25 Str)', minLevel: 1, cat: 'elixier', group: 'blasted', stats: { str: 25 }, meta: CL },
  groundScorpok: { name: 'Ground Scorpok Assay (+25 Agi)', minLevel: 1, cat: 'elixier', group: 'blasted', stats: { agi: 25 }, meta: CL },
  cerebralCortex: { name: 'Cerebral Cortex Compound (+25 Int)', minLevel: 1, cat: 'elixier', group: 'blasted', stats: { int: 25 }, meta: CL },
  arcaneElixir: { name: 'Arcane Elixir (+20 Zauberschaden)', minLevel: 37, cat: 'elixier', group: 'spellElixir', stats: { spellPower: 20 }, meta: CL },
  greaterArcaneElixir: { name: 'Greater Arcane Elixir (+35 Zauberschaden)', minLevel: 46, cat: 'elixier', group: 'spellElixir', stats: { spellPower: 35 }, meta: CL },
  elixirOfGreaterFirepower: { name: 'Elixir of Greater Firepower (+40 Feuer)', minLevel: 50, cat: 'elixier', group: 'fireElixir', stats: { fireSpellPower: 40 }, meta: CL },
  mageblood: { name: 'Mageblood Potion (+12 mp5)', minLevel: 40, cat: 'elixier', group: 'mageblood', stats: { mp5: 12 }, meta: CL },
  spiritOfZanza: { name: 'Spirit of Zanza (+50 Spi, +50 Sta)', minLevel: 55, cat: 'elixier', group: 'zanza', stats: { spi: 50, sta: 50 }, meta: CL },
  elixirOfNaturePower: { name: 'Elixir of Nature Power (+40 Natur)', minLevel: 50, cat: 'elixier', group: 'natureElixir', stats: { natureSpellPower: 40 }, meta: { status: 'forever-quelle', quelle: 'Forever-Item 250343 (wowsims/forever db.json)' } },
  greaterMagebloodElixir: { name: 'Greater Mageblood Elixir (+20 mp5)', minLevel: 50, cat: 'elixier', group: 'mageblood', stats: { mp5: 20 }, meta: { status: 'forever-quelle', quelle: 'Forever-Item 250341 (wowsims/forever db.json)' } },
  elixirOfSages: { name: 'Elixir of Sages (+18 Int, +18 Spi)', minLevel: 44, cat: 'elixier', group: 'sages', stats: { int: 18, spi: 18 }, meta: CL },
  flaskOfSupremePower: { name: 'Flask of Supreme Power (+150 Zauberschaden)', minLevel: 50, cat: 'elixier', group: 'flask', stats: { spellPower: 150 }, meta: CL },
  scrollOfStrength2: { name: 'Scroll of Strength II (+9 Str)', minLevel: 15, cat: 'elixier', group: 'scrollStr', stats: { str: 9 }, meta: CL },
  scrollOfStrength4: { name: 'Scroll of Strength IV (+17 Str)', minLevel: 45, cat: 'elixier', group: 'scrollStr', stats: { str: 17 }, meta: CL },
  scrollOfAgility2: { name: 'Scroll of Agility II (+9 Agi)', minLevel: 15, cat: 'elixier', group: 'scrollAgi', stats: { agi: 9 }, meta: CL },
  scrollOfAgility4: { name: 'Scroll of Agility IV (+17 Agi)', minLevel: 45, cat: 'elixier', group: 'scrollAgi', stats: { agi: 17 }, meta: CL },
  scrollOfIntellect4: { name: 'Scroll of Intellect IV (+16 Int)', minLevel: 45, cat: 'elixier', group: 'scrollInt', stats: { int: 16 }, meta: CL },
  scrollOfSpirit4: { name: 'Scroll of Spirit IV (+15 Spi)', minLevel: 45, cat: 'elixier', group: 'scrollSpi', stats: { spi: 15 }, meta: CL },

  // Essen: nur ein „Well Fed“
  roastedKodo: { name: 'Agi-Essen klein (+4 Agi)', minLevel: 10, cat: 'essen', group: 'food', stats: { agi: 4 }, meta: { status: 'geschätzt' } },
  grilledSquid: { name: 'Grilled Squid (+10 Agi)', minLevel: 35, cat: 'essen', group: 'food', stats: { agi: 10 }, meta: CL },
  smokedDesertDumplings: { name: 'Smoked Desert Dumplings (+20 Str)', minLevel: 45, cat: 'essen', group: 'food', stats: { str: 20 }, meta: CL },
  blessedSunfruit: { name: 'Blessed Sunfruit (+10 Str)', minLevel: 45, cat: 'essen', group: 'food', stats: { str: 10 }, meta: CL },
  blessedSunfruitJuice: { name: 'Blessed Sunfruit Juice (+10 Spi)', minLevel: 45, cat: 'essen', group: 'food', stats: { spi: 10 }, meta: CL },
  runnTumTuber: { name: 'Runn Tum Tuber Surprise (+10 Int)', minLevel: 45, cat: 'essen', group: 'food', stats: { int: 10 }, meta: CL },
  nightfinSoup: { name: 'Nightfin Soup (+8 mp5)', minLevel: 35, cat: 'essen', group: 'food', stats: { mp5: 8 }, meta: CL },
  sagefishDelight: { name: 'Sagefish Delight (+6 mp5)', minLevel: 30, cat: 'essen', group: 'food', stats: { mp5: 6 }, meta: CL },
  staSpiFood6: { name: 'Sta/Spi-Essen (+6/+6)', minLevel: 15, cat: 'essen', group: 'food', stats: { sta: 6, spi: 6 }, meta: CL },
  staSpiFood8: { name: 'Sta/Spi-Essen (+8/+8)', minLevel: 25, cat: 'essen', group: 'food', stats: { sta: 8, spi: 8 }, meta: CL },
  staSpiFood12: { name: 'Sta/Spi-Essen (+12/+12, z. B. Monster Omelet)', minLevel: 35, cat: 'essen', group: 'food', stats: { sta: 12, spi: 12 }, meta: CL },

  // Tränke
  minorManaPotion: { name: 'Minor Mana Potion', minLevel: 5, cat: 'trank', group: 'manaPotion', manaPotion: { min: 140, max: 180 }, meta: CL },
  lesserManaPotion: { name: 'Lesser Mana Potion', minLevel: 14, cat: 'trank', group: 'manaPotion', manaPotion: { min: 280, max: 360 }, meta: CL },
  manaPotion: { name: 'Mana Potion', minLevel: 22, cat: 'trank', group: 'manaPotion', manaPotion: { min: 455, max: 585 }, meta: CL },
  greaterManaPotion: { name: 'Greater Mana Potion', minLevel: 31, cat: 'trank', group: 'manaPotion', manaPotion: { min: 700, max: 900 }, meta: CL },
  superiorManaPotion: { name: 'Superior Mana Potion', minLevel: 41, cat: 'trank', group: 'manaPotion', manaPotion: { min: 900, max: 1500 }, meta: CL },
  majorManaPotion: { name: 'Major Mana Potion', minLevel: 49, cat: 'trank', group: 'manaPotion', manaPotion: { min: 1350, max: 2250 }, meta: CL },
  demonicRune: { name: 'Demonic/Dark Rune (900-1500 Mana)', minLevel: 40, cat: 'trank', group: 'manaRune', manaRune: { min: 900, max: 1500 }, meta: CL },

  // Wetzsteine stapeln in Forever mit Imbues (Blizzard Class Deep Dive); Öle als Annahme ebenso
  roughSharpeningStone: { name: 'Rough Sharpening/Weightstone (+2)', minLevel: 1, cat: 'waffe', group: 'weaponTemp', weaponDamage: 2, meta: CL },
  coarseSharpeningStone: { name: 'Coarse Sharpening/Weightstone (+3)', minLevel: 15, cat: 'waffe', group: 'weaponTemp', weaponDamage: 3, meta: CL },
  heavySharpeningStone: { name: 'Heavy Sharpening/Weightstone (+4)', minLevel: 25, cat: 'waffe', group: 'weaponTemp', weaponDamage: 4, meta: CL },
  solidSharpeningStone: { name: 'Solid Sharpening/Weightstone (+6)', minLevel: 35, cat: 'waffe', group: 'weaponTemp', weaponDamage: 6, meta: CL },
  denseSharpeningStone: { name: 'Dense Sharpening/Weightstone (+8)', minLevel: 45, cat: 'waffe', group: 'weaponTemp', weaponDamage: 8, meta: CL },
  lesserWizardOil: { name: 'Lesser Wizard Oil (+16 Zauberschaden)', minLevel: 30, cat: 'waffe', group: 'weaponTemp', stats: { spellPower: 16 }, meta: CL },
  wizardOil: { name: 'Wizard Oil (+24 Zauberschaden)', minLevel: 40, cat: 'waffe', group: 'weaponTemp', stats: { spellPower: 24 }, meta: CL },
  brilliantWizardOil: { name: 'Brilliant Wizard Oil (+36 SP, +1 % Zauberkrit)', minLevel: 45, cat: 'waffe', group: 'weaponTemp', stats: { spellPower: 36, spellCrit: 1 }, meta: CL },
};

/** Windfury Totem als Gruppenbuff (Forever). Werte aus Classic-Totem-Rängen. */
export const WINDFURY_TOTEM = {
  meta: { status: 'bestätigt', quelle: 'Tooltip-Export: 20 %, 1 Extra-Angriff, R1 95 / R2 179 / R3 246 AP. Kampflogs (wowsims/forever EV-0002): R1 und R2 geben im Spiel KEINE Extra-AP, nur R3' } as Meta,
  procChance: 0.20,
  ranks: [
    { level: 32, ap: 0 },
    { level: 42, ap: 0 },
    { level: 52, ap: 246 },
  ],
};

/**
 * Buffs mit mehreren Rängen (z. B. strengthOfEarth1..5): Schlüssel = Präfix, Werte = Rang-IDs aufsteigend.
 * In der Oberfläche wählt man nur den Buff, der Sim nimmt den höchsten Rang, den es auf dem Level gibt.
 */
export const RANKED_BUFFS: Record<string, string[]> = (() => {
  const out: Record<string, string[]> = {};
  for (const id of Object.keys(BUFFS)) {
    const m = /^(.+?)(\d+)$/.exec(id);
    if (m) (out[m[1]] ??= []).push(id);
  }
  for (const k of Object.keys(out)) {
    if (out[k].length < 2) delete out[k];
    else out[k].sort((a, b) => BUFFS[a].minLevel - BUFFS[b].minLevel);
  }
  return out;
})();

/** Präfix eines gerankten Buffs (auch für alte gespeicherte Rang-IDs), sonst undefined. */
export function rankedKey(id: string): string | undefined {
  if (RANKED_BUFFS[id]) return id;
  const m = /^(.+?)(\d+)$/.exec(id);
  return m && RANKED_BUFFS[m[1]] ? m[1] : undefined;
}

/**
 * Höchster Rang auf diesem Level; liegt das Level unter Rang 1, kommt Rang 1 mit `tooLow`.
 * `maxRank`: höchster gelernter Rang (eigene Totems aus dem Zauberbuch), sonst nur nach Level.
 */
export function resolveBuff(id: string, level: number, maxRank?: number): { id: string; def: BuffDef | undefined; tooLow: boolean } {
  const key = rankedKey(id);
  if (!key) return { id, def: BUFFS[id], tooLow: false };
  const list = RANKED_BUFFS[key];
  let best = list[0];
  for (const r of list) {
    const n = Number(/(\d+)$/.exec(r)![1]);
    if (BUFFS[r].minLevel <= level && (!maxRank || n <= maxRank)) best = r;
  }
  return { id: best, def: BUFFS[best], tooLow: BUFFS[best].minLevel > level };
}

/** Name ohne Rang-Suffix (für die Oberfläche). */
export function rankedName(key: string): string {
  return BUFFS[RANKED_BUFFS[key][0]].name.replace(/ R\d+$/, '');
}
