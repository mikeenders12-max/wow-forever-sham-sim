/**
 * Proc-Raten je Item aus wowsims/forever (gemessen in Kampflogs oder aus den Spieldateien).
 * Quelle und Lizenz: siehe procRates.json → meta. Neu erzeugen mit tools/build-proc-rates.ts.
 */
import data from './procRates.json' with { type: 'json' };

export interface ItemProcRate { name: string; ppm?: number; chance?: number; status: string }
export const PROC_RATES_META = data.meta;
const RATES = data.rates as Record<string, ItemProcRate>;

export function itemProcRate(itemId: number | string | undefined): ItemProcRate | undefined {
  if (itemId === undefined || itemId === '') return undefined;
  return RATES[String(itemId)];
}

/**
 * Setzt die bekannte Proc-Rate des Items auf seine „Chance on hit“-Effekte (nicht auf Benutzen-Effekte).
 * Eine Chance pro Treffer wird bei Waffen mit deren Tempo in Procs/min umgerechnet.
 */
export function applyItemRate<T extends { ppm?: number; chance?: number; use?: boolean; rateSource?: string }>(list: T[], itemId: number | string | undefined, weaponSpeed?: number): T[] {
  const r = itemProcRate(itemId);
  if (!r) return list;
  for (const p of list) {
    if (p.use) continue;
    if (r.ppm !== undefined) p.ppm = r.ppm;
    else if (r.chance !== undefined) {
      if (weaponSpeed) p.ppm = (r.chance * 60) / weaponSpeed;
      else p.chance = r.chance;
    }
    p.rateSource = `wowsims/forever (${r.status})`;
  }
  return list;
}
