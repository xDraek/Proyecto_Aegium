# Consola de gestión con aspecto profesional — diseño

Aprobado por el usuario el 18-12-2026 («Me parece bien, hazlo»), sobre la propuesta escrita en el chat.
Sigue al rediseño del mismo día (`2026-12-18-consola-pc-design.md`), que ordenó las secciones; este cambia
el aspecto y hace más directo el uso.

## Para qué

El usuario quiere la consola de moderación «más bonita, profesional e intuitiva». Hoy hereda los marrones
y el dorado del juego, usa emojis como iconos en todas partes, casi todos los botones son iguales
(`ghost small`), la ficha del jugador es una columna de unas doce tarjetas con los formularios abriéndose
debajo, lo pendiente (denuncias, buzón, bots) está repartido en pestañas y Mapa/Estadísticas son las
ventanas del juego metidas dentro. Se usará mucho al reabrir el juego.

## Objetivos

1. **Estilo de panel profesional** (solo dentro de `#console`): fondo pizarra oscura neutra, superficies
   escalonadas, el dorado de Aegium como único acento; letra de interfaz del sistema con cifras
   tabulares; iconos de línea SVG (no emojis) en menú y botones; tres clases de botón claras: principal,
   secundario y peligro (más uno «fantasma» para acciones de fila).
2. **Menú agrupado**: General (Resumen) · Comunidad (Jugadores, Chat, Moderación) · Mundo (Mapa,
   Estadísticas) · Sistema (Servidor).
3. **Resumen con una bandeja de pendientes**: denuncias, buzón sin leer y posibles bots en una sola lista,
   cada uno resoluble desde allí (borrar/descartar la denuncia, contestar/marcar leído, ver ficha).
4. **Ficha por pestañas**: cabecera fija con identidad (avatar, nombre, ciudad, puntos, alianza, estado) y
   barra de acciones (Mensaje, Nota, Recursos, «Más» con contraseña temporal, cambiar nombre, piratas,
   visitante, echar, ver en 3D; y **Sancionar** en rojo, que abre un único cuadro con silencio 1 h / 24 h /
   7 días, quitar silencio, suspender con motivo o readmitir). Pestañas: Resumen · Ciudad · Ejército ·
   Actividad · Moderación.
5. **Formularios en un panel lateral** (cajón a la derecha) para Mensaje, Nota y Recursos.
6. **Mapa y Estadísticas** con el mismo estilo que el resto.
7. **El móvil** sigue funcionando (barra abajo, una cosa cada vez) con el aspecto nuevo.

## Fuera de alcance

- Servidor y rutas de la API: no cambian; todo sale de lo que la consola ya pide.
- El juego (fuera de `#console`) no cambia de aspecto.
- Las ventanas de confirmar (`askConfirm`/`askPrompt`) siguen siendo las comunes del juego.

## Anti-objetivos

- Que una herramienta deje de funcionar o cambie de efecto.
- Que la consola en el móvil quede peor que ahora.
- Que se rompan los adornos del juego: los estilos nuevos van acotados a `#console`.

## Enfoques considerados

- **Reestilar y reorganizar la consola actual (elegido):** mismo archivo, mismas llamadas; nuevos tokens
  de color y tipografía bajo `#console`, iconos SVG en un módulo pequeño, ficha por pestañas y cajón.
  Riesgo bajo y el resto del juego no se toca.
- Rehacerla como app aparte con otro framework: más libertad, pero duplica lógica y dependencias.
- Solo cambiar colores: no arregla la ficha larga ni lo pendiente repartido, que es lo de «intuitiva».

## Decisiones del constructor

- Iconos: SVG de línea propios en `src/ui/consoleIcons.js` (sin dependencias nuevas).
- La pestaña de la ficha que se ve se recuerda al cambiar de jugador.
- La pestaña Moderación de la ficha enseña la nota, las señales de bot y las entradas del registro de
  moderación cuyo objetivo es ese jugador (del mismo `/api/admin/log` que ya se pide).
- La bandeja de pendientes se ordena por fecha y pide sus datos a `reports`, `inbox` y `bots`.
- Las pestañas de Moderación siguen existiendo para ver el histórico completo.
