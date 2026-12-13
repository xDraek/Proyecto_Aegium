import { universe } from '../config.js';
import { ACHIEVEMENTS, ALLIANCE_ROLES, BANNER_COLORS, BANNER_EMBLEMS, DAILY_REWARDS, FAVOR_ICON, RESOURCES, UNITS, VACATION } from '../game/data.js';
import { merchantCargo, tradeShips } from '../game/rules.js';
import { recentErrors } from '../errors.js';
import { api, setToken } from '../net/api.js';
import { bag, escapeHtml, fmtAgo, fmtDec, fmtNum, fmtShort, fmtTime } from './format.js';
import { askConfirm, askPrompt } from './dialog.js';
import { initial, nameColor, reactionsHtml } from './board.js';

/** Los rangos que el Oikistes puede dar (ver ALLIANCE_ROLES). */
const ROLE_CHOICES = ['hegemon', 'strategos', 'presbeis', 'miembro'];

/** El rango de un miembro, junto a su nombre. */
function roleBadge(role) {
  const r = ALLIANCE_ROLES[role];
  return r && role !== 'miembro' ? ` <span class="role-badge role-${role}" title="${r.title}">${r.icon} ${r.name}</span> <span class="role-gloss muted small">${r.short}</span>` : '';
}

/** Qué hace cada rango (y cuál es el tuyo). */
function rolesHelp(a) {
  const rows = ['oikistes', 'hegemon', 'strategos', 'presbeis']
    .map((id) => {
      const r = ALLIANCE_ROLES[id];
      const what = {
        oikistes: 'Lo puede todo, reparte los rangos y puede ceder la alianza a otro.',
        hegemon: 'Acepta solicitudes, expulsa, administra el foro y lleva la diplomacia y la guerra.',
        strategos: 'Declara la guerra y negocia la paz.',
        presbeis: 'Propone, acepta y rompe pactos de no agresión, y negocia la paz.',
      }[id];
      return `<li class="${a.role === id ? 'mine' : ''}"><span class="role-badge role-${id}">${r.icon} ${r.name}</span><span class="small"><b>${r.short}</b>. ${what}</span></li>`;
    })
    .join('');
  return `<details class="roles-help"><summary>🏛️ ¿Qué es cada rango?${a.role && a.role !== 'miembro' ? ` · el tuyo: <b>${ALLIANCE_ROLES[a.role].name}</b> (${ALLIANCE_ROLES[a.role].short.toLowerCase()})` : ''}</summary><ul>${rows}</ul></details>`;
}
import { resPicker } from './resPicker.js';
import { runSimulation, simulatorHtml, syncKrakenLevel } from './simulator.js';

/** Ventanas que gestiona este módulo. */
export const SOCIAL_MODALS = ['alliance', 'mail', 'profile', 'daily', 'welcome', 'password', 'sim', 'friends', 'bug'];

// Alianza, correo y mercado del archipiélago: lo que se habla con otros
// jugadores. Los datos llegan del servidor aparte del estado de la partida.

const head = (icon, title, sub, guide = '') => `
  <div class="panel-head"><span class="panel-icon">${icon}</span><div><h3>${title}</h3><div class="panel-lvl">${sub}</div></div>
  ${guide ? `<button class="icon-btn help-btn" data-guide="${guide}" title="Qué es esto (guía)">?</button>` : ''}<button class="icon-btn" data-action="close-modal" title="Cerrar">✕</button></div>`;


export class Social {
  constructor(hud) {
    this.hud = hud;
    this.game = hud.game;
    this.alliance = null;
    this.alliances = [];
    this.mail = [];
    this.mailTab = 'in';
    this.openMail = null;
    this.draft = null;
    this.offers = [];
    this.offersAt = 0;
    this.allianceTab = 'members';
    this.forum = null;
    this.thread = null;
  }

  /** Lanza una petición y avisa del error si lo hay. Devuelve los datos o null. */
  async #call(method, path, body, okText) {
    try {
      const data = await api(method, path, body);
      if (data.snapshot) this.game.applySnapshot(data.snapshot);
      if (okText) this.hud.toast(okText, 'success');
      return data;
    } catch (err) {
      this.hud.toast(err.message, 'error');
      return null;
    }
  }

  // ── Alianza ─────────────────────────────────────────────────────────────────

  async openAlliance() {
    this.hud.showModal('alliance', '<div class="modal-card"><p class="muted">Cargando…</p></div>');
    const [mine, list] = await Promise.all([this.#call('GET', '/api/alliance'), this.#call('GET', '/api/alliances')]);
    this.alliance = mine?.alliance ?? null;
    this.alliances = list?.alliances ?? [];
    this.renderAlliance();
  }

  renderAlliance() {
    if (this.hud.modalKind !== 'alliance') return;
    this.hud.showModal('alliance', this.alliance ? this.#allianceHtml(this.alliance) : this.#noAllianceHtml());
  }

  #allianceHtml(a) {
    const rows = a.members
      .map(
        (m) => `<tr>
          <td>${m.online == null ? '' : `<span class="dot ${m.online ? 'on' : ''}"></span>`}<button class="link" data-action="profile" data-name="${escapeHtml(m.name)}">${escapeHtml(m.name)}</button>${roleBadge(m.role)}<div class="muted small">${escapeHtml(m.city ?? '')}</div></td>
          <td>${fmtNum(m.points)}</td>
          <td class="row-actions">
            ${m.island ? `<button class="ghost small" data-action="goto" data-island="${m.island}" title="Ver en el mapa">🗺️</button>` : ''}
            ${m.name !== this.game.username ? `<button class="ghost small" data-action="mail-to" data-name="${escapeHtml(m.name)}" title="Mensaje">✉️</button>` : ''}
            ${a.can?.roles && !m.founder ? `<select class="role-select" data-action="set-role" data-user="${m.id}" title="Su rango en la alianza">${ROLE_CHOICES.map((r) => `<option value="${r}" ${m.role === r ? 'selected' : ''}>${r === 'miembro' ? 'Miembro (sin rango)' : `${ALLIANCE_ROLES[r].icon} ${ALLIANCE_ROLES[r].name} (${ALLIANCE_ROLES[r].short})`}</option>`).join('')}</select><button class="ghost small" data-action="transfer" data-user="${m.id}" data-name="${escapeHtml(m.name)}" title="Cederle la alianza (será el Oikistes)">🏛️</button>` : ''}
            ${a.canManage && !m.founder && m.name !== this.game.username && (ALLIANCE_ROLES[m.role]?.rank ?? 1) < (ALLIANCE_ROLES[a.role]?.rank ?? 1) ? `<button class="ghost small" data-action="kick" data-user="${m.id}" title="Expulsar">✕</button>` : ''}
          </td>
        </tr>`,
      )
      .join('');
    const description = a.canManage
      ? `<form class="stack" data-form="description"><textarea name="text" maxlength="500" rows="3" placeholder="Mensaje para los miembros…">${escapeHtml(a.description ?? '')}</textarea>
          <button class="ghost small">Guardar descripción</button></form>`
      : a.description
        ? `<p class="desc" translate="no">${escapeHtml(a.description)}</p>`
        : '';
    return `<div class="modal-card">
      ${head('🤝', `${escapeHtml(a.name)} <span class="tag">[${escapeHtml(a.tag)}]</span>`, `${a.members.length} ${a.members.length === 1 ? 'miembro' : 'miembros'} · ${fmtNum(a.points)} puntos`, 'alianzas')}
      <div class="tabs small-tabs">
        <button data-action="ally-tab" data-tab="members" class="${this.allianceTab === 'members' ? 'active' : ''}">👥 Miembros</button>
        <button data-action="ally-tab" data-tab="forum" class="${this.allianceTab === 'forum' ? 'active' : ''}">🗂️ Foro${this.game.forumUnread ? ` (${this.game.forumUnread})` : ''}</button>
      </div>
      ${
        this.allianceTab === 'forum'
          ? this.#forumHtml()
          : `${description}
      <table class="ranking"><thead><tr><th>Miembro</th><th>Puntos</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      <p class="muted small">Los miembros de una alianza no pueden atacarse entre sí. Usa el transporte para ayudarles con recursos.</p>
      <div class="modal-actions">
        <button class="primary small auto" data-action="alliance-chat">💬 Chat de la alianza</button>
        ${a.members.length > 1 ? '<button class="ghost small" data-action="circular">📜 Circular</button>' : ''}
        <button class="ghost small" data-action="leave">Dejar la alianza</button>
      </div>
      ${this.#applicationsHtml(a)}
      ${a.canManage ? `<label class="toggle-row"><input type="checkbox" data-action="alliance-open" ${a.open ? 'checked' : ''} /> Alianza abierta: entra quien quiera, sin solicitud</label>` : ''}
      ${rolesHelp(a)}
      ${this.#diplomacyHtml(a)}`
      }
    </div>`;
  }

  // ── Foro de la alianza ──────────────────────────────────────────────────────

  async #loadForum() {
    const data = await this.#call('GET', '/api/forum');
    this.forum = data ?? { threads: [] };
  }

  async #openThread(id) {
    const data = await this.#call('GET', `/api/forum/thread?id=${id}`);
    if (data) this.thread = data.thread;
    else await this.#loadForum();
    this.renderAlliance();
  }

  #forumHtml() {
    if (!this.forum) return '<p class="muted">Cargando el foro…</p>';
    const text = (s) => escapeHtml(s).replace(/\n/g, '<br />');
    const a = this.alliance;
    const roles = new Map((a?.members ?? []).map((m) => [m.name, m.role]));
    const roleTag = (name) => {
      const role = roles.get(name);
      const r = ALLIANCE_ROLES[role];
      return r && role !== 'miembro' ? `<span class="board-tag ${role === 'oikistes' || role === 'hegemon' ? 'staff' : 'officer'}" title="${r.title}">${r.icon} ${r.name} · ${r.short}</span>` : '';
    };
    const crumbs = (items) =>
      `<nav class="board-crumbs small">${items.map(([action, label]) => (action ? `<button class="link" data-action="${action}">${label}</button>` : `<span>${label}</span>`)).join('<span class="muted">›</span>')}</nav>`;
    const forumName = `🗂️ Foro de ${a ? `[${escapeHtml(a.tag)}]` : 'la alianza'}`;
    if (this.thread) {
      const th = this.thread;
      const posts = th.posts
        .map((p, i) => {
          const tags = [roleTag(p.author), p.author === th.author && i > 0 ? '<span class="board-tag">Autor del tema</span>' : '', p.author === this.game.username ? '<span class="board-tag">Tú</span>' : ''].join('');
          const del = th.canModerate || p.author === this.game.username ? `<span class="post-tools"><button class="post-tool" data-action="forum-delete-post" data-id="${th.id}" data-post="${p.id}" title="${i === 0 ? 'Borrar el tema entero' : 'Borrar el mensaje'}">🗑️</button></span>` : '';
          return `<article class="post${i === 0 ? ' first' : ''}" style="--who: ${nameColor(p.author)}">
            <span class="post-avatar" aria-hidden="true">${escapeHtml(initial(p.author))}</span>
            <div class="post-body">
              <div class="post-head"><button class="link post-author" data-action="profile" data-name="${escapeHtml(p.author)}" translate="no">${escapeHtml(p.author)}</button>${tags}<span class="post-meta"><span class="muted small">${i === 0 ? 'Abrió el tema' : `#${i + 1}`} · ${fmtAgo(p.t)}</span>${del}</span></div>
              <p translate="no">${text(p.text)}</p>
              ${reactionsHtml(p, { can: p.author !== this.game.username, action: 'forum-react' })}
            </div>
          </article>`;
        })
        .join('');
      const replies = th.posts.length - 1;
      const tools = [
        th.canModerate ? '<span class="muted small">Administrar:</span>' : '',
        th.canModerate ? `<button class="ghost small" data-action="forum-pin" data-id="${th.id}">${th.pinned ? '📌 Desfijar' : '📌 Fijar'}</button>` : '',
        th.canModerate ? `<button class="ghost small" data-action="forum-lock" data-id="${th.id}">${th.locked ? '🔓 Abrir' : '🔒 Cerrar'}</button>` : '',
        th.canModerate ? `<button class="ghost small" data-action="forum-rename" data-id="${th.id}" data-title="${escapeHtml(th.title)}">✏️ Renombrar</button>` : '',
        th.canModerate || th.mine ? `<button class="ghost small danger" data-action="forum-delete" data-id="${th.id}" title="Borrar el tema">🗑️ Borrar</button>` : '',
      ].join('');
      return `<div class="ally-forum board-body">
        ${crumbs([['forum-back', forumName], [null, 'Tema']])}
        <header class="board-topic" style="--sec: var(--gold)">
          <h4 class="board-title">${th.pinned ? '<span class="board-tag pin">📌 Fijado</span>' : ''}${th.locked ? '<span class="board-tag lock">🔒 Cerrado</span>' : ''}<span translate="no">${escapeHtml(th.title)}</span></h4>
          <p class="muted small">Abierto por <b translate="no">${escapeHtml(th.author)}</b> ${fmtAgo(th.t)} · ${replies} ${replies === 1 ? 'respuesta' : 'respuestas'}</p>
          ${tools ? `<div class="board-mod">${tools}</div>` : ''}
        </header>
        <div class="posts">${posts}</div>
        ${
          th.canReply === false
            ? '<p class="board-empty muted small">🔒 Este tema está cerrado: ya no admite respuestas.</p>'
            : `<form class="board-reply stack" data-form="forum-reply" data-id="${th.id}">
          <textarea name="text" rows="3" maxlength="3000" placeholder="Escribe tu respuesta…" required></textarea>
          <div class="board-actions"><button class="primary small">Responder</button></div>
        </form>`
        }
      </div>`;
    }
    const threads = this.forum.threads;
    const rows = threads
      .map(
        (th) => `<li class="board-thread${th.unread ? ' unread' : ''}${th.pinned ? ' pinned' : ''}" data-action="forum-open" data-id="${th.id}" tabindex="0">
          <span class="bt-main">
            <span class="bt-title">${th.pinned ? '<span class="board-tag pin">📌 Fijado</span>' : ''}${th.locked ? '<span class="board-tag lock">🔒 Cerrado</span>' : ''}<span translate="no">${escapeHtml(th.title)}</span></span>
            <span class="bt-by muted small">por <b translate="no">${escapeHtml(th.author)}</b> · ${fmtAgo(th.t)}</span>
          </span>
          <span class="bt-count" title="Respuestas">💬 ${Math.max(0, th.count - 1)}</span>
          <span class="bt-last small"><b translate="no">${escapeHtml(th.lastBy)}</b><span class="muted">${fmtAgo(th.last)}</span></span>
        </li>`,
      )
      .join('');
    return `<div class="ally-forum board-body">
      <header class="board-hero" style="--sec: var(--gold)">
        <span class="board-medal">🗂️</span>
        <div><h4>Foro de la alianza</h4><p class="small">Solo lo leen los miembros de la alianza: planes de ataque, quién necesita recursos, reglas…</p></div>
        <button class="primary small" data-action="forum-compose">✏️ Tema nuevo</button>
      </header>
      <form class="board-compose stack" data-form="forum-new" ${threads.length ? 'hidden' : ''}>
        <input name="title" maxlength="80" minlength="3" placeholder="Título del tema" required />
        <textarea name="text" rows="4" maxlength="3000" placeholder="¿Qué quieres contar a la alianza?" required></textarea>
        <div class="board-actions">${threads.length ? '<button type="button" class="ghost small" data-action="forum-compose">Cancelar</button>' : ''}<button class="primary small">Publicar el tema</button></div>
      </form>
      ${
        threads.length
          ? `<div class="board-cols small muted"><span>Tema</span><span>Respuestas</span><span>Último mensaje</span></div><ul class="board-threads">${rows}</ul>`
          : '<p class="board-empty muted">Todavía no hay ningún tema. Abre el primero: planes de ataque, quién necesita recursos, reglas de la alianza…</p>'
      }
    </div>`;
  }

  #applicationsHtml(a) {
    if (!a.canManage) return '';
    const rows = a.applications
      .map(
        (x) => `<div class="diplo-row"><div><button class="link" data-action="profile" data-name="${escapeHtml(x.name)}">${escapeHtml(x.name)}</button> <span class="muted small">· ${fmtNum(x.points)} pts · ${fmtAgo(x.t)}</span>${x.text ? `<div class="small">“${escapeHtml(x.text)}”</div>` : ''}</div>
          <div class="row-actions"><button class="primary small" data-action="answer" data-user="${x.id}" data-accept="1">✔ Aceptar</button><button class="ghost small" data-action="answer" data-user="${x.id}" data-accept="0">✕</button></div></div>`,
      )
      .join('');
    return `<h4>📨 Solicitudes de ingreso ${a.applications.length ? `(${a.applications.length})` : ''}</h4>${rows || '<p class="muted small">Nadie ha pedido entrar.</p>'}`;
  }

  #diplomacyHtml(a) {
    const since = (t) => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
    // Quién puede cada cosa: la guerra, el Strategos; los pactos, el Presbeis; la paz, los dos
    const can = a.can ?? {};
    const allowed = (op, d) => (op === 'guerra' ? can.war : d?.type === 'guerra' ? can.war || can.pact : can.pact);
    const btn = (op, id, text, cls = 'ghost', d = null) => (allowed(op, d) ? `<button class="${cls} small" data-action="diplo" data-op="${op}" data-id="${id}">${text}</button>` : '');
    const rows = a.diplomacy
      .map((d) => {
        const name = `${escapeHtml(d.name)} <span class="tag">[${escapeHtml(d.tag)}]</span>`;
        let status;
        let actions = '';
        if (d.type === 'guerra') {
          const w = d.war;
          status = `<span class="rel war">⚔️ En guerra</span> desde el ${since(d.since)}${w.declaredByUs ? ' (la declarasteis vosotros)' : ''}
            <div class="war-score"><span>🗡️ Abatidos <b>${fmtNum(w.kills)}</b></span><span>💀 Perdidos <b>${fmtNum(w.losses)}</b></span><span>💰 Saqueado <b>${fmtNum(w.loot)}</b></span><span>🏚️ Os han robado <b>${fmtNum(w.lootLost)}</b></span></div>`;
          if (d.proposal?.mine) actions = `<span class="muted small">Habéis ofrecido la paz</span>${btn('rechazar', d.id, 'Retirar', 'ghost', d)}`;
          else if (d.proposal) actions = `<span class="muted small">Os ofrecen la paz</span>${btn('aceptar', d.id, '🕊️ Firmar la paz', 'primary', d)}${btn('rechazar', d.id, 'Rechazar', 'ghost', d)}`;
          else actions = btn('paz', d.id, '🕊️ Ofrecer la paz', 'ghost', d);
        } else if (d.type === 'pacto') {
          status = `<span class="rel pact">🕊️ Pacto de no agresión</span> desde el ${since(d.since)}`;
          actions = `${btn('romper', d.id, 'Romper el pacto')}${btn('guerra', d.id, '⚔️ Declarar la guerra')}`;
        } else {
          status = d.proposal?.mine ? '📜 Les habéis propuesto un pacto' : '📜 Os proponen un pacto de no agresión';
          actions = d.proposal?.mine ? btn('rechazar', d.id, 'Retirar') : `${btn('aceptar', d.id, '🕊️ Aceptar', 'primary')}${btn('rechazar', d.id, 'Rechazar')}`;
        }
        return `<div class="diplo-row"><div><b>${name}</b><div class="small">${status}</div></div><div class="row-actions">${actions}</div></div>`;
      })
      .join('');
    const busy = new Set(a.diplomacy.map((d) => d.id));
    const others = this.alliances.filter((x) => x.id !== a.id && !busy.has(x.id));
    const form =
      (can.pact || can.war) && others.length
        ? `<form class="inline-form" data-form="diplo">
            <select name="id">${others.map((x) => `<option value="${x.id}">${escapeHtml(x.name)} [${escapeHtml(x.tag)}] · ${fmtNum(x.points)} pts</option>`).join('')}</select>
            ${can.pact ? '<button class="ghost small" name="op" value="pacto">🕊️ Proponer pacto</button>' : ''}
            ${can.war ? '<button class="ghost small danger" name="op" value="guerra">⚔️ Declarar la guerra</button>' : ''}
          </form>`
        : '';
    if (!rows && !form) return '';
    return `<h4>Diplomacia</h4>
      ${rows || '<p class="muted small">Sin pactos ni guerras.</p>'}
      ${form}
      <p class="muted small">Con un pacto de no agresión no podéis atacaros. En guerra, vuestros barcos cargan un 20 % más de botín cuando saqueáis al enemigo, y se lleva la cuenta de cada batalla. ${can.pact || can.war ? '' : 'La diplomacia la llevan el Oikistes y los Hegemones, la guerra los Strategos y los pactos los Presbeis.'}</p>`;
  }

  #noAllianceHtml() {
    const rows = this.alliances
      .map(
        // (en filas y no en tabla: en el móvil no cabían el nombre, las cifras y el botón en una línea)
        (a) => `<li><span class="ap-rank">${a.rank}</span>
          <div class="ap-main"><b>${escapeHtml(a.name)}</b> <span class="tag">[${escapeHtml(a.tag)}]</span>
            <div class="ap-meta muted small"><span>${a.open ? 'Abierta' : 'Con solicitud'}</span><span title="Miembros">👥 ${a.members}</span><span title="Puntos">${fmtNum(a.points)} pts</span></div></div>
          ${
            a.applied
              ? `<button class="ghost small" data-action="cancel-apply" data-id="${a.id}" title="Retirar la solicitud">⏳ Pedido ✕</button>`
              : `<button class="ghost small" data-action="join" data-id="${a.id}" data-open="${a.open ? 1 : 0}">${a.open ? 'Unirse' : 'Pedir entrar'}</button>`
          }</li>`,
      )
      .join('');
    return `<div class="modal-card">
      ${head('🤝', 'Alianzas', 'Juntos sois más fuertes: no os atacáis y tenéis chat propio', 'alianzas')}
      <p class="muted small">En las alianzas con solicitud, el Oikistes o un Hegemon tiene que aceptarte. Puedes pedir entrar en varias a la vez.</p>
      <h4>Fundar una alianza</h4>
      <form class="inline-form" data-form="create">
        <input name="name" maxlength="30" placeholder="Nombre de la alianza" />
        <input name="tag" maxlength="5" placeholder="Etiqueta" class="short" />
        <button class="primary small auto">Fundar</button>
      </form>
      <h4>Unirse a una</h4>
      ${rows ? `<ul class="ally-pick">${rows}</ul>` : '<p class="muted">Todavía no hay ninguna. ¡Funda la primera!</p>'}
    </div>`;
  }

  // ── Correo ──────────────────────────────────────────────────────────────────

  async openMailbox(tab = this.mailTab) {
    this.mailTab = tab;
    this.openMail = null;
    this.hud.showModal('mail', '<div class="modal-card"><p class="muted">Cargando…</p></div>');
    const data = await this.#call('GET', '/api/mail');
    this.mail = data?.mail ?? [];
    this.renderMail();
  }

  compose(to = '', subject = '', circular = false) {
    this.mailTab = 'write';
    this.draft = { to, subject, circular };
    this.openMail = null;
    this.hud.showModal('mail', '');
    this.renderMail();
  }

  renderMail() {
    if (this.hud.modalKind !== 'mail') return;
    const unread = this.mail.filter((m) => m.box === 'in' && !m.read).length;
    const tabs = `<div class="tabs small-tabs">
      <button data-action="mail-tab" data-tab="in" class="${this.mailTab === 'in' ? 'active' : ''}">Recibidos${unread ? ` (${unread})` : ''}</button>
      <button data-action="mail-tab" data-tab="out" class="${this.mailTab === 'out' ? 'active' : ''}">Enviados</button>
      <button data-action="mail-tab" data-tab="write" class="${this.mailTab === 'write' ? 'active' : ''}">✏️ Escribir</button>
    </div>`;
    let body;
    if (this.mailTab === 'write') {
      const d = this.draft ?? {};
      body = `<form class="stack" data-form="mail">
        ${d.circular
          ? `<input value="📜 Para toda la alianza${this.game.alliance ? ` [${escapeHtml(this.game.alliance.tag)}]` : ''}" disabled />`
          : `<input name="to" maxlength="20" placeholder="Para (nombre del jugador)" value="${escapeHtml(d.to ?? '')}" required />`}
        <input name="subject" maxlength="80" placeholder="Asunto" value="${escapeHtml(d.subject ?? '')}" />
        <textarea name="text" maxlength="2000" rows="7" placeholder="Escribe tu mensaje…" required></textarea>
        <button class="primary">Enviar</button>
      </form>`;
    } else if (this.openMail) {
      const m = this.openMail;
      body = `<article class="letter">
        <div class="muted small">${m.box === 'in' ? `De <b>${escapeHtml(m.from)}</b>` : `Para <b>${escapeHtml(m.to)}</b>`} · ${fmtAgo(m.t)}</div>
        <h4 translate="no">${escapeHtml(m.subject)}</h4>
        <p translate="no">${escapeHtml(m.text).replace(/\n/g, '<br />')}</p>
        <div class="modal-actions">
          ${m.box === 'in' ? `<button class="primary small auto" data-action="reply" data-id="${m.id}">Responder</button>` : ''}
          <button class="ghost small" data-action="mail-back">Volver</button>
          <button class="ghost small" data-action="mail-delete" data-id="${m.id}">Borrar</button>
        </div>
      </article>`;
    } else {
      const list = this.mail.filter((m) => m.box === this.mailTab);
      body = list.length
        ? `<ul class="mail-list">${list
            .map(
              (m) => `<li data-action="mail-open" data-id="${m.id}" class="${m.read ? '' : 'unread'}">
                <span class="who">${escapeHtml(m.box === 'in' ? m.from : m.to)}</span>
                <span class="subject">${escapeHtml(m.subject)}</span>
                <span class="muted small">${fmtAgo(m.t)}</span></li>`,
            )
            .join('')}</ul>`
        : '<p class="muted">No hay mensajes.</p>';
    }
    this.hud.showModal('mail', `<div class="modal-card">${head('✉️', 'Correo', 'Mensajes privados entre jugadores')}${tabs}${body}</div>`);
  }

  // ── Perfil ──────────────────────────────────────────────────────────────────

  async openProfile(name) {
    this.hud.showModal('profile', '<div class="modal-card narrow"><p class="muted">Cargando…</p></div>');
    const data = await this.#call('GET', `/api/profile?name=${encodeURIComponent(name)}`);
    if (!data || this.hud.modalKind !== 'profile') return;
    const p = data.profile;
    const earned = new Set(p.achievements);
    const meView = p.name === this.game.username;
    const medals = ACHIEVEMENTS.map(
      (a) =>
        `<li class="${earned.has(a.id) ? 'got' : ''} ${p.titleId === a.id ? 'titled' : ''}" title="${a.name}: ${a.text}"><span>${a.icon}</span><b>${a.name}</b><small>${a.text}</small>${
          meView && earned.has(a.id) ? `<button class="link small" data-action="set-title" data-id="${p.titleId === a.id ? '' : a.id}">${p.titleId === a.id ? 'Quitar título' : 'Usar de título'}</button>` : ''
        }</li>`,
    ).join('');
    const me = p.name === this.game.username;
    this.hud.showModal(
      'profile',
      `<div class="modal-card">
        ${head(p.banner?.emblem ?? '👤', `${escapeHtml(p.name)}${p.alliance ? ` <span class="tag">[${escapeHtml(p.alliance.tag)}]</span>` : ''}`, `${p.title ? `«${escapeHtml(p.title)}» · ` : ''}${p.online == null ? '' : p.online ? '🟢 En línea · ' : 'Desconectado · '}en el archipiélago desde ${new Date(p.joined).toLocaleDateString('es-ES')}`, 'perfil')}
        <div class="stat-grid">
          <div><b>${p.rank ?? '—'}</b><span>puesto</span></div>
          <div><b>${fmtNum(p.points)}</b><span>puntos</span></div>
          <div><b>${p.townLevel}</b><span>ayuntamiento</span></div>
          <div><b>${fmtNum(p.victories)}</b><span>victorias</span></div>
          <div><b>${fmtNum(p.kills ?? 0)}</b><span>bajas enemigas</span></div>
          <div><b>${fmtNum(p.loot ?? 0)}</b><span>botín</span></div>
        </div>
        <div class="info-row"><span>🏰 Ciudad</span><b>${escapeHtml(p.city ?? '')}</b></div>
        <div class="info-row"><span>🤝 Alianza</span><b>${p.alliance ? escapeHtml(p.alliance.name) : 'Ninguna'}</b></div>
        ${p.colonies.length ? `<div class="info-row"><span>🚩 Colonias</span><span>${p.colonies.map(escapeHtml).join(', ')}</span></div>` : ''}
        ${p.coloso ? `<div class="info-row"><span>🗽 Coloso</span><b>Nivel ${p.coloso}</b></div>` : ''}
        ${p.feats?.won || p.feats?.top || p.feats?.heart ? `<div class="info-row"><span>🌋 Gestas de la Liga</span><b>${p.feats.won} ${p.feats.won === 1 ? 'ganada' : 'ganadas'}${p.feats.top ? ` · ⚡ Azote ×${p.feats.top}` : ''}${p.feats.heart ? ` · 🦁 Corazón de león ×${p.feats.heart}` : ''}</b></div>` : ''}
        ${historyChart(p.history)}
        ${me ? this.#bannerHtml(p) : ''}
        <h4>Logros (${earned.size}/${ACHIEVEMENTS.length})</h4>
        <ul class="medals">${medals}</ul>
        ${p.hero ? `<div class="info-row"><span>🎖️ Almirante</span><b>${escapeHtml(p.hero.name)} · nivel ${p.hero.level}</b></div>` : ''}
        <div class="modal-actions">
          ${me ? '' : `<button class="primary small auto" data-action="mail-to" data-name="${escapeHtml(p.name)}">✉️ Mandar un mensaje</button>`}
          ${me ? '' : `<button class="ghost small" data-action="goto" data-island="${p.island}">🗺️ Ver su ciudad</button>`}
          ${me ? '' : `<button class="ghost small" data-action="friend-add" data-name="${escapeHtml(p.name)}">👥 Añadir amigo</button>`}
        </div>
        ${this.game.admin && !me
          ? `<div class="admin-tools"><b>🛠️ Moderación</b>${p.muted ? ' · silenciado' : ''}${p.banned ? ' · suspendido' : ''}
              <div class="modal-actions">
                <button class="ghost small" data-action="mod" data-op="mute" data-minutes="60" data-name="${escapeHtml(p.name)}">🔇 1 h</button>
                <button class="ghost small" data-action="mod" data-op="mute" data-minutes="1440" data-name="${escapeHtml(p.name)}">🔇 24 h</button>
                <button class="ghost small" data-action="mod" data-op="mute" data-minutes="0" data-name="${escapeHtml(p.name)}">🔈 Quitar silencio</button>
                <button class="ghost small" data-action="mod" data-op="${p.banned ? 'unban' : 'ban'}" data-name="${escapeHtml(p.name)}">${p.banned ? '✅ Readmitir' : '⛔ Suspender'}</button>
                <button class="ghost small" data-action="mod" data-op="reset" data-name="${escapeHtml(p.name)}">🔑 Contraseña temporal</button>
                <button class="ghost small" data-action="mod" data-op="rename" data-name="${escapeHtml(p.name)}">✏️ Cambiar nombre</button>
              </div></div>`
          : ''}
      </div>`,
    );
    bindCharts(this.hud.modal);
  }

  /** Tu estandarte (color y emblema) y el nombre de tu ciudad. */
  #bannerHtml(p) {
    const cur = p.banner ?? { color: BANNER_COLORS[0], emblem: '⚜' };
    const colors = BANNER_COLORS.map(
      (c) => `<button class="swatch ${c === cur.color ? 'on' : ''}" style="--c:${c}" data-action="banner" data-color="${c}" data-emblem="${escapeHtml(cur.emblem)}" title="Color"></button>`,
    ).join('');
    const emblems = [...BANNER_EMBLEMS, ...(this.game.state.emblems ?? [])].map(
      (e) => `<button class="emblem ${e === cur.emblem ? 'on' : ''}" data-action="banner" data-color="${cur.color}" data-emblem="${e}">${e}</button>`,
    ).join('');
    return `<div class="section banner-edit">
      <h4>🎨 Tu estandarte</h4>
      <p class="desc small">Ondea en tus banderas, en tus colonias y en tu ciudad tal como la ven los demás.</p>
      <div class="swatches">${colors}</div>
      <div class="emblems">${emblems}</div>
      <form class="inline-form" data-form="rename-city">
        <input name="name" maxlength="20" placeholder="Nuevo nombre de tu ciudad" value="${escapeHtml(p.city ?? '')}" />
        <button class="ghost small">Renombrar</button>
      </form>
      <p class="muted small">Puedes cambiar el nombre de la ciudad una vez por semana.</p>
    </div>`;
  }

  // ── Recompensa diaria y bienvenida ─────────────────────────────────────────

  openDaily() {
    const d = this.game.dailyStatus();
    const days = DAILY_REWARDS.map((r, i) => {
      const n = i + 1;
      const cls = n < d.day || (!d.available && n === d.day) ? 'done' : n === d.day ? 'today' : '';
      return `<li class="${cls}"><b>Día ${n}</b>${bag(Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'favor')))}${r.favor ? `<span class="bag-item">${FAVOR_ICON} ${r.favor}</span>` : ''}</li>`;
    }).join('');
    this.hud.showModal(
      'daily',
      `<div class="modal-card">
        ${head('🎁', 'Regalo diario', d.available ? `Racha de ${d.streak} ${d.streak === 1 ? 'día' : 'días'}. ¡Vuelve mañana para seguirla!` : 'Ya lo has recogido hoy. Vuelve mañana.', 'objetivos')}
        <ol class="daily">${days}</ol>
        <p class="muted small">Las cantidades crecen con el nivel de tu ayuntamiento. Si te saltas un día, la racha vuelve a empezar.</p>
        ${d.available ? `<button class="primary" data-action="claim-daily">Recoger ${bag(Object.fromEntries(Object.entries(d.reward).filter(([k]) => k !== 'favor')))}${d.reward.favor ? ` · ${FAVOR_ICON} ${d.reward.favor}` : ''}</button>` : ''}
      </div>`,
    );
  }

  openWelcome() {
    this.hud.showModal(
      'welcome',
      `<div class="modal-card">
        ${head('⚜', `Bienvenido a Aegium, ${escapeHtml(this.game.username)}`, `Tu ciudad: ${escapeHtml(this.game.homeIsland?.name ?? '')}`)}
        <ol class="welcome">
          <li><span>🏛️</span><div><b>Haz crecer tu isla.</b> Pulsa un edificio para mejorarlo. Los recursos se producen solos, también con el juego cerrado.</div></li>
          <li><span>📋</span><div><b>Sigue las misiones.</b> Te guían paso a paso y te dan recompensas.</div></li>
          <li><span>🗺️</span><div><b>Explora el mapa</b> (tecla M). Con un puerto y botes descubrirás bárbaros, ruinas, tierras libres… y a tus vecinos.</div></li>
          <li><span>🛡️</span><div><b>Tienes protección de novato</b> hasta los 1.000 puntos (como mucho, 5 días): nadie te atacará. Aprovecha para prepararte, que después llegan piratas y vecinos con hambre.</div></li>
          <li><span>🤝</span><div><b>Únete a una alianza</b> o funda la tuya: os defenderéis, comerciaréis y tendréis chat propio.</div></li>
          <li><span>📖</span><div><b>¿Dudas?</b> La <button class="link" data-action="welcome-guide">guía del juego</button> lo explica todo (tecla <kbd>?</kbd>), y cada panel tiene su botón <b>?</b> con lo que hace falta saber.</div></li>
        </ol>
        <button class="primary" data-action="welcome-done">¡A jugar!</button>
      </div>`,
    );
  }

  // ── Modo vacaciones ─────────────────────────────────────────────────────────

  openVacation() {
    const now = this.game.now();
    const st = this.game.vacationStatus(now);
    const span = (h) => fmtTime((h * 3600) / universe.speed);
    let body;
    if (st.active) {
      body = `<p>Estás de vacaciones desde el ${new Date(st.since).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.</p>
        ${st.canEnd ? '<p class="hint ok">Ya puedes volver cuando quieras.</p>' : `<p class="hint">Podrás volver dentro de ${fmtTime((st.until - now) / 1000)}.</p>`}
        <div class="modal-actions"><button class="primary auto" data-action="vacation-end" ${st.canEnd ? '' : 'disabled'}>⚓ Volver al juego</button></div>`;
    } else {
      const wait = st.readyAt > now ? ` Podrás irte dentro de ${fmtTime((st.readyAt - now) / 1000)}.` : '';
      body = `<p class="desc">¿Te vas unos días? Deja tu isla a buen recaudo.</p>
        <ul class="vac-list">
          <li>🛡️ Nadie puede atacar ni espiar tu ciudad.</li>
          <li>⏸️ La isla no produce ni gasta: las tropas tampoco comen.</li>
          <li>🏴‍☠️ No llegan piratas ni visitantes.</li>
          <li>🔒 No puedes construir, investigar, reclutar ni zarpar (lo que ya estaba en marcha termina).</li>
          <li>⏳ Duran al menos ${span(VACATION.minHours)}; al volver tendrás que esperar ${span(VACATION.cooldownHours)} para irte otra vez.</li>
        </ul>
        ${st.reason ? `<p class="hint">${escapeHtml(st.reason)}${wait}</p>` : ''}
        <div class="modal-actions"><button class="primary auto" data-action="vacation-start" ${st.reason ? 'disabled' : ''}>🏖️ Irme de vacaciones</button></div>`;
    }
    this.hud.showModal('vacation', `<div class="modal-card narrow">${head('🏖️', 'Modo vacaciones', st.active ? 'Tu isla descansa' : 'Para cuando no puedas jugar', 'vacaciones')}${body}</div>`);
  }

  async openPassword() {
    const email = (await api('GET', '/api/email').catch(() => null))?.email;
    this.hud.showModal(
      'password',
      `<div class="modal-card narrow">
        ${head('🔑', 'Cuenta y contraseña', escapeHtml(this.game.username), 'cuenta')}
        <h4>🔑 Contraseña</h4>
        <form class="stack" data-form="password">
          <input type="password" name="current" placeholder="Contraseña actual" autocomplete="current-password" required />
          <input type="password" name="next" placeholder="Contraseña nueva (6 o más caracteres)" autocomplete="new-password" minlength="6" required />
          <input type="password" name="next2" placeholder="Repite la nueva" autocomplete="new-password" required />
          <button class="primary">Cambiar</button>
        </form>
        <h4>✉️ Correo</h4>
        <p class="desc small">${email ? `Tu cuenta usa <b>${escapeHtml(email)}</b>. Si olvidas la contraseña, te mandamos allí un enlace para poner otra.` : 'Tu cuenta aún no tiene correo.'}</p>
        <form class="stack" data-form="email">
          <input type="email" name="email" placeholder="Correo nuevo" autocomplete="email" maxlength="120" required />
          <input type="password" name="password" placeholder="Tu contraseña actual" autocomplete="current-password" required />
          <button class="ghost">Cambiar el correo</button>
        </form>
        <p class="hint small email-sent" hidden></p>
      </div>`,
    );
  }

  // ── Avisos de fallos ───────────────────────────────────────────────────────

  openBugReport() {
    this.hud.showModal(
      'bug',
      `<div class="modal-card narrow">
        ${head('🐞', 'Reportar un fallo', 'Les llega a los moderadores')}
        <form class="stack" data-form="bug">
          <textarea name="text" rows="7" minlength="10" maxlength="1500" placeholder="¿Qué ha pasado? Cuéntanos qué estabas haciendo, qué esperabas que pasara y qué pasó." required></textarea>
          <p class="muted small">Con tu aviso se manda también, para encontrar el fallo: lo que tenías abierto en el juego, tu navegador, el tamaño de la pantalla, el idioma y los últimos errores de la página. Te pueden contestar por ✉️ correo.</p>
          <button class="primary">Enviar el aviso</button>
        </form>
      </div>`,
    );
    this.hud.modal.querySelector('textarea')?.focus();
  }

  /** Lo que se adjunta a un aviso de fallo (sin nada personal: qué se veía y en qué navegador). */
  #bugContext() {
    const build = [...document.scripts].map((s) => s.src).find((src) => /\/assets\/index/.test(src));
    return {
      vista: `${this.hud.view ?? '?'}${this.hud.selected ? ` · ${this.hud.selected}` : ''}`,
      navegador: navigator.userAgent,
      pantalla: `${innerWidth}×${innerHeight} @${devicePixelRatio}`,
      idioma: `${document.documentElement.lang} (${navigator.language})`,
      version: build ? build.split('/').pop() : 'desarrollo',
      errores: recentErrors().length ? recentErrors() : 'ninguno',
    };
  }

  // ── Amigos ─────────────────────────────────────────────────────────────────

  /**
   * Ventana de amigos. Sin datos los pide al servidor (con «Cargando…» mientras tanto, salvo al
   * refrescarla). Mientras está abierta se refresca sola, sin perder lo que estés escribiendo.
   */
  async openFriends(data = null, { refresh = false } = {}) {
    if (!data && !refresh) this.hud.showModal('friends', '<div class="modal-card narrow"><p class="muted">Cargando tus amigos…</p></div>');
    data ??= await this.#call('GET', '/api/friends');
    if (!data || this.hud.modalKind !== 'friends') return;
    this.friends = data;
    this.friendRequests = this.game.friendRequests;
    clearInterval(this.friendsTimer);
    this.friendsTimer = setInterval(() => {
      if (this.hud.modalKind !== 'friends' || this.hud.modal.hidden) clearInterval(this.friendsTimer);
      else this.openFriends(null, { refresh: true });
    }, 20000);
    const typed = this.hud.modal.querySelector('.friend-add input');
    const draft = typed?.value ?? '';
    const focused = typed && document.activeElement === typed;
    const person = (f, buttons) => `<li class="friend${f.online ? ' online' : ''}">
        <span class="dot" title="${f.online ? 'Conectado ahora' : 'Desconectado'}"></span>
        <div class="friend-who" data-action="profile" data-name="${escapeHtml(f.name)}">
          <b>${f.alliance ? `[${escapeHtml(f.alliance)}] ` : ''}${escapeHtml(f.name)}</b>
          <span class="muted small">${escapeHtml(f.city)} · ${fmtNum(f.score)} pts · ${f.online ? 'conectado' : f.lastSeen ? `visto ${fmtAgo(Date.now() - f.lastSeen)}` : 'sin conectar'}</span>
        </div>
        <div class="friend-actions">${buttons}</div>
      </li>`;
    const friends = data.friends
      .map((f) =>
        person(
          f,
          `<button class="icon-btn tiny" data-action="mail-to" data-name="${escapeHtml(f.name)}" title="Mandar un mensaje">✉️</button>
           <button class="icon-btn tiny" data-action="goto" data-island="${f.island}" title="Ver su ciudad">🗺️</button>
           <button class="icon-btn tiny" data-action="friend-remove" data-name="${escapeHtml(f.name)}" title="Dejar de ser amigos">✕</button>`,
        ),
      )
      .join('');
    const incoming = data.incoming
      .map((f) =>
        person(
          f,
          `<button class="primary small" data-action="friend-answer" data-accept="1" data-name="${escapeHtml(f.name)}">Aceptar</button>
           <button class="ghost small" data-action="friend-answer" data-name="${escapeHtml(f.name)}">No</button>`,
        ),
      )
      .join('');
    const outgoing = data.outgoing.map((f) => person(f, `<button class="ghost small" data-action="friend-remove" data-name="${escapeHtml(f.name)}">Retirar</button>`)).join('');
    const online = data.friends.filter((f) => f.online).length;
    this.hud.showModal(
      'friends',
      `<div class="modal-card narrow friends-modal">
        ${head('👥', 'Amigos', data.friends.length ? `${online} de ${data.friends.length} conectados` : 'Añade a otros capitanes por su nombre', 'alianzas')}
        <form class="friend-add" data-form="friend-add">
          <input type="text" name="name" placeholder="Nombre del jugador" maxlength="20" autocomplete="off" required />
          <button class="primary small">Añadir</button>
        </form>
        ${incoming ? `<h4>📨 Quieren ser tus amigos</h4><ul class="friends">${incoming}</ul>` : ''}
        <h4>👥 Tus amigos</h4>
        ${friends ? `<ul class="friends">${friends}</ul>` : '<p class="muted small">Todavía no tienes amigos. Escribe el nombre de un jugador para pedirle amistad, o pulsa «Añadir amigo» en su perfil.</p>'}
        ${outgoing ? `<h4>⏳ Esperando respuesta</h4><ul class="friends">${outgoing}</ul>` : ''}
      </div>`,
    );
    const input = this.hud.modal.querySelector('.friend-add input');
    if (input && draft) input.value = draft;
    if (input && focused) input.focus();
  }

  openSimulator(preset) {
    this.hud.showModal('sim', simulatorHtml(preset));
    const form = this.hud.modal.querySelector('[data-form="sim"]');
    form?.addEventListener('input', (e) => {
      if (e.target.name === 'd-kraken') syncKrakenLevel(form);
    });
  }

  // ── Mercado del archipiélago ───────────────────────────────────────────────

  /** Pide las ofertas si hace rato que no se miran (mientras el mercado está abierto). */
  async refreshOffers(force = false) {
    if (!force && Date.now() - this.offersAt < 15_000) return;
    this.offersAt = Date.now();
    const data = await this.#call('GET', '/api/market');
    if (data) {
      this.offers = data.offers;
      this.hud.render();
    }
  }

  marketHtml() {
    // Con el puerto bloqueado u ocupado no se comercia (retirar las tuyas sí se puede)
    const closed = this.game.portClosed();
    const rows = this.offers
      .map((o) => {
        const [gr, gn] = Object.entries(o.give)[0];
        const [wr, wn] = Object.entries(o.want)[0];
        const ratio = (wn * RESOURCES[wr].value) / (gn * RESOURCES[gr].value);
        const deal = ratio < 0.85 ? 'good' : ratio > 1.2 ? 'bad' : '';
        // Lo que pide lo llevan tus mercantes: cuántos hacen falta (y si los tienes libres en el puerto)
        const ships = tradeShips(o.want, this.game.state);
        const free = this.game.units.mercante ?? 0;
        const fleet = o.mine ? `🛥 ${o.ships ?? 0} esperando en tu puerto` : o.closed ? '⛓️ su puerto está cerrado' : `${free < ships ? '⚠️ ' : ''}llevas el pago en ${ships} 🛥`;
        const blocked = closed || (o.closed && !o.mine);
        return `<li class="offer ${deal}">
          <div><b>${escapeHtml(o.sellerName)}</b> da ${bag(o.give)} por ${bag(o.want)}
            <div class="muted small">${fmtAgo(o.t)} · ${deal === 'good' ? 'buen trato' : deal === 'bad' ? 'caro' : 'precio justo'} (×${fmtDec(ratio)}) · ${fleet}</div></div>
          ${o.mine
            ? `<button class="ghost small" data-action="offer-cancel" data-id="${o.id}">Retirar</button>`
            : `<button class="primary small auto" data-action="offer-accept" data-id="${o.id}" data-need='${JSON.stringify(o.want)}' data-blocked="${blocked ? 1 : 0}" ${blocked ? 'disabled' : ''}>Aceptar</button>`}
        </li>`;
      })
      .join('');
    return `<h4>Mercado del archipiélago</h4>
      <p class="desc small">Ofertas de otros jugadores, sin impuestos. Lo que ofreces queda apartado, con los barcos mercantes que lo llevarán (uno por cada ${fmtNum(merchantCargo(this.game.state))}), hasta que alguien acepta o caduca a los 3 días. Al cerrar el trato, los mercaderes de cada uno zarpan con su parte: la carga llega cuando atracan y los barcos vuelven después.</p>
      <div class="offer-form">
        <label>Doy ${resPicker('o-give', 'madera', 'Recurso que das')}<input type="number" name="o-give-n" min="1" value="500" inputmode="numeric" /></label>
        <label>Pido ${resPicker('o-want', 'cristal', 'Recurso que pides')}<input type="number" name="o-want-n" min="1" value="200" inputmode="numeric" /></label>
        <button class="primary small" data-action="offer-post" ${closed ? 'disabled' : ''}>Publicar oferta</button>
      </div>
      ${rows ? `<ul class="offers">${rows}</ul>` : '<p class="muted small">No hay ofertas ahora mismo.</p>'}`;
  }

  // ── Acciones de los botones ────────────────────────────────────────────────

  /** Clic dentro de una ventana de alianza o correo. Devuelve true si lo ha gestionado. */
  /** Cambios en la ventana: el rango de un miembro (el Oikistes, con su selector). */
  async onModalChange(e) {
    const sel = e.target.closest?.('select[data-action="set-role"]');
    if (!sel) return false;
    sel.disabled = true;
    const data = await this.#call('POST', '/api/alliance/role', { userId: Number(sel.dataset.user), role: sel.value });
    if (data) this.alliance = data.alliance;
    this.renderAlliance();
    return true;
  }

  async onModalClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return false;
    const { action } = btn.dataset;
    switch (action) {
      case 'join': {
        const open = btn.dataset.open === '1';
        const text = open ? '' : await askPrompt('¿Quieres decirles algo? (opcional)', { title: 'Pedir entrar en la alianza', icon: '🤝', placeholder: 'Un saludo, de dónde eres…', ok: 'Enviar solicitud' });
        if (text === null) return true;
        const data = await this.#call('POST', '/api/alliance/join', { id: btn.dataset.id, text }, open ? '🤝 Te has unido a la alianza' : '📨 Solicitud enviada: el Oikistes o un Hegemon te responderá');
        if (data?.alliance) {
          this.alliance = data.alliance;
          this.renderAlliance();
        } else if (data) await this.openAlliance();
        return true;
      }
      case 'cancel-apply': {
        const data = await this.#call('POST', '/api/alliance/cancel', { id: btn.dataset.id }, 'Solicitud retirada');
        if (data) await this.openAlliance();
        return true;
      }
      case 'answer':
      case 'officer':
      case 'transfer': {
        if (action === 'transfer' && !(await askConfirm(`¿Ceder la alianza a ${btn.dataset.name}? Será el nuevo Oikistes y tú pasarás a ser Hegemon.`, { title: 'Ceder la alianza', icon: '🏛️', ok: 'Ceder' }))) return true;
        const path = { answer: '/api/alliance/answer', officer: '/api/alliance/officer', transfer: '/api/alliance/transfer' }[action];
        const data = await this.#call('POST', path, { userId: Number(btn.dataset.user), accept: btn.dataset.accept === '1', on: btn.dataset.on === '1' });
        if (data) {
          this.alliance = data.alliance;
          this.renderAlliance();
        }
        return true;
      }
      case 'alliance-open': {
        const data = await this.#call('POST', '/api/alliance/open', { open: btn.checked }, btn.checked ? 'La alianza ahora es abierta' : 'Ahora hay que pedir permiso para entrar');
        if (data) this.alliance = data.alliance;
        return true;
      }
      case 'leave': {
        if (!(await askConfirm('¿Seguro que quieres dejar la alianza?', { title: 'Dejar la alianza', icon: '🤝', ok: 'Dejarla', danger: true }))) return true;
        const data = await this.#call('POST', '/api/alliance/leave', {}, 'Has dejado la alianza');
        if (data) await this.openAlliance();
        return true;
      }
      case 'kick': {
        if (!(await askConfirm('¿Expulsar a este miembro de la alianza?', { title: 'Expulsar', icon: '✕', ok: 'Expulsar', danger: true }))) return true;
        const data = await this.#call('POST', '/api/alliance/kick', { userId: Number(btn.dataset.user) });
        if (data) {
          this.alliance = data.alliance;
          this.renderAlliance();
        }
        return true;
      }
      case 'ally-tab':
        this.allianceTab = btn.dataset.tab;
        this.thread = null;
        if (this.allianceTab === 'forum') {
          this.forum = null;
          this.renderAlliance();
          await this.#loadForum();
        }
        this.renderAlliance();
        return true;
      case 'forum-open':
        await this.#openThread(Number(btn.dataset.id));
        return true;
      case 'forum-react': {
        btn.disabled = true;
        const thread = this.thread;
        const data = await this.#call('POST', '/api/forum/react', { id: thread.id, post: Number(btn.dataset.post), vote: Number(btn.dataset.vote) });
        if (data?.thread) {
          // (sin que la ventana salte arriba)
          const top = this.hud.modal.scrollTop;
          this.thread = data.thread;
          this.renderAlliance();
          this.hud.modal.scrollTop = top;
        } else btn.disabled = false;
        return true;
      }
      case 'forum-compose': {
        // Abre (o cierra) el formulario del tema nuevo
        const form = this.hud.modal.querySelector('.board-compose');
        if (form) {
          form.hidden = !form.hidden;
          if (!form.hidden) form.querySelector('input')?.focus();
        }
        return true;
      }
      case 'forum-back':
        this.thread = null;
        await this.#loadForum();
        this.renderAlliance();
        return true;
      case 'forum-pin':
      case 'forum-lock':
      case 'forum-rename':
      case 'forum-delete':
      case 'forum-delete-post': {
        // Administrar el foro: fijar, cerrar, renombrar y borrar temas o mensajes
        const op = action.slice(6);
        const body = { id: Number(btn.dataset.id) };
        if (op === 'delete' && !(await askConfirm('¿Borrar este tema con todas sus respuestas?', { title: 'Borrar el tema', icon: '🗑️', ok: 'Borrar', danger: true }))) return true;
        if (op === 'delete-post') {
          if (!(await askConfirm('¿Borrar este mensaje? No se puede deshacer.', { title: 'Borrar el mensaje', icon: '🗑️', ok: 'Borrar', danger: true }))) return true;
          body.post = Number(btn.dataset.post);
        }
        if (op === 'rename') {
          const title = await askPrompt('El nuevo título del tema:', { title: 'Renombrar el tema', icon: '✏️', value: btn.dataset.title ?? '', ok: 'Guardar' });
          if (title == null) return true;
          body.title = title;
        }
        const data = await this.#call('POST', `/api/forum/${op}`, body);
        if (!data) return true;
        this.forum = { canModerate: data.canModerate, threads: data.threads };
        this.thread = data.thread ?? null;
        this.renderAlliance();
        return true;
      }
      case 'vacation-start': {
        if (!(await askConfirm('¿Irte de vacaciones?\nTu isla dejará de producir y no podrás volver hasta que pase el tiempo mínimo.', { title: 'Modo vacaciones', icon: '🏖️', ok: 'Irme de vacaciones' }))) return true;
        btn.disabled = true;
        const res = await this.game.startVacation();
        if (!res.ok) this.hud.toast(res.reason, 'error');
        this.openVacation();
        return true;
      }
      case 'vacation-end': {
        btn.disabled = true;
        const res = await this.game.endVacation();
        if (!res.ok) this.hud.toast(res.reason, 'error');
        else this.hud.closeModal();
        return true;
      }
      case 'diplo': {
        const { op, id } = btn.dataset;
        if (op === 'guerra' && !(await askConfirm('¿Declarar la guerra? Se anunciará a todo el archipiélago.', { title: 'Declarar la guerra', icon: '⚔️', ok: 'Declarar la guerra', danger: true }))) return true;
        if (op === 'romper' && !(await askConfirm('¿Romper el pacto de no agresión?', { title: 'Romper el pacto', icon: '📜', ok: 'Romperlo', danger: true }))) return true;
        const data = await this.#call('POST', '/api/alliance/diplomacy', { id: Number(id), op });
        if (data) {
          this.alliance = data.alliance;
          this.renderAlliance();
        }
        return true;
      }
      case 'circular':
        this.compose('', '', true);
        return true;
      case 'alliance-chat':
        this.hud.closeModal();
        this.hud.toggleChat(true, 'alianza');
        return true;
      case 'watch-city': {
        // Una ciudad lejana: se trae a tu mapa (hacen falta Cartas náuticas) y se abre su panel
        const res = await this.game.watchCity(btn.dataset.island);
        if (!res?.ok) {
          this.hud.toast(res?.reason ?? 'No se ha podido.', 'error');
          return true;
        }
        this.hud.closeModal();
        this.hud.onSelect(btn.dataset.island);
        return true;
      }
      case 'goto':
        // Una isla lejana que no está en tu parte del mapa: se busca en el mapa del mundo
        if (!this.game.world.island(btn.dataset.island)) {
          this.hud.worldMap.open(btn.dataset.island);
          return true;
        }
        this.hud.closeModal();
        this.hud.onSelect(btn.dataset.island);
        return true;
      case 'profile':
        this.openProfile(btn.dataset.name);
        return true;
      case 'mod': {
        const { op, name, minutes } = btn.dataset;
        let reason = '';
        if (op === 'ban') {
          reason = (await askPrompt(`¿Por qué suspendes a ${name}?`, { title: 'Suspender la cuenta', icon: '🚫', ok: 'Suspender' })) ?? '';
          if (!reason) return true;
        }
        if (op === 'rename') {
          const next = (await askPrompt(`Nuevo nombre para ${name} (entrará con él, o con su correo, y su misma contraseña):`, { title: 'Cambiar nombre', icon: '✏️', value: name, ok: 'Cambiar' }))?.trim();
          if (!next || next === name) return true;
          const res = await this.#call('POST', '/api/admin/rename', { name, next }, `✏️ ${name} ahora se llama ${next}`);
          if (res) this.openProfile(res.name);
          return true;
        }
        if (op === 'reset') {
          if (!(await askConfirm(`¿Dar a ${name} una contraseña temporal? La suya dejará de valer.`, { title: 'Contraseña temporal', icon: '🔑', ok: 'Darla', danger: true }))) return true;
          const res = await this.#call('POST', '/api/admin/reset', { name });
          if (res) await askPrompt(`Contraseña temporal de ${name}: pásasela y que la cambie al entrar.`, { title: 'Contraseña temporal', icon: '🔑', value: res.password, readOnly: true, ok: 'Hecho', cancel: null });
          return true;
        }
        const body = op === 'mute' ? { name, minutes: Number(minutes) } : { name, reason };
        const res = await this.#call('POST', `/api/admin/${op}`, body, 'Hecho');
        if (res) this.openProfile(name);
        return true;
      }
      case 'claim-daily': {
        btn.disabled = true;
        const res = await this.game.claimDaily();
        if (!res.ok) this.hud.toast(res.reason, 'error');
        this.openDaily();
        return true;
      }
      case 'welcome-done':
      case 'welcome-guide':
        try {
          localStorage.setItem(`aegium.welcome.${this.game.userId}`, '1');
        } catch {
          // sin almacenamiento
        }
        if (action === 'welcome-guide') {
          this.hud.openGuide('inicio');
          return true;
        }
        this.hud.closeModal();
        if (this.game.dailyStatus().available) this.openDaily();
        return true;
      case 'mail-to':
        this.compose(btn.dataset.name);
        return true;
      case 'friend-add': {
        const res = await this.#call('POST', '/api/friends/add', { name: btn.dataset.name });
        if (res) this.hud.toast(res.result === 'amigos' ? `👥 Ya sois amigos` : `👥 Solicitud de amistad enviada a ${btn.dataset.name}`, 'success');
        return true;
      }
      case 'friend-answer': {
        const res = await this.#call('POST', '/api/friends/answer', { name: btn.dataset.name, accept: btn.dataset.accept === '1' });
        if (res) this.openFriends(res);
        return true;
      }
      case 'friend-remove': {
        if (!(await askConfirm(`¿Quitar a ${btn.dataset.name} de tus amigos?`, { title: 'Quitar amigo', icon: '👥', ok: 'Quitar', danger: true }))) return true;
        const res = await this.#call('POST', '/api/friends/remove', { name: btn.dataset.name });
        if (res) this.openFriends(res);
        return true;
      }
      case 'set-title': {
        const res = await this.game.setTitle(btn.dataset.id);
        if (!res.ok) this.hud.toast(res.reason, 'error');
        else this.openProfile(this.game.username);
        return true;
      }
      case 'banner': {
        const res = await this.game.setBanner(btn.dataset.color, btn.dataset.emblem);
        if (!res.ok) this.hud.toast(res.reason, 'error');
        else this.openProfile(this.game.username);
        return true;
      }
      case 'mail-tab':
        this.mailTab = btn.dataset.tab;
        this.openMail = null;
        if (this.mailTab === 'write') this.draft = this.draft?.circular ? {} : (this.draft ?? {});
        this.renderMail();
        return true;
      case 'mail-open': {
        const m = this.mail.find((x) => x.id === Number(btn.dataset.id));
        this.openMail = m;
        this.renderMail();
        if (m && !m.read) {
          m.read = true;
          api('POST', '/api/mail/read', { id: m.id }).then(() => this.game.sync()).catch(() => {});
        }
        return true;
      }
      case 'mail-back':
        this.openMail = null;
        this.renderMail();
        return true;
      case 'reply': {
        const m = this.mail.find((x) => x.id === Number(btn.dataset.id));
        this.compose(m.from, m.subject.startsWith('Re:') ? m.subject : `Re: ${m.subject}`);
        return true;
      }
      case 'mail-delete': {
        const data = await this.#call('POST', '/api/mail/delete', { id: Number(btn.dataset.id) });
        if (data) {
          this.mail = data.mail;
          this.openMail = null;
          this.renderMail();
        }
        return true;
      }
    }
    return false;
  }

  async onModalSubmit(e) {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const submit = form.querySelector('button');
    if (submit) submit.disabled = true;
    try {
      if (form.dataset.form === 'create') {
        if (!String(data.name ?? '').trim() || !String(data.tag ?? '').trim()) this.hud.toast('Escribe el nombre de la alianza y su etiqueta.', 'error');
        else {
          const res = await this.#call('POST', '/api/alliance', { name: data.name, tag: data.tag }, '🤝 ¡Alianza fundada!');
          if (res) {
            this.alliance = res.alliance;
            this.renderAlliance();
          }
        }
      } else if (form.dataset.form === 'forum-new' || form.dataset.form === 'forum-reply') {
        const reply = form.dataset.form === 'forum-reply';
        const res = await this.#call('POST', reply ? '/api/forum/reply' : '/api/forum', reply ? { id: Number(form.dataset.id), text: data.text } : { title: data.title, text: data.text });
        if (res) {
          this.thread = res.thread;
          this.renderAlliance();
          this.hud.modal.querySelector('.posts')?.lastElementChild?.scrollIntoView({ block: 'nearest' });
        }
      } else if (form.dataset.form === 'diplo') {
        const op = e.submitter?.value;
        if (op === 'guerra' && !(await askConfirm('¿Declarar la guerra? Se anunciará a todo el archipiélago.', { title: 'Declarar la guerra', icon: '⚔️', ok: 'Declarar la guerra', danger: true }))) return;
        const res = await this.#call('POST', '/api/alliance/diplomacy', { id: Number(data.id), op });
        if (res) {
          this.alliance = res.alliance;
          this.renderAlliance();
        }
      } else if (form.dataset.form === 'description') {
        const res = await this.#call('POST', '/api/alliance/description', { text: data.text }, 'Descripción guardada');
        if (res) this.alliance = res.alliance;
      } else if (form.dataset.form === 'sim') {
        runSimulation(form);
      } else if (form.dataset.form === 'password') {
        if (data.next !== data.next2) {
          this.hud.toast('Las contraseñas nuevas no coinciden.', 'error');
          return;
        }
        const res = await this.#call('POST', '/api/password', { current: data.current, next: data.next }, '🔑 Contraseña cambiada: se han cerrado tus otras sesiones');
        if (res?.token) setToken(res.token);
        if (res) this.hud.closeModal();
      } else if (form.dataset.form === 'bug') {
        const res = await this.#call('POST', '/api/bug', { text: data.text, context: this.#bugContext() }, '🐞 ¡Gracias! Los moderadores ya tienen tu aviso');
        if (res) this.hud.closeModal();
      } else if (form.dataset.form === 'rename-city') {
        const res = await this.#call('POST', '/api/city', { name: data.name }, '🏰 Tu ciudad tiene nombre nuevo');
        if (res) this.openProfile(this.game.username);
      } else if (form.dataset.form === 'friend-add') {
        const res = await this.#call('POST', '/api/friends/add', { name: data.name });
        if (res) {
          this.hud.toast(res.result === 'amigos' ? '👥 Ya sois amigos' : `👥 Solicitud enviada a ${data.name}`, 'success');
          form.reset();
          this.openFriends(res);
        }
      } else if (form.dataset.form === 'email') {
        const res = await this.#call('POST', '/api/email', { email: data.email, password: data.password }, '✉️ Te hemos mandado un correo para confirmarlo');
        const hint = this.hud.modal.querySelector('.email-sent');
        if (res && hint) {
          hint.hidden = false;
          hint.innerHTML = `Abre el enlace que te hemos mandado a <b>${escapeHtml(res.email)}</b> para confirmar el cambio. Hasta entonces sigues con el correo de antes.`;
          form.reset();
        }
      } else if (form.dataset.form === 'mail') {
        const res = this.draft?.circular
          ? await this.#call('POST', '/api/alliance/circular', { subject: data.subject, text: data.text }, '📜 Circular enviada a toda la alianza')
          : await this.#call('POST', '/api/mail', { to: data.to, subject: data.subject, text: data.text }, '✉️ Mensaje enviado');
        if (res && this.draft?.circular) {
          this.draft = null;
          await this.openMailbox('out');
          return;
        }
        if (res) {
          this.mail = res.mail;
          this.draft = null;
          this.mailTab = 'out';
          this.renderMail();
        }
      }
    } finally {
      if (submit?.isConnected) submit.disabled = false;
    }
  }

  /** Botones del mercado dentro del panel del edificio. */
  async onPanelAction(action, btn, root) {
    if (action === 'offer-post') {
      const give = { [root.querySelector('[name="o-give"]').value]: Number(root.querySelector('[name="o-give-n"]').value) };
      const want = { [root.querySelector('[name="o-want"]').value]: Number(root.querySelector('[name="o-want-n"]').value) };
      const data = await this.#call('POST', '/api/market', { give, want }, '⚖️ Oferta publicada');
      if (data) this.offers = data.offers;
    } else if (action === 'offer-accept' || action === 'offer-cancel') {
      btn.disabled = true;
      const path = action === 'offer-accept' ? '/api/market/accept' : '/api/market/cancel';
      const data = await this.#call('POST', path, { id: Number(btn.dataset.id) }, action === 'offer-accept' ? '⚖️ ¡Trato hecho!' : 'Oferta retirada');
      if (data) this.offers = data.offers;
      else this.refreshOffers(true);
    }
    this.hud.render();
  }
}

/**
 * Evolución de los puntos día a día: una sola serie, así que sin leyenda (la
 * nombra el título). Línea fina, cuadrícula discreta y lectura al pasar el ratón.
 */
function historyChart(history = []) {
  if (history.length < 2) return '<h4>📈 Evolución</h4><p class="muted small">La gráfica aparecerá cuando lleve al menos dos días en el archipiélago.</p>';
  const W = 320;
  const H = 110;
  const pad = { l: 34, r: 8, t: 10, b: 20 };
  const vals = history.map((h) => h.points);
  // El eje empieza en 0: si arrancara en el mínimo, subir un 5 % se vería como pasar de nada a todo
  const max = Math.max(...vals);
  const min = 0;
  const span = Math.max(1, max - min);
  const first = vals[0];
  const last = vals[vals.length - 1];
  const diff = last - first;
  const pct = first > 0 ? Math.round((diff / first) * 1000) / 10 : null;
  const sign = diff >= 0 ? '+' : '−';
  const x = (i) => pad.l + (i / (history.length - 1)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - (v - min) / span) * (H - pad.t - pad.b);
  const pts = history.map((h, i) => `${x(i).toFixed(1)},${y(h.points).toFixed(1)}`).join(' ');
  const area = `${pad.l},${H - pad.b} ${pts} ${x(history.length - 1).toFixed(1)},${H - pad.b}`;
  const today = Math.floor(Date.now() / 86_400_000);
  const ago = (d) => (today - d === 0 ? 'hoy' : `hace ${today - d} d`);
  const data = JSON.stringify(history.map((h, i) => ({ x: x(i), y: y(h.points), label: `${ago(h.day)} · ${fmtNum(h.points)} puntos` })));
  return `<h4>📈 Puntos de los últimos ${history.length} días</h4>
    <p class="muted small">${pct != null ? `${sign}${fmtNum(Math.abs(diff))} puntos (${sign}${fmtDec(Math.abs(pct))} %) en ${today - history[0].day} días` : `${sign}${fmtNum(Math.abs(diff))} puntos en ${today - history[0].day} días`}</p>
    <div class="chart" data-points='${escapeHtml(data)}'>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Puntos de ${fmtNum(first)} a ${fmtNum(last)} en ${history.length} días">
        ${[0, 0.5, 1].map((k) => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${pad.t + k * (H - pad.t - pad.b)}" y2="${pad.t + k * (H - pad.t - pad.b)}" class="grid" />`).join('')}
        <text x="${pad.l - 4}" y="${pad.t + 4}" class="axis" text-anchor="end">${fmtShort(max)}</text>
        <text x="${pad.l - 4}" y="${H - pad.b}" class="axis" text-anchor="end">0</text>
        <text x="${pad.l}" y="${H - 4}" class="axis">${ago(history[0].day)}</text>
        <text x="${W - pad.r}" y="${H - 4}" class="axis" text-anchor="end">hoy</text>
        <polygon points="${area}" class="area" />
        <polyline points="${pts}" class="line" />
        <line class="cross" y1="${pad.t}" y2="${H - pad.b}" visibility="hidden" />
        <circle class="dot" r="4" visibility="hidden" />
        <rect class="hit" x="${pad.l}" y="0" width="${W - pad.l - pad.r}" height="${H}" />
      </svg>
      <div class="chart-tip" hidden></div>
    </div>`;
}

/** Lectura de la gráfica al pasar el ratón (o el dedo): línea vertical, punto y valor. */
export function bindCharts(root) {
  for (const chart of root.querySelectorAll('.chart[data-points]')) {
    const points = JSON.parse(chart.dataset.points);
    const svg = chart.querySelector('svg');
    const cross = svg.querySelector('.cross');
    const dot = svg.querySelector('.dot');
    const tip = chart.querySelector('.chart-tip');
    const move = (e) => {
      const r = svg.getBoundingClientRect();
      const vx = ((e.clientX - r.left) / r.width) * svg.viewBox.baseVal.width;
      const p = points.reduce((best, q) => (Math.abs(q.x - vx) < Math.abs(best.x - vx) ? q : best));
      for (const el of [cross, dot]) el.setAttribute('visibility', 'visible');
      cross.setAttribute('x1', p.x);
      cross.setAttribute('x2', p.x);
      dot.setAttribute('cx', p.x);
      dot.setAttribute('cy', p.y);
      tip.hidden = false;
      tip.textContent = p.label;
      tip.style.left = `${(p.x / svg.viewBox.baseVal.width) * 100}%`;
    };
    const leave = () => {
      for (const el of [cross, dot]) el.setAttribute('visibility', 'hidden');
      tip.hidden = true;
    };
    svg.querySelector('.hit').addEventListener('pointermove', move);
    svg.querySelector('.hit').addEventListener('pointerleave', leave);
  }
}
