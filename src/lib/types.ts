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
}

/** La parte pública de un personaje jugador: la ve todo el grupo. */
export interface Character {
  id: string
  ownerId: string
  name: string
  concept: string
  image: string
  sheetPublic: boolean
}

/** La ficha completa. Si el personaje no es público, solo la ven su dueño y el máster. */
export interface Sheet {
  stats: Record<string, number>
  extraStats: { name: string; value: number }[]
  sections: Record<string, string>
}

export type EntryKind = 'npc' | 'region'

/** Un PNJ o una región del compendio. */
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
  label: string
  expr: string
  parts: RollPart[]
  total: number
  secret: boolean
  createdAt: Timestamp | null
}

export type Side = 'pj' | 'aliado' | 'enemigo'

export interface Combatant {
  id: string
  name: string
  initiative: number
  hp: number | null
  hpMax: number | null
  side: Side
  charId: string
  note: string
}

export interface Combat {
  active: boolean
  round: number
  turn: number
  showEnemyHp: boolean
  combatants: Combatant[]
}
