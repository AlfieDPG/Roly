import type { DieResult, RollPart } from './types'

const MAX_DICE = 100
const MAX_SIDES = 1000

function randomInt(sides: number): number {
  // Sin sesgo de módulo: descarta los valores que no caben en un múltiplo exacto.
  const buf = new Uint32Array(1)
  const limit = Math.floor(0x100000000 / sides) * sides
  do crypto.getRandomValues(buf)
  while (buf[0] >= limit)
  return (buf[0] % sides) + 1
}

/**
 * Tira una expresión como «2d6+3», «1d20+1d4-1», «d%», «4d6kh3» (quedarse con los 3 más altos)
 * o «2d20kl1» (el más bajo). Lanza un Error con un mensaje legible si no la entiende.
 */
export function rollExpression(input: string): { expr: string; parts: RollPart[]; total: number } {
  // «2d6 3» no debe convertirse en 2d63 al quitar los espacios.
  if (/[\dd%]\s+\d/i.test(input)) throw new Error(`No entiendo «${input}». ¿Falta un + o un −?`)
  const expr = input.toLowerCase().replace(/\s+/g, '').replace(/d%/g, 'd100')
  if (!expr) throw new Error('Escribe una tirada, por ejemplo 1d20+2')

  const term = /([+-]?)(?:(\d*)d(\d+)(?:k([hl]?)(\d+))?|(\d+))/y
  const parts: RollPart[] = []
  let totalDice = 0
  let pos = 0

  while (pos < expr.length) {
    term.lastIndex = pos
    const m = term.exec(expr)
    if (!m || (pos > 0 && !m[1])) throw new Error(`No entiendo «${input}». Prueba con algo como 2d6+3`)
    pos = term.lastIndex
    const sign: 1 | -1 = m[1] === '-' ? -1 : 1

    if (m[6] !== undefined) {
      const value = Number(m[6])
      parts.push({ sign, label: m[6], dice: [], value })
      continue
    }

    const count = m[2] ? Number(m[2]) : 1
    const sides = Number(m[3])
    if (count < 1 || sides < 2) throw new Error('Cada dado necesita al menos 2 caras')
    if (sides > MAX_SIDES) throw new Error(`Como mucho dados de ${MAX_SIDES} caras`)
    totalDice += count
    if (totalDice > MAX_DICE) throw new Error(`Como mucho ${MAX_DICE} dados por tirada`)

    const dice: DieResult[] = Array.from({ length: count }, () => ({ v: randomInt(sides), sides, dropped: false }))
    let label = `${count}d${sides}`

    if (m[5] !== undefined) {
      const keep = Number(m[5])
      const lowest = m[4] === 'l'
      if (keep < 1 || keep > count) throw new Error(`No puedes quedarte con ${keep} de ${count} dados`)
      const order = dice.map((d, i) => ({ v: d.v, i })).sort((a, b) => (lowest ? a.v - b.v : b.v - a.v))
      order.slice(keep).forEach(({ i }) => (dice[i].dropped = true))
      label += `k${lowest ? 'l' : 'h'}${keep}`
    }

    const value = dice.filter((d) => !d.dropped).reduce((s, d) => s + d.v, 0)
    parts.push({ sign, label, dice, value })
  }

  const total = parts.reduce((s, p) => s + p.sign * p.value, 0)
  const pretty = parts.map((p, i) => (i === 0 ? (p.sign < 0 ? '-' : '') : p.sign < 0 ? ' - ' : ' + ') + p.label).join('')
  return { expr: pretty, parts, total }
}

/** Cambia {stat} en la fórmula de la partida por el valor de la estadística. */
export function statFormula(formula: string, value: number): string {
  const v = Number.isFinite(value) ? value : 0
  return formula.replace(/\+\s*\{stat\}/g, v < 0 ? `-${-v}` : `+${v}`).replace(/\{stat\}/g, String(v))
}
