/**
 * Rechenaufträge der Oberfläche. Laufen im Web Worker (worker.ts) oder, falls der Browser
 * keinen Worker erlaubt, direkt im Hauptthread.
 */
import { optimizeGear, type Equipped, type GearItem } from '../gear.ts';
import { optimizeRotation } from '../optimize.ts';
import { simulate } from '../sim.ts';
import type { Encounter, Profile, Stats } from '../types.ts';
import { statWeights } from '../weights.ts';

export type Job =
  | { type: 'sim'; profile: Profile; enc: Encounter; iter: number }
  | { type: 'weights'; profile: Profile; enc: Encounter; iter: number }
  | { type: 'rotation'; profile: Profile; enc: Encounter; iter: number }
  | { type: 'gear'; profile: Profile; enc: Encounter; iter: number; equipped: Equipped; pool: GearItem[]; extra: Partial<Stats> };

export function runJob(job: Job, progress: (note: string) => void): unknown {
  switch (job.type) {
    case 'sim':
      return simulate(job.profile, job.enc, job.iter);
    case 'weights':
      return statWeights(job.profile, job.enc, job.iter);
    case 'rotation':
      return optimizeRotation(job.profile, job.enc, { quickIter: Math.max(200, Math.round(job.iter / 5)), finalIter: job.iter, keep: 5, maxRounds: 12 });
    case 'gear':
      return optimizeGear(job.profile, job.equipped, job.pool, job.enc, {
        iter: Math.max(200, Math.round(job.iter / 4)),
        finalIter: job.iter,
        extra: job.extra,
        onProgress: (n, note) => progress(`${n} Kombinationen geprüft${note ? `, ${note}` : ''}`),
      });
  }
}
