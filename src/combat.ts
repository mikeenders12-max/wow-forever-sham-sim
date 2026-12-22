/**
 * Kampfformeln (Treffertabelle, Rüstung, Zaubertreffer).
 * Basis: Classic 1.12. Forever ersetzt Waffenskill durch Expertise; das ist hier als
 * Dodge/Parry-Reduktion modelliert (Annahme, siehe COMBAT_CONSTANTS.expertisePerPoint).
 */
import { COMBAT_CONSTANTS as C } from './data/shaman.ts';

export interface AttackTable {
  miss: number;
  dodge: number;
  parry: number;
  glance: number;
  crit: number;
  /** Mittlerer Schadensfaktor eines Streifschlags */
  glanceFactor: number;
}

export type AttackResult = 'miss' | 'dodge' | 'parry' | 'glance' | 'crit' | 'hit';

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/**
 * Wahrscheinlichkeiten (0..1) für einen Nahkampfangriff.
 * white = automatischer Schlag (kann streifen), sonst Fähigkeit (eigener Wurf für Crit).
 */
export function attackTable(opts: {
  attackerLevel: number;
  targetLevel: number;
  hitPct: number;
  critPct: number;
  /** Krit aus Grundwert und Beweglichkeit; der Rest (Talente, Items, Buffs) ist „Aura-Krit“ */
  critBasePct?: number;
  expertise: number;
  behind: boolean;
  white: boolean;
}): AttackTable {
  const skill = opts.attackerLevel * 5;
  const def = opts.targetLevel * 5;
  const d = def - skill; // >0: Gegner höher
  const expRed = (opts.expertise * C.expertisePerPoint) / 100;

  let baseMiss = d > 10 ? 0.05 + d * 0.002 : 0.05 + d * 0.001;
  // Classic: bei mehr als 10 Skill Unterschied frisst der Gegner das erste Prozent Hit
  const hit = Math.max(0, opts.hitPct / 100 - (d > 10 ? 0.01 : 0));
  const miss = clamp(baseMiss - hit, 0, 1);
  const dodge = clamp(0.05 + d * 0.001 - expRed, 0, 1);
  // Parry ab mehr als 10 Skill Unterschied 0,6 % je Punkt (Boss +3: 14 %), wie in wowsims/forever
  const parry = opts.behind ? 0 : clamp((d > 10 ? 0.05 + d * 0.006 : 0.05 + d * 0.001) - expRed, 0, 1);
  const glance = opts.white ? clamp(0.10 + d * 0.02, 0, 0.4) : 0;
  const glanceLow = clamp(1.3 - 0.05 * d, 0.01, 0.91);
  const glanceHigh = clamp(1.2 - 0.03 * d, 0.2, 0.99);
  const glanceFactor = (glanceLow + glanceHigh) / 2;
  // Krit-Unterdrückung: 0,2 % je Skillpunkt, ab 3 Level Unterschied zusätzlich bis zu 1,8 % vom Aura-Krit
  // (wowsims/forever, EV-0090: gegen +1/+2 keine Aura-Unterdrückung)
  const auraCrit = Math.max(0, opts.critPct - (opts.critBasePct ?? opts.critPct));
  const critSupp = (d > 0 ? d * 0.002 : 0) + (opts.targetLevel - opts.attackerLevel >= 3 ? Math.min(auraCrit, 1.8) / 100 : 0);
  const crit = clamp(opts.critPct / 100 - critSupp, 0, 1);
  return { miss, dodge, parry, glance, crit, glanceFactor };
}

/** Würfelt das Ergebnis eines Angriffs mit einer Zufallszahl r in [0,1). */
export function rollAttack(t: AttackTable, r: number, white: boolean, r2: number): AttackResult {
  let acc = t.miss;
  if (r < acc) return 'miss';
  acc += t.dodge;
  if (r < acc) return 'dodge';
  acc += t.parry;
  if (r < acc) return 'parry';
  if (white) {
    // Ein-Wurf-Tabelle: Glancing vor Crit, Crit wird ggf. von oben verdrängt
    acc += t.glance;
    if (r < acc) return 'glance';
    acc += t.crit;
    if (r < acc) return 'crit';
    return 'hit';
  }
  // Fähigkeiten: Classic nutzt für Spezialangriffe einen zweiten Wurf für Crit
  return r2 < t.crit ? 'crit' : 'hit';
}

/**
 * Schadensreduktion durch Rüstung (0..0.75).
 * Classic 1.12: Rüstung / (Rüstung + 400 + 85 · Angreiferlevel), auch auf Level 60 (= 5500).
 * Die Formel 467,5 · Level − 22167,5 (5882,5 auf 60) gilt erst ab TBC für Level über 59.
 */
export function armorReduction(armor: number, attackerLevel: number): number {
  const k = attackerLevel <= 60 ? 400 + 85 * attackerLevel : 467.5 * attackerLevel - 22167.5;
  return clamp(armor / (armor + k), 0, 0.75);
}

/** Trefferchance von Zaubern gegen ein Ziel. */
export function spellHitChance(attackerLevel: number, targetLevel: number, spellHitPct: number): number {
  const d = targetLevel - attackerLevel;
  let miss: number;
  if (d <= 2) miss = Math.max(0.01, 0.04 + d * 0.01);
  else miss = 0.06 + (d - 2) * 0.11;
  return clamp(1 - miss + spellHitPct / 100, 0, 0.99);
}

/**
 * Mittlere Schadensminderung von Zaubern durch die Level-Resistenz eines höheren Ziels (Classic):
 * 8 Resistenz je Level Unterschied, Ø Minderung = 0,75 · R / (5 · Angreiferlevel). Boss +3 auf 60: 24 -> 6 %.
 * Gilt für Direktschaden (keine DoT-Ticks); gleichstufige und niedrigere Mobs: 0.
 * resistanceReduction: Senkung der Resistenz (Forever-Curse of the Elements: -75 auf alle Schulen).
 * spellPen: Zauberdurchschlag. Über die Resistenz hinaus gibt er Bonusschaden (negative Minderung):
 * x / (x + 8 · Level + 19), unter 1 % nichts (wowsims/forever, EV-0142).
 */
export function levelResistReduction(attackerLevel: number, targetLevel: number, resistanceReduction = 0, spellPen = 0): number {
  const r = Math.max(0, 8 * (targetLevel - attackerLevel) - resistanceReduction) - spellPen;
  if (r < 0) {
    const bonus = -r / (-r + 8 * attackerLevel + 19);
    return bonus < 0.01 ? 0 : -bonus;
  }
  return clamp((0.75 * r) / (5 * Math.max(1, attackerLevel)), 0, 0.75);
}
