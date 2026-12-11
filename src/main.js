import './migrate.js';
import './errors.js';
import './style.css';
import { ambientVolume, isMuted, musicOn, musicVolume, play, setAmbienceLevel, setAmbientVolume, setMusic, setMusicVolume, setMuted, unlockAudio } from './audio.js';
import { clock, universe } from './config.js';
import { BUILDINGS, PLAYER_UNITS, UNITS } from './game/data.js';
import { Game, newState } from './game/Game.js';
import { freshIslandState, generateSector } from './game/world.js';
import { ClientGame } from './net/ClientGame.js';
import { ClientWorld } from './net/ClientWorld.js';
import { api, getToken, setToken } from './net/api.js';
import { universeId } from './net/universe.js';
import { connectLive } from './net/socket.js';
import { World } from './scene/World.js';
import { warmPortraits } from './scene/portraits.js';
import { Hud } from './ui/Hud.js';
import { showLanding } from './ui/landing.js';
import { startTranslation } from './i18n/index.js';
import { showAlert } from './ui/dialog.js';
import { createPerfMeter } from './ui/perf.js';
import { startConsole } from './ui/console.js';

const DAYNIGHT_KEY = 'aegium.daynight';
const LABELS_KEY = 'aegium.labels';
const QUALITY_KEY = 'aegium.quality';

/**
 * Gráficos de alta calidad: por defecto sí en el ordenador y no en el móvil. Al llegar la versión
 * ligera (2026-10-26), los móviles y tablets vuelven una vez a la calidad baja aunque hubieran
 * elegido la alta; si después la activan otra vez, se respeta.
 */
const QUALITY_RESET_KEY = 'aegium.quality.ligera';
/** Y en el ordenador, una vez (2026-10-29), todos vuelven a la calidad alta; si después eligen la baja, se respeta. */
const QUALITY_HIGH_KEY = 'aegium.quality.alta';
function readQuality() {
  const touch = !!window.matchMedia?.('(pointer: coarse)').matches;
  try {
    if (touch && !localStorage.getItem(QUALITY_RESET_KEY)) {
      localStorage.setItem(QUALITY_RESET_KEY, '1');
      localStorage.removeItem(QUALITY_KEY);
    }
    if (!touch && !localStorage.getItem(QUALITY_HIGH_KEY)) {
      localStorage.setItem(QUALITY_HIGH_KEY, '1');
      localStorage.removeItem(QUALITY_KEY);
    }
    const saved = localStorage.getItem(QUALITY_KEY);
    if (saved) return saved === 'alta';
  } catch {
    // sin almacenamiento
  }
  return !touch;
}
/**
 * En calidad baja se dibujan como mucho 30 imágenes por segundo: en el móvil y la tablet es la
 * mitad de trabajo (o la cuarta parte en pantallas de 120 Hz) y apenas se nota. El margen es para
 * que a 60 Hz salga una de cada dos y no se pierda alguna por unas décimas.
 */
const LOW_FRAME_MS = 1000 / 30 - 4;
/**
 * En calidad alta, con la cámara quieta, no hace falta dibujar más de 60 imágenes por segundo: en
 * pantallas rápidas se salta siempre el mismo número de fotogramas para quedarse cerca de 60 sin
 * bajar de ahí (120 Hz: una de cada dos; 144 Hz: 72; 240 Hz: una de cada cuatro; a 60 o 90 Hz,
 * todas). El mar, los aldeanos y las nubes se ven igual de suaves y la gráfica trabaja la mitad. Al
 * mover la cámara, todas las que dé la pantalla. Devuelve, para cada fotograma de la pantalla, cuánto
 * tiene que haber pasado desde la última imagen dibujada.
 */
function idleGate() {
  let prev = 0;
  let frame = 1000 / 60;
  return (now) => {
    const raw = now - prev;
    prev = now;
    // (lo que dura un fotograma de esta pantalla, suavizado)
    if (raw > 2 && raw < 50) frame += (raw - frame) * 0.05;
    const skip = Math.max(1, Math.floor(1000 / 60 / frame + 0.15));
    return skip === 1 ? 0 : skip * frame - frame / 2;
  };
}
/** Con una ventana abierta el juego queda detrás, borroso: basta con 15 imágenes por segundo. */
const COVERED_FRAME_MS = 1000 / 15 - 4;
const NOTIFY_KEY = 'aegium.notify';
const scene = document.getElementById('scene');

function notifyOn() {
  try {
    return localStorage.getItem(NOTIFY_KEY) === '1' && 'Notification' in window && Notification.permission === 'granted';
  } catch {
    return false;
  }
}

function readDayNight() {
  try {
    return localStorage.getItem(DAYNIGHT_KEY) !== '0';
  } catch {
    return true;
  }
}

// El navegador solo deja sonar audio tras la primera interacción
window.addEventListener('pointerdown', unlockAudio, { once: true });
window.addEventListener('keydown', unlockAudio, { once: true });

// (en inglés, primero el diccionario: así nada sale en español ni un momento)
startTranslation()
  .catch((err) => console.error(err))
  .finally(boot);

async function boot() {
  // Enlaces de los correos: ?verificar=… confirma la cuenta (o un correo nuevo); ?clave=… pide otra contraseña
  const params = new URLSearchParams(location.search);
  const verify = params.get('verificar');
  const reset = params.get('clave');
  if (verify || reset) history.replaceState(null, '', location.pathname);
  if (reset) return startLanding(null, { mode: 'reset', resetToken: reset });
  if (verify) {
    try {
      const { token, city } = await api('POST', '/api/verify', { token: verify });
      setToken(token);
      // (la ciudad que eligió al registrarse, para fundarla al entrar en un universo)
      if (city) sessionStorage.setItem('aegium.city', city);
    } catch (err) {
      return startLanding(err.message);
    }
  }
  // En el portal (/), tras entrar, se elige universo
  if (getToken() && !universeId()) return startLanding(null, { mode: 'universes' });
  if (getToken()) {
    // Los moderadores: ?gestion abre la consola de gestión y ?ver=nombre, la ciudad de ese jugador en 3D
    const spectate = params.get('ver');
    if (spectate) return startSpectate(spectate);
    if (params.has('gestion')) return startConsole();
    try {
      startGame(await ClientGame.connect());
      return;
    } catch (err) {
      // La cuenta de un moderador sin ciudad: a la consola de gestión
      if (err.data?.adminConsole) return startConsole();
      // Tras un wipe: la cuenta sigue, pero tiene que fundar su ciudad nueva
      if (err.data?.needCity) return startLanding(err.message, { mode: 'city', city: sessionStorage.getItem('aegium.city') ?? '' });
      if (err.status === 401) setToken(null);
      // (en mantenimiento la sesión se guarda: al reabrir, entra solo)
      startLanding(err.status === 401 ? (/correo/.test(err.message) ? err.message : 'Tu sesión ha caducado. Vuelve a entrar.') : err.status === 503 ? null : err.message);
      return;
    }
  }
  startLanding();
}

// ── Pantalla principal ────────────────────────────────────────────────────────

/** Una isla de muestra que gira detrás del formulario de entrada. */
function startLanding(message, opts = {}) {
  const now = clock.now();
  const world = new ClientWorld();
  const home = { id: 'escaparate', type: 'jugador', x: 0, z: 0, size: 10, owner: 0, name: 'Aegium' };
  const neutrals = generateSector(0, 3);
  world.apply({ islands: [home, ...neutrals], states: Object.fromEntries(neutrals.map((i) => [i.id, freshIslandState(i, now)])), players: {} });
  const state = newState({ now, home: home.id, name: 'Aegium' });
  Object.assign(state.buildings, { ayuntamiento: 6, aserradero: 5, cantera: 4, granja: 4, mina: 3, fundicion: 3, mercado: 3, almacen: 5, academia: 4, templo: 3, cuartel: 3, puerto: 4, muralla: 3, coloso: 6 });
  Object.assign(state.units, { lancero: 14, arquero: 8, mercante: 2, trirreme: 1 });
  for (const isl of neutrals) state.known[isl.id] = { explored: true };
  const demo = new Game({ state, world, userId: 0, mode: 'mirror' });
  const view = new World(scene, demo, { showcase: true, high: readQuality() });
  view.setDayNight(false);
  view.setQuality(readQuality());
  let last = 0;
  const idle = idleGate();
  view.renderer.setAnimationLoop((t) => {
    const idleGap = idle(t);
    if (t - last < (view.high ? (view.cameraActive ? 0 : idleGap) : LOW_FRAME_MS)) return;
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    view.update(dt, t / 1000);
  });

  showLanding({ message, ...opts, onLogin: () => location.reload() });
}

// ── La ciudad de un jugador, vista por un moderador ──────────────────────────

/**
 * La isla (y el mapa) de un jugador tal como los ve él, solo para mirar: desde la consola de gestión.
 * No se puede hacer nada en su nombre; el estado se vuelve a pedir cada medio minuto.
 */
async function startSpectate(name) {
  let snap;
  try {
    snap = await api('GET', `/api/admin/snapshot?name=${encodeURIComponent(name)}`);
  } catch (err) {
    document.body.classList.remove('landing-mode');
    document.getElementById('landing')?.remove();
    document.body.insertAdjacentHTML('beforeend', `<div class="spectate-error"><p>${err.message}</p><a href="?gestion">← Volver a la consola</a></div>`);
    return;
  }
  document.body.classList.remove('landing-mode');
  document.body.classList.add('spectate-mode');
  document.getElementById('landing')?.remove();
  const game = new ClientGame({ state: snap.state, world: new ClientWorld(), userId: snap.userId, mode: 'mirror' });
  game.spectator = true;
  game.applySnapshot(snap, { first: true });
  const world = new World(scene, game, { high: readQuality() });
  world.setDayNight(readDayNight());
  world.setQuality(readQuality());
  const bar = document.createElement('div');
  bar.className = 'spectate-bar';
  bar.innerHTML = `<span>👁️ Ciudad de <b></b> · solo para mirar</span>
    <button class="ghost small" data-view="isla">🏝️ Isla</button><button class="ghost small" data-view="mapa">🗺️ Mapa</button>
    <button class="ghost small" data-refresh>↻ Actualizar</button><a class="ghost small" href="?gestion">✕ Consola</a>`;
  bar.querySelector('b').textContent = snap.username ?? name;
  document.body.appendChild(bar);
  const refresh = async () => {
    try {
      game.applySnapshot(await api('GET', `/api/admin/snapshot?name=${encodeURIComponent(name)}`));
    } catch {
      // (se vuelve a intentar en la próxima)
    }
  };
  bar.addEventListener('click', (e) => {
    const view = e.target.closest('[data-view]')?.dataset.view;
    if (view) world.setView(view);
    if (e.target.closest('[data-refresh]')) refresh();
  });
  addEventListener('keydown', (e) => (e.key === 'm' || e.key === 'M') && world.setView(world.view === 'isla' ? 'mapa' : 'isla'));
  setInterval(refresh, 30_000);
  let last = performance.now();
  world.renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    game.update();
    world.update(dt, now / 1000);
  });
}

// ── Partida ───────────────────────────────────────────────────────────────────

function startGame(game) {
  document.body.classList.remove('landing-mode');
  document.getElementById('landing').remove();

  const isIsland = (id) => !!game.world.island(id);

  function select(id) {
    if (id && isIsland(id) && world.view !== 'mapa') setView('mapa');
    if (id && BUILDINGS[id] && world.view !== 'isla') setView('isla');
    world.select(id);
    hud.select(id);
  }

  function setView(view) {
    world.setView(view);
    hud.setView(view);
    setAmbienceLevel(view === 'mapa' ? 0.35 : 1);
    if (hud.selected && (view === 'mapa') !== isIsland(hud.selected)) {
      world.select(null);
      hud.select(null);
    }
  }

  const settings = {
    sound: () => !isMuted(),
    setSound: (on) => {
      setMuted(!on);
      if (on) unlockAudio();
    },
    music: () => musicOn(),
    setMusic: (on) => {
      // Encenderla con el volumen a cero no se oiría: vuelve a un volumen medio
      if (on && musicVolume() === 0) setMusicVolume(0.5);
      setMusic(on);
    },
    ambientVolume: () => ambientVolume(),
    setAmbientVolume: (v) => setAmbientVolume(v),
    musicVolume: () => musicVolume(),
    setMusicVolume: (v) => {
      setMusicVolume(v);
      // Si la música estaba quitada y se sube el volumen, vuelve a sonar; a cero, se quita del todo
      if (v > 0 && !musicOn()) setMusic(true);
      else if (v === 0 && musicOn()) setMusic(false);
    },
    notify: () => notifyOn(),
    /** Activa los avisos del navegador (pide permiso). Devuelve si han quedado activos. */
    setNotify: async (on) => {
      let ok = on;
      if (on && 'Notification' in window && Notification.permission !== 'granted') ok = (await Notification.requestPermission()) === 'granted';
      if (on && !ok) hud.toast('El navegador no deja mostrar avisos. Revisa los permisos del sitio.', 'error');
      try {
        localStorage.setItem(NOTIFY_KEY, ok ? '1' : '0');
      } catch {
        // sin almacenamiento
      }
      return ok;
    },
    quality: () => world.high,
    setQuality: (on) => {
      world.setQuality(on);
      try {
        localStorage.setItem(QUALITY_KEY, on ? 'alta' : 'baja');
      } catch {
        // sin almacenamiento: solo dura esta sesión
      }
    },
    labels: () => world.labelsAlways,
    setLabels: (on) => {
      world.labelsAlways = on;
      try {
        localStorage.setItem(LABELS_KEY, on ? '1' : '0');
      } catch {
        // sin almacenamiento: solo dura esta sesión
      }
    },
    dayNight: () => world.dayNight,
    setDayNight: (on) => {
      world.setDayNight(on);
      try {
        localStorage.setItem(DAYNIGHT_KEY, on ? '1' : '0');
      } catch {
        // sin almacenamiento: solo dura esta sesión
      }
    },
  };

  const logout = () => {
    setToken(null);
    location.reload();
  };

  const world = new World(scene, game, { onSelect: select, high: readQuality() });
  world.setDayNight(readDayNight());
  world.setQuality(readQuality());
  // Letreros siempre visibles: lo que eligiera el jugador; si no eligió, sí en pantallas táctiles
  // (allí no se puede pasar el ratón por encima)
  try {
    const saved = localStorage.getItem(LABELS_KEY);
    world.labelsAlways = saved === null ? matchMedia('(hover: none)').matches : saved === '1';
  } catch {
    world.labelsAlways = false;
  }
  // Pasar el ratón por un edificio de la lista lo señala también en la isla
  const sidebar = document.getElementById('sidebar');
  sidebar.addEventListener('mouseover', (e) => (world.listHover = e.target.closest('[data-id]')?.dataset.id ?? null));
  sidebar.addEventListener('mouseleave', () => (world.listHover = null));
  const hud = new Hud(game, { onSelect: select, onView: setView, settings, onLogout: logout });
  game.addEventListener('logout', logout);

  // Los retratos de los menús se dibujan en los ratos libres: primero las tropas y lo ya construido
  warmPortraits([
    ...PLAYER_UNITS.map((id) => [UNITS[id].kind === 'barco' ? 'ship' : 'unit', id, { width: 120, height: 120 }]),
    ...Object.keys(BUILDINGS)
      .filter((id) => id !== 'muralla')
      .map((id) => ['building', id, { level: Math.max(1, game.level(id)), width: 340, height: 170 }]),
  ]);

  // Botones de la cámara (girar, acercar, alejar y centrar), sobre todo para el móvil
  const camControls = document.getElementById('cam-controls');
  camControls.hidden = false;
  camControls.addEventListener('click', (e) => {
    const kind = e.target.closest('[data-cam]')?.dataset.cam;
    if (kind === 'home') world.recenter();
    else if (kind) world.nudgeCamera({ rotate: kind === 'rotl' ? 0.6 : kind === 'rotr' ? -0.6 : 0, zoom: kind === 'in' ? 0.7 : kind === 'out' ? 1.4 : 1 });
  });

  // Atajos de la barra de abajo (1-9, en su orden) y rótulos que salen al momento con el ratón
  const SHORTCUTS = ['quests-btn', 'chat-btn', 'mail-btn', 'alliance-btn', 'rank-btn', 'map-btn', 'reports-btn', 'army-btn', 'friends-btn'];
  for (const el of document.querySelectorAll('#actionbar .icon-btn[title], #topbar .top-status .icon-btn[title], #view-btn')) {
    const key = SHORTCUTS.indexOf(el.id) + 1;
    el.dataset.tip = key ? `${el.title} · ${key}` : el.title;
    el.setAttribute('aria-label', el.title);
    el.removeAttribute('title');
  }

  // En el iPhone, al abrir el teclado la página sube para hacerle sitio y al cerrarlo se queda
  // desplazada (la barra de arriba a medias, todo descuadrado): sin un campo activo, a su sitio
  const unshift = () => {
    if (document.activeElement?.matches?.('input, textarea, select')) return;
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
  };
  document.addEventListener('focusout', () => setTimeout(unshift, 100));
  window.addEventListener('scroll', unshift);
  window.visualViewport?.addEventListener('resize', unshift);

  window.addEventListener('keydown', (e) => {
    // Escape también cierra la ventana aunque estés escribiendo en ella (el buscador de la guía…)
    if (e.key === 'Escape' && e.target.closest?.('#modal')) return hud.closeModal();
    // …y el panel de la izquierda también (las cantidades de la flota…): sale del campo y lo cierra
    if (e.key === 'Escape' && e.target.matches?.('input, select, textarea')) e.target.blur();
    else if (e.target.matches?.('input, select, textarea')) return;
    // Alt + P: el medidor de rendimiento
    if (e.altKey && e.code === 'KeyP' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      return perf.toggle();
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const shortcut = SHORTCUTS[Number(e.key) - 1];
    if (shortcut) document.getElementById(shortcut)?.click();
    if (e.key === 'Escape') {
      const menu = document.getElementById('menu');
      if (!menu.hidden) menu.hidden = true;
      else if (!document.getElementById('modal').hidden) hud.closeModal();
      else select(null);
    }
    if (e.key === 'm' || e.key === 'M') setView(world.view === 'isla' ? 'mapa' : 'isla');
    if (e.key === '?') hud.openGuide();
  });

  document.addEventListener('click', (e) => {
    if (e.target.closest('button, .list li, [data-select]')) play('click');
  });
  game.addEventListener('notify', (e) => {
    const { text, kind } = e.detail;
    // Con la pestaña en segundo plano, lo importante también como aviso del navegador
    const important = kind === 'error' || /⚔️|🏴‍☠️|🛡️|✉️|🌋/.test(text);
    if (document.hidden && important && notifyOn()) {
      try {
        new Notification('Aegium', { body: text, tag: 'aegium' });
      } catch {
        // algunos navegadores no dejan crear avisos así
      }
    }
    if (text.includes('¡Velas piratas') || text.startsWith('⚔️')) play(kind === 'error' ? 'horn' : 'success');
    // Obras e investigaciones terminadas: su campana
    else if (/ha alcanzado el nivel|Investigación completada|alcanza el nivel/.test(text)) play('bell');
    else if (kind === 'success') play('success');
    else if (kind === 'error') play('error');
  });
  if (universe.speed > 1) hud.toast(`Universo a velocidad ×${universe.speed}`);
  hud.toast(`Bienvenido, ${game.username}.`, 'success');

  // Ataques que se acercan: aviso del navegador una vez por flota
  const warned = new Set();
  game.addEventListener('change', () => {
    for (const m of game.incoming ?? []) {
      if (warned.has(m.id)) continue;
      warned.add(m.id);
      if (document.hidden && notifyOn()) {
        try {
          new Notification('Aegium · ¡Te atacan!', { body: m.size ? `${m.from} viene hacia tu isla con ${m.size} unidades` : `Una flota de ${m.from} viene hacia tu isla`, tag: `ataque-${m.id}` });
        } catch {
          // sin avisos
        }
      }
    }
  });

  // Jugadores nuevos: bienvenida; luego, el regalo del día si está disponible
  let welcomed = true;
  try {
    welcomed = localStorage.getItem(`aegium.welcome.${game.userId}`) === '1';
  } catch {
    // sin almacenamiento
  }
  // (si se ha recargado para ver las novedades de una actualización, primero esas)
  if (hud.openNewsAfterReload()) {
    // nada más
  } else if (!welcomed && game.score() < 50) hud.social.openWelcome();
  else if (game.dailyStatus().available) hud.social.openDaily();

  game.start();
  // Con un enlace al foro (…/#foro), se abre al entrar
  if (location.hash === '#foro') hud.openBoard();
  // La versión que corre esta página (el nombre de su código, como lo pone la compilación)
  const build = import.meta.env.PROD ? new URL(import.meta.url).pathname.split('/').pop() : null;
  connectLive(game, {
    onChat: (m) => hud.receiveChat(m),
    onChatDelete: (id) => hud.removeChat(id),
    // Tras una actualización, al reconectar el servidor ya sirve otra: se avisa sin esperar a recargar
    onBuild: (server) => build && server !== build && hud.outdated(),
    onBanned: async () => {
      setToken(null);
      await showAlert('Tu cuenta ha sido suspendida.', { title: 'Cuenta suspendida', icon: '🚫' });
      location.reload();
    },
  });
  let last = performance.now();
  let hudTimer = 0;
  const modal = document.getElementById('modal');
  const idle = idleGate();
  const perf = createPerfMeter(world);
  world.renderer.setAnimationLoop((now) => {
    const idleGap = idle(now);
    const gap = !modal.hidden ? COVERED_FRAME_MS : world.high ? (world.cameraActive ? 0 : idleGap) : LOW_FRAME_MS;
    if (now - last < gap) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    perf.begin();
    game.update();
    world.update(dt, now / 1000);
    perf.end();
    hudTimer += dt;
    if (hudTimer > 0.2) {
      hudTimer = 0;
      hud.update();
    }
  });

  // Acceso para depurar desde la consola
  window.__AEGIUM__ = { game, world, hud, select, setView };
}
