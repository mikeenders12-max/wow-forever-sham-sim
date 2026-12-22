#!/usr/bin/env node
/**
 * Kommandozeile:
 *   node src/cli.ts <profil.json> [--gegner mob|questen|elite|boss|raidboss] [--diff N]
 *                   [--iter N] [--weights] [--optimize] [--json]
 *   node src/cli.ts --import export.txt > profiles/mein-schamane.json
 */
import { readFileSync } from 'node:fs';
import { makeEncounter, type EncounterPreset } from './encounters.ts';
import { applyGear } from './gear.ts';
import { importExport } from './import.ts';
import { optimizeRotation } from './optimize.ts';
import { simulate } from './sim.ts';
import type { Profile } from './types.ts';
import { statWeights } from './weights.ts';
import { survivalState, weightProfiles } from './survival.ts';
import { weightsAddonProfiles } from './weightExport.ts';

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

const upgradeFile = opt('upgrades', '');
if (upgradeFile) {
  // Gear-Upgrades aus Dungeon-Loot: node src/cli.ts --upgrades export.txt [--gewichte questen|boss]
  //   [--profil p.json --gegner boss] [--level N] [--vorlauf N] [--top N] [--mit-raids] [--ohne-classic] [--json]
  const { LOOT } = await import('./data/loot.ts');
  const up = await import('./upgrades.ts');
  const text = readFileSync(upgradeFile, 'utf8');
  const exp = JSON.parse(text) as { level?: number; race?: string };
  const horde = ['Orc', 'Troll', 'Tauren', 'Undead', 'Scourge'].includes(exp.race ?? '');
  const alliance = ['Dwarf', 'Human', 'NightElf', 'Gnome'].includes(exp.race ?? '');
  let weights = opt('gewichte', 'questen') === 'boss' ? up.WEIGHTS_MIKE_52_BOSS : up.WEIGHTS_MIKE_52_QUESTEN;
  let weightLabel = `Vorgabe „${opt('gewichte', 'questen')}“ (Troll Level 52)`;
  const profFile = opt('profil', '');
  if (profFile) {
    // Weights frisch aus der Sim (dauert etwa eine Minute)
    const p = JSON.parse(readFileSync(profFile, 'utf8')) as Profile;
    const g = opt('gegner', 'questen') as EncounterPreset;
    const e = makeEncounter(g, p.level, Number(opt('diff', '0')));
    weights = up.weightsFromSim(statWeights(p, e, Number(opt('iter', '2000'))).weights);
    weightLabel = `aus der Sim (${profFile}, Gegner ${g})`;
  }
  const level = Number(opt('level', String(exp.level ?? 60)));
  const equipped = up.gearFromExport(exp as never);
  // Waffen und Set-Boni per Sim, mit --profil oder dem importierten Export (samt Sets, Schmuck- und Proc-Effekten)
  const imported = importExport(text);
  const simProf = profFile ? (JSON.parse(readFileSync(profFile, 'utf8')) as Profile) : applyGear(imported.profile, imported.equipped);
  const simKind = (opt('gegner', opt('gewichte', 'questen') === 'boss' ? 'boss' : 'questen')) as EncounterPreset;
  const simEnc = makeEncounter(simKind, simProf.level, Number(opt('diff', simKind === 'boss' ? '3' : '0')));
  const useSim = !flag('ohne-waffen-sim');
  const upOpts = {
    ...(useSim ? { setValue: up.simSetValue(simProf, simEnc, weights) } : {}),
    level,
    lookahead: Number(opt('vorlauf', '0')),
    perSlot: Number(opt('top', '3')),
    includeRaids: flag('mit-raids'),
    includeClassic: !flag('ohne-classic'),
    ...(horde ? { faction: 'horde' as const } : alliance ? { faction: 'alliance' as const } : {}),
  };
  const res = up.suggestUpgrades(equipped, weights, upOpts);
  // Waffen zusätzlich per Sim (Tempo, Stormstrike, Windfury)
  if (useSim) {
    const ws = up.simWeaponUpgrades(equipped, weights, upOpts, simProf, simEnc);
    const i = res.findIndex((s) => s.slot === ws?.slot.slot);
    if (ws && i >= 0) res[i] = { ...ws.slot, current: res[i].current };
  }
  if (flag('json')) {
    console.log(JSON.stringify({ meta: LOOT.meta, weights, level, slots: res }, null, 2));
    process.exit(0);
  }
  const f = (x: number) => x.toFixed(1).replace('.', ',');
  const TAG: Record<string, string> = { forever: '', 'forever-neu': ' [Forever neu]', classic: ' [nur Classic-Daten]', 'forever-unbestätigt': ' [unbestätigt]' };
  console.log(`\nGear-Upgrades aus Dungeon-Loot, Level ${level}${Number(opt('vorlauf', '0')) ? ` (+${opt('vorlauf', '0')} Vorlauf)` : ''}`);
  console.log(`Weights: ${weightLabel}. Werte in AP-Äquivalent.`);
  console.log(`Daten: ${LOOT.meta.quelle}, Stand ${LOOT.meta.datenstand}\n`);
  for (const s of res) {
    const cur = s.current.map((c) => `${c.name} (${f(c.score)})`).join(' / ');
    console.log(`${s.slot}: ${cur}`);
    if (s.upgrades.length === 0) console.log('   – kein Dungeon-Upgrade');
    for (const u of s.upgrades) {
      const w = u.where.slice(0, 2).map((x) => `${x.instance}${x.minLevel > level ? ` (ab ${x.minLevel})` : ''}${x.wing ? ` (${x.wing})` : ''}: ${x.from}${x.chance ? ` ${f(x.chance)} %` : ''}`).join('; ');
      const SUB: Record<string, string> = { cloth: 'Stoff', leather: 'Leder', mail: 'Kette', axe: 'Axt', mace: 'Streitkolben', staff: 'Stab', dagger: 'Dolch', fist: 'Faust' };
      const info = [u.sub ? SUB[u.sub] ?? u.sub : '', u.reqLevel ? `Lvl ${u.reqLevel}` : '', u.weapon ? `${f(u.weapon.dps)} DPS` : ''].filter(Boolean).join(', ');
      console.log(`   +${f(u.gain).padStart(5)}  ${u.name}${info ? ` (${info})` : ''}${TAG[u.source]}  –  ${w}`);
      for (const n of u.notes.slice(0, 3)) console.log(`            · ${n}`);
    }
  }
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
  const unit = profile.spec === 'elemental' ? 'Zauberschaden' : 'AP';
  const w = statWeights(profile, enc, iter);
  out.weights = w;
  if (!flag('json')) {
    console.log(`\nStat Weights (DPS pro Punkt, relativ zu 1 ${unit}):`);
    for (const r of [...w.weights].sort((a, b) => b.perAp - a.perAp)) {
      const label = ({ crit: 'crit 1 %', hit: 'hit 1 %', spellHit: 'spellHit 1 %', spellCrit: 'spellCrit 1 %', expertise: 'expertise 1 %' } as Record<string, string>)[r.stat] ?? r.stat;
      console.log(`  ${label.padEnd(16)} ${fmt(r.dpsPerPoint, 3).padStart(8)} DPS  ±${fmt(r.stdErr * 1.96, 3)}   = ${fmt(r.perAp, 2)} ${unit}`);
    }
  }
  // Ausdauer und Rüstung je Gewichte-Profil (hergeleitet, nicht simuliert)
  const cs = simulate(profile, enc, 1).stats;
  const profiles = weightProfiles(profile, enc, cs, w);
  out.weightProfiles = profiles;
  if (!flag('json')) {
    const st = survivalState(profile, cs);
    console.log(`\nAusdauer und Rüstung je Profil (HP ${Math.round(st.health)}, Rüstung ${Math.round(st.armor)}, Kampfanteil ${fmt(100 * w.fightShare, 0)} %):`);
    for (const p of profiles) {
      const g = (k: string) => fmt(p.weights.find((r) => r.stat === k)?.perAp ?? 0, 2);
      console.log(`  ${p.name.padEnd(12)} Ausdauer = ${g('sta')} ${unit}   Rüstung = ${g('armor')} ${unit}`);
    }
    console.log('\nFür das Addon (/enhsim import):');
    console.log(weightsAddonProfiles(profiles, { baseDps: w.baseDps, level: profile.level, scenario: kind, ppm: profile.weaponProcPpm }));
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
