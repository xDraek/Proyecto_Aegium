import test from 'node:test';
import assert from 'node:assert/strict';
import { checkName } from '../server/nameFilter.js';
import { WorldServer } from '../server/WorldServer.js';
import { isPortalRoute } from '../src/net/routes.js';
import { pendingItems } from '../src/ui/consoleSummary.js';
import { makeWorld } from './world.js';

const level = (name, words) => checkName(name, words)?.level ?? null;

test('los nombres claramente malsonantes se rechazan, también con trucos', () => {
  for (const name of ['Puta', 'PUTAS', 'Put4', 'P.u.t.a', 'p u t a', 'Puuuuta', 'pu.ta', 'Puta69', 'La_Puta_Roma', 'HijoPuta', 'Hijo de Puta', 'hijoputa', 'Mierda', 'M1erd4', 'Ciudad Mierda', 'Cabrón', 'Gilipollas', 'Coño', 'Polla', 'P0ll4', 'Hitler', 'Adolf Hitler', 'H1tler88', 'Nazi', 'Рuta', 'Fuck', 'FuckYou', 'fuuuck', 'Nigger', 'Bitch', 'Asshole', 'Sieg Heil', 'Pene', 'penes', 'KKK'])
    assert.equal(level(name), 'prohibido', name);
});

test('los nombres normales pasan sin más', () => {
  const ok = ['Lucio', 'Aníbal', 'Pericles', 'Safo', 'Temístocles', 'Lesbos', 'Disputa', 'Diputado', 'Computadora', 'Reputación', 'Maputo', 'Penélope', 'Peneo', 'Titus', 'Titán', 'Sexto', 'Anales', 'Analia', 'Janus', 'Uranus', 'Vergara', 'Isis', 'Assur', 'Apollo', 'Apollonia', 'Ampolla', 'Pola', 'Hércules', 'Tentáculo', 'Follaje', 'Niger', 'Dickens', 'Hancock', 'Ignazio', 'Nazianzo', 'Trapezus', 'Maricarmen', 'Scunthorpe', 'Therapist', 'Caput Mundi', 'Puteoli', 'Otoño', 'Madroño', 'Cono Sur', 'Pera', 'Zora', 'Búfalo', 'Tetis', 'Legio 5', 'Legión 10', 'Roma 2', 'Moira', 'Atenea', 'Cartago Nova', 'Salamina', 'Mileto', 'Corinto', 'Bizancio', 'Siracusa', 'Megara', 'Esparta', 'Tebas', 'Año Nuevo', 'Cum Laude', 'Franco', 'Moro', 'Cacao'];
  for (const name of ok) assert.equal(level(name), null, name);
});

test('los dudosos pasan pero se avisan', () => {
  for (const name of ['Superputa', 'Zorra', 'La Perra', 'Idiota', 'Dick', 'Laputa']) assert.equal(level(name), 'dudoso', name);
});

test('las palabras de los moderadores mandan: prohibir, avisar y permitir', () => {
  const words = { prohibir: ['patata', '*zanah*'], avisar: ['pepino'], permitir: ['zorra', 'polla'] };
  assert.equal(level('Patata', words), 'prohibido');
  assert.equal(level('P4tatas', words), 'prohibido');
  assert.equal(level('Superzanahoria', words), 'prohibido');
  assert.equal(level('El Pepino', words), 'dudoso');
  assert.equal(level('Zorra', words), null);
  assert.equal(level('Polla', words), null);
  assert.equal(level('Puta', words), 'prohibido');
});

test('no se puede registrar, rebautizar ni fundar alianza con un nombre prohibido', async () => {
  const { world, players } = await makeWorld(['Lucio']);
  const uid = players[0].userId;
  const no = /no está permitid/;
  await assert.rejects(world.register('Put4', 'secreto1', 'Roma', { email: 'x@prueba.es' }), no);
  await assert.rejects(world.register('Marco', 'secreto1', 'Ciudad Mierda', { email: 'x@prueba.es' }), no);
  await assert.rejects(world.startRegistration({ email: 'x@prueba.es', username: 'Hitler', password: 'secreto1', password2: 'secreto1', city: 'Roma' }), no);
  assert.throws(() => world.renameCity(uid, 'Gilipollas'), no);
  assert.throws(() => world.createAlliance(uid, 'Los Cabrones', 'ROMA'), no);
  assert.throws(() => world.createAlliance(uid, 'Los Romanos', 'PUTA'), no);
  world.createAlliance(uid, 'Los Romanos', 'ROMA');
});

/** Un mundo con moderadora y nombres que ya existían de antes del filtro. */
async function withNames() {
  const { world, players } = await makeWorld(['Moira', 'Lucio', 'Anibal']);
  world.admins = new Set(['moira']);
  const [mod, lucio, anibal] = players.map((g) => g.userId);
  world.islands.get(world.games.get(lucio).state.home).name = 'Puta Roma';
  world.createAlliance(anibal, 'Los Zorros', 'ZZZ');
  const alliance = world.allianceOf(anibal);
  alliance.name = 'La Zorra';
  return { world, mod, lucio, anibal, alliance };
}

test('los nombres de antes y los dudosos salen en la consola, y se dejan o se cambian', async () => {
  const { world, mod, lucio, anibal, alliance } = await withNames();
  const list = world.adminNames(mod);
  assert.deepEqual(
    list.map((n) => [n.type, n.name, n.level, n.player]),
    [
      ['ciudad', 'Puta Roma', 'prohibido', 'Lucio'],
      ['alianza', 'La Zorra', 'dudoso', 'Anibal'],
    ],
  );
  assert.equal(world.adminConsole(mod).names, 2);
  assert.throws(() => world.adminNames(lucio), /moderadores/);
  assert.throws(() => world.adminNameOp(lucio, { op: 'keep', type: 'ciudad', id: lucio }), /moderadores/);

  // Dejarlo: no vuelve a salir mientras no cambie
  world.adminNameOp(mod, { op: 'keep', type: 'alianza', id: alliance.id });
  assert.equal(world.adminNames(mod).length, 1);
  alliance.name = 'La Perra';
  assert.equal(world.adminNames(mod).length, 2);

  // Cambiarlo, aunque el jugador ya haya gastado su cambio de la semana
  const g = world.games.get(lucio);
  g.state.renamedAt = Date.now();
  assert.throws(() => world.adminNameOp(mod, { op: 'rename', type: 'ciudad', id: lucio, next: 'Mierda' }), /no está permitid/);
  world.adminNameOp(mod, { op: 'rename', type: 'ciudad', id: lucio, next: 'Lucania' });
  assert.equal(world.islands.get(g.state.home).name, 'Lucania');
  assert.equal(g.state.mail.length, 1);
  world.adminNameOp(mod, { op: 'rename', type: 'alianza', id: alliance.id, next: 'Los Lobos' });
  assert.equal(alliance.name, 'Los Lobos');
  assert.equal(world.allianceOf(anibal).name, 'Los Lobos');
  world.adminNameOp(mod, { op: 'rename', type: 'etiqueta', id: alliance.id, next: 'lob' });
  assert.equal(alliance.tag, 'LOB');
  assert.deepEqual(world.adminNames(mod), []);
});

test('la lista de los moderadores se guarda en el portal y llega a los universos', async () => {
  const { world: portal, players } = await makeWorld(['Moira', 'Lucio']);
  portal.admins = new Set(['moira']);
  const [mod, lucio] = players.map((g) => g.userId);
  assert.throws(() => portal.setNameWord(lucio, 'prohibir', 'patata', true), /moderadores/);
  assert.throws(() => portal.setNameWord(mod, 'prohibir', 'a', true), /letras/);
  assert.throws(() => portal.setNameWord(mod, '__proto__', 'patata', true), /lista/);
  portal.setNameWord(mod, 'prohibir', 'Patata', true);
  portal.setNameWord(mod, 'avisar', 'patata', true); // (una palabra está en una sola lista)
  assert.deepEqual(portal.nameWords(mod), { prohibir: [], avisar: ['patata'], permitir: [] });
  portal.setNameWord(mod, 'prohibir', 'patata', true);

  const { world: uni, players: there } = await makeWorld(['Lucio']);
  uni.role = 'universe';
  uni.renameCity(there[0].userId, 'Patata');
  there[0].state.renamedAt = 0;
  uni.applyPortal(JSON.parse(JSON.stringify(portal.portalInfo())));
  assert.throws(() => uni.renameCity(there[0].userId, 'Patatas'), /no está permitid/);
  portal.setNameWord(mod, 'prohibir', 'patata', false);
  uni.applyPortal(JSON.parse(JSON.stringify(portal.portalInfo())));
  uni.renameCity(there[0].userId, 'Patatas');

  assert.ok(isPortalRoute('/api/admin/words'));
  assert.ok(!isPortalRoute('/api/admin/names'));
  assert.ok(WorldServer);
});

test('la bandeja de pendientes incluye los nombres', () => {
  const items = pendingItems({ names: [{ type: 'ciudad', id: 3, name: 'X' }], bots: [{ name: 'b' }] });
  assert.deepEqual(
    items.map((i) => [i.kind, i.key]),
    [
      ['name', 'n:ciudad:3'],
      ['bot', 'b:b'],
    ],
  );
});
