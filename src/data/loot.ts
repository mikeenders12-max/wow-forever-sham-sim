/**
 * Lootdatenbank aller Dungeons (und Raids) für WoW: Forever.
 * Quelle und Datenstand stehen in LOOT.meta; neu erzeugen mit `node tools/build-loot.ts`.
 */
import data from './loot.json' with { type: 'json' };
import { parseItemTooltip } from '../import.ts';
import type { Stats } from '../types.ts';
import type { LootInstance, LootItem } from './lootTypes.ts';

export * from './lootTypes.ts';

export interface LootDatabase {
  meta: { quelle: string; datenstand?: string; erzeugt: string; hinweis: string };
  instances: LootInstance[];
  items: Record<string, LootItem>;
}

export const LOOT = data as unknown as LootDatabase;

// loot.json enthält nur die Werte, die der Parser beim Erzeugen kannte. Zeilen, die er erst seitdem versteht
// (Tempo, Zauberdurchschlag, Nahkampf-Krit, ...), stehen im Rohtext und werden hier ergänzt.
for (const it of Object.values(LOOT.items)) {
  if (!it.extra) continue;
  for (const [k, v] of Object.entries(parseItemTooltip([it.name, ...it.extra])) as [keyof Stats, number][]) {
    if (v && it.stats[k] === undefined) it.stats[k] = v;
  }
}
