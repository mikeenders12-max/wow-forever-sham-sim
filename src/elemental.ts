/**
 * Ereignisbasierte Kampfsimulation für einen Elementar-Schamanen (Zauber aus der Distanz) gegen ein Ziel.
 *
 * Mechaniken nach den Forever-Spieldaten (src/data/spellDb.json) und den Kampflog-Auswertungen von
 * wowsims/forever (EV-0137 Lightning Overload / Elemental Focus / Lightning Mastery, EV-0011 Searing Totem,
 * EV-0253 Mana-Regeneration). Annahmen mit Sicherheitsstufe: docs/ANNAHMEN.md, Abschnitt Elementar.
 */
import { levelResistReduction, spellHitChance } from './combat.ts';
import { COMBAT_CONSTANTS as C, RACIALS, SPELLS, TALENT_EFFECTS as TE, rankDamage } from './data/shaman.ts';
import { effectAvg, effectRange, periodicEffect, type DbRank } from './data/spellDb.ts';
import { Rng } from './rng.ts';
import { remainingTime, spellCritMult, startProcDot, type FightResult, type LogEntry, type ProcDot, type SourceStats } from './sim.ts';
import { withSetBonuses } from './sets.ts';
import { computeStats, rankAt, type CharStats } from './stats.ts';
import type { EleOptions, Encounter, Profile, WeaponProc } from './types.ts';

export type EleAbilityId =
  | 'lightningMastery' | 'berserking' | 'bloodFury'
  | 'searingTotem' | 'flameShock' | 'chainLightning' | 'earthShock' | 'lightningBolt';

export const ELE_DEFAULT_ROTATION: EleAbilityId[] = [
  'lightningMastery', 'berserking', 'bloodFury', 'searingTotem', 'flameShock', 'chainLightning', 'lightningBolt',
];

export const ELE_DEFAULT_OPTIONS: Required<EleOptions> = {
  clMinMana: 0,
  lmSpell: 'chainLightning',
  flameShock: true,
  searingTotem: true,
  downrankBelow: 0,
};

/** Standard-Talente Elementar Level 60 (wowsims/forever-Vorgabe 5500331023001351-05500001-053, 51 Punkte) */
export const ELE_DEFAULT_TALENTS: Record<string, number> = {
  convection: 5, concussion: 5, elementalAlacrity: 3, callOfFlame: 3, elementalFocus: 1, trialByFire: 2,
  eyeOfTheStorm: 3, callOfThunder: 1, lightningOverload: 3, elementalFury: 5, lightningMastery: 1,
  thunderingStrikes: 5, ancestralKnowledge: 5, shamanisticFocus: 1,
  tidalFocus: 5, mindfulness: 3,
};

interface Cast {
  id: EleAbilityId;
  end: number;
  rank: DbRank;
  /** Kostenlos durch Clearcasting? */
  free: boolean;
  lowRank?: boolean;
  /** Bezahltes Mana und Zustand vor dem Zauber, falls er abgebrochen wird */
  cost: number;
  before: { manaMin: number; lastSpend: number };
}

export class EleFight {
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
  readonly tal: (id: string) => number;
  readonly rotation: EleAbilityId[];
  readonly o: Required<EleOptions>;
  readonly p: Profile;
  readonly enc: Encounter;
  readonly spellResistMult: number;
  /** Magieschaden-Multiplikator durch Debuffs (Curse of the Elements) */
  readonly magicTaken: number;
  readonly hitChance: number;

  mana: number;
  manaMin: number;
  /** Ende des letzten Zaubers mit Manakosten (5-Sekunden-Regel) */
  lastSpend = -10;
  gcdUntil = 0;
  cast: Cast | null = null;
  cd: Record<string, number> = {};
  clearcast = false;
  ccUntil = -1;
  lmUntil = -1;
  berserkUntil = -1;
  bloodFuryUntil = -1;
  dot = { until: -1, nextTick: Infinity, tick: 0 };
  totem = { until: -1, nextTick: Infinity, min: 0, max: 0 };
  procBuffUntil: number[] = [];
  /** Ende der internen Abklingzeiten (Index wie profile.procBuffs bzw. weapon.procs) */
  procBuffIcd: number[] = [];
  procIcd: number[] = [];
  /** Laufende DoTs aus Item-Procs */
  procDots: ProcDot[] = [];
  /** Schadensbonus gegen den Gegnertyp aus Set-Boni */
  readonly damageVsMult: number;
  readonly useProcs: WeaponProc[];
  sources: Record<string, SourceStats> = {};
  log?: LogEntry[];
  /** Zeit ohne Mana für den nächsten Zauber (OOM) */
  oomTime = 0;

  constructor(profile: Profile, enc: Encounter, seed: number, stats?: CharStats) {
    // Set-Boni: feste Werte stecken schon in stats (computeStats), hier kommen Procs und Modifikatoren dazu
    const p = withSetBonuses(profile);
    this.p = p;
    this.enc = enc;
    this.s = stats ?? computeStats(p, enc).stats;
    this.rng = new Rng(seed);
    this.tal = (id: string) => p.talents[id] ?? 0;
    this.o = { ...ELE_DEFAULT_OPTIONS, ...(p.ele ?? {}) };
    this.hp = enc.targetHealth ?? Infinity;
    this.mana = this.s.maxMana;
    this.manaMin = this.mana;
    this.magicTaken = enc.curseOfElements ? 1.1 : 1;
    this.spellResistMult = (1 - levelResistReduction(p.level, enc.targetLevel, enc.curseOfElements ? 75 : 0, this.s.spellPen)) * this.magicTaken;
    this.damageVsMult = 1 + ((enc.creatureType && p.setMods?.damageVs?.[enc.creatureType]) || 0) / 100;
    this.hitChance = spellHitChance(p.level, enc.targetLevel, this.s.spellHit);
    const avail = new Set(availableEleAbilities(p));
    const rot = (p.rotation as EleAbilityId[] | undefined)?.filter((a) => (ELE_DEFAULT_ROTATION as string[]).includes(a));
    this.rotation = (rot?.length ? rot : ELE_DEFAULT_ROTATION).filter((a) => avail.has(a));
    this.useProcs = (p.weapon.procs ?? []).filter((x) => x.use);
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

  procStat(k: 'spellPower' | 'natureSpellPower' | 'fireSpellPower' | 'spellCrit' | 'int' | 'haste'): number {
    const list = this.p.procBuffs;
    if (!list) return 0;
    let v = 0;
    for (let i = 0; i < list.length; i++) if (this.t < (this.procBuffUntil[i] ?? -1)) v += list[i].stats[k] ?? 0;
    return v;
  }

  sp(school: 'nature' | 'fire'): number {
    const base = school === 'fire' ? this.s.spFire : this.s.spNature;
    if (!this.p.procBuffs) return base;
    return base + this.procStat('spellPower') + this.procStat(school === 'fire' ? 'fireSpellPower' : 'natureSpellPower');
  }

  crit(extra = 0): number {
    return (this.s.spellCrit + extra + (this.p.procBuffs ? this.procStat('spellCrit') : 0)) / 100;
  }

  spellHaste(): number {
    let h = this.s.spellHaste * (1 + (this.p.setMods?.spellHaste ?? 0) / 100);
    if (this.t < this.berserkUntil) h *= 1 + RACIALS.berserking.haste;
    if (this.p.procBuffs) h *= 1 + this.procStat('haste') / 100;
    return h;
  }

  /** Geschätzte Restzeit gegen den aktuellen Mob */
  remaining(): number {
    return remainingTime(this.enc, this.t - this.mobStart, this.dealt - this.dealtBefore, this.hp, this.lastMob);
  }

  manaFrac(): number {
    return this.mana / this.s.maxMana;
  }

  regen(dt: number) {
    if (dt <= 0) return;
    let rate = this.s.mp5 / 5;
    if (this.t - this.lastSpend >= 5) rate += this.s.spiritRegen;
    else rate += this.s.spiritRegen * Math.min(1, TE.mindfulnessPerRank * this.tal('mindfulness') + (this.p.setMods?.castRegen ?? 0) / 100);
    this.mana = Math.min(this.s.maxMana, this.mana + rate * dt);
  }

  spend(cost: number, castEnd: number): boolean {
    if (this.mana < cost) return false;
    this.mana -= cost;
    if (cost > 0) this.lastSpend = Math.max(this.lastSpend, castEnd);
    if (this.mana < this.manaMin) this.manaMin = this.mana;
    return true;
  }

  // ------------------------------------------------------------ Kosten
  /** Kosten von LB/CL: Convection, Call of Thunder (-50 %, Hotfix 2026-12-05), Item-Ersparnis */
  boltCost(base: number, key: 'lightningBolt' | 'chainLightning'): number {
    let c = base * (1 + talentPct('convection', this.tal('convection')));
    if (this.tal('callOfThunder') > 0) c *= 1 - TE.callOfThunderCostReduction;
    return Math.max(0, c - (key === 'lightningBolt' ? this.p.costReduction?.lightningBolt ?? 0 : 0));
  }

  shockCost(base: number, key: 'flameShock' | 'earthShock'): number {
    let c = base * (1 - (this.tal('shamanisticFocus') > 0 ? TE.shamanisticFocusManaReduction : 0));
    c *= 1 + talentPct('convection', this.tal('convection'));
    return Math.max(0, c - (this.p.costReduction?.[key] ?? 0));
  }

  // ------------------------------------------------------------ Schaden
  /** Ein Zaubertreffer mit Treffer- und Kritwurf. Gibt true bei Treffer zurück. */
  nuke(name: string, min: number, max: number, coeff: number, school: 'nature' | 'fire', mult: number, critExtra = 0, flat = 0): boolean {
    if (!this.rng.chance(this.hitChance)) {
      this.miss(name);
      return false;
    }
    let dmg = (this.rng.range(min, max) + flat + coeff * this.sp(school)) * mult * this.spellResistMult;
    const crit = this.rng.chance(this.crit(critExtra));
    if (crit) dmg *= spellCritMult(this.tal('elementalFury'));
    this.deal(name, dmg, crit);
    return true;
  }

  /** Elemental Focus: 10 % je Zauber (auch bei Fehlschlag) und je Überladung (EV-0137) */
  rollClearcast() {
    if (this.tal('elementalFocus') > 0 && this.rng.chance(TE.elementalFocusChance)) {
      this.clearcast = true;
      this.ccUntil = this.t + 15;
    }
  }

  overloadChance(): number {
    return TE.lightningOverloadPerRank * this.tal('lightningOverload');
  }

  /** LB oder CL landet (Zauberende). Überladung: eigener Zauber mit halbem Schaden, eigener Treffer-/Kritwurf. */
  resolveBolt(c: Cast) {
    const lvl = this.p.level;
    const isCl = c.id === 'chainLightning';
    const name = isCl ? 'Chain Lightning' : c.lowRank ? 'Lightning Bolt (niedriger Rang)' : 'Lightning Bolt';
    const d = rankDamage(c.rank, lvl);
    const mult = 1 + TE.concussionPerRank * this.tal('concussion');
    const critExtra = (this.tal('callOfThunder') > 0 ? TE.callOfThunderCrit : 0) + (this.p.setMods?.spellCritBonus?.[isCl ? 'chainLightning' : 'lightningBolt'] ?? 0);
    const flat = this.p.lightningBonus ?? 0;
    const landed = this.nuke(name, d.min, d.max, SPELLS.lightningBolt.coeff, 'nature', mult, critExtra, flat);
    this.rollProcs(c);
    this.rollClearcast();
    // Einzelziel: Chain Lightning trifft nur das Ziel, Überladung dort mit einem Drittel der Chance
    const chance = isCl ? this.overloadChance() / 3 : this.overloadChance();
    if (landed && chance > 0 && this.rng.chance(chance)) {
      const ol = (isCl ? SPELLS.chainLightning.overload : SPELLS.lightningBolt.overload)[c.rank.rank - 1];
      const od = effectRange(ol.effects[0], lvl);
      this.nuke(`${isCl ? 'Chain Lightning' : 'Lightning Bolt'} (Überladung)`, od.min, od.max, ol.effects[0].coef ?? 0, 'nature', mult, critExtra);
      this.rollClearcast();
    }
  }

  // ------------------------------------------------------------ Items
  /** Procs nach einem Schadenszauber */
  rollProcs(c: Cast) {
    // Annahme: PPM auf Zauber nach Zauberzeit (wowsims/forever: „casts priced on their cast time“), Sofortzauber wie GCD
    const castTime = Math.max(C.gcd, (c.rank.castMs ?? 0) / 1000);
    const spell = c.id === 'flameShock' || c.id === 'earthShock' ? 'shock' : 'lightningBolt';
    this.rollProcBuffs(castTime, spell, !c.free);
    this.rollDamageProcs(castTime, true, !c.free);
  }

  /** Buff-Procs. Mit Auslöser-Angabe (Set-Boni) nur bei „Zauber mit Manakosten“, nie bei Nahkampf-Auslösern. */
  rollProcBuffs(castTime: number, spell: 'lightningBolt' | 'shock' | 'other', paid: boolean) {
    const list = this.p.procBuffs;
    if (!list?.length) return;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.use) continue;
      if (b.on) {
        if (!paid || !b.on.includes('cast')) continue;
        if (b.castSpells && !(b.castSpells as string[]).includes(spell)) continue;
      } else if (spell === 'other') continue;
      if (b.icd && this.t < (this.procBuffIcd[i] ?? -1)) continue;
      const chance = b.chance ?? ((b.ppm ?? 1) * castTime) / 60;
      if (!this.rng.chance(Math.min(1, chance))) continue;
      if (b.icd) this.procBuffIcd[i] = this.t + b.icd;
      if (b.mana) this.mana = Math.min(this.s.maxMana, this.mana + b.mana);
      else this.procBuffUntil[i] = this.t + b.duration;
    }
  }

  /** Schadens-Procs von Items und Sets, die Zauber auslösen (damaging: Schadenszauber, paid: mit Manakosten) */
  rollDamageProcs(castTime: number, damaging: boolean, paid: boolean) {
    const list = this.p.weapon.procs;
    if (!list?.length) return;
    for (let i = 0; i < list.length; i++) {
      const pr = list[i];
      if (pr.use || !((damaging && pr.on?.includes('spell')) || (paid && pr.on?.includes('cast')))) continue;
      if (pr.icd && this.t < (this.procIcd[i] ?? -1)) continue;
      const chance = pr.chance ?? ((pr.ppm ?? this.p.weaponProcPpm ?? 1) * castTime) / 60;
      if (!this.rng.chance(Math.min(1, chance))) continue;
      if (pr.icd) this.procIcd[i] = this.t + pr.icd;
      this.fireProc(pr);
    }
  }

  fireProc(pr: WeaponProc) {
    const name = pr.use ? `Benutzen (${pr.school})` : `Item-Proc (${pr.kind === 'dot' ? 'DoT' : pr.school})`;
    if (!this.rng.chance(this.hitChance)) { this.miss(name); return; }
    if (pr.kind === 'dot') {
      startProcDot(this.procDots, pr, name, this.t, pr.min, pr.duration ?? 6, pr.interval ?? 1);
      return;
    }
    this.deal(name, this.rng.range(pr.min, pr.max) * this.spellResistMult);
    if (pr.extraDot) startProcDot(this.procDots, pr, `${pr.use ? 'Benutzen' : 'Item-Proc'} (DoT)`, this.t, pr.extraDot.total, pr.extraDot.duration, pr.extraDot.interval);
  }

  useItems() {
    const list = this.p.procBuffs ?? [];
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (!b.use) continue;
      const key = `useBuff:${i}`;
      if ((this.cd[key] ?? 0) > this.t) continue;
      this.procBuffUntil[i] = this.t + b.duration;
      this.cd[key] = this.t + 60 / (b.ppm ?? 1);
    }
    for (const pr of this.useProcs) {
      const key = `use:${pr.text}`;
      if ((this.cd[key] ?? 0) > this.t) continue;
      if (pr.school !== 'physical') this.fireProc(pr);
      this.cd[key] = this.t + 60 / (pr.ppm ?? 1);
    }
  }

  usePotions() {
    const pot = this.s.manaPotion;
    if (pot && (this.cd.potion ?? 0) <= this.t && this.mana <= this.s.maxMana - pot.max) {
      const gain = this.rng.range(pot.min, pot.max);
      this.mana = Math.min(this.s.maxMana, this.mana + gain);
      this.cd.potion = this.t + 120;
      this.src('Manatrank (Mana)').count++;
      if (this.log) this.log.push({ t: this.t, type: 'cast', name: 'manaPotion', amount: gain, mana: this.mana, cdUntil: this.cd.potion });
    }
    const rune = this.s.manaRune;
    if (rune && (this.cd.rune ?? 0) <= this.t && this.mana <= this.s.maxMana - rune.max) {
      const gain = this.rng.range(rune.min, rune.max);
      this.mana = Math.min(this.s.maxMana, this.mana + gain);
      this.cd.rune = this.t + 120;
      this.src('Rune (Mana)').count++;
      if (this.log) this.log.push({ t: this.t, type: 'cast', name: 'manaRune', amount: gain, mana: this.mana, cdUntil: this.cd.rune });
    }
  }

  // ------------------------------------------------------------ Rotation
  boltRank(key: 'lightningBolt' | 'chainLightning') {
    return rankAt(SPELLS[key].ranks, this.p.level, this.p.knownRanks?.[key])!;
  }

  /** Startet einen Zauber mit Zauberzeit oder einen Sofortzauber. */
  begin(id: EleAbilityId, rank: DbRank, castBase: number, cost: number, gcd: number, free: boolean, lowRank = false): boolean {
    const castTime = castBase / this.spellHaste();
    const end = this.t + castTime;
    const before = { manaMin: this.manaMin, lastSpend: this.lastSpend };
    if (!free && !this.spend(cost, end)) return false;
    if (free) {
      this.clearcast = false;
    }
    this.cast = { id, end, rank, free, lowRank, cost: free ? 0 : cost, before };
    this.gcdUntil = this.t + gcd;
    if (this.log) this.log.push({ t: this.t, type: 'cast', name: id, mana: this.mana, castEnd: castTime > 0 ? end : undefined, gcdUntil: this.gcdUntil, cdUntil: this.cd[id] });
    if (castTime <= 0) this.finishCast();
    return true;
  }

  /** Ziel stirbt während des Zaubers: Er wird abgebrochen und kostet dann weder Mana noch Clearcasting oder Abklingzeit. */
  abortCast() {
    const c = this.cast;
    if (!c) return;
    this.cast = null;
    // Mana seit Zauberbeginn (Regeneration, Tränke) behalten, nur die Kosten zurückgeben
    this.mana = Math.min(this.s.maxMana, this.mana + c.cost);
    this.manaMin = Math.min(c.before.manaMin, this.mana);
    this.lastSpend = c.before.lastSpend;
    if (c.free) this.clearcast = true;
    if (c.id === 'chainLightning') delete this.cd.chainLightning;
  }

  ccFree(): boolean {
    return this.clearcast && this.t < this.ccUntil;
  }

  tryAbility(id: EleAbilityId): boolean {
    const t = this.t;
    const ready = (k: string) => (this.cd[k] ?? 0) <= t;
    const lvl = this.p.level;
    const KR = this.p.knownRanks ?? {};
    const lm = t < this.lmUntil;
    switch (id) {
      case 'lightningMastery':
        if (!ready(id)) return false;
        this.lmUntil = t + SPELLS.lightningMastery.duration;
        this.cd[id] = t + SPELLS.lightningMastery.cooldown + (this.p.setMods?.lightningMasteryCd ?? 0);
        if (this.log) this.log.push({ t, type: 'cast', name: id, mana: this.mana, cdUntil: this.cd[id] });
        return true;
      case 'berserking':
        if (!ready(id)) return false;
        this.berserkUntil = t + RACIALS.berserking.duration;
        this.cd[id] = t + RACIALS.berserking.cooldown;
        if (this.log) this.log.push({ t, type: 'cast', name: id, mana: this.mana, cdUntil: this.cd[id] });
        return true;
      case 'bloodFury':
        // Blood Fury steigert laut wowsims/forever EV-0238 auch Zauberschaden; Höhe für Zauber unbekannt -> nicht simuliert
        return false;
      case 'searingTotem': {
        if (!this.o.searingTotem || this.gcdUntil > t || this.totem.until > t || this.remaining() < 10) return false;
        const r = rankAt(SPELLS.searingTotem.ranks, lvl, KR.searingTotem);
        if (!r) return false;
        if (!this.spend(Math.max(0, r.mana - (this.p.costReduction?.searingTotem ?? 0)), t)) return false;
        const atk = effectRange(SPELLS.searingTotem.attack[r.rank - 1].effects[0], lvl);
        this.totem = { until: t + (r.db.durationMs ?? 0) / 1000, nextTick: t + SPELLS.searingTotem.firstAttack, min: atk.min, max: atk.max };
        this.gcdUntil = t + C.totemGcd;
        this.rollProcBuffs(C.gcd, 'other', true);
        this.rollDamageProcs(C.gcd, false, true);
        if (this.log) this.log.push({ t, type: 'cast', name: id, mana: this.mana, gcdUntil: this.gcdUntil });
        return true;
      }
      case 'flameShock': {
        if (!this.o.flameShock || this.gcdUntil > t || !ready('shock') || this.dot.until > t || this.remaining() < 9) return false;
        const r = rankAt(SPELLS.flameShock.ranks, lvl, KR.flameShock);
        if (!r) return false;
        const free = this.ccFree();
        return this.begin(id, r.db, 0, this.shockCost(r.mana, 'flameShock'), C.gcd, free);
      }
      case 'earthShock': {
        if (this.gcdUntil > t || !ready('shock')) return false;
        const r = rankAt(SPELLS.earthShock.ranks, lvl, KR.earthShock);
        if (!r) return false;
        return this.begin(id, r.db, 0, this.shockCost(r.mana, 'earthShock'), C.gcd, this.ccFree());
      }
      case 'chainLightning': {
        if (this.gcdUntil > t) return false;
        const r = rankAt(SPELLS.chainLightning.ranks, lvl, KR.chainLightning);
        if (!r) return false;
        if (lm) {
          if (this.o.lmSpell !== 'chainLightning') return false;
        } else {
          if (!ready(id)) return false;
          if (this.manaFrac() < this.o.clMinMana) return false;
        }
        const castBase = lm ? 0 : Math.max(0, r.cast - TE.elementalAlacrity[this.tal('elementalAlacrity')]);
        const free = this.ccFree();
        if (!this.begin(id, r.db, castBase, this.boltCost(r.mana, 'chainLightning'), C.gcd, free)) return false;
        if (!lm) this.cd[id] = t + SPELLS.chainLightning.cooldown;
        return true;
      }
      case 'lightningBolt': {
        if (this.gcdUntil > t) return false;
        let r = rankAt(SPELLS.lightningBolt.ranks, lvl, KR.lightningBolt);
        if (!r) return false;
        let low = false;
        if (this.o.downrankBelow > 0 && this.manaFrac() < this.o.downrankBelow) {
          const lowR = SPELLS.lightningBolt.ranks[Math.max(0, SPELLS.lightningBolt.ranks.indexOf(r) - 2)];
          if (lowR) { r = lowR; low = true; }
        }
        const castBase = lm ? 0 : Math.max(0, r.cast - TE.elementalAlacrity[this.tal('elementalAlacrity')]);
        return this.begin(id, r.db, castBase, this.boltCost(r.mana, 'lightningBolt'), C.gcd, this.ccFree(), low);
      }
    }
    return false;
  }

  finishCast() {
    const c = this.cast;
    if (!c) return;
    this.cast = null;
    const lvl = this.p.level;
    switch (c.id) {
      case 'lightningBolt':
      case 'chainLightning':
        this.resolveBolt(c);
        break;
      case 'flameShock': {
        const mult = (1 + TE.callOfFlamePerRank * this.tal('callOfFlame')) * (1 + (this.p.setMods?.shockDamage ?? 0) / 100);
        const d = rankDamage(c.rank, lvl);
        this.cd.shock = this.t + C.shockCooldown - TE.reverberationPerRank * this.tal('reverberation');
        if (this.nuke('Flame Shock', d.min, d.max, SPELLS.flameShock.coeff, 'fire', mult, this.p.setMods?.spellCritBonus?.flameShock)) {
          const per = periodicEffect(c.rank)!;
          const dur = SPELLS.flameShock.dotDuration + TE.callOfFlameFsDurationPerRank * this.tal('callOfFlame');
          this.dot = { until: this.t + dur, nextTick: this.t + SPELLS.flameShock.tickInterval, tick: (effectAvg(per, lvl) + SPELLS.flameShock.dotCoeffPerTick * this.sp('fire')) * mult };
        }
        this.rollProcs(c);
        this.rollClearcast();
        break;
      }
      case 'earthShock': {
        const d = rankDamage(c.rank, lvl);
        this.cd.shock = this.t + C.shockCooldown - TE.reverberationPerRank * this.tal('reverberation');
        this.nuke('Earth Shock', d.min, d.max, SPELLS.earthShock.coeff, 'nature', (1 + TE.concussionPerRank * this.tal('concussion')) * (1 + (this.p.setMods?.shockDamage ?? 0) / 100), this.p.setMods?.spellCritBonus?.earthShock);
        this.rollProcs(c);
        this.rollClearcast();
        break;
      }
    }
  }

  act() {
    this.usePotions();
    this.useItems();
    if (this.cast) return;
    for (let guard = 0; guard < 6; guard++) {
      let did = false;
      for (const id of this.rotation) {
        if (this.tryAbility(id)) { did = true; break; }
      }
      if (!did || this.cast) return;
    }
  }

  nextEvent(end: number): number {
    let n = end;
    if (this.cast) n = Math.min(n, this.cast.end);
    else if (this.gcdUntil > this.t) n = Math.min(n, this.gcdUntil);
    else n = Math.min(n, this.t + 0.1); // nichts zaubern können (Mana): alle 0,1 s neu prüfen
    if (this.dot.until > this.t) n = Math.min(n, this.dot.nextTick);
    if (this.totem.until > this.t) n = Math.min(n, this.totem.nextTick);
    for (const d of this.procDots) n = Math.min(n, d.nextTick);
    for (const v of Object.values(this.cd)) if (v > this.t && v < n) n = v;
    return n;
  }

  fightOne(end: number) {
    while (this.t < end && this.hp > 0) {
      const wasIdle = !this.cast && this.gcdUntil <= this.t;
      this.act();
      const idleNoCast = wasIdle && !this.cast && this.gcdUntil <= this.t;
      const next = this.nextEvent(end);
      if (idleNoCast) this.oomTime += next - this.t;
      this.regen(next - this.t);
      this.t = next;
      if (this.t >= end) break;
      if (this.cast && this.t >= this.cast.end - 1e-9) this.finishCast();
      if (this.dot.until >= this.t - 1e-9 && this.t >= this.dot.nextTick - 1e-9) {
        this.deal('Flame Shock (DoT)', this.dot.tick * this.magicTaken);
        this.dot.nextTick += SPELLS.flameShock.tickInterval;
      }
      for (const d of this.procDots) {
        if (this.t >= d.nextTick - 1e-9) { this.deal(d.name, d.tick); d.nextTick += d.interval; }
      }
      if (this.procDots.length) this.procDots = this.procDots.filter((d) => d.nextTick <= d.until + 1e-9);
      if (this.totem.until > this.t && this.t >= this.totem.nextTick - 1e-9) {
        const mult = 1 + TE.callOfFlamePerRank * this.tal('callOfFlame');
        this.nuke('Searing Totem', this.totem.min, this.totem.max, SPELLS.searingTotem.coeff, 'fire', mult);
        this.totem.nextTick += SPELLS.searingTotem.interval;
      }
    }
  }

  run(): FightResult & { oomTime: number } {
    const chain = Math.max(1, this.enc.chainCount ?? 1);
    const hpEach = this.enc.targetHealth;
    let damage = 0;
    let kills = 0;
    for (let i = 0; i < chain; i++) {
      if (i > 0) {
        const gap = this.enc.chainGap ?? 4;
        this.regen(gap);
        this.t += gap;
        this.hp = hpEach ?? Infinity;
        this.dot = { until: -1, nextTick: Infinity, tick: 0 };
        this.procDots = [];
        this.totem = { until: -1, nextTick: Infinity, min: 0, max: 0 };
      }
      const start = this.t;
      const before = this.dealt;
      this.mobStart = start;
      this.dealtBefore = before;
      if (this.log) this.log.push({ t: this.t, type: 'mob', name: chain > 1 ? `Mob ${i + 1}` : 'Kampfbeginn', mana: this.mana });
      this.fightOne(start + this.enc.duration);
      if (this.hp <= 0) {
        this.abortCast();
        this.lastMob = { time: this.t - start, dealt: this.dealt - before };
        kills++;
        damage += hpEach ?? this.dealt - before;
      } else {
        damage += this.dealt - before;
        break;
      }
    }
    let drink = 0;
    if (chain > 1 && this.enc.drinkManaPerSec) drink = (this.s.maxMana - this.mana) / this.enc.drinkManaPerSec;
    const duration = Math.max(this.t + drink, 0.001);
    return { damage, duration, dps: damage / duration, killed: kills === chain, bySource: this.sources, manaEnd: this.mana, manaMin: this.manaMin, drinkTime: drink, oomTime: this.oomTime };
  }
}

/** Prozentwert eines Talents aus den Spieldaten als Anteil (Convection -10 -> -0,10) */
function talentPct(talent: 'convection', rank: number): number {
  return rank > 0 ? -TE.convectionPerRank * rank : 0;
}

export function availableEleAbilities(profile: Profile): EleAbilityId[] {
  const lvl = profile.level;
  const KR = profile.knownRanks ?? {};
  const out: EleAbilityId[] = [];
  if ((profile.talents.lightningMastery ?? 0) > 0) out.push('lightningMastery');
  if (profile.race === 'troll') out.push('berserking');
  if (rankAt(SPELLS.searingTotem.ranks, lvl, KR.searingTotem)) out.push('searingTotem');
  if (rankAt(SPELLS.flameShock.ranks, lvl, KR.flameShock)) out.push('flameShock');
  if (rankAt(SPELLS.chainLightning.ranks, lvl, KR.chainLightning)) out.push('chainLightning');
  if (rankAt(SPELLS.earthShock.ranks, lvl, KR.earthShock)) out.push('earthShock');
  if (rankAt(SPELLS.lightningBolt.ranks, lvl, KR.lightningBolt)) out.push('lightningBolt');
  return out;
}
