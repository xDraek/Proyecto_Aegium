import { BUILDINGS, FEAT_THEMES, GODS, MISSION_TYPES, RELICS, RESEARCH, RESOURCES, RESOURCE_KEYS, VISITORS, WORLD_EVENTS } from '../game/data.js';
import { api, setToken } from '../net/api.js';
import { goUniverse, universeId } from '../net/universe.js';
import { abandonForecastHtml, adminCommand, adminCommandRows } from './adminCommands.js';
import { recentSignups, summaryTiles } from './consoleSummary.js';
import { askConfirm, askPrompt } from './dialog.js';
import { escapeHtml, fmtAgo, fmtNum, resIcons, richText, unitList } from './format.js';
import { openStats } from './stats.js';
import { WorldMap } from './worldMap.js';

// La consola de gestión: lo que ve la cuenta de un moderador (no necesita ciudad). Secciones: los
// jugadores (lista y ficha, con su ciudad en 3D y todas las herramientas), el mapa de todo el
// servidor, todo el chat (también el de alianzas y gestas, con los comandos), la moderación
// (denuncias del foro, buzón, sospechosos de bot y el registro de lo que hace cada moderador), el
// servidor (mantenimiento, anuncios, eventos, correos) y las estadísticas. En el ordenador, menú a
// la izquierda, un resumen de portada (lo que pide atención), el buscador arriba y los jugadores en
// tabla junto a la ficha; en el móvil, barra abajo y una cosa cada vez (sin el resumen).

// (con su nombre corto, para la barra de abajo del móvil)
const SECTIONS = [
  ['resumen', '🏠', 'Resumen', 'Resumen'],
  ['jugadores', '👥', 'Jugadores', 'Jugadores'],
  ['mapa', '🌍', 'Mapa', 'Mapa'],
  ['chat', '💬', 'Chat', 'Chat'],
  ['moderacion', '🛡️', 'Moderación', 'Moderar'],
  ['servidor', '🛠️', 'Servidor', 'Servidor'],
  ['estadisticas', '📊', 'Estadísticas', 'Datos'],
];
const FILTERS = [
  ['todos', 'Todos'],
  ['conectados', '🟢 Conectados'],
  ['avisados', '✉️ Avisados'],
  ['vacaciones', '🏖️ Vacaciones'],
  ['sancionados', '⛔ Sancionados'],
  ['sinciudad', '🏚️ Sin ciudad'],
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
const MOD_TABS = [
  ['denuncias', '🚩 Denuncias'],
  ['buzon', '📥 Buzón'],
  ['bots', '🤖 Posibles bots'],
  ['registro', '📜 Registro'],
];

const when = (t) => (t ? new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const ago = (t) => (t ? fmtAgo(t) : '—');
const coords = (c) => (c ? `[${c.join(':')}]` : '');
const WIDE = matchMedia('(min-width: 900px)');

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
    this.chat = [];
    this.chatAfter = 0;
    this.chatFilter = 'todo';
    this.modTab = 'denuncias';
    this.info = null;
  }

  mount() {
    // (el resumen, solo en el ordenador: en el móvil la barra de abajo sigue con sus seis secciones)
    const nav = (short) => SECTIONS.filter(([id]) => !short || id !== 'resumen').map(([id, icon, name, abbr]) => `<button data-section="${id}" title="${name}"><span class="cs-ico">${icon}</span><span class="cs-lbl">${short ? abbr : name}</span><span class="cs-badge" data-badge="${id}" hidden></span></button>`).join('');
    const id = universeId();
    const uniName = id ? id[0].toUpperCase() + id.slice(1) : '';
    const root = document.createElement('div');
    root.id = 'console';
    root.innerHTML = `
      <aside class="cs-side">
        <div class="cs-brand"><b>Aegium</b><span>Consola de gestión${uniName ? ` · 🌌 ${uniName}` : ''}</span></div>
        <nav class="cs-nav" aria-label="Secciones">${nav(false)}</nav>
        <div class="cs-who"><span data-me></span><button class="ghost small" data-action="universes" title="Cambiar de universo">🌌</button><button class="ghost small" data-action="logout">Salir</button></div>
      </aside>
      <div class="cs-main">
        <header class="cs-top">
          <div class="cs-brand cs-brand-sm"><b>Aegium</b><span>${uniName ? `🌌 ${uniName}` : 'Gestión'}</span></div>
          <div class="cs-status" data-status></div>
          <form class="cs-jump" data-form="jump" role="search"><input name="name" data-jump list="cs-jump-names" autocomplete="off" placeholder="🔎 Ir a la ficha de…" /><datalist id="cs-jump-names"></datalist></form>
          <button class="ghost small cs-logout-sm" data-action="universes" title="Cambiar de universo">🌌</button>
          <button class="ghost small cs-logout-sm" data-action="logout">Salir</button>
        </header>
        <main class="cs-body" data-body></main>
      </div>
      <nav class="cs-bottom" aria-label="Secciones">${nav(true)}</nav>
      <div class="cs-toasts" data-toasts></div>
      <div id="modal" class="cs-modal" hidden></div>`;
    document.body.appendChild(root);
    this.root = root;
    this.body = root.querySelector('[data-body]');
    this.modal = root.querySelector('#modal');
    root.addEventListener('click', (e) => this.#click(e));
    root.addEventListener('input', (e) => this.#input(e));
    root.addEventListener('change', (e) => this.#change(e));
    root.addEventListener('submit', (e) => this.#submit(e));
    addEventListener('keydown', (e) => e.key === 'Escape' && this.closeModal());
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
    this.root.querySelector('[data-me]').textContent = `👤 ${info.name}`;
    const chips = [
      info.maintenance ? '<span class="cs-chip bad">🛠️ Cerrado</span>' : '<span class="cs-chip ok">✅ Abierto</span>',
      `<span class="cs-chip" title="Con ciudad · cuentas">👥 ${fmtNum(info.players)} · ${fmtNum(info.accounts)}</span>`,
      `<span class="cs-chip">🟢 ${fmtNum(info.online)} en línea</span>`,
      info.scheduledClose ? `<span class="cs-chip">⏰ Cierre ${when(info.scheduledClose)}</span>` : '',
    ];
    this.root.querySelector('[data-status]').innerHTML = chips.join('');
    const pending = (info.reports ?? 0) + (info.unread ?? 0) + (info.bots ?? 0);
    for (const b of this.root.querySelectorAll('[data-badge="moderacion"]')) {
      b.hidden = !pending;
      b.textContent = pending > 99 ? '99+' : String(pending);
    }
    if (this.section === 'servidor') this.#renderServer();
    if (this.section === 'resumen') this.#paintSummaryTop();
  }

  show(section) {
    this.section = section;
    for (const b of this.root.querySelectorAll('[data-section]')) b.setAttribute('aria-current', String(b.dataset.section === section));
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
    this.body.innerHTML = `<div class="cs-pad cs-summary">
      <div class="cs-tiles" data-tiles></div>
      <div class="cs-sumgrid">
        <section class="cs-card" data-state></section>
        <section class="cs-card cs-sum-log"><h4>📜 Últimas acciones de moderación <button class="cs-more" data-goto="moderacion:registro">Ver todo →</button></h4><div data-sumlog><p class="muted small">Cargando…</p></div></section>
        <section class="cs-card cs-sum-chat"><h4>💬 Chat reciente <button class="cs-more" data-section="chat">Abrir el chat →</button></h4><div data-sumchat><p class="muted small">Cargando…</p></div></section>
        <section class="cs-card"><h4>🆕 Últimas altas <button class="cs-more" data-goto="jugadores:alta">Ver todas →</button></h4><div data-signups></div></section>
      </div>
    </div>`;
    this.#paintSummaryTop();
    this.#paintSignups();
    this.#loadSummaryLog();
    this.#fetchChat().then(() => this.#paintSummaryChat());
    this.#paintSummaryChat();
  }

  /** Los avisos de arriba y el estado del juego (se repintan con cada refresco del estado). */
  #paintSummaryTop() {
    const tiles = this.body.querySelector('[data-tiles]');
    if (!tiles) return;
    tiles.innerHTML = summaryTiles(this.info, this.players)
      .map((t) => `<button class="cs-tile${t.alert ? ' alert' : ''}${t.n ? '' : ' calm'}" data-goto="${t.goto}"><span class="cs-tile-ico">${t.icon}</span><b>${fmtNum(t.n)}</b><span>${t.label}</span></button>`)
      .join('');
    const i = this.info;
    this.body.querySelector('[data-state]').innerHTML = i
      ? `<h4>🛠️ Estado del juego</h4>
        <p class="cs-state ${i.maintenance ? 'bad' : 'ok'}">${i.maintenance ? '🔒 Cerrado por mantenimiento' : '✅ Abierto: los jugadores pueden entrar'}</p>
        ${i.maintenance ? `<p class="muted small cs-pre">${escapeHtml(i.maintenance)}</p>` : ''}
        ${i.scheduledClose ? `<p class="muted small">⏰ Cierre programado: ${when(i.scheduledClose)}</p>` : ''}
        <div class="cs-row"><span>Con ciudad</span><b>${fmtNum(i.players)}</b></div>
        <div class="cs-row"><span>Cuentas</span><b>${fmtNum(i.accounts)}</b></div>
        <div class="cs-actions"><button class="ghost small" data-section="servidor">Ir a Servidor →</button></div>`
      : '<h4>🛠️ Estado del juego</h4><p class="muted small">Cargando…</p>';
  }

  #paintSignups() {
    const box = this.body.querySelector('[data-signups]');
    if (!box) return;
    const list = recentSignups(this.players);
    box.innerHTML = list.length
      ? list.map((p) => `<div class="cs-row"><button class="cs-who-btn" data-player-open="${escapeHtml(p.name)}">${escapeHtml(p.name)}</button><span class="muted small">${p.city ? escapeHtml(p.city) : 'sin ciudad'} · ${ago(p.created)}</span></div>`).join('')
      : '<p class="muted small">Nadie todavía.</p>';
  }

  async #loadSummaryLog() {
    const [res, portal] = await Promise.all([this.#call('GET', '/api/admin/log'), universeId() ? api('GET', '/api/admin/portal-log').catch(() => null) : null]);
    const box = this.body.querySelector('[data-sumlog]');
    if (!res || !box || this.section !== 'resumen') return;
    const log = [...res.log, ...(portal?.log ?? [])].sort((a, b) => b.t - a.t).slice(0, 8);
    box.innerHTML = log.length
      ? log.map((l) => `<div class="cs-row"><span><b>${escapeHtml(l.by)}</b> · ${escapeHtml(l.action)}${l.target ? ` · <button class="cs-who-btn" data-player-open="${escapeHtml(l.target)}">${escapeHtml(l.target)}</button>` : ''}</span><span class="muted small cs-nowrap">${when(l.t)}</span></div>`).join('')
      : '<p class="muted small">Aún no hay nada en el registro.</p>';
  }

  #paintSummaryChat() {
    const box = this.body.querySelector('[data-sumchat]');
    if (!box) return;
    const last = this.chat.slice(-10);
    box.innerHTML = last.length
      ? last
          .map((m) => {
            const time = new Date(m.t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
            const who = m.system ? '' : `<button class="cs-who-btn" data-player-open="${escapeHtml(m.name ?? '')}">${escapeHtml(m.name ?? '')}</button> `;
            return `<div class="cs-msg${m.system ? ' system' : ''}"><time>${time}</time><div class="cs-mtext">${who}<span>${richText(m.text)}</span></div></div>`;
          })
          .join('')
      : '<p class="muted small">Aún no hay mensajes.</p>';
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

  /** La sección de jugadores: en el ordenador, la lista y la ficha lado a lado; en el móvil, una u otra. */
  #renderPlayers() {
    const wide = WIDE.matches;
    this.body.innerHTML = `<div class="cs-split${this.selected && !wide ? ' detail' : ''}">
      <div class="cs-listpane">
        <div class="cs-bar">
          <input type="search" data-search placeholder="Buscar jugador, ciudad o alianza…" value="${escapeHtml(this.query)}" />
          <select data-sort title="Ordenar">${SORTS.map(([id, name]) => `<option value="${id}"${this.sort === id ? ' selected' : ''}>${name}</option>`).join('')}</select>
        </div>
        <div class="cs-filters">${FILTERS.map(([id, name]) => `<button class="cs-pill${this.filter === id ? ' on' : ''}" data-filter="${id}">${name}</button>`).join('')}</div>
        <div class="cs-count muted small" data-count></div>
        <div class="cs-thead" aria-hidden="true">${[['nombre', 'Jugador'], [null, 'Ciudad'], [null, 'Alianza'], ['puntos', 'Puntos'], ['reciente', 'Última vez']]
          .map(([id, name]) => (id ? `<button class="cs-th${this.sort === id ? ' on' : ''}" data-sort-col="${id}">${name}${this.sort === id ? ' ▾' : ''}</button>` : `<span class="cs-th">${name}</span>`))
          .join('')}</div>
        <div class="cs-list" data-list></div>
      </div>
      <div class="cs-detail" data-detail>${this.player && this.selected ? this.#playerHtml(this.player) : `<div class="cs-empty"><span>👈</span><p>Elige un jugador para ver su ficha.</p></div>`}</div>
    </div>`;
    this.#paintList();
  }

  #paintList() {
    const box = this.body.querySelector('[data-list]');
    if (!box) return;
    const list = this.#visiblePlayers();
    const flags = (p) => [p.admin ? '🛠️' : '', p.banned ? '⛔' : '', p.muted ? '🔇' : '', p.vacation ? '🏖️' : '', p.warned ? '✉️' : '', p.abandoned ? '☀️' : ''].join('');
    box.innerHTML =
      list
        .map(
          (p) => `<button class="cs-prow${p.name === this.selected ? ' on' : ''}" data-player="${escapeHtml(p.name)}">
            <span class="cs-pav">${p.online ? '<i class="cs-dot"></i>' : ''}${escapeHtml(p.name.slice(0, 1).toUpperCase())}</span>
            <span class="cs-pmain"><b>${escapeHtml(p.name)}</b> <span class="cs-flags">${flags(p)}</span>
              <span class="cs-psub">${p.city ? `${escapeHtml(p.city)} ${coords(p.coords)}` : 'sin ciudad'}${p.alliance ? ` · [${escapeHtml(p.alliance)}]` : ''}</span></span>
            <span class="cs-pcol cs-pcity">${p.city ? `${escapeHtml(p.city)} <span class="muted">${coords(p.coords)}</span>` : '<span class="muted">—</span>'}</span>
            <span class="cs-pcol cs-pally">${p.alliance ? `[${escapeHtml(p.alliance)}]` : '<span class="muted">—</span>'}</span>
            <span class="cs-pside"><b>${fmtNum(p.score)}</b><span>${p.online ? 'en línea' : ago(p.lastSeen)}</span></span>
            <span class="cs-pcol cs-pseen${p.online ? ' ok' : ''}">${p.online ? '🟢 en línea' : ago(p.lastSeen)}</span>
          </button>`,
        )
        .join('') || '<p class="muted cs-pad">Nadie con esos filtros.</p>';
    this.body.querySelector('[data-count]').textContent = `${list.length} de ${this.players.length} cuentas`;
  }

  async #openPlayer(name) {
    this.selected = name;
    if (this.section !== 'jugadores') return this.show('jugadores');
    if (!WIDE.matches) this.body.querySelector('.cs-split')?.classList.add('detail');
    for (const r of this.body.querySelectorAll('[data-player]')) r.classList.toggle('on', r.dataset.player === name);
    const detail = this.body.querySelector('[data-detail]');
    if (detail && this.player?.name !== name) detail.innerHTML = `<p class="muted cs-pad">Cargando la ficha de ${escapeHtml(name)}…</p>`;
    const p = await this.#call('GET', `/api/admin/player?name=${encodeURIComponent(name)}`);
    if (!p || this.selected !== name || this.section !== 'jugadores') return;
    this.player = p;
    const box = this.body.querySelector('[data-detail]');
    if (box) {
      box.innerHTML = this.#playerHtml(p);
      box.scrollTop = 0;
    }
  }

  #closePlayer() {
    this.selected = null;
    this.player = null;
    this.body.querySelector('.cs-split')?.classList.remove('detail');
    const box = this.body.querySelector('[data-detail]');
    if (box) box.innerHTML = '<div class="cs-empty"><span>👈</span><p>Elige un jugador para ver su ficha.</p></div>';
    for (const r of this.body.querySelectorAll('[data-player].on')) r.classList.remove('on');
  }

  #playerHtml(p) {
    const c = p.city;
    const box = (title, inner, cls = '') => `<section class="cs-card ${cls}"><h4>${title}</h4>${inner}</section>`;
    const row = (k, v) => `<div class="cs-row"><span>${k}</span><span>${v}</span></div>`;
    const badges = [
      p.online ? '<span class="cs-chip ok">🟢 En línea</span>' : `<span class="cs-chip">Última vez ${ago(p.lastSeen)}</span>`,
      p.admin ? '<span class="cs-chip">🛠️ Moderador</span>' : '',
      p.banned ? `<span class="cs-chip bad">⛔ Suspendido${p.banned.reason ? `: ${escapeHtml(p.banned.reason)}` : ''}</span>` : '',
      p.mutedUntil ? `<span class="cs-chip bad">🔇 Silenciado hasta ${when(p.mutedUntil)}</span>` : '',
      c?.vacation ? '<span class="cs-chip">🏖️ De vacaciones</span>' : '',
      c?.warned ? `<span class="cs-chip">✉️ Avisado de abandono el ${when(c.warned)}</span>` : '',
      p.bot ? `<span class="cs-chip bad" title="${escapeHtml(p.bot.join(' · '))}">🤖 Posible bot</span>` : '',
      c?.protected ? '<span class="cs-chip">🛡️ Novato</span>' : '',
    ].filter(Boolean);
    const head = `<div class="cs-dhead">
        <button class="ghost small cs-back" data-action="back">← Jugadores</button>
        <div class="cs-ident" data-name="${escapeHtml(p.name)}">
          <div class="cs-avatar" style="${c?.banner?.color ? `background:${escapeHtml(c.banner.color)}` : ''}">${escapeHtml(c?.banner?.emblem ?? p.name.slice(0, 1).toUpperCase())}</div>
          <div><h2>${escapeHtml(p.name)}</h2>
            <div class="muted">${c ? `${escapeHtml(c.name)} ${coords(c.coords)} · <b>${fmtNum(c.score)}</b> puntos${c.alliance ? ` · [${escapeHtml(c.alliance.tag)}] ${escapeHtml(c.alliance.name)}` : ''}` : 'Sin ciudad'}</div>
            <div class="muted small">Alta el ${when(p.created)}${p.email ? ` · ${escapeHtml(p.email)}` : ''}</div>
          </div>
        </div>
        <div class="cs-chips">${badges.join('')}</div>
      </div>`;
    const group = (title, buttons, cls = '') => (buttons.trim() ? `<div class="cs-tgroup ${cls}"><span class="cs-tlab">${title}</span><div class="cs-actions">${buttons}</div></div>` : '');
    const tools = `<section class="cs-card cs-tools"><h4>Herramientas</h4>
      <div class="cs-tgroups">
        ${group('Ver', c ? `<a class="ghost small cs-btn" href="?ver=${encodeURIComponent(p.name)}" target="_blank" rel="noopener">🏝️ Ciudad en 3D</a>` : '')}
        ${group('Hablar', `${c ? '<button class="ghost small" data-panel="message">✉️ Mensaje</button>' : ''}<button class="ghost small" data-panel="note">📝 Nota</button>`)}
        ${group('Ayudar', `${c ? '<button class="ghost small" data-panel="give">🎁 Recursos</button>' : ''}<button class="ghost small" data-mod="reset">🔑 Contraseña temporal</button><button class="ghost small" data-mod="rename">✏️ Cambiar nombre</button>`)}
        ${group('Eventos', c ? '<button class="ghost small" data-mod="piratas">🏴‍☠️ Piratas</button><button class="ghost small" data-mod="visitante">🐫 Visitante</button>' : '')}
      </div>
      ${group(
        'Sancionar',
        `<button class="ghost small" data-mod="mute" data-minutes="60">🔇 1 h</button>
        <button class="ghost small" data-mod="mute" data-minutes="1440">🔇 24 h</button>
        <button class="ghost small" data-mod="mute" data-minutes="10080">🔇 7 días</button>
        ${p.mutedUntil ? '<button class="ghost small" data-mod="mute" data-minutes="0">🔈 Quitar silencio</button>' : ''}
        <button class="ghost small" data-mod="kick">🚪 Echar</button>
        <button class="small ${p.banned ? 'ghost' : 'danger'}" data-mod="${p.banned ? 'unban' : 'ban'}">${p.banned ? '✅ Readmitir' : '⛔ Suspender'}</button>`,
        'cs-danger',
      )}
      <div class="cs-panel" data-panel-box hidden></div>
    </section>`;
    const note = p.note ? `<section class="cs-card cs-note"><h4>📝 Nota de la moderación</h4><p>${escapeHtml(p.note.text)}</p><p class="muted small">${escapeHtml(p.note.by)} · ${when(p.note.t)}</p></section>` : '';
    const botBox = p.bot ? box('🤖 Señales de bot', `<ul class="cs-ul">${p.bot.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul>`) : '';
    const chat = p.chat?.length
      ? p.chat.slice().reverse().map((m) => `<div class="cs-row"><span>${escapeHtml(m.text)}</span><span class="muted small">${when(m.t)}</span></div>`).join('')
      : '<p class="muted small">No ha escrito nada en el chat últimamente.</p>';
    if (!c) return `${head}<div class="cs-dgrid">${tools}${note}${botBox}${box('💬 Lo último que ha escrito', chat)}</div><p class="muted cs-pad">No tiene ciudad: aún no la ha fundado (o la perdió).</p>`;
    const res = RESOURCE_KEYS.map((r) => {
      const n = c.production[r] ?? 0;
      return `<div class="cs-res"><span>${RESOURCES[r].icon}</span><b>${fmtNum(c.resources[r] ?? 0)}</b><small class="${n < 0 ? 'bad' : 'ok'}">${n < 0 ? '' : '+'}${fmtNum(n)}/h</small></div>`;
    }).join('');
    const tags = (entries, dict) =>
      entries
        .filter(([, n]) => n > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([id, n]) => `<span class="cs-tag">${resIcons(dict[id]?.icon ?? '')} ${dict[id]?.name ?? id} <b>${n}</b></span>`)
        .join('');
    const busy = [
      c.queue ? `🔨 ${BUILDINGS[c.queue.id]?.name ?? c.queue.id} → ${c.queue.level} · ${when(c.queue.end)}` : '',
      c.researchQueue ? `📚 ${RESEARCH[c.researchQueue.id]?.name ?? c.researchQueue.id} → ${c.researchQueue.level} · ${when(c.researchQueue.end)}` : '',
      c.blockade ? `⛓️ Bloqueado por ${escapeHtml(c.blockade)}` : '',
      c.occupied ? `🦅 Ocupado por ${escapeHtml(c.occupied)}` : '',
    ].filter(Boolean);
    const missions = c.missions.length
      ? c.missions.map((m) => row(`${MISSION_TYPES[m.type]?.icon ?? '⛵'} ${MISSION_TYPES[m.type]?.name ?? m.type} → ${escapeHtml(String(m.targetName ?? ''))}`, `${unitList(m.units)}<br><span class="muted small">${m.phase ?? ''} · ${when(m.phase === 'vuelta' ? m.back : m.arrive)}</span>`)).join('')
      : '<p class="muted small">Ninguna en el mar.</p>';
    const colonies = c.colonies.length
      ? c.colonies.map((col) => row(`🚩 ${escapeHtml(col.name)}`, `${RESOURCES[col.specialty]?.icon ?? ''} nivel ${col.level}${col.raided ? ` · <span class="bad">parada hasta ${when(col.raided)}</span>` : ''}`)).join('')
      : '<p class="muted small">Ninguna.</p>';
    const relics = c.relics.length ? c.relics.map((r) => `<span class="cs-tag">${RELICS[r.id]?.icon ?? ''} ${RELICS[r.id]?.name ?? r.id}${r.equipped ? ' ✓' : ''}</span>`).join('') : '<p class="muted small">Ninguna.</p>';
    const reports = c.reports.length ? c.reports.map((r) => row(escapeHtml(r.title ?? r.kind), `<span class="muted small">${when(r.t)}</span>`)).join('') : '<p class="muted small">Ninguno.</p>';
    const st = c.stats ?? {};
    const techs = tags(Object.entries(c.research), RESEARCH);
    return `${head}
      ${busy.length ? `<p class="cs-busy">${busy.join(' · ')}</p>` : ''}
      <div class="cs-dgrid">
        ${tools}
        ${note}
        ${box('Recursos', `<div class="cs-resgrid">${res}</div>${row('📦 Almacén', fmtNum(c.capacity))}${row('🙏 Favor', `${fmtNum(c.favor)}${c.god ? ` · ${GODS[c.god]?.icon ?? ''} ${GODS[c.god]?.name ?? c.god}` : ''}`)}`)}
        ${box('Ejército', `${row('En casa', Object.keys(c.units).length ? unitList(c.units) : '<span class="muted">nadie</span>')}${Object.keys(c.sheltered).length ? row('En el refugio', unitList(c.sheltered)) : ''}${c.hero ? row('Almirante', `nivel ${c.hero.level}`) : ''}<h5>Flotas</h5>${missions}`)}
        ${box('Edificios', `<div class="cs-tags">${tags(Object.entries(c.buildings), BUILDINGS)}</div>`)}
        ${box('Tecnologías', techs ? `<div class="cs-tags">${techs}</div>` : '<p class="muted small">Ninguna.</p>')}
        ${box('Colonias', colonies)}
        ${box('Reliquias', `<div class="cs-tags">${relics}</div>`)}
        ${box('Lo que ha hecho', [row('Victorias', fmtNum(st.victories ?? 0)), row('Enemigos abatidos', fmtNum(st.kills ?? 0)), row('Botín', fmtNum(st.loot ?? 0)), row('Victorias contra jugadores', fmtNum(st.pvpWins ?? 0)), row('Ciudades conquistadas', fmtNum(st.conquests ?? 0)), row('Recursos invertidos', fmtNum(st.spent ?? 0))].join(''))}
        ${botBox}
        ${box('💬 Lo último que ha escrito', chat)}
        ${box('Últimos informes', reports)}
      </div>`;
  }

  /** Los formularios de la ficha: mensaje, recursos o nota (uno a la vez, debajo de las herramientas). */
  #panel(kind) {
    const box = this.body.querySelector('[data-panel-box]');
    if (!box) return;
    if (box.dataset.kind === kind && !box.hidden) {
      box.hidden = true;
      box.dataset.kind = '';
      return;
    }
    box.dataset.kind = kind;
    box.hidden = false;
    const name = escapeHtml(this.player?.name ?? '');
    if (kind === 'message') {
      box.innerHTML = `<form data-form="message" class="stack">
        <p class="muted small">Le llega al correo del juego, de tu parte (puede contestarte; si no tienes ciudad, la respuesta va al buzón de moderación).</p>
        <input name="subject" maxlength="70" placeholder="Asunto" />
        <textarea name="text" rows="4" maxlength="2000" required placeholder="Mensaje para ${name}"></textarea>
        <button class="primary small">Enviar a ${name}</button></form>`;
    } else if (kind === 'give') {
      box.innerHTML = `<form data-form="give" class="stack">
        <p class="muted small">Cantidades positivas para dar y negativas para quitar. Le llega un aviso si le das algo.</p>
        <div class="cs-givegrid">${RESOURCE_KEYS.map((r) => `<label><span>${RESOURCES[r].icon} ${RESOURCES[r].name}</span><input name="${r}" type="number" step="1" placeholder="0" /></label>`).join('')}</div>
        <input name="note" maxlength="120" placeholder="Motivo (lo verá: «una compensación por…»)" />
        <button class="primary small">Aplicar</button></form>`;
    } else if (kind === 'note') {
      box.innerHTML = `<form data-form="note" class="stack">
        <p class="muted small">Solo la ven los moderadores. Déjala vacía para borrarla.</p>
        <textarea name="text" rows="4" maxlength="1000" placeholder="Por ejemplo: avisado el 12/12 por insultar en el chat">${escapeHtml(this.player?.note?.text ?? '')}</textarea>
        <button class="primary small">Guardar la nota</button></form>`;
    }
    box.querySelector('input, textarea')?.focus();
  }

  async #moderate(op, name, minutes) {
    if (!name) return;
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
      this.toast(op === 'kick' ? `🚪 ${name}: sesiones cerradas` : 'Hecho', 'success');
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
      <div class="cs-filters">${CHAT_FILTERS.map(([id, name]) => `<button class="cs-pill${this.chatFilter === id ? ' on' : ''}" data-chat-filter="${id}">${name}</button>`).join('')}</div>
      <div class="cs-log" data-log></div>
      <form class="cs-say" data-form="say">
        <input name="text" maxlength="300" autocomplete="off" placeholder="Escribe en el general o un comando (/comandos)" />
        <button class="primary small">Enviar</button>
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
          const time = new Date(m.t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
          const ch = m.channel === 'global' ? '' : `<span class="cs-ch ${m.channel.startsWith('a:') ? 'ally' : 'feat'}">${escapeHtml(m.label)}</span>`;
          const who = m.system ? '' : `<button class="cs-who-btn" data-player-open="${escapeHtml(m.name ?? '')}">${escapeHtml(m.name ?? '')}</button>${m.title ? ` <span class="muted small">${escapeHtml(m.title)}</span>` : ''} `;
          return `${sep}<div class="cs-msg${m.system ? ' system' : ''}"><time>${time}</time><div class="cs-mtext">${ch}${who}<span>${richText(m.text)}</span></div><button class="cs-del" data-delete="${m.id}" title="Borrar el mensaje">✕</button></div>`;
        })
        .join('') || '<p class="muted">Aún no hay mensajes.</p>';
    if (near) log.scrollTop = log.scrollHeight;
  }

  // ── Moderación ──────────────────────────────────────────────────────────────

  async #renderModeration() {
    const tabs = MOD_TABS.map(([id, name]) => `<button class="cs-pill${this.modTab === id ? ' on' : ''}" data-mod-tab="${id}">${name}</button>`).join('');
    this.body.innerHTML = `<div class="cs-pad"><div class="cs-filters">${tabs}</div><div data-modbox><p class="muted">Cargando…</p></div></div>`;
    const box = this.body.querySelector('[data-modbox]');
    const tab = this.modTab;
    let html = '';
    if (tab === 'denuncias') {
      const res = await this.#call('GET', '/api/admin/reports');
      if (!res) return;
      html = res.reports.length
        ? res.reports
            .map(
              (r) => `<section class="cs-card"><div class="cs-row"><span><b>${escapeHtml(r.author)}</b> en «${escapeHtml(r.title)}»</span><span class="muted small">${when(r.t)}</span></div>
              <blockquote class="cs-quote">${escapeHtml(r.text)}</blockquote>
              <p class="muted small">🚩 ${r.by.length} ${r.by.length === 1 ? 'denuncia' : 'denuncias'}: ${r.by.map(escapeHtml).join(', ')}</p>
              <div class="cs-actions"><button class="danger small" data-report="delete" data-thread="${r.thread}" data-post="${r.post}">🗑️ Borrar el mensaje</button><button class="ghost small" data-report="dismiss" data-thread="${r.thread}" data-post="${r.post}">✓ Descartar</button><button class="ghost small" data-player-open="${escapeHtml(r.author)}">👤 Ficha del autor</button></div></section>`,
            )
            .join('')
        : '<div class="cs-empty"><span>✅</span><p>No hay denuncias pendientes en el foro.</p></div>';
    } else if (tab === 'buzon') {
      const res = await this.#call('GET', '/api/admin/inbox');
      if (!res) return;
      const mail = res.mail.length
        ? res.mail
            .map(
              (m) => `<section class="cs-card${m.read ? '' : ' unread'}"><div class="cs-row"><span><b>${escapeHtml(m.from)}</b> · ${escapeHtml(m.subject)}</span><span class="muted small">${when(m.t)}</span></div>
              <p class="cs-pre">${escapeHtml(m.text)}</p>
              <div class="cs-actions"><button class="ghost small" data-reply="${escapeHtml(m.from)}" data-subject="${escapeHtml(m.subject)}">↩️ Contestar</button>${m.read ? '' : `<button class="ghost small" data-inbox="read" data-id="${m.id}">✓ Leído</button>`}<button class="ghost small" data-inbox="delete" data-id="${m.id}">🗑️</button></div></section>`,
            )
            .join('')
        : '<p class="muted">No hay mensajes en el buzón de moderación.</p>';
      const bugs = res.bugs.length
        ? res.bugs.map((b) => `<details class="cs-card"><summary><b>#${b.id}</b> ${escapeHtml(b.user)} · ${escapeHtml(b.text.slice(0, 80))} <span class="muted small">${when(b.t)}</span></summary><p class="cs-pre">${escapeHtml(b.text)}</p><p class="muted small cs-pre">${escapeHtml(Object.entries(b.context ?? {}).map(([k, v]) => `${k}: ${v}`).join('\n'))}</p></details>`).join('')
        : '<p class="muted">Nadie ha avisado de ningún fallo.</p>';
      html = `<h3 class="cs-h3">📥 Mensajes para la moderación</h3>${mail}<h3 class="cs-h3">🐞 Fallos que han avisado los jugadores</h3>${bugs}`;
    } else if (tab === 'bots') {
      const res = await this.#call('GET', '/api/admin/bots');
      if (!res) return;
      html = res.bots.length
        ? `<p class="muted small">Se les pide una comprobación de vez en cuando y sus acciones van más despacio. Revisa su ficha antes de sancionar.</p>${res.bots.map((b) => `<section class="cs-card"><div class="cs-row"><span><b>${escapeHtml(b.name)}</b></span><button class="ghost small" data-player-open="${escapeHtml(b.name)}">👤 Ficha</button></div><ul class="cs-ul">${b.why.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul></section>`).join('')}`
        : '<div class="cs-empty"><span>🤖</span><p>Ahora mismo nadie parece un programa.</p></div>';
    } else if (tab === 'registro') {
      // (lo de este universo y lo del portal: suspensiones, nombres, contraseñas…)
      const [res, portal] = await Promise.all([this.#call('GET', '/api/admin/log'), universeId() ? api('GET', '/api/admin/portal-log').catch(() => null) : null]);
      if (!res) return;
      if (portal) res.log = [...res.log, ...portal.log].sort((a, b) => b.t - a.t);
      html = res.log.length
        ? `<div class="cs-card cs-scrollx"><table class="cs-table"><thead><tr><th>Cuándo</th><th>Quién</th><th>Qué</th><th>A quién</th><th>Detalle</th></tr></thead><tbody>${res.log.map((l) => `<tr><td class="muted small">${when(l.t)}</td><td>${escapeHtml(l.by)}</td><td>${escapeHtml(l.action)}</td><td>${l.target ? `<button class="cs-who-btn" data-player-open="${escapeHtml(l.target)}">${escapeHtml(l.target)}</button>` : ''}</td><td class="muted small">${escapeHtml(l.detail ?? '')}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="muted">Aún no hay nada en el registro. Cada acción de moderación (sanciones, recursos, mensajes, eventos, anuncios…) se apunta aquí.</p>';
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
    const mailRow = ([k, name]) => `<div class="cs-row"><span>${name}</span><span class="cs-nowrap"><button class="ghost small" data-mail="${k}" data-test="1">Prueba</button> <button class="danger small" data-mail="${k}">Enviar</button></span></div>`;
    const [current, ...older] = [['aplazamiento', 'Aplazamiento de la reapertura del 21 de diciembre'], ['cierre', 'Cierre por mantenimiento (viernes 11)'], ['reapertura', 'Reapertura de octubre'], ['retraso', 'Retraso de la reapertura de octubre']];
    this.body.innerHTML = `<div class="cs-pad cs-server">
      <div class="cs-col">
      <section class="cs-card"><h4>🛠️ Mantenimiento</h4>
        <p>${i?.maintenance ? `<span class="bad">Cerrado</span> · ${escapeHtml(i.maintenance)}` : '<span class="ok">Abierto</span> · los jugadores pueden entrar.'}</p>
        ${i?.scheduledClose ? `<p class="muted small">⏰ Cierre programado: ${when(i.scheduledClose)}</p>` : ''}
        <form data-form="maintenance" class="stack">
          ${i?.maintenance ? '' : '<textarea name="text" rows="3" maxlength="300" placeholder="Aviso que verán en la portada (opcional)"></textarea>'}
          <div class="cs-actions">${i?.maintenance ? '<button class="primary small" name="op" value="off">✅ Abrir el juego</button>' : '<button class="danger small" name="op" value="on">🛠️ Cerrar el juego</button>'}</div>
        </form>
      </section>
      <section class="cs-card"><h4>📢 Anuncio para todos</h4>
        <form data-form="broadcast" class="stack"><textarea name="text" rows="3" maxlength="300" required placeholder="Lo verán todos en el chat, resaltado"></textarea><button class="primary small">Publicar</button></form>
      </section>
      <section class="cs-card"><h4>✉️ Correos a todos</h4>
        <p class="muted small">«Prueba» te llega solo a ti; «Enviar», a todas las cuentas (no se repite en 12 h).</p>
        ${mailRow(current)}
        <details class="cs-older"><summary class="muted small">Avisos anteriores (${older.length})</summary>${older.map(mailRow).join('')}</details>
      </section>
      </div>
      <div class="cs-col">
      <section class="cs-card"><h4>🌍 Eventos</h4>
        <form data-form="season" class="cs-inline"><span class="cs-lab">Temporada</span><select name="id">${seasons}</select><input name="hours" type="number" min="0.1" max="72" step="0.5" value="6" title="Horas" /><button class="ghost small">Empezar</button><button class="ghost small" name="off" value="1">⏹️ Terminar</button></form>
        <form data-form="feat" class="cs-inline"><span class="cs-lab">Gesta</span><select name="theme">${themes}</select><input name="site" placeholder="Continente (opcional)" /><input name="minutes" type="number" min="1" placeholder="Min. de presagios" /><button class="ghost small">Lanzar</button></form>
        <form data-form="horde" class="cs-inline"><span class="cs-lab">Horda</span><input name="site" placeholder="Continente (opcional)" /><button class="ghost small">🔥 Lanzar</button></form>
        <form data-form="visit" class="cs-inline"><span class="cs-lab">Visita</span><input name="name" required placeholder="Jugador" list="cs-names" /><select name="kind"><option value="piratas">🏴‍☠️ Piratas</option>${visitors}</select><button class="ghost small">Mandar</button></form>
        <datalist id="cs-names">${this.players.map((p) => `<option value="${escapeHtml(p.name)}">`).join('')}</datalist>
        <div class="cs-actions"><button class="ghost small" data-event="kraken">🐙 Despertar al Kraken</button><button class="ghost small" data-event="competicion">🏅 Terminar la competición semanal</button></div>
      </section>
      <section class="cs-card"><h4>🏚️ Abandonos</h4><p class="muted small">Las ciudades que antes pasarán a ser macedonias si sus dueños no vuelven, con el día y la hora.</p><button class="ghost small" data-action="abandons">Ver la lista</button></section>
      </div>
      <details class="cs-card cs-wide"><summary><b>⌨️ Comandos del chat</b></summary>${adminCommandRows().map(([c, t]) => `<div class="cs-row small"><span>${c}</span><span>${t}</span></div>`).join('')}</details>
    </div>`;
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

  // ── Eventos de la página ────────────────────────────────────────────────────

  async #click(e) {
    const t = e.target;
    if (t === this.modal || t.closest('#modal [data-action="close-modal"]')) return this.closeModal();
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
    const col = t.closest('[data-sort-col]')?.dataset.sortCol;
    if (col) {
      this.sort = col;
      const sel = this.body.querySelector('[data-sort]');
      if (sel) sel.value = col;
      for (const b of this.body.querySelectorAll('[data-sort-col]')) {
        b.classList.toggle('on', b.dataset.sortCol === col);
        b.textContent = b.textContent.replace(' ▾', '') + (b.dataset.sortCol === col ? ' ▾' : '');
      }
      return this.#paintList();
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
      this.selected = name;
      this.player = null;
      return this.show('jugadores');
    }
    const panel = t.closest('[data-panel]')?.dataset.panel;
    if (panel) return this.#panel(panel);
    const mod = t.closest('[data-mod]');
    if (mod) return this.#moderate(mod.dataset.mod, this.body.querySelector('.cs-ident')?.dataset.name, mod.dataset.minutes);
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
      if (await this.#call('POST', '/api/admin/report', { thread: Number(rep.dataset.thread), post: Number(rep.dataset.post), op: rep.dataset.report })) {
        this.toast(rep.dataset.report === 'delete' ? '🗑️ Mensaje borrado' : '✓ Denuncia descartada', 'success');
        this.#refreshInfo();
        this.#renderModeration();
      }
      return;
    }
    const ib = t.closest('[data-inbox]');
    if (ib) {
      if (await this.#call('POST', '/api/admin/inbox', { id: Number(ib.dataset.id), op: ib.dataset.inbox })) {
        this.#refreshInfo();
        this.#renderModeration();
      }
      return;
    }
    const reply = t.closest('[data-reply]');
    if (reply) {
      this.selected = reply.dataset.reply;
      this.player = null;
      this.show('jugadores');
      setTimeout(() => {
        this.#panel('message');
        const subj = this.body.querySelector('[data-form="message"] [name="subject"]');
        if (subj) subj.value = `Re: ${reply.dataset.subject.replace(/^🛠️\s*/, '')}`.slice(0, 70);
      }, 600);
      return;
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
      for (const b of this.body.querySelectorAll('[data-sort-col]')) {
        b.classList.toggle('on', b.dataset.sortCol === this.sort);
        b.textContent = b.textContent.replace(' ▾', '') + (b.dataset.sortCol === this.sort ? ' ▾' : '');
      }
      this.#paintList();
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
          this.#panel('message');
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
          this.#openPlayer(name);
        }
        return;
      }
      case 'note': {
        if (await this.#call('POST', '/api/admin/note', { name, text: data.text })) {
          this.toast('📝 Nota guardada', 'success');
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
      case 'horde':
        return this.#event('horda', data.site ?? '');
      case 'visit':
        return this.#event(data.kind === 'piratas' ? 'piratas' : 'visitante', data.kind === 'piratas' ? data.name : `${data.kind} ${data.name}`);
    }
  }
}
