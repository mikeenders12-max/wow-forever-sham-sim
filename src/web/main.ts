/**
 * Oberfläche des Enhancement-Sims: Export einfügen, Kampf/Talente/Gear/Buffs einstellen,
 * Ergebnisse, Stat Weights, Caps, Rotation und Gear-Optimierer anzeigen.
 * Gerechnet wird in einem Web Worker, damit die Seite flüssig bleibt.
 */
import { countSetPieces, setBonuses } from '../sets.ts';
import defaultExport from '../../test/fixtures/export-troll-52-v2.json' with { type: 'json' };
import { attackTable, spellHitChance } from '../combat.ts';
import { TALENT_LAYOUT } from '../data/talentLayout.ts';
import { iconByItem, iconByName, wowheadItem } from './icons.ts';
import { BUFF_CATEGORY_LABELS, BUFFS, CONSUMABLES, RANKED_BUFFS, rankedKey, rankedName, resolveBuff, type BuffCategory, type BuffDef } from '../data/buffs.ts';
import { COMBAT_CONSTANTS, TALENTS } from '../data/shaman.ts';
import { makeEncounter, type EncounterPreset } from '../encounters.ts';
import { applyGear, GEAR_SLOTS, parseItem, refreshItem, SLOT_LABELS, slotsFor, type Equipped, type GearItem, type GearOptResult, type GearSlot } from '../gear.ts';
import { importExport } from '../import.ts';
import { buffLabel, type TotalCheck } from '../exportBuffs.ts';
import { OWN_TOTEM_RANK } from '../stats.ts';
import type { RotationCandidate } from '../optimize.ts';
import { ALL_ABILITIES, availableAbilities, DEFAULT_ROTATION, simulateLog, type LogEntry, type SimSummary } from '../sim.ts';
import type { CreatureType, Encounter, Imbue, Profile, Race, Spec, Stats } from '../types.ts';
import { availableEleAbilities, ELE_DEFAULT_OPTIONS, ELE_DEFAULT_ROTATION, ELE_DEFAULT_TALENTS } from '../elemental.ts';
import { refDpsPerPoint, type WeightRun } from '../weights.ts';
import { weightsAddonProfiles, weightsPawn, weightsPlain } from '../weightExport.ts';
import { SURVIVAL_ASSUMPTIONS, survivalState, weightProfiles } from '../survival.ts';
import { runJob, type Job, type UpgradeResult } from './jobs.ts';
import type { ItemWeights, UpgradeSuggestion } from '../upgrades.ts';

/** Genauigkeit „Maximal“: rechnen bis zum Ziel-Fehler */
const MAX_ACC = 10;
const isMax = () => state.accuracy >= MAX_ACC;

declare const __WORKER_SRC__: string;

// ------------------------------------------------------------------ Hilfen

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmt = (x: number, d = 1) => (Number.isFinite(x) ? x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');

// ------------------------------------------------------------------ Rechnen im Worker

class Runner {
  private w?: Worker;
  private seq = 0;
  private pending = new Map<number, { job: Job; res: (v: unknown) => void; rej: (e: unknown) => void; prog?: (n: string) => void }>();
  constructor() { this.spawn(); }
  private spawn() {
    try {
      const url = URL.createObjectURL(new Blob([__WORKER_SRC__], { type: 'text/javascript' }));
      const w = new Worker(url);
      w.onmessage = (e) => {
        const { id, result, error, progress } = e.data;
        const p = this.pending.get(id);
        if (!p) return;
        if (progress !== undefined) { p.prog?.(progress); return; }
        this.pending.delete(id);
        if (error) p.rej(new Error(error)); else p.res(result);
      };
      w.onerror = () => { // Worker verboten: alles im Hauptthread rechnen
        this.w = undefined;
        for (const [id, p] of this.pending) { this.pending.delete(id); this.inline(p.job, p.prog).then(p.res, p.rej); }
      };
      this.w = w;
    } catch { this.w = undefined; }
  }
  private inline(job: Job, prog?: (n: string) => void) {
    return new Promise((res, rej) => setTimeout(() => { try { res(runJob(job, prog ?? (() => {}))); } catch (e) { rej(e); } }, 20));
  }
  run<T>(job: Job, prog?: (n: string) => void): Promise<T> {
    if (!this.w) return this.inline(job, prog) as Promise<T>;
    const id = ++this.seq;
    return new Promise<T>((res, rej) => {
      this.pending.set(id, { job, res: res as (v: unknown) => void, rej, prog });
      this.w!.postMessage({ id, job });
    });
  }
  /** Laufende Aufträge abbrechen (neuer Worker) */
  reset() {
    if (!this.w || !this.pending.size) return;
    this.w.terminate();
    for (const p of this.pending.values()) p.rej(new Error('abgebrochen'));
    this.pending.clear();
    this.spawn();
  }
}

const simRunner = new Runner();
const heavyRunner = new Runner();

// ------------------------------------------------------------------ Zustand

interface EncSettings {
  preset: EncounterPreset;
  diff: number;
  duration: number;
  behind: boolean;
  attacksYou: boolean;
  chainCount: number;
  chainGap: number;
  health: number | null;
  armor: number | null;
  creature?: CreatureType | '';
  forest?: boolean;
}

interface State {
  profile: Profile;
  equipped: Equipped;
  bagItems: GearItem[];
  extra: Partial<Stats>;
  enc: EncSettings;
  accuracy: number;
  /** Gewichte-Profil für Pawn/Liste und Upgrades (pve, pvpLeveln, pvp) */
  wprof?: string;
  importWarnings: string[];
  /** Beim Export aktive Buffs und Abgleich der Gesamtwerte */
  exportBuffs?: { buffs: string[]; consumables: string[]; imbue?: Imbue; wellFed: boolean; unknown: string[]; totals: TotalCheck[] };
  tab: string;
  up: { lookahead: number; minQuality: number; includeRaids: boolean; includeClassic: boolean };
  /** Talente der gerade nicht gewählten Spezialisierung (zum Zurückwechseln) */
  otherTalents?: Record<string, number>;
}

const isEle = () => state.profile.spec === 'elemental';

const PRESETS: Record<EncounterPreset, string> = {
  questen: 'Questen (10 Mobs am Stück, mit Trinken)',
  mob: 'Einzelner Mob',
  elite: 'Elite',
  boss: 'Dungeon-Boss',
  raidboss: 'Raid-Boss (+3, von hinten)',
};

function encDefaults(preset: EncounterPreset, level: number, diff: number): EncSettings {
  const e = makeEncounter(preset, level, diff);
  return {
    preset, diff, duration: e.duration, behind: e.behind, attacksYou: e.targetAttacksYou,
    chainCount: e.chainCount ?? 10, chainGap: e.chainGap ?? 4, health: null, armor: null,
  };
}

function fromExport(json: string, keep?: State): State {
  const r = importExport(json);
  const p = r.profile;
  p.buffs = keep?.profile.buffs ?? (p.level >= 10 ? ['strengthOfEarth'] : []);
  p.consumables = keep?.profile.consumables ?? [];
  p.imbue = keep?.profile.imbue ?? p.imbue;
  if (keep?.profile.spec) p.spec = keep.profile.spec;
  if (keep?.profile.ele) p.ele = keep.profile.ele;
  return {
    profile: p,
    equipped: r.equipped,
    bagItems: r.bagItems,
    extra: {},
    enc: keep?.enc ?? encDefaults('questen', p.level, 0),
    accuracy: keep?.accuracy ?? MAX_ACC,
    importWarnings: r.warnings,
    exportBuffs: { buffs: r.detected.buffs, consumables: r.detected.consumables, imbue: r.detected.imbue, wellFed: r.detected.wellFed, unknown: r.detected.unknown, totals: r.totals },
    tab: keep?.tab ?? 'kampf',
    up: keep?.up ?? { lookahead: 0, minQuality: 2, includeRaids: false, includeClassic: true },
  };
}

const STORE = 'enhsim-state-v1';
function load(): State {
  try {
    const s = localStorage.getItem(STORE);
    if (s) return JSON.parse(s) as State;
  } catch { /* ohne Speicher weiter */ }
  return fromExport(JSON.stringify(defaultExport));
}
let state = load();
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* egal */ } };

function encounter(): Encounter {
  const s = state.enc;
  const e = makeEncounter(s.preset, state.profile.level, s.preset === 'raidboss' ? 3 : s.diff);
  e.duration = s.duration;
  e.behind = s.behind;
  e.targetAttacksYou = s.attacksYou;
  if (s.preset === 'questen') { e.chainCount = s.chainCount; e.chainGap = s.chainGap; }
  if (s.health) e.targetHealth = s.health;
  if (s.armor) e.targetArmor = s.armor;
  if (s.creature) e.creatureType = s.creature;
  if (s.forest && s.preset !== 'raidboss') e.forest = true;
  return e;
}

const simProfile = () => applyGear(state.profile, state.equipped, state.extra);
function iterations(enc: Encounter) {
  const base = enc.chainCount && enc.chainCount > 1 ? 600 : enc.kind === 'mob' ? 4000 : 1200;
  return Math.round(base * Math.min(state.accuracy, 3));
}

// ------------------------------------------------------------------ Ergebnisse

let lastSum: SimSummary | undefined;
let weights: WeightRun | undefined;
let rotations: RotationCandidate[] | undefined;
let gearRes: GearOptResult | undefined;
let upRes: UpgradeResult | undefined;
let busy: Record<string, string> = {};
/** Nummer der letzten Rechnung je Art; ältere Ergebnisse gehören zu einer früheren Einstellung und werden verworfen */
const heavyRun: Record<string, number> = {};
let simTimer = 0;

function scheduleSim() {
  clearTimeout(simTimer);
  $('#dps').classList.add('stale');
  simTimer = window.setTimeout(runSim, 200);
}

async function runSim() {
  simRunner.reset();
  const enc = encounter();
  try {
    const prof = simProfile();
    // Erst schnell eine Schätzung zeigen, dann bei „Maximal“ bis zum Ziel-Fehler weiterrechnen
    lastSum = await simRunner.run<SimSummary>({ type: 'sim', profile: prof, enc, iter: iterations(enc) });
    renderResults();
    if (isMax()) {
      $('#precision').textContent = 'Verfeinere auf ±0,05 % …';
      lastSum = await simRunner.run<SimSummary>({ type: 'sim', profile: prof, enc, iter: 0, max: true }, (n) => { $('#precision').textContent = `Verfeinere: ${n}`; });
      renderResults();
    }
  } catch (e) {
    if ((e as Error).message !== 'abgebrochen') showError(e);
  }
}

function showError(e: unknown) {
  $('#errors').textContent = `Fehler: ${(e as Error)?.message ?? e}`;
}

/** Laufende Rechnung verwerfen: Ihr Ergebnis passt nicht mehr zur Einstellung. true, wenn eine lief. */
function dropHeavy(kind: string): boolean {
  heavyRun[kind] = (heavyRun[kind] ?? 0) + 1;
  const was = busy[kind] !== undefined;
  delete busy[kind];
  return was;
}

/** Alle laufenden Rechnungen abbrechen */
function cancelHeavy() {
  for (const kind of Object.keys(busy)) dropHeavy(kind);
  heavyRunner.reset();
}

async function heavy<T>(kind: string, job: Job, done: (r: T) => void) {
  const run = (heavyRun[kind] ?? 0) + 1;
  heavyRun[kind] = run;
  const current = () => heavyRun[kind] === run;
  busy[kind] = 'läuft …';
  renderResults();
  if (kind === 'gear' || kind === 'up') renderControls();
  try {
    const r = await heavyRunner.run<T>(job, (n) => { if (!current()) return; busy[kind] = n; const el = document.getElementById(`busy-${kind}`); if (el) el.textContent = n; });
    if (!current()) return;
    done(r);
  } catch (e) {
    if (!current()) return;
    showError(e);
  }
  delete busy[kind];
  renderResults();
  if (kind === 'gear' || kind === 'up') renderControls();
}

// ------------------------------------------------------------------ Darstellung: Kopf und Ergebnisse

const STAT_LABEL: Record<string, string> = {
  str: 'Stärke', agi: 'Beweglichkeit', sta: 'Ausdauer', int: 'Intelligenz', spi: 'Willenskraft', ap: 'Angriffskraft',
  armor: 'Rüstung', crit: 'Krit 1 %', hit: 'Hit 1 %', spellHit: 'Zauber-Hit 1 %', expertise: 'Expertise 1 %', mp5: 'mp5',
  spellPower: 'Zauberschaden', natureSpellPower: 'Naturschaden', fireSpellPower: 'Feuerschaden', weaponDps: 'Waffen-DPS', spellCrit: 'Zauberkrit 1 %', spellPen: 'Zauberdurchschlag', haste: 'Tempo 1 %',
};

const ABILITY_LABEL: Record<string, string> = {
  rageOfTheFarseer: 'Rage of the Farseer', bloodFury: 'Blood Fury', berserking: 'Berserking', stormstrike: 'Stormstrike',
  earthShockSS: 'Earth Shock (nur mit Stormstrike-Buff)', earthShock: 'Earth Shock', flameShock: 'Flame Shock',
  lightningShield: 'Lightning Shield', searingTotem: 'Searing Totem', fireNova: 'Fire Nova Totem',
  lightningMastery: 'Lightning Mastery', chainLightning: 'Chain Lightning', lightningBolt: 'Lightning Bolt', manaRune: 'Demonic/Dark Rune',
  pullBolt: 'Lightning Bolt (Pull)', maelstromBolt5: 'Lightning Bolt bei 5 Maelstrom', maelstromBolt4: 'Lightning Bolt bei 4 Maelstrom', maelstromBolt3: 'Lightning Bolt bei 3 Maelstrom',
};

function capsRows(sum: SimSummary, enc: Encounter): string {
  const st = sum.stats;
  const lvl = state.profile.level;
  const d = (enc.targetLevel - lvl) * 5;
  const baseMiss = (d > 10 ? 5 + d * 0.2 : 5 + d * 0.1) + (d > 10 ? 1 : 0);
  const spellMiss = (1 - spellHitChance(lvl, enc.targetLevel, 0)) * 100;
  const spellCap = Math.max(0, spellMiss - 1);
  const t = attackTable({ attackerLevel: lvl, targetLevel: enc.targetLevel, hitPct: st.meleeHit, critPct: st.meleeCrit, expertise: st.expertise, behind: enc.behind, white: true });
  const avoid = (5 + d * 0.1);
  const expCap = avoid; // in % weniger Dodge/Parry
  const expNow = st.expertise * COMBAT_CONSTANTS.expertisePerPoint;
  const critCap = 100 * (1 - t.miss - t.dodge - t.parry - t.glance);
  const row = (name: string, now: number, cap: number, note: string) => {
    const pct = cap > 0 ? Math.min(100, (100 * now) / cap) : 100;
    const done = now >= cap - 1e-6;
    return `<tr><th>${name}</th><td class="num">${fmt(now, 1)} %</td><td class="num">${fmt(cap, 1)} %</td>
      <td><div class="meter ${done ? 'full' : ''}"><i style="width:${pct}%"></i></div></td><td class="note">${note}</td></tr>`;
  };
  return [
    row('Nahkampf-Hit', st.meleeHit, baseMiss, st.meleeHit >= baseMiss ? 'erreicht, mehr Hit bringt nichts' : `noch ${fmt(baseMiss - st.meleeHit, 1)} % bis zum Cap`),
    row('Zauber-Hit', st.spellHit, spellCap, st.spellHit >= spellCap ? 'erreicht' : `noch ${fmt(spellCap - st.spellHit, 1)} %, 1 % Fehlschlag bleibt immer`),
    row(enc.behind ? 'Expertise (Ausweichen)' : 'Expertise (Ausweichen + Parieren)', expNow, expCap, 'Forever-Mechanik noch nicht bestätigt'),
    row('Krit (weiße Schläge)', st.meleeCrit, critCap, st.meleeCrit >= critCap ? 'Krit-Cap erreicht' : 'kein Cap in Sicht'),
  ].join('');
}

function renderResults() {
  const sum = lastSum;
  const enc = encounter();
  const p = state.profile;
  const head = $('#who');
  const w = state.equipped.mainHand?.name ?? `${p.weapon.min}-${p.weapon.max} / ${p.weapon.speed}`;
  head.textContent = `${raceName(p.race)} · Level ${p.level} · ${w}`;
  $('#scenario').textContent = `${PRESETS[state.enc.preset]} · Gegner Level ${enc.targetLevel}${enc.behind ? ' · von hinten' : ' · von vorne'}`;
  if (!sum) return;
  $('#dps').classList.remove('stale');
  $('#dps-num').textContent = fmt(sum.dps, 1);
  $('#dps-mini').textContent = `${fmt(sum.dps, 1)} ± ${fmt(sum.dpsStdErr * 1.96, 1)}`;
  $('#dps-err').textContent = `± ${fmt(sum.dpsStdErr * 1.96, 1)}`;
  const facts: string[] = [];
  if (enc.chainCount && enc.chainCount > 1) facts.push(`${fmt(sum.drinkAvg, 1)} s Trinken pro ${enc.chainCount} Mobs`);
  else facts.push(`Kampf Ø ${fmt(sum.avgDuration, 1)} s`);
  facts.push(`Mana-Tiefstand ${Math.round(sum.manaMinAvg)} / ${Math.round(sum.stats.maxMana)}`);
  $('#dps-facts').textContent = facts.join(' · ');
  $('#precision').textContent = `${sum.iterations.toLocaleString('de-DE')} Durchläufe · Fehler ±${fmt((100 * 1.96 * sum.dpsStdErr) / Math.max(sum.dps, 1e-9), 3)} % (95 %)`;

  // Schaden nach Quelle
  const src = Object.entries(sum.bySource).filter(([, v]) => v.damage > 0).sort((a, b) => b[1].damage - a[1].damage);
  const total = src.reduce((a, [, v]) => a + v.damage, 0);
  const max = src[0]?.[1].damage ?? 1;
  $('#sources').innerHTML = src.map(([k, v]) => `
    <div class="bar"><span class="lbl">${esc(k)}</span>
      <span class="track"><i style="width:${(100 * v.damage) / max}%"></i></span>
      <span class="val">${fmt((100 * v.damage) / total, 1)} %</span>
      <span class="sub">${fmt(v.count, 1)}× · Krit ${fmt(v.count ? (100 * v.crits) / v.count : 0, 0)} %</span></div>`).join('');

  const st = sum.stats;
  const facts2: [string, string][] = [
    ['Angriffskraft', fmt(st.ap, 0)], ['Krit', `${fmt(st.meleeCrit, 2)} %`], ['Hit', `${fmt(st.meleeHit, 1)} %`],
    ['Zauberschaden Natur', fmt(st.spNature, 0)], ['Zauberkrit', `${fmt(st.spellCrit, 2)} %`], ['Zauber-Hit', `${fmt(st.spellHit, 1)} %`],
    ['Stärke', fmt(st.str, 0)], ['Beweglichkeit', fmt(st.agi, 0)], ['Intelligenz', fmt(st.int, 0)],
    ['Willenskraft', fmt(st.spi, 0)], ['Mana', fmt(st.maxMana, 0)], ['Regeneration', `${fmt(st.spiritRegen + st.mp5 / 5, 1)}/s`],
    ['Tempo (Buffs, Items)', `+${fmt((st.meleeHaste - 1) * 100, 1)} %`], ['Angriffstempo', `${fmt(simProfile().weapon.speed / st.meleeHaste, 2)} s`],
  ];
  $('#charstats').innerHTML = facts2.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  $('#caps').innerHTML = capsRows(sum, enc);
  const warn = [...state.importWarnings.filter((x) => !/Talent „/.test(x)), ...sum.warnings];
  $('#warnings').innerHTML = warn.map((x) => `<li>${esc(x)}</li>`).join('');
  $('#warnbox').hidden = warn.length === 0;

  // Stat Weights
  const wb = $('#weights');
  if (busy.weights) wb.innerHTML = `<p class="busy" id="busy-weights">${esc(busy.weights)}</p>`;
  else if (weights) {
    const profs = weightProfiles(simProfile(), enc, sum.stats, weights);
    const cur = profs.find((x) => x.id === (state.wprof ?? 'pvpLeveln')) ?? profs[0];
    const sv = survivalState(simProfile(), sum.stats);
    const g = (pw: typeof cur, k: string) => fmt(pw.weights.find((r) => r.stat === k)?.perAp ?? 0, 2);
    const rows = [...weights.weights].sort((a, b) => b.perAp - a.perAp);
    const maxW = Math.max(...rows.map((r) => r.perAp), 1);
    wb.innerHTML = `<div class="scroll"><table class="wt"><thead><tr><th>Wert</th><th class="num">DPS je Punkt</th><th class="num">${isEle() ? 'in Zauberschaden' : 'in AP'}</th><th></th></tr></thead><tbody>${rows.map((r) => `
      <tr><th>${STAT_LABEL[r.stat] ?? r.stat}</th><td class="num">${fmt(r.dpsPerPoint, 3)} <small>± ${fmt(r.stdErr * 1.96, 3)}</small></td>
      <td class="num"><b>${fmt(r.perAp, 2)}</b></td><td class="wbar"><i style="width:${Math.max(0, (100 * r.perAp) / maxW)}%"></i></td></tr>`).join('')}</tbody></table></div>
      <p class="hint">Krit, Hit, Zauber-Hit, Expertise und Tempo pro 1 %, alles andere pro Punkt. ${weights.iterations.toLocaleString('de-DE')} Durchläufe je Wert, ± ist der 95-%-Fehlerbalken.</p>
      <h4>Ausdauer und Rüstung je Profil</h4>
      <div class="scroll"><table class="wt"><thead><tr><th>Profil</th><th class="num">Ausdauer</th><th class="num">Rüstung</th><th>Bedeutung</th></tr></thead><tbody>${profs.map((pw) => `
        <tr><th>${esc(pw.name)}</th><td class="num"><b>${g(pw, 'sta')}</b></td><td class="num"><b>${g(pw, 'armor')}</b></td><td><small>${esc(pw.desc)}</small></td></tr>`).join('')}</tbody></table></div>
      <p class="hint">In ${isEle() ? 'Zauberschaden' : 'AP'}. Hergeleitet, nicht simuliert: ${fmt(sv.health, 0)} HP (${SURVIVAL_ASSUMPTIONS.hpPerSta} je Ausdauer), ${fmt(sv.armor, 0)} Rüstung. Rüstung kürzt beim Questen die Esspause (Mob ungemindert ${fmt(SURVIVAL_ASSUMPTIONS.mobDpsPerLevel * enc.targetLevel, 0)} DPS). Überleben zählt nach Duell-Regel: 1 % mehr effektive HP = 1 % mehr DPS, Rüstung nur gegen ${fmt(100 * SURVIVAL_ASSUMPTIONS.physShare, 0)} % physische Gegner. Resilienz bleibt außen vor.</p>
      <label class="f"><span>Profil für Pawn, Liste und Upgrades</span><select id="wprof">${profs.map((pw) => `<option value="${pw.id}"${pw.id === cur.id ? ' selected' : ''}>${esc(pw.name)}</option>`).join('')}</select></label>
      <h4>Kopieren</h4>
      <div class="copy">${([
        ['addon', 'Für das Addon (/enhsim import, alle Profile, umschalten mit /enhsim profil)', weightsAddonProfiles(profs, { baseDps: weights.baseDps, level: state.profile.level, scenario: PRESETS[state.enc.preset], ppm: state.profile.weaponProcPpm })],
        ['pawn', `Pawn-Importstring (${cur.name})`, weightsPawn(cur.weights, `EnhSim ${state.profile.level} ${PRESETS[state.enc.preset].replace(/ \(.*$/, '')} ${cur.name}`)],
        ['plain', `Liste (${cur.name}, Punkt als Dezimalzeichen)`, weightsPlain(cur.weights)],
      ] as [string, string, string][]).map(([id, label, text]) => `<label class="f"><span>${label}</span><textarea readonly rows="${id === 'plain' ? 6 : 3}" id="copy-${id}">${esc(text)}</textarea></label><button class="copybtn" data-copy="copy-${id}">Kopieren</button>`).join('')}</div>`;
  } else wb.innerHTML = '<p class="hint">Rechnet jeden Wert mit denselben Zufallszahlen nach, dauert ein paar Sekunden.</p>';

  // Rotation
  const rot = (state.profile.rotation?.length ? state.profile.rotation : isEle() ? ELE_DEFAULT_ROTATION : DEFAULT_ROTATION) as string[];
  const avail = (isEle() ? availableEleAbilities(simProfile()) : availableAbilities(simProfile(), enc)) as string[];
  ($('#rotation-go') as HTMLButtonElement).disabled = isEle();
  $('#rotation-go').title = isEle() ? 'Für Elementar stellst du die Rotation im Tab Charakter ein' : '';
  $('#rotation-now').innerHTML = rot.filter((a) => avail.includes(a)).map((a) => `<li>${ABILITY_LABEL[a] ?? a}</li>`).join('');
  $('#rotation-custom').hidden = !state.profile.rotation?.length;
  const rb = $('#rotations');
  if (busy.rotation) rb.innerHTML = `<p class="busy" id="busy-rotation">${esc(busy.rotation)}</p>`;
  else if (rotations) {
    rb.innerHTML = rotations.map((r, i) => `<div class="rot"><div><b>${fmt(r.dps, 1)} DPS</b> <small>± ${fmt(r.stdErr * 1.96, 1)}</small>
      <p>${r.rotation.map((a) => ABILITY_LABEL[a] ?? a).join(' › ') || 'nur Auto-Attack'}</p></div>
      <button class="ghost" data-rot="${i}">Übernehmen</button></div>`).join('');
  } else rb.innerHTML = '';
  renderTimeline();
}

// ------------------------------------------------------------------ Kampfablauf

let timeline: { log: LogEntry[]; dps: number; until: number } | undefined;
let timelineAll = false;

function makeTimeline() {
  const enc = { ...encounter(), chainCount: 1 };
  const until = Math.min(enc.duration, 60);
  const { result, log } = simulateLog(simProfile(), enc, 7);
  timeline = { log: log.filter((e) => e.t <= until + 1e-9), dps: result.dps, until };
}

const ts = (t: number) => t.toFixed(1).replace('.', ',');

function renderTimeline() {
  const box = document.getElementById('timeline');
  if (!box) return;
  if (!timeline) { box.innerHTML = ''; return; }
  const rows: string[] = [];
  const log = timeline.log;
  let busyUntil = 0; // GCD oder Zauber
  let castUntil = 0;
  let lastCastT = 0;
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (e.type === 'mob') { rows.push(`<tr class="mob"><td>${ts(e.t)}</td><td colspan="4">${esc(e.name)}</td></tr>`); continue; }
    if (e.type === 'cast') {
      // Pause vor dieser Aktion: GCD/Zauber oder alles auf Abklingzeit
      const gap = e.t - lastCastT;
      if (rows.length > 1 && gap > 0.05) {
        const why = castUntil >= e.t - 0.05 ? 'Zauber wird gewirkt' : busyUntil >= e.t - 0.05 ? 'globale Abklingzeit' : 'nichts bereit, nur Nahkampf';
        rows.push(`<tr class="gap"><td></td><td colspan="4">${ts(gap)} s warten (${why})</td></tr>`);
      }
      // Ergebnisse direkt nach dem Cast zum selben Zeitpunkt
      const res: string[] = [];
      let j = i + 1;
      for (; j < log.length && (log[j].fromCast || (e.name === 'pullBolt' && log[j].name === 'Lightning Bolt (Pull)')); j++) {
        const h = log[j];
        if (h.type === 'miss') res.push(`${esc(h.name)}: verfehlt`);
        else if (h.amount !== undefined) res.push(`${esc(h.name)} ${Math.round(h.amount)}${h.crit ? ' Krit' : ''}`);
      }
      const label = e.name === 'manaPotion' ? `Manatrank (+${Math.round(e.amount ?? 0)} Mana)` : e.name === 'manaRune' ? `Rune (+${Math.round(e.amount ?? 0)} Mana)` : ABILITY_LABEL[e.name] ?? e.name;
      const cd = e.cdUntil && e.cdUntil > e.t + 1.6 ? `wieder bereit bei ${ts(e.cdUntil)} s` : '';
      rows.push(`<tr class="cast"><td>${ts(e.t)}</td><td><b>${esc(label)}</b></td><td>${res.join('<br>')}</td><td class="num">${Math.round(e.mana)}</td><td class="hint">${cd}</td></tr>`);
      if (e.name !== 'manaPotion' && e.name !== 'manaRune') { busyUntil = Math.max(busyUntil, e.gcdUntil ?? e.t, e.castEnd ?? e.t); castUntil = Math.max(castUntil, e.castEnd ?? 0); lastCastT = e.t; }
      i = j - 1;
      continue;
    }
    if (timelineAll) {
      rows.push(`<tr class="hitrow"><td>${ts(e.t)}</td><td>${esc(e.name)}</td><td>${e.type === 'miss' ? 'verfehlt' : `${Math.round(e.amount ?? 0)}${e.crit ? ' Krit' : ''}`}</td><td class="num">${Math.round(e.mana)}</td><td></td></tr>`);
    }
  }
  box.innerHTML = `<p class="hint">Ein einzelner simulierter Kampf, die ersten ${ts(timeline.until)} s (${fmt(timeline.dps, 1)} DPS in diesem Durchlauf). Zufall wie im echten Spiel, deshalb sieht jeder Durchlauf etwas anders aus.</p>
    <label class="c"><input type="checkbox" id="tl-all" ${timelineAll ? 'checked' : ''}><span>Auch Nahkampfschläge, Windfury und Procs zeigen</span></label>
    <div class="scroll tl"><table class="tl"><thead><tr><th>Zeit</th><th>Aktion</th><th>Ergebnis</th><th class="num">Mana</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

// ------------------------------------------------------------------ Darstellung: Eingaben

const RACES: [Race, string][] = [['orc', 'Orc'], ['tauren', 'Tauren'], ['troll', 'Troll'], ['dwarf', 'Zwerg'], ['skyborne', 'Skyborne']];
const raceName = (r: Race) => RACES.find(([k]) => k === r)?.[1] ?? r;
const IMBUES: [Imbue, string][] = [['rockbiter', 'Rockbiter Weapon'], ['windfury', 'Windfury Weapon'], ['flametongue', 'Flametongue Weapon'], ['none', 'keine']];

const num = (id: string, label: string, value: number | null, attrs = '', unit = '') =>
  `<label class="f"><span>${label}</span><span class="in"><input id="${id}" type="number" inputmode="decimal" value="${value ?? ''}" ${attrs}>${unit ? `<em>${unit}</em>` : ''}</span></label>`;
const sel = (id: string, label: string, opts: [string, string][], value: string) =>
  `<label class="f"><span>${label}</span><select id="${id}">${opts.map(([k, v]) => `<option value="${esc(k)}" ${k === value ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
const chk = (id: string, label: string, on: boolean) => `<label class="c"><input id="${id}" type="checkbox" ${on ? 'checked' : ''}><span>${label}</span></label>`;

function tabKampf(): string {
  const s = state.enc;
  return `
    ${sel('enc-preset', 'Szenario', Object.entries(PRESETS) as [string, string][], s.preset)}
    <div class="row">
      ${s.preset === 'raidboss' ? '' : num('enc-diff', 'Gegner-Level relativ', s.diff, 'min="-10" max="5" step="1"')}
      ${num('enc-duration', s.preset === 'mob' || s.preset === 'questen' || s.preset === 'elite' ? 'Max. Kampfdauer' : 'Kampfdauer', s.duration, 'min="10" max="900" step="5"', 's')}
    </div>
    ${s.preset === 'questen' ? `<div class="row">${num('enc-chain', 'Mobs am Stück', s.chainCount, 'min="1" max="40"')}${num('enc-gap', 'Laufweg zwischen Mobs', s.chainGap, 'min="0" max="60"', 's')}</div>` : ''}
    <div class="row">
      ${num('enc-health', 'Gegner-Leben (leer = Schätzung)', s.health, 'min="0" step="100"')}
      ${num('enc-armor', 'Gegner-Rüstung (leer = Schätzung)', s.armor, 'min="0" step="100"')}
    </div>
    ${chk('enc-behind', 'Hinter dem Gegner (kein Parieren)', s.behind)}
    ${chk('enc-attacks', 'Gegner greift dich an (Lightning Shield)', s.attacksYou)}
    <div class="row">
      ${sel('enc-creature', 'Gegnertyp', [['', 'egal / gemischt'], ['humanoid', 'Humanoid'], ['beast', 'Wildtier'], ['undead', 'Untot'], ['demon', 'Dämon'], ['elemental', 'Elementar'], ['dragonkin', 'Drachkin'], ['giant', 'Riese'], ['mechanical', 'Mechanisch']], s.creature ?? '')}
    </div>
    ${s.preset === 'raidboss' ? '' : chk('enc-forest', 'Kampf in Wald- oder Graslandgebiet (Forever-Items mit dreifachem Effekt)', !!s.forest)}
    ${sel('acc', 'Genauigkeit', [['0.5', 'Schnell'], ['1', 'Normal'], ['3', 'Genau'], [String(MAX_ACC), 'Maximal: bis ±0,05 % Fehler']], String(state.accuracy))}
    <p class="hint">Maximal rechnet so lange, bis die DPS auf ±0,05 % und jedes Stat Weight auf ±0,05 AP bzw. Zauberschaden (oder 1 %) genau sind. Das dauert Sekunden bis etwa eine Minute; der Fortschritt steht oben.</p>`;
}

const SPECS: [Spec, string][] = [['enhancement', 'Verstärkung'], ['elemental', 'Elementar']];

function eleOptions(): string {
  const o = { ...ELE_DEFAULT_OPTIONS, ...(state.profile.ele ?? {}) };
  return `
    <h4>Elementar-Rotation</h4>
    ${sel('ele-lm', 'Während Lightning Mastery', [['chainLightning', 'Chain Lightning spammen'], ['lightningBolt', 'Lightning Bolt spammen']], o.lmSpell)}
    ${num('ele-clmin', 'Chain Lightning nur über', Math.round(o.clMinMana * 100), 'min="0" max="100" step="5"', '% Mana')}
    ${num('ele-down', 'Unter diesem Mana Lightning Bolt zwei Ränge tiefer', Math.round(o.downrankBelow * 100), 'min="0" max="100" step="5"', '%')}
    ${chk('ele-fs', 'Flame Shock aufrechterhalten', o.flameShock)}
    ${chk('ele-searing', 'Searing Totem stellen', o.searingTotem)}
    <p class="hint">Bei 0 % wirkt Chain Lightning immer, wenn es bereit ist. Bei langen Kämpfen (5 Minuten und mehr) sind 40 % meist besser, weil sonst das Mana knapp wird.</p>`;
}

function tabChar(): string {
  const p = state.profile;
  const kr = p.knownRanks ?? {};
  return `
    ${sel('p-spec', 'Spezialisierung', SPECS, p.spec ?? 'enhancement')}
    <div class="row">
      ${num('p-level', 'Level', p.level, 'min="1" max="60"')}
      ${sel('p-race', 'Rasse', RACES, p.race)}
    </div>
    ${isEle() ? eleOptions() : `${sel('p-imbue', 'Waffen-Imbue', IMBUES, p.imbue)}
    ${chk('p-pull', 'Kampf mit Lightning Bolt eröffnen', !!p.pullWithLightningBolt)}`}
    <h4>Gelernte Ränge</h4>
    <p class="hint">Aus dem Export. In Forever gibt es höhere Ränge teils nur über Tafeln.</p>
    <div class="ranks">${Object.entries(kr).map(([k, v]) => `<span>${esc(k)} <b>${v || '–'}</b></span>`).join('') || '<span>alle Ränge bis zum Level</span>'}</div>`;
}

function talentPoints() {
  const used = Object.values(state.profile.talents).reduce((a, b) => a + b, 0);
  const avail = Math.max(0, state.profile.level - 9) + (state.profile.bonusTalentPoints ?? 0);
  return { used, avail };
}

const TREES: Record<string, string> = { elemental: 'Elementar', enhancement: 'Verstärkung', restoration: 'Wiederherstellung' };
let talentTree = 'enhancement';

function treePoints(tree: string): number {
  return Object.entries(state.profile.talents).reduce((a, [id, v]) => a + (TALENTS[id]?.tree === tree ? v : 0), 0);
}

function tabTalente(): string {
  const { used, avail } = talentPoints();
  const inTree = treePoints(talentTree);
  const nodes = Object.entries(TALENTS).filter(([id, t]) => t.tree === talentTree && TALENT_LAYOUT[id]);
  const cells = nodes.map(([id, t]) => {
    const L = TALENT_LAYOUT[id];
    const r = state.profile.talents[id] ?? 0;
    const cls = r === 0 ? 'zero' : r >= t.maxRank ? 'max' : 'part';
    const locked = r === 0 && inTree < (L.row - 1) * 5 ? ' locked' : '';
    const tip = `${t.name} ${r}/${t.maxRank}\nLinksklick +1, Rechtsklick −1${t.meta.quelle ? `\n${t.meta.quelle}` : ''}`;
    return `<button class="tnode ${cls}${locked}" data-tal="${id}" style="grid-row:${L.row};grid-column:${L.col}" title="${esc(tip)}">${iconByName(L.icon, 40)}<b>${r}/${t.maxRank}</b></button>`;
  }).join('');
  const list = nodes.filter(([id]) => (state.profile.talents[id] ?? 0) > 0)
    .map(([id, t]) => `<li><span>${esc(t.name)}</span><b>${state.profile.talents[id]}/${t.maxRank}</b></li>`).join('');
  return `
    <p class="tp" id="tp">${used} von ${avail} Punkten vergeben</p>
    <div class="ttabs">${Object.entries(TREES).map(([tree, name]) => `<button data-tree="${tree}" class="${tree === talentTree ? 'on' : ''}">${name} (${treePoints(tree)})</button>`).join('')}</div>
    <div class="tree">${cells}</div>
    <ul class="tlist">${list || '<li class="hint">Keine Punkte in diesem Baum</li>'}</ul>
    ${num('p-bonus', 'Bonus-Talentpunkte (Legacy)', p0(state.profile.bonusTalentPoints), 'min="0" max="20"')}
    <p class="hint">Linksklick setzt einen Punkt, Rechtsklick nimmt ihn zurück. Gezeigt werden die Talente, die den Schaden beeinflussen. Die Anordnung folgt Classic, weil Forever seine Baum-Positionen nicht veröffentlicht.</p>`;
}

function setTalent(id: string, delta: number) {
  const t = TALENTS[id];
  const v = Math.max(0, Math.min(t.maxRank, (state.profile.talents[id] ?? 0) + delta));
  if (v > 0) state.profile.talents[id] = v; else delete state.profile.talents[id];
  changed({ controls: true });
}
const p0 = (x: number | undefined) => x ?? 0;

function statLine(s: Partial<Stats>): string {
  const short: Record<string, string> = { str: 'Str', agi: 'Agi', sta: 'Sta', int: 'Int', spi: 'Wil', ap: 'AP', crit: '% Krit', hit: '% Hit', spellPower: 'ZS', natureSpellPower: 'Natur', fireSpellPower: 'Feuer', spellCrit: '% ZKrit', spellHit: '% ZHit', mp5: 'mp5', expertise: 'Exp', haste: '% Tempo', spellPen: 'ZDurchschlag' };
  // Krit nur für Nahkampf steht intern als Krit mit negativem Zauberkrit
  if ((s.spellCrit ?? 0) < 0) { s = { ...s }; short.crit = '% Nahkampfkrit'; delete s.spellCrit; }
  return Object.entries(s).filter(([, v]) => v).map(([k, v]) => `${k === 'crit' || k === 'hit' || k === 'spellCrit' || k === 'spellHit' ? fmt(v as number, 1) : v} ${short[k] ?? k}`).join(', ');
}

function itemOptions(slot: GearSlot): GearItem[] {
  const all = [...Object.values(state.equipped).filter((x): x is GearItem => !!x), ...state.bagItems];
  const seen = new Set<string>();
  return all.filter((it) => slotsFor(it.kind).includes(slot) && !seen.has(it.key) && seen.add(it.key));
}

/** Aktive Set-Boni des angelegten Gears, mit Hinweis, was simuliert wird */
function setBonusBox(): string {
  const pieces = countSetPieces(Object.values(state.equipped).map((it) => it?.itemId));
  const r = setBonuses(pieces);
  if (!r.active.length) return '';
  return `<h4>Set-Boni</h4>${r.active.map((a) => `<p class="setb"><b>${esc(a.name)}</b> (${a.pieces} Teile)<br>${a.bonuses.map((b) =>
    `<span class="${b.modeled ? 'ok' : b.note && /nicht simuliert|nicht umgesetzt|nicht hinterlegt|getroffen/.test(b.note) ? 'warn' : 'hint'}">${b.pieces ? `(${b.pieces}) ` : ''}${esc(b.text)}${b.modeled ? ' ✓' : ` – ${esc(b.note ?? '')}`}</span>`).join('<br>')}</p>`).join('')}
    <p class="hint">Set-Boni aus wowsims/forever (Spieldaten und gemessene Proc-Raten). ✓ = in der Sim eingerechnet.</p>`;
}

function tabGear(): string {
  const g = gearRes;
  const bagCount = state.bagItems.length;
  const optimizer = busy.gear
    ? `<p class="busy" id="busy-gear">${esc(busy.gear)}</p>`
    : g ? `<div class="gearres"><p><b>${g.changes.length ? `+${fmt(g.bestDps - g.baseDps, 1)} DPS` : 'Dein Gear ist schon das beste'}</b>
        ${g.changes.length ? `(${fmt(g.baseDps, 1)} → ${fmt(g.bestDps, 1)})` : ''} · ${g.evaluated} Kombinationen</p>
        ${g.changes.map((c) => `<p class="chg"><span>${SLOT_LABELS[c.slot]}</span> ${esc(c.from?.name ?? 'leer')} → <b>${esc(c.to?.name ?? 'leer')}</b></p>`).join('')}
        ${g.changes.length ? '<button id="gear-apply">Übernehmen</button>' : ''}</div>` : '';
  return `
    <div class="opt"><button id="gear-opt" ${busy.gear ? 'disabled' : ''}>Bestes Gear aus Taschen</button>
      <span class="hint">${bagCount} anlegbare Items aus Taschen und Bank${bagCount === 0 ? ' (Addon 0.4 exportieren)' : ''}</span></div>
    ${optimizer}
    <div class="scroll"><table class="gear"><tbody>${GEAR_SLOTS.map((slot) => {
      const cur = state.equipped[slot];
      const opts = itemOptions(slot);
      const ic = cur?.itemId ? `<a href="${wowheadItem(cur.itemId)}" target="_blank" rel="noopener" title="Auf Wowhead öffnen">${iconByItem(cur.itemId, 22)}</a>` : '';
      return `<tr><th>${SLOT_LABELS[slot]}</th><td><div class="gsel">${ic}
        <select data-slot="${slot}"><option value="">– leer –</option>${opts.map((it) => `<option value="${esc(it.key)}" ${it.key === cur?.key ? 'selected' : ''} ${it.unusable ? 'disabled' : ''}>${esc(it.name)}${it.where === 'bank' ? ' (Bank)' : it.where === 'bag' ? ' (Tasche)' : it.where === 'manual' ? ' (eigenes)' : ''}${it.unusable ? ` – ${esc(it.unusable)}` : ''}</option>`).join('')}</select></div>
        <small>${esc(statLine(cur?.stats ?? {}))}${cur?.weapon ? ` · ${cur.weapon.min}-${cur.weapon.max} / ${fmt(cur.weapon.speed, 2)}` : ''}${cur && (cur.procs?.length || cur.uses?.length || cur.procBuffs?.length || cur.weapon?.procs?.length) ? ` · <span class="ok" title="${esc([...(cur.weapon?.procs ?? []), ...(cur.procs ?? []), ...(cur.uses ?? []), ...(cur.procBuffs ?? [])].map((x) => x.text + ('rateSource' in x && x.rateSource ? ` [${x.ppm !== undefined ? fmt(x.ppm, 2) + ' Procs/min' : Math.round((x.chance ?? 0) * 100) + ' % je Treffer'}, ${x.rateSource}]` : '')).join('\n'))}">Effekt simuliert</span>` : ''}${cur?.unmodeled.length ? ` · <span class="warn" title="${esc(cur.unmodeled.join('\n'))}">Effekt nicht simuliert</span>` : ''}</small></td></tr>`;
    }).join('')}</tbody></table></div>
    ${setBonusBox()}
    ${num('p-ppm', 'Waffen-Procs pro Minute („Chance on hit“)', state.profile.weaponProcPpm ?? 1, 'min="0" max="10" step="0.1"')}
    <p class="hint">Forever nennt keine Proc-Raten. 1,0 pro Minute ist die übliche Classic-Annahme. Schaden-Procs (Blutung, Schattenblitz, Gift) werden simuliert, Heilung und Debuffs nicht.</p>
    <h4>Item von Hand hinzufügen</h4>
    <p class="hint">Tooltip-Text einfügen, eine Zeile pro Tooltip-Zeile. Erste Zeile ist der Name, Typ als „Head“, „Two-Hand | Axe“ usw.</p>
    <textarea id="item-text" rows="5" placeholder="Helm of Exile&#10;Head | Mail&#10;+11 Agility&#10;+18 Intellect"></textarea>
    <button class="ghost" id="item-add">Zur Auswahl hinzufügen</button>
    <h4>Korrektur auf die Gear-Werte</h4>
    <div class="row3">${(['str', 'agi', 'int', 'spi', 'ap', 'crit', 'hit', 'spellPower', 'mp5'] as (keyof Stats)[]).map((k) => num(`x-${k}`, STAT_LABEL[k]?.replace(' 1 %', ' %') ?? k, state.extra[k] ?? 0, 'step="1"')).join('')}</div>`;
}

const BUFF_STAT_SHORT: Partial<Record<keyof Stats, string>> = {
  str: 'Str', agi: 'Agi', sta: 'Sta', int: 'Int', spi: 'Spi', ap: 'AP', crit: '% Krit', spellCrit: '% Zauberkrit', mp5: 'mp5', spellPower: 'SP',
};
function buffStatsText(d: BuffDef): string {
  return Object.entries(d.stats ?? {}).map(([k, v]) => `+${v}${(BUFF_STAT_SHORT[k as keyof Stats] ?? k).startsWith('%') ? '' : ' '}${BUFF_STAT_SHORT[k as keyof Stats] ?? k}`).join(', ');
}

function tabBuffs(): string {
  const cats = Object.keys(BUFF_CATEGORY_LABELS) as BuffCategory[];
  const lvl = state.profile.level;
  const raid = state.enc.preset === 'raidboss';
  // Gerankte Buffs nur einmal (Präfix), der Rang ergibt sich aus dem Level
  const rankedSeen = new Set<string>();
  const all: [string, BuffDef, 'buffs' | 'consumables'][] = [];
  for (const [k, d] of Object.entries(BUFFS)) {
    const key = rankedKey(k);
    if (key) { if (rankedSeen.has(key)) continue; rankedSeen.add(key); all.push([key, d, 'buffs']); }
    else all.push([k, d, 'buffs']);
  }
  for (const [k, d] of Object.entries(CONSUMABLES)) all.push([k, d, 'consumables']);
  const active = new Set([...state.profile.buffs, ...state.profile.consumables]);
  return exportBuffsBox() + cats.map((cat) => {
    const groups = new Map<string, [string, BuffDef, 'buffs' | 'consumables'][]>();
    for (const e of all.filter(([, d]) => d.cat === cat)) {
      const g = e[2] === 'buffs' ? e[0] : e[1].group ?? e[0];
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g)!.push(e);
    }
    const head = cat === 'welt'
      ? `<h4>${BUFF_CATEGORY_LABELS[cat]} <small class="${raid ? 'warn' : 'hint'}">${raid ? 'wirken im Raid nicht, werden ignoriert' : 'nur in der Welt und in Dungeons, nicht im Raid'}</small></h4>`
      : `<h4>${BUFF_CATEGORY_LABELS[cat]}</h4>`;
    return `${head}<div class="buffs">${[...groups.entries()].map(([g, list]) => {
      if (list.length === 1) {
        const [id, d, where] = list[0];
        if (RANKED_BUFFS[id]) {
          const own = OWN_TOTEM_RANK[id] ? state.profile.knownRanks?.[OWN_TOTEM_RANK[id]] : undefined;
          const r = resolveBuff(id, lvl, own);
          const rank = /R(\d+)$/.exec(r.def!.name)?.[1];
          const info = r.tooLow ? `erst ab Level ${r.def!.minLevel}` : `Level ${lvl}: Rang ${rank}${buffStatsText(r.def!) ? `, ${buffStatsText(r.def!)}` : ''}`;
          return `<label class="c"><input type="checkbox" data-buff="${id}" data-where="buffs" ${active.has(id) ? 'checked' : ''}><span>${esc(rankedName(id))} <small class="${r.tooLow ? 'warn' : 'hint'}">${esc(info)}</small></span></label>`;
        }
        return `<label class="c${raid && d.cat === 'welt' ? ' off' : ''}"><input type="checkbox" data-buff="${id}" data-where="${where}" ${active.has(id) ? 'checked' : ''}><span>${esc(d.name)}</span></label>`;
      }
      const cur = list.find(([id]) => active.has(id))?.[0] ?? '';
      const title = g === 'food' ? 'Essen' : list[0][1].name.replace(/ R\d+$/, '').replace(/ \(.*$/, '');
      return `<label class="f"><span>${esc(title)}</span><select data-group="${g}" data-where="${list[0][2]}">
        <option value="">keins</option>${list.map(([id, d]) => `<option value="${id}" ${id === cur ? 'selected' : ''}>${esc(d.name)}${d.minLevel > lvl ? ` · erst ab ${d.minLevel}` : ''}</option>`).join('')}</select></label>`;
    }).join('')}</div>`;
  }).join('') + '<p class="hint">Buffs mit Rängen nehmen automatisch den höchsten Rang, den es auf deinem Level gibt. Werte sind Classic-Werte, solange Forever-Tooltips fehlen.</p>';
}

/** Kasten „Beim Export aktiv“ mit Übernehmen-Knopf und Abgleich Spiel/Sim */
function exportBuffsBox(): string {
  const eb = state.exportBuffs;
  if (!eb) return '';
  const names = [...eb.buffs, ...eb.consumables].map(buffLabel);
  if (eb.imbue) names.push(`Imbue: ${eb.imbue[0].toUpperCase()}${eb.imbue.slice(1)}`);
  if (eb.wellFed) names.push('Well Fed (welches Essen, sagt das Spiel nicht)');
  const totals = eb.totals.length
    ? `<table class="tl"><tr><th>Charakterfenster</th><th>Spiel</th><th>Sim</th><th></th></tr>${eb.totals.map((t) => `<tr><td>${esc(t.name)}</td><td>${fmt(t.game, 2)}</td><td>${fmt(t.sim, 2)}</td><td class="${t.ok ? 'ok' : 'warn'}">${t.ok ? '✓' : 'weicht ab'}</td></tr>`).join('')}</table>`
    : '';
  return `<h4>Beim Export aktiv</h4>
    <p class="hint">Du musst vor dem Export keine Buffs mehr entfernen: Grundwerte und Gear werden ohne Buffs übernommen.
    ${names.length ? `Erkannt: <b>${esc(names.join(', '))}</b>.` : 'Keine Buffs erkannt.'}
    ${eb.unknown.length ? (eb.totals.length && eb.totals.every((t) => t.ok)
      ? ` Ohne Einfluss auf deine Werte: ${esc(eb.unknown.join(', '))}.`
      : ` <span class="warn">Unbekannt (wirken nicht in der Sim): ${esc(eb.unknown.join(', '))}</span>`) : ''}</p>
    ${names.length ? '<button id="take-export-buffs">Diese Buffs zur Sim hinzufügen</button>' : ''}
    ${totals}`;
}

const UP_SLOT: Record<string, string> = {
  head: 'Kopf', neck: 'Hals', shoulder: 'Schultern', back: 'Rücken', chest: 'Brust', wrist: 'Handgelenke', hands: 'Hände',
  waist: 'Taille', legs: 'Beine', feet: 'Füße', finger: 'Ringe', trinket: 'Schmuck', twoHand: 'Zweihandwaffe',
  mainHand: 'Waffe', offHand: 'Schildhand', relic: 'Totem',
};

function upItem(u: UpgradeSuggestion, dpsPerAp: number): string {
  const where = u.where.slice(0, 3).map((w) => `${esc(w.instance)} · ${esc(w.from)}${w.chance ? ` (${fmt(w.chance, w.chance < 1 ? 1 : 0)} %)` : ''}${w.minLevel > state.profile.level ? ` · ab Level ${w.minLevel}` : ''}`).join('<br>');
  const dps = dpsPerAp > 0 ? ` ≈ +${fmt(u.gain * dpsPerAp, 1)} DPS` : '';
  const owned = [...state.bagItems, ...Object.values(state.equipped)].find((x) => x && x.name === u.name);
  const name = u.id ? `<a class="q${u.quality}" href="${wowheadItem(u.id)}" target="_blank" rel="noopener"><b>${esc(u.name)}</b></a>` : `<b class="q${u.quality}">${esc(u.name)}</b>`;
  return `<div class="up">${u.id ? `<a href="${wowheadItem(u.id)}" target="_blank" rel="noopener" class="upic">${iconByItem(u.id, 36)}</a>` : iconByItem(undefined, 36)}<div><p>${name}${owned ? ` <span class="own">hast du schon (${owned.where === 'bank' ? 'Bank' : 'Tasche'})</span>` : ''} <span class="gain">+${fmt(u.gain, 0)} ${isEle() ? 'Zauberschaden' : 'AP'}${dps}</span></p>
    <p class="src">${where}</p>
    <p class="hint">${esc(statLine(u.stats))}${u.weapon ? ` · ${u.weapon.min}-${u.weapon.max} / ${fmt(u.weapon.speed, 2)}` : ''}${u.reqLevel ? ` · benötigt Level ${u.reqLevel}` : ''}${u.notes.length ? `<br>${u.notes.map(esc).join('<br>')}` : ''}</p></div></div>`;
}

function tabDungeon(): string {
  const u = state.up;
  const r = upRes;
  const res = busy.up
    ? `<p class="busy" id="busy-up">${esc(busy.up)}</p>`
    : r ? (r.slots.filter((x) => x.upgrades.length).map((x) => `<h4>${UP_SLOT[x.slot] ?? x.slot} <small class="hint">jetzt: ${x.current.map((c) => esc(c.name)).join(', ')}</small></h4>${x.upgrades.map((it) => upItem(it, r.dpsPerAp)).join('')}`).join('')
      || '<p>Keine Upgrades gefunden. Mehr Level-Vorlauf oder Raids einbeziehen.</p>') + `<p class="hint">Bewertet mit Stat Weights für „${esc(PRESETS[state.enc.preset])}“ (${r.weightsFrom}). Waffen sind einzeln simuliert, weil das Waffentempo in den Weights nicht steckt. Procs (mit der Proc-Rate aus dem Reiter Gear) und Benutzen-Effekte (gemittelt über die Abklingzeit) sind eingerechnet, gewonnene und verlorene Set-Boni per Simulation.</p>`
    : '';
  return `
    <p class="hint">Sucht in allen Dungeons (Bosse, Trash, Quests) Items, die besser sind als dein angelegtes Gear. Bewertet wird für das Szenario im Reiter „Kampf“.</p>
    <div class="row">
      ${num('up-ahead', 'Level-Vorlauf', u.lookahead, 'min="0" max="15"', 'Level')}
      ${sel('up-quality', 'Mindest-Qualität', [['2', 'Grün und besser'], ['3', 'Blau und besser'], ['4', 'Nur Episch']], String(u.minQuality))}
    </div>
    ${chk('up-raids', 'Raids einbeziehen', u.includeRaids)}
    ${chk('up-classic', 'Items, die nur aus Classic bekannt sind', u.includeClassic)}
    <div class="opt"><button id="up-go" ${busy.up ? 'disabled' : ''}>Upgrades suchen</button></div>
    ${res}`;
}

function tabImport(): string {
  return `
    <p>Im Spiel <code>/enhexport</code> eingeben, im Fenster Strg+A und Strg+C, dann hier einfügen. Addon 0.4 exportiert auch Taschen und Bank (Bank einmal öffnen). Buffs, Elixiere und Imbue dürfen aktiv sein, sie werden erkannt und herausgerechnet.</p>
    <textarea id="import-text" rows="8" placeholder='{"exporter":"EnhSimExport", …}'></textarea>
    ${chk('import-keep', 'Buffs und Kampfeinstellungen behalten', true)}
    <button id="import-go">Importieren</button>
    <p class="hint" id="import-msg"></p>
    <h4>Zurücksetzen</h4>
    <button class="ghost" id="reset">Beispiel-Schamanen laden (Troll 52)</button>`;
}

const TABS: [string, string, () => string][] = [
  ['kampf', 'Kampf', tabKampf], ['char', 'Charakter', tabChar], ['talente', 'Talente', tabTalente],
  ['gear', 'Gear', tabGear], ['dungeon', 'Dungeons', tabDungeon], ['buffs', 'Buffs', tabBuffs], ['import', 'Import', tabImport],
];

function renderControls() {
  $('#tabs').innerHTML = TABS.map(([id, name]) => `<button role="tab" data-tab="${id}" aria-selected="${state.tab === id}">${name}</button>`).join('');
  const t = TABS.find(([id]) => id === state.tab) ?? TABS[0];
  $('#panel').innerHTML = t[2]();
}

// ------------------------------------------------------------------ Eingaben verarbeiten

function changed(opts: { controls?: boolean } = {}) {
  save();
  // Laufende Gewichte, Rotation, Gear-Suche und Upgrades gelten noch für die alte Einstellung
  const panelBusy = busy.gear !== undefined || busy.up !== undefined;
  cancelHeavy();
  weights = undefined;
  rotations = undefined;
  timeline = undefined;
  gearRes = undefined;
  upRes = undefined;
  if (opts.controls || panelBusy) renderControls();
  renderResults();
  scheduleSim();
}

/** Suchoptionen der Upgrades: betrifft nur die Upgrade-Suche, Gewichte und Rotation bleiben gültig */
function upOptionChanged() {
  const shown = upRes !== undefined;
  upRes = undefined;
  save();
  const wasBusy = dropHeavy('up');
  if (wasBusy && !Object.keys(busy).length) heavyRunner.reset();
  if (wasBusy || shown) renderControls();
}

const numVal = (el: HTMLInputElement) => (el.value.trim() === '' ? null : Number(el.value.replace(',', '.')));

function onInput(e: Event) {
  const el = e.target as HTMLInputElement & HTMLSelectElement;
  const id = el.id;
  const s = state.enc;
  const p = state.profile;
  if (el.dataset.tab) return;
  if (id === 'enc-preset') {
    state.enc = encDefaults(el.value as EncounterPreset, p.level, s.diff);
    return changed({ controls: true });
  }
  if (id === 'enc-diff') { s.diff = numVal(el) ?? 0; return changed(); }
  if (id === 'enc-duration') { s.duration = Math.max(5, numVal(el) ?? 60); return changed(); }
  if (id === 'enc-chain') { s.chainCount = Math.max(1, Math.round(numVal(el) ?? 10)); return changed(); }
  if (id === 'enc-gap') { s.chainGap = Math.max(0, numVal(el) ?? 4); return changed(); }
  if (id === 'enc-health') { s.health = numVal(el); return changed(); }
  if (id === 'enc-armor') { s.armor = numVal(el); return changed(); }
  if (id === 'enc-behind') { s.behind = el.checked; return changed(); }
  if (id === 'enc-attacks') { s.attacksYou = el.checked; return changed(); }
  if (id === 'enc-creature') { s.creature = el.value as CreatureType | ''; return changed(); }
  if (id === 'enc-forest') { s.forest = el.checked; return changed(); }
  if (id === 'acc') { state.accuracy = Number(el.value); return changed(); }
  if (id === 'p-level') { p.level = Math.min(60, Math.max(1, Math.round(numVal(el) ?? p.level))); return changed({ controls: true }); }
  if (id === 'p-spec') {
    const spec = el.value as Spec;
    if ((p.spec ?? 'enhancement') === spec) return;
    const cur = p.talents;
    p.talents = state.otherTalents ?? (spec === 'elemental' ? { ...ELE_DEFAULT_TALENTS } : {});
    state.otherTalents = cur;
    p.spec = spec;
    delete p.rotation;
    talentTree = spec;
    return changed({ controls: true });
  }
  if (id.startsWith('ele-')) {
    const o = (p.ele ??= {});
    if (id === 'ele-lm') o.lmSpell = el.value as 'chainLightning' | 'lightningBolt';
    if (id === 'ele-clmin') o.clMinMana = Math.min(1, Math.max(0, (numVal(el) ?? 0) / 100));
    if (id === 'ele-down') o.downrankBelow = Math.min(1, Math.max(0, (numVal(el) ?? 0) / 100));
    if (id === 'ele-fs') o.flameShock = el.checked;
    if (id === 'ele-searing') o.searingTotem = el.checked;
    return changed();
  }
  if (id === 'p-race') { p.race = el.value as Race; return changed(); }
  if (id === 'p-imbue') { p.imbue = el.value as Imbue; return changed(); }
  if (id === 'p-ppm') { p.weaponProcPpm = Math.max(0, numVal(el) ?? 1); return changed(); }
  if (id === 'p-pull') { p.pullWithLightningBolt = el.checked; return changed(); }
  if (id === 'p-bonus') { p.bonusTalentPoints = Math.max(0, numVal(el) ?? 0); updateTp(); return changed(); }
  if (el.dataset.talent) {
    const t = TALENTS[el.dataset.talent];
    const v = Math.max(0, Math.min(t.maxRank, Math.round(numVal(el) ?? 0)));
    el.value = String(v);
    if (v > 0) p.talents[el.dataset.talent] = v; else delete p.talents[el.dataset.talent];
    el.closest('.tal')?.classList.toggle('on', v > 0);
    updateTp();
    return changed();
  }
  if (el.dataset.slot) {
    const slot = el.dataset.slot as GearSlot;
    const it = itemOptions(slot).find((x) => x.key === el.value);
    for (const other of GEAR_SLOTS) if (other !== slot && it && state.equipped[other]?.key === it.key) delete state.equipped[other];
    if (it) state.equipped[slot] = it; else delete state.equipped[slot];
    if (slot === 'mainHand' && it?.kind === 'twoHand') delete state.equipped.offHand;
    return changed({ controls: true });
  }
  if (id === 'up-ahead') { state.up.lookahead = Math.max(0, Math.round(numVal(el) ?? 0)); return upOptionChanged(); }
  if (id === 'up-quality') { state.up.minQuality = Number(el.value); return upOptionChanged(); }
  if (id === 'up-raids') { state.up.includeRaids = el.checked; return upOptionChanged(); }
  if (id === 'up-classic') { state.up.includeClassic = el.checked; return upOptionChanged(); }
  if (id.startsWith('x-')) { state.extra[id.slice(2) as keyof Stats] = numVal(el) ?? 0; return changed(); }
  if (el.dataset.buff) {
    const list = el.dataset.where === 'buffs' ? p.buffs : p.consumables;
    const i = list.indexOf(el.dataset.buff);
    if (el.checked && i < 0) list.push(el.dataset.buff);
    if (!el.checked && i >= 0) list.splice(i, 1);
    return changed();
  }
  if (el.dataset.group) {
    const where = el.dataset.where as 'buffs' | 'consumables';
    const defs = where === 'buffs' ? BUFFS : CONSUMABLES;
    p[where] = p[where].filter((id) => defs[id]?.group !== el.dataset.group);
    if (el.value) p[where].push(el.value);
    return changed();
  }
}

function updateTp() {
  const { used, avail } = talentPoints();
  const el = document.getElementById('tp');
  if (el) { el.textContent = `${used} von ${avail} Punkten vergeben`; el.classList.toggle('over', used > avail); }
}

function onClick(e: Event) {
  const el = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
  if (!el) return;
  if (el.dataset.tab) { state.tab = el.dataset.tab; save(); renderControls(); return; }
  if (el.dataset.copy) {
    const ta = document.getElementById(el.dataset.copy) as HTMLTextAreaElement;
    const done = () => { el.textContent = 'Kopiert'; setTimeout(() => { el.textContent = 'Kopieren'; }, 1500); };
    const fallback = () => { ta.select(); try { document.execCommand('copy'); done(); } catch { el.textContent = 'Strg+C drücken'; } };
    if (navigator.clipboard) navigator.clipboard.writeText(ta.value).then(done, fallback); else fallback();
    return;
  }
  if (el.dataset.tree) { talentTree = el.dataset.tree; renderControls(); return; }
  if (el.dataset.tal) { setTalent(el.dataset.tal, (e as MouseEvent).shiftKey ? -1 : 1); return; }
  const enc = encounter();
  const iter = iterations(enc);
  switch (el.id) {
    case 'weights-go':
      return void heavy<typeof weights>('weights', { type: 'weights', profile: simProfile(), enc, iter: Math.round(iter * (enc.chainCount && enc.chainCount > 1 ? 3 : 1)), max: isMax() }, (r) => { weights = r; });
    case 'rotation-go':
      return void heavy<RotationCandidate[]>('rotation', { type: 'rotation', profile: simProfile(), enc, iter, max: isMax() }, (r) => { rotations = r; });
    case 'timeline-go':
      makeTimeline(); renderTimeline(); return;
    case 'rotation-reset':
      delete state.profile.rotation; return changed();
    case 'gear-opt': {
      // Profil ohne Gear: der Optimierer setzt die Items selbst ein
      return void heavy<GearOptResult>('gear', { type: 'gear', profile: state.profile, enc, iter, equipped: state.equipped, pool: state.bagItems, extra: state.extra, max: isMax() }, (r) => { gearRes = r; });
    }
    case 'up-go': {
      const wsel = weights && lastSum ? (weightProfiles(simProfile(), enc, lastSum.stats, weights).find((x) => x.id === (state.wprof ?? 'pvpLeveln'))?.weights ?? weights.weights) : weights?.weights;
      const iw: ItemWeights | undefined = wsel ? Object.fromEntries(wsel.map((w) => [w.stat, Math.max(0, w.perAp)])) : undefined;
      const dpsPerAp = weights ? refDpsPerPoint(weights.weights) : undefined;
      const race = state.profile.race;
      const faction = race === 'dwarf' ? 'alliance' as const : race === 'skyborne' ? undefined : 'horde' as const;
      return void heavy<UpgradeResult>('up', {
        type: 'upgrades', profile: simProfile(), enc, iter: Math.round(iter * (enc.chainCount && enc.chainCount > 1 ? 3 : 1)), max: isMax(),
        equipped: state.equipped, weights: iw, dpsPerAp, wprof: state.wprof ?? 'pvpLeveln',
        opts: { level: state.profile.level, lookahead: state.up.lookahead, minQuality: state.up.minQuality, includeRaids: state.up.includeRaids, includeClassic: state.up.includeClassic, ...(faction ? { faction } : {}), perSlot: 3 },
      }, (r) => { upRes = r; });
    }
    case 'gear-apply':
      if (gearRes) { state.equipped = gearRes.equipped; gearRes = undefined; changed({ controls: true }); }
      return;
    case 'item-add': {
      const txt = ($('#item-text') as HTMLTextAreaElement).value.split('\n').map((l) => l.trim()).filter(Boolean);
      const it = parseItem({ tooltip: txt, where: 'manual', level: state.profile.level, index: Date.now() });
      if (!it) { showError(new Error('Item-Typ nicht erkannt. Zweite Zeile z. B. „Head | Mail“ oder „Two-Hand | Axe“.')); return; }
      state.bagItems.push(it); save(); renderControls(); $('#errors').textContent = '';
      return;
    }
    case 'import-go': {
      const txt = ($('#import-text') as HTMLTextAreaElement).value.trim();
      try {
        const keep = ($('#import-keep') as HTMLInputElement).checked;
        state = fromExport(txt, keep ? state : undefined);
        state.tab = 'import';
        changed({ controls: true });
        $('#import-msg').textContent = `Importiert: Level ${state.profile.level}, ${Object.keys(state.equipped).length} Items angelegt, ${state.bagItems.length} in Taschen/Bank.`;
      } catch (err) { $('#import-msg').textContent = `Konnte den Text nicht lesen: ${(err as Error).message}`; }
      return;
    }
    case 'reset':
      state = fromExport(JSON.stringify(defaultExport)); return changed({ controls: true });
    case 'take-export-buffs': {
      const eb = state.exportBuffs;
      if (!eb) return;
      // Dazunehmen statt ersetzen: eigene Totems stehen beim Export meist nicht, gehören aber in den Kampf.
      // Verbrauchsgüter derselben Gruppe (z. B. anderes Agi-Elixier) werden ersetzt.
      for (const id of eb.buffs) if (!state.profile.buffs.includes(id)) state.profile.buffs.push(id);
      for (const id of eb.consumables) {
        const g = CONSUMABLES[id]?.group;
        state.profile.consumables = state.profile.consumables.filter((x) => !g || CONSUMABLES[x]?.group !== g);
        state.profile.consumables.push(id);
      }
      if (eb.imbue) state.profile.imbue = eb.imbue;
      return changed({ controls: true });
    }
  }
  if (el.dataset.rot && rotations) {
    state.profile.rotation = rotations[Number(el.dataset.rot)].rotation;
    rotations = undefined;
    changed();
  }
}

// ------------------------------------------------------------------ Start

function start() {
  const panel = $('#controls');
  panel.addEventListener('change', onInput);
  document.addEventListener('click', onClick);
  document.addEventListener('change', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === 'tl-all') { timelineAll = el.checked; renderTimeline(); }
    if (el.id === 'wprof') { state.wprof = el.value; save(); renderResults(); }
  });
  panel.addEventListener('contextmenu', (e) => {
    const b = (e.target as HTMLElement).closest('button[data-tal]') as HTMLButtonElement | null;
    if (!b) return;
    e.preventDefault();
    setTalent(b.dataset.tal!, -1);
  });
  // Alte Zustände ohne neue Felder reparieren
  state.extra ??= {};
  state.bagItems ??= [];
  state.tab ??= 'kampf';
  // Ältere gespeicherte Items: Waffen-Procs aus dem Tooltip nachtragen
  for (const it of [...Object.values(state.equipped), ...state.bagItems]) if (it) refreshItem(it);
  state.up ??= { lookahead: 0, minQuality: 2, includeRaids: false, includeClassic: true };
  // Gespeicherte Rang-IDs (strengthOfEarth3) auf den Buff ohne Rang umstellen
  state.profile.buffs = [...new Set(state.profile.buffs.map((id) => rankedKey(id) ?? id))];
  if (!(state as { accV?: number }).accV) { state.accuracy = MAX_ACC; (state as { accV?: number }).accV = 2; save(); }
  for (const id of [...state.profile.rotation ?? []]) if (!(isEle() ? (ELE_DEFAULT_ROTATION as string[]) : (ALL_ABILITIES as string[])).includes(id)) delete state.profile.rotation;
  if (isEle()) talentTree = 'elemental';
  renderControls();
  renderResults();
  runSim();
}
start();
