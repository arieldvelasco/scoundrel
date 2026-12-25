# Scoundrel — versión web

Juego de cartas roguelike para un solo jugador, creado originalmente por **Zach Gage y Kurt Bieg** (v1.0, 2011), adaptado como aplicación web en español para jugar partidas siguiendo sus reglas.

No tiene dependencias externas ni necesita conexión a internet: son HTML, CSS y JavaScript «a pelo».

**Demo en producción:** <https://scoundrel.arieldvelasco.com/> (alias de Vercel: <https://scoundrel-nine.vercel.app/>)

## Cómo abrirla

- **Más fácil:** abre `index.html` en el navegador (doble clic).
- **Con servidor local** (recomendado si quieres servirla en red o usarla como origen estable para guardar la partida):

  ```bash
  cd scoundrel
  python3 -m http.server 8765
  # abre http://localhost:8765/
  ```

## Qué incluye

- **Mesa jugable** inspirada en el diagrama del reglamento original: Mazmorra a la izquierda, Habitación en el centro, Descartes a la derecha, Arma equipada debajo y Monstruos abatidos apilados junto a ella.
- **Baraja completa de 44 cartas**: 26 monstruos (♣ ♠), 9 armas (♦ del 2 al 10) y 9 pociones de salud (♥ del 2 al 10).
- **Todas las reglas del reglamento original**:
  - Turnos de 4 cartas en la Habitación; resuelves 3 y la cuarta pasa a la siguiente.
  - Evitar la Habitación (las 4 van al fondo de la Mazmorra), sin poder evitar dos seguidas.
  - Armas vinculantes: al elegir una, se equipa y se descarta la anterior con sus monstruos.
  - Degradación del arma: tras abatir a un monstruo, solo sirve contra monstruos de valor **menor o igual** que el último abatido.
  - Combate a manos desnudas o con arma (daño = valor del monstruo − valor del arma, nunca menos de 0).
  - Pociones: curan su valor sin pasar de 20; solo una por turno; la segunda se descarta sin efecto.
  - Puntuación de victoria (Salud restante + bonus de poción final si terminas a 20 con una poción como última carta, máximo 30).
  - Puntuación de derrota (0 − valores de los monstruos que queden en la Mazmorra y la Habitación).
- **Habitación final**: cuando la Mazmorra no puede completar 4 cartas, se muestra lo que queda, no se puede evitar y se resuelven todas (el límite de 3 no se aplica).
- **Interfaz**: salud con barra, contadores, mensajes explicativos tras cada jugada, registro de la partida, leyenda rápida, reglas completas en un diálogo y visor del montón de descartes.
- **Guardado automático** en `localStorage`: si cierras o recargas a mitad de partida, se retoma donde estaba. También guarda el récord personal y la preferencia de tema (claves `scoundrel-web.save.v1`, `scoundrel-web.best.v1` y `scoundrel-web.theme.v1`).
- **Tema claro y oscuro**: botón de sol/luna en la cabecera. La preferencia se guarda en el navegador; si nunca eliges uno, se respeta el tema del sistema (`prefers-color-scheme`). Las cartas y la mesa verde mantienen su aspecto reconocible en ambos temas.
- **Diseño adaptable** a móvil, tableta y escritorio; navegación con teclado, focos visibles, diálogos nativos y respeto por `prefers-reduced-motion`.

## Reglas: aclaraciones de esta implementación

El reglamento original deja algunos extremos abiertos; esta versión decide así (y lo indica también en el diálogo «Reglas»):

1. **Habitación final incompleta**: no se puede evitar y se resuelven todas las cartas restantes en ese turno.
2. **Al morir**, la Salud se detiene en 0 (sin daño negativo extra). La puntuación resta a esa Salud final los valores de todos los monstruos que sigan en la Mazmorra **y en la Habitación**. El monstruo que te mata ya está descartado y no cuenta.
3. **Umbral de las armas**: «menor o igual» que el último monstruo abatido por esa arma, tal como dice el texto original en inglés («less than equal»).
4. **Poción final**: el bonus se aplica si terminas con 20 de Salud y la última carta resuelta es una poción; se suman 20 + valor de la poción.
5. **Victoria y derrota simultáneas**: si la última carta de la Mazmorra te deja a 0 de Salud, prevalece la derrota.

## Estructura

```
scoundrel/
├── index.html            Página única (marcado, diálogos y reglas)
├── css/styles.css        Estilos y diseño adaptable
├── js/engine.js          Motor de reglas puro y serializable (sin DOM)
├── js/app.js             Interfaz: render, eventos, foco, guardado y diálogos
├── tests/engine.test.js  31 pruebas de reglas con Node (sin dependencias)
├── docs/Scoundrel_es.pdf Reglamento traducido al español
├── package.json
└── README.md
```

El motor (`js/engine.js`) se puede cargar con `require()` en Node (para pruebas) o con `<script>` en el navegador (expone `window.ScoundrelEngine`).

## Pruebas

```bash
node tests/engine.test.js
# o bien (con pnpm instalado)
pnpm test
```

Las pruebas cubren composición de la baraja, reparto, armas, umbral de las armas, pociones, combate, evitación de Habitaciones, Habitación final, muerte, victoria, bonus de poción y validación del estado guardado.

## Créditos

- Juego y reglamento originales: **Zach Gage y Kurt Bieg**, *Scoundrel* v1.0 (2011).
- Traducción del reglamento al español: `docs/Scoundrel_es.pdf` (incluida en este proyecto).
- Esta es una adaptación web **no oficial** hecha como homenaje; todos los derechos del juego original pertenecen a sus autores.
