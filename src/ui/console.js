import { BUILDINGS, FEAT_THEMES, GODS, MISSION_TYPES, RELICS, RESEARCH, RESOURCES, RESOURCE_KEYS, VISITORS, WORLD_EVENTS } from '../game/data.js';
import { api, setToken } from '../net/api.js';
import { goUniverse, universeId } from '../net/universe.js';
import { abandonForecastHtml, adminCommand, adminCommandRows } from './adminCommands.js';
import { icon } from './consoleIcons.js';
import { pendingItems, playerLog, recentSignups, summaryTiles } from './consoleSummary.js';
import { askConfirm, askPrompt } from './dialog.js';
import { escapeHtml, fmtAgo, fmtNum, resIcons, richText, unitList } from './format.js';
import { openStats } from './stats.js';
import { WorldMap } from './worldMap.js';
import './console.css';

// La consola de gestión: lo que ve la cuenta de un moderador (no necesita ciudad). Aspecto de panel
// profesional (console.css, iconos de consoleIcons.js) y secciones por grupos: el resumen con la
// bandeja de lo pendiente (denuncias, buzón y posibles bots, que se resuelven allí mismo), los
// jugadores (tabla y ficha por pestañas, con una barra de acciones, el cuadro de sanciones y un cajón
// a la derecha para escribir), todo el chat, la moderación, el mapa, las estadísticas y el servidor.
// En el móvil, barra abajo y una cosa cada vez (sin el resumen).

// [id, icono, nombre, nombre corto (barra del móvil), grupo del menú]
const SECTIONS = [
  ['resumen', 'home', 'Resumen', 'Inicio', 'General'],
  ['jugadores', 'users', 'Jugadores', 'Jugadores', 'Comunidad'],
  ['chat', 'chat', 'Chat', 'Chat', 'Comunidad'],
  ['moderacion', 'shield', 'Moderación', 'Moderar', 'Comunidad'],
  ['mapa', 'map', 'Mapa', 'Mapa', 'Mundo'],
  ['estadisticas', 'chart', 'Estadísticas', 'Datos', 'Mundo'],
  ['servidor', 'server', 'Servidor', 'Servidor', 'Sistema'],
];
const FILTERS = [
  ['todos', 'Todos'],
  ['conectados', 'En línea'],
  ['avisados', 'Avisados'],
  ['vacaciones', 'Vacaciones'],
  ['sancionados', 'Sancionados'],
  ['sinciudad', 'Sin ciudad'],
];
const SORTS = [
  ['puntos', 'Puntos'],
  ['nombre', 'Nombre'],
  ['reciente', 'Última vez'],
  ['alta', 'Alta'],
];
const CHAT_FILTERS = [
  ['todo', 'Todos'],
  ['global', 'General'],
  ['alianzas', 'Alianzas'],
  ['gestas', 'Gestas'],
];
// [id, icono, nombre, contador de `info`]
const MOD_TABS = [
  ['denuncias', 'flag', 'Denuncias', 'reports'],
  ['buzon', 'inbox', 'Buzón', 'unread'],
  ['nombres', 'edit', 'Nombres', 'names'],
  ['bots', 'bot', 'Posibles bots', 'bots'],
  ['registro', 'clock', 'Registro', null],
];
// Las pestañas de la ficha (las de `city` solo si tiene ciudad)
const TABS = [
  ['resumen', 'Resumen', false],
  ['ciudad', 'Ciudad', true],
  ['ejercito', 'Ejército', true],
  ['actividad', 'Actividad', false],
  ['moderacion', 'Moderación', false],
];
const TILE_ICONS = { denuncias: 'flag', buzon: 'inbox', bots: 'bot', altas: 'users', online: 'eye' };
const KIND_ICONS = { report: 'flag', mail: 'inbox', name: 'edit', bot: 'bot' };
const KIND_NAMES = { report: 'Denuncia en el foro', mail: 'Buzón', bot: 'Posible bot' };
const KIND_TABS = { report: 'denuncias', mail: 'buzon', name: 'nombres', bot: 'bots' };
// De qué es cada nombre que no pasa el filtro
const NAME_TYPES = { jugador: 'Nombre de jugador', ciudad: 'Nombre de ciudad', alianza: 'Nombre de alianza', etiqueta: 'Etiqueta de alianza' };
// Las listas de palabras del filtro: [id, nombre, qué hace]
const WORD_LISTS = [
  ['prohibir', 'Prohibidas', 'El nombre se rechaza'],
  ['avisar', 'Dudosas', 'Pasa, pero sale en Pendiente'],
  ['permitir', 'Permitidas', 'Aunque el filtro no las quiera'],
];

const when = (t) => (t ? new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const ago = (t) => (t ? fmtAgo(t) : '—');
const coords = (c) => (c ? `[${c.join(':')}]` : '');
const WIDE = matchMedia('(min-width: 900px)');

/** Una tarjeta con su cabecera (icono, título y algo a la derecha) y su cuerpo. */
const card = (title, ic, body, { more = '', cls = '', flush = false } = {}) =>
  `<section class="cs-card ${cls}"><div class="cs-card-h">${icon(ic, 16)}<h4>${title}</h4>${more}</div>${flush ? body : `<div class="cs-card-b">${body}</div>`}</section>`;
/** Un hueco vacío con su icono y su explicación. */
const empty = (ic, title, text = '') => `<div class="cs-empty"><span class="cs-empty-ico">${icon(ic, 24)}</span><p><b>${title}</b></p>${text ? `<p class="small">${text}</p>` : ''}</div>`;
const row = (k, v) => `<div class="cs-row"><span>${k}</span><span>${v}</span></div>`;
const chip = (text, cls = '', ic = '') => `<span class="cs-chip ${cls}">${ic ? icon(ic, 14) : ''}${text}</span>`;
/** Un botón de la consola: `kind` es '' (secundario), 'primary', 'danger', 'danger-soft' o 'ghost'. */
const btn = (label, attrs, { ic = '', kind = '', sm = true, only = false } = {}) =>
  `<button type="button" class="cs-b${kind ? ` is-${kind}` : ''}${sm ? ' sm' : ''}${only ? ' icon' : ''}" ${attrs}>${ic ? icon(ic, 15) : ''}${label}</button>`;

export function startConsole() {
  document.body.classList.add('console-mode');
  document.getElementById('landing')?.remove();
  const c = new AdminConsole();
  c.mount();
  return c;
}

class AdminConsole {
  constructor() {
    this.section = WIDE.matches ? 'resumen' : 'jugadores';
    this.filter = 'todos';
    this.sort = 'puntos';
    this.query = '';
    this.players = [];
    this.selected = null;
    this.player = null;
    this.tab = 'resumen';
    this.chat = [];
    this.chatAfter = 0;
    this.chatFilter = 'todo';
    this.modTab = 'denuncias';
    this.info = null;
    this.pendingDrawer = null;
    this.inboxSeq = 0;
    this.words = null;
  }

  mount() {
    const id = universeId();
    const uniName = id ? id[0].toUpperCase() + id.slice(1) : '';
    // (el resumen, solo en el ordenador: en el móvil la barra de abajo sigue con sus seis secciones)
    let group = '';
    const side = SECTIONS.map(([sid, ic, name, , g]) => {
      const head = g !== group ? `<div class="cs-ngroup">${(group = g)}</div>` : '';
      return `${head}<button data-section="${sid}" title="${name}">${icon(ic)}<span class="cs-lbl">${name}</span><span class="cs-badge" data-badge="${sid}" hidden></span></button>`;
    }).join('');
    const bottom = SECTIONS.filter(([sid]) => sid !== 'resumen')
      .map(([sid, ic, name, abbr]) => `<button data-section="${sid}" title="${name}">${icon(ic, 20)}<span class="cs-lbl">${abbr}</span><span class="cs-badge" data-badge="${sid}" hidden></span></button>`)
      .join('');
    const root = document.createElement('div');
    root.id = 'console';
    root.innerHTML = `
      <aside class="cs-side">
        <div class="cs-brand"><img class="cs-brand-logo" src="/ui/logo-v2.webp" alt="Aegium" width="900" height="657" /><span class="cs-brand-sub">Consola de gestión${uniName ? ` · ${uniName}` : ''}</span></div>
        <nav class="cs-nav" aria-label="Secciones">${side}</nav>
        <div class="cs-who">
          <span class="cs-me"><span class="cs-me-av" data-me-av>·</span><span class="cs-me-txt"><b data-me>…</b><span>Moderador</span></span></span>
          <button class="cs-b is-ghost sm icon" data-action="universes" title="Cambiar de universo">${icon('globe', 16)}</button>
          <button class="cs-b is-ghost sm icon" data-action="logout" title="Salir">${icon('logout', 16)}</button>
        </div>
      </aside>
      <div class="cs-main">
        <header class="cs-top">
          <div class="cs-brand-sm"><img src="/ui/icono-v2.png" alt="Aegium" width="30" height="30" /></div>
          <h1 class="cs-title" data-title></h1>
          <div class="cs-status" data-status></div>
          <form class="cs-jump cs-search" data-form="jump" role="search">${icon('search', 16)}<input name="name" data-jump list="cs-jump-names" autocomplete="off" placeholder="Ir a la ficha de…" aria-label="Ir a la ficha de un jugador" /><span class="cs-kbd">/</span><datalist id="cs-jump-names"></datalist></form>
          <button class="cs-b is-ghost sm icon cs-top-sm" data-action="universes" title="Cambiar de universo">${icon('globe', 16)}</button>
          <button class="cs-b is-ghost sm icon cs-top-sm" data-action="logout" title="Salir">${icon('logout', 16)}</button>
        </header>
        <main class="cs-body" data-body></main>
      </div>
      <nav class="cs-bottom" aria-label="Secciones">${bottom}</nav>
      <div data-overlay></div>
      <div class="cs-toasts" data-toasts></div>
      <div id="modal" class="cs-modal" hidden></div>`;
    document.body.appendChild(root);
    this.root = root;
    this.body = root.querySelector('[data-body]');
    this.overlay = root.querySelector('[data-overlay]');
    this.modal = root.querySelector('#modal');
    root.addEventListener('click', (e) => this.#click(e));
    root.addEventListener('input', (e) => this.#input(e));
    root.addEventListener('change', (e) => this.#change(e));
    root.addEventListener('submit', (e) => this.#submit(e));
    addEventListener('keydown', (e) => this.#key(e));
    WIDE.addEventListener('change', () => {
      if (this.section === 'resumen' && !WIDE.matches) this.show('jugadores');
      else if (this.section === 'jugadores') this.#renderPlayers();
    });
    this.#refreshInfo();
    setInterval(() => this.#refreshInfo(), 30_000);
    setInterval(() => (this.section === 'chat' || this.section === 'resumen') && this.#fetchChat(), 4000);
    setInterval(() => (this.section === 'jugadores' || this.section === 'resumen') && this.#loadPlayers(), 60_000);
    this.#loadPlayers();
    this.show(this.section);
  }

  // ── Lo común ─────────────────────────────────────────────────────────────────

  toast(text, kind = 'info') {
    const box = this.root.querySelector('[data-toasts]');
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = richText(text);
    box.appendChild(el);
    setTimeout(() => el.remove(), 4500);
  }

  /** Una ventana encima (lo que abren /comandos, /abandonos…). */
  showModal(kind, html) {
    this.modalKind = kind;
    this.modal.innerHTML = html;
    this.modal.hidden = false;
  }

  closeModal() {
    this.modal.hidden = true;
    this.modal.innerHTML = '';
    this.modalKind = null;
  }

  /** Cierra el cajón o el cuadro de sanciones (sin hacer nada) y el menú «Más». */
  #closeOverlay() {
    this.overlay.innerHTML = '';
    this.#closeMenu();
  }

  #closeMenu() {
    this.body.querySelector('.cs-menu')?.remove();
    this.body.querySelector('[data-action="more"]')?.setAttribute('aria-expanded', 'false');
  }

  #key(e) {
    if (e.key === 'Escape') {
      if (this.overlay.innerHTML || this.body.querySelector('.cs-menu')) return this.#closeOverlay();
      return this.closeModal();
    }
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '');
    const covered = this.overlay.innerHTML || !this.modal.hidden || document.querySelector('.dialog');
    if (e.key === '/' && !typing && !covered && WIDE.matches) {
      e.preventDefault();
      this.root.querySelector('[data-jump]')?.focus();
    }
  }

  async #call(method, path, body) {
    try {
      return await api(method, path, body);
    } catch (err) {
      this.toast(err.message, 'error');
      return null;
    }
  }

  async #refreshInfo() {
    // (las denuncias del foro de la comunidad, del portal)
    const [info, board] = await Promise.all([this.#call('GET', '/api/admin/console'), universeId() ? api('GET', '/api/admin/reports').catch(() => null) : null]);
    if (!info) return;
    if (board) info.reports = board.reports.length;
    this.info = info;
    this.root.querySelector('[data-me]').textContent = info.name;
    this.root.querySelector('[data-me-av]').textContent = (info.name ?? '·').slice(0, 1).toUpperCase();
    const chips = [
      info.maintenance ? chip('Cerrado', 'bad', 'server') : chip('<span class="cs-dot"></span>Abierto', 'ok'),
      chip(`<b>${fmtNum(info.players)}</b> con ciudad · ${fmtNum(info.accounts)} cuentas`, '', 'users'),
      chip(`<span class="cs-dot live"></span><b>${fmtNum(info.online)}</b> en línea`),
      info.scheduledClose ? chip(`Cierre ${when(info.scheduledClose)}`, 'warn', 'clock') : '',
    ];
    this.root.querySelector('[data-status]').innerHTML = chips.join('');
    const pending = (info.reports ?? 0) + (info.unread ?? 0) + (info.names ?? 0) + (info.bots ?? 0);
    for (const b of this.root.querySelectorAll('[data-badge="moderacion"]')) {
      b.hidden = !pending;
      b.textContent = pending > 99 ? '99+' : String(pending);
    }
    if (this.section === 'servidor') this.#renderServer();
    if (this.section === 'moderacion') this.#paintModTabs();
    if (this.section === 'resumen') {
      this.#paintSummaryTop();
      this.#loadInbox();
    }
  }

  show(section) {
    this.section = section;
    this.#closeOverlay();
    if (section !== 'jugadores') this.pendingDrawer = null;
    for (const b of this.root.querySelectorAll('[data-section]')) b.setAttribute('aria-current', String(b.dataset.section === section));
    this.root.querySelector('[data-title]').textContent = SECTIONS.find(([id]) => id === section)?.[2] ?? '';
    this.body.scrollTop = 0;
    this.body.dataset.view = section;
    if (section === 'resumen') this.#renderSummary();
    else if (section === 'jugadores') {
      this.#renderPlayers();
      this.#loadPlayers();
      if (this.selected) this.#openPlayer(this.selected);
    } else if (section === 'mapa') this.#renderMap();
    else if (section === 'chat') {
      this.#renderChat();
      this.#fetchChat();
    } else if (section === 'moderacion') this.#renderModeration();
    else if (section === 'servidor') this.#renderServer(true);
    else if (section === 'estadisticas') this.#renderStats();
  }

  // ── Resumen (portada en el ordenador) ────────────────────────────────────────

  #renderSummary() {
    const h = new Date().getHours();
    const hello = h >= 6 && h < 14 ? 'Buenos días' : h >= 14 && h < 21 ? 'Buenas tardes' : 'Buenas noches';
    const uni = universeId();
    this.body.innerHTML = `<div class="cs-pad cs-summary">
      <div class="cs-hello"><h2>${hello}${this.info?.name ? `, ${escapeHtml(this.info.name)}` : ''}</h2><p>Lo que pasa ahora mismo en ${uni ? `el universo ${escapeHtml(uni[0].toUpperCase() + uni.slice(1))}` : 'el servidor'}.</p></div>
      <div class="cs-tiles" data-tiles></div>
      <div class="cs-sumgrid">
        <div class="cs-sumcol">
          ${card('Pendiente', 'inbox', '<div class="cs-inbox" data-inbox-list><div class="cs-allclear muted">Cargando…</div></div>', { flush: true, more: '<span class="muted small" data-inbox-n></span>' })}
          ${card('Chat reciente', 'chat', '<div data-sumchat><p class="muted small">Cargando…</p></div>', { cls: 'cs-sum-chat', more: `<button class="cs-link" data-section="chat">Abrir el chat ${icon('back', 14).replace('<svg', '<svg style="transform:scaleX(-1)"')}</button>` })}
        </div>
        <div class="cs-sumcol">
          <div data-state></div>
          ${card('Últimas acciones de moderación', 'clock', '<div data-sumlog><p class="muted small">Cargando…</p></div>', { more: '<button class="cs-link" data-goto="moderacion:registro">Ver todo</button>' })}
          ${card('Últimas altas', 'users', '<div data-signups></div>', { more: '<button class="cs-link" data-goto="jugadores:alta">Ver todas</button>' })}
        </div>
      </div>
    </div>`;
    this.#paintSummaryTop();
    this.#paintSignups();
    this.#loadSummaryLog();
    // (al entrar en la consola la pide #refreshInfo, cuando llega el estado)
    if (this.info) this.#loadInbox();
    this.#fetchChat().then(() => this.#paintSummaryChat());
    this.#paintSummaryChat();
  }

  /** Las cifras de arriba y el estado del juego (se repintan con cada refresco del estado). */
  #paintSummaryTop() {
    const tiles = this.body.querySelector('[data-tiles]');
    if (!tiles) return;
    tiles.innerHTML = summaryTiles(this.info, this.players)
      .map(
        (t) =>
          `<button class="cs-tile${t.alert ? ' alert' : ''}${t.n ? '' : ' calm'}${t.id === 'online' && t.n ? ' live' : ''}" data-goto="${t.goto}"><span class="cs-tile-top">${t.label}<span class="cs-tile-ico">${icon(TILE_ICONS[t.id], 16)}</span></span><b>${fmtNum(t.n)}</b></button>`,
      )
      .join('');
    const i = this.info;
    this.body.querySelector('[data-state]').innerHTML = card(
      'Estado del juego',
      'server',
      i
        ? `<div class="cs-state ${i.maintenance ? 'bad' : 'ok'}">${icon(i.maintenance ? 'ban' : 'check', 16)}${i.maintenance ? 'Cerrado por mantenimiento' : 'Abierto: los jugadores pueden entrar'}</div>
        ${i.maintenance ? `<p class="muted small cs-pre">${escapeHtml(i.maintenance)}</p>` : ''}
        ${i.scheduledClose ? row('Cierre programado', when(i.scheduledClose)) : ''}
        ${row('Con ciudad', `<b>${fmtNum(i.players)}</b>`)}${row('Cuentas', `<b>${fmtNum(i.accounts)}</b>`)}`
        : '<p class="muted small">Cargando…</p>',
      { more: '<button class="cs-link" data-section="servidor">Servidor</button>' },
    );
  }

  #paintSignups() {
    const box = this.body.querySelector('[data-signups]');
    if (!box) return;
    const list = recentSignups(this.players);
    box.innerHTML = list.length
      ? list.map((p) => `<div class="cs-row plain"><button class="cs-who-btn" data-player-open="${escapeHtml(p.name)}">${escapeHtml(p.name)}</button><span class="muted small">${p.city ? escapeHtml(p.city) : 'sin ciudad'} · ${ago(p.created)}</span></div>`).join('')
      : '<p class="muted small">Nadie todavía.</p>';
  }

  async #loadSummaryLog() {
    const [res, portal] = await Promise.all([this.#call('GET', '/api/admin/log'), universeId() ? api('GET', '/api/admin/portal-log').catch(() => null) : null]);
    const box = this.body.querySelector('[data-sumlog]');
    if (!res || !box || this.section !== 'resumen') return;
    const log = [...res.log, ...(portal?.log ?? [])].sort((a, b) => b.t - a.t).slice(0, 6);
    box.innerHTML = log.length
      ? `<ul class="cs-timeline">${log.map((l) => `<li><b>${escapeHtml(l.by)}</b> · ${escapeHtml(l.action)}${l.target ? ` · <button class="cs-who-btn" data-player-open="${escapeHtml(l.target)}">${escapeHtml(l.target)}</button>` : ''}<small>${when(l.t)}${l.detail ? ` · ${escapeHtml(l.detail)}` : ''}</small></li>`).join('')}</ul>`
      : '<p class="muted small">Aún no hay nada en el registro.</p>';
  }

  #paintSummaryChat() {
    const box = this.body.querySelector('[data-sumchat]');
    if (!box) return;
    const last = this.chat.slice(-8);
    box.innerHTML = last.length ? last.map((m) => this.#msgHtml(m, false)).join('') : '<p class="muted small">Aún no hay mensajes.</p>';
  }

  /** La bandeja de pendientes: denuncias, buzón sin leer, nombres y posibles bots, juntos y resolubles aquí. */
  async #loadInbox() {
    const box = this.body.querySelector('[data-inbox-list]');
    if (!box) return;
    const seq = ++this.inboxSeq;
    const get = (path) => api('GET', path).catch(() => null);
    const [reports, inbox, names, bots] = await Promise.all(['reports', 'inbox', 'names', 'bots'].map((p) => get(`/api/admin/${p}`)));
    const now = this.body.querySelector('[data-inbox-list]');
    if (!now || this.section !== 'resumen' || seq !== this.inboxSeq) return;
    if (!reports && !inbox && !names && !bots) {
      now.innerHTML = '<div class="cs-allclear">No se ha podido cargar. Se volverá a intentar en un momento.</div>';
      return;
    }
    const items = pendingItems({ reports: reports?.reports, mail: inbox?.mail, names: names?.names, bots: bots?.bots });
    const n = this.body.querySelector('[data-inbox-n]');
    if (n) n.textContent = items.length ? `${items.length} ${items.length === 1 ? 'cosa' : 'cosas'}` : '';
    const shown = items.slice(0, 8);
    now.innerHTML = items.length
      ? shown.map((it) => this.#itemHtml(it)).join('') +
        (items.length > shown.length ? `<div class="cs-allclear"><button class="cs-link" data-goto="moderacion:${KIND_TABS[items[shown.length].kind]}">Ver las ${items.length - shown.length} restantes en Moderación</button></div>` : '')
      : `<div class="cs-allclear"><span class="cs-item-ico">${icon('check', 18)}</span><span><b>Nada pendiente.</b><br /><span class="small">Sin denuncias, correos sin leer, nombres dudosos ni posibles bots.</span></span></div>`;
  }

  /** Una fila de la bandeja (y de las listas de Moderación): denuncia, correo, nombre o posible bot. */
  #itemHtml(it) {
    const who = (name) => `<button class="cs-who-btn" data-player-open="${escapeHtml(name ?? '')}">${escapeHtml(name ?? '')}</button>`;
    const ficha = (name) => btn('Ficha', `data-player-open="${escapeHtml(name ?? '')}"`, { kind: 'ghost', ic: 'users' });
    let head = '';
    let text = '';
    let actions = '';
    if (it.kind === 'report') {
      const ref = `data-thread="${it.thread}" data-post="${it.post}"`;
      head = `${who(it.author)} <span class="muted">en «${escapeHtml(it.title)}»</span>`;
      text = `${escapeHtml(it.text)}`;
      actions = `${btn('Borrar el mensaje', `data-report="delete" ${ref}`, { kind: 'danger-soft', ic: 'trash' })}${btn('Descartar', `data-report="dismiss" ${ref}`, { ic: 'check' })}${ficha(it.author)}<span class="muted small">${it.by.length} ${it.by.length === 1 ? 'denuncia' : 'denuncias'}: ${it.by.map(escapeHtml).join(', ')}</span>`;
    } else if (it.kind === 'mail') {
      head = `${who(it.from)} <span class="muted">· ${escapeHtml(it.subject)}</span>`;
      text = escapeHtml(it.text);
      actions = `${btn('Contestar', `data-reply="${escapeHtml(it.from)}" data-subject="${escapeHtml(it.subject)}"`, { kind: 'primary', ic: 'reply' })}${it.read ? '' : btn('Marcar leído', `data-inbox="read" data-id="${it.id}"`, { ic: 'check' })}${btn('', `data-inbox="delete" data-id="${it.id}" title="Borrar" aria-label="Borrar"`, { kind: 'ghost', ic: 'trash', only: true })}${ficha(it.from)}`;
    } else if (it.kind === 'name') {
      const bad = it.level === 'prohibido';
      const ref = `data-type="${it.type}" data-id="${it.id}" data-old="${escapeHtml(it.name)}"`;
      head = `<b class="notranslate">${escapeHtml(it.name)}</b> ${chip(bad ? 'Prohibido' : 'Dudoso', bad ? 'bad' : 'warn')}`;
      text = it.type === 'jugador' ? '' : `${it.type === 'ciudad' ? 'La ciudad es de' : 'La alianza la fundó'} ${who(it.player)}`;
      actions = `${btn('Cambiar nombre', `data-name-op="rename" ${ref}`, { kind: 'danger-soft', ic: 'edit' })}${btn('Dejarlo', `data-name-op="keep" ${ref}`, { ic: 'check' })}${ficha(it.player)}`;
    } else {
      head = who(it.name);
      text = escapeHtml((it.why ?? []).join(' · '));
      actions = ficha(it.name);
    }
    return `<div class="cs-item${it.kind === 'mail' && it.read ? ' read' : ''}" data-kind="${it.kind}">
      <span class="cs-item-ico">${icon(KIND_ICONS[it.kind], 17)}</span>
      <div class="cs-item-main"><div class="cs-item-head"><span class="cs-item-kind">${it.kind === 'name' ? NAME_TYPES[it.type] : KIND_NAMES[it.kind]}</span>${head}</div>${text ? `<p class="cs-item-text">${text}</p>` : ''}<div class="cs-actions">${actions}</div></div>
      <span class="cs-item-when">${it.t ? ago(it.t) : ''}</span>
    </div>`;
  }

  // ── Jugadores ────────────────────────────────────────────────────────────────

  async #loadPlayers() {
    const res = await this.#call('GET', '/api/admin/players');
    if (!res) return;
    this.players = res.players;
    const names = this.root.querySelector('#cs-jump-names');
    if (names) names.innerHTML = this.players.map((p) => `<option value="${escapeHtml(p.name)}">`).join('');
    if (this.section === 'jugadores') this.#paintList();
    if (this.section === 'resumen') {
      this.#paintSignups();
      this.#paintSummaryTop();
    }
  }

  #visiblePlayers() {
    const q = this.query.trim().toLowerCase();
    const list = this.players.filter((p) => {
      if (q && !`${p.name} ${p.city ?? ''} ${p.alliance ?? ''}`.toLowerCase().includes(q)) return false;
      switch (this.filter) {
        case 'conectados': return p.online;
        case 'avisados': return p.warned;
        case 'vacaciones': return p.vacation;
        case 'sancionados': return p.banned || p.muted;
        case 'sinciudad': return !p.city;
        default: return true;
      }
    });
    const by = {
      puntos: (a, b) => b.score - a.score,
      nombre: (a, b) => a.name.localeCompare(b.name),
      reciente: (a, b) => (b.online - a.online) || b.lastSeen - a.lastSeen,
      alta: (a, b) => b.created - a.created,
    }[this.sort];
    return list.sort(by);
  }

  /** La sección de jugadores: en el ordenador, la tabla y la ficha lado a lado; en el móvil, una u otra. */
  #renderPlayers() {
    const wide = WIDE.matches;
    const th = ([id, name]) => (id ? `<button class="cs-th${this.sort === id ? ' on' : ''}" data-sort-col="${id}">${name}${this.sort === id ? icon('chevron', 12) : ''}</button>` : `<span class="cs-th">${name}</span>`);
    this.body.innerHTML = `<div class="cs-split${this.selected && !wide ? ' detail' : ''}">
      <div class="cs-listpane">
        <div class="cs-bar">
          <label class="cs-search">${icon('search', 16)}<input type="search" data-search placeholder="Buscar jugador, ciudad o alianza…" value="${escapeHtml(this.query)}" /></label>
          <select data-sort title="Ordenar" aria-label="Ordenar">${SORTS.map(([id, name]) => `<option value="${id}"${this.sort === id ? ' selected' : ''}>${name}</option>`).join('')}</select>
        </div>
        <div class="cs-filters"><div class="cs-seg">${FILTERS.map(([id, name]) => `<button class="${this.filter === id ? 'on' : ''}" data-filter="${id}">${name}</button>`).join('')}</div></div>
        <div class="cs-count" data-count></div>
        <div class="cs-thead" aria-hidden="true">${[['nombre', 'Jugador'], [null, 'Ciudad'], [null, 'Alianza'], ['puntos', 'Puntos'], ['reciente', 'Última vez']].map(th).join('')}</div>
        <div class="cs-list" data-list></div>
      </div>
      <div class="cs-detail" data-detail>${this.player && this.selected ? this.#playerHtml(this.player) : this.#noPlayer()}</div>
    </div>`;
    this.#paintList();
    if (this.player && this.selected && this.#tabOf(this.player) === 'moderacion') this.#loadPlayerLog();
  }

  #noPlayer() {
    return empty('users', 'Elige un jugador', 'Su ficha sale aquí, con todas las herramientas. También puedes buscarlo arriba (tecla /).');
  }

  #paintList() {
    const box = this.body.querySelector('[data-list]');
    if (!box) return;
    const list = this.#visiblePlayers();
    const flag = (ic, cls, title) => `<span class="cs-flag ${cls}" title="${title}">${icon(ic, 12)}</span>`;
    const flags = (p) =>
      [
        p.admin ? flag('shield', 'acc', 'Moderador') : '',
        p.banned ? flag('ban', 'bad', 'Suspendido') : '',
        p.muted ? flag('mute', 'bad', 'Silenciado') : '',
        p.vacation ? flag('clock', '', 'De vacaciones') : '',
        p.warned ? flag('mail', 'warn', 'Avisado de abandono') : '',
        p.abandoned ? flag('door', 'warn', 'Ciudad abandonada') : '',
      ].join('');
    box.innerHTML =
      list
        .map((p) => {
          const f = flags(p);
          return `<button class="cs-prow${p.name === this.selected ? ' on' : ''}" data-player="${escapeHtml(p.name)}">
            <span class="cs-pav">${p.online ? '<i class="cs-dot"></i>' : ''}${escapeHtml(p.name.slice(0, 1).toUpperCase())}</span>
            <span class="cs-pmain"><b>${escapeHtml(p.name)}</b>${f ? `<span class="cs-flags">${f}</span>` : ''}
              <span class="cs-psub">${p.city ? `${escapeHtml(p.city)} ${coords(p.coords)}` : 'sin ciudad'}${p.alliance ? ` · [${escapeHtml(p.alliance)}]` : ''}</span></span>
            <span class="cs-pcol cs-pcity">${p.city ? `${escapeHtml(p.city)} <span class="muted">${coords(p.coords)}</span>` : '<span class="muted">—</span>'}</span>
            <span class="cs-pcol cs-pally">${p.alliance ? `[${escapeHtml(p.alliance)}]` : '<span class="muted">—</span>'}</span>
            <span class="cs-pside"><b>${fmtNum(p.score)}</b><span>${p.online ? 'en línea' : ago(p.lastSeen)}</span></span>
            <span class="cs-pcol cs-pseen${p.online ? ' ok' : ''}">${p.online ? 'En línea' : ago(p.lastSeen)}</span>
          </button>`;
        })
        .join('') || empty('search', 'Nadie con esos filtros', 'Prueba con otro filtro o búsqueda.');
    this.body.querySelector('[data-count]').textContent = `${list.length} de ${this.players.length} cuentas`;
  }

  async #openPlayer(name) {
    if (this.selected !== name) this.#closeOverlay();
    if (this.pendingDrawer && this.pendingDrawer.name !== name) this.pendingDrawer = null;
    this.selected = name;
    if (this.section !== 'jugadores') return this.show('jugadores');
    if (!WIDE.matches) this.body.querySelector('.cs-split')?.classList.add('detail');
    for (const r of this.body.querySelectorAll('[data-player]')) r.classList.toggle('on', r.dataset.player === name);
    const detail = this.body.querySelector('[data-detail]');
    if (detail && this.player?.name !== name) detail.innerHTML = `<div class="cs-empty"><p class="muted">Cargando la ficha de ${escapeHtml(name)}…</p></div>`;
    const p = await this.#call('GET', `/api/admin/player?name=${encodeURIComponent(name)}`);
    if (!p && this.pendingDrawer?.name === name) this.pendingDrawer = null;
    if (!p || this.selected !== name || this.section !== 'jugadores') return;
    // (si es el mismo jugador, tras una acción: se queda donde estaba)
    const same = this.player?.name === p.name;
    this.player = p;
    const box = this.body.querySelector('[data-detail]');
    if (box) {
      const keep = same ? box.scrollTop : 0;
      box.innerHTML = this.#playerHtml(p);
      box.scrollTop = keep;
      if (this.#tabOf(p) === 'moderacion') this.#loadPlayerLog();
    }
    // (desde «Contestar» en el buzón: el cajón del mensaje, con el asunto puesto)
    if (this.pendingDrawer?.name === name) {
      const { kind, subject } = this.pendingDrawer;
      this.pendingDrawer = null;
      this.#drawer(kind);
      const subj = this.overlay.querySelector('[name="subject"]');
      if (subj && subject) subj.value = subject;
    }
  }

  #closePlayer() {
    this.#closeOverlay();
    this.selected = null;
    this.player = null;
    this.body.querySelector('.cs-split')?.classList.remove('detail');
    const box = this.body.querySelector('[data-detail]');
    if (box) box.innerHTML = this.#noPlayer();
    for (const r of this.body.querySelectorAll('[data-player].on')) r.classList.remove('on');
  }

  /** Las pestañas que tiene la ficha de este jugador (sin ciudad, ni Ciudad ni Ejército). */
  #tabsFor(p) {
    return TABS.filter(([, , city]) => !city || p.city);
  }

  /** La pestaña que se ve: la elegida si este jugador la tiene; si no, Resumen (sin olvidar la elegida). */
  #tabOf(p) {
    return this.#tabsFor(p).some(([id]) => id === this.tab) ? this.tab : 'resumen';
  }

  #playerHtml(p) {
    const c = p.city;
    const tabs = this.#tabsFor(p);
    const tab = this.#tabOf(p);
    const chips = [
      p.admin ? chip('Moderador', 'info', 'shield') : '',
      p.banned ? chip(`Suspendido${p.banned.reason ? `: ${escapeHtml(p.banned.reason)}` : ''}`, 'bad', 'ban') : '',
      p.mutedUntil ? chip(`Silenciado hasta ${when(p.mutedUntil)}`, 'bad', 'mute') : '',
      c?.vacation ? chip('De vacaciones', 'info', 'clock') : '',
      c?.warned ? chip(`Avisado de abandono el ${when(c.warned)}`, 'warn', 'mail') : '',
      p.bot ? `<span class="cs-chip warn" title="${escapeHtml(p.bot.join(' · '))}">${icon('bot', 14)}Posible bot</span>` : '',
      c?.protected ? chip('Novato', '', 'shield') : '',
    ].filter(Boolean);
    const sub = c
      ? `${escapeHtml(c.name)} <span class="muted">${coords(c.coords)}</span> · <b>${fmtNum(c.score)}</b> puntos${c.alliance ? ` · [${escapeHtml(c.alliance.tag)}] ${escapeHtml(c.alliance.name)}` : ''}`
      : 'Sin ciudad';
    const online = p.online ? chip('<span class="cs-dot"></span>En línea', 'ok') : `<span class="muted small">Última vez ${ago(p.lastSeen)}</span>`;
    return `<div class="cs-dhead">
        <div class="cs-back">${btn('Jugadores', 'data-action="back"', { kind: 'ghost', ic: 'back' })}</div>
        <div class="cs-ident" data-name="${escapeHtml(p.name)}">
          <div class="cs-avatar" style="${c?.banner?.color ? `background:${escapeHtml(c.banner.color)}` : ''}">${escapeHtml(c?.banner?.emblem ?? p.name.slice(0, 1).toUpperCase())}</div>
          <div class="cs-ident-txt"><h2>${escapeHtml(p.name)} ${online}</h2>
            <div class="cs-ident-sub">${sub}</div>
            <div class="muted small">Alta el ${when(p.created)}${p.email ? ` · ${escapeHtml(p.email)}` : ''}</div>
          </div>
        </div>
        <div class="cs-chips">${chips.join('')}</div>
        <div class="cs-toolbar">
          ${c ? btn('Mensaje', 'data-drawer="message"', { ic: 'mail' }) : ''}
          ${btn('Nota', 'data-drawer="note"', { ic: 'note' })}
          ${c ? btn('Recursos', 'data-drawer="give"', { ic: 'gift' }) : ''}
          <span class="cs-menuwrap">${btn(`Más ${icon('chevron', 14)}`, 'data-action="more" aria-haspopup="menu" aria-expanded="false"', { ic: 'more' })}</span>
          <span class="cs-sep"></span>
          ${btn('Sancionar', 'data-action="sanction"', { kind: 'danger', ic: 'ban' })}
        </div>
        <nav class="cs-tabs" role="tablist">${tabs.map(([id, name]) => `<button role="tab" class="${tab === id ? 'on' : ''}" aria-selected="${tab === id}" data-tab="${id}">${name}${id === 'moderacion' && (p.note || p.bot) ? `<span class="cs-n">${(p.note ? 1 : 0) + (p.bot ? 1 : 0)}</span>` : ''}</button>`).join('')}</nav>
      </div>
      <div class="cs-tabbody" data-tabbody>${this.#tabHtml(p)}</div>`;
  }

  /** Lo de dentro de la pestaña elegida de la ficha. */
  #tabHtml(p) {
    const c = p.city;
    const tags = (entries, dict) =>
      entries
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([id, n]) => `<span class="cs-tag">${resIcons(dict[id]?.icon ?? '')} ${dict[id]?.name ?? id} <b>${n}</b></span>`)
        .join('');
    const none = '<p class="muted small">Ninguna.</p>';
    const note = p.note
      ? card('Nota de la moderación', 'note', `<p>${escapeHtml(p.note.text)}</p><p class="muted small">${escapeHtml(p.note.by)} · ${when(p.note.t)}</p>`, { cls: 'cs-note cs-wide', more: btn('Editar', 'data-drawer="note"', { kind: 'ghost', ic: 'edit' }) })
      : '';
    const chat = p.chat?.length
      ? p.chat.slice().reverse().map((m) => `<div class="cs-row plain"><span>${escapeHtml(m.text)}</span><span class="muted small cs-nowrap">${when(m.t)}</span></div>`).join('')
      : '<p class="muted small">No ha escrito nada en el chat últimamente.</p>';
    switch (this.#tabOf(p)) {
      case 'ciudad':
        return `<div class="cs-dgrid">
          ${card('Edificios', 'home', `<div class="cs-tags">${tags(Object.entries(c.buildings), BUILDINGS)}</div>`, { cls: 'cs-wide' })}
          ${card('Tecnologías', 'chart', (() => { const t = tags(Object.entries(c.research), RESEARCH); return t ? `<div class="cs-tags">${t}</div>` : none; })(), { cls: 'cs-wide' })}
          ${card('Colonias', 'flag', c.colonies.length ? c.colonies.map((col) => row(escapeHtml(col.name), `${RESOURCES[col.specialty]?.icon ?? ''} nivel ${col.level}${col.raided ? ` · <span class="bad">parada hasta ${when(col.raided)}</span>` : ''}`)).join('') : none)}
          ${card('Reliquias', 'gift', c.relics.length ? `<div class="cs-tags">${c.relics.map((r) => `<span class="cs-tag">${RELICS[r.id]?.icon ?? ''} ${RELICS[r.id]?.name ?? r.id}${r.equipped ? ' ✓' : ''}</span>`).join('')}</div>` : none)}
        </div>`;
      case 'ejercito': {
        const missions = c.missions.length
          ? c.missions.map((m) => row(`${MISSION_TYPES[m.type]?.icon ?? '⛵'} ${MISSION_TYPES[m.type]?.name ?? m.type} → ${escapeHtml(String(m.targetName ?? ''))}`, `${unitList(m.units)}<br><span class="muted small">${m.phase ?? ''} · ${when(m.phase === 'vuelta' ? m.back : m.arrive)}</span>`)).join('')
          : '<p class="muted small">Ninguna en el mar.</p>';
        return `<div class="cs-dgrid">
          ${card('En casa', 'shield', `${row('Tropas y barcos', Object.keys(c.units).length ? unitList(c.units) : '<span class="muted">nadie</span>')}${Object.keys(c.sheltered).length ? row('En el refugio', unitList(c.sheltered)) : ''}${c.hero ? row('Almirante', `nivel ${c.hero.level}`) : ''}`)}
          ${card('Flotas en el mar', 'ship', missions)}
        </div>`;
      }
      case 'actividad': {
        const st = c?.stats ?? {};
        const reports = c?.reports?.length ? c.reports.map((r) => row(escapeHtml(r.title ?? r.kind), `<span class="muted small cs-nowrap">${when(r.t)}</span>`)).join('') : '<p class="muted small">Ninguno.</p>';
        return `<div class="cs-dgrid">
          ${c ? card('Lo que ha hecho', 'chart', [row('Victorias', fmtNum(st.victories ?? 0)), row('Enemigos abatidos', fmtNum(st.kills ?? 0)), row('Botín', fmtNum(st.loot ?? 0)), row('Victorias contra jugadores', fmtNum(st.pvpWins ?? 0)), row('Ciudades conquistadas', fmtNum(st.conquests ?? 0)), row('Recursos invertidos', fmtNum(st.spent ?? 0))].join('')) : ''}
          ${card('Lo último que ha escrito', 'chat', chat)}
          ${c ? card('Últimos informes', 'note', reports) : ''}
        </div>`;
      }
      case 'moderacion':
        return `<div class="cs-dgrid">
          ${note || card('Nota de la moderación', 'note', `<p class="muted small">Sin nota. Solo la ven los moderadores.</p><div class="cs-actions">${btn('Escribir una nota', 'data-drawer="note"', { ic: 'edit' })}</div>`, { cls: 'cs-wide' })}
          ${p.bot ? card('Señales de bot', 'bot', `<ul class="cs-ul">${p.bot.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul>`) : ''}
          ${card('Historial de moderación', 'clock', '<div data-plog><p class="muted small">Cargando…</p></div>', { cls: p.bot ? '' : 'cs-wide' })}
        </div>`;
    }
    // Resumen
    if (!c) return `<div class="cs-dgrid">${card('Sin ciudad', 'home', '<p class="muted">Aún no la ha fundado (o la perdió). Desde aquí puedes dejarle una nota o sancionarlo.</p>', { cls: 'cs-wide' })}${note}</div>`;
    const busy = [
      c.queue ? chip(`${BUILDINGS[c.queue.id]?.name ?? c.queue.id} → ${c.queue.level} · ${when(c.queue.end)}`, '', 'home') : '',
      c.researchQueue ? chip(`${RESEARCH[c.researchQueue.id]?.name ?? c.researchQueue.id} → ${c.researchQueue.level} · ${when(c.researchQueue.end)}`, '', 'chart') : '',
      c.blockade ? chip(`Bloqueado por ${escapeHtml(c.blockade)}`, 'bad', 'ship') : '',
      c.occupied ? chip(`Ocupado por ${escapeHtml(c.occupied)}`, 'bad', 'flag') : '',
    ].filter(Boolean);
    const res = RESOURCE_KEYS.map((r) => {
      const n = c.production[r] ?? 0;
      return `<div class="cs-res"><span class="cs-res-top">${RESOURCES[r].icon} ${RESOURCES[r].name}</span><b>${fmtNum(c.resources[r] ?? 0)}</b><small class="${n < 0 ? 'bad' : 'ok'}">${n < 0 ? '' : '+'}${fmtNum(n)}/h</small></div>`;
    }).join('');
    const kpi = (k, v) => `<div class="cs-kpi"><span>${k}</span><b>${v}</b></div>`;
    const army = Object.values(c.units).reduce((a, n) => a + n, 0);
    return `<div class="cs-dgrid">
      <div class="cs-kpis cs-wide">${kpi('Puntos', fmtNum(c.score))}${kpi('Tropas y barcos', fmtNum(army))}${kpi('Flotas en el mar', fmtNum(c.missions.length))}${kpi('Colonias', fmtNum(c.colonies.length))}${kpi('Favor', `${fmtNum(c.favor)}${c.god ? ` <span class="muted small">${GODS[c.god]?.icon ?? ''} ${GODS[c.god]?.name ?? c.god}</span>` : ''}`)}</div>
      ${busy.length ? card('En marcha', 'clock', `<div class="cs-busy">${busy.join('')}</div>`, { cls: 'cs-wide' }) : ''}
      ${note}
      ${card('Recursos', 'gift', `<div class="cs-resgrid">${res}</div><div style="margin-top:10px">${row('Almacén', fmtNum(c.capacity))}</div>`, { cls: 'cs-wide', more: btn('Dar o quitar', 'data-drawer="give"', { kind: 'ghost', ic: 'plus' }) })}
    </div>`;
  }

  /** El historial de moderación del jugador (pestaña Moderación): lo del registro dirigido a él. */
  async #loadPlayerLog() {
    const name = this.player?.name;
    const [res, portal] = await Promise.all([this.#call('GET', '/api/admin/log'), universeId() ? api('GET', '/api/admin/portal-log').catch(() => null) : null]);
    const box = this.body.querySelector('[data-plog]');
    if (!box || this.player?.name !== name || this.#tabOf(this.player) !== 'moderacion') return;
    if (!res) {
      box.innerHTML = '<p class="muted small">No se ha podido cargar el registro.</p>';
      return;
    }
    const log = playerLog([...res.log, ...(portal?.log ?? [])], name);
    box.innerHTML = log.length
      ? `<ul class="cs-timeline">${log.map((l) => `<li><b>${escapeHtml(l.action)}</b> <span class="muted">por ${escapeHtml(l.by)}</span><small>${when(l.t)}${l.detail ? ` · ${escapeHtml(l.detail)}` : ''}</small></li>`).join('')}</ul>`
      : '<p class="muted small">Ninguna acción de moderación sobre este jugador.</p>';
  }

  #showTab(tab) {
    this.tab = tab;
    this.#closeMenu();
    for (const b of this.body.querySelectorAll('[data-tab]')) {
      b.classList.toggle('on', b.dataset.tab === tab);
      b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    }
    const box = this.body.querySelector('[data-tabbody]');
    if (box && this.player) box.innerHTML = this.#tabHtml(this.player);
    if (tab === 'moderacion') this.#loadPlayerLog();
  }

  /** El menú «Más» de la ficha. */
  #toggleMenu(anchor) {
    if (this.body.querySelector('.cs-menu')) return this.#closeMenu();
    const p = this.player;
    if (!p) return;
    const c = p.city;
    const item = (label, ic, attrs, cls = '') => `<button type="button" role="menuitem" class="${cls}" ${attrs}>${icon(ic, 16)}${label}</button>`;
    const menu = document.createElement('div');
    menu.className = 'cs-menu';
    menu.setAttribute('role', 'menu');
    menu.innerHTML = [
      c ? `<a role="menuitem" href="?ver=${encodeURIComponent(p.name)}" target="_blank" rel="noopener">${icon('eye', 16)}Ver su ciudad en 3D</a>` : '',
      item('Contraseña temporal', 'key', 'data-mod="reset"'),
      item('Cambiar el nombre', 'edit', 'data-mod="rename"'),
      c ? `<hr />${item('Mandar piratas', 'flag', 'data-mod="piratas"')}${item('Mandar un visitante', 'ship', 'data-mod="visitante"')}` : '',
      '<hr />',
      item('Echar (cerrar sesiones)', 'door', 'data-mod="kick"', 'is-danger'),
    ].join('');
    anchor.closest('.cs-menuwrap').appendChild(menu);
    anchor.setAttribute('aria-expanded', 'true');
  }

  /** El cuadro de sanciones: silencios, quitar el silencio, echar y suspender o readmitir. */
  #sanction() {
    const p = this.player;
    if (!p) return;
    this.#closeMenu();
    const opt = (title, text, ic, attrs, cls = '') => `<button type="button" class="cs-opt ${cls}" ${attrs}><span class="cs-opt-ico">${icon(ic, 18)}</span><span><b>${title}</b><span>${text}</span></span></button>`;
    this.overlay.innerHTML = `<div class="cs-scrim" data-action="close-overlay"></div>
      <div class="cs-dialog" role="dialog" aria-modal="true" aria-labelledby="cs-sanction-h">
        <div class="cs-dialog-h">${icon('ban', 18)}<h3 id="cs-sanction-h">Sancionar a ${escapeHtml(p.name)}</h3>${btn('', 'data-action="close-overlay" title="Cerrar" aria-label="Cerrar"', { kind: 'ghost', ic: 'close', only: true })}</div>
        <div class="cs-dialog-b">
          <p>Cada sanción queda apuntada en el registro de moderación.</p>
          <h5 class="cs-lab">Silenciar en el chat y el foro</h5>
          <div class="cs-optrow" style="margin:8px 0 16px">${btn('1 hora', 'data-mod="mute" data-minutes="60"', { ic: 'mute', sm: false })}${btn('24 horas', 'data-mod="mute" data-minutes="1440"', { ic: 'mute', sm: false })}${btn('7 días', 'data-mod="mute" data-minutes="10080"', { ic: 'mute', sm: false })}</div>
          <div class="cs-optlist">
            ${p.mutedUntil ? opt('Quitar el silencio', `Silenciado hasta ${when(p.mutedUntil)}`, 'check', 'data-mod="mute" data-minutes="0"') : ''}
            ${opt('Echar', 'Cierra todas sus sesiones: tendrá que volver a entrar.', 'door', 'data-mod="kick"')}
            ${p.banned ? opt('Readmitir', `Suspendido${p.banned.reason ? `: ${escapeHtml(p.banned.reason)}` : ''}. Podrá volver a entrar.`, 'check', 'data-mod="unban"') : opt('Suspender la cuenta', 'No podrá entrar hasta que lo readmitas. Se te pedirá el motivo.', 'ban', 'data-mod="ban"', 'is-danger')}
          </div>
        </div>
      </div>`;
    this.overlay.querySelector('.cs-b, .cs-opt')?.focus();
  }

  /** El cajón de la derecha con un formulario: mensaje, recursos o nota. */
  #drawer(kind) {
    const p = this.player;
    if (!p) return;
    this.#closeMenu();
    const name = escapeHtml(p.name);
    const head = { message: ['mail', `Mensaje para ${name}`], give: ['gift', `Recursos de ${name}`], note: ['note', `Nota sobre ${name}`] }[kind];
    if (!head) return;
    let body = '';
    let ok = '';
    if (kind === 'message') {
      body = `<p class="muted small">Le llega al correo del juego, de tu parte. Puede contestarte; si no tienes ciudad, la respuesta va al buzón de moderación.</p>
        <label class="cs-field">Asunto<input name="subject" maxlength="70" placeholder="Asunto" /></label>
        <label class="cs-field">Mensaje<textarea name="text" rows="9" maxlength="2000" required placeholder="Escribe el mensaje para ${name}"></textarea></label>`;
      ok = `${icon('mail', 15)}Enviar`;
    } else if (kind === 'give') {
      body = `<p class="muted small">Cantidades positivas para dar y negativas para quitar. Si le das algo, le llega un aviso con el motivo.</p>
        <div class="cs-givegrid">${RESOURCE_KEYS.map((r) => `<label class="cs-field"><span>${RESOURCES[r].icon} ${RESOURCES[r].name} <span class="muted">· tiene ${fmtNum(p.city?.resources?.[r] ?? 0)}</span></span><input name="${r}" type="number" step="1" placeholder="0" /></label>`).join('')}</div>
        <label class="cs-field">Motivo<input name="note" maxlength="120" placeholder="Lo verá: «una compensación por…»" /></label>`;
      ok = `${icon('check', 15)}Aplicar`;
    } else {
      body = `<p class="muted small">Solo la ven los moderadores. Déjala vacía para borrarla.</p>
        <label class="cs-field">Nota<textarea name="text" rows="9" maxlength="1000" placeholder="Por ejemplo: avisado el 12/12 por insultar en el chat">${escapeHtml(p.note?.text ?? '')}</textarea></label>`;
      ok = `${icon('check', 15)}Guardar la nota`;
    }
    this.overlay.innerHTML = `<div class="cs-scrim" data-action="close-overlay"></div>
      <aside class="cs-drawer" role="dialog" aria-modal="true" aria-label="${head[1]}">
        <form data-form="${kind}">
          <div class="cs-drawer-h">${icon(head[0], 18)}<h3>${head[1]}</h3>${btn('', 'data-action="close-overlay" title="Cerrar" aria-label="Cerrar"', { kind: 'ghost', ic: 'close', only: true })}</div>
          <div class="cs-drawer-b stack">${body}</div>
          <div class="cs-drawer-f"><button type="button" class="cs-b" data-action="close-overlay">Cancelar</button><button class="cs-b is-primary">${ok}</button></div>
        </form>
      </aside>`;
    this.overlay.querySelector('input, textarea')?.focus();
  }

  async #moderate(op, name, minutes) {
    if (!name) return;
    this.#closeOverlay();
    const body = { name };
    if (op === 'ban') {
      const reason = (await askPrompt(`¿Por qué suspendes a ${name}?`, { title: 'Suspender la cuenta', icon: '🚫', ok: 'Suspender' })) ?? '';
      if (!reason) return;
      body.reason = reason;
    } else if (op === 'mute') body.minutes = Number(minutes);
    else if (op === 'kick') {
      if (!(await askConfirm(`¿Echar a ${name}? Se cerrarán todas sus sesiones y tendrá que volver a entrar.`, { title: 'Echar', icon: '🚪', ok: 'Echar', danger: true }))) return;
    } else if (op === 'rename') {
      const next = (await askPrompt(`Nuevo nombre para ${name} (entrará con él, o con su correo, y su misma contraseña):`, { title: 'Cambiar nombre', icon: '✏️', value: name, ok: 'Cambiar' }))?.trim();
      if (!next || next === name) return;
      const res = await this.#call('POST', '/api/admin/rename', { name, next });
      if (res) {
        this.toast(`✏️ ${name} ahora se llama ${res.name ?? next}`, 'success');
        this.#loadPlayers();
        this.#openPlayer(res.name ?? next);
      }
      return;
    } else if (op === 'reset') {
      if (!(await askConfirm(`¿Dar a ${name} una contraseña temporal? La suya dejará de valer.`, { title: 'Contraseña temporal', icon: '🔑', ok: 'Darla', danger: true }))) return;
      const res = await this.#call('POST', '/api/admin/reset', { name });
      if (res) await askPrompt(`Contraseña temporal de ${name}: pásasela y que la cambie al entrar.`, { title: 'Contraseña temporal', icon: '🔑', value: res.password, readOnly: true, ok: 'Hecho', cancel: null });
      return;
    } else if (op === 'piratas' || op === 'visitante') {
      if (!(await askConfirm(op === 'piratas' ? `¿Mandar un asalto pirata contra ${name}?` : `¿Mandar un visitante al puerto de ${name}?`, { title: op === 'piratas' ? 'Piratas' : 'Visitante', icon: op === 'piratas' ? '🏴‍☠️' : '🐫', ok: 'Mandar' }))) return;
      const res = await this.#call('POST', '/api/admin/event', { kind: op, arg: name });
      if (res) this.toast(res.text, 'success');
      return;
    }
    const res = await this.#call('POST', `/api/admin/${op}`, body);
    if (res) {
      const done = { kick: `🚪 ${name}: sesiones cerradas`, ban: `⛔ ${name} suspendido`, unban: `✅ ${name} readmitido`, mute: Number(minutes) ? `🔇 ${name} silenciado` : `🔈 ${name} ya puede escribir` };
      this.toast(done[op] ?? 'Hecho', 'success');
      this.#loadPlayers();
      this.#openPlayer(name);
    }
  }

  // ── Mapa ─────────────────────────────────────────────────────────────────────

  #renderMap() {
    this.body.innerHTML = '<div class="cs-map" data-mapbox></div>';
    const box = this.body.querySelector('[data-mapbox]');
    // (el mapa del mundo del juego, con una partida de mentira: sin ciudad propia ni flotas)
    const game = {
      userId: -1,
      fetchMap: () => api('GET', '/api/admin/map'),
      researchLevel: () => 1,
      missions: [],
      incoming: [],
      state: { colonies: [], buildings: {}, research: {}, relics: [] },
      world: { island: () => null },
    };
    const host = {
      game,
      modal: box,
      modalKind: null,
      showModal: (kind, html) => {
        host.modalKind = kind;
        if (this.section === 'mapa') box.innerHTML = html;
      },
      toast: (t, k) => this.toast(t, k),
    };
    this.map = new WorldMap(host, { admin: true });
    this.map.open();
  }

  // ── Chat ─────────────────────────────────────────────────────────────────────

  #renderChat() {
    this.body.innerHTML = `<div class="cs-chat">
      <div><div class="cs-seg">${CHAT_FILTERS.map(([id, name]) => `<button class="${this.chatFilter === id ? 'on' : ''}" data-chat-filter="${id}">${name}</button>`).join('')}</div></div>
      <div class="cs-log" data-log></div>
      <form class="cs-say" data-form="say">
        <input name="text" maxlength="300" autocomplete="off" placeholder="Escribe en el general o un comando (/comandos)" aria-label="Mensaje o comando" />
        <button class="cs-b is-primary">${icon('chat', 15)}Enviar</button>
      </form>
    </div>`;
    this.#paintChat(true);
  }

  async #fetchChat() {
    const res = await this.#call('GET', `/api/admin/chat?after=${this.chatAfter}`);
    if (!res?.messages?.length) return;
    this.chat = [...this.chat, ...res.messages].slice(-400);
    this.chatAfter = Math.max(this.chatAfter, ...res.messages.map((m) => m.id));
    if (this.section === 'chat') this.#paintChat(false);
    if (this.section === 'resumen') this.#paintSummaryChat();
  }

  /** Un mensaje del chat (con el botón de borrar en la sección Chat). */
  #msgHtml(m, del) {
    const time = new Date(m.t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    const ch = m.channel && m.channel !== 'global' ? `<span class="cs-ch ${m.channel.startsWith('a:') ? 'ally' : 'feat'}">${escapeHtml(m.label ?? '')}</span>` : '';
    const who = m.system ? '' : `<button class="cs-who-btn" data-player-open="${escapeHtml(m.name ?? '')}">${escapeHtml(m.name ?? '')}</button>${m.title ? ` <span class="muted small">${escapeHtml(m.title)}</span>` : ''} `;
    return `<div class="cs-msg${m.system ? ' system' : ''}"><time>${time}</time><div class="cs-mtext">${ch}${who}<span>${richText(m.text)}</span></div>${del ? `<button class="cs-del" data-delete="${m.id}" title="Borrar el mensaje" aria-label="Borrar el mensaje">${icon('trash', 14)}</button>` : ''}</div>`;
  }

  #paintChat(force) {
    const log = this.body.querySelector('[data-log]');
    if (!log) return;
    const near = force || log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    const pass = (m) =>
      this.chatFilter === 'todo' || (this.chatFilter === 'global' && m.channel === 'global') || (this.chatFilter === 'alianzas' && m.channel.startsWith('a:')) || (this.chatFilter === 'gestas' && m.channel.startsWith('f:'));
    let day = '';
    log.innerHTML =
      this.chat
        .filter(pass)
        .map((m) => {
          const d = new Date(m.t).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
          const sep = d !== day ? `<div class="cs-day">${(day = d)}</div>` : '';
          return sep + this.#msgHtml(m, true);
        })
        .join('') || empty('chat', 'Aún no hay mensajes');
    if (near) log.scrollTop = log.scrollHeight;
  }

  // ── Moderación ──────────────────────────────────────────────────────────────

  #paintModTabs() {
    const box = this.body.querySelector('[data-modtabs]');
    if (!box) return;
    box.innerHTML = MOD_TABS.map(([id, ic, name, key]) => {
      const n = key ? (this.info?.[key] ?? 0) : 0;
      return `<button class="${this.modTab === id ? 'on' : ''}" data-mod-tab="${id}">${icon(ic, 15)}${name}${n ? `<span class="cs-n">${n > 99 ? '99+' : n}</span>` : ''}</button>`;
    }).join('');
  }

  async #renderModeration() {
    this.body.innerHTML = `<div class="cs-pad"><div class="cs-seg" data-modtabs></div><div data-modbox style="margin-top:16px"><p class="muted">Cargando…</p></div></div>`;
    this.#paintModTabs();
    const box = this.body.querySelector('[data-modbox]');
    const tab = this.modTab;
    let html = '';
    const list = (items) => `<section class="cs-card"><div class="cs-inbox">${items.map((it) => this.#itemHtml(it)).join('')}</div></section>`;
    if (tab === 'denuncias') {
      const res = await this.#call('GET', '/api/admin/reports');
      if (!res) return;
      html = res.reports.length ? list(res.reports.map((r) => ({ ...r, kind: 'report' }))) : empty('check', 'No hay denuncias pendientes', 'Cuando alguien denuncie un mensaje del foro, saldrá aquí.');
    } else if (tab === 'buzon') {
      const res = await this.#call('GET', '/api/admin/inbox');
      if (!res) return;
      const mail = res.mail.length ? list(res.mail.map((m) => ({ ...m, kind: 'mail' }))) : empty('inbox', 'El buzón está vacío', 'Aquí llegan las respuestas de los jugadores a los mensajes de la moderación.');
      const bugs = res.bugs.length
        ? res.bugs.map((b) => `<details class="cs-card"><summary><b>#${b.id}</b> ${escapeHtml(b.user)} · ${escapeHtml(b.text.slice(0, 80))} <span class="muted small">${when(b.t)}</span></summary><div class="cs-card-b"><p class="cs-pre">${escapeHtml(b.text)}</p><p class="muted small cs-pre">${escapeHtml(Object.entries(b.context ?? {}).map(([k, v]) => `${k}: ${v}`).join('\n'))}</p></div></details>`).join('')
        : '<p class="muted">Nadie ha avisado de ningún fallo.</p>';
      html = `${mail}<h3 class="cs-h3">${icon('alert', 16)}Fallos que han avisado los jugadores</h3><div class="cs-stackc">${bugs}</div>`;
    } else if (tab === 'nombres') {
      const res = await this.#call('GET', '/api/admin/names');
      if (!res) return;
      html = res.names.length
        ? `<p class="muted small" style="margin:0 0 12px">Los que el filtro no deja poner (de antes de que existiera) y los dudosos. «Dejarlo» vale mientras no cambie. Las palabras se ajustan en Servidor.</p>${list(res.names.map((n) => ({ ...n, kind: 'name' })))}`
        : empty('check', 'Ningún nombre que revisar', 'Los nombres malsonantes se rechazan solos; los dudosos saldrán aquí.');
    } else if (tab === 'bots') {
      const res = await this.#call('GET', '/api/admin/bots');
      if (!res) return;
      html = res.bots.length
        ? `<p class="muted small" style="margin:0 0 12px">Se les pide una comprobación de vez en cuando y sus acciones van más despacio. Revisa su ficha antes de sancionar.</p>${list(res.bots.map((b) => ({ ...b, kind: 'bot' })))}`
        : empty('bot', 'Nadie parece un programa', 'Los jugadores con señales de bot saldrán aquí.');
    } else if (tab === 'registro') {
      // (lo de este universo y lo del portal: suspensiones, nombres, contraseñas…)
      const [res, portal] = await Promise.all([this.#call('GET', '/api/admin/log'), universeId() ? api('GET', '/api/admin/portal-log').catch(() => null) : null]);
      if (!res) return;
      if (portal) res.log = [...res.log, ...portal.log].sort((a, b) => b.t - a.t);
      html = res.log.length
        ? `<section class="cs-card cs-scrollx"><table class="cs-table"><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>A quién</th><th>Detalle</th></tr></thead><tbody>${res.log.map((l) => `<tr><td class="muted small cs-nowrap">${when(l.t)}</td><td>${escapeHtml(l.by)}</td><td>${escapeHtml(l.action)}</td><td>${l.target ? `<button class="cs-who-btn" data-player-open="${escapeHtml(l.target)}">${escapeHtml(l.target)}</button>` : ''}</td><td class="muted small">${escapeHtml(l.detail ?? '')}</td></tr>`).join('')}</tbody></table></section>`
        : empty('clock', 'El registro está vacío', 'Cada acción de moderación (sanciones, recursos, mensajes, eventos, anuncios…) se apunta aquí.');
    }
    if (this.section === 'moderacion' && this.modTab === tab) box.innerHTML = html;
  }

  // ── Servidor ─────────────────────────────────────────────────────────────────

  #renderServer(force = false) {
    const typing = this.body.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (typing && !force) return; // (no se repinta mientras escribes)
    const i = this.info;
    const seasons = Object.entries(WORLD_EVENTS).map(([k, e]) => `<option value="${k}">${e.icon} ${e.name}</option>`).join('');
    const themes = Object.entries(FEAT_THEMES).map(([k, t]) => `<option value="${k}">${t.icon} ${t.name ?? k}</option>`).join('');
    const visitors = Object.entries(VISITORS).map(([k, v]) => `<option value="${k}">${v.icon} ${v.name ?? k}</option>`).join('');
    // (los avisos por correo: el vigente a la vista y los antiguos plegados)
    const mailRow = ([k, name]) => `<div class="cs-row plain"><span>${name}</span><span class="cs-nowrap">${btn('Prueba', `data-mail="${k}" data-test="1"`)} ${btn('Enviar a todos', `data-mail="${k}"`, { kind: 'danger-soft', ic: 'mail' })}</span></div>`;
    const [current, ...older] = [['aplazamiento', 'Aplazamiento de la reapertura del 21 de diciembre'], ['cierre', 'Cierre por mantenimiento (viernes 11)'], ['reapertura', 'Reapertura de octubre'], ['retraso', 'Retraso de la reapertura de octubre']];
    const inline = (form, label, fields) => `<form data-form="${form}" class="cs-inline"><span class="cs-lab">${label}</span><span class="cs-inline-f">${fields}</span></form>`;
    this.body.innerHTML = `<div class="cs-pad cs-server">
      <div class="cs-col">
        ${card(
          'Mantenimiento',
          'server',
          `<div class="cs-state ${i?.maintenance ? 'bad' : 'ok'}">${icon(i?.maintenance ? 'ban' : 'check', 16)}${i?.maintenance ? 'Cerrado' : 'Abierto: los jugadores pueden entrar'}</div>
          ${i?.maintenance ? `<p class="muted small cs-pre">${escapeHtml(i.maintenance)}</p>` : ''}
          ${i?.scheduledClose ? row('Cierre programado', when(i.scheduledClose)) : ''}
          <form data-form="maintenance" class="stack" style="margin-top:10px">
            ${i?.maintenance ? '' : '<textarea name="text" rows="3" maxlength="300" placeholder="Aviso que verán en la portada (opcional)"></textarea>'}
            <div>${i?.maintenance ? `<button class="cs-b is-primary" name="op" value="off">${icon('check', 15)}Abrir el juego</button>` : `<button class="cs-b is-danger" name="op" value="on">${icon('ban', 15)}Cerrar el juego</button>`}</div>
          </form>`,
        )}
        ${card('Anuncio para todos', 'alert', `<form data-form="broadcast" class="stack"><textarea name="text" rows="3" maxlength="300" required placeholder="Lo verán todos en el chat, resaltado"></textarea><div><button class="cs-b is-primary">Publicar</button></div></form>`)}
        ${card('Correos a todos', 'mail', `<p class="muted small" style="margin:0 0 6px">«Prueba» te llega solo a ti; «Enviar a todos», a todas las cuentas (no se repite en 12 h).</p>${mailRow(current)}<details class="cs-older"><summary>Avisos anteriores (${older.length})</summary>${older.map(mailRow).join('')}</details>`)}
      </div>
      <div class="cs-col">
        ${card(
          'Eventos',
          'globe',
          `${inline('season', 'Temporada', `<select name="id" aria-label="Temporada">${seasons}</select><input name="hours" type="number" min="0.1" max="72" step="0.5" value="6" title="Horas" aria-label="Horas" /><button class="cs-b sm">Empezar</button><button class="cs-b sm is-ghost" name="off" value="1">Terminar</button>`)}
          ${inline('feat', 'Gesta', `<select name="theme" aria-label="Tema">${themes}</select><input name="site" placeholder="Continente (opcional)" /><input name="minutes" type="number" min="1" placeholder="Min. presagios" /><button class="cs-b sm">Lanzar</button>`)}
          ${inline('horde', 'Horda', `<input name="site" placeholder="Continente (opcional)" /><button class="cs-b sm">Lanzar</button>`)}
          ${inline('visit', 'Visita', `<input name="name" required placeholder="Jugador" list="cs-names" /><select name="kind" aria-label="Tipo"><option value="piratas">🏴‍☠️ Piratas</option>${visitors}</select><button class="cs-b sm">Mandar</button>`)}
          <datalist id="cs-names">${this.players.map((p) => `<option value="${escapeHtml(p.name)}">`).join('')}</datalist>
          <div class="cs-actions">${btn('Despertar al Kraken', 'data-event="kraken"', { ic: 'alert' })}${btn('Terminar la competición semanal', 'data-event="competicion"', { ic: 'flag' })}</div>`,
        )}
        ${card(
          'Filtro de nombres',
          'edit',
          `<p class="muted small" style="margin:0 0 10px">Ya rechaza los insultos y obscenidades más comunes en español e inglés, en nombres de jugador, ciudad y alianza. Aquí añades las tuyas; con asteriscos (*palabra*) vale también dentro de otra.</p>
          ${inline('word', 'Añadir', `<input name="word" required minlength="3" maxlength="32" placeholder="Palabra" aria-label="Palabra" autocomplete="off" /><select name="list" aria-label="Lista">${WORD_LISTS.map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select><button class="cs-b sm">Añadir</button>`)}
          <div data-words><p class="muted small">Cargando…</p></div>`,
        )}
        ${card('Abandonos', 'door', `<p class="muted small" style="margin:0 0 10px">Las ciudades que antes pasarán a ser macedonias si sus dueños no vuelven, con el día y la hora.</p>${btn('Ver la lista', 'data-action="abandons"', { ic: 'eye' })}`)}
      </div>
      <details class="cs-card cs-wide" style="grid-column:1/-1"><summary class="cs-h3" style="margin:0">${icon('chat', 16)}Comandos del chat</summary><div class="cs-card-b">${adminCommandRows().map(([c, t]) => `<div class="cs-cmd"><span>${c}</span><span>${t}</span></div>`).join('')}</div></details>
    </div>`;
    // (al repintar, las que ya se conocen; al entrar, se piden)
    this.#loadWords(force ? null : this.words);
  }

  #renderStats() {
    this.body.innerHTML = '<div class="cs-stats"></div>';
    const box = this.body.querySelector('.cs-stats');
    // (las estadísticas de siempre, pintadas aquí en vez de en una ventana)
    const host = {
      modal: box,
      modalKind: 'stats',
      showModal: (kind, html) => {
        if (this.section === 'estadisticas') box.innerHTML = html;
      },
      toast: (t, k) => this.toast(t, k),
    };
    openStats(host);
  }

  async #event(kind, arg = '') {
    const res = await this.#call('POST', '/api/admin/event', { kind, arg });
    if (res?.text) this.toast(res.text, 'success');
    return res;
  }

  /** Un nombre de la lista del filtro: se cambia (el del jugador, en su cuenta) o se da por bueno. */
  async #nameOp({ nameOp: op, type, id, old }) {
    let next = null;
    if (op === 'rename') {
      const what = { jugador: `Nuevo nombre para ${old} (entrará con él, o con su correo, y su misma contraseña):`, ciudad: `Nuevo nombre para la ciudad ${old}:`, alianza: `Nuevo nombre para la alianza ${old}:`, etiqueta: `Nueva etiqueta en lugar de ${old}:` }[type];
      next = (await askPrompt(what, { title: 'Cambiar nombre', icon: '✏️', value: old, ok: 'Cambiar' }))?.trim();
      if (!next || next === old) return;
    }
    const res =
      op === 'rename' && type === 'jugador'
        ? await this.#call('POST', '/api/admin/rename', { name: old, next })
        : await this.#call('POST', '/api/admin/names', { op, type, id: Number(id), next });
    if (res) this.toast(op === 'keep' ? `✓ ${old} se queda como está` : `✏️ ${old} ahora es ${res.name}`, 'success');
    if (res && op === 'rename') {
      // (el nombre de una cuenta lo cambia el portal: el universo tarda un momento en enterarse)
      if (type === 'jugador') await new Promise((r) => setTimeout(r, 700));
      this.#loadPlayers();
    }
    return this.#afterResolve();
  }

  /** La tarjeta del filtro de nombres: las palabras de los moderadores, por listas. */
  async #loadWords(words = null) {
    words ??= await this.#call('GET', '/api/admin/words');
    const box = this.body.querySelector('[data-words]');
    if (!box || !words) return;
    this.words = words;
    box.innerHTML = WORD_LISTS.map(([id, name, what]) => {
      const tags = words[id].map((w) => `<button type="button" class="cs-word notranslate" data-word="${escapeHtml(w)}" data-list="${id}" title="Quitar" aria-label="Quitar ${escapeHtml(w)}">${escapeHtml(w)}${icon('close', 12)}</button>`).join('');
      return `<div class="cs-words"><div><b>${name}</b> <span class="muted small">${what}</span></div><div class="cs-wordlist">${tags || '<span class="muted small">Ninguna añadida</span>'}</div></div>`;
    }).join('');
  }

  async #setWord(list, word, on) {
    const res = await this.#call('POST', '/api/admin/words', { list, word, on });
    if (!res) return false;
    this.toast(on ? '✓ Palabra añadida' : '✓ Palabra quitada', 'success');
    this.#loadWords(res);
    return true;
  }

  /** Tras resolver algo de la bandeja o de Moderación: se vuelve a pedir lo que se ve. */
  #afterResolve() {
    // (en el Resumen, #refreshInfo ya vuelve a pedir la bandeja)
    this.#refreshInfo();
    if (this.section === 'moderacion') this.#renderModeration();
  }

  // ── Eventos de la página ────────────────────────────────────────────────────

  async #click(e) {
    const t = e.target;
    if (t === this.modal || t.closest('#modal [data-action="close-modal"]')) return this.closeModal();
    if (t.closest('[data-action="close-overlay"]')) return this.#closeOverlay();
    // (un clic fuera del menú «Más» lo cierra, y también el enlace de dentro, después de abrirse)
    if (!t.closest('.cs-menuwrap')) this.#closeMenu();
    if (t.closest('.cs-menu a')) return setTimeout(() => this.#closeMenu());
    const go = t.closest('[data-goto]')?.dataset.goto;
    if (go) {
      const [where, what] = go.split(':');
      if (where === 'moderacion') this.modTab = what;
      else if (what === 'alta') {
        this.sort = 'alta';
        this.filter = 'todos';
      } else if (what === 'conectados') this.filter = 'conectados';
      return this.show(where);
    }
    const section = t.closest('[data-section]')?.dataset.section;
    if (section) {
      if (section === 'jugadores' && this.section === 'jugadores' && !WIDE.matches) this.#closePlayer();
      return this.show(section);
    }
    if (t.closest('[data-action="logout"]')) {
      setToken(null);
      location.href = location.pathname;
      return;
    }
    if (t.closest('[data-action="universes"]')) return goUniverse(null);
    if (t.closest('[data-action="back"]')) return this.#closePlayer();
    const more = t.closest('[data-action="more"]');
    if (more) return this.#toggleMenu(more);
    if (t.closest('[data-action="sanction"]')) return this.#sanction();
    const tab = t.closest('[data-tab]')?.dataset.tab;
    if (tab) return this.#showTab(tab);
    const drawer = t.closest('[data-drawer]')?.dataset.drawer;
    if (drawer) return this.#drawer(drawer);
    const col = t.closest('[data-sort-col]')?.dataset.sortCol;
    if (col) {
      this.sort = col;
      return this.#renderPlayers();
    }
    const filter = t.closest('[data-filter]')?.dataset.filter;
    if (filter) {
      this.filter = filter;
      for (const b of this.body.querySelectorAll('[data-filter]')) b.classList.toggle('on', b.dataset.filter === filter);
      return this.#paintList();
    }
    const player = t.closest('[data-player]')?.dataset.player;
    if (player) return this.#openPlayer(player);
    // (desde el chat, la moderación o el mapa: la ficha de ese jugador)
    const open = t.closest('[data-player-open], [data-action="admin-player"]');
    if (open) {
      const name = open.dataset.playerOpen ?? open.dataset.name;
      if (!name) return;
      if (this.section === 'jugadores') return this.#openPlayer(name);
      this.selected = name;
      this.player = null;
      return this.show('jugadores');
    }
    const mod = t.closest('[data-mod]');
    if (mod) {
      this.#closeMenu();
      return this.#moderate(mod.dataset.mod, this.player?.name ?? this.body.querySelector('.cs-ident')?.dataset.name, mod.dataset.minutes);
    }
    const cf = t.closest('[data-chat-filter]')?.dataset.chatFilter;
    if (cf) {
      this.chatFilter = cf;
      return this.#renderChat();
    }
    const mt = t.closest('[data-mod-tab]')?.dataset.modTab;
    if (mt) {
      this.modTab = mt;
      return this.#renderModeration();
    }
    const del = t.closest('[data-delete]')?.dataset.delete;
    if (del) {
      if (await this.#call('POST', '/api/admin/delete-chat', { id: Number(del) })) {
        this.chat = this.chat.filter((m) => m.id !== Number(del));
        this.#paintChat(false);
      }
      return;
    }
    const rep = t.closest('[data-report]');
    if (rep) {
      if (rep.dataset.report === 'delete' && !(await askConfirm('¿Borrar este mensaje del foro?', { title: 'Borrar', icon: '🗑️', ok: 'Borrar', danger: true }))) return;
      const ok = await this.#call('POST', '/api/admin/report', { thread: Number(rep.dataset.thread), post: Number(rep.dataset.post), op: rep.dataset.report });
      if (ok) this.toast(rep.dataset.report === 'delete' ? '🗑️ Mensaje borrado' : '✓ Denuncia descartada', 'success');
      // (también si falló: puede que otro moderador ya la resolviera)
      return this.#afterResolve();
    }
    const nm = t.closest('[data-name-op]');
    if (nm) return this.#nameOp(nm.dataset);
    const wd = t.closest('[data-word]');
    if (wd) return this.#setWord(wd.dataset.list, wd.dataset.word, false);
    const ib = t.closest('button[data-inbox]');
    if (ib) {
      if (ib.dataset.inbox === 'delete' && !(await askConfirm('¿Borrar este mensaje del buzón?', { title: 'Borrar', icon: '🗑️', ok: 'Borrar', danger: true }))) return;
      await this.#call('POST', '/api/admin/inbox', { id: Number(ib.dataset.id), op: ib.dataset.inbox });
      return this.#afterResolve();
    }
    const reply = t.closest('[data-reply]');
    if (reply) {
      this.pendingDrawer = { kind: 'message', name: reply.dataset.reply, subject: `Re: ${reply.dataset.subject.replace(/^🛠️\s*/, '')}`.slice(0, 70) };
      this.selected = reply.dataset.reply;
      this.player = null;
      if (this.section === 'jugadores') return this.#openPlayer(this.selected);
      return this.show('jugadores');
    }
    const ev = t.closest('[data-event]')?.dataset.event;
    if (ev) {
      if (ev === 'competicion' && !(await askConfirm('¿Terminar ya la competición semanal y repartir los premios?', { title: 'Competición', icon: '🏅', ok: 'Terminarla' }))) return;
      return this.#event(ev);
    }
    const mail = t.closest('[data-mail]');
    if (mail) {
      const test = !!mail.dataset.test;
      if (!test && !(await askConfirm('¿Mandar este correo a TODAS las cuentas? No se puede deshacer.', { title: 'Correo a todos', icon: '✉️', ok: 'Mandarlo', danger: true }))) return;
      const res = await this.#call('POST', '/api/admin/mail-all', { kind: mail.dataset.mail, test });
      if (res) this.toast(`✉️ Mandado a ${res.sent} de ${res.total}${res.failed.length ? ` · falló con ${res.failed.join(', ')}` : ''}`, res.failed.length ? 'error' : 'success');
      return;
    }
    if (t.closest('[data-action="abandons"]')) {
      const res = await this.#call('POST', '/api/admin/event', { kind: 'abandonos' });
      if (res) this.showModal('admin-abandon', abandonForecastHtml(res));
    }
  }

  #input(e) {
    if (e.target.matches('[data-search]')) {
      this.query = e.target.value;
      this.#paintList();
    }
  }

  #change(e) {
    if (e.target.matches('[data-sort]')) {
      this.sort = e.target.value;
      const q = this.body.querySelector('[data-search]');
      const focus = document.activeElement === q;
      this.#renderPlayers();
      if (focus) this.body.querySelector('[data-search]')?.focus();
    }
  }

  async #submit(e) {
    const form = e.target.closest('form[data-form]');
    if (!form) return;
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form, e.submitter));
    const name = this.player?.name;
    switch (form.dataset.form) {
      case 'jump': {
        const q = String(data.name ?? '').trim().toLowerCase();
        if (!q) return;
        const p = this.players.find((x) => x.name.toLowerCase() === q) ?? this.players.find((x) => x.name.toLowerCase().startsWith(q));
        if (!p) return this.toast(`No hay nadie llamado «${data.name}».`, 'error');
        form.reset();
        form.querySelector('input')?.blur();
        if (this.section === 'jugadores') return this.#openPlayer(p.name);
        this.selected = p.name;
        this.player = null;
        return this.show('jugadores');
      }
      case 'say': {
        const input = form.querySelector('input');
        const text = input.value.trim();
        if (!text) return;
        input.value = '';
        try {
          const ui = { toast: (t, k) => this.toast(t, k), show: (kind, html) => this.showModal(kind, html) };
          if (!(text.startsWith('/') && (await adminCommand(text, ui)))) await api('POST', '/api/admin/chat', { text });
          await this.#fetchChat();
        } catch (err) {
          input.value = text;
          this.toast(err.message, 'error');
        }
        return;
      }
      case 'message': {
        if (await this.#call('POST', '/api/admin/message', { name, subject: data.subject, text: data.text })) {
          this.toast(`✉️ Mensaje enviado a ${name}`, 'success');
          this.#closeOverlay();
        }
        return;
      }
      case 'give': {
        const bag = Object.fromEntries(RESOURCE_KEYS.map((r) => [r, Math.trunc(Number(data[r]) || 0)]).filter(([, n]) => n));
        if (!Object.keys(bag).length) return this.toast('Indica alguna cantidad.', 'error');
        const list = Object.entries(bag).map(([r, n]) => `${n > 0 ? '+' : ''}${fmtNum(n)} ${RESOURCES[r].name.toLowerCase()}`).join(', ');
        if (!(await askConfirm(`¿Aplicar a ${name}: ${list}?`, { title: 'Recursos', icon: '🎁', ok: 'Aplicar' }))) return;
        if (await this.#call('POST', '/api/admin/give', { name, bag, note: data.note })) {
          this.toast(`🎁 ${name}: ${list}`, 'success');
          this.#closeOverlay();
          this.#openPlayer(name);
        }
        return;
      }
      case 'note': {
        if (await this.#call('POST', '/api/admin/note', { name, text: data.text })) {
          this.toast('📝 Nota guardada', 'success');
          this.#closeOverlay();
          this.#openPlayer(name);
        }
        return;
      }
      case 'maintenance': {
        const on = data.op === 'on';
        if (on && !(await askConfirm('¿Cerrar el juego? Echará a todos los jugadores conectados.', { title: 'Mantenimiento', icon: '🛠️', ok: 'Cerrar', danger: true }))) return;
        if (!on && !(await askConfirm('¿Abrir el juego a todos los jugadores?', { title: 'Mantenimiento', icon: '✅', ok: 'Abrir' }))) return;
        const res = await this.#call('POST', '/api/admin/maintenance', { on, text: data.text ?? '' });
        if (res) this.toast(res.maintenance ? '🛠️ Juego cerrado por mantenimiento' : '✅ Juego abierto otra vez', 'success');
        document.activeElement?.blur();
        await this.#refreshInfo();
        return this.#renderServer(true);
      }
      case 'broadcast': {
        if (await this.#call('POST', '/api/admin/broadcast', { text: data.text })) this.toast('📢 Anuncio publicado', 'success');
        form.reset();
        return;
      }
      case 'season':
        return this.#event('temporada', data.off ? 'off' : `${data.id} ${data.hours}`);
      case 'feat': {
        const res = await this.#call('POST', '/api/admin/feat', { site: [data.theme, data.site].filter(Boolean).join(' ') || undefined, omenMinutes: Number(data.minutes) || undefined });
        if (res) this.toast(`🌋 Gesta en ${res.name}: ${res.players} ${res.players === 1 ? 'imperio convocado' : 'imperios convocados'}`, 'success');
        return;
      }
      case 'word': {
        if (await this.#setWord(data.list, data.word, true)) form.reset();
        return;
      }
      case 'horde':
        return this.#event('horda', data.site ?? '');
      case 'visit':
        return this.#event(data.kind === 'piratas' ? 'piratas' : 'visitante', data.kind === 'piratas' ? data.name : `${data.kind} ${data.name}`);
    }
  }
}
