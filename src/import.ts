/**
 * Wandelt den JSON-Text aus dem Addon (/enhexport) in ein Sim-Profil um.
 * Exportiere am besten ohne Buffs, Elixiere und Imbue, dann ist „Gear = Gesamt − Grundwert“ exakt.
 */
import { TALENTS } from './data/shaman.ts';
import type { Profile, Race, Stats, Weapon, WeaponType } from './types.ts';

interface ExportStat { base?: number; total?: number; pos?: number; neg?: number }
interface ExportTalent { name?: string; rank?: number }
interface ExportData {
  level?: number;
  race?: string;
  class?: string;
  stats?: Record<string, ExportStat>;
  attackPower?: { base?: number; pos?: number; neg?: number };
  meleeHit?: number;
  spellHit?: number;
  spellPowerNature?: number;
  gear?: Record<string, { link?: string; tooltip?: string[] }>;
  talents?: { name?: string; talents?: ExportTalent[] }[];
  spells?: { name: string; rank?: string; tooltip?: string[] }[];
  auras?: string[];
}

const RACE_MAP: Record<string, Race> = { Orc: 'orc', Tauren: 'tauren', Troll: 'troll', Dwarf: 'dwarf' };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');

export function parseWeaponTooltip(lines: string[] | undefined): Weapon | undefined {
  if (!lines) return undefined;
  const text = lines.join('\n');
  const dmg = text.match(/(\d+)\s*-\s*(\d+)\s+(?:Damage|Schaden)/i);
  const speed = text.match(/(?:Speed|Tempo|Geschwindigkeit)\s+(\d+[.,]\d+)/i);
  if (!dmg || !speed) return undefined;
  const twoHand = /Two-Hand|Zweihändig|Zweihand/i.test(text);
  let type: WeaponType = 'mace';
  if (/\b(Axe|Axt)\b/i.test(text)) type = 'axe';
  else if (/\b(Dagger|Dolch)\b/i.test(text)) type = 'dagger';
  else if (/\b(Fist|Faustwaffe)\b/i.test(text)) type = 'fist';
  else if (/\b(Staff|Stab)\b/i.test(text)) type = 'staff';
  return { min: Number(dmg[1]), max: Number(dmg[2]), speed: Number(speed[1].replace(',', '.')), twoHand, type };
}

export interface ImportResult {
  profile: Profile;
  warnings: string[];
  /** Tooltips der gelernten Spells, zum Abgleich der Datentabellen */
  spellTooltips: { name: string; rank?: string; text: string }[];
}

export function importExport(json: string): ImportResult {
  const d = JSON.parse(json) as ExportData;
  const warnings: string[] = [];
  if (d.class && d.class !== 'SHAMAN') warnings.push(`Klasse ist ${d.class}, nicht Schamane`);
  if (d.auras && d.auras.length > 0) warnings.push(`Beim Export aktive Buffs: ${d.auras.join(', ')}. Gear-Werte enthalten diese Buffs.`);

  const race = RACE_MAP[d.race ?? ''] ?? 'skyborne';
  if (!RACE_MAP[d.race ?? '']) warnings.push(`Rasse „${d.race}“ als Skyborne übernommen`);

  const baseStats: Partial<Stats> = {};
  const gear: Partial<Stats> = {};
  for (const k of ['str', 'agi', 'sta', 'int', 'spi'] as const) {
    const s = d.stats?.[k];
    if (s?.base !== undefined) baseStats[k] = s.base;
    if (s?.total !== undefined && s.base !== undefined) gear[k] = s.total - s.base;
  }
  if (d.attackPower?.pos) gear.ap = d.attackPower.pos; // AP direkt von Items (z. B. +AP-Ringe)
  if (d.meleeHit) gear.hit = d.meleeHit;
  if (d.spellHit) gear.spellHit = d.spellHit;
  if (d.spellPowerNature) gear.spellPower = d.spellPowerNature;

  const talents: Record<string, number> = {};
  const byName = new Map(Object.entries(TALENTS).map(([id, t]) => [norm(t.name), id]));
  for (const tab of d.talents ?? []) {
    for (const t of tab.talents ?? []) {
      if (!t.name || !t.rank) continue;
      const id = byName.get(norm(t.name));
      if (id) talents[id] = t.rank;
      else warnings.push(`Talent „${t.name}“ (${t.rank}) ist im Sim noch nicht abgebildet`);
    }
  }

  const weapon = parseWeaponTooltip(d.gear?.mainHand?.tooltip);
  if (!weapon) warnings.push('Waffe konnte nicht aus dem Tooltip gelesen werden, bitte im Profil eintragen');

  return {
    profile: {
      name: `Import Level ${d.level}`,
      level: d.level ?? 60,
      race,
      baseStats,
      weapon: weapon ?? { min: 50, max: 80, speed: 3.5, twoHand: true, type: 'mace' },
      gear,
      talents,
      imbue: 'rockbiter',
      buffs: [],
      consumables: [],
      pullWithLightningBolt: true,
    },
    warnings,
    spellTooltips: (d.spells ?? []).map((s) => ({ name: s.name, rank: s.rank, text: (s.tooltip ?? []).join(' / ') })),
  };
}
