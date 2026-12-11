import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { FileAccounts, UniverseStore } from "../server/accounts.js";
import {
  isPortalRoute,
  universeDbUrl,
  universeFile,
  universeList,
} from "../server/universes.js";
import { SCHEDULED_CLOSE, WorldServer } from "../server/WorldServer.js";

// Los universos: el portal guarda las cuentas, el foro y lo común; cada universo es un mundo aparte
// que lee las cuentas del portal.

process.env.ADMINS = "Lucio";

class MemoryStore {
  constructor() {
    this.next = 1;
    this.users = [];
  }
  async load() {
    return {
      meta: {},
      users: [],
      players: {},
      islands: [],
      islandStates: {},
      chat: [],
    };
  }
  async createUser(u) {
    const id = this.next++;
    this.users.push({ id, ...u });
    return id;
  }
  async save() {}
  async deletePlayers() {}
  async updatePassword() {}
  async updateEmail() {}
  async updateUsername(id, name) {
    this.users.find((u) => u.id === id).username = name;
  }
  async wipe() {}
}

/** Las cuentas del portal, vistas desde un universo (en memoria). */
class PortalAccounts {
  constructor(portalStore, meta = () => ({})) {
    this.portalStore = portalStore;
    this.metaOf = meta;
  }
  async users() {
    return this.portalStore.users.map((u) => ({ ...u }));
  }
  async user(id) {
    return (await this.users()).find((u) => u.id === id) ?? null;
  }
  async meta() {
    return this.metaOf();
  }
}

function open(world) {
  if (SCHEDULED_CLOSE)
    world.meta.scheduledClose = {
      warned: SCHEDULED_CLOSE.at,
      closed: SCHEDULED_CLOSE.at,
    };
  world.meta.maintenance = null;
  return world;
}

/** Un portal con las cuentas `names` y un universo que las lee. */
async function makeUniverses(names = ["Lucio", "Anibal", "Pericles"]) {
  const pstore = new MemoryStore();
  const portal = new WorldServer(pstore, { role: "portal" });
  await portal.load();
  open(portal);
  const ids = {};
  for (const n of names)
    ids[n] = await portal.register(n, "secreto1", `${n}polis`, {
      email: `${n.toLowerCase()}@prueba.es`,
    });
  const accounts = new PortalAccounts(pstore, () => ({
    founderUntil: portal.meta.founderUntil,
  }));
  const alfa = new WorldServer(new UniverseStore(new MemoryStore(), accounts), {
    role: "universe",
  });
  await alfa.load();
  open(alfa);
  return { portal, alfa, ids, pstore, accounts };
}

test("las rutas de las cuentas y del foro son del portal; las del juego, de cada universo", () => {
  for (const p of [
    "/api/login",
    "/api/register",
    "/api/verify",
    "/api/board",
    "/api/board/thread?id=3",
    "/api/password",
    "/api/universes",
    "/api/admin/ban",
    "/api/admin/mute",
    "/api/admin/maintenance",
    "/api/admin/reports",
  ])
    assert.ok(isPortalRoute(p), p);
  for (const p of [
    "/api/state",
    "/api/action",
    "/api/chat",
    "/api/forum",
    "/api/found",
    "/api/admin/console",
    "/api/admin/give",
    "/api/admin/log",
    "/api/profile?name=x",
  ])
    assert.ok(!isPortalRoute(p), p);
});

test("cada universo tiene su base de datos, su archivo y su puerto", () => {
  assert.equal(
    universeDbUrl("postgres://yo:clave@localhost:5432/aegium", "alfa"),
    "postgres://yo:clave@localhost:5432/aegium_alfa",
  );
  assert.equal(universeDbUrl(undefined, "alfa"), null);
  assert.equal(
    universeFile("/datos/world.json", "alfa"),
    "/datos/world-alfa.json",
  );
  const list = universeList({
    UNIVERSES:
      '[{"id":"alfa","name":"Alfa"},{"id":"beta","name":"Beta","speed":2}]',
    UNIVERSE_PORT: "9200",
  });
  assert.deepEqual(
    list.map((u) => [u.id, u.port, u.speed]),
    [
      ["alfa", 9200, 1],
      ["beta", 9201, 2],
    ],
  );
  assert.equal(universeList({})[0].id, "alfa");
});

test("en el portal, crear la cuenta no funda ciudad: se funda al entrar en un universo", async () => {
  const { portal, alfa, ids } = await makeUniverses();
  assert.equal(portal.games.size, 0);
  assert.ok(portal.users.has(ids.Anibal));
  // El universo conoce las cuentas, pero nadie tiene ciudad en él todavía
  assert.ok(alfa.users.has(ids.Anibal));
  assert.ok(alfa.needsCity(ids.Anibal));
  process.env.UNIVERSE_NAME = "Alfa";
  assert.match(alfa.needCityText(ids.Anibal), /Bienvenido a Alfa/);
  await alfa.foundCity(ids.Anibal, "Cartago");
  assert.equal(alfa.games.get(ids.Anibal).state.name, "Anibal");
  assert.equal(alfa.stats().players, 1);
  // Las cuentas no se crean en un universo
  await assert.rejects(
    () => alfa.store.createUser({ username: "X" }),
    /portal/,
  );
});

test("una cuenta nueva o un nombre cambiado en el portal llegan al universo", async () => {
  const { portal, alfa, ids, accounts } = await makeUniverses();
  await alfa.foundCity(ids.Anibal, "Cartago");
  await portal.renamePlayer(ids.Lucio, "Anibal", "Hannibal");
  assert.ok(alfa.syncUser(await accounts.user(ids.Anibal)));
  assert.equal(alfa.games.get(ids.Anibal).state.name, "Hannibal");
  assert.equal(alfa.byName.get("hannibal"), ids.Anibal);
  assert.equal(alfa.byName.has("anibal"), false);
  // (sin cambios, no hace nada)
  assert.equal(alfa.syncUser(await accounts.user(ids.Anibal)), false);
  // Una cuenta que se crea después
  const id = await portal.register("Temistocles", "secreto1", "Atenas", {
    email: "temis@prueba.es",
  });
  assert.equal(alfa.users.has(id), false);
  alfa.syncUser(await accounts.user(id));
  assert.ok(alfa.needsCity(id));
});

test("el mantenimiento, los silencios y el Fundador los manda el portal", async () => {
  const { portal, alfa, ids } = await makeUniverses();
  await alfa.foundCity(ids.Anibal, "Cartago");
  portal.setMaintenance(ids.Lucio, true, "Volvemos pronto");
  portal.mute(ids.Lucio, "Anibal", 60);
  portal.setFounderUntil(ids.Lucio, Date.now() + 1000);
  alfa.applyPortal(portal.portalInfo());
  assert.equal(alfa.maintenanceText(), "Volvemos pronto");
  assert.ok(alfa.closedFor(ids.Anibal));
  assert.equal(alfa.closedFor(ids.Lucio), false);
  assert.throws(() => alfa.addChat(ids.Anibal, "hola", "global"), /silenciado/);
  assert.ok(alfa.games.get(ids.Anibal).state.founder);
  // Y al quitarlo en el portal, se quita en el universo
  portal.setMaintenance(ids.Lucio, false);
  portal.mute(ids.Lucio, "Anibal", 0);
  alfa.applyPortal(portal.portalInfo());
  assert.equal(alfa.closedFor(ids.Anibal), false);
  assert.ok(alfa.addChat(ids.Anibal, "ya puedo", "global"));
});

test("los logros ganados en un universo valen en todos", async () => {
  const { portal, alfa, ids, accounts } = await makeUniverses();
  await alfa.foundCity(ids.Anibal, "Cartago");
  alfa.games.get(ids.Anibal).state.stats.victories = 10;
  const earned = alfa.earnedAchievements();
  assert.ok(earned[ids.Anibal].includes("saqueador"));
  // El portal los guarda en la cuenta (solo los que existen, y una vez)
  assert.ok(
    portal.recordAchievements(ids.Anibal, [...earned[ids.Anibal], "inventado"]),
  );
  assert.equal(
    portal.recordAchievements(ids.Anibal, earned[ids.Anibal]),
    false,
  );
  assert.ok(portal.portalInfo().achievements[ids.Anibal].includes("saqueador"));
  assert.equal(
    portal.portalInfo().achievements[ids.Anibal].includes("inventado"),
    false,
  );
  // Otro universo: allí no ha ganado nada, pero el logro se ve igual
  const beta = new WorldServer(new UniverseStore(new MemoryStore(), accounts), {
    role: "universe",
  });
  await beta.load();
  open(beta);
  beta.applyPortal(portal.portalInfo());
  await beta.foundCity(ids.Anibal, "Utica");
  const g = beta.games.get(ids.Anibal);
  assert.ok(g.achievements().includes("saqueador"));
  assert.equal(g.ownAchievements().includes("saqueador"), false);
  // (y puede llevarlo de título)
  assert.ok(g.setTitle("saqueador").ok);
});

test("en el portal se escribe y se lee el foro de la comunidad sin tener ciudad", async () => {
  const { portal, ids } = await makeUniverses();
  const th = portal.boardPost(ids.Anibal, {
    section: "general",
    title: "Hola a todos",
    text: "Primer mensaje del foro común",
  });
  assert.equal(
    portal.boardList(ids.Pericles, "general").threads[0].unread,
    true,
  );
  const seen = portal.boardThread(ids.Pericles, th.id);
  assert.equal(seen.posts.length, 1);
  assert.equal(
    portal.boardList(ids.Pericles, "general").threads[0].unread,
    false,
  );
  assert.ok(portal.meta.boardSeen[ids.Pericles]);
});

test("desde un archivo, un universo lee las cuentas y lo común del portal", async () => {
  const dir = await mkdtemp(join(tmpdir(), "aegium-"));
  try {
    const file = join(dir, "world.json");
    await writeFile(
      file,
      JSON.stringify({
        users: [
          { id: 1, username: "Lucio", pass: "x", created: 5, email: "l@p.es" },
        ],
        meta: { founderUntil: 99, secret: "s", board: { threads: [] } },
      }),
    );
    const acc = new FileAccounts(file);
    assert.equal((await acc.users())[0].username, "Lucio");
    assert.equal((await acc.user(1)).email, "l@p.es");
    assert.equal(await acc.user(2), null);
    assert.deepEqual(await acc.meta(), { founderUntil: 99, secret: "s" });
    assert.deepEqual(
      await new FileAccounts(join(dir, "no-existe.json")).users(),
      [],
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
