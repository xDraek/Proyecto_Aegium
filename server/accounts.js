import { readFile } from "node:fs/promises";

// Las cuentas, vistas desde un universo: las guarda el portal y el universo solo las lee (los
// nombres, los correos, quién es Fundador…). Postgres si hay ACCOUNTS_DATABASE_URL; si no, el archivo
// del portal (para desarrollar).

/** Lo de `meta` del portal que también necesita cada universo. */
const SHARED_META = ["founderUntil", "friends", "friendRequests", "secret"];

export async function openAccounts({ databaseUrl, file }) {
  if (databaseUrl) {
    const { default: pg } = await import("pg");
    const local = /localhost|127\.0\.0\.1/.test(databaseUrl);
    return new PgAccounts(
      new pg.Pool({
        connectionString: databaseUrl,
        ssl: local ? false : { rejectUnauthorized: false },
        max: 2,
      }),
    );
  }
  return new FileAccounts(file);
}

export class PgAccounts {
  constructor(pool) {
    this.pool = pool;
  }

  async users() {
    const { rows } = await this.pool.query(
      "select id, username, pass, created, email from users order by id",
    );
    return rows.map((u) => ({ ...u, created: Number(u.created) }));
  }

  async user(id) {
    const { rows } = await this.pool.query(
      "select id, username, pass, created, email from users where id = $1",
      [id],
    );
    return rows[0] ? { ...rows[0], created: Number(rows[0].created) } : null;
  }

  async meta() {
    const { rows } = await this.pool.query(
      "select key, value from meta where key = any($1::text[])",
      [SHARED_META],
    );
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  }
}

export class FileAccounts {
  constructor(file) {
    this.file = file;
  }

  async #data() {
    try {
      return JSON.parse(await readFile(this.file, "utf8"));
    } catch {
      return { users: [], meta: {} };
    }
  }

  async users() {
    return (await this.#data()).users ?? [];
  }

  async user(id) {
    return (await this.users()).find((u) => u.id === id) ?? null;
  }

  async meta() {
    const meta = (await this.#data()).meta ?? {};
    return Object.fromEntries(
      SHARED_META.filter((k) => k in meta).map((k) => [k, meta[k]]),
    );
  }
}

/**
 * El almacén de un universo: su mundo en su propia base de datos y las cuentas, de las del portal.
 * Las cuentas no se crean ni se cambian aquí (eso es del portal).
 */
export class UniverseStore {
  constructor(world, accounts) {
    this.world = world;
    this.accounts = accounts;
    this.kind = `${world.kind} (universo)`;
  }

  async load() {
    const data = await this.world.load();
    data.users = await this.accounts.users();
    const shared = await this.accounts.meta();
    if (shared.founderUntil != null)
      data.meta.founderUntil = shared.founderUntil;
    // La primera vez, los amigos de cada cuenta (antes eran del único mundo)
    if (!data.meta.friendsImported) {
      data.meta.friends ??= shared.friends ?? {};
      data.meta.friendRequests ??= shared.friendRequests ?? {};
      data.meta.friendsImported = true;
    }
    return data;
  }

  async createUser() {
    throw new Error("Las cuentas se crean en el portal.");
  }

  async updateEmail() {}

  async updatePassword() {}

  async updateUsername() {}

  save(data) {
    return this.world.save(data);
  }

  deletePlayers(ids) {
    return this.world.deletePlayers(ids);
  }

  wipe(keep) {
    return this.world.wipe(keep);
  }
}
