/**
 * Ereignisbasierte Kampfsimulation für einen Enhancement-Schamanen gegen ein Ziel.
 */
import { attackTable, armorReduction, levelResistReduction, rollAttack, spellHitChance, type AttackTable } from './combat.ts';
import { estimateArmor } from './data/mobs.ts';
import { COMBAT_CONSTANTS as C, RACIALS, SPELLS, TALENT_EFFECTS as TE, WINDFURY_WEAPON, rankDamage } from './data/shaman.ts';
import { effectAvg, effectRange, periodicEffect } from './data/spellDb.ts';
import { Rng } from './rng.ts';
import { agiPerCrit, computeStats, rankAt, type CharStats } from './stats.ts';
import { withSetBonuses } from './sets.ts';
import type { CostKey, Encounter, ProcTrigger, Profile, Weapon, WeaponProc } from './types.ts';
import { EleFight } from './elemental.ts';

/** Normalisiertes Waffentempo für Fähigkeiten wie Stormstrike */
export function normalizedSpeed(w: Pick<Weapon, 'twoHand' | 'type'>): number {
  if (w.twoHand) return C.normalizedSpeed.twoHand;
  return w.type === 'dagger' ? C.normalizedSpeed.dagger : C.normalizedSpeed.oneHand;
}

/**
 * Ausweichen/Parieren des Spielers ohne Export. Kampflog 2026-12-20 (Level 60 gegen 56/57): 4,7 % / 6,3 %
 * der Mob-Schläge (320 Schläge); Export Level 55 zeigte 7,1 % / 4,7 % im Charakterbogen.
 */
export const DEFAULT_AVOIDANCE = { dodge: 5, parry: 5 };

/** Krit-Multiplikator von Zaubern: Bonus 50 %, Elemental Fury +20 % je Punkt auf den Bonus (5/5: x2,0) */
export function spellCritMult(elementalFury: number): number {
  return 1 + (C.spellCritMultiplier - 1) * (1 + TE.elementalFuryPerRank * elementalFury);
}

/** Maelstrom Weapon: Procs pro Minute je nach Rang (Rang 1: 6 laut Tooltip, 5/5: 10 laut Kampflogs) */
export function maelstromPpm(rank: number): number {
  return rank <= 0 ? 0 : TE.maelstromPpmRank1 + (rank - 1) * TE.maelstromPpmPerExtraRank;
}

export type AbilityId =
  | 'rageOfTheFarseer' | 'bloodFury' | 'berserking' | 'stormstrike' | 'earthShockSS'
  | 'earthShock' | 'flameShock' | 'lightningShield' | 'searingTotem' | 'fireNova'
  | 'maelstromBolt5' | 'maelstromBolt4' | 'maelstromBolt3';

export const ALL_ABILITIES: AbilityId[] = [
  'rageOfTheFarseer', 'bloodFury', 'berserking', 'stormstrike', 'earthShockSS',
  'earthShock', 'flameShock', 'lightningShield', 'searingTotem', 'fireNova',
  'maelstromBolt5', 'maelstromBolt4', 'maelstromBolt3',
];

export const DEFAULT_ROTATION: AbilityId[] = [
  'rageOfTheFarseer', 'bloodFury', 'berserking', 'maelstromBolt5', 'stormstrike', 'lightningShield',
  'earthShockSS', 'flameShock', 'searingTotem', 'fireNova', 'earthShock',
];

export interface SourceStats {
  damage: number;
  count: number;
  crits: number;
  misses: number;
}

export interface FightResult {
  damage: number;
  duration: number;
  dps: number;
  killed: boolean;
  bySource: Record<string, SourceStats>;
  manaEnd: number;
  manaMin: number;
  drinkTime?: number;
}

/** Welche Fähigkeiten gibt es auf diesem Level mit diesen Talenten und dieser Rasse? */
export function availableAbilities(profile: Profile, enc?: Encounter): AbilityId[] {
  const lvl = profile.level;
  const tal = (id: string) => profile.talents[id] ?? 0;
  const KR = profile.knownRanks ?? {};
  const out: AbilityId[] = [];
  if (tal('rageOfTheFarseer') > 0) out.push('rageOfTheFarseer');
  if (profile.race === 'orc') out.push('bloodFury');
  if (profile.race === 'troll') out.push('berserking');
  if (tal('stormstrike') > 0) out.push('stormstrike', 'earthShockSS');
  if (rankAt(SPELLS.earthShock.ranks, lvl, KR.earthShock)) out.push('earthShock');
  if (rankAt(SPELLS.flameShock.ranks, lvl, KR.flameShock)) out.push('flameShock');
  if (rankAt(SPELLS.lightningShield.ranks, lvl, KR.lightningShield) && (!enc || enc.targetAttacksYou)) out.push('lightningShield');
  if (rankAt(SPELLS.searingTotem.ranks, lvl, KR.searingTotem)) out.push('searingTotem');
  if (rankAt(SPELLS.fireNova.ranks, lvl, KR.fireNova) && rankAt(SPELLS.searingTotem.ranks, lvl, KR.searingTotem)) out.push('fireNova');
  if (tal('maelstromWeapon') > 0 && rankAt(SPELLS.lightningBolt.ranks, lvl, KR.lightningBolt)) {
    out.push('maelstromBolt5', 'maelstromBolt4', 'maelstromBolt3');
  }
  return out;
}

/**
 * Geschätzte Restzeit des Kampfs gegen den aktuellen Mob: aus seinem Leben und dem Tempo, mit dem es bisher sank.
 * elapsed und dealt zählen ab Beginn dieses Mobs, nicht ab dem ersten Mob der Kette. `last` ist der Mob davor:
 * Wer mehrere gleiche Mobs hintereinander tötet, weiß schon beim Pull, wie lange der nächste etwa hält.
 */
export function remainingTime(enc: Encounter, elapsed: number, dealt: number, hp: number, last?: { time: number; dealt: number }): number {
  if (enc.targetHealth === undefined) return enc.duration - elapsed;
  if (last && last.time > 0) return Math.min(enc.duration - elapsed, (hp * (last.time + elapsed)) / (last.dealt + dealt));
  if (elapsed < 2 || dealt <= 0) return enc.duration;
  return Math.min(enc.duration - elapsed, hp / (dealt / elapsed));
}

export interface ProcDot { proc: WeaponProc; name: string; until: number; nextTick: number; tick: number; interval: number }

/** DoT eines Item- oder Set-Procs starten. Derselbe Proc erneuert seinen DoT, verschiedene Procs laufen nebeneinander. */
export function startProcDot(list: ProcDot[], proc: WeaponProc, name: string, t: number, total: number, duration: number, interval: number): void {
  const ticks = Math.max(1, Math.floor(duration / interval));
  const d = { proc, name, until: t + duration, nextTick: t + interval, tick: total / ticks, interval };
  const i = list.findIndex((x) => x.proc === proc);
  if (i >= 0) list[i] = d; else list.push(d);
}

class Fight {
  t = 0;
  dealt = 0;
  /** Beginn des Kampfs gegen den aktuellen Mob und bis dahin gemachter Schaden */
  mobStart = 0;
  dealtBefore = 0;
  /** Kampfdauer und Schaden beim Mob davor */
  lastMob?: { time: number; dealt: number };
  hp: number;
  readonly s: CharStats;
  readonly rng: Rng;
  readonly armorMult: number;
  readonly tal: (id: string) => number;
  readonly rotation: AbilityId[];

  mana: number;
  manaMin: number;
  lastSpend = -10;
  nextSwing = 0;
  mobNextSwing = 0.5;
  gcdUntil = 0;
  cd: Record<string, number> = {};
  flurryCharges = 0;
  flurryIcdUntil = -1;
  wfIcdUntil = -1;
  lsCharges = 0;
  ssBuffUntil = -1;
  edUntil = -1;
  issUntil = -1;
  mwStacks = 0;
  mwUntil = -1;
  castEnd = 0;
  clearcast = false;
  lsReadyAt = 0;
  rofUntil = -1;
  bloodFuryUntil = -1;
  berserkUntil = -1;
  dot = { until: -1, nextTick: Infinity, tick: 0 };
  /** Laufende DoTs aus Waffen-Procs (je Proc einer) */
  procDots: ProcDot[] = [];
  totem = { until: -1, nextTick: Infinity, min: 0, max: 0 };
  /** Laufzeit der Proc-Buffs (Index wie profile.procBuffs) */
  procBuffUntil: number[] = [];
  /** Ende der internen Abklingzeit der Proc-Buffs */
  procBuffIcd: number[] = [];
  /** Ende der internen Abklingzeit der Item-Procs (Index wie weapon.procs) */
  procIcd: number[] = [];
  /** Manakosten des zuletzt gewirkten Zaubers und seine Zauberzeit (für Procs „bei Zauber mit Manakosten“) */
  lastCast = { cost: 0, castTime: 0, spell: '' as '' | 'lightningBolt' | 'shock' | 'other' };
  /** Tempo, mit dem der laufende Schwung berechnet wurde (für Tempo-Änderungen mitten im Schwung) */
  swingHaste = 1;
  /** Benutzen-Effekte mit Schaden (Schmuck), werden bei Abklingzeit benutzt */
  readonly useProcs: WeaponProc[];
  /** Mittlere Schadensminderung von Zaubern durch Level-Resistenz (Classic: 8 Resistenz je Level über dir) */
  readonly spellResistMult: number;
  /** Magieschaden-Multiplikator durch Debuffs (Curse of the Elements) */
  readonly magicTaken: number;
  sources: Record<string, SourceStats> = {};
  /** Kampfprotokoll (nur für die Ablauf-Ansicht) */
  log?: LogEntry[];

  readonly p: Profile;
  readonly enc: Encounter;
  /** Schadensbonus gegen den Gegnertyp aus Set-Boni */
  readonly damageVsMult: number;

  constructor(profile: Profile, enc: Encounter, seed: number, stats?: CharStats) {
    // Set-Boni: feste Werte stecken schon in stats (computeStats), hier kommen Procs und Modifikatoren dazu
    const p = withSetBonuses(profile);
    this.p = p;
    this.enc = enc;
    this.s = stats ?? computeStats(p, enc).stats;
    this.rng = new Rng(seed);
    this.tal = (id: string) => p.talents[id] ?? 0;
    const armor = enc.targetArmor ?? estimateArmor(enc.targetLevel, enc.kind);
    this.armorMult = 1 - armorReduction(armor, p.level);
    this.hp = enc.targetHealth ?? Infinity;
    this.mana = this.s.maxMana;
    this.manaMin = this.mana;
    const avail = new Set(availableAbilities(p, enc));
    this.rotation = ((p.rotation as AbilityId[] | undefined) ?? DEFAULT_ROTATION).filter((a) => avail.has(a));
    this.useProcs = (p.weapon.procs ?? []).filter((x) => x.use);
    this.magicTaken = enc.curseOfElements ? 1.1 : 1;
    this.spellResistMult = (1 - levelResistReduction(p.level, enc.targetLevel, enc.curseOfElements ? 75 : 0, this.s.spellPen)) * this.magicTaken;
    this.damageVsMult = 1 + ((enc.creatureType && p.setMods?.damageVs?.[enc.creatureType]) || 0) / 100;
  }

  // ------------------------------------------------------------ Hilfen
  src(name: string): SourceStats {
    return (this.sources[name] ??= { damage: 0, count: 0, crits: 0, misses: 0 });
  }

  deal(name: string, amount: number, crit = false) {
    if (this.damageVsMult !== 1) amount *= this.damageVsMult;
    const st = this.src(name);
    st.damage += amount;
    st.count++;
    if (crit) st.crits++;
    this.dealt += amount;
    this.hp -= amount;
    if (this.log) this.log.push({ t: this.t, type: 'hit', name, amount, crit, mana: this.mana });
  }

  miss(name: string) {
    const st = this.src(name);
    st.count++;
    st.misses++;
    if (this.log) this.log.push({ t: this.t, type: 'miss', name, mana: this.mana });
  }

  alive() {
    return this.hp > 0;
  }

  /** Summe eines Werts aus gerade aktiven Proc-Buffs */
  procStat(k: 'ap' | 'str' | 'agi' | 'haste' | 'crit' | 'spellCrit' | 'spellPower' | 'natureSpellPower' | 'fireSpellPower'): number {
    const list = this.p.procBuffs;
    if (!list) return 0;
    let v = 0;
    for (let i = 0; i < list.length; i++) if (this.t < (this.procBuffUntil[i] ?? -1)) v += list[i].stats[k] ?? 0;
    return v;
  }

  ap(): number {
    let ap = this.s.ap;
    if (this.t < this.bloodFuryUntil) ap += this.s.baseAp * RACIALS.bloodFury.baseApPct;
    if (this.p.procBuffs) ap += this.procStat('ap') + 2 * this.procStat('str') * this.s.statMult;
    return ap;
  }

  meleeCrit(): number {
    let c = this.s.meleeCrit;
    if (this.t < this.edUntil) c += TE.elementalDevastationPerRank * this.tal('elementalDevastation');
    if (this.p.procBuffs) c += this.procStat('crit') + (this.procStat('agi') * this.s.statMult) / agiPerCrit(this.p.level);
    return c;
  }

  hasteMult(withFlurry: boolean): number {
    let h = this.s.meleeHaste;
    if (this.p.procBuffs) h *= 1 + this.procStat('haste') / 100;
    if (withFlurry) h *= 1 + TE.flurryPerRank * this.tal('flurry');
    if (this.t < this.rofUntil) h *= 1 + SPELLS.rageOfTheFarseer.haste;
    if (this.t < this.berserkUntil) h *= 1 + RACIALS.berserking.haste;
    return h;
  }

  table(white: boolean): AttackTable {
    return attackTable({
      attackerLevel: this.p.level,
      targetLevel: this.enc.targetLevel,
      hitPct: this.s.meleeHit,
      critPct: this.meleeCrit(),
      critBasePct: this.s.meleeCritBase,
      expertise: this.s.expertise,
      behind: this.enc.behind,
      white,
    });
  }

  /** Geschätzte Restzeit gegen den aktuellen Mob */
  remainingEstimate(): number {
    return remainingTime(this.enc, this.t - this.mobStart, this.dealt - this.dealtBefore, this.hp, this.lastMob);
  }

  /** Flache Mana-Ersparnis aus Items */
  red(key: CostKey, cost: number): number {
    return Math.max(0, cost - (this.p.costReduction?.[key] ?? 0));
  }

  spend(cost: number, spell: '' | 'lightningBolt' | 'shock' | 'other' = '', castTime = 0): boolean {
    if (this.mana < cost) return false;
    this.mana -= cost;
    if (spell) this.lastCast = { cost, castTime, spell };
    if (cost > 0) this.lastSpend = this.t;
    if (this.mana < this.manaMin) this.manaMin = this.mana;
    return true;
  }

  regen(dt: number) {
    if (dt <= 0) return;
    let rate = this.s.mp5 / 5;
    if (this.t - this.lastSpend >= 5) rate += this.s.spiritRegen;
    else {
      // Mindfulness und Improved Stormstrike: Teil der Regeneration läuft beim Zaubern weiter
      let pct = TE.mindfulnessPerRank * this.tal('mindfulness');
      if (this.t < this.issUntil) pct += TE.improvedStormstrikeRegen;
      pct += (this.p.setMods?.castRegen ?? 0) / 100;
      rate += this.s.spiritRegen * Math.min(1, pct);
    }
    this.mana = Math.min(this.s.maxMana, this.mana + rate * dt);
  }

  // ------------------------------------------------------------ Nahkampf
  /**
   * Ein Nahkampftreffer mit der Haupthand.
   * kind: 'white' = automatischer Schlag, 'ss' = Stormstrike, 'wfWeapon' / 'wfTotem' = Windfury-Treffer.
   * Regeln nach wowsims/forever (Kampflog-Auswertungen EV-0008/0009/0010/0136):
   *  - Windfury Weapon: 20 % pro Treffer (Schlag oder Fähigkeit), 1,5 s interne Abklingzeit (Spieldaten 439431)
   *  - Windfury Totem würfelt auf Schläge und Fähigkeiten, nie auf Windfury-Weapon-Treffer
   *  - Windfury-Treffer setzen den Schwungtimer nicht zurück
   *  - Flurry: Krit setzt 3 Ladungen; Schläge und Windfury-Weapon-Treffer verbrauchen je eine (max. 1 pro 0,5 s),
   *    Stormstrike und Windfury-Totem-Treffer verbrauchen keine
   *  - Maelstrom Weapon: nicht durch Windfury-Totem-Treffer
   */
  weaponHit(name: string, kind: 'white' | 'ss' | 'wfWeapon' | 'wfTotem', extraAp: number) {
    const w = this.p.weapon;
    const white = kind === 'white';
    const t = this.table(white);
    const res = rollAttack(t, this.rng.next(), white, this.rng.next());
    const spendsFlurry = kind === 'white' || kind === 'wfWeapon';
    if (res === 'miss' || res === 'dodge' || res === 'parry') {
      this.miss(name);
      // Ein Schlag verbraucht eine Flurry-Ladung auch, wenn er verfehlt
      if (spendsFlurry) this.spendFlurry();
      return res;
    }
    // Stormstrike nutzt normalisierten Waffenschaden (2H 3,3 / 1H 2,4 / Dolch 1,7), Windfury-Treffer das echte Tempo
    const apSpeed = kind === 'ss' ? normalizedSpeed(w) : w.speed;
    let dmg = this.rng.range(w.min, w.max) + this.s.weaponBonusDamage + ((this.ap() + extraAp) / 14) * apSpeed;
    dmg *= 1 + C.weaponMasteryBaseline;
    if (kind === 'ss') dmg *= 1 + (this.p.setMods?.stormstrikeDamage ?? 0) / 100;
    if (res === 'glance') dmg *= t.glanceFactor;
    if (res === 'crit') dmg *= C.meleeCritMultiplier;
    dmg *= this.armorMult;
    this.deal(name, dmg, res === 'crit');

    if (this.tal('flurry') > 0) {
      if (res === 'crit') this.flurryCharges = TE.flurryCharges;
      else if (spendsFlurry) this.spendFlurry();
    }
    const mw = this.tal('maelstromWeapon');
    if (mw > 0 && kind !== 'wfTotem' && this.rng.chance(Math.min(1, (maelstromPpm(mw) * w.speed) / 60))) {
      if (this.t > this.mwUntil) this.mwStacks = 0;
      this.mwStacks = Math.min(TE.maelstromMaxStacks, this.mwStacks + 1);
      this.mwUntil = this.t + TE.maelstromDuration;
    }
    if (this.s.flametonguePerHit > 0) this.spellDamage('Flametongue', this.s.flametonguePerHit, this.s.flametonguePerHit, 0.1, false, 1, 'fire');
    const trig: ProcTrigger = kind === 'white' ? 'white' : kind === 'ss' ? 'ability' : kind;
    this.weaponProcs(trig);
    this.rollProcBuffs(trig);
    if (kind === 'white' || kind === 'ss') {
      const wf = this.s.windfury;
      if (wf.source !== 'none' && this.t >= this.wfIcdUntil && this.rng.chance(wf.chance)) {
        this.wfIcdUntil = this.t + WINDFURY_WEAPON.internalCooldown;
        for (let i = 0; i < wf.extraAttacks; i++) this.weaponHit('Windfury Weapon', 'wfWeapon', wf.ap);
      }
      const wt = this.s.windfuryTotem;
      if (wt.source !== 'none' && this.rng.chance(wt.chance)) {
        for (let i = 0; i < wt.extraAttacks; i++) this.weaponHit('Windfury Totem', 'wfTotem', wt.ap);
      }
    }
    return res;
  }

  spendFlurry() {
    if (this.flurryCharges > 0 && this.t >= this.flurryIcdUntil) {
      this.flurryCharges--;
      this.flurryIcdUntil = this.t + TE.flurryChargeIcd;
    }
  }

  /** „Chance on hit“-Effekte der Waffe (und von Schmuck/Rüstung), Rate in Procs pro Minute; bei Zaubern nach Zauberzeit */
  weaponProcs(trig: ProcTrigger, castTime = 0) {
    const w = this.p.weapon;
    const spell = trig === 'cast' || trig === 'spell';
    const per = spell ? Math.max(castTime, 1.5) : w.speed;
    if (!w.procs?.length) return;
    for (let i = 0; i < w.procs.length; i++) {
      const pr = w.procs[i];
      // Benutzen-Effekte lösen nicht pro Treffer aus, sondern bei Abklingzeit (siehe useItems)
      if (pr.use) continue;
      if (pr.on ? !pr.on.includes(trig) : spell) continue;
      if (pr.icd && this.t < (this.procIcd[i] ?? -1)) continue;
      const chance = pr.chance ?? ((pr.ppm ?? this.p.weaponProcPpm ?? 1) * per) / 60;
      if (!this.rng.chance(Math.min(1, chance))) continue;
      if (pr.icd) this.procIcd[i] = this.t + pr.icd;
      this.fireProc(pr);
    }
  }

  fireProc(pr: WeaponProc) {
    const name = pr.use ? `Benutzen (${pr.school})` : `Waffen-Proc (${pr.kind === 'dot' ? 'DoT' : pr.school === 'physical' ? 'physisch' : pr.school})`;
    if (pr.kind === 'dot') {
      // Physische Blutungen ignorieren Rüstung; Magie-DoTs müssen treffen
      if (pr.school !== 'physical' && !this.rng.chance(spellHitChance(this.p.level, this.enc.targetLevel, this.s.spellHit))) { this.miss(name); return; }
      startProcDot(this.procDots, pr, name, this.t, pr.min, pr.duration ?? 6, pr.interval ?? 1);
    } else if (pr.school === 'physical') {
      this.deal(name, this.rng.range(pr.min, pr.max) * this.armorMult);
    } else if (this.rng.chance(spellHitChance(this.p.level, this.enc.targetLevel, this.s.spellHit))) {
      this.deal(name, this.rng.range(pr.min, pr.max) * this.spellResistMult);
      if (pr.extraDot) startProcDot(this.procDots, pr, 'Waffen-Proc (DoT)', this.t, pr.extraDot.total, pr.extraDot.duration, pr.extraDot.interval);
    } else this.miss(name);
  }

  /** Benutzen-Effekte mit Schaden: sofort und dann immer bei Abklingzeit (ohne GCD) */
  useItems() {
    for (const pr of this.useProcs) {
      const key = `use:${pr.text}`;
      if ((this.cd[key] ?? 0) > this.t) continue;
      this.fireProc(pr);
      this.cd[key] = this.t + 60 / (pr.ppm ?? 1);
    }
  }

  /** Proc-Buffs (Tempo/AP/Werte auf Zeit): Wurf je Nahkampftreffer, erneutes Auslösen verlängert */
  rollProcBuffs(trig: ProcTrigger, castTime = 0) {
    const list = this.p.procBuffs;
    if (!list?.length) return;
    const w = this.p.weapon;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.use) continue;
      // Ohne Auslöser-Angabe: jeder Nahkampftreffer (Item-Procs aus Tooltips), nie Zauber
      if (b.on ? !b.on.includes(trig) : trig === 'cast') continue;
      if (trig === 'cast' && b.castSpells && !b.castSpells.includes(this.lastCast.spell as 'lightningBolt' | 'shock')) continue;
      if (b.icd && this.t < (this.procBuffIcd[i] ?? -1)) continue;
      // Procs pro Minute: Nahkampf nach Waffentempo, Zauber nach Zauberzeit, mindestens 1,5 s (wowsims CastTimePPMChance)
      const per = trig === 'cast' ? Math.max(castTime, 1.5) : w.speed;
      const chance = b.chance ?? ((b.ppm ?? this.p.weaponProcPpm ?? 1) * per) / 60;
      if (this.rng.chance(Math.min(1, chance))) {
        if (b.icd) this.procBuffIcd[i] = this.t + b.icd;
        if (b.mana) {
          this.mana = Math.min(this.s.maxMana, this.mana + b.mana);
        } else {
          this.procBuffUntil[i] = this.t + b.duration;
        }
        if (this.log) this.log.push({ t: this.t, type: 'cast', name: 'procBuff', mana: this.mana });
      }
    }
  }

  /**
   * Nach einem Zauber: Procs „bei Zauber mit Manakosten“ würfeln (nicht bei kostenlosen Zaubern, nicht bei Stormstrike),
   * dazu Item-Procs bei Schadenszaubern (auch kostenlosen)
   */
  afterCast() {
    const { cost, castTime, spell } = this.lastCast;
    if (cost > 0 && spell) {
      this.rollProcBuffs('cast', castTime);
      this.weaponProcs('cast', castTime);
    }
    if (spell === 'lightningBolt' || spell === 'shock') this.weaponProcs('spell', castTime);
    this.lastCast = { cost: 0, castTime: 0, spell: '' };
  }

  /** Nächstes Ende eines Tempo-Effekts (danach muss der Schwungtimer angepasst werden) */
  nextExpiry(): number {
    let n = Infinity;
    for (const u of [this.rofUntil, this.berserkUntil, ...this.procBuffUntil]) if (u > this.t && u < n) n = u;
    return n;
  }

  /**
   * Tempo-Änderung mitten im Schwung (Flurry durch Stormstrike-Krit, Berserking, Rage of the Farseer,
   * Proc-Tempo): Der Rest des laufenden Schwungs wird im Verhältnis altes/neues Tempo umgerechnet.
   */
  syncSwing() {
    if (this.t < this.castEnd || this.nextSwing <= this.t) return;
    const h = this.hasteMult(this.flurryCharges > 0);
    if (Math.abs(h - this.swingHaste) < 1e-12) return;
    this.nextSwing = this.t + ((this.nextSwing - this.t) * this.swingHaste) / h;
    this.swingHaste = h;
  }

  nextProcTick(): number {
    let n = Infinity;
    for (const d of this.procDots) if (d.nextTick < n) n = d.nextTick;
    return n;
  }

  swingInterval(): number {
    this.swingHaste = this.hasteMult(this.flurryCharges > 0);
    return this.p.weapon.speed / this.swingHaste;
  }

  autoAttack() {
    // Während eines Zaubers wird nicht geschlagen; der Schlag kommt direkt nach dem Zauber
    if (this.t < this.castEnd) {
      this.nextSwing = this.castEnd;
      return;
    }
    this.weaponHit('Nahkampf', 'white', 0);
    this.nextSwing = this.t + this.swingInterval();
  }

  // ------------------------------------------------------------ Zauber
  /** Zauberschaden mit Trefferwurf; gibt true bei Treffer zurück. */
  spellDamage(name: string, min: number, max: number, coeff: number, canCrit: boolean, mult = 1, school: 'nature' | 'fire' = 'nature'): boolean {
    const hit = spellHitChance(this.p.level, this.enc.targetLevel, this.s.spellHit);
    if (!this.rng.chance(hit)) {
      this.miss(name);
      return false;
    }
    const sp = this.spellPower(school);
    let dmg = (this.rng.range(min, max) + coeff * sp) * mult * this.spellResistMult;
    const bonus = this.p.setMods?.spellCritBonus;
    const extra = bonus ? (name.startsWith('Earth Shock') ? bonus.earthShock : name.startsWith('Flame Shock') ? bonus.flameShock : name.startsWith('Lightning Bolt') ? bonus.lightningBolt : 0) ?? 0 : 0;
    const procCrit = this.p.procBuffs ? this.procStat('spellCrit') : 0;
    const crit = canCrit && this.rng.chance((this.s.spellCrit + extra + procCrit) / 100);
    if (crit) {
      dmg *= spellCritMult(this.tal('elementalFury'));
      if (this.tal('elementalDevastation') > 0) this.edUntil = this.t + TE.elementalDevastationDuration;
    }
    this.deal(name, dmg, crit);
    return true;
  }

  /** Zaubermacht der Schule inkl. gerade aktiver Proc-Buffs (z. B. The Furious Storm) */
  spellPower(school: 'nature' | 'fire'): number {
    const base = school === 'fire' ? this.s.spFire : this.s.spNature;
    if (!this.p.procBuffs) return base;
    return base + this.procStat('spellPower') + this.procStat(school === 'fire' ? 'fireSpellPower' : 'natureSpellPower');
  }

  /** Kosten von Shocks (convection=true) bzw. Lightning Shield (convection=false) nach Talenten. */
  shockCost(base: number, convection = true): number {
    let c = base * (1 - (this.tal('shamanisticFocus') > 0 ? TE.shamanisticFocusManaReduction : 0));
    if (convection) c *= 1 - TE.convectionPerRank * this.tal('convection');
    return c;
  }

  /** Clearcasting (Elemental Focus) macht den nächsten Schadenszauber kostenlos. */
  ccCost(cost: number): number {
    return this.clearcast ? 0 : cost;
  }

  /** Nach einem Schadenszauber: Clearcasting verbrauchen bzw. neu auslösen. */
  afterDamageSpell() {
    this.clearcast = this.tal('elementalFocus') > 0 && this.rng.chance(TE.elementalFocusChance);
  }

  shockCd(): number {
    return C.shockCooldown - TE.reverberationPerRank * this.tal('reverberation');
  }

  // ------------------------------------------------------------ Rotation
  tryAbility(id: AbilityId): boolean {
    const t = this.t;
    const ready = (k: string) => (this.cd[k] ?? 0) <= t;
    const lvl = this.p.level;
    const KR = this.p.knownRanks ?? {};
    switch (id) {
      case 'rageOfTheFarseer': {
        if (!ready(id)) return false;
        this.rofUntil = t + SPELLS.rageOfTheFarseer.duration;
        this.cd[id] = t + SPELLS.rageOfTheFarseer.cooldown;
        return true;
      }
      case 'bloodFury': {
        if (!ready(id)) return false;
        this.bloodFuryUntil = t + RACIALS.bloodFury.duration;
        this.cd[id] = t + RACIALS.bloodFury.cooldown;
        return true;
      }
      case 'berserking': {
        if (!ready(id)) return false;
        this.berserkUntil = t + RACIALS.berserking.duration;
        this.cd[id] = t + RACIALS.berserking.cooldown;
        return true;
      }
      case 'stormstrike': {
        if (this.gcdUntil > t || !ready(id)) return false;
        if (!this.spend(this.red('stormstrike', this.s.baseMana * SPELLS.stormstrike.manaPctOfBase))) return false;
        const res = this.weaponHit('Stormstrike', 'ss', 0);
        if (res !== 'miss' && res !== 'dodge' && res !== 'parry') this.ssBuffUntil = t + SPELLS.stormstrike.buffDuration;
        if (this.rng.chance(this.tal('improvedStormstrike') / 2)) this.issUntil = t + TE.improvedStormstrikeDuration;
        this.cd[id] = t + SPELLS.stormstrike.cooldown + (this.p.setMods?.stormstrikeCd ?? 0);
        this.gcdUntil = t + C.gcd;
        return true;
      }
      case 'earthShockSS':
      case 'earthShock': {
        if (id === 'earthShockSS' && this.ssBuffUntil <= t) return false;
        if (this.gcdUntil > t || !ready('shock')) return false;
        const r = rankAt(SPELLS.earthShock.ranks, lvl, KR.earthShock)!;
        if (!this.spend(this.red('earthShock', this.ccCost(this.shockCost(r.mana))), 'shock')) return false;
        let mult = 1 + TE.concussionPerRank * this.tal('concussion');
        if (this.ssBuffUntil > t) {
          mult *= 1 + SPELLS.stormstrike.buffBonus;
          this.ssBuffUntil = -1;
        }
        const d = rankDamage(r, lvl);
        mult *= 1 + (this.p.setMods?.shockDamage ?? 0) / 100;
        this.spellDamage('Earth Shock', d.min, d.max, SPELLS.earthShock.coeff, true, mult);
        this.afterDamageSpell();
        this.cd.shock = t + this.shockCd();
        this.gcdUntil = t + C.gcd;
        return true;
      }
      case 'flameShock': {
        if (this.gcdUntil > t || !ready('shock') || this.dot.until > t) return false;
        if (this.remainingEstimate() < 6) return false;
        const r = rankAt(SPELLS.flameShock.ranks, lvl, KR.flameShock)!;
        if (!this.spend(this.red('flameShock', this.ccCost(this.shockCost(r.mana))), 'shock')) return false;
        this.afterDamageSpell();
        // Forever: Concussion wirkt nicht auf Flame Shock, Call of Flame schon (Treffer, DoT, Dauer)
        const mult = (1 + TE.callOfFlamePerRank * this.tal('callOfFlame')) * (1 + (this.p.setMods?.shockDamage ?? 0) / 100);
        const d = rankDamage(r, lvl);
        if (this.spellDamage('Flame Shock', d.min, d.max, SPELLS.flameShock.coeff, true, mult, 'fire')) {
          const fs = SPELLS.flameShock;
          const dur = fs.dotDuration + TE.callOfFlameFsDurationPerRank * this.tal('callOfFlame');
          const per = periodicEffect(r.db)!;
          this.dot = { until: t + dur, nextTick: t + fs.tickInterval, tick: (effectAvg(per, lvl) + fs.dotCoeffPerTick * this.s.spFire) * mult };
        }
        this.cd.shock = t + this.shockCd();
        this.gcdUntil = t + C.gcd;
        return true;
      }
      case 'lightningShield': {
        if (this.gcdUntil > t || this.lsCharges > 0) return false;
        const r = rankAt(SPELLS.lightningShield.ranks, lvl, KR.lightningShield)!;
        if (!this.spend(this.red('lightningShield', this.shockCost(r.mana, false)), 'other')) return false;
        this.lsCharges = SPELLS.lightningShield.charges;
        this.gcdUntil = t + C.gcd;
        return true;
      }
      case 'searingTotem': {
        if (this.gcdUntil > t || this.totem.until > t) return false;
        if (this.remainingEstimate() < 8) return false;
        const r = rankAt(SPELLS.searingTotem.ranks, lvl, KR.searingTotem)!;
        if (!this.spend(this.red('searingTotem', r.mana), 'other')) return false;
        const atk = effectRange(SPELLS.searingTotem.attack[r.rank - 1].effects[0], lvl);
        this.totem = { until: t + (r.db.durationMs ?? 0) / 1000, nextTick: t + SPELLS.searingTotem.firstAttack, min: atk.min, max: atk.max };
        this.gcdUntil = t + C.totemGcd;
        return true;
      }
      case 'maelstromBolt5':
      case 'maelstromBolt4':
      case 'maelstromBolt3': {
        const need = Number(id.slice(-1));
        if (this.gcdUntil > t || this.t > this.mwUntil || this.mwStacks < need) return false;
        const r = rankAt(SPELLS.lightningBolt.ranks, lvl, KR.lightningBolt)!;
        const red = Math.min(1, TE.maelstromReductionPerStack * this.mwStacks);
        const cost = r.mana * (1 - TE.convectionPerRank * this.tal('convection')) * (1 - red);
        const spellHaste = this.s.spellHaste * (t < this.berserkUntil ? 1 + RACIALS.berserking.haste : 1) * (1 + (this.p.setMods?.spellHaste ?? 0) / 100);
        const castTime = (r.cast * (1 - red)) / spellHaste;
        if (!this.spend(this.red('lightningBolt', this.ccCost(cost)), 'lightningBolt', castTime)) return false;
        let mult = 1 + TE.concussionPerRank * this.tal('concussion');
        mult *= 1 + (TE.maelstromBoltDmgPerStack[this.tal('maelstromWeapon')] ?? 0) * this.mwStacks;
        if (this.ssBuffUntil > t) {
          mult *= 1 + SPELLS.stormstrike.buffBonus;
          this.ssBuffUntil = -1;
        }
        // Vereinfachung: Schaden sofort, Nahkampf pausiert bis Zauberende
        const d = rankDamage(r, lvl);
        this.spellDamage('Lightning Bolt (Maelstrom)', d.min, d.max, SPELLS.lightningBolt.coeff, true, mult);
        this.afterDamageSpell();
        this.mwStacks = 0;
        this.castEnd = t + castTime;
        // 5-Sekunden-Regel beginnt erst am Ende des Zaubers
        if (this.lastSpend === t) this.lastSpend = this.castEnd;
        this.gcdUntil = Math.max(t + C.gcd / spellHaste, this.castEnd);
        if (this.nextSwing < this.castEnd) this.nextSwing = this.castEnd;
        return true;
      }
      case 'fireNova': {
        if (this.gcdUntil > t || !ready(id) || this.totem.until <= t) return false;
        const r = rankAt(SPELLS.fireNova.ranks, lvl, KR.fireNova)!;
        if (!this.spend(this.red('fireNova', this.ccCost(r.mana)), 'other')) return false;
        this.afterDamageSpell();
        const mult = (1 + TE.callOfFlamePerRank * this.tal('callOfFlame')) * (1 + TE.trialByFirePerRank * this.tal('trialByFire'));
        const d = effectRange(SPELLS.fireNova.blast[r.rank - 1].effects[0], lvl);
        this.spellDamage('Fire Nova', d.min, d.max, SPELLS.fireNova.coeff, true, mult, 'fire');
        this.cd[id] = t + SPELLS.fireNova.cooldown - TE.trialByFireCdPerRank * this.tal('trialByFire');
        this.gcdUntil = t + C.gcd;
        return true;
      }
    }
  }

  /** Manatrank (ohne GCD), sobald er nicht überfüllen würde */
  usePotion() {
    const rune = this.s.manaRune;
    if (rune && (this.cd.rune ?? 0) <= this.t && this.mana <= this.s.maxMana - rune.max) {
      const g = this.rng.range(rune.min, rune.max);
      this.mana = Math.min(this.s.maxMana, this.mana + g);
      this.cd.rune = this.t + 120;
      this.src('Rune (Mana)').count++;
      if (this.log) this.log.push({ t: this.t, type: 'cast', name: 'manaRune', amount: g, mana: this.mana, cdUntil: this.cd.rune });
    }
    const pot = this.s.manaPotion;
    if (!pot || (this.cd.potion ?? 0) > this.t) return;
    if (this.mana > this.s.maxMana - pot.max) return;
    const gain = this.rng.range(pot.min, pot.max);
    this.mana = Math.min(this.s.maxMana, this.mana + gain);
    this.cd.potion = this.t + 120;
    const st = this.src('Manatrank (Mana)');
    st.count++;
    if (this.log) this.log.push({ t: this.t, type: 'cast', name: 'manaPotion', amount: gain, mana: this.mana, cdUntil: this.cd.potion });
  }

  act() {
    this.usePotion();
    if (this.t < this.castEnd) return;
    this.useItems();
    // Mehrere Aktionen pro Zeitpunkt möglich (z. B. Cooldown ohne GCD + Stormstrike)
    for (let guard = 0; guard < 5; guard++) {
      let did = false;
      for (const id of this.rotation) {
        const n = this.log?.length ?? 0;
        if (this.tryAbility(id)) {
          did = true;
          this.afterCast();
          if (this.log) for (let k = n; k < this.log.length; k++) this.log[k].fromCast = true;
          if (this.log) this.log.splice(n, 0, { t: this.t, type: 'cast', name: id, mana: this.mana, cdUntil: this.cd[id], gcdUntil: this.gcdUntil > this.t ? this.gcdUntil : undefined, castEnd: this.castEnd > this.t ? this.castEnd : undefined });
          break;
        }
      }
      if (!did) return;
    }
  }

  nextDecision(): number {
    if (this.gcdUntil > this.t) return this.gcdUntil;
    let n = Infinity;
    for (const v of Object.values(this.cd)) if (v > this.t && v < n) n = v;
    // Mana-Engpass: alle 0,5 s neu prüfen
    return Math.min(n, this.t + 0.5);
  }

  pull() {
    const r = rankAt(SPELLS.lightningBolt.ranks, this.p.level, this.p.knownRanks?.lightningBolt);
    if (!r) return;
    if (!this.spend(this.red('lightningBolt', r.mana * (1 - TE.convectionPerRank * this.tal('convection'))), 'lightningBolt', r.cast)) return;
    if (this.log) this.log.push({ t: this.t, type: 'cast', name: 'pullBolt', mana: this.mana, castEnd: this.t + r.cast });
    this.regen(r.cast);
    this.t += r.cast;
    this.lastSpend = this.t; // 5-Sekunden-Regel ab Zauberende
    const d = rankDamage(r, this.p.level);
    this.spellDamage('Lightning Bolt (Pull)', d.min, d.max, SPELLS.lightningBolt.coeff, true, 1 + TE.concussionPerRank * this.tal('concussion'));
    this.afterCast();
    this.nextSwing = this.t;
    this.mobNextSwing = this.t + 0.5;
  }

  /** Kämpft gegen das aktuelle Ziel, bis es tot ist oder die Zeit `end` erreicht ist. */
  fightOne(end: number) {
    while (this.t < end && this.alive()) {
      this.act();
      this.syncSwing();
      const next = Math.min(
        this.nextSwing,
        this.enc.targetAttacksYou ? this.mobNextSwing : Infinity,
        this.dot.until > this.t ? this.dot.nextTick : Infinity,
        this.totem.until > this.t ? this.totem.nextTick : Infinity,
        this.nextProcTick(),
        this.nextDecision(),
        this.nextExpiry(),
        end,
      );
      this.regen(next - this.t);
      this.t = next;
      if (this.t >= end) break;

      if (this.t >= this.nextSwing) this.autoAttack();
      if (!this.alive()) break;
      if (this.enc.targetAttacksYou && this.t >= this.mobNextSwing) {
        this.mobNextSwing = this.t + this.enc.targetSwingSpeed;
        // Ergebnis des Mob-Schlags: Ausweichen/Parieren (Charakterbogen), sonst Verfehlen bis zur Trefferchance
        const miss = 1 - this.enc.targetHitChance;
        const avoid = Math.min(miss, ((this.p.avoidance?.dodge ?? DEFAULT_AVOIDANCE.dodge) + (this.p.avoidance?.parry ?? DEFAULT_AVOIDANCE.parry)) / 100);
        const r = this.rng.next();
        if (r < avoid) {
          // Improved Stormstrike: Ausweichen oder Parieren setzt die Stormstrike-Abklingzeit zurück (Kampflog 2026-12-20)
          if (this.tal('improvedStormstrike') > 0 && this.rng.chance(this.tal('improvedStormstrike') / 2)) this.cd.stormstrike = this.t;
        } else if (r >= miss && this.lsCharges > 0 && this.t >= this.lsReadyAt) {
          this.lsCharges--;
          this.lsReadyAt = this.t + SPELLS.lightningShield.internalCooldown;
          const r = rankAt(SPELLS.lightningShield.ranks, this.p.level, this.p.knownRanks?.lightningShield)!;
          const mult = 1 + TE.improvedLightningShieldPerRank * this.tal('improvedLightningShield');
          const orb = effectAvg(SPELLS.lightningShield.orb[r.rank - 1].effects[0], this.p.level);
          this.spellDamage('Lightning Shield', orb, orb, SPELLS.lightningShield.coeff, false, mult);
        }
      }
      if (this.dot.until >= this.t && this.t >= this.dot.nextTick) {
        this.deal('Flame Shock (DoT)', this.dot.tick * this.magicTaken);
        this.dot.nextTick += SPELLS.flameShock.tickInterval;
      }
      for (const d of this.procDots) {
        if (d.until >= this.t - 1e-9 && this.t >= d.nextTick - 1e-9) { this.deal(d.name, d.tick); d.nextTick += d.interval; }
      }
      if (this.procDots.length) this.procDots = this.procDots.filter((d) => d.nextTick <= d.until + 1e-9);
      if (this.totem.until > this.t && this.t >= this.totem.nextTick) {
        const mult = 1 + TE.callOfFlamePerRank * this.tal('callOfFlame');
        this.spellDamage('Searing Totem', this.totem.min, this.totem.max, SPELLS.searingTotem.coeff, true, mult, 'fire');
        this.totem.nextTick += SPELLS.searingTotem.interval;
      }
      this.syncSwing();
    }
  }

  run(): FightResult {
    const chain = Math.max(1, this.enc.chainCount ?? 1);
    const hpEach = this.enc.targetHealth;
    let damage = 0;
    let kills = 0;
    for (let i = 0; i < chain; i++) {
      if (i > 0) {
        // Laufweg zum nächsten Mob: Regeneration ohne Kampf, Totem bleibt zurück
        const gap = this.enc.chainGap ?? 4;
        this.regen(gap);
        this.t += gap;
        this.hp = hpEach ?? Infinity;
        this.dot = { until: -1, nextTick: Infinity, tick: 0 };
        this.procDots = [];
        this.totem = { until: -1, nextTick: Infinity, min: 0, max: 0 };
        this.nextSwing = this.t;
        this.mobNextSwing = this.t + 0.5;
      }
      const start = this.t;
      const dealtBefore = this.dealt;
      this.mobStart = start;
      this.dealtBefore = dealtBefore;
      if (this.log) this.log.push({ t: this.t, type: 'mob', name: chain > 1 ? `Mob ${i + 1}` : 'Kampfbeginn', mana: this.mana });
      if (this.p.pullWithLightningBolt) this.pull();
      this.fightOne(start + this.enc.duration);
      if (!this.alive()) {
        this.lastMob = { time: this.t - start, dealt: this.dealt - dealtBefore };
        kills++;
        damage += hpEach ?? this.dealt - dealtBefore; // Overkill nicht mitzählen
      } else {
        damage += this.dealt - dealtBefore;
        break;
      }
    }
    // Beim Questen: fehlendes Mana am Ende muss getrunken werden (zählt als Zeit)
    let drink = 0;
    if (chain > 1 && this.enc.drinkManaPerSec) drink = (this.s.maxMana - this.mana) / this.enc.drinkManaPerSec;
    const duration = Math.max(this.t + drink, 0.001);
    const killed = kills === chain;
    return { damage, duration, dps: damage / duration, killed, bySource: this.sources, manaEnd: this.mana, manaMin: this.manaMin, drinkTime: drink };
  }
}

export interface LogEntry {
  t: number;
  type: 'cast' | 'hit' | 'miss' | 'mob';
  /** Fähigkeit (ID) bei cast, sonst Schadensquelle */
  name: string;
  amount?: number;
  crit?: boolean;
  /** Mana danach */
  mana: number;
  /** Fähigkeit wieder bereit ab */
  cdUntil?: number;
  gcdUntil?: number;
  castEnd?: number;
  /** Ergebnis der vorangehenden Aktion (nicht Nahkampf o. Ä. zur selben Zeit) */
  fromCast?: boolean;
}

/** Ein einzelner Kampf mit Protokoll (Ablauf-Ansicht). */
export function simulateLog(profile: Profile, enc: Encounter, seed = 1): { result: FightResult; log: LogEntry[] } {
  const { stats } = computeStats(profile, enc);
  const f = profile.spec === 'elemental' ? new EleFight(profile, enc, seed, stats) : new Fight(profile, enc, seed, stats);
  f.log = [];
  const result = f.run();
  return { result, log: f.log };
}

export function simulateOnce(profile: Profile, enc: Encounter, seed: number, stats?: CharStats): FightResult {
  if (profile.spec === 'elemental') return new EleFight(profile, enc, seed, stats).run();
  return new Fight(profile, enc, seed, stats).run();
}

export interface SimSummary {
  iterations: number;
  dps: number;
  dpsStdErr: number;
  avgDuration: number;
  killRate: number;
  bySource: Record<string, SourceStats>;
  manaMinAvg: number;
  /** Ø Trinkzeit pro Durchlauf (Questen) */
  drinkAvg: number;
  warnings: string[];
  stats: CharStats;
}

/** Rechnen bis zu einem Ziel-Fehler: 95-%-Fehlerbalken relativ zur DPS (0.0005 = ±0,05 %). */
export interface Precision {
  targetRelErr?: number;
  minIter?: number;
  onProgress?: (iterations: number, relErr: number) => void;
}

/** `iterations` ist mit `prec.targetRelErr` die Obergrenze. */
export function simulate(profile: Profile, enc: Encounter, iterations = 2000, seed = 1, prec: Precision = {}): SimSummary {
  const { stats, warnings } = computeStats(profile, enc);
  let sum = 0;
  let sumSq = 0;
  let dur = 0;
  let kills = 0;
  let manaMin = 0;
  let drink = 0;
  const agg: Record<string, SourceStats> = {};
  let n = 0;
  while (n < iterations) {
    const r = simulateOnce(profile, enc, seed + n * 7919, stats);
    n++;
    sum += r.dps;
    sumSq += r.dps * r.dps;
    dur += r.duration;
    if (r.killed) kills++;
    manaMin += r.manaMin;
    drink += r.drinkTime ?? 0;
    for (const [k, v] of Object.entries(r.bySource)) {
      const a = (agg[k] ??= { damage: 0, count: 0, crits: 0, misses: 0 });
      a.damage += v.damage;
      a.count += v.count;
      a.crits += v.crits;
      a.misses += v.misses;
    }
    if ((prec.targetRelErr || prec.onProgress) && n % 1000 === 0) {
      const m = sum / n;
      const rel = m > 0 ? (1.96 * Math.sqrt(Math.max(0, sumSq / n - m * m) / n)) / m : 0;
      prec.onProgress?.(n, rel);
      if (prec.targetRelErr && n >= (prec.minIter ?? 2000) && rel <= prec.targetRelErr) break;
    }
  }
  for (const a of Object.values(agg)) {
    a.damage /= n;
    a.count /= n;
    a.crits /= n;
    a.misses /= n;
  }
  const mean = sum / n;
  const variance = Math.max(0, sumSq / n - mean * mean);
  return {
    iterations: n,
    dps: mean,
    dpsStdErr: Math.sqrt(variance / n),
    avgDuration: dur / n,
    killRate: kills / n,
    bySource: agg,
    manaMinAvg: manaMin / n,
    drinkAvg: drink / n,
    warnings,
    stats,
  };
}
