import { NEWBIE_DAYS, NEWBIE_POINTS } from '../game/Game.js';
import {
  FAVOR_ICON,
  FAVOR_MAX,
  ACHIEVEMENTS,
  ANTI_BULLY,
  BLOCKADE,
  BOARD,
  BOARD_SECTIONS,
  CANCEL_REFUND,
  DEFENSE,
  WRECK,
  FLEET_COST,
  BUILDINGS,
  COUNTERS,
  COLONY,
  COLONY_COST,
  COLONY_RAID,
  COMBAT,
  CONTEST_CATEGORIES,
  CONTEST_DAYS,
  CONTEST_PRIZES,
  DIPLOMACY,
  EXPEDITION,
  FEAT_THEMES,
  FEATS,
  HERO,
  HERO_SKILLS,
  HORDE,
  ISLAND_TYPES,
  JOINT_MAX,
  LAND_UNITS,
  MERCENARIES,
  EXOTIC_MERC_RESEARCH,
  MERCENARY_HOURS,
  MERC_PRICE,
  MISSION_TYPES,
  OCCUPATION,
  POWERS,
  PROTECTION,
  PVP_RANGE,
  BASIC_RELIC_CHANCE,
  KRAKEN_RULES,
  RELIC_RARITY,
  RELIC_SLOTS,
  RELICS,
  RESEARCH,
  RESOURCES,
  REWARD_HOURS,
  SHIP_UNITS,
  SPY,
  SPY_TIERS,
  TOWN_HALL_GATE,
  UNIT_CLASSES,
  UNITS,
  VACATION,
  WONDER_LEVELS,
  WONDER_RESOURCES,
  WONDERS,
  WORLD_EVENT_HOURS,
  WORLD_EVENTS,
  MERCHANT_HOLD,
  ABANDON,
  CONSECRATION,
  GODS,
  godEffect,
} from '../game/data.js';
import { mercenaryCost, producerOutput, protectedAmount, storageCapacity } from '../game/rules.js';
import { bag, escapeHtml, fmtDec, fmtNum, glyphs, resIcons } from './format.js';

// Guía del juego: capítulos con sus temas, un índice a un lado y un buscador.
// Las tablas salen de los datos del juego (data.js y rules.js), así que no se
// quedan viejas cuando cambian las cifras. Desde un panel se abre un tema con
// un botón `data-action="guide" data-topic="…"` y, dentro de una ventana, con
// `data-guide="…"`.

// ── Piezas para escribir los temas ───────────────────────────────────────────

const pct = (x) => `${Math.round(x * 100)} %`;
/** Porcentaje con un decimal si hace falta: «0,5 %». */
const pct1 = (x) => `${String(Math.round(x * 1000) / 10).replace('.', ',')} %`;
const tip = (html) => `<p class="guide-tip">💡 ${html}</p>`;
const warn = (html) => `<p class="guide-warn">⚠️ ${html}</p>`;
const see = (id, text) => `<button type="button" class="link guide-link" data-guide="${id}">${text}</button>`;
const list = (items) => `<ul class="guide-points">${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;

function table(head, rows) {
  return `<div class="guide-table-wrap"><table class="guide-table">
    <thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

/** Requisitos legibles: «Cuartel 3 · Herrería 1». */
function needs(requires = {}) {
  const parts = Object.entries(requires).map(([id, n]) => `${(BUILDINGS[id] ?? RESEARCH[id])?.name ?? id} ${n}`);
  return `<span class="muted small">${parts.length ? parts.join(' · ') : '—'}</span>`;
}

const unitName = (id) => `${UNITS[id].icon} ${UNITS[id].name}${UNITS[id].elite ? ' ⭐' : ''}`;

// ── Tablas con los datos del juego ───────────────────────────────────────────

function buildingsTable() {
  return table(
    ['Edificio', 'Para qué sirve', 'Requisitos'],
    Object.values(BUILDINGS).map((b) => [`${resIcons(b.icon)} <b>${b.name}</b>`, b.description, needs(b.requires)]),
  );
}

/** Qué ayuntamiento hace falta para subir los demás edificios a cada tramo de niveles. */
function townHallTable() {
  const G = TOWN_HALL_GATE;
  const rows = [[`1 – ${G.free}`, 'Sin requisito']];
  for (let k = 1; k <= 4; k++) rows.push([`${G.free + (k - 1) * G.every + 1} – ${G.free + k * G.every}`, `Ayuntamiento ${G.need * k}`]);
  rows.push([`${G.free + 4 * G.every + 1} o más`, `${G.need} niveles más de ayuntamiento cada ${G.every}`]);
  return table(['Nivel del edificio', 'Hace falta'], rows);
}

function researchTable() {
  return table(
    ['Investigación', 'Efecto', 'Niveles', 'Requisitos'],
    Object.values(RESEARCH).map((r) => {
      const max = r.maxLevel ?? 10;
      const effect = max === 1 ? r.effect(1) : `${r.effect(1)} por nivel`;
      return [`${r.icon} <b>${r.name}</b>`, `${effect}<div class="muted small">${r.description}</div>`, max, needs(r.requires)];
    }),
  );
}

function landTable() {
  return table(
    ['Tropa', '⚔️', '❤️', 'Come', 'Plazas', 'Requisitos'],
    LAND_UNITS.filter((id) => !UNITS[id].merc).map((id) => {
      const u = UNITS[id];
      const keep = u.pay ? `${RESOURCES.comida.icon} ${u.upkeep}/h<div class="small">${RESOURCES.oro.icon} ${fmtDec(u.pay)}/h</div>` : `${RESOURCES.comida.icon} ${u.upkeep}/h`;
      return [`<b>${unitName(id)}</b><div class="muted small">${u.description}</div>`, u.atk, u.hp, keep, u.size ?? 1, needs(u.requires)];
    }),
  );
}

function shipTable() {
  return table(
    ['Barco', '⚔️', '❤️', '💨', 'Tropas', '📦 Carga', 'Requisitos'],
    SHIP_UNITS.map((id) => {
      const u = UNITS[id];
      return [`<b>${unitName(id)}</b><div class="muted small">${u.description}</div>`, u.atk, u.hp, `×${fmtDec(u.speed)}`, u.capacity, fmtNum(u.cargo), needs(u.requires)];
    }),
  );
}

function storageTable() {
  const rows = [0, 1, 3, 5, 8, 10, 15].map((n) => {
    const s = { buildings: { almacen: n }, research: {} };
    return [n ? `Nivel ${n}` : 'Sin almacén', fmtNum(storageCapacity(s))];
  });
  return table(['Almacén', 'Máximo de cada recurso'], rows);
}

function productionTable() {
  const ids = ['aserradero', 'cantera', 'granja', 'mina', 'fundicion', 'mercado'];
  const levels = [1, 5, 10, 15, 20];
  return table(
    ['Edificio', ...levels.map((n) => `Nv ${n}`)],
    ids.map((id) => [`${resIcons(BUILDINGS[id].icon)} ${BUILDINGS[id].name}`, ...levels.map((n) => `${fmtNum(producerOutput(id, n))}/h`)]),
  );
}

function missionsTable() {
  const rows = [
    ['explorar', 'Uno o más botes', 'Descubre qué hay en una isla. En una ciudad, la espía: cuantos más botes, más averiguan (y más fácil es que los vean).'],
    ['atacar', 'Tropas y barcos', 'Combate contra lo que haya y, si ganas, carga el botín que quepa en las bodegas.'],
    ['invadir', 'Tropas de tierra y barcos', `Como un ataque, pero si acabas con su ejército te quedas ocupando la ciudad (hasta ${OCCUPATION.hours} h).`],
    ['bloquear', 'Solo barcos de guerra', `Si vences a su flota, cierras su puerto (hasta ${BLOCKADE.hours} h).`],
    ['sabotaje', 'Botes', 'Queman parte de sus recursos o retrasan su obra… si no los pillan.'],
    ['transporte', 'Mercantes (o cualquier barco con bodega)', 'Lleva recursos a la ciudad de otro jugador.'],
    ['apoyo', 'Tropas y barcos', 'Defienden la ciudad de un aliado hasta que las retires.'],
    ['guarnicion', 'Tropas y barcos', 'Se quedan en una de tus colonias: la defienden y puedes zarpar desde allí.'],
    ['colonizar', 'Un mercante y los recursos de la colonia', 'Funda una colonia en una isla libre explorada.'],
    ['conquistar', 'Tropas, un mercante y los recursos', 'Asalta una ciudad bárbara y, si cae entera, la gobiernas.'],
    ['expedicion', 'Lo que quieras', 'Se adentra en el Mar de las Brumas: tesoros, barcos perdidos… o monstruos.'],
    ['recoger', 'Solo Kleptes', `Recoge el pecio que ha dejado una batalla en el mar frente a una isla, sea de quien sea. Se pueden mandar aunque aún no lo haya, detrás de tu ataque: si llegan y no hay nada, vuelven vacíos.`],
  ];
  return table(
    ['Misión', 'Qué mandas', 'Qué pasa'],
    rows.map(([id, what, text]) => [`${MISSION_TYPES[id].icon} <b>${MISSION_TYPES[id].name}</b>`, what, text]),
  );
}

function islandsTable() {
  const rows = [
    ['barbaros', 'Una guarnición que se rearma en unas horas y acumula botín. El blanco ideal para tus primeros ataques.'],
    ['piratas', 'Más gente, barcos corsarios y fortificación. Lleva catapultas para abrir brecha.'],
    ['ruinas', 'Un tesoro para el primero que llegue: basta con explorarlas. A veces esconden una reliquia.'],
    ['libre', 'Tierra deshabitada donde fundar una colonia que produce un recurso.'],
    ['kraken', `Una isla con un golfo de aguas negras y las ruinas de una ciudad hundida, donde viven los tritones, las sirenas y sus hipocampos (que luchan con ventaja en su guarida; una barrera de coral frena a los barcos que entran, como una cadena del puerto). El único Kraken de los mares despierta a veces en una de ellas (ver ${see('archipielago', 'el Kraken')}).`],
    ['brumas', 'El Mar de las Brumas: solo se va de expedición.'],
    ['ciudadela', 'Ciudades bárbaras amuralladas de los continentes: mucho botín, y se pueden conquistar.'],
    ['continente', 'Tierras grandes entre sectores, con ciudades bárbaras, valles para colonizar y una maravilla.'],
    ['jugador', 'La ciudad de otro jugador. Si lleva una semana sin entrar sale como inactivo (💤).'],
    ['macedonia', `La ciudad de un jugador que lleva más de ${ABANDON.abandonDays} días sin entrar: la ocupan los macedonios, con un gran ejército (falange y hetairos incluidos), muralla y mucho botín. Se rearma con el tiempo y no se puede conquistar. Y cada 2 o 3 días <b>sale a atacar</b>: primero a quien la haya atacado, y si no, a algún jugador de cerca. Se les ve venir y, si los rechazas, dejan un premio.`],
  ];
  return table(
    ['Isla', 'Qué hay'],
    rows.map(([id, text]) => [`${ISLAND_TYPES[id].icon} <b>${ISLAND_TYPES[id].name}</b>`, text]),
  );
}

function godsTable() {
  return table(
    ['Dios', 'Bendice', 'Qué hace'],
    Object.entries(GODS).map(([id, g]) => [`${g.icon} <b>${g.name}</b><div class="muted small">${g.title}</div>`, `${POWERS[g.power].icon} ${POWERS[g.power].name}`, `${g.text}<div class="small">▲ ${godEffect(id).up}<br />▼ ${godEffect(id).down}</div>`]),
  );
}

function powersTable() {
  return table(
    ['Poder', 'Templo', 'Favor', 'Efecto'],
    Object.values(POWERS).map((p) => [`${p.icon} <b>${p.name}</b>`, `Nv ${p.templo ?? 1}`, `${FAVOR_ICON} ${p.cost}`, p.description]),
  );
}

function relicsTable() {
  return table(
    ['Reliquia', 'Rareza', 'Efecto', 'Se vende por'],
    Object.values(RELICS).map((r) => {
      const rar = RELIC_RARITY[r.rarity];
      const only = r.source ? ` <span class="muted small">(solo en ${FEAT_THEMES[r.source]?.name ?? 'una gesta'})</span>` : '';
      return [`${r.icon} <b>${r.name}</b>`, `<span class="guide-rarity" style="--rar:${rar.color}">${rar.name}</span>`, `${r.text}${only}`, `${RESOURCES.oro.icon} ${fmtNum(rar.sell)}`];
    }),
  );
}

/** La coraza: qué parte del daño pasa según los imperios efectivos. */
function featCoopTable() {
  const num = (x) => String(x).replace('.', ',');
  return table(
    ['Imperios efectivos', 'Daño que atraviesa la coraza'],
    FEATS.coop.map(([n, k], i) => [`${i === 0 ? 'hasta ' : ''}${num(n)}`, k ? `<b>${pct(k)}</b>` : 'nada']),
  );
}

/** Las fases de cada gesta: dónde se lucha, contra qué y cuánta gloria da. */
function featPhasesTable(th) {
  return [th]
    .map((th) =>
      table(
        ['Fase', 'Enemigo', 'Cómo', 'Gloria'],
        th.phases.map((p, i) => [`${i + 1}. <b>${p.name}</b>`, unitName(p.unit), p.text, p.glory ? fmtNum(p.glory) : 'por oleada']),
      ),
    )
    .join('');
}

function eventsTable() {
  return table(
    ['Temporada', 'Efecto'],
    Object.values(WORLD_EVENTS).map((e) => [`${resIcons(e.icon)} <b>${e.name}</b>`, e.text]),
  );
}

function wondersTable() {
  const top = WONDER_LEVELS.length;
  return table(
    ['Maravilla', 'Efecto en todo tu imperio'],
    Object.values(WONDERS).map((w) => [`${w.icon} <b>${w.name}</b>`, `${w.text(1)} por nivel <span class="muted small">(${w.text(top)} al nivel ${top})</span>`]),
  );
}

function heroTable() {
  return table(
    ['Habilidad', 'Por cada punto'],
    Object.values(HERO_SKILLS).map((s) => [`${s.icon} <b>${s.name}</b>`, s.text(1)]),
  );
}

function mercsTable(exotic = false) {
  return table(
    ['Compañía', 'Taberna', 'Tropa', 'Cuántos vienen', 'Precio al empezar'],
    Object.values(MERCENARIES)
      .filter((m) => !!m.exotic === exotic)
      .map((m) => [`${glyphs(m.icon)} <b>${m.name}</b>`, `Nv ${m.taberna}`, unitName(m.unit), `${fmtDec(m.base)} y ${fmtDec(m.per)} más por cada nivel más de taberna`, bag(mercenaryCost(m, m.base))]),
  );
}

/** Los mercenarios extranjeros: de dónde vienen y cómo luchan. */
function exoticTable() {
  return table(
    ['Tropa', 'De', '⚔️', '❤️', 'Clase', 'Plazas'],
    LAND_UNITS.filter((id) => UNITS[id].merc).map((id) => {
      const u = UNITS[id];
      return [`<b>${unitName(id)}</b><div class="muted small">${u.description}</div>`, u.origin, u.atk, u.hp, UNIT_CLASSES[u.cls]?.name ?? '', u.size ?? 1];
    }),
  );
}

function contestTable() {
  return table(
    ['Categoría', 'Qué cuenta'],
    Object.values(CONTEST_CATEGORIES).map((c) => [`${c.icon} <b>${c.name}</b>`, c.unit]),
  );
}

function achievementsList() {
  return `<ul class="guide-chips">${ACHIEVEMENTS.map((a) => `<li>${a.icon} <b>${a.name}</b><span class="muted small">${a.text}</span></li>`).join('')}</ul>`;
}

// ── Los temas ────────────────────────────────────────────────────────────────

const TOPICS = {
  inicio: {
    icon: '🚀',
    title: 'Primeros pasos',
    body: () => `<p>Gobiernas una ciudad en una isla de un archipiélago que comparten todos los jugadores. Tu isla <b>produce recursos sin parar</b>, también con el juego cerrado, y tú decides en qué gastarlos: mejorar edificios, investigar, entrenar tropas y botar barcos.</p>
      <p>El juego <b>no tiene final</b> ni condición de victoria: tu imperio crece mientras quieras jugar. Cada semana hay una ${see('competicion', 'competición')} con premios, y la clasificación premia todo lo que inviertes.</p>
      <h5>Un buen comienzo</h5>
      <ol class="guide-steps">
        <li><b>Sube los productores</b>: aserradero, cantera y granja. Son la base de todo.</li>
        <li><b>Construye el almacén</b> antes de que se llene: lo que no cabe se pierde.</li>
        <li><b>Ayuntamiento 2</b> desbloquea la academia, el cuartel, el puerto y la mina de cristal.</li>
        <li><b>Investiga</b> las mejoras de producción y, con el puerto, manda un <b>bote</b> a explorar las islas cercanas.</li>
        <li>Entrena algo de <b>milicia con lanza</b>, súbela a un mercante y saquea un campamento bárbaro 🪓.</li>
        <li>Antes del <b>ayuntamiento 3</b> prepara defensas: a partir de ahí llegan ${see('defensa', 'piratas')}.</li>
      </ol>
      ${tip('Sigue las <b>misiones</b> 📋: marcan el camino y cada una da una recompensa. Si te pierdes, vuelve aquí con la tecla <b>?</b>.')}`,
  },
  pantalla: {
    icon: '🖥️',
    title: 'La pantalla',
    body: () => `${list([
      '<b>Arriba</b>: tus recursos (pasa el ratón por encima para ver de dónde sale cada uno y cuánto ganas o pierdes por hora), la temporada del archipiélago, el favor de los dioses y los botones de cada ventana. Mientras el Kraken está despierto sale además su icono 🐙: púlsalo para ver en el chat dónde lo han visto.',
      '<b>A la izquierda</b>: tus edificios o, en el mapa, las islas que conoces. Pulsa uno para abrir su panel.',
      '<b>A la derecha</b>: el panel de lo que hayas elegido (mejorar, entrenar, mandar flotas…).',
      '<b>Abajo</b>: lo que está en marcha —obras, investigaciones, reclutas y flotas— con su cuenta atrás.',
      '<b>Avisos</b>: un recuadro rojo arriba cuando vienen piratas, una flota enemiga o una horda, o cuando te bloquean o te ocupan. Púlsalo para ir a defenderte.',
      '<b>El mapa</b> (tecla <b>M</b>): el archipiélago alrededor de tu isla, con las flotas navegando. Si te alejas mucho, los campamentos, fortalezas, ciudades y fosas del Kraken se ven con su icono, y al acercarte vuelven a verse enteros. El 🌍 <b>mapa del mundo</b> enseña todo, con las ciudades coloreadas según vuestra relación.',
    ])}
      ${tip(`En ${see('atajos', 'Cámara y atajos')} tienes todas las teclas.`)}`,
  },
  objetivos: {
    icon: '📋',
    title: 'Misiones, encargos y regalos',
    body: () => `${list([
      '<b>Misiones</b> 📋: objetivos en orden, unos pocos a la vez. Al cumplirlos, reclama la recompensa.',
      '<b>Encargos diarios</b>: cada día tocan hasta tres tareas adaptadas a tu ciudad (construir, entrenar, saquear, comerciar…). Si las cumples todas hay un premio extra.',
      '<b>Regalo diario</b> 🎁: entra cada día para recogerlo. Cuantos más días seguidos, mejor (el séptimo es el bueno), y crece con el nivel del ayuntamiento. Si te saltas un día, la racha vuelve a empezar.',
      `<b>Logros</b>: se ganan solos y salen en tu ${see('perfil', 'perfil')}.`,
    ])}
      ${tip(`Las recompensas de las misiones y los encargos crecen con tu ciudad: valen al menos ${String(REWARD_HOURS.quest).replace('.', ',')} h de lo que produces (cada encargo, ${REWARD_HOURS.task} h, y cumplirlos todos, ${REWARD_HOURS.taskBonus} h más).`)}`,
  },

  recursos: {
    icon: '🪵',
    title: 'Recursos, almacén y comida',
    body: () => `<p>Hay seis recursos: ${Object.values(RESOURCES)
      .map((r) => `${r.icon} ${r.name.toLowerCase()}`)
      .join(', ')}. La isla da por sí sola un poco de madera, piedra y comida; los <b>edificios productores</b> dan mucho más, y cada nivel rinde algo más que el anterior:</p>
      ${productionTable()}
      <p>A eso se suman las ${see('investigacion', 'investigaciones')} (+5 % por nivel; Comercio, +2,5 % de oro), tus ${see('colonias', 'colonias')}, el Coloso (+5 % de todo por nivel), las ${see('eventos', 'temporadas')} y algunas ${see('reliquias', 'reliquias')}.</p>
      <h5>El almacén</h5>
      <p>Cada recurso tiene un <b>máximo</b>: lo que se produce con el almacén lleno se pierde. Logística sube el máximo un 10 % por nivel.</p>
      <p>De cada recurso, <b>${fmtNum(protectedAmount())}</b> están siempre a salvo: nadie los puede robar ni quemar (ni piratas, ni saqueadores, ni saboteadores). Lo demás se lo puede llevar quien te venza, por grande que sea tu almacén: lo que no gastes, defiéndelo.</p>
      ${storageTable()}
      <h5>La comida</h5>
      <p>Las tropas y los barcos <b>comen</b> cada hora, estén en casa o en el mar. Si la comida llega a cero hay <b>hambruna</b>: el resto de la producción cae a la mitad. La taberna reduce lo que comen (−4 % por nivel, hasta −40 %). Casi todas, además, cobran una ${see('unidades', 'paga en oro')} (la milicia no; la élite, más).</p>
      ${tip('La barra de arriba ya descuenta lo que comen y cobran tus tropas: si una cifra sale en rojo, ese recurso está bajando.')}`,
  },
  trabajadores: {
    icon: '👷',
    title: 'Trabajadores e impuestos',
    body: () => `<p>En el aserradero, la cantera, la granja, la mina y la fundición eliges qué parte de los trabajadores <b>produce</b> (de 10 en 10 %). Los demás se dedican a comerciar y pagan <b>impuestos en oro</b>: la mitad de lo que valdría lo que dejan de producir.</p>
      ${tip('Útil cuando un recurso se te acumula con el almacén lleno, o cuando te falta oro para la paga de la élite o para investigar.')}`,
  },
  edificios: {
    icon: '🏛️',
    title: 'Edificios',
    body: () => `<p>Solo se construye <b>una obra a la vez</b>. El ayuntamiento acelera las obras un 10 % por nivel y Arquitectura otro 4 % por nivel. Si cancelas una obra recuperas el ${pct(CANCEL_REFUND)} de lo que costó. Cada edificio pide otros (o investigaciones) para poder construirse:</p>
      ${buildingsTable()}
      <h5>El ayuntamiento manda</h5>
      <p>Además de desbloquear edificios, el ayuntamiento marca hasta dónde puedes subir los demás: hasta el nivel ${TOWN_HALL_GATE.free} no pide nada, y a partir de ahí hace falta tenerlo a cierto nivel.</p>
      ${townHallTable()}
      <p class="muted small">Al subir de nivel ganan detalle: enlosado y cipreses (nivel 5), pebeteros y estatua (10) y remate dorado con estandartes (15). El Coloso llega como mucho al nivel 10: cada nivel suma producción, y los niveles 5 y 10 se anuncian a todo el archipiélago.</p>`,
  },
  investigacion: {
    icon: '📚',
    title: 'Investigaciones',
    body: () => `<p>La <b>academia</b> investiga de una en una (cada nivel de academia la acelera un 10 %) y cada nivel cuesta bastante más que el anterior. Algunas tienen un solo nivel y desbloquean unidades:</p>
      ${researchTable()}`,
  },
  comercio: {
    icon: '⚖️',
    title: 'Mercado y comercio',
    body: () => `${list([
      '<b>Cambiar en el mercado</b>: cambias un recurso por otro al momento. Cada recurso vale distinto (el oro y el cristal valen más) y el mercader se queda una comisión: empiezas recibiendo una cuarta parte de lo justo; cada nivel de mercado mejora el cambio un 2 % y cada nivel de Comercio un 0,5 %, hasta el 60 %. La Gran feria lo mejora otro 15 %. <b>Comprar oro</b>, que escasea, sale a la mitad: como mucho, un 30 %. Con otros jugadores no hay impuestos.',
      `<b>Ofertas entre jugadores</b>: en el mercado publicas qué das y qué pides (hasta 5 ofertas, que caducan a los 3 días). Lo que ofreces queda apartado hasta que alguien acepta o la retiras, y también los <b>mercantes</b> que lo llevarán (uno por cada ${fmtNum(UNITS.mercante.cargo)} de carga, hasta ${fmtNum(UNITS.mercante.cargo + MERCHANT_HOLD.per * MERCHANT_HOLD.levels)} con <b>Bodegas ampliadas</b>).`,
      '<b>Al aceptar un trato</b>, cada uno manda lo suyo en sus mercantes, como en un transporte: los recursos llegan cuando atracan los barcos, y los mercantes no se pueden usar hasta que vuelven a casa. Estos convoyes no ocupan flota en el mar y no se pueden retirar.',
      '<b>Transportes</b>: manda mercantes con recursos a la ciudad de cualquier jugador. Si no eliges barcos, salen los que hagan falta.',
      `<b>Mercader ambulante</b>: de vez en cuando atraca uno que compra lo que te sobra y paga mejor que el mercado (ver ${see('visitantes', 'Visitantes')}).`,
    ])}
      ${warn('Con el puerto bloqueado u ocupado no puedes cambiar en el mercado, publicar ni aceptar ofertas, ni recibir transportes.')}`,
  },

  unidades: {
    icon: '🛡️',
    title: 'Tropas y barcos',
    body: () => `<p>El <b>cuartel</b> entrena tropas de tierra y el <b>puerto</b> bota barcos. Los barcos de guerra piden además el <b>astillero</b> (cada uno, su nivel), que también los construye más rápido. Para ir a otra isla, las tropas viajan <b>dentro de los barcos</b>: cada barco tiene plazas y cada tropa ocupa las suyas.</p>
      <h5>Tropas de tierra</h5>
      ${landTable()}
      <h5>Barcos</h5>
      ${shipTable()}
      <p><b>${RESOURCES.oro.icon} Paga</b>: las tropas y los barcos, además de comer, cobran una <b>paga en oro</b> cada hora, estén en casa o en el mar. La <b>milicia</b> (Milicia con lanza y Hondero miliciano) no cobra, pero come el doble. Si el oro se acaba, desertan los que más cobran hasta que la paga cuadre.</p>
      <p><b>⭐ Tropas de élite</b>: mucho más fuertes, pero cobran bastante más. Se desbloquean con <b>Táctica militar</b>. La caballería pide <b>Equitación 2</b> y los elefantes, la <b>Doma de elefantes</b> (que se investiga con Equitación 4).</p>
      ${tip('Los mercantes no combaten, pero llevan muchas tropas y mucho botín. Los botes son rápidos y solo sirven para explorar, espiar y sabotear.')}
      <h5>${UNITS.kleptes.icon} Kleptes y pecios</h5>
      <p>Cada batalla en el mar deja frente a la isla un <b>pecio</b> con el ${pct(WRECK.share)} de lo que costaban los barcos hundidos, de los dos bandos. Flota ${WRECK.hours} h y lo puede recoger <b>cualquiera</b> que mande <b>Kleptes</b> (barcos de rescate que no combaten ni llevan tropas), también quien no luchó. En el mapa, la isla lleva «🪝 Pecio». Quien llega antes se lo lleva.</p>
      ${tip('Manda tus Kleptes a la vez que tu ataque, con una marcha algo más lenta, para que lleguen justo después de la batalla: si se adelantan y aún no hay pecio, vuelven vacíos.')}`,
  },
  combate: {
    icon: '⚔️',
    title: 'Cómo se combate',
    body: () => `<p>Los ataques por mar van en <b>dos fases</b>:</p>
      <ol class="guide-steps">
        <li><b>Batalla naval</b>: tus barcos de guerra contra los suyos. Si su flota sigue a flote, no puedes desembarcar y vuelves con lo que quede. Si se hunden barcos y tus tropas ya no caben en los que quedan, las que sobran <b>se ahogan</b>.</li>
        <li><b>Desembarco</b>: con el mar libre, tus tropas de tierra luchan contra las suyas, con su muralla y sus torres, y tus barcos de guerra bombardean la costa con una cuarta parte de su ataque. <b>Sin tropas de tierra no se puede saquear.</b></li>
      </ol>
      <p>Cada batalla dura como mucho <b>6 asaltos</b>. En cada uno, los dos bandos disparan a la vez. Las unidades sin ataque (mercantes, botes) solo reciben daño cuando ya no queda nadie que las proteja. Si tras el sexto asalto siguen los dos en pie, nadie gana y el atacante se retira.</p>
      <h5>Vanguardia y retaguardia</h5>
      <p>Los de <b>distancia</b> (honderos, arqueros) y las <b>catapultas</b> forman en la <b>retaguardia</b>; los demás, en la <b>vanguardia</b>. El enemigo golpea sobre todo a la vanguardia: a la retaguardia solo le llega una parte mientras su vanguardia aguante, y más cuanto menos vanguardia tenga. Lo que sobra al caer una línea pasa a la otra. Un muro de hoplitas protege a tus arqueros; un ejército solo de arqueros cae enseguida.</p>
      <h5>El primer asalto</h5>
      <p>Al empezar, antes que nadie, los de distancia sueltan el ${Math.round(COMBAT.volley * 100)} % de su disparo y la caballería el ${Math.round(COMBAT.volley * 100)} % de su embestida. Lo que caiga ahí ya no responde. Luego chocan todos, con lo que les quedaba. En ese asalto la <b>caballería carga</b> con +${Math.round(COMBAT.charge * 100)} % de ataque, salvo contra las lanzas, que frenan la carga.</p>
      <h5>Ventajas entre clases</h5>
      ${table(
        ['Clase', 'Tropas', 'Fuerte contra'],
        Object.entries(UNIT_CLASSES)
          .filter(([k]) => Object.values(UNITS).some((u) => u.cls === k && !u.npc))
          .map(([k, c]) => [
            `${c.icon} <b>${c.name}</b>`,
            Object.values(UNITS).filter((u) => u.cls === k && !u.npc).map((u) => `${u.icon} ${u.name}`).join(', '),
            Object.entries(COUNTERS[k] ?? {}).map(([t, b]) => `${UNIT_CLASSES[t].icon} ${UNIT_CLASSES[t].name} (+${Math.round(b * 100)} %)`).join(', ') || '—',
          ]),
      )}
      <p>Los bárbaros, los piratas, los tritones y los inmortales son infantería; los berserkers, la élite de los bárbaros, son espadas (cuidado con tus lanzas); los arqueros bárbaros y las sirenas, distancia; y los monstruos (el Kraken, las cabezas de Tifón y de la Hidra) no tienen clase. En los informes verás la ventaja que más pesó de cada bando.</p>
      <h5>Qué te hace más fuerte</h5>
      ${table(
        ['Mejora', 'Efecto'],
        [
          [`${RESEARCH.herreria.icon} ${RESEARCH.herreria.name} (investigación)`, '+5 % de ataque por nivel'],
          [`${BUILDINGS.forja.icon} ${BUILDINGS.forja.name}`, '+3 % de ataque por nivel'],
          [`${RESEARCH.armaduras.icon} ${RESEARCH.armaduras.name} (investigación)`, '+5 % de vida por nivel'],
          [`${RESEARCH.tactica.icon} ${RESEARCH.tactica.name} (investigación)`, '+3 % de vida por nivel'],
          ['🏰 Muralla (al defender)', `+${pct(DEFENSE.wallHp)} de vida, para un ${pct(DEFENSE.wallAbsorb)} del ataque de los que desembarcan (hasta un ${pct(DEFENSE.wallAbsorbMax)}) y ${DEFENSE.towers} de daño de sus torres por nivel`],
          ['👁️ Torre de vigía (al defender)', `+${pct(DEFENSE.watch)} de ataque y vida a tus honderos y arqueros por nivel (hasta un ${pct(DEFENSE.watchMax)})`],
          ['🪔 Faro (al defender)', '+4 % de vida de tus barcos por nivel'],
          [`${RESEARCH.fosos.icon} ${RESEARCH.fosos.name} (investigación, al defender)`, `El ${pct(DEFENSE.traps)} por nivel de los que desembarcan cae antes de luchar`],
          [`${RESEARCH.cadena.icon} ${RESEARCH.cadena.name} (investigación, al defender)`, `−${pct(DEFENSE.chain)} de ataque por nivel a los barcos que atacan tu ciudad`],
          [`${POWERS.rayo.icon} ${POWERS.rayo.name} (${see('templo', 'poder del templo')})`, POWERS.rayo.description],
          ['☄️ Catapultas (al atacar)', 'Cada una resta un 6 % de vida a la muralla o fortificación enemiga (en ciudades e islas; las torres siguen disparando)'],
          [`🎖️ ${see('almirante', 'Almirante')}, 🏺 ${see('reliquias', 'reliquias')} y ${see('continentes', 'maravillas')}`, 'Más ataque, vida, carga o velocidad'],
        ],
      )}
      ${tip('Antes de atacar conviene espiar y pulsar <b>🎲 Simular el combate</b> en el panel de la isla: usa lo que vieron tus espías (muralla, torre, faro, refuerzos y mejoras; lo que no vieron cuenta como nada), tus mejoras y el almirante si lo llevas. En los informes 📜 puedes ver la repetición de cada batalla y compartirla en el chat.')}`,
  },
  defensa: {
    icon: '🏴‍☠️',
    title: 'Defender tu ciudad',
    body: () => `<p>Cuando te atacan defienden todas tus tropas y barcos <b>que estén en casa</b>, las tropas de apoyo de tus aliados, la muralla y sus torres. Tu flota es la primera línea: si vence a la suya, no llegan a desembarcar.</p>
      <h5>Piratas</h5>
      <p>Desde el <b>ayuntamiento 3</b> llegan piratas unas <b>dos veces por semana</b> (cada 3 o 4 días), cada vez más fuertes. Los ves venir unos minutos antes (aviso arriba y su flota en el mapa). Si te vencen, se llevan parte de lo que no esconde el almacén; si los rechazas, te dejan su botín.</p>
      <h5>Cómo prepararte</h5>
      ${list([
        'Ten en casa tropas que aguanten (hoplitas, espartanos) y algunos barcos de guerra.',
        'Sube la <b>muralla</b>, la <b>torre de vigía</b> y el <b>faro</b>, e investiga los <b>fosos</b> y la <b>cadena del puerto</b>.',
        `Si no puedes con ellos, esconde tus tropas en el <b>refugio</b> (investigación ${RESEARCH.refugio.icon} ${RESEARCH.refugio.name}, ${DEFENSE.shelter} plazas en el nivel 1 y ${DEFENSE.shelterStep} más por nivel; desde el cuartel): no defienden, pero tampoco mueren.`,
        `Invoca la <b>Égida</b> (+50 % de vida a los defensores durante 3 h) (ver ${see('templo', 'Templo')}).`,
        `Pide <b>tropas de apoyo</b> a tu ${see('alianzas', 'alianza')} o contrata ${see('mercenarios', 'mercenarios')}.`,
        `Gasta lo que te sobra: solo ${fmtNum(protectedAmount())} de cada recurso están a salvo, y lo demás se lo puede llevar quien te venza.`,
      ])}
      <p>Mientras tengas menos de <b>${fmtNum(NEWBIE_POINTS)} puntos</b>, y como mucho tus primeros <b>${NEWBIE_DAYS} días</b>, tienes <b>protección de novato</b>: ningún jugador te puede atacar (los piratas, sí). Después, nadie te puede atacar si tienes menos del ${pct(PROTECTION.weakRatio)} de sus puntos (ni siquiera en guerra), salvo si le atacaste tú antes.</p>
      ${tip(`Si te bloquean el puerto o te ocupan la ciudad, mira ${see('invasiones', 'Invasiones y ocupación')}.`)}`,
  },
  almirante: {
    icon: '🎖️',
    title: 'El almirante',
    body: () => `<p>Un héroe que se contrata en el <b>ayuntamiento</b> (desde el nivel ${HERO.requires.ayuntamiento}, por ${bag(HERO.cost)}). Puede acompañar a una de tus flotas (marca la casilla al mandarla) o quedarse en casa defendiendo.</p>
      <p>Gana experiencia con los enemigos que abate y llega hasta el nivel ${HERO.maxLevel}. Con cada nivel te da un punto para una habilidad:</p>
      ${heroTable()}
      <p>Si te arrepientes de cómo los repartiste, en el ayuntamiento puedes <b>repartirlos de nuevo</b> por ${bag(HERO.resetCost)}: olvida todas sus habilidades y te devuelve los puntos (con él en casa).</p>
      ${warn(`Si su flota cae, o pierdes una defensa con él en casa, vuelve herido y tarda ${HERO.woundHours} h en recuperarse.`)}`,
  },
  mercenarios: {
    icon: '🗡️',
    title: 'Mercenarios',
    body: () => `<p>En la <b>taberna</b> se contratan compañías de mercenarios durante ${MERCENARY_HOURS} h. Al principio solo vienen milicianos; al subir la taberna llegan compañías mejores, hasta la élite, y de cada una vienen más soldados. Cada compañía se puede contratar una vez al día:</p>
      ${mercsTable()}
      <p>Y con las <b>${RESEARCH[EXOTIC_MERC_RESEARCH].name}</b> investigadas llegan también <b>mercenarios extranjeros</b> (desde la taberna ${Math.min(...Object.values(MERCENARIES).filter((m) => m.exotic).map((m) => m.taberna))}): guerreros de los pueblos que convivían con los griegos, que no se pueden entrenar en el cuartel. Solo se contratan aquí:</p>
      ${mercsTable(true)}
      ${exoticTable()}
      <p>Cada soldado cobra lo que cuesta entrenarlo, en oro y en el recurso de su compañía; la élite (desde la taberna ${MERC_PRICE.eliteFrom}), un ${Math.round((MERC_PRICE.elite - 1) * 100)} % más. Y cuanto más grande es la compañía, más pide cada uno: un ${Math.round(MERC_PRICE.crowd * 100)} % por cada soldado de más, hasta el doble.</p>
      <p>Pasado el plazo se marchan los que sigan vivos. A veces llegan también <b>mercenarios de paso</b> al puerto que se quedan para siempre a cambio de oro.</p>
      ${tip('Son perfectos para una defensa urgente o un ataque puntual sin cargar con su comida para siempre.')}`,
  },

  flotas: {
    icon: '⛵',
    title: 'Flotas y misiones',
    body: () => `<p>Pulsa una isla (en el mapa, tecla <b>M</b>, o en la lista de la izquierda), elige qué unidades mandas y la misión:</p>
      ${missionsTable()}
      <h5>Viajes</h5>
      ${list([
        'La flota va a la velocidad de su <b>barco más lento</b>. Navegación (+5 % por nivel) y el faro (+4 %) la aceleran, y además el almirante, las reliquias y el Templo de Poseidón. El poder <b>Viento favorable</b> dura hora y media: ahorra media travesía a las flotas que ya navegan, y las que zarpan mientras dura van y vuelven al doble de rápido.',
        'El <b>puerto</b> limita cuántas flotas tienes en el mar a la vez: una por nivel.',
        `<b>Provisiones</b>: zarpar cuesta comida de travesía, ${FLEET_COST.ship} por barco y ${String(FLEET_COST.seat).replace('.', ',')} por plaza de tropas a bordo cada ${FLEET_COST.per} leguas (ida y vuelta). Explorar con botes es gratis.`,
        '<b>Marcha</b>: al mandar la flota puedes ir más despacio (hasta la mitad de velocidad) para llegar a la hora que quieras: se gasta menos comida y la vuelta va igual de despacio. Abajo ves a qué hora llegará.',
        'Puedes <b>retirar</b> una flota que aún no ha llegado: deshace lo andado (salvo los convoyes de un trato del mercado). Las tropas de apoyo, los bloqueos y las ocupaciones se retiran cuando quieras.',
        'Las islas que no conoces hay que <b>explorarlas</b> primero con un bote.',
      ])}
      ${tip('Si no eliges unidades, explorar manda un bote, y un transporte, los mercantes que hagan falta para la carga.')}`,
  },
  archipielago: {
    icon: '🗺️',
    title: 'El archipiélago',
    body: () => `<p>Cada jugador nuevo abre un <b>sector</b> con su isla y una docena de islas neutrales alrededor. Entre los sectores hay ${see('continentes', 'continentes')}.</p>
      <p>🌐 <b>El mapa da la vuelta</b>: lo que sale por un borde entra por el de enfrente, así que nadie queda en una esquina, lejos de todo. Las distancias, los viajes y el mapa del mundo cuentan siempre el camino más corto, también cruzando la costura (que cae siempre en mar abierto).</p>
      ${islandsTable()}
      <p>Los campamentos, las fortalezas y las ciudades bárbaras <b>se rearman con el tiempo</b> y van acumulando botín. Solo te lo llevas si acabas con toda su guarnición; si no queda nadie, la isla queda arrasada: <b>se están reconstruyendo</b> y nadie puede atacarla hasta que se rearman del todo. Lo que tienen solo lo sabes por tu último bote explorador (o tu último ataque): envía otro para ver cómo están ahora.</p>
      <p>📈 Todas ellas (salvo el propio Kraken) <b>crecen con tu ciudad</b>: cuantos más puntos tienes (todo lo que has invertido, en edificios, investigaciones o tropas), más guerreros y más botín ves en ellas, así que siempre merece la pena saquearlas. Cada jugador las ve a su medida; si alguien las arrasa, quedan arrasadas para todos. Al rearmarse vuelven con la mitad de su botín.</p>
      <h5>🐙 El Kraken</h5>
      ${list([
        'Solo hay <b>un Kraken</b> en todos los mares. Despierta en una de las fosas que no estén arrasadas, y nadie sabe cuándo ni en cuál: en el chat se avisa, resaltado, con unas <b>coordenadas aproximadas</b> (pulsa en ellas para verlas en el mapa), y mientras siga despierto sale su icono 🐙 arriba.',
        'Para saber si está en una fosa, envía un bote explorador. Si en unas horas nadie lo derrota, <b>se sumerge</b> y al rato asoma en otra fosa.',
        `Quien lo derrota tiene un <b>${Math.round(KRAKEN_RULES.relicChance * 100)} %</b> de encontrar una ${see('reliquias', 'reliquia épica')} entre sus restos. Después vuelve a dormir en las profundidades… y <b>despierta más fuerte</b>: cada vez que cae sube un nivel, con un ${Math.round(KRAKEN_RULES.growth * 100)} % más de ataque y de vida que al principio.`,
      ])}
      <h5>📍 Coordenadas</h5>
      <p>El mapa del mundo está dividido en casillas: cada una tiene sus coordenadas <b>[x:y]</b>, con [50:50] en el centro del archipiélago. Las ves en la ficha de cada isla y al pasar por el mapa, y puedes ir a unas concretas con la casilla «Ir». Si escribes unas coordenadas en el chat, los demás pueden pulsarlas para verlas en el mapa.</p>`,
  },
  expediciones: {
    icon: '🧭',
    title: 'Expediciones',
    body: () => `<p>Con <b>Navegación 4</b> puedes mandar flotas al <b>Mar de las Brumas</b> 🌫️. Solo puedes tener <b>una expedición a la vez</b>, la flota pasa ${EXPEDITION.stayHours} h explorando la niebla antes de volver, y solo trae lo que <b>cabe en su bodega</b>. Lo que puede pasar:</p>
      ${table(
        ['Suceso', 'Probabilidad'],
        [
          ['📦 Un pecio con la bodega llena', '28 %'],
          ['🌫️ Solo niebla: vuelves sin nada', '18 %'],
          ['⛵ Barcos abandonados que se unen a tu flota (como mucho, tantos como barcos llevas)', '12 %'],
          ['🏴‍☠️ Emboscada pirata (hay combate)', '12 %'],
          ['💰 Un tesoro en una isla perdida', '8 %'],
          ['🧭 Perdidos: tardáis el doble en volver', '8 %'],
          ['🐍 Una serpiente marina hunde parte de la flota', '7 %'],
          ['🗺️ Cartas náuticas con islas nuevas', '4 %'],
          ['🛕 Un altar olvidado: +35 de favor', '3 %'],
        ],
      )}
      <p>Si la expedición sale bien, a veces aparece además una ${see('reliquias', 'reliquia')}.</p>
      ${tip('Lleva algunos barcos de guerra: así las emboscadas son mucho menos peligrosas.')}`,
  },
  colonias: {
    icon: '🚩',
    title: 'Colonias',
    body: () => `${list([
      '<b>Cartografía</b> te deja tener una colonia por nivel (hasta 4).',
      `Para fundarla, explora una isla libre 🌴 y manda un <b>mercante</b> con los colonos y sus recursos: ${bag(COLONY_COST)} la primera, y cada colonia más cuesta un 50 % más. El mercante se queda en la colonia.`,
      'Cada colonia <b>manda un recurso a tu capital</b> cada hora (madera, piedra, comida, bronce o cristal: ninguna da oro).',
      `Se amplían desde su panel hasta el nivel ${COLONY.maxLevel}: cada nivel produce un ${pct(COLONY.yieldPerLevel)} más de lo que daba al fundarla. Solo una ampliación a la vez.`,
      `También cuentan como colonias las <b>ciudades bárbaras conquistadas</b> (ver ${see('continentes', 'Continentes')}).`,
      'En la barra lateral, bajo el ejército, tienes la lista de <b>tus colonias</b>: qué producen, su nivel y si se están ampliando 🔨 o las han saqueado 🔥. Pulsa una para ir a ella en el mapa.',
    ])}
      <h5>🏕️ Guarnición y bases</h5>
      ${list([
        'Con la misión <b>Guarnición</b> mandas tropas y barcos a una de tus colonias: se quedan allí hasta que las retires (siguen comiendo de tus graneros) y no ocupan una flota en el mar. Los refuerzos se suman a la que ya haya.',
        '<b>Base de operaciones</b>: al mandar una flota, elige la colonia en «Zarpar desde». Desde allí puedes atacar, espiar, sabotear, bloquear o invadir; la flota vuelve a la colonia y el botín llega a la capital. Hay que dejar al menos una unidad guardándola.',
        `<b>Saqueos</b>: otros jugadores pueden atacar tus colonias (con las mismas reglas que contra tu ciudad: alianzas, pactos, novatos, vacaciones y el límite de ataques al día). Si vencen a la guarnición y desembarcan, se llevan ${COLONY_RAID.lootHours} h de lo que produce y la colonia deja de producir ${COLONY_RAID.stopHours} h; mientras tanto nadie la puede volver a saquear. La colonia sigue siendo tuya.`,
        'La torre de vigía también te avisa de los ataques que van hacia tus colonias, y un espía enemigo ve quién guarda la colonia.',
      ])}
      ${warn('Si te bloquean el puerto o te ocupan la ciudad, tus colonias no te pueden mandar nada mientras dure.')}`,
  },
  continentes: {
    icon: '🏯',
    title: 'Continentes, maravillas y hordas',
    body: () => `<p>Entre los sectores hay pequeños continentes con <b>ciudades bárbaras</b> 🏯 amuralladas y tierras libres para colonizar.</p>
      <h5>Conquista</h5>
      <p>Espía una ciudad bárbara y mándale una misión de <b>conquista</b>: tropas para vencer a la guarnición y un mercante con los colonos. Si cae <b>toda</b> la guarnición, la ciudad pasa a ser tu colonia (y a veces guarda una reliquia).</p>
      <h5>Maravillas</h5>
      <p>Cada continente tiene una maravilla de ${WONDER_LEVELS.length} niveles que levantan entre <b>todos los que tienen colonia allí</b>, aportando ${WONDER_RESOURCES.map((r) => RESOURCES[r].name.toLowerCase()).join(', ')} desde el panel del continente. Todos ellos reciben su efecto en todo su imperio:</p>
      ${wondersTable()}
      <p class="muted small">Recursos aportados en total para cada nivel: ${WONDER_LEVELS.map((n) => fmtNum(n)).join(' · ')}.</p>
      <h5>Hordas bárbaras 🔥</h5>
      <p>Cada pocos días desembarca una horda en los continentes con colonias, más grande cuantos más colonos haya y cuanto más grandes sean sus imperios (según la media de sus puntos). Durante <b>${HORDE.warnHours} h</b> cualquiera puede atacarla (es lo único que se puede atacar en un continente). Si cae, el botín (${bag(HORDE.reward)}) se reparte según los bárbaros que abatió cada uno, y el mejor puede llevarse una reliquia. Si nadie la detiene, <b>asalta una a una las colonias</b> del continente: la <b>guarnición</b> de cada una la defiende (con +${Math.round(HORDE.defenseHp * 100)} % de vida, desde su empalizada) y sus bajas también cuentan para el botín. La colonia que cae <b>baja ${HORDE.levelLoss} nivel</b> y <b>no produce en ${Math.round(HORDE.ravageHours / 24)} días</b>.</p>
      <h5>Gestas 🌋</h5>
      <p>De vez en cuando despierta en un continente un enemigo de leyenda que solo cae si combaten juntos muchos imperios: ver ${see('gestas', 'Gestas de la Liga')}.</p>`,
  },

  jugadores: {
    icon: '🏰',
    title: 'Atacar a otros jugadores',
    body: () => `<p>Puedes atacar la ciudad de cualquier jugador que no sea de tu alianza ni tenga un pacto con ella. Si ganas, te llevas lo que quepa en tus barcos, salvo lo que esconde su almacén.</p>
      ${list([
        `<b>Protección de novato</b>: con menos de ${fmtNum(NEWBIE_POINTS)} puntos y en tus primeros ${NEWBIE_DAYS} días (se acaba con lo que llegue antes) nadie te ataca, pero tú tampoco puedes atacar, sabotear, bloquear ni invadir a otros jugadores.`,
        `<b>Contra los débiles, no</b>: no puedes atacar, sabotear, bloquear ni invadir a quien tenga menos del ${pct(PROTECTION.weakRatio)} de tus puntos, ni siquiera en guerra, salvo si te ha atacado él en las últimas ${PROTECTION.revengeHours} h.`,
        '<b>Vacaciones</b>: a quien está de vacaciones no se le puede atacar ni espiar.',
        `<b>Guerra</b>: si vuestras alianzas están en guerra, tus barcos cargan un ${pct(DIPLOMACY.warLoot)} más de botín y las bajas cuentan en el marcador de la guerra.`,
        `<b>Ataques conjuntos</b>: hasta ${JOINT_MAX} aliados pueden sumar su flota al ataque de otro y combatir como un solo ejército. El botín se reparte según la bodega de cada uno.`,
        'El defensor ve venir tu flota: aviso arriba, la flota en su mapa y ⚔️ en el título de su pestaña.',
        `<b>Límite de ataques</b>: como mucho ${PROTECTION.attacksPerDay} ataques, invasiones o bloqueos contra el mismo jugador cada 24 h, para que nadie acose a otro sin descanso. Entre alianzas en guerra no hay límite. En el panel de su ciudad ves cuántos llevas.`,
        `<b>Botín menguante</b>: si saqueas al mismo jugador otra vez en 24 h, te llevas cada vez menos (${ANTI_BULLY.lootDecay.map(pct).join(', ')} de lo que podrías). En guerra, no.`,
        `<b>Honor</b>: las bajas que causas cuentan para tu clasificación militar según el tamaño del rival: contra alguien mucho más pequeño, solo un ${pct(ANTI_BULLY.honor.min)}; contra alguien más grande, hasta un ${pct(ANTI_BULLY.honor.max)}.`,
        `<b>Arrasado</b>: quien pierde al menos el ${pct(ANTI_BULLY.crush.share)} de su ejército en un ataque queda ${ANTI_BULLY.crush.hours} h a salvo de ataques, bloqueos e invasiones (salvo en guerra), hasta que ataque él.`,
      ])}
      ${tip(`No hace falta espiar para atacar, pero a ciegas puedes llevarte un susto: espía antes (${see('espionaje', 'Espionaje y sabotaje')}) y usa el simulador. Para quedarte con su ciudad, mira ${see('invasiones', 'Invasiones')}.`)}`,
  },
  espionaje: {
    icon: '🔭',
    title: 'Espionaje y sabotaje',
    body: () => `<h5>Espiar</h5>
      <p>Manda <b>botes exploradores</b> a espiar una ciudad (no hace falta para atacarla, pero así sabes a qué te enfrentas). Cuantos más botes, más averiguan:</p>
      ${list(SPY_TIERS.map((t) => `<b>${t.boats} ${t.boats === 1 ? 'bote' : 'botes'}</b>: ${t.boats > 1 ? 'además, ' : ''}${t.text.charAt(0).toLowerCase() + t.text.slice(1)}.`))}
      <p>Pero también es más fácil que los vean. Cada bote corre un ${pct(SPY.base)} de riesgo, más un ${pct1(SPY.guardPerLevel)} por nivel de la <b>torre de vigía</b> del espiado (como mucho, un ${pct(SPY.guardMax)}, en el nivel ${Math.round(SPY.guardMax / SPY.guardPerLevel)}); cada bote de más suma la mitad de ese riesgo. Si los descubren, los hunden todos y no averiguas nada; si no, el informe te llega cuando vuelven a casa.</p>
      <h5>Sabotear</h5>
      <p>Los saboteadores también van en botes. Si no los pillan, o <b>retrasan la obra</b> en marcha (un 30 % de lo que le queda, como mucho una hora) o <b>queman</b> parte de lo que no esconde su almacén. La probabilidad de que los pillen es de un 15 % de base, más un 8 % por nivel de muralla y lo que vigile su torre (como mucho, un 65 %). Si los pillan, pierdes los botes.</p>
      ${tip('El <b>Yelmo de Hades</b> hace que tus espías y saboteadores se dejen ver la mitad de veces.')}`,
  },
  bloqueos: {
    icon: '⛓️',
    title: 'Bloquear un puerto',
    body: () => `<p>Manda <b>solo barcos de guerra</b> a la ciudad de otro jugador con la misión <b>Bloquear</b>. Al llegar luchan contra su flota (y la de los aliados que la defiendan). Si se hacen con el mar, se quedan frente a la ciudad como mucho <b>${BLOCKADE.hours} h</b>. Mientras dure el bloqueo:</p>
      ${list(['De su puerto <b>no zarpa ninguna flota</b>.', 'No entran <b>transportes</b> ni <b>mercaderes</b> (no puede cambiar en el mercado).', 'Sus <b>colonias</b> no le pueden mandar nada.'])}
      <p>Un puerto solo lo puede bloquear un jugador a la vez. Tus barcos siguen comiendo de tus graneros, y puedes <b>levantar el bloqueo</b> cuando quieras desde la actividad de abajo, el panel de la ciudad o la ventana del ejército.</p>
      ${tip(`Bloquea antes de ${see('invasiones', 'invadir')}: así no le llegan refuerzos ni recursos. Si después la invades, la flota del bloqueo vuelve a casa sola.`)}`,
  },
  invasiones: {
    icon: '🦅',
    title: 'Invasiones y ocupación',
    body: () => `<p><b>Invadir</b> es un ataque con tropas de tierra. Si desembarcan, acaban con <b>todo su ejército</b> y te quedan soldados, se quedan <b>ocupando la ciudad</b> como mucho <b>${OCCUPATION.hours} h</b> (además del botín del asalto). Mientras la ocupas:</p>
      ${list([
        'Controlas su <b>puerto</b>, con los mismos efectos que un bloqueo.',
        `Te quedas el <b>${pct(OCCUPATION.tribute)} de todo lo que produce</b> como tributo, que se va apartando.`,
        `Cada <b>${OCCUPATION.plunderHours} h</b> puedes <b>saquear</b> su almacén (hasta la mitad de lo que no esconde, lo que quepa en tus barcos). Unos barcos requisados llevan a tu capital lo saqueado, el tributo apartado y el botín que llevaban tus tropas.`,
        `Puedes <b>lanzar flotas desde allí</b>: al mandar una flota a otra isla, elige «Zarpar desde…» y la ciudad ocupada. Desde ella puedes atacar, espiar, sabotear, bloquear e invadir. Las tropas salen de las que la ocupan (siempre tiene que quedarse al menos una de tierra) y vuelven a ella; si mientras tanto la pierdes, siguen hasta tu capital.`,
        'Nadie más puede atacar, invadir ni sabotear esa ciudad.',
      ])}
      <p>Puedes tener como mucho <b>${OCCUPATION.max} invasiones</b> a la vez. Si retiras las tropas o se acaba el tiempo, vuelven a casa con el tributo pendiente.</p>
      <p>🛡️ <b>Protección</b>: cuando una ciudad se libra de un bloqueo o una ocupación (por la razón que sea), queda <b>${PROTECTION.shieldHours} h</b> a salvo de nuevos bloqueos e invasiones; los ataques normales sí pueden llegar, con su límite diario. Si invades una ciudad protegida, tus tropas la saquean pero no se quedan. La protección se pierde si esa ciudad bloquea o invade a otra.</p>
      <h5>Si te bloquean o te ocupan</h5>
      ${list([
        'Ve al <b>puerto</b> (o pulsa el aviso rojo): ahí ves quién es, cuánto le queda y el tributo apartado.',
        '<b>Romper el bloqueo</b>: atacas su flota con tus barcos de guerra (el faro les da más vida).',
        '<b>Expulsar a los invasores</b>: atacas con todo lo que tengas en casa, tropas y barcos. Puedes entrenar tropas nuevas mientras estás ocupado.',
        'Las <b>tropas de apoyo</b> de tu alianza combaten contra ellos al llegar y, si vencen, se quedan defendiéndote.',
        'Si los echas, el tributo que no se llevaron se queda en tu almacén.',
        'Mientras dure no puedes irte de vacaciones.',
        `Cuando termine, tendrás ${PROTECTION.shieldHours} h de protección contra nuevos bloqueos e invasiones.`,
      ])}
      ${tip('Si las dos alianzas firman un pacto o pasáis a ser aliados, el bloqueo o la ocupación terminan solos.')}`,
  },
  alianzas: {
    icon: '🤝',
    title: 'Alianzas y diplomacia',
    body: () => `${list([
      '<b>Fundar o entrar</b>: para fundar una hace falta el ayuntamiento 2 (hasta 20 miembros). En las alianzas con solicitud, el Oikistes 🏛️ o un Hegemon 👑 tiene que aceptarte; en las abiertas entras directamente.',
      '<b>Rangos</b>: el <b>Oikistes</b> 🏛️ es quien fundó la alianza: lo puede todo, reparte los rangos y puede cederla. El <b>Hegemon</b> 👑 (líder) acepta solicitudes, expulsa, administra el foro y lleva la diplomacia. El <b>Strategos</b> ⚔️ (ministro de guerra) declara la guerra y negocia la paz, y el <b>Presbeis</b> 🕊️ (diplomático) lleva los pactos y también la paz. Solo se puede expulsar a quien tiene menos rango.',
      'Los miembros <b>no pueden atacarse</b>, ven las ciudades de los demás sin espiarlas y tienen <b>chat</b>, <b>foro</b> y <b>circulares</b> por correo.',
      '<b>Apoyo</b> 🛡️: manda tropas y barcos a defender la ciudad de un aliado. Se quedan hasta que las retires y siguen comiendo de tus graneros. Si su ciudad está bloqueada u ocupada, luchan para liberarla.',
      `<b>Ataques conjuntos</b> 🤝: cuando un aliado ataca a otro jugador, en el panel de esa ciudad puedes unirte a su ataque (hasta ${JOINT_MAX} aliados). Tu flota acompasa la marcha para llegar a la vez.`,
      `<b>Diplomacia</b>: se puede proponer un <b>pacto de no agresión</b> (no os podéis atacar) o declarar la <b>guerra</b> (${pct(DIPLOMACY.warLoot)} más de botín y un marcador de bajas y botín de cada bando).`,
      '<b>Amigos</b> 👥 y <b>correo</b> ✉️: añade amigos de cualquier alianza y escribe a quien quieras. En el chat puedes compartir tus informes de batalla.',
    ])}`,
  },

  foro: {
    icon: '🏛️',
    title: 'Foro de la comunidad',
    body: () => `<p>El foro es la plaza de todos los que juegan a Aegium. Se abre con el botón <b>🏛️ Foro</b> de la barra de abajo (en el móvil, en «Más») y desde la portada, con «Foro de la comunidad»: <b>se puede leer sin cuenta</b>. Tiene estas secciones:</p>
      ${table(
        ['Sección', 'Para qué'],
        Object.values(BOARD_SECTIONS).map((x) => [`${x.icon} <b>${x.name}</b>`, `${x.text}${x.modOnly ? ' <span class="muted small">(solo escriben los moderadores)</span>' : ''}`]),
      )}
      ${list([
        'Con tu cuenta abres temas y respondes. Un número en el botón te dice cuántos temas tienen mensajes nuevos.',
        'Los anuncios nuevos se avisan también en el chat, con un botón para leerlos.',
        'Puedes borrar tus mensajes y <b>denunciar</b> 🚩 los que insulten, molesten o hagan trampas: les llega un aviso a los moderadores.',
        'Los moderadores fijan 📌, cierran 🔒, mueven y borran temas, y pueden silenciar a alguien: quien está silenciado no escribe ni en el chat ni en el foro.',
        `Cada sección guarda como mucho ${BOARD.threads} temas: al abrir más, se van los más viejos que no estén fijados.`,
      ])}
      ${tip('Para compartir el foro con alguien que aún no juega, pásale el enlace del juego con <b>#foro</b> al final: se abre directamente.')}`,
  },

  gestas: {
    icon: '🌋',
    title: 'Gestas de la Liga',
    body: () => {
      const R = FEATS.reward;
      const P = FEATS.perjury;
      const th = Object.values(FEAT_THEMES)[0];
      const T = th.tune;
      const bands = ['🥉 Bronce', '🥈 Plata', '🥇 Oro'];
      const F = FEATS.forge;
      const A = FEAT_THEMES.armada;
      const H = FEAT_THEMES.hidra;
      const themes = Object.values(FEAT_THEMES);
      return `<p>Cada ${FEATS.periodDays} días de juego, más o menos, despierta un enemigo de leyenda en algunos continentes: ${themes.map((x) => `<b>${x.name}</b> ${x.icon}`).join(', ').replace(/, ([^,]*)$/, ' o $1')} (nunca la misma dos veces seguidas). Ningún imperio puede vencerlo solo, ni siquiera el más grande: hay que combatir <b>juntos</b>. No es para ganar la partida: es una hazaña con un buen botín para todos los que luchan.</p>
      <h5>1. Convocatoria y juramento</h5>
      ${list([
        `Empieza con <b>${FEATS.omenHours} h de presagios</b>. Se convoca a <b>todos los imperios</b> que cumplen los requisitos a una gesta a su alcance: con <b>Cartas náuticas</b>, a cualquiera, esté donde esté; sin ellas, solo a las que estén a ${PVP_RANGE} leguas o menos (a las más lejanas no puedes jurar ni mandar tu flota). Se reparten en grupos de hasta ${FEATS.maxConvoked}, cada uno en el continente que le queda más a mano, y los que sobran se suman a la gesta más cercana a su alcance. Hacen falta al menos ${FEATS.minConvoked} por gesta.`,
        `Te convocan si has jugado en las últimas ${FEATS.seenHours} h, tienes al menos ${fmtNum(FEATS.minPoints)} puntos y ${FEATS.minDays} días de juego, y no estás de vacaciones ni eres perjuro. Te llega un aviso arriba y un informe.`,
        '<b>Jura la gesta</b> desde el panel del continente. Al jurar se anota tu poder: el enemigo se hace a la medida de todos los que juran (y nadie cuenta más que todos los demás juntos, para que un imperio enorme no lo haga imposible para el resto).',
        `Solo emerge si han jurado al menos <b>${FEATS.minPledges} imperios</b> y suman al menos ${String(FEATS.minEffective).replace('.', ',')} imperios efectivos (ver la coraza). Si no, vuelve a dormirse y nadie pierde nada.`,
        `El juramento sigue abierto las primeras ${FEATS.pledgeCloseHours} h de lucha, pero quien llega tarde lo hace más fuerte.`,
      ])}
      <h5>2. La lucha por oleadas</h5>
      ${list([
        `La lucha dura <b>${FEATS.hours} h</b>, con una <b>oleada cada ${FEATS.waveHours} h</b>.`,
        'Manda tu flota al continente con la misión <b>Atacar</b>: espera frente a la costa y combate en la siguiente oleada junto a <b>todas las flotas que esperan</b>, como un solo ejército. Después vuelve a casa con lo que quede. Solo puedes tener una flota a la vez en cada gesta, y tu almirante no va.',
        `Si en una oleada no combate nadie (o la coraza no deja pasar nada), el enemigo se rehace un ${pct(FEATS.regrow)}.`,
        'Mientras hay una gesta en un continente, allí no llegan hordas.',
      ])}
      <h5>${th.icon} ${th.name}</h5>
      <p>${th.text}</p>
      ${featPhasesTable(th)}
      <p class="muted small">Las cabezas entran en furia cuando quedan ${T.furyAt}: pegan un ${pct(T.fury - 1)} más y escupen lava. El enemigo se mide con lo que juran todos: más sierpes si hay muchos barcos, más gigantes y cabezas más duras si hay mucha tierra.</p>
      <h5>${A.icon} ${A.name}</h5>
      <p>${A.text}</p>
      ${featPhasesTable(A)}
      ${list([
        '<b>Fondeaderos</b>: hay uno frente a cada asentamiento del continente. Manda <b>solo barcos de guerra</b> con la misión «Al fondeadero» y elige cuál. Si vencéis a su escuadra lo tomáis y la flota <b>se queda</b> allí; en cada oleada aguanta una salida mayor que la anterior. Cada jugador sostiene uno solo, pero otros pueden ir de <b>escolta</b> al mismo. Las escuadras se miden con la marina de los juramentados.',
        `Un fondeadero libre se rehace entero si nadie lo toma en ${A.tune.regenWaves} oleadas. Sostenerlo da ${A.tune.postGlory} de gloria por oleada (el doble con el cerco completo) y tomarlo, ${A.tune.takeGlory}.`,
        `<b>El campamento</b> se asalta con «Atacar», con la coraza. Lo defienden sus inmortales y arqueros tras una empalizada (+${pct(A.tune.wall)} de vida) y torres; las escuadras de los fondeaderos libres le guardan el mar. Cada fondeadero libre le da +${pct(A.tune.siegeHp)} de vida y le deja recuperar parte de lo que pierde.`,
        `<b>Cerco completo</b> (todos los fondeaderos tomados): no se rehace y pasa hambre, un ${pct(A.tune.hunger)} menos de vida por oleada (hasta ${pct(A.tune.hungerMax)}).`,
        `⚓ <b>Navarco</b>: quien más oleadas aguantó en un fondeadero se lleva un +${pct(A.tune.navarch - 1)} de botín. Si gana la Armada, el continente queda <b>${A.tune.satrapyHours} h como satrapía</b>: ni maravilla ni colonias nuevas.`,
      ])}
      <h5>${H.icon} ${H.name}</h5>
      <p>${H.text}</p>
      ${featPhasesTable(H)}
      ${list([
        `Empieza con <b>${H.tune.heads} cabezas</b>, solo en tierra (manda tropas con barcos que las lleven). Cada cabeza cortada que no se cauteriza vuelve como <b>dos</b> en la siguiente oleada (como mucho ${H.tune.maxHeads}).`,
        `Para cauterizar hace falta <b>brea</b>: aquí la fragua no da ataque, hace brea. Su meta son ${H.tune.brea} h de la producción de todos, y alcanza para cauterizar ${H.tune.breaHeads} cabezas; lo que se gasta deja hueco y la fragua se puede volver a llenar. Sin ofrendas, la Hidra crece: los pacíficos son tan necesarios como los guerreros.`,
        `La última cabeza, la <b>inmortal</b>, solo cae cauterizada y en una oleada con la coraza dejando pasar al menos el ${pct(H.tune.finalCoop)} del daño.`,
      ])}
      <h5>3. La coraza 🛡️</h5>
      <p>El daño que le hacéis depende de cuántos <b>imperios efectivos</b> combaten en la oleada: (suma de fuerzas)² ÷ suma de los cuadrados. Cuatro imperios iguales son 4; uno muy grande con tres pequeños, poco más de 1. Así lo que cuenta es que combatan muchos a la vez, no uno solo enorme.</p>
      ${featCoopTable()}
      ${tip('En el panel del continente ves cuántas flotas esperan ya la próxima oleada, cuánto dejaría pasar la coraza si mandas tu flota y la fuerza que más la abre. Los convocados tenéis una pestaña 🌋 Gesta en el chat para poneros de acuerdo, y allí sale el resumen de cada oleada.')}
      <h5>La fragua de Hefesto 🔥</h5>
      ${list([
        `Los juramentados pueden <b>ofrendar</b> ${F.resources.map((r) => RESOURCES[r].name.toLowerCase()).join(', ')} desde el panel del continente, en presagios o en plena lucha. La meta son ${F.hours} h de la producción de todos los juramentados.`,
        `Cada cuarto de la meta da <b>+${String(F.atk * 100).replace('.', ',')} % de ataque</b> a todas las oleadas y quita un <b>${pct(F.lava)} de la lava</b> de las cabezas (con la fragua llena, ni una gota).`,
        `Nadie llena más del ${pct(F.capShare)} de la meta ni más de ${F.capHours} h de su propia producción: si ofreces de más, solo se cobra lo que cabe.`,
        `La fragua vale ${fmtNum(F.glory)} de gloria, repartida según lo que ofrenda cada uno, y quien ofrenda <b>no es perjuro</b> aunque no combata.`,
      ])}
      <h5>4. Gloria y premios</h5>
      ${list([
        `La <b>gloria</b> se gana por los hijos que abate cada oleada (cada fase vale lo que dice la tabla), repartida según la fuerza que pone cada uno.`,
        `<b>Tramos</b>: según la parte de tu fuerza que hayas llevado (contando todas tus oleadas) y con al menos el ${pct1(R.minGlory)} de la gloria: ${bands.map((b, i) => `${b} (${pct(R.effort[i])} → <b>${R.hours[i]} h</b> de tu producción)`).join(', ')}. Ofrendar en la fragua también cuenta, pero solo hasta Plata: ${R.offer.map((h, i) => `${h} h ofrendadas → ${bands[i]}`).join(', ')}. Nunca más de ${R.riskCap} veces lo que arriesgaste en barcos, tropas y ofrendas.`,
        `<b>Bote común</b>: ${R.pot} h de la producción de todos los juramentados, repartido por gloria (nadie se lleva más del ${pct(R.potCap)}).`,
        `<b>Bendición del Olimpo</b> (Plata y Oro): +${pct(R.blessing)} de producción durante ${R.blessingHours} h.`,
        `<b>Heridos</b>: al acabar vuelven a casa el ${pct(R.wounded[0])} de tus caídos si se gana y el ${pct(R.wounded[1])} si se pierde.`,
        `⚡ <b>Azote de ${th.enemy}</b> (más gloria): +${pct(R.topBonus - 1)} de botín personal. 🦁 <b>Corazón de león</b>: quien más esfuerzo ha puesto, con al menos el ${pct1(R.heartMinGlory)} de la gloria.`,
        `🏺 <b>La disputa por la reliquia</b>: cuando cae el enemigo deja siempre una ${see('reliquias', 'reliquia legendaria')}, y los juramentados de la última oleada se la disputan con las <b>tropas de tierra que les queden</b>. Luchan por eliminatorias: el de más gloria contra el de menos (si son impares, el de más gloria pasa sin luchar) y quien gana sigue con lo que le queda. Las bajas son de verdad, aunque el ${pct(R.duelWounded)} de los caídos vuelve herido a casa. Si nadie sigue en pie, es para el Azote. En una victoria a medias no hay reliquia.`,
        `Cada gesta tiene sus reliquias (salen antes que las demás legendarias): ${themes.map((x) => `${x.icon} ${x.relics.map((id) => `${RELICS[id].icon} ${RELICS[id].name}`).join(' y ')}`).join(' · ')}. Quien llega a 🥇 Oro en una victoria gana además su emblema para el estandarte (${themes.map((x) => x.emblem).join(' ')}).`,
        '🗿 Los tres con más gloria de una victoria levantan una <b>estatua</b> en su isla durante una semana: todo el archipiélago la ve.',
        'Los premios se pagan en lo que produces (y algo de oro y cristal), así que valen lo mismo para un imperio pequeño que para uno grande.',
      ])}
      <h5>5. Resultados</h5>
      ${list([
        '<b>Victoria</b>: cae la última fase. Todo el premio.',
        `<b>Victoria a medias</b>: se acaba el tiempo y le queda como mucho el ${pct(R.half)} de la vida. La mitad del premio.`,
        `<b>Derrota</b>: solo el bote de las fases vencidas (${R.phasePot.map(pct).join(' y ')} del bote) y los heridos.`,
        `<b>Nivel del continente</b>: si cae en menos de 24 h, la próxima vez será un ${pct(FEATS.tierStep)} más duro y dará un ${pct(FEATS.rewardStep)} más; si gana el enemigo, baja (entre ${FEATS.tiers[0]} y +${FEATS.tiers[1]}).`,
      ])}
      <h5>Juramento y tregua</h5>
      ${list([
        `🌫️ <b>Perjuro</b>: si juras y a las ${FEATS.perjuryHours} h de lucha no has combatido, ni ofrendado, ni tienes flota en camino, los dioses cubren tu isla de ceniza (−${pct(P.ash)} de producción durante ${P.hours} h) y no podrás jurar otra gesta en ${P.days} días.`,
        `🕊️ <b>Tregua sagrada</b>: los que juran la misma gesta no se pueden atacar, espiar, sabotear, bloquear ni invadir desde que emerge el enemigo hasta ${FEATS.truceAfterHours} h después de acabar, salvo si sus alianzas están en guerra.`,
        '⚔️ <b>Al jurar dejas tus guerras</b>: terminan tus ocupaciones y bloqueos de ciudades de otros jugadores (tus tropas vuelven con el tributo) y se dan la vuelta tus flotas que iban a atacarlos, invadirlos, bloquearlos o sabotearlos.',
      ])}
      <h5>Dónde seguirlas</h5>
      ${list([
        'El <b>calendario</b> 📅 enseña la gesta en curso y cuándo llegan las próximas.',
        'En el <b>mapa del mundo</b> 🌍 los continentes con gesta laten con un anillo de lava.',
        'La <b>clasificación</b> 🏆 tiene una pestaña 🌋 Gestas con las que están en marcha, el salón de las últimas y los héroes de la Liga.',
        'Con el enemigo fuera, el simulador 🎲 del panel prueba tu flota contra la fase actual, con la coraza que habría y lo que da la fragua.',
      ])}`;
    },
  },

  templo: {
    icon: '🛕',
    title: 'Templo y poderes',
    body: () => `<p>El templo acumula <b>favor</b> de los dioses: 3,2 por hora por cada nivel hasta el 5 y 1,6 por cada nivel más, hasta un máximo de ${FAVOR_MAX}, sea cual sea el nivel del templo (que llega al nivel 10; el Festival de Poseidón duplica lo que da por hora). Ni las recompensas lo pasan de ese tope. Lo gastas en poderes, que se van desbloqueando al subir el templo:</p>
      ${powersTable()}
      <p><b>Consagración</b>: con el templo a nivel ${CONSECRATION.level} puedes consagrarlo a un dios. Su poder queda <b>bendecido para siempre</b> (más fuerte: cuánto, según el dios) y los de los demás dioses, un ${Math.round((1 - CONSECRATION.curse) * 100)} % más flojos. Tarda ${CONSECRATION.time} veces lo que subir el templo un nivel más, cuesta ${bag(CONSECRATION.cost)} y el templo cambia de aspecto. Cambiar de dios después cuesta el doble:</p>
      ${godsTable()}
      ${tip('Inspiración rinde más en obras, investigaciones y reclutamientos largos, y Viento favorable cuando vas a mandar varias flotas lejos en la próxima hora y media.')}`,
  },
  reliquias: {
    icon: '🏺',
    title: 'Reliquias',
    body: () => `<p>Objetos míticos de tres clases. Equipa hasta <b>${RELIC_SLOTS}</b> desde el ayuntamiento; las demás se pueden vender por oro.</p>
      ${list([
        `<b style="color:${RELIC_RARITY.basica.color}">Básicas</b>: muy poca ventaja. Un ${pct(BASIC_RELIC_CHANCE)} de encontrarlas al saquear ruinas, conquistar una ciudad bárbara, ser el mejor contra una horda o volver bien de una expedición.`,
        `<b style="color:${RELIC_RARITY.epica.color}">Épicas</b>: una pequeña ventaja. Solo las deja ${see('archipielago', 'el Kraken')} al caer (un ${pct(KRAKEN_RULES.relicChance)} de las veces).`,
        `<b style="color:${RELIC_RARITY.legendaria.color}">Legendarias</b>: solo en las ${see('gestas', 'gestas de la Liga')}. Cada enemigo que cae deja una y los juramentados se la disputan con sus tropas de tierra.`,
      ])}
      ${relicsTable()}`,
  },
  eventos: {
    icon: '📅',
    title: 'Temporadas del archipiélago',
    body: () => `<p>Cada ${WORLD_EVENT_HOURS} h puede empezar una temporada para todos los jugadores a la vez. El calendario (arriba, junto a los recursos) enseña la actual y las próximas:</p>
      ${eventsTable()}
      <p class="muted small">El clima (lluvia, tormentas, día y noche) es solo ambientación.</p>`,
  },
  visitantes: {
    icon: '🐫',
    title: 'Visitantes',
    body: () => `<p>Cada pocas horas llega alguien a tu isla:</p>
      ${list([
        '🐫 <b>Mercader ambulante</b>: compra lo que más te sobra y paga en bronce, cristal u oro, mejor que el mercado. Se va en una hora.',
        '🗡️ <b>Mercenarios de paso</b>: se unen a tu ejército para siempre a cambio de oro. Se van en una hora.',
        '🕯️ <b>Peregrinos</b>: dejan favor en tu templo (u oro, si no tienes templo).',
        '🌊 <b>Restos de un naufragio</b>: madera, bronce y comida gratis.',
      ])}`,
  },
  competicion: {
    icon: '🏅',
    title: 'Clasificación y competición',
    body: () => `<p>Ganas <b>un punto por cada 100 recursos</b> que inviertes en obras, investigaciones y colonias, y por cada 100 que valen las tropas y los barcos que tienes vivos (en casa, en el mar y en tus bases). Si te los matan, desertan o los das de baja, <b>pierdes esos puntos</b>. La clasificación 🏆 ordena a todos los imperios por puntos y tiene también tablas militar (enemigos abatidos), de saqueo y de alianzas.</p>
      <h5>Competición semanal</h5>
      <p>Cada ${CONTEST_DAYS} días se premia a los tres mejores de cada categoría, contando <b>solo lo hecho esa semana</b>:</p>
      ${contestTable()}
      <p>Premios: 🥇 ${bag(CONTEST_PRIZES[0])} · 🥈 ${bag(CONTEST_PRIZES[1])} · 🥉 ${bag(CONTEST_PRIZES[2])}. Los ganadores quedan en el salón de la fama.</p>`,
  },
  perfil: {
    icon: '👤',
    title: 'Perfil, logros y estandarte',
    body: () => `<p>Tu perfil (⚙ → Mi perfil) enseña tus puntos, tu alianza, una gráfica de cómo ha crecido tu imperio y tus logros. Desde ahí puedes:</p>
      ${list(['Elegir un <b>título</b> entre los logros que hayas ganado: sale junto a tu nombre.', 'Elegir el <b>estandarte</b>: el color de tus banderas y tu emblema. Así ven los demás tu isla.', 'Cambiar el <b>nombre de tu ciudad</b> (una vez por semana).'])}
      <h5>Logros</h5>
      ${achievementsList()}`,
  },
  vacaciones: {
    icon: '🏖️',
    title: 'Modo vacaciones',
    body: () => `<p>Si te vas unos días, actívalo desde ⚙: nadie te puede atacar ni espiar y no llegan piratas ni visitantes, pero tu isla tampoco produce ni consume. Dura al menos <b>${VACATION.minHours} h</b> y, al volver, tienes que esperar ${VACATION.cooldownHours} h para irte otra vez.</p>
      ${warn('Para irte no puede haber flotas tuyas fuera, ni piratas o flotas enemigas de camino, ni un bloqueo u ocupación en tu ciudad.')}`,
  },
  cuenta: {
    icon: '🔑',
    title: 'Tu cuenta',
    body: () => `${list([
      'Tu cuenta va unida a tu <b>correo</b>: al crearla te llega un enlace para confirmarlo, y tu ciudad se funda al abrirlo. Puedes entrar con tu nombre o con tu correo.',
      'Si olvidas la contraseña, pulsa «¿Has olvidado tu contraseña?» en la pantalla de inicio y te llegará un enlace para poner otra.',
      'El correo y la contraseña se cambian en ⚙ → Cuenta y contraseña.',
      'En ⚙ también puedes activar los <b>avisos del navegador</b> para enterarte de los ataques con la pestaña en segundo plano.',
      '🤖 <b>Nada de bots</b>: está prohibido usar programas que jueguen por ti. Si el juego nota señales de uno (jugar casi todas las horas del día, un ritmo demasiado regular o demasiadas acciones por minuto), te pedirá de vez en cuando una comprobación sencilla y tus acciones irán más despacio. Los moderadores pueden suspender la cuenta.',
    ])}`,
  },
  atajos: {
    icon: '⌨️',
    title: 'Cámara y atajos de teclado',
    body: () => `${table(
      ['Tecla', 'Qué hace'],
      [
        ['<kbd>M</kbd>', 'Cambiar entre tu isla y el archipiélago'],
        ['<kbd>Esc</kbd>', 'Cerrar la ventana, el menú o el panel abierto'],
        ['<kbd>?</kbd>', 'Esta guía'],
        ['<kbd>1</kbd> … <kbd>9</kbd>', 'Misiones, chat, correo, alianza, clasificación, mapa del mundo, informes, ejército y amigos'],
        ['<kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> o flechas', 'Mover la cámara'],
        ['<kbd>Q</kbd> / <kbd>E</kbd>', 'Girar'],
        ['<kbd>+</kbd> / <kbd>−</kbd>', 'Acercar y alejar'],
        ['<kbd>C</kbd>', 'Centrar la vista'],
      ],
    )}
      <p><b>Con el ratón</b>: arrastra para moverte, arrastra con el botón derecho (o con Mayús) para girar y usa la rueda para acercarte hacia donde apuntas. Doble clic en el suelo o el mar para ir allí. <b>En el móvil</b>, un dedo mueve y dos acercan y giran.</p>`,
  },
};

const CHAPTERS = [
  { title: 'Empezar', topics: ['inicio', 'pantalla', 'objetivos'] },
  { title: 'Economía', topics: ['recursos', 'trabajadores', 'edificios', 'investigacion', 'comercio'] },
  { title: 'Ejército', topics: ['unidades', 'combate', 'defensa', 'almirante', 'mercenarios'] },
  { title: 'El mar', topics: ['flotas', 'archipielago', 'expediciones', 'colonias', 'continentes'] },
  { title: 'Otros jugadores', topics: ['jugadores', 'espionaje', 'bloqueos', 'invasiones', 'alianzas', 'gestas', 'foro'] },
  { title: 'Más', topics: ['templo', 'reliquias', 'eventos', 'visitantes', 'competicion', 'perfil', 'vacaciones', 'cuenta', 'atajos'] },
];

/** Todos los temas en el orden del índice. */
const ORDER = CHAPTERS.flatMap((c) => c.topics);

// ── La ventana ───────────────────────────────────────────────────────────────

const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').toLowerCase();

/** Resalta `q` en el texto (no dentro de las etiquetas). */
function highlight(html, q) {
  const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  return `>${html}<`.replace(/>([^<]+)</g, (m, text) => `>${text.replace(re, '<mark>$&</mark>')}<`).slice(1, -1);
}

function navHtml(current, matches) {
  return CHAPTERS.map(
    (c) => `<div class="guide-chapter"><h5>${c.title}</h5>${c.topics
      .map((id) => {
        const t = TOPICS[id];
        const cls = [id === current && 'active', matches && !matches.has(id) && 'dim'].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-guide="${id}">${resIcons(t.icon)} ${t.title}</button>`;
      })
      .join('')}</div>`,
  ).join('');
}

function articleHtml(id) {
  const t = TOPICS[id];
  const i = ORDER.indexOf(id);
  const chapter = CHAPTERS.find((c) => c.topics.includes(id));
  const prev = ORDER[i - 1];
  const next = ORDER[i + 1];
  return `<div class="guide-crumb">${chapter.title} · ${chapter.topics.indexOf(id) + 1} de ${chapter.topics.length}</div>
    <h4 class="guide-title">${resIcons(t.icon)} ${t.title}</h4>
    <div class="guide-body">${t.body()}</div>
    <div class="guide-pager">
      ${prev ? `<button type="button" class="ghost small" data-guide="${prev}">← ${TOPICS[prev].title}</button>` : '<span></span>'}
      ${next ? `<button type="button" class="ghost small" data-guide="${next}">${TOPICS[next].title} →</button>` : ''}
    </div>`;
}

function resultsHtml(ids, q) {
  if (!ids.length) return `<p class="muted">No hay nada sobre «${escapeHtml(q)}». Prueba con otra palabra.</p>`;
  return `<p class="muted small">${ids.length === 1 ? 'Un tema habla' : `${ids.length} temas hablan`} de «${escapeHtml(q)}»</p>${ids
    .map((id) => {
      const t = TOPICS[id];
      return `<section class="guide-result"><h4 class="guide-title"><button type="button" class="link" data-guide="${id}">${resIcons(t.icon)} ${t.title}</button></h4><div class="guide-body">${highlight(t.body(), q)}</div></section>`;
    })
    .join('')}`;
}

/**
 * Abre la guía. `topic`: el tema que enseñar (si no, el último que se leyó);
 * `query`: lo que se busca (enseña todos los temas que lo mencionan).
 */
export function openGuide(hud, { topic, query = '' } = {}) {
  if (topic && TOPICS[topic]) hud.guideTopic = topic;
  const current = TOPICS[hud.guideTopic] ? hud.guideTopic : ORDER[0];
  const q = query.trim().toLowerCase();
  const found = q ? ORDER.filter((id) => TOPICS[id].title.toLowerCase().includes(q) || plain(TOPICS[id].body()).includes(q)) : null;
  hud.showModal(
    'guide',
    `<div class="modal-card guide-card">
      <div class="panel-head"><span class="panel-icon">📖</span><div><h3>Guía del juego</h3><div class="panel-lvl">Todo lo que hay que saber para gobernar tu imperio</div></div>
      <button class="icon-btn" data-action="close-modal" title="Cerrar">✕</button></div>
      <input class="guide-search" type="search" placeholder="🔎 Buscar en la guía: colonias, piratas, bloqueo…" value="${escapeHtml(query)}" aria-label="Buscar en la guía" />
      <div class="guide-layout">
        <nav class="guide-nav" aria-label="Temas de la guía">${navHtml(q ? null : current, found ? new Set(found) : null)}</nav>
        <article class="guide-article">${q ? resultsHtml(found, q) : articleHtml(current)}</article>
      </div>
    </div>`,
  );
  if (!q) {
    hud.modal.scrollTop = 0;
    // Que se vea el tema abierto en el índice (en el móvil es una tira horizontal)
    const active = hud.modal.querySelector('.guide-nav .active');
    const nav = active?.closest('.guide-nav');
    if (nav) {
      nav.scrollLeft = active.offsetLeft - nav.clientWidth / 2 + active.offsetWidth / 2;
      nav.scrollTop = active.offsetTop - nav.clientHeight / 2 + active.offsetHeight / 2;
    }
  }
  const input = hud.modal.querySelector('.guide-search');
  // Si el HTML no ha cambiado, la ventana no se rehace y el buscador ya escucha
  if (input.dataset.bound) return;
  input.dataset.bound = '1';
  input.addEventListener('input', () => {
    const pos = input.selectionStart;
    openGuide(hud, { query: input.value });
    const again = hud.modal.querySelector('.guide-search');
    again.focus();
    again.setSelectionRange(pos, pos);
  });
}
