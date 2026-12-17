// Lo que enseña el Resumen de la consola de gestión: los avisos de arriba (con su número, si piden
// atención y a dónde lleva cada uno) y las últimas cuentas que se han dado de alta. Sin DOM: se prueba
// en tests/consola-resumen.test.js.

const DAY = 86_400_000;

/**
 * Los avisos del Resumen, siempre los cinco y en este orden (a cero mientras no hay datos).
 * `alert`: si hay algo que mirar (las denuncias y el buzón sin leer; los posibles bots también).
 * `goto`: «sección:pestaña» a la que lleva al pulsarlo.
 */
export function summaryTiles(info, players = [], now = Date.now()) {
  const n = (v) => Number(v) || 0;
  const signups = players.filter((p) => now - (p.created ?? 0) < DAY).length;
  return [
    { id: 'denuncias', icon: '🚩', label: 'Denuncias en el foro', n: n(info?.reports), goto: 'moderacion:denuncias', alert: n(info?.reports) > 0 },
    { id: 'buzon', icon: '📥', label: 'Sin leer en el buzón', n: n(info?.unread), goto: 'moderacion:buzon', alert: n(info?.unread) > 0 },
    { id: 'bots', icon: '🤖', label: 'Posibles bots', n: n(info?.bots), goto: 'moderacion:bots', alert: n(info?.bots) > 0 },
    { id: 'altas', icon: '🆕', label: 'Altas en 24 h', n: signups, goto: 'jugadores:alta', alert: false },
    { id: 'online', icon: '🟢', label: 'En línea ahora', n: n(info?.online), goto: 'jugadores:conectados', alert: false },
  ];
}

/** Las últimas altas, de la más reciente a la más antigua. */
export function recentSignups(players = [], now = Date.now(), max = 6) {
  return players
    .filter((p) => (p.created ?? 0) <= now)
    .sort((a, b) => (b.created ?? 0) - (a.created ?? 0))
    .slice(0, max);
}
