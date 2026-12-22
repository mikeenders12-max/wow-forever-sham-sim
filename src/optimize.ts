/**
 * Rotationsoptimierer: lokale Suche über Prioritätslisten der verfügbaren Fähigkeiten.
 * Start mit der Standardrotation, dann wird wiederholt jede Fähigkeit verschoben, entfernt
 * oder hinzugefügt; Verbesserungen werden übernommen. Cooldowns ohne GCD stehen immer vorne.
 * Bewertet wird mit festen Seeds (gleiche Zufallszahlen für alle Kandidaten).
 */
import { availableAbilities, DEFAULT_ROTATION, simulate, type AbilityId } from './sim.ts';
import type { Encounter, Profile } from './types.ts';

const OFF_GCD: AbilityId[] = ['rageOfTheFarseer', 'bloodFury', 'berserking'];
const MAELSTROM: AbilityId[] = ['maelstromBolt5', 'maelstromBolt4', 'maelstromBolt3'];

export interface RotationCandidate {
  rotation: AbilityId[];
  dps: number;
  stdErr: number;
}

/** Ungültige oder sinnlose Kombinationen aussortieren. */
function valid(rot: AbilityId[]): boolean {
  if (rot.filter((a) => MAELSTROM.includes(a)).length > 1) return false;
  if (rot.includes('earthShockSS') && !rot.includes('stormstrike')) return false;
  if (rot.includes('fireNova') && !rot.includes('searingTotem')) return false;
  const es = rot.indexOf('earthShock');
  const ess = rot.indexOf('earthShockSS');
  if (es >= 0 && ess > es) return false; // „ES nur mit Buff“ hinter normalem ES wirkt nie
  return true;
}

function neighbours(rot: AbilityId[], pool: AbilityId[]): AbilityId[][] {
  const out: AbilityId[][] = [];
  for (let i = 0; i < rot.length; i++) {
    // entfernen
    out.push([...rot.slice(0, i), ...rot.slice(i + 1)]);
    // verschieben
    for (let j = 0; j < rot.length; j++) {
      if (i === j) continue;
      const r = [...rot];
      const [x] = r.splice(i, 1);
      r.splice(j, 0, x);
      out.push(r);
    }
  }
  // hinzufügen
  for (const a of pool) {
    if (rot.includes(a)) continue;
    for (let j = 0; j <= rot.length; j++) out.push([...rot.slice(0, j), a, ...rot.slice(j)]);
  }
  // Maelstrom-Schwelle tauschen
  for (const m of MAELSTROM) {
    const i = rot.findIndex((a) => MAELSTROM.includes(a));
    if (i >= 0 && rot[i] !== m) {
      const r = [...rot];
      r[i] = m;
      out.push(r);
    }
  }
  return out.filter(valid);
}

export function optimizeRotation(
  profile: Profile,
  enc: Encounter,
  opts = { quickIter: 400, finalIter: 3000, keep: 5, maxRounds: 12 },
): RotationCandidate[] {
  const avail = availableAbilities(profile, enc);
  const offGcd = avail.filter((a) => OFF_GCD.includes(a));
  const pool = avail.filter((a) => !OFF_GCD.includes(a));

  const evalRot = (rot: AbilityId[]) => simulate({ ...profile, rotation: [...offGcd, ...rot] }, enc, opts.quickIter, 99).dps;
  const seen = new Map<string, number>();
  const score = (rot: AbilityId[]) => {
    const k = rot.join(',');
    if (!seen.has(k)) seen.set(k, evalRot(rot));
    return seen.get(k)!;
  };

  let best = DEFAULT_ROTATION.filter((a) => pool.includes(a));
  let bestDps = score(best);
  for (let round = 0; round < opts.maxRounds; round++) {
    let improved = false;
    for (const n of neighbours(best, pool)) {
      const d = score(n);
      if (d > bestDps + 1e-9) {
        best = n;
        bestDps = d;
        improved = true;
      }
    }
    if (!improved) break;
  }

  const top = [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, opts.keep);
  const final = top.map(([k]) => {
    const rot = (k ? k.split(',') : []) as AbilityId[];
    const r = simulate({ ...profile, rotation: [...offGcd, ...rot] }, enc, opts.finalIter, 12345);
    return { rotation: [...offGcd, ...rot], dps: r.dps, stdErr: r.dpsStdErr };
  });
  final.sort((a, b) => b.dps - a.dps);
  return final;
}
