/**
 * Rechenaufträge der Oberfläche. Laufen im Web Worker (worker.ts) oder, falls der Browser
 * keinen Worker erlaubt, direkt im Hauptthread.
 * `max`: Maximal-Genauigkeit, gerechnet bis der 95-%-Fehler unter dem Ziel liegt.
 */
import { optimizeGear, type Equipped, type GearItem } from '../gear.ts';
import { optimizeRotation } from '../optimize.ts';
import { simulate } from '../sim.ts';
import type { Encounter, Profile, Stats } from '../types.ts';
import { statWeights } from '../weights.ts';

/** Ziel: DPS auf ±0,05 % genau (95 %) */
export const MAX_REL_ERR = 0.0005;
export const MAX_SIM_ITER = 250_000;
/** Stat Weights: jeder Wert auf ±0,05 AP oder ±1 % genau */
export const MAX_WEIGHT = { absAp: 0.05, relAp: 0.01, minIter: 2000 };
export const MAX_WEIGHT_ITER = 60_000;

interface Base { profile: Profile; enc: Encounter; iter: number; max?: boolean }
export type Job =
  | ({ type: 'sim' } & Base)
  | ({ type: 'weights' } & Base)
  | ({ type: 'rotation' } & Base)
  | ({ type: 'gear'; equipped: Equipped; pool: GearItem[]; extra: Partial<Stats> } & Base);

const pct = (x: number) => `±${(x * 100).toFixed(3).replace('.', ',')} %`;
const n0 = (x: number) => x.toLocaleString('de-DE');

export function runJob(job: Job, progress: (note: string) => void): unknown {
  switch (job.type) {
    case 'sim':
      return job.max
        ? simulate(job.profile, job.enc, MAX_SIM_ITER, 1, {
          targetRelErr: MAX_REL_ERR,
          onProgress: (n, rel) => { if (n % 2000 === 0) progress(`${n0(n)} Durchläufe, ${pct(rel)}`); },
        })
        : simulate(job.profile, job.enc, job.iter);
    case 'weights':
      return job.max
        ? statWeights(job.profile, job.enc, MAX_WEIGHT_ITER, 1, {
          target: MAX_WEIGHT,
          onProgress: (n, worst) => progress(`${n0(n)} Durchläufe je Wert, ungenauester Wert ±${worst.toFixed(2).replace('.', ',')} AP (Ziel ±0,05 AP oder 1 %)`),
        })
        : statWeights(job.profile, job.enc, job.iter, 1, { onProgress: (n) => { if (n % 1000 === 0) progress(`${n0(n)} von ${n0(job.iter)} Durchläufen`); } });
    case 'rotation':
      return optimizeRotation(job.profile, job.enc, job.max
        ? { quickIter: 2000, finalIter: 40_000, keep: 5, maxRounds: 12 }
        : { quickIter: Math.max(200, Math.round(job.iter / 5)), finalIter: job.iter, keep: 5, maxRounds: 12 });
    case 'gear':
      return optimizeGear(job.profile, job.equipped, job.pool, job.enc, {
        iter: job.max ? 1500 : Math.max(200, Math.round(job.iter / 4)),
        finalIter: job.max ? MAX_SIM_ITER : job.iter,
        targetRelErr: job.max ? MAX_REL_ERR : undefined,
        extra: job.extra,
        onProgress: (n, note) => progress(`${n} Kombinationen geprüft${note ? `, ${note}` : ''}`),
      });
  }
}
