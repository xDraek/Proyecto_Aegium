# Consola de gestión con aspecto profesional — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Consola con estilo de panel profesional (pizarra + dorado, iconos SVG, botones jerarquizados), menú agrupado, bandeja de pendientes en el Resumen, ficha por pestañas con barra de acciones, cuadro de sanciones y cajón lateral para los formularios.

**Architecture:** Solo cliente. Lógica pura nueva en `src/ui/consoleSummary.js` (con test) e iconos en `src/ui/consoleIcons.js`; el pintado y los eventos en `src/ui/console.js`; los estilos en el bloque `#console` de `src/style.css`, todo acotado a `#console`. Sin cambios en el servidor ni en la API.

**Tech Stack:** JS sin framework, CSS, `node --test`, Vite.

**Spec:** `docs/superpowers/specs/2026-12-18-consola-profesional-design.md`

## Global Constraints

- Ningún cambio en `server/` ni en las rutas de la API; las herramientas hacen lo mismo que antes.
- Estilos nuevos siempre bajo `#console` (el juego no cambia de aspecto); ventanas de confirmar, las comunes (`askConfirm`/`askPrompt`).
- PC desde `min-width: 900px` (`WIDE`); por debajo, barra abajo y una cosa cada vez, como ahora.
- Textos en español; `escapeHtml` en todo lo que venga de jugadores.
- Sin dependencias nuevas. Comillas simples; no reformatear archivos existentes.

## Review Focus

- Jugador sin ciudad: la ficha enseña solo las pestañas Resumen, Actividad y Moderación, y las acciones que piden ciudad (Recursos, Piratas, Visitante, Ver en 3D) no salen.
- Cambiar de jugador con el cajón o el menú «Más» abiertos: se cierran; la pestaña elegida se mantiene.
- Resolver algo de la bandeja que otro moderador ya resolvió: toast de error y la bandeja se vuelve a pedir, sin quedarse a medias.
- Cerrar el cuadro de sanciones (✕, Escape o clic fuera) no aplica nada.
- Móvil (375 px): el cajón ocupa todo el ancho, las pestañas de la ficha se desplazan en horizontal y la barra de abajo sigue con sus seis secciones.

---

### Task 1: Lógica pura (bandeja, registro del jugador) e iconos

**Files:**
- Modify: `src/ui/consoleSummary.js`
- Create: `src/ui/consoleIcons.js`
- Test: `tests/consola-resumen.test.js`

**Interfaces:**
- Produces: `pendingItems({ reports = [], mail = [], bots = [] }) -> Item[]`, donde `Item` es `{ kind: 'report'|'mail'|'bot', t, key, ...original }`: denuncias y correos **sin leer** ordenados por `t` descendente, y después los bots (sin `t`, en su orden). `key`: `r:<thread>:<post>`, `m:<id>`, `b:<name>`.
- Produces: `playerLog(log, name) -> entry[]`: entradas cuyo `target` coincide con `name` sin distinguir mayúsculas, por `t` descendente.
- Produces: `icon(name, size = 18) -> string`: un `<svg>` de línea (`stroke="currentColor"`, `fill="none"`, `stroke-width="1.75"`, `aria-hidden="true"`); `''` si no existe. Nombres: `home, users, chat, shield, map, chart, server, search, logout, globe, mail, note, gift, key, edit, more, ban, mute, door, ship, eye, back, close, check, trash, reply, flag, inbox, bot, clock, alert`.

- [ ] **Step 1: Tests**

```js
test('pendingItems junta denuncias y correos sin leer por fecha y deja los bots al final', () => {
  const items = pendingItems({
    reports: [{ thread: 1, post: 2, t: 100, author: 'a' }],
    mail: [{ id: 7, t: 300, read: false }, { id: 8, t: 400, read: true }],
    bots: [{ name: 'x', why: [] }],
  });
  assert.deepEqual(items.map((i) => i.key), ['m:7', 'r:1:2', 'b:x']);
});
test('pendingItems sin datos da una lista vacía', () => assert.deepEqual(pendingItems({}), []));
test('playerLog filtra por objetivo sin mayúsculas y ordena', () => {
  const log = [{ target: 'Ana', t: 1 }, { target: 'ana', t: 5 }, { target: 'Bob', t: 9 }, { t: 3 }];
  assert.deepEqual(playerLog(log, 'ANA').map((l) => l.t), [5, 1]);
});
test('icon da un svg o nada', () => {
  assert.match(icon('users'), /^<svg[^>]*aria-hidden="true"/);
  assert.equal(icon('nope'), '');
});
```

- [ ] **Step 2:** `node --test tests/consola-resumen.test.js` → falla (no existen).
- [ ] **Step 3:** Implementar en `consoleSummary.js` y `consoleIcons.js` (trazos de 24×24 dibujados a mano).
- [ ] **Step 4:** `npm test` → todo pasa.
- [ ] **Step 5:** Commit «Consola: bandeja de pendientes, registro por jugador e iconos».

### Task 2: Estilo base, menú agrupado y barra de arriba

**Files:** Modify `src/ui/console.js`, `src/style.css`

**Interfaces:**
- Consumes: `icon(name)` (Task 1).
- Produces: clases de botón `cs-b` + `primary` | `secondary` | `danger` | `ghost` (y `sm`), que usan las tareas 3–5; tokens CSS en `#console`: `--cs-bg #0f1115`, `--cs-panel #161a21`, `--cs-raised #1d222b`, `--cs-line rgba(255,255,255,.08)`, `--cs-text #e6e8ec`, `--cs-muted #8b93a1`, `--cs-accent` (el dorado `--gold`), `--cs-danger #e5484d`, `--cs-ok #3fb950`, `--cs-radius 10px`; letra `system-ui, 'Segoe UI', Roboto, sans-serif` con `font-variant-numeric: tabular-nums` en cifras.

- [ ] **Step 1:** `SECTIONS` pasa a llevar grupo e icono SVG: General (resumen) · Comunidad (jugadores, chat, moderacion) · Mundo (mapa, estadisticas) · Sistema (servidor); el menú pinta un título por grupo. La barra de abajo del móvil, sin títulos y sin Resumen, como ahora.
- [ ] **Step 2:** Barra de arriba: título de la sección actual a la izquierda, chips de estado y buscador con icono `search`; el pie del menú con el moderador, universo (`globe`) y salir (`logout`) con iconos.
- [ ] **Step 3:** CSS: tokens, tipografía, botones `cs-b`, chips, tarjetas (`cs-card` con borde `--cs-line`, sin degradados), tablas, inputs y focus visible (`outline: 2px solid var(--cs-accent)`). Cambiar en `console.js` los `ghost small`/`primary small`/`danger small` por `cs-b …`.
- [ ] **Step 4:** Vista previa a 1440 px y 375 px (cuenta de moderador: ver «Probar» en CLAUDE.md): todas las secciones abren, el juego fuera de la consola no cambia. `npm test` y `npx vite build` pasan.
- [ ] **Step 5:** Commit «Consola: estilo de panel, menú agrupado e iconos».

### Task 3: Resumen con bandeja de pendientes

**Files:** Modify `src/ui/console.js`, `src/style.css`

**Interfaces:**
- Consumes: `pendingItems` (Task 1), clases `cs-b` (Task 2), handlers existentes `data-report`, `data-inbox`, `data-reply`, `data-player-open`.

- [ ] **Step 1:** Resumen = fila de cifras (los `summaryTiles` de siempre, como tarjetas con icono SVG y número grande) + columna ancha «Pendiente» + columna con Estado del juego, Últimas acciones, Chat reciente y Últimas altas.
- [ ] **Step 2:** `#loadInbox()` pide `/api/admin/reports`, `/api/admin/inbox` y `/api/admin/bots` en paralelo y pinta `pendingItems`; cada fila: icono del tipo, quién, extracto, hace cuánto y sus botones (denuncia: Borrar · Descartar · Ficha; correo: Contestar · Leído · Ficha; bot: Ficha). Vacía: «Nada pendiente ✓».
- [ ] **Step 3:** Tras `data-report`/`data-inbox`, si la sección es Resumen se repinta la bandeja (y `#refreshInfo`) en vez de Moderación; si la llamada falla (`#call` → null), también se vuelve a pedir.
- [ ] **Step 4:** Vista previa con una denuncia, un correo sin leer y sin nada pendiente.
- [ ] **Step 5:** Commit «Consola: bandeja de pendientes en el Resumen».

### Task 4: Ficha por pestañas, acciones, sanciones y cajón

**Files:** Modify `src/ui/console.js`, `src/style.css`

**Interfaces:**
- Consumes: `playerLog` (Task 1), `icon`, `cs-b`.
- Produces: estado `this.tab` (`'resumen'|'ciudad'|'ejercito'|'actividad'|'moderacion'`, se conserva al cambiar de jugador); `#drawer(kind)` sustituye a `#panel(kind)` con los mismos formularios (`message`, `note`, `give`) y los mismos `data-form`.

- [ ] **Step 1:** Cabecera fija (`position: sticky`): avatar con el estandarte, nombre, ciudad y coordenadas, puntos, alianza, chips de estado; barra: Mensaje · Nota · Recursos · «Más ▾» (Ver en 3D, Contraseña temporal, Cambiar nombre, Piratas, Visitante, Echar) · **Sancionar** (rojo). Lo que pide ciudad no sale sin ciudad.
- [ ] **Step 2:** «Sancionar» abre un cuadro propio dentro de `#console` con: Silenciar 1 h / 24 h / 7 días, Quitar silencio (si `mutedUntil`), Suspender (pide motivo, como ahora) o Readmitir (si `banned`). Cada opción llama a `#moderate` igual que antes; ✕, Escape y clic fuera cierran sin hacer nada.
- [ ] **Step 3:** Pestañas: **Resumen** (recursos, lo que está en marcha, nota si la hay), **Ciudad** (edificios, tecnologías, colonias, reliquias), **Ejército** (en casa, refugio, almirante, flotas), **Actividad** (lo que ha hecho, último chat, últimos informes), **Moderación** (nota, señales de bot y `playerLog` del registro, pedido a `/api/admin/log` + `portal-log` al abrir esa pestaña). Sin ciudad: solo Resumen, Actividad y Moderación.
- [ ] **Step 4:** Cajón a la derecha (`.cs-drawer`, 420 px; ancho completo en el móvil) con el formulario; se cierra con ✕, Escape, al enviar con éxito y al cambiar de jugador (igual el menú «Más»).
- [ ] **Step 5:** Vista previa con un jugador con ciudad y otro sin ella; probar cada acción contra el servidor de desarrollo (mensaje, nota, recursos, silencio y quitarlo).
- [ ] **Step 6:** Commit «Consola: ficha por pestañas, cuadro de sanciones y cajón».

### Task 5: Jugadores, Chat, Moderación, Servidor, Mapa y Estadísticas con el estilo nuevo

**Files:** Modify `src/ui/console.js`, `src/style.css`

- [ ] **Step 1:** Tabla de jugadores con filas más limpias (marcas como iconos con `title`, cifras tabulares, filtros como control segmentado); Chat con canales como etiquetas de color; Moderación y Servidor con `cs-b` e iconos; Mapa y Estadísticas: fondo `--cs-panel`, sin marco de mármol ni adornos, cabecera con la letra de la consola.
- [ ] **Step 2:** `npm test`, `npx vite build`; vista previa de cada sección a 1440 px y 375 px.
- [ ] **Step 3:** Commit «Consola: resto de secciones con el estilo nuevo».
