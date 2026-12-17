# Consola de gestión en el PC — diseño

Aprobado por el usuario el 18-12-2026 («me parece bien, hazlo»), sobre la propuesta escrita en el chat.

## Para qué

La consola de moderador (`src/ui/console.js` + bloque `#console` de `src/style.css`) se usa sobre todo
en el ordenador y hoy aprovecha mal la pantalla: no hay portada (se entra en «Jugadores» con «Elige un
jugador»), la lista de jugadores es una columna estrecha, las herramientas de la ficha son una pared de
botones iguales con «Suspender» mezclado con «Mensaje», y Mapa y Estadísticas llevan el marco de mármol
del juego, que no casa con el resto. La meta: que al abrirla se vea de un vistazo lo que pide atención y
que cada sección use bien el ancho de un PC.

## Objetivos

1. **Resumen** como primera sección (solo PC, ≥ 900 px): avisos que piden atención (denuncias, buzón sin
   leer, posibles bots, altas en 24 h, en línea), cada uno lleva con un clic a su sitio; estado del juego
   (abierto/cerrado y aviso); últimas acciones de moderación; chat reciente; últimas altas.
2. **Barra de arriba**: además de las etiquetas de estado, un buscador para saltar a la ficha de cualquier
   jugador desde cualquier sección.
3. **Jugadores** como tabla en el PC: columnas Jugador (con marcas), Ciudad, Alianza, Puntos y Última vez;
   pulsar en la cabecera ordena. La ficha sigue a la derecha.
4. **Ficha**: herramientas en grupos — Ver (ciudad en 3D, ya sin el botón dorado gigante), Hablar (mensaje,
   nota), Ayudar (recursos, contraseña temporal, cambiar nombre), Eventos (piratas, visitante) y
   **Sancionar** (silencios, quitar silencio, echar, suspender/readmitir) en una zona roja aparte.
5. **Un solo estilo**: Mapa y Estadísticas sin el marco de mármol, con el panel oscuro de la consola.
6. **Servidor** en dos columnas ordenadas; en «Correos a todos» solo el aviso vigente a la vista y los
   antiguos plegados en «Avisos anteriores».

## Fuera de alcance

- El móvil se queda como está (barra de abajo con las seis secciones de siempre; sin Resumen).
- Nada cambia en el servidor ni en las rutas de la API: todo sale de lo que la consola ya pide
  (`/api/admin/console`, `players`, `log`, `portal-log`, `chat`, `reports`).
- Las ventanas de confirmar y las de `/comandos` y `/abandonos` mantienen su marco.

## Anti-objetivos

- Que alguna herramienta deje de funcionar o cambie de efecto (son las mismas, solo reordenadas).
- Que la consola en el móvil empeore.

## Enfoques considerados

- **Reorganizar la consola actual (elegido):** mismo archivo y mismas llamadas, nueva sección Resumen,
  tabla y grupos con CSS de escritorio. Poco riesgo y el móvil no se toca.
- Rehacer la consola como una app aparte: más libertad, pero duplica la lógica y es mucho más trabajo.
- Solo retocar CSS: no da Resumen ni buscador, que es lo que más se nota.

## Decisiones del constructor

- El Resumen se pinta con datos que ya existen; se refresca con el mismo intervalo de 30 s.
- En la tabla, el orden «Alta» sigue disponible en el selector; las cabeceras ordenan por nombre,
  puntos y última vez.
- Al abrir la consola en el PC se entra en Resumen; en el móvil, en Jugadores, como ahora.
