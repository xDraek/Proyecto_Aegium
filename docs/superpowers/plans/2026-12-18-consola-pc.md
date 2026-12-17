# Consola de gestión en el PC — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resumen como portada, buscador arriba, Jugadores en tabla, ficha con herramientas agrupadas, Mapa/Estadísticas sin marco y Servidor ordenado, solo en el PC.

**Architecture:** Todo en el cliente: `src/ui/console.js` (pintado y eventos), un módulo puro nuevo `src/ui/consoleSummary.js` (qué avisos y altas enseña el Resumen, con test) y el bloque `#console` de `src/style.css`. Sin cambios en el servidor.

**Tech Stack:** JS sin framework, CSS, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-18-consola-pc-design.md`

## Global Constraints

- Solo PC (`min-width: 900px`); el móvil igual que ahora (seis secciones en la barra de abajo, sin Resumen).
- Ningún cambio en rutas de la API ni en el servidor.
- Las herramientas hacen lo mismo que antes; solo cambian de sitio.
- Comillas simples y `--print-width 200` si se formatea; no reformatear archivos existentes.

## Review Focus

- Consola sin `info` todavía (la primera llamada aún no ha vuelto): el Resumen no debe romper, enseña «Cargando…».
- Contadores a 0: los avisos salen en calma (sin rojo), no desaparecen sin más.
- Cambiar de ancho (PC ↔ móvil) estando en Resumen: en el móvil se pasa a Jugadores.
- Buscador con un nombre que no existe: aviso, no ficha vacía.
- Jugador sin ciudad en la tabla: «—» en ciudad y alianza, sin romper columnas.

---

### Task 1: Avisos del Resumen (módulo puro)

**Files:**
- Create: `src/ui/consoleSummary.js`
- Test: `tests/consola-resumen.test.js`

**Interfaces:**
- Produces: `summaryTiles(info, players, now) -> { id, icon, label, n, goto, alert }[]` y `recentSignups(players, now, max = 6) -> player[]`.
  `goto` es `'moderacion:denuncias'`, `'moderacion:buzon'`, `'moderacion:bots'`, `'jugadores:alta'` o `'jugadores:conectados'`.

- [ ] Test: con `info = { reports: 2, unread: 1, bots: 0, online: 3 }` y dos jugadores creados hace 1 h y uno hace 3 días, `summaryTiles` da 5 avisos en el orden denuncias, buzón, bots, altas, en línea; `n` = 2, 1, 0, 2, 3; `alert` true en denuncias y buzón, false en bots y en línea. Con `info = null` devuelve los 5 con `n = 0`. `recentSignups` ordena por `created` descendente y corta en `max`.
- [ ] Ejecutar `node --test tests/consola-resumen.test.js`: falla (no existe el módulo).
- [ ] Implementar.
- [ ] `npm test`: todo pasa.

### Task 2: Sección Resumen y buscador

**Files:** Modify `src/ui/console.js`, `src/style.css`

- [ ] `SECTIONS` empieza por `['resumen', '🏠', 'Resumen', 'Resumen']`; la barra del móvil la omite. Sección inicial: `resumen` si `WIDE.matches`, si no `jugadores`; si se estrecha estando en Resumen, `show('jugadores')`.
- [ ] `#renderSummary()`: fila de avisos (`data-goto`), tarjeta Estado del juego (con botón a Servidor), Últimas acciones (8 de `/api/admin/log` + `portal-log`), Chat reciente (10 últimos, usando `#fetchChat`), Últimas altas (`recentSignups`). Repinta al refrescar `info` si está en Resumen.
- [ ] Clic en `[data-goto]`: `moderacion:<tab>` fija `modTab`; `jugadores:alta` fija `sort='alta'`; `jugadores:conectados` fija `filter='conectados'`.
- [ ] Barra de arriba: nombre del universo + chips + `<input data-jump list="cs-jump-names">`; Enter con un nombre que existe abre su ficha; si no, toast «No hay nadie con ese nombre».
- [ ] Comprobar en la vista previa a 1440 px.

### Task 3: Jugadores en tabla y ficha agrupada

**Files:** Modify `src/ui/console.js`, `src/style.css`

- [ ] En PC, cabecera de tabla `.cs-thead` con botones `data-sort-col` (nombre, puntos, reciente) y filas `.cs-prow` en rejilla: Jugador (inicial, nombre, marcas), Ciudad `[x:y]`, Alianza, Puntos, Última vez; «—» si falta. En el móvil las filas siguen como ahora.
- [ ] Ficha: grupos Ver / Hablar / Ayudar / Eventos y zona `.cs-danger` «Sancionar»; «Ciudad en 3D» como botón normal.
- [ ] Comprobar en la vista previa con jugadores con y sin ciudad.

### Task 4: Mapa, Estadísticas y Servidor

**Files:** Modify `src/ui/console.js`, `src/style.css`

- [ ] `.cs-map .modal-card`, `.cs-stats .modal-card`: sin `::before/::after`, sin cabecera de mármol, fondo `--cs-panel` y borde `--cs-line`.
- [ ] Servidor: dos columnas (izquierda Mantenimiento, Anuncio, Correos; derecha Eventos, Abandonos), comandos a lo ancho; en Correos solo `aplazamiento` a la vista y el resto en `<details>` «Avisos anteriores».
- [ ] `npm test`, compilación, vista previa de cada sección a 1440 px y a 375 px (el móvil igual que antes).
