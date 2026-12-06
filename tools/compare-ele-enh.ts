#!/usr/bin/env node
/**
 * Vergleich Elementar vs. Verstärkung auf Level 60 (Raidboss Level 63, keine Weltbuffs).
 * Profile: profiles/lvl60-ele-prebis.json und profiles/lvl60-enh-prebis.json (Pre-Raid-BiS nach den
 * Vorgaben von wowsims/forever, beide Troll). Für Elementar werden mehrere Rotationsvarianten gerechnet
 * und die beste je Kampfdauer genommen.
 *
 *   node tools/compare-ele-enh.ts [--iter N] [--json] [--vor-hotfix]
 */
import { readFileSync } from 'node:fs';
import { makeEncounter } from '../src/encounters.ts';
import { simulate } from '../src/sim.ts';
import type { EleOptions, Encounter, Profile } from '../src/types.ts';
import { SPELLS, TALENT_EFFECTS } from '../src/data/shaman.ts';

const args = process.argv.slice(2);
if (args.includes('--vor-hotfix')) {
  // Stand vor dem Hotfix 2026-12-05: Call of Thunder ohne Manaersparnis, Lightning Mastery 3 min
  (TALENT_EFFECTS as { callOfThunderCostReduction: number }).callOfThunderCostReduction = 0;
  (SPELLS.lightningMastery as { cooldown: number }).cooldown = 180;
}
const iter = Number(args[args.indexOf('--iter') + 1]) || 3000;
const load = (f: string) => JSON.parse(readFileSync(new URL(`../profiles/${f}`, import.meta.url), 'utf8')) as Profile;
const ele = load('lvl60-ele-prebis.json');
const enh = load('lvl60-enh-prebis.json');

const durations = [60, 120, 180, 300, 480];
/**
 * Szenarien. Boss-Rüstung 3731; mit Sunder Armor x5 (2250), Faerie Fire (505), Curse of Recklessness (640) = 336.
 * Curse of the Elements (Forever): alle Magieschulen +10 % Schaden, Resistenz -75 (hebt die Level-Resistenz auf).
 */
const scenarios = [
  { key: 'ohne', label: 'ohne Debuffs', armor: 3731, coe: false },
  { key: 'raid', label: 'Raid-Debuffs (Sunder x5, FF, CoR, CoE)', armor: 336, coe: true },
];

const variants: { label: string; o: EleOptions }[] = [
  { label: 'CL immer, LM: CL', o: { clMinMana: 0, lmSpell: 'chainLightning' } },
  { label: 'CL immer, LM: LB', o: { clMinMana: 0, lmSpell: 'lightningBolt' } },
  { label: 'CL ab 40 % Mana, LM: CL', o: { clMinMana: 0.4, lmSpell: 'chainLightning' } },
  { label: 'CL ab 40 % Mana, LM: LB', o: { clMinMana: 0.4, lmSpell: 'lightningBolt' } },
  { label: 'nur LB (+FS/Totem)', o: { clMinMana: 1.01, lmSpell: 'lightningBolt' } },
];

const enc = (duration: number, armor: number, coe: boolean): Encounter => ({ ...makeEncounter('raidboss', 60), duration, targetArmor: armor, curseOfElements: coe });
type Cell = { dps: number; err: number; manaMin: number; rotation?: string };
const rows: { dauer: number; cells: Record<string, { ele: Cell; enh: Cell }>; varianten: Record<string, number> }[] = [];
for (const d of durations) {
  const cells: Record<string, { ele: Cell; enh: Cell }> = {};
  const varianten: Record<string, number> = {};
  for (const sc of scenarios) {
    let best: Cell = { dps: 0, err: 0, manaMin: 0 };
    for (const v of variants) {
      const r = simulate({ ...ele, ele: { ...ele.ele, ...v.o } }, enc(d, sc.armor, sc.coe), iter, 7);
      if (sc.key === 'ohne') varianten[v.label] = Math.round(r.dps * 10) / 10;
      if (r.dps > best.dps) best = { dps: r.dps, err: r.dpsStdErr * 1.96, manaMin: r.manaMinAvg, rotation: v.label };
    }
    const r = simulate(enh, enc(d, sc.armor, sc.coe), iter, 7);
    cells[sc.key] = { ele: best, enh: { dps: r.dps, err: r.dpsStdErr * 1.96, manaMin: r.manaMinAvg } };
  }
  rows.push({ dauer: d, cells, varianten });
}

if (args.includes('--json')) console.log(JSON.stringify(rows, null, 1));
else {
  const f = (c: Cell) => `${c.dps.toFixed(1)} ± ${c.err.toFixed(1)}`;
  for (const sc of scenarios) {
    console.log(`\n### ${sc.label}\n`);
    console.log('| Kampfdauer | Elementar | Verstärkung | Enh gegenüber Ele | Ele-Rotation | Mana-Tief Ele / Enh |');
    console.log('|---|---|---|---|---|---|');
    for (const r of rows) {
      const c = r.cells[sc.key];
      const pct = ((c.enh.dps - c.ele.dps) / c.ele.dps) * 100;
      console.log(`| ${r.dauer} s | ${f(c.ele)} | ${f(c.enh)} | ${pct >= 0 ? '+' : ''}${pct.toFixed(1)} % | ${c.ele.rotation} | ${Math.round(c.ele.manaMin)} / ${Math.round(c.enh.manaMin)} |`);
    }
  }
  console.log('\nElementar-Varianten ohne Debuffs:');
  for (const r of rows) console.log(`${r.dauer} s:`, JSON.stringify(r.varianten));
}
