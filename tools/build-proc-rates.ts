#!/usr/bin/env node
/**
 * Erzeugt src/data/procRates.json aus der Item-Datenbank von wowsims/forever
 * (https://github.com/wowsims/forever, MIT-Lizenz, Copyright (c) 2022 wowsims team).
 * Dort stehen je Item die gemessenen bzw. aus den Spieldateien gelesenen Proc-Raten
 * (Procs pro Minute oder Chance pro Treffer) samt Herkunft.
 *
 *   node tools/build-proc-rates.ts <pfad/zu/wowsims-forever/assets/database/db.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const STATUS = ['unbekannt', 'gemessen', 'Spieldateien', 'beobachtet', 'TBC-Übernahme', 'Classic-Übernahme'];
const src = process.argv[2];
if (!src) throw new Error('Pfad zu db.json fehlt');
const db = JSON.parse(readFileSync(src, 'utf8')) as { items: { id: number; name: string; weaponSpeed?: number; procRate?: { kind?: number; rate?: number; status?: number } }[] };
const rates: Record<string, { name: string; ppm?: number; chance?: number; status: string }> = {};
for (const it of db.items) {
  const pr = it.procRate;
  if (!pr?.rate) continue;
  const status = STATUS[pr.status ?? 0] ?? 'unbekannt';
  if (pr.kind === 1) rates[it.id] = { name: it.name, ppm: pr.rate, status };
  else if (pr.kind === 2) rates[it.id] = { name: it.name, chance: pr.rate / 100, status };
}
const out = {
  meta: {
    quelle: 'wowsims/forever assets/database/db.json (procRate), Spiel-Build 1.60.1.71139',
    lizenz: 'MIT, Copyright (c) 2022 wowsims team – https://github.com/wowsims/forever',
    erzeugt: new Date().toISOString().slice(0, 10),
  },
  rates,
};
writeFileSync(new URL('../src/data/procRates.json', import.meta.url), JSON.stringify(out, null, 0).replace(/},"/g, '},\n"') + '\n');
console.log(Object.keys(rates).length, 'Items mit Proc-Rate');
