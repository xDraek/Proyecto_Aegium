import { isPortalRoute } from "./routes.js";

// El universo en el que se juega: va en la dirección (/alfa/). En la raíz (/) está el portal, donde
// se entra con la cuenta y se elige universo.

const KEY = "aegium.universe";

/** El universo de esta página ('alfa'), o null en el portal. */
export function universeId() {
  return /^\/([a-z0-9-]+)\/?$/.exec(location.pathname)?.[1] ?? null;
}

/** El último universo en el que se entró (para marcarlo al elegir). */
export function lastUniverse() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function rememberUniverse(id) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // sin almacenamiento: da igual
  }
}

/** Ir a un universo (o, sin él, al portal). */
export function goUniverse(id, query = "") {
  if (id) rememberUniverse(id);
  location.href = id ? `/${id}/${query}` : `/${query}`;
}

/** Dónde se pide una ruta de la API: lo de las cuentas, al portal; lo demás, al universo. */
export function apiPath(path) {
  if (!path.startsWith("/api/") || isPortalRoute(path)) return path;
  const id = universeId();
  return id ? `/${id}${path}` : path;
}

/** La conexión en vivo del universo. */
export function livePath() {
  const id = universeId();
  return id ? `/${id}/ws` : "/ws";
}
