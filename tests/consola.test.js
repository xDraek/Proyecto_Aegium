import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeWorld } from './world.js';

// La consola de gestión: lo que ve la cuenta de un moderador (aunque no tenga ciudad).

process.env.ADMINS = 'Lucio';

test('la consola lista a todos los jugadores con su ciudad, y solo para moderadores', async () => {
  const { world: W, players } = await makeWorld();
  const [A, B] = players;
  const info = W.adminConsole(A.userId);
  assert.equal(info.name, 'Lucio');
  assert.equal(info.players, 3);
  const list = W.adminPlayers(A.userId);
  assert.equal(list.length, 3);
  const anibal = list.find((p) => p.name === 'Anibal');
  assert.equal(anibal.city, 'Anibalpolis');
  assert.ok(Array.isArray(anibal.coords));
  assert.throws(() => W.adminPlayers(B.userId), /moderadores/);
  assert.throws(() => W.adminConsole(B.userId), /moderadores/);
});

test('la ficha de un jugador trae su ciudad, su economía, su ejército y sus informes', async () => {
  const { world: W, players } = await makeWorld();
  const [A, B] = players;
  B.state.units.hoplita = 12;
  const p = W.adminPlayer(A.userId, 'anibal');
  assert.equal(p.name, 'Anibal');
  assert.equal(p.city.name, 'Anibalpolis');
  assert.equal(p.city.units.hoplita, 12);
  assert.ok(p.city.buildings.ayuntamiento >= 1);
  assert.ok('madera' in p.city.production);
  assert.throws(() => W.adminPlayer(A.userId, 'nadie'), /ningún jugador/);
  // Y su ciudad en 3D: lo mismo que recibe su navegador
  const snap = W.adminSnapshot(A.userId, 'Anibal');
  assert.equal(snap.state.home, B.state.home);
  assert.throws(() => W.adminSnapshot(B.userId, 'Lucio'), /moderadores/);
});

test('el moderador lee todo el chat, también el de las alianzas, con el nombre del canal', async () => {
  const { world: W, players } = await makeWorld();
  const [A, B] = players;
  W.addChat(B.userId, 'hola a todos');
  W.meta.alliances.x9 = { id: 'x9', tag: 'PRIV', name: 'Privada', members: [B.userId] };
  W.chat.push({ id: 9999, t: Date.now(), name: 'Anibal', text: 'secreto', channel: 'a:x9' });
  const msgs = W.adminChat(A.userId, 0);
  assert.ok(msgs.some((m) => m.text === 'hola a todos' && m.label === 'General'));
  assert.ok(msgs.some((m) => m.text === 'secreto' && m.label === 'Alianza [PRIV]'));
  // Un jugador cualquiera no ve el de una alianza que no es la suya
  assert.ok(!W.chatSince(players[2].userId, 0).some((m) => m.text === 'secreto'));
  assert.throws(() => W.adminChat(B.userId, 0), /moderadores/);
});

test('un moderador sin ciudad no aparece como jugador pero puede usar la consola', async () => {
  const { world: W, players } = await makeWorld();
  const [A] = players;
  W.games.delete(A.userId);
  const info = W.adminConsole(A.userId);
  assert.equal(info.hasCity, false);
  assert.equal(info.players, 2);
  assert.ok(W.adminPlayers(A.userId).find((p) => p.name === 'Lucio' && !p.city && p.admin));
  // Y puede escribir en el chat
  const m = W.addChat(A.userId, 'aviso del moderador');
  assert.equal(m.name, 'Lucio');
});

test('dar y quitar recursos, con aviso al jugador, y solo moderadores', async () => {
  const { world: W, players } = await makeWorld();
  const [A, B] = players;
  B.state.resources.madera = 1000;
  B.state.resources.oro = 500;
  const given = W.adminGive(A.userId, 'Anibal', { madera: 300, oro: -200 }, 'compensación');
  assert.deepEqual(given, { madera: 300, oro: -200 });
  assert.ok(B.state.resources.madera >= 1300);
  assert.ok(B.state.resources.oro <= 300 + 1);
  assert.ok(B.state.notes.some((n) => /compensación/.test(n.text)));
  // (quitar más de lo que tiene lo deja a cero)
  W.adminGive(A.userId, 'Anibal', { oro: -1e6 });
  assert.equal(B.state.resources.oro, 0);
  assert.throws(() => W.adminGive(A.userId, 'Anibal', {}), /alguna cantidad/);
  assert.throws(() => W.adminGive(B.userId, 'Anibal', { madera: 1 }), /moderadores/);
});

test('notas privadas, echar a un jugador y el registro de moderación', async () => {
  const { world: W, players } = await makeWorld();
  const [A, B] = players;
  W.adminNote(A.userId, 'Anibal', 'avisado por insultar');
  assert.equal(W.adminPlayer(A.userId, 'Anibal').note.text, 'avisado por insultar');
  W.adminNote(A.userId, 'Anibal', '');
  assert.equal(W.adminPlayer(A.userId, 'Anibal').note, null);
  const before = Date.now() - 1000;
  W.adminKick(A.userId, 'Anibal');
  assert.ok(W.sessionClosed(B.userId, before), 'sus sesiones de antes ya no valen');
  W.logMod(A.userId, 'Echar (cerrar sesiones)', 'Anibal');
  assert.equal(W.adminLog(A.userId)[0].target, 'Anibal');
  assert.equal(W.adminLog(A.userId)[0].by, 'Lucio');
  assert.throws(() => W.adminLog(B.userId), /moderadores/);
});

test('el mensaje de un moderador llega al correo del jugador, y su respuesta al buzón de moderación', async () => {
  const { world: W, players } = await makeWorld();
  const [A, B] = players;
  W.games.delete(A.userId); // el moderador, sin ciudad
  W.adminMail(A.userId, 'Anibal', 'Aviso', 'Por favor, no insultes en el chat.');
  const got = B.state.mail.find((m) => m.box === 'in');
  assert.match(got.subject, /Aviso/);
  assert.equal(got.from, 'Lucio');
  // Contesta: como el moderador no tiene ciudad, va al buzón de moderación
  W.sendMail(B.userId, 'Lucio', 'Re: Aviso', 'Perdón, no volverá a pasar.');
  const box = W.adminInbox(A.userId).mail;
  assert.equal(box.length, 1);
  assert.equal(box[0].from, 'Anibal');
  W.adminInboxOp(A.userId, box[0].id, 'read');
  assert.ok(W.adminInbox(A.userId).mail[0].read);
  assert.equal(W.adminConsole(A.userId).unread, 0);
  W.adminInboxOp(A.userId, box[0].id, 'delete');
  assert.equal(W.adminInbox(A.userId).mail.length, 0);
  // Y los fallos que avisan los jugadores también le llegan
  W.reportBug(B.userId, 'El botón de atacar no hace nada en el móvil');
  assert.equal(W.adminInbox(A.userId).bugs.length, 1);
});

test('las denuncias del foro: se ven y se resuelven (borrar o descartar)', async () => {
  const { world: W, players } = await makeWorld();
  const [A, B, C] = players;
  W.meta.board.threads.push({ id: 77, title: 'Tema', section: 'general', last: Date.now(), lastBy: 'Anibal', posts: [{ id: 1, author: 'Anibal', t: Date.now(), text: 'hola' }, { id: 2, author: 'Anibal', t: Date.now(), text: 'algo feo' }] });
  W.boardReport(C.userId, 77, 2);
  const list = W.adminReports(A.userId);
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].by, ['Pericles']);
  assert.equal(W.adminConsole(A.userId).reports, 1);
  W.adminReportOp(A.userId, 77, 2, 'dismiss');
  assert.equal(W.adminReports(A.userId).length, 0);
  W.boardReport(A.userId, 77, 2);
  W.adminReportOp(A.userId, 77, 2, 'delete');
  assert.ok(!W.meta.board.threads.find((t) => t.id === 77).posts.some((p) => p.id === 2));
  assert.throws(() => W.adminReports(B.userId), /moderadores/);
});

test('el mapa completo del servidor, con todas las ciudades', async () => {
  const { world: W, players } = await makeWorld();
  const [A, B] = players;
  W.games.delete(A.userId);
  const map = W.adminMap(A.userId);
  assert.equal(map.cities.length, 2);
  assert.ok(map.islands.length > 0);
  assert.throws(() => W.adminMap(B.userId), /moderadores/);
});
