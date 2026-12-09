import { play } from '../audio.js';
import { clock, universe } from '../config.js';
import { BUILDING_KEYS, BUILDINGS, CANCEL_REFUND, FAVOR_ICON, FEAT_THEMES, FEATS, GODS, godEffect, HERO, HERO_SKILLS, ISLAND_TYPES, MISSION_TYPES, PLAYER_UNITS, POWERS, RESEARCH, RESOURCE_KEYS, RESOURCES, TRAIN_CANCEL_REFUND, UNITS, VISITORS, WORLD_EVENTS } from '../game/data.js';
import { HOUR_MS, canAfford, colonyYield, multiplyCost, productionBreakdown, upcomingWorldEvents } from '../game/rules.js';
import { featAt, featCycle } from '../game/feats.js';
import { api } from '../net/api.js';
import { distance } from '../game/world.js';
import { armyHtml, armySummary, featWait } from './army.js';
import { buildingPanel } from './buildingPanel.js';
import { bag, costItems, escapeHtml, fmtAmount, fmtNum, fmtRate, fmtShort, fmtTiny, fmtTime, linkCoords, resIcons, richText, unitList } from './format.js';
import { installResPickers, syncResPickers } from './resPicker.js';
import { askChoice, askConfirm, askPrompt } from './dialog.js';
import { unitIcon } from '../scene/portraits.js';
import { citySimPreset, featSimPreset, fleetFor, islandPanel, readFleet, readPayload, readOpts } from './islandPanel.js';
import { questsHtml, rankingHtml } from './modals.js';
import { Tutorial } from './tutorial.js';
import { WorldMap } from './worldMap.js';
import { openStats } from './stats.js';
import { reportsHtml, playReplay, sharedReportHtml } from './reports.js';
import { Social } from './social.js';

// El foro de la comunidad, aparte (también se abre desde la portada, sin cuenta)
const loadBoard = () => import('./board.js');
// La guía y las novedades (mucho texto) se descargan aparte: la guía al abrirla, y las novedades
// justo después de entrar, sin retrasar la carga del juego
const loadGuide = () => import('./guide.js');
const loadNews = () => import('./changelog.js');
/** Lo que cuesta repartir de nuevo los puntos del almirante, en texto (los diálogos no llevan HTML). */
const resetCostText = () => Object.entries(HERO.resetCost).map(([r, n]) => `${fmtNum(n)} ${RESOURCES[r].emoji}`).join(' ');

const $ = (sel) => document.querySelector(sel);
const CHAT_KEY = 'aegium.chatRead2';

/**
 * Marca un recuadro que se acaba de desplegar (la lista de edificios, lo que está en marcha) para que
 * se desenrolle con animación: solo al desplegarlo, no cada vez que se repinta.
 */
function unfolding(el) {
  el.classList.remove('unfolding');
  void el.offsetWidth;
  el.classList.add('unfolding');
  clearTimeout(el.unfoldTimer);
  el.unfoldTimer = setTimeout(() => el.classList.remove('unfolding'), 900);
}

/**
 * Lo contrario: el recuadro se recoge con la misma animación al revés (clase `cls`, ver «folding»
 * en style.css) y, al acabar, `then` lo pliega de verdad. Si se vuelve a abrir antes, no se pliega.
 * Sin animaciones (o si el sistema pide menos movimiento), al momento.
 */
function folding(el, then, cls = 'folding', ms = 220) {
  if (el.classList.contains(cls)) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return then();
  el.classList.remove('unfolding');
  el.classList.add(cls);
  el.foldTimer = setTimeout(() => {
    el.classList.remove(cls);
    then();
  }, ms);
}

function cancelFolding(el, cls = 'folding') {
  clearTimeout(el.foldTimer);
  el.classList.remove(cls);
}
const DOCK_KEY = 'aegium.dockCollapsed';
const SIDE_KEY = 'aegium.sideCollapsed';
/** Recargada desde 📰 por una actualización: al volver, se abren las novedades. */
const NEWS_RELOAD_KEY = 'aegium.newsReload';
/** Qué botón de la barra de abajo abre cada ventana (para resaltarlo mientras está abierta). */
const ACTIVE_BUTTON = {
  army: 'army-btn',
  quests: 'quests-btn',
  mail: 'mail-btn',
  alliance: 'alliance-btn',
  friends: 'friends-btn',
  ranking: 'rank-btn',
  worldmap: 'map-btn',
  reports: 'reports-btn',
  news: 'news-btn',
};
const NARROW = matchMedia('(max-width: 800px)');
/** Desde este ancho caben el panel de un edificio y el chat uno al lado del otro (style.css). */
const SIDE_BY_SIDE = '(min-width: 1100px)';

/** Una preferencia de sí o no guardada en el navegador (con su valor si no hay nada guardado). */
function readFlag(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
}

function writeFlag(key, on) {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    // sin almacenamiento: solo esta sesión
  }
}

/**
 * Interfaz HTML sobre la escena 3D. Cada parte se regenera solo cuando cambia
 * su HTML (tras un cambio en la partida); lo que corre con el reloj (recursos,
 * barras, cuentas atrás, botones que dependen de lo que tienes) se refresca en
 * el sitio con atributos data-*, para no perder clics ni lo que estés tecleando.
 *
 * Las acciones van al servidor (`game` es un ClientGame): devuelven promesas.
 */
export class Hud {
  constructor(game, { onSelect, onView, settings, onLogout }) {
    this.game = game;
    this.onSelect = onSelect;
    this.onView = onView;
    this.settings = settings;
    this.modalKind = null;
    this.ranking = null;
    this.claimable = game.claimableQuests();
    this.selected = null;
    this.view = 'isla';
    this.panelView = null;
    this.panelId = null;
    this.cache = {};
    this.chatMessages = [];
    this.chatLast = 0;
    this.chatChannel = 'global';
    this.rankTab = 'players';

    // El marco (lo que se muestra u oculta) y dentro, el contenido que se desplaza
    this.panelBox = $('#panel');
    this.panel = $('#panel > .scroll');
    this.sidebar = $('#sidebar > .scroll');
    this.dockBox = $('#dock');
    this.dock = $('#dock > .scroll');
    this.alert = $('#alert');
    this.modal = $('#modal');
    this.viewBtn = $('#view-btn');
    this.reportsBtn = $('#reports-btn');
    this.questsBtn = $('#quests-btn');
    this.chatBtn = $('#chat-btn');
    this.chatEl = $('#chat');
    this.favorEl = $('#favor');
    this.visitorEl = $('#visitor');
    this.menu = $('#menu');
    this.mailBtn = $('#mail-btn');
    this.allianceBtn = $('#alliance-btn');
    this.boardBtn = $('#board-btn');
    this.boardBtn.addEventListener('click', () => this.openBoard());
    this.vacationEl = $('#vacation');
    this.social = new Social(this);
    this.worldMap = new WorldMap(this);

    this.#buildResources();
    installResPickers();

    this.panel.addEventListener('click', (e) => this.#onPanelClick(e));
    this.panel.addEventListener('input', (e) => {
      // Los campos con tope (data-clamp) no dejan pasar de su máximo
      const el = e.target;
      if (el.matches?.('input[data-clamp]') && el.max !== '' && Number(el.value) > Number(el.max)) el.value = el.max;
      this.#refreshPanel();
    });
    this.panel.addEventListener('change', (e) => {
      // Cambiar el origen de la flota cambia las tropas que se pueden mandar
      if (e.target.name === 'from') {
        this.fleetFrom = e.target.value;
        this.#renderPanel();
      }
      this.#refreshPanel();
      // Al soltar el control de trabajadores, se aplica
      const id = e.target.dataset?.work;
      if (id) {
        const pct = Number(e.target.value);
        this.#run(null, () => this.game.setWork(id, pct), `👷 ${BUILDINGS[id].name}: ${pct} % de los trabajadores produciendo`, 'click');
      }
    });
    this.panel.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('input')) e.target.closest('.card, .trade, .section')?.querySelector('[data-action="train"], [data-action="trade"]')?.click();
    });
    this.dock.addEventListener('click', (e) => this.#onDockClick(e));
    this.sidebar.addEventListener('click', (e) => {
      if (e.target.closest('[data-action="army"]')) return this.openModal('army');
      const li = e.target.closest('[data-id], [data-select]');
      if (li) this.onSelect(li.dataset.id ?? li.dataset.select);
    });
    // La banda de avisos se puede ocultar con su ✕: queda una pastilla que la vuelve a abrir
    this.alertDismissed = new Set();
    this.alert.addEventListener('click', (e) => {
      if (e.target.closest('.alert-close')) {
        for (const k of this.alertKeys ?? []) this.alertDismissed.add(k);
        return this.#renderAlert();
      }
      if (this.alert.classList.contains('collapsed')) {
        this.alertDismissed.clear();
        return this.#renderAlert();
      }
      // Cada aviso lleva a lo suyo (la gesta a su continente, los piratas a la muralla…)
      const line = e.target.closest('[data-go]');
      this.onSelect(line?.dataset.go ?? this.alertTarget ?? 'muralla');
    });
    this.viewBtn.addEventListener('click', () => this.onView(this.view === 'isla' ? 'mapa' : 'isla'));
    this.actionbar = $('#actionbar');
    this.actionbar.addEventListener(
      'click',
      (e) => {
        // (el de Mapa / Mi isla no abre nada: cambia de vista, y pulsarlo otra vez vuelve)
        const btn = e.target.closest('#actionbar > button.active:not(#view-btn)');
        if (!btn) return;
        // Antes que el propio botón: en vez de volver a abrirlo, se cierra
        e.stopPropagation();
        if (btn.id === 'chat-btn') this.toggleChat(false);
        else if (btn.id === 'menu-btn') this.menu.hidden = true;
        else this.closeModal();
        this.#syncActive();
      },
      true,
    );
    // En el móvil, «Más» despliega encima de la barra los botones que no caben (.extra); se recoge
    // al pulsar cualquiera de ellos o fuera de la barra
    const moreBtn = $('#more-btn');
    const setMore = (open) => {
      moreBtn.setAttribute('aria-expanded', String(open));
      // (al recogerse, los botones vuelven a la barra con la animación de salir, al revés)
      if (open) {
        cancelFolding(this.actionbar, 'more-closing');
        this.actionbar.classList.add('more-open');
      } else if (this.actionbar.classList.contains('more-open')) {
        folding(this.actionbar, () => this.actionbar.classList.remove('more-open'), 'more-closing', 200);
      }
    };
    // (mientras se recoge cuenta como cerrado: pulsarlo otra vez lo vuelve a abrir)
    moreBtn.addEventListener('click', () => setMore(!this.actionbar.classList.contains('more-open') || this.actionbar.classList.contains('more-closing')));
    this.actionbar.addEventListener('click', (e) => e.target.closest('button:not(#more-btn)') && setMore(false), true);
    document.addEventListener('pointerdown', (e) => !e.target.closest('#actionbar') && setMore(false));
    addEventListener('keydown', (e) => e.key === 'Escape' && setMore(false));
    // Lo que se cierra por su cuenta (el menú al pulsar fuera, una ventana con su ✕…) apaga su botón
    new MutationObserver(() => this.#syncActive()).observe(this.menu, { attributes: true, attributeFilter: ['hidden'] });
    this.reportsBtn.addEventListener('click', () => this.openReports());
    this.questsBtn.addEventListener('click', () => this.openModal('quests'));
    this.armyBtn = $('#army-btn');
    this.armyBtn.addEventListener('click', () => this.openModal('army'));
    this.friendsBtn = $('#friends-btn');
    this.friendsBtn.addEventListener('click', () => this.social.openFriends());
    $('#rank-btn').addEventListener('click', () => this.openModal('ranking'));
    $('#map-btn').addEventListener('click', () => this.worldMap.open());
    // Las coordenadas [x:y] del chat, los informes o las fichas de las islas llevan al mapa del mundo
    document.addEventListener('click', (e) => {
      const link = e.target.closest('[data-coords]');
      if (!link) return;
      e.preventDefault();
      const [x, y] = link.dataset.coords.split(':').map(Number);
      this.worldMap.open({ coords: [x, y] });
    });
    // Novedades: las notas de las últimas actualizaciones (marcado mientras haya una sin leer)
    this.newsBtn = $('#news-btn');
    this.newsBtn.querySelector('.badge').hidden = true;
    loadNews().then((news) => {
      this.news = news;
      if (news.hasUnreadNews(game.state.seen?.news)) this.newsBtn.querySelector('.badge').hidden = false;
    });
    this.newsBtn.addEventListener('click', async () => {
      // Con una actualización publicada, sus notas vienen con el código nuevo: se recarga y se abren
      if (this.isOutdated) {
        try {
          sessionStorage.setItem(NEWS_RELOAD_KEY, '1');
        } catch {
          // sin almacenamiento: se recarga igual y la marca de novedades lo dirá
        }
        location.reload();
        return;
      }
      const news = await loadNews();
      game.markSeen({ news: news.markNewsRead() });
      this.newsBtn.querySelector('.badge').hidden = true;
      this.showModal('news', news.newsHtml());
    });
    this.favorEl.addEventListener('click', () => this.onSelect('templo'));
    this.eventEl = $('#event-pill');
    // El Kraken despierto: su icono, mientras se le pueda derrotar; lleva al aviso del chat que dice dónde lo han visto
    this.krakenEl = $('#kraken-pill');
    this.krakenEl.addEventListener('click', () => this.showKrakenNotice());
    this.eventEl.addEventListener('click', () => this.openEvents());
    this.modal.addEventListener('click', async (e) => {
      if (e.target === this.modal || e.target.closest('[data-action="close-modal"]')) return this.closeModal();
      // Enlaces a un tema de la guía (dentro de la guía o desde otra ventana)
      const guide = e.target.closest('[data-guide]');
      if (guide) return this.openGuide(guide.dataset.guide);
      const task = e.target.closest('[data-action="claim-task"]');
      if (task && !task.disabled) return this.#run(task, () => game.claimTask(task.dataset.id), null, 'coins');
      // Ventana del ejército: retirar flotas, abrir el simulador o ir a un edificio o isla
      if (this.modalKind === 'army') {
        const dismiss = e.target.closest('[data-action="dismiss"]');
        if (dismiss) {
          const id = dismiss.dataset.unit;
          const u = UNITS[id];
          const have = game.units[id] ?? 0;
          const answer = await askPrompt(
            `¿Cuántas unidades das de baja? Tienes ${have} en casa.
Dejan de comer y de cobrar, y recuperas el 20 % de la madera, la comida y el bronce que costaron.`,
            { title: `Dar de baja: ${u.name}`, icon: unitIcon(id, 'panel-unit'), value: String(have), type: 'number', min: 1, max: have, ok: 'Dar de baja' },
          );
          const n = Math.floor(Number(answer));
          if (answer == null || !(n >= 1)) return;
          return this.#run(dismiss, () => game.dismissUnits(id, Math.min(n, have)), null, null);
        }
        const recall = e.target.closest('[data-action="recall"]');
        if (recall) return this.#run(recall, () => game.recall(Number(recall.dataset.mission)), 'La flota da media vuelta.', 'sail');
        const plunder = e.target.closest('[data-action="plunder"]');
        if (plunder && !plunder.disabled) return this.#run(plunder, () => game.plunder(Number(plunder.dataset.mission)), null, 'coins');
        if (e.target.closest('[data-action="army-sim"]')) {
          const attacker = Object.fromEntries(Object.entries(game.units).filter(([, n]) => n > 0));
          return this.social.openSimulator({ attacker, title: 'Tu ejército en casa' });
        }
        const go = e.target.closest('[data-select]');
        if (go) {
          this.closeModal();
          return this.onSelect(go.dataset.select);
        }
      }
      const claim = e.target.closest('[data-action="claim"]');
      if (claim && !claim.disabled) return this.#run(claim, () => game.claimQuest(claim.dataset.id), null, 'coins');
      const pin = e.target.closest('[data-action="pin-report"]');
      if (pin) {
        e.preventDefault(); // (está dentro del <summary>: que no abra ni cierre el informe)
        const on = pin.getAttribute('aria-pressed') !== 'true';
        pin.disabled = true;
        const res = await game.pinReport(Number(pin.dataset.id), on);
        if (!res?.ok) this.toast(res?.reason ?? 'No se ha podido anclar.', 'error');
        this.#refreshReports();
        return;
      }
      const del = e.target.closest('[data-action="delete-report"]');
      if (del) {
        e.preventDefault();
        const id = Number(del.dataset.id);
        if (this.game.reports.find((r) => r.id === id)?.pinned && !(await askConfirm('Este informe está anclado. ¿Lo borras igualmente?', { title: 'Borrar informe', icon: '🗑️', ok: 'Borrar', danger: true }))) return;
        const card = del.closest('.report');
        card?.classList.add('removing');
        const res = await game.deleteReport(id);
        if (!res?.ok) this.toast(res?.reason ?? 'No se ha podido borrar.', 'error');
        this.#refreshReports();
        return;
      }
      if (e.target.closest('[data-action="delete-reports"]')) {
        const n = this.game.reports.filter((r) => !r.pinned).length;
        if (!(await askConfirm(`¿Borrar ${n} ${n === 1 ? 'informe' : 'informes'}? Los anclados se quedan.`, { title: 'Borrar informes', icon: '🗑️', ok: 'Borrar', danger: true }))) return;
        const res = await game.deleteReport('all');
        if (!res?.ok) this.toast(res?.reason ?? 'No se han podido borrar.', 'error');
        this.#refreshReports();
        return;
      }
      const share = e.target.closest('[data-action="share-report"]');
      if (share) {
        // Los informes de una gesta, primero a su chat
        const rep = this.game.reports.find((r) => r.t === Number(share.dataset.t));
        const options = [
          rep?.kind === 'gesta' && this.#featChatOpen() && { label: '🌋 Chat de la gesta', value: 'gesta' },
          this.game.alliance && { label: '🤝 Solo mi alianza', value: 'alianza' },
          { label: '💬 Chat general', value: 'global' },
        ].filter(Boolean);
        const channel = options.length > 1 ? await askChoice('¿En qué chat lo compartes?', options, { title: 'Compartir el informe', icon: '📢' }) : 'global';
        if (!channel) return;
        api('POST', '/api/chat/share', { t: Number(share.dataset.t), channel })
          .then(() => {
            this.toast('📢 Informe compartido en el chat', 'success');
            share.disabled = true;
          })
          .catch((err) => this.toast(err.message, 'error'));
        return;
      }
      const replay = e.target.closest('[data-action="replay"]');
      if (replay) {
        const report = this.modalKind === 'shared' ? this.sharedReport : this.game.reports.find((r) => r.t === Number(replay.dataset.t) && r.battle?.log);
        if (report) playReplay(replay, report);
        return;
      }
      const featGo = e.target.closest('[data-action="goto-feat"]');
      if (featGo) return this.worldMap.open(featGo.dataset.site);
      const featSite = e.target.closest('[data-action="goto-feat-site"]');
      if (featSite) {
        this.closeModal();
        return this.onSelect(featSite.dataset.site);
      }
      const tab = e.target.closest('[data-action="rank-tab"]');
      if (tab) {
        this.rankTab = tab.dataset.tab;
        return this.#renderModal();
      }
      await this.social.onModalClick(e);
    });
    this.modal.addEventListener('submit', (e) => this.social.onModalSubmit(e));
    this.modal.addEventListener('change', (e) => this.social.onModalChange(e));
    $('#alliance-btn').addEventListener('click', () => this.social.openAlliance());
    this.dailyBtn = $('#daily-btn');
    this.dailyBtn.addEventListener('click', () => this.social.openDaily());
    this.mailBtn.addEventListener('click', () => this.social.openMailbox('in'));
    this.visitorEl.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn || btn.disabled) return;
      if (btn.dataset.action === 'accept') await this.#run(btn, () => game.acceptVisitor(), null, 'coins');
      else await this.#run(btn, () => game.dismissVisitor(), null, null);
    });

    // Chat
    this.chatBtn.addEventListener('click', () => this.toggleChat());
    this.chatEl.querySelector('[data-action="close-chat"]').addEventListener('click', () => this.toggleChat(false));
    this.chatEl.querySelector('.chat-form').addEventListener('submit', (e) => this.#sendChat(e));
    this.chatEl.querySelector('.chat-log').addEventListener('click', (e) => {
      const del = e.target.closest('[data-delete]')?.dataset.delete;
      if (del) {
        api('POST', '/api/admin/delete-chat', { id: Number(del) }).catch((err) => this.toast(err.message, 'error'));
        return;
      }
      const shared = e.target.closest('[data-shared]')?.dataset.shared;
      if (shared) {
        const m = this.chatMessages.find((x) => x.id === Number(shared));
        if (m?.report) {
          this.sharedReport = m.report;
          this.showModal('shared', sharedReportHtml(m));
        }
        return;
      }
      // Una oferta anunciada: al mercado, con la lista recién pedida
      const board = e.target.closest('[data-board]');
      if (board) {
        this.openBoard({ thread: Number(board.dataset.board) });
        return;
      }
      if (e.target.closest('[data-offer]')) {
        this.onSelect('mercado');
        this.social.refreshOffers(true).then(() => this.panel.querySelector('.offers, .offer-form')?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
        return;
      }
      const name = e.target.closest('[data-profile]')?.dataset.profile;
      if (name) this.social.openProfile(name);
    });
    this.chatEl.querySelector('.chat-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-channel]');
      if (b) this.toggleChat(true, b.dataset.channel);
    });
    try {
      this.chatRead = { global: 0, alianza: 0, gesta: 0, ...JSON.parse(localStorage.getItem(CHAT_KEY) ?? '{}') };
    } catch {
      this.chatRead = { global: 0, alianza: 0, gesta: 0 };
    }
    // (los anuncios estaban antes en el chat del archipiélago: lo leído allí ya está leído)
    this.chatRead.anuncios ??= this.chatRead.global;
    this.#syncChatRead();
    this.#pollChat();

    // Menú de opciones
    $('#menu-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      this.menu.hidden = !this.menu.hidden;
      if (!this.menu.hidden) {
        if (!this.modal.hidden) this.closeModal();
        if (!this.chatEl.hidden) this.toggleChat(false);
        // En pantallas anchas se abre encima de su botón y no pegado a la derecha, donde taparía
        // la cabecera (y el botón de cerrar) del panel abierto. En el móvil ocupa todo el ancho
        const r = e.currentTarget.getBoundingClientRect();
        this.menu.style.right = window.innerWidth > 800 ? `${Math.max(12, Math.round(window.innerWidth - r.right - 8))}px` : '';
      }
      this.#syncActive();
      if (this.menu.hidden) return;
      const tag = game.alliance ? ` <span class="muted">[${escapeHtml(game.alliance.tag)}]</span>` : '';
      this.menu.querySelector('.menu-user').innerHTML = `<span class="menu-avatar">${escapeHtml(game.state.banner?.emblem ?? '⚜')}</span>
        <div><b>${escapeHtml(game.username ?? '')}</b>${tag}<div class="muted small">${escapeHtml(game.homeIsland?.name ?? '')} · ${fmtNum(game.score())} puntos</div></div>`;
      this.menu.querySelector('[name="sound"]').checked = settings.sound();
      this.menu.querySelector('[name="music"]').checked = settings.music();
      for (const [name, value] of [['music-volume', settings.musicVolume()], ['ambient-volume', settings.ambientVolume()]]) {
        const vol = Math.round(value * 100);
        this.menu.querySelector(`[name="${name}"]`).value = vol;
        this.menu.querySelector(`.volume-pct[data-for="${name}"]`).textContent = `${vol} %`;
      }
      this.menu.querySelector('[name="daynight"]').checked = settings.dayNight();
      this.menu.querySelector('[name="labels"]').checked = settings.labels();
      this.menu.querySelector('[name="quality"]').checked = settings.quality();
      this.menu.querySelector('[name="notify"]').checked = settings.notify();
    });
    document.addEventListener('click', (e) => {
      if (!this.menu.hidden && !this.menu.contains(e.target)) this.menu.hidden = true;
    });
    this.menu.addEventListener('change', (e) => {
      if (e.target.name === 'sound') settings.setSound(e.target.checked);
      if (e.target.name === 'music') {
        settings.setMusic(e.target.checked);
        // Puede haber vuelto a un volumen audible
        const vol = Math.round(settings.musicVolume() * 100);
        this.menu.querySelector('[name="music-volume"]').value = vol;
        this.menu.querySelector('.volume-pct[data-for="music-volume"]').textContent = `${vol} %`;
      }
      if (e.target.name === 'daynight') settings.setDayNight(e.target.checked);
      if (e.target.name === 'labels') settings.setLabels(e.target.checked);
      if (e.target.name === 'quality') settings.setQuality(e.target.checked);
      if (e.target.name === 'notify') settings.setNotify(e.target.checked).then((on) => (e.target.checked = on));
    });
    // Volumen de la música y del ambiente: cambian mientras se arrastra
    this.menu.addEventListener('input', (e) => {
      if (e.target.name !== 'music-volume' && e.target.name !== 'ambient-volume') return;
      const v = Number(e.target.value);
      if (e.target.name === 'music-volume') {
        settings.setMusicVolume(v / 100);
        this.menu.querySelector('[name="music"]').checked = settings.music();
      } else settings.setAmbientVolume(v / 100);
      this.menu.querySelector(`.volume-pct[data-for="${e.target.name}"]`).textContent = `${v} %`;
    });
    this.menu.querySelector('[data-action="guide"]').addEventListener('click', () => {
      this.menu.hidden = true;
      this.openGuide();
    });
    this.menu.querySelector('[data-action="vacation"]').addEventListener('click', () => {
      this.menu.hidden = true;
      this.social.openVacation();
    });
    this.vacationEl.addEventListener('click', (e) => {
      if (e.target.closest('[data-action]')) this.social.openVacation();
    });
    this.menu.querySelector('[data-action="password"]').addEventListener('click', () => {
      this.menu.hidden = true;
      this.social.openPassword();
    });
    // Estadísticas del juego: solo para moderadores
    const statsBtn = this.menu.querySelector('[data-action="stats"]');
    statsBtn.hidden = !game.admin;
    statsBtn.addEventListener('click', () => {
      this.menu.hidden = true;
      openStats(this);
    });
    this.menu.querySelector('[data-action="bug"]').addEventListener('click', () => {
      this.menu.hidden = true;
      this.social.openBugReport();
    });
    this.menu.querySelector('[data-action="profile-me"]').addEventListener('click', () => {
      this.menu.hidden = true;
      this.social.openProfile(game.username);
    });
    this.menu.querySelector('[data-action="logout"]').addEventListener('click', () => onLogout());

    game.addEventListener('notify', (e) => this.toast(e.detail.text, e.detail.kind));
    game.addEventListener('change', () => {
      this.render();
      // Lo que hayas leído en otro dispositivo ya no sale como nuevo
      if (this.#syncChatRead()) this.#renderChat();
      if (this.news && !this.news.hasUnreadNews(game.state.seen?.news) && !this.isOutdated) this.newsBtn.querySelector('.badge').hidden = true;
    });
    game.addEventListener('offline', () => ($('#offline').hidden = false));
    game.addEventListener('online', () => ($('#offline').hidden = true));

    // Los paneles empiezan debajo de la barra superior, mida lo que mida (con sitio para los
    // adornos de su marco, que sobresalen por arriba)
    const topbar = $('#topbar');
    new ResizeObserver(() => {
      document.documentElement.style.setProperty('--top', `${topbar.getBoundingClientRect().bottom + 30}px`);
    }).observe(topbar);
    // …y lo de abajo (el cuadro de lo que está en marcha, la cámara, el menú) queda encima de la barra
    const actionbar = $('#actionbar');
    // (con «Más» desplegado no: lo de encima se quedaría bailando)
    const fitBottom = () =>
      !actionbar.classList.contains('more-open') &&
      document.documentElement.style.setProperty('--bottom', `${Math.max(0, innerHeight - actionbar.getBoundingClientRect().top) + 10}px`);
    new ResizeObserver(fitBottom).observe(actionbar);
    addEventListener('resize', fitBottom);
    // En el móvil la lista de la izquierda va abajo: lo demás se apila encima según lo que mida
    // (desplegada, plegada o con la cabecera en dos líneas)
    // (en el móvil la lista es ahora un botón arriba a la izquierda que se despliega: no ocupa sitio abajo;
    // solo se le deja hueco arriba al panel para que no lo tape)
    const sidebar = $('#sidebar');
    const narrow = matchMedia('(max-width: 800px)');
    new ResizeObserver(() => document.documentElement.style.setProperty('--side', narrow.matches ? '44px' : `${Math.ceil(sidebar.getBoundingClientRect().height)}px`)).observe(sidebar);

    // La lista de la izquierda (edificios o islas) también se pliega, y se recuerda (en el móvil, aparte:
    // allí empieza plegada, como un botón)
    this.sideHead = $('#sidebar > .side-head');
    const sideKey = () => (narrow.matches ? `${SIDE_KEY}.movil` : SIDE_KEY);
    this.sideCollapsed = readFlag(sideKey(), narrow.matches);
    const sideBox = this.sidebar.parentElement;
    // Plegarla: con la animación de desplegarla, al revés
    const foldSide = () =>
      folding(sideBox, () => {
        this.sideCollapsed = true;
        this.#renderSidebar();
      });
    this.sideHead.addEventListener('click', () => {
      // (pulsarla mientras se pliega la deja abierta)
      if (sideBox.classList.contains('folding')) {
        cancelFolding(sideBox);
        writeFlag(sideKey(), false);
        return;
      }
      if (!this.sideCollapsed) {
        writeFlag(sideKey(), true);
        return foldSide();
      }
      this.sideCollapsed = false;
      writeFlag(sideKey(), false);
      this.#renderSidebar();
      unfolding(sideBox);
    });
    // En el móvil, al elegir un edificio o una isla, la lista se pliega para dejar ver su panel
    this.sidebar.addEventListener('click', (e) => {
      if (!narrow.matches || this.sideCollapsed || !e.target.closest('[data-id], [data-select]')) return;
      foldSide();
    });

    // El cuadro de lo que está en marcha se pliega; se recuerda (en el móvil empieza plegado)
    this.dockHead = $('#dock > .dock-head');
    this.dockCollapsed = readFlag(DOCK_KEY, innerWidth < 800);
    this.dockHead.addEventListener('click', () => {
      // A medio camino, da la vuelta desde donde está
      const running = this.dockAnim;
      if (running?.playState === 'running') {
        running.closing = !running.closing;
        running.reverse();
        writeFlag(DOCK_KEY, running.closing);
        return;
      }
      writeFlag(DOCK_KEY, !this.dockCollapsed);
      if (!this.dockCollapsed) return this.#slideDock(false);
      this.dockCollapsed = false;
      this.#renderDock();
      unfolding(this.dockBox);
      this.#slideDock(true);
    });

    this.render();
    if (!game.showcase) this.tutorial = new Tutorial(this);
  }

  select(id) {
    this.selected = id;
    // Donde no caben el panel y el chat a la vez, abrir un edificio o una isla cierra el chat
    if (id && !this.chatEl.hidden && !matchMedia(SIDE_BY_SIDE).matches) this.toggleChat(false);
    this.render();
  }

  setView(view) {
    this.view = view;
    this.viewBtn.innerHTML = view === 'isla' ? '🗺️ <span>Mapa</span>' : '🏝️ <span>Mi isla</span>';
    this.viewBtn.classList.toggle('active', view === 'mapa');
    this.render();
  }

  /**
   * Hay una versión nueva del juego publicada: se marca 📰 (al pulsarlo, recarga y enseña las
   * novedades). Si la pestaña no se está mirando, se recarga ya, sin que se note, salvo que haya
   * algo escrito a medias.
   */
  outdated() {
    if (this.isOutdated) return;
    this.isOutdated = true;
    this.newsBtn.querySelector('.badge').hidden = false;
    this.newsBtn.title = 'Hay una actualización: pulsa para verla';
    this.toast('🆕 ¡Aegium se ha actualizado! Pulsa 📰 para ver las novedades.', 'success');
    const drafting = () => [...document.querySelectorAll('input[type="text"], input:not([type]), textarea')].some((el) => el.value.trim());
    const quietReload = () => {
      if (document.hidden && !drafting()) location.reload();
    };
    quietReload();
    document.addEventListener('visibilitychange', quietReload);
  }

  /** Tras recargar desde 📰 por una actualización, abre las novedades. Dice si las ha abierto. */
  openNewsAfterReload() {
    let pending = false;
    try {
      pending = sessionStorage.getItem(NEWS_RELOAD_KEY) === '1';
      sessionStorage.removeItem(NEWS_RELOAD_KEY);
    } catch {
      // sin almacenamiento
    }
    if (pending) this.newsBtn.click();
    return pending;
  }

  toast(text, kind = 'info') {
    const wrap = $('#toasts');
    while (wrap.children.length >= 5) wrap.firstChild.remove();
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = richText(text);
    wrap.appendChild(el);
    setTimeout(() => el.classList.add('out'), 3800);
    setTimeout(() => el.remove(), 4300);
  }

  /**
   * Lo que está en marcha se abre y se cierra cambiando de alto poco a poco: como está pegado abajo,
   * su cabecera y su marco suben y bajan con la lista (en vez de saltar y luego desenrollarse).
   */
  #slideDock(open) {
    const scroll = this.dockBox.querySelector(':scope > .scroll');
    const collapse = () => {
      this.dockCollapsed = true;
      this.#renderDock();
    };
    if (!scroll || !scroll.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return open ? undefined : collapse();
    const cs = getComputedStyle(scroll);
    // Plegado, tampoco queda el hueco de encima de la lista (y la cabecera pierde algo de relleno)
    const gap = (parseFloat(getComputedStyle(this.dockBox).rowGap) || 0) + Math.max(0, (parseFloat(getComputedStyle(this.dockHead).paddingBottom) || 0) - 2);
    const full = { height: `${scroll.offsetHeight}px`, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom, marginTop: '0px', opacity: 1 };
    const shut = { height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: `${-gap}px`, opacity: 0 };
    scroll.style.overflow = 'hidden';
    const anim = scroll.animate(open ? [shut, full] : [full, shut], {
      duration: open ? 320 : 240,
      easing: open ? 'cubic-bezier(0.3, 0.8, 0.3, 1)' : 'cubic-bezier(0.5, 0, 0.75, 0)',
      fill: 'both',
    });
    anim.closing = !open;
    this.dockAnim = anim;
    anim.onfinish = () => {
      if (anim.closing) collapse();
      anim.cancel();
      scroll.style.overflow = '';
      if (this.dockAnim === anim) this.dockAnim = null;
    };
  }

  /** Redibuja la lista de informes sin cerrar los que estaban abiertos. */
  #refreshReports() {
    if (this.modal.hidden || this.modalKind !== 'reports') return;
    const open = new Set([...this.modal.querySelectorAll('details.report[open]')].map((d) => Number(d.dataset.id)));
    const list = this.modal.querySelector('.reports');
    const scroll = list?.scrollTop ?? 0;
    this.modal.innerHTML = reportsHtml(this.game.reports, open);
    const again = this.modal.querySelector('.reports');
    if (again) again.scrollTop = scroll;
  }

  openReports() {
    this.modalKind = 'reports';
    this.cache.modal = '';
    this.modal.innerHTML = reportsHtml(this.game.reports);
    this.#reveal();
    this.#syncActive();
    this.modal.querySelector('details')?.setAttribute('open', '');
    this.game.markReportsRead();
  }

  /** Al abrir (no al redibujar) la ventana entra con su animación. */
  #reveal() {
    this.menu.hidden = true;
    if (!this.chatEl.hidden) this.toggleChat(false);
    this.#syncActive();
    if (!this.modal.hidden) return;
    this.modal.hidden = false;
    this.modal.classList.add('opening');
    clearTimeout(this.openingTimer);
    this.openingTimer = setTimeout(() => this.modal.classList.remove('opening'), 300);
  }

  /** Abre (o actualiza) una ventana con el HTML dado. */
  showModal(kind, html) {
    // Una ventana que se abre (o que sustituye a otra) se pinta siempre: lo que recuerda la caché
    // es de lo que había antes, y con el mismo HTML se quedaría vacía
    if (this.modal.hidden || this.modalKind !== kind) this.cache.modal = '';
    this.modalKind = kind;
    this.#reveal();
    this.#syncActive();
    if (html) this.#setHtml(this.modal, 'modal', html);
  }

  async openModal(kind) {
    this.modalKind = kind;
    this.cache.modal = '';
    this.#reveal();
    this.#syncActive();
    if (kind === 'ranking') {
      this.modal.innerHTML = '<div class="modal-card narrow"><p class="muted">Cargando la clasificación…</p></div>';
      try {
        this.ranking = await this.game.fetchRanking();
      } catch (err) {
        this.modal.innerHTML = `<div class="modal-card narrow"><p class="muted">${escapeHtml(err.message)}</p></div>`;
        return;
      }
      if (this.modalKind !== 'ranking') return;
    }
    this.#renderModal();
  }

  closeModal() {
    this.modalKind = null;
    this.modal.hidden = true;
    this.cache.modal = '';
    this.#syncActive();
    // (lo de dentro se vacía al acabar de irse: mientras, la ventana sale con su animación al revés)
    clearTimeout(this.modalClearTimer);
    this.modalClearTimer = setTimeout(() => {
      if (this.modal.hidden) this.modal.innerHTML = '';
    }, 300);
  }

  /**
   * Resalta en la barra de abajo el botón de lo que está abierto (una ventana, el chat o las
   * opciones). Solo hay una cosa abierta a la vez: abrir otra cierra la anterior.
   */
  #syncActive() {
    const open = !this.modal.hidden && this.modalKind ? ACTIVE_BUTTON[this.modalKind] : null;
    for (const btn of this.actionbar.querySelectorAll(':scope > button:not(#view-btn)')) {
      const on = btn.id === open || (btn.id === 'chat-btn' && !this.chatEl.hidden) || (btn.id === 'menu-btn' && !this.menu.hidden);
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
  }

  #renderModal() {
    if (this.modalKind === 'quests') this.#setHtml(this.modal, 'modal', questsHtml(this.game));
    else if (this.modalKind === 'army') this.#setHtml(this.modal, 'modal', armyHtml(this.game));
    else if (this.modalKind === 'ranking' && this.ranking) this.#setHtml(this.modal, 'modal', rankingHtml(this.ranking, this.rankTab));
  }

  /** Regenera lo que dependa de la partida (solo si su HTML cambia). */
  render() {
    this.#renderSidebar();
    this.#renderPanel();
    this.#renderDock();
    this.#renderAlert();
    this.#renderVisitor();
    this.#renderVacation();
    this.#renderModal();
    const friendBadge = this.friendsBtn.querySelector('.badge');
    friendBadge.hidden = !this.game.friendRequests;
    friendBadge.textContent = this.game.friendRequests;
    // Una solicitud nueva con la ventana de amigos abierta: que aparezca sin cerrarla
    if (this.modalKind === 'friends' && !this.modal.hidden && this.social.friends && this.social.friendRequests !== this.game.friendRequests) {
      this.social.friendRequests = this.game.friendRequests;
      this.social.openFriends(null, { refresh: true });
    }
    const armyBadge = this.armyBtn.querySelector('.badge');
    armyBadge.hidden = !this.game.missions.length;
    armyBadge.textContent = this.game.missions.length;
    const boardUnread = this.game.boardUnread ?? 0;
    const bBadge = this.boardBtn.querySelector('.badge');
    bBadge.hidden = !boardUnread;
    bBadge.textContent = boardUnread > 9 ? '9+' : boardUnread;
    const forum = (this.game.forumUnread ?? 0) + (this.game.allianceApplications ?? 0);
    const fBadge = this.allianceBtn.querySelector('.badge');
    fBadge.hidden = !forum;
    fBadge.textContent = forum;
    const unread = this.game.unreadReports;
    const badge = this.reportsBtn.querySelector('.badge');
    badge.hidden = !unread;
    badge.textContent = unread;
    this.dailyBtn.hidden = !this.game.dailyStatus().available;
    const mail = this.game.mailUnread ?? 0;
    const mBadge = this.mailBtn.querySelector('.badge');
    mBadge.hidden = !mail;
    mBadge.textContent = mail;
    // El título de la pestaña avisa aunque estés en otra
    const attack = this.game.raid || this.game.incoming?.length;
    document.title = `${attack ? '⚔️ ' : ''}${unread + mail ? `(${unread + mail}) ` : ''}Aegium`;

    // Avisar cuando una misión queda lista para reclamar
    const claimable = this.game.claimableQuests();
    const qBadge = this.questsBtn.querySelector('.badge');
    qBadge.hidden = !claimable;
    qBadge.textContent = claimable;
    // (la primera vez solo se cuenta: lo que ya estaba cumplido al entrar no suena)
    if (this.claimable !== undefined && claimable > this.claimable) {
      const q = this.game.activeQuests().find((x) => x.done);
      const task = this.game.dailyTasks().find((t) => t.done && !t.claimed && !this.tasksDone?.has(t.id));
      if (task) this.toast(`📋 Encargo cumplido: ${task.text}. ¡Cobra la recompensa!`, 'success');
      else if (q) this.toast(`📋 Misión cumplida: ${q.title}. ¡Reclama la recompensa!`, 'success');
      play('fanfare');
    }
    this.claimable = claimable;
    this.tasksDone = new Set(this.game.dailyTasks().filter((t) => t.done).map((t) => t.id));
    this.update();
  }

  /** Refresco rápido: recursos, barras y botones. */
  update() {
    this.#updateResources();
    this.#updateFavor();
    this.#updateEvent();
    this.#updateKraken();
    this.#refreshLive(this.panel);
    this.#refreshLive(this.dock);
    this.#refreshLive(this.dockHead);
    this.#refreshLive(this.alert);
    this.#refreshLive(this.visitorEl);
    this.#refreshLive(this.vacationEl);
    this.#refreshLive(this.modal);
    this.panelView?.refresh?.(this.panel);
  }

  /**
   * Lanza una acción en el servidor con el botón desactivado mientras tanto y
   * avisa del resultado.
   */
  async #run(btn, action, okText, sound = 'build') {
    if (btn) btn.disabled = true;
    let res;
    try {
      res = await action();
    } finally {
      if (btn?.isConnected) btn.disabled = false;
    }
    if (!res?.ok) {
      this.toast(res?.reason ?? 'No se ha podido.', 'error');
      play('error');
      return res;
    }
    if (sound) play(sound);
    if (okText) this.toast(typeof okText === 'function' ? okText(res) : okText, 'success');
    return res;
  }

  // ── Recursos ──────────────────────────────────────────────────────────────

  #buildResources() {
    const wrap = $('#resources');
    this.resEls = {};
    for (const key of RESOURCE_KEYS) {
      const r = RESOURCES[key];
      const el = document.createElement('div');
      el.className = 'res';
      el.style.setProperty('--res', r.color);
      el.innerHTML = `
        <span class="res-icon">${r.icon}</span>
        <span class="res-body">
          <span class="res-amount"></span>
          <span class="res-rate"></span>
          <span class="res-bar"><i></i></span>
        </span>`;
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.addEventListener('click', () => this.#toggleResPop(key));
      el.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        this.#toggleResPop(key);
      });
      wrap.appendChild(el);
      this.resEls[key] = {
        root: el,
        amount: el.querySelector('.res-amount'),
        rate: el.querySelector('.res-rate'),
        bar: el.querySelector('.res-bar i'),
      };
    }
  }

  #updateResources() {
    const game = this.game;
    const eco = game.economy();
    const starving = game.starving(eco);
    const prod = starving ? eco.hungry : eco.net;
    const cap = game.capacity();
    for (const key of RESOURCE_KEYS) {
      const els = this.resEls[key];
      const amount = game.resources[key];
      const full = amount >= cap;
      const paused = !!game.state.vacation;
      const rate = paused ? 0 : prod[key];
      // En el móvil, cifras cortas para que quepan los seis recursos
      const narrow = NARROW.matches;
      els.amount.textContent = narrow ? fmtShort(amount) : fmtAmount(amount);
      // (y en el ordenador, la producción muy alta también abreviada: +125k/h)
      let rateText = narrow ? `${rate < 0 ? '−' : '+'}${Math.abs(rate) < 10 ? fmtRate(rate) : fmtTiny(Math.abs(rate))}` : `${rate < 0 ? '−' : '+'}${Math.abs(rate) < 10_000 ? fmtRate(rate) : fmtTiny(Math.abs(rate))}/h`;
      if (paused) rateText = '⏸️ vacaciones';
      else if (key === 'comida' && starving) rateText = '¡Hambruna!';
      else if (full && rate > 0) rateText = 'Lleno';
      els.rate.textContent = rateText;
      els.bar.style.width = `${Math.min(100, (amount / cap) * 100)}%`;
      els.root.classList.toggle('full', full);
      els.root.classList.toggle('negative', rate < 0 || (key === 'comida' && starving));
      els.root.title = `${RESOURCES[key].name}: pulsa para ver de dónde sale`;
    }
    if (this.resPop) this.#renderResPop();
  }

  /** El menú de un recurso de la barra de arriba: de dónde sale su producción y lo que la multiplica. */
  #toggleResPop(key) {
    if (this.resPop?.key === key) return this.#closeResPop();
    this.#closeResPop();
    const el = document.createElement('div');
    el.className = 'res-pop-info';
    el.setAttribute('role', 'dialog');
    document.body.appendChild(el);
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !e.target.closest('.res-pop-info, #resources .res')) this.#closeResPop();
    };
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', close, true);
    this.resPopPlace = () => this.#placeResPop();
    window.addEventListener('resize', this.resPopPlace);
    this.resPop = { key, el, close, html: '' };
    this.resEls[key].root.classList.add('open');
    this.#renderResPop();
  }

  #closeResPop() {
    const p = this.resPop;
    if (!p) return;
    p.el.remove();
    document.removeEventListener('pointerdown', p.close, true);
    document.removeEventListener('keydown', p.close, true);
    window.removeEventListener('resize', this.resPopPlace);
    this.resEls[p.key]?.root.classList.remove('open');
    this.resPop = null;
  }

  #renderResPop() {
    const { key, el } = this.resPop;
    const game = this.game;
    const r = RESOURCES[key];
    const b = productionBreakdown(game.state, key, game.now());
    const cap = game.capacity();
    const rate = (n) => `${n < 0 ? '−' : '+'}${fmtRate(Math.abs(n))}/h`;
    const pct = (k) => `${k < 0 ? '−' : '+'}${String(Math.round(Math.abs(k) * 1000) / 10).replace('.', ',')} %`;
    const row = (x, value, cls = '') => `<li class="${cls}"><span class="rp-icon">${resIcons(x.icon)}</span><span class="rp-label">${escapeHtml(x.label)}${x.note ? `<small>${escapeHtml(x.note)}</small>` : ''}</span><b>${value}</b></li>`;
    const paused = !!game.state.vacation;
    const warn = b.starving ? (key === 'comida' ? '🍞 Hambruna: no queda comida para tus tropas.' : '🍞 Hambruna: sin comida, la producción cae a la mitad.') : '';
    const html = `<div class="rp-head">${r.icon}<div><b>${r.name}</b><small>${fmtNum(game.resources[key])} de ${fmtNum(cap)} en el almacén</small></div></div>
      <h5>Producción</h5><ul>${b.add.map((x) => row(x, rate(x.value), x.value ? '' : 'zero')).join('')}</ul>
      ${b.mult.length ? `<h5>Bonificaciones <small>${rate(b.bonus)}</small></h5><ul>${b.mult.map((x) => row(x, pct(x.pct), x.pct < 0 ? 'minus' : '')).join('')}</ul>` : ''}
      ${b.sub.length ? `<h5>Gastos</h5><ul>${b.sub.map((x) => row(x, rate(-x.value), 'minus')).join('')}</ul>` : ''}
      ${warn ? `<p class="rp-warn">${warn}</p>` : ''}
      ${paused ? '<p class="rp-warn">⏸️ De vacaciones tu isla no produce.</p>' : ''}
      <div class="rp-total"><span>Total</span><b class="${b.net < 0 && !paused ? 'minus' : ''}">${paused ? '0/h' : rate(b.net)}</b></div>`;
    if (html === this.resPop.html) return;
    this.resPop.html = html;
    el.innerHTML = html;
    this.#placeResPop();
  }

  /** Debajo del recurso pulsado, sin salirse de la pantalla. */
  #placeResPop() {
    const p = this.resPop;
    if (!p) return;
    const at = this.resEls[p.key].root.getBoundingClientRect();
    const w = p.el.offsetWidth;
    const left = Math.max(8, Math.min(innerWidth - w - 8, at.left + at.width / 2 - w / 2));
    Object.assign(p.el.style, { left: `${left}px`, top: `${at.bottom + 8}px`, maxHeight: `${Math.max(160, innerHeight - at.bottom - 24)}px` });
  }

  /** La temporada del archipiélago, con lo que le queda. */
  #updateEvent() {
    const ev = this.game.worldEvent();
    const left = fmtTime(Math.max(0, (ev.end - this.game.now()) / 1000));
    // (el icono de la temporada puede ser el de un recurso: 💎, 🪙… van con su imagen)
    // (el tiempo, aparte: en el móvil solo se ve el icono)
    const html = `${ev.event ? resIcons(ev.event.icon) : '🌤️'}<span class="pill-text"> ${left}</span>`;
    if (this.eventHtml !== html) {
      this.eventHtml = html;
      this.eventEl.innerHTML = html;
    }
    this.eventEl.classList.toggle('active', !!ev.event);
    const title = ev.event ? `${ev.event.name}: ${ev.event.text}\nTermina en ${left}. Clic para ver el calendario.` : `Mares tranquilos. La próxima temporada puede empezar en ${left}.\nClic para ver el calendario.`;
    if (this.eventEl.title !== title) this.eventEl.title = title;
  }

  /** Abre el chat del archipiélago en el último aviso de que el Kraken ha despertado (y lo hace brillar un momento). */
  showKrakenNotice() {
    this.toggleChat(true, 'anuncios');
    requestAnimationFrame(() => {
      const msg = [...this.chatEl.querySelectorAll('.msg.kraken-wake')].at(-1);
      if (!msg) return;
      msg.scrollIntoView({ block: 'center' });
      msg.classList.remove('flash');
      void msg.offsetWidth;
      msg.classList.add('flash');
    });
  }

  /** El icono del Kraken, solo mientras está despierto. */
  #updateKraken() {
    if (this.krakenEl.hidden === !!this.game.kraken) this.krakenEl.hidden = !this.game.kraken;
  }

  /** El foro de la comunidad (en una sección o un tema, si se dice). Al cerrarlo se pone al día el contador. */
  async openBoard(where = {}) {
    const { Board } = await loadBoard();
    this.board ??= new Board({ onChange: () => this.game.sync?.() });
    await this.board.show(where);
  }

  openGuide(topic) {
    return loadGuide().then(({ openGuide }) => openGuide(this, { topic }));
  }

  openEvents() {
    const now = this.game.now();
    const cur = this.game.worldEvent(now);
    const when = (t) => new Date(t).toLocaleString('es-ES', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
    const row = (ev, current) => `<div class="event-row ${current ? 'current' : ''} ${ev.event ? '' : 'calm'}">
        <span class="event-icon">${ev.event ? resIcons(ev.event.icon) : '🌤️'}</span>
        <div><b>${ev.event ? ev.event.name : 'Mares tranquilos'}</b><div class="small muted">${ev.event ? ev.event.text : 'Sin temporada especial.'}</div></div>
        <span class="small">${current ? `quedan ${fmtTime((ev.end - now) / 1000)}` : when(ev.start)}</span>
      </div>`;
    const next = upcomingWorldEvents(now, 4);
    this.showModal(
      'events',
      `<div class="modal-card narrow">
        <div class="panel-head"><span class="panel-icon">📅</span><div><h3>Calendario del archipiélago</h3><div class="panel-lvl">Temporadas para todos los jugadores a la vez</div></div>
        <button class="icon-btn help-btn" data-guide="eventos" title="Qué es esto (guía)">?</button><button class="icon-btn" data-action="close-modal" title="Cerrar">✕</button></div>
        <h4>Ahora</h4>${row(cur, true)}
        <h4>Próximamente</h4>${next.map((ev) => row(ev, false)).join('')}
        <p class="muted small">Aprovecha la Fiebre del oro para guardar oro, el Festival de Poseidón para acumular favor o la Gran feria para cambiar en el mercado.</p>
        ${this.#featCalendar(now, when)}
      </div>`,
    );
  }

  /** Las gestas en el calendario: la tuya, si estás convocado, y cuándo llegan las próximas. */
  #featCalendar(now, when) {
    const mine = this.game.featInfo(now);
    const cur = featAt(now);
    const cycles = [cur, featCycle(cur.k + 1)];
    const rows = cycles
      .map((c) => {
        const t = FEAT_THEMES[c.theme];
        const live = now >= c.omen && now < c.end;
        const label = live ? (now < c.start ? 'presagios ahora' : 'en lucha ahora') : `presagios el ${when(c.omen)}`;
        return `<div class="event-row ${live ? 'current' : ''}"><span class="event-icon">${resIcons(t.icon)}</span>
          <div><b>${t.name}</b><div class="small muted">${live ? 'Convocados todos los imperios, repartidos por algunos continentes.' : `${FEATS.omenHours} h de presagios y ${FEATS.hours} h de lucha.`}</div></div>
          <span class="small">${label}</span></div>`;
      })
      .join('');
    const you = mine
      ? `<p class="hint small">${mine.icon} Estás convocado en <b>${escapeHtml(mine.name)}</b>${mine.pledged ? ' y has jurado' : ''}. <button class="link" data-action="goto-feat-site" data-site="${escapeHtml(mine.site)}">Ver el continente</button></p>`
      : '';
    return `<h4>🌋 Gestas de la Liga <button class="link small" data-guide="gestas">📖</button></h4>${you}${rows}`;
  }

  #updateFavor() {
    const game = this.game;
    const show = game.level('templo') > 0;
    this.favorEl.hidden = !show;
    if (!show) return;
    const html = `${FAVOR_ICON}<span class="pill-text"> ${fmtNum(game.favor)}</span>`;
    if (this.favorHtml !== html) {
      this.favorHtml = html;
      this.favorEl.innerHTML = html;
    }
    this.favorEl.title = `Favor de los dioses: ${fmtNum(game.favor)} / ${fmtNum(game.favorMax())}\nClic para abrir el templo`;
  }

  // ── Barra lateral ─────────────────────────────────────────────────────────

  #renderSidebar() {
    const game = this.game;
    let html;
    if (this.view === 'isla') {
      const q = game.queue;
      const items = BUILDING_KEYS.map((id) => {
        const b = BUILDINGS[id];
        const level = game.level(id);
        const locked = level === 0 && game.nextUpgrade(id).missing.length > 0;
        const cls = [id === this.selected && 'active', q?.id === id && 'building', level === 0 && 'empty', locked && 'locked'].filter(Boolean).join(' ');
        const tag = q?.id === id ? '🔨' : level > 0 ? level : locked ? '🔒' : '—';
        return `<li data-id="${id}" class="${cls}" title="${b.name}"><span class="b-icon">${resIcons(b.icon)}</span><span class="b-name">${b.name}</span><span class="b-lvl">${tag}</span></li>`;
      }).join('');
      const status = game.heroStatus();
      const heroLine = status
        ? `<p class="hero-line" data-select="ayuntamiento">🎖️ ${escapeHtml(game.hero.name)} · Nv ${game.hero.level}${game.hero.points ? ' · ⭐' : ''}<span class="muted small">${{ casa: 'en casa', mision: 'en el mar', herido: 'herido' }[status]}</span></p>`
        : '';
      html = `${armySummary(game)}${this.#colonyList()}${heroLine}<ul class="list">${items}</ul>`;
    } else {
      // Las 40 islas más cercanas (de todo el archipiélago, primero se eligen por su posición)
      const home = game.state.home;
      const at = game.world.island(home) ?? { x: 0, z: 0 };
      const views = game.world
        .islands()
        .filter((i) => i.id !== home)
        .map((i) => ({ i, d: distance(i, at) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 40)
        .map(({ i }) => game.island(i.id))
        .sort((a, b) => a.dist - b.dist);
      const items = views
        .map((v) => {
          const t = ISLAND_TYPES[v.type];
          let icon = v.explored ? t.icon : '❔';
          if (v.colonized) icon = '🚩';
          let tag = v.inbound.length ? '⛵' : '';
          if (v.colonized && !v.inbound.length) tag = `${v.colony?.upgradeEnd ? '🔨 ' : ''}Nv ${v.colony?.level ?? 1}`;
          if (v.type === 'jugador') tag = `${fmtNum(v.score)}`;
          const cls = [v.id === this.selected && 'active', !v.explored && 'empty', v.type === 'jugador' && 'player'].filter(Boolean).join(' ');
          const name = v.type === 'jugador' ? `${v.name} · ${v.ownerName}` : v.name;
          return `<li data-id="${v.id}" class="${cls}" title="${escapeHtml(name)}"><span class="b-icon">${icon}</span><span class="b-name">${escapeHtml(name)}</span><span class="b-lvl">${tag || '·'}</span></li>`;
        })
        .join('');
      html = `${armySummary(game)}${this.#colonyList()}<ul class="list">${items}</ul>
        <div class="army-block">
          <p class="muted small">⛵ Flotas: ${game.missions.length}/${game.fleetSlots()} · 🚩 Colonias: ${game.colonies().length}/${game.maxColonies()}</p>
        </div>`;
    }
    this.#setHtml(this.sidebar, 'sidebar', html);
    // Cabecera que pliega y despliega la lista (con lo que se está construyendo, a la vista)
    const box = this.sidebar.parentElement;
    box.classList.toggle('collapsed', this.sideCollapsed);
    this.sideHead.setAttribute('aria-expanded', String(!this.sideCollapsed));
    const title = this.view === 'isla' ? '🏛️ Edificios' : '🗺️ Archipiélago';
    const busy = this.view === 'isla' && game.queue ? ` <span class="side-busy" title="En obras: ${escapeHtml(BUILDINGS[game.queue.id].name)}">🔨</span>` : '';
    const [ico, ...label] = title.split(' ');
    this.#setHtml(this.sideHead, 'sideHead', `<span class="side-title"><span class="side-ico">${ico}</span><span class="side-label"> ${label.join(' ')}</span>${busy}</span><span class="side-chevron">${this.sideCollapsed ? '▸' : '▾'}</span>`);
    this.sideHead.title = this.sideCollapsed ? 'Desplegar la lista' : 'Plegar la lista';
  }

  /** Tus colonias, para ir a cada una con un clic (qué dan, su nivel y si están en obras o saqueadas). */
  #colonyList() {
    const game = this.game;
    const cols = game.colonies();
    if (!cols.length) return '';
    const now = game.now();
    const rows = cols
      .map((c) => {
        const res = RESOURCES[c.specialty];
        const raided = c.raidedUntil > now;
        const state = c.upgradeEnd ? ' 🔨' : raided ? ' 🔥' : '';
        const tip = `${c.name} · ${res?.name ?? ''} +${fmtNum(colonyYield(c))}/h · nivel ${c.level ?? 1}${c.upgradeEnd ? ' · ampliándose' : ''}${raided ? ' · saqueada, no produce' : ''}`;
        const cls = [c.id === this.selected && 'active', raided && 'raided'].filter(Boolean).join(' ');
        const line = raided ? '🔥 saqueada' : `+${fmtShort(colonyYield(c))}/h · Nv ${c.level ?? 1}${state}`;
        return `<li data-select="${escapeHtml(c.id)}" class="${cls}" title="${escapeHtml(tip)}"><span class="b-icon">${res?.icon ?? '🚩'}</span><span class="b-name">${escapeHtml(c.name)}<small class="col-line">${line}</small></span></li>`;
      })
      .join('');
    return `<div class="colony-box"><div class="colony-box-title">🚩 Colonias <span class="muted small">${cols.length}/${game.maxColonies()}</span></div><ul class="list colony-list">${rows}</ul></div>`;
  }

  // ── Panel de detalle ──────────────────────────────────────────────────────

  #renderPanel() {
    const id = this.selected;
    if (!id || (!BUILDINGS[id] && !this.game.world.island(id))) {
      this.panelBox.hidden = true;
      this.panelView = null;
      this.panelId = null;
      this.cache.panel = '';
      return;
    }
    const view = BUILDINGS[id] ? buildingPanel(this, id) : islandPanel(this, id);
    this.panelView = view;
    this.panelBox.hidden = false;
    if (this.panelId === id && this.cache.panel === view.html) return;

    // Conservar lo que haya escrito el jugador si sigue en el mismo panel
    const same = this.panelId === id;
    const saved = {};
    if (same) for (const el of this.panel.querySelectorAll('input[name], select[name]')) saved[el.name] = el.value;
    const active = document.activeElement;
    const focused = same && this.panel.contains(active) && active.name ? active.name : null;
    const scroll = this.panel.scrollTop;

    this.panel.innerHTML = view.html;
    this.cache.panel = view.html;
    this.panelId = id;
    if (same) {
      for (const el of this.panel.querySelectorAll('input[name], select[name]')) if (el.name in saved) el.value = saved[el.name];
      syncResPickers(this.panel);
      this.panel.scrollTop = scroll;
      if (focused) this.panel.querySelector(`[name="${focused}"]`)?.focus();
    } else {
      this.panel.scrollTop = 0;
    }
  }

  #refreshPanel() {
    this.#refreshLive(this.panel);
    this.panelView?.refresh?.(this.panel);
  }

  #countOf(root, name) {
    if (!name) return 1;
    const input = root.querySelector(`[name="${name}"]`);
    return Math.max(1, Math.floor(Number(input?.value) || 1));
  }

  /** Actualiza en el sitio los elementos con atributos data-* "vivos". */
  #refreshLive(root) {
    if (!root || root.hidden) return;
    const now = clock.now();
    const have = this.game.resources;
    for (const el of root.querySelectorAll('[data-until]')) {
      const text = fmtTime((Number(el.dataset.until) - now) / 1000);
      if (el.textContent !== text) el.textContent = text;
    }
    for (const el of root.querySelectorAll('[data-bar]')) {
      const start = Number(el.dataset.start);
      const end = Number(el.dataset.end);
      const p = Math.max(0, Math.min(1, (now - start) / Math.max(1, end - start)));
      el.style.width = `${(p * 100).toFixed(1)}%`;
    }
    for (const el of root.querySelectorAll('.costs[data-cost]')) {
      const html = costItems(JSON.parse(el.dataset.cost), have, this.#countOf(root, el.dataset.count));
      if (el.innerHTML !== html) el.innerHTML = html;
    }
    for (const el of root.querySelectorAll('[data-need]')) {
      if (el.dataset.pending) continue;
      const cost = multiplyCost(JSON.parse(el.dataset.need), this.#countOf(root, el.dataset.count));
      el.disabled = el.dataset.blocked === '1' || !canAfford(have, cost);
    }
    // Botones que se habilitan solos al llegar su hora (el saqueo de una ciudad ocupada)
    for (const el of root.querySelectorAll('[data-ready-at]')) {
      const off = now < Number(el.dataset.readyAt);
      if (el.disabled !== off) el.disabled = off;
    }
    for (const el of root.querySelectorAll('[data-wait]')) {
      const cost = JSON.parse(el.dataset.wait);
      let text = '';
      if (!canAfford(have, cost)) {
        const s = this.game.secondsUntilAffordable(cost);
        text = Number.isFinite(s) ? `Tendrás los recursos en ${fmtTime(s)}` : 'Con la producción actual no llegarás nunca';
      }
      if (el.textContent !== text) el.textContent = text;
    }
  }

  async #onPanelClick(e) {
    const site = e.target.closest('[data-select]');
    if (site && this.panel.contains(site) && !e.target.closest('[data-action]')) return this.onSelect(site.dataset.select);
    const btn = e.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    const game = this.game;
    const root = this.panel;
    const action = btn.dataset.action;

    switch (action) {
      case 'close':
        this.onSelect(null);
        break;
      case 'upgrade':
        await this.#run(btn, () => game.upgrade(this.selected), null, 'hammer');
        break;
      case 'hire':
        await this.#run(btn, () => game.hireMercenaries(btn.dataset.id), null, 'coins');
        break;
      case 'relic-equip':
        await this.#run(btn, () => game.equipRelic(btn.dataset.id, btn.dataset.on === '1'), null, 'magic');
        break;
      case 'relic-sell':
        if (!(await askConfirm('¿Vender esta reliquia? No la volverás a ver.', { title: 'Vender reliquia', icon: '🏺', ok: 'Vender', danger: true }))) break;
        await this.#run(btn, () => game.sellRelic(btn.dataset.id), null, 'coins');
        break;
      case 'donate': {
        const bag = {};
        for (const input of root.querySelectorAll('input[name^="w-"]')) {
          const n = Math.floor(Number(input.value) || 0);
          if (n > 0) bag[input.name.slice(2)] = n;
        }
        const res = await this.#run(btn, () => game.donateWonder(this.selected, bag), '🏛️ ¡Gracias! Tu aporte ya está en la obra', 'coins');
        if (res?.ok) for (const input of root.querySelectorAll('input[name^="w-"]')) input.value = '';
        break;
      }
      case 'colony-upgrade':
        await this.#run(btn, () => game.upgradeColony(this.selected), '🔨 Los colonos se ponen manos a la obra', 'hammer');
        break;
      case 'colony-abandon': {
        const col = game.colony(this.selected);
        if (!col || !(await askConfirm(`¿Abandonar ${col.name}?
Los colonos se marchan, dejas de recibir su producción y la isla queda libre para cualquiera. Lo invertido en ella se pierde.`, { title: 'Abandonar la colonia', icon: '🚩', ok: 'Abandonar', danger: true }))) break;
        await this.#run(btn, () => game.abandonColony(this.selected), null, null);
        break;
      }
      case 'research': {
        const r = RESEARCH[btn.dataset.id];
        await this.#run(btn, () => game.research(btn.dataset.id), `${r.icon} Los sabios investigan ${r.name}`);
        break;
      }
      case 'max': {
        const input = root.querySelector(`[name="n-${btn.dataset.unit}"]`);
        input.value = Math.max(1, game.maxAffordable(btn.dataset.unit));
        this.#refreshPanel();
        break;
      }
      case 'train': {
        const id = btn.dataset.unit;
        // (lo escrito tal cual: con 0, o sin nada, no se recluta; el coste sí se enseña de 1)
        const field = `[name="n-${id}"]`;
        const n = Math.floor(Number(root.querySelector(field)?.value) || 0);
        const res = await this.#run(btn, () => game.train(id, n), `${UNITS[id].emoji} ${n} × ${UNITS[id].name} en camino`);
        // Ya han salido: el contador vuelve a 0, para que se vea sin tener que leer el aviso
        // (se busca otra vez: el panel puede haberse repintado mientras tanto)
        const input = this.panel.querySelector(field);
        if (res?.ok && input) {
          input.value = '0';
          this.#refreshPanel();
        }
        break;
      }
      case 'cancel-train':
        if (!(await askConfirm(`¿Cancelar este reclutamiento? Recuperas el ${Math.round(TRAIN_CANCEL_REFUND * 100)} % de lo que pagaste.`, { title: 'Cancelar reclutamiento', icon: '⚔️', ok: 'Cancelar reclutamiento', cancel: 'Seguir', danger: true }))) break;
        await this.#run(btn, () => game.cancelTraining(btn.dataset.building, Number(btn.dataset.index)), `Reclutamiento cancelado. Recuperas el ${Math.round(TRAIN_CANCEL_REFUND * 100)} %.`, null);
        break;
      case 'trade-max': {
        const from = root.querySelector('[name="t-from"]').value;
        root.querySelector('[name="t-amount"]').value = Math.floor(game.resources[from]);
        this.#refreshPanel();
        break;
      }
      case 'trade': {
        const from = root.querySelector('[name="t-from"]').value;
        const to = root.querySelector('[name="t-to"]').value;
        const amount = Number(root.querySelector('[name="t-amount"]').value);
        await this.#run(btn, () => game.trade(from, to, amount), (res) => `⚖️ Cambiados ${RESOURCES[from].emoji} ${fmtNum(res.paid)} por ${RESOURCES[to].emoji} ${fmtNum(res.got)}`, 'coins');
        break;
      }
      case 'open-map':
        this.onView('mapa');
        break;
      case 'fleet-all': {
        const input = root.querySelector(`[name="f-${btn.dataset.unit}"]`);
        input.value = btn.dataset.max ?? game.units[btn.dataset.unit];
        this.#refreshPanel();
        break;
      }
      case 'mission': {
        const type = btn.dataset.type;
        const target = this.selected;
        const payload = readPayload(root);
        const opts = readOpts(root);
        const units = fleetFor(game, type, readFleet(root), payload, opts.from);
        const name = game.world.island(target)?.name ?? 'la isla';
        const res = await this.#run(btn, () => game.sendMission(type, target, units, payload, opts), opts.join ? `🤝 Tu flota se une al ataque contra ${name}` : `${MISSION_TYPES[type].icon} La flota zarpa hacia ${name}`, 'sail');
        if (res?.ok) for (const input of this.panel.querySelectorAll('input[name^="f-"], input[name^="p-"]')) input.value = '';
        break;
      }
      case 'recall':
        await this.#run(btn, () => game.recall(Number(btn.dataset.mission)), 'La flota da media vuelta.', 'sail');
        break;
      case 'plunder':
        await this.#run(btn, () => game.plunder(Number(btn.dataset.mission)), null, 'coins');
        break;
      case 'pledge-feat': {
        const site = btn.dataset.site;
        const f = game.island(site)?.feat;
        // Al jurar se dejan las guerras: ocupaciones, bloqueos y flotas contra otros jugadores
        const { stations, fleets } = game.pledgeCosts();
        const wars = [
          stations.length ? `terminarán tus ${stations.length === 1 ? 'ocupación o bloqueo' : `${stations.length} ocupaciones o bloqueos`}` : '',
          fleets.length ? `se darán la vuelta tus ${fleets.length === 1 ? 'flota que va' : `${fleets.length} flotas que van`} a por otros jugadores` : '',
        ].filter(Boolean);
        const leave = wars.length ? `
Al jurar, ${wars.join(' y ')}.` : '';
        if (!(await askConfirm(`¿Jurar combatir a ${f?.enemy ?? 'la bestia'}?
Si juras y no traes ninguna flota, serás perjuro: ceniza en tu producción y unos días sin poder jurar otra gesta.${leave}`, { title: 'Jurar la gesta', icon: '🌋', ok: 'Jurar' }))) break;
        await this.#run(btn, () => game.pledgeFeat(site), null, 'magic');
        break;
      }
      case 'feat-forge': {
        const bag = {};
        for (const input of root.querySelectorAll('input[name^="fg-"]')) {
          const n = Math.floor(Number(input.value) || 0);
          if (n > 0) bag[input.name.slice(3)] = n;
        }
        const res = await this.#run(btn, () => game.featForge(btn.dataset.site, bag), null, 'coins');
        if (res?.ok) for (const input of root.querySelectorAll('input[name^="fg-"]')) input.value = '';
        break;
      }
      case 'break-port':
        if (!(await askConfirm(game.state.occupied ? '¿Atacar a los invasores con todo lo que tienes en casa?' : '¿Atacar la flota que bloquea tu puerto con tus barcos de guerra?', { title: 'Romper el asedio', icon: '⚔️', ok: 'Atacar', danger: true }))) break;
        await this.#run(btn, () => game.breakPort(), null, 'sail');
        break;
      case 'guide':
        this.openGuide(btn.dataset.topic);
        break;
      case 'mail-to':
        this.social.compose(btn.dataset.name);
        break;
      case 'profile':
        this.social.openProfile(btn.dataset.name);
        break;
      case 'hire-hero': {
        const name = root.querySelector('[name="hero-name"]')?.value ?? '';
        await this.#run(btn, () => game.hireHero(name), null, 'success');
        break;
      }
      case 'hero-skill': {
        const sk = HERO_SKILLS[btn.dataset.skill];
        const h = game.hero;
        if (!sk || !h) break;
        const n = h.skills[btn.dataset.skill];
        if (!(await askConfirm(`¿Dar un punto a ${sk.icon} ${sk.name}? Pasa a nivel ${n + 1}: ${sk.text(n + 1)}. Para cambiarlo después tendrás que repartir de nuevo todos los puntos por ${resetCostText()}.`, { title: 'Habilidad del almirante', icon: '🎖️', ok: 'Asignar' }))) break;
        await this.#run(btn, () => game.heroSkill(btn.dataset.skill), null, 'magic');
        break;
      }
      case 'wreck-home':
        await this.#run(btn, () => game.sendMission('recoger', game.state.home, { kleptes: game.units.kleptes ?? 0 }), null, 'sail');
        break;
      case 'shelter':
        await this.#run(btn, () => game.shelter(), null, 'success');
        break;
      case 'unshelter':
        await this.#run(btn, () => game.unshelter(), null, 'success');
        break;
      case 'hero-reset': {
        const h = game.hero;
        if (!h) break;
        const spent = Object.values(h.skills).reduce((a, n) => a + n, 0);
        if (!(await askConfirm(`¿Repartir de nuevo los puntos de ${h.name}? Olvida todas sus habilidades y ${spent === 1 ? 'recuperas su punto para asignarlo' : `recuperas sus ${spent} puntos para asignarlos`} otra vez. Cuesta ${resetCostText()}.`, { title: 'Repartir de nuevo', icon: '🔄', ok: 'Repartir de nuevo', danger: true }))) break;
        await this.#run(btn, () => game.heroReset(), null, 'magic');
        break;
      }
      case 'simulate': {
        const view = game.island(this.selected);
        const attacker = readFleet(root);
        if (!Object.keys(attacker).length) for (const id of PLAYER_UNITS) if ((UNITS[id].atk > 0 || id === 'mercante') && game.units[id] > 0) attacker[id] = game.units[id];
        if (view?.feat?.boss && view.feat.stage === 'lucha') {
          this.social.openSimulator(featSimPreset(game, view, attacker));
          break;
        }
        // Lo que vieron tus espías o tu último bote (no se sabe cuántos son ahora), con el almirante si lo llevas
        this.social.openSimulator(citySimPreset(game, view, attacker, !!root.querySelector('[name="with-hero"]')?.checked));
        break;
      }
      case 'offer-post':
      case 'offer-accept':
      case 'offer-cancel':
        await this.social.onPanelAction(action, btn, root);
        break;
      case 'power': {
        await this.#run(btn, () => game.castPower(btn.dataset.id), null, 'magic');
        break;
      }
      case 'consecrate': {
        const god = GODS[btn.dataset.god];
        if (!god || !(await askConfirm(`¿Consagrar el templo a ${god.name}? ${god.text} ▲ ${godEffect(btn.dataset.god).up}. ▼ ${godEffect(btn.dataset.god).down}.`, { title: 'Consagrar el templo', icon: god.icon, ok: 'Consagrar' }))) break;
        await this.#run(btn, () => game.consecrate(btn.dataset.god), null, 'magic');
        break;
      }
    }
  }

  // ── Actividad en curso ────────────────────────────────────────────────────

  #renderDock() {
    const game = this.game;
    const rows = [];
    const ends = [];
    const row = ({ icon, title, start, end, select, buttons = '' }) =>
      ends.push(end) &&
      `<div class="dock-row" ${select ? `data-select="${select}"` : ''}>
        <div class="q-title"><span>${icon} ${title}</span><span class="q-time" data-until="${end}"></span></div>
        <div class="q-bar"><i data-bar data-start="${start}" data-end="${end}"></i></div>
        ${buttons}
      </div>`;

    // Ataques conjuntos: a cuál te has unido, o cuántos aliados van con el tuyo
    const jointTag = (m) => {
      if (m.phase !== 'ida') return '';
      if (m.joint) return ` 🤝 con ${escapeHtml(m.leader ?? '')}`;
      const j = game.world.jointAttack?.(`${game.userId}-${m.id}`);
      return j?.allies ? ` 🤝 +${j.allies}` : '';
    };
    const q = game.queue;
    if (q) {
      const b = BUILDINGS[q.id];
      rows.push(row({ icon: q.god ? GODS[q.god].icon : '🔨', title: q.god ? `Templo → ${GODS[q.god].name}` : `${b.name} → nivel ${q.level}`, start: q.start, end: q.end, select: q.id, buttons: '<button class="ghost small" data-action="cancel-build">Cancelar</button>' }));
    }
    const rq = game.researchQueue;
    if (rq) {
      const r = RESEARCH[rq.id];
      rows.push(row({ icon: r.icon, title: `${r.name} → nivel ${rq.level}`, start: rq.start, end: rq.end, select: 'academia', buttons: '<button class="ghost small" data-action="cancel-research">Cancelar</button>' }));
    }
    for (const building of ['cuartel', 'puerto']) {
      const tq = game.training(building);
      if (!tq.length) continue;
      const head = tq[0];
      const u = UNITS[head.unit];
      const more = tq.length > 1 ? ` (+${tq.length - 1})` : '';
      rows.push(row({ icon: u.icon, title: `${head.done}/${head.count} ${u.name}${more}`, start: head.start, end: tq.at(-1).end, select: building, buttons: `<button class="ghost small" data-action="cancel-train" data-building="${building}" data-index="0">Cancelar</button>` }));
    }
    for (const [id, p] of Object.entries(POWERS)) {
      const until = game.buffUntil(id);
      if (!until) continue;
      const start = until - (p.duration * HOUR_MS) / universe.speed;
      rows.push(row({ icon: p.icon, title: p.name, start, end: until, select: 'templo' }));
    }
    // Efectos de las gestas: la bendición del Olimpo y la ceniza del perjuro
    for (const [id, icon, title, hours] of [
      ['olimpo', '✨', `Bendición del Olimpo · +${Math.round(FEATS.reward.blessing * 100)} %`, FEATS.reward.blessingHours],
      ['ceniza', '🌫️', `Ceniza del perjuro · −${Math.round(FEATS.perjury.ash * 100)} %`, FEATS.perjury.hours],
    ]) {
      const until = game.buffUntil(id);
      if (until) rows.push(row({ icon, title, start: until - (hours * HOUR_MS) / universe.speed, end: until }));
    }
    for (const m of game.missions) {
      const t = MISSION_TYPES[m.type];
      const feat = m.feat != null && m.phase === 'estacionada' ? featWait(game, m) : null;
      if (feat) {
        rows.push(`<div class="dock-row" data-select="${m.target}">
          <div class="q-title"><span>${m.post != null ? `⚓ Fondeadero ${m.post + 1}` : `${feat.icon} Esperando a ${escapeHtml(feat.enemy)}`}</span><span class="q-time" data-until="${feat.until}"></span></div>
          <button class="ghost small" data-action="recall" data-mission="${m.id}">Retirar</button></div>`);
        continue;
      }
      if (m.phase === 'estacionada') {
        const what = { invadir: '🦅 Ocupando', bloquear: '⛓️ Bloqueando', guarnicion: '🏕️ Guarnición en' }[m.type] ?? '🛡️ Defendiendo';
        const until = m.until ? `<span class="q-time" data-until="${m.until}"></span>` : `<span class="muted small">${unitList(m.units)}</span>`;
        const ready = (m.plunderAt ?? 0) <= game.now();
        const plunder = m.type === 'invadir' ? `<button class="primary small" data-action="plunder" data-mission="${m.id}" data-ready-at="${m.plunderAt ?? 0}" ${ready ? '' : 'disabled'} title="Saquear su almacén y mandar el tributo a casa">💰 Saquear</button>` : '';
        rows.push(`<div class="dock-row" data-select="${m.target}">
          <div class="q-title"><span>${what} ${escapeHtml(m.targetName ?? '')}</span>${until}</div>
          ${plunder}<button class="ghost small" data-action="recall" data-mission="${m.id}">Retirar</button></div>`);
        continue;
      }
      if (m.type === 'tributo') {
        rows.push(row({ icon: t.icon, title: `Botín de ${escapeHtml(m.targetName ?? '')}`, start: m.turn ?? m.arrive, end: m.back, select: m.target }));
        continue;
      }
      const going = m.phase === 'ida';
      const start = going ? m.depart : (m.turn ?? (m.recalled ? (m.back + m.depart) / 2 : m.arrive));
      const end = going ? m.arrive : m.back;
      rows.push(
        row({
          icon: going ? t.icon : '⚓',
          title: `${going ? t.name : 'Vuelta de'} ${escapeHtml(m.targetName ?? game.world.island(m.target)?.name ?? '')}${m.fromName ? ` <span class="muted small">desde ${escapeHtml(m.fromName)}</span>` : ''}${m.hero ? ' 🎖️' : ''}${jointTag(m)}`,
          start,
          end,
          select: m.target,
          buttons: going && m.type !== 'comercio' ? `<button class="ghost small" data-action="recall" data-mission="${m.id}">Retirar</button>` : '',
        }),
      );
    }
    this.#setHtml(this.dock, 'dock', rows.join(''));
    this.dockBox.hidden = !rows.length;
    // Cabecera: cuántas cosas hay en marcha y cuánto falta para la primera que acaba
    const soonest = Math.min(...ends.filter((t) => t > game.now()));
    this.dockBox.classList.toggle('collapsed', this.dockCollapsed);
    this.dockHead.setAttribute('aria-expanded', String(!this.dockCollapsed));
    this.#setHtml(
      this.dockHead,
      'dockHead',
      `<span>⏳ En marcha <b>${rows.length}</b></span>${Number.isFinite(soonest) ? `<span class="muted small">la próxima en <span class="q-time" data-until="${soonest}"></span></span>` : ''}<span class="dock-chevron">${this.dockCollapsed ? '▴' : '▾'}</span>`,
    );
    this.#refreshLive(this.dockHead);
  }

  async #onDockClick(e) {
    const btn = e.target.closest('[data-action]');
    if (btn) {
      const action = btn.dataset.action;
      if (action === 'recall') {
        await this.#run(btn, () => this.game.recall(Number(btn.dataset.mission)), 'La flota da media vuelta.', 'sail');
        return;
      }
      if (action === 'plunder') {
        await this.#run(btn, () => this.game.plunder(Number(btn.dataset.mission)), null, 'coins');
        return;
      }
      if (!btn.dataset.armed) {
        btn.dataset.armed = '1';
        btn.textContent = '¿Seguro?';
        setTimeout(() => {
          delete btn.dataset.armed;
          btn.textContent = 'Cancelar';
        }, 3000);
        return;
      }
      const back = `Recuperas el ${Math.round(CANCEL_REFUND * 100)} % de lo que pagaste.`;
      if (action === 'cancel-build') await this.#run(btn, () => this.game.cancel(), `Obra cancelada. ${back}`, null);
      if (action === 'cancel-research') await this.#run(btn, () => this.game.cancelResearch(), `Investigación cancelada. ${back}`, null);
      if (action === 'cancel-train') await this.#run(btn, () => this.game.cancelTraining(btn.dataset.building, Number(btn.dataset.index)), `Reclutamiento cancelado. Recuperas el ${Math.round(TRAIN_CANCEL_REFUND * 100)} % de lo que pagaste.`, null);
      return;
    }
    const rowEl = e.target.closest('[data-select]');
    if (rowEl) this.onSelect(rowEl.dataset.select);
  }

  // ── Avisos: piratas y ataques de otros jugadores ──────────────────────────

  #renderAlert() {
    const raid = this.game.raid;
    const macedon = this.game.state.macedon ?? null;
    const incoming = this.game.incoming ?? [];
    // Hordas en los continentes donde tienes colonias
    const lands = new Set(this.game.colonies().map((c) => this.game.world.island(c.id)?.land).filter(Boolean));
    const hordes = [...lands].map((id) => ({ id, isl: this.game.world.island(id), h: this.game.world.islandState(id)?.horde })).filter((x) => x.h && x.isl);
    const s = this.game.state;
    const port = s.occupied ?? s.blockade;
    const feat = this.#featCall();
    this.alert.hidden = !raid && !macedon && !incoming.length && !hordes.length && !port && !feat;
    if (this.alert.hidden) {
      this.cache.alert = '';
      this.alertDismissed.clear();
      return;
    }
    // Qué avisos hay: si todos se ocultaron, queda la pastilla; si llega uno nuevo, se vuelve a abrir
    const keys = [
      ...incoming.map((m) => `i${m.id}`),
      raid ? `r${raid.spawn}` : null,
      macedon ? `m${macedon.spawn}` : null,
      port ? `p${port.until}` : null,
      ...hordes.map((x) => `h${x.id}`),
      feat ? `f${feat.site}-${feat.title}` : null,
    ].filter(Boolean);
    this.alertKeys = keys;
    for (const k of [...this.alertDismissed]) if (!keys.includes(k)) this.alertDismissed.delete(k);
    const collapsed = keys.every((k) => this.alertDismissed.has(k));
    this.alert.classList.toggle('collapsed', collapsed);
    this.alert.title = collapsed ? 'Volver a ver los avisos' : '';
    if (collapsed) {
      const n = keys.length;
      const icon = s.occupied ? '🦅' : s.blockade ? '⛓️' : incoming.length ? '⚔️' : macedon ? '☀️' : raid ? '🏴‍☠️' : hordes.length ? '🔥' : feat.icon;
      this.#setHtml(this.alert, 'alert', `<span class="alert-icon">${icon}</span><b>${n} ${n === 1 ? 'aviso' : 'avisos'}</b><span class="small">Pulsa para ${n === 1 ? 'verlo' : 'verlos'}</span>`);
      return;
    }
    this.alertTarget = port ? 'puerto' : raid || macedon || incoming.length ? 'muralla' : hordes.length ? hordes[0].id : feat.site;
    const lines = [];
    if (s.occupied) lines.push(`<div data-go="puerto"><b>🦅 ¡${escapeHtml(port.name)} ocupa tu ciudad!</b> Se llevan parte de lo que produces · se irán en <span data-until="${port.until}"></span></div>`);
    else if (s.blockade) lines.push(`<div data-go="puerto"><b>⛓️ ¡${escapeHtml(port.name)} bloquea tu puerto!</b> No zarpa ni entra nadie · como mucho <span data-until="${port.until}"></span></div>`);
    for (const x of hordes) {
      const left = Object.values(x.h.garrison).reduce((a, b) => a + b, 0);
      lines.push(`<div data-go="${escapeHtml(x.id)}"><b>🔥 ¡Horda en ${escapeHtml(x.isl.name)}!</b> ${fmtNum(left)} bárbaros · arrasará tus colonias en <span data-until="${x.h.deadline}"></span></div>`);
    }
    if (feat) lines.push(`<div data-go="${escapeHtml(feat.site)}"><b>${feat.icon} ${escapeHtml(feat.title)}</b> ${feat.text} <span data-until="${feat.until}"></span></div>`);
    if (raid) lines.push(`<div data-go="muralla"><b>¡Piratas a la vista!</b> Llegan en <span data-until="${raid.arrival}"></span> · ${unitList(raid.army)}</div>`);
    if (macedon) lines.push(`<div data-go="muralla"><b>☀️ ¡Los macedonios de ${escapeHtml(macedon.fromName)} vienen a por tu ciudad!</b> Llegan en <span data-until="${macedon.arrival}"></span> · ${unitList(macedon.army)}</div>`);
    for (const m of incoming.slice(0, 3)) {
      const what = { invadir: 'Invasión', bloquear: 'Bloqueo' }[m.type] ?? 'Ataque';
      // Qué traen solo se sabe cuando la torre de vigía los distingue
      const force = m.units
        ? unitList(m.units)
        : `fuerza desconocida (la torre de vigía la verá en <span data-until="${m.revealAt}"></span>)`;
      const where = m.colony != null ? ` contra tu colonia ${escapeHtml(m.colony)}` : '';
      lines.push(`<div data-go="muralla"><b>¡${what} de ${escapeHtml(m.from)}${where}!</b> Desde ${escapeHtml(m.fromIsland ?? '')} · llegan en <span data-until="${m.arrive}"></span><br>${force}</div>`);
    }
    const tip = lines.length > 1
      ? 'Pulsa en cada aviso para ir a él'
      : port
      ? 'Pulsa para ver tu puerto y echarlos, o pide tropas de apoyo a tu alianza'
      : raid || macedon || incoming.length
        ? 'Defiende con tropas en casa, la muralla y la Égida del templo'
        : hordes.length
          ? 'Pulsa para ver la horda y mandar tus tropas contra ella'
          : 'Pulsa para ver la gesta en su continente';
    const html = `<span class="alert-icon">${s.occupied ? '🦅' : s.blockade ? '⛓️' : incoming.length ? '⚔️' : macedon ? '☀️' : raid ? '🏴‍☠️' : hordes.length ? '🔥' : feat.icon}</span>
      <div>${lines.join('')}<div class="small">${tip}</div></div>
      <span class="alert-close" role="button" aria-label="Ocultar el aviso" title="Ocultar el aviso (se vuelve a abrir con un aviso nuevo)">✕</span>`;
    this.#setHtml(this.alert, 'alert', html);
  }

  /** La gesta a la que te han convocado, si te toca hacer algo: jurar o mandar tu flota. */
  #featCall() {
    const f = this.game.featInfo();
    if (!f || (f.stage !== 'presagio' && f.stage !== 'lucha')) return null;
    const name = f.name;
    if (!f.pledged) {
      if (!f.convoked || !f.pledgeOpen) return null;
      return { site: f.site, icon: f.icon, title: `¡${f.Enemy} despierta en ${name}!`, text: f.stage === 'presagio' ? 'Estás convocado: jura la gesta · emerge en' : 'Aún puedes jurar la gesta · próxima oleada en', until: f.stage === 'presagio' ? f.start : f.nextWave };
    }
    if (this.game.state.missions.some((m) => m.target === f.site && m.phase !== 'vuelta')) return null;
    return { site: f.site, icon: f.icon, title: `${f.Enemy} en ${name}`, text: f.stage === 'presagio' ? 'Has jurado: manda tu flota · emerge en' : 'Has jurado y tu flota no está: mándala · próxima oleada en', until: f.stage === 'presagio' ? f.start : f.nextWave };
  }

  #renderVisitor() {
    const v = this.game.visitor;
    this.visitorEl.hidden = !v;
    if (!v) {
      this.cache.visitor = '';
      return;
    }
    const info = VISITORS[v.kind];
    const offer = v.units ? unitList(v.units) : bag(v.get);
    const html = `<span class="alert-icon">${info.icon}</span>
      <div class="visitor-body"><b>${info.name}</b> · se va en <span data-until="${v.expires}"></span>
        <div class="small">Te ofrece ${offer} a cambio de ${bag(v.give)}</div></div>
      <button class="primary small auto" data-action="accept" data-need='${JSON.stringify(v.give)}' data-blocked="0">Aceptar</button>
      <button class="ghost small" data-action="dismiss">No</button>`;
    this.#setHtml(this.visitorEl, 'visitor', html);
  }

  #renderVacation() {
    const v = this.game.state.vacation;
    this.vacationEl.hidden = !v;
    if (!v) {
      this.cache.vacation = '';
      return;
    }
    const html = `<span class="alert-icon">🏖️</span>
      <div class="visitor-body"><b>Modo vacaciones</b>
        <div class="small">Tu isla descansa: no produce y nadie puede atacarla.${v.until > this.game.now() ? ` Puedes volver en <span data-until="${v.until}"></span>.` : ''}</div></div>
      <button class="primary small auto" data-action="vacation">Volver al juego</button>`;
    this.#setHtml(this.vacationEl, 'vacation', html);
  }

  // ── Chat ──────────────────────────────────────────────────────────────────

  toggleChat(open = this.chatEl.hidden, channel = this.chatChannel) {
    this.chatEl.hidden = !open;
    if (!open) this.chatMark = null;
    if (open) {
      this.menu.hidden = true;
      if (!this.modal.hidden) this.closeModal();
      // …y abrir el chat cierra el panel del edificio o la isla
      if (this.selected && !matchMedia(SIDE_BY_SIDE).matches) this.onSelect(null);
    }
    this.#syncActive();
    if (!open) return;
    this.chatChannel = (channel === 'alianza' && !this.game.alliance) || (channel === 'gesta' && !this.#featChatOpen()) ? 'global' : channel;
    // Hasta dónde habías leído al abrir el canal: la raya de «nuevos» se queda ahí mientras siga abierto
    if (this.chatMark?.ch !== this.chatChannel) this.chatMark = { ch: this.chatChannel, id: this.chatRead[this.chatChannel] ?? 0 };
    this.#renderChat(true);
    // En el móvil no: sacaría el teclado nada más abrir el chat (sale al tocar el campo)
    if (matchMedia('(pointer: fine)').matches) this.chatEl.querySelector('input').focus();
  }

  async #pollChat() {
    await this.#fetchChat();
    // Con la conexión en vivo los mensajes llegan solos; esto es solo por si acaso
    const wait = this.game.live ? 60_000 : this.chatEl.hidden ? 15_000 : 3_000;
    setTimeout(() => this.#pollChat(), wait);
  }

  /** Mensaje que llega por la conexión en vivo. */
  receiveChat(message) {
    if (this.#addChat([message])) this.#renderChat();
  }

  /**
   * Añade mensajes que aún no estén: el mismo puede llegar a la vez por la conexión en vivo
   * y por la consulta que se hace al enviar (así no sale dos veces). Devuelve si ha añadido alguno.
   */
  #addChat(messages) {
    const known = new Set(this.chatMessages.map((m) => m.id));
    const fresh = messages.filter((m) => !known.has(m.id));
    if (!fresh.length) return false;
    this.chatMessages.push(...fresh);
    this.chatMessages.sort((a, b) => a.id - b.id);
    if (this.chatMessages.length > 200) this.chatMessages.splice(0, this.chatMessages.length - 200);
    this.chatLast = Math.max(this.chatLast, this.chatMessages.at(-1).id);
    return true;
  }

  removeChat(id) {
    this.chatMessages = this.chatMessages.filter((m) => m.id !== id);
    this.#renderChat();
  }

  async #fetchChat(scroll = false) {
    try {
      const { messages } = await api('GET', `/api/chat?after=${this.chatLast}`);
      if (this.#addChat(messages) || scroll) this.#renderChat(scroll);
    } catch {
      // se reintenta en la siguiente vuelta
    }
  }

  /** Si puedes leer y escribir en el chat de una gesta (los convocados, hasta que acaba la tregua). */
  #featChatOpen() {
    const f = this.game.featInfo();
    return !!f?.convoked && (f.stage !== 'fin' || this.game.now() < (f.truceUntil ?? f.end));
  }

  /**
   * Qué sale en cada pestaña del chat: en «Anuncios», los avisos del juego (gestas, el Kraken, hordas,
   * temporadas, los anuncios de los moderadores…); en «Archipiélago», solo lo que escribe la gente; en
   * la alianza y la gesta, todo lo de su canal.
   */
  #inChatView(m, view) {
    const ch = m.channel ?? 'global';
    if (view === 'anuncios') return ch === 'global' && !!m.system;
    if (view === 'global') return ch === 'global' && !m.system;
    return ch === view;
  }

  #renderChat(scroll = false) {
    const hasAlliance = !!this.game.alliance;
    const hasFeat = this.#featChatOpen();
    if ((this.chatChannel === 'gesta' && !hasFeat) || (this.chatChannel === 'alianza' && !hasAlliance)) this.chatChannel = 'global';
    const ch = this.chatChannel;
    for (const b of this.chatEl.querySelectorAll('[data-channel]')) {
      b.classList.toggle('active', b.dataset.channel === ch);
      if (b.dataset.channel === 'alianza') b.hidden = !hasAlliance;
      if (b.dataset.channel === 'gesta') b.hidden = !hasFeat;
    }
    const feat = hasFeat ? this.game.featInfo() : null;
    this.chatEl.querySelector('.chat-sub').textContent =
      ch === 'alianza'
        ? `Solo para ${this.game.alliance?.name ?? 'tu alianza'}`
        : ch === 'gesta'
          ? `Los convocados contra ${feat?.enemy ?? 'la bestia'} en ${feat?.name ?? 'su continente'}`
          : ch === 'anuncios'
            ? 'Los avisos del juego, para todos'
            : 'Todo el archipiélago lo lee';
    // Los anuncios solo se leen
    this.chatEl.querySelector('.chat-form').hidden = ch === 'anuncios';
    const log = this.chatEl.querySelector('.chat-log');
    const atBottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 30;
    const shown = this.chatMessages.filter((m) => this.#inChatView(m, ch));
    // La raya roja antes del primer mensaje que no habías leído (de otros: los tuyos ya los has visto)
    const mark = this.chatMark?.ch === ch && this.chatMark.id > 0 ? this.chatMark.id : Infinity;
    const firstNew = shown.find((m) => m.id > mark && (m.system || m.name !== this.game.username))?.id;
    log.innerHTML = (shown.length ? '' : `<div class="muted small chat-empty">${ch === 'anuncios' ? 'Aún no hay anuncios.' : 'Aún no ha escrito nadie.'}</div>`) + shown
      .map((m) => {
        const divider = m.id === firstNew ? '<div class="chat-new"><span>Nuevos</span></div>' : '';
        const time = new Date(m.t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
        // Los avisos importantes van resaltados, cada clase de su color (el Kraken, las gestas, las
        // hordas, las temporadas); el despertar del Kraken, con un botón a la zona donde lo han visto
        // (y las gestas, con un botón a su continente: uno por continente si son varios)
        const zone = (at, label) => ` <button class="link small" data-coords="${at[0]}:${at[1]}">📍 ${label} ▶</button>`;
        const kraken = [
          ...(m.kraken?.near ? [zone(m.kraken.near, 'Ver la zona')] : []),
          ...(m.zones ?? []).filter(Boolean).map((z) => zone(z.at, z.name ? escapeHtml(z.name) : 'Ver en el mapa')),
        ].join('');
        const highlight = m.highlight ?? (m.kraken ? 'kraken' : null);
        return divider + (m.system
          ? `<div class="msg system${highlight ? ` hl hl-${highlight}` : ''}${m.kraken?.near ? ' kraken-wake' : ''}"><span>${richText(m.text)}</span>${m.offer ? ` <button class="link small" data-offer="${m.offer}">Ver ofertas ▶</button>` : ''}${m.board ? ` <button class="link small" data-board="${m.board}">Leer el anuncio ▶</button>` : ''}${kraken}<time>${time}</time></div>`
          : `<div class="msg${m.name === this.game.username ? ' mine' : ''}"><b data-profile="${escapeHtml(m.name)}" translate="no">${escapeHtml(m.name)}</b>${m.title ? `<em class="msg-title">${escapeHtml(m.title)}</em>` : ''} <span translate="no">${linkCoords(escapeHtml(m.text))}</span>${
              m.report ? `<button class="link small" data-shared="${m.id}">Ver informe ▶</button>` : ''
            }<time>${time}</time>${
              this.game.admin ? `<button class="msg-del" data-delete="${m.id}" title="Borrar mensaje">✕</button>` : ''
            }</div>`);
      })
      .join('');
    const line = scroll ? log.querySelector('.chat-new') : null;
    // Al abrirlo con mensajes nuevos, va a la raya (si no caben todos); si no, al final
    if (line) log.scrollTop += line.getBoundingClientRect().top - log.getBoundingClientRect().top - 8;
    else if (scroll || atBottom) log.scrollTop = log.scrollHeight;
    if (!this.chatEl.hidden) this.#markChatRead(ch);

    // Mensajes sin leer de otros jugadores, por canal y en total (y los anuncios nuevos, en su
    // pestaña, sin contar en el botón del chat)
    let total = 0;
    for (const channel of ['global', 'anuncios', 'alianza', 'gesta']) {
      const n = this.chatMessages.filter(
        (m) => this.#inChatView(m, channel) && m.id > this.chatRead[channel] && (channel === 'anuncios' ? m.system : !m.system && m.name !== this.game.username),
      ).length;
      const tabBadge = this.chatEl.querySelector(`[data-channel="${channel}"] .badge`);
      tabBadge.hidden = !n;
      tabBadge.textContent = n > 9 ? '9+' : n;
      if (channel !== 'anuncios') total += n;
    }
    const badge = this.chatBtn.querySelector('.badge');
    badge.hidden = !total;
    badge.textContent = total > 9 ? '9+' : total;
  }

  #markChatRead(channel) {
    const last = this.chatMessages.filter((m) => this.#inChatView(m, channel)).at(-1)?.id ?? 0;
    if (last <= this.chatRead[channel]) return;
    this.chatRead[channel] = last;
    try {
      localStorage.setItem(CHAT_KEY, JSON.stringify(this.chatRead));
    } catch {
      // sin almacenamiento
    }
    this.game.markSeen({ chat: { [channel]: last } });
    queueMicrotask(() => this.#renderChat());
  }

  /** Lo leído en el chat según tu cuenta (de cualquier dispositivo). Devuelve si ha cambiado algo. */
  #syncChatRead() {
    let changed = false;
    for (const [ch, id] of Object.entries(this.game.state.seen?.chat ?? {})) {
      if (!(id > (this.chatRead[ch] ?? 0))) continue;
      this.chatRead[ch] = id;
      changed = true;
    }
    return changed;
  }

  async #sendChat(e) {
    e.preventDefault();
    const input = e.target.querySelector('input');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    try {
      // Los moderadores pueden hacer anuncios con /anuncio y despertar una gesta con
      // /gesta [continente] [minutos de presagios] (sin continente, la del libre más cercano)
      if (this.game.admin && text.startsWith('/anuncio ')) await api('POST', '/api/admin/broadcast', { text: text.slice(9) });
      // /mantenimiento on [aviso] cierra el juego a los jugadores; /mantenimiento off lo abre
      else if (this.game.admin && /^\/mantenimiento(\s|$)/.test(text)) {
        const [, mode, note] = /^\/mantenimiento\s*(on|off)?\s*(.*)$/i.exec(text);
        if (!mode) throw new Error('Escribe /mantenimiento on [aviso] para cerrar el juego o /mantenimiento off para abrirlo.');
        const res = await api('POST', '/api/admin/maintenance', { on: mode.toLowerCase() === 'on', text: note });
        this.toast(res.maintenance ? '🛠️ Juego cerrado por mantenimiento: solo entran los moderadores' : '✅ Juego abierto otra vez', 'success');
        input.value = '';
        return;
      }
      // Eventos a mano: /temporada, /kraken, /horda, /piratas, /visitante y /competicion (/eventos: la lista);
      // y /abandonos: las ciudades que antes pasarán a ser macedonias
      else if (this.game.admin && /^\/(eventos|temporada|kraken|horda|piratas|visitante|competici[oó]n|abandonos)(\s|$)/i.test(text)) {
        const [, cmd, arg] = /^\/(\S+)\s*(.*)$/.exec(text);
        const kind = cmd.toLowerCase().replace('ó', 'o');
        if (kind === 'eventos') this.#adminEventsHelp();
        else if (kind === 'abandonos') this.#abandonForecast(await api('POST', '/api/admin/event', { kind }));
        else this.toast((await api('POST', '/api/admin/event', { kind, arg })).text, 'success');
        if (kind === 'eventos' || kind === 'abandonos') {
          input.value = '';
          return;
        }
      } else if (this.game.admin && /^\/correo-(reapertura|retraso|cierre)(\s|$)/i.test(text)) {
        // /correo-reapertura (o -retraso) prueba: solo a ti; … enviar: a todos los jugadores
        const [cmd, arg] = text.split(/\s+/);
        const kind = cmd.slice(8).toLowerCase();
        const mode = arg?.toLowerCase();
        if (mode !== 'prueba' && mode !== 'enviar') throw new Error(`Escribe /correo-${kind} prueba (te llega solo a ti) o /correo-${kind} enviar (a todos los jugadores).`);
        const res = await api('POST', '/api/admin/mail-all', { test: mode === 'prueba', kind });
        this.toast(`✉️ Aviso mandado a ${res.sent} de ${res.total}${res.failed.length ? ` · falló con ${res.failed.join(', ')}` : ''}`, res.failed.length ? 'error' : 'success');
      } else if (this.game.admin && /^\/gesta(\s|$)/.test(text)) {
        const [, site, minutes] = /^\/gesta\s*(.*?)\s*(\d+)?$/.exec(text);
        const res = await api('POST', '/api/admin/feat', { site: site || undefined, omenMinutes: minutes ? Number(minutes) : undefined });
        this.toast(`🌋 Gesta en ${res.name}: ${res.players} ${res.players === 1 ? 'imperio convocado' : 'imperios convocados'}`, 'success');
      } else await api('POST', '/api/chat', { text, channel: this.chatChannel });
      await this.#fetchChat(true);
    } catch (err) {
      input.value = text;
      this.toast(err.message, 'error');
    }
  }

  /** /abandonos: las ciudades que antes pasarán a ser macedonias, con el día y la hora (y cuánto falta). */
  #abandonForecast({ rows, now }) {
    const when = (t) => new Date(t).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const left = (t) => {
      const ms = t - now;
      if (ms <= 0) return 'en cualquier momento';
      const d = Math.floor(ms / 86_400_000);
      const h = Math.floor((ms % 86_400_000) / 3_600_000);
      return d ? `en ${d} d ${h} h` : `en ${h} h ${Math.floor((ms % 3_600_000) / 60_000)} min`;
    };
    const list = rows.length
      ? rows.map((r) => `<div class="info-row"><span><b>${escapeHtml(r.city)}</b> <span class="muted small">· ${escapeHtml(r.name)} · ${r.days} ${r.days === 1 ? 'día' : 'días'} sin entrar${r.warned ? ' · ✉️ avisado' : ''}</span></span><span>${when(r.at)}<br><span class="muted small">${left(r.at)}</span></span></div>`).join('')
      : '<p class="muted">No hay ninguna ciudad que vaya a quedar abandonada.</p>';
    this.showModal('admin-abandon', `<div class="modal-card">
      <div class="panel-head"><span class="panel-icon">🏚️</span><div><h3>Ciudades que quedarán abandonadas</h3><div class="panel-lvl">Si sus dueños no vuelven a entrar · las vacaciones no cuentan</div></div><button class="icon-btn" data-action="close-modal" title="Cerrar">✕</button></div>
      <p class="muted small">A los 30 días sin entrar se avisa por correo; a los 37, y al menos 7 días después del aviso, la ciudad pasa a ser macedonia. Si el jugador entra antes, todo vuelve a empezar.</p>
      ${list}
    </div>`);
  }

  /** La lista de comandos de eventos para los moderadores (/eventos). */
  #adminEventsHelp() {
    const code = (t) => `<code>${t}</code>`;
    const rows = [
      [code('/temporada oro 6'), `Una temporada del archipiélago desde ya, durante las horas dichas (6 si no). Son: ${Object.entries(WORLD_EVENTS).map(([k, e]) => `${e.icon} ${k}`).join(', ')}. ${code('/temporada off')} la termina.`],
      [code('/gesta [tema] [continente] [minutos]'), `Una Gesta de la Liga. Temas: ${Object.entries(FEAT_THEMES).map(([k, t]) => `${t.icon} ${k}`).join(', ')} (Tifón si no se dice). Los minutos son los presagios.`],
      [code('/kraken'), '🐙 Despierta al Kraken en una fosa al azar.'],
      [code('/horda [continente]'), '🔥 Una horda bárbara en ese continente o en el más cercano con colonias.'],
      [code('/piratas [jugador]'), '🏴‍☠️ Un asalto pirata contra ese jugador (sin nombre, contra ti).'],
      [code('/visitante [tipo] [jugador]'), `Un visitante en su puerto. Tipos: ${Object.entries(VISITORS).map(([k, v]) => `${v.icon} ${k}`).join(', ')} (al azar si no).`],
      [code('/competicion'), '🏅 Termina ya la competición semanal: reparte los premios y empieza otra.'],
      [code('/abandonos'), '🏚️ Las ciudades que antes pasarán a ser macedonias si sus dueños no vuelven, con el día y la hora.'],
      [code('/anuncio texto'), '📢 Un anuncio para todos.'],
      [code('/mantenimiento on|off [aviso]'), '🛠️ Cierra o abre el juego.'],
      [code('/correo-reapertura prueba|enviar'), '✉️ El aviso por correo de la reapertura (domingo 25, 18:00, con wipe): «prueba» te llega solo a ti; «enviar», a todos los jugadores (una vez cada 12 h).'],
      [code('/correo-retraso prueba|enviar'), '✉️ El aviso por correo de que la reapertura se retrasa a las 21:00 de hoy, igual que el anterior.'],
      [code('/correo-cierre prueba|enviar'), '✉️ El aviso por correo del cierre por mantenimiento del viernes 11 de diciembre a las 8:00 (vuelve el 21), igual que los anteriores.'],
    ];
    this.showModal('admin-events', `<div class="modal-card">
      <div class="panel-head"><span class="panel-icon">🛠️</span><div><h3>Comandos de moderador</h3><div class="panel-lvl">Se escriben en el chat</div></div><button class="icon-btn" data-action="close-modal" title="Cerrar">✕</button></div>
      ${rows.map(([c, t]) => `<div class="info-row"><span>${c}</span><span>${t}</span></div>`).join('')}
    </div>`);
  }

  #setHtml(el, key, html) {
    if (this.cache[key] === html) return;
    this.cache[key] = html;
    el.innerHTML = html;
  }
}
