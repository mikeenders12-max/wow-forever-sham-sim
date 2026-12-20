/**
 * Zauberdaten aus den Forever-Spieldaten (über wowsims/forever, siehe spellDb.json → meta).
 * Neu erzeugen mit: node tools/build-spell-data.ts <pfad/zu/wowsims-forever>
 *
 * Wichtig: Die Tooltips im Spiel zeigen den Schaden INKLUSIVE Zauberschaden-Bonus. Beispiel Mikes Export
 * Level 52 (76 Zauberschaden = 30 % von 167 Int + 26 von Items): Earth Shock R6 Tooltip 407-430,
 * Spieldaten 383 + 1,6 × (52-48) = 389,4 ± 2,97 % → 378-401, plus 0,386 × 76 = 29 → 407-430.
 * Deshalb rechnet der Sim mit den nackten Werten aus den Spieldaten.
 */
import data from './spellDb.json' with { type: 'json' };

export interface DbEffect {
  type: string;
  base?: number;
  ppl?: number;
  variance?: number;
  coef?: number;
  periodMs?: number;
  baseLevel?: number;
  maxLevel?: number;
  chainTargets?: number;
  chainAmp?: number;
}

export interface DbRank {
  id: number;
  rank: number;
  /** Lernlevel */
  level: number;
  baseLevel?: number;
  maxLevel?: number;
  cost?: number;
  castMs?: number;
  cdMs?: number;
  durationMs?: number;
  icdMs?: number;
  charges?: number;
  effects: DbEffect[];
}

export type DbSpellKey = keyof typeof data.spells;
export const SPELL_DB_META = data.meta;
export const SPELL_DB = data.spells as Record<DbSpellKey, DbRank[]>;
const CURVES = data.talentCurves as Record<string, number[][]>;

/** Höchster Rang mit Lernlevel <= level (und höchstens maxRank, falls aus dem Zauberbuch bekannt). */
export function dbRank(key: DbSpellKey, level: number, maxRank?: number): DbRank | undefined {
  let best: DbRank | undefined;
  for (const r of SPELL_DB[key]) if (r.level <= level && (maxRank === undefined || r.rank <= maxRank)) best = r;
  return best;
}

/** Rang mit gegebener Nummer (1-basiert) */
export function dbRankNo(key: DbSpellKey, rank: number): DbRank | undefined {
  return SPELL_DB[key].find((r) => r.rank === rank);
}

/** Erster Schadenseffekt (Direktschaden) bzw. periodischer Schaden eines Rangs */
export function damageEffect(r: DbRank): DbEffect | undefined {
  return r.effects.find((e) => e.type === 'E_SCHOOL_DAMAGE');
}
export function periodicEffect(r: DbRank): DbEffect | undefined {
  return r.effects.find((e) => e.type.endsWith('A_PERIODIC_DAMAGE'));
}

/**
 * Mittlerer Wert eines Effekts auf einem Level: Grundwert + PPL × (Level − BaseLevel), höchstens bis MaxLevel
 * (wowsims/forever, EV-0257: Level zählen ab BaseLevel).
 */
export function effectAvg(e: DbEffect, level: number): number {
  const lvl = e.maxLevel ? Math.min(level, e.maxLevel) : level;
  const delta = Math.max(0, lvl - (e.baseLevel ?? lvl));
  return (e.base ?? 0) + (e.ppl ?? 0) * delta;
}

/** Spanne min/max (Variance = (max − min) / Mittel) */
export function effectRange(e: DbEffect, level: number): { min: number; max: number; avg: number } {
  const avg = effectAvg(e, level);
  const half = (avg * (e.variance ?? 0)) / 2;
  return { min: avg - half, max: avg + half, avg };
}

/** Talentwert je Rang aus den Spieldaten (Zeile `row` der Kurve); 0 bei Rang 0 */
export function talentCurve(talent: string, rank: number, row = 0): number {
  if (rank <= 0) return 0;
  const c = CURVES[talent]?.[row];
  if (!c) throw new Error(`Keine Talentkurve für ${talent}`);
  return c[Math.min(rank, c.length) - 1];
}
