import { clock, universe } from '../config.js';
import {
  ACHIEVEMENTS,
  BANNER_COLORS,
  BLOCKADE,
  BANNER_EMBLEMS,
  BASIC_RELIC_CHANCE,
  BUILDINGS,
  BUILDING_KEYS,
  CANCEL_REFUND,
  TRAIN_CANCEL_REFUND,
  DISMISS_REFUND,
  COLONY,
  COLONY_RAID,
  HORDE,
  DAILY_REWARDS,
  DAILY_TOWN_BONUS,
  DAILY_TASKS,
  DAILY_TASK_BONUS,
  REWARD_HOURS,
  DAILY_TASK_REWARD,
  ANTI_BULLY,
  DEFENSE,
  FLEET_COST,
  WRECK,
  DIPLOMACY,
  HERO,
  HOSTILE_MISSIONS,
  HERO_SKILLS,
  FEATS,
  FEAT_THEMES,
  ISLAND_TYPES,
  MERCENARIES,
  EXOTIC_MERC_RESEARCH,
  MERCENARY_HOURS,
  JOINT_MAX,
  KRAKEN_RULES,
  LAIR_DEFENSE,
  krakenPower,
  LAND_UNITS,
  OCCUPATION,
  OUTPOST_MISSIONS,
  PLAYER_UNITS,
  POWERS,
  PVP_RANGE,
  WATCH_MAX,
  EXPEDITION,
  PROTECTION,
  QUESTS,
  RELICS,
  RELIC_RARITY,
  RELIC_SLOTS,
  RESEARCH,
  RESEARCH_KEYS,
  RESOURCES,
  RESOURCE_KEYS,
  SPY_TIERS,
  STARTING_RESOURCES,
  UNITS,
  VACATION,
  VISITORS,
  WONDERS,
  WONDER_LEVELS,
  WONDER_RESOURCES,
  WORK,
  CONSECRATION,
  GODS,
} from './data.js';
import { featHours, featPower, featProd, forgeRoom, forgeValue } from './feats.js';
import { distance, macedonianArmy, MACEDONIAN_RAID, withoutGold } from './world.js';
import { fmtEs } from './num.js';
import { assault, attackOf, battle, combineGroups, count, fieldBattle, hasCombat, keepAboard, seatsOf, seatsUsed, shareSurvivors, siegeOf, splitBag, splitForces } from './combat.js';
import {
  HOUR_MS,
  buildSeconds,
  buildingMax,
  canAfford,
  colonyCost,
  colonyUpgrade,
  colonyYield,
  costFor,
  economy,
  favorMax,
  favorRate,
  fleetSlots,
  mercenaryCost,
  hasWorkers,
  maxColonies,
  missingRequirements,
  upgradeRequires,
  multiplyCost,
  neutralScale,
  playerCombat,
  shelterRoom,
  pvpHonor,
  portClosed,
  protectedAmount,
  researchCost,
  researchMax,
  researchSeconds,
  pointsOf,
  relicBonus,
  storageCapacity,
  totalUnits,
  wonderLevel,
  wonderOf,
  worldEventAt,
  sum,
  tradeRate,
  travelSeconds,
  unitCargo,
  merchantHold,
  unitSeconds,
  wallBonus,
  navalDefense,
  spyGuard,
  spyRisk,
  spyTier,
  powerScale,
  consecrationCost,
  consecrationSeconds,
} from './rules.js';

export const SAVE_VERSION = 7;
const MAX_REPORTS = 40;
/** Informes anclados como máximo (no cuentan para los 40 ni se borran solos). */
export const MAX_PINNED_REPORTS = 15;
const MAX_NOTES = 30;

// Piratas: el primer asalto llega un rato después de que el ayuntamiento alcance
// el nivel 3; luego, cada 4-7 horas. Se avistan 20 minutos antes de llegar.
const RAID_TOWN_LEVEL = 3;
// Los piratas: el primero, un día después de llegar al ayuntamiento 3; luego, cada 3 o 4 días
// (unas dos veces por semana)
const RAID_FIRST_H = 24;
const RAID_MIN_H = 72;
const RAID_MAX_H = 96;
const RAID_WARNING_MIN = 20;
const RAID_THEFT = 0.2;
// Se saquea todo lo que haya a la vista (menos lo protegido) mientras quepa en los barcos
const LOOT_SHARE = 1;
/** Con qué parte de su botín vuelven a poblarse las islas arrasadas. */
const RAZED_STOCK = 0.5;
const VISIT_MIN_H = 3;
const VISIT_MAX_H = 6;
const ACTIVE_QUESTS = 3;
/** Por debajo de estos puntos nadie te puede atacar (ni tú a otros jugadores). */
export const NEWBIE_POINTS = PROTECTION.newbiePoints;
export const NEWBIE_DAYS = PROTECTION.newbieDays;

const hours = (h) => (h * HOUR_MS) / universe.speed;

/** Partida nueva de un jugador cuya isla es `home`. */
export function newState({ now = clock.now(), home, name }) {
  const buildings = {};
  for (const id of BUILDING_KEYS) buildings[id] = BUILDINGS[id].startLevel ?? 0;
  const research = {};
  for (const id of RESEARCH_KEYS) research[id] = 0;
  const units = {};
  for (const id of PLAYER_UNITS) units[id] = 0;
  return {
    version: SAVE_VERSION,
    name,
    home,
    resources: { ...STARTING_RESOURCES },
    buildings,
    research,
    units,
    queue: null,
    researchQueue: null,
    training: { cuartel: [], puerto: [] },
    missions: [],
    known: {},
    colonies: [],
    raid: null,
    nextRaidAt: null,
    reports: [],
    notes: [],
    favor: 0,
    // El dios al que está consagrado el templo (ver GODS) y la consagración en curso
    god: null,
    consecration: null,
    buffs: {},
    stats: { spent: 0, victories: 0, raidsRepelled: 0, expeditions: 0, powers: 0, treasures: 0, kraken: 0, lairs: 0, pvpWins: 0, trades: 0, transports: 0, kills: 0, loot: 0, conquests: 0, donated: 0, contestWins: 0, trained: 0, explorations: 0, exchanges: 0, upgrades: 0, researched: 0, sabotages: 0, feats: 0, featTop: 0, featHeart: 0, featNavarch: 0, featHydra: 0 },
    daily: { last: null, streak: 0, best: 0 },
    hero: null,
    quests: { claimed: [] },
    visitor: null,
    nextVisitAt: null,
    vacation: null,
    vacationReadyAt: 0,
    // Quién bloquea tu puerto u ocupa tu ciudad: { by, name, mission, since, until } (y `owed` en la ocupación)
    blockade: null,
    occupied: null,
    // Protección tras librarse de un bloqueo o una ocupación, y ataques lanzados contra cada jugador ({ uid, t })
    shieldFrom: 0,
    shieldUntil: 0,
    hits: [],
    // Gesta a la que te han convocado ({ k, site, theme, pledgedAt, result }) y hasta cuándo no puedes jurar por perjuro
    feat: null,
    perjuryUntil: 0,
    // Emblemas del estandarte ganados (además de los de siempre)
    emblems: [],
    // Estatua de una gesta ganada en tu isla: { theme, until }
    statue: null,
    startedAt: now,
    seq: 1,
    lastUpdate: now,
  };
}

/** Completa una partida guardada con los campos que se hayan añadido después. */
export function upgradeState(saved) {
  const base = newState({ now: saved.lastUpdate, home: saved.home, name: saved.name });
  return {
    ...base,
    ...saved,
    version: SAVE_VERSION,
    resources: { ...base.resources, ...saved.resources },
    buildings: { ...base.buildings, ...saved.buildings },
    research: { ...base.research, ...saved.research },
    units: { ...base.units, ...saved.units },
    training: { ...base.training, ...saved.training },
    stats: { ...base.stats, ...saved.stats },
    daily: { ...base.daily, ...saved.daily },
    quests: { claimed: saved.quests?.claimed ?? [] },
    // Ya no hay colonias de oro: las de antes dan cristal
    colonies: (saved.colonies ?? base.colonies).map(withoutGold),
    ...migrateResearch(saved),
    ...migrateHero(saved),
    title: migrateTitle(saved),
  };
}

/**
 * El almirante llegaba hasta el nivel 30 y ahora solo hasta el 10: quien lo tenía más alto se
 * queda en el 10 con las habilidades a cero y sus 10 puntos para repartirlos de nuevo (y un aviso).
 */
function migrateHero(saved) {
  const h = saved.hero;
  if (!h || h.level <= HERO.maxLevel) return {};
  const seq = saved.seq ?? 0;
  const note = {
    id: seq,
    t: saved.lastUpdate,
    text: `🎖️ El almirante llega ahora como mucho al nivel ${HERO.maxLevel}: ${h.name} se queda en él y recuperas sus ${HERO.maxLevel} puntos de habilidad para repartirlos de nuevo.`,
    kind: 'info',
  };
  return {
    seq: seq + 1,
    notes: [...(saved.notes ?? []), note].slice(-MAX_NOTES),
    hero: { ...h, level: HERO.maxLevel, xp: HERO.xpFor(HERO.maxLevel), points: HERO.maxLevel, skills: Object.fromEntries(Object.keys(HERO_SKILLS).map((k) => [k, 0])) },
  };
}

/**
 * «Azote de reyes» y «Azote de Tifón» compartían el id `azote`. El de las gestas es ahora
 * `azotegesta`: quien llevaba `azote` de título sin haber ganado el de reyes, llevaba el de Tifón.
 */
function migrateTitle(saved) {
  const t = saved.title ?? null;
  if (t === 'azote' && !((saved.stats?.pvpWins ?? 0) >= 5) && (saved.stats?.featTop ?? 0) >= 1) return 'azotegesta';
  return t;
}

/**
 * Investigaciones que han cambiado:
 * - Equitación tiene niveles y la caballería pide el 2: quien ya la tenía (el único nivel de antes,
 *   en partidas sin Cartas náuticas) la conserva.
 * - La Doma de elefantes se quitó unos días (los elefantes pasaron a Equitación 4) y ha vuelto: a
 *   quien llegó entonces a Equitación 4 se le da hecha, para que no pierda los elefantes.
 */
function migrateResearch(saved) {
  const research = { ...saved.research };
  let changed = false;
  if (!('cartas' in research) && research.equitacion === 1) {
    research.equitacion = 2;
    changed = true;
  }
  if (!('elefantes' in research) && (research.equitacion ?? 0) >= 4) {
    research.elefantes = 1;
    changed = true;
  }
  // Versión 7: las investigaciones largas pasan a 20 niveles con la mitad de efecto cada uno; se
  // duplica el nivel para conservar lo ganado (y el de la que se esté investigando)
  const out = {};
  if ((saved.version ?? 0) < 7) {
    for (const [id, r] of Object.entries(RESEARCH)) if (r.long && research[id] > 0) research[id] = Math.min(r.maxLevel, research[id] * 2);
    if (RESEARCH[saved.researchQueue?.id]?.long) out.researchQueue = { ...saved.researchQueue, level: Math.min(RESEARCH[saved.researchQueue.id].maxLevel, saved.researchQueue.level * 2) };
    changed = true;
  }
  if (!changed) return out;
  return { ...out, research: { ...newState({ now: saved.lastUpdate, home: saved.home, name: saved.name }).research, ...research } };
}

/**
 * Estado y reglas de la partida de un jugador. Todo se calcula a partir de
 * marcas de tiempo: `#advance` procesa en orden cronológico cada suceso (obras,
 * investigaciones, reclutas, flotas, piratas…) y acumula la producción entre
 * uno y otro.
 *
 * El mismo código corre en dos sitios:
 * - En el servidor (`mode: 'server'`) es el árbitro: procesa los sucesos.
 * - En el navegador (`mode: 'mirror'`) es un espejo: solo hace correr la
 *   producción hasta el siguiente suceso y avisa (`due`) para pedir al
 *   servidor el estado nuevo. Las acciones las decide siempre el servidor.
 *
 * `world` da acceso a las islas compartidas (ver server/WorldServer.js y
 * net/ClientWorld.js).
 *
 * Eventos: 'change' (cualquier cambio que no sea el goteo de recursos) y
 * 'notify' (detail: { text, kind }).
 */
export class Game extends EventTarget {
  #notes = [];
  #dirty = false;

  constructor({ state, world, userId, mode = 'server' }) {
    super();
    this.state = upgradeState(state);
    this.world = world;
    this.userId = userId;
    this.mode = mode;
    this.due = false;
    this.busy = false;
    if (mode === 'server') {
      this.#ensureRaid(this.state.lastUpdate);
      this.#ensureVisits(this.state.lastUpdate);
    }
  }

  get mirror() {
    return this.mode === 'mirror';
  }

  now() {
    return clock.now();
  }

  // ── Lectura ────────────────────────────────────────────────────────────────

  level(id) {
    return this.state.buildings[id] ?? 0;
  }

  researchLevel(id) {
    return this.state.research[id] ?? 0;
  }

  get name() {
    return this.state.name;
  }

  get homeIsland() {
    return this.world.island(this.state.home);
  }

  get resources() {
    return this.state.resources;
  }

  get queue() {
    return this.state.queue;
  }

  get researchQueue() {
    return this.state.researchQueue;
  }

  get units() {
    return this.state.units;
  }

  get missions() {
    return this.state.missions;
  }

  get raid() {
    return this.state.raid;
  }

  /** El ejército macedonio que viene hacia tu ciudad, si viene alguno. */
  get macedon() {
    return this.state.macedon ?? null;
  }

  get reports() {
    return this.state.reports;
  }

  get unreadReports() {
    return this.state.reports.filter((r) => !r.read).length;
  }

  get stats() {
    return this.state.stats;
  }

  get favor() {
    return this.state.favor;
  }

  get visitor() {
    return this.state.visitor;
  }

  favorRate() {
    return favorRate(this.state, this.now());
  }

  favorMax() {
    return favorMax(this.state);
  }

  /** Hasta cuándo dura un efecto divino (0 si no está activo). */
  /** Hasta cuándo no se puede volver a invocar el poder `id` (0 si ya se puede). */
  powerReady(id, now = this.now()) {
    const until = this.state.powerReady?.[id] ?? 0;
    return until > now ? until : 0;
  }

  /** Con Viento favorable activo, las flotas que zarpan van al doble de rápido. */
  #wind(now = this.now()) {
    return (this.state.buffs.viento ?? 0) > now ? 2 : 1;
  }

  buffUntil(id, now = this.now()) {
    const until = this.state.buffs[id] ?? 0;
    return until > now ? until : 0;
  }

  /** Unidades de un tipo contando las que están en el mar. */
  armyCount(id) {
    return (this.state.units[id] ?? 0) + this.state.missions.reduce((a, m) => a + (m.units[id] ?? 0), 0);
  }

  landArmy() {
    return LAND_UNITS.reduce((a, id) => a + this.armyCount(id), 0);
  }

  known(id) {
    return this.state.known[id] ?? null;
  }

  exploredCount() {
    return Object.entries(this.state.known).filter(([id, k]) => k.explored && this.world.island(id)?.type !== 'brumas').length;
  }

  /** Distancia en leguas desde tu isla. */
  distanceTo(id) {
    const a = this.homeIsland;
    const b = this.world.island(id);
    return a && b ? distance(a, b) : Infinity;
  }

  /** Distancia en leguas entre dos islas cualesquiera. */
  distanceBetween(from, to) {
    const a = this.world.island(from);
    const b = this.world.island(to);
    return a && b ? distance(a, b) : Infinity;
  }

  /** Flotas que ocupan un hueco del puerto (los convoyes del tributo no). */
  fleetsAtSea() {
    // (las guarniciones de las colonias están en tierra: no ocupan una flota; los mercaderes de un
    // trato del mercado tampoco, para que comerciar no te deje sin poder zarpar)
    return this.state.missions.filter((m) => m.type !== 'tributo' && m.type !== 'comercio' && !(m.type === 'guarnicion' && m.phase === 'estacionada')).length;
  }

  /** Ciudades que ocupan tus tropas (sus misiones estacionadas). */
  occupations() {
    return this.state.missions.filter((m) => m.type === 'invadir' && m.phase === 'estacionada');
  }

  /** Tus tropas desplegadas en tus colonias (una guarnición por colonia). */
  garrisons() {
    return this.state.missions.filter((m) => m.type === 'guarnicion' && m.phase === 'estacionada');
  }

  /** Desde dónde pueden zarpar tus flotas además de la capital: ciudades ocupadas y colonias con guarnición. */
  bases() {
    return [...this.occupations(), ...this.garrisons()];
  }

  /** Si tu puerto está cerrado por un bloqueo o una ocupación enemiga. */
  portClosed() {
    return portClosed(this.state);
  }

  /** Hasta cuándo está tu ciudad a salvo de bloqueos e invasiones (o null). */
  shield(now = this.now()) {
    return isShielded(this.state.shieldFrom, this.state.shieldUntil, now) ? this.state.shieldUntil : null;
  }

  /** Ataques, invasiones y bloqueos que has lanzado contra el jugador `uid` en las últimas 24 horas. */
  attacksOn(uid, now = this.now()) {
    const since = now - hours(24);
    return (this.state.hits ?? []).filter((h) => h.uid === uid && h.t > since).length;
  }

  // ── Misiones (objetivos) ───────────────────────────────────────────────────

  /** Las próximas misiones sin reclamar, con su progreso. */
  activeQuests() {
    const claimed = new Set(this.state.quests.claimed);
    return QUESTS.filter((q) => !claimed.has(q.id))
      .slice(0, ACTIVE_QUESTS)
      .map((q) => {
        const [current, target] = q.goal(this);
        return { ...q, reward: this.#atLeastHours(q.reward, REWARD_HOURS.quest), current, target, done: current >= target };
      });
  }

  questsLeft() {
    return QUESTS.length - this.state.quests.claimed.length;
  }

  claimableQuests() {
    return this.activeQuests().filter((q) => q.done).length + this.dailyTasks().filter((t) => t.done && !t.claimed).length;
  }

  // ── Encargos diarios ───────────────────────────────────────────────────────

  /** Al empezar el día se eligen tres encargos entre los posibles (lo decide el servidor). */
  #ensureTasks(now) {
    const day = Math.floor(now / 86_400_000);
    if (this.state.tasks?.day === day) return;
    // Una foto al día del imperio, para la gráfica del perfil (las últimas cuatro semanas)
    const army = Object.values(this.state.units).reduce((a, b) => a + b, 0) + this.state.missions.reduce((a, m) => a + count(m.units), 0);
    this.state.history = [...(this.state.history ?? []).filter((h) => h.day !== day), { day, points: this.score(), army }].slice(-28);
    const eligible = Object.entries(DAILY_TASKS)
      .filter(([, t]) => Object.entries(t.requires ?? {}).every(([b, n]) => this.level(b) >= n))
      .map(([id]) => id);
    // Barajado con una semilla del día y del jugador: siempre los mismos ese día
    let seed = (day * 2654435761 + Number(this.userId ?? 0) * 40503) >>> 0;
    const rand = () => ((seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 4294967296);
    for (let i = eligible.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [eligible[i], eligible[j]] = [eligible[j], eligible[i]];
    }
    const town = Math.max(1, this.level('ayuntamiento'));
    const picks = eligible.slice(0, 3).map((id) => ({ id, need: DAILY_TASKS[id].need(town) }));
    const base = {};
    for (const p of picks) base[DAILY_TASKS[p.id].stat] = this.state.stats[DAILY_TASKS[p.id].stat] ?? 0;
    this.state.tasks = { day, town, picks, base, claimed: [] };
    this.#dirty = true;
  }

  /** Los encargos de hoy con lo que llevas de cada uno. */
  dailyTasks() {
    const t = this.state.tasks;
    if (!t) return [];
    return t.picks.map((p) => {
      const def = DAILY_TASKS[p.id];
      const progress = Math.floor((this.state.stats[def.stat] ?? 0) - (t.base[def.stat] ?? 0));
      return { ...p, icon: def.icon, text: def.text(p.need), progress: Math.min(progress, p.need), done: progress >= p.need, claimed: t.claimed.includes(p.id) };
    });
  }

  /**
   * Una recompensa que vale al menos `hours` horas de tu producción: con poca, la misma; con mucha,
   * la misma mezcla multiplicada (el favor no cambia).
   */
  #atLeastHours(reward, hours) {
    const { favor, ...rest } = reward;
    const value = Object.entries(rest).reduce((a, [r, n]) => a + n * RESOURCES[r].value, 0);
    const k = value > 0 ? Math.max(1, (featProd(this.state).value * hours) / value) : 1;
    const out = Object.fromEntries(Object.entries(rest).map(([r, n]) => [r, Math.round(n * k)]));
    return favor ? { ...out, favor } : out;
  }

  /** Lo que se gana además al cumplir todos los encargos del día (el favor, solo con templo). */
  taskBonus() {
    const { favor, ...rest } = this.#atLeastHours(DAILY_TASK_BONUS, REWARD_HOURS.taskBonus);
    return favorMax(this.state) > 0 ? { ...rest, favor } : rest;
  }

  /** Recompensa de un encargo. */
  taskReward() {
    const k = 1 + 0.3 * (Math.max(1, this.state.tasks?.town ?? 1) - 1);
    const out = {};
    for (const [r, n] of Object.entries(DAILY_TASK_REWARD)) out[r] = Math.round(n * k);
    return this.#atLeastHours(out, REWARD_HOURS.task);
  }

  claimTask(id, now = this.now()) {
    this.#advance(now);
    const task = this.dailyTasks().find((x) => x.id === id);
    if (!task) return this.#fail('Ese encargo no es de hoy.');
    if (task.claimed) return this.#fail('Ya has cobrado ese encargo.');
    if (!task.done) return this.#fail('Todavía no lo has terminado.');
    const reward = this.taskReward();
    this.#gain(reward);
    this.state.tasks.claimed.push(id);
    let text = `📜 Encargo cumplido: ${fmtBag(reward)}`;
    if (this.state.tasks.claimed.length === this.state.tasks.picks.length) {
      const { favor = 0, ...rest } = this.taskBonus();
      this.#gain(rest);
      const got = favor ? this.#addFavor(favor) : 0;
      text += ` · ¡y todos los de hoy! ${fmtBag(rest)}${got ? ` · 🙏 ${got}` : ''}`;
    }
    this.#note(text, 'success');
    return this.#done();
  }

  // ── Recompensa diaria y logros ─────────────────────────────────────────────

  /** Estado de la recompensa diaria: si se puede reclamar hoy y qué toca. */
  dailyStatus(now = this.now()) {
    const today = Math.floor(now / 86_400_000);
    const d = this.state.daily;
    const available = d.last !== today;
    const streak = available ? (d.last === today - 1 ? d.streak + 1 : 1) : d.streak;
    const day = ((streak - 1) % DAILY_REWARDS.length) + 1;
    const k = 1 + DAILY_TOWN_BONUS * Math.max(0, this.level('ayuntamiento') - 1);
    const reward = {};
    for (const [res, n] of Object.entries(DAILY_REWARDS[day - 1])) reward[res] = res === 'favor' ? n : Math.round(n * k);
    return { available, streak, day, reward, today };
  }

  /** Los logros: los de esta partida y los que la cuenta ganó en otros universos (`extraAchievements`). */
  achievements() {
    const extra = this.extraAchievements ?? [];
    return ACHIEVEMENTS.filter((a) => a.check(this) || extra.includes(a.id)).map((a) => a.id);
  }

  /** Solo los ganados en esta partida. */
  ownAchievements() {
    return ACHIEVEMENTS.filter((a) => a.check(this)).map((a) => a.id);
  }

  // ── Modo vacaciones ────────────────────────────────────────────────────────

  /** Si estás de vacaciones (y cuándo puedes volver) o, si no, si puedes irte y por qué no. */
  vacationStatus(now = this.now()) {
    const s = this.state;
    if (s.vacation) return { active: true, since: s.vacation.since, until: s.vacation.until, canEnd: now >= s.vacation.until };
    const attacked = this.world.underAttack ? this.world.underAttack(this.userId) : !!this.incoming?.length;
    let reason = null;
    if (s.missions.length) reason = 'Tienes flotas en el mar o tropas de apoyo fuera: espera a que vuelvan.';
    else if (s.occupied) reason = `${s.occupied.name} ocupa tu ciudad: libérala antes.`;
    else if (s.blockade) reason = `${s.blockade.name} bloquea tu puerto: rompe antes el bloqueo.`;
    else if (s.raid) reason = 'Hay piratas a la vista: defiende antes tu isla.';
    else if (attacked) reason = 'Una flota enemiga viene hacia tu isla.';
    else if ((s.vacationReadyAt ?? 0) > now) reason = 'Acabas de volver de vacaciones.';
    return { active: false, reason, readyAt: s.vacationReadyAt ?? 0 };
  }

  startVacation(now = this.now()) {
    this.#advance(now);
    const st = this.vacationStatus(now);
    if (st.active) return this.#fail('Ya estás de vacaciones.');
    if (st.reason) return this.#fail(st.reason);
    this.state.vacation = { since: now, until: now + hours(VACATION.minHours) };
    this.#note('🏖️ Modo vacaciones: tu isla descansa y nadie la puede atacar.', 'success');
    return this.#done();
  }

  endVacation(now = this.now()) {
    this.#advance(now);
    const s = this.state;
    if (!s.vacation) return this.#fail('No estás de vacaciones.');
    if (now < s.vacation.until) return this.#fail(`Las vacaciones duran al menos ${VACATION.minHours} horas.`);
    s.vacation = null;
    s.vacationReadyAt = now + hours(VACATION.cooldownHours);
    // Que los piratas y los visitantes no lleguen todos de golpe al volver
    if (s.nextRaidAt) s.nextRaidAt = Math.max(s.nextRaidAt, now + hours(RAID_MIN_H));
    if (s.nextVisitAt) s.nextVisitAt = Math.max(s.nextVisitAt, now + hours(1));
    this.#note('⚓ ¡Bienvenido de vuelta! Tu isla vuelve a producir.', 'success');
    return this.#done();
  }

  // ── Almirante ──────────────────────────────────────────────────────────────

  get hero() {
    return this.state.hero;
  }

  /** Dónde está el almirante: 'casa', 'mision' o 'herido' (null si no hay). */
  heroStatus(now = this.now()) {
    const h = this.state.hero;
    if (!h) return null;
    if (h.mission != null && this.state.missions.some((m) => m.id === h.mission)) return 'mision';
    if ((h.woundedUntil ?? 0) > now) return 'herido';
    return 'casa';
  }

  /** Cuánto más grandes ves las islas neutrales (sus bárbaros y su botín) por cómo es tu ciudad. */
  neutralScale() {
    return neutralScale(this.state);
  }

  /** Bono de una habilidad (0 si el almirante no está o no la tiene). */
  heroBonus(skill) {
    const h = this.state.hero;
    return h ? (h.skills[skill] ?? 0) * HERO_SKILLS[skill].per : 0;
  }

  // ── Clasificación ──────────────────────────────────────────────────────────

  score() {
    return pointsOf(this.state);
  }

  /** Protección de novato: con pocos puntos y en los primeros días nadie te ataca (se acaba con lo que llegue antes). */
  isProtected(now = this.now()) {
    return this.score() < NEWBIE_POINTS && now - (this.state.startedAt ?? 0) < NEWBIE_DAYS * 86_400_000;
  }

  /**
   * Si `view` (la ciudad de otro jugador) es demasiado débil para atacarla: tiene menos del 20 %
   * de tus puntos y no te ha atacado él hace poco (vale también en guerra).
   */
  tooWeak(view) {
    if (view?.type !== 'jugador') return false;
    if (!(view.score < this.score() * PROTECTION.weakRatio)) return false;
    return !this.world.attackedBy?.(this.userId, view.owner);
  }

  /** Ataques, invasiones y bloqueos que has lanzado contra `uid` en las últimas `h` horas. */
  hitsOn(uid, h, now = this.now()) {
    const since = now - hours(h);
    return (this.state.hits ?? []).filter((x) => x.uid === uid && x.t > since).length;
  }

  economy() {
    return economy(this.state, this.now());
  }

  protectedAmount() {
    return protectedAmount(this.state);
  }

  /** Producción neta por hora (con hambruna si no queda comida). */
  production() {
    const eco = economy(this.state, this.now());
    return this.starving(eco) ? eco.hungry : eco.net;
  }

  starving(eco = economy(this.state, this.now())) {
    return eco.net.comida < 0 && this.state.resources.comida < 1;
  }

  capacity() {
    return storageCapacity(this.state);
  }

  colonies() {
    return this.state.colonies;
  }

  maxColonies() {
    return maxColonies(this.state);
  }

  fleetSlots() {
    return fleetSlots(this.state);
  }

  combatBonus() {
    return playerCombat(this.state);
  }

  /** Información de la próxima mejora de un edificio. */
  nextUpgrade(id) {
    const level = this.level(id) + 1;
    const cost = costFor(id, level);
    return {
      level,
      maxed: level > buildingMax(id),
      cost,
      seconds: buildSeconds(this.state, id, level),
      missing: missingRequirements(this.state, upgradeRequires(id, level)),
      affordable: canAfford(this.state.resources, cost),
      exceedsStorage: Object.values(cost).some((n) => n > this.capacity()),
    };
  }

  /**
   * Por qué no se puede mejorar el edificio `id` mientras trabaja (la academia investigando, el
   * cuartel entrenando, el puerto botando barcos), o null. Una cosa a la vez: tampoco se investiga
   * ni se recluta en un edificio en obras (ver `closedForWorks`).
   */
  busyReason(id) {
    if (id === 'academia' && this.state.researchQueue) return 'La academia está investigando: podrás mejorarla cuando termine la investigación.';
    if (!this.state.training[id]?.length) return null;
    return id === 'puerto' ? 'El puerto está botando barcos: podrás mejorarlo cuando terminen.' : 'El cuartel está entrenando tropas: podrás mejorarlo cuando terminen.';
  }

  /** Por qué el edificio `id` no puede investigar ni reclutar ahora: está en obras. O null. */
  closedForWorks(id) {
    if (this.state.queue?.id !== id) return null;
    if (id === 'academia') return 'La academia está en obras: podrás investigar cuando termine la mejora.';
    return id === 'puerto' ? 'El puerto está en obras: podrás botar barcos cuando termine la mejora.' : 'El cuartel está en obras: podrás reclutar cuando termine la mejora.';
  }

  nextResearch(id) {
    const level = this.researchLevel(id) + 1;
    const maxed = level > researchMax(id);
    const cost = researchCost(id, level);
    return {
      level,
      maxed,
      cost,
      seconds: researchSeconds(this.state, id, level),
      missing: missingRequirements(this.state, RESEARCH[id].requires),
      affordable: canAfford(this.state.resources, cost),
      exceedsStorage: Object.values(cost).some((n) => n > this.capacity()),
    };
  }

  unitInfo(id) {
    const u = UNITS[id];
    return {
      cost: u.cost,
      seconds: unitSeconds(this.state, id),
      missing: missingRequirements(this.state, u.requires),
    };
  }

  /** Cuántas unidades de `id` podrías pagar ahora mismo. */
  maxAffordable(id) {
    let n = Infinity;
    for (const [res, c] of Object.entries(UNITS[id].cost)) n = Math.min(n, Math.floor(this.state.resources[res] / c));
    return Number.isFinite(n) ? n : 0;
  }

  /** Segundos hasta poder pagar `cost` al ritmo actual (Infinity si nunca). */
  secondsUntilAffordable(cost) {
    const prod = this.production();
    const cap = this.capacity();
    let worst = 0;
    for (const [res, n] of Object.entries(cost)) {
      const lack = n - this.state.resources[res];
      if (lack <= 0) continue;
      if (n > cap || prod[res] <= 0) return Infinity;
      worst = Math.max(worst, (lack / prod[res]) * 3600);
    }
    return worst;
  }

  /** Cola de un edificio de reclutamiento con la hora de fin de cada tanda. */
  training(building) {
    return this.state.training[building].map((b) => ({ ...b, end: b.start + b.count * b.each }));
  }

  tradeRate(from, to) {
    return tradeRate(this.state, from, to, this.now());
  }

  /** El evento del archipiélago que hay ahora (o null). */
  worldEvent(now = this.now()) {
    return worldEventAt(now);
  }

  colony(id) {
    return this.state.colonies.find((c) => c.id === id) ?? null;
  }

  /** Si tienes alguna colonia en el continente `id`. */
  hasColonyOn(id) {
    return this.state.colonies.some((c) => this.world.island(c.id)?.land === id);
  }

  /** Aportar recursos a la maravilla de un continente donde tienes colonia. */
  donateWonder(id, bag, now = this.now()) {
    this.#advance(now);
    const isl = this.world.island(id);
    if (!isl || isl.type !== 'continente') return this.#fail('Eso no es un continente.');
    if (!this.hasColonyOn(id)) return this.#fail('Necesitas una colonia en este continente para ayudar a levantar su maravilla.');
    if ((this.world.islandState(id)?.satrapyUntil ?? 0) > now) return this.#fail('El continente es ahora una satrapía del Gran Rey: nadie puede trabajar en su maravilla por un tiempo.');
    const gift = {};
    for (const r of WONDER_RESOURCES) {
      const n = Math.floor(Number(bag?.[r]) || 0);
      if (n > 0) gift[r] = n;
    }
    const total = sum(gift);
    if (!total) return this.#fail('Elige cuánta madera, piedra o cristal aportas.');
    if (!canAfford(this.state.resources, gift)) return this.#fail('No tienes tantos recursos.');
    const rt = this.world.islandState(id);
    if (wonderLevel(rt?.wonder?.progress) >= WONDER_LEVELS.length) return this.#fail('La maravilla ya está terminada.');
    const left = WONDER_LEVELS.at(-1) - (rt?.wonder?.progress ?? 0);
    if (total > left) return this.#fail(`Solo faltan ${fmtEs(left)} recursos para terminarla.`);
    this.#pay(gift);
    this.state.stats.donated = (this.state.stats.donated ?? 0) + total;
    this.world.donateWonder?.(id, this.userId, total, now);
    this.#note(`${WONDERS[wonderOf(isl)].icon} Aportas ${fmtBag(gift)} a la maravilla`, 'success');
    return this.#done();
  }

  // ── Mercenarios ────────────────────────────────────────────────────────────

  /**
   * Las compañías de la taberna: cuántos vienen, qué cuestan, si ya la has contratado hoy y si tu
   * taberna aún no llega a su nivel (`locked`: entonces dice cuántos vendrían al desbloquearla).
   */
  mercenaryOffers(now = this.now()) {
    const lvl = this.level('taberna');
    const day = Math.floor(now / 86_400_000);
    const hired = this.state.mercsHired?.day === day ? this.state.mercsHired.ids : [];
    return Object.entries(MERCENARIES).map(([id, m]) => {
      const locked = lvl < m.taberna;
      const count = Math.round(m.base + m.per * Math.max(0, lvl - m.taberna));
      const cost = mercenaryCost(m, count);
      // Los extranjeros, además, solo llegan con las Cartas náuticas
      const charts = !!m.exotic && this.researchLevel(EXOTIC_MERC_RESEARCH) < 1;
      return { id, ...m, count, cost, locked, charts, hired: hired.includes(id) };
    });
  }

  hireMercenaries(id, now = this.now()) {
    this.#advance(now);
    if (this.level('taberna') < 1) return this.#fail('Construye la taberna para contratar mercenarios.');
    const offer = this.mercenaryOffers(now).find((o) => o.id === id);
    if (!offer) return this.#fail('Esa compañía no existe.');
    if (offer.locked) return this.#fail(`Esa compañía solo viene a una taberna de nivel ${offer.taberna}.`);
    if (offer.charts) return this.#fail(`Los mercenarios extranjeros solo encuentran tu taberna si tienes ${RESEARCH[EXOTIC_MERC_RESEARCH].name}.`);
    if (offer.hired) return this.#fail('Esa compañía ya está contratada hoy. Mañana habrá otra.');
    if (!canAfford(this.state.resources, offer.cost)) return this.#fail('No tienes con qué pagarles.');
    this.#pay(offer.cost, false);
    this.state.units[offer.unit] += offer.count;
    const day = Math.floor(now / 86_400_000);
    this.state.mercsHired = { day, ids: [...(this.state.mercsHired?.day === day ? this.state.mercsHired.ids : []), id] };
    this.state.mercs = [...(this.state.mercs ?? []), { id, unit: offer.unit, count: offer.count, until: now + hours(MERCENARY_HOURS) }];
    this.#note(`${offer.icon} Llegan ${offer.count} × ${UNITS[offer.unit].name} a sueldo durante un día`, 'success');
    return this.#done();
  }

  /**
   * Bajas propias en combate: los mercenarios caen los primeros, así que se descuentan de sus
   * contratos (y al acabar el contrato solo se marchan los que siguen vivos, no tus tropas).
   */
  #mercsLost(lost) {
    if (!this.state.mercs?.length) return;
    for (const [unit, total] of Object.entries(lost ?? {})) {
      let n = total;
      for (const c of this.state.mercs) {
        if (n <= 0) break;
        if (c.unit !== unit) continue;
        const k = Math.min(n, c.count);
        c.count -= k;
        n -= k;
      }
    }
    this.state.mercs = this.state.mercs.filter((c) => c.count > 0);
  }

  /**
   * Dar de baja tropas o barcos que están en casa: dejan de comer y de cobrar, y se recupera el
   * DISMISS_REFUND (20 %) de la madera, la comida y el bronce que costaron (de lo demás, nada).
   * Si hay mercenarios de esa unidad, se van ellos primero, y por ellos no se recupera nada.
   */
  dismissUnits(id, n, now = this.now()) {
    this.#advance(now);
    if (!PLAYER_UNITS.includes(id)) return this.#fail('Esa unidad no existe.');
    const have = this.state.units[id] ?? 0;
    n = Math.floor(Number(n));
    if (!(n >= 1)) return this.#fail('Elige cuántas das de baja.');
    if (n > have) return this.#fail(`Solo tienes ${have} × ${UNITS[id].name} en casa.`);
    this.state.units[id] = have - n;
    const mercs = (this.state.mercs ?? []).filter((c) => c.unit === id).reduce((a, c) => a + c.count, 0);
    this.#mercsLost({ [id]: n });
    const own = n - Math.min(n, mercs);
    const back = {};
    for (const r of DISMISS_REFUND.resources) {
      const k = Math.floor((UNITS[id].cost?.[r] ?? 0) * own * DISMISS_REFUND.share);
      if (k > 0) back[r] = k;
    }
    for (const [r, k] of Object.entries(back)) this.state.resources[r] += k;
    this.#note(`${UNITS[id].emoji} Das de baja ${n} × ${UNITS[id].name}${Object.keys(back).length ? `: recuperas ${fmtBag(back)}` : ''}`, 'info');
    return this.#done();
  }

  /** Se acaba el contrato: se van los que queden (primero los de casa, luego los de las flotas). */
  #dismissMercs(c, t) {
    this.state.mercs = (this.state.mercs ?? []).filter((x) => x !== c);
    let left = c.count;
    const home = Math.min(left, this.state.units[c.unit] ?? 0);
    this.state.units[c.unit] -= home;
    left -= home;
    for (const m of this.state.missions) {
      if (left <= 0) break;
      const n = Math.min(left, m.units[c.unit] ?? 0);
      if (!n) continue;
      m.units[c.unit] -= n;
      if (!m.units[c.unit]) delete m.units[c.unit];
      left -= n;
    }
    const gone = c.count - left;
    if (gone > 0) this.#note(`${MERCENARIES[c.id]?.icon ?? '⚔️'} Termina el contrato: se van ${gone} × ${UNITS[c.unit].name}`, 'info');
  }

  // ── Título ─────────────────────────────────────────────────────────────────

  /**
   * Qué parte (en %) de los trabajadores de un edificio productor trabaja; el resto
   * comercia y paga impuestos en oro. 100 % es lo normal.
   */
  setWork(id, pct, now = this.now()) {
    this.#advance(now);
    if (!hasWorkers(id) || !this.level(id)) return this.#fail('Ese edificio no tiene trabajadores que repartir.');
    const n = Math.round(Number(pct) / WORK.step) * WORK.step;
    if (!Number.isFinite(n) || n < 0 || n > 100) return this.#fail('Elige un valor entre 0 y 100 %.');
    const work = { ...(this.state.work ?? {}) };
    if (n === 100) delete work[id];
    else work[id] = n;
    this.state.work = work;
    return this.#done();
  }

  /** Uno de tus logros como título junto a tu nombre ('' para no llevar ninguno). */
  setTitle(id, now = this.now()) {
    this.#advance(now);
    if (id && !this.achievements().includes(id)) return this.#fail('Todavía no has ganado ese logro.');
    this.state.title = id || null;
    return this.#done();
  }

  // ── Estandarte ─────────────────────────────────────────────────────────────

  setBanner(color, emblem, now = this.now()) {
    this.#advance(now);
    if (!BANNER_COLORS.includes(color) || !(BANNER_EMBLEMS.includes(emblem) || (this.state.emblems ?? []).includes(emblem))) return this.#fail('Ese estandarte no existe.');
    this.state.banner = { color, emblem };
    return this.#done();
  }

  // ── Reliquias ──────────────────────────────────────────────────────────────

  relics() {
    return (this.state.relics ?? []).map((r) => ({ ...r, ...RELICS[r.id] }));
  }

  /** Equipar o guardar una reliquia (como mucho RELIC_SLOTS a la vez). */
  equipRelic(id, on, now = this.now()) {
    this.#advance(now);
    const r = (this.state.relics ?? []).find((x) => x.id === id);
    if (!r) return this.#fail('No tienes esa reliquia.');
    if (on && !r.equipped && this.state.relics.filter((x) => x.equipped).length >= RELIC_SLOTS) return this.#fail(`Solo puedes llevar ${RELIC_SLOTS} reliquias a la vez.`);
    r.equipped = !!on;
    return this.#done();
  }

  /** Vender una reliquia a los coleccionistas del mercado. */
  sellRelic(id, now = this.now()) {
    this.#advance(now);
    const r = (this.state.relics ?? []).find((x) => x.id === id);
    if (!r) return this.#fail('No tienes esa reliquia.');
    const price = RELIC_RARITY[RELICS[id].rarity].sell;
    this.state.relics = this.state.relics.filter((x) => x !== r);
    this.#gain({ oro: price });
    this.#note(`${RELICS[id].emoji} Vendes ${RELICS[id].name} por 🪙 ${fmtEs(price)}`, 'success');
    return this.#done();
  }

  /**
   * Una reliquia de la rareza `rarity` que aún no tienes (o su valor en oro si ya las tienes todas).
   * Con `theme` (una gesta), primero las suyas.
   */
  #findRelic(t, where, rarity, theme = null) {
    const owned = new Set((this.state.relics ?? []).map((r) => r.id));
    // Las reliquias de una gesta solo salen en ella (y allí, antes que las demás)
    const free = Object.keys(RELICS).filter((id) => !owned.has(id) && RELICS[id].rarity === rarity && (!RELICS[id].source || RELICS[id].source === theme));
    const own = free.filter((id) => RELICS[id].source === theme);
    const pool = own.length ? own : free;
    const id = pool[Math.floor(Math.random() * pool.length)];
    if (!id) {
      this.#gain({ oro: RELIC_RARITY[rarity].sell });
      this.#note(`🏺 Ya tienes todas las reliquias ${RELIC_RARITY[rarity].name.toLowerCase()}s: te llevas 🪙 ${fmtEs(RELIC_RARITY[rarity].sell)}`, 'success');
      return;
    }
    const def = RELICS[id];
    this.state.relics = [...(this.state.relics ?? []), { id, t, equipped: (this.state.relics ?? []).filter((r) => r.equipped).length < RELIC_SLOTS }];
    this.#report({ t, kind: 'reliquia', outcome: 'victoria', title: `Reliquia ${RELIC_RARITY[def.rarity].name.toLowerCase()}: ${def.name}`, text: `${def.emoji} La has encontrado ${where}. ${def.text}. Equípala o véndela desde el ayuntamiento.` });
    this.#note(`🏺 ¡Has encontrado ${def.name}!`, 'success');
    if (def.rarity === 'legendaria') this.world.announce?.(`🏺 ${this.state.name} ha encontrado ${def.name}`);
  }

  /** Ampliar una colonia: cuesta recursos y tarda un rato; solo una a la vez. */
  upgradeColony(id, now = this.now()) {
    this.#advance(now);
    const col = this.colony(id);
    if (!col) return this.#fail('Esa isla no es tu colonia.');
    const level = col.level ?? 1;
    if (level >= COLONY.maxLevel) return this.#fail('La colonia ya está al máximo.');
    if (this.state.colonies.some((c) => c.upgradeEnd)) return this.#fail('Ya estás ampliando una colonia.');
    const { cost, seconds } = colonyUpgrade(level);
    if (!canAfford(this.state.resources, cost)) return this.#fail('No tienes recursos suficientes.');
    this.#pay(cost);
    col.upgradeEnd = now + seconds * 1000;
    this.#note(`🚩 Los colonos de ${col.name} empiezan a ampliar la colonia`, 'success');
    return this.#done();
  }

  /**
   * Abandonar una colonia: los colonos se marchan y la isla queda libre para quien la quiera (una
   * ciudad conquistada vuelve a ser de los bárbaros, que la repueblan poco a poco). Lo invertido
   * en ella se pierde.
   */
  abandonColony(id, now = this.now()) {
    this.#advance(now);
    const col = this.colony(id);
    if (!col) return this.#fail('Esa isla no es tu colonia.');
    this.state.colonies = this.state.colonies.filter((c) => c !== col);
    this.state.wonderBonus = this.world.wonderBonusFor?.(this.state.colonies) ?? this.state.wonderBonus;
    this.world.decolonize?.(id, this.userId, now);
    for (const g of this.garrisons().filter((x) => x.target === id)) this.recall(g.id, now);
    this.#note(`🏳️ Abandonas ${col.name}: los colonos vuelven a casa`, 'info');
    return this.#done();
  }

  /**
   * Traer a tu mapa una ciudad lejana (fuera de lo que ves) para atacarla, espiarla o mandarle
   * algo. Hacen falta Cartas náuticas, salvo para las ciudades de tu alianza.
   */
  watchCity(id) {
    const isl = this.world.island(id);
    if (!isl || isl.type !== 'jugador') return this.#fail('Esa ciudad no existe.');
    if (isl.owner === this.userId) return this.#fail('Es tu ciudad.');
    if (this.researchLevel('cartas') < 1 && !this.world.sameAlliance?.(this.userId, isl.owner)) {
      return this.#fail('Sin Cartas náuticas tus barcos no saben llegar tan lejos. Investígalas en la academia.');
    }
    this.state.watched = [id, ...(this.state.watched ?? []).filter((x) => x !== id)].slice(0, WATCH_MAX);
    return this.#done();
  }

  #finishColony(col) {
    col.level = (col.level ?? 1) + 1;
    delete col.upgradeEnd;
    this.#note(`🚩 ${col.name} sube a nivel ${col.level}`, 'success');
  }

  /** Vista de una isla en el instante `t`: datos fijos, estado compartido y lo que sabes de ella. */
  island(id, t = this.now()) {
    const isl = this.world.island(id);
    if (!isl) return null;
    const rt = this.world.islandState(id);
    const known = this.state.known[id];
    const view = {
      ...isl,
      typeName: isl.land && isl.type === 'libre' ? 'Tierra libre' : ISLAND_TYPES[isl.type].name,
      dist: this.distanceTo(id),
      // Las ciudades de los jugadores están a la vista: se pueden atacar sin espiarlas antes
      explored: isl.type === 'brumas' || isl.type === 'continente' || isl.type === 'jugador' || isl.type === 'macedonia' || isl.owner === this.userId || !!known?.explored,
      intel: known?.intel ?? null,
      // El pecio que hay frente a ella (lo recogen los Kleptes)
      wreck: this.world.wreckAt?.(id, t) ?? null,
      inbound: this.state.missions.filter((m) => m.target === id),
      mine: isl.owner != null && isl.owner === this.userId,
    };
    if (isl.type === 'jugador') {
      const p = this.world.playerInfo(isl.owner);
      Object.assign(view, {
        ownerName: p?.name ?? '¿?',
        score: p?.score ?? 0,
        protected: !!p?.protected,
        townLevel: p?.townLevel ?? 1,
        alliance: p?.alliance ?? null,
        online: !!p?.online,
        vacation: !!p?.vacation,
        inactive: !!p?.inactive,
        relation: this.world.relation?.(this.userId, isl.owner) ?? null,
        // Quién bloquea su puerto u ocupa la ciudad: { kind: 'bloquear'|'invadir', by, name, banner, until }
        port: p?.port ?? null,
        // Hasta cuándo está a salvo de bloqueos e invasiones (recién liberada)
        shield: isShielded(p?.shieldFrom, p?.shield, t) ? p.shield : null,
        // Hasta cuándo está a salvo de todo ataque (un ataque lo dejó sin ejército)
        crush: (p?.crush ?? 0) > t ? p.crush : null,
        // Estatua de una gesta ganada (una semana)
        statue: p?.statue && p.statue.until > t ? p.statue.theme : null,
      });
      // Las ciudades de tu alianza las conoces sin espiarlas
      if (view.relation === 'aliado') view.explored = true;
      return view;
    }
    if (isl.type === 'continente') {
      view.feat = rt?.feat ? this.#featView(rt.feat, t) : null;
      const h = rt?.horde;
      view.horde = h
        ? {
            deadline: h.deadline,
            garrison: h.garrison,
            start: h.start,
            left: count(h.garrison),
            total: count(h.start),
            top: Object.entries(h.damage)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 5)
              .map(([uid, n]) => ({ name: h.names?.[uid] ?? '¿?', kills: n, me: Number(uid) === this.userId })),
          }
        : null;
      const progress = rt?.wonder?.progress ?? 0;
      const level = wonderLevel(progress);
      view.wonder = { id: wonderOf(isl), level, progress, next: WONDER_LEVELS[level] ?? null, donors: rt?.wonder?.donors ?? {}, member: this.hasColonyOn(id) };
    }
    const colonizedBy = rt?.colonizedBy ?? null;
    Object.assign(view, {
      colonized: colonizedBy != null && colonizedBy === this.userId,
      colony: colonizedBy != null && colonizedBy === this.userId ? this.colony(id) : null,
      colonizedBy,
      colonistName: colonizedBy != null ? (this.world.playerInfo(colonizedBy)?.name ?? '¿?') : null,
      looted: !!rt?.looted,
      // (el navegador no recibe la guarnición ni el botín de las islas neutrales: solo lo que hayas visto)
      garrison: rt?.garrison ? garrisonAt(isl, rt, t, this.neutralScale()) : {},
      stock: rt?.stock ? stockAt(isl, rt, t, this.neutralScale()) : {},
      rebuildUntil: rebuilding(isl, rt, t) ? rt.stockAt : null,
      foughtAt: isl.loot && rt ? (rt.garrisonAt ?? 0) : 0,
    });
    return view;
  }

  // ── Acciones ───────────────────────────────────────────────────────────────

  update(now = this.now()) {
    this.#advance(now);
    this.#flush(false);
  }

  upgrade(id, now = this.now()) {
    this.#advance(now);
    if (this.state.queue) return this.#fail('Ya hay una obra en marcha.');
    const busy = this.busyReason(id);
    if (busy) return this.#fail(busy);
    const next = this.nextUpgrade(id);
    if (next.maxed) return this.#fail('Ya está terminado.');
    if (next.missing.length) return this.#fail('No cumples los requisitos.');
    if (!next.affordable) return this.#fail('No tienes recursos suficientes.');

    this.#pay(next.cost);
    this.state.queue = { id, level: next.level, start: now, end: now + next.seconds * 1000, cost: next.cost };
    return this.#done();
  }

  cancel(now = this.now()) {
    this.#advance(now);
    const q = this.state.queue;
    if (!q) return this.#fail('No hay ninguna obra.');
    // (la consagración no cuenta como inversión: se devuelve sin tocar los puntos)
    if (q.god) for (const [res, n] of Object.entries(q.cost)) this.state.resources[res] += Math.floor(n * CANCEL_REFUND);
    else this.#refund(q.cost, CANCEL_REFUND);
    this.state.queue = null;
    return this.#done();
  }

  research(id, now = this.now()) {
    this.#advance(now);
    if (this.level('academia') < 1) return this.#fail('Necesitas una academia.');
    if (this.state.researchQueue) return this.#fail('Ya hay una investigación en marcha.');
    const works = this.closedForWorks('academia');
    if (works) return this.#fail(works);
    const next = this.nextResearch(id);
    if (next.maxed) return this.#fail('Ya está al máximo.');
    if (next.missing.length) return this.#fail('No cumples los requisitos.');
    if (!next.affordable) return this.#fail('No tienes recursos suficientes.');

    this.#pay(next.cost);
    this.state.researchQueue = { id, level: next.level, start: now, end: now + next.seconds * 1000, cost: next.cost };
    return this.#done();
  }

  cancelResearch(now = this.now()) {
    this.#advance(now);
    const q = this.state.researchQueue;
    if (!q) return this.#fail('No hay ninguna investigación.');
    this.#refund(q.cost, CANCEL_REFUND);
    this.state.researchQueue = null;
    return this.#done();
  }

  train(id, amount, now = this.now()) {
    this.#advance(now);
    const u = UNITS[id];
    const n = Math.floor(amount);
    if (!u || u.npc) return this.#fail('Unidad desconocida.');
    if (u.merc || !u.building) return this.#fail(`${u.name}: no se entrena, solo se contrata en la taberna.`);
    if (!(n >= 1 && n <= 100000)) return this.#fail('Indica cuántas unidades quieres.');
    if (this.level(u.building) < 1) return this.#fail(`Necesitas ${BUILDINGS[u.building].name.toLowerCase()}.`);
    if (missingRequirements(this.state, u.requires).length) return this.#fail('No cumples los requisitos.');
    const works = this.closedForWorks(u.building);
    if (works) return this.#fail(works);
    const total = multiplyCost(u.cost, n);
    if (!canAfford(this.state.resources, total)) return this.#fail('No tienes recursos suficientes.');

    // (no se suma a lo invertido: las tropas cuentan en los puntos mientras viven, ver armyValue)
    this.#pay(total, false);
    const q = this.state.training[u.building];
    const last = q.at(-1);
    const start = last ? last.start + last.count * last.each : now;
    q.push({ unit: id, count: n, done: 0, each: unitSeconds(this.state, id) * 1000, start, cost: u.cost });
    return this.#done();
  }

  cancelTraining(building, index, now = this.now()) {
    this.#advance(now);
    const q = this.state.training[building];
    const batch = q?.[index];
    if (!batch) return this.#fail('Esa tanda ya no existe.');
    this.#refund(multiplyCost(batch.cost, batch.count - batch.done), TRAIN_CANCEL_REFUND, false);
    q.splice(index, 1);
    let start = index === 0 ? now : q[index - 1].start + q[index - 1].count * q[index - 1].each;
    for (let i = index; i < q.length; i++) {
      q[i].start = start;
      start += q[i].count * q[i].each;
    }
    return this.#done();
  }

  trade(from, to, amount, now = this.now()) {
    this.#advance(now);
    const n = Math.floor(amount);
    if (this.level('mercado') < 1) return this.#fail('Necesitas un mercado.');
    if (this.portClosed()) return this.#fail('Los mercaderes no pueden entrar: tu puerto está en manos enemigas.');
    if (from === to || !RESOURCES[from] || !RESOURCES[to]) return this.#fail('Elige dos recursos distintos.');
    if (!(n >= 1)) return this.#fail('Indica cuánto quieres cambiar.');
    if (n > this.state.resources[from]) return this.#fail(`No tienes tanta ${RESOURCES[from].name.toLowerCase()}.`);
    const room = this.capacity() - this.state.resources[to];
    const get = Math.min(Math.floor(n * this.tradeRate(from, to)), Math.max(0, Math.floor(room)));
    if (get <= 0) return this.#fail('El almacén no tiene sitio para más.');
    // Si no cabe todo, se cobra solo lo que se ha podido recibir
    const pay = Math.ceil(get / this.tradeRate(from, to));
    this.state.resources[from] -= Math.min(n, pay);
    this.state.resources[to] += get;
    this.state.stats.exchanges = (this.state.stats.exchanges ?? 0) + 1;
    this.#flush(true);
    return { ok: true, paid: Math.min(n, pay), got: get };
  }

  /** Recursos que se pueden cargar: solo enteros positivos de recursos conocidos. */
  #cleanPayload(payload) {
    const out = {};
    for (const res of RESOURCE_KEYS) {
      const n = Math.max(0, Math.floor(Number(payload?.[res]) || 0));
      if (n) out[res] = n;
    }
    return out;
  }

  /** Comprueba una misión sin enviarla. `payload`: recursos que lleva un transporte. */
  planMission(type, target, units, payload, opts = {}) {
    const s = this.state;
    const isl = this.world.island(target);
    const sent = {};
    let reason = '';
    if (!isl) return { ok: false, reason: 'Esa isla no existe.', units: {}, seconds: 0, capacity: 0, used: 0, cargo: 0, ships: 0, cost: null };
    const rt = this.world.islandState(target);
    const view = this.island(target);
    // Sin explorar no se sabe qué hay: solo se puede mandar un bote a mirar
    if (!view.explored && type !== 'explorar' && type !== 'recoger') reason = 'Primero explora la isla con un bote: no sabes qué hay en ella.';
    // Desde una base (ciudad ocupada o colonia con guarnición) zarpan las tropas que hay en ella
    const base = opts.from != null ? (this.bases().find((m) => m.id === opts.from) ?? null) : null;
    if (opts.from != null && !base) reason ||= 'Esa base ya no es tuya.';
    const pool = base ? base.units : s.units;
    for (const id of PLAYER_UNITS) {
      const n = Math.max(0, Math.floor(Number(units?.[id]) || 0));
      if (!n) continue;
      sent[id] = n;
      if (n > (pool[id] ?? 0)) reason ||= base ? `En ${base.targetName} no tienes ${n} × ${UNITS[id].name}.` : `No tienes ${n} × ${UNITS[id].name}.`;
    }
    let capacity = 0;
    let used = 0;
    let cargo = 0;
    let ships = 0;
    let speed = Infinity;
    for (const [id, n] of Object.entries(sent)) {
      const u = UNITS[id];
      if (u.kind === 'barco') {
        ships += n;
        capacity += n * u.capacity;
        cargo += n * unitCargo(id, merchantHold(this.state));
        speed = Math.min(speed, u.speed);
      } else {
        used += n * u.size;
      }
    }
    const withHero = !!opts.hero;
    const heroSpeed = withHero ? 1 + this.heroBonus('velocidad') : 1;
    const dist = base ? this.distanceBetween(base.target, target) : this.distanceTo(target);
    // La marcha elegida (a menos velocidad, se tarda más y se gasta menos comida)
    const pace = FLEET_COST.paces.includes(opts.pace) ? opts.pace : 1;
    const travel = Number.isFinite(speed) ? Math.round(travelSeconds(s, dist, speed, heroSpeed * this.#wind()) / pace) : 0;
    // Unirse al ataque de un aliado: la flota acompasa la marcha para llegar a la vez
    const joint = opts.join ? (this.world.jointAttack?.(opts.join) ?? null) : null;
    const seconds = joint ? Math.max(1, Math.ceil((joint.arrive - this.now()) / 1000)) : travel;
    // Comida de travesía: por barco y por plaza a bordo, según la distancia y la marcha
    // (explorar con botes es gratis: si no, con hambruna no se podría ni mirar)
    const food = ships > 0 && type !== 'explorar' && Number.isFinite(dist) ? Math.ceil((ships * FLEET_COST.ship + used * FLEET_COST.seat) * (dist / FLEET_COST.per) * (joint ? 1 : pace)) : 0;
    const slots = fleetSlots(s);
    const pendingColonies = s.missions.filter((m) => m.type === 'colonizar' || m.type === 'conquistar').length;
    let cost = null;

    // (salvo para recoger el pecio que ha quedado frente a tu propio puerto)
    if (target === s.home && type !== 'recoger') reason ||= 'Es tu propia isla.';
    if (base) {
      const colonyBase = base.type === 'guarnicion';
      const where = colonyBase ? 'una colonia' : 'una ciudad ocupada';
      if (!OUTPOST_MISSIONS.includes(type)) reason ||= `Desde ${where} solo se puede atacar, espiar, sabotear, bloquear, invadir o recoger un pecio.`;
      // (el pecio que ha quedado frente a la propia base, sí)
      if (target === base.target && type !== 'recoger') reason ||= colonyBase ? 'Es la colonia desde la que zarpas.' : 'Es la ciudad que ocupas.';
      if (opts.join) reason ||= `Desde ${where} no puedes unirte a ataques.`;
      if (withHero) reason ||= 'Tu almirante está en tu capital.';
      // Alguien tiene que quedarse guardándola
      const rest = { ...base.units };
      for (const [id, n] of Object.entries(sent)) rest[id] = (rest[id] ?? 0) - n;
      if (colonyBase) {
        if (!count(clean(rest))) reason ||= `Deja al menos una unidad en ${base.targetName}.`;
      } else if (!hasCombat(splitForces(rest).land)) reason ||= `Deja al menos una unidad de tierra ocupando ${base.targetName}.`;
    } else if (s.occupied) reason ||= `${s.occupied.name} ocupa tu ciudad: sus tropas no dejan zarpar a nadie.`;
    else if (s.blockade) reason ||= `${s.blockade.name} bloquea tu puerto: no puede zarpar ningún barco.`;
    // Un continente solo se ataca cuando hay una horda bárbara o una gesta en él
    const feat = rt?.feat && (rt.feat.stage === 'presagio' || rt.feat.stage === 'lucha') ? rt.feat : null;
    // Recoger un pecio: solo con Kleptes, y que quede algo
    if (type === 'recoger') {
      // (sin pecio también: van detrás de un ataque a por lo que deje la batalla)
      if (!sent.kleptes || Object.keys(sent).some((id) => id !== 'kleptes')) reason ||= 'Para recoger un pecio envía solo Kleptes.';
    } else if (isl.type === 'continente' && feat) {
      const fth = FEAT_THEMES[feat.theme];
      const armada = fth.kind === 'armada';
      const posts = armada ? (feat.boss?.posts?.length ?? this.world.sitesOn(target).length) : 0;
      if (type !== 'atacar' && !(armada && type === 'bloquear')) reason ||= armada ? `Contra ${fth.enemy} se ataca su campamento o se bloquean sus fondeaderos.` : `Contra ${fth.enemy} solo se puede atacar.`;
      else if (!feat.pledged?.[this.userId]) reason ||= feat.convoked?.includes(this.userId) ? 'Jura primero la gesta desde el panel del continente.' : 'No te han convocado a esta gesta.';
      else if (s.missions.some((m) => m.target === target && m.type === type && m.phase !== 'vuelta'))
        reason ||= type === 'bloquear' ? 'Ya tienes una flota en un fondeadero o de camino: solo puedes sostener uno.' : 'Ya tienes una flota de camino o esperando: espera a que combata en la oleada.';
      else if (this.researchLevel('cartas') < 1 && dist > PVP_RANGE) reason ||= `Esa gesta está a ${Math.round(dist)} leguas: sin Cartas náuticas tus flotas de guerra solo llegan a ${PVP_RANGE}. Investígalas en la academia.`;
      else if (this.now() + seconds * 1000 >= feat.end) reason ||= 'Tu flota no llegaría antes de que acabe la gesta.';
      if (type === 'bloquear') {
        if (Object.keys(sent).some((id) => UNITS[id].kind !== 'barco' || !(UNITS[id].atk > 0))) reason ||= 'A los fondeaderos solo van barcos de guerra.';
        if (!(Number.isInteger(opts.post) && opts.post >= 0 && opts.post < posts)) reason ||= 'Elige a qué fondeadero va tu flota.';
      } else if (!hasCombat(sent)) reason ||= 'Envía al menos una unidad de combate.';
      if (withHero) reason ||= 'Tu almirante no va a las gestas: se queda defendiendo la capital.';
    } else if (isl.type === 'continente' && !(type === 'atacar' && rt?.horde)) reason ||= rt?.horde ? 'Contra la horda solo se puede atacar.' : 'Es un continente: elige una de sus ciudades o tierras.';
    if (opts.join) {
      if (type !== 'atacar') reason ||= 'Solo te puedes unir a un ataque.';
      else if (!joint || joint.target !== target) reason ||= 'Ese ataque ya no está en camino.';
      else if (joint.leaderId === this.userId) reason ||= 'Es tu propio ataque.';
      else if (!this.world.sameAlliance?.(this.userId, joint.leaderId)) reason ||= 'Solo puedes unirte a ataques de tu alianza.';
      else if (s.missions.some((m) => m.joint === opts.join)) reason ||= 'Ya te has unido a ese ataque.';
      else if (joint.allies >= JOINT_MAX) reason ||= `Ya van ${JOINT_MAX} aliados con ese ataque.`;
      else if (travel > seconds) reason ||= 'Tu flota no llega a tiempo: el ataque llegará antes.';
      if (withHero) reason ||= 'Tu almirante solo va en tus propios ataques.';
    }
    if (withHero && !base && this.heroStatus() !== 'casa') reason ||= this.state.hero ? 'Tu almirante no está en casa o está herido.' : 'No tienes almirante.';
    if (withHero) cargo = Math.floor(cargo * (1 + this.heroBonus('botin')));
    cargo = Math.floor(cargo * (1 + relicBonus(s, 'botin')));
    if (slots < 1) reason ||= 'Necesitas un puerto para zarpar.';
    else if (this.fleetsAtSea() >= slots) reason ||= `Todas tus flotas están en el mar (${this.fleetsAtSea()}/${slots}). Mejora el puerto.`;
    if (!count(sent)) reason ||= 'Elige qué unidades envías.';
    else if (!ships) reason ||= 'Hace falta al menos un barco para cruzar el mar.';
    else if (used > capacity) reason ||= `Faltan plazas en los barcos: ${used}/${capacity}.`;

    let load = null;
    // Tregua sagrada entre los que juraron la misma gesta (salvo en guerra)
    if (isl.type === 'jugador' && ['explorar', 'sabotaje', 'atacar', 'invadir', 'bloquear'].includes(type) && this.world.truce?.(this.userId, isl.owner, this.now())) {
      reason ||= `Tregua sagrada: ${view.ownerName} y tú habéis jurado la misma gesta. No os podéis atacar ni espiar hasta unas horas después de que acabe.`;
    }
    if (type === 'recoger') {
      // (recoger un pecio ya está comprobado arriba: vale en cualquier isla)
    } else if (isl.type === 'jugador') {
      if (type === 'explorar') {
        if (Object.keys(sent).some((id) => !UNITS[id].explorer)) reason ||= 'Para espiar envía solo botes exploradores.';
        if (view.vacation) reason ||= `${view.ownerName} está de vacaciones: no hay nada que espiar.`;
      } else if (type === 'sabotaje') {
        if (Object.keys(sent).some((id) => !UNITS[id].explorer)) reason ||= 'Los saboteadores van en botes exploradores.';
        if (view.port?.kind === 'invadir') reason ||= view.port.by === this.userId ? 'Esa ciudad la ocupas tú.' : `${view.port.name} ocupa esa ciudad.`;
        if (this.world.sameAlliance?.(this.userId, isl.owner)) reason ||= `${view.ownerName} es de tu alianza.`;
        else if (view.relation === 'pacto') reason ||= `Tu alianza tiene un pacto de no agresión con la de ${view.ownerName}.`;
        else if (view.vacation) reason ||= `${view.ownerName} está de vacaciones.`;
        else if (view.protected) reason ||= `${view.ownerName} está bajo protección de novato.`;
        else if (this.isProtected()) reason ||= `Mientras tengas protección de novato no puedes sabotear a otros jugadores.`;
        else if (this.tooWeak(view)) reason ||= weakText(view.ownerName);
      } else if (type === 'transporte') {
        load = this.#cleanPayload(payload);
        const total = sum(load);
        if (Object.keys(sent).some((id) => UNITS[id].kind !== 'barco')) reason ||= 'Los transportes solo llevan barcos.';
        if (!total) reason ||= 'Elige qué recursos envías.';
        else if (total > cargo) reason ||= `No cabe: llevas ${total} y los barcos cargan ${cargo}.`;
        else if (!canAfford(s.resources, load)) reason ||= 'No tienes tantos recursos.';
      } else if (type === 'apoyo') {
        if (!this.world.sameAlliance?.(this.userId, isl.owner)) reason ||= 'Solo puedes mandar tropas de apoyo a miembros de tu alianza.';
        if (!hasCombat(sent)) reason ||= 'Envía al menos una unidad de combate.';
        if (s.missions.some((m) => m.type === 'apoyo' && m.target === target && m.phase !== 'vuelta')) reason ||= 'Ya tienes tropas de apoyo en esa ciudad: retíralas antes de mandar más.';
      } else if (type === 'atacar' || type === 'invadir' || type === 'bloquear') {
        if (this.world.sameAlliance?.(this.userId, isl.owner)) reason ||= `${view.ownerName} es de tu alianza.`;
        else if (view.relation === 'pacto') reason ||= `Tu alianza tiene un pacto de no agresión con la de ${view.ownerName}.`;
        else if (view.vacation) reason ||= `${view.ownerName} está de vacaciones: su isla no se puede atacar.`;
        else if (view.protected) reason ||= `${view.ownerName} está bajo protección de novato.`;
        else if (this.isProtected()) reason ||= `Mientras tengas protección de novato no puedes atacar a otros jugadores.`;
        else if (this.tooWeak(view)) reason ||= weakText(view.ownerName);
        // Una ciudad ocupada es de quien la ocupa: nadie más la puede atacar
        const port = view.port;
        if (port?.kind === 'invadir') reason ||= port.by === this.userId ? 'Ya ocupas esta ciudad: saquéala desde la ocupación.' : `${port.name} ocupa esta ciudad.`;
        if (type === 'bloquear') {
          if (Object.keys(sent).some((id) => UNITS[id].kind !== 'barco' || !(UNITS[id].atk > 0))) reason ||= 'Para bloquear un puerto envía solo barcos de guerra.';
          if (port?.kind === 'bloquear') reason ||= port.by === this.userId ? 'Ya bloqueas este puerto.' : `${port.name} ya bloquea este puerto.`;
          if (s.missions.some((m) => m.type === 'bloquear' && m.target === target)) reason ||= 'Ya tienes una flota bloqueando este puerto o de camino.';
        }
        if (!hasCombat(sent)) reason ||= 'Envía al menos una unidad de combate.';
        // Sin Cartas náuticas solo se llega a las ciudades cercanas
        if (this.researchLevel('cartas') < 1 && dist > PVP_RANGE) {
          reason ||= `Esa ciudad está a ${Math.round(dist)} leguas: sin Cartas náuticas tus flotas de guerra solo llegan a ${PVP_RANGE}. Investígalas en la academia.`;
        }
        // Arrasada hace poco: nadie la puede atacar (salvo en guerra)
        if (view.crush && view.relation !== 'guerra') reason ||= `${view.ownerName} acaba de perder casi todo su ejército: nadie le puede atacar hasta dentro de ${fmtWait(view.crush - this.now())}.`;
        // Recién liberada: nadie la puede volver a bloquear ni invadir durante un tiempo
        if ((type === 'invadir' || type === 'bloquear') && view.shield) reason ||= `${view.ownerName} acaba de librarse de un bloqueo o una ocupación: nadie la puede bloquear ni invadir hasta dentro de un rato.`;
        // Contra el acoso: un máximo de ataques al mismo jugador al día (salvo en guerra)
        if (view.relation !== 'guerra' && !opts.join && this.attacksOn(isl.owner) >= PROTECTION.attacksPerDay) {
          reason ||= `Ya has atacado ${PROTECTION.attacksPerDay} veces a ${view.ownerName} en las últimas 24 h. Dale un respiro (en guerra entre alianzas no hay límite).`;
        }
        if (type === 'invadir') {
          const going = s.missions.filter((m) => m.type === 'invadir' && m.phase !== 'vuelta');
          if (!hasCombat(splitForces(sent).land)) reason ||= 'Para ocupar la ciudad hacen falta tropas de tierra.';
          if (going.some((m) => m.target === target)) reason ||= 'Ya va una flota tuya a invadirla.';
          else if (going.length >= OCCUPATION.max) reason ||= `Como mucho puedes tener ${OCCUPATION.max} invasiones a la vez.`;
        }
      } else {
        reason ||= 'Esa misión no sirve contra otra ciudad.';
      }
    } else if (type === 'guarnicion') {
      if (rt?.colonizedBy !== this.userId || !this.colony(target)) reason ||= 'Solo puedes desplegar tropas en tus colonias.';
      if (base) reason ||= 'Las guarniciones salen de tu capital.';
    } else if (type === 'explorar') {
      if (isl.type === 'brumas') reason ||= 'En el Mar de las Brumas solo caben expediciones.';
      if (Object.keys(sent).some((id) => !UNITS[id].explorer)) reason ||= 'Para explorar envía solo botes exploradores.';
    } else if (type === 'expedicion') {
      if (isl.type !== 'brumas') reason ||= 'Las expediciones zarpan hacia el Mar de las Brumas.';
      else if (this.researchLevel('navegacion') < 4) reason ||= 'Investiga Navegación 4 para aventurarte en la niebla.';
      else if (s.missions.some((x) => x.type === 'expedicion')) reason ||= 'Ya tienes una expedición en la niebla: solo puedes tener una a la vez.';
    } else if (isl.type === 'brumas') {
      reason ||= 'En el Mar de las Brumas solo caben expediciones.';
    } else if (type === 'atacar') {
      if (rt?.colonizedBy === this.userId) reason ||= 'Es tu colonia.';
      else if (rt?.colonizedBy != null) reason ||= this.#colonyTargetReason(rt, view, dist);
      else if (rebuilding(isl, rt, this.now())) reason ||= rebuildText(isl, rt, this.now());
      else if (view.explored && (isl.type === 'libre' || isl.type === 'ruinas')) reason ||= 'Aquí no hay nada que atacar.';
      if (!hasCombat(sent)) reason ||= 'Envía al menos una unidad de combate.';
    } else if (type === 'colonizar') {
      const colonies = s.colonies.length;
      if (isl.land && (this.world.islandState(isl.land)?.satrapyUntil ?? 0) > this.now()) reason ||= 'El continente es ahora una satrapía del Gran Rey: nadie puede fundar colonias en él por un tiempo.';
      const max = maxColonies(s);
      if (!view.explored) reason ||= 'Explora la isla antes de mandar colonos.';
      else if (isl.type !== 'libre') reason ||= 'Solo puedes colonizar islas deshabitadas.';
      else if (rt?.colonizedBy != null) reason ||= rt.colonizedBy === this.userId ? 'Ya es tu colonia.' : `${view.colonistName} ya la ha colonizado.`;
      else if (s.missions.some((m) => m.type === 'colonizar' && m.target === target)) reason ||= 'Ya navegan colonos hacia aquí.';
      else if (max === 0) reason ||= 'Investiga Cartografía para poder fundar colonias.';
      else if (colonies + pendingColonies >= max) reason ||= `Ya tienes ${colonies + pendingColonies}/${max} colonias. Investiga más Cartografía.`;
      if (!sent.mercante) reason ||= 'Los colonos viajan en un barco mercante.';
      cost = colonyCost(colonies + pendingColonies);
      if (!canAfford(s.resources, cost)) reason ||= 'No tienes los recursos para fundar la colonia.';
    } else if (type === 'conquistar') {
      // Vencer a la guarnición y quedarse con la ciudad: un ataque con colonos detrás
      const colonies = s.colonies.length;
      if (isl.land && (this.world.islandState(isl.land)?.satrapyUntil ?? 0) > this.now()) reason ||= 'El continente es ahora una satrapía del Gran Rey: nadie puede conquistar en él por un tiempo.';
      const max = maxColonies(s);
      if (isl.type !== 'ciudadela') reason ||= 'Solo se pueden conquistar las ciudades bárbaras de los continentes.';
      else if (!view.explored) reason ||= 'Espía la ciudad antes de intentar conquistarla.';
      else if (rt?.colonizedBy != null) reason ||= rt.colonizedBy === this.userId ? 'Ya es tuya.' : `${view.colonistName} ya la ha conquistado.`;
      else if (rebuilding(isl, rt, this.now())) reason ||= rebuildText(isl, rt, this.now());
      else if (s.missions.some((m) => m.type === 'conquistar' && m.target === target)) reason ||= 'Ya va una flota a conquistarla.';
      else if (max === 0) reason ||= 'Investiga Cartografía para poder gobernar otras tierras.';
      else if (colonies + pendingColonies >= max) reason ||= `Ya tienes ${colonies + pendingColonies}/${max} colonias. Investiga más Cartografía.`;
      if (!hasCombat(sent)) reason ||= 'Envía tropas para vencer a la guarnición.';
      if (!sent.mercante) reason ||= 'Los colonos viajan en un barco mercante.';
      cost = colonyCost(colonies + pendingColonies);
      if (!canAfford(s.resources, cost)) reason ||= 'No tienes los recursos para gobernar la ciudad.';
    } else if (!(type === 'bloquear' && isl.type === 'continente' && FEAT_THEMES[feat?.theme]?.kind === 'armada')) {
      // (los fondeaderos de la Armada ya se han comprobado arriba)
      reason ||= 'Esa misión no se puede hacer en esta isla.';
    }
    // (la comida de travesía, encima de lo que lleven en las bodegas)
    if (food > 0 && !reason) {
      const comida = (cost?.comida ?? 0) + (load?.comida ?? 0) + food;
      if (s.resources.comida < comida) reason = `Faltan provisiones: la travesía pide ${fmtEs(food)} de comida.`;
    }
    return { ok: !reason, reason, units: sent, seconds, travel, capacity, used, cargo, ships, cost, load, joint, base, food, pace };
  }

  /** Por qué no puedes saquear la colonia de otro jugador ('' si puedes): las mismas reglas que contra su ciudad. */
  #colonyTargetReason(rt, view, dist) {
    const uid = rt.colonizedBy;
    const info = this.world.playerInfo?.(uid);
    const name = info?.name ?? view.colonistName ?? 'su dueño';
    const rel = this.world.relation?.(this.userId, uid);
    const now = this.now();
    if (rel === 'aliado') return `Es una colonia de ${name}, de tu alianza.`;
    if (rel === 'pacto') return `Tu alianza tiene un pacto de no agresión con la de ${name}.`;
    if (info?.vacation) return `${name} está de vacaciones: sus colonias no se pueden atacar.`;
    if (info?.protected) return `${name} está bajo protección de novato.`;
    if (this.isProtected()) return 'Mientras tengas protección de novato no puedes atacar a otros jugadores.';
    if (this.tooWeak({ type: 'jugador', score: info?.score, owner: uid })) return weakText(name);
    if (this.world.truce?.(this.userId, uid, now)) return `Tregua sagrada: ${name} y tú habéis jurado la misma gesta. No os podéis atacar hasta unas horas después de que acabe.`;
    if (this.researchLevel('cartas') < 1 && dist > PVP_RANGE) return `Esa colonia está a ${Math.round(dist)} leguas: sin Cartas náuticas tus flotas de guerra solo llegan a ${PVP_RANGE}. Investígalas en la academia.`;
    if ((rt.raidedUntil ?? 0) > now) return `Esa colonia ya está saqueada: no queda nada que llevarse hasta dentro de ${fmtWait(rt.raidedUntil - now)}.`;
    if (rel !== 'guerra' && this.attacksOn(uid) >= PROTECTION.attacksPerDay) return `Ya has atacado ${PROTECTION.attacksPerDay} veces a ${name} en las últimas 24 h. Dale un respiro (en guerra entre alianzas no hay límite).`;
    return '';
  }

  sendMission(type, target, units, payload, opts = {}, now = this.now()) {
    this.#advance(now);
    const plan = this.planMission(type, target, units, payload, opts);
    if (!plan.ok) return this.#fail(plan.reason);
    const pool = plan.base ? plan.base.units : this.state.units;
    for (const [id, n] of Object.entries(plan.units)) pool[id] -= n;
    if (plan.base) plan.base.units = clean(plan.base.units);
    if (plan.cost) this.#pay(plan.cost);
    if (plan.load) this.#pay(plan.load, false);
    if (plan.food) this.#pay({ comida: plan.food }, false);
    this.state.missions.push({
      id: this.state.seq++,
      type,
      target,
      targetName: this.world.island(target).name,
      units: plan.units,
      cargo: { ...(plan.cost ?? plan.load ?? {}) },
      depart: now,
      arrive: plan.joint ? plan.joint.arrive : now + plan.seconds * 1000,
      back: null,
      phase: 'ida',
      hero: !!opts.hero,
      ...((this.state.buffs.rayo ?? 0) > now ? { fury: true } : {}),
      // Contra una isla neutral, sus bárbaros (o piratas) a la medida de tu ciudad
      ...(this.world.island(target).loot ? { scaled: true } : {}),
      ...(plan.joint ? { joint: opts.join, leader: plan.joint.leader, trip: plan.travel * 1000 } : {}),
      // Si zarpa de una ciudad ocupada, vuelve a ella
      ...(plan.base ? { from: plan.base.target, fromName: plan.base.targetName, base: plan.base.id } : {}),
      // A qué fondeadero va (gesta de la Armada)
      ...(type === 'bloquear' && Number.isInteger(opts.post) ? { post: opts.post } : {}),
    });
    if (opts.hero) this.state.hero.mission = this.state.missions.at(-1).id;
    // Lo que cuenta para el límite de ataques al mismo jugador (también contra sus colonias)
    const owner = this.world.island(target)?.owner ?? (type === 'atacar' ? this.world.islandState(target)?.colonizedBy : null);
    if (owner != null && HOSTILE_MISSIONS.includes(type) && !opts.join) {
      const since = now - hours(24);
      this.state.hits = [...(this.state.hits ?? []).filter((h) => h.t > since), { uid: owner, t: now }];
    }
    // Quien bloquea o invade pierde su propia protección
    if ((type === 'invadir' || type === 'bloquear') && owner != null) this.state.shieldFrom = this.state.shieldUntil = 0;
    // Y quien ataca a otro jugador, la de haber sido arrasado
    if (owner != null && HOSTILE_MISSIONS.includes(type)) this.state.crushUntil = 0;
    return this.#done();
  }

  /** Hace dar media vuelta a una flota que aún no ha llegado. */
  recall(id, now = this.now()) {
    this.#advance(now);
    const m = this.state.missions.find((x) => x.id === id);
    if (!m || (m.phase !== 'ida' && m.phase !== 'estacionada')) return this.#fail('Esa flota ya no puede volver.');
    if (m.type === 'comercio') return this.#fail('Un trato cerrado no se deshace: tus mercaderes ya van de camino.');
    // Levantar un bloqueo o dejar una ciudad ocupada: el tributo pendiente se va con las tropas
    if (m.phase === 'estacionada' && m.feat == null && (m.type === 'bloquear' || m.type === 'invadir')) {
      this.endStation(m, now, 'retirada');
      return this.#done();
    }
    // De ida: deshace lo andado. Estacionada: el viaje completo de vuelta.
    m.back = m.phase === 'ida' ? now + Math.min(now - m.depart, m.trip ?? Infinity) : now + (m.arrive - m.depart);
    m.recalled = m.phase === 'ida';
    m.phase = 'vuelta';
    m.turn = now;
    return this.#done();
  }

  markReportsRead() {
    let changed = false;
    for (const r of this.state.reports) {
      if (!r.read) {
        r.read = true;
        changed = true;
      }
    }
    if (changed) this.#flush(true);
    return { ok: true };
  }

  /** Ancla (o desancla) un informe: los anclados salen arriba y no se borran solos. */
  pinReport(id, on = true) {
    const r = this.state.reports.find((x) => x.id === id);
    if (!r) return this.#fail('Ese informe ya no existe.');
    if (!!r.pinned === on) return { ok: true };
    if (on && this.state.reports.filter((x) => x.pinned).length >= MAX_PINNED_REPORTS)
      return this.#fail(`Solo puedes anclar ${MAX_PINNED_REPORTS} informes: desancla alguno antes.`);
    if (on) r.pinned = true;
    else {
      delete r.pinned;
      this.#trimReports();
    }
    return this.#done();
  }

  /** Borra un informe, o con 'all' todos los que no estén anclados. */
  deleteReport(id) {
    const before = this.state.reports.length;
    if (id === 'all') this.state.reports = this.state.reports.filter((r) => r.pinned);
    else this.state.reports = this.state.reports.filter((r) => r.id !== id);
    if (this.state.reports.length === before) return id === 'all' ? { ok: true } : this.#fail('Ese informe ya no existe.');
    return this.#done();
  }

  claimQuest(id, now = this.now()) {
    this.#advance(now);
    const q = this.activeQuests().find((x) => x.id === id);
    if (!q) return this.#fail('Esa misión no está disponible.');
    if (!q.done) return this.#fail('Todavía no la has cumplido.');
    this.state.quests.claimed.push(id);
    const { favor, ...rest } = q.reward;
    this.#gain(rest);
    if (favor) this.#addFavor(favor);
    return this.#done();
  }

  hireHero(name, now = this.now()) {
    this.#advance(now);
    if (this.state.hero) return this.#fail('Ya tienes almirante.');
    if (missingRequirements(this.state, HERO.requires).length) return this.#fail('Necesitas el ayuntamiento a nivel 3.');
    if (!canAfford(this.state.resources, HERO.cost)) return this.#fail('No tienes recursos suficientes.');
    const clean = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 24) || 'Almirante';
    this.#pay(HERO.cost);
    this.state.hero = { name: clean, level: 1, xp: 0, points: 1, skills: { ataque: 0, defensa: 0, botin: 0, velocidad: 0 }, woundedUntil: 0, mission: null };
    this.#note(`🎖️ ${clean} se pone al mando de tu flota`, 'success');
    return this.#done();
  }

  heroSkill(skill, now = this.now()) {
    this.#advance(now);
    const h = this.state.hero;
    if (!h) return this.#fail('No tienes almirante.');
    if (!HERO_SKILLS[skill]) return this.#fail('Habilidad desconocida.');
    if (h.points < 1) return this.#fail('No te quedan puntos. Gana combates para subir de nivel.');
    h.points--;
    h.skills[skill]++;
    return this.#done();
  }

  /** Los barcos hundidos en una batalla (de los dos bandos) dejan un pecio frente a la isla. */
  #wreck(islandId, result, t) {
    const bag = {};
    for (const side of [result.att, result.def]) {
      for (const [id, n] of Object.entries(side?.lost ?? {})) {
        const u = UNITS[id];
        if (!(n > 0) || u?.kind !== 'barco') continue;
        // (los barcos de los piratas y las fosas no tienen precio: madera y bronce según su casco)
        const cost = u.cost ?? { madera: u.hp * 3, hierro: u.hp };
        for (const [r, k] of Object.entries(cost)) bag[r] = (bag[r] ?? 0) + k * n * WRECK.share;
      }
    }
    if (Object.keys(bag).length) this.world.addWreck?.(islandId, bag, t);
  }

  /** Tus Kleptes llegan a un pecio y cargan lo que cabe (si no hay nada, vuelven vacíos). */
  #arriveWreck(m, isl, t) {
    const room = Math.max(0, cargoOf(m.units, merchantHold(this.state)) - count(m.cargo));
    const taken = this.world.takeWreck?.(isl.id, room, t) ?? {};
    for (const [r, n] of Object.entries(taken)) m.cargo[r] = (m.cargo[r] ?? 0) + n;
    const got = fmtBag(taken);
    const title = got ? `Pecio recogido frente a ${isl.name}` : `No queda nada del pecio de ${isl.name}`;
    this.#report({ t, kind: 'recoger', island: isl.id, islandName: isl.name, title, loot: got ? taken : null, text: got ? 'Tus Kleptes cargan lo que se puede salvar y vuelven a casa.' : 'Alguien se ha llevado ya lo que quedaba (o se ha hundido del todo).' });
    this.#note(`🪝 ${title}${got ? `: ${got}` : ''}`, got ? 'success' : 'info');
  }

  /**
   * Mete en el refugio las tropas de tierra que quepan (`units`: cuántas de cada; sin decir, todas
   * las que quepan, empezando por las que más plazas ocupan). No defienden ni mueren, ni se mandan.
   */
  shelter(units = null, now = this.now()) {
    this.#advance(now);
    const s = this.state;
    const room = shelterRoom(s);
    if (!room) return this.#fail('Investiga los Refugios en la academia.');
    s.sheltered ??= {};
    this.#trimShelter();
    let free = room - seatsUsed(s.sheltered);
    const want = units ?? Object.fromEntries(LAND_UNITS.map((id) => [id, s.units[id] ?? 0]));
    const order = Object.keys(want).filter((id) => LAND_UNITS.includes(id)).sort((a, b) => (UNITS[b].size ?? 1) - (UNITS[a].size ?? 1));
    let moved = 0;
    for (const id of order) {
      const size = UNITS[id].size ?? 1;
      const n = Math.min(Math.floor(want[id] ?? 0), s.units[id] ?? 0, Math.floor(free / size));
      if (n <= 0) continue;
      s.units[id] -= n;
      s.sheltered[id] = (s.sheltered[id] ?? 0) + n;
      free -= n * size;
      moved += n;
    }
    if (!moved) return this.#fail(free <= 0 ? 'El refugio está lleno.' : 'No tienes tropas de tierra en casa para esconder.');
    this.#note(`🛖 ${moved} ${moved === 1 ? 'soldado se esconde' : 'soldados se esconden'} en el refugio`, 'success');
    return this.#done();
  }

  /** Si en el refugio hay más de lo que cabe (el refugio se hizo más pequeño), las que sobran salen. */
  #trimShelter() {
    const s = this.state;
    let over = seatsUsed(s.sheltered ?? {}) - shelterRoom(s);
    if (over <= 0) return;
    for (const id of Object.keys(s.sheltered).sort((a, b) => (UNITS[a].size ?? 1) - (UNITS[b].size ?? 1))) {
      const size = UNITS[id].size ?? 1;
      const n = Math.min(s.sheltered[id], Math.ceil(over / size));
      s.sheltered[id] -= n;
      s.units[id] = (s.units[id] ?? 0) + n;
      if (!s.sheltered[id]) delete s.sheltered[id];
      over -= n * size;
      if (over <= 0) break;
    }
  }

  /** Saca a todas las tropas del refugio. */
  unshelter(now = this.now()) {
    this.#advance(now);
    const s = this.state;
    const n = count(s.sheltered ?? {});
    if (!n) return this.#fail('No hay nadie en el refugio.');
    for (const [id, k] of Object.entries(s.sheltered)) s.units[id] = (s.units[id] ?? 0) + k;
    s.sheltered = {};
    this.#note(`🛖 ${n} ${n === 1 ? 'soldado sale' : 'soldados salen'} del refugio`, 'success');
    return this.#done();
  }

  /** Devuelve todos los puntos de habilidad del almirante para repartirlos de nuevo (por HERO.resetCost). */
  heroReset(now = this.now()) {
    this.#advance(now);
    const h = this.state.hero;
    if (!h) return this.#fail('No tienes almirante.');
    if (h.mission != null) return this.#fail('Tu almirante está en el mar: espera a que vuelva.');
    const spent = Object.values(h.skills).reduce((a, n) => a + n, 0);
    if (!spent) return this.#fail('Tu almirante no tiene ningún punto repartido.');
    if (!canAfford(this.state.resources, HERO.resetCost)) return this.#fail('No tienes recursos suficientes.');
    this.#pay(HERO.resetCost);
    for (const id of Object.keys(h.skills)) h.skills[id] = 0;
    h.points += spent;
    this.#note(`🎖️ ${h.name} olvida lo aprendido: tienes ${h.points} ${h.points === 1 ? 'punto' : 'puntos'} para repartir`, 'success');
    return this.#done();
  }

  claimDaily(now = this.now()) {
    this.#advance(now);
    const d = this.dailyStatus(now);
    if (!d.available) return this.#fail('Ya has recogido el regalo de hoy. ¡Vuelve mañana!');
    const { favor, ...rest } = d.reward;
    this.#gain(rest);
    const got = favor ? this.#addFavor(favor) : 0;
    this.state.daily = { last: d.today, streak: d.streak, best: Math.max(this.state.daily.best ?? 0, d.streak) };
    this.#note(`🎁 Regalo del día ${d.day}: ${fmtBag(rest)}${got ? ` · 🙏 ${got}` : ''}`, 'success');
    return this.#done();
  }

  castPower(id, now = this.now()) {
    this.#advance(now);
    const p = POWERS[id];
    const s = this.state;
    if (!p) return this.#fail('Poder desconocido.');
    if (this.level('templo') < 1) return this.#fail('Necesitas un templo.');
    if (this.level('templo') < (p.templo ?? 1)) return this.#fail(`${p.name} se desbloquea con el templo a nivel ${p.templo}.`);
    const ready = this.powerReady(id, now);
    if (ready) return this.#fail(`${p.name} aún no se puede volver a invocar: faltan ${fmtWait(ready - now)}.`);
    if (s.favor < p.cost) return this.#fail('No tienes favor suficiente.');
    if (id === 'inspiracion') {
      const qs = [s.queue, s.researchQueue].filter(Boolean);
      const recruiting = Object.values(s.training).filter((q) => q.length);
      if (!qs.length && !recruiting.length) return this.#fail('No hay ninguna obra, investigación ni reclutamiento en curso.');
      // (un 30 % antes; consagrado a Apolo, más, y a otro dios, algo menos)
      const k = Math.max(0.2, 1 - 0.3 * powerScale(s, 'inspiracion'));
      for (const q of qs) q.end = now + (q.end - now) * k;
      // El reclutamiento, entero: cada unidad que falta (y las tandas que esperan) sale antes
      for (const q of recruiting) {
        q[0].start = now + (q[0].start - now) * k;
        for (const b of q) b.each *= k;
        // (y las tandas que esperan empiezan cuando acabe la anterior, ya acortada: si no, la cola
        // seguía marcando la hora de antes)
        for (let i = 1; i < q.length; i++) q[i].start = q[i - 1].start + q[i - 1].count * q[i - 1].each;
      }
    } else if (id === 'viento') {
      // Las que ya navegan se ahorran media travesía; las que zarpen mientras dure, van al doble
      // (las estacionadas no navegan y las de un ataque conjunto llegan con su jefe)
      for (const m of s.missions.filter((x) => (x.phase === 'ida' && !x.joint) || x.phase === 'vuelta')) {
        if (m.phase === 'ida') m.arrive = now + (m.arrive - now) * 0.5;
        else m.back = now + (m.back - now) * 0.5;
      }
      // (consagrado a Poseidón dura más; a otro dios, algo menos)
      s.buffs.viento = Math.max(s.buffs.viento ?? 0, now) + hours(p.duration * powerScale(s, 'viento'));
    } else {
      s.buffs[id] = Math.max(s.buffs[id] ?? 0, now) + hours(p.duration);
    }
    s.favor -= p.cost;
    s.powerReady = { ...(s.powerReady ?? {}), [id]: now + hours(p.cooldown ?? 0) };
    s.stats.powers++;
    // Con cuánto falta para poder volver a invocarla
    this.#note(`${p.icon} ${p.name} · podrás volver a invocarla en ${fmtWait(hours(p.cooldown ?? 0))}`, 'success');
    return this.#done();
  }

  /**
   * Consagra el templo a un dios (ver CONSECRATION y GODS): cuesta mucho oro, cristal y bronce y tarda
   * como subir el templo un nivel más. Al acabar, su poder queda bendecido y los demás, algo más flojos.
   */
  consecrate(god, now = this.now()) {
    this.#advance(now);
    const s = this.state;
    const g = GODS[god];
    if (!g) return this.#fail('Ese dios no existe.');
    if (this.level('templo') < CONSECRATION.level) return this.#fail(`El templo se consagra a un dios a partir del nivel ${CONSECRATION.level}.`);
    const going = s.queue?.god ?? s.consecration?.god;
    if (going) return this.#fail(`El templo ya se está consagrando a ${GODS[going].name}.`);
    if (s.god === god) return this.#fail(`El templo ya está consagrado a ${g.name}.`);
    // Es una obra más: ocupa a los constructores (y el templo sale en obras)
    if (s.queue) return this.#fail('Ya hay una obra en marcha: los constructores tienen que acabarla antes de consagrar el templo.');
    const cost = consecrationCost(s);
    if (!canAfford(s.resources, cost)) return this.#fail('No tienes el oro, el cristal y el bronce que pide la consagración.');
    this.#pay(cost, false);
    s.queue = { id: 'templo', level: this.level('templo'), god, start: now, end: now + consecrationSeconds(s) * 1000, cost };
    this.#note(`${g.icon} Los sacerdotes empiezan a consagrar el templo a ${g.name}`, 'success');
    return this.#done();
  }

  /** Las consagraciones de antes, que no ocupaban a los constructores, acaban igual. */
  #finishConsecration(t) {
    const god = this.state.consecration.god;
    this.state.consecration = null;
    this.#consecrated(god, t);
  }

  #consecrated(god, t) {
    const s = this.state;
    const g = GODS[god];
    s.god = god;
    this.#report({ t, kind: 'templo', title: `El templo queda consagrado a ${g.name}`, text: `${g.text} Los poderes de los demás dioses, algo más flojos.`, outcome: 'victoria' });
    this.#note(`${g.icon} El templo queda consagrado a ${g.name}: ${POWERS[g.power].name} más fuerte`, 'success');
  }

  acceptVisitor(now = this.now()) {
    this.#advance(now);
    const v = this.state.visitor;
    if (!v) return this.#fail('Ya no hay nadie esperando.');
    if (v.give && !canAfford(this.state.resources, v.give)) return this.#fail('No tienes lo que te piden.');
    if (v.give) this.#pay(v.give, false);
    if (v.get) this.#gain(v.get);
    if (v.units) for (const [id, n] of Object.entries(v.units)) this.state.units[id] += n;
    this.state.visitor = null;
    this.#scheduleVisit(now);
    return this.#done();
  }

  dismissVisitor(now = this.now()) {
    this.#advance(now);
    if (!this.state.visitor) return this.#fail('Ya no hay nadie esperando.');
    this.state.visitor = null;
    this.#scheduleVisit(now);
    return this.#done();
  }

  // ── Gestas de la Liga ──────────────────────────────────────────────────────

  /** La gesta a la que te han convocado (la vista de su continente), o null. */
  featInfo(now = this.now()) {
    const site = this.state.feat?.site;
    const rt = site ? this.world.islandState(site) : null;
    if (!rt?.feat || rt.feat.k !== this.state.feat.k) return null;
    return { site, name: this.world.island(site)?.name ?? '', ...this.#featView(rt.feat, now) };
  }

  /** Lo que ve un jugador de la gesta de un continente. */
  #featView(f, t) {
    const theme = FEAT_THEMES[f.theme];
    const me = f.pledged?.[this.userId] ?? null;
    const totalGlory = Object.values(f.glory ?? {}).reduce((a, b) => a + b, 0);
    const top = Object.entries(f.glory ?? {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([uid, g]) => ({ name: f.pledged?.[uid]?.name ?? f.names?.[uid] ?? '¿?', share: totalGlory ? g / totalGlory : 0, me: Number(uid) === this.userId }));
    return {
      k: f.k,
      theme: f.theme,
      themeName: theme.name,
      themeText: theme.text,
      enemy: theme.enemy,
      // El nombre para empezar una frase («La Hidra»)
      Enemy: theme.enemy.charAt(0).toUpperCase() + theme.enemy.slice(1),
      icon: theme.icon,
      stage: f.stage,
      omen: f.omen,
      start: f.start,
      end: f.end,
      nextWave: f.stage === 'lucha' ? f.nextWave : f.start,
      result: f.result ?? null,
      tier: f.tier ?? 0,
      boss: f.boss,
      kind: theme.kind ?? 'tifon',
      // Armada: quién sostiene cada fondeadero
      posts: f.boss?.posts?.map((p, i) => ({ ...p, i, holderName: p.holder != null ? (f.pledged?.[p.holder]?.name ?? f.names?.[p.holder] ?? '¿?') : null, mine: p.holder === this.userId })) ?? null,
      phases: theme.phases,
      convoked: !!f.convoked?.includes(this.userId),
      convokedCount: f.convoked?.length ?? 0,
      pledged: !!me,
      pledgedCount: Object.keys(f.pledged ?? {}).length,
      pledgeOpen: f.stage === 'presagio' || (f.stage === 'lucha' && t < f.start + featHours(FEATS.pledgeCloseHours)),
      myGlory: totalGlory ? (f.glory?.[this.userId] ?? 0) / totalGlory : 0,
      myEffort: me?.f ? (f.brought?.[this.userId] ?? 0) / me.f : 0,
      waves: f.waves ?? [],
      waiting: f.waiting ?? null,
      truceUntil: f.truceUntil ?? null,
      forge: f.forge ? { goal: f.forge.goal ?? 0, total: f.forge.total ?? 0, used: f.forge.used ?? 0, mine: f.forge.by?.[this.userId] ?? 0, room: me ? Math.floor(forgeRoom(f.forge, this.userId, me.prod)) : 0, givers: f.forge.givers ?? Object.keys(f.forge.by ?? {}).length } : null,
      myProd: me?.prod ?? 0,
      top,
    };
  }

  /** Juras combatir en la gesta del continente `site`: queda anotado tu poder y tu producción. */
  /** Leguas hasta una gesta que queda fuera de tu alcance (sin Cartas náuticas, más allá de PVP_RANGE), o 0 si llegas. */
  featOutOfReach(site) {
    const dist = this.distanceTo(site);
    return this.researchLevel('cartas') < 1 && dist > PVP_RANGE ? Math.round(dist) : 0;
  }

  pledgeFeat(site, now = this.now()) {
    this.#advance(now);
    const s = this.state;
    if (s.vacation) return this.#fail('De vacaciones no puedes jurar una gesta.');
    const far = this.featOutOfReach(site);
    if (far) return this.#fail(`Esa gesta está a ${far} leguas: sin Cartas náuticas tus flotas de guerra solo llegan a ${PVP_RANGE}. Investígalas en la academia para poder jurarla.`);
    if ((s.perjuryUntil ?? 0) > now) return this.#fail('Rompiste tu juramento en la última gesta: aún no puedes volver a jurar.');
    if (this.isProtected()) return this.#fail('Con protección de novato aún no puedes jurar gestas.');
    const power = featPower(s);
    if (!(power.f > 0)) return this.#fail('Necesitas un ejército para jurar una gesta.');
    const prod = featProd(s, now);
    const res = this.world.pledgeFeat?.(this.userId, site, { name: s.name, at: now, power, prod: prod.value, mix: prod.mix }, now);
    if (!res?.ok) return this.#fail(res?.reason ?? 'No se puede jurar ahora.');
    s.feat = { ...(s.feat ?? {}), k: res.k, site, theme: res.theme, pledgedAt: now };
    // Quien jura deja sus guerras: si no, podría tener ocupada la ciudad de otro juramentado al que
    // la tregua sagrada no deja liberarla
    const { stations, fleets } = this.pledgeCosts();
    for (const m of stations) this.endStation(m, now, 'gesta');
    for (const m of fleets) {
      m.back = now + Math.min(now - m.depart, m.trip ?? Infinity);
      m.recalled = true;
      m.phase = 'vuelta';
      m.turn = now;
    }
    if (fleets.length) this.#note(`🌋 Has jurado la gesta: ${fleets.length === 1 ? 'tu flota que iba a por otro jugador se da la vuelta' : `tus ${fleets.length} flotas que iban a por otros jugadores se dan la vuelta`}`, 'info');
    this.#note(`${FEAT_THEMES[res.theme].icon} Has jurado combatir a ${FEAT_THEMES[res.theme].enemy}`, 'success');
    return this.#done();
  }

  /**
   * Lo que se deja al jurar una gesta: las ocupaciones y bloqueos de ciudades de otros jugadores y
   * las flotas que van a atacarlas, invadirlas, bloquearlas o sabotearlas.
   */
  pledgeCosts() {
    const hostile = ['atacar', 'invadir', 'bloquear', 'sabotaje'];
    const stations = [];
    const fleets = [];
    for (const m of this.state.missions) {
      if (m.feat != null) continue;
      if (m.phase === 'estacionada' && (m.type === 'invadir' || m.type === 'bloquear')) stations.push(m);
      else if (m.phase === 'ida' && hostile.includes(m.type) && this.world.island(m.target)?.type === 'jugador') fleets.push(m);
    }
    return { stations, fleets };
  }

  /**
   * Ofrendas recursos en la fragua de Hefesto de la gesta que juraste. Solo madera, bronce y
   * cristal; si no cabe todo (topes por jugador y meta), se ofrenda lo que quepa.
   */
  featForge(site, bag, now = this.now()) {
    this.#advance(now);
    const s = this.state;
    if (s.vacation) return this.#fail('De vacaciones no puedes ofrendar.');
    const gift = {};
    for (const r of FEATS.forge.resources) {
      const n = Math.floor(Number(bag?.[r]) || 0);
      if (n > 0) gift[r] = n;
    }
    const value = forgeValue(gift);
    if (!value) return this.#fail(`Elige cuánta ${FEATS.forge.resources.map((r) => RESOURCES[r].name.toLowerCase()).join(', ')} ofrendas.`);
    if (!canAfford(s.resources, gift)) return this.#fail('No tienes tantos recursos.');
    const room = this.world.featForgeRoom?.(this.userId, site, now);
    if (!room?.ok) return this.#fail(room?.reason ?? 'La fragua no está abierta.');
    if (room.room < 1) return this.#fail(room.full ? 'La fragua ya está llena.' : 'Ya has ofrendado todo lo que puedes en esta gesta.');
    // Si no cabe todo, se recorta cada recurso en la misma proporción (redondeando hacia arriba,
    // para que la última ofrenda pueda llenar la fragua del todo)
    if (value > room.room) {
      const k = room.room / value;
      for (const r of Object.keys(gift)) gift[r] = Math.min(gift[r], Math.ceil(gift[r] * k));
    }
    const paid = forgeValue(gift);
    if (!paid) return this.#fail('Ya has ofrendado todo lo que puedes en esta gesta.');
    this.#pay(gift);
    this.world.featForge(this.userId, site, paid, now);
    this.#note(`🔥 Ofrendas ${fmtBag(gift)} en la fragua de Hefesto`, 'success');
    return this.#done();
  }

  /** El mundo te convoca a una gesta (o te avisa de que no hay ninguna cerca). */
  featSummoned(info, t) {
    this.state.feat = info ? { k: info.k, site: info.site, theme: info.theme } : null;
    if (info) {
      const theme = FEAT_THEMES[info.theme];
      this.#report({ t, kind: 'gesta', island: info.site, islandName: info.siteName, title: `${theme.icon} ${theme.name}`, text: `${theme.text} Estás convocado a la gesta de ${info.siteName}: jura la gesta desde el panel del continente y manda tu flota antes de cada oleada.` });
      this.#note(`${theme.icon} ¡${theme.enemy.charAt(0).toUpperCase() + theme.enemy.slice(1)} despierta en ${info.siteName}! Estás convocado a la gesta`, 'info');
    }
    this.#dirty = true;
  }

  /** Tu flota llega al continente de la gesta: espera allí a la próxima oleada. */
  #arriveFeat(m, isl, t) {
    const res = this.world.featArrive?.(isl.id, this.userId, t, m);
    if (!res?.ok) {
      this.#report({ t, kind: 'gesta', island: isl.id, islandName: isl.name, title: `Nada que hacer en ${isl.name}`, text: res?.reason ?? 'La gesta ya ha terminado. La flota vuelve a casa.' });
      return;
    }
    m.phase = 'estacionada';
    m.feat = isl.id;
    m.waitSince = t;
    m.stationedAt = t;
    this.#note(res.post != null ? `${res.icon} Tu flota llega al fondeadero ${res.post + 1} frente a ${isl.name}: luchará por él en la próxima oleada` : `${res.icon} Tu flota espera a ${res.enemy} frente a ${isl.name}: combatirá en la próxima oleada`, 'info');
  }

  /** Tu flota ha combatido en una oleada: vuelve a casa con los que queden. */
  settleFeat(m, { left, lost, kills = 0, report, result, stay = false }, t) {
    m.units = clean(left);
    this.#mercsLost(lost ?? {});
    this.state.stats.kills += kills;
    if (report) this.#report(result ? { ...report, battle: pick(result) } : report);
    if (report) this.#note(`${report.icon ?? '🌋'} ${report.title}`, report.outcome === 'derrota' ? 'error' : 'success');
    this.#dirty = true;
    if (!count(m.units)) this.state.missions = this.state.missions.filter((x) => x !== m);
    else if (stay) return; // en un fondeadero de la Armada: se queda
    else {
      m.phase = 'vuelta';
      m.turn = t;
      m.back = t + (m.arrive - m.depart);
    }
  }

  /** La disputa por la reliquia de una gesta: tus flotas (`changes`: [misión, unidades]) vuelven con lo que les queda. */
  featDuel(changes, lost, kills) {
    for (const [m, units] of changes) {
      m.units = clean(units);
      if (!count(m.units)) this.state.missions = this.state.missions.filter((x) => x !== m);
    }
    this.#mercsLost(lost);
    this.state.stats.kills += kills;
    this.#dirty = true;
  }

  /** Se acaba la gesta: las flotas que esperaban vuelven a casa sin combatir. */
  featRelease(m, t, text) {
    if (m.phase !== 'estacionada' || m.feat == null) return;
    m.phase = 'vuelta';
    m.turn = t;
    m.back = t + (m.arrive - m.depart);
    if (text) this.#note(text, 'info');
    this.#dirty = true;
  }

  /** Juraste y no combatiste: ceniza en tu producción y un tiempo sin poder jurar. */
  featPerjury({ themeName, siteName }, t) {
    const P = FEATS.perjury;
    this.state.buffs.ceniza = Math.max(this.state.buffs.ceniza ?? 0, t + featHours(P.hours));
    this.state.perjuryUntil = t + featHours(P.days * 24);
    this.#report({ t, kind: 'gesta', outcome: 'derrota', islandName: siteName, title: 'Perjuro', text: `Juraste combatir en ${themeName} y no has llevado ni un barco ni ofrendado en la fragua. Los dioses cubren tu isla de ceniza: −${Math.round(P.ash * 100)} % de producción durante ${P.hours} h, y no podrás jurar otra gesta en ${P.days} días.` });
    this.#note(`🌫️ Perjuro: −${Math.round(P.ash * 100)} % de producción durante ${P.hours} h`, 'error');
    this.#dirty = true;
  }

  /** Lo que ganas (o recuperas) al acabar una gesta. */
  receiveFeatReward({ bag, blessingHours = 0, wounded, relic, theme, top, heart, won, report, emblem, navarch, statue }, t) {
    const s = this.state;
    // Estatua en tu isla (los tres de más gloria en una victoria)
    if (statue) s.statue = statue;
    // Un emblema nuevo para el estandarte (tramo Oro en una victoria)
    if (emblem && !(s.emblems ?? []).includes(emblem)) {
      s.emblems = [...(s.emblems ?? []), emblem];
      this.#note(`${emblem} Nuevo emblema para tu estandarte: cámbialo desde tu perfil`, 'success');
    }
    this.#gain(bag);
    if (blessingHours > 0) s.buffs.olimpo = Math.max(s.buffs.olimpo ?? 0, t + featHours(blessingHours));
    for (const [id, n] of Object.entries(wounded ?? {})) if (n > 0 && s.units[id] != null) s.units[id] += n;
    if (won) s.stats.feats = (s.stats.feats ?? 0) + 1;
    if (top) s.stats.featTop = (s.stats.featTop ?? 0) + 1;
    if (heart) s.stats.featHeart = (s.stats.featHeart ?? 0) + 1;
    if (navarch) s.stats.featNavarch = (s.stats.featNavarch ?? 0) + 1;
    if (won && FEAT_THEMES[theme]?.kind === 'hidra') s.stats.featHydra = (s.stats.featHydra ?? 0) + 1;
    if (s.feat) s.feat.result = report?.outcome ?? null;
    if (report) this.#report(report);
    if (report) this.#note(`${FEAT_THEMES[theme]?.icon ?? '🌋'} ${report.title}${fmtBag(bag) ? ` · ${fmtBag(bag)}` : ''}`, won ? 'success' : 'error');
    // La reliquia legendaria, para quien gana la disputa al caer el enemigo
    if (relic) this.#findRelic(t, `al vencer en la disputa por los restos de ${FEAT_THEMES[theme]?.enemy ?? 'la bestia'}`, 'legendaria', theme);
    this.#dirty = true;
  }

  // ── Llamadas del mundo (otros jugadores) ───────────────────────────────────

  /** Todo lo que podría ver un espía en tu isla (lo que ve de verdad depende de cuántos botes mande). */
  spyReport() {
    return {
      units: Object.fromEntries(Object.entries(this.state.units).filter(([, n]) => n > 0)),
      resources: Object.fromEntries(RESOURCE_KEYS.map((r) => [r, Math.floor(this.state.resources[r])])),
      wall: this.level('muralla'),
      watch: this.level('torre'),
      town: this.level('ayuntamiento'),
      faro: this.level('faro'),
      fosos: this.researchLevel('fosos'),
      cadena: this.researchLevel('cadena'),
      safe: protectedAmount(this.state),
      support: (this.world.supportersAt?.(this.state.home, this.userId) ?? []).map(({ game, mission }) => ({ from: game.name, units: { ...mission.units } })),
      upgrades: { forja: this.level('forja'), herreria: this.researchLevel('herreria'), armaduras: this.researchLevel('armaduras') },
    };
  }

  /**
   * Otro jugador ataca tu isla en el instante `t`. Defienden tus tropas en casa
   * y la muralla; si ganan los atacantes se llevan recursos (salvo lo protegido).
   */
  receiveAttack({ attackerId = null, attackerName, units, atkMul, hpMul, cargoMul = 1, hold = 0, islandName, joint = false, war = false }, t) {
    const s = this.state;
    const { result, wall } = this.#defend({ units, atkMul, hpMul }, t, attackerName);

    let stolen = null;
    let cargo = 0;
    for (const [id, n] of Object.entries(result.att.left)) cargo += n * unitCargo(id, hold);
    cargo = Math.floor(cargo * cargoMul);
    const outcome = result.winner === 'att' ? 'derrota' : result.winner === 'def' ? 'victoria' : 'empate';
    // Quien te saquea otra vez el mismo día se lleva cada vez menos (salvo en guerra)
    const looted = (s.lootedBy ?? []).filter((x) => x.t > t - hours(24));
    const times = attackerId != null && !war ? looted.filter((x) => x.uid === attackerId).length : 0;
    const share = ANTI_BULLY.lootDecay[Math.min(times, ANTI_BULLY.lootDecay.length - 1)];
    if (outcome === 'derrota') {
      const bag = {};
      const safe = protectedAmount(s);
      for (const res of RESOURCE_KEYS) bag[res] = Math.max(0, s.resources[res] - safe);
      stolen = takeLoot(bag, cargo, share);
      for (const [res, n] of Object.entries(stolen)) s.resources[res] -= n;
      s.lootedBy = attackerId != null ? [...looted, { uid: attackerId, t }] : looted;
    }
    // Arrasado: si pierdes casi todo tu ejército, unas horas sin que nadie te ataque
    const C = ANTI_BULLY.crush;
    const defenders = count(result.def.start ?? {});
    const crushed = outcome === 'derrota' && !war && defenders >= C.min && count(result.def.lost) >= defenders * C.share;
    if (crushed) s.crushUntil = Math.max(s.crushUntil ?? 0, t + hours(C.hours));
    const title = {
      victoria: `Has rechazado el ataque de ${attackerName}`,
      empate: joint ? `${attackerName} se retiran de tu isla` : `${attackerName} se retira de tu isla`,
      derrota: joint ? `${attackerName} han saqueado tu isla` : `${attackerName} ha saqueado tu isla`,
    }[outcome];
    const extra = [
      outcome === 'derrota' && share < 1 ? `Ya te había saqueado hoy: esta vez solo se lleva el ${Math.round(share * 100)} % de lo que habría podido.` : '',
      crushed ? `🛡️ Has perdido casi todo tu ejército: nadie te puede atacar, bloquear ni invadir durante ${C.hours} h (salvo en guerra; si atacas tú, se acaba).` : '',
    ];
    const text = [defenseText(result), ...extra].filter(Boolean).join(' ');
    this.#report({ t, kind: 'defensa', outcome, title, text: text || undefined, islandName, battle: pick(result), loot: stolen, towers: wall.towers, enemy: attackerName });
    this.#note(`⚔️ ${title}`, outcome === 'derrota' ? 'error' : 'success');
    this.#dirty = true;
    return { result, stolen: stolen ?? {}, share, crushed };
  }

  /** Un informe y un aviso que llegan de fuera (por ejemplo, de tus tropas de apoyo). */
  receiveNews(report, note, kind = 'info') {
    if (report) this.#report(report);
    if (note) this.#note(note, kind);
    this.#dirty = true;
  }

  /** Llega a tu isla un transporte de otro jugador. */
  receiveTransport({ fromName, cargo, islandName, trade }, t) {
    this.#gain(cargo);
    if (trade) {
      this.#report({ t, kind: 'transporte', islandName, title: `Llega tu trato con ${fromName}`, text: 'Sus mercaderes han atracado en tu puerto con lo acordado en el mercado.', loot: { ...cargo }, enemy: fromName });
      this.#note(`⚖️ Han llegado los mercaderes de ${fromName} con tu trato`, 'success');
    } else {
      this.#report({ t, kind: 'transporte', islandName, title: `${fromName} te envía recursos`, loot: { ...cargo }, enemy: fromName });
      this.#note(`📦 ${fromName} te ha enviado recursos`, 'success');
    }
    this.#dirty = true;
  }

  // ── Mercado del archipiélago: los tratos viajan en barco ───────────────────

  /** Aparta `n` barcos mercantes para llevar una oferta del mercado. Dice si los había libres. */
  holdShips(n, now = this.now()) {
    this.#advance(now);
    if ((this.state.units.mercante ?? 0) < n) return false;
    this.state.units.mercante -= n;
    this.#flush(true);
    return true;
  }

  /** Vuelven al puerto los mercaderes de una oferta que se retira o caduca. */
  releaseShips(n) {
    if (!(n > 0)) return;
    this.state.units.mercante = (this.state.units.mercante ?? 0) + n;
    this.#flush(true);
  }

  /**
   * Zarpa tu parte de un trato del mercado: `ships` mercantes con `cargo` hacia la ciudad `to` de
   * `partner`. Con `held`, los barcos ya estaban apartados (los de la oferta); si no, salen del
   * puerto. Con `pay`, la carga se cobra ahora (si no, ya se apartó al publicar la oferta). La carga
   * se entrega al llegar y los barcos vuelven después.
   */
  sendTrade({ to, partner, cargo, ships, held = false, pay = false }, now = this.now()) {
    this.#advance(now);
    if (!held && (this.state.units.mercante ?? 0) < ships) return this.#fail(`Para llevar tu parte necesitas ${ships} ${ships === 1 ? 'barco mercante libre' : 'barcos mercantes libres'} en el puerto.`);
    if (pay && !canAfford(this.state.resources, cargo)) return this.#fail('No tienes lo que piden.');
    if (pay) this.#pay(cargo, false);
    if (!held) this.state.units.mercante -= ships;
    const isl = this.world.island(to);
    const seconds = travelSeconds(this.state, this.distanceTo(to), UNITS.mercante.speed, this.#wind(now));
    this.state.missions.push({
      id: this.state.seq++,
      type: 'comercio',
      target: to,
      targetName: isl?.name ?? partner,
      partner,
      units: ships > 0 ? { mercante: ships } : {},
      cargo: { ...cargo },
      depart: now,
      arrive: now + seconds * 1000,
      back: null,
      phase: 'ida',
      hero: false,
    });
    return this.#done();
  }

  /** Una flota enemiga llega a bloquear tu puerto: la recibe tu flota (con la de tus aliados). */
  receiveBlockade({ attackerName, units, atkMul, hpMul }, t) {
    const s = this.state;
    const sea = splitForces(units).sea;
    // Sin barcos de guerra que defiendan el puerto, ni hay combate
    const defenders = [s.units, ...(this.world.supportersAt?.(s.home, this.userId) ?? []).map((x) => x.mission.units)];
    if (!defenders.some((u) => hasCombat(splitForces(u).sea))) {
      return { result: { seaWon: true, naval: null, att: { start: sea, left: { ...sea }, lost: {} }, def: { start: {}, left: {}, lost: {} } } };
    }
    const { result } = this.#defend({ units: sea, atkMul, hpMul }, t, attackerName);
    const title = result.seaWon ? `${attackerName} vence a tu flota frente al puerto` : `Tu flota rechaza el bloqueo de ${attackerName}`;
    this.#report({ t, kind: 'defensa', outcome: result.seaWon ? 'derrota' : 'victoria', title, islandName: this.homeIsland?.name, battle: pick(result), enemy: attackerName });
    this.#note(`⛓️ ${title}`, result.seaWon ? 'error' : 'success');
    this.#dirty = true;
    return { result };
  }

  /** Empieza un bloqueo de tu puerto ('bloquear') o la ocupación de tu ciudad ('invadir'). */
  portSeized(kind, info, t) {
    const s = this.state;
    // Si entra, es que no estaba protegida en este instante: un escudo que empiece más tarde ya no vale
    s.shieldFrom = s.shieldUntil = 0;
    if (kind === 'invadir') {
      s.occupied = { ...info, owed: {} };
      this.#report({
        t,
        kind: 'ocupacion',
        islandName: this.homeIsland?.name,
        outcome: 'derrota',
        title: `${info.name} ocupa tu ciudad`,
        enemy: info.name,
        text: `Sus tropas se quedan con el ${Math.round(OCCUPATION.tribute * 100)} % de lo que produces, controlan tu puerto (no zarpa nadie, no entran transportes ni mercaderes y tus colonias no te mandan nada) y pueden saquear tu almacén. Entrena tropas y échalos desde el puerto, o pide a tu alianza que mande tropas de apoyo. Como mucho se quedarán ${OCCUPATION.hours} h.`,
      });
      this.#note(`🦅 ¡${info.name} ocupa tu ciudad!`, 'error');
    } else {
      s.blockade = { ...info };
      this.#report({
        t,
        kind: 'ocupacion',
        islandName: this.homeIsland?.name,
        outcome: 'derrota',
        title: `${info.name} bloquea tu puerto`,
        enemy: info.name,
        text: `Sus barcos de guerra no dejan zarpar a nadie, no entran transportes ni mercaderes y tus colonias no te pueden mandar nada. Ataca su flota desde el puerto con tus barcos de guerra, o pide a tu alianza que mande tropas de apoyo. Como mucho aguantarán ${BLOCKADE.hours} h.`,
      });
      this.#note(`⛓️ ¡${info.name} bloquea tu puerto!`, 'error');
    }
    this.#dirty = true;
  }

  /**
   * Termina el bloqueo o la ocupación. Devuelve el tributo que se llevan los invasores
   * (si los han echado, se queda en tu almacén).
   */
  portFreed(kind, { reason, who }, t) {
    const s = this.state;
    const info = kind === 'invadir' ? s.occupied : s.blockade;
    if (!info) return {};
    if (kind === 'invadir') s.occupied = null;
    else s.blockade = null;
    let owed = {};
    for (const [r, n] of Object.entries(info.owed ?? {})) if (Math.floor(n) > 0) owed[r] = Math.floor(n);
    if (reason === 'liberada') {
      this.#gain(owed);
      owed = {};
    }
    // Un respiro: unas horas sin bloqueos ni invasiones (si solo cambia de manos, no)
    if (reason !== 'relevo') {
      if (!isShielded(s.shieldFrom, s.shieldUntil, t)) s.shieldFrom = t;
      s.shieldUntil = Math.max(s.shieldUntil ?? 0, t + hours(PROTECTION.shieldHours));
      this.#note(`🛡️ Tu ciudad queda protegida ${PROTECTION.shieldHours} h contra bloqueos e invasiones`, 'success');
    }
    const name = info.name;
    const text =
      reason === 'liberada'
        ? who && who !== s.name ? (kind === 'invadir' ? `🛡️ ${who} ha liberado tu ciudad de ${name}` : `🛡️ ${who} ha roto el bloqueo de ${name}`) : null
        : reason === 'relevo' ? null
        : kind === 'invadir' ? `🦅 Las tropas de ${name} se marchan de tu ciudad${count(owed) ? ` llevándose ${fmtBag(owed)}` : ''}`
        : `⛓️ ${name} levanta el bloqueo: tu puerto vuelve a estar libre`;
    if (text) this.#note(text, 'success');
    this.#dirty = true;
    return owed;
  }

  /** Quien ocupa tu ciudad se lleva el tributo apartado y parte de lo que no esconde tu almacén. */
  plunderedBy({ name, capacity }, t) {
    const s = this.state;
    const tribute = {};
    for (const [r, n] of Object.entries(s.occupied?.owed ?? {})) if (Math.floor(n) > 0) tribute[r] = Math.floor(n);
    if (s.occupied) s.occupied.owed = {};
    const safe = protectedAmount(s);
    const bag = {};
    for (const res of RESOURCE_KEYS) bag[res] = Math.max(0, s.resources[res] - safe);
    const loot = takeLoot(bag, capacity, OCCUPATION.plunderShare);
    for (const [r, n] of Object.entries(loot)) s.resources[r] -= n;
    const all = { ...tribute };
    for (const [r, n] of Object.entries(loot)) all[r] = (all[r] ?? 0) + n;
    this.#report({ t, kind: 'ocupacion', islandName: this.homeIsland?.name, outcome: 'derrota', title: `${name} saquea tu ciudad`, loot: all, enemy: name, text: 'Se llevan el tributo de lo que has producido y parte de lo que tu almacén no esconde.' });
    this.#note(`💰 ${name} saquea tu ciudad${fmtBag(all) ? `: ${fmtBag(all)}` : ''}`, 'error');
    this.#dirty = true;
    return { tribute, loot };
  }

  /** Aparta recursos (oferta del mercado del archipiélago). Devuelve si había bastantes. */
  takeResources(bag, now = this.now()) {
    this.#advance(now);
    if (!canAfford(this.state.resources, bag)) return false;
    this.#pay(bag, false);
    this.#flush(true);
    return true;
  }

  /** Entrega recursos que vienen de otro jugador o del mercado. */
  giveResources(bag, note) {
    this.#gain(bag);
    if (note) this.#note(note, 'success');
    this.#flush(true);
  }

  // ── Internos ───────────────────────────────────────────────────────────────

  /** Experiencia por las bajas causadas en un combate. */
  #heroXp(killed, t) {
    const h = this.state.hero;
    if (!h) return;
    let xp = 0;
    for (const [id, n] of Object.entries(killed ?? {})) xp += (n * (UNITS[id].atk + UNITS[id].hp)) / 10;
    h.xp += Math.round(xp);
    while (h.level < HERO.maxLevel && h.xp >= HERO.xpFor(h.level + 1)) {
      h.level++;
      h.points++;
      this.#note(`🎖️ ${h.name} sube a nivel ${h.level}: tienes un punto de habilidad`, 'success');
    }
    // En el nivel máximo ya no acumula más experiencia
    if (h.level >= HERO.maxLevel) h.xp = Math.min(h.xp, HERO.xpFor(HERO.maxLevel));
  }

  #heroWounded(t) {
    const h = this.state.hero;
    if (!h) return;
    h.mission = null;
    h.woundedUntil = t + hours(HERO.woundHours);
    this.#note(`🎖️ ${h.name} vuelve herido. Tardará en recuperarse.`, 'error');
  }

  #fail(reason) {
    this.#flush(false);
    return { ok: false, reason };
  }

  #done() {
    this.#flush(true);
    return { ok: true };
  }

  #flush(changed) {
    const notes = this.#notes.splice(0);
    if (changed || this.#dirty || notes.length) {
      this.#dirty = false;
      this.dirty = true;
      this.dispatchEvent(new Event('change'));
    }
    for (const n of notes) this.dispatchEvent(new CustomEvent('notify', { detail: n }));
  }

  /** Suma favor sin pasar del tope del templo. Devuelve lo que ha sumado de verdad. */
  #addFavor(n) {
    const s = this.state;
    const before = s.favor;
    s.favor = Math.max(before, Math.min(favorMax(s), before + n));
    return Math.round(s.favor - before);
  }

  /** Aviso para el jugador. En el servidor se guarda para enseñarlo cuando se conecte. */
  #note(text, kind = 'info') {
    const note = { id: this.state.seq++, t: this.state.lastUpdate, text, kind };
    this.#notes.push(note);
    this.state.notes.push(note);
    if (this.state.notes.length > MAX_NOTES) this.state.notes.splice(0, this.state.notes.length - MAX_NOTES);
  }

  #report(data) {
    const r = { id: this.state.seq++, read: false, ...data };
    this.state.reports.unshift(r);
    this.#trimReports();
    return r;
  }

  /** Se quedan los anclados y los MAX_REPORTS más recientes del resto. */
  #trimReports() {
    let loose = 0;
    this.state.reports = this.state.reports.filter((r) => r.pinned || ++loose <= MAX_REPORTS);
  }

  /** Gasto que cuenta para la puntuación (salvo que `invest` sea false). */
  #pay(cost, invest = true) {
    for (const [res, n] of Object.entries(cost)) this.state.resources[res] -= n;
    if (invest) this.state.stats.spent += sum(cost);
  }

  /** Devuelve una parte (`share`) de lo pagado; lo invertido (si `invest`) deja de contar en los puntos. */
  #refund(cost, share = 1, invest = true) {
    for (const [res, n] of Object.entries(cost)) this.state.resources[res] += Math.floor(n * share);
    if (invest) this.state.stats.spent = Math.max(0, this.state.stats.spent - sum(cost));
  }

  /** Recursos que llegan de fuera: botines, recompensas, regalos. */
  #gain(bag) {
    for (const [res, n] of Object.entries(bag ?? {})) this.state.resources[res] += n;
  }

  /** Avanza el tiempo hasta `now` procesando los sucesos en orden. */
  #advance(now) {
    if (this.mirror) {
      // El espejo del navegador no decide nada: solo deja correr la producción
      const ev = this.#nextEvent();
      if (ev && ev.t <= now) this.due = true;
      this.#accrue(Math.min(now, ev?.t ?? now));
      return;
    }
    if (this.busy) return;
    this.busy = true;
    try {
      this.#ensureTasks(now);
      this.#trimShelter();
      for (let guard = 0; guard < 20000; guard++) {
        const ev = this.#nextEvent();
        if (!ev || ev.t > now) break;
        this.#accrue(ev.t);
        ev.run(ev.t);
        this.#dirty = true;
      }
      this.#accrue(now);
    } finally {
      this.busy = false;
    }
  }

  #nextEvent() {
    const s = this.state;
    let best = null;
    const consider = (t, run) => {
      if (!best || t < best.t) best = { t, run };
    };
    if (s.queue) consider(s.queue.end, (t) => this.#finishBuilding(t));
    if (s.researchQueue) consider(s.researchQueue.end, (t) => this.#finishResearch(t));
    for (const b of Object.keys(s.training)) {
      const head = s.training[b][0];
      if (head) consider(head.start + (head.done + 1) * head.each, (t) => this.#trainOne(b, t));
    }
    for (const m of s.missions) {
      // Las estacionadas no tienen fecha; las de un ataque conjunto las resuelve quien lo dirige
      // (salvo los bloqueos y las ocupaciones, que duran un tiempo máximo)
      if (m.phase === 'estacionada' && m.until) consider(m.until, (t) => this.endStation(m, t, 'tiempo'));
      if (m.phase === 'estacionada' || (m.joint && m.phase === 'ida')) continue;
      consider(m.phase === 'ida' ? m.arrive : m.back, (t) => this.#missionEvent(m, t));
    }
    if (s.consecration) consider(s.consecration.end, (t) => this.#finishConsecration(t));
    if (s.raid) consider(s.raid.arrival, (t) => this.#resolveRaid(t));
    if (s.macedon) consider(s.macedon.arrival, (t) => this.#resolveMacedon(t));
    else if (s.nextRaidAt && !s.vacation) consider(s.nextRaidAt, (t) => this.#spawnRaid(t));
    if (s.visitor) consider(s.visitor.expires, (t) => this.#visitorLeaves(t));
    else if (s.nextVisitAt && !s.vacation) consider(s.nextVisitAt, (t) => this.#spawnVisitor(t));
    for (const col of s.colonies) if (col.upgradeEnd) consider(col.upgradeEnd, () => this.#finishColony(col));
    // Colonias que vuelven a producir tras un saqueo de la horda
    for (const col of s.colonies) if (col.raidedUntil > s.lastUpdate) consider(col.raidedUntil, () => delete col.raidedUntil);
    // Cambia la temporada del archipiélago: cambia la producción
    consider(worldEventAt(s.lastUpdate).end, () => {});
    // El final de un efecto divino también es un suceso: cambia la producción
    for (const [id, until] of Object.entries(s.buffs)) consider(until, () => delete s.buffs[id]);
    for (const c of s.mercs ?? []) consider(c.until, (t) => this.#dismissMercs(c, t));
    // Si la paga de las tropas se come el oro, cuando se acabe desertan los que no se pueden pagar
    if (!s.vacation) {
      const eco = economy(s, s.lastUpdate);
      if (eco.pay > 0 && eco.net.oro < 0) {
        const at = s.lastUpdate + (s.resources.oro / -eco.net.oro) * HOUR_MS;
        consider(Math.max(s.lastUpdate, at), (t) => this.#desert(t));
      }
    }
    return best;
  }

  /** Sin oro para la paga: se marchan tropas (las que más cobran primero) hasta que el oro alcance. */
  #desert(t) {
    const s = this.state;
    let deficit = -economy(s, t).net.oro;
    if (deficit <= 0) return;
    const gone = [];
    const paid = PLAYER_UNITS.filter((id) => UNITS[id].pay).sort((a, b) => UNITS[b].pay - UNITS[a].pay);
    for (const id of paid) {
      if (deficit <= 0) break;
      const each = UNITS[id].pay * universe.speed;
      let n = Math.min(Math.ceil(deficit / each), totalUnits(s)[id] ?? 0);
      if (!n) continue;
      deficit -= n * each;
      gone.push(`${n} × ${UNITS[id].name}`);
      // Primero los de casa y luego los de las flotas
      const home = Math.min(n, s.units[id] ?? 0);
      s.units[id] -= home;
      n -= home;
      for (const m of s.missions) {
        if (n <= 0) break;
        const k = Math.min(n, m.units[id] ?? 0);
        if (!k) continue;
        m.units[id] -= k;
        if (!m.units[id]) delete m.units[id];
        n -= k;
      }
    }
    if (gone.length) this.#note(`💸 Sin oro para pagarles, desertan ${gone.join(', ')}`, 'error');
  }

  #accrue(t) {
    const s = this.state;
    const start = s.lastUpdate;
    const h = Math.max(0, t - start) / HOUR_MS;
    s.lastUpdate = Math.max(start, t);
    if (h === 0 || s.vacation) return; // de vacaciones la isla ni produce ni gasta
    s.favor = Math.min(favorMax(s), s.favor + favorRate(s, start) * h);
    const eco = economy(s, start);
    const cap = storageCapacity(s);
    // Si el mantenimiento se come la comida, a partir de ese momento hay hambruna
    let fed = h;
    if (eco.net.comida < 0) fed = Math.min(h, s.resources.comida / -eco.net.comida);
    this.#produce(eco.net, fed, cap);
    if (h > fed) this.#produce(eco.hungry, h - fed, cap);
    // El tributo de la ocupación se va apartando hasta que los invasores se lo llevan
    if (s.occupied) {
      const owed = (s.occupied.owed ??= {});
      for (const res of RESOURCE_KEYS) if (eco.tribute[res] > 0) owed[res] = (owed[res] ?? 0) + eco.tribute[res] * h;
    }
  }

  #produce(rates, h, cap) {
    if (h <= 0) return;
    const res = this.state.resources;
    for (const key of RESOURCE_KEYS) {
      const d = rates[key] * h;
      if (d > 0 && res[key] < cap) res[key] = Math.min(cap, res[key] + d);
      else if (d < 0) res[key] = Math.max(0, res[key] + d);
    }
  }

  #finishBuilding(t) {
    const q = this.state.queue;
    // (la consagración del templo es una obra más: no sube el nivel, deja el templo a su dios)
    if (q.god) {
      this.state.queue = null;
      this.#consecrated(q.god, t);
      return;
    }
    this.state.buildings[q.id] = q.level;
    this.state.queue = null;
    this.state.stats.upgrades = (this.state.stats.upgrades ?? 0) + 1;
    const b = BUILDINGS[q.id];
    this.#note(`${b.icon} ${b.name} ha alcanzado el nivel ${q.level}`, 'success');
    this.#ensureRaid(t);
    this.#ensureVisits(t);
    // El Coloso no tiene final: cada cinco niveles se anuncia a todo el archipiélago
    if (q.id === 'coloso' && q.level % 5 === 0) {
      this.#note(`🗽 Tu Coloso alcanza el nivel ${q.level}. Marineros de todo el archipiélago lo ven brillar.`, 'success');
      this.world.announce?.(`🗽 ${this.state.name} lleva su Coloso a nivel ${q.level}`);
    }
  }

  #finishResearch() {
    const q = this.state.researchQueue;
    this.state.research[q.id] = q.level;
    this.state.researchQueue = null;
    this.state.stats.researched = (this.state.stats.researched ?? 0) + 1;
    const r = RESEARCH[q.id];
    this.#note(`${r.icon} Investigación completada: ${r.name} nivel ${q.level}`, 'success');
  }

  #trainOne(building, t) {
    const q = this.state.training[building];
    const head = q[0];
    head.done++;
    this.state.units[head.unit]++;
    this.state.stats.trained = (this.state.stats.trained ?? 0) + 1;
    if (head.done >= head.count) {
      q.shift();
      if (q[0]) q[0].start = t;
      const u = UNITS[head.unit];
      this.#note(`${u.emoji} ${head.count} × ${u.name} ${head.count === 1 ? 'listo' : 'listos'}`, 'success');
    }
  }

  // ── Flotas ─────────────────────────────────────────────────────────────────

  #missionEvent(m, t) {
    if (m.phase === 'vuelta') {
      if (m.base != null) return this.#backToBase(m, t);
      for (const [id, n] of Object.entries(m.units)) this.state.units[id] += n;
      for (const [res, n] of Object.entries(m.cargo)) this.state.resources[res] += n;
      this.state.missions = this.state.missions.filter((x) => x !== m);
      if (m.hero && this.state.hero) this.state.hero.mission = null;
      if (this.#spiesHome(m, t)) return;
      const loot = fmtBag(m.cargo);
      if (m.type === 'tributo') this.#note(`💰 Llega a tu capital lo que mandas desde ${m.targetName}${loot ? `: ${loot}` : ''}`, 'success');
      else if (m.type === 'comercio') this.#note(`⚖️ Tus mercaderes vuelven de ${m.targetName}${loot ? ` con la carga que no pudieron entregar: ${loot}` : ''}`, loot ? 'info' : 'success');
      else this.#note(`⚓ Ha vuelto la flota de ${m.targetName}${loot ? `: ${loot}` : ''}`, 'success');
      return;
    }

    const isl = this.world.island(m.target);
    if (!isl) {
      // La isla ha desaparecido del mundo: la flota vuelve sin más
    } else if (m.type === 'recoger') this.#arriveWreck(m, isl, t);
    else if (isl.type === 'jugador') {
      if (m.type === 'explorar') this.#arriveSpy(m, isl, t);
      else if (m.type === 'sabotaje') this.#arriveSabotage(m, isl, t);
      else if (m.type === 'apoyo') {
        // Si ya no sois aliados al llegar, las tropas se dan la vuelta
        if (!this.world.sameAlliance?.(this.userId, isl.owner)) {
          this.#report({ t, kind: 'apoyo', island: isl.id, islandName: isl.name, title: `Apoyo rechazado en ${isl.name}`, text: 'Ya no sois aliados. Tus tropas vuelven a casa.' });
          m.rejected = true;
        } else if (this.world.stationAt?.(isl.owner)) this.#arriveRelief(m, isl, t);
      } else if (m.type === 'transporte' || m.type === 'comercio') this.#arriveTransport(m, isl, t);
      else if (m.type === 'bloquear') this.#arriveBlockade(m, isl, t);
      else this.#arrivePlayerAttack(m, isl, t);
    } else if (m.type === 'explorar') this.#arriveExplore(m, isl, t);
    else if (m.type === 'guarnicion') this.#arriveGarrison(m, isl, t);
    else if (m.type === 'bloquear' && isl.type === 'continente') this.#arriveFeat(m, isl, t);
    else if (m.type === 'atacar') {
      const colonist = this.world.islandState(isl.id)?.colonizedBy;
      if (colonist != null && colonist !== this.userId) this.#arriveColonyRaid(m, isl, t);
      else if (isl.type !== 'continente') this.#arriveAttack(m, isl, t);
      // Una gesta (en marcha o ya acabada, si no ha llegado otra horda) da su propio motivo al llegar
      else if (this.world.islandState(isl.id)?.feat && !this.world.islandState(isl.id).horde) this.#arriveFeat(m, isl, t);
      else this.#arriveHorde(m, isl, t);
    }
    else if (m.type === 'colonizar') this.#arriveColonize(m, isl, t);
    else if (m.type === 'conquistar') this.#arriveConquer(m, isl, t);
    else if (m.type === 'expedicion') this.#arriveExpedition(m, isl, t);

    if (m.type === 'apoyo' && !m.rejected && count(m.units) > 0) {
      // Las tropas se quedan defendiendo hasta que las retires
      m.phase = 'estacionada';
      m.stationedAt = t;
      const host = this.world.playerInfo(isl.owner)?.name ?? isl.name;
      this.#note(`🛡️ Tus tropas ya defienden ${isl.name}`, 'success');
      this.world.hostNews?.(isl.owner, `🛡️ ${this.state.name} ha enviado tropas para defender tu ciudad`);
      this.#report({ t, kind: 'apoyo', island: isl.id, islandName: isl.name, title: `Defendiendo la ciudad de ${host}`, text: 'Tus tropas se quedan hasta que las retires. Siguen comiendo de tus graneros.' });
      return;
    }
    // Un bloqueo o una ocupación que empieza: la flota se queda allí
    if (m.phase === 'estacionada') return;
    if (count(m.units) > 0) {
      m.phase = 'vuelta';
      m.turn = t;
      m.back = t + (m.arrive - m.depart) * (m.slow ?? 1);
      // Las expediciones pasan un rato explorando la niebla antes de volver
      if (m.type === 'expedicion') m.back += hours(EXPEDITION.stayHours);
    } else {
      this.state.missions = this.state.missions.filter((x) => x !== m);
      if (m.hero) this.#heroWounded(t);
    }
  }

  #know(id, data) {
    this.state.known[id] = { ...this.state.known[id], explored: true, ...data };
  }

  #intel(isl, rt, t) {
    const scale = this.neutralScale();
    const intel = { t, garrison: garrisonAt(isl, rt, t, scale), stock: stockAt(isl, rt, t, scale) };
    if (intel.garrison.kraken) intel.kraken = krakenLevel(rt);
    // La colonia de otro jugador: su guarnición
    if (rt?.colonizedBy != null && rt.colonizedBy !== this.userId) intel.garrison = this.world.colonyGarrison?.(isl.id) ?? {};
    if (rebuilding(isl, rt, t)) intel.rebuildUntil = rt.stockAt;
    this.#know(isl.id, { intel });
    return intel;
  }

  #arriveExplore(m, isl, t) {
    this.state.stats.explorations = (this.state.stats.explorations ?? 0) + 1;
    const rt = this.world.islandState(isl.id);
    const first = !this.state.known[isl.id]?.explored;
    const intel = this.#intel(isl, rt, t);
    let text = `${ISLAND_TYPES[isl.type].icon} Es ${ISLAND_TYPES[isl.type].name.toLowerCase()}.`;
    let loot = null;
    if (isl.type === 'ruinas' && !rt.looted) {
      rt.looted = true;
      this.world.touch?.(isl.id);
      this.state.stats.treasures++;
      for (const [res, n] of Object.entries(isl.treasure)) m.cargo[res] = (m.cargo[res] ?? 0) + n;
      if (Math.random() < BASIC_RELIC_CHANCE) this.#findRelic(t, `entre las ruinas de ${isl.name}`, 'basica');
      loot = { ...isl.treasure };
      text += ' ¡Entre los escombros había un tesoro!';
    } else if (isl.type === 'ruinas') {
      text += ' Alguien se llevó ya el tesoro.';
    } else if (intel.rebuildUntil) {
      text += ' Alguien la ha arrasado hace poco: se están reconstruyendo y no hay nada que llevarse.';
    } else if (isl.type === 'kraken') {
      text += intel.garrison.kraken
        ? ` 🐙 ¡El Kraken está aquí! Sus ojos brillan al fondo de la fosa. Es de nivel ${intel.kraken}: ${krakenText(intel.kraken)}.`
        : ' El Kraken no está: solo sus tritones guardan la fosa.';
    } else if (isl.type === 'libre') {
      text += rt.colonizedBy != null
        ? ` Ya es una colonia de ${this.world.playerInfo(rt.colonizedBy)?.name ?? 'otro imperio'}.`
        : ` Tierra fértil: una colonia aquí produciría ${RESOURCES[isl.specialty].emoji} ${RESOURCES[isl.specialty].name.toLowerCase()}.`;
    }
    this.#report({ t, kind: 'exploracion', island: isl.id, islandName: isl.name, title: `${first ? 'Descubierta' : 'Explorada'}: ${isl.name}`, text, intel, loot });
    this.#note(`🔭 ${isl.name}: ${ISLAND_TYPES[isl.type].name}`, 'success');
  }

  /** Saboteadores en la ciudad de otro jugador: si no los pillan, queman o retrasan algo. */
  #arriveSabotage(m, isl, t) {
    const owner = this.world.playerInfo(isl.owner)?.name ?? isl.name;
    const rel = this.world.relation?.(this.userId, isl.owner);
    const res = rel === 'aliado' || rel === 'pacto' || this.world.truce?.(this.userId, isl.owner, t) ? null : this.world.sabotage?.(isl.owner, { attackerName: this.state.name, stealth: relicBonus(this.state, 'sigilo') }, t);
    if (!res) {
      this.#report({ t, kind: 'exploracion', island: isl.id, islandName: isl.name, title: `Sabotaje cancelado en ${isl.name}`, text: 'Los saboteadores no han podido (o no debían) acercarse. Vuelven a casa.' });
      return;
    }
    if (res.caught) {
      const lost = { ...m.units };
      m.units = {};
      this.#report({ t, kind: 'exploracion', island: isl.id, islandName: isl.name, outcome: 'derrota', title: `Saboteadores capturados en ${isl.name}`, text: `Los vigías de ${owner} los han descubierto. Has perdido los botes.`, lostUnits: lost });
      this.#note(`🔥 Han capturado a tus saboteadores en ${isl.name}`, 'error');
      return;
    }
    this.state.stats.sabotages = (this.state.stats.sabotages ?? 0) + 1;
    this.#report({ t, kind: 'exploracion', island: isl.id, islandName: isl.name, outcome: 'victoria', title: `Sabotaje en ${isl.name}`, text: res.text, enemy: owner });
    this.#note(`🔥 Sabotaje en ${isl.name}: ${res.text}`, 'success');
  }

  /** Te sabotean la ciudad. Muralla y torre de vigía ayudan a pillarlos. */
  receiveSabotage({ attackerName, stealth = 0 }, t) {
    const chance = Math.min(0.65, 0.15 + 0.08 * this.level('muralla') + spyGuard(this.level('torre'))) * (1 - stealth);
    if (Math.random() < chance) {
      this.#report({ t, kind: 'defensa', outcome: 'victoria', title: 'Saboteadores capturados', text: `Tus vigías han capturado a los saboteadores de ${attackerName} antes de que hicieran nada.` });
      this.#note(`🔥 Tus vigías han capturado a unos saboteadores de ${attackerName}`, 'success');
      this.#dirty = true;
      return { caught: true };
    }
    const q = this.state.queue;
    let mine;
    let theirs;
    if (q && Math.random() < 0.5) {
      // Retrasan la obra en marcha (un 30 % de lo que le queda, como mucho una hora de juego)
      const delay = Math.round(Math.min(Math.max(0, q.end - t) * 0.3, hours(1)));
      q.end += delay;
      const mins = Math.max(1, Math.round(delay / 60000));
      mine = `Han saboteado la obra de ${BUILDINGS[q.id].name}: se retrasa ${mins} min.`;
      theirs = `La obra de ${BUILDINGS[q.id].name} se retrasa ${mins} min.`;
    } else {
      // Queman parte de lo que no está a salvo en el almacén
      const safe = protectedAmount(this.state);
      const pool = RESOURCE_KEYS.filter((r) => this.state.resources[r] - safe > 50).sort(() => Math.random() - 0.5).slice(0, 2);
      const burnt = {};
      for (const r of pool) {
        const n = Math.floor((this.state.resources[r] - safe) * 0.12);
        if (n > 0) {
          burnt[r] = n;
          this.state.resources[r] -= n;
        }
      }
      mine = Object.keys(burnt).length ? `Han quemado ${fmtBag(burnt)} de tus almacenes.` : 'No encontraron nada que quemar.';
      theirs = Object.keys(burnt).length ? `Arden ${fmtBag(burnt)} en sus almacenes.` : 'No había nada fuera del almacén que quemar.';
    }
    this.#report({ t, kind: 'defensa', outcome: 'derrota', title: 'Sabotaje en tu ciudad', text: `Saboteadores de ${attackerName}. ${mine}` });
    this.#note(`🔥 ¡Sabotaje! ${mine}`, 'error');
    this.#dirty = true;
    return { caught: false, text: theirs };
  }

  /** Asalto a la horda bárbara de un continente: cada bárbaro abatido cuenta para el reparto del botín. */
  #arriveHorde(m, isl, t) {
    const rt = this.world.islandState(isl.id);
    const h = rt?.horde;
    // Si llega cuando ya ha vencido el plazo, la horda ya ha arrasado (aunque el servidor aún no lo haya anotado)
    if (!h || !count(h.garrison) || t >= h.deadline) {
      this.#report({ t, kind: 'ataque', island: isl.id, islandName: isl.name, title: `La horda ya no está en ${isl.name}`, text: 'Cuando llegó tu flota ya no quedaba nadie. Vuelve a casa.' });
      return;
    }
    const { atkMul, hpMul } = playerCombat(this.state, { mission: m, t });
    const heroAtk = m.hero ? this.heroBonus('ataque') : 0;
    const result = assault({ units: m.units, atkMul: atkMul + heroAtk, hpMul }, { units: h.garrison });
    if (m.hero) this.#heroXp(result.def.lost, t);
    const killed = count(result.def.lost);
    h.garrison = Object.fromEntries(Object.entries(result.def.left).filter(([, n]) => n > 0));
    h.damage[this.userId] = (h.damage[this.userId] ?? 0) + killed;
    h.names = { ...(h.names ?? {}), [this.userId]: this.state.name };
    this.state.stats.kills += killed;
    m.units = result.att.left;
    this.#mercsLost(result.att.lost);
    this.world.touch?.(isl.id);
    const left = count(h.garrison);
    const outcome = result.winner === 'att' ? 'victoria' : result.winner === 'def' ? 'derrota' : 'empate';
    this.#report({
      t,
      kind: 'ataque',
      island: isl.id,
      islandName: isl.name,
      outcome,
      title: left ? `Contra la horda de ${isl.name}` : `¡Has acabado con la horda de ${isl.name}!`,
      text: `Tus tropas abaten ${killed} bárbaros. ${left ? `Quedan ${left}.` : 'No queda ninguno: el botín se reparte entre todos los que lucharon.'}`,
      battle: pick(result),
      enemy: 'Horda bárbara',
    });
    this.#note(`🔥 Horda de ${isl.name}: abates ${killed} bárbaros${left ? `, quedan ${left}` : ''}`, killed ? 'success' : 'error');
    if (!left) this.world.hordeDefeated?.(isl.id, t);
  }

  /** Una reliquia como premio (por ejemplo, por ser quien más bárbaros abatió). */
  awardRelic(where, rarity, t = this.now()) {
    this.#findRelic(t, where, rarity);
    this.#flush(true);
  }

  #arriveSpy(m, isl, t) {
    const info = this.world.truce?.(this.userId, isl.owner, t) ? null : this.world.spyPlayer?.(isl.owner, t);
    if (!info) {
      this.#report({ t, kind: 'exploracion', island: isl.id, islandName: isl.name, title: `Sin noticias de ${isl.name}`, text: 'El bote no ha podido acercarse.' });
      return;
    }
    // La torre de vigía puede descubrir los botes: cuantos más se mandan, más fácil es verlos
    const boats = count(m.units);
    if (Math.random() < spyRisk(info.watch ?? 0, boats, relicBonus(this.state, 'sigilo'))) {
      const lost = { ...m.units };
      m.units = {};
      const them = boats === 1 ? 'el bote y lo han hundido' : `los ${boats} botes y los han hundido`;
      this.#report({ t, kind: 'exploracion', island: isl.id, islandName: isl.name, outcome: 'derrota', title: `Espías descubiertos en ${isl.name}`, text: `Los vigías de ${info.name} han visto ${them}.`, lostUnits: lost });
      this.#note(`🔭 Han descubierto a tus espías en ${isl.name}`, 'error');
      this.world.hostNews?.(isl.owner, `🔭 Tus vigías han hundido ${boats === 1 ? 'un bote espía' : `${boats} botes espía`} de ${this.state.name}`);
      return;
    }
    this.state.stats.explorations = (this.state.stats.explorations ?? 0) + 1;
    const intel = spyIntel(info, spyTier(boats), t);
    const more = intel.level < SPY_TIERS.length ? ' Con más botes habrían averiguado más, aunque es más fácil que los vean.' : '';
    // Lo que han visto viaja con los botes: el informe llega cuando vuelven (ver #spiesHome)
    m.spied = {
      island: isl.id,
      islandName: isl.name,
      title: `Espionaje: ${isl.name}`,
      text: `Ciudad de ${info.name}, espiada con ${boats} ${boats === 1 ? 'bote' : 'botes'}. Ayuntamiento nivel ${info.town}, muralla nivel ${info.wall}.${more}`,
      intel,
    };
  }

  /** Los espías vuelven (a casa o a su base) con lo que vieron: ahora sí llega su informe. */
  #spiesHome(m, t) {
    const s = m.spied;
    if (!s) return false;
    delete m.spied;
    this.#know(s.island, { intel: s.intel });
    this.#report({ t, kind: 'exploracion', island: s.island, islandName: s.islandName, title: s.title, text: s.text, intel: s.intel });
    this.#note(`🔭 Tus espías vuelven de ${s.islandName} con su informe`, 'success');
    return true;
  }

  #arriveTransport(m, isl, t) {
    this.world.settlePort?.(isl.owner, t);
    const port = this.world.playerInfo(isl.owner)?.port;
    if (port) {
      const text = port.kind === 'invadir' ? `${port.name} ocupa la ciudad: no dejan desembarcar la carga.` : `${port.name} bloquea el puerto: los barcos no pueden entrar.`;
      this.#report({ t, kind: 'transporte', island: isl.id, islandName: isl.name, title: `Puerto cerrado en ${isl.name}`, text: `${text} Vuelven con todo.` });
      return;
    }
    const trade = m.type === 'comercio';
    const delivered = this.world.deliver?.(isl.owner, { fromName: this.state.name, cargo: m.cargo, islandName: this.homeIsland?.name, trade }, t);
    const owner = this.world.playerInfo(isl.owner)?.name ?? isl.name;
    if (!delivered) {
      this.#report({ t, kind: 'transporte', island: isl.id, islandName: isl.name, title: `Nadie recoge la carga en ${isl.name}`, text: 'Los barcos vuelven con todo.' });
      return;
    }
    if (trade) {
      this.#report({ t, kind: 'transporte', island: isl.id, islandName: isl.name, title: `Trato entregado a ${owner}`, text: 'Tus mercaderes vuelven a casa.', loot: { ...m.cargo }, enemy: owner });
      this.#note(`⚖️ Tus mercaderes han entregado el trato en ${isl.name}`, 'success');
    } else {
      this.state.stats.transports = (this.state.stats.transports ?? 0) + 1;
      this.#report({ t, kind: 'transporte', island: isl.id, islandName: isl.name, title: `Carga entregada a ${owner}`, loot: { ...m.cargo }, enemy: owner });
      this.#note(`📦 Carga entregada en ${isl.name}`, 'success');
    }
    m.cargo = {};
  }

  #arrivePlayerAttack(m, isl, t) {
    // Quien bloquea u ocupa la ciudad llega antes a este instante (puede que se le acabe el tiempo justo antes)
    this.world.settlePort?.(isl.owner, t);
    // Lo que valía al zarpar puede haber cambiado por el camino
    const rel = this.world.relation?.(this.userId, isl.owner);
    const away = this.world.playerInfo?.(isl.owner)?.vacation;
    const port = this.world.playerInfo?.(isl.owner)?.port;
    const taken = port?.kind === 'invadir';
    const truce = this.world.truce?.(this.userId, isl.owner, t);
    if (rel === 'aliado' || rel === 'pacto' || away || taken || truce) {
      const why = truce
        ? 'Habéis jurado la misma gesta: los dioses imponen una tregua sagrada y tu flota se da la vuelta.'
        : taken
        ? port.by === this.userId
          ? 'Ya ocupas esa ciudad: tu flota se da la vuelta.'
          : `${port.name} ha ocupado la ciudad antes de que llegaras: tu flota se da la vuelta.`
        : away
          ? `${this.world.playerInfo(isl.owner).name} se ha ido de vacaciones: su isla no se puede atacar.`
          : rel === 'aliado'
            ? 'Ahora sois aliados: tu flota se da la vuelta sin combatir.'
            : 'Vuestras alianzas han firmado un pacto de no agresión: tu flota se da la vuelta.';
      this.#report({ t, kind: 'ataque', island: isl.id, islandName: isl.name, title: `Ataque cancelado en ${isl.name}`, text: why });
      return;
    }
    const { atkMul, hpMul } = playerCombat(this.state, { mission: m, t });
    const hero = m.hero ? { atk: this.heroBonus('ataque'), cargo: 1 + this.heroBonus('botin') } : { atk: 0, cargo: 1 };
    const war = this.world.relation?.(this.userId, isl.owner) === 'guerra';
    const cargoMul = hero.cargo * (war ? 1 + DIPLOMACY.warLoot : 1) * (1 + relicBonus(this.state, 'botin'));
    // Los aliados que se han unido a este ataque combaten como un solo ejército
    let allies = this.world.jointFleets?.(`${this.userId}-${m.id}`, t) ?? [];
    // Un aliado que juró la misma gesta que el defensor no combate contra él (tregua sagrada)
    allies = allies.filter((a) => {
      if (a.uid == null || !this.world.truce?.(a.uid, isl.owner, t)) return true;
      a.settle({ left: a.mission.units, loot: {}, kills: 0, won: false, report: { t, kind: 'ataque', island: isl.id, islandName: isl.name, title: `Ataque cancelado en ${isl.name}`, text: 'Habéis jurado la misma gesta que su dueño: los dioses imponen una tregua sagrada y tu flota se da la vuelta sin combatir.' } });
      return false;
    });
    const groups = [
      { units: { ...m.units }, atkMul: atkMul + hero.atk, hpMul },
      ...allies.map((a) => ({ units: { ...a.mission.units }, atkMul: a.combat.atkMul, hpMul: a.combat.hpMul, ally: a })),
    ];
    // Un solo ejército con los multiplicadores ponderados por lo que aporta cada uno
    const army = combineGroups(groups);
    const size = count(army.units);
    // El mérito de las bajas, según el ataque que trae cada uno
    const shares = groups.map(attackOf);
    const shareSum = shares.reduce((a, b) => a + b, 0) || 1;
    const names = allies.map((a) => a.name);
    const res = this.world.attackPlayer?.(
      isl.owner,
      { attackerId: this.userId, attackerName: names.length ? `${[this.state.name, ...names].slice(0, -1).join(', ')} y ${names.at(-1)}` : this.state.name, joint: names.length > 0, units: army.units, atkMul: army.atkMul, hpMul: army.hpMul, cargoMul, hold: merchantHold(this.state), islandName: this.homeIsland?.name },
      t,
    );
    if (!res) {
      const empty = { t, kind: 'ataque', island: isl.id, islandName: isl.name, title: `No hay nadie en ${isl.name}`, text: 'La ciudad está vacía. La flota vuelve a casa.' };
      this.#report(empty);
      for (const a of allies) a.settle({ left: a.mission.units, loot: {}, kills: 0, won: false, report: empty });
      return;
    }
    const { result, stolen, share = 1 } = res;
    // Honor: abatir a alguien mucho más pequeño cuenta poco para la clasificación militar
    const honor = war ? 1 : pvpHonor(this.score(), this.world.playerInfo?.(isl.owner)?.score ?? this.score());
    const lefts = shareSurvivors(groups.map((g) => g.units), result.att.left);
    const loots = splitBag(stolen, lefts.map((u) => cargoOf(u, merchantHold(this.state))));
    const killed = count(result.def.lost);
    const outcome = result.winner === 'att' ? 'victoria' : result.winner === 'def' ? 'derrota' : 'empate';
    const enemy = this.world.playerInfo(isl.owner)?.name ?? isl.name;
    const battleLog = pick(result);
    const warText = war ? `Guerra entre alianzas: los barcos cargan un ${Math.round(DIPLOMACY.warLoot * 100)} % más de botín.` : '';

    m.units = lefts[0];
    for (const [r, n] of Object.entries(loots[0])) m.cargo[r] = (m.cargo[r] ?? 0) + n;
    if (m.hero) this.#heroXp(result.def.lost, t);
    this.state.stats.kills += Math.round(((killed * shares[0]) / shareSum) * honor);
    this.state.stats.loot += count(loots[0]);
    if (outcome === 'victoria') {
      this.state.stats.victories++;
      this.state.stats.pvpWins++;
    }
    // Invasión: si sus defensores han caído y quedan tropas en tierra, se quedan ocupando la ciudad
    // (salvo que acabe de librarse de otra ocupación: entonces solo se saquea)
    const target = this.world.playerInfo?.(isl.owner);
    const shielded = isShielded(target?.shieldFrom, target?.shield, t);
    const occupy = m.type === 'invadir' && outcome === 'victoria' && hasCombat(splitForces(m.units).land) && !shielded;
    const title = occupy
      ? `Has invadido ${isl.name}`
      : { victoria: `Has saqueado ${isl.name}`, derrota: `Derrota en ${isl.name}`, empate: `Retirada de ${isl.name}` }[outcome];
    const occupyText = occupy
      ? `🦅 Tus tropas ocupan la ciudad durante ${OCCUPATION.hours} h como mucho: controlas su puerto, te quedas el ${Math.round(OCCUPATION.tribute * 100)} % de lo que produce y puedes lanzar ataques desde allí.`
      : m.type === 'invadir' && outcome === 'victoria'
        ? shielded
          ? 'La ciudad acaba de librarse de un bloqueo o una ocupación y está protegida: tus tropas la saquean y vuelven a casa.'
          : 'No te quedan tropas de tierra para ocupar la ciudad.'
        : '';
    const bullyText = [
      outcome === 'victoria' && share < 1 ? `Ya le habías saqueado hoy: esta vez solo te llevas el ${Math.round(share * 100)} % de lo que habrías podido.` : '',
      honor < 1 ? `Es mucho más pequeño que tú: sus bajas solo cuentan un ${Math.round(honor * 100)} % para tu clasificación militar.` : honor > 1 ? `Es más grande que tú: sus bajas cuentan un ${Math.round(honor * 100)} % para tu clasificación militar.` : '',
      res.crushed ? 'Ha perdido casi todo su ejército: queda unas horas a salvo de ataques.' : '',
    ];
    const text = [phaseText(result), names.length ? `🤝 Ataque conjunto con ${names.join(', ')}. El botín se reparte según la bodega de cada uno.` : '', warText, occupyText, ...bullyText].filter(Boolean).join(' ') || undefined;
    this.#report({ t, kind: 'ataque', island: isl.id, islandName: isl.name, outcome, title, text, battle: battleLog, loot: loots[0], enemy, pvp: true });
    this.#note(`${occupy ? '🦅' : '⚔️'} ${title}${fmtBag(loots[0]) ? ` · botín ${fmtBag(loots[0])}` : ''}`, outcome === 'victoria' ? 'success' : 'error');
    if (occupy) this.#station(m, isl, t, OCCUPATION.hours);

    allies.forEach((a, i) => {
      const g = groups[i + 1];
      const allyTitle = { victoria: `Ataque conjunto: saqueo de ${isl.name}`, derrota: `Ataque conjunto: derrota en ${isl.name}`, empate: `Ataque conjunto: retirada de ${isl.name}` }[outcome];
      a.settle({
        left: lefts[i + 1],
        loot: loots[i + 1],
        kills: Math.round(((killed * shares[i + 1]) / shareSum) * (a.uid != null && !war ? pvpHonor(this.world.playerInfo?.(a.uid)?.score ?? 0, this.world.playerInfo?.(isl.owner)?.score ?? 0) : 1)),
        won: outcome === 'victoria',
        report: {
          t,
          kind: 'ataque',
          island: isl.id,
          islandName: isl.name,
          outcome,
          title: allyTitle,
          text: [`🤝 Al mando, ${this.state.name}. Tus tropas: ${count(g.units)} de las ${size} del ataque.`, warText].filter(Boolean).join(' '),
          battle: battleLog,
          loot: loots[i + 1],
          enemy,
          pvp: true,
        },
      });
    });
  }

  /** Resultado del ataque conjunto al que se unió esta flota (lo resuelve quien lo dirige). */
  settleJoint(m, { left, loot, kills, won, report }, t) {
    m.units = Object.fromEntries(Object.entries(left).filter(([, n]) => n > 0));
    for (const [r, n] of Object.entries(loot)) m.cargo[r] = (m.cargo[r] ?? 0) + n;
    this.state.stats.kills += kills;
    this.state.stats.loot += count(loot);
    if (won) {
      this.state.stats.victories++;
      this.state.stats.pvpWins++;
    }
    if (count(m.units) > 0) {
      m.phase = 'vuelta';
      m.turn = t;
      m.back = t + (m.trip ?? m.arrive - m.depart);
    } else {
      this.state.missions = this.state.missions.filter((x) => x !== m);
    }
    this.receiveNews(report, `⚔️ ${report.title}${fmtBag(loot) ? ` · botín ${fmtBag(loot)}` : ''}`, won ? 'success' : 'error');
  }

  /** El ataque al que te uniste ya no existe (lo han retirado): tu flota vuelve. */
  releaseJoint(m, now) {
    m.phase = 'vuelta';
    m.turn = now;
    m.recalled = true;
    m.back = now + Math.min(Math.max(0, now - m.depart), m.trip ?? Infinity);
    this.#note(`🤝 El ataque conjunto contra ${m.targetName} se ha cancelado: tu flota vuelve a casa`, 'error');
    this.#flush(true);
  }

  // ── Bloqueos y ocupaciones ─────────────────────────────────────────────────

  /** Tus barcos llegan a bloquear un puerto: primero tienen que vencer a su flota. */
  #arriveBlockade(m, isl, t) {
    this.world.settlePort?.(isl.owner, t);
    const info = this.world.playerInfo?.(isl.owner);
    const rel = this.world.relation?.(this.userId, isl.owner);
    const port = info?.port;
    const why =
      this.world.truce?.(this.userId, isl.owner, t) ? 'Habéis jurado la misma gesta: los dioses imponen una tregua sagrada y tu flota se da la vuelta.'
      : rel === 'aliado' ? 'Ahora sois aliados: tu flota se da la vuelta.'
      : rel === 'pacto' ? 'Vuestras alianzas han firmado un pacto de no agresión: tu flota se da la vuelta.'
      : info?.vacation ? `${info.name} se ha ido de vacaciones: su puerto no se puede bloquear.`
      : port?.kind === 'invadir' ? `${port.name} ha ocupado la ciudad: su puerto ya está en otras manos.`
      : port ? `${port.name} se te ha adelantado y ya bloquea el puerto.`
      : isShielded(info?.shieldFrom, info?.shield, t) ? `${info.name} acaba de librarse de un bloqueo o una ocupación: su puerto está protegido un tiempo.`
      : '';
    if (why) {
      this.#report({ t, kind: 'ataque', island: isl.id, islandName: isl.name, title: `Bloqueo cancelado en ${isl.name}`, text: why });
      return;
    }
    const { atkMul, hpMul } = playerCombat(this.state, { mission: m, t });
    const heroAtk = m.hero ? this.heroBonus('ataque') : 0;
    const res = this.world.blockadePlayer?.(isl.owner, { attackerName: this.state.name, units: m.units, atkMul: atkMul + heroAtk, hpMul }, t);
    if (!res) {
      this.#report({ t, kind: 'ataque', island: isl.id, islandName: isl.name, title: `No hay nadie en ${isl.name}`, text: 'La ciudad está vacía. La flota vuelve a casa.' });
      return;
    }
    const { result } = res;
    m.units = clean(result.att.left);
    if (m.hero) this.#heroXp(result.def.lost, t);
    this.state.stats.kills += count(result.def.lost);
    const won = result.seaWon && hasCombat(m.units);
    const enemy = info?.name ?? isl.name;
    const title = won ? `Bloqueas el puerto de ${isl.name}` : `No has podido bloquear ${isl.name}`;
    const text = won
      ? `${result.naval ? 'Has vencido a su flota.' : 'No había barcos de guerra en el puerto.'} Tus barcos se quedan frente a la ciudad ${BLOCKADE.hours} h como mucho: no zarpa nadie, no entran transportes ni mercaderes y sus colonias no le pueden mandar nada.`
      : 'Su flota defiende el puerto. Lo que queda de la tuya vuelve a casa.';
    this.#report({ t, kind: 'ataque', island: isl.id, islandName: isl.name, outcome: won ? 'victoria' : 'derrota', title, text, battle: result.naval ? pick(result) : undefined, enemy, pvp: true });
    this.#note(`⛓️ ${title}`, won ? 'success' : 'error');
    if (won) this.#station(m, isl, t, BLOCKADE.hours);
  }

  /** La flota se queda frente a la ciudad (bloqueo) o dentro de ella (ocupación) un máximo de `h` horas. */
  #station(m, isl, t, h) {
    m.units = clean(m.units);
    m.phase = 'estacionada';
    m.stationedAt = t;
    m.until = t + hours(h);
    // El primer saqueo ya ha sido el del asalto
    if (m.type === 'invadir') m.plunderAt = t + hours(OCCUPATION.plunderHours);
    const banner = this.state.banner?.color ?? null;
    this.world.seizePort?.(isl.owner, m.type, { by: this.userId, name: this.state.name, banner, mission: m.id, since: t, until: m.until }, t);
  }

  /**
   * Termina un bloqueo o una ocupación y la flota vuelve. `reason`: 'retirada' (la retiras tú),
   * 'tiempo', 'liberada' (te han vencido; `who` es quien), 'relevo' (tu ejército ocupa la ciudad
   * que bloqueabas) o 'paz' (ya no estáis enfrentados). Salvo si te han echado, el tributo
   * pendiente se va con las tropas.
   */
  endStation(m, t, reason, who = null) {
    if (m.phase !== 'estacionada' || (m.type !== 'bloquear' && m.type !== 'invadir')) return;
    const owed = this.world.liftStation?.(m.target, { by: this.userId, mission: m.id, kind: m.type, reason, who }, t) ?? {};
    for (const [r, n] of Object.entries(owed)) {
      const v = Math.floor(n);
      if (v > 0) m.cargo[r] = (m.cargo[r] ?? 0) + v;
    }
    m.units = clean(m.units);
    const what = m.type === 'invadir' ? `la ocupación de ${m.targetName}` : `el bloqueo de ${m.targetName}`;
    const text = {
      tiempo: `${m.type === 'invadir' ? '🦅' : '⛓️'} Se acaba el tiempo: termina ${what} y tus tropas vuelven a casa`,
      relevo: `⛓️ Tu ejército ha tomado ${m.targetName}: la flota del bloqueo vuelve a casa`,
      paz: `🕊️ Ya no estáis enfrentados: termina ${what}`,
      gesta: `🌋 Has jurado la gesta: termina ${what} y tus tropas vuelven a casa`,
    }[reason];
    if (text) this.#note(text, 'info');
    this.#dirty = true;
    if (count(m.units) > 0) {
      m.phase = 'vuelta';
      m.turn = t;
      m.back = t + (m.arrive - m.depart);
    } else {
      this.state.missions = this.state.missions.filter((x) => x !== m);
      if (m.hero) this.#heroWounded(t);
    }
  }

  /** Alguien ha atacado tu bloqueo o tu ocupación (el dueño de la ciudad o sus aliados). */
  stationFought(m, { result, broken, enemy }, t) {
    m.units = clean(result.def.left);
    this.#mercsLost(result.def.lost);
    this.state.stats.kills += count(result.att.lost);
    if (m.hero) this.#heroXp(result.att.lost, t);
    const what = m.type === 'invadir' ? `la ocupación de ${m.targetName}` : `el bloqueo de ${m.targetName}`;
    const title = broken ? `${enemy} rompe ${what}` : `Tus tropas resisten: mantienes ${what}`;
    this.#report({ t, kind: 'defensa', island: m.target, islandName: m.targetName, outcome: broken ? 'derrota' : 'victoria', title, battle: pick(result), enemy });
    this.#note(`${m.type === 'invadir' ? '🦅' : '⛓️'} ${title}`, broken ? 'error' : 'success');
    if (broken) this.endStation(m, t, 'liberada', enemy);
    else this.#dirty = true;
  }

  /** Saquea la ciudad que ocupas: el tributo apartado y parte de su almacén van a tu capital en barcos requisados. */
  plunder(id, now = this.now()) {
    this.#advance(now);
    const m = this.occupations().find((x) => x.id === id);
    if (!m) return this.#fail('Ya no ocupas esa ciudad.');
    if (now < (m.plunderAt ?? 0)) return this.#fail('Tus tropas aún no pueden volver a saquear la ciudad.');
    const isl = this.world.island(m.target);
    const capacity = Math.floor(cargoOf(m.units, merchantHold(this.state)) * (1 + relicBonus(this.state, 'botin')));
    const res = this.world.plunderCity?.(isl?.owner, { name: this.state.name, capacity }, now);
    if (!res) return this.#fail('No se puede saquear ahora.');
    // También lo que ya llevaban encima las tropas (el botín del asalto y de sus ataques)
    const cargo = {};
    for (const bag of [res.tribute, res.loot, m.cargo]) for (const [r, n] of Object.entries(bag)) if (n > 0) cargo[r] = (cargo[r] ?? 0) + n;
    m.cargo = {};
    m.plunderAt = now + hours(OCCUPATION.plunderHours);
    this.state.stats.loot += count(res.loot) + count(res.tribute);
    if (count(cargo) > 0) {
      const travel = this.#travelHome(m.target, { mercante: 1 }) * 1000;
      this.state.missions.push({ id: this.state.seq++, type: 'tributo', target: m.target, targetName: m.targetName, units: {}, cargo, depart: now - travel, arrive: now, turn: now, back: now + travel, phase: 'vuelta', hero: false });
    }
    this.#report({
      t: now,
      kind: 'ocupacion',
      island: m.target,
      islandName: m.targetName,
      title: `Saqueo de ${m.targetName}`,
      loot: cargo,
      text: count(cargo) ? 'Barcos requisados en su puerto llevan a tu capital el tributo y lo saqueado del almacén.' : 'No había nada que llevarse.',
    });
    this.#note(`💰 Saqueas ${m.targetName}${fmtBag(cargo) ? `: ${fmtBag(cargo)} de camino a casa` : ''}`, 'success');
    this.#flush(true);
    return { ok: true, cargo };
  }

  /** Tus tropas de apoyo llegan a una ciudad aliada bloqueada u ocupada: primero hay que liberarla. */
  #arriveRelief(m, isl, t) {
    const { atkMul, hpMul } = playerCombat(this.state);
    const res = this.world.fightStation?.(isl.owner, { units: m.units, atkMul, hpMul, name: this.state.name }, t, { fromSea: true });
    if (!res?.result) return;
    m.units = clean(res.result.att.left);
    this.#mercsLost(res.result.att.lost);
    this.state.stats.kills += count(res.result.def.lost);
    const what = res.kind === 'invadir' ? 'la ocupación' : 'el bloqueo';
    const title = res.broken ? `Has liberado ${isl.name}` : `No has podido romper ${what} de ${isl.name}`;
    const text = res.broken ? `Has vencido a las tropas de ${res.enemy}. Tus tropas se quedan defendiendo la ciudad.` : `Las tropas de ${res.enemy} resisten. Lo que queda de las tuyas vuelve a casa.`;
    this.#report({ t, kind: 'ataque', island: isl.id, islandName: isl.name, outcome: res.broken ? 'victoria' : 'derrota', title, text, battle: pick(res.result), enemy: res.enemy, pvp: true });
    this.#note(`🛡️ ${title}`, res.broken ? 'success' : 'error');
    if (!res.broken || !hasCombat(m.units)) m.rejected = true;
  }

  /**
   * Una flota que zarpó de una base vuelve a ella; si ya no es tuya, sigue hasta casa. A una ciudad
   * ocupada le deja el botín (se va con el tributo); a una colonia, lo manda a la capital.
   */
  #backToBase(m, t) {
    const base = this.bases().find((x) => x.id === m.base);
    if (base) {
      const colonyBase = base.type === 'guarnicion';
      for (const [id, n] of Object.entries(m.units)) if (n > 0) base.units[id] = (base.units[id] ?? 0) + n;
      if (colonyBase) this.#gain(m.cargo);
      else for (const [r, n] of Object.entries(m.cargo)) if (n > 0) base.cargo[r] = (base.cargo[r] ?? 0) + n;
      this.state.missions = this.state.missions.filter((x) => x !== m);
      if (this.#spiesHome(m, t)) return;
      const loot = fmtBag(m.cargo);
      this.#note(colonyBase ? `🏕️ Tus tropas vuelven a ${base.targetName}${loot ? ` y mandan a la capital ${loot}` : ''}` : `🦅 Tus tropas vuelven a ${base.targetName}${loot ? ` con ${loot}` : ''}`, 'success');
      return;
    }
    const travel = this.#travelHome(m.from, m.units) * 1000;
    const name = m.fromName;
    // Un viaje nuevo (con otro id, para que el mapa dibuje la nueva ruta) desde la base perdida
    Object.assign(m, { id: this.state.seq++, base: null, target: m.from, targetName: name, from: null, fromName: null, depart: t - travel, arrive: t, turn: t, back: t + travel, recalled: false });
    this.#note(`⚓ ${name} ya no es tu base: tu flota sigue hasta casa`, 'info');
  }

  /** Tus tropas llegan a tu colonia: se quedan de guarnición (si ya había una, se suman a ella). */
  #arriveGarrison(m, isl, t) {
    if (this.world.islandState(isl.id)?.colonizedBy !== this.userId || !this.colony(isl.id)) {
      this.#report({ t, kind: 'ataque', island: isl.id, islandName: isl.name, title: `${isl.name} ya no es tu colonia`, text: 'Tus tropas vuelven a casa.' });
      return;
    }
    const here = this.garrisons().find((g) => g.target === isl.id);
    if (here) {
      for (const [id, n] of Object.entries(m.units)) if (n > 0) here.units[id] = (here.units[id] ?? 0) + n;
      m.units = {};
      this.#note(`🏕️ Llegan refuerzos a la guarnición de ${isl.name}`, 'success');
      return;
    }
    m.phase = 'estacionada';
    m.stationedAt = t;
    this.#note(`🏕️ Tus tropas ya guardan ${isl.name}: puedes zarpar desde allí`, 'success');
    this.#report({ t, kind: 'apoyo', island: isl.id, islandName: isl.name, title: `Guarnición en ${isl.name}`, text: 'Tus tropas defienden la colonia y puedes lanzar ataques desde allí («Zarpar desde»). Se quedan hasta que las retires y siguen comiendo de tus graneros.' });
  }

  /** Tu flota llega a la colonia de otro jugador: si vence a su guarnición y desembarca, la saquea. */
  #arriveColonyRaid(m, isl, t) {
    const rt = this.world.islandState(isl.id);
    const owner = rt?.colonizedBy;
    const info = this.world.playerInfo?.(owner);
    const rel = this.world.relation?.(this.userId, owner);
    const why =
      this.world.truce?.(this.userId, owner, t)
        ? 'Habéis jurado la misma gesta: los dioses imponen una tregua sagrada y tu flota se da la vuelta.'
        : info?.vacation
          ? `${info.name} se ha ido de vacaciones: sus colonias no se pueden atacar.`
          : rel === 'aliado'
            ? 'Ahora sois aliados: tu flota se da la vuelta sin combatir.'
            : rel === 'pacto'
              ? 'Vuestras alianzas han firmado un pacto de no agresión: tu flota se da la vuelta.'
              : (rt?.raidedUntil ?? 0) > t
                ? 'Alguien la ha saqueado antes que tú: no queda nada que llevarse y tu flota se da la vuelta.'
                : '';
    if (why) {
      this.#report({ t, kind: 'ataque', island: isl.id, islandName: isl.name, title: `Ataque cancelado en ${isl.name}`, text: why });
      return;
    }
    const { atkMul, hpMul } = playerCombat(this.state, { mission: m, t });
    const war = rel === 'guerra';
    const cargoMul = (m.hero ? 1 + this.heroBonus('botin') : 1) * (war ? 1 + DIPLOMACY.warLoot : 1) * (1 + relicBonus(this.state, 'botin'));
    const res = this.world.raidColony?.(owner, isl.id, { attackerId: this.userId, attackerName: this.state.name, units: { ...m.units }, atkMul: atkMul + (m.hero ? this.heroBonus('ataque') : 0), hpMul, cargoMul, hold: merchantHold(this.state) }, t);
    if (!res) {
      this.#report({ t, kind: 'ataque', island: isl.id, islandName: isl.name, title: `Nada que saquear en ${isl.name}`, text: 'Ya no es una colonia. La flota vuelve a casa.' });
      return;
    }
    const { result, stolen } = res;
    m.units = clean(result.att.left);
    for (const [r, n] of Object.entries(stolen)) m.cargo[r] = (m.cargo[r] ?? 0) + n;
    if (m.hero) this.#heroXp(result.def.lost, t);
    this.#mercsLost(result.att.lost);
    this.state.stats.kills += count(result.def.lost);
    this.state.stats.loot += count(stolen);
    const outcome = result.winner === 'att' ? 'victoria' : result.winner === 'def' ? 'derrota' : 'empate';
    if (outcome === 'victoria') {
      this.state.stats.victories++;
      this.state.stats.pvpWins++;
    }
    const enemy = info?.name ?? 'su dueño';
    const title = { victoria: `Has saqueado la colonia ${isl.name}`, derrota: `Derrota en la colonia ${isl.name}`, empate: `Retirada de la colonia ${isl.name}` }[outcome];
    const text = [
      phaseText(result),
      outcome === 'victoria' ? `La colonia de ${enemy} no producirá en ${COLONY_RAID.stopHours} h.` : '',
      war ? `Guerra entre alianzas: los barcos cargan un ${Math.round(DIPLOMACY.warLoot * 100)} % más de botín.` : '',
    ].filter(Boolean).join(' ') || undefined;
    this.#report({ t, kind: 'ataque', island: isl.id, islandName: isl.name, outcome, title, text, battle: pick(result), loot: stolen, enemy, pvp: true });
    this.#note(`⚔️ ${title}${fmtBag(stolen) ? ` · botín ${fmtBag(stolen)}` : ''}`, outcome === 'victoria' ? 'success' : 'error');
  }

  /**
   * Atacan tu colonia `id`: su guarnición la defiende (sin muralla). Si caen y el enemigo desembarca,
   * se lleva unas horas de lo que produce y la colonia deja de producir un tiempo (ver COLONY_RAID).
   * Devuelve { result, stolen, raidedUntil } o null si ya no es tu colonia.
   */
  receiveColonyRaid(id, { attackerName, units, atkMul, hpMul, cargoMul = 1, hold = 0 }, t) {
    const col = this.colony(id);
    if (!col) return null;
    const posts = this.garrisons().filter((g) => g.target === id);
    const combined = {};
    for (const p of posts) for (const [u, n] of Object.entries(p.units)) if (n > 0) combined[u] = (combined[u] ?? 0) + n;
    const mine = playerCombat(this.state);
    const result = assault({ units, atkMul, hpMul }, { units: combined, atkMul: mine.atkMul, hpMul: mine.hpMul }, { needLanding: true });
    // Las bajas, en la guarnición (las que se quedan sin nadie desaparecen)
    const lefts = shareSurvivors(posts.map((p) => p.units), result.def.left);
    posts.forEach((p, i) => (p.units = clean(lefts[i])));
    this.state.missions = this.state.missions.filter((m) => !posts.includes(m) || count(m.units) > 0);
    this.#mercsLost(result.def.lost);
    this.state.stats.kills += count(result.att.lost);
    let stolen = {};
    let raidedUntil = null;
    if (result.winner === 'att') {
      let cargo = 0;
      for (const [u, n] of Object.entries(result.att.left)) cargo += n * unitCargo(u, hold);
      const take = Math.min(Math.floor(cargo * cargoMul), Math.floor(colonyYield(col) * COLONY_RAID.lootHours));
      if (take > 0) stolen = { [col.specialty]: take };
      raidedUntil = t + hours(COLONY_RAID.stopHours);
      col.raidedUntil = Math.max(col.raidedUntil ?? 0, raidedUntil);
    }
    const outcome = result.winner === 'att' ? 'derrota' : result.winner === 'def' ? 'victoria' : 'empate';
    const title = {
      victoria: `Tu guarnición rechaza a ${attackerName} en ${col.name}`,
      empate: `${attackerName} se retira de tu colonia ${col.name}`,
      derrota: `${attackerName} ha saqueado tu colonia ${col.name}`,
    }[outcome];
    const text = outcome === 'derrota' ? `${defenseText(result) || ''} La colonia no producirá en ${COLONY_RAID.stopHours} h. Despliega tropas en ella para defenderla («Guarnición»).`.trim() : defenseText(result) || undefined;
    this.#report({ t, kind: 'defensa', outcome, title, text, island: id, islandName: col.name, battle: pick(result), loot: stolen, enemy: attackerName });
    this.#note(`⚔️ ${title}`, outcome === 'derrota' ? 'error' : 'success');
    this.#dirty = true;
    return { result, stolen, raidedUntil };
  }

  /**
   * La horda bárbara asalta tu colonia `id` con `units`: su guarnición la defiende, con algo más de
   * vida (HORDE.defenseHp, desde la empalizada). Si no hay guarnición o cae, la colonia baja de
   * nivel y deja de producir HORDE.ravageHours. Devuelve { result, saved } o null si ya no es tuya.
   */
  receiveHorde(id, units, contName, t) {
    const col = this.colony(id);
    if (!col) return null;
    const posts = this.garrisons().filter((g) => g.target === id);
    // (la horda ya está en tierra: la esperan las tropas de tierra; los barcos de la guarnición, amarrados, no luchan)
    const combined = {};
    for (const p of posts) for (const [u, n] of Object.entries(splitForces(p.units).land)) if (n > 0) combined[u] = (combined[u] ?? 0) + n;
    const mine = playerCombat(this.state);
    // (sin nadie que la defienda no hay combate: la horda entra entera y sigue entera)
    const result = fieldBattle({ units: { ...units } }, { units: combined, atkMul: mine.atkMul, hpMul: mine.hpMul + HORDE.defenseHp });
    // Las bajas, solo entre las tropas de tierra de la guarnición (los barcos se quedan como estaban)
    const lefts = shareSurvivors(posts.map((p) => splitForces(p.units).land), result.def.left);
    posts.forEach((p, i) => (p.units = clean({ ...splitForces(p.units).sea, ...lefts[i] })));
    this.state.missions = this.state.missions.filter((m) => !posts.includes(m) || count(m.units) > 0);
    this.#mercsLost(result.def.lost);
    const killed = count(result.att.lost);
    this.state.stats.kills += killed;
    // (si la horda no puede con la guarnición, la colonia se salva: también en tablas)
    const saved = result.winner !== 'att';
    const outcome = result.winner === 'def' ? 'victoria' : saved ? 'empate' : 'derrota';
    let text;
    if (saved) {
      text = [defenseText(result), `Tu guarnición abate ${killed} bárbaros y la colonia sigue produciendo.`].filter(Boolean).join(' ');
    } else {
      const from = col.level ?? 1;
      col.level = Math.max(1, from - HORDE.levelLoss);
      col.raidedUntil = Math.max(col.raidedUntil ?? 0, t + hours(HORDE.ravageHours));
      const level = col.level < from ? `baja al nivel ${col.level}` : 'sigue en el nivel 1 (no puede bajar más)';
      const ravaged = `La horda la arrasa: ${level} y no producirá en ${HORDE.ravageHours} h. Deja tropas en ella («Guarnición») para defenderla la próxima vez.`;
      text = count(combined) ? `${defenseText(result) || ''} ${ravaged}`.trim() : `No tenía guarnición. ${ravaged}`;
    }
    const title = { victoria: `Tu guarnición rechaza a la horda en ${col.name}`, empate: `La horda no puede con ${col.name}`, derrota: `La horda arrasa tu colonia ${col.name}` }[outcome];
    this.#report({ t, kind: 'defensa', outcome, title, text, island: id, islandName: col.name, battle: count(combined) ? pick(result) : undefined, enemy: `Horda de ${contName}` });
    this.#note(`🔥 ${title}`, saved ? 'success' : 'error');
    this.#dirty = true;
    return { result, saved, killed, raidedUntil: saved ? null : col.raidedUntil };
  }

  /** Lo que guardan tus tropas en tu colonia `id` (lo que ve un espía). */
  garrisonOf(id) {
    const out = {};
    for (const g of this.garrisons()) if (g.target === id) for (const [u, n] of Object.entries(g.units)) if (n > 0) out[u] = (out[u] ?? 0) + n;
    return out;
  }

  /** Segundos desde la isla `from` hasta tu capital al paso del barco más lento de `units`. */
  #travelHome(from, units) {
    let speed = Infinity;
    for (const [id, n] of Object.entries(units)) if (n > 0 && UNITS[id].kind === 'barco') speed = Math.min(speed, UNITS[id].speed);
    return travelSeconds(this.state, this.distanceTo(from), Number.isFinite(speed) ? speed : 1);
  }

  /** Atacas a quien bloquea tu puerto (con tus barcos) o a quien ocupa tu ciudad (con todo lo que tengas en casa). */
  breakPort(now = this.now()) {
    this.#advance(now);
    const s = this.state;
    const kind = s.occupied ? 'invadir' : s.blockade ? 'bloquear' : null;
    if (!kind) return this.#fail('Tu puerto está libre.');
    const army = kind === 'bloquear' ? splitForces(s.units).sea : splitForces(s.units).land;
    if (kind === 'invadir') Object.assign(army, splitForces(s.units).sea);
    if (!hasCombat(army)) return this.#fail(kind === 'bloquear' ? 'Necesitas barcos de guerra en el puerto para romper el bloqueo.' : 'Necesitas tropas en casa para echar a los invasores.');
    const mine = playerCombat(s, { t: now });
    const heroHome = this.heroStatus(now) === 'casa';
    const atkMul = mine.atkMul + (heroHome ? this.heroBonus('ataque') : 0);
    // Junto a casa ayuda el faro
    const hpMul = mine.hpMul + (kind === 'bloquear' ? navalDefense(this.level('faro')) : 0);
    const res = this.world.fightStation?.(this.userId, { units: army, atkMul, hpMul, name: s.name }, now, { fromSea: false });
    if (!res) return this.#fail('Ahora no se puede combatir.');
    if (res.result) {
      for (const [id, n] of Object.entries(army)) s.units[id] -= n - (res.result.att.left[id] ?? 0);
      this.#mercsLost(res.result.att.lost);
      s.stats.kills += count(res.result.def.lost);
      if (heroHome) this.#heroXp(res.result.def.lost, now);
    }
    const title = res.broken
      ? kind === 'bloquear' ? `¡Has roto el bloqueo de ${res.enemy}!` : `¡Has expulsado a ${res.enemy} de tu ciudad!`
      : kind === 'bloquear' ? `No has podido romper el bloqueo de ${res.enemy}` : `${res.enemy} sigue ocupando tu ciudad`;
    this.#report({ t: now, kind: 'ataque', islandName: this.homeIsland?.name, outcome: res.broken ? 'victoria' : 'derrota', title, battle: res.result ? pick(res.result) : undefined, enemy: res.enemy });
    this.#note(`${kind === 'bloquear' ? '⛓️' : '🦅'} ${title}`, res.broken ? 'success' : 'error');
    return this.#done();
  }

  #arriveAttack(m, isl, t) {
    const rt = this.world.islandState(isl.id);
    if (this.#rebuildingOnArrival(m, isl, rt, t)) return;
    if (isl.type === 'ruinas' && !rt.looted) {
      rt.looted = true;
      this.state.stats.treasures++;
      for (const [res, n] of Object.entries(isl.treasure)) m.cargo[res] = (m.cargo[res] ?? 0) + n;
      if (Math.random() < BASIC_RELIC_CHANCE) this.#findRelic(t, `entre las ruinas de ${isl.name}`, 'basica');
    }
    // (las flotas que zarparon antes de que las islas crecieran con la ciudad luchan contra las de antes)
    const scale = m.scaled ? this.neutralScale() : 1;
    const garrison = garrisonAt(isl, rt, t, scale);
    const stock = stockAt(isl, rt, t, scale);
    const { atkMul, hpMul } = playerCombat(this.state, { mission: m, t });
    const wall = Math.max(0, (isl.wall ?? 0) - siegeOf(m.units));
    const heroAtk = m.hero ? this.heroBonus('ataque') : 0;
    // Primero las flotas y, con el mar libre, el desembarco contra la guarnición y su fortificación
    // El Kraken, con la fuerza de su nivel
    const boost = garrison.kraken ? { kraken: krakenPower(krakenLevel(rt)) } : {};
    // En la fosa, los hipocampos luchan en su guarida y la barrera de coral frena a los barcos
    const lair = isl.type === 'kraken';
    if (lair) boost.hipocampo = LAIR_DEFENSE.hippo;
    const result = assault({ units: m.units, atkMul: atkMul + heroAtk, hpMul }, { units: garrison, wallHp: wall, boost, chain: lair ? LAIR_DEFENSE.coral : 0 });
    this.#wreck(isl.id, result, t);
    // Los macedonios no olvidan: quien los ataca es el primero a por quien irán
    if (isl.type === 'macedonia') this.world.macedonGrudge?.(isl.id, this.userId, t);
    if (m.hero) this.#heroXp(result.def.lost, t);
    this.state.stats.kills += count(result.def.lost);

    rt.garrison = unscaled(result.def.left, scale, isl);
    rt.garrisonAt = t;
    m.units = result.att.left;
    this.#mercsLost(result.att.lost);

    // Solo saquean las tropas que han desembarcado
    let loot = null;
    if (result.winner === 'att' && result.landed) {
      let capacity = 0;
      for (const [id, n] of Object.entries(m.units)) capacity += n * unitCargo(id, merchantHold(this.state));
      if (m.hero) capacity = Math.floor(capacity * (1 + this.heroBonus('botin')));
      capacity = Math.floor(capacity * (1 + relicBonus(this.state, 'botin')));
      loot = takeLoot(stock, capacity);
      for (const [res, n] of Object.entries(loot)) {
        stock[res] -= n;
        m.cargo[res] = (m.cargo[res] ?? 0) + n;
      }
      rt.stock = unscaled(stock, scale, isl);
      rt.stockAt = t;
    }
    // Sin nadie que la defienda, la isla queda arrasada: lo que no cabía en las bodegas se pierde y
    // no vuelve a juntar nada hasta que la guarnición se haya recuperado del todo (y entonces vuelven
    // con la mitad de su botín, para que nadie llegue a una isla vacía)
    const razed = result.winner === 'att' && !count(result.def.left) && !!isl.loot;
    if (razed) {
      rt.stock = Object.fromEntries(Object.entries(isl.loot.mix).map(([res, k]) => [res, isl.loot.max * k * RAZED_STOCK]));
      rt.stockAt = t + hours(isl.regenHours ?? 1);
    }
    this.world.touch?.(isl.id);
    this.#intel(isl, rt, t);

    const outcome = result.winner === 'att' ? 'victoria' : result.winner === 'def' ? 'derrota' : 'empate';
    const title = {
      victoria: `Victoria en ${isl.name}`,
      derrota: `Derrota en ${isl.name}`,
      empate: `Retirada en ${isl.name}`,
    }[outcome];
    if (isl.type === 'ruinas') loot = { ...m.cargo };
    const text = [phaseText(result), razed ? 'No queda nadie en la isla: está arrasada y no habrá nada que saquear hasta que vuelvan a poblarla.' : ''].filter(Boolean).join(' ') || undefined;
    this.#report({ t, kind: 'ataque', island: isl.id, islandName: isl.name, outcome, title, text, battle: pick(result), loot, wall });
    this.#note(
      outcome === 'victoria' ? `⚔️ ${title}${loot && fmtBag(loot) ? ` · botín ${fmtBag(loot)}` : ''}` : `⚔️ ${title}`,
      outcome === 'victoria' ? 'success' : 'error',
    );
    if (outcome === 'victoria') this.state.stats.victories++;
    if (loot) this.state.stats.loot += count(loot);
    if (isl.type === 'kraken' && outcome === 'victoria') this.state.stats.lairs = (this.state.stats.lairs ?? 0) + 1;
    // Solo hay un Kraken: si estaba en esta fosa y ha caído, vuelve a dormir hasta quién sabe cuándo
    // (y a veces deja una reliquia épica)
    if (isl.type === 'kraken' && (result.def.lost?.kraken ?? 0) > 0) {
      rt.kraken = false;
      this.state.stats.kraken++;
      this.#note('🐙 ¡Has derrotado al Kraken! Los mares son tuyos.', 'success');
      if (Math.random() < KRAKEN_RULES.relicChance) this.#findRelic(t, 'entre los restos del Kraken', 'epica');
      this.world.krakenSlain?.(isl.id, this.state.name, t);
    }
  }

  /** Si la isla se está reconstruyendo (alguien la arrasó), la flota vuelve sin combatir. */
  #rebuildingOnArrival(m, isl, rt, t) {
    if (!rebuilding(isl, rt, t)) return false;
    this.#intel(isl, rt, t);
    this.#report({
      t,
      kind: 'ataque',
      island: isl.id,
      islandName: isl.name,
      outcome: 'empate',
      title: `${isl.name} está arrasada`,
      text: `${rebuildText(isl, rt, t)} Tu flota vuelve a casa sin combatir.`,
    });
    return true;
  }

  /** Asalto a una ciudad bárbara: si cae toda la guarnición, los colonos se quedan con ella. */
  #arriveConquer(m, isl, t) {
    // (los colonos vuelven con lo que llevaban)
    if (this.#rebuildingOnArrival(m, isl, this.world.islandState(isl.id), t)) return;
    const cost = { ...m.cargo };
    m.cargo = {};
    this.#arriveAttack(m, isl, t);
    const rt = this.world.islandState(isl.id);
    const won = count(garrisonAt(isl, rt, t, m.scaled ? this.neutralScale() : 1)) === 0 && hasCombat(m.units);
    const room = this.state.colonies.length < maxColonies(this.state);
    if (!won || !room || !m.units.mercante || !this.world.colonize?.(isl.id, this.userId)) {
      // Los colonos vuelven con lo que llevaban
      for (const [r, n] of Object.entries(cost)) m.cargo[r] = (m.cargo[r] ?? 0) + n;
      this.#report({
        t,
        kind: 'colonia',
        island: isl.id,
        islandName: isl.name,
        outcome: 'derrota',
        title: `${isl.name} resiste`,
        text: won ? 'La ciudad ya no se puede gobernar. Los colonos vuelven a casa.' : 'Sin vencer a toda la guarnición no hay conquista. Los colonos vuelven a casa.',
      });
      return;
    }
    // Lo que más se producía allí es lo que mandará la ciudad conquistada
    // (nunca oro: ninguna colonia lo da)
    const specialty = Object.entries(isl.loot?.mix ?? { hierro: 1 }).filter(([r]) => r !== 'oro').sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'hierro';
    const colonyYieldBase = Math.round(60 + (isl.tier ?? 4) * 30);
    this.state.colonies.push({ id: isl.id, name: isl.name, specialty, yield: colonyYieldBase, conquered: true });
    this.state.wonderBonus = this.world.wonderBonusFor?.(this.state.colonies) ?? this.state.wonderBonus;
    this.state.stats.conquests = (this.state.stats.conquests ?? 0) + 1;
    if (Math.random() < BASIC_RELIC_CHANCE) this.#findRelic(t, `en el gran salón de ${isl.name}`, 'basica');
    m.units.mercante -= 1;
    if (!m.units.mercante) delete m.units.mercante;
    const r = RESOURCES[specialty];
    this.#report({
      t,
      kind: 'colonia',
      island: isl.id,
      islandName: isl.name,
      outcome: 'victoria',
      title: `¡Has conquistado ${isl.name}!`,
      text: `Tu bandera ondea sobre la empalizada. La ciudad mandará ${r.emoji} ${r.name.toLowerCase()} a tu capital y puedes ampliarla como cualquier colonia.`,
    });
    this.#note(`🏴 ¡Has conquistado ${isl.name}!`, 'success');
    this.world.announce?.(`🏴 ${this.state.name} conquista la ciudad bárbara de ${isl.name}`);
  }

  #arriveColonize(m, isl, t) {
    const ok = this.state.colonies.length < maxColonies(this.state) && this.world.colonize?.(isl.id, this.userId);
    if (!ok) {
      this.#report({ t, kind: 'colonia', island: isl.id, islandName: isl.name, title: `Colonia fallida: ${isl.name}`, text: 'Los colonos no han podido instalarse y vuelven con los recursos.' });
      return;
    }
    this.state.colonies.push({ id: isl.id, name: isl.name, specialty: isl.specialty, yield: isl.yield });
    this.state.wonderBonus = this.world.wonderBonusFor?.(this.state.colonies) ?? this.state.wonderBonus;
    m.units.mercante -= 1;
    if (!m.units.mercante) delete m.units.mercante;
    m.cargo = {};
    const r = RESOURCES[isl.specialty];
    this.#report({
      t,
      kind: 'colonia',
      island: isl.id,
      islandName: isl.name,
      title: `Nueva colonia: ${isl.name}`,
      text: `Los colonos se han quedado con su barco. La colonia producirá ${r.emoji} ${r.name.toLowerCase()} para tu imperio.`,
    });
    this.#note(`🚩 Has fundado una colonia en ${isl.name}`, 'success');
  }

  /** Expedición al Mar de las Brumas: un poco de todo. */
  #arriveExpedition(m, isl, t) {
    const s = this.state;
    s.stats.expeditions++;
    let capacity = 0;
    let power = 0;
    for (const [id, n] of Object.entries(m.units)) {
      capacity += n * unitCargo(id, merchantHold(this.state));
      power += n * UNITS[id].atk;
    }
    const roll = Math.random();
    const report = { t, kind: 'expedicion', island: isl.id, islandName: isl.name, outcome: null };
    // Solo se trae lo que cabe en la bodega (lo que sobra se queda en la niebla)
    const fit = (bag) => {
      const total = sum(bag);
      if (total <= capacity) return bag;
      const k = capacity / total;
      return Object.fromEntries(Object.entries(bag).map(([r, n]) => [r, Math.floor(n * k)]).filter(([, n]) => n > 0));
    };
    const add = (bag) => {
      for (const [res, n] of Object.entries(bag)) m.cargo[res] = (m.cargo[res] ?? 0) + n;
    };
    const noRoom = ' Pero vuestros barcos no tienen bodega y no os podéis llevar nada.';
    if (roll < 0.28) {
      const pool = ['madera', 'piedra', 'hierro', 'cristal', 'oro'].sort(() => Math.random() - 0.5).slice(0, 2 + Math.floor(Math.random() * 2));
      const total = capacity * (0.4 + Math.random() * 0.6);
      const bag = {};
      for (const res of pool) {
        const n = Math.floor(total / pool.length / RESOURCES[res].value);
        if (n > 0) bag[res] = n;
      }
      add(bag);
      const empty = !Object.keys(bag).length;
      Object.assign(report, { title: 'Un pecio a la deriva', text: `Entre la niebla aparece un barco mercante abandonado con la bodega llena.${empty ? noRoom : ''}`, loot: empty ? null : bag, outcome: empty ? 'empate' : 'victoria' });
    } else if (roll < 0.4) {
      // Hacen falta marineros para llevarlos: como mucho, tantos como barcos lleva la flota
      const ships = Object.entries(m.units).reduce((a, [id, n]) => a + (UNITS[id].kind === 'barco' ? n : 0), 0);
      const n = Math.min(1 + Math.floor(Math.random() * 3), ships);
      const type = Math.random() < 0.7 ? 'mercante' : 'trirreme';
      m.units[type] = (m.units[type] ?? 0) + n;
      Object.assign(report, { title: 'Barcos sin tripulación', text: `${n} × ${UNITS[type].name} flotaban vacíos en la niebla. Tus marineros los tripulan y ahora navegan bajo tu bandera.`, outcome: 'victoria' });
    } else if (roll < 0.48) {
      const bag = fit({ oro: Math.floor(600 + Math.random() * 1400), cristal: Math.floor(300 + Math.random() * 700) });
      add(bag);
      const empty = !Object.keys(bag).length;
      Object.assign(report, { title: 'Una isla que no sale en los mapas', text: `En una cala escondida hay un cofre con el tesoro de algún pirata olvidado.${empty ? noRoom : ''}`, loot: empty ? null : bag, outcome: empty ? 'empate' : 'victoria' });
    } else if (roll < 0.66) {
      Object.assign(report, { title: 'Solo niebla', text: 'Días de niebla, gaviotas y silencio. La flota vuelve sin nada que contar.' });
    } else if (roll < 0.78) {
      // Es una batalla en el mar: luchan los barcos y, si se hunden, las tropas que no caben se ahogan
      const pirata = Math.max(3, Math.round((power / 11) * (0.4 + Math.random() * 0.5)));
      const army = { corsario: Math.max(1, Math.round(pirata * 0.45)) };
      const { atkMul, hpMul } = playerCombat(s, { mission: m, t });
      const { sea, land } = splitForces(m.units);
      const fight = battle({ units: army }, { units: sea, atkMul, hpMul });
      const { aboard, drowned } = keepAboard(land, seatsOf(fight.def.left));
      const left = { ...fight.def.left, ...aboard };
      const lostAll = {};
      for (const [id, n] of Object.entries(m.units)) if (n - (left[id] ?? 0) > 0) lostAll[id] = n - (left[id] ?? 0);
      const result = { ...fight, def: { start: { ...m.units }, left, lost: lostAll }, naval: fight, drowned, seaWon: true, landed: false, atSea: true };
      s.stats.kills += count(result.att.lost);
      m.units = Object.fromEntries(Object.entries(left).filter(([, n]) => n > 0));
      this.#mercsLost(lostAll);
      const won = result.winner !== 'att';
      const loot = won ? fit({ oro: 15 * pirata }) : null;
      if (loot) add(loot);
      Object.assign(report, {
        title: won ? 'Emboscada pirata rechazada' : 'Emboscada pirata',
        text: (won ? 'Unos corsarios os atacan entre la niebla, pero tu flota los pone en fuga.' : 'Unos corsarios os atacan entre la niebla y hunden tu flota.') + (count(drowned) ? ` Se ahogan ${count(drowned)} soldados que ya no cabían a bordo.` : ''),
        battle: pick(result),
        loot,
        outcome: won ? 'victoria' : 'derrota',
        defending: true,
      });
    } else if (roll < 0.86) {
      m.slow = 2;
      Object.assign(report, { title: 'Perdidos en la niebla', text: 'La flota se desorienta y tardará el doble en volver.', outcome: 'empate' });
    } else if (roll < 0.93) {
      const lost = {};
      for (const [id, n] of Object.entries(m.units)) {
        const k = Math.floor(n * 0.3);
        if (k) {
          lost[id] = k;
          m.units[id] = n - k;
        }
      }
      this.#mercsLost(lost);
      Object.assign(report, { title: '¡Una serpiente marina!', text: 'Un monstruo surge de las profundidades y se lleva parte de la flota.', lostUnits: lost, outcome: 'derrota' });
    } else if (roll < 0.97) {
      const hidden = (this.world.islandsNear?.(this.state.home, 600) ?? [])
        .filter((i) => i.type !== 'jugador' && i.type !== 'brumas' && i.type !== 'continente' && !s.known[i.id]?.explored)
        .slice(0, 3);
      for (const other of hidden) this.#intel(other, this.world.islandState(other.id), t);
      Object.assign(report, {
        title: 'Cartas náuticas',
        text: hidden.length ? `Un viejo navegante os vende sus cartas: ahora conoces ${hidden.map((i) => i.name).join(', ')}.` : 'Un viejo navegante os vende sus cartas, pero ya conocías todo lo que aparece en ellas.',
        outcome: 'victoria',
      });
    } else {
      const got = this.#addFavor(35);
      Object.assign(report, { title: 'Un altar en la niebla', text: `Tus marineros encuentran un altar olvidado y hacen ofrendas. Los dioses te sonríen${got ? ` (+${got} de favor)` : ''}.`, outcome: 'victoria' });
    }
    this.#report(report);
    this.#note(`🧭 Expedición: ${report.title}`, report.outcome === 'derrota' ? 'error' : 'success');
    if (report.outcome !== 'derrota' && Math.random() < BASIC_RELIC_CHANCE) this.#findRelic(t, 'en la niebla', 'basica');
  }

  // ── Piratas ────────────────────────────────────────────────────────────────

  #ensureRaid(t) {
    const s = this.state;
    if (!s.raid && !s.nextRaidAt && this.level('ayuntamiento') >= RAID_TOWN_LEVEL) s.nextRaidAt = t + hours(RAID_FIRST_H);
  }

  /** Lo fuerte que viene un asalto pirata: crece con tus puntos (1 al empezar, 6 hacia los 10.000, 12 hacia los 48.000). */
  raidTier() {
    return Math.max(1, Math.min(15, 1 + Math.floor(Math.sqrt(this.score() / 400))));
  }

  #spawnRaid(t) {
    const tier = this.raidTier();
    // Los corsarios llevan a los piratas (12 por barco) y escoltan con más barcos cuanto más fuerte es el asalto
    // Contra quien aún tiene protección de novato vienen a media fuerza
    const pirata = Math.max(2, Math.round(5 * tier ** 1.35 * (this.isProtected(t) ? 0.5 : 1)));
    const army = { pirata, corsario: Math.ceil(pirata / 12) + Math.floor(tier / 2) };
    this.state.raid = { spawn: t, arrival: t + hours(RAID_WARNING_MIN / 60), army, tier };
    this.state.nextRaidAt = null;
    this.#note('🏴‍☠️ ¡Velas piratas en el horizonte! Prepara tus defensas.', 'error');
  }

  /**
   * Defiende tu isla: tus tropas en casa, las de apoyo de tus aliados y la
   * muralla. Las bajas se reparten entre todos en proporción a lo que aportó cada uno.
   */
  #defend(attacker, t, enemyName = 'Piratas') {
    const s = this.state;
    const wall = wallBonus(this.level('muralla'), this.level('torre'));
    const mine = playerCombat(s);
    const aegis = (s.buffs.egida ?? 0) > t ? 0.5 * powerScale(s, 'egida') : 0;
    const pools = [{ units: { ...s.units }, apply: (left) => PLAYER_UNITS.forEach((id) => (s.units[id] = left[id] ?? 0)) }];
    for (const sup of this.world.supportersAt?.(s.home, this.userId) ?? []) {
      pools.push({ units: { ...sup.mission.units }, apply: (left) => sup.apply(left), sup });
    }
    const combined = {};
    for (const pool of pools) for (const [id, n] of Object.entries(pool.units)) if (n > 0) combined[id] = (combined[id] ?? 0) + n;
    const heroHome = this.heroStatus(t) === 'casa';
    const heroDef = heroHome ? this.heroBonus('defensa') : 0;
    // Las catapultas del atacante rebajan la muralla (y con ella lo que para de su ataque)
    const wallHp = Math.max(0, wall.hp - siegeOf(attacker.units));
    // Primero tu flota (con el faro y la cadena) contra la suya; si la vences, no llegan a desembarcar
    const result = assault(attacker, {
      units: combined,
      atkMul: mine.atkMul,
      hpMul: mine.hpMul + aegis + heroDef,
      navalHpMul: navalDefense(this.level('faro')),
      chain: DEFENSE.chain * this.researchLevel('cadena'),
      wallHp,
      absorb: wall.hp > 0 ? wall.absorb * (wallHp / wall.hp) : 0,
      traps: DEFENSE.traps * this.researchLevel('fosos'),
      extraAtk: wall.towers,
      // Desde la torre de vigía, tus honderos y arqueros disparan mejor
      boost: wall.ranged > 0 ? Object.fromEntries(PLAYER_UNITS.filter((id) => UNITS[id].cls === 'distancia').map((id) => [id, 1 + wall.ranged])) : undefined,
    }, { needLanding: true });
    s.stats.kills += count(result.att.lost);
    this.#wreck(s.home, result, t);
    if (heroHome) {
      this.#heroXp(result.att.lost, t);
      if (result.winner === 'att') this.#heroWounded(t);
    }

    // Reparto de supervivientes: cada uno conserva la misma fracción; lo que sobra por redondeo, para el anfitrión
    const lefts = pools.map(() => ({}));
    for (const [id, start] of Object.entries(combined)) {
      const frac = (result.def.left[id] ?? 0) / start;
      let given = 0;
      pools.forEach((pool, i) => {
        const n = Math.floor((pool.units[id] ?? 0) * frac);
        lefts[i][id] = n;
        given += n;
      });
      const extra = (result.def.left[id] ?? 0) - given;
      const owner = pools.findIndex((pool) => (pool.units[id] ?? 0) > 0);
      lefts[owner][id] += extra;
    }
    pools.forEach((pool, i) => pool.apply(lefts[i]));
    const homeLost = {};
    for (const [id, n] of Object.entries(pools[0].units)) if (n - (lefts[0][id] ?? 0) > 0) homeLost[id] = n - (lefts[0][id] ?? 0);
    this.#mercsLost(homeLost);

    // Cada aliado recibe su propio informe con sus bajas
    const outcome = result.winner === 'att' ? 'derrota' : result.winner === 'def' ? 'victoria' : 'empate';
    pools.forEach((pool, i) => {
      if (!pool.sup) return;
      const lost = {};
      for (const [id, n] of Object.entries(pool.units)) if (n - (lefts[i][id] ?? 0) > 0) lost[id] = n - (lefts[i][id] ?? 0);
      const title = outcome === 'derrota' ? `Tus tropas no pudieron salvar ${this.homeIsland?.name}` : `Tus tropas defienden ${this.homeIsland?.name}`;
      pool.sup.game.receiveNews(
        { t, kind: 'defensa', outcome, title, islandName: this.homeIsland?.name, text: `${enemyName} atacó la ciudad de ${s.name}.`, lostUnits: lost },
        `🛡️ ${title}`,
        outcome === 'derrota' ? 'error' : 'success',
      );
    });
    return { result, wall, allies: pools.length - 1 };
  }

  #resolveRaid(t) {
    const s = this.state;
    const raid = s.raid;
    const { result, wall } = this.#defend({ units: raid.army }, t);

    let stolen = null;
    let reward = null;
    let outcome;
    if (result.winner === 'att') {
      outcome = 'derrota';
      const bag = {};
      const safe = protectedAmount(s);
      for (const res of RESOURCE_KEYS) bag[res] = Math.max(0, s.resources[res] - safe) * RAID_THEFT;
      stolen = takeLoot(bag, 500 * raid.tier, 1);
      for (const [res, n] of Object.entries(stolen)) s.resources[res] -= n;
    } else {
      outcome = result.winner === 'def' ? 'victoria' : 'empate';
      reward = outcome === 'victoria' ? { oro: 80 * raid.tier, hierro: 60 * raid.tier } : null;
      if (reward) this.#gain(reward);
      s.stats.raidsRepelled++;
    }
    const title = {
      victoria: 'Asalto pirata rechazado',
      empate: 'Los piratas se retiran',
      derrota: 'Los piratas han saqueado la isla',
    }[outcome];
    this.#report({ t, kind: 'defensa', outcome, title, text: defenseText(result) || undefined, battle: pick(result), loot: stolen, reward, towers: wall.towers });
    this.#note(`🏴‍☠️ ${title}${stolen ? ` · se llevan ${fmtBag(stolen)}` : ''}`, outcome === 'derrota' ? 'error' : 'success');
    s.raid = null;
    s.nextRaidAt = t + hours(RAID_MIN_H + Math.random() * (RAID_MAX_H - RAID_MIN_H));
  }

  // ── Macedonios ─────────────────────────────────────────────────────────────

  /**
   * Una ciudad macedonia de cerca manda su ejército contra ti (ver MACEDONIAN_RAID): llega en lo que
   * se tarda en cruzar el mar desde allí, y como poco en MACEDONIAN_RAID.warnMin minutos.
   */
  receiveMacedonians({ from, fromName, distance: d = 0 }, t) {
    const s = this.state;
    if (s.macedon || s.vacation) return false;
    const tier = this.raidTier();
    const army = macedonianArmy(tier);
    // Las quinquerremes que los llevan (y algo de escolta)
    const seats = Object.entries(army).reduce((a, [id, n]) => a + n * (UNITS[id].size ?? 1), 0);
    army.galeon = Math.ceil(seats / UNITS.galeon.capacity) + Math.floor(tier / 3);
    const sail = Math.max(MACEDONIAN_RAID.warnMin * 60, travelSeconds(s, d, UNITS.galeon.speed));
    s.macedon = { spawn: t, arrival: t + sail * 1000, army, tier, from, fromName };
    this.#note(`☀️ ¡Los macedonios de ${fromName} zarpan contra tu ciudad! Prepara tus defensas.`, 'error');
    this.#dirty = true;
    return true;
  }

  #resolveMacedon(t) {
    const s = this.state;
    const m = s.macedon;
    const enemy = `Los macedonios de ${m.fromName}`;
    const { result, wall } = this.#defend({ units: m.army }, t, enemy);
    let stolen = null;
    let reward = null;
    let outcome;
    if (result.winner === 'att') {
      outcome = 'derrota';
      const bag = {};
      const safe = protectedAmount(s);
      for (const res of RESOURCE_KEYS) bag[res] = Math.max(0, s.resources[res] - safe) * MACEDONIAN_RAID.theft;
      stolen = takeLoot(bag, MACEDONIAN_RAID.cap * m.tier, 1);
      for (const [res, n] of Object.entries(stolen)) s.resources[res] -= n;
    } else {
      outcome = result.winner === 'def' ? 'victoria' : 'empate';
      reward = outcome === 'victoria' ? Object.fromEntries(Object.entries(MACEDONIAN_RAID.reward).map(([r, n]) => [r, n * m.tier])) : null;
      if (reward) this.#gain(reward);
    }
    const title = {
      victoria: `Rechazas a los macedonios de ${m.fromName}`,
      empate: `Los macedonios de ${m.fromName} se retiran`,
      derrota: `Los macedonios de ${m.fromName} saquean tu ciudad`,
    }[outcome];
    this.#report({ t, kind: 'defensa', outcome, title, enemy, text: defenseText(result) || undefined, battle: pick(result), loot: stolen, reward, towers: wall.towers });
    this.#note(`☀️ ${title}${stolen ? ` · se llevan ${fmtBag(stolen)}` : ''}`, outcome === 'derrota' ? 'error' : 'success');
    s.macedon = null;
  }

  // ── Visitantes ─────────────────────────────────────────────────────────────

  #ensureVisits(t) {
    const s = this.state;
    if (!s.visitor && !s.nextVisitAt && this.level('ayuntamiento') >= 2) s.nextVisitAt = t + hours(1 + Math.random() * 2);
  }

  #scheduleVisit(t) {
    this.state.nextVisitAt = t + hours(VISIT_MIN_H + Math.random() * (VISIT_MAX_H - VISIT_MIN_H));
  }

  /** Moderadores: que lleguen ya los piratas o un visitante (`variant`: mercader, mercenarios, peregrinos o naufragio). */
  summonEvent(kind, variant = null, now = this.now()) {
    this.#advance(now);
    const s = this.state;
    if (kind === 'piratas') {
      if (s.raid) return this.#fail('Ya hay piratas en camino a esa isla.');
      this.#spawnRaid(now);
    } else if (kind === 'visitante') {
      if (s.visitor) return this.#fail('Ya hay un visitante esperando en esa isla.');
      this.#spawnVisitor(now, variant);
    } else return this.#fail('Evento desconocido.');
    return this.#done();
  }

  #spawnVisitor(t, variant = null) {
    const s = this.state;
    s.nextVisitAt = null;
    const roll = { mercader: 0, mercenarios: 0.5, peregrinos: 0.75, naufragio: 0.9 }[variant] ?? Math.random();
    const scale = 1 + this.level('ayuntamiento') * 0.4;
    if (roll < 0.45) {
      // Compra lo que te sobra y paga en algo escaso, mejor que el mercado
      const common = ['madera', 'piedra', 'comida'].sort((a, b) => s.resources[b] - s.resources[a])[0];
      const rare = ['hierro', 'cristal', 'oro'][Math.floor(Math.random() * 3)];
      const give = Math.round((300 + Math.random() * 500) * scale);
      const get = Math.round((give * RESOURCES[common].value * (0.8 + Math.random() * 0.3)) / RESOURCES[rare].value);
      s.visitor = { kind: 'mercader', give: { [common]: give }, get: { [rare]: get }, expires: t + hours(1) };
    } else if (roll < 0.7 && (variant === 'mercenarios' || this.level('cuartel') >= 1)) {
      const type = ['lancero', 'arquero', 'espadachin'][Math.floor(Math.random() * 3)];
      const n = Math.round((6 + Math.random() * 8) * Math.sqrt(scale));
      const price = Math.round(n * (type === 'espadachin' ? 22 : 12));
      s.visitor = { kind: 'mercenarios', give: { oro: price }, units: { [type]: n }, expires: t + hours(1) };
    } else if (roll < 0.85) {
      const bag = this.level('templo') ? null : { oro: Math.round(80 * scale) };
      if (bag) this.#gain(bag);
      const got = bag ? 0 : this.#addFavor(20);
      this.#report({
        t,
        kind: 'visita',
        title: 'Llegan peregrinos',
        text: bag ? 'Unos peregrinos de paso dejan ofrendas en la plaza.' : `Los peregrinos rezan en tu templo${got ? `: +${got} de favor` : ', pero tu favor ya está al máximo'}.`,
        loot: bag,
      });
      this.#note(`${VISITORS.peregrinos.icon} Llegan peregrinos${got ? ` (+${got} de favor)` : ''}`, 'success');
      this.#scheduleVisit(t);
      return;
    } else {
      const bag = {};
      for (const res of ['madera', 'hierro', 'comida']) bag[res] = Math.round((60 + Math.random() * 140) * scale);
      this.#gain(bag);
      this.#report({ t, kind: 'visita', title: 'Restos de un naufragio', text: 'La marea arrastra a la playa barriles y tablones de un barco hundido.', loot: bag });
      this.#note(`${VISITORS.naufragio.icon} El mar trae restos de un naufragio: ${fmtBag(bag)}`, 'success');
      this.#scheduleVisit(t);
      return;
    }
    const v = VISITORS[s.visitor.kind];
    this.#note(`${v.icon} ${v.name} en el puerto`, 'info');
  }

  #visitorLeaves(t) {
    const v = VISITORS[this.state.visitor.kind];
    this.state.visitor = null;
    this.#scheduleVisit(t);
    this.#note(`${v.icon} ${v.name}: se han marchado`, 'info');
  }
}

// ── Islas neutrales: guarnición y botín que se regeneran con el tiempo ──────

/**
 * Si quien defiende la isla se está reconstruyendo: alguien acabó con toda la guarnición y, hasta
 * que se rearme del todo (`rt.stockAt`), no hay nada que atacar ni que saquear.
 */
export function rebuilding(isl, rt, t) {
  return !!isl.loot && !!rt && rt.colonizedBy == null && (rt.stockAt ?? 0) > t;
}

/** Quiénes viven en una isla neutral (para los textos). */
export function neutralsOf(isl) {
  return { piratas: 'Los piratas', kraken: 'Los tritones de la fosa' }[isl.type] ?? 'Los bárbaros';
}

function rebuildText(isl, rt, t) {
  const min = Math.max(1, Math.ceil((rt.stockAt - t) / 60_000));
  const left = min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`;
  return `${neutralsOf(isl)} se están reconstruyendo tras el último saqueo: no se les puede atacar hasta dentro de ${left}.`;
}

/** El nivel del Kraken que hay en una fosa (0 si no está; los de antes, sin nivel, eran el 1). */
export function krakenLevel(rt) {
  return rt?.kraken === true ? 1 : Number(rt?.kraken) || 0;
}

/** «el doble de ataque y de vida que al principio», para los textos. */
export function krakenText(level) {
  const k = krakenPower(level);
  return k > 1 ? `×${fmtEs(k, 1)} de ataque y de vida que al principio` : 'aún con la fuerza de la primera vez';
}

// La isla guarda su guarnición y su botín a la medida de una ciudad que empieza; cada jugador los
// ve multiplicados por su `scale` (neutralScale). Lo que se comparte es la proporción que queda:
// si alguien la arrasa, está arrasada para todos.
const EPS = 1e-6;

/**
 * Cada isla tiene su carácter: su guarnición y su botín varían un poco (±VARY) de las demás del mismo
 * tipo, tropa a tropa y recurso a recurso, para que dos fortalezas no sean calcadas. Es fijo por isla
 * (sale de su id), así que todos la ven igual y no cambia de una visita a otra.
 */
const VARY = 0.15;
export function islandVary(islId, key) {
  let h = 2166136261;
  for (const ch of `${islId}|${key}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return 1 + VARY * (((h >>> 0) / 4294967295) * 2 - 1);
}

export function garrisonAt(isl, rt, t, scale = 1) {
  const out = {};
  if (rt.colonizedBy != null) return out; // conquistada: ya no hay bárbaros
  const regen = hours(isl.regenHours ?? 1);
  for (const [id, full] of Object.entries(isl.garrison ?? {})) {
    const n = Math.min(full, (rt.garrison?.[id] ?? 0) + (full * Math.max(0, t - rt.garrisonAt)) / regen) * scale * islandVary(isl.id, id) + EPS;
    if (n >= 1) out[id] = Math.floor(n);
  }
  // El Kraken no se rearma con la fosa (ni crece con tu ciudad): está (si ha despertado en ella) o no está
  if (rt.kraken) out.kraken = 1;
  return out;
}

export function stockAt(isl, rt, t, scale = 1) {
  const out = {};
  if (!isl.loot) return out;
  const h = Math.max(0, t - rt.stockAt) / HOUR_MS;
  for (const [res, k] of Object.entries(isl.loot.mix)) {
    out[res] = Math.floor(Math.min(isl.loot.max * k, (rt.stock?.[res] ?? 0) + isl.loot.rate * k * universe.speed * h) * scale * islandVary(isl.id, res) + EPS);
  }
  return out;
}

/** Lo que queda en la isla, a la medida de una ciudad que empieza (para guardarlo en su estado). */
function unscaled(bag, scale, isl) {
  const out = {};
  for (const [id, n] of Object.entries(bag)) out[id] = n / (scale * islandVary(isl.id, id));
  return out;
}

/** Reparte `capacity` entre los recursos de `stock` (como mucho `share` de cada uno). */
function takeLoot(stock, capacity, share = LOOT_SHARE) {
  const avail = {};
  let total = 0;
  for (const [res, n] of Object.entries(stock)) {
    avail[res] = Math.max(0, n * share);
    total += avail[res];
  }
  const k = total > capacity ? capacity / total : 1;
  const loot = {};
  for (const [res, n] of Object.entries(avail)) {
    const v = Math.floor(n * k);
    if (v > 0) loot[res] = v;
  }
  return loot;
}

/** Un tiempo de espera para los mensajes: «2 h 15 min», «40 min». */
function fmtWait(ms) {
  const min = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(min / 60);
  return h ? `${h} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`;
}

function pick(result) {
  // (con la ventaja de clase que más pesó de cada bando, si la hubo)
  const edges = (b) => (b?.edges?.att || b?.edges?.def ? { edges: b.edges } : {});
  const phase = (b) => b && { rounds: b.rounds, att: { start: b.att.start, lost: b.att.lost }, def: { start: b.def.start, lost: b.def.lost }, log: b.log, ...edges(b) };
  const out = {
    rounds: result.rounds,
    att: { start: result.att.start, lost: result.att.lost },
    def: { start: result.def.start, lost: result.def.lost },
    log: result.log,
    ...edges(result),
  };
  // Ataques por mar: la batalla naval y la de tierra por separado, y las tropas ahogadas
  if ('seaWon' in result) {
    Object.assign(out, { naval: phase(result.naval), land: phase(result.land), seaWon: result.seaWon, landed: result.landed });
    if (result.atSea) out.atSea = true;
    if (count(result.drowned ?? {})) out.drowned = result.drowned;
  }
  return out;
}

/** Lo mismo, visto desde la ciudad que se defiende. */
function defenseText(result) {
  if (!('seaWon' in result)) return '';
  if (!result.seaWon) return 'Tu flota les cierra el paso: no han podido desembarcar.';
  const traps = result.trapped ? ` 🪤 ${result.trapped} caen en los fosos antes de luchar.` : '';
  if (result.naval) return (result.landed ? 'Han vencido a tu flota y desembarcan.' : 'Han vencido a tu flota, pero no traían tropas para desembarcar.') + traps;
  return (result.landed ? '' : 'Se acercan con sus barcos, pero no traen tropas para desembarcar.') + traps;
}

/** Una frase con lo que ha pasado en el mar (para los informes de ataque). */
function phaseText(result) {
  const drowned = count(result.drowned ?? {});
  const parts = [];
  if (!result.seaWon) parts.push('La flota enemiga os cierra el paso: no habéis podido desembarcar.');
  else if (result.naval) parts.push('Vuestra flota se hace con el mar.');
  if (drowned) parts.push(`Se ahogan ${drowned} soldados que ya no cabían en los barcos.`);
  if (result.trapped) parts.push(`🪤 ${result.trapped} de los vuestros caen en sus fosos antes de luchar.`);
  if (result.seaWon && !result.landed && result.winner !== 'att') parts.push('No lleváis tropas de tierra para desembarcar.');
  return parts.join(' ');
}

/** Si una ciudad está protegida en el instante `t` (su escudo va de `from` a `until`). */
function isShielded(from, until, t) {
  return (until ?? 0) > t && (from ?? 0) <= t;
}

/** Las unidades sin las que ya no quedan. */
function clean(units) {
  return Object.fromEntries(Object.entries(units ?? {}).filter(([, n]) => n > 0));
}

function cargoOf(units, hold = 0) {
  return Object.entries(units).reduce((s, [id, n]) => s + n * unitCargo(id, hold), 0);
}

/**
 * Lo que cuentan los espías de una ciudad según cuánta información sacaron (`level`, ver
 * SPY_TIERS). Lo que no llegaron a ver queda en null. `garrison` junta las tropas y los barcos que
 * vieron (lo usa el simulador).
 */
function spyIntel(info, level, t) {
  const ships = {};
  const troops = {};
  for (const [id, n] of Object.entries(info.units)) (UNITS[id]?.kind === 'barco' ? ships : troops)[id] = n;
  const intel = {
    t,
    level,
    stock: info.resources,
    wall: info.wall,
    town: info.town,
    ships: level >= 2 ? ships : null,
    troops: level >= 3 ? troops : null,
    defenses: level >= 4 ? { torre: info.watch ?? 0, faro: info.faro ?? 0, fosos: info.fosos ?? 0, cadena: info.cadena ?? 0, safe: info.safe ?? 0 } : null,
    support: level >= 5 ? (info.support ?? []) : null,
    upgrades: level >= 5 ? (info.upgrades ?? null) : null,
  };
  intel.garrison = { ...(intel.ships ?? {}), ...(intel.troops ?? {}) };
  return intel;
}

/** Por qué no se puede atacar a alguien mucho más débil. */
function weakText(name) {
  return `${name} tiene menos del ${Math.round(PROTECTION.weakRatio * 100)} % de tus puntos: no se puede atacar a alguien tan débil (ni en guerra), salvo si te ha atacado en las últimas ${PROTECTION.revengeHours} h.`;
}

function fmtBag(bag) {
  return Object.entries(bag ?? {})
    .filter(([, n]) => n > 0)
    .map(([res, n]) => `${RESOURCES[res].emoji} ${fmtEs(Math.floor(n))}`)
    .join(' ');
}
