import { FEAT_THEMES, VISITORS, WORLD_EVENTS } from '../game/data.js';
import { api } from '../net/api.js';
import { escapeHtml } from './format.js';

// Los comandos de los moderadores, que se escriben en el chat: del juego y de la consola de gestión.
// `ui`: { toast(texto, tipo), show(clase, html) } para avisar y para abrir una ventana.

/** La lista de comandos (lo que sale con /eventos y en la consola). */
export function adminCommandRows() {
  const code = (t) => `<code>${t}</code>`;
  return [
    [code('/temporada oro 6'), `Una temporada del archipiélago desde ya, durante las horas dichas (6 si no). Son: ${Object.entries(WORLD_EVENTS).map(([k, e]) => `${e.icon} ${k}`).join(', ')}. ${code('/temporada off')} la termina.`],
    [code('/gesta [tema] [continente] [minutos]'), `Una Gesta de la Liga. Temas: ${Object.entries(FEAT_THEMES).map(([k, t]) => `${t.icon} ${k}`).join(', ')} (Tifón si no se dice). Los minutos son los presagios.`],
    [code('/kraken'), '🐙 Despierta al Kraken en una fosa al azar.'],
    [code('/horda [continente]'), '🔥 Una horda bárbara en ese continente o en el más cercano con colonias.'],
    [code('/piratas [jugador]'), '🏴‍☠️ Un asalto pirata contra ese jugador (sin nombre, contra ti).'],
    [code('/visitante [tipo] [jugador]'), `Un visitante en su puerto. Tipos: ${Object.entries(VISITORS).map(([k, v]) => `${v.icon} ${k}`).join(', ')} (al azar si no).`],
    [code('/competicion'), '🏅 Termina ya la competición semanal: reparte los premios y empieza otra.'],
    [code('/abandonos'), '🏚️ Las ciudades que antes pasarán a ser macedonias si sus dueños no vuelven, con el día y la hora.'],
    [code('/anuncio texto'), '📢 Un anuncio para todos.'],
    [code('/mantenimiento on|off [aviso]'), '🛠️ Cierra o abre el juego.'],
    [code('/correo-cierre prueba|enviar'), '✉️ El aviso por correo del cierre por mantenimiento: «prueba» te llega solo a ti; «enviar», a todos los jugadores (una vez cada 12 h).'],
    [code('/correo-aplazamiento prueba|enviar'), '✉️ El aviso por correo de que la reapertura del 21 de diciembre se aplaza hasta nuevo aviso.'],
    [code('/correo-reapertura prueba|enviar'), '✉️ El aviso por correo de la reapertura de octubre (domingo 25, 18:00, con wipe).'],
    [code('/correo-retraso prueba|enviar'), '✉️ El aviso por correo de que la reapertura de octubre se retrasaba a las 21:00.'],
  ];
}

export function adminCommandsHtml() {
  return `<div class="modal-card">
    <div class="panel-head"><span class="panel-icon">🛠️</span><div><h3>Comandos de moderador</h3><div class="panel-lvl">Se escriben en el chat</div></div><button class="icon-btn" data-action="close-modal" title="Cerrar">✕</button></div>
    ${adminCommandRows().map(([c, t]) => `<div class="info-row"><span>${c}</span><span>${t}</span></div>`).join('')}
  </div>`;
}

/** /abandonos: las ciudades que antes pasarán a ser macedonias, con el día y la hora (y cuánto falta). */
export function abandonForecastHtml({ rows, now }) {
  const when = (t) => new Date(t).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const left = (t) => {
    const ms = t - now;
    if (ms <= 0) return 'en cualquier momento';
    const d = Math.floor(ms / 86_400_000);
    const h = Math.floor((ms % 86_400_000) / 3_600_000);
    return d ? `en ${d} d ${h} h` : `en ${h} h ${Math.floor((ms % 3_600_000) / 60_000)} min`;
  };
  const list = rows.length
    ? rows.map((r) => `<div class="info-row"><span><b>${escapeHtml(r.city)}</b> <span class="muted small">· ${escapeHtml(r.name)} · ${r.days} ${r.days === 1 ? 'día' : 'días'} sin entrar${r.warned ? ' · ✉️ avisado' : ''}</span></span><span>${when(r.at)}<br><span class="muted small">${left(r.at)}</span></span></div>`).join('')
    : '<p class="muted">No hay ninguna ciudad que vaya a quedar abandonada.</p>';
  return `<div class="modal-card">
    <div class="panel-head"><span class="panel-icon">🏚️</span><div><h3>Ciudades que quedarán abandonadas</h3><div class="panel-lvl">Si sus dueños no vuelven a entrar · las vacaciones no cuentan</div></div><button class="icon-btn" data-action="close-modal" title="Cerrar">✕</button></div>
    <p class="muted small">A los 30 días sin entrar se avisa por correo; a los 37, y al menos 7 días después del aviso, la ciudad pasa a ser macedonia. Si el jugador entra antes, todo vuelve a empezar.</p>
    ${list}
  </div>`;
}

/**
 * Si `text` es un comando de moderador, lo ejecuta y devuelve true (si no, false: es un mensaje).
 * Los errores salen como excepciones, con el texto para el jugador.
 */
export async function adminCommand(text, ui) {
  if (text.startsWith('/anuncio ')) {
    await api('POST', '/api/admin/broadcast', { text: text.slice(9) });
    return true;
  }
  // /mantenimiento on [aviso] cierra el juego a los jugadores; /mantenimiento off lo abre
  if (/^\/mantenimiento(\s|$)/i.test(text)) {
    const [, mode, note] = /^\/mantenimiento\s*(on|off)?\s*(.*)$/i.exec(text);
    if (!mode) throw new Error('Escribe /mantenimiento on [aviso] para cerrar el juego o /mantenimiento off para abrirlo.');
    const res = await api('POST', '/api/admin/maintenance', { on: mode.toLowerCase() === 'on', text: note });
    ui.toast(res.maintenance ? '🛠️ Juego cerrado por mantenimiento: solo entran los moderadores' : '✅ Juego abierto otra vez', 'success');
    return true;
  }
  // Eventos a mano: /temporada, /kraken, /horda, /piratas, /visitante y /competicion (/eventos: la lista);
  // y /abandonos: las ciudades que antes pasarán a ser macedonias
  if (/^\/(eventos|comandos|temporada|kraken|horda|piratas|visitante|competici[oó]n|abandonos)(\s|$)/i.test(text)) {
    const [, cmd, arg] = /^\/(\S+)\s*(.*)$/.exec(text);
    const kind = cmd.toLowerCase().replace('ó', 'o');
    if (kind === 'eventos' || kind === 'comandos') ui.show('admin-events', adminCommandsHtml());
    else if (kind === 'abandonos') ui.show('admin-abandon', abandonForecastHtml(await api('POST', '/api/admin/event', { kind })));
    else ui.toast((await api('POST', '/api/admin/event', { kind, arg })).text, 'success');
    return true;
  }
  // /correo-cierre (o -reapertura, -retraso) prueba: solo a ti; … enviar: a todos los jugadores
  if (/^\/correo-(reapertura|retraso|cierre|aplazamiento)(\s|$)/i.test(text)) {
    const [cmd, arg] = text.split(/\s+/);
    const kind = cmd.slice(8).toLowerCase();
    const mode = arg?.toLowerCase();
    if (mode !== 'prueba' && mode !== 'enviar') throw new Error(`Escribe /correo-${kind} prueba (te llega solo a ti) o /correo-${kind} enviar (a todos los jugadores).`);
    const res = await api('POST', '/api/admin/mail-all', { test: mode === 'prueba', kind });
    ui.toast(`✉️ Aviso mandado a ${res.sent} de ${res.total}${res.failed.length ? ` · falló con ${res.failed.join(', ')}` : ''}`, res.failed.length ? 'error' : 'success');
    return true;
  }
  // /gesta [tema] [continente] [minutos de presagios] (sin continente, la del libre más cercano)
  if (/^\/gesta(\s|$)/i.test(text)) {
    const [, site, minutes] = /^\/gesta\s*(.*?)\s*(\d+)?$/i.exec(text);
    const res = await api('POST', '/api/admin/feat', { site: site || undefined, omenMinutes: minutes ? Number(minutes) : undefined });
    ui.toast(`🌋 Gesta en ${res.name}: ${res.players} ${res.players === 1 ? 'imperio convocado' : 'imperios convocados'}`, 'success');
    return true;
  }
  return false;
}
