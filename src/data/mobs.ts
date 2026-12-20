/**
 * Gegnerwerte nach Level.
 * Level 56-61 aus Mikes Kampflog (2026-12-20, Hyjal, erweitertes Kampflog mit Ziel-Rüstung und -Leben).
 * Darunter die alte Classic-Näherung, so skaliert, dass sie bei 56 an die gemessenen Werte anschließt.
 */
import type { EncounterKind, Meta } from '../types.ts';

export const MOB_META: Meta = {
  status: 'bestätigt',
  quelle: 'Ab Level 56 Kampflog 2026-12-20 (darunter geschätzt): Rüstung 56-61 (3348/3402/3457/3512/-/3622), Leben normaler Mobs 56/57 (4694/4886); unter 56 Classic-Näherung angepasst',
};

/** Gemessene Rüstung „normaler“ Nahkampf-Mobs (Level 56, 57, 58, 59, 61), +54,8 je Level. Caster-Mobs haben ca. 51 %. */
const ARMOR_56 = 3348;
const ARMOR_PER_LEVEL_HIGH = 54.8;
/** Gemessenes Leben normaler Mobs auf 56 und 57 */
const HEALTH_56 = 4694;
const HEALTH_PER_LEVEL_HIGH = 200;

const oldArmor = (level: number) => 30 * level + 0.4 * level * level;
const oldHealth = (level: number) => 42 + 13 * level + 0.8 * level * level;

/** Geschätzte Rüstung eines Gegners (Elite +10 %, geschätzt). */
export function estimateArmor(level: number, kind: EncounterKind): number {
  // Ab 56 gemessen; die Gerade trifft auf 63 genau den klassischen Raidboss-Wert 3731
  const base = level >= 56 ? ARMOR_56 + ARMOR_PER_LEVEL_HIGH * (level - 56) : oldArmor(level) * (ARMOR_56 / oldArmor(56));
  if (kind === 'boss') return Math.round(base);
  return Math.round(kind === 'elite' ? base * 1.1 : base);
}

/** Geschätzte Lebenspunkte eines normalen Mobs; Elite x3. */
export function estimateHealth(level: number, kind: EncounterKind): number {
  const base = level >= 56 ? HEALTH_56 + HEALTH_PER_LEVEL_HIGH * (level - 56) : oldHealth(level) * (HEALTH_56 / oldHealth(56));
  if (kind === 'elite') return Math.round(base * 3);
  if (kind === 'boss') return Math.round(base * 15);
  return Math.round(base);
}
