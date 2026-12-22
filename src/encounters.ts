import { estimateHealth } from './data/mobs.ts';
import type { Encounter, EncounterKind } from './types.ts';

/** Vorlagen für typische Kämpfe. `levelDiff` relativ zum Spieler. */
export type EncounterPreset = EncounterKind | 'raidboss' | 'questen';

/**
 * Trinkrate in Mana/s nach Level (Classic-Getränke: z. B. Morning Glory Dew 2934 Mana in 24 s ab 45).
 * Geschätzt, bitte mit Forever-Getränken prüfen.
 */
export function drinkRate(level: number): number {
  if (level >= 55) return 4410 / 24;
  if (level >= 45) return 2934 / 24;
  if (level >= 35) return 1992 / 24;
  if (level >= 25) return 1344 / 24;
  if (level >= 15) return 835 / 24;
  if (level >= 5) return 436 / 24;
  return 151 / 18;
}

export function makeEncounter(kind: EncounterPreset, playerLevel: number, levelDiff = 0): Encounter {
  if (kind === 'questen') {
    // 10 Mobs am Stück, 4 s Laufweg, am Ende auf volles Mana trinken
    return { ...makeEncounter('mob', playerLevel, levelDiff), chainCount: 10, chainGap: 4, drinkManaPerSec: drinkRate(playerLevel) };
  }
  if (kind === 'raidboss') {
    return {
      kind: 'boss', targetLevel: playerLevel + 3, duration: 180, behind: true, raid: true,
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
