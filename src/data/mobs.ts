/** Gegnerwerte nach Level. Ohne echte Forever-Daten sind das Näherungen an Classic. */
import type { EncounterKind, Meta } from '../types.ts';

export const MOB_META: Meta = {
  status: 'geschätzt',
  quelle: 'Näherung an Classic-Mobs; per Kampflog kalibrieren',
};

/** Geschätzte Rüstung eines Gegners. */
export function estimateArmor(level: number, kind: EncounterKind): number {
  if (kind === 'boss' && level >= 62) return 3731; // klassischer Raidboss-Wert
  const base = 30 * level + 0.4 * level * level;
  return Math.round(kind === 'elite' ? base * 1.1 : base);
}

/** Geschätzte Lebenspunkte eines normalen Mobs; Elite x3. */
export function estimateHealth(level: number, kind: EncounterKind): number {
  const base = 42 + 13 * level + 0.8 * level * level;
  if (kind === 'elite') return Math.round(base * 3);
  if (kind === 'boss') return Math.round(base * 15);
  return Math.round(base);
}
