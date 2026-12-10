import { rollExpression } from './dice'
import type { Campaign, FieldDef, RollPart, Rules } from './types'

/**
 * Reglas de la partida. Por defecto, las que propuso Diego:
 * · 50 puntos para repartir; cada estadística de 0 a 10, la principal hasta 15.
 * · Vida = 200 + Constitución × 10.
 * · Turnos por Agilidad, primero los enemigos.
 * · Atacar (Fuerza, Destreza o Inteligencia), Defender (Constitución) o Curar/Bufar (Voluntad):
 *   1d20 + estadística, una acción por turno.
 * · Un 1 natural es pifia (pierde 20 de vida); un 20 natural es crítico (20 + el doble de la estadística).
 */
const BASE = {
  enabled: true,
  pointBudget: 50,
  statMin: 0,
  statMax: 10,
  mainMax: 15,
  hpBase: 200,
  hpPerPoint: 10,
  fumbleDamage: 20,
  enemiesFirst: true,
  deathSaves: true,
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

const findStat = (defs: FieldDef[], prefix: string) => defs.find((d) => norm(d.name).startsWith(prefix))?.id ?? ''

/** Las reglas completas: lo guardado por el máster y, para lo que falte, lo deducido de los nombres. */
export function resolveRules(c: Campaign): Rules {
  const d = c.statDefs
  const guessed: Rules = {
    ...BASE,
    hpStat: findStat(d, 'constit'),
    orderStat: findStat(d, 'agil'),
    attackStats: ['fuerza', 'destr', 'intelig'].map((p) => findStat(d, p)).filter(Boolean),
    defenseStat: findStat(d, 'constit'),
    healStat: findStat(d, 'volunt'),
  }
  const saved = c.rules ?? {}
  const r = { ...guessed, ...saved } as Rules
  // Una estadística borrada no puede seguir contando.
  const exists = (id: string) => d.some((s) => s.id === id)
  if (!exists(r.hpStat)) r.hpStat = guessed.hpStat
  if (!exists(r.orderStat)) r.orderStat = guessed.orderStat
  if (!exists(r.defenseStat)) r.defenseStat = guessed.defenseStat
  if (!exists(r.healStat)) r.healStat = guessed.healStat
  r.attackStats = (r.attackStats ?? []).filter(exists)
  if (!r.attackStats.length) r.attackStats = guessed.attackStats
  return r
}

export const hpFromStats = (r: Rules, stats: Record<string, number>) => r.hpBase + (stats[r.hpStat] ?? 0) * r.hpPerPoint

/** Para qué sirve cada estadística (texto de Diego), por el principio de su nombre. */
const HINTS: [string, string][] = [
  ['fuerza', 'Daño físico cuerpo a cuerpo.'],
  ['constit', 'Defensa y salud del personaje.'],
  ['agil', 'Orden de turno, esquivas y movimiento en general.'],
  ['destr', 'Daño físico a distancia.'],
  ['volunt', 'Curación (magia, pociones, vendas…) y bufos, como potenciar ataques.'],
  ['carism', 'Éxito al tratar con PNJ: interrogar, sonsacar información, engatusar…'],
  ['intelig', 'Daño mágico, de ataque y de defensa.'],
  ['conoc', 'Percepción del entorno y del mundo: explorar, rebuscar, analizar un objeto, una estancia o una persona.'],
]
export const defaultHint = (name: string) => HINTS.find(([p]) => norm(name).startsWith(p))?.[1] ?? ''

/** Clases de ejemplo y su estadística principal (por el principio del nombre). */
export const CLASS_EXAMPLES: [string, string][] = [
  ['Guerrero', 'fuerza'],
  ['Tanque', 'constit'],
  ['Ladrón', 'agil'],
  ['Arquero', 'destr'],
  ['Curandero', 'volunt'],
  ['Engatusador', 'carism'],
  ['Mago de ataque', 'intelig'],
  ['Genio', 'conoc'],
]
export const classesFor = (statName: string) =>
  CLASS_EXAMPLES.filter(([, p]) => norm(statName).startsWith(p))
    .map(([c]) => c)
    .join(', ')

export interface ActionResult {
  expr: string
  parts: RollPart[]
  /** Lo que se guarda como total de la tirada. */
  total: number
  /** Lo que cuenta para la acción. */
  value: number
  natural: number
  crit: boolean
  fumble: boolean
}

/** Tirada de acción: 1d20 + estadística, con crítico (20 + 2 × estadística) y pifia. */
/**
 * Tirada de acción escrita a mano (✎), p. ej. «2d6+3» o «1d20+8». Si empieza por un solo d20,
 * el 20 y el 1 naturales siguen siendo crítico y pifia; si no, cuenta el total tal cual.
 */
export function customActionRoll(input: string): ActionResult {
  const r = rollExpression(input)
  const first = r.parts.find((p) => p.dice.length)
  const d20 = first && first.dice.length === 1 && first.dice[0].sides === 20 ? first.dice[0].v : 0
  const crit = d20 === 20
  const fumble = d20 === 1
  const value = crit ? 20 + 2 * (r.total - d20) : fumble ? 0 : Math.max(0, r.total)
  return { expr: r.expr, parts: r.parts, total: crit ? value : r.total, value, natural: d20 || r.total, crit, fumble }
}

export function actionRoll(stat: number): ActionResult {
  const s = Number.isFinite(stat) ? stat : 0
  const r = rollExpression(s ? `1d20${s < 0 ? '-' : '+'}${Math.abs(s)}` : '1d20')
  const natural = r.parts[0].dice[0].v
  const crit = natural === 20
  const fumble = natural === 1
  const value = crit ? 20 + 2 * s : fumble ? 0 : Math.max(0, r.total)
  return { expr: r.expr, parts: r.parts, total: crit ? value : r.total, value, natural, crit, fumble }
}
