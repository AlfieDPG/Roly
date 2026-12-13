# Roly

La mesa compartida de la partida: un tablero con fichas que se mueven, dados 3D que ven todos,
hojas de personaje con imagen e inventario, personajes, regiones y modo combate. Todo lo que uno
cambia lo ven los demás al instante.

**👉 Abrir la web: <https://alfiedpg.github.io/Roly/>**

- **Web:** React + Vite. Se publica gratis en GitHub Pages.
- **Datos:** Firebase (inicio de sesión y Firestore), plan gratuito Spark. Sin tarjeta.
- **Imágenes:** se reducen en el navegador y se guardan dentro de Firestore, así que no hace
  falta Firebase Storage (que pide el plan de pago).

## Qué hay

| Parte | Qué hace |
| --- | --- |
| **Tablero** | La pantalla principal. Fondo liso de un color neutro, una imagen propia o un mapa, y cuadrícula. El máster pone fichas (personajes, enemigos preparados, PNJs o sueltas), imágenes y lo que quiera enseñar a todos. Todo se puede **arrastrar al tablero** (desde las listas, el menú de fichas, la barra lateral o una imagen del ordenador) y cae justo donde se suelta. Cada imagen del tablero se puede ocultar a los jugadores sin quitarla, o enseñar en grande a todos (y dejar de enseñarla). Cada jugador mueve la ficha de su personaje. Doble clic para señalar un punto. |
| **Creador de mapas** (máster) | En «Fondo → Nuevo mapa» se pinta sobre la cuadrícula con casillas de estilo videojuego: suelos (losas, adoquines, madera, hierba, sendero, arena, nieve, agua, lava, abismo), muros (piedra, madera, seto), naturaleza (árbol, pino, arbusto, flores, roca, tronco) y objetos (puerta, cofre, barril, mesa, escaleras en los dos sentidos, antorcha, huesos). Pincel 1×1 o 3×3, rellenar, goma y deshacer (Ctrl+Z). Las puertas se ponen de lado solas si los muros están arriba y abajo. Los mapas se guardan con nombre en la biblioteca y los jugadores no ven nada hasta que el máster pulsa «Poner en el tablero». |
| **Personajes** | Sus hojas se abren en un panel a la izquierda que aparta el tablero sin taparlo. Vida, dinero, estadísticas (pulsar una tira los dados), inventario con iconos y cantidades, y secciones de texto. Cada parte (nombre, raza, concepto, estadísticas, inventario, personalidad, fun facts) tiene un ojo para enseñarla o no a los demás; al principio no se ve nada y el nombre sale como «???». Cada personaje elige su color y tiene raza y lugar de origen (se sugieren las regiones de la partida). En las hojas de los demás, cada uno tiene notas que solo ve él. |
| **Creador de personajes** | Todo en una sola pantalla: imagen recortable, estadísticas, vida, dinero, personalidad, fun facts e inventario. Con las reglas de combate activas cuenta los 50 puntos, marca la estadística principal (hasta 15) y calcula la vida (200 + Constitución × 10). |
| **Mis personajes** | En la pantalla de inicio cada uno prepara sus personajes, fuera de cualquier partida. Al crear un personaje en una partida se puede empezar de cero o traer uno de ahí (se lleva una copia). Desde la hoja, «Guardar copia» hace lo contrario. |
| **Objetos** (máster) | Con un icono del banco o una imagen propia (recortable). Armas, armaduras y otros objetos con efectos a favor o en contra (+2 Fuerza, −1 Agilidad, +20 vida máxima, +3 al atacar…) y usos (o infinitos). El máster los prepara en «Objetos» y se los da a quien quiera; también puede editar los del inventario de cualquiera (⚙). Los efectos solo cuentan con el objeto equipado y con usos: el arma gasta un uso al atacar, la armadura al defender y los demás con «Usar». |
| **Enemigos** (máster) | Enemigos preparados con foto, vida, bono y notas. Se ponen en el tablero con un clic o arrastrándolos, y salen numerados (Goblin, Goblin 2…). |
| **Imágenes** (máster) | Imágenes preparadas antes de la partida (se pueden soltar varias a la vez). Desde ahí se arrastran al tablero o se enseñan en grande a todos. Solo las ve el máster hasta que las usa. |
| **PNJ y Regiones** | Solo el máster añade y edita. Lo nuevo empieza oculto y se revela solo al ponerlo en el tablero o al mostrarlo a todos (o con el botón «Revelar»). El máster tiene notas secretas; los jugadores apuntan lo suyo en notas privadas. |
| **Lo secreto** | Los jugadores no ven la vida de PNJ y enemigos, salvo que el máster marque «Los jugadores ven su vida». Las defensas (🛡) y los bufos sí los ve todo el mundo, en la barra de combate y encima de la ficha. Las tiradas de los enemigos en combate son ocultas por defecto. |
| **Combate** | El máster lo activa desde el tablero y elige participantes. El orden sale de la Agilidad, con los enemigos primero, y el máster puede cambiarlo cuando quiera arrastrando las tarjetas. En su turno cada jugador elige la acción de su personaje (Atacar, Curar o Bufar) y tira él (con ✎ puede escribir una tirada a mano); el máster tira por enemigos y PNJ, y por un jugador solo si pulsa «Tirar yo por él»; el máster pulsa **Aplicar** o **Descartar**. El máster puede ajustar cada resultado (±) antes de aplicarlo y cambiar a mano la vida, la defensa, el bufo y el equipo de cualquiera (✎). El turno solo pasa con **Siguiente**, y **Atrás** deshace lo que se aplicó en ese turno. **Defenderse** no es una acción del turno: cuando atacan a alguien que aún no ha jugado en esa ronda, puede defenderse a cambio de gastar su turno de la ronda (ya no atacará; si le vuelven a atacar en la misma ronda, puede volver a defenderse). Si el ataque del máster es oculto, al jugador le sale un aviso «¡X te ataca!» con el botón para defenderse. La defensa se resta del daño al aplicar. Quien está muerto (o caído sin salvaciones de muerte) sale de la rotación y no le vuelve a tocar hasta que le curen. Cada uno va en un equipo (por defecto, jugadores contra enemigos) y el combate acaba solo cuando cae un equipo entero. Pifia (1 natural) quita 20 de vida a quien tira; crítico (20 natural) es 20 + 2 × la estadística. |
| **Estados** | Envenenado, sangrando, ardiendo (quitan vida al empezar el turno), aturdido, paralizado, dormido (pierde el turno), derribado, cegado, asustado, hechizado, invisible, bendecido, maldito… Cada uno con duración en rondas o sin fin. Los pone el máster desde la ficha del tablero, el ✎ del combate o la hoja. |
| **A 0 de vida** | El personaje cae inconsciente. En su turno tira salvación de muerte (d20: 10 o más es éxito; 3 éxitos, se estabiliza; 3 fallos, muere; 20 natural, se levanta con 1 de vida; 1 natural cuenta como dos fallos). Recibir daño en el suelo es un fallo (dos si es crítico). Un aliado puede usar su turno para «Estabilizar» (tirada de curación de 10 o más) y cualquier curación lo levanta. Se puede apagar en Ajustes. |
| **Sesiones** (máster) | Botón «Sesión N» en la barra del tablero: al terminarla se limpia lo que se elija (fichas, imágenes, registro de dados, chat, combate, fondo y mapa) y empieza la siguiente. |
| **Chat** | Panel a la derecha, que se puede plegar, con tres pestañas: «General» (mensajes a todos), «Máster» (el privado con el máster; el máster ve «Privados», con la lista de jugadores, y entra en la conversación de cada uno por separado) y «Tiradas» (el registro de dados). Cada pestaña avisa de lo que no has leído. |
| **Dados** | Barra abajo en el centro, con dados 3D animados. `2d6+3`, `4d6kh3` (los 3 más altos), `2d20kl1` (el más bajo), `d%`. El resultado lo decide un sorteo justo antes de lanzar; la animación solo lo enseña, se prepara nada más entrar y cada paso tiene un tiempo máximo, así que si algo se atasca el resultado sale igualmente. Con la pestaña en segundo plano no se anima: la tirada sale directa en el registro. Tiradas ocultas que solo ven quien tira y el máster. |
| **Ajustes** (máster) | Código de invitación, miembros, moneda, estadísticas (con lo que significa cada una), secciones, fórmulas de tirada y reglas de combate (puntos a repartir, máximos, vida, qué estadística sirve para cada acción). |

Todo es configurable por partida: se pueden crear varias, con distinto máster, número de
jugadores, estadísticas y secciones.

## Ponerlo en marcha (una vez, unos 15 minutos)

### 1. Crear el proyecto de Firebase

Mejor un proyecto nuevo, aparte del de NuzTheLocke, para que las reglas de uno no pisen las del otro.

1. <https://console.firebase.google.com> → **Crear un proyecto** → nombre `roly` → sin Google Analytics.

### 2. Encender el inicio de sesión

1. **Compilación → Authentication → Comenzar**.
2. **Sign-in method → Google** → activar → correo de contacto → **Guardar**.
3. **Agregar proveedor nuevo → Correo electrónico/contraseña** → activar solo la primera opción → **Guardar**.
   Es para quien no quiera entrar con Google: el usuario «pepe» es por dentro `pepe@roly.invalid`,
   así que esas cuentas no pueden recuperar la contraseña.
4. **Settings → Authorized domains → Add domain**: añade `alfiedpg.github.io` (o la dirección donde
   publiques). `localhost` ya viene puesto.

### 3. Crear la base de datos

1. **Compilación → Firestore Database → Crear base de datos**.
2. **Modo de producción**. Región `eur3 (europe-west)`.

### 4. Pegar las reglas

1. Firestore Database → pestaña **Reglas**.
2. Borra lo que haya, pega **todo** `firestore.rules` y **Publicar**.

> Hay que repetirlo **cada vez que cambie `firestore.rules`**. Si algo da «permission-denied»,
> lo primero es comprobar que las reglas publicadas son las del repositorio.

### 5. Copiar la configuración

1. Pantalla de inicio del proyecto → icono web **`</>`** → apodo `roly-web` → sin Hosting → **Registrar app**.
2. Copia `apiKey`, `authDomain`, `projectId` y `appId` a `src/firebase-config.ts`.

Estos valores no son secretos (van dentro de la web que descarga cualquiera). Lo que protege los
datos son las reglas del paso 4.

### 6. Publicar en GitHub Pages

1. Crea un repositorio en GitHub (este es `AlfieDPG/Roly`) y sube esta carpeta.
2. En el repositorio: **Settings → Pages → Source: GitHub Actions**.
3. Cada vez que subas algo a `main`, la web se publica sola en `https://alfiedpg.github.io/Roly/`
   (tarda un par de minutos; se ve en la pestaña **Actions**).

## Probarlo en tu ordenador

```bash
npm install
npm run dev
```

Y abre <http://localhost:5173>. Usa la misma base de datos que la web publicada.

Para ver el diseño sin Firebase hay una demo con datos inventados:
<http://localhost:5173/demo.html> (vista del máster) o `demo.html?jugador` (vista de jugador).
Los cambios no se guardan.

## Cómo se usa

1. El máster entra, crea la partida y en **Ajustes** copia el código de invitación.
2. Cada jugador entra, pulsa **Unirse con código** y crea su ficha.
3. Antes de jugar, el máster revisa en **Ajustes** las estadísticas, las secciones y la fórmula
   de tirada (por defecto `1d20+{stat}`: el d20 más el valor de la estadística).

## Dónde está cada cosa

```
src/
  firebase-config.ts      ← la configuración de Firebase (paso 5)
  App.tsx                 inicio de sesión y rutas
  lib/
    data.ts               todas las lecturas y escrituras en Firestore
    campaign.tsx          el estado de la partida y las acciones
    dice.ts               el lanzador de dados
    rules.ts              las reglas de combate (vida, puntos, tiradas de acción)
    library.ts            «Mis personajes»
    dnd.ts                arrastrar cosas al tablero
    conditions.ts         estados (envenenado, aturdido…) y salvaciones de muerte
    items.ts              efectos y usos de armas, armaduras y objetos
    tiles.ts              casillas del creador de mapas (dibujadas con código)
    itemIcons.ts          iconos del inventario (se genera con herramientas/iconos.mjs)
    types.ts              la forma de cada dato
  pages/                  Inicio, la mesa (CampaignLayout), Personajes/Regiones, Enemigos, Objetos, Imágenes, Ajustes
  components/             tablero, hojas, creador, dados, combate…
  styles.css              todo el estilo
public/dados              texturas de los dados
firestore.rules           quién puede leer y escribir qué (paso 4)
```

## Créditos

- Iconos del inventario: [game-icons.net](https://game-icons.net), licencia CC BY 3.0.
- Letras Nunito y Baloo 2: licencia SIL OFL (en `src/fuentes`).
- Dados 3D: [@3d-dice/dice-box-threejs](https://github.com/3d-dice/dice-box-threejs), MIT.
