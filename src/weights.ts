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
  spellCrit: 2,
  spellPen: 10,
  expertise: 8,
  spellPower: 60,
  natureSpellPower: 60,
  fireSpellPower: 60,
  weaponDps: 5,
  haste: 5,
};

export interface WeightResult {
  stat: WeightStat;
  delta: number;
  /** DPS pro 1 Punkt */
  dpsPerPoint: number;
  stdErr: number;
  /** Relativ zu 1 AP (Elementar: relativ zu 1 Zauberschaden) */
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

/** DPS je Punkt des Bezugswerts (AP bzw. Zauberschaden), der Wert mit perAp = 1 */
export const refDpsPerPoint = (w: WeightResult[]): number => w.find((r) => r.perAp === 1)?.dpsPerPoint ?? 0;

/** Bezugswert der Gewichte: AP für Verstärkung, Zauberschaden für Elementar */
export const weightRefStat = (p: Profile): WeightStat => (p.spec === 'elemental' ? 'spellPower' : 'ap');

export interface WeightPrecision {
  /** Bis jeder Wert auf ±max(absAp, relAp·Wert) AP genau ist (95 %), höchstens `iterations` */
  target?: { absAp: number; relAp: number; minIter?: number };
  onProgress?: (iterations: number, worstErrAp: number) => void;
}

export interface WeightRun {
  baseDps: number;
  weights: WeightResult[];
  iterations: number;
  /** Anteil der Zeit im Kampf (ohne Trinkpausen und Laufwege), für die Überlebenswerte */
  fightShare: number;
}

export function statWeights(profile: Profile, enc: Encounter, iterations = 3000, seed = 1, prec: WeightPrecision = {}): WeightRun {
  const baseStats = computeStats(profile, enc).stats;
  const refStat = weightRefStat(profile);
  const entries = Object.entries(WEIGHT_DELTAS) as [WeightStat, number][];
  const variants = entries.map(([stat, delta]) => {
    const p = withStat(profile, stat, delta);
    return { stat, delta, p, st: computeStats(p, enc).stats, sum: 0, sumSq: 0 };
  });
  let baseSum = 0;
  let durSum = 0;
  let drinkSum = 0;
  let n = 0;
  const finish = (): WeightResult[] => {
    const res = variants.map((v) => {
      const mean = v.sum / n;
      const sd = Math.sqrt(Math.max(0, v.sumSq / n - mean * mean));
      // Expertise wird pro 1 % (weniger Dodge/Parry) angegeben statt pro Punkt
      const unit = v.stat === 'expertise' ? 1 / COMBAT_CONSTANTS.expertisePerPoint : 1;
      return { stat: v.stat, delta: v.delta, dpsPerPoint: (mean / v.delta) * unit, stdErr: (sd / Math.sqrt(n) / v.delta) * unit, perAp: 0 };
    });
    const ap = res.find((r) => r.stat === refStat)?.dpsPerPoint ?? 1;
    for (const r of res) r.perAp = ap > 0 ? r.dpsPerPoint / ap : 0;
    return res;
  };
  while (n < iterations) {
    const s = seed + n * 7919;
    const r0 = simulateOnce(profile, enc, s, baseStats);
    const base = r0.dps;
    baseSum += base;
    durSum += r0.duration;
    // Trinken und Laufwege zwischen Mobs sind keine Kampfzeit
    drinkSum += (r0.drinkTime ?? 0) + Math.max(0, (enc.chainCount ?? 1) - 1) * (enc.chainCount && enc.chainCount > 1 ? enc.chainGap ?? 4 : 0);
    for (const v of variants) {
      const d = simulateOnce(v.p, enc, s, v.st).dps - base;
      v.sum += d;
      v.sumSq += d * d;
    }
    n++;
    if ((prec.target || prec.onProgress) && n % 250 === 0) {
      const res = finish();
      const ap = res.find((r) => r.stat === refStat)?.dpsPerPoint ?? 1;
      let worst = 0;
      let done = true;
      for (const r of res) {
        const errAp = ap > 0 ? (1.96 * r.stdErr) / ap : Infinity;
        worst = Math.max(worst, errAp);
        if (prec.target && errAp > Math.max(prec.target.absAp, prec.target.relAp * Math.abs(r.perAp))) done = false;
      }
      prec.onProgress?.(n, worst);
      if (prec.target && done && n >= (prec.target.minIter ?? 1000)) break;
    }
  }
  return { baseDps: baseSum / n, weights: finish(), iterations: n, fightShare: durSum > 0 ? Math.max(0.05, 1 - drinkSum / durSum) : 1 };
}
