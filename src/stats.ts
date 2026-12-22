import { withSetBonuses } from './sets.ts';
import { CONSUMABLES, WINDFURY_TOTEM, rankedKey, resolveBuff, type BuffDef } from './data/buffs.ts';
import {
  BASE_MANA, COMBAT_CONSTANTS as C, FLAMETONGUE, RACE_MODS, ROCKBITER, SHAMAN_BASE, TALENTS,
  TALENT_EFFECTS as TE, WINDFURY_WEAPON,
} from './data/shaman.ts';
import { EMPTY_STATS, type Encounter, type KnownRankKey, type Profile, type Stats } from './types.ts';

export interface CharStats {
  level: number;
  str: number; agi: number; sta: number; int: number; spi: number;
  /** AP ohne temporäre Effekte, inkl. Rockbiter */
  ap: number;
  /** Grund-AP (Level + Stärke), Basis für Blood Fury */
  baseAp: number;
  meleeCrit: number; // %
  /** Anteil aus Grundwert und Beweglichkeit (wird von höheren Gegnern nicht als „Aura-Krit“ unterdrückt) */
  meleeCritBase: number;
  meleeHit: number; // %
  expertise: number;
  spellPower: number;
  /** Zauberschaden inkl. Schul-Bonus */
  spNature: number;
  spFire: number;
  spellCrit: number; // %
  spellHit: number; // %
  /** Zauberdurchschlag */
  spellPen: number;
  maxMana: number;
  baseMana: number;
  mp5: number;
  /** Mana pro Sekunde aus Willenskraft außerhalb der 5-Sekunden-Regel */
  spiritRegen: number;
  weaponBonusDamage: number;
  windfury: { source: 'none' | 'weapon' | 'totem'; ap: number; chance: number; extraAttacks: number };
  /** Windfury Totem (Gruppenbuff), eigener Wurf neben Windfury Weapon */
  windfuryTotem: { source: 'none' | 'weapon' | 'totem'; ap: number; chance: number; extraAttacks: number };
  /** Bester mitgenommener Manatrank (oder undefined) */
  manaPotion?: { min: number; max: number };
  manaRune?: { min: number; max: number };
  /** Zaubertempo-Multiplikator aus Items (Forever: Tempowertung gilt für Nahkampf und Zauber) */
  spellHaste: number;
  flametonguePerHit: number;
  /** Tempo-Multiplikator aus Buffs (z. B. Warchief's Blessing 1,15) */
  meleeHaste: number;
  /** Multiplikator auf Grundwerte (Kings, Zandalar), für Proc-Buffs mit Stärke/Beweglichkeit */
  statMult: number;
}

export function lerpTable(points: [number, number][], x: number): number {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x0, y0] = points[i - 1];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return points[points.length - 1][1];
}

/** Höchster Rang, der auf diesem Level gelernt ist. */
export function rankAt<T extends { level: number }>(ranks: T[], level: number, maxRank?: number): T | undefined {
  let best: T | undefined;
  ranks.forEach((r, i) => {
    if (r.level <= level && (maxRank === undefined || i < maxRank)) best = r;
  });
  return best;
}

/** Unter dem ersten Messpunkt: alte Classic-Skalierung, an den Messpunkt angeschlossen */
function critCurve(points: [number, number][], at60: number, level: number): number {
  const [l0, v0] = points[0];
  const scale = (l: number) => at60 * (0.25 + (0.75 * l) / 60);
  if (level < l0) return scale(level) * (v0 / scale(l0));
  return lerpTable(points, level);
}

export function agiPerCrit(level: number): number {
  return critCurve(C.agiPerCritPoints, C.agiPerCritAt60, level);
}

export function intPerSpellCrit(level: number): number {
  return critCurve(C.intPerSpellCritPoints, C.intPerSpellCritAt60, level);
}

/** Mana pro Sekunde aus Willenskraft (außerhalb der 5-Sekunden-Regel): bis 50 Wille Spi/4, darüber 6,25 + Spi/8 */
export function spiritRegen(spi: number): number {
  return spi <= C.regenSpiritThreshold ? spi * C.regenPerSpiritLow : C.regenBase + spi * C.regenPerSpirit;
}

export function baseStats(profile: Profile): Pick<Stats, 'str' | 'agi' | 'sta' | 'int' | 'spi'> {
  const r = RACE_MODS[profile.race];
  const out = { str: 0, agi: 0, sta: 0, int: 0, spi: 0 };
  const pts = SHAMAN_BASE.points;
  let i = 0;
  while (i < pts.length - 2 && profile.level > pts[i + 1].level) i++;
  const [a, b] = [pts[i], pts[i + 1]];
  const t = Math.max(0, Math.min(1, (profile.level - a.level) / (b.level - a.level)));
  for (const k of ['str', 'agi', 'sta', 'int', 'spi'] as const) {
    const fromTable = a[k] + (b[k] - a[k]) * t + r[k];
    out[k] = profile.baseStats?.[k] ?? Math.round(fromTable);
  }
  return out;
}

export function rockbiterAp(level: number, maxRank?: number): number {
  const ranks = ROCKBITER.ranks;
  let idx = -1;
  for (let i = 0; i < ranks.length; i++) if (ranks[i].level <= level && (maxRank === undefined || i < maxRank)) idx = i;
  if (idx < 0) return 0;
  const r = ranks[idx];
  return Math.min(r.max, r.ap + r.perLevel * (level - r.level));
}

/** Flametongue-Feuerschaden pro Treffer (ohne Talent) für ein Waffentempo. */
export function flametongueDamage(level: number, speed: number, maxRank?: number): number {
  const r = rankAt(FLAMETONGUE.ranks, level, maxRank);
  if (!r) return 0;
  const t = Math.max(0, Math.min(1, (speed - FLAMETONGUE.speedLow) / (FLAMETONGUE.speedHigh - FLAMETONGUE.speedLow)));
  return (r.min + (r.max - r.min) * t) / FLAMETONGUE.tooltipIncludesEw;
}

/** Krit/Hit aus bedingten Item-Werten (Gegnertyp, Wald), die gerade gelten */
function sharedCond(profile: Profile, enc: Pick<Encounter, 'creatureType' | 'forest'> | undefined, k: 'crit' | 'hit'): number {
  let v = 0;
  for (const c of profile.conditional ?? []) {
    if ((c.forest && enc?.forest) || (c.creature && c.creature === enc?.creatureType)) v += c.stats[k] ?? 0;
  }
  return v;
}

/** Raid-Instanz? Dann wirken Weltbuffs (Warchief's Blessing, Songflower, ...) in Forever nicht. */
export function isRaid(enc?: Pick<Encounter, 'raid'>): boolean {
  return !!enc?.raid;
}

/** Gerankte eigene Totems -> Schlüssel in profile.knownRanks */
export const OWN_TOTEM_RANK: Record<string, KnownRankKey> = { strengthOfEarth: 'strengthOfEarth', graceOfAir: 'graceOfAir', manaSpring: 'manaSpring' };

export function activeBuffDefs(profile: Profile, enc?: Pick<Encounter, 'raid'>): { defs: BuffDef[]; warnings: string[] } {
  const defs: BuffDef[] = [];
  const warnings: string[] = [];
  const groups = new Map<string, string>();
  const raid = isRaid(enc);
  const skippedWorld: string[] = [];
  const take = (id: string, d: BuffDef | undefined, kind: string, tooLow = false) => {
    if (!d) { warnings.push(`Unbekannte${kind}: ${id}`); return; }
    if (raid && d.cat === 'welt') { skippedWorld.push(d.name.replace(/ \(.*\)$/, '')); return; }
    if (d.group) {
      const other = groups.get(d.group);
      if (other) { warnings.push(`${d.name} stapelt nicht mit ${other}, nur der erste zählt`); return; }
      groups.set(d.group, d.name);
    }
    if (tooLow || (d.cat !== 'gruppe' && d.cat !== 'welt' && d.minLevel > profile.level)) warnings.push(`${d.name} erst ab Level ${d.minLevel}`);
    defs.push(d);
  };
  const kr = profile.knownRanks ?? {};
  for (const id of profile.buffs) {
    // Eigene Totems: höchstens der im Zauberbuch gelernte Rang (höhere Ränge gibt es in Forever teils nur per Tafel)
    const key = rankedKey(id);
    const own = key && OWN_TOTEM_RANK[key] ? kr[OWN_TOTEM_RANK[key]] : undefined;
    const r = resolveBuff(id, profile.level, own);
    take(id, r.def, 'r Buff', r.tooLow);
  }
  for (const id of profile.consumables) take(id, CONSUMABLES[id], 's Verbrauchsgut');
  if (skippedWorld.length) warnings.push(`Raid: Weltbuffs wirken nicht und werden ignoriert (${skippedWorld.join(', ')})`);
  return { defs, warnings };
}

export function validateTalents(profile: Profile): string[] {
  const warnings: string[] = [];
  const available = Math.max(0, profile.level - 9) + (profile.bonusTalentPoints ?? 0);
  const perTree: Record<string, number> = {};
  let total = 0;
  for (const [id, pts] of Object.entries(profile.talents)) {
    const def = TALENTS[id];
    if (!def) { warnings.push(`Unbekanntes Talent: ${id}`); continue; }
    if (pts > def.maxRank) warnings.push(`${def.name}: max. ${def.maxRank} Punkte`);
    perTree[def.tree] = (perTree[def.tree] ?? 0) + pts;
    total += pts;
  }
  if (total > available) warnings.push(`${total} Talentpunkte vergeben, auf Level ${profile.level} gibt es nur ${available}`);
  for (const [id, pts] of Object.entries(profile.talents)) {
    const def = TALENTS[id];
    if (def?.requiresTreePoints && pts > 0) {
      const inTree = (perTree[def.tree] ?? 0) - pts;
      if (inTree < def.requiresTreePoints) warnings.push(`${def.name} braucht ${def.requiresTreePoints} Punkte im Baum (vorher), hast ${inTree}`);
    }
  }
  return warnings;
}

export function computeStats(profileIn: Profile, enc?: Pick<Encounter, 'raid' | 'creatureType' | 'forest'>): { stats: CharStats; warnings: string[] } {
  const profile = withSetBonuses(profileIn);
  const lvl = profile.level;
  const tal = (id: string) => profile.talents[id] ?? 0;
  const kr = profile.knownRanks ?? {};
  const { defs, warnings } = activeBuffDefs(profile, enc);

  const add: Stats = { ...EMPTY_STATS };
  const sum = (s: Partial<Stats> | undefined) => {
    if (!s) return;
    for (const k of Object.keys(s) as (keyof Stats)[]) add[k] += s[k] ?? 0;
  };
  sum(profile.gear);
  for (const c of profile.conditional ?? []) {
    if ((c.forest && enc?.forest) || (c.creature && c.creature === enc?.creatureType)) sum(c.stats);
  }
  let mult = 1;
  let weaponBonusDamage = 0;
  let wfTotem = false;
  let meleeHaste = 1;
  let buffSpellHaste = 1;
  let manaPotion: { min: number; max: number } | undefined;
  let manaRune: { min: number; max: number } | undefined;
  for (const d of defs) {
    if (d.manaPotion && (!manaPotion || d.manaPotion.max > manaPotion.max)) manaPotion = d.manaPotion;
    if (d.manaRune) manaRune = d.manaRune;
    sum(d.stats);
    if (d.statMultiplier) mult *= d.statMultiplier;
    if (d.meleeHaste) meleeHaste *= 1 + d.meleeHaste;
    if (d.spellHaste) buffSpellHaste *= 1 + d.spellHaste;
    if (d.weaponDamage) weaponBonusDamage = Math.max(weaponBonusDamage, d.weaponDamage); // nur ein Stein gleichzeitig
    if (d.special === 'windfuryTotem') wfTotem = true;
  }

  if (add.haste) meleeHaste *= 1 + add.haste / 100;
  const b = baseStats(profile);
  // Prozent-Boni (Kings, Zandalar, Ancestral Knowledge) rundet das Spiel auf ganze Punkte:
  // Export Level 52: 161 Int x 1,04 = 167,44 -> Charakterfenster 167, Mana 3548 (nicht 3554)
  const str = Math.round((b.str + add.str) * mult);
  const agi = Math.round((b.agi + add.agi) * mult);
  const sta = Math.round((b.sta + add.sta) * mult);
  const int = Math.round((b.int + add.int) * mult * (1 + TE.ancestralKnowledgeIntPct * tal('ancestralKnowledge')));
  const spi = Math.round((b.spi + add.spi) * mult);

  const baseAp = 2 * lvl + 2 * str - 20;
  let ap = baseAp + add.ap + int * TE.mentalDexterityPerRank * tal('mentalDexterity');
  if (profile.imbue === 'rockbiter') {
    ap += rockbiterAp(lvl, kr.rockbiter) * (1 + TE.elementalWeaponsRockbiter[tal('elementalWeapons')]);
  }

  const meleeCrit = C.baseMeleeCrit + agi / agiPerCrit(lvl) + add.crit + tal('thunderingStrikes');
  // Forever: Krit- und Trefferwertung auf Items gilt für Nahkampf UND Zauber (eine Wertung je Wert, wowsims/forever
  // proto „Shared Secondaries“). Mikes Export Level 52: Zauberkrit im Spiel 12,64 %, ohne Item-Krit rechneten wir 10,33 %.
  const gearCrit = (profile.gear.crit ?? 0) + sharedCond(profile, enc, 'crit');
  const gearHit = (profile.gear.hit ?? 0) + sharedCond(profile, enc, 'hit');
  const spellCrit = C.baseSpellCrit + int / intPerSpellCrit(lvl) + add.spellCrit + gearCrit + tal('thunderingStrikes');

  const baseMana = Math.round(lerpTable(BASE_MANA.points, lvl));
  const maxMana = baseMana + Math.min(int, 20) + 15 * Math.max(0, int - 20);

  let windfury: CharStats['windfury'] = { source: 'none', ap: 0, chance: 0, extraAttacks: 0 };
  if (profile.imbue === 'windfury') {
    const r = rankAt(WINDFURY_WEAPON.ranks, lvl, kr.windfuryWeapon);
    if (r) windfury = { source: 'weapon', ap: r.ap * (1 + TE.elementalWeaponsWindfury[tal('elementalWeapons')]), chance: WINDFURY_WEAPON.procChance, extraAttacks: WINDFURY_WEAPON.extraAttacks };
    else warnings.push(`Windfury Weapon erst ab Level ${WINDFURY_WEAPON.ranks[0].level}`);
  }
  // Forever: Windfury Totem ist ein Gruppenbuff und wirkt zusätzlich zu jedem Imbue (laut Spieler bestätigt)
  let windfuryTotem: CharStats['windfury'] = { source: 'none', ap: 0, chance: 0, extraAttacks: 0 };
  if (wfTotem) {
    const r = rankAt(WINDFURY_TOTEM.ranks, lvl, kr.windfuryTotem);
    if (r) windfuryTotem = { source: 'totem', ap: r.ap, chance: WINDFURY_TOTEM.procChance, extraAttacks: 1 };
    else warnings.push(`Windfury Totem erst ab Level ${WINDFURY_TOTEM.ranks[0].level}`);
  }
  if (wfTotem && profile.buffs.some((id) => id.startsWith('graceOfAir'))) {
    warnings.push('Windfury Totem und Grace of Air gleichzeitig gehen nur mit zwei Schamanen in der Gruppe');
  }

  let flametonguePerHit = 0;
  if (profile.imbue === 'flametongue') {
    const ft = flametongueDamage(lvl, profile.weapon.speed, kr.flametongue);
    if (ft > 0) flametonguePerHit = ft * (1 + TE.elementalWeaponsFlametongue[tal('elementalWeapons')]);
    else warnings.push(`Flametongue Weapon erst ab Level ${FLAMETONGUE.ranks[0].level}`);
  }
  if (profile.imbue === 'rockbiter' && rockbiterAp(lvl, kr.rockbiter) === 0) warnings.push('Rockbiter nicht verfügbar');

  warnings.push(...validateTalents(profile));

  return {
    warnings,
    stats: {
      level: lvl, str, agi, sta, int, spi,
      ap, baseAp,
      meleeCrit, meleeCritBase: C.baseMeleeCrit + agi / agiPerCrit(lvl), meleeHit: add.hit + TE.tidalFocusHitPerRank * tal('tidalFocus'), expertise: add.expertise,
      spellPower: add.spellPower + int * TE.mentalQuicknessPerRank * tal('mentalQuickness'),
      spNature: add.spellPower + add.natureSpellPower + int * TE.mentalQuicknessPerRank * tal('mentalQuickness'),
      spFire: add.spellPower + add.fireSpellPower + int * TE.mentalQuicknessPerRank * tal('mentalQuickness'),
      spellCrit, spellHit: add.spellHit + gearHit + TE.tidalFocusHitPerRank * tal('tidalFocus') + (TE.maelstromSpellHit[tal('maelstromWeapon')] ?? 0),
      spellPen: add.spellPen,
      maxMana, baseMana, mp5: add.mp5,
      spiritRegen: spiritRegen(spi),
      weaponBonusDamage, windfury, windfuryTotem, flametonguePerHit, manaPotion, manaRune, meleeHaste, statMult: mult,
      spellHaste: buffSpellHaste * (1 + (profile.gear.haste ?? 0) / 100),
    },
  };
}
