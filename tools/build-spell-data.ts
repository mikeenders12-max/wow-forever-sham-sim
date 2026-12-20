#!/usr/bin/env node
/**
 * Erzeugt src/data/spellDb.json aus den Spieldaten, die wowsims/forever aus dem Forever-Client
 * (Build 1.60.1.71139) ausliest: sim/core/spelldata/spells_auto_gen.go und die Talent-Kurven darin.
 * (https://github.com/wowsims/forever, MIT-Lizenz, Copyright (c) 2022 wowsims team)
 *
 * Warum: Die Zauber-Tooltips im Spiel enthalten den Bonus aus Zauberschaden schon (moderner Client).
 * Die Spieldaten nennen den nackten Grundschaden je Rang samt Steigerung pro Level (PPL) bis MaxLevel,
 * Streuung (Variance = (max-min)/Mittel), Koeffizient, Kosten, Zauberzeit und Abklingzeit.
 *
 *   node tools/build-spell-data.ts <pfad/zu/wowsims-forever>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const root = process.argv[2];
if (!root) throw new Error('Pfad zum wowsims/forever-Checkout fehlt');
const src = readFileSync(`${root}/sim/core/spelldata/spells_auto_gen.go`, 'utf8');

/** Zauber -> Spell-IDs der Ränge (aus sim/shaman/spell_data_auto_gen.go und electric_spell.go) */
const SPELLS: Record<string, number[]> = {
  lightningBolt: [403, 529, 548, 915, 943, 6041, 10391, 10392, 15207, 15208],
  lightningBoltOverload: [408439, 408440, 408441, 408442, 408443, 408472, 408473, 408474, 408475, 408477],
  chainLightning: [421, 930, 2860, 10605],
  chainLightningOverload: [408479, 408481, 408482, 408484],
  earthShock: [8042, 8044, 8045, 8046, 10412, 10413, 10414],
  flameShock: [8050, 8052, 8053, 10447, 10448, 29228],
  frostShock: [8056, 8058, 10472, 10473],
  lightningShield: [324, 325, 905, 945, 8134, 10431, 10432],
  lightningShieldTriggered: [26364, 26365, 26366, 26367, 26369, 26370, 26363],
  searingTotem: [3599, 6363, 6364, 6365, 10437, 10438],
  searingTotemTriggered: [3606, 6350, 6351, 6352, 10435, 10436],
  fireNova: [408341, 408342, 408343, 408344, 408345],
  fireNovaTriggered: [408423, 408424, 408426, 408427, 408428],
  magmaTotem: [8190, 10585, 10586, 10587],
  magmaTotemTriggered: [8187, 10579, 10580, 10581],
  manaSpringTotem: [5675, 10495, 10496, 10497],
  manaSpringTriggered: [5677, 10491, 10493, 10494],
  lightningMastery: [16166],
  elementalFocusTriggered: [16246],
  callOfThunder: [16120],
};

/** Talente: ID -> Kurve je Rang (erste Effekt-Zeile), Spieldaten */
const TALENTS: Record<string, number> = {
  convection: 16039, concussion: 16035, elementalDevastation: 30160, reverberation: 16040,
  elementalAlacrity: 16578, callOfFlame: 16038, trialByFire: 16086, eyeOfTheStorm: 29062,
  lightningOverload: 408438, elementalFury: 16089, thunderingStrikes: 16255, ancestralKnowledge: 17485,
  tidalFocus: 16179, mindfulness: 1223033, maelstromWeapon: 408498, elementalWeapons: 16266,
};

function entry(id: number): string {
  const i = src.indexOf(`\n\t{ID: ${id},`);
  if (i < 0) throw new Error(`Spell ${id} fehlt`);
  const j = src.indexOf('\n\t{ID: ', i + 5);
  return src.slice(i, j);
}
const num = (t: string, k: string): number | undefined => {
  const m = new RegExp(`\\b${k}: (-?[\\d.]+)`).exec(t);
  return m ? Number(m[1]) : undefined;
};

interface Eff { type: string; base?: number; ppl?: number; variance?: number; coef?: number; periodMs?: number; baseLevel?: number; maxLevel?: number; chainTargets?: number; chainAmp?: number }
interface Rank { id: number; rank: number; level: number; baseLevel?: number; maxLevel?: number; cost?: number; castMs?: number; cdMs?: number; durationMs?: number; icdMs?: number; charges?: number; effects: Eff[] }

const out: Record<string, Rank[]> = {};
for (const [key, ids] of Object.entries(SPELLS)) {
  out[key] = ids.map((id, idx) => {
    const t = entry(id);
    const head = t.split('\n')[1] ?? t;
    const effects: Eff[] = [];
    for (const line of t.split('\n')) {
      if (!/SpellID: \d+, (Index: \d+, )?Type:/.test(line)) continue;
      const type = /Type: dbcenums\.(\w+)/.exec(line)?.[1] ?? '';
      const aura = /Aura: dbcenums\.(\w+)/.exec(line)?.[1];
      const e: Eff = { type: aura ? `${type}/${aura}` : type };
      for (const [k, g] of [['base', 'BasePoints'], ['ppl', 'PPL'], ['variance', 'Variance'], ['coef', 'SPCoef'], ['periodMs', 'PeriodMs'], ['baseLevel', 'BaseLevel'], ['maxLevel', 'MaxLevel'], ['chainTargets', 'ChainTargets'], ['chainAmp', 'ChainAmp']] as const) {
        const v = num(line, g);
        if (v !== undefined) (e as unknown as Record<string, unknown>)[k] = Math.round(v * 1e6) / 1e6;
      }
      effects.push(e);
    }
    const cost = /Powers: \[\]Power\{\{Cost: (\d+)/.exec(t);
    return {
      id, rank: idx + 1,
      level: num(head, 'SpellLevel') ?? 1,
      baseLevel: num(head, 'BaseLevel'),
      maxLevel: num(head, 'MaxLevel'),
      cost: cost ? Number(cost[1]) : undefined,
      castMs: num(head, 'CastTimeMs'),
      cdMs: num(head, 'CooldownMs') ?? num(head, 'CategoryCooldownMs'),
      durationMs: num(head, 'DurationMs'),
      icdMs: num(head, 'ICDMs'),
      charges: num(head, 'ProcCharges'),
      effects,
    };
  });
}

const curves: Record<string, number[][]> = {};
for (const [k, id] of Object.entries(TALENTS)) {
  const m = new RegExp(`\\n\\t${id}:\\s+\\{(\\{[^\\n]*\\})\\},`).exec(src);
  if (!m) throw new Error(`Talentkurve ${k} (${id}) fehlt`);
  curves[k] = JSON.parse(`[${m[1].replace(/\{/g, '[').replace(/\}/g, ']')}]`);
}

writeFileSync(new URL('../src/data/spellDb.json', import.meta.url), JSON.stringify({
  meta: {
    quelle: 'wowsims/forever sim/core/spelldata/spells_auto_gen.go (Spieldaten Build 1.60.1.71139)',
    lizenz: 'MIT, Copyright (c) 2022 wowsims team – https://github.com/wowsims/forever',
    erzeugt: new Date().toISOString().slice(0, 10),
  },
  spells: out,
  talentCurves: curves,
}, null, 1));
console.log(`${Object.keys(out).length} Zauber, ${Object.keys(curves).length} Talentkurven geschrieben`);
