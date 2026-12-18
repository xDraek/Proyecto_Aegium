// Qué rutas de la API son del portal (las cuentas, el foro de la comunidad y la moderación de las
// cuentas) y cuáles de cada universo (todo lo demás: /alfa/api/…). Lo usan el servidor y el navegador.

const PORTAL_ROUTES = [
  /^\/api\/(register|login|verify|forgot|reset|email\/start)$/,
  /^\/api\/universes$/,
  /^\/api\/stats$/,
  /^\/api\/board(\/.*)?$/,
  /^\/api\/password$/,
  /^\/api\/email$/,
  /^\/api\/admin\/(ban|unban|rename|reset|kick|mute|maintenance|founder|mail-all|reports|report|portal-log|words)$/,
];

export function isPortalRoute(path) {
  const clean = String(path).split('?')[0];
  return PORTAL_ROUTES.some((re) => re.test(clean));
}
