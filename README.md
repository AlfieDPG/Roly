# Roly

La mesa compartida de la partida: fichas con imagen, dados en tiempo real, personajes, regiones
y modo combate. Todo lo que uno cambia lo ven los demás al instante.

**👉 Abrir la web: <https://alfiedpg.github.io/Roly/>**

- **Web:** React + Vite. Se publica gratis en GitHub Pages.
- **Datos:** Firebase (inicio de sesión y Firestore), plan gratuito Spark. Sin tarjeta.
- **Imágenes:** se reducen en el navegador y se guardan dentro de Firestore, así que no hace
  falta Firebase Storage (que pide el plan de pago).

## Qué hay

| Sección | Qué hace |
| --- | --- |
| **Fichas** | Cada uno crea las suyas: imagen, concepto, estadísticas, estadísticas propias y secciones de texto. Pulsar una estadística tira los dados. Se puede marcar como privada (solo la ven el dueño y el máster). En la ficha de los demás, cada uno tiene un cuaderno privado para apuntar lo que descubre. |
| **Personajes** | PNJs: imagen, resumen, región, etiquetas y lo que sabe el grupo. Cualquiera añade y corrige. El máster puede ocultar alguno hasta que aparezca y tiene sus propias notas secretas. |
| **Regiones** | Igual que Personajes, y cada región lista los PNJs que viven en ella. |
| **Combate** | El máster añade participantes, apunta la iniciativa y la vida, y pasa turnos. Los jugadores ven el orden en tiempo real y un aviso cuando les toca. |
| **Dados** | Panel siempre visible. `2d6+3`, `4d6kh3` (los 3 más altos), `2d20kl1` (el más bajo), `d%`. Tiradas ocultas que solo ven quien tira y el máster. |
| **Ajustes** (máster) | Código de invitación, miembros, nombre, qué estadísticas y secciones tienen las fichas, y la fórmula de tirada de las estadísticas. |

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
    dice.ts               el lanzador de dados
    types.ts              la forma de cada dato
  pages/                  Inicio, Fichas, Personajes/Regiones (Compendium), Combate, Ajustes
  components/DicePanel.tsx  el panel de dados
  styles.css              todo el estilo
firestore.rules           quién puede leer y escribir qué (paso 4)
```
