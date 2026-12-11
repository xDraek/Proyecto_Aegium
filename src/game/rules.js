import { universe } from '../config.js';
import {
  ANTI_BULLY,
  DEFENSE,
  BASE_PRODUCTION,
  BUILD_COST,
  BUILDINGS,
  COLONY,
  COLONY_COST,
  FAVOR_MAX,
  FEATS,
  OCCUPATION,
  PLAYER_UNITS,
  PROTECTED_AMOUNT,
  MARKET_GOLD,
  RESEARCH,
  RESEARCH_COST_FACTOR,
  RESEARCH_COST_MULT,
  RESEARCH_LATE,
  RESEARCH_LONG,
  RESEARCH_GOLD_MULT,
  RESOURCES,
  RESOURCE_KEYS,
  SPY,
  SPY_TIERS,
  TOWN_HALL_GATE,
  TRAIN_SPEED,
  MERC_PRICE,
  POWERS,
  UNITS,
  RELICS,
  WONDERS,
  WONDER_KEYS,
  WONDER_LEVELS,
  WORLD_EVENTS,
  WORLD_EVENT_CHANCE,
  WORLD_EVENT_HOURS,
  WORK,
  MERCHANT_HOLD,
  CONSECRATION,
  GODS,
} from './data.js';

// Fórmulas puras. Reciben el estado de la partida (o partes) y no lo modifican.

const TIME_FACTOR = 1.45;
/** Lo que duran todas las obras respecto a la fórmula base (+25 %: iban demasiado rápidas). */
const BUILD_TIME_MULT = 1.25;
const RESEARCH_TIME_FACTOR = 1.55;
/** Lo que duran todas las investigaciones respecto a la fórmula base (+75 %: iban demasiado rápidas). */
const RESEARCH_TIME_MULT = 1.75;
const TOWN_SPEEDUP = 0.1;
const HOUR_MS = 3_600_000;

/** Investigación que mejora cada recurso. */
export const RESOURCE_RESEARCH = {
  madera: 'silvicultura',
  piedra: 'mineria',
  hierro: 'mineria',
  comida: 'agricultura',
  cristal: 'cristalografia',
  oro: 'comercio',
};

const lvl = (state, id) => state.buildings[id] ?? state.research?.[id] ?? 0;

export function scaleCost(baseCost, factor, level, mult = 1) {
  const k = factor ** (level - 1) * mult;
  const cost = {};
  for (const [res, base] of Object.entries(baseCost)) cost[res] = Math.floor(base * k);
  return cost;
}

export function multiplyCost(cost, n) {
  const out = {};
  for (const [res, v] of Object.entries(cost)) out[res] = v * n;
  return out;
}

// ── Edificios ────────────────────────────────────────────────────────────────

export function buildingMax(id) {
  return BUILDINGS[id].maxLevel ?? Infinity;
}

/** Coste para subir el edificio `id` hasta `level`. */
export function costFor(id, level) {
  const b = BUILDINGS[id];
  const cost = scaleCost(b.baseCost, b.costFactor, level);
  for (const r of ['madera', 'piedra']) if (cost[r]) cost[r] = Math.floor(cost[r] * BUILD_COST.woodStone);
  // Desde el nivel 7, además bronce y cristal (el Coloso ya los pide de por sí)
  if (level >= BUILD_COST.fromLevel && id !== 'coloso') {
    const ws = (cost.madera ?? 0) + (cost.piedra ?? 0);
    for (const r of ['hierro', 'cristal']) {
      const extra = Math.floor(ws * BUILD_COST[r]);
      if (extra > 0) cost[r] = (cost[r] ?? 0) + extra;
    }
  }
  return cost;
}

/** Segundos de obra para llevar `id` hasta `level`. */
export function buildSeconds(state, id, level) {
  const raw = BUILDINGS[id].baseTime * TIME_FACTOR ** (level - 1) * BUILD_TIME_MULT;
  const speed = (1 + TOWN_SPEEDUP * lvl(state, 'ayuntamiento')) * (1 + 0.04 * lvl(state, 'arquitectura'));
  return Math.max(1, Math.round(raw / speed / universe.speed));
}

export function townSpeedup(townLevel) {
  return Math.round(TOWN_SPEEDUP * townLevel * 100);
}

// ── Investigación ────────────────────────────────────────────────────────────

export function researchCost(id, level) {
  const r = RESEARCH[id];
  // Las largas (20 niveles): suben poco hasta el 10 y más después
  let k = r.long ? RESEARCH_LONG.early ** (Math.min(level, 10) - 1) * RESEARCH_LONG.late ** Math.max(0, level - 10) : RESEARCH_COST_FACTOR ** (level - 1);
  // Herrería y Armaduras: sus últimos niveles, mucho más caros
  if (r.lateCost && level >= RESEARCH_LATE.from) k *= 1 + RESEARCH_LATE.step * (level - RESEARCH_LATE.from + 1);
  const cost = scaleCost(r.baseCost, 1, 1, k * RESEARCH_COST_MULT);
  if (cost.oro) cost.oro = Math.floor(cost.oro * RESEARCH_GOLD_MULT);
  return cost;
}

export function researchSeconds(state, id, level) {
  const raw = RESEARCH[id].baseTime * (RESEARCH[id].long ? RESEARCH_LONG.time : RESEARCH_TIME_FACTOR) ** (level - 1) * RESEARCH_TIME_MULT;
  const speed = (1 + 0.1 * Math.max(0, lvl(state, 'academia') - 1)) * (1 + wonderBonus(state, 'investigacion'));
  return Math.max(1, Math.round(raw / speed / universe.speed));
}

export function researchMax(id) {
  return RESEARCH[id].maxLevel ?? 10;
}

// ── Unidades ─────────────────────────────────────────────────────────────────

export function unitSeconds(state, id) {
  const u = UNITS[id];
  let speed = 1 + (TRAIN_SPEED[u.building] ?? 0) * Math.max(0, lvl(state, u.building) - 1);
  if (u.building === 'puerto') speed *= 1 + 0.08 * lvl(state, 'astillero');
  return Math.max(1, Math.round(u.time / speed / universe.speed));
}

/** Lo que cuesta consagrar el templo: la primera vez, CONSECRATION.cost; cambiar de dios, `change` veces más. */
export function consecrationCost(state) {
  const k = state?.god ? CONSECRATION.change : 1;
  return Object.fromEntries(Object.entries(CONSECRATION.cost).map(([r, n]) => [r, n * k]));
}

/** Lo que tarda la consagración: CONSECRATION.time veces subir el templo un nivel más (en segundos). */
export function consecrationSeconds(state) {
  return Math.round(buildSeconds(state, 'templo', CONSECRATION.level + 1) * CONSECRATION.time);
}

/**
 * Lo fuerte que es un poder según el dios al que está consagrado el templo (ver CONSECRATION): el suyo,
 * bendecido; los de los demás dioses, algo más flojos; sin consagrar, como siempre.
 */
export function powerScale(state, id) {
  const god = GODS[state?.god];
  if (!god) return 1;
  return god.power === id ? (god.bless ?? CONSECRATION.bless) : CONSECRATION.curse;
}

/** Multiplicadores de combate de tus tropas. */
/**
 * Ataque y vida de las tropas de un jugador. Con `attack` ({ mission, t }) es una batalla en la que
 * ataca él: la Furia de Zeus suma si está activa en ese momento o si la flota zarpó con ella.
 */
export function playerCombat(state, attack = null) {
  const fury = attack && ((state.buffs?.rayo ?? 0) > attack.t || attack.mission?.fury) ? POWERS.rayo.attack * powerScale(state, 'rayo') : 0;
  return {
    // (el ataque: la Herrería y la Forja; la vida: las Armaduras y la Táctica; lo demás, extras)
    atkMul: 1 + 0.05 * lvl(state, 'herreria') + 0.03 * lvl(state, 'forja') + wonderBonus(state, 'ataque') + relicBonus(state, 'ataque') + fury,
    hpMul: 1 + 0.05 * lvl(state, 'armaduras') + 0.03 * lvl(state, 'tactica') + relicBonus(state, 'defensa'),
  };
}

/**
 * Leguas desde las que la torre de vigía distingue qué tropas trae una flota enemiga (antes
 * solo se sabe que viene): 40 sin torre y 30 más por cada nivel.
 */
export function watchRange(level) {
  return 40 + 30 * level;
}

/** Lo que la torre de vigía añade a la probabilidad de descubrir espías y saboteadores: 2,5 % por nivel, hasta el 50 %. */
export function spyGuard(torreLevel) {
  return Math.min(SPY.guardMax, SPY.guardPerLevel * torreLevel);
}

/**
 * Probabilidad de que descubran a `boats` botes espía en una ciudad con la torre de vigía a
 * `torreLevel`. Cada bote de más es más fácil de ver, aunque no tanto como el primero.
 * `stealth`: lo que reducen el riesgo las reliquias de sigilo.
 */
export function spyRisk(torreLevel, boats, stealth = 0) {
  const each = SPY.base + spyGuard(torreLevel);
  const n = 1 + SPY.extraBoat * (Math.max(1, boats) - 1);
  return (1 - (1 - each) ** n) * (1 - stealth);
}

/** Cuánta información sacan `boats` botes espía (0 a SPY_TIERS.length). */
export function spyTier(boats) {
  return Math.max(0, Math.min(SPY_TIERS.length, Math.floor(boats)));
}

/** Vida extra de tus barcos cuando defienden tu ciudad: el faro guía a los tuyos (+4 % por nivel). */
export function navalDefense(faroLevel) {
  return 0.04 * faroLevel;
}

/** Defensa de la muralla; la torre de vigía añade arqueros a las torres. */
/**
 * Lo que dan la muralla y la torre de vigía a quien defiende (ver DEFENSE): vida, la parte del
 * ataque de los que desembarcan que para (`absorb`), el daño de las torres y lo que ganan sus
 * honderos y arqueros (`ranged`).
 */
export function wallBonus(level, watch = 0) {
  return {
    hp: DEFENSE.wallHp * level,
    absorb: Math.min(DEFENSE.wallAbsorbMax, DEFENSE.wallAbsorb * level),
    towers: DEFENSE.towers * level,
    ranged: Math.min(DEFENSE.watchMax, DEFENSE.watch * watch),
  };
}

/** Plazas de tropas que caben en el refugio. */
export function shelterRoom(state) {
  const n = state.research?.refugio ?? 0;
  return n > 0 ? DEFENSE.shelter + DEFENSE.shelterStep * (n - 1) : 0;
}

/** Comida que se ahorran las tropas gracias a la taberna (0 a 0,4). */
export function tavernSaving(state) {
  return Math.min(0.4, 0.04 * lvl(state, 'taberna'));
}

/** Carga de más de cada mercante gracias a las Bodegas ampliadas. */
export function merchantHold(state) {
  return MERCHANT_HOLD.per * Math.min(MERCHANT_HOLD.levels, state?.research?.bodegas ?? 0);
}

/** Lo que carga un mercante de este jugador. */
export function merchantCargo(state) {
  return UNITS.mercante.cargo + merchantHold(state);
}

/** Lo que carga una tropa o barco (`hold`: lo de más de los mercantes, ver merchantHold). */
export function unitCargo(id, hold = 0) {
  return (UNITS[id]?.cargo ?? 0) + (id === 'mercante' ? hold : 0);
}

/** Barcos mercantes que hacen falta para llevar un lado de un trato del mercado. */
export function tradeShips(bag, state = null) {
  const total = Object.values(bag ?? {}).reduce((a, n) => a + n, 0);
  return Math.max(1, Math.ceil(total / merchantCargo(state)));
}

/** Lo que cuesta contratar `count` soldados de la compañía `m` de la taberna (ver MERC_PRICE). */
export function mercenaryCost(m, count) {
  const value = (bag) => Object.entries(bag).reduce((s, [r, n]) => s + n * (RESOURCES[r].value ?? 1), 0);
  const quality = m.taberna >= MERC_PRICE.eliteFrom ? MERC_PRICE.elite : 1;
  const crowd = Math.min(MERC_PRICE.crowdMax, 1 + MERC_PRICE.crowd * Math.max(0, count - m.base));
  const each = (value(UNITS[m.unit].cost) * MERC_PRICE.rent * quality * crowd) / value(m.price);
  return Object.fromEntries(Object.entries(m.price).map(([r, n]) => [r, Math.ceil(n * each * count)]));
}

export function fleetSlots(state) {
  return lvl(state, 'puerto');
}

export function maxColonies(state) {
  return lvl(state, 'cartografia');
}

export function colonyCost(colonies) {
  return multiplyCost(COLONY_COST, 1 + colonies * 0.5);
}

export function fleetSpeedBonus(state) {
  // (la velocidad: la Navegación y el Faro; lo demás, extras)
  return 1 + 0.05 * lvl(state, 'navegacion') + 0.04 * lvl(state, 'faro') + wonderBonus(state, 'velocidad') + relicBonus(state, 'velocidad');
}

/** Segundos de viaje (solo ida) hasta una isla con una flota a cierta velocidad. */
/** `extra`: multiplicador de velocidad adicional (por ejemplo, el almirante). */
export function travelSeconds(state, dist, speed, extra = 1) {
  return Math.max(1, Math.round((40 + dist * 7) / speed / fleetSpeedBonus(state) / extra / universe.speed));
}

// ── Economía ─────────────────────────────────────────────────────────────────

/** Producción por hora de un productor a un nivel dado (sin bonos ni base de la isla). */
export function producerOutput(id, level) {
  const b = BUILDINGS[id];
  if (!b.produces || level <= 0) return 0;
  return b.baseProduction * level * 1.1 ** level * universe.speed;
}

/** Qué parte de los trabajadores de un edificio productor está produciendo (de 0 a 1). */
export function workShare(state, id) {
  const w = state.work?.[id];
  return w == null ? 1 : Math.min(100, Math.max(0, w)) / 100;
}

/** ¿Se pueden repartir los trabajadores de este edificio? (los que producen, salvo el oro del mercado) */
export function hasWorkers(id) {
  const res = BUILDINGS[id]?.produces;
  return !!res && res !== 'oro';
}

/** Oro por hora que pagan los trabajadores libres de un edificio. */
export function workTaxes(id, level, share) {
  const res = BUILDINGS[id].produces;
  return producerOutput(id, level) * (1 - share) * (RESOURCES[res].value / RESOURCES.oro.value) * WORK.taxShare;
}

export function researchBonus(state, res) {
  // Comercio (el oro) da la mitad que las demás: el oro escasea
  return (res === 'oro' ? 0.025 : 0.05) * lvl(state, RESOURCE_RESEARCH[res]);
}

/** Lo que da una colonia (o una isla libre si la colonizaras) por hora. */
export function colonyYield(island) {
  return island.yield * universe.speed * COLONY.yieldMul * (1 + COLONY.yieldPerLevel * ((island.level ?? 1) - 1));
}

/** Coste y duración (segundos) de ampliar una colonia de `level` a `level + 1`. */
export function colonyUpgrade(level) {
  return {
    cost: Object.fromEntries(Object.entries(multiplyCost(COLONY.upgradeCost, COLONY.costFactor ** (level - 1))).map(([r, n]) => [r, Math.round(n / 10) * 10])),
    seconds: Math.max(1, Math.round((COLONY.upgradeMinutes * 60 * COLONY.timeFactor ** (level - 1)) / universe.speed)),
  };
}

// ── Maravillas ──────────────────────────────────────────────────────────────

/** Qué maravilla tiene un continente (los antiguos no la traen guardada). */
export function wonderOf(continent) {
  if (continent.wonder && WONDERS[continent.wonder]) return continent.wonder;
  let h = 0;
  for (const ch of String(continent.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return WONDER_KEYS[h % WONDER_KEYS.length];
}

/** Nivel de una maravilla según lo aportado. */
export function wonderLevel(progress = 0) {
  return WONDER_LEVELS.filter((n) => progress >= n).length;
}

/** Bono de las reliquias equipadas para una estadística. */
export function relicBonus(state, stat) {
  let k = 0;
  for (const r of state.relics ?? []) if (r.equipped && RELICS[r.id]?.stat === stat) k += RELICS[r.id].value;
  return k;
}

/** Bono de las maravillas para un jugador (lo guarda el servidor en el estado). */
function wonderBonus(state, stat) {
  return state.wonderBonus?.[stat] ?? 0;
}

// ── Eventos del archipiélago ─────────────────────────────────────────────────

/** Duración de cada tramo del calendario, en milisegundos (un número entero). */
export function worldEventSpan() {
  return Math.max(60_000, Math.round((WORLD_EVENT_HOURS * HOUR_MS) / universe.speed));
}

/** El evento que hay en el instante `t` (o `id: null` si es un tramo tranquilo), con su principio y su final. */
export function worldEventAt(t) {
  const span = worldEventSpan();
  const idx = Math.floor(t / span);
  const r = hash01(universe.eventSeed, idx);
  const keys = Object.keys(WORLD_EVENTS);
  const id = r < WORLD_EVENT_CHANCE ? keys[Math.floor((r / WORLD_EVENT_CHANCE) * keys.length)] : null;
  let start = idx * span;
  let end = (idx + 1) * span;
  // Una temporada puesta a mano por los moderadores manda sobre el calendario mientras dura (y
  // recorta los tramos de alrededor, para que la producción cambie justo al empezar y al acabar)
  const o = universe.eventOverride;
  if (o && WORLD_EVENTS[o.id]) {
    if (t >= o.start && t < o.end) return { id: o.id, event: WORLD_EVENTS[o.id], start: o.start, end: o.end };
    if (t < o.start && end > o.start) end = o.start;
    if (t >= o.end && start < o.end) start = o.end;
  }
  return { id, event: id ? WORLD_EVENTS[id] : null, start, end };
}

/** Los `n` tramos siguientes al de `t` (para el calendario). */
export function upcomingWorldEvents(t, n = 4) {
  const out = [];
  let cur = worldEventAt(t);
  for (let i = 0; i < n; i++) {
    cur = worldEventAt(cur.end);
    out.push(cur);
  }
  return out;
}

export function hash01(seed, n) {
  let h = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(n, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Todas las unidades que mantienes: en casa y en misiones. */
export function totalUnits(state) {
  const out = {};
  for (const id of PLAYER_UNITS) out[id] = (state.units[id] ?? 0) + (state.sheltered?.[id] ?? 0);
  for (const m of state.missions) {
    for (const [id, n] of Object.entries(m.units)) out[id] = (out[id] ?? 0) + n;
  }
  return out;
}

export function upkeepPerHour(state) {
  let total = 0;
  for (const [id, n] of Object.entries(totalUnits(state))) total += n * (UNITS[id].upkeep ?? 0);
  return total * universe.speed * (1 - tavernSaving(state));
}

/** Oro por hora que cobran las tropas y los barcos (los de casa y los que están en el mar); la élite, más. */
export function payPerHour(state) {
  let total = 0;
  for (const [id, n] of Object.entries(totalUnits(state))) total += n * (UNITS[id].pay ?? 0);
  return total * universe.speed;
}

/**
 * Multiplicador de toda la producción: Coloso, Cosecha abundante y, de las gestas, la bendición
 * del Olimpo (a quien vence) y la ceniza (a quien jura y no combate).
 */
export function productionBonus(state, t = state.lastUpdate) {
  let k = 1 + 0.05 * lvl(state, 'coloso');
  if ((state.buffs?.cosecha ?? 0) > t) k *= 1 + 0.25 * powerScale(state, 'cosecha');
  if ((state.buffs?.olimpo ?? 0) > t) k *= 1 + FEATS.reward.blessing;
  if ((state.buffs?.ceniza ?? 0) > t) k *= 1 - FEATS.perjury.ash;
  return k;
}

/**
 * Economía por hora con su desglose. `net` ya descuenta el mantenimiento de las
 * tropas en comida. Con hambruna, el resto de la producción cae a la mitad.
 */
export function economy(state, t = state.lastUpdate) {
  const bonus = productionBonus(state, t);
  const base = {};
  const buildings = {};
  const research = {};
  const colonies = {};
  const gross = {};
  for (const res of RESOURCE_KEYS) {
    base[res] = BASE_PRODUCTION[res] * universe.speed;
    buildings[res] = 0;
    colonies[res] = 0;
  }
  // Los trabajadores que no producen comercian y pagan impuestos en oro
  let taxes = 0;
  for (const [id, b] of Object.entries(BUILDINGS)) {
    if (!b.produces) continue;
    const level = state.buildings[id] ?? 0;
    const share = hasWorkers(id) ? workShare(state, id) : 1;
    buildings[b.produces] += producerOutput(id, level) * share;
    if (share < 1) taxes += workTaxes(id, level, share);
  }
  // Con el puerto bloqueado u ocupado, las colonias no pueden mandar nada a la capital
  const closed = portClosed(state);
  for (const col of state.colonies ?? []) if (!(col.raidedUntil > t) && !closed) colonies[col.specialty] += colonyYield(col);
  const event = worldEventAt(t).event;
  const eventBonus = {};
  for (const res of RESOURCE_KEYS) {
    research[res] = (base[res] + buildings[res]) * researchBonus(state, res);
    eventBonus[res] = event?.prod?.[res] ?? 0;
    const wonder = res === 'comida' ? wonderBonus(state, 'comida') : 0;
    const relic = relicBonus(state, 'produccion') + (res === 'comida' ? relicBonus(state, 'comida') : 0) + (res === 'oro' ? relicBonus(state, 'oro') : 0);
    gross[res] = (base[res] + buildings[res] + research[res] + colonies[res] + (res === 'oro' ? taxes : 0)) * bonus * (1 + eventBonus[res] + wonder + relic);
  }
  const upkeep = upkeepPerHour(state);
  const pay = payPerHour(state);
  // Ciudad ocupada: los invasores se quedan una parte de todo lo que se produce
  const tribute = {};
  for (const res of RESOURCE_KEYS) tribute[res] = state.occupied ? Math.max(0, gross[res]) * OCCUPATION.tribute : 0;
  const net = {};
  for (const res of RESOURCE_KEYS) net[res] = gross[res] - tribute[res];
  net.comida -= upkeep;
  net.oro -= pay;
  const hungry = {};
  for (const res of RESOURCE_KEYS) hungry[res] = res === 'comida' ? net.comida : res === 'oro' ? (gross.oro - tribute.oro) * 0.5 - pay : net[res] * 0.5;
  return { base, buildings, research, colonies, taxes, bonus, eventBonus, gross, tribute, upkeep, pay, net, hungry, closed };
}

/**
 * De dónde sale la producción de un recurso, partida por partida (para el menú de la barra de
 * arriba). Usa las mismas cuentas que `economy`: `add` (lo que se produce por hora: la isla, cada
 * edificio, la tecnología, cada colonia, los impuestos), `mult` (los porcentajes que lo multiplican),
 * `sub` (lo que se va: tributo, comida de las tropas, paga) y el neto.
 */
export function productionBreakdown(state, res, t = state.lastUpdate) {
  const eco = economy(state, t);
  const add = eco.base[res] ? [{ icon: '🏝️', label: 'Tu isla', value: eco.base[res] }] : [];
  for (const [id, b] of Object.entries(BUILDINGS)) {
    const level = state.buildings[id] ?? 0;
    if (b.produces !== res || level <= 0) continue;
    const share = hasWorkers(id) ? workShare(state, id) : 1;
    add.push({ icon: b.icon, label: `${b.name} · nivel ${level}`, value: producerOutput(id, level) * share, note: share < 1 ? `con el ${Math.round(share * 100)} % de los trabajadores` : '' });
  }
  const techId = RESOURCE_RESEARCH[res];
  const tech = RESEARCH[techId];
  const techLevel = lvl(state, techId);
  const perLevel = res === 'oro' ? 2.5 : 5;
  add.push({ icon: tech.icon, label: `${tech.name} · nivel ${techLevel}`, value: eco.research[res], note: `+${String(perLevel).replace('.', ',')} % por nivel a la isla y los edificios${techLevel ? '' : ' (sin investigar)'}` });
  const closed = eco.closed;
  for (const col of state.colonies ?? []) {
    if (col.specialty !== res) continue;
    const raided = col.raidedUntil > t;
    add.push({ icon: '🚩', label: `${col.name} · colonia nivel ${col.level ?? 1}`, value: raided || closed ? 0 : colonyYield(col), note: raided ? 'saqueada: no produce por ahora' : closed ? 'tu puerto está en manos enemigas' : '' });
  }
  if (res === 'oro' && eco.taxes) add.push({ icon: '👷', label: 'Impuestos de los trabajadores libres', value: eco.taxes });
  const subtotal = add.reduce((a, r) => a + r.value, 0);

  const mult = [];
  const coloso = lvl(state, 'coloso');
  if (coloso) mult.push({ icon: BUILDINGS.coloso.icon, label: `${BUILDINGS.coloso.name} · nivel ${coloso}`, pct: 0.05 * coloso });
  if ((state.buffs?.cosecha ?? 0) > t) mult.push({ icon: POWERS.cosecha.icon, label: POWERS.cosecha.name, pct: 0.25 * powerScale(state, 'cosecha') });
  if ((state.buffs?.olimpo ?? 0) > t) mult.push({ icon: '✨', label: 'Bendición del Olimpo', pct: FEATS.reward.blessing });
  if ((state.buffs?.ceniza ?? 0) > t) mult.push({ icon: '🌫️', label: 'Ceniza del perjuro', pct: -FEATS.perjury.ash });
  const event = worldEventAt(t).event;
  if (eco.eventBonus[res]) mult.push({ icon: event.icon, label: event.name, pct: eco.eventBonus[res] });
  if (res === 'comida' && wonderBonus(state, 'comida')) mult.push({ icon: '🏛️', label: 'Maravillas de tus continentes', pct: wonderBonus(state, 'comida') });
  for (const r of state.relics ?? []) {
    const relic = RELICS[r.id];
    if (r.equipped && relic && (relic.stat === 'produccion' || (relic.stat === res && (res === 'comida' || res === 'oro')))) mult.push({ icon: relic.icon, label: relic.name, pct: relic.value });
  }

  const sub = [];
  if (eco.tribute[res]) sub.push({ icon: '🦅', label: 'Tributo para los invasores', value: eco.tribute[res] });
  if (res === 'comida' && eco.upkeep) sub.push({ icon: '🍖', label: 'Comida de las tropas y los barcos', value: eco.upkeep });
  if (res === 'oro' && eco.pay) sub.push({ icon: '💰', label: 'Paga de las tropas y los barcos', value: eco.pay });
  const starving = eco.net.comida < 0 && (state.resources?.comida ?? 0) < 1;
  return { add, subtotal, mult, bonus: eco.gross[res] - subtotal, gross: eco.gross[res], sub, starving, net: starving ? eco.hungry[res] : eco.net[res] };
}

/**
 * La curva con la que crecen las islas neutrales: (puntos / NEUTRAL_POINTS) ^ NEUTRAL_EXP. Calibrada
 * para que una ciudad equilibrada las vea como antes, cuando crecían con lo que producen sus edificios
 * (con los productores a nivel 10, unas 6,5 veces).
 */
const NEUTRAL_POINTS = 25;
const NEUTRAL_EXP = 0.36;

/**
 * Cuánto crecen para ti los bárbaros, los piratas y los tritones de las islas neutrales (y su
 * botín): según tus puntos, es decir, todo lo que has invertido (edificios, investigaciones, tropas y
 * colonias), no solo tus minas. Así da igual dónde gastes: subir la producción ya no los hace más
 * duros que hacer ejército.
 */
export function neutralScale(state) {
  return pointsScale(pointsOf(state));
}

/** La misma curva para unos puntos cualesquiera (la horda la usa con la media de sus colonos). */
export function pointsScale(points) {
  return Math.max(1, Math.round((Math.max(0, points) / NEUTRAL_POINTS) ** NEUTRAL_EXP * 100) / 100);
}

/** Si el puerto de la ciudad está cerrado por un bloqueo o una ocupación enemiga. */
export function portClosed(state) {
  return !!(state.blockade || state.occupied);
}

/** Lo que nadie puede robar ni quemar de cada recurso (el mismo mínimo para todos, ver PROTECTED_AMOUNT). */
export function protectedAmount() {
  return PROTECTED_AMOUNT;
}

// ── Templo ───────────────────────────────────────────────────────────────────

/** Favor por hora: 4 por nivel de templo hasta el 5 y 2 por cada nivel más. */
export function favorRate(state, t = state.lastUpdate) {
  const n = lvl(state, 'templo');
  // (un poco menos que antes: un 20 % menos en cada nivel)
  return (3.2 * Math.min(n, 5) + 1.6 * Math.max(0, n - 5)) * universe.speed * (worldEventAt(t).event?.favor ?? 1) * (1 + relicBonus(state, 'favor'));
}

/** El favor que se puede acumular: FAVOR_MAX con cualquier templo (sin templo, nada). */
export function favorMax(state) {
  return lvl(state, 'templo') ? FAVOR_MAX : 0;
}

// ── Clasificación ────────────────────────────────────────────────────────────

/**
 * Cuánto cuentan para tu clasificación militar las bajas de un ataque a otro jugador: según su
 * tamaño frente al tuyo (sus puntos / los tuyos), entre ANTI_BULLY.honor.min y max.
 */
export function pvpHonor(myScore, theirScore) {
  const { min, max } = ANTI_BULLY.honor;
  if (!(myScore > 0)) return 1;
  return Math.min(max, Math.max(min, Math.round((theirScore / myScore) * 100) / 100));
}

/** Un punto por cada 100 recursos invertidos. */
export function scoreOf(spent) {
  return Math.floor(spent / 100);
}

/**
 * Lo que valen (en recursos) las tropas y los barcos que tienes vivos —en casa, en el mar, en tus
 * bases y guarniciones— y los que se están entrenando. Cuentan en los puntos mientras existen: si
 * caen en combate, desertan o los licencias, esos puntos se pierden.
 */
export function armyValue(state) {
  let total = 0;
  for (const [id, n] of Object.entries(totalUnits(state))) if (n > 0 && UNITS[id]) total += n * sum(UNITS[id].cost ?? {});
  for (const queue of Object.values(state.training ?? {})) {
    for (const b of queue ?? []) total += Math.max(0, b.count - b.done) * sum(b.cost ?? {});
  }
  return total;
}

/** Los puntos: lo invertido en la ciudad (edificios, investigaciones, colonias…) y lo que vale tu ejército. */
export function pointsOf(state) {
  return scoreOf((state.stats?.spent ?? 0) + armyValue(state));
}

export function sum(cost) {
  return Object.values(cost).reduce((a, b) => a + b, 0);
}

export function storageCapacity(state) {
  return Math.floor(1500 * 1.6 ** lvl(state, 'almacen') * (1 + 0.1 * lvl(state, 'logistica')));
}

/** Cuánto recibes por cada unidad de `from` al cambiarla por `to` en el mercado. */
export function tradeRate(state, from, to, t = state.lastUpdate) {
  const fair = worldEventAt(t).event?.trade ?? 0;
  // El mercado cobra impuestos altos (entre el 75 % y el 40 %): sale más a cuenta comerciar con otros
  // jugadores. Comprar oro, que escasea, sale aún peor (la mitad)
  const gold = to === 'oro' ? MARKET_GOLD : 1;
  const efficiency = (Math.min(0.6, 0.25 + 0.02 * lvl(state, 'mercado') + 0.005 * lvl(state, 'comercio')) + fair) * gold;
  return (RESOURCES[from].value / RESOURCES[to].value) * efficiency;
}

// ── Requisitos ───────────────────────────────────────────────────────────────

/** El nivel de ayuntamiento que hace falta para subir el edificio `id` hasta `level` (ver TOWN_HALL_GATE). */
export function townHallFor(id, level) {
  const G = TOWN_HALL_GATE;
  if (id === 'ayuntamiento' || level <= G.free) return 0;
  return G.need * Math.ceil((level - G.free) / G.every);
}

/** Lo que pide el edificio `id` para llegar a `level`: sus requisitos y el ayuntamiento que toque. */
export function upgradeRequires(id, level) {
  const req = { ...(BUILDINGS[id].requires ?? {}) };
  const hall = townHallFor(id, level);
  if (hall > (req.ayuntamiento ?? 0)) req.ayuntamiento = hall;
  return req;
}

/** Requisitos no cumplidos: [{ id, level, kind: 'building' | 'research' }]. */
export function missingRequirements(state, requires = {}) {
  return Object.entries(requires)
    .filter(([id, need]) => lvl(state, id) < need)
    .map(([id, need]) => ({ id, level: need, kind: BUILDINGS[id] ? 'building' : 'research' }));
}

export function canAfford(resources, cost) {
  return Object.entries(cost).every(([res, n]) => resources[res] >= n);
}

export function requirementName(req) {
  return req.kind === 'building' ? BUILDINGS[req.id].name : RESEARCH[req.id].name;
}

export { HOUR_MS };
