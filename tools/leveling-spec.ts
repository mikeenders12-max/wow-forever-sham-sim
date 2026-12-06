/**
 * Leveln: Elementar gegen Verstärkung beim Questen mit Mikes Export (eigenes Gear, Taschen und Bank).
 * node tools/leveling-spec.ts <export.json> [--iter 1500]
 */
import fs from 'node:fs';
import { importExport } from '../src/import.ts';
import { applyGear, optimizeGear, type Equipped } from '../src/gear.ts';
import { makeEncounter, type EncounterPreset } from '../src/encounters.ts';
import { simulate } from '../src/sim.ts';
import { ELE_DEFAULT_TALENTS } from '../src/elemental.ts';
import type { EleOptions, Profile } from '../src/types.ts';

const args = process.argv.slice(2);
const file = args[0];
const iter = Number(args[args.indexOf('--iter') + 1]) || 1500;
const r = importExport(fs.readFileSync(file, 'utf8'));
const base = r.profile;

function enhProfile(level: number): Profile {
  const p: Profile = structuredClone(base);
  p.level = level;
  p.spec = 'enhancement';
  p.buffs = ['strengthOfEarth', 'manaSpring'];
  p.consumables = [];
  // Neue Punkte ab 55 in Ancestral Knowledge
  const extra = level - base.level;
  if (extra > 0) p.talents.ancestralKnowledge = Math.min(5, (p.talents.ancestralKnowledge ?? 0) + extra);
  if (level > base.level) { delete p.knownRanks?.lightningBolt; delete p.knownRanks?.chainLightning; }
  return p;
}
function eleProfile(level: number): Profile {
  const p = enhProfile(level);
  p.spec = 'elemental';
  p.talents = { ...ELE_DEFAULT_TALENTS };
  const extra = Math.max(0, level - 9 + (base.bonusTalentPoints ?? 0) - 51);
  if (extra) p.talents.reverberation = Math.min(5, extra);
  p.buffs = ['manaSpring'];
  p.pullWithLightningBolt = false;
  return p;
}

const ELE_VARIANTS: EleOptions[] = [
  {}, { searingTotem: false }, { clMinMana: 0.5 }, { clMinMana: 1 }, { clMinMana: 1, searingTotem: false },
  { clMinMana: 1, searingTotem: false, flameShock: false }, { clMinMana: 0.5, searingTotem: false },
];

function run1(p: Profile, eq: Equipped, preset: EncounterPreset, level: number) {
  const enc = makeEncounter(preset, level, 0);
  const s = simulate(applyGear(p, eq), enc, preset === 'questen' ? Math.round(iter / 3) : iter, 1);
  const chain = enc.chainCount ?? 1;
  return { dps: s.dps, err: 1.96 * s.dpsStdErr, mobsPerHour: (chain * 3600) / s.avgDuration, drink: s.drinkAvg, dur: s.avgDuration, manaMin: s.manaMinAvg, variant: '' };
}
/** Elementar: beste Rotationsvariante je Szenario */
function run(p: Profile, eq: Equipped, preset: EncounterPreset, level: number) {
  if (p.spec !== 'elemental') return run1(p, eq, preset, level);
  let best: ReturnType<typeof run1> | undefined;
  for (const v of ELE_VARIANTS) {
    const r = run1({ ...p, ele: v }, eq, preset, level);
    if (!best || r.dps > best.dps) best = { ...r, variant: JSON.stringify(v) };
  }
  return best!;
}

const out: Record<string, unknown>[] = [];
for (const level of [55, 58, 60]) {
  const enh = enhProfile(level);
  const ele = eleProfile(level);
  const qEnc = makeEncounter('questen', level, 0);
  const optOpts = { iter: 120, finalIter: 400 };
  const enhOpt = optimizeGear(enh, r.equipped, r.bagItems, qEnc, optOpts).equipped;
  const eleOpt = optimizeGear(ele, r.equipped, r.bagItems, qEnc, optOpts).equipped;
  for (const preset of ['questen', 'elite', 'boss'] as EncounterPreset[]) {
    const rows = {
      'Enh, jetziges Gear': run(enh, r.equipped, preset, level),
      'Enh, bestes Gear aus Taschen': run(enh, enhOpt, preset, level),
      'Ele, jetziges Gear': run(ele, r.equipped, preset, level),
      'Ele, bestes Gear aus Taschen': run(ele, eleOpt, preset, level),
    };
    for (const [name, v] of Object.entries(rows)) {
      out.push({ level, preset, name, ...v });
      console.log(level, preset.padEnd(8), name.padEnd(30), v.dps.toFixed(1).padStart(7), '±', v.err.toFixed(1), preset === 'questen' ? `${v.mobsPerHour.toFixed(0)} Mobs/h, Trinken ${v.drink.toFixed(0)} s/10` : `${v.dur.toFixed(0)} s, Mana min ${v.manaMin.toFixed(0)}`, v.variant);
    }
  }
  const diff = Object.entries(eleOpt).filter(([s, it]) => it?.key !== r.equipped[s as keyof Equipped]?.key).map(([s, it]) => `${s}: ${it?.name}`);
  console.log(level, 'Ele-Gear-Wechsel:', diff.join('; '));
  const diffE = Object.entries(enhOpt).filter(([s, it]) => it?.key !== r.equipped[s as keyof Equipped]?.key).map(([s, it]) => `${s}: ${it?.name}`);
  console.log(level, 'Enh-Gear-Wechsel:', diffE.join('; '));
}
if (args.includes('--json')) fs.writeFileSync('/tmp/leveling.json', JSON.stringify(out, null, 1));
