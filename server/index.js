import { createReadStream, readFileSync, statSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { brotliCompressSync, constants as zlib, gzipSync } from 'node:zlib';
import { createServer, request as httpRequest } from 'node:http';
import { fork } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { connect as netConnect } from 'node:net';
import { WebSocketServer } from 'ws';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { universe } from '../src/config.js';
import { BOT_CHECK, BUILDINGS, HERO_SKILLS, MISSION_TYPES, PLAYER_UNITS, POWERS, RESEARCH, RESOURCES, UNITS } from '../src/game/data.js';
import { readToken, signToken } from './auth.js';
import { MAILS, publicUrl, sendMail } from './mail.js';
import { openStore } from './store.js';
import { openAccounts, UniverseStore } from './accounts.js';
import { isPortalRoute, universeDbUrl, universeFile, universeList } from './universes.js';
import { UserError, WorldServer } from './WorldServer.js';

// Servidor de Aegium: API JSON + archivos del juego.
//   npm run dev   → con Vite integrado (recarga en caliente) y datos en server/data/
//   npm start     → producción: sirve dist/ y usa Postgres si hay DATABASE_URL
//
// Variables de entorno: PORT, DATABASE_URL, AUTH_SECRET, GAME_SPEED, ADMINS (moderadores),
// DATA_FILE (archivo local).

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEV = process.argv.includes('--dev') || process.env.AEGIUM_DEV === '1';
// El papel de este proceso (ver universes.js): el portal (por defecto), un universo o «solo» (un
// único mundo con sus cuentas, como antes)
const ROLE = process.env.AEGIUM_ROLE || 'portal';
const PORTAL = ROLE === 'portal';
const UNIVERSE = ROLE === 'universe';
// El secreto con el que el portal y sus universos se reconocen (lo inventa el portal al arrancar)
const INTERNAL = process.env.INTERNAL_SECRET || (PORTAL ? randomBytes(24).toString('base64url') : null);
const UNIVERSES = PORTAL ? universeList() : [];
const argPort = process.argv.indexOf('--port');
const PORT = Number(argPort > 0 ? process.argv[argPort + 1] : process.env.PORT) || (DEV ? 5173 : 8080);
universe.speed = Math.max(1, Number(process.env.GAME_SPEED) || 1);

const DATA_FILE = process.env.DATA_FILE || join(ROOT, 'server', 'data', 'world.json');
const worldStore = await openStore({ databaseUrl: process.env.DATABASE_URL, file: DATA_FILE });
// (un universo: su mundo en su base de datos y las cuentas, de las del portal)
const accounts = UNIVERSE ? await openAccounts({ databaseUrl: process.env.ACCOUNTS_DATABASE_URL, file: process.env.ACCOUNTS_FILE }) : null;
const store = UNIVERSE ? new UniverseStore(worldStore, accounts) : worldStore;
const world = new WorldServer(store, { role: ROLE });
await world.load();
if (!process.env.AUTH_SECRET && store.kind === 'postgres') {
  console.warn('Aviso: define AUTH_SECRET para que las sesiones no dependan del secreto guardado en la base de datos.');
}

// El mundo sigue vivo aunque nadie esté conectado
setInterval(() => {
  if (PORTAL) {
    // (el portal solo vigila el cierre programado y les cuenta a sus universos cómo está)
    const before = world.maintenanceText();
    world.checkScheduledClose();
    if (world.maintenanceText() !== before) tellUniverses();
    return;
  }
  world.tick();
  world.flushPush();
}, 1000);

// Los avisos por correo de que una ciudad quedará abandonada (los apunta world.checkAbandoned)
setInterval(async () => {
  if (PORTAL) return;
  const list = world.abandonMails.splice(0);
  if (!list.length) return;
  let link;
  try {
    link = publicUrl({ headers: {} });
  } catch (err) {
    console.error('No se pueden mandar los avisos de abandono:', err.message);
    return;
  }
  for (const m of list) {
    try {
      await sendMail(m.email, MAILS.abandono({ ...m, link }));
    } catch (err) {
      console.error(`No se pudo mandar el aviso de abandono a ${m.username}:`, err.message);
    }
  }
}, 60_000);
let saving = false;
setInterval(async () => {
  if (saving) return;
  saving = true;
  try {
    await world.persist();
  } catch (err) {
    console.error('Error al guardar:', err);
  } finally {
    saving = false;
  }
}, 10_000);

// ── Acciones permitidas ───────────────────────────────────────────────────────
// Nunca se llama a un método de Game con argumentos del cliente sin revisarlos:
// por ejemplo, el último parámetro de casi todos es la hora, y eso lo pone el servidor.

const own = (obj, key) => typeof key === 'string' && Object.hasOwn(obj, key);
const int = (v) => (Number.isFinite(Number(v)) ? Math.floor(Number(v)) : NaN);
function units(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const id of PLAYER_UNITS) {
    const n = int(raw[id]);
    if (n > 0) out[id] = n;
  }
  return out;
}
function resources(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const res of Object.keys(RESOURCES)) {
    const n = int(raw[res]);
    if (n > 0) out[res] = n;
  }
  return out;
}
const bad = () => ({ ok: false, reason: 'Petición no válida.' });

const ACTIONS = {
  upgrade: (g, [id]) => (own(BUILDINGS, id) ? g.upgrade(id) : bad()),
  cancel: (g) => g.cancel(),
  research: (g, [id]) => (own(RESEARCH, id) ? g.research(id) : bad()),
  cancelResearch: (g) => g.cancelResearch(),
  train: (g, [id, n]) => (own(UNITS, id) ? g.train(id, int(n)) : bad()),
  cancelTraining: (g, [b, i]) => ((b === 'cuartel' || b === 'puerto') && int(i) >= 0 ? g.cancelTraining(b, int(i)) : bad()),
  trade: (g, [from, to, n]) => (own(RESOURCES, from) && own(RESOURCES, to) ? g.trade(from, to, int(n)) : bad()),
  sendMission: (g, [type, target, u, load, opts]) =>
    own(MISSION_TYPES, type) && typeof target === 'string'
      ? g.sendMission(type, target, units(u), resources(load), {
          hero: opts?.hero === true,
          join: typeof opts?.join === 'string' && opts.join.length < 40 ? opts.join : undefined,
          // Zarpar desde una ciudad ocupada: el id de la misión que la ocupa
          from: opts?.from != null && int(opts.from) >= 0 ? int(opts.from) : undefined,
          // Fondeadero de la Armada del Gran Rey
          post: opts?.post != null && int(opts.post) >= 0 && int(opts.post) < 16 ? int(opts.post) : undefined,
          // La marcha (1 = a toda vela; las demás, de FLEET_COST.paces)
          pace: typeof opts?.pace === 'number' ? opts.pace : undefined,
        })
      : bad(),
  hireHero: (g, [name]) => g.hireHero(typeof name === 'string' ? name : ''),
  heroSkill: (g, [skill]) => (own(HERO_SKILLS, skill) ? g.heroSkill(skill) : bad()),
  heroReset: (g) => g.heroReset(),
  shelter: (g, [units]) => {
    if (units == null) return g.shelter(null);
    if (typeof units !== 'object' || Array.isArray(units)) return bad();
    const clean = {};
    for (const [id, n] of Object.entries(units)) if (own(UNITS, id) && int(n) > 0) clean[id] = int(n);
    return g.shelter(clean);
  },
  unshelter: (g) => g.unshelter(),
  consecrate: (g, [god]) => (typeof god === 'string' ? g.consecrate(god) : bad()),
  recall: (g, [id]) => g.recall(int(id)),
  plunder: (g, [id]) => (int(id) >= 0 ? g.plunder(int(id)) : bad()),
  breakPort: (g) => g.breakPort(),
  pledgeFeat: (g, [site]) => (typeof site === 'string' && site.length < 40 ? g.pledgeFeat(site) : bad()),
  featForge: (g, [site, bag]) => (typeof site === 'string' && site.length < 40 ? g.featForge(site, resources(bag)) : bad()),
  claimQuest: (g, [id]) => (typeof id === 'string' ? g.claimQuest(id) : bad()),
  claimDaily: (g) => g.claimDaily(),
  claimTask: (g, [id]) => (typeof id === 'string' ? g.claimTask(id) : bad()),
  castPower: (g, [id]) => (own(POWERS, id) ? g.castPower(id) : bad()),
  acceptVisitor: (g) => g.acceptVisitor(),
  dismissVisitor: (g) => g.dismissVisitor(),
  markReportsRead: (g) => g.markReportsRead(),
  pinReport: (g, [id, on]) => (int(id) >= 0 ? g.pinReport(int(id), on === true) : bad()),
  deleteReport: (g, [id]) => (id === 'all' ? g.deleteReport('all') : int(id) >= 0 ? g.deleteReport(int(id)) : bad()),
  upgradeColony: (g, [id]) => (typeof id === 'string' ? g.upgradeColony(id) : bad()),
  abandonColony: (g, [id]) => (typeof id === 'string' ? g.abandonColony(id) : bad()),
  watchCity: (g, [id]) => (typeof id === 'string' ? g.watchCity(id) : bad()),
  dismissUnits: (g, [id, n]) => (typeof id === 'string' && Number.isFinite(n) ? g.dismissUnits(id, n) : bad()),
  setWork: (g, [id, pct]) => (typeof id === 'string' && Number.isFinite(pct) ? g.setWork(id, pct) : bad()),
  hireMercenaries: (g, [id]) => (typeof id === 'string' ? g.hireMercenaries(id) : bad()),
  setTitle: (g, [id]) => (typeof id === 'string' ? g.setTitle(id) : bad()),
  setBanner: (g, [color, emblem]) => (typeof color === 'string' && typeof emblem === 'string' ? g.setBanner(color, emblem) : bad()),
  equipRelic: (g, [id, on]) => (typeof id === 'string' ? g.equipRelic(id, on === true) : bad()),
  sellRelic: (g, [id]) => (typeof id === 'string' ? g.sellRelic(id) : bad()),
  donateWonder: (g, [id, bag]) => (typeof id === 'string' ? g.donateWonder(id, resources(bag)) : bad()),
  startVacation: (g) => g.startVacation(),
  endVacation: (g) => g.endVacation(),
};

/** De vacaciones solo se puede volver, recoger cosas y deshacer lo que estaba en marcha. */
const VACATION_OK = new Set(['endVacation', 'markReportsRead', 'pinReport', 'deleteReport', 'claimQuest', 'claimDaily', 'cancel', 'cancelResearch', 'cancelTraining', 'dismissVisitor']);

// ── Límites de peticiones ─────────────────────────────────────────────────────

const buckets = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || now > b.reset) {
    buckets.set(key, { n: 1, reset: now + windowMs });
    return false;
  }
  b.n++;
  return b.n > max;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (now > b.reset) buckets.delete(k);
}, 60_000);

// ── HTTP ──────────────────────────────────────────────────────────────────────

/** Qué compresión acepta el navegador ('br', 'gzip' o null). */
function encodingFor(req) {
  const accept = String(req?.headers['accept-encoding'] ?? '')
    .split(',')
    .map((s) => s.trim().split(';')[0]);
  return accept.includes('br') ? 'br' : accept.includes('gzip') ? 'gzip' : null;
}

function compress(data, encoding, level = 'fast') {
  if (encoding === 'br') {
    return brotliCompressSync(data, { params: { [zlib.BROTLI_PARAM_QUALITY]: level === 'fast' ? 4 : 11, [zlib.BROTLI_PARAM_SIZE_HINT]: data.length } });
  }
  return gzipSync(data, { level: level === 'fast' ? 5 : 9 });
}

function send(res, status, body) {
  const data = Buffer.from(JSON.stringify(body));
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'accept-encoding' };
  // El estado de la partida pesa decenas de KB: comprimido, unas pocas
  const encoding = data.length > 1024 ? encodingFor(res.req) : null;
  if (encoding) {
    res.writeHead(status, { ...headers, 'content-encoding': encoding });
    return res.end(compress(data, encoding));
  }
  res.writeHead(status, headers);
  res.end(data);
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16_384) throw new UserError('Petición demasiado grande.');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new UserError('JSON no válido.');
  }
}

/** El jugador de un token, si la sesión sigue abierta (no se cerró al cambiar la contraseña). */
function sessionUser(token) {
  const t = readToken(token, world.secret, { withTime: true });
  return t && !world.sessionClosed(t.uid, t.iat) ? t.uid : null;
}

/**
 * Quién hace la petición: en un universo, quien dice el portal (con el secreto interno); si no, el
 * jugador de su token.
 */
function requester(req) {
  if (UNIVERSE) {
    if (!INTERNAL || req.headers['x-aegium-internal'] !== INTERNAL) return null;
    const id = Number(req.headers['x-aegium-user']);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
  return sessionUser(String(req.headers.authorization ?? '').replace(/^Bearer /, ''));
}

function authUser(req) {
  const uid = requester(req);
  // (en el portal no hay ciudades: basta con la cuenta)
  if (uid == null || (!PORTAL && !world.games.has(uid)) || !world.users.has(uid) || world.isBanned(uid) || !world.hasEmail(uid)) return null;
  world.seen(uid);
  return uid;
}

/** En un universo: vuelve a leer las cuentas del portal (las nuevas y lo que haya cambiado). */
async function syncAccounts() {
  if (!UNIVERSE) return;
  try {
    for (const u of await accounts.users()) world.syncUser(u);
  } catch (err) {
    console.error('No se pudieron leer las cuentas del portal:', err.message);
  }
}
// (y le pasa al portal los logros nuevos de sus jugadores)
const sentAchievements = new Map();
function reportAchievements() {
  if (!UNIVERSE || !process.send || !process.connected) return;
  const list = {};
  for (const [uid, ids] of Object.entries(world.earnedAchievements())) {
    const key = ids.join(',');
    if (sentAchievements.get(uid) === key) continue;
    sentAchievements.set(uid, key);
    list[uid] = ids;
  }
  if (Object.keys(list).length) process.send({ type: 'achievements', list });
}
if (UNIVERSE) {
  setInterval(syncAccounts, 60_000).unref();
  setInterval(reportAchievements, 60_000).unref();
}

/** En un universo: si la cuenta es nueva (o ha cambiado) en el portal, se trae antes de seguir. */
async function ensureUser(req) {
  if (!UNIVERSE) return;
  const uid = requester(req);
  if (uid != null && !world.users.has(uid)) world.syncUser(await accounts.user(uid));
}

/**
 * Las rutas de los moderadores (/api/admin/…): la consola de gestión y las acciones de moderación.
 * Valen también para la cuenta de un moderador que no tiene ciudad.
 */
async function handleAdmin(req, res, route, url, uid) {
  const q = (k) => String(url.searchParams.get(k) ?? '');
  if (route === 'GET /api/admin/stats') return send(res, 200, world.adminStats(uid));
  if (route === 'GET /api/admin/console') return send(res, 200, world.adminConsole(uid));
  if (route === 'GET /api/admin/players') return send(res, 200, { players: world.adminPlayers(uid) });
  if (route === 'GET /api/admin/player') return send(res, 200, world.adminPlayer(uid, q('name')));
  if (route === 'GET /api/admin/snapshot') return send(res, 200, world.adminSnapshot(uid, q('name')));
  if (route === 'GET /api/admin/chat') return send(res, 200, { messages: world.adminChat(uid, Number(q('after')) || 0) });
  if (route === 'POST /api/admin/chat') {
    if (limited(`chat:${uid}`, 5, 10_000)) return send(res, 429, { error: 'Espera un poco antes de escribir otra vez.' });
    const { text } = await readJson(req);
    return send(res, 200, { message: world.addChat(uid, text, 'global') });
  }
  if (route === 'GET /api/admin/log') return send(res, 200, { log: world.adminLog(uid) });
  if (route === 'GET /api/admin/portal-log') return send(res, 200, { log: world.adminLog(uid) });
  if (route === 'GET /api/admin/inbox') return send(res, 200, world.adminInbox(uid));
  if (route === 'GET /api/admin/reports') return send(res, 200, { reports: world.adminReports(uid) });
  if (route === 'GET /api/admin/bots') return send(res, 200, { bots: world.adminBots(uid) });
  if (route === 'GET /api/admin/names') return send(res, 200, { names: world.adminNames(uid) });
  if (route === 'GET /api/admin/words') return send(res, 200, world.nameWords(uid));
  if (route === 'GET /api/admin/map') return send(res, 200, world.adminMap(uid));
  // Las herramientas de la consola (y cada una, al registro de moderación)
  if (req.method === 'POST' && ['give', 'kick', 'note', 'message', 'inbox', 'report'].includes(url.pathname.slice('/api/admin/'.length))) {
    const body = await readJson(req);
    const sub = url.pathname.slice('/api/admin/'.length);
    const name = String(body.name ?? '');
    if (sub === 'give') {
      const given = world.adminGive(uid, name, body.bag, body.note);
      world.logMod(uid, 'Recursos', name, `${Object.entries(given).map(([r, n]) => `${n > 0 ? '+' : ''}${n} ${r}`).join(', ')}${body.note ? ` · ${body.note}` : ''}`);
      return send(res, 200, { given });
    }
    if (sub === 'kick') {
      world.adminKick(uid, name);
      world.logMod(uid, 'Echar (cerrar sesiones)', name);
    } else if (sub === 'note') {
      world.adminNote(uid, name, body.text);
      world.logMod(uid, 'Nota', name, body.text ? String(body.text).slice(0, 80) : '(borrada)');
    } else if (sub === 'message') {
      world.adminMail(uid, name, body.subject, body.text);
      world.logMod(uid, 'Mensaje', name, String(body.subject ?? ''));
    } else if (sub === 'inbox') world.adminInboxOp(uid, body.id, body.op);
    else if (sub === 'report') {
      const r = world.adminReportOp(uid, body.thread, body.post, body.op);
      world.logMod(uid, body.op === 'delete' ? 'Denuncia: mensaje borrado' : 'Denuncia descartada', r.author, r.title);
    }
    return send(res, 200, { ok: true });
  }
  if (req.method === 'POST' && url.pathname.startsWith('/api/admin/')) {
    const body = await readJson(req);
    const sub = url.pathname.slice('/api/admin/'.length);
    const log = (action, target = '', detail = '') => world.logMod(uid, action, target, detail);
    if (sub === 'mute') {
      world.mute(uid, body.name, body.minutes);
      log(Number(body.minutes) ? `Silenciar ${body.minutes} min` : 'Quitar silencio', body.name);
    } else if (sub === 'ban') {
      world.ban(uid, body.name, body.reason, true);
      log('Suspender', body.name, body.reason);
    } else if (sub === 'unban') {
      world.ban(uid, body.name, '', false);
      log('Readmitir', body.name);
    } else if (sub === 'delete-chat') {
      world.deleteChat(uid, body.id);
      log('Borrar mensaje del chat', '', `#${body.id}`);
    } else if (sub === 'broadcast') {
      world.broadcast(uid, body.text);
      log('Anuncio', '', body.text);
    } else if (sub === 'reset') {
      const password = await world.adminResetPassword(uid, body.name);
      log('Contraseña temporal', body.name);
      return send(res, 200, { password });
    } else if (sub === 'rename') {
      const out = await world.renamePlayer(uid, body.name, body.next);
      log('Cambiar nombre', body.name, `→ ${body.next}`);
      return send(res, 200, out);
    } else if (sub === 'names') {
      const out = world.adminNameOp(uid, { op: String(body.op ?? ''), type: String(body.type ?? ''), id: int(body.id), next: body.next });
      log(body.op === 'keep' ? `Nombre dado por bueno (${out.type})` : `Cambiar nombre (${out.type})`, out.player, body.op === 'keep' ? out.old : `${out.old} → ${out.name}`);
      return send(res, 200, out);
    } else if (sub === 'words') {
      const word = world.setNameWord(uid, String(body.list ?? ''), body.word, body.on === true);
      log(body.on === true ? 'Filtro de nombres: añadir' : 'Filtro de nombres: quitar', '', `${word} (${body.list})`);
      return send(res, 200, world.nameWords(uid));
    } else if (sub === 'founder') return send(res, 200, world.setFounderUntil(uid, Number(body.until)));
    else if (sub === 'maintenance') {
      const out = world.setMaintenance(uid, body.on === true, body.text);
      log(body.on === true ? 'Cerrar el juego' : 'Abrir el juego', '', body.text);
      return send(res, 200, out);
    } else if (sub === 'event') {
      const out = world.adminEvent(uid, String(body.kind ?? ''), String(body.arg ?? '').slice(0, 100));
      if (body.kind !== 'abandonos') log(`Evento: ${body.kind}`, '', body.arg);
      return send(res, 200, typeof out === 'string' ? { text: out } : out);
    }
    else if (sub === 'mail-all') {
      // Un aviso por correo (el cierre, la reapertura o su retraso): «prueba», solo al moderador; si no, a todas las cuentas
      const kind = ['reapertura', 'retraso', 'cierre', 'aplazamiento'].includes(body.kind) ? body.kind : 'reapertura';
      const list = world.mailingList(uid, { test: body.test === true, kind });
      const link = publicUrl(req);
      let sent = 0;
      const failed = [];
      for (const u of list) {
        try {
          await sendMail(u.email, MAILS[kind]({ username: u.username, link }));
          sent++;
        } catch {
          failed.push(u.username);
        }
      }
      return send(res, 200, { sent, failed, total: list.length });
    }
    else if (sub === 'feat') {
      const site = typeof body.site === 'string' && body.site.length < 40 ? body.site : null;
      const omenMinutes = Number.isFinite(body.omenMinutes) && body.omenMinutes > 0 ? Math.min(body.omenMinutes, 24 * 60) : null;
      return send(res, 200, world.adminStartFeat(uid, { site, omenMinutes }));
    }
    else return send(res, 404, { error: 'No existe.' });
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: 'No existe.' });
}

/** Manda el correo de un enlace (registro, correo nuevo o contraseña). */
async function mailLink(req, kind, { token, email, username }) {
  const param = kind === 'clave' ? 'clave' : 'verificar';
  const link = `${publicUrl(req)}/?${param}=${encodeURIComponent(token)}`;
  try {
    await sendMail(email, MAILS[kind]({ username, link }));
  } catch {
    throw new UserError('No se ha podido mandar el correo ahora mismo. Inténtalo dentro de un rato.');
  }
  mailsTo(email).push(Date.now());
}

// Cada correo recibe como mucho 3 envíos cada 10 minutos, para que nadie llene el buzón de otro
// (solo cuentan los que se mandan de verdad, no los intentos con algún error)
const MAIL_WINDOW = 10 * 60_000;
const mailLog = new Map();
function mailsTo(email) {
  const key = String(email ?? '').trim().toLowerCase();
  const list = (mailLog.get(key) ?? []).filter((t) => Date.now() - t < MAIL_WINDOW);
  mailLog.set(key, list);
  return list;
}
const mailLimited = (email) => mailsTo(email).length >= 3;
setInterval(() => {
  for (const key of mailLog.keys()) if (!mailsTo(key).length) mailLog.delete(key);
}, MAIL_WINDOW).unref();

const ip = (req) => (req.headers['x-forwarded-for']?.split(',')[0] ?? req.socket.remoteAddress ?? '').trim();

async function api(req, res, url) {
  const route = `${req.method} ${url.pathname}`;
  try {
    if (PORTAL) {
      // (lo que responde el propio portal; si no, sigue la API de siempre)
      await portalApi(req, res, url, route);
      if (res.headersSent) return;
    }
    if (UNIVERSE) await ensureUser(req);
    if (route === 'GET /api/stats') return send(res, 200, world.stats());
    // El foro de la comunidad se lee sin cuenta (con sesión, además se ve qué hay sin leer)
    if (route === 'GET /api/board' || route === 'GET /api/board/thread') {
      if (limited(`board:${ip(req)}`, 120, 60_000)) return send(res, 429, { error: 'Vas demasiado rápido.' });
      const reader = req.headers.authorization ? authUser(req) : null;
      if (route === 'GET /api/board') return send(res, 200, world.boardList(reader, url.searchParams.get('section')));
      return send(res, 200, { thread: world.boardThread(reader, int(url.searchParams.get('id'))) });
    }

    // Cuentas: todo lo que va por correo (registro, confirmar, contraseña olvidada)
    if (route.startsWith('POST /api/') && ['register', 'login', 'verify', 'email/start', 'forgot', 'reset'].includes(url.pathname.slice(5))) {
      if (limited(`auth:${ip(req)}`, 10, 60_000)) return send(res, 429, { error: 'Demasiados intentos. Espera un minuto.' });
      const body = await readJson(req);
      // En mantenimiento no se crean cuentas
      if (world.maintenanceText() && route === 'POST /api/register') return send(res, 503, { error: world.maintenanceText(), maintenance: true });
      if (route === 'POST /api/register') {
        if (mailLimited(body.email)) return send(res, 429, { error: 'Ya te hemos mandado varios correos. Espera unos minutos.' });
        const pending = await world.startRegistration(body);
        await mailLink(req, 'registro', pending);
        return send(res, 200, { sent: true, email: pending.email });
      }
      if (route === 'POST /api/verify') {
        const { id, created, city } = await world.confirm(body.token);
        world.seen(id);
        return send(res, 200, { token: signToken(id, world.secret), created, ...(city ? { city } : {}) });
      }
      if (route === 'POST /api/login') {
        const uid = world.login(body.username, body.password);
        if (world.closedFor(uid)) return send(res, 503, { error: world.maintenanceText(), maintenance: true });
        // Cuenta de antes del correo: primero tiene que añadir uno
        if (!world.hasEmail(uid)) return send(res, 200, { needEmail: true, permit: await world.emailPermit(uid) });
        world.seen(uid);
        return send(res, 200, { token: signToken(uid, world.secret) });
      }
      if (route === 'POST /api/email/start') {
        if (mailLimited(body.email)) return send(res, 429, { error: 'Ya te hemos mandado varios correos. Espera unos minutos.' });
        const pending = await world.requestEmail({ permit: String(body.permit ?? ''), email: body.email });
        await mailLink(req, 'correo', pending);
        return send(res, 200, { sent: true, email: pending.email });
      }
      if (route === 'POST /api/forgot') {
        if (mailLimited(body.email)) return send(res, 429, { error: 'Ya te hemos mandado varios correos. Espera unos minutos.' });
        const pending = await world.forgotPassword(body.email);
        if (pending) await mailLink(req, 'clave', pending);
        // La misma respuesta haya cuenta o no, para no desvelar qué correos están registrados
        return send(res, 200, { sent: true });
      }
      if (route === 'POST /api/reset') {
        const id = await world.resetPassword(body.token, body.password, body.password2);
        world.seen(id);
        return send(res, 200, { token: signToken(id, world.secret) });
      }
    }

    // La cuenta de un moderador no necesita ciudad: entra a la consola de gestión
    const mod = requester(req);
    if (mod != null && world.isAdmin(mod) && !world.isBanned(mod) && !world.games.has(mod)) {
      if (url.pathname.startsWith('/api/admin/')) return await handleAdmin(req, res, route, url, mod);
      if (route === 'GET /api/state') return send(res, 409, { error: 'Tu cuenta de moderador entra a la consola de gestión.', adminConsole: true });
    }

    const uid = authUser(req);
    if (uid == null) {
      // Tras un wipe la cuenta sigue, pero sin ciudad: solo puede fundarla
      const acc = requester(req);
      if (acc != null && world.needsCity(acc) && !world.isBanned(acc) && world.hasEmail(acc)) {
        if (world.closedFor(acc)) return send(res, 503, { error: world.maintenanceText(), maintenance: true });
        if (route === 'POST /api/found') {
          if (limited(`act:${acc}`, 40, 10_000)) return send(res, 429, { error: 'Vas demasiado rápido.' });
          const { city } = await readJson(req);
          await world.foundCity(acc, city);
          return send(res, 200, { ok: true });
        }
        return send(res, 409, { error: world.needCityText(acc), needCity: true });
      }
      // Una sesión de antes del correo: que vuelva a entrar para añadirlo
      const raw = requester(req);
      const needEmail = raw != null && world.games.has(raw) && !world.hasEmail(raw);
      return send(res, 401, { error: needEmail ? 'Ahora cada cuenta necesita un correo: vuelve a entrar para añadir el tuyo.' : 'Tienes que iniciar sesión.' });
    }

    // En mantenimiento, fuera (salvo los moderadores)
    if (world.closedFor(uid) && route !== 'POST /api/admin/maintenance') return send(res, 503, { error: world.maintenanceText(), maintenance: true });

    // Las versiones de la lista de islas y de su estado que ya tiene el navegador (lo que no ha
    // cambiado desde entonces no se repite)
    const rev = String(req.headers['x-islands'] ?? '') || null;
    const srev = String(req.headers['x-states'] ?? '') || null;
    if (route === 'GET /api/state') return send(res, 200, world.snapshot(uid, rev, srev));

    // La comprobación contra los bots
    if (route === 'POST /api/human') {
      if (limited(`human:${uid}`, 10, 60_000)) return send(res, 429, { error: 'Espera un poco.' });
      const { id, answer } = await readJson(req);
      return send(res, 200, { ok: world.botAnswer(uid, String(id ?? ''), String(answer ?? '')) });
    }

    if (route === 'POST /api/action') {
      // A quien parece un programa: sus acciones, más despacio, y de vez en cuando una comprobación
      const suspect = !!world.botSuspect(uid);
      if (limited(`act:${uid}`, suspect ? BOT_CHECK.slowActions : 40, 10_000)) return send(res, 429, { error: 'Vas demasiado rápido.' });
      if (world.botAction(uid)) return send(res, 428, { error: 'Antes de seguir, una comprobación rápida.', challenge: world.botChallenge(uid) });
      const { action, args } = await readJson(req);
      const handler = own(ACTIONS, action) ? ACTIONS[action] : null;
      if (!handler) return send(res, 400, { error: 'Acción desconocida.' });
      const game = world.games.get(uid);
      const result =
        game.state.vacation && !VACATION_OK.has(action)
          ? { ok: false, reason: '🏖️ Estás de vacaciones: vuelve al juego desde ⚙ para hacer eso.' }
          : handler(game, Array.isArray(args) ? args : []);
      // Si va hacia otra ciudad, que su dueño lo vea llegar al momento
      if (action === 'sendMission' && result?.ok) {
        const owner = world.island(String(args[1]))?.owner ?? world.islandState(String(args[1]))?.colonizedBy;
        if (owner != null) world.pendingPush.add(owner);
        // Quien dirige un ataque se entera de que un aliado se une, y la alianza ve el ataque al momento
        const joined = args[4]?.join ? world.jointAttack(args[4].join) : null;
        if (joined) world.hostNews(joined.leaderId, `🤝 ${game.name} se une a tu ataque contra ${joined.targetName}`);
        for (const member of world.allianceOf(uid)?.members ?? []) world.pendingPush.add(member);
      }
      const snapshot = world.snapshot(uid, rev, srev);
      world.pendingPush.delete(uid); // ya lo recibe en la respuesta
      return send(res, 200, { result, snapshot });
    }

    if (route === 'GET /api/ranking') return send(res, 200, { ...world.ranking(uid), contest: world.contestView(uid), feats: world.featHallView(uid) });
    if (route === 'GET /api/map') return send(res, 200, world.worldMap(uid));

    if (route === 'GET /api/chat') return send(res, 200, { messages: world.chatSince(uid, int(url.searchParams.get('after')) || 0) });
    if (route === 'POST /api/chat/share') {
      if (limited(`chat:${uid}`, 5, 10_000)) return send(res, 429, { error: 'Espera un poco antes de escribir otra vez.' });
      const { t, channel } = await readJson(req);
      return send(res, 200, { message: world.shareReport(uid, Number(t), channel) });
    }
    if (route === 'POST /api/chat') {
      if (limited(`chat:${uid}`, 5, 10_000)) return send(res, 429, { error: 'Espera un poco antes de escribir otra vez.' });
      const { text, channel } = await readJson(req);
      return send(res, 200, { message: world.addChat(uid, text, channel) });
    }

    // Moderación (y la consola de gestión)
    if (url.pathname.startsWith('/api/admin/')) return await handleAdmin(req, res, route, url, uid);

    // Perfil y cuenta
    if (route === 'GET /api/profile') return send(res, 200, { profile: world.profile(url.searchParams.get('name'), uid) });
    if (route === 'POST /api/city') {
      const { name } = await readJson(req);
      world.renameCity(uid, name);
      return send(res, 200, { snapshot: world.snapshot(uid, rev, srev) });
    }
    if (route === 'GET /api/email') return send(res, 200, { email: world.maskedEmail(uid) });
    if (route === 'POST /api/email') {
      if (limited(`auth:${ip(req)}`, 10, 60_000)) return send(res, 429, { error: 'Demasiados intentos. Espera un minuto.' });
      const { password, email } = await readJson(req);
      if (mailLimited(email)) return send(res, 429, { error: 'Ya te hemos mandado varios correos. Espera unos minutos.' });
      const pending = await world.requestEmail({ userId: uid, password, email });
      await mailLink(req, 'correo', pending);
      return send(res, 200, { sent: true, email: pending.email });
    }
    if (route === 'POST /api/password') {
      if (limited(`auth:${ip(req)}`, 10, 60_000)) return send(res, 429, { error: 'Demasiados intentos. Espera un minuto.' });
      const { current, next } = await readJson(req);
      await world.changePassword(uid, current, next);
      // Se cierran todas las sesiones; la de quien la ha cambiado sigue con un token nuevo
      return send(res, 200, { ok: true, token: signToken(uid, world.secret) });
    }

    // Alianzas
    if (route === 'GET /api/friends') return send(res, 200, world.friendList(uid));
    if (req.method === 'POST' && url.pathname.startsWith('/api/friends/')) {
      if (limited(`social:${uid}`, 20, 10_000)) return send(res, 429, { error: 'Vas demasiado rápido.' });
      const body = await readJson(req);
      const sub = url.pathname.slice('/api/friends/'.length);
      let result = null;
      if (sub === 'add') result = world.addFriend(uid, body.name);
      else if (sub === 'answer') world.answerFriend(uid, body.name, body.accept === true);
      else if (sub === 'remove') world.removeFriend(uid, body.name);
      else return send(res, 404, { error: 'No existe.' });
      return send(res, 200, { result, ...world.friendList(uid), snapshot: world.snapshot(uid, rev, srev) });
    }
    if (route === 'GET /api/alliances') return send(res, 200, { alliances: world.allianceList(uid) });
    if (route === 'GET /api/alliance') return send(res, 200, { alliance: world.allianceDetail(uid) });
    if (req.method === 'POST' && url.pathname.startsWith('/api/alliance')) {
      if (limited(`social:${uid}`, 20, 10_000)) return send(res, 429, { error: 'Vas demasiado rápido.' });
      const body = await readJson(req);
      const sub = url.pathname.slice('/api/alliance'.length);
      if (sub === '') world.createAlliance(uid, body.name, body.tag);
      else if (sub === '/join') world.requestJoin(uid, int(body.id), body.text);
      else if (sub === '/cancel') world.cancelApplication(uid, int(body.id));
      else if (sub === '/answer') world.answerApplication(uid, int(body.userId), body.accept === true);
      else if (sub === '/officer') world.setOfficer(uid, int(body.userId), body.on === true);
      else if (sub === '/role') world.setRole(uid, int(body.userId), String(body.role ?? ''));
      else if (sub === '/transfer') world.transferLeadership(uid, int(body.userId));
      else if (sub === '/open') world.setAllianceOpen(uid, body.open === true);
      else if (sub === '/leave') world.leaveAlliance(uid);
      else if (sub === '/kick') world.kickMember(uid, int(body.userId));
      else if (sub === '/description') world.describeAlliance(uid, body.text);
      else if (sub === '/diplomacy') world.diplomacy(uid, int(body.id), String(body.op ?? ''));
      else if (sub === '/circular') {
        if (limited(`mail:${uid}`, 5, 60_000)) return send(res, 429, { error: 'Has mandado muchos mensajes seguidos. Espera un minuto.' });
        world.allianceCircular(uid, body.subject, body.text);
      }
      else return send(res, 404, { error: 'No existe.' });
      return send(res, 200, { alliance: world.allianceDetail(uid), snapshot: world.snapshot(uid, rev, srev) });
    }

    // Foro de la alianza
    if (route === 'GET /api/forum') return send(res, 200, world.forumList(uid));
    if (route === 'GET /api/forum/thread') return send(res, 200, { thread: world.forumThread(uid, int(url.searchParams.get('id'))), snapshot: world.snapshot(uid, rev, srev) });
    if (req.method === 'POST' && url.pathname.startsWith('/api/board')) {
      const body = await readJson(req);
      const sub = url.pathname.slice('/api/board'.length);
      if (sub === '' || sub === '/reply') {
        if (limited(`board-post:${uid}`, 6, 60_000)) return send(res, 429, { error: 'Escribes muy deprisa. Espera un minuto.' });
        if (sub === '' && limited(`board-new:${uid}`, 5, 3_600_000)) return send(res, 429, { error: 'Ya has abierto varios temas esta hora. Espera un poco.' });
        const thread = world.boardPost(uid, sub === '' ? { section: String(body.section ?? ''), title: body.title, text: body.text } : { threadId: int(body.id), text: body.text });
        return send(res, 200, { thread });
      }
      if (sub === '/react') {
        if (limited(`react:${uid}`, 60, 60_000)) return send(res, 429, { error: 'Vas demasiado rápido.' });
        return send(res, 200, { thread: world.boardReact(uid, int(body.id), int(body.post), int(body.vote)) });
      }
      if (sub === '/report') {
        if (limited(`board-report:${uid}`, 10, 3_600_000)) return send(res, 429, { error: 'Has denunciado muchos mensajes esta hora.' });
        world.boardReport(uid, int(body.id), int(body.post));
        return send(res, 200, { ok: true });
      }
      if (['/pin', '/lock', '/move', '/delete', '/delete-post'].includes(sub)) return send(res, 200, world.boardModerate(uid, sub.slice(1), { id: int(body.id), postId: int(body.post), section: String(body.section ?? '') }));
      return send(res, 404, { error: 'No existe.' });
    }
    if (req.method === 'POST' && url.pathname.startsWith('/api/forum')) {
      const body = await readJson(req);
      const sub = url.pathname.slice('/api/forum'.length);
      if (sub === '' || sub === '/reply') {
        if (limited(`forum:${uid}`, 6, 60_000)) return send(res, 429, { error: 'Escribes muy deprisa. Espera un minuto.' });
        const thread = world.forumPost(uid, sub === '' ? null : int(body.id), body.title, body.text);
        return send(res, 200, { thread, snapshot: world.snapshot(uid, rev, srev) });
      }
      if (sub === '/react') {
        if (limited(`react:${uid}`, 60, 60_000)) return send(res, 429, { error: 'Vas demasiado rápido.' });
        return send(res, 200, { thread: world.forumReact(uid, int(body.id), int(body.post), int(body.vote)) });
      }
      if (['/pin', '/lock', '/rename', '/delete', '/delete-post'].includes(sub)) {
        const thread = world.forumModerate(uid, int(body.id), sub.slice(1), { postId: int(body.post), title: body.title });
        return send(res, 200, { ...world.forumList(uid), thread });
      }
      return send(res, 404, { error: 'No existe.' });
    }

    // Correo
    if (route === 'GET /api/mail') return send(res, 200, { mail: world.mailbox(uid) });
    if (route === 'POST /api/mail') {
      if (limited(`mail:${uid}`, 5, 60_000)) return send(res, 429, { error: 'Has mandado muchos mensajes seguidos. Espera un minuto.' });
      const { to, subject, text } = await readJson(req);
      world.sendMail(uid, to, subject, text);
      return send(res, 200, { mail: world.mailbox(uid) });
    }
    // Avisos de fallos: van a los moderadores
    if (route === 'POST /api/bug') {
      if (limited(`bug:${uid}`, 5, 3_600_000)) return send(res, 429, { error: 'Ya nos has mandado varios avisos. Espera un rato antes de mandar otro.' });
      const { text, context } = await readJson(req);
      return send(res, 200, { id: world.reportBug(uid, text, context) });
    }
    // Lo último que has visto (chat, avisos, novedades): se guarda en la cuenta para todos tus dispositivos
    if (route === 'POST /api/seen') {
      if (limited(`seen:${uid}`, 30, 60_000)) return send(res, 429, { error: 'Vas demasiado rápido.' });
      const body = await readJson(req);
      world.markSeen(uid, body && typeof body === 'object' ? body : {});
      return send(res, 200, { ok: true });
    }
    if (route === 'POST /api/mail/read' || route === 'POST /api/mail/delete') {
      const { id } = await readJson(req);
      if (route.endsWith('read')) world.readMail(uid, id === 'all' ? 'all' : int(id));
      else world.deleteMail(uid, int(id));
      return send(res, 200, { mail: world.mailbox(uid) });
    }

    // Mercado del archipiélago
    if (route === 'GET /api/market') return send(res, 200, { offers: world.listOffers(uid) });
    if (req.method === 'POST' && url.pathname.startsWith('/api/market')) {
      if (limited(`social:${uid}`, 20, 10_000)) return send(res, 429, { error: 'Vas demasiado rápido.' });
      const body = await readJson(req);
      const sub = url.pathname.slice('/api/market'.length);
      if (sub === '') world.postOffer(uid, body.give, body.want);
      else if (sub === '/accept') world.acceptOffer(uid, int(body.id));
      else if (sub === '/cancel') world.cancelOffer(uid, int(body.id));
      else return send(res, 404, { error: 'No existe.' });
      return send(res, 200, { offers: world.listOffers(uid), snapshot: world.snapshot(uid, rev, srev) });
    }

    return send(res, 404, { error: 'No existe.' });
  } catch (err) {
    if (err instanceof UserError) return send(res, 400, { error: err.message });
    console.error(err);
    return send(res, 500, { error: 'Error del servidor.' });
  }
}

// ── Archivos del juego (producción) ───────────────────────────────────────────

const DIST = join(ROOT, 'dist');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
};

async function serveStatic(req, res, url) {
  // Una dirección mal codificada («/%E0%A4%A») no puede tumbar el servidor
  let path;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    return send(res, 400, { error: 'Dirección no válida.' });
  }
  let file = normalize(join(DIST, path));
  // Solo lo que hay dentro de dist/ (con el separador: «dist-otra» no vale)
  if (file !== DIST && !file.startsWith(DIST + sep)) return send(res, 403, { error: 'No.' });
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
  } catch {
    file = join(DIST, 'index.html'); // la página es una sola
  }
  let info;
  try {
    info = await stat(file);
  } catch {
    res.writeHead(404);
    return res.end('Falta compilar el juego: npm run build');
  }
  const immutable = file.includes(`${join('dist', 'assets')}`);
  const type = TYPES[extname(file)] ?? 'application/octet-stream';
  const media = type.startsWith('audio/');
  // Las imágenes y el audio se guardan un día; la página, nada. Pasado ese tiempo el navegador
  // pregunta si han cambiado (ETag) y, si no, no se vuelven a mandar (304)
  const keep = media || type.startsWith('image/');
  const cache = immutable ? 'public, max-age=31536000, immutable' : keep ? 'public, max-age=86400' : 'no-cache';
  const etag = `W/"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
  const headers = { 'content-type': type, 'cache-control': cache, vary: 'accept-encoding', etag };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { 'cache-control': cache, etag });
    return res.end();
  }
  // La música y los sonidos se piden por trozos (Safari no los reproduce sin esto)
  if (media) {
    const size = info.size;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (range) {
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start >= size || start > end) {
        res.writeHead(416, { 'content-range': `bytes */${size}` });
        return res.end();
      }
      res.writeHead(206, { ...headers, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
      return createReadStream(file, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...headers, 'accept-ranges': 'bytes', 'content-length': size });
    return createReadStream(file).pipe(res);
  }
  // Código, estilos y la página se mandan comprimidos (se comprimen una vez y se guardan)
  const encoding = /javascript|css|html|json|svg/.test(type) ? encodingFor(req) : null;
  if (encoding) {
    const key = `${encoding}:${file}`;
    if (!compressed.has(key)) compressed.set(key, compress(await readFile(file), encoding, 'max'));
    res.writeHead(200, { ...headers, 'content-encoding': encoding });
    return res.end(compressed.get(key));
  }
  res.writeHead(200, headers);
  createReadStream(file).pipe(res);
}

const compressed = new Map();

// La versión del juego que se sirve: el nombre del código principal, que cambia en cada
// compilación. Se la dice a cada navegador al conectarse y, si no es la que tiene, sabe que hay
// una actualización (se relee solo si la página ha cambiado)
let build = { mtime: 0, name: null };
function currentBuild() {
  try {
    const page = join(DIST, 'index.html');
    const { mtimeMs } = statSync(page);
    if (mtimeMs !== build.mtime) build = { mtime: mtimeMs, name: /\/assets\/(index-[\w-]+\.js)/.exec(readFileSync(page, 'utf8'))?.[1] ?? null };
    return build.name;
  } catch {
    return null;
  }
}

let vite = null;
if (DEV && !UNIVERSE) {
  const { createServer: createVite } = await import('vite');
  vite = await createVite({ root: ROOT, server: { middlewareMode: true }, appType: 'spa' });
}

const server = createServer((req, res) => {
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    res.writeHead(400);
    return res.end();
  }
  // Lo de un universo (/alfa/api/…), a su proceso; su página (/alfa/), la de siempre
  if (PORTAL) {
    const m = /^\/([a-z0-9-]+)(\/.*)?$/.exec(url.pathname);
    const uni = m && UNIVERSES.find((u) => u.id === m[1]);
    if (uni && m[2]?.startsWith('/api/')) return proxyApi(req, res, uni, `${m[2]}${url.search}`);
    if (uni) {
      req.url = `${m[2] || '/'}${url.search}`;
      url = new URL(req.url, 'http://localhost');
    }
  }
  if (UNIVERSE && url.pathname.startsWith('/internal/')) return internalApi(req, res, url);
  if (url.pathname.startsWith('/api/')) return api(req, res, url);
  if (UNIVERSE) return send(res, 404, { error: 'No existe.' });
  if (vite) return vite.middlewares(req, res);
  // Si algo falla sirviendo un archivo, se responde con un error, no se cae el servidor
  serveStatic(req, res, url).catch((err) => {
    console.error(err);
    if (!res.headersSent) send(res, 500, { error: 'Error del servidor.' });
    else res.destroy();
  });
});

// Conexión en vivo: el servidor empuja estados y mensajes del chat al momento
// Los mensajes grandes (el estado de la partida) van comprimidos si el navegador lo admite
const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: { threshold: 2048 } });
server.on('upgrade', (req, socket, head) => {
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    return socket.destroy();
  }
  // El portal la pasa al universo que toca, diciéndole quién es el jugador
  if (PORTAL) {
    const m = /^\/([a-z0-9-]+)\/ws$/.exec(url.pathname);
    const uni = m && UNIVERSES.find((u) => u.id === m[1]);
    if (!uni) return; // otras conexiones (p. ej. la recarga de Vite) no son nuestras
    return proxySocket(req, socket, head, uni, url.searchParams.get('token'));
  }
  if (url.pathname !== '/ws') return; // otras conexiones (p. ej. la recarga de Vite) no son nuestras
  const uid = UNIVERSE ? requester(req) : sessionUser(url.searchParams.get('token'));
  if (UNIVERSE && uid != null && !world.users.has(uid)) {
    socket.write('HTTP/1.1 409 Conflict\r\n\r\n');
    return socket.destroy();
  }
  if (uid == null || !world.games.has(uid) || world.isBanned(uid) || !world.hasEmail(uid)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    return socket.destroy();
  }
  if (world.closedFor(uid)) {
    socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
    return socket.destroy();
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    world.addSocket(uid, ws);
    world.seen(uid);
    ws.alive = true;
    ws.on('pong', () => {
      ws.alive = true;
      world.seen(uid);
    });
    ws.on('message', () => {}); // el cliente no manda nada por aquí: las acciones van por la API
    ws.on('close', () => world.removeSocket(uid, ws));
    // (en desarrollo no: Vite recarga el código él solo)
    const version = DEV ? null : currentBuild();
    if (version) ws.send(JSON.stringify({ type: 'hello', build: version }));
  });
});
// Latido: cierra las conexiones muertas
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) ws.terminate();
    else {
      ws.alive = false;
      ws.ping();
    }
  }
}, 30_000);

const label = UNIVERSE ? `universo ${process.env.UNIVERSE_NAME ?? process.env.UNIVERSE_ID}` : PORTAL ? 'portal' : 'mundo único';
server.listen(PORT, UNIVERSE ? '127.0.0.1' : undefined, () => {
  console.log(`Aegium (${label}) en http://localhost:${PORT} · datos: ${store.kind} · velocidad ×${universe.speed} · ${world.users.size} cuentas`);
});

let shuttingDown = false;
async function shutdown() {
  shuttingDown = true;
  console.log(`Guardando (${label})…`);
  try {
    for (const child of children.values()) child.kill('SIGTERM');
    await world.persist(true);
  } finally {
    process.exit(0);
  }
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
// (un universo no sigue solo si su portal se para: así no se queda con el puerto)
if (UNIVERSE && process.connected) process.on('disconnect', shutdown);

// ── El portal y sus universos ─────────────────────────────────────────────────

const children = new Map(); // id del universo → su proceso
const proxied = new Map(); // jugador → conexiones en vivo que el portal pasa a un universo

/** Crea la base de datos de un universo si no existe (en el mismo Postgres que la del portal). */
async function ensureDatabase(url) {
  if (!url || !process.env.DATABASE_URL) return;
  const name = new URL(url).pathname.slice(1);
  try {
    const { rows } = await worldStore.pool.query('select 1 from pg_database where datname = $1', [name]);
    if (!rows.length) {
      await worldStore.pool.query(`create database "${name.replace(/"/g, '')}"`);
      console.log(`Base de datos ${name} creada`);
    }
  } catch (err) {
    console.error(`No se pudo comprobar o crear la base de datos ${name}: ${err.message}`);
  }
}

/** Arranca el proceso de un universo (y lo vuelve a arrancar si se para). */
async function startUniverse(u) {
  const db = universeDbUrl(process.env.DATABASE_URL, u.id);
  await ensureDatabase(db);
  const env = {
    ...process.env,
    AEGIUM_ROLE: 'universe',
    UNIVERSE_ID: u.id,
    UNIVERSE_NAME: u.name,
    GAME_SPEED: String(u.speed ?? 1),
    PORT: String(u.port),
    INTERNAL_SECRET: INTERNAL,
    DATABASE_URL: db ?? '',
    ACCOUNTS_DATABASE_URL: process.env.DATABASE_URL ?? '',
    DATA_FILE: universeFile(DATA_FILE, u.id),
    ACCOUNTS_FILE: DATA_FILE,
    AEGIUM_DEV: DEV ? '1' : '',
  };
  const child = fork(fileURLToPath(import.meta.url), [], { env, stdio: 'inherit' });
  children.set(u.id, child);
  // Los logros ganados en el universo: se guardan en la cuenta, para todos los universos
  child.on('message', (m) => {
    if (m?.type !== 'achievements' || !m.list || typeof m.list !== 'object') return;
    let fresh = false;
    for (const [uid, ids] of Object.entries(m.list)) fresh = world.recordAchievements(Number(uid), ids) || fresh;
    if (fresh) tellUniverses();
  });
  child.on('exit', (code) => {
    if (shuttingDown) return;
    console.error(`El universo ${u.name} se ha parado (código ${code}): se vuelve a arrancar`);
    setTimeout(() => startUniverse(u), 2000);
  });
  // (cuando esté escuchando, que sepa cómo está el portal)
  setTimeout(() => tellUniverses(), 3000);
}

/** Una petición interna a un universo (lo que el portal le cuenta o le pregunta). */
function internal(u, method, path, body = null) {
  return new Promise((resolve) => {
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = httpRequest(
      { host: '127.0.0.1', port: u.port, method, path, timeout: 4000, headers: { 'x-aegium-internal': INTERNAL, 'content-type': 'application/json', ...(data ? { 'content-length': data.length } : {}) } },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          try {
            resolve(res.statusCode < 300 ? JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') : null);
          } catch {
            resolve(null);
          }
        });
      },
    );
    req.on('error', () => resolve(null));
    req.on('timeout', () => req.destroy());
    if (data) req.write(data);
    req.end();
  });
}

/** Les cuenta a todos los universos cómo está el portal (el mantenimiento y el cierre programado). */
function tellUniverses() {
  const info = world.portalInfo();
  for (const u of UNIVERSES) internal(u, 'POST', '/internal/state', info);
}
setInterval(() => PORTAL && tellUniverses(), 15_000).unref();

/** Que los universos vuelvan a leer las cuentas del portal (un nombre, un correo o una contraseña nuevos). */
function refreshAccounts() {
  for (const u of UNIVERSES) internal(u, 'POST', '/internal/user');
}

/** Cierra las conexiones en vivo que ya no valen (cuenta suspendida o sesión cerrada). */
function pruneSockets() {
  for (const [uid, set] of proxied) {
    for (const p of set) if (world.isBanned(uid) || world.sessionClosed(uid, p.iat)) p.socket.destroy();
  }
}

/**
 * Lo que responde el propio portal (la lista de universos y la portada) y un 404 si la ruta es de un
 * universo. Si no responde nada, la ruta es de las de siempre (sigue en api).
 */
async function portalApi(req, res, url, route) {
  if (!isPortalRoute(url.pathname)) return send(res, 404, { error: 'Esto es de un universo: entra en uno.' });
  // Los universos, con lo que tiene en cada uno quien pregunta
  if (route === 'GET /api/universes') {
    const uid = authUser(req);
    const list = await Promise.all(
      UNIVERSES.map(async (u) => {
        const sum = await internal(u, 'GET', `/internal/summary${uid != null ? `?id=${uid}` : ''}`);
        return { id: u.id, name: u.name, speed: u.speed, opened: u.opened ?? null, online: sum != null, players: sum?.players ?? 0, me: sum?.me ?? null };
      }),
    );
    return send(res, 200, { universes: list, maintenance: world.maintenanceText(), admin: uid != null && world.isAdmin(uid) });
  }
  // La portada: lo del primer universo, con el mantenimiento del portal
  if (route === 'GET /api/stats') {
    const stats = UNIVERSES[0] ? await internal(UNIVERSES[0], 'GET', '/internal/stats') : null;
    return send(res, 200, { ...(stats ?? { players: 0, online: 0, top: [] }), maintenance: world.maintenanceText() });
  }
  // Lo que cambia una cuenta (moderación, contraseña, mantenimiento): luego, a los universos
  if (req.method === 'POST' && (url.pathname.startsWith('/api/admin/') || route === 'POST /api/password' || route === 'POST /api/verify')) {
    res.on('finish', () => {
      if (res.statusCode >= 300) return;
      pruneSockets();
      refreshAccounts();
      tellUniverses();
    });
  }
  return undefined;
}

/** Pasa una petición de la API a su universo, diciéndole quién es el jugador (si hay sesión). */
function proxyApi(req, res, uni, path) {
  const uid = sessionUser(String(req.headers.authorization ?? '').replace(/^Bearer /, ''));
  if (uid != null && world.isBanned(uid)) return send(res, 401, { error: 'Tu cuenta está suspendida.' });
  if (uid != null && world.closedFor(uid)) return send(res, 503, { error: world.maintenanceText(), maintenance: true });
  const headers = { ...req.headers, 'x-aegium-internal': INTERNAL };
  delete headers['x-aegium-user'];
  if (uid != null) headers['x-aegium-user'] = String(uid);
  headers['x-forwarded-for'] ??= req.socket.remoteAddress ?? '';
  const out = httpRequest({ host: '127.0.0.1', port: uni.port, method: req.method, path, headers }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  out.on('error', () => {
    if (!res.headersSent) send(res, 502, { error: `El universo ${uni.name} no responde ahora mismo. Prueba en un momento.` });
    else res.destroy();
  });
  req.pipe(out);
}

/** Pasa una conexión en vivo a su universo, diciéndole quién es el jugador. */
function proxySocket(req, socket, head, uni, token) {
  const t = readToken(token, world.secret, { withTime: true });
  const uid = t && !world.sessionClosed(t.uid, t.iat) ? t.uid : null;
  if (uid == null || world.isBanned(uid) || !world.hasEmail(uid)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
    return socket.destroy();
  }
  if (world.closedFor(uid)) {
    socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
    return socket.destroy();
  }
  const upstream = netConnect(uni.port, '127.0.0.1', () => {
    const lines = ['GET /ws HTTP/1.1'];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const k = req.rawHeaders[i];
      if (/^x-aegium-/i.test(k)) continue;
      lines.push(`${k}: ${req.rawHeaders[i + 1]}`);
    }
    lines.push(`x-aegium-internal: ${INTERNAL}`, `x-aegium-user: ${uid}`);
    if (!req.headers['x-forwarded-for']) lines.push(`x-forwarded-for: ${req.socket.remoteAddress ?? ''}`);
    upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
    if (head?.length) upstream.write(head);
    socket.pipe(upstream);
    upstream.pipe(socket);
  });
  const set = proxied.get(uid) ?? new Set();
  const entry = { socket, iat: t.iat };
  set.add(entry);
  proxied.set(uid, set);
  const done = () => {
    set.delete(entry);
    if (!set.size) proxied.delete(uid);
    upstream.destroy();
    socket.destroy();
  };
  socket.on('close', done);
  socket.on('error', done);
  upstream.on('close', done);
  upstream.on('error', done);
}

// ── Lo que el portal le cuenta o le pregunta a un universo ─────────────────────

async function internalApi(req, res, url) {
  if (!INTERNAL || req.headers['x-aegium-internal'] !== INTERNAL) return send(res, 403, { error: 'No.' });
  const route = `${req.method} ${url.pathname}`;
  try {
    if (route === 'POST /internal/state') {
      world.applyPortal(await readJson(req));
      return send(res, 200, { ok: true });
    }
    if (route === 'POST /internal/user') {
      await syncAccounts();
      return send(res, 200, { ok: true });
    }
    if (route === 'GET /internal/summary') {
      const id = Number(url.searchParams.get('id'));
      const g = Number.isSafeInteger(id) ? world.games.get(id) : null;
      const home = g ? world.island(g.state.home) : null;
      return send(res, 200, { players: world.games.size, me: g ? { city: home?.name ?? '', score: g.score() } : null });
    }
    if (route === 'GET /internal/stats') return send(res, 200, world.stats());
    return send(res, 404, { error: 'No existe.' });
  } catch (err) {
    console.error(err);
    return send(res, 500, { error: 'Error del servidor.' });
  }
}

// (al final: todo lo de arriba ya está listo)
if (PORTAL) for (const u of UNIVERSES) await startUniverse(u);
