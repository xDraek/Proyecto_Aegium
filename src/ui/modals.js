import { CONTEST_CATEGORIES, FAVOR_ICON, FEAT_THEMES, QUESTS } from '../game/data.js';
import { bag, escapeHtml, fmtNum, resIcons } from './format.js';

// Ventanas de misiones y de clasificación.

const head = (icon, title, sub, guide = '') => `
  <div class="panel-head"><span class="panel-icon">${icon}</span><div><h3>${title}</h3><div class="panel-lvl">${sub}</div></div>
  ${guide ? `<button class="icon-btn help-btn" data-guide="${guide}" title="Qué es esto (guía)">?</button>` : ''}<button class="icon-btn" data-action="close-modal" title="Cerrar">✕</button></div>`;

function rewardHtml(reward) {
  const { favor, ...rest } = reward;
  return `${Object.keys(rest).length ? bag(rest) : ''}${favor ? ` <span class="bag-item">${FAVOR_ICON} ${favor}</span>` : ''}`;
}

export function questsHtml(game) {
  const active = game.activeQuests();
  const doneCount = QUESTS.length - game.questsLeft();
  const items = active.length
    ? active
        .map((q) => {
          const pct = Math.round((q.current / q.target) * 100);
          return `<div class="quest ${q.done ? 'done' : ''}">
            <div class="quest-head"><b>${q.title}</b><span class="muted small">${fmtNum(q.current)} / ${fmtNum(q.target)}</span></div>
            <p>${q.text}</p>
            <div class="progress"><i style="width:${pct}%"></i></div>
            <div class="quest-foot"><span class="small">Recompensa: ${rewardHtml(q.reward)}</span>
              <button class="primary small" data-action="claim" data-id="${q.id}" ${q.done ? '' : 'disabled'}>${q.done ? 'Reclamar' : 'En curso'}</button></div>
          </div>`;
        })
        .join('')
    : '<p class="muted">¡Has completado todas las misiones! Tu nombre se cantará en los puertos de todo el archipiélago.</p>';
  return `<div class="modal-card">
    ${head('📋', 'Misiones', `${doneCount} de ${QUESTS.length} completadas`, 'objetivos')}
    ${tasksHtml(game)}
    <h4>Misiones</h4>
    <div class="quests">${items}</div>
  </div>`;
}

/** Los encargos de hoy: hasta tres tareas que cambian cada día (una ciudad que empieza tiene menos). */
function tasksHtml(game) {
  const tasks = game.dailyTasks();
  if (!tasks.length) return '';
  const reward = rewardHtml(game.taskReward());
  const all = tasks.every((t) => t.claimed);
  const now = new Date();
  const left = 24 - now.getUTCHours();
  const rows = tasks
    .map((t) => {
      const pct = Math.round((t.progress / t.need) * 100);
      return `<div class="quest task ${t.claimed ? 'claimed' : t.done ? 'done' : ''}">
        <div class="quest-head"><b>${resIcons(t.icon)} ${escapeHtml(t.text)}</b><span class="muted small">${fmtNum(t.progress)} / ${fmtNum(t.need)}</span></div>
        <div class="progress"><i style="width:${pct}%"></i></div>
        <div class="quest-foot"><span class="small">${reward}</span>
          <button class="primary small" data-action="claim-task" data-id="${t.id}" ${t.done && !t.claimed ? '' : 'disabled'}>${t.claimed ? '✔ Cobrado' : t.done ? 'Cobrar' : 'En curso'}</button></div>
      </div>`;
    })
    .join('');
  return `<h4>📜 Encargos de hoy <span class="muted small">· cambian en ${left} h</span></h4>
    <div class="quests">${rows}</div>
    <p class="muted small">${all ? '¡Has cumplido todos los de hoy! Mañana habrá más.' : `Cúmplelos todos y te llevas además ${rewardHtml(game.taskBonus())}.`}</p>`;
}

const medal = (n) => (n === 1 ? '🥇' : n === 2 ? '🥈' : n === 3 ? '🥉' : n);

const RANK_TABS = {
  semana: { name: '🏅 Semana', sub: 'la competición semanal: premios para los tres mejores de cada categoría' },
  players: { name: '🏛️ Imperios', sub: 'un punto por cada 100 recursos invertidos o en tropas vivas' },
  military: { name: '⚔️ Militar', sub: 'enemigos abatidos en combate (atacando y defendiendo)', key: 'kills', col: 'Bajas' },
  raiders: { name: '💰 Saqueo', sub: 'recursos saqueados a piratas, bárbaros y otros jugadores', key: 'loot', col: 'Botín' },
  alliances: { name: '🤝 Alianzas', sub: 'la suma de los puntos de sus miembros' },
  gestas: { name: '🌋 Gestas', sub: 'las gestas de la Liga: enemigos que solo caen si se lucha juntos' },
};

const FEAT_RESULT = { victoria: '🏆 Cayó', media: '⚔️ Huyó malherido', derrota: '💀 Resistió', dormido: '💤 Volvió a dormirse' };

/** Salón de las gestas: las que están en marcha, las últimas y los grandes héroes de la Liga. */
function featsHtml(feats) {
  if (!feats) return '<p class="muted">Cargando…</p>';
  const date = (t) => new Date(t).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  const active = feats.active
    .map(
      (f) => `<li><span>${f.icon} <b>${escapeHtml(f.enemy)}</b> en ${escapeHtml(f.name)}${f.me ? ' · <b>estás convocado</b>' : ''}</span>
        <span class="muted small">${f.stage === 'presagio' ? 'presagios' : 'en lucha'} · ${f.pledged}/${f.convoked} juramentos</span>
        <button class="ghost small" data-action="goto-feat" data-site="${escapeHtml(f.site)}" title="Ver en el mapa del mundo">🗺️</button></li>`,
    )
    .join('');
  const hall = feats.hall
    .map((h) => {
      const t = FEAT_THEMES[h.theme];
      const best = [h.top ? `⚡ ${escapeHtml(h.top)}` : '', h.heart ? `🦁 ${escapeHtml(h.heart)}` : '', h.navarch ? `⚓ ${escapeHtml(h.navarch)}` : '', h.relic ? `🏺 ${escapeHtml(h.relic)}` : ''].filter(Boolean).join(' · ');
      return `<li><span>${t?.icon ?? '🌋'} ${escapeHtml(t?.enemy ?? '')} en ${escapeHtml(h.siteName)} <span class="muted small">· ${date(h.t)} · ${h.players} imperios</span></span>
        <span class="small">${FEAT_RESULT[h.result] ?? ''}${best ? ` · ${best}` : ''}</span></li>`;
    })
    .join('');
  const heroes = feats.heroes
    .map((r, i) => `<li class="${r.me ? 'me' : ''}"><span>${medal(i + 1)} <button class="link" data-action="profile" data-name="${escapeHtml(r.name)}">${escapeHtml(r.name)}</button></span><b>${r.feats} ${r.feats === 1 ? 'gesta' : 'gestas'}${r.top ? ` · ⚡${r.top}` : ''}${r.heart ? ` · 🦁${r.heart}` : ''}</b></li>`)
    .join('');
  return `${active ? `<h4>En marcha</h4><ul class="mini-list hall">${active}</ul>` : '<p class="muted small">Ahora no hay ninguna gesta en marcha. Mira cuándo llega la próxima en el calendario 📅.</p>'}
    ${hall ? `<h4>🏛️ Salón de las gestas</h4><ul class="mini-list hall">${hall}</ul>` : ''}
    ${heroes ? `<h4>Héroes de la Liga</h4><ol class="mini-rank contest-list">${heroes}</ol>` : ''}
    <p class="muted small">⚡ Azote: quien más gloria ganó · 🦁 Corazón de león: quien más se esforzó · 🏺 quien ganó la disputa por la reliquia. <button class="link" data-guide="gestas">📖 Cómo funcionan las gestas</button></p>`;
}

function contestHtml(contest) {
  if (!contest) return '<p class="muted">La competición empieza enseguida.</p>';
  const left = Math.max(0, contest.end - Date.now());
  const days = Math.floor(left / 86_400_000);
  const hours = Math.floor((left % 86_400_000) / 3_600_000);
  const prize = (i) => bag(contest.prizes[i]);
  const cats = Object.entries(CONTEST_CATEGORIES)
    .map(([key, cat]) => {
      const c = contest.categories[key];
      const rows = c.top
        .map((r) => `<li class="${r.me ? 'me' : ''}"><span>${medal(r.rank)} ${r.me ? '⚜ ' : ''}<button class="link" data-action="profile" data-name="${escapeHtml(r.name)}">${escapeHtml(r.name)}</button></span><b>${fmtNum(r.score)}</b></li>`)
        .join('');
      const mine = c.me && c.me.rank > 10 ? `<li class="me"><span>${c.me.rank}. ⚜ Tú</span><b>${fmtNum(c.me.score)}</b></li>` : '';
      return `<div class="contest-cat">
        <h4>${cat.icon} ${cat.name} <span class="muted small">· ${cat.unit}</span></h4>
        ${rows ? `<ol class="mini-rank contest-list">${rows}${mine}</ol>` : '<p class="muted small">Nadie ha puntuado todavía. ¡Aún estás a tiempo!</p>'}
      </div>`;
    })
    .join('');
  const hall = contest.hall
    .map((h) => {
      const names = Object.entries(CONTEST_CATEGORIES)
        .map(([key, cat]) => (h.winners[key]?.[0] ? `${cat.icon} ${escapeHtml(h.winners[key][0].name)}` : null))
        .filter(Boolean)
        .join(' · ');
      return `<li><span>Semana ${h.n}</span><span>${names || 'Sin ganadores'}</span></li>`;
    })
    .join('');
  return `<div class="contest-head">
      <div><b>Semana ${contest.n}</b> · termina en ${days ? `${days} d ` : ''}${hours} h</div>
      <div class="small">🥇 ${prize(0)}</div><div class="small">🥈 ${prize(1)}</div><div class="small">🥉 ${prize(2)}</div>
    </div>
    <div class="contest-grid">${cats}</div>
    ${hall ? `<h4>🏛️ Salón de la fama</h4><ul class="mini-list hall">${hall}</ul>` : ''}`;
}

export function rankingHtml({ top, military = [], raiders = [], me, total, alliances = [], contest = null, feats = null }, tab = 'players') {
  const tabs = `<div class="tabs small-tabs">${Object.entries(RANK_TABS)
    .map(([id, t]) => `<button data-action="rank-tab" data-tab="${id}" class="${tab === id ? 'active' : ''}">${t.name}</button>`)
    .join('')}</div>`;
  const cat = RANK_TABS[tab] ?? RANK_TABS.players;
  let table;
  if (tab === 'semana') {
    table = contestHtml(contest);
  } else if (tab === 'gestas') {
    table = featsHtml(feats);
  } else if (tab === 'alliances') {
    const rows = alliances
      .map((a) => `<tr><td>${medal(a.rank)}</td><td>${escapeHtml(a.name)} <span class="tag">[${escapeHtml(a.tag)}]</span><div class="muted small">${a.members} ${a.members === 1 ? 'miembro' : 'miembros'}</div></td><td>${fmtNum(a.points)}</td></tr>`)
      .join('');
    table = rows
      ? `<table class="ranking"><thead><tr><th>#</th><th>Alianza</th><th>Puntos</th></tr></thead><tbody>${rows}</tbody></table>`
      : '<p class="muted">Todavía no hay alianzas.</p>';
  } else if (cat.key) {
    const list = tab === 'military' ? military : raiders;
    const rows = list
      .map(
        (r) => `<tr class="${r.me ? 'me' : ''}"><td>${medal(r.rank)}</td>
          <td>${r.me ? '⚜ ' : ''}<button class="link" data-action="profile" data-name="${escapeHtml(r.name)}">${escapeHtml(r.name)}</button>${r.tag ? ` <span class="tag">[${escapeHtml(r.tag)}]</span>` : ''}
            <div class="muted small">${escapeHtml(r.city)}</div></td>
          <td>${fmtNum(r[cat.key])}</td></tr>`,
      )
      .join('');
    const mine = me && !list.some((r) => r.me) ? `<p class="muted small">Tú: ${fmtNum(me[cat.key] ?? 0)}</p>` : '';
    table = rows
      ? `<table class="ranking"><thead><tr><th>#</th><th>Imperio</th><th>${cat.col}</th></tr></thead><tbody>${rows}</tbody></table>${mine}`
      : '<p class="muted">Todavía nadie ha entrado en combate.</p>';
  } else {
    const row = (r) => `<tr class="${r.me ? 'me' : ''}"><td>${medal(r.rank)}</td>
      <td>${r.me ? '⚜ ' : ''}<button class="link" data-action="profile" data-name="${escapeHtml(r.name)}">${escapeHtml(r.name)}</button>${r.tag ? ` <span class="tag">[${escapeHtml(r.tag)}]</span>` : ''}
        <div class="muted small">${escapeHtml(r.city)}${r.colonies ? ` · 🚩 ${r.colonies}` : ''}${r.coloso ? ` · 🗽 ${r.coloso}` : ''}</div></td>
      <td>${fmtNum(r.points)}</td>
      <td>${r.me ? '' : `<button class="ghost small" data-action="goto" data-island="${r.island}" title="Ver en el mapa">🗺️</button>`}</td></tr>`;
    const mine = me && !top.some((r) => r.me) ? row({ ...me, me: true }) : '';
    table = `<table class="ranking"><thead><tr><th>#</th><th>Imperio</th><th>Puntos</th><th></th></tr></thead><tbody>${top.map(row).join('')}${mine}</tbody></table>`;
  }
  return `<div class="modal-card narrow">
    ${head('🏆', 'Clasificación', `${fmtNum(total)} imperios · ${cat.sub}`, 'competicion')}
    ${tabs}${table}
  </div>`;
}
