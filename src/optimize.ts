/**
 * Rotationsoptimierer: probiert Reihenfolgen der verfügbaren Fähigkeiten durch
 * (Cooldowns ohne GCD stehen immer vorne) und behält die mit dem höchsten DPS.
 * Zweistufig: viele Kandidaten mit wenigen Iterationen, die besten mit vielen.
 */
import { availableAbilities, simulate, type AbilityId } from './sim.ts';
import type { Encounter, Profile } from './types.ts';

const OFF_GCD: AbilityId[] = ['rageOfTheFarseer', 'bloodFury', 'berserking'];

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  const out: T[][] = [];
  items.forEach((x, i) => {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const p of permutations(rest)) out.push([x, ...p]);
  });
  return out;
}

function subsets<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let m = 1; m < 1 << items.length; m++) out.push(items.filter((_, i) => m & (1 << i)));
  return out;
}

export interface RotationCandidate {
  rotation: AbilityId[];
  dps: number;
  stdErr: number;
}

export function optimizeRotation(profile: Profile, enc: Encounter, opts = { quickIter: 150, finalIter: 2000, keep: 8, maxCandidates: 4000 }): RotationCandidate[] {
  const avail = availableAbilities(profile, enc);
  const offGcd = avail.filter((a) => OFF_GCD.includes(a));
  const onGcd = avail.filter((a) => !OFF_GCD.includes(a));

  const seen = new Set<string>();
  const candidates: AbilityId[][] = [[...offGcd]]; // nur Auto-Attack (+ Cooldowns)
  for (const sub of subsets(onGcd)) {
    // earthShockSS ist nur sinnvoll, wenn Stormstrike vorkommt
    if (sub.includes('earthShockSS') && !sub.includes('stormstrike')) continue;
    if (sub.includes('fireNova') && !sub.includes('searingTotem')) continue;
    for (const perm of permutations(sub)) {
      // Variante „ES nur mit SS-Buff“ hinter normalem ES ist wirkungslos
      const es = perm.indexOf('earthShock');
      const ess = perm.indexOf('earthShockSS');
      if (es >= 0 && ess > es) continue;
      const key = perm.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push([...offGcd, ...perm]);
      if (candidates.length >= opts.maxCandidates) break;
    }
    if (candidates.length >= opts.maxCandidates) break;
  }

  const quick = candidates.map((rotation) => {
    const r = simulate({ ...profile, rotation }, enc, opts.quickIter, 99);
    return { rotation, dps: r.dps, stdErr: r.dpsStdErr };
  });
  quick.sort((a, b) => b.dps - a.dps);

  const final = quick.slice(0, opts.keep).map(({ rotation }) => {
    const r = simulate({ ...profile, rotation }, enc, opts.finalIter, 12345);
    return { rotation, dps: r.dps, stdErr: r.dpsStdErr };
  });
  final.sort((a, b) => b.dps - a.dps);
  return final;
}
