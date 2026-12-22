/**
 * Lootdatenbank aller Dungeons (und Raids) für WoW: Forever.
 * Quelle und Datenstand stehen in LOOT.meta; neu erzeugen mit `node tools/build-loot.ts`.
 */
import data from './loot.json' with { type: 'json' };
import type { LootInstance, LootItem } from './lootTypes.ts';

export * from './lootTypes.ts';

export interface LootDatabase {
  meta: { quelle: string; datenstand?: string; erzeugt: string; hinweis: string };
  instances: LootInstance[];
  items: Record<string, LootItem>;
}

export const LOOT = data as unknown as LootDatabase;
