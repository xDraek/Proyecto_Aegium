import test from 'node:test';
import assert from 'node:assert/strict';
import { recentSignups, summaryTiles } from '../src/ui/consoleSummary.js';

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
