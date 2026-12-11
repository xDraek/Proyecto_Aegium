// El paso a los universos (una sola vez, con el servidor PARADO): la base de datos de siempre se
// queda para el portal (las cuentas, el foro de la comunidad, el Fundador…) y el mundo viejo se
// borra (el wipe anunciado). Antes, los logros que cada cuenta ganó en él se guardan en la cuenta,
// que ahora son de todos los universos. Cada universo tiene su base de datos (aegium_alfa…), que
// crea el portal al arrancar si no existe.
//
//   node server/migrar-universos.mjs            → solo cuenta lo que haría
//   node server/migrar-universos.mjs --borrar   → lo hace (sin vuelta atrás: haz antes una copia)

import { join } from "node:path";
import { openStore, WIPE_KEEP } from "./store.js";
import { WorldServer } from "./WorldServer.js";

const ROOT = join(import.meta.dirname, "..");
const store = await openStore({
  databaseUrl: process.env.DATABASE_URL,
  file: process.env.DATA_FILE || join(ROOT, "server", "data", "world.json"),
});
const world = new WorldServer(store, { role: "solo" });
await world.load();
let accounts = 0;
for (const [uid, ids] of Object.entries(world.earnedAchievements()))
  if (world.recordAchievements(Number(uid), ids)) accounts++;
const gone = Object.keys(world.meta).filter((k) => !WIPE_KEEP.includes(k));
console.log(`Almacén: ${store.kind}`);
console.log(
  `Cuentas: ${world.users.size} (con logros que se guardan: ${accounts})`,
);
console.log(
  `Se borran: ${world.games.size} partidas, ${world.islands.size} islas, el chat y de meta: ${gone.join(", ") || "nada"}`,
);
if (process.argv.includes("--borrar")) {
  await store.save({ meta: world.meta });
  await store.wipe();
  console.log(
    "Hecho: el portal tiene las cuentas y el mundo viejo está borrado.",
  );
} else {
  console.log("(no se ha hecho nada: añade --borrar para hacerlo)");
}
await store.pool?.end();
process.exit(0);
