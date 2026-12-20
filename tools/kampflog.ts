#!/usr/bin/env node
/**
 * Wertet ein WoW-Kampflog (erweitertes Kampflog an: /console advancedCombatLogging 1) für einen Schamanen aus
 * und misst die Werte, mit denen die Sim rechnet: Mob-Rüstung/-Leben, Rüstungsformel, Treffertabelle,
 * Windfury-Weapon-Rate und -Bonus, Maelstrom-Rate, Proc-Raten von Waffen-DoTs, Lightning-Shield-Abklingzeit,
 * Stormstrike-Resets durch Ausweichen/Parieren.
 *
 *   node tools/kampflog.ts <WoWCombatLog.txt> [Spielername]
 *
 * Ohne Spielername wird der Spieler mit den meisten Stormstrikes genommen.
 */
import { readFileSync } from 'node:fs';

type Row = { t: number; f: string[] };

function splitCsv(s: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out;
}

function parse(file: string): Row[] {
  const rows: Row[] = [];
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^(\d+)\/(\d+)\/(\d+) (\d+):(\d+):([\d.]+)\s\s(.*)$/);
    if (!m) continue;
    const t = Date.UTC(+m[3], +m[1] - 1, +m[2], +m[4], +m[5]) / 1000 + Number(m[6]);
    rows.push({ t, f: splitCsv(m[7]) });
  }
  return rows;
}

const file = process.argv[2];
if (!file) throw new Error('Pfad zum Kampflog fehlt');
const rows = parse(file);

// Spieler bestimmen
let player = process.argv[3];
let P = '';
{
  const ss = new Map<string, number>();
  for (const { f } of rows) {
    if (f[0] === 'SPELL_CAST_SUCCESS' && f[10] === 'Stormstrike' && (!player || f[2].startsWith(player))) ss.set(f[1], (ss.get(f[1]) ?? 0) + 1);
  }
  P = [...ss.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  if (!P) throw new Error('Kein Schamane mit Stormstrike gefunden');
  player = rows.find((r) => r.f[1] === P)!.f[2];
}
const mine = rows.filter((r) => r.f[1] === P);
const pct = (a: number, b: number) => (b ? ((100 * a) / b).toFixed(1) + ' %' : '-');
console.log(`Spieler: ${player} (${P}), ${rows.length} Zeilen, ${((rows.at(-1)!.t - rows[0].t) / 60).toFixed(1)} min`);

// Erweiterte Felder: 19 Stück ab Index 9 (Schlag) bzw. 12 (Zauber); danach Schadenswerte.
// Achtung: das AP-Feld des Spielers zeigt in Forever etwa das Doppelte der Charakterbogen-AP (Log 1330-1348 bei 675 AP),
// das Zauberschaden-Feld nicht den Natur-Zauberschaden des Charakterbogens. Für Schaden nur Charakterbogen/Export nehmen.
const ADV = 19;
const advAt = (f: string[]) => (f[0].startsWith('SWING') ? 9 : 12);

// --- Mobs
const mobs = new Map<string, { name: string; level: number; hp: number; armor: number }>();
for (const { f } of rows) {
  const i = advAt(f);
  if (f.length > i + ADV && f[i].startsWith('Creature') && f[i + 1] === '0000000000000000') {
    const name = f[i] === f[1] ? f[2] : f[6];
    mobs.set(f[i], { name, level: +f[i + 18], hp: +f[i + 3], armor: +f[i + 6] });
  }
}
const mobTable = new Map<string, number>();
for (const m of mobs.values()) {
  const k = `${m.level}\t${m.hp}\t${m.armor}\t${m.name}`;
  mobTable.set(k, (mobTable.get(k) ?? 0) + 1);
}
console.log('\nMobs (Level, Leben, Rüstung, Name, Anzahl):');
for (const [k, n] of [...mobTable.entries()].sort()) console.log('  ' + k + '\t' + n);

// --- Rüstungsformel: amount/base bei normalen Treffern ohne Krit
const arm = new Map<number, [number, number]>();
for (const { f } of mine) {
  const sw = f[0] === 'SWING_DAMAGE_LANDED';
  const sp = f[0] === 'SPELL_DAMAGE' && (f[10] === 'Stormstrike' || f[10] === 'Windfury Weapon');
  if (!sw && !sp) continue;
  const i = advAt(f);
  const d = f.slice(i + ADV);
  if (d[3] !== '1' || d[7] !== 'nil' || +d[4] || +d[5] || +d[6]) continue;
  const a = +f[i + 6];
  const v = arm.get(a) ?? [0, 0];
  v[0] += +d[0]; v[1] += +d[1];
  arm.set(a, v);
}
console.log('\nRüstungsformel (K = Rüstung·(1−DR)/DR; Classic: 400 + 85·Level, Level 60 = 5500):');
for (const [a, [s, b]] of [...arm.entries()].sort((x, y) => x[0] - y[0])) {
  const dr = 1 - s / b;
  console.log(`  Rüstung ${a}: Schaden ${(100 * (s / b)).toFixed(2)} % → K ≈ ${Math.round((a * (1 - dr)) / dr)}`);
}

// --- Treffertabelle
const tab: Record<string, Record<string, number>> = { Schlag: {}, Fähigkeit: {}, 'Mob → dich': {} };
const inc = (o: Record<string, number>, k: string) => (o[k] = (o[k] ?? 0) + 1);
for (const { f } of rows) {
  if (f[1] === P && f[0] === 'SWING_DAMAGE_LANDED') inc(tab.Schlag, f[9 + ADV + 7] === '1' ? 'CRIT' : 'HIT');
  else if (f[1] === P && f[0] === 'SWING_MISSED') inc(tab.Schlag, f[9]);
  else if (f[1] === P && f[0] === 'SPELL_DAMAGE' && (f[10] === 'Stormstrike' || f[10] === 'Windfury Weapon')) inc(tab.Fähigkeit, f[12 + ADV + 7] === '1' ? 'CRIT' : 'HIT');
  else if (f[1] === P && f[0] === 'SPELL_MISSED' && (f[10] === 'Stormstrike' || f[10] === 'Windfury Weapon')) inc(tab.Fähigkeit, f[12]);
  else if (f[5] === P && f[1].startsWith('Creature') && f[0] === 'SWING_DAMAGE_LANDED') inc(tab['Mob → dich'], 'HIT');
  else if (f[5] === P && f[1].startsWith('Creature') && f[0] === 'SWING_MISSED') inc(tab['Mob → dich'], f[9]);
}
console.log('\nTreffertabelle:');
for (const [k, o] of Object.entries(tab)) {
  const n = Object.values(o).reduce((a, b) => a + b, 0);
  console.log(`  ${k} (${n}): ` + Object.entries(o).map(([r, c]) => `${r} ${pct(c, n)}`).join(', '));
}

// --- Ereignisse des Spielers in Zeitfolge
type Hit = { t: number; kind: 'white' | 'ss' | 'wf'; landed: boolean };
const hits: Hit[] = [];
for (const { t, f } of mine) {
  if (f[0] === 'SWING_DAMAGE_LANDED') hits.push({ t, kind: 'white', landed: true });
  else if (f[0] === 'SWING_MISSED') hits.push({ t, kind: 'white', landed: false });
  else if ((f[0] === 'SPELL_DAMAGE' || f[0] === 'SPELL_MISSED') && (f[10] === 'Stormstrike' || f[10] === 'Windfury Weapon')) {
    hits.push({ t, kind: f[10] === 'Stormstrike' ? 'ss' : 'wf', landed: f[0] === 'SPELL_DAMAGE' });
  }
}
const landed = hits.filter((h) => h.landed);

// --- Windfury Weapon
const wfProcs: number[] = [];
for (const h of hits) if (h.kind === 'wf' && (!wfProcs.length || h.t - wfProcs.at(-1)! > 0.3)) wfProcs.push(h.t);
const eligible = landed.filter((h) => h.kind !== 'wf' && !wfProcs.some((p) => h.t - p > 0.01 && h.t - p < 1.5));
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const baseOf = (kind: string) => mine
  .filter(({ f }) => kind === 'white' ? f[0] === 'SWING_DAMAGE_LANDED' : f[0] === 'SPELL_DAMAGE' && f[10] === kind)
  .map(({ f }) => f.slice(advAt(f) + ADV))
  .filter((d) => d[7] === 'nil')
  .map((d) => +d[1]);
const whiteBase = baseOf('white');
const wfBase = baseOf('Windfury Weapon');
console.log(`\nWindfury Weapon: ${wfProcs.length} Procs auf ${eligible.length} mögliche Treffer = ${pct(wfProcs.length, eligible.length)}`);
if (wfBase.length && whiteBase.length) {
  const diff = mean(wfBase) - mean(whiteBase);
  console.log(`  Ø Grundschaden Schlag ${mean(whiteBase).toFixed(1)}, Windfury ${mean(wfBase).toFixed(1)} → +${diff.toFixed(1)} = ${(diff * 14).toFixed(0)}/Waffentempo AP`);
}

// --- Maelstrom: Stapelgewinne pro Treffer unter 5 Stapeln
let stacks = 0;
let gains = 0;
let opp = 0;
const events = mine.map(({ t, f }) => ({ t, f })).sort((a, b) => a.t - b.t);
for (const { f } of events) {
  if (f[0] === 'SWING_DAMAGE_LANDED' || (f[0] === 'SPELL_DAMAGE' && (f[10] === 'Stormstrike' || f[10] === 'Windfury Weapon'))) { if (stacks < 5) opp++; }
  else if (f[10] === 'Maelstrom Weapon' && f[5] === P) {
    if (f[0] === 'SPELL_AURA_APPLIED') { stacks = 1; gains++; }
    else if (f[0] === 'SPELL_AURA_APPLIED_DOSE') { stacks = +f.at(-1)!; gains++; }
    else if (f[0] === 'SPELL_AURA_REMOVED') stacks = 0;
  }
}
console.log(`\nMaelstrom Weapon: ${gains} Stapel auf ${opp} Treffer unter 5 Stapeln = ${pct(gains, opp)} je Treffer`);

// --- Waffen-DoT-Procs (z. B. Gatorbite Rend)
const dots = new Map<string, number>();
for (const { f } of mine) {
  if (f[0] === 'SPELL_PERIODIC_DAMAGE') dots.set(f[10], 0);
}
for (const { f } of mine) {
  if (dots.has(f[10]) && (f[0] === 'SPELL_AURA_APPLIED' || f[0] === 'SPELL_AURA_REFRESH' || f[0] === 'SPELL_MISSED') && f[5] !== P) dots.set(f[10], dots.get(f[10])! + 1);
}
for (const [name, n] of dots) {
  if (!n) continue;
  console.log(`\nDoT „${name}“: ${n} Procs auf ${landed.length} Nahkampftreffer = ${pct(n, landed.length)} je Treffer (PPM = Anteil · 60 / Waffentempo)`);
}

// --- Lightning Shield: Abstand Kugel → nächster Mob-Treffer, ausgelöst oder nicht
const ls = mine.filter(({ f }) => f[0] === 'SPELL_DAMAGE' && f[10] === 'Lightning Shield').map((r) => r.t);
let lsActive = false;
let last = -1e9;
const fired: number[] = [];
const notFired: number[] = [];
for (const { t, f } of rows) {
  if (f[1] === P && f[5] === P && f[10] === 'Lightning Shield') {
    if (f[0] === 'SPELL_AURA_APPLIED') lsActive = true;
    if (f[0] === 'SPELL_AURA_REMOVED') lsActive = false;
  }
  if (f[1] === P && f[0] === 'SPELL_DAMAGE' && f[10] === 'Lightning Shield') last = t;
  if (f[5] === P && f[1] !== P && (f[0] === 'SWING_DAMAGE_LANDED' || f[0] === 'SPELL_DAMAGE') && lsActive && t - last < 10) {
    (ls.some((x) => x - t >= 0 && x - t < 0.25) ? fired : notFired).push(t - last);
  }
}
if (ls.length) {
  const maxNot = Math.max(...notFired.filter((x) => x < Math.min(...fired)), 0);
  console.log(`\nLightning Shield: ${ls.length} Kugeln; kürzester Abstand mit Auslösung ${Math.min(...fired).toFixed(2)} s, längster ohne ${maxNot.toFixed(2)} s → interne Abklingzeit dazwischen`);
}

// --- Stormstrike-Resets
const ssCasts = mine.filter(({ f }) => f[0] === 'SPELL_CAST_SUCCESS' && f[10] === 'Stormstrike').map((r) => r.t);
const avoided = rows.filter(({ f }) => f[5] === P && f[0] === 'SWING_MISSED' && (f[9] === 'DODGE' || f[9] === 'PARRY')).map((r) => r.t);
let early = 0;
let earlyAfterAvoid = 0;
for (let i = 1; i < ssCasts.length; i++) {
  if (ssCasts[i] - ssCasts[i - 1] < 7.9) {
    early++;
    if (avoided.some((x) => x > ssCasts[i - 1] && x < ssCasts[i])) earlyAfterAvoid++;
  }
}
console.log(`\nStormstrike: ${ssCasts.length} Mal, ${early} vor Ablauf der 8 s, davon ${earlyAfterAvoid} nach deinem Ausweichen/Parieren`);
