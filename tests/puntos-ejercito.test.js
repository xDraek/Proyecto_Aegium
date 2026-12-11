import assert from 'node:assert/strict';
import { test } from 'node:test';
import { UNITS } from '../src/game/data.js';
import { armyValue, sum } from '../src/game/rules.js';
import { makeWorld, sendAndArrive } from './world.js';

// Las tropas cuentan en los puntos mientras viven: reclutar los sube y perderlas los baja.

const value = (units) => Object.entries(units).reduce((a, [id, n]) => a + n * sum(UNITS[id].cost), 0);

test('reclutar suma puntos; cancelar la tanda o dar de baja las tropas, los quita', async () => {
  const { players } = await makeWorld();
  const [A] = players;
  for (const k of Object.keys(A.state.units)) A.state.units[k] = 0;
  const before = A.score();
  const spent = A.state.stats.spent;
  assert.ok(A.train('lancero', 50).ok);
  // (se están entrenando: ya cuentan, pero no como inversión)
  assert.equal(A.state.stats.spent, spent);
  assert.equal(armyValue(A.state), value({ lancero: 50 }));
  assert.ok(A.score() > before);
  assert.ok(A.cancelTraining('cuartel', 0).ok);
  assert.equal(A.score(), before);
  // Las que ya tienes cuentan igual, y al darlas de baja dejan de contar
  A.state.units.hoplita = 50;
  const withArmy = A.score();
  assert.equal(withArmy, Math.floor((spent + value({ hoplita: 50 })) / 100));
  assert.ok(A.dismissUnits('hoplita', 50).ok);
  assert.equal(A.score(), before);
});

test('si te destruyen las tropas en combate, pierdes los puntos que valían', async () => {
  const env = await makeWorld();
  const [A, B] = env.players;
  for (const g of [A, B]) for (const k of Object.keys(g.state.units)) g.state.units[k] = 0;
  // A ataca con poco a una ciudad bien defendida: pierde lo que manda
  const attack = { hoplita: 20, trirreme: 5 };
  Object.assign(A.state.units, attack);
  B.state.units.hoplita = 2000;
  // (los mismos puntos, para que nadie sea «demasiado débil»)
  B.state.stats.spent = A.state.stats.spent = 1_000_000;
  const before = A.score();
  sendAndArrive(env, A, 'atacar', B.state.home, attack);
  const rep = A.state.reports.find((r) => r.kind === 'ataque');
  assert.equal(rep.outcome, 'derrota');
  const lost = value(attack) - armyValue(A.state);
  assert.ok(lost > 0, 'ha perdido tropas');
  assert.equal(A.score(), Math.floor((A.state.stats.spent + armyValue(A.state)) / 100));
  assert.ok(A.score() < before, `baja de ${before} a ${A.score()}`);
});
