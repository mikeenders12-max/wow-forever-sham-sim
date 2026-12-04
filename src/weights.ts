/**
 * Stat Weights: Für jeden Wert wird mit +delta simuliert und die DPS-Differenz zur Basis
 * gemessen. Basis und Variante nutzen dieselben Zufallszahlen (gleiche Seeds), dadurch
 * hebt sich das meiste Rauschen auf.
 */
import { COMBAT_CONSTANTS } from './data/shaman.ts';
import { computeStats } from './stats.ts';
import { simulateOnce } from './sim.ts';
import type { Encounter, Profile, Stats } from './types.ts';

export type WeightStat = keyof Stats | 'weaponDps';

/**
 * Große Schritte, damit das Rauschen relativ klein bleibt. Bei kurzen Mob-Kämpfen ist der
 * DPS „gestuft“ (ein Schlag mehr oder weniger bis zum Kill), kleine Schritte gehen darin unter.
 */
export const WEIGHT_DELTAS: Partial<Record<WeightStat, number>> = {
  str: 50,
  agi: 50,
  int: 50,
  spi: 50,
  mp5: 10,
  ap: 100,
  crit: 2,
  hit: 2,
  spellHit: 2,
  expertise: 8,
  spellPower: 60,
  natureSpellPower: 60,
  fireSpellPower: 60,
  weaponDps: 5,
};

export interface WeightResult {
  stat: WeightStat;
  delta: number;
  /** DPS pro 1 Punkt */
  dpsPerPoint: number;
  stdErr: number;
  /** Relativ zu 1 AP */
  perAp: number;
}

function withStat(profile: Profile, stat: WeightStat, delta: number): Profile {
  if (stat === 'weaponDps') {
    const add = delta * profile.weapon.speed;
    return { ...profile, weapon: { ...profile.weapon, min: profile.weapon.min + add, max: profile.weapon.max + add } };
  }
  const gear = { ...profile.gear };
  gear[stat] = (gear[stat] ?? 0) + delta;
  return { ...profile, gear };
}

export function statWeights(profile: Profile, enc: Encounter, iterations = 3000, seed = 1): { baseDps: number; weights: WeightResult[] } {
  const baseStats = computeStats(profile).stats;
  const base: number[] = [];
  for (let i = 0; i < iterations; i++) base.push(simulateOnce(profile, enc, seed + i * 7919, baseStats).dps);
  const baseDps = base.reduce((a, b) => a + b, 0) / iterations;

  const results: WeightResult[] = [];
  for (const [stat, delta] of Object.entries(WEIGHT_DELTAS) as [WeightStat, number][]) {
    const p = withStat(profile, stat, delta);
    const st = computeStats(p).stats;
    let sum = 0;
    let sumSq = 0;
    for (let i = 0; i < iterations; i++) {
      const d = simulateOnce(p, enc, seed + i * 7919, st).dps - base[i];
      sum += d;
      sumSq += d * d;
    }
    const mean = sum / iterations;
    const sd = Math.sqrt(Math.max(0, sumSq / iterations - mean * mean));
    // Expertise wird pro 1 % (weniger Dodge/Parry) angegeben statt pro Punkt
    const unit = stat === 'expertise' ? 1 / COMBAT_CONSTANTS.expertisePerPoint : 1;
    results.push({ stat, delta, dpsPerPoint: (mean / delta) * unit, stdErr: (sd / Math.sqrt(iterations) / delta) * unit, perAp: 0 });
  }
  const ap = results.find((r) => r.stat === 'ap')?.dpsPerPoint ?? 1;
  for (const r of results) r.perAp = ap > 0 ? r.dpsPerPoint / ap : 0;
  return { baseDps, weights: results };
}
