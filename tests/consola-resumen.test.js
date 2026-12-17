import test from 'node:test';
import assert from 'node:assert/strict';
import { icon } from '../src/ui/consoleIcons.js';
import { pendingItems, playerLog, recentSignups, summaryTiles } from '../src/ui/consoleSummary.js';

const NOW = Date.UTC(2026, 11, 18, 12);
const HOUR = 3_600_000;
const players = [
  { name: 'Viejo', created: NOW - 72 * HOUR },
  { name: 'Nuevo', created: NOW - 1 * HOUR },
  { name: 'Novato', created: NOW - 2 * HOUR },
];

test('el resumen enseña los avisos en orden, con su número y si piden atención', () => {
  const tiles = summaryTiles({ reports: 2, unread: 1, bots: 0, online: 3 }, players, NOW);
  assert.deepEqual(
    tiles.map((t) => t.id),
    ['denuncias', 'buzon', 'bots', 'altas', 'online'],
  );
  assert.deepEqual(
    tiles.map((t) => t.n),
    [2, 1, 0, 2, 3],
  );
  assert.deepEqual(
    tiles.map((t) => t.alert),
    [true, true, false, false, false],
  );
  assert.equal(tiles[0].goto, 'moderacion:denuncias');
  assert.equal(tiles[3].goto, 'jugadores:alta');
  assert.equal(tiles[4].goto, 'jugadores:conectados');
});

test('sin datos todavía, los avisos salen a cero', () => {
  const tiles = summaryTiles(null, [], NOW);
  assert.equal(tiles.length, 5);
  assert.ok(tiles.every((t) => t.n === 0 && !t.alert));
});

test('las últimas altas van de la más reciente a la más antigua', () => {
  assert.deepEqual(
    recentSignups(players, NOW, 2).map((p) => p.name),
    ['Nuevo', 'Novato'],
  );
});

test('pendingItems junta denuncias y correos sin leer por fecha y deja los bots al final', () => {
  const items = pendingItems({
    reports: [{ thread: 1, post: 2, t: 100, author: 'a' }],
    mail: [
      { id: 7, t: 300, read: false },
      { id: 8, t: 400, read: true },
    ],
    bots: [{ name: 'x', why: [] }],
  });
  assert.deepEqual(
    items.map((i) => i.key),
    ['m:7', 'r:1:2', 'b:x'],
  );
  assert.deepEqual(
    items.map((i) => i.kind),
    ['mail', 'report', 'bot'],
  );
});

test('pendingItems sin datos da una lista vacía', () => {
  assert.deepEqual(pendingItems({}), []);
});

test('playerLog filtra por objetivo sin mayúsculas y ordena', () => {
  const log = [{ target: 'Ana', t: 1 }, { target: 'ana', t: 5 }, { target: 'Bob', t: 9 }, { t: 3 }];
  assert.deepEqual(
    playerLog(log, 'ANA').map((l) => l.t),
    [5, 1],
  );
});

test('icon da un svg o nada', () => {
  assert.match(icon('users'), /^<svg[^>]*aria-hidden="true"/);
  assert.equal(icon('nope'), '');
});
