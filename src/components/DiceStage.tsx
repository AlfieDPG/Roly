import { useEffect, useRef, useState } from 'react'
import { rollLook, type CampaignState } from '../lib/campaign'
import { toAnimation } from '../lib/dice'
import type { Roll } from '../lib/types'

// La librería de dados 3D pesa bastante: se carga la primera vez que hace falta.
type Box = {
  initialize(): Promise<void>
  roll(notation: string): Promise<unknown>
  updateConfig(c: Record<string, unknown>): Promise<void>
  clearDice(): void
  sounds: boolean
}

/**
 * La mesa de los dados mide siempre lo mismo (en unidades del mundo 3D) y se escala para caber en
 * el centro del tablero. Así los dados, sus choques y sus bordes son iguales en todas las pantallas,
 * sin importar el tamaño de la ventana ni el zoom del navegador.
 */
export const STAGE_W = 1200
export const STAGE_H = 760
/** Margen para relojes un poco desajustados al decidir si una tirada es «de ahora». */
const RECENT_MS = 4000

const SOUND_KEY = 'roly.sonidoDados'
export const soundEnabled = () => localStorage.getItem(SOUND_KEY) !== 'no'
export const setSoundEnabled = (on: boolean) => localStorage.setItem(SOUND_KEY, on ? 'si' : 'no')

interface Toast {
  id: string
  total: number
  who: string
  label: string
  color: string
  secret: boolean
}

/**
 * Anima en 3D cada tirada nueva que llega (de cualquiera) y luego enseña el total en grande.
 * El resultado ya viene decidido por el sorteo (dice.ts); los dados solo lo representan.
 * Devuelve los ids que aún están rodando, para que el registro no destripe el resultado.
 */
export function useDiceAnimation(rolls: Roll[], loading: boolean, viewer: Pick<CampaignState, 'characters' | 'uid' | 'isGM'>) {
  const viewerRef = useRef(viewer)
  viewerRef.current = viewer
  const [rolling, setRolling] = useState<Set<string>>(new Set())
  const [toast, setToast] = useState<Toast | null>(null)
  const seen = useRef<Set<string> | null>(null)
  const [openedAt] = useState(() => Date.now())
  const queue = useRef<Roll[]>([])
  const running = useRef(false)
  const box = useRef<Box | null>(null)
  const broken = useRef(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const clearTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const done = (id: string) =>
    setRolling((s) => {
      const n = new Set(s)
      n.delete(id)
      return n
    })

  function showToast(r: Roll) {
    clearTimeout(toastTimer.current)
    const look = rollLook(r, viewerRef.current)
    setToast({ id: r.id, total: r.total, who: look.character || r.who, label: r.label, color: look.color, secret: r.secret })
    toastTimer.current = setTimeout(() => setToast(null), 2600)
  }

  async function getBox(): Promise<Box | null> {
    if (box.current || broken.current) return box.current
    try {
      const { default: DiceBox } = await import('@3d-dice/dice-box-threejs')
      const b = new DiceBox('#dice-stage', {
        assetPath: './dados/',
        sounds: true,
        volume: 60,
        shadows: true,
        theme_surface: 'green-felt',
        sound_dieMaterial: 'plastic',
        theme_material: 'plastic',
        gravity_multiplier: 400,
        light_intensity: 0.9,
        baseScale: 140,
        strength: 1.4,
      }) as unknown as Box
      await b.initialize()
      box.current = b
    } catch (e) {
      console.warn('Dados 3D no disponibles', e)
      broken.current = true
    }
    return box.current
  }

  async function run() {
    if (running.current) return
    running.current = true
    while (queue.current.length) {
      // Si se acumulan muchas, las antiguas se resuelven sin animación.
      while (queue.current.length > 2) {
        const skipped = queue.current.shift()!
        done(skipped.id)
      }
      const r = queue.current.shift()!
      const notation = toAnimation(r.parts)
      const b = notation ? await getBox() : null
      if (b && notation) {
        clearTimeout(clearTimer.current)
        try {
          const color = rollLook(r, viewerRef.current).color
          b.sounds = soundEnabled()
          await b.updateConfig({
            theme_customColorset: { name: `roly-${color}`, foreground: '#fbf3e4', background: color, outline: '#1b1410', edge: color, texture: 'marble', material: 'plastic' },
          })
          await Promise.race([seeded(r.id, () => b.roll(notation)), new Promise((res) => setTimeout(res, 6000))])
        } catch (e) {
          console.warn('No se ha podido animar la tirada', e)
        }
      }
      done(r.id)
      showToast(r)
      clearTimer.current = setTimeout(() => box.current?.clearDice(), 3500)
      if (queue.current.length) await new Promise((res) => setTimeout(res, 500))
    }
    running.current = false
  }

  useEffect(() => {
    if (loading) return
    if (!seen.current) seen.current = new Set()
    // Solo se animan las tiradas hechas después de abrir la partida. Mirar la hora (y no «lo que
    // había en la primera lista») evita repetir las últimas al recargar, aunque lleguen tarde.
    const fresh = rolls
      .filter((r) => !seen.current!.has(r.id))
      .filter((r) => {
        const at = r.createdAt?.toMillis()
        if (at === undefined || at >= openedAt - RECENT_MS) return true
        seen.current!.add(r.id)
        return false
      })
      .reverse()
    if (!fresh.length) return
    fresh.forEach((r) => seen.current!.add(r.id))
    setRolling((s) => new Set([...s, ...fresh.map((r) => r.id)]))
    queue.current.push(...fresh)
    run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rolls, loading])

  useEffect(() => () => {
    clearTimeout(toastTimer.current)
    clearTimeout(clearTimer.current)
  }, [])

  return { rolling, toast }
}

/**
 * Lanza los dados con un azar sacado del id de la tirada: todos los jugadores ven exactamente el
 * mismo lanzamiento. (El resultado no depende de esto: ya viene decidido por el sorteo justo.)
 * La librería prepara el lanzamiento entero de golpe al llamar a roll(), así que basta con
 * cambiar Math.random solo durante esa llamada.
 */
function seeded<T>(seed: string, fn: () => T): T {
  let h = 1779033703 ^ seed.length
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  let a = h >>> 0
  const rand = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const original = Math.random
  Math.random = rand
  try {
    return fn()
  } finally {
    Math.random = original
  }
}

/**
 * Donde ruedan los dados: en el centro del tablero, con tamaño fijo y escalado para caber.
 * No tapa los clics.
 */
export function DiceStage({ toast }: { toast: Toast | null }) {
  const holder = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)

  useEffect(() => {
    const el = holder.current
    if (!el) return
    const fit = () => setScale(Math.min(el.clientWidth / STAGE_W, el.clientHeight / STAGE_H))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <div ref={holder} className="dice-holder" aria-hidden={!toast}>
      <div id="dice-stage" className="dice-stage" style={{ width: STAGE_W, height: STAGE_H, transform: `translate(-50%, -50%) scale(${scale})` }} />
      {toast && (
        <div key={toast.id} className="roll-toast" style={{ ['--c' as string]: toast.color }} role="status">
          <span className="roll-toast-who">
            {toast.who}
            {toast.secret && ' · oculta'}
          </span>
          <span className="roll-toast-total">{toast.total}</span>
          {toast.label && <span className="roll-toast-label">{toast.label}</span>}
        </div>
      )}
    </div>
  )
}
