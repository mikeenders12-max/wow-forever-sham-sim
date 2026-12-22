/**
 * Ausdauer und Rüstung als Stat Weights (in AP, bei Elementar in Zauberschaden), getrennt nach Gewichte-Profil.
 *
 * Die DPS-Sim kennt kein Sterben, deshalb werden diese zwei Werte hergeleitet statt simuliert:
 *
 * 1. Questen (Durchsatz): Rüstung senkt den Schaden pro Mob und damit die Esspause.
 *    Pro Mob: Zeit = t · (1 + m · (1 − DR) / h), t = Kampfzeit, m = Mob-DPS ungemindert,
 *    h = Heilung pro Sekunde beim Essen. AP bzw. Zauberschaden verkürzt t (und damit auch den erlittenen Schaden),
 *    Rüstung senkt (1 − DR). Ausdauer ändert den Durchsatz nicht: ein größerer Lebensbalken muss
 *    genauso lange aufgefüllt werden.
 * 2. Überleben (Duell-Gleichwertigkeit): Wer zuerst stirbt, verliert. 1 % mehr effektive HP ist
 *    so viel wert wie 1 % mehr DPS. Gegen Spieler wirkt Rüstung nur auf den physischen Anteil.
 *
 * Profilwert = Questen-Anteil (falls das Szenario Questen/Mobs ist) + s · Überlebens-Anteil.
 * Resilienz wird bewusst nicht berücksichtigt (bis 60 selten, Gegner unbekannt).
 */
import { lerpTable } from './stats.ts';
import type { CharStats } from './stats.ts';
import type { Encounter, Profile } from './types.ts';
import { weightRefStat, type WeightResult, type WeightRun } from './weights.ts';

export interface SurvivalProfile {
  id: string;
  /** Kurzname, auch im Addon */
  name: string;
  /** Wie stark Überleben (Duell-Gleichwertigkeit) zählt, 0..1 */
  s: number;
  /** Questen-Durchsatz (Esspausen) mitrechnen, wenn das Szenario Mobs sind */
  grind: boolean;
  desc: string;
}

export const SURVIVAL_PROFILES: SurvivalProfile[] = [
  { id: 'pve', name: 'PvE', s: 0, grind: true, desc: 'nur Schaden; Rüstung zählt beim Questen über kürzere Esspausen' },
  { id: 'pvpLeveln', name: 'PvP-Leveln', s: 0.2, grind: true, desc: 'Leveln auf dem PvP-Server: wie PvE plus 20 % des Duellwerts von Ausdauer und Rüstung' },
  { id: 'pvp', name: 'PvP-Set', s: 1, grind: false, desc: 'reines PvP: 1 % mehr effektive HP = 1 % mehr DPS' },
];

/** Annahmen, alle als Classic-Schätzung (im Spiel noch nicht gemessen) */
export const SURVIVAL_ASSUMPTIONS = {
  hpPerSta: 10,
  armorPerAgi: 2,
  /** Anteil physischer Gegner im PvP (Krieger, Schurke, Jäger, Verstärker, Paladin) */
  physShare: 0.55,
  /** Mob-DPS ungemindert je Mob-Level (Level 55 ≈ 50 DPS) */
  mobDpsPerLevel: 0.9,
  /** Heilung pro Sekunde durch Essen nach Level (Classic-Essen: 61 HP/18 s … 2148 HP/30 s) */
  foodHps: [[1, 3.4], [15, 11.6], [25, 23], [35, 32], [45, 51.6], [55, 71.6], [60, 71.6]] as [number, number][],
  /** HP ohne Ausdauer (HP − 10 · Ausdauer), falls kein Export: Troll-Exports 52 und 55, sonst geschätzt */
  baseHealth: [[1, -160], [52, 1220], [55, 1405], [60, 1715]] as [number, number][],
};

/** Armor-Konstante des Angreifers (Classic): Reduktion = A / (A + K) */
function armorK(attackerLevel: number): number {
  return 400 + 85 * Math.min(attackerLevel, 60);
}

export interface SurvivalState { health: number; armor: number }

export function survivalState(profile: Profile, stats: Pick<CharStats, 'sta' | 'agi'>): SurvivalState {
  const A = SURVIVAL_ASSUMPTIONS;
  const baseHealth = profile.survival?.baseHealth ?? lerpTable(A.baseHealth, profile.level);
  const health = Math.max(1, baseHealth + A.hpPerSta * stats.sta);
  const armor = Math.max(0, (profile.gear.armor ?? 0) + A.armorPerAgi * stats.agi + (profile.survival?.extraArmor ?? 0));
  return { health, armor };
}

export interface SurvivalWeights { sta: number; armor: number }

/**
 * Ausdauer und Rüstung für ein Profil, in Einheiten des Bezugswerts (AP, bei Elementar Zauberschaden).
 * `run`: Ergebnis der Stat Weights (Basis-DPS, DPS je Punkt des Bezugswerts, Kampfanteil ohne Trinken).
 */
export function survivalWeights(profile: Profile, enc: Encounter, st: SurvivalState, run: Pick<WeightRun, 'baseDps' | 'fightShare'> & { dpsPerRef: number }, sp: SurvivalProfile): SurvivalWeights {
  const A = SURVIVAL_ASSUMPTIONS;
  // Relativer Gewinn an Kampftempo je Punkt des Bezugswerts (Trinkpausen herausgerechnet)
  const f = run.baseDps > 0 && run.dpsPerRef > 0 ? run.dpsPerRef / run.baseDps / Math.max(0.05, run.fightShare) : 0;
  if (f <= 0) return { sta: 0, armor: 0 };

  let armor = 0;
  let sta = 0;
  // 1. Questen-Durchsatz: nur wenn Mobs dich angreifen (kein Boss/Raid, dort heilt jemand anders)
  if (sp.grind && enc.targetAttacksYou && enc.kind !== 'boss' && !enc.raid) {
    const K = armorK(enc.targetLevel);
    const dr = st.armor / (st.armor + K);
    const m = A.mobDpsPerLevel * enc.targetLevel * (enc.kind === 'elite' ? 2 : 1);
    const h = lerpTable(A.foodHps, profile.level);
    armor += ((m / h) * K) / (st.armor + K) ** 2 / ((1 + (m * (1 - dr)) / h) * f);
  }
  // 2. Überleben gegen Spieler gleichen Levels
  if (sp.s > 0) {
    const K = armorK(profile.level);
    const p = A.physShare;
    const taken = (p * K) / (st.armor + K) + (1 - p);
    const dEhpPerArmor = (p * K) / (st.armor + K) ** 2 / taken;
    armor += (sp.s * dEhpPerArmor) / f;
    sta += (sp.s * (A.hpPerSta / st.health)) / f;
  }
  return { sta, armor };
}

export interface WeightProfile { id: string; name: string; desc: string; weights: WeightResult[] }

/** DPS-Weights plus Ausdauer/Rüstung je Gewichte-Profil */
export function weightProfiles(profile: Profile, enc: Encounter, stats: Pick<CharStats, 'sta' | 'agi'>, run: WeightRun): WeightProfile[] {
  const ref = weightRefStat(profile);
  const dpsPerRef = run.weights.find((r) => r.stat === ref)?.dpsPerPoint ?? 0;
  const st = survivalState(profile, stats);
  const dps = run.weights.filter((r) => r.stat !== 'sta' && r.stat !== 'armor');
  return SURVIVAL_PROFILES.map((sp) => {
    const sw = survivalWeights(profile, enc, st, { baseDps: run.baseDps, fightShare: run.fightShare, dpsPerRef }, sp);
    const row = (stat: 'sta' | 'armor', perAp: number): WeightResult => ({ stat, delta: 0, dpsPerPoint: perAp * dpsPerRef, stdErr: 0, perAp });
    return { id: sp.id, name: sp.name, desc: sp.desc, weights: [...dps, row('sta', sw.sta), row('armor', sw.armor)] };
  });
}
