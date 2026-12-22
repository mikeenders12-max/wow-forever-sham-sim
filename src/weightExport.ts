/**
 * Stat Weights zum Kopieren: Punkt als Dezimalzeichen (US-Notation), für Pawn und unser Addon.
 */
import type { WeightProfile } from './survival.ts';
import { refDpsPerPoint, type WeightResult } from './weights.ts';

const US = (x: number, d = 3) => (Math.round(x * 10 ** d) / 10 ** d).toFixed(d).replace(/\.?0+$/, '') || '0';

/** Pawn-Statnamen (Classic). Prozentwerte (Krit, Hit) sind in Pawn „Rating“, im Classic-Client 1 Punkt = 1 %. */
const PAWN: Record<string, string> = {
  str: 'Strength', agi: 'Agility', sta: 'Stamina', int: 'Intellect', spi: 'Spirit', ap: 'Ap',
  crit: 'CritRating', hit: 'HitRating', expertise: 'ExpertiseRating', spellPower: 'SpellDamage',
  natureSpellPower: 'NatureSpellDamage', fireSpellPower: 'FireSpellDamage', spellHit: 'SpellHitRating',
  spellCrit: 'SpellCritRating', spellPen: 'SpellPen', mp5: 'Mp5', weaponDps: 'Dps', haste: 'HasteRating', armor: 'Armor',
};

const NAMES: Record<string, string> = {
  str: 'Strength', agi: 'Agility', sta: 'Stamina', int: 'Intellect', spi: 'Spirit', ap: 'Attack Power',
  crit: 'Crit %', hit: 'Hit %', expertise: 'Expertise %', spellPower: 'Spell Damage', natureSpellPower: 'Nature Spell Damage',
  fireSpellPower: 'Fire Spell Damage', spellHit: 'Spell Hit %', spellCrit: 'Spell Crit %', spellPen: 'Spell Penetration', mp5: 'MP5', weaponDps: 'Weapon DPS', haste: 'Haste %', armor: 'Armor',
};

const sorted = (w: WeightResult[]) => [...w].sort((a, b) => b.perAp - a.perAp);

/** Einfache Liste „Strength: 2.013“ */
export function weightsPlain(w: WeightResult[]): string {
  return sorted(w).map((r) => `${NAMES[r.stat] ?? r.stat}: ${US(Math.max(0, r.perAp))}`).join('\n');
}

/** Pawn-Importstring. Negative Werte als 0. */
export function weightsPawn(w: WeightResult[], name = 'EnhSim Forever'): string {
  const parts = sorted(w).filter((r) => PAWN[r.stat] && r.perAp > 0).map((r) => `${PAWN[r.stat]}=${US(r.perAp)}`);
  return `( Pawn: v1: "${name}": Class=Shaman, ${parts.join(', ')} )`;
}

/**
 * Importstring für das Addon (/enhsim import): ENHSIM1;Schlüssel=Wert;...
 * Enthält die Weights relativ zu 1 AP, DPS je AP, Grund-DPS, Proc-Rate und Szenario.
 */
export function weightsAddon(w: WeightResult[], o: { baseDps: number; level: number; scenario: string; ppm?: number; profile?: string }): string {
  const dpsPerAp = refDpsPerPoint(w);
  const head = [`lvl=${o.level}`, `dps=${US(o.baseDps, 2)}`, `dpsap=${US(dpsPerAp, 5)}`, `ppm=${US(o.ppm ?? 1, 2)}`, `scen=${o.scenario.replace(/[;=]/g, ' ')}`];
  if (o.profile) head.push(`prof=${o.profile.replace(/[;=\s]/g, '-')}`);
  return `ENHSIM1;${[...head, ...sorted(w).map((r) => `${r.stat}=${US(Math.max(0, r.perAp))}`)].join(';')}`;
}

/**
 * Mehrere Gewichte-Profile (PvE, PvP-Leveln, PvP-Set) in einem Importstring: je Profil eine
 * ENHSIM1-Zeile mit prof=Name. Das Addon speichert alle und lässt zwischen ihnen umschalten.
 */
export function weightsAddonProfiles(profiles: WeightProfile[], o: { baseDps: number; level: number; scenario: string; ppm?: number }): string {
  return profiles.map((p) => weightsAddon(p.weights, { ...o, profile: p.name })).join('\n');
}
