import type { Timestamp } from 'firebase/firestore'

export type Role = 'gm' | 'player'

export interface Member {
  name: string
  role: Role
}

/** Un campo configurable por el máster: una estadística o una sección de texto de la ficha. */
export interface FieldDef {
  id: string
  name: string
  /** Para qué sirve (solo estadísticas): se enseña al crear el personaje y al pasar el ratón. */
  hint?: string
}

/**
 * Reglas de la partida (las de Diego por defecto). Las estadísticas se nombran por su id.
 * Lo que no esté guardado se deduce de los nombres de las estadísticas (rules.ts).
 */
export interface Rules {
  /** Si están apagadas, el combate es libre: el máster lo lleva todo a mano. */
  enabled: boolean
  /** Puntos para repartir entre todas las estadísticas al crear el personaje. */
  pointBudget: number
  statMin: number
  statMax: number
  /** Máximo de la estadística principal (la de su clase). */
  mainMax: number
  /** Vida máxima = hpBase + hpStat × hpPerPoint. */
  hpBase: number
  hpPerPoint: number
  hpStat: string
  /** Estadística que ordena los turnos. */
  orderStat: string
  /** Con qué se puede atacar (cada una, un tipo de daño). */
  attackStats: string[]
  defenseStat: string
  healStat: string
  /** Vida que se pierde al sacar un 1. */
  fumbleDamage: number
  /** En cada ronda, los enemigos van antes que los jugadores. */
  enemiesFirst: boolean
  /** Al llegar a 0, los personajes jugadores caen inconscientes y tiran contra la muerte (como en D&D). */
  deathSaves: boolean
}

/** Un estado: envenenado, aturdido… Dura unas rondas o hasta que se quite (`rounds` null). */
export interface Condition {
  id: string
  name: string
  icon: string
  rounds: number | null
  /** Vida que quita al empezar cada turno de quien lo tiene. */
  dot?: number
  /** Le hace perder el turno. */
  skip?: boolean
}

/** Tiradas contra la muerte de un personaje a 0 de vida. */
export interface DeathState {
  ok: number
  ko: number
  stable: boolean
  dead: boolean
}

export interface Campaign {
  id: string
  name: string
  gmId: string
  members: Record<string, Member>
  memberIds: string[]
  inviteCode: string
  statDefs: FieldDef[]
  sectionDefs: FieldDef[]
  /** Fórmula al pulsar una estadística. {stat} se cambia por su valor. */
  statRoll: string
  /** Tirada de iniciativa al entrar en combate. */
  initRoll?: string
  /** Nombre del dinero: «monedas», «coronas», «po»… */
  currency?: string
  rules?: Partial<Rules>
  /** Sesión de juego en curso. Al terminarla, el máster vacía la mesa y empieza la siguiente. */
  session?: { n: number; startedAt: number }
  /** Sesiones ya jugadas. */
  sessions?: { n: number; startedAt: number; endedAt: number }[]
}

/**
 * Qué enseña un personaje a los demás jugadores (su dueño y el máster lo ven todo).
 * Por defecto, nada: se va revelando durante la partida.
 */
export interface Reveal {
  name?: boolean
  race?: boolean
  origin?: boolean
  concept?: boolean
  stats?: boolean
  inventory?: boolean
  /** Por id de sección (Personalidad, Fun facts…). */
  sections?: Record<string, boolean>
}

/** La parte de la ficha que su dueño ha decidido enseñar (copiada aquí para que el resto la pueda leer). */
export interface ShownSheet {
  stats?: Record<string, number>
  extraStats?: { name: string; value: number }[]
  mainStat?: string
  inventory?: Item[]
  money?: number
  sections?: Record<string, string>
}

/** La parte pública de un personaje jugador: la ve todo el grupo (también su vida, para el tablero). */
export interface Character {
  id: string
  ownerId: string
  name: string
  race?: string
  /** Lugar de origen (normalmente una de las regiones de la partida). */
  origin?: string
  concept: string
  image: string
  /** Su color: el borde de su ficha en el tablero, su retrato y sus tiradas. */
  color?: string
  /** Ya no se usa (antes: ficha entera pública o no). Ahora va por partes: `show`. */
  sheetPublic?: boolean
  show?: Reveal
  shown?: ShownSheet
  hp: number
  hpMax: number
  conditions?: Condition[]
  death?: DeathState | null
}

export type ItemKind = 'arma' | 'armadura' | 'objeto'

/**
 * Lo que cambia un objeto mientras está equipado. `stat` es el id de una estadística o uno de estos:
 * «atk» (daño al atacar), «def» (defensa), «heal» (curación y bufos), «hp» (vida máxima).
 * El valor puede ser negativo (una armadura pesada que resta Agilidad).
 */
export interface ItemEffect {
  stat: string
  value: number
}

export interface Item {
  id: string
  name: string
  qty: number
  /** Id de ITEM_ICONS, o vacío. */
  icon: string
  /** Imagen propia (data URL pequeña). Si la hay, se enseña en lugar del icono. */
  image?: string
  note: string
  kind?: ItemKind
  effects?: ItemEffect[]
  /** Usos que le quedan. Sin valor (o null): infinitos. */
  uses?: number | null
  /** Solo los objetos equipados aplican sus efectos. */
  equipped?: boolean
}

/** La ficha completa. Si el personaje no es público, solo la ven su dueño y el máster. */
export interface Sheet {
  stats: Record<string, number>
  extraStats: { name: string; value: number }[]
  sections: Record<string, string>
  inventory: Item[]
  money: number
  /** Id de la estadística principal (la de su clase), que puede subir más que las demás. */
  mainStat?: string
  /** Puntos de más que el máster le ha dado a este personaje (al subir de nivel, por ejemplo). */
  bonusPoints?: number
}

export type EntryKind = 'npc' | 'region'

/** Un PNJ o una región del compendio. Solo los crea y edita el máster. */
export interface Entry {
  id: string
  kind: EntryKind
  name: string
  image: string
  summary: string
  description: string
  tags: string[]
  regionId: string
  revealed: boolean
  createdBy: string
}

export interface DieResult {
  v: number
  sides: number
  dropped: boolean
}

export interface RollPart {
  sign: 1 | -1
  label: string
  dice: DieResult[]
  value: number
}

export interface Roll {
  id: string
  uid: string
  who: string
  character: string
  /** El personaje que tira, si lo hay (para enseñar su nombre solo si ya se ha revelado). */
  characterId?: string
  label: string
  expr: string
  parts: RollPart[]
  total: number
  secret: boolean
  createdAt: Timestamp | null
  /** Si es una acción de combate: qué hizo, a quién y en qué turno. */
  action?: RollAction
}

export type ActionKind = 'attack' | 'defend' | 'heal' | 'buff' | 'death' | 'stabilize'

/** Una acción de combate. La tira el jugador; el máster decide aplicarla (o no). */
export interface RollAction {
  kind: ActionKind
  /** Ficha del tablero que actúa. */
  actor: string
  /** Ficha a la que va dirigida (al atacar, defender, curar o bufar). */
  target: string
  /** Al defenderse: la tirada de ataque de la que se defiende. */
  against?: string
  round: number
  turn: number
  /** Clave del turno en que se tiró (cambia al volver atrás: lo tirado antes deja de contar). */
  turnKey?: string
  /** El resultado que cuenta (con el crítico ya calculado). */
  value: number
  crit: boolean
  fumble: boolean
  /** Nombre de la estadística usada, para el registro. */
  stat: string
}

/** Un mensaje del chat: el general o el privado de un jugador con el máster. */
export interface ChatMessage {
  id: string
  uid: string
  who: string
  text: string
  /** «system»: avisos automáticos (el máster da un objeto…). */
  kind?: 'text' | 'system'
  createdAt: Timestamp | null
}

// ---------- Tablero ----------

export interface Spotlight {
  /** «picture»: una imagen de la biblioteca del máster (su copia está en board/spot). */
  kind: 'entry' | 'image' | 'character' | 'picture'
  id: string
  /** Cuándo se enseñó: si se vuelve a enseñar lo mismo, sale otra vez a quien lo había cerrado. */
  at?: number
}

/** Una imagen de la biblioteca del máster, preparada antes de la partida. Solo la ve él. */
export interface Picture {
  id: string
  name: string
  src: string
  w: number
  h: number
}

export interface BoardState {
  /** Id de un fondo de BACKGROUNDS, «custom» (imagen subida por el máster) o «none». */
  background: string
  grid: boolean
  gridSize: number
  /** Lo que el máster está enseñando a todos en grande, o null. */
  spotlight: Spotlight | null
}

/** Mapa pintado por el máster sobre la cuadrícula: una letra por casilla (ver lib/tiles), «.» = vacía. */
export interface TileMap {
  w: number
  h: number
  /** Suelos y muros, fila a fila. */
  ground: string
  /** Árboles, puertas, cofres… encima del suelo. */
  deco: string
  /** En el mapa puesto en el tablero: de qué mapa de la biblioteca es copia. */
  sourceId?: string
  name?: string
}

/** Un mapa guardado en la biblioteca de mapas de la partida (solo el máster). */
export interface SavedMap extends TileMap {
  id: string
  name: string
}

export type TokenKind = 'pc' | 'npc' | 'custom'

/** Una ficha redonda en el tablero. */
export interface Token {
  id: string
  kind: TokenKind
  /** Id del personaje jugador o del PNJ al que representa. */
  refId: string
  /** Dueño del personaje jugador: puede moverla. Vacío en las del máster. */
  ownerId: string
  name: string
  /** Solo PNJs y fichas sueltas; los personajes jugadores usan la imagen de su ficha. */
  image: string
  color: string
  x: number
  y: number
  /** En casillas: 1 = normal, 2 = grande… */
  size: number
  /** Vida de PNJs y fichas sueltas; la de los jugadores está en su personaje. */
  hp: number | null
  hpMax: number | null
  /** Lo que suma a sus tiradas de combate (enemigos; los jugadores usan su ficha). */
  bonus?: number
  /** Si los jugadores ven su vida (PNJ, enemigos y fichas sueltas; por defecto, no). */
  showHp?: boolean
  /** Estados de PNJ, enemigos y fichas sueltas (los de los jugadores van en su personaje). */
  conditions?: Condition[]
}

/** Un enemigo que el máster prepara de antemano (con su foto) para ponerlo luego en el tablero. */
export interface Foe {
  id: string
  name: string
  image: string
  hpMax: number
  /** Suma a sus tiradas de ataque, defensa y curación. */
  bonus: number
  /** En casillas. */
  size: number
  color: string
  note: string
  /** Si los jugadores ven su vida cuando está en el tablero. */
  showHp?: boolean
}

/** Una imagen que el máster pone en el tablero para acompañar la escena. */
export interface BoardImage {
  id: string
  src: string
  x: number
  y: number
  w: number
  h: number
  /** Oculta a los jugadores: solo la ve el máster (más transparente), hasta que la enseñe. */
  hidden?: boolean
}

export interface Ping {
  id: string
  x: number
  y: number
  name: string
  color: string
  at: Timestamp | null
}

export interface CombatSlot {
  tokenId: string
  initiative: number
  /** Su equipo. El combate acaba cuando caen todos los de un equipo. */
  team?: string
}

/** Alguien protege a alguien: el próximo daño que reciba se reduce en `value`. */
export interface Guard {
  by: string
  target: string
  value: number
}

/** Cómo estaba todo al empezar un turno. Volver atrás lo restaura (deshace lo de ese turno). */
export interface TurnSnapshot {
  round: number
  turn: number
  /** Vida de las fichas de PNJ y sueltas, por id de ficha. */
  tokenHp: Record<string, number>
  /** Vida de los personajes jugadores, por id de personaje. */
  pcHp: Record<string, number>
  guards: Guard[]
  buffs: Record<string, number>
  /** Estados por id de ficha. */
  cond?: Record<string, Condition[]>
  /** Tiradas contra la muerte por id de personaje. */
  death?: Record<string, DeathState | null>
  /** Quién había gastado ya su turno defendiéndose. */
  defended?: Combat['defended']
}

/** Lo que le pasa a alguien al empezar su turno por sus estados (veneno, aturdido…). */
export interface TurnStart {
  tokenId: string
  turnKey: string
  dots: { name: string; value: number }[]
  /** Nombre del estado que le hace perder el turno, o vacío. */
  skip: string
  /** El máster ya ha aplicado (o ignorado) el daño. */
  done: boolean
}

export interface Combat {
  active: boolean
  round: number
  turn: number
  order: CombatSlot[]
  /** Una foto por turno jugado, la última es la del turno actual. */
  history?: TurnSnapshot[]
  /** Defensas puestas a mano por el máster. Se gastan al recibir daño o al volver a tocarle a quien defiende. */
  guards?: Guard[]
  /**
   * Quién ha gastado el turno de una ronda en defenderse (por id de ficha): en esa ronda ya no
   * le toca. `value` es lo último que sacó al defenderse (el escudo que ven todos).
   */
  defended?: Record<string, { round: number; value: number }>
  /**
   * Ataques ocultos del máster (los jugadores no ven su tirada) a alguien que puede defenderse:
   * así el jugador se entera de que le atacan y puede elegir defenderse.
   */
  threats?: { roll: string; actor: string; target: string; turnKey: string }[]
  /** Daño extra para el próximo ataque de cada ficha (bufos). */
  buffs?: Record<string, number>
  /** Tiradas de este turno que el máster ya ha aplicado o descartado. */
  applied?: string[]
  /** Clave del turno actual: nueva cada vez que empieza un turno (también al volver atrás). */
  turnKey?: string
  turnStart?: TurnStart | null
  /** Cómo acabó el último combate (cuando cae un equipo entero). */
  ended?: { winner: string; at: number; key: string } | null
  /** El combate tal como estaba antes de acabar solo, para que el máster pueda deshacerlo… */
  resume?: Omit<Combat, 'resume' | 'ended' | 'resumeSnap'> | null
  /** …y la vida de todos justo antes del golpe final. */
  resumeSnap?: TurnSnapshot | null
}
