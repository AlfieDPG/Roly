import type { Actions } from './campaign'
import { newId } from './ids'
import type { Character, Condition, DeathState, Token } from './types'

/*
 * Estados (envenenado, aturdido…). Duran unas rondas o hasta que el máster los quite.
 * Al empezar el turno de quien los tiene:
 * · los que hacen daño (veneno, sangrado, fuego) le avisan al máster para que lo aplique;
 * · los que hacen perder el turno (aturdido, paralizado, dormido) se lo dicen a todos;
 * · se descuenta una ronda y, si llega a 0, el estado desaparece.
 */

export interface ConditionPreset {
  name: string
  icon: string
  hint: string
  dot?: number
  skip?: boolean
}

export const CONDITIONS: ConditionPreset[] = [
  { name: 'Envenenado', icon: '🤢', hint: 'Pierde vida al empezar su turno', dot: 10 },
  { name: 'Sangrando', icon: '🩸', hint: 'Pierde vida al empezar su turno', dot: 10 },
  { name: 'Ardiendo', icon: '🔥', hint: 'Pierde vida al empezar su turno', dot: 15 },
  { name: 'Aturdido', icon: '💫', hint: 'Pierde su turno', skip: true },
  { name: 'Paralizado', icon: '🧊', hint: 'Pierde su turno', skip: true },
  { name: 'Dormido', icon: '💤', hint: 'Pierde su turno hasta que le despierten', skip: true },
  { name: 'Derribado', icon: '⤵️', hint: 'En el suelo: más fácil de golpear' },
  { name: 'Cegado', icon: '🙈', hint: 'No ve: le cuesta acertar' },
  { name: 'Asustado', icon: '😱', hint: 'No se atreve a acercarse a lo que teme' },
  { name: 'Hechizado', icon: '💘', hint: 'No ataca a quien le ha hechizado' },
  { name: 'Invisible', icon: '👻', hint: 'Nadie le ve' },
  { name: 'Bendecido', icon: '✨', hint: 'Los dioses están con él' },
  { name: 'Maldito', icon: '🕱', hint: 'Algo oscuro le persigue' },
]

export function makeCondition(p: ConditionPreset, rounds: number | null): Condition {
  return { id: newId(), name: p.name, icon: p.icon, rounds, ...(p.dot ? { dot: p.dot } : {}), ...(p.skip ? { skip: true } : {}) }
}

export const conditionTitle = (c: Condition) =>
  `${c.name}${c.rounds !== null ? ` · ${c.rounds} ${c.rounds === 1 ? 'ronda' : 'rondas'}` : ''}${c.dot ? ` · pierde ${c.dot} por turno` : ''}${c.skip ? ' · pierde el turno' : ''}`

/** Estados de una ficha del tablero (los de un jugador están en su personaje). */
export function tokenConditions(t: Token, characters: Character[]): Condition[] {
  if (t.kind === 'pc') return characters.find((c) => c.id === t.refId)?.conditions ?? []
  return t.conditions ?? []
}

export function saveTokenConditions(act: Actions, t: Token, list: Condition[]): Promise<void> {
  return t.kind === 'pc' ? act.saveCharacter(t.refId, { conditions: list }) : act.patchToken(t.id, { conditions: list })
}

/** Lo que pasa al empezar el turno: el daño, si pierde el turno y cómo quedan los estados. */
export function startOfTurn(list: Condition[]): { next: Condition[]; dots: { name: string; value: number }[]; skip: string } {
  const dots = list.filter((c) => c.dot).map((c) => ({ name: c.name, value: c.dot! }))
  const skip = list.find((c) => c.skip)?.name ?? ''
  const next = list.map((c) => (c.rounds === null ? c : { ...c, rounds: c.rounds - 1 })).filter((c) => c.rounds === null || c.rounds > 0)
  return { next, dots, skip }
}

// ---------- A 0 de vida ----------

export const NO_DEATH: DeathState = { ok: 0, ko: 0, stable: false, dead: false }

/** Inconsciente y sin estabilizar: tiene que tirar contra la muerte. */
export const isDying = (c: Character | undefined) => Boolean(c && c.hp <= 0 && !c.death?.dead && !c.death?.stable)

/**
 * Una tirada contra la muerte (1d20, sin sumar nada): 10 o más es un éxito; menos, un fallo.
 * Un 20 le despierta con 1 de vida; un 1 cuenta como dos fallos. Tres éxitos: estable. Tres fallos: muere.
 */
export function applyDeathSave(d: DeathState | null | undefined, natural: number): { death: DeathState | null; wake: boolean } {
  if (natural >= 20) return { death: null, wake: true }
  const cur = d ?? NO_DEATH
  const ok = cur.ok + (natural >= 10 ? 1 : 0)
  const ko = cur.ko + (natural === 1 ? 2 : natural < 10 ? 1 : 0)
  return { death: { ok: Math.min(3, ok), ko: Math.min(3, ko), stable: ok >= 3, dead: ko >= 3 }, wake: false }
}

/** Recibir daño estando a 0: un fallo (dos si es crítico). */
export function hitWhileDown(d: DeathState | null | undefined, crit: boolean): DeathState {
  const cur = d ?? NO_DEATH
  const ko = Math.min(3, cur.ko + (crit ? 2 : 1))
  return { ...cur, ko, stable: false, dead: ko >= 3 }
}

export const deathPips = (d: DeathState | null | undefined) => {
  const cur = d ?? NO_DEATH
  return { ok: cur.ok, ko: cur.ko }
}
