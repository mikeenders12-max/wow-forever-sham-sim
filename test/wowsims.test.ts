import assert from 'node:assert/strict';
import test from 'node:test';
import { attackTable } from '../src/combat.ts';
import { applyItemRate, itemProcRate } from '../src/data/procRates.ts';
import { maelstromPpm, normalizedSpeed } from '../src/sim.ts';
import { spiritRegen } from '../src/stats.ts';

test('Abgleich wowsims/forever: Proc-Raten je Item', () => {
  assert.equal(itemProcRate(17730)?.ppm, 1.2); // Gatorbite Axe, gemessen (EV-0003)
  const procs = applyItemRate([{ text: 'x', ppm: undefined as number | undefined }], 17730, 3.2);
  assert.equal(procs[0].ppm, 1.2);
  // Benutzen-Effekte behalten ihre eigene Rate
  const use = applyItemRate([{ text: 'Use', ppm: 0.5, use: true }], 17730, 3.2);
  assert.equal(use[0].ppm, 0.5);
});

test('Abgleich wowsims/forever: Mechaniken', () => {
  assert.equal(normalizedSpeed({ twoHand: true, type: 'axe' }), 3.3);
  assert.equal(normalizedSpeed({ twoHand: false, type: 'dagger' }), 1.7);
  assert.equal(maelstromPpm(1), 6);
  assert.equal(maelstromPpm(5), 10);
  // Mana-Regen: bis 50 Wille Spi/4, darüber 6,25 + Spi/8 (beide 12,5 bei 50)
  assert.equal(spiritRegen(40), 10);
  assert.ok(Math.abs(spiritRegen(143) - 24.126) < 0.01);
  // Boss +3 von vorne: 14 % Parry, 1,8 % Aura-Krit-Unterdrückung zusätzlich
  const t = attackTable({ attackerLevel: 60, targetLevel: 63, hitPct: 0, critPct: 20, critBasePct: 10, expertise: 0, behind: false, white: false });
  assert.ok(Math.abs(t.parry - 0.14) < 1e-9);
  assert.ok(Math.abs(t.crit - (0.20 - 0.03 - 0.018)) < 1e-9);
});
