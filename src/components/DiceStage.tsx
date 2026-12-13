import { useEffect, useRef, useState } from 'react'
import { rollLook, type CampaignState } from '../lib/campaign'
import { toAnimation } from '../lib/dice'
import type { Roll } from '../lib/types'

// La librería de dados 3D pesa bastante: se carga sola al poco de abrir la mesa, no en la primera tirada.
type Box = {
  initialize(): Promise<void>
  roll(notation: string): Promise<unknown>
  updateConfig(c: Record<string, unknown>): Promise<void>
  clearDice(): void
  loadSounds(): Promise<void>
  loadAudio(src: string): Promise<HTMLAudioElement>
  sounds: boolean
}

/**
 * La mesa de los dados mide siempre lo mismo (en unidades del mundo 3D) y se escala para caber en
 * el centro del tablero. Así los dados, sus choques y sus bordes son iguales en todas las pantallas,
 * sin importar el tamaño de la ventana ni el zoom del navegador.
 */
export const STAGE_W = 1200
export const STAGE_H = 760
/** Lo máximo que se espera a que ruede una tirada antes de enseñar el resultado igualmente. */
const MAX_ROLL_MS = 5000
/** Tiradas que pueden esperar su turno para animarse; las más antiguas salen ya sin animación. */
const MAX_WAITING = 2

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

const sleep = (ms: number) => new Promise<void>((res) => setTimeout(res, ms))
/** Lo que tarde más de `ms` se da por perdido (devuelve null) para no dejar a nadie esperando. */
const within = <T,>(p: Promise<T>, ms: number) => Promise.race([p, sleep(ms).then(() => null)])

/**
 * Anima en 3D cada tirada nueva que llega (de cualquiera) y luego enseña el total en grande.
 * El resultado ya viene decidido por el sorteo (dice.ts); los dados solo lo representan.
 * Devuelve los ids que aún están rodando, para que el registro no destripe el resultado.
 *
 * Para que nadie se quede sin ver una tirada ni la vea tarde:
 * · Son nuevas las que llegan después de la primera carga (no se mira la hora de cada ordenador,
 *   que puede ir adelantada o atrasada).
 * · Los dados se preparan al abrir la mesa y los sonidos se cargan aparte, sin hacer esperar.
 * · Con la pestaña en segundo plano el navegador congela las animaciones: ahí no se anima nada
 *   y el resultado sale directamente en el registro.
 * · Cada paso tiene un tiempo máximo: si algo se atasca, el resultado sale igualmente.
 */
export function useDiceAnimation(rolls: Roll[], loading: boolean, viewer: Pick<CampaignState, 'characters' | 'uid' | 'isGM'>) {
  const viewerRef = useRef(viewer)
  viewerRef.current = viewer
  const [rolling, setRolling] = useState<Set<string>>(new Set())
  const [toast, setToast] = useState<Toast | null>(null)
  const seen = useRef<Set<string> | null>(null)
  const queue = useRef<Roll[]>([])
  const running = useRef(false)
  const boxLoad = useRef<Promise<Box | null> | null>(null)
  const box = useRef<Box | null>(null)
  const soundsReady = useRef(false)
  /** Corta la animación en curso (al pasar la pestaña a segundo plano). */
  const abort = useRef<(() => void) | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const clearTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const done = (...ids: string[]) =>
    setRolling((s) => {
      if (!ids.some((id) => s.has(id))) return s
      const n = new Set(s)
      ids.forEach((id) => n.delete(id))
      return n
    })

  function showToast(r: Roll) {
    clearTimeout(toastTimer.current)
    const look = rollLook(r, viewerRef.current)
    setToast({ id: r.id, total: r.total, who: look.character || r.who, label: r.label, color: look.color, secret: r.secret })
    toastTimer.current = setTimeout(() => setToast(null), 2600)
  }

  function getBox(): Promise<Box | null> {
    if (!boxLoad.current)
      boxLoad.current = (async () => {
        try {
          const { default: DiceBox } = await import('@3d-dice/dice-box-threejs')
          if (!document.querySelector('#dice-stage')) return null
          const b = new DiceBox('#dice-stage', {
            assetPath: './dados/',
            // Los sonidos se cargan después, aparte: así no retrasan los primeros dados.
            sounds: false,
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
          const ok = await within(b.initialize().then(() => true), 15000)
          if (!ok) throw new Error('Los dados 3D tardan demasiado en prepararse')
          // La librería espera a que cada sonido se pueda reproducir entero, y algunos navegadores
          // no lo avisan nunca hasta que se toca la página: se piden y se sigue sin esperar.
          b.loadAudio = (src: string) => {
            const a = new Audio()
            a.preload = 'auto'
            a.src = src
            return Promise.resolve(a)
          }
          b.loadSounds().then(
            () => (soundsReady.current = true),
            () => {},
          )
          box.current = b
          return b
        } catch (e) {
          console.warn('Dados 3D no disponibles', e)
          return null
        }
      })()
    return boxLoad.current
  }

  /** Hace rodar los dados de una tirada. Nunca tarda más de unos segundos. */
  async function animate(r: Roll) {
    const notation = toAnimation(r.parts)
    if (!notation) return
    // La primera vez puede estar aún cargando: si tarda, esta tirada sale sin animación.
    const b = await within(getBox(), 4000)
    if (!b || document.hidden) return
    clearTimeout(clearTimer.current)
    try {
      const color = rollLook(r, viewerRef.current).color
      b.sounds = soundEnabled() && soundsReady.current
      await within(
        b.updateConfig({
          theme_customColorset: { name: `roly-${color}`, foreground: '#fbf3e4', background: color, outline: '#1b1410', edge: color, texture: 'marble', material: 'plastic' },
        }),
        2500,
      )
      await new Promise<void>((resolve) => {
        let finished = false
        const end = () => {
          if (finished) return
          finished = true
          clearTimeout(limit)
          abort.current = null
          resolve()
        }
        const limit = setTimeout(end, MAX_ROLL_MS)
        abort.current = end
        Promise.resolve(seeded(r.id, () => b.roll(notation))).then(end, end)
      })
    } catch (e) {
      console.warn('No se ha podido animar la tirada', e)
    }
    clearTimer.current = setTimeout(() => box.current?.clearDice(), 3500)
  }

  async function run() {
    if (running.current) return
    running.current = true
    try {
      while (queue.current.length) {
        // Si se acumulan, las más antiguas salen ya (en el registro) sin hacer esperar a las nuevas.
        while (queue.current.length > MAX_WAITING) done(queue.current.shift()!.id)
        const r = queue.current.shift()!
        if (!document.hidden) await animate(r)
        done(r.id)
        if (!document.hidden) showToast(r)
        if (queue.current.length && !document.hidden) await sleep(350)
      }
    } finally {
      running.current = false
    }
  }

  // Los dados se preparan al poco de abrir la mesa, para que la primera tirada no espere a nada.
  useEffect(() => {
    const t = setTimeout(() => getBox(), 1500)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Al pasar a segundo plano: lo pendiente se resuelve ya (el navegador congelaría la animación).
  useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden) return
      const ids = queue.current.map((r) => r.id)
      queue.current = []
      abort.current?.()
      if (ids.length) done(...ids)
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (loading) return
    // Lo que ya estaba al abrir la partida no se anima.
    if (!seen.current) {
      seen.current = new Set(rolls.map((r) => r.id))
      return
    }
    const fresh = rolls.filter((r) => !seen.current!.has(r.id)).reverse()
    if (!fresh.length) return
    fresh.forEach((r) => seen.current!.add(r.id))
    // En segundo plano no se anima: el resultado sale ya en el registro.
    if (document.hidden) return
    const ids = fresh.map((r) => r.id)
    setRolling((s) => new Set([...s, ...ids]))
    // Pase lo que pase, el resultado no se queda oculto más de unos segundos.
    setTimeout(() => done(...ids), MAX_ROLL_MS * (MAX_WAITING + 1) + 2000)
    queue.current.push(...fresh)
    run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rolls, loading])

  useEffect(
    () => () => {
      clearTimeout(toastTimer.current)
      clearTimeout(clearTimer.current)
    },
    [],
  )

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
