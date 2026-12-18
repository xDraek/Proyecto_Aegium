# Filtro de nombres malsonantes

**Para qué:** que el mapa, la clasificación y el chat no enseñen nombres obscenos o insultantes, sin perseguir cada caso a mano.

## Opciones

- **A.** Rechazar siempre. Limpio, pero alguna vez falla con un nombre inocente («Disputa»).
- **B.** Dejar pasar y avisar a los moderadores. No molesta a nadie, pero el nombre se ve hasta que actúan.
- **Elegido: A y B.** Lo claro se rechaza; lo dudoso pasa y sale en la consola.

## Qué hace

- Mira nombres de jugador, ciudad, alianza y etiqueta: al registrarse, fundar, rebautizar, crear alianza y cuando un moderador cambia un nombre.
- `server/nameFilter.js` (`checkName`) devuelve `null`, `{ level: 'prohibido' }` o `{ level: 'dudoso' }`. Español e inglés. Entiende tildes, separadores, letras repetidas, números por letras y letras cirílicas parecidas.
- Una palabra prohibida suelta se rechaza; metida dentro de otra, es dudosa. Hay excepciones (disputa, diputado, computadora…).
- Los nombres que ya existían se revisan igual, y salen en la bandeja tanto los prohibidos como los dudosos. Nadie pierde su nombre solo.
- Consola: «Nombre dudoso» en Pendiente y pestaña **Nombres** en Moderación, con Cambiar nombre y Dejarlo. Dejarlo vale para ese nombre: si lo cambia, se vuelve a mirar.
- Consola, sección Servidor: palabras propias de los moderadores (prohibir, avisar o permitir). Se guardan en el portal (`meta.nameWords`) y viajan a los universos con `portalInfo`.

## Qué no hace

- No filtra el chat, el foro ni los correos.
