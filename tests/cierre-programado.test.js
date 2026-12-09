import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SCHEDULED_CLOSE } from '../server/WorldServer.js';
import { makeWorld } from './world.js';

// El cierre por mantenimiento programado: aviso en el chat una hora antes y, a su hora, el juego se
// cierra solo, una única vez.

const HOUR = 3_600_000;

test('el cierre programado es el viernes 11 de diciembre a las 8:00, hora de Madrid', () => {
  assert.equal(new Date(SCHEDULED_CLOSE.at).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' }), '11/12/2026, 8:00:00');
  assert.match(SCHEDULED_CLOSE.text, /21 de diciembre/);
});

test('avisa una hora antes, cierra a su hora y no vuelve a cerrar si se abre después', async () => {
  const { world: W } = await makeWorld();
  const close = { at: Date.now() + 5 * HOUR, text: 'Cerrado por pruebas', warning: '🛠️ Cerramos en una hora' };
  W.checkScheduledClose(close.at - 2 * HOUR, close);
  assert.ok(!W.chat.some((m) => m.text === close.warning), 'dos horas antes, nada');
  assert.equal(W.maintenanceText(), null);
  W.checkScheduledClose(close.at - 50 * 60_000, close);
  W.checkScheduledClose(close.at - 40 * 60_000, close);
  assert.equal(W.chat.filter((m) => m.text === close.warning).length, 1, 'un solo aviso');
  assert.equal(W.maintenanceText(), null, 'aún abierto');
  W.checkScheduledClose(close.at + 1000, close);
  assert.equal(W.maintenanceText(), 'Cerrado por pruebas');
  // Lo abren a mano: ya no se cierra otra vez
  W.meta.maintenance = null;
  W.checkScheduledClose(close.at + 5 * HOUR, close);
  assert.equal(W.maintenanceText(), null);
});
