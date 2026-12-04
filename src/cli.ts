#!/usr/bin/env node
/**
 * Kommandozeile:
 *   node src/cli.ts <profil.json> [--gegner mob|questen|elite|boss|raidboss] [--diff N]
 *                   [--iter N] [--weights] [--optimize] [--json]
 *   node src/cli.ts --import export.txt > profiles/mein-schamane.json
 */
import { readFileSync } from 'node:fs';
import { makeEncounter, type EncounterPreset } from './encounters.ts';
import { importExport } from './import.ts';
import { optimizeRotation } from './optimize.ts';
import { simulate } from './sim.ts';
import type { Profile } from './types.ts';
import { statWeights } from './weights.ts';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

const importFile = opt('import', '');
if (importFile) {
  // Addon-Export -> Profil (JSON auf stdout, Hinweise auf stderr)
  const r = importExport(readFileSync(importFile, 'utf8'));
  for (const w of r.warnings) console.error(`! ${w}`);
  console.log(JSON.stringify(r.profile, null, 2));
  process.exit(0);
}

const file = args.find((a) => !a.startsWith('--') && a.endsWith('.json'));
if (!file) {
  console.error('Aufruf: node src/cli.ts profiles/<profil>.json [--gegner mob|questen|elite|boss|raidboss] [--diff N] [--iter N] [--weights] [--optimize] [--json]');
  process.exit(1);
}
const profile = JSON.parse(readFileSync(file, 'utf8')) as Profile;
const kind = opt('gegner', 'mob') as EncounterPreset;
const enc = makeEncounter(kind, profile.level, Number(opt('diff', '0')));
const iter = Number(opt('iter', enc.targetHealth !== undefined ? '20000' : '3000'));

const out: Record<string, unknown> = { profile: profile.name, encounter: enc };
const fmt = (x: number, d = 1) => x.toFixed(d).replace('.', ',');

const res = simulate(profile, enc, iter);
out.sim = res;
if (!flag('json')) {
  console.log(`\n${profile.name ?? file} – Level ${profile.level} ${profile.race}`);
  console.log(`Gegner: ${enc.kind} Level ${enc.targetLevel}${enc.targetHealth ? `, ${enc.targetHealth} HP` : ''}, ${enc.behind ? 'von hinten' : 'von vorne'}`);
  for (const w of res.warnings) console.log(`  ! ${w}`);
  console.log(`\nDPS: ${fmt(res.dps)} ± ${fmt(res.dpsStdErr * 1.96)} (95 %)   Kampfdauer Ø ${fmt(res.avgDuration)} s   Mana-Tiefstand Ø ${Math.round(res.manaMinAvg)}/${Math.round(res.stats.maxMana)}`);
  if (enc.chainCount && enc.chainCount > 1) console.log(`Questen: ${enc.chainCount} Mobs am Stück, davon Ø ${fmt(res.drinkAvg)} s Trinken am Ende (Gesamtzeit inkl. Trinken)`);
  console.log(`Werte: AP ${Math.round(res.stats.ap)}, Crit ${fmt(res.stats.meleeCrit, 2)} %, Str ${Math.round(res.stats.str)}, Agi ${Math.round(res.stats.agi)}, Int ${Math.round(res.stats.int)}`);
  console.log('\nSchaden nach Quelle:');
  const total = Object.values(res.bySource).reduce((a, b) => a + b.damage, 0);
  for (const [k, v] of Object.entries(res.bySource).sort((a, b) => b[1].damage - a[1].damage)) {
    console.log(`  ${k.padEnd(22)} ${fmt((100 * v.damage) / total).padStart(5)} %   ${fmt(v.count).padStart(6)}x   Crit ${fmt(v.count ? (100 * v.crits) / v.count : 0).padStart(5)} %`);
  }
}

if (flag('weights')) {
  const w = statWeights(profile, enc, iter);
  out.weights = w;
  if (!flag('json')) {
    console.log('\nStat Weights (DPS pro Punkt, relativ zu 1 AP):');
    for (const r of [...w.weights].sort((a, b) => b.perAp - a.perAp)) {
      const label = ({ crit: 'crit 1 %', hit: 'hit 1 %', spellHit: 'spellHit 1 %', expertise: 'expertise 1 %' } as Record<string, string>)[r.stat] ?? r.stat;
      console.log(`  ${label.padEnd(16)} ${fmt(r.dpsPerPoint, 3).padStart(8)} DPS  ±${fmt(r.stdErr * 1.96, 3)}   = ${fmt(r.perAp, 2)} AP`);
    }
  }
}

if (flag('optimize')) {
  const best = optimizeRotation(profile, enc);
  out.rotations = best;
  if (!flag('json')) {
    console.log('\nBeste Rotationen (Priorität von links nach rechts):');
    for (const b of best.slice(0, 5)) console.log(`  ${fmt(b.dps).padStart(7)} DPS  ${b.rotation.join(' > ') || '(nur Auto-Attack)'}`);
  }
}

if (flag('json')) console.log(JSON.stringify(out, null, 2));
