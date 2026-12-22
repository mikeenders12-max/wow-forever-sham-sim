/**
 * Proc-Raten je Item aus wowsims/forever (gemessen in Kampflogs oder aus den Spieldateien).
 * Quelle und Lizenz: siehe procRates.json → meta. Neu erzeugen mit tools/build-proc-rates.ts.
 */
import data from './procRates.json' with { type: 'json' };

export interface ItemProcRate { name: string; ppm?: number; chance?: number; status: string }
export const PROC_RATES_META = data.meta;
const RATES = data.rates as Record<string, ItemProcRate>;

/**
 * Eigene Messungen aus Mikes Kampflogs. Haben Vorrang vor wowsims/forever.
 * Gatorbite Axe (Kampflog 2026-12-20, Level 60): 58 Rend-Procs auf 525 Nahkampftreffer = 11,0 % je Treffer
 * bei Tempo 3,2 → 2,07 PPM (wowsims: 1,2; bei 1,2 wären ~34 Procs zu erwarten gewesen).
 */
const LOG_RATES: Record<string, ItemProcRate> = {
  '17730': { name: 'Gatorbite Axe', ppm: 2.07, status: 'Kampflog 2026-12-20' },
};

export function itemProcRate(itemId: number | string | undefined): ItemProcRate | undefined {
  if (itemId === undefined || itemId === '') return undefined;
  return LOG_RATES[String(itemId)] ?? RATES[String(itemId)];
}

/**
 * Setzt die bekannte Proc-Rate des Items auf seine „Chance on hit“-Effekte (nicht auf Benutzen-Effekte).
 * Eine Chance pro Treffer wird bei Waffen mit deren Tempo in Procs/min umgerechnet.
 */
export function applyItemRate<T extends { ppm?: number; chance?: number; use?: boolean; rateSource?: string }>(list: T[], itemId: number | string | undefined, weaponSpeed?: number): T[] {
  const r = itemProcRate(itemId);
  if (!r) return list;
  for (const p of list) {
    // Benutzen-Effekte und Effekte mit eigener Chance im Tooltip (auch „jeder Treffer“) behalten ihre Rate
    if (p.use || (p.chance !== undefined && !p.rateSource)) continue;
    if (r.ppm !== undefined) p.ppm = r.ppm;
    else if (r.chance !== undefined) {
      if (weaponSpeed) p.ppm = (r.chance * 60) / weaponSpeed;
      else p.chance = r.chance;
    }
    p.rateSource = r.status.startsWith('Kampflog') ? r.status : `wowsims/forever (${r.status})`;
  }
  return list;
}
