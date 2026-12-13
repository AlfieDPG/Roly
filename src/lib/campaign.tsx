import { createContext, useContext } from 'react'
import type { BoardImage, BoardState, Campaign, Character, ChatMessage, Combat, Entry, Foe, Item, Picture, Ping, Reveal, Roll, RollAction, RollPart, SavedMap, Sheet, ShownSheet, Spotlight, TileMap, Token } from './types'

export interface RollOptions {
  expr: string
  label?: string
  character?: string
  characterId?: string
  secret?: boolean
  /** Resultado ya sorteado (las acciones de combate calculan el crítico antes de guardar). */
  preset?: { expr: string; parts: RollPart[]; total: number }
  action?: RollAction
  /** Id de la tirada, si quien tira lo necesita saber antes (newId()). */
  id?: string
}

/**
 * Todo lo que se puede cambiar en una partida. La web real lo guarda en Firestore (data.ts);
 * la demo (demo.tsx) lo guarda en memoria para poder ver el diseño sin conectarse.
 */
export interface Actions {
  roll(opts: RollOptions): Promise<string | null>
  /** Escribir en el chat. Sin `thread`, en el general; con el uid de un jugador, en su privado con el máster. */
  say(text: string, thread?: string, kind?: 'text' | 'system'): Promise<void>
  saveNote(entityId: string, text: string): Promise<void>
  saveSecret(entryId: string, text: string): Promise<void>

  createCharacter(character: Omit<Character, 'id' | 'ownerId'>, sheet: Sheet): Promise<string>
  saveCharacter(id: string, character: Partial<Omit<Character, 'id'>>, sheet?: Sheet): Promise<void>
  deleteCharacter(id: string): Promise<void>
  patchSheet(id: string, patch: Partial<Sheet>): Promise<void>

  saveEntry(id: string | null, entry: Omit<Entry, 'id'>): Promise<string>
  deleteEntry(id: string): Promise<void>

  updateBoard(patch: Partial<BoardState>): Promise<void>
  setCustomBackground(src: string): Promise<void>
  /** Pone un mapa en el tablero (una copia), o lo quita con null. */
  saveMap(map: TileMap | null): Promise<void>
  /** Guarda (crea o actualiza) un mapa de la biblioteca. Devuelve su id. */
  storeMap(id: string | null, name: string, map: TileMap): Promise<string>
  deleteStoredMap(id: string): Promise<void>
  addToken(token: Omit<Token, 'id'>): Promise<string>
  patchToken(id: string, patch: Partial<Omit<Token, 'id'>>): Promise<void>
  removeToken(id: string): Promise<void>
  addImage(image: Omit<BoardImage, 'id'>): Promise<string>
  patchImage(id: string, patch: Partial<Omit<BoardImage, 'id'>>): Promise<void>
  removeImage(id: string): Promise<void>
  ping(x: number, y: number): Promise<void>

  /** Biblioteca de imágenes del máster (solo él la ve). */
  savePicture(id: string | null, picture: Omit<Picture, 'id'>): Promise<string>
  deletePicture(id: string): Promise<void>
  /** Enseña a todos en grande una imagen de la biblioteca (se copia para que la puedan ver). */
  showPicture(picture: Picture): Promise<void>

  saveCombat(combat: Combat): Promise<void>

  /** Termina la sesión: vacía lo que se elija y empieza la siguiente. */
  endSession(opts: EndSessionOptions): Promise<void>

  /** Enemigos preparados (solo el máster). */
  saveFoe(id: string | null, foe: Omit<Foe, 'id'>): Promise<string>
  deleteFoe(id: string): Promise<void>

  /** Objetos preparados por el máster, y dárselos a un personaje (se añade una copia a su inventario). */
  saveItem(id: string | null, item: Omit<Item, 'id'>): Promise<string>
  deleteItem(id: string): Promise<void>
  giveItem(characterId: string, item: Item): Promise<void>

  updateCampaign(patch: Partial<Omit<Campaign, 'id'>>): Promise<void>
  regenerateInvite(): Promise<void>
  removeMember(uid: string): Promise<void>
}

export interface EndSessionOptions {
  /** Quitar las fichas del tablero (las de los jugadores solo si `pcTokens`). */
  tokens: boolean
  pcTokens: boolean
  images: boolean
  rolls: boolean
  combat: boolean
  /** Volver al fondo neutro y quitar el mapa propio. */
  background: boolean
  /** Borrar el chat (el general y los privados). */
  chat: boolean
}

export interface CampaignState {
  campaign: Campaign
  uid: string
  myName: string
  isGM: boolean
  characters: Character[]
  /** Fichas completas que el usuario puede leer, por id de personaje. */
  sheets: Record<string, Sheet>
  entries: Entry[]
  /** Enemigos preparados por el máster (vacío para los jugadores). */
  foes: Foe[]
  /** Objetos preparados por el máster (vacío para los jugadores). */
  items: Item[]
  /** Biblioteca de imágenes del máster (vacía para los jugadores). */
  pictures: Picture[]
  /** La imagen de la biblioteca que se está enseñando a todos, si la hay. */
  spotPicture: { src: string; name: string } | null
  board: BoardState
  customBackground: string
  /** Mapa pintado con el creador de mapas, o null. */
  tileMap: TileMap | null
  /** Biblioteca de mapas guardados (vacía para los jugadores). */
  maps: SavedMap[]
  tokens: Token[]
  images: BoardImage[]
  pings: Ping[]
  combat: Combat
  rolls: Roll[]
  rollsLoading: boolean
  /** Chat general, del más nuevo al más antiguo. */
  chat: ChatMessage[]
  /** Privados con el máster, por uid del jugador (el jugador solo tiene el suyo). */
  whispers: Record<string, ChatMessage[]>
  /** Notas privadas del usuario, por id de personaje, PNJ o región. */
  notes: Record<string, string>
  /** Notas secretas del máster por PNJ o región (vacío para los jugadores). */
  secrets: Record<string, string>
  act: Actions
}

export const CampaignContext = createContext<CampaignState | null>(null)

export function useCampaign(): CampaignState {
  const ctx = useContext(CampaignContext)
  if (!ctx) throw new Error('useCampaign fuera de una partida')
  return ctx
}

export const memberName = (c: Campaign, uid: string) => c.members[uid]?.name ?? 'Alguien que ya no está'

/** Color fijo de cada persona: sus dados, sus avisos en el tablero y el borde de sus fichas. */
export const PLAYER_COLORS = ['#d4a24c', '#c8553d', '#6b93b8', '#7fa66a', '#a46fc0', '#d17aa5', '#4fb0a5', '#d9874a']
export function memberColor(uid: string): string {
  let h = 0
  for (const ch of uid) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PLAYER_COLORS[h % PLAYER_COLORS.length]
}

export const DEFAULT_BOARD: BoardState = { background: 'neutro', grid: true, gridSize: 70, spotlight: null }
export const EMPTY_COMBAT: Combat = { active: false, round: 1, turn: 0, order: [] }

export const emptySheet = (): Sheet => ({ stats: {}, extraStats: [], sections: {}, inventory: [], money: 0 })

/** Rellena con valores por defecto lo que falte en fichas creadas con versiones anteriores. */
export function normalizeSheet(s: Partial<Sheet> | null | undefined): Sheet {
  return { ...emptySheet(), ...(s ?? {}), inventory: s?.inventory ?? [], extraStats: s?.extraStats ?? [] }
}
export function normalizeCharacter(c: Character): Character {
  return { ...c, hp: c.hp ?? 10, hpMax: c.hpMax ?? 10, concept: c.concept ?? '', image: c.image ?? '', race: c.race ?? '', origin: c.origin ?? '' }
}

// ---------- Lo que cada uno ve de los personajes de los demás ----------

export const HIDDEN_NAME = '???'

/** Su dueño y el máster lo ven todo; los demás, solo lo que se haya revelado. */
export const seesAll = (c: Pick<Character, 'ownerId'>, uid: string, isGM: boolean) => isGM || c.ownerId === uid

export function shownName(c: Character, uid: string, isGM: boolean): string {
  return seesAll(c, uid, isGM) || c.show?.name ? c.name : HIDDEN_NAME
}

export const characterColor = (c: Pick<Character, 'color' | 'ownerId'>) => c.color || memberColor(c.ownerId)

/** Nombre y color de una ficha del tablero tal como los ve quien mira. */
export function tokenLook(t: Token, s: Pick<CampaignState, 'characters' | 'uid' | 'isGM'>): { name: string; color: string } {
  if (t.kind === 'pc') {
    const c = s.characters.find((x) => x.id === t.refId)
    if (c) return { name: shownName(c, s.uid, s.isGM), color: characterColor(c) }
  }
  return { name: t.name, color: t.color }
}

/**
 * Si quien mira puede ver la vida de una ficha. La de los personajes jugadores, todos; la de PNJ,
 * enemigos y fichas sueltas es secreta (solo el máster) salvo que él decida enseñarla.
 */
export const canSeeHp = (t: Token, isGM: boolean) => isGM || t.kind === 'pc' || Boolean(t.showHp)

/** Quién ha tirado (el personaje, si lo hay) y con qué color, tal como lo ve quien mira. */
export function rollLook(r: Roll, s: Pick<CampaignState, 'characters' | 'uid' | 'isGM'>): { character: string; color: string } {
  const c = r.characterId ? s.characters.find((x) => x.id === r.characterId) : undefined
  return c ? { character: shownName(c, s.uid, s.isGM), color: characterColor(c) } : { character: r.character, color: memberColor(r.uid) }
}

/** Enseñarlo todo de una vez. */
export function revealAll(c: Pick<Campaign, 'sectionDefs'>): Reveal {
  return { name: true, race: true, origin: true, concept: true, stats: true, inventory: true, sections: Object.fromEntries(c.sectionDefs.map((d) => [d.id, true])) }
}

/** Copia de la ficha con solo lo que se ha decidido enseñar. */
export function shownSheet(show: Reveal | undefined, sheet: Sheet): ShownSheet {
  const out: ShownSheet = {}
  if (!show) return out
  if (show.stats) {
    out.stats = sheet.stats
    out.extraStats = sheet.extraStats
    out.mainStat = sheet.mainStat ?? ''
  }
  if (show.inventory) {
    out.inventory = sheet.inventory
    out.money = sheet.money
  }
  const sections = Object.entries(show.sections ?? {}).filter(([, on]) => on)
  if (sections.length) out.sections = Object.fromEntries(sections.map(([id]) => [id, sheet.sections[id] ?? '']))
  return out
}

/** Comparación estable (mismo contenido, aunque las claves vengan en otro orden). */
export function sameData(a: unknown, b: unknown): boolean {
  const norm = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(norm) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, norm((v as Record<string, unknown>)[k])])) : v
  return JSON.stringify(norm(a ?? {})) === JSON.stringify(norm(b ?? {}))
}

/** Vida de una ficha del tablero: la de su personaje si es de un jugador, la suya propia si no. */
export function tokenHp(t: Token, characters: Character[]): { hp: number | null; hpMax: number | null } {
  if (t.kind === 'pc') {
    const c = characters.find((x) => x.id === t.refId)
    return c ? { hp: c.hp, hpMax: c.hpMax } : { hp: null, hpMax: null }
  }
  return { hp: t.hp, hpMax: t.hpMax }
}

export function tokenImage(t: Token, characters: Character[]): string {
  if (t.kind === 'pc') return characters.find((x) => x.id === t.refId)?.image ?? ''
  return t.image
}

/** Enseña algo a todos en grande (o deja de enseñarlo con null). */
export function showToAll(act: Actions, s: Omit<Spotlight, 'at'> | null): Promise<void> {
  return act.updateBoard({ spotlight: s ? { ...s, at: Date.now() } : null })
}

/** Si eso es lo que se está enseñando a todos ahora mismo. */
export const isShown = (board: BoardState, kind: Spotlight['kind'], id: string) => board.spotlight?.kind === kind && board.spotlight.id === id

/** Enseña un PNJ o región a los jugadores (si no lo estaba ya). */
export function setEntryRevealed(act: Actions, e: Entry, revealed: boolean): Promise<void> {
  if (e.revealed === revealed) return Promise.resolve()
  const { id, kind, name, image, summary, description, tags, regionId, createdBy } = e
  return act.saveEntry(id, { kind, name, image, summary, description, tags, regionId, createdBy, revealed }).then(() => {})
}

/**
 * Los datos de una ficha de tablero para un enemigo preparado. Si ya hay alguno igual, se numera
 * («Goblin», «Goblin 2»…).
 */
export function foeToken(f: Foe, tokens: Token[], x: number, y: number): Omit<Token, 'id'> {
  const n = tokens.filter((t) => t.refId === f.id).length
  return {
    kind: 'custom',
    refId: f.id,
    ownerId: '',
    name: n ? `${f.name} ${n + 1}` : f.name,
    image: f.image,
    color: f.color,
    x: Math.round(x),
    y: Math.round(y),
    size: f.size || 1,
    hp: f.hpMax,
    hpMax: f.hpMax,
    bonus: f.bonus,
    showHp: Boolean(f.showHp),
  }
}
