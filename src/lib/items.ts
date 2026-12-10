import { hpFromStats } from './rules'
import type { Campaign, Item, ItemKind, Rules, Sheet } from './types'

/*
 * Objetos con efectos. Mientras están equipados (y les quedan usos), suman o restan a las
 * estadísticas y a lo que se hace en combate. Las armas se gastan al atacar con ellas y las
 * armaduras al defender, si tienen usos contados; si no, duran para siempre.
 */

export const ITEM_KINDS: { id: ItemKind; label: string; icon: string }[] = [
  { id: 'arma', label: 'Arma', icon: '⚔️' },
  { id: 'armadura', label: 'Armadura', icon: '🛡️' },
  { id: 'objeto', label: 'Objeto', icon: '🎒' },
]

export const SPECIAL_EFFECTS: Record<string, string> = { atk: 'Daño al atacar', def: 'Defensa', heal: 'Curación y bufos', hp: 'Vida máxima' }

export const effectLabel = (c: Pick<Campaign, 'statDefs'>, key: string) => SPECIAL_EFFECTS[key] ?? c.statDefs.find((d) => d.id === key)?.name ?? key

export const usesLeft = (it: Item) => (it.uses === null || it.uses === undefined ? Infinity : it.uses)

/** Si aplica sus efectos ahora: equipado, con al menos uno y con usos. */
export const isActive = (it: Item) => Boolean(it.equipped) && it.qty > 0 && usesLeft(it) > 0

const sum = (items: Item[], key: string) => items.reduce((a, it) => a + (it.effects ?? []).filter((e) => e.stat === key).reduce((b, e) => b + e.value, 0), 0)

/** Lo que suman los objetos equipados a una estadística o efecto («atk», «def»…). */
export function itemBonus(sheet: Sheet | undefined, key: string, except?: (it: Item) => boolean): number {
  if (!sheet) return 0
  return sum(sheet.inventory.filter((it) => isActive(it) && !except?.(it)), key)
}

/** Valor de una estadística con los objetos equipados. */
export const effectiveStat = (sheet: Sheet | undefined, statId: string) => (sheet?.stats[statId] ?? 0) + itemBonus(sheet, statId)

export function effectiveStats(sheet: Sheet): Record<string, number> {
  const keys = new Set([...Object.keys(sheet.stats), ...sheet.inventory.flatMap((it) => (it.effects ?? []).map((e) => e.stat))])
  return Object.fromEntries([...keys].filter((k) => !SPECIAL_EFFECTS[k]).map((k) => [k, effectiveStat(sheet, k)]))
}

/** Vida máxima con las reglas: la de la Constitución (con objetos) más lo que sumen los objetos. */
export const maxHpOf = (rules: Rules, sheet: Sheet) => hpFromStats(rules, effectiveStats(sheet)) + itemBonus(sheet, 'hp')

/** «+2 Fuerza, −1 Agilidad, +5 daño». */
export function effectsText(c: Pick<Campaign, 'statDefs'>, it: Item): string {
  return (it.effects ?? [])
    .filter((e) => e.value)
    .map((e) => `${e.value > 0 ? '+' : '−'}${Math.abs(e.value)} ${effectLabel(c, e.stat).toLowerCase()}`)
    .join(', ')
}

export const usesText = (it: Item) => (usesLeft(it) === Infinity ? '∞ usos' : `${it.uses} ${it.uses === 1 ? 'uso' : 'usos'}`)

/** Gasta un uso de un objeto (si los tiene contados). */
export function spendUse(inventory: Item[], itemId: string): Item[] {
  return inventory.map((it) => (it.id === itemId && usesLeft(it) !== Infinity ? { ...it, uses: Math.max(0, (it.uses ?? 0) - 1) } : it))
}
