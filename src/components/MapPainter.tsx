import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { useCampaign } from '../lib/campaign'
import {
  EMPTY,
  MAP_SIZES,
  TILE_GROUPS,
  TILE_PX,
  TILES,
  blankMap,
  drawMap,
  floodGround,
  isEmptyMap,
  resizeMap,
  setCell,
  tileByCh,
  tilePreview,
} from '../lib/tiles'
import type { TileMap } from '../lib/types'
import { Icon } from './ui'

/** El mapa pintado, dibujado en el tablero bajo las fichas. Empieza en la esquina (0, 0) del tablero. */
export function MapLayer({ map, cell }: { map: TileMap; cell: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    c.width = map.w * TILE_PX
    c.height = map.h * TILE_PX
    drawMap(c.getContext('2d')!, map)
  }, [map])
  return <canvas ref={ref} className="map-layer" data-pan="1" style={{ width: map.w * cell, height: map.h * cell }} />
}

/** Miniatura de un mapa para la lista de la biblioteca. */
export function MapThumb({ map }: { map: TileMap }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return
    c.width = map.w * TILE_PX
    c.height = map.h * TILE_PX
    drawMap(c.getContext('2d')!, map)
  }, [map])
  return <canvas ref={ref} className="map-thumb" />
}

/** Lo que se está editando: un mapa de la biblioteca (id) o uno nuevo (id null). */
export interface MapDraft {
  id: string | null
  name: string
  map: TileMap
}

type Tool = 'pincel' | 'cubo' | 'goma' | 'mano'
type View = { x: number; y: number; z: number }

const sameMap = (a: TileMap, b: TileMap) => a.w === b.w && a.h === b.h && a.ground === b.ground && a.deco === b.deco

/**
 * El creador de mapas del máster. Se pinta aparte: los jugadores no ven nada hasta que se pulsa
 * «Poner en el tablero». Los mapas se guardan con nombre en la biblioteca de la partida.
 */
export function MapEditor({ draft, setDraft, view, cell, onClose }: { draft: MapDraft; setDraft: (d: MapDraft) => void; view: View; cell: number; onClose: () => void }) {
  const { tileMap, act } = useCampaign()
  const [tool, setTool] = useState<Tool>('pincel')
  const [tile, setTile] = useState('p')
  const [big, setBig] = useState(false)
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<{ name: string; map: TileMap } | null>(draft.id ? { name: draft.name, map: draft.map } : null)
  const [undo, setUndo] = useState<TileMap[]>([])
  const layer = useRef<HTMLDivElement>(null)
  // El trazo en curso trabaja sobre la versión más nueva aunque React aún no haya repintado.
  const cur = useRef(draft)
  cur.current = draft
  const stroke = useRef<{ last: { x: number; y: number }; before: TileMap } | null>(null)

  const def = tileByCh(tile)
  const map = draft.map
  const dirty = !saved || saved.name !== draft.name || !sameMap(saved.map, map)
  const onBoard = Boolean(draft.id && tileMap?.sourceId === draft.id)
  const boardOutdated = onBoard && tileMap && !sameMap(tileMap, map)

  const setMap = (m: TileMap) => setDraft({ ...cur.current, map: m })
  function remember(before: TileMap) {
    setUndo((u) => [...u.slice(-49), before])
  }
  function stepBack() {
    const prev = undo[undo.length - 1]
    if (!prev) return
    setUndo((u) => u.slice(0, -1))
    setMap(prev)
  }

  // Ctrl+Z deshace (sin robárselo a los cuadros de texto).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault()
        stepBack()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function cellAt(e: { clientX: number; clientY: number }) {
    const r = layer.current!.getBoundingClientRect()
    const wx = (e.clientX - r.left - view.x) / view.z
    const wy = (e.clientY - r.top - view.y) / view.z
    return { x: Math.floor(wx / cell), y: Math.floor(wy / cell) }
  }

  function paintAt(m: TileMap, x: number, y: number): TileMap {
    if (tool === 'cubo') {
      if (x < 0 || y < 0 || x >= m.w || y >= m.h) return m
      return def?.layer === 'ground' ? floodGround(m, x, y, tile) : setCell(m, x, y, 'deco', tile)
    }
    const r = big ? 1 : 0
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const cx = x + dx
        const cy = y + dy
        if (cx < 0 || cy < 0 || cx >= m.w || cy >= m.h) continue
        if (tool === 'goma') {
          const i = cy * m.w + cx
          m = m.deco[i] !== EMPTY ? setCell(m, cx, cy, 'deco', EMPTY) : setCell(m, cx, cy, 'ground', EMPTY)
        } else if (def) {
          m = setCell(m, cx, cy, def.layer, tile)
        }
      }
    return m
  }

  function down(e: RPointerEvent) {
    // Clic derecho o la mano: lo maneja el tablero (mover la vista).
    if (tool === 'mano' || e.button !== 0) return
    e.stopPropagation()
    layer.current!.setPointerCapture(e.pointerId)
    const c = cellAt(e)
    const before = cur.current.map
    stroke.current = { last: c, before }
    setMap(paintAt(before, c.x, c.y))
  }

  function move(e: RPointerEvent) {
    const c = cellAt(e)
    if (!hover || hover.x !== c.x || hover.y !== c.y) setHover(c)
    const s = stroke.current
    if (!s || tool === 'cubo') return
    if (s.last.x === c.x && s.last.y === c.y) return
    // Rellena el hueco si el ratón ha ido más rápido que una casilla por evento.
    let m = cur.current.map
    const steps = Math.max(Math.abs(c.x - s.last.x), Math.abs(c.y - s.last.y))
    for (let i = 1; i <= steps; i++) {
      const x = Math.round(s.last.x + ((c.x - s.last.x) * i) / steps)
      const y = Math.round(s.last.y + ((c.y - s.last.y) * i) / steps)
      m = paintAt(m, x, y)
    }
    s.last = c
    if (m !== cur.current.map) setMap(m)
  }

  function up() {
    const s = stroke.current
    stroke.current = null
    if (s && !sameMap(s.before, cur.current.map)) remember(s.before)
  }

  function change(m: TileMap) {
    remember(map)
    setMap(m)
  }

  async function save(): Promise<string | null> {
    const name = draft.name.trim() || 'Mapa sin nombre'
    setBusy(true)
    setNote('')
    try {
      const id = await act.storeMap(draft.id, name, map)
      setDraft({ ...cur.current, id, name })
      setSaved({ name, map })
      return id
    } catch {
      setNote('No se ha podido guardar')
      return null
    } finally {
      setBusy(false)
    }
  }

  async function place() {
    const id = dirty || !draft.id ? await save() : draft.id
    if (!id) return
    try {
      await act.saveMap({ ...map, sourceId: id, name: draft.name.trim() || 'Mapa sin nombre' })
      setNote('Puesto en el tablero: ya lo ven todos')
    } catch {
      setNote('No se ha podido poner en el tablero')
    }
  }

  function close() {
    if (dirty && !isEmptyMap(map) && !confirm('Hay cambios sin guardar. ¿Cerrar igualmente?')) return
    onClose()
  }

  const size = MAP_SIZES.find((s) => s.w === map.w && s.h === map.h)
  const bigArea = big && tool !== 'cubo'

  return (
    <>
      <div
        ref={layer}
        className={`paint-layer tool-${tool}`}
        data-pan={tool === 'mano' ? '1' : undefined}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={() => setHover(null)}
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <div className="paint-bounds" style={{ left: view.x, top: view.y, width: map.w * cell * view.z, height: map.h * cell * view.z }} />
        {hover && tool !== 'mano' && (
          <div
            className="paint-hover"
            style={{
              left: view.x + (hover.x - (bigArea ? 1 : 0)) * cell * view.z,
              top: view.y + (hover.y - (bigArea ? 1 : 0)) * cell * view.z,
              width: cell * view.z * (bigArea ? 3 : 1),
              height: cell * view.z * (bigArea ? 3 : 1),
            }}
          />
        )}
      </div>

      <div className="paint-panel popover" onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
        <div className="paint-head">
          <h4>
            <Icon name="paint-brush" /> {draft.id ? 'Editar mapa' : 'Nuevo mapa'}
          </h4>
          <button className="btn icon ghost" onClick={close} aria-label="Cerrar el creador de mapas" title="Cerrar">
            ✕
          </button>
        </div>
        <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Nombre (Cripta, Bosque del norte…)" maxLength={40} aria-label="Nombre del mapa" />

        <div className="seg paint-tools">
          {(
            [
              ['pincel', 'Pincel'],
              ['cubo', 'Rellenar'],
              ['goma', 'Goma'],
              ['mano', 'Mover'],
            ] as [Tool, string][]
          ).map(([id, label]) => (
            <button key={id} className={tool === id ? 'active' : ''} onClick={() => setTool(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="paint-row">
          <div className="seg" role="radiogroup" aria-label="Grosor del pincel">
            <button className={!big ? 'active' : ''} onClick={() => setBig(false)} title="Una casilla">
              1×1
            </button>
            <button className={big ? 'active' : ''} onClick={() => setBig(true)} title="Nueve casillas de golpe">
              3×3
            </button>
          </div>
          <button className="btn small" onClick={stepBack} disabled={!undo.length} title="Deshacer (Ctrl+Z)">
            ↶ Deshacer
          </button>
        </div>

        <div className="paint-palette">
          {TILE_GROUPS.map((g) => (
            <div key={g}>
              <h5>{g}</h5>
              <div className="tile-grid">
                {TILES.filter((t) => t.group === g).map((t) => (
                  <button
                    key={t.ch}
                    className={`tile-choice ${tile === t.ch && tool !== 'goma' && tool !== 'mano' ? 'selected' : ''}`}
                    title={t.name}
                    onClick={() => {
                      setTile(t.ch)
                      if (tool === 'goma' || tool === 'mano') setTool('pincel')
                    }}
                  >
                    <img src={tilePreview(t.ch)} alt="" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="hint paint-current">
          {tool === 'goma' ? 'Borrando: primero los objetos, luego el suelo' : tool === 'mano' ? 'Arrastra para moverte' : `${def?.name ?? ''}${tool === 'cubo' && def?.layer === 'ground' ? ' · rellena la zona' : ''}`}
        </p>

        <div className="paint-row">
          <label className="row tight hint grow">
            Tamaño
            <select value={size ? `${size.w}x${size.h}` : ''} onChange={(e) => change(resizeMap(map, ...(e.target.value.split('x').map(Number) as [number, number])))}>
              {!size && <option value="">{`${map.w}×${map.h}`}</option>}
              {MAP_SIZES.map((s) => (
                <option key={s.name} value={`${s.w}x${s.h}`}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <button className="btn small danger-soft" onClick={() => !isEmptyMap(map) && confirm('¿Borrar todo lo pintado?') && change(blankMap(map.w, map.h))} disabled={isEmptyMap(map)}>
            Vaciar
          </button>
        </div>

        <div className="paint-actions">
          <button className="btn" onClick={save} disabled={busy || (!dirty && Boolean(draft.id))}>
            {!dirty && draft.id ? 'Guardado' : busy ? 'Guardando…' : 'Guardar'}
          </button>
          <button className="btn primary" onClick={place} disabled={busy || isEmptyMap(map) || (onBoard && !boardOutdated && !dirty)}>
            {onBoard ? (boardOutdated || dirty ? 'Actualizar en el tablero' : 'Está en el tablero') : 'Poner en el tablero'}
          </button>
        </div>
        <p className="hint">Los jugadores no ven nada hasta que lo pones en el tablero. Clic derecho y arrastrar mueve la vista.</p>
        {note && <p className="hint paint-note">{note}</p>}
      </div>
    </>
  )
}
