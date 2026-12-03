import { estimateHealth } from './data/mobs.ts';
import type { Encounter, EncounterKind } from './types.ts';

/** Vorlagen für typische Kämpfe. `levelDiff` relativ zum Spieler. */
export function makeEncounter(kind: EncounterKind | 'raidboss', playerLevel: number, levelDiff = 0): Encounter {
  if (kind === 'raidboss') {
    return {
      kind: 'boss', targetLevel: playerLevel + 3, duration: 180, behind: true,
      targetAttacksYou: false, targetSwingSpeed: 2.0, targetHitChance: 0.8,
    };
  }
  const targetLevel = Math.max(1, playerLevel + levelDiff);
  return {
    kind,
    targetLevel,
    targetHealth: estimateHealth(targetLevel, kind),
    duration: kind === 'mob' ? 60 : 180,
    behind: false, // beim Leveln tankst du den Mob selbst
    targetAttacksYou: true,
    targetSwingSpeed: 2.0,
    targetHitChance: 0.85,
  };
}
