import type { DragEvent } from 'react'

/*
 * Arrastrar cosas desde el panel de la izquierda (enemigos, PNJ, personajes, imágenes) al
 * tablero: se colocan justo donde se suelten.
 */

export const DND_TYPE = 'application/x-roly'

export type DragThing = { kind: 'foe' | 'npc' | 'pc' | 'picture'; id: string }

/** Propiedades para que algo se pueda arrastrar al tablero. */
export function dragToBoard(thing: DragThing, enabled = true) {
  if (!enabled) return {}
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData(DND_TYPE, JSON.stringify(thing))
      e.dataTransfer.effectAllowed = 'copyMove'
    },
  }
}

/** Si lo que se arrastra es algo nuestro o un archivo (solo se puede leer al soltar). */
export const isBoardDrag = (e: DragEvent) => e.dataTransfer.types.includes(DND_TYPE) || e.dataTransfer.types.includes('Files')

export function readDrag(e: DragEvent): DragThing | null {
  try {
    const raw = e.dataTransfer.getData(DND_TYPE)
    return raw ? (JSON.parse(raw) as DragThing) : null
  } catch {
    return null
  }
}
