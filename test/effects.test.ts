import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolveBuff } from '../src/data/buffs.ts';
import { parseConditional, parseCostReduction, parseUseDamage, parseUseEffects, useAverageStats } from '../src/effects.ts';
import { makeEncounter } from '../src/encounters.ts';
import { applyGear, parseItem } from '../src/gear.ts';
import { simulate, simulateLog } from '../src/sim.ts';
import { computeStats } from '../src/stats.ts';
import type { Profile } from '../src/types.ts';
import { weightsAddon, weightsPawn } from '../src/weightExport.ts';

const load = (f: string) => JSON.parse(readFileSync(new URL(`../profiles/${f}`, import.meta.url), 'utf8')) as Profile;

test('Gerankte Buffs: höchster Rang auf dem Level, alte Rang-IDs werden umgedeutet', () => {
  assert.equal(resolveBuff('strengthOfEarth', 52).id, 'strengthOfEarth4');
  assert.equal(resolveBuff('strengthOfEarth3', 60).id, 'strengthOfEarth5');
  assert.equal(resolveBuff('battleShout', 30).id, 'battleShout3');
  assert.ok(resolveBuff('graceOfAir', 30).tooLow);
  const p = { ...load('orc-lvl40-2h.json'), buffs: ['strengthOfEarth'] };
  const none = computeStats({ ...p, buffs: [] }).stats.str;
  assert.equal(Math.round(computeStats(p).stats.str - none), 25); // R3 ab 38
});

test('Weltbuffs wirken im Raid nicht', () => {
  const p = { ...load('orc-lvl60-raid.json'), buffs: ['warchiefsBlessing', 'rallyingCry'] };
  const dungeon = computeStats(p, makeEncounter('boss', 60));
  const raid = computeStats(p, makeEncounter('raidboss', 60));
  assert.ok(dungeon.stats.meleeHaste > 1.1);
  assert.equal(raid.stats.meleeHaste, 1);
  assert.ok(raid.stats.ap < dungeon.stats.ap);
  assert.ok(raid.warnings.some((w) => /Raid: Weltbuffs/.test(w)));
});

test('Benutzen-Effekte: Werte gemittelt, Schaden und Wolke als Proc mit fester Rate', () => {
  const u = parseUseEffects(['Use: Increases your attack power by 260 for 20 sec. (2 |4Min:Min; Cooldown)']);
  assert.equal(u.length, 1);
  assert.equal(u[0].cooldown, 120);
  assert.ok(Math.abs((useAverageStats(u).ap ?? 0) - 260 / 6) < 1e-9);
  const haste = parseUseEffects(['Use: Increases your attack speed by 50% for 30 sec. (3 Min Cooldown)']);
  assert.ok(Math.abs((useAverageStats(haste).haste ?? 0) - 50 / 6) < 1e-9);
  const mana = parseUseEffects(['Use: Summons a Mana Spring Totem for 24 sec, restoring 33 Mana every 2 sec to party members within 30 yards. (10 |4Min:Min; Cooldown)']);
  assert.ok(Math.abs((useAverageStats(mana).mp5 ?? 0) - 82.5 * 24 / 600) < 1e-9);
  const cloud = parseUseDamage(['Use: Creates a cloud of poison in a 6 yard radius around the caster. Enemies inside the cloud suffer 140 Nature damage every 2 sec.  Deals 2 times as much damage to Trolls.  Lasts for 20 sec. (10 |4Min:Min; Cooldown)']);
  assert.equal(cloud[0].kind, 'dot');
  assert.equal(cloud[0].min, 1400);
  assert.ok(Math.abs((cloud[0].ppm ?? 0) - 0.1) < 1e-9);
});

test('Bedingte Werte und Mana-Ersparnis werden erkannt und je Kampf angewendet', () => {
  const c = parseConditional(['Equip: +14 Attack Power. This effect is tripled in Forest and Grassland areas.', 'Equip: Increases damage done to Humanoids by magical spells and effects by up to 10.']);
  assert.deepEqual(c.map((x) => x.stats), [{ ap: 28 }, { spellPower: 10 }]);
  assert.deepEqual(parseCostReduction(['Equip: Reduces the mana cost of Flame Shock and Lightning Bolt by 5 Mana.'])[0].red, { flameShock: 5, lightningBolt: 5 });
  const trinket = parseItem({ tooltip: ['Woodland Charm', 'Trinket', 'Equip: +14 Attack Power. This effect is tripled in Forest and Grassland areas.'], equipLoc: 'INVTYPE_TRINKET', where: 'bag', level: 52 })!;
  assert.equal(trinket.unmodeled.length, 0);
  const p = applyGear(load('mike-troll-52.json'), { trinket1: trinket });
  const enc = makeEncounter('mob', 52);
  const plain = computeStats(p, enc).stats.ap;
  assert.equal(Math.round(computeStats(p, { ...enc, forest: true }).stats.ap - plain), 28);
});

test('Procs von Schmuck/Rüstung landen bei den Waffen-Procs und machen Schaden', () => {
  const ring = parseItem({ tooltip: ['Blazing Band', 'Finger', 'Equip: Chance on hit to blast the target for 25 to 31 Fire damage.'], equipLoc: 'INVTYPE_FINGER', where: 'bag', level: 52 })!;
  assert.equal(ring.procs?.length, 1);
  const base = load('mike-troll-52.json');
  const p = applyGear(base, { finger1: ring });
  assert.equal(p.weapon.procs?.at(-1)?.min, 25);
  const enc = makeEncounter('mob', 52);
  const r = simulate({ ...p, weaponProcPpm: 6 }, enc, 300);
  assert.ok(Object.keys(r.bySource).some((k) => /Waffen-Proc \(fire\)/.test(k)));
});

test('Kampfprotokoll: Aktionen mit Zeit, Ergebnis und Abklingzeit', () => {
  const { log } = simulateLog(load('mike-troll-52.json'), makeEncounter('boss', 52), 1);
  const casts = log.filter((e) => e.type === 'cast');
  assert.ok(casts.some((c) => c.name === 'stormstrike' && (c.cdUntil ?? 0) > c.t));
  assert.ok(log.some((e) => e.fromCast && e.type !== 'cast'));
  for (let i = 1; i < log.length; i++) assert.ok(log[i].t >= log[i - 1].t - 1e-9);
});

test('Stat Weights exportieren mit Punkt als Dezimalzeichen', () => {
  const w = [{ stat: 'ap' as const, delta: 100, dpsPerPoint: 0.0712, stdErr: 0, perAp: 1 }, { stat: 'agi' as const, delta: 50, dpsPerPoint: 0.1, stdErr: 0, perAp: 1.4049 }];
  assert.equal(weightsPawn(w, 'X'), '( Pawn: v1: "X": Class=Shaman, Agility=1.405, Ap=1 )');
  assert.match(weightsAddon(w, { baseDps: 210.55, level: 52, scenario: 'Questen' }), /^ENHSIM1;lvl=52;dps=210.55;dpsap=0.0712;ppm=1;scen=Questen;agi=1.405;ap=1$/);
});

test('Tempo: Proc-Buffs gemittelt, Tempo wirkt aufs Angriffstempo', async () => {
  const { parseProcBuffs, procBuffAverage } = await import('../src/effects.ts');
  const b = parseProcBuffs(['Chance on hit: Increases Attack Power by 102 and melee attack speed by 6% for 15 sec.', "Chance on hit: Slows target enemy's casting speed and increases the time between melee and ranged attacks by 9% for 10 sec."]);
  assert.equal(b.length, 1);
  assert.deepEqual(b[0].stats, { haste: 6, ap: 102 });
  const avg = procBuffAverage(b, 1);
  assert.ok(Math.abs((avg.haste ?? 0) - 6 * (1 - Math.exp(-0.25))) < 1e-9);
  const p = load('mike-troll-52.json');
  const fast = computeStats({ ...p, gear: { ...p.gear, haste: 10 } }).stats.meleeHaste / computeStats(p).stats.meleeHaste;
  assert.ok(Math.abs(fast - 1.1) < 1e-9);
});
