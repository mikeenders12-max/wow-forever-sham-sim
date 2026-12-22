import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { makeEncounter } from '../src/encounters.ts';
import { importExport, parseItemTooltip } from '../src/import.ts';
import { computeStats } from '../src/stats.ts';
import { SURVIVAL_PROFILES, survivalState, survivalWeights, weightProfiles } from '../src/survival.ts';
import { weightsAddonProfiles } from '../src/weightExport.ts';
import type { WeightRun } from '../src/weights.ts';

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), 'utf8');

test('Rüstung aus dem Item-Tooltip (Grundrüstung und Bonus), Verzauberung zählt mit', () => {
  assert.deepEqual(parseItemTooltip(['Undying Headdress', 'Head | Mail', '235 Armor', '+17 Stamina']), { armor: 235, sta: 17 });
  assert.equal(parseItemTooltip(['X', '50 Armor', '+10 Armor', 'Enchanted: Stamina +4 and Armor +32']).armor, 92);
});

test('Export: HP ohne Ausdauer, Warchief\'s Blessing (+300 HP) wird herausgerechnet', () => {
  // Gleiche Ausdauer (108), ohne Buff 2300 HP, mit Warchief's Blessing 2600 HP
  const a = importExport(fx('export-troll-52.json')).profile;
  const b = importExport(fx('export-troll-52-v4.json')).profile;
  assert.equal(a.survival?.baseHealth, 2300 - 1080);
  assert.equal(b.survival?.baseHealth, 2300 - 1080);
  const st = survivalState(b, computeStats(b).stats);
  assert.equal(st.health, 2300);
  assert.ok(Math.abs(st.armor - 1884) < 1, `Rüstung ${st.armor}`);
});

const run: WeightRun = { baseDps: 200, iterations: 1, fightShare: 1, weights: [{ stat: 'ap', delta: 100, dpsPerPoint: 0.06, stdErr: 0, perAp: 1 }, { stat: 'str', delta: 50, dpsPerPoint: 0.12, stdErr: 0, perAp: 2 }] };

test('Überlebenswerte: Duell-Regel, Questen-Esspause, Boss ohne Wert', () => {
  const p = importExport(fx('export-troll-52.json')).profile;
  const st = { health: 2500, armor: 2000 };
  const pvp = SURVIVAL_PROFILES.find((x) => x.id === 'pvp')!;
  const pve = SURVIVAL_PROFILES.find((x) => x.id === 'pve')!;
  const f = 0.06 / 200;
  const w = survivalWeights(p, makeEncounter('questen', 52), st, { ...run, dpsPerRef: 0.06 }, pvp);
  // 1 % mehr effektive HP = 1 % mehr DPS
  assert.ok(Math.abs(w.sta - 10 / 2500 / f) < 1e-9);
  assert.ok(w.armor > 0 && w.armor < 1);
  // PvE: Ausdauer bringt keinen Durchsatz, Rüstung schon (beim Questen)
  const q = survivalWeights(p, makeEncounter('questen', 52), st, { ...run, dpsPerRef: 0.06 }, pve);
  assert.equal(q.sta, 0);
  assert.ok(q.armor > 0.05 && q.armor < 0.5, `Rüstung ${q.armor}`);
  // Boss/Raid: Heiler übernehmen, keine Esspause
  assert.deepEqual(survivalWeights(p, makeEncounter('boss', 52), st, { ...run, dpsPerRef: 0.06 }, pve), { sta: 0, armor: 0 });
  // Mehr Rüstung senkt den Grenzwert weiterer Rüstung
  const q2 = survivalWeights(p, makeEncounter('questen', 52), { ...st, armor: 4000 }, { ...run, dpsPerRef: 0.06 }, pve);
  assert.ok(q2.armor < q.armor);
});

test('Addon-String mit drei Profilen, Addon schaltet um und wertet Ausdauer/Rüstung', () => {
  const p = importExport(fx('export-troll-52.json')).profile;
  const enc = makeEncounter('questen', 52);
  const profs = weightProfiles(p, enc, computeStats(p).stats, run);
  assert.deepEqual(profs.map((x) => x.name), ['PvE', 'PvP-Leveln', 'PvP-Set']);
  const str = weightsAddonProfiles(profs, { baseDps: 200, level: 52, scenario: 'questen' });
  const lines = str.split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[1], /^ENHSIM1;.*prof=PvP-Leveln;.*sta=[\d.]+/);
  const lua = ['lua5.1', 'lua', 'luajit'].find((b) => spawnSync(b, ['-v']).status === 0);
  if (!lua) return; // Lua nicht installiert: Addon-Teil überspringen
  const dir = mkdtempSync(join(tmpdir(), 'enhsim-'));
  writeFileSync(join(dir, 'w.txt'), str);
  const out = execFileSync(lua, [new URL('./lua/profiles.lua', import.meta.url).pathname, new URL('../addon/EnhSimExport', import.meta.url).pathname, join(dir, 'w.txt')], { encoding: 'utf8' });
  assert.match(out, /ok\s*$/);
});
