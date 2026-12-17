// Los universos: mundos aparte con una sola cuenta para todos (como en OGame o Ikariam).
//
// El servidor de siempre funciona en uno de tres papeles (variable AEGIUM_ROLE):
// - «solo»: un único mundo con sus cuentas, como antes. Es el papel por defecto de `WorldServer`
//   cuando se crea a mano, así que lo usan las pruebas y los scripts.
// - «portal» (por defecto al arrancar `server/index.js`): las cuentas, el foro, las suspensiones,
//   el Fundador, el mantenimiento y los correos a todos. No tiene mundo: arranca cada
//   universo como un proceso aparte y le pasa lo que le toca (/alfa/api/… y /alfa/ws), diciéndole
//   quién es el jugador.
// - «universe»: un mundo (su ciudad, sus alianzas, su chat…) con su propia base de datos. Lee las
//   cuentas de la del portal y se fía de quien le dice el portal que es el jugador.

/** Los universos abiertos. `speed`: velocidad del juego en él (si no, GAME_SPEED). */
export const UNIVERSES = [{ id: 'alfa', name: 'Alfa' }];

/** El puerto interno del primer universo (los demás, los siguientes). */
export const UNIVERSE_PORT = 9101;

/** La lista de universos, con su puerto (se puede cambiar con la variable UNIVERSES, en JSON). */
export function universeList(env = process.env) {
  let list = UNIVERSES;
  if (env.UNIVERSES) {
    try {
      list = JSON.parse(env.UNIVERSES);
    } catch {
      console.error('UNIVERSES no es un JSON válido: se usan los de siempre.');
    }
  }
  const base = Number(env.UNIVERSE_PORT) || UNIVERSE_PORT;
  // (sin velocidad propia, la del servidor: GAME_SPEED)
  const speed = Math.max(1, Number(env.GAME_SPEED) || 1);
  return list.map((u, i) => ({ speed, ...u, port: u.port ?? base + i }));
}

/** La base de datos de un universo: la del portal con «_id» detrás del nombre (aegium → aegium_alfa). */
export function universeDbUrl(url, id) {
  if (!url) return null;
  const u = new URL(url);
  const db = u.pathname.replace(/^\//, '') || 'aegium';
  u.pathname = `/${db}_${id}`;
  return u.toString();
}

/** El archivo de un universo (para desarrollar sin Postgres): world.json → world-alfa.json. */
export function universeFile(file, id) {
  return file.replace(/(\.json)?$/, `-${id}.json`);
}

export { isPortalRoute } from '../src/net/routes.js';
