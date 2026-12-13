import type React from 'react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject, type PointerEvent as RPointerEvent } from 'react'
import { backgroundById } from '../lib/boards'
import { canSeeHp, isShown, showToAll, tokenHp, tokenImage, tokenLook, useCampaign } from '../lib/campaign'
import { isBoardDrag, readDrag, type DragThing } from '../lib/dnd'
import { conditionTitle, tokenConditions } from '../lib/conditions'
import { ConditionEditor } from './Conditions'
import { MapEditor, MapLayer, type MapDraft } from './MapPainter'
import { blankMap, isEmptyMap } from '../lib/tiles'
import type { BoardImage, Token } from '../lib/types'
import { HpBar, Icon, NumInput, Portrait, Stepper } from './ui'

export interface BoardApi {
  /** Centro de lo que se ve ahora, en coordenadas del tablero (para poner cosas nuevas ahí). */
  center(): { x: number; y: number }
  /** Mueve la vista para que se vea este punto del tablero. */
  focus(x: number, y: number): void
  /** Encuadra todo lo que hay en el tablero (fichas e imágenes). */
  fit(): void
  /** Abre el creador de mapas (solo el máster) con un mapa de la biblioteca o uno nuevo (null). */
  editMap(id: string | null): void
}

type View = { x: number; y: number; z: number }
// Más lejos la cuadrícula ya no se distingue.
const MIN_Z = 0.4
const MAX_Z = 3
/** Hasta dónde llega el tablero (lo mismo que el fondo): la cámara no enseña nada de fuera. */
const WORLD = { x1: -4096, y1: -4096, x2: 8192, y2: 8192 }

function clampView(v: View, w: number, h: number): View {
  const z = Math.min(MAX_Z, Math.max(MIN_Z, w / (WORLD.x2 - WORLD.x1), h / (WORLD.y2 - WORLD.y1), v.z))
  const clamp = (n: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, n)))
  return { z, x: clamp(v.x, w - WORLD.x2 * z, -WORLD.x1 * z), y: clamp(v.y, h - WORLD.y2 * z, -WORLD.y1 * z) }
}

export function Board({
  apiRef,
  onOpenSheet,
  onOpenEntry,
  onDropThing,
  onDropFiles,
}: {
  apiRef: MutableRefObject<BoardApi | null>
  onOpenSheet: (id: string) => void
  onOpenEntry: (id: string) => void
  /** Algo arrastrado desde el panel (enemigo, PNJ, personaje, imagen), soltado en este punto del tablero. */
  onDropThing: (thing: DragThing, at: { x: number; y: number }) => void
  /** Archivos de imagen soltados desde el ordenador. */
  onDropFiles: (files: File[], at: { x: number; y: number }) => void
}) {
  const { campaign, board, customBackground, tileMap, maps, tokens, images, pings, combat, isGM, act } = useCampaign()
  // Mientras el máster pinta un mapa se ve solo ese mapa (sin fichas): es aparte y nadie más lo ve.
  const [draft, setDraft] = useState<MapDraft | null>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const viewKey = `roly.vista.${campaign.id}`
  const [view, setViewRaw] = useState<View>(() => {
    try {
      return JSON.parse(localStorage.getItem(viewKey) ?? '') as View
    } catch {
      return { x: 80, y: 60, z: 1 }
    }
  })
  const [selected, setSelected] = useState<{ kind: 'token' | 'image'; id: string } | null>(null)
  const [lightbox, setLightbox] = useState<string | null>(null)
  // Se está arrastrando algo encima (para marcar el tablero como sitio donde soltarlo).
  const [dropping, setDropping] = useState(false)
  // La primera vez que se abre la partida en este navegador, la vista se centra en la acción.
  const needsFit = useRef(!localStorage.getItem(viewKey))
  // Toda la vista pasa por aquí para no salirse de los límites del tablero.
  const setView = (next: View | ((v: View) => View)) =>
    setViewRaw((v) => {
      const n = typeof next === 'function' ? next(v) : next
      const r = viewport.current?.getBoundingClientRect()
      return r ? clampView(n, r.width, r.height) : n
    })
  useEffect(() => {
    if (needsFit.current && (tokens.length || images.length)) {
      needsFit.current = false
      fit()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokens.length, images.length])
  const pan = useRef<{ sx: number; sy: number; vx: number; vy: number; moved: boolean } | null>(null)
  // Una vista guardada de antes de los límites puede estar fuera: se recoloca al abrir.
  useEffect(() => {
    setView((v) => v)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem(viewKey, JSON.stringify(view)), 400)
    return () => clearTimeout(t)
  }, [view, viewKey])

  const toWorld = (cx: number, cy: number) => {
    const r = viewport.current!.getBoundingClientRect()
    return { x: (cx - r.left - view.x) / view.z, y: (cy - r.top - view.y) / view.z }
  }

  apiRef.current = {
    center() {
      const r = viewport.current?.getBoundingClientRect()
      if (!r) return { x: 300, y: 300 }
      return { x: (r.width / 2 - view.x) / view.z, y: (r.height / 2 - view.y) / view.z }
    },
    focus(x, y) {
      const r = viewport.current?.getBoundingClientRect()
      if (r) setView((v) => ({ ...v, x: r.width / 2 - x * v.z, y: r.height / 2 - y * v.z }))
    },
    fit,
    editMap(id) {
      const saved = id ? maps.find((m) => m.id === id) : undefined
      const m = saved ? { w: saved.w, h: saved.h, ground: saved.ground, deco: saved.deco } : blankMap()
      setDraft({ id: saved?.id ?? null, name: saved?.name ?? '', map: m })
      setSelected(null)
      const g = board.gridSize || 70
      fitBox(0, 0, m.w * g, m.h * g)
    },
  }

  /** Centra la vista en «donde está la acción»: el recuadro que abarca todas las fichas e imágenes. */
  function fit() {
    const r = viewport.current?.getBoundingClientRect()
    if (!r) return
    const g = board.gridSize || 70
    const boxes = [
      ...tokens.map((t) => [t.x, t.y, t.x + g * t.size, t.y + g * t.size + 24]),
      ...images.map((i) => [i.x, i.y, i.x + i.w, i.y + i.h]),
      ...(tileMap && !isEmptyMap(tileMap) ? [[0, 0, tileMap.w * g, tileMap.h * g]] : []),
    ]
    if (!boxes.length) {
      setView({ x: r.width / 2 - 600, y: r.height / 2 - 400, z: 1 })
      return
    }
    fitBox(Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3])))
  }

  function fitBox(x1: number, y1: number, x2: number, y2: number) {
    const r = viewport.current?.getBoundingClientRect()
    if (!r) return
    const pad = 80
    const z = Math.min(1.4, Math.max(MIN_Z, Math.min((r.width - pad * 2) / (x2 - x1 || 1), (r.height - pad * 2) / (y2 - y1 || 1))))
    setView({ z, x: r.width / 2 - ((x1 + x2) / 2) * z, y: r.height / 2 - ((y1 + y2) / 2) * z })
  }

  function zoomCenter(factor: number) {
    const r = viewport.current!.getBoundingClientRect()
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor)
  }

  // ---------- Mover y ampliar la vista ----------
  function onPointerDown(e: RPointerEvent) {
    // Pintando el mapa, el clic derecho mueve la vista (el izquierdo pinta).
    if (!(e.target as HTMLElement).dataset.pan && !(draft && e.button === 2)) return
    viewport.current!.setPointerCapture(e.pointerId)
    pan.current = { sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false }
  }
  function onPointerMove(e: RPointerEvent) {
    const p = pan.current
    if (!p) return
    const dx = e.clientX - p.sx
    const dy = e.clientY - p.sy
    if (Math.abs(dx) + Math.abs(dy) > 3) p.moved = true
    setView((v) => ({ ...v, x: p.vx + dx, y: p.vy + dy }))
  }
  function onPointerUp() {
    if (pan.current && !pan.current.moved) setSelected(null)
    pan.current = null
  }
  function zoomAt(cx: number, cy: number, factor: number) {
    const r = viewport.current!.getBoundingClientRect()
    setView((v) => {
      const z = Math.min(MAX_Z, Math.max(MIN_Z, v.z * factor))
      const px = cx - r.left
      const py = cy - r.top
      return { z, x: px - ((px - v.x) / v.z) * z, y: py - ((py - v.y) / v.z) * z }
    })
  }

  // ---------- Señales (doble clic) ----------
  const [activePings, setActivePings] = useState<{ key: string; x: number; y: number; color: string; name: string }[]>([])
  const pingSeen = useRef<Map<string, number> | null>(null)
  useEffect(() => {
    const first = !pingSeen.current
    if (first) pingSeen.current = new Map()
    for (const p of pings) {
      const at = p.at?.toMillis()
      if (!at) continue
      const prev = pingSeen.current!.get(p.id)
      pingSeen.current!.set(p.id, at)
      if (first || prev === at) continue
      const key = `${p.id}-${at}`
      setActivePings((list) => [...list, { key, x: p.x, y: p.y, color: p.color, name: p.name }])
      setTimeout(() => setActivePings((list) => list.filter((x) => x.key !== key)), 2600)
    }
  }, [pings])

  // ---------- Fondo ----------
  const bg = backgroundById(board.background)
  const g = board.gridSize || 70
  // La cuadrícula empieza en un múltiplo exacto de la casilla para coincidir con donde encajan las fichas.
  const gridOff = Math.ceil(4096 / g) * g
  const current = combat.active ? combat.order[combat.turn]?.tokenId : undefined
  const initiative = useMemo(() => new Map(combat.active ? combat.order.map((s) => [s.tokenId, s.initiative]) : []), [combat])

  const selectedToken = selected?.kind === 'token' ? tokens.find((t) => t.id === selected.id) : undefined
  const selectedImage = selected?.kind === 'image' ? images.find((i) => i.id === selected.id) : undefined
  const imageShown = Boolean(selectedImage && isShown(board, 'image', selectedImage.id))

  // En combate, el escudo de quien se defiende (o está protegido) se ve en su ficha, para todos.
  const shields = useMemo(() => {
    const m = new Map<string, number>()
    if (!combat.active) return m
    for (const [id, d] of Object.entries(combat.defended ?? {})) if (d.round === combat.round) m.set(id, d.value)
    for (const g of combat.guards ?? []) m.set(g.target, (m.get(g.target) ?? 0) + g.value)
    return m
  }, [combat])

  return (
    <div
      ref={viewport}
      className={`board ${combat.active ? 'in-combat' : ''}`}
      data-pan="1"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onWheel={(e) => zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.12 : 1 / 1.12)}
      onDoubleClick={(e) => {
        if (!(e.target as HTMLElement).dataset.pan) return
        const w = toWorld(e.clientX, e.clientY)
        act.ping(w.x, w.y)
      }}
      onDragOver={(e) => {
        // Archivos del ordenador, solo el máster; lo demás (fichas, imágenes de la biblioteca), todos.
        if (draft || !isBoardDrag(e) || (!isGM && !e.dataTransfer.types.includes('application/x-roly'))) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        if (!dropping) setDropping(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false)
      }}
      onDrop={(e) => {
        setDropping(false)
        if (draft) return
        e.preventDefault()
        const at = toWorld(e.clientX, e.clientY)
        const thing = readDrag(e)
        if (thing) onDropThing(thing, at)
        else if (isGM && e.dataTransfer.files.length) onDropFiles([...e.dataTransfer.files], at)
      }}
    >
      {dropping && <div className="drop-hint">Suéltalo donde quieras ponerlo</div>}
      <div className="world" data-pan="1" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }}>
        <div className="bg-tiles" data-pan="1" style={{ background: bg.color }} />
        {board.background === 'custom' && customBackground && <img className="bg-custom" data-pan="1" src={customBackground} alt="" draggable={false} />}
        {draft ? <MapLayer map={draft.map} cell={g} /> : tileMap && <MapLayer map={tileMap} cell={g} />}
        {board.grid && <div className={`grid-lines ${bg.light && board.background !== 'custom' ? 'on-light' : ''}`} style={{ ['--gl' as string]: `${Math.max(1, 1 / view.z).toFixed(2)}px`, backgroundSize: `${g}px ${g}px`, left: -gridOff, top: -gridOff, width: gridOff * 3, height: gridOff * 3 }} />}

        {!draft && images.map((img) => (
          <ImageView
            key={img.id}
            img={img}
            z={view.z}
            editable={isGM}
            selected={selected?.kind === 'image' && selected.id === img.id}
            onSelect={() => (isGM ? setSelected({ kind: 'image', id: img.id }) : setLightbox(img.src))}
          />
        ))}

        {!draft && tokens.map((t) => (
          <TokenView
            key={t.id}
            t={t}
            z={view.z}
            grid={board.grid ? g : 0}
            cell={g}
            current={t.id === current}
            initiative={initiative.get(t.id)}
            shield={shields.get(t.id)}
            selected={selected?.kind === 'token' && selected.id === t.id}
            onSelect={() => setSelected({ kind: 'token', id: t.id })}
          />
        ))}

        {activePings.map((p) => (
          <div key={p.key} className="ping" style={{ left: p.x, top: p.y, ['--c' as string]: p.color }}>
            <span className="ping-ring" />
            <span className="ping-ring delay" />
            <span className="ping-name">{p.name}</span>
          </div>
        ))}
      </div>

      {selectedToken && (
        <TokenPopover
          t={selectedToken}
          left={selectedToken.x * view.z + view.x + g * selectedToken.size * view.z + 12}
          top={selectedToken.y * view.z + view.y}
          tokenLeft={selectedToken.x * view.z + view.x}
          onClose={() => setSelected(null)}
          onOpenSheet={onOpenSheet}
          onOpenEntry={onOpenEntry}
        />
      )}
      {selectedImage && isGM && (
        <div className="image-tools" style={{ left: selectedImage.x * view.z + view.x, top: selectedImage.y * view.z + view.y - 44 }}>
          <button className={`btn small ${imageShown ? 'active' : ''}`} onClick={() => showToAll(act, imageShown ? null : { kind: 'image', id: selectedImage.id })}>
            {imageShown ? 'Dejar de mostrar a todos' : 'Mostrar a todos en grande'}
          </button>
          <button
            className={`btn small ${selectedImage.hidden ? 'active' : ''}`}
            onClick={() => act.patchImage(selectedImage.id, { hidden: !selectedImage.hidden })}
            title={selectedImage.hidden ? 'Ahora solo la ves tú. Pulsa para que la vean todos en el tablero' : 'Quitarla de la vista de los jugadores sin borrarla'}
          >
            <Icon name={selectedImage.hidden ? 'eyeball' : 'sight-disabled'} /> {selectedImage.hidden ? 'Enseñar a los jugadores' : 'Ocultar a los jugadores'}
          </button>
          <button
            className="btn small danger-soft"
            onClick={() => {
              setSelected(null)
              if (imageShown) showToAll(act, null)
              act.removeImage(selectedImage.id)
            }}
          >
            <Icon name="trash-can" /> Quitar del tablero
          </button>
        </div>
      )}

      {draft && isGM && <MapEditor draft={draft} setDraft={setDraft} view={view} cell={g} onClose={() => setDraft(null)} />}

      <div className="zoom-controls">
        <button className="btn icon" onClick={() => zoomCenter(1.25)} title="Acercar">
          +
        </button>
        <button className="btn icon" onClick={() => zoomCenter(0.8)} title="Alejar">
          −
        </button>
        <button className="btn icon" onClick={fit} title="Centrar en la acción (todas las fichas e imágenes)">
          <Icon name="compass" size={20} />
        </button>
      </div>
      <p className="board-hint" title="Arrastra para moverte · rueda para acercar · doble clic para señalar">
        ?
      </p>

      {lightbox && (
        <div className="lightbox" onClick={() => setLightbox(null)}>
          <img src={lightbox} alt="" />
        </div>
      )}
    </div>
  )
}

/** Arrastre con el ratón en coordenadas del tablero. Llama a onMove a ratos y a onEnd al soltar. */
function useDrag(z: number, onMove: (dx: number, dy: number) => void, onEnd: (dx: number, dy: number, moved: boolean) => void) {
  const st = useRef<{ sx: number; sy: number; moved: boolean } | null>(null)
  return {
    onPointerDown(e: RPointerEvent) {
      e.stopPropagation()
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      st.current = { sx: e.clientX, sy: e.clientY, moved: false }
    },
    onPointerMove(e: RPointerEvent) {
      const s = st.current
      if (!s) return
      const dx = (e.clientX - s.sx) / z
      const dy = (e.clientY - s.sy) / z
      if (Math.abs(dx) + Math.abs(dy) > 3 / z) s.moved = true
      if (s.moved) onMove(dx, dy)
    },
    onPointerUp(e: RPointerEvent) {
      const s = st.current
      st.current = null
      if (s) onEnd((e.clientX - s.sx) / z, (e.clientY - s.sy) / z, s.moved)
    },
    onDoubleClick(e: React.MouseEvent) {
      e.stopPropagation()
    },
  }
}

function TokenView({ t, z, grid, cell, current, initiative, shield, selected, onSelect }: { t: Token; z: number; grid: number; cell: number; current: boolean; initiative?: number; shield?: number; selected: boolean; onSelect: () => void }) {
  const state = useCampaign()
  const { characters, uid, isGM, act } = state
  const look = tokenLook(t, state)
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null)
  const lastSent = useRef(0)
  // Dónde estaba al cogerla. Mientras se arrastra, su posición guardada va cambiando (los demás la
  // ven moverse), así que el desplazamiento se suma siempre a este punto fijo y no a t.x / t.y.
  const origin = useRef<{ x: number; y: number } | null>(null)
  const canMove = isGM || (t.ownerId === uid && t.kind === 'pc')
  const { hp, hpMax } = tokenHp(t, characters)
  const size = cell * (t.size || 1)
  const down = hp !== null && hp <= 0
  const conds = tokenConditions(t, characters)
  const dead = t.kind === 'pc' && Boolean(characters.find((c) => c.id === t.refId)?.death?.dead)
  const snap = (v: number) => (grid ? Math.round(v / grid) * grid : Math.round(v))

  const handlers = useDrag(
    z,
    (dx, dy) => {
      if (!canMove) return
      if (!origin.current) origin.current = { x: t.x, y: t.y }
      const p = { x: origin.current.x + dx, y: origin.current.y + dy }
      setDrag(p)
      // Mientras se arrastra, los demás lo ven moverse (sin saturar la base de datos).
      if (Date.now() - lastSent.current > 180) {
        lastSent.current = Date.now()
        act.patchToken(t.id, p)
      }
    },
    (dx, dy, moved) => {
      const from = origin.current ?? { x: t.x, y: t.y }
      origin.current = null
      if (!moved || !canMove) {
        onSelect()
        setDrag(null)
        return
      }
      const p = { x: snap(from.x + dx), y: snap(from.y + dy) }
      setDrag(p)
      act.patchToken(t.id, p).finally(() => setTimeout(() => setDrag(null), 400))
    },
  )

  const pos = drag ?? t
  return (
    <div
      className={`token ${current ? 'current' : ''} ${selected ? 'selected' : ''} ${down ? 'down' : ''} ${dead ? 'dead' : ''} ${canMove ? 'movable' : ''} ${drag ? 'dragging' : ''}`}
      style={{ left: pos.x, top: pos.y, width: size, height: size, ['--c' as string]: look.color }}
      {...handlers}
    >
      <Portrait src={tokenImage(t, characters)} name={look.name} round size="md" />
      {initiative !== undefined && <span className="token-init">{initiative}</span>}
      {shield !== undefined && (
        <span className="token-shield" title={`Se defiende: ${shield}`}>
          🛡{shield}
        </span>
      )}
      {conds.length > 0 && (
        <span className="token-conds">
          {conds.map((c) => (
            <span key={c.id} title={conditionTitle(c)}>
              {c.icon}
            </span>
          ))}
        </span>
      )}
      <div className="token-label">
        <span>{look.name}</span>
        {canSeeHp(t, isGM) && <HpBar hp={hp} hpMax={hpMax} small />}
      </div>
    </div>
  )
}

function ImageView({ img, z, editable, selected, onSelect }: { img: BoardImage; z: number; editable: boolean; selected: boolean; onSelect: () => void }) {
  const { act } = useCampaign()
  const [local, setLocal] = useState<BoardImage | null>(null)
  const move = useDrag(
    z,
    (dx, dy) => editable && setLocal({ ...img, x: img.x + dx, y: img.y + dy }),
    (dx, dy, moved) => {
      if (!moved || !editable) return onSelect()
      act.patchImage(img.id, { x: Math.round(img.x + dx), y: Math.round(img.y + dy) }).finally(() => setLocal(null))
    },
  )
  const resize = useDrag(
    z,
    (dx) => {
      const w = Math.max(60, img.w + dx)
      setLocal({ ...img, w, h: (w * img.h) / img.w })
    },
    (dx) => {
      const w = Math.max(60, Math.round(img.w + dx))
      act.patchImage(img.id, { w, h: Math.round((w * img.h) / img.w) }).finally(() => setLocal(null))
    },
  )
  const v = local ?? img
  return (
    <div className={`board-image ${selected ? 'selected' : ''} ${editable ? 'movable' : ''} ${img.hidden ? 'hidden-img' : ''}`} style={{ left: v.x, top: v.y, width: v.w, height: v.h }} {...move}>
      <img src={img.src} alt="" draggable={false} />
      {img.hidden && <span className="badge hidden-badge">Oculta a los jugadores</span>}
      {selected && editable && <span className="resize-handle" {...resize} />}
    </div>
  )
}

function TokenPopover({ t, left, top, tokenLeft, onClose, onOpenSheet, onOpenEntry }: { t: Token; left: number; top: number; tokenLeft: number; onClose: () => void; onOpenSheet: (id: string) => void; onOpenEntry: (id: string) => void }) {
  const state = useCampaign()
  // Que nunca se salga del tablero: si no cabe a la derecha de la ficha, va a su izquierda; y se sube si no cabe abajo.
  const box = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left, top })
  useLayoutEffect(() => {
    const el = box.current
    const parent = el?.offsetParent as HTMLElement | null
    if (!el || !parent) return
    const w = el.offsetWidth
    const h = el.offsetHeight
    const pw = parent.clientWidth
    const ph = parent.clientHeight
    let l = left
    if (l + w > pw - 10) l = tokenLeft - w - 12
    l = Math.max(10, Math.min(l, pw - w - 10))
    const tp = Math.max(10, Math.min(top, ph - h - 10))
    if (l !== pos.left || tp !== pos.top) setPos({ left: l, top: tp })
  })
  const { characters, uid, isGM, combat, act } = state
  const look = tokenLook(t, state)
  const [amount, setAmount] = useState(1)
  const { hp, hpMax } = tokenHp(t, characters)
  const pc = t.kind === 'pc' ? characters.find((c) => c.id === t.refId) : undefined
  const canHp = isGM || (pc && pc.ownerId === uid)

  function setHp(v: number) {
    const max = hpMax ?? v
    const next = Math.max(0, Math.min(max, v))
    // Si vuelve a tener vida, se olvidan sus tiradas contra la muerte.
    if (t.kind === 'pc') act.saveCharacter(t.refId, { hp: next, ...(next > 0 ? { death: null } : {}) })
    else act.patchToken(t.id, { hp: next })
  }

  async function remove() {
    onClose()
    if (combat.order.some((s) => s.tokenId === t.id)) {
      const idx = combat.order.findIndex((s) => s.tokenId === t.id)
      const order = combat.order.filter((s) => s.tokenId !== t.id)
      const turn = idx < combat.turn ? combat.turn - 1 : Math.min(combat.turn, Math.max(0, order.length - 1))
      await act.saveCombat({ ...combat, order, turn, active: combat.active && order.length > 0 })
    }
    await act.removeToken(t.id)
  }

  return (
    <div ref={box} className="popover token-popover" style={pos} onPointerDown={(e) => e.stopPropagation()}>
      <header className="row">
        <strong>{look.name}</strong>
        <span className="spacer" />
        {t.kind === 'pc' && <span className="owner-dot" style={{ background: look.color }} title="Color del personaje" />}
        <button className="btn icon ghost" onClick={onClose} aria-label="Cerrar">
          ✕
        </button>
      </header>
      {hp !== null && canSeeHp(t, isGM) && (
        <div className="pop-hp">
          <div className="row">
            <span>❤ {hp} / {hpMax}</span>
          </div>
          <HpBar hp={hp} hpMax={hpMax} />
        </div>
      )}
      {canHp && (
        <>
          {hp === null && t.kind !== 'pc' && (
            <button className="btn small" onClick={() => act.patchToken(t.id, { hp: 10, hpMax: 10 })}>
              Darle vida
            </button>
          )}
          {hp !== null && (
            <div className="dmg-row">
              <NumInput min={1} value={amount} onChange={setAmount} aria-label="Cantidad" />
              <button className="btn small danger-fill" onClick={() => setHp(hp - amount)}>
                🗡 Daño
              </button>
              <button className="btn small heal-fill" onClick={() => setHp(hp + amount)}>
                ✚ Curar
              </button>
            </div>
          )}
          {isGM && t.kind !== 'pc' && hp !== null && (
            <label className="check small-check" title="Por defecto, la vida de PNJ y enemigos es secreta">
              <input type="checkbox" checked={Boolean(t.showHp)} onChange={(e) => act.patchToken(t.id, { showHp: e.target.checked })} />
              Los jugadores ven su vida
            </label>
          )}
          {isGM && t.kind !== 'pc' && hp !== null && (
            <label className="row tight hint">
              Vida máxima
              <Stepper value={hpMax ?? 0} min={1} title="vida máxima" onChange={(v) => act.patchToken(t.id, { hpMax: v, hp: Math.min(hp, v) })} />
            </label>
          )}
        </>
      )}
      {isGM && <ConditionEditor token={t} />}
      {!isGM && tokenConditions(t, characters).length > 0 && (
        <p className="hint">{tokenConditions(t, characters).map(conditionTitle).join(' · ')}</p>
      )}
      {isGM && (
        <label className="row tight hint">
          Tamaño
          <Stepper value={t.size || 1} min={1} title="tamaño" onChange={(size) => act.patchToken(t.id, { size: Math.min(6, size) })} />
        </label>
      )}
      <div className="row wrap">
        {t.kind === 'pc' && (
          <button className="btn small" onClick={() => onOpenSheet(t.refId)}>
            Ver ficha
          </button>
        )}
        {t.kind === 'npc' && (
          <button className="btn small" onClick={() => onOpenEntry(t.refId)}>
            Ver personaje
          </button>
        )}
        {isGM && (
          <button className="btn small danger-soft" onClick={remove}>
            <Icon name="trash-can" /> Quitar del tablero
          </button>
        )}
      </div>
    </div>
  )
}
