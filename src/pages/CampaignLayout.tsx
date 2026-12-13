import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom'
import { Board, type BoardApi } from '../components/Board'
import { BoardToolbar } from '../components/BoardToolbar'
import { CharacterEditor } from '../components/CharacterEditor'
import { CombatBar } from '../components/Combat'
import { ChatDock } from '../components/ChatDock'
import { DiceBar } from '../components/DiceDock'
import { DiceStage, useDiceAnimation } from '../components/DiceStage'
import { NavRail } from '../components/NavRail'
import { Spotlight } from '../components/Spotlight'
import { useAuth } from '../lib/auth'
import { CampaignContext, characterColor, foeToken, setEntryRevealed, sameData, seesAll, shownSheet, useCampaign, type CampaignState } from '../lib/campaign'
import { maxHpOf } from '../lib/items'
import { resolveRules } from '../lib/rules'
import { useCampaignData } from '../lib/useCampaignData'
import type { DragThing } from '../lib/dnd'
import { imageToDataUrl } from '../lib/image'
import type { Character, Entry, Foe, Picture } from '../lib/types'
import { NewCharacterChooser } from './Characters'

/** Carga la partida desde Firestore y monta la mesa. */
export function CampaignLayout() {
  const { cid = '' } = useParams()
  const { user, name } = useAuth()
  const { state, loading, error, campaign } = useCampaignData(cid, user!.uid, name)

  if (loading) return <div className="center-screen">Cargando partida…</div>
  if (!state)
    return (
      <div className="center-screen">
        <div className="card login">
          <h2>No puedes ver esta partida</h2>
          <p className="hint">{error === 'permission-denied' || campaign ? 'No eres miembro, o el máster te ha quitado.' : 'Esta partida no existe.'}</p>
          <Link className="btn" to="/">
            Volver
          </Link>
        </div>
      </div>
    )
  return <Table state={state} />
}

/** La mesa: tablero en el centro, secciones y fichas a la izquierda, dados a la derecha. */
export function Table({ state }: { state: CampaignState }) {
  return (
    <CampaignContext.Provider value={state}>
      <TableInner />
    </CampaignContext.Provider>
  )
}

/** Un punto del tablero: donde se ha soltado algo (sin él, el centro de lo que se ve). */
type Point = { x: number; y: number }

/** Lo que las secciones del panel lateral necesitan de la mesa. */
export interface TableOutlet {
  /** Abre el editor: el id del personaje, o «nuevo». */
  editCharacter: (id: string) => void
  /** Abre la ventana de «nuevo personaje» (de cero o de tu biblioteca). */
  newCharacter: () => void
  place: (c: Character, at?: Point) => void
  placeFoe: (f: Foe, at?: Point) => void
  /** Pone un PNJ en el tablero. Al aparecer, los jugadores ya pueden verlo en el compendio. */
  placeEntry: (e: Entry, at?: Point) => void
  /** Pone en el tablero una copia de una imagen de la biblioteca del máster. */
  placePicture: (p: Picture, at?: Point) => void
}

/**
 * Mantiene al día dos cosas de los personajes que uno puede editar (los suyos; el máster, todos):
 * · la vida máxima, si hay reglas (200 + Constitución × 10), por si se cambió la ficha o es antiguo;
 * · la copia de lo revelado (`shown`), que es lo único que leen los demás.
 */
function useCharacterSync() {
  const { campaign, characters, sheets, uid, isGM, act } = useCampaign()
  const sent = useRef<Record<string, string>>({})
  useEffect(() => {
    const rules = resolveRules(campaign)
    for (const c of characters) {
      const sheet = sheets[c.id]
      if (!sheet || !seesAll(c, uid, isGM)) continue
      const patch: { shown?: ReturnType<typeof shownSheet>; hp?: number; hpMax?: number } = {}
      const shown = shownSheet(c.show, sheet)
      if (!sameData(shown, c.shown)) patch.shown = shown
      if (rules.enabled) {
        const max = maxHpOf(rules, sheet)
        if (max !== c.hpMax) {
          patch.hpMax = max
          patch.hp = c.hp >= c.hpMax ? max : Math.min(c.hp, max)
        }
      }
      if (!Object.keys(patch).length) {
        delete sent.current[c.id] // ya está al día
        continue
      }
      const key = JSON.stringify(patch)
      if (sent.current[c.id] === key) continue // ya enviado, esperando a que llegue
      sent.current[c.id] = key
      act.saveCharacter(c.id, patch).catch(() => delete sent.current[c.id])
    }
  }, [campaign, characters, sheets, uid, isGM, act])
}

function TableInner() {
  const state = useCampaign()
  const { campaign, isGM, uid, tokens, board, rolls, rollsLoading, characters, foes, entries, pictures, act } = state
  useCharacterSync()
  const [editor, setEditor] = useState<string | null>(null) // 'nuevo' o el id
  const [chooser, setChooser] = useState(false)
  const [dockOpen, setDockOpen] = useState(() => localStorage.getItem('roly.chat') !== 'cerrado')
  const api = useRef<BoardApi | null>(null)
  const nav = useNavigate()
  const location = useLocation()
  const { rolling, toast } = useDiceAnimation(rolls, rollsLoading, state)
  const base = `/p/${campaign.id}`
  // Lo que hay abierto en el panel de la izquierda: «personajes/abc», «regiones»... o nada.
  const sub = location.pathname.slice(base.length).replace(/^\/+|\/+$/g, '')
  const section = sub.split('/')[0]

  // Las imágenes del tablero de antes no tenían «hidden»: sin él, los jugadores ya no las verían.
  useEffect(() => {
    if (isGM) for (const img of state.images) if (img.hidden === undefined) act.patchImage(img.id, { hidden: false })
  }, [isGM, state.images, act])

  // La sección de texto «Inventario» de las partidas antiguas ahora es una lista de objetos.
  useEffect(() => {
    if (isGM && campaign.sectionDefs.some((d) => d.name.trim().toLowerCase() === 'inventario'))
      act.updateCampaign({ sectionDefs: campaign.sectionDefs.filter((d) => d.name.trim().toLowerCase() !== 'inventario') })
  }, [isGM, campaign.sectionDefs, act])

  /** La esquina de una ficha de `size` casillas centrada en `at` (o en el centro de la vista), encajada en la cuadrícula. */
  function corner(at: Point | undefined, size = 1): Point {
    const c = at ?? api.current?.center() ?? { x: 300, y: 300 }
    const cell = board.gridSize || 70
    const half = (cell * size) / 2
    const fit = (v: number) => (board.grid ? Math.round(v / cell) * cell : Math.round(v))
    return { x: fit(c.x - half), y: fit(c.y - half) }
  }

  function place(c: Character, at?: Point) {
    const p = corner(at)
    // Si ya está en el tablero, se mueve ahí en vez de ponerlo dos veces.
    const existing = tokens.find((t) => t.kind === 'pc' && t.refId === c.id)
    if (existing) {
      if (at && (isGM || existing.ownerId === uid)) act.patchToken(existing.id, p)
      return
    }
    act.addToken({ kind: 'pc', refId: c.id, ownerId: c.ownerId, name: c.name, image: '', color: characterColor(c), ...p, size: 1, hp: null, hpMax: null })
  }

  function placeFoe(f: Foe, at?: Point) {
    const p = corner(at, f.size || 1)
    act.addToken(foeToken(f, tokens, p.x, p.y))
  }

  function placeEntry(e: Entry, at?: Point) {
    act.addToken({ kind: 'npc', refId: e.id, ownerId: '', name: e.name, image: e.image, color: '#c8553d', ...corner(at), size: 1, hp: 10, hpMax: 10 })
    setEntryRevealed(act, e, true)
  }

  function addPicture(src: string, width: number, height: number, at?: Point) {
    const c = at ?? api.current?.center() ?? { x: 300, y: 300 }
    const w = Math.min(520, width)
    const h = Math.round((w * height) / width)
    return act.addImage({ src, x: Math.round(c.x - w / 2), y: Math.round(c.y - h / 2), w, h })
  }
  const placePicture = (p: Picture, at?: Point) => addPicture(p.src, p.w, p.h, at)

  /** Algo arrastrado desde el panel de la izquierda y soltado en el tablero. */
  function dropThing(thing: DragThing, at: Point) {
    if (thing.kind === 'pc') {
      const c = characters.find((x) => x.id === thing.id)
      if (c && (isGM || c.ownerId === uid)) place(c, at)
      return
    }
    if (!isGM) return
    if (thing.kind === 'foe') {
      const f = foes.find((x) => x.id === thing.id)
      if (f) placeFoe(f, at)
    } else if (thing.kind === 'npc') {
      const e = entries.find((x) => x.id === thing.id)
      if (e) placeEntry(e, at)
    } else if (thing.kind === 'picture') {
      const p = pictures.find((x) => x.id === thing.id)
      if (p) placePicture(p, at)
    }
  }

  /** Imágenes soltadas desde el ordenador (solo el máster): van al tablero, una al lado de otra. */
  async function dropFiles(files: File[], at: Point) {
    if (!isGM) return
    let x = at.x
    for (const f of files.filter((f) => f.type.startsWith('image/'))) {
      try {
        const img = await imageToDataUrl(f, 1400)
        await addPicture(img.src, img.width, img.height, { x, y: at.y })
        x += Math.min(520, img.width) + 30
      } catch (e) {
        console.warn('No se ha podido poner la imagen', e)
      }
    }
  }

  const outlet: TableOutlet = { editCharacter: setEditor, newCharacter: () => setChooser(true), place, placeFoe, placeEntry, placePicture }

  return (
    <div className={`table ${dockOpen ? 'dock-open' : 'dock-closed'} ${isGM ? 'is-gm' : ''} ${sub ? 'side-open' : ''}`}>
      <NavRail sub={sub} onNewCharacter={() => setChooser(true)} />

      <aside className={`side side-${section || 'none'}`} aria-hidden={!sub}>
        {sub && (
          <>
            <button className="btn icon panel-close" onClick={() => nav(base)} aria-label="Cerrar panel" title="Cerrar">
              ✕
            </button>
            <div className="side-inner" key={section}>
              <Outlet context={outlet} />
            </div>
          </>
        )}
      </aside>

      <main className={`table-main ${state.combat.active ? 'in-combat' : ''}`}>
        <Board apiRef={api} onOpenSheet={(id) => nav(`${base}/personajes/${id}`)} onOpenEntry={(id) => nav(`${base}/pnj/${id}`)} onDropThing={dropThing} onDropFiles={dropFiles} />
        {isGM && <BoardToolbar api={api} />}
        <CombatBar
          onOpenToken={(tokenId) => {
            const t = tokens.find((x) => x.id === tokenId)
            if (t) api.current?.focus(t.x + 35, t.y + 35)
          }}
        />
        <DiceStage toast={toast} />
        <DiceBar />
      </main>

      <ChatDock
        rolling={rolling}
        open={dockOpen}
        onToggle={() => {
          localStorage.setItem('roly.chat', dockOpen ? 'cerrado' : 'abierto')
          setDockOpen(!dockOpen)
        }}
      />

      <Spotlight />

      {chooser && (
        <NewCharacterChooser
          onClose={() => setChooser(false)}
          onScratch={() => {
            setChooser(false)
            setEditor('nuevo')
          }}
          onImported={(id, data) => {
            setChooser(false)
            nav(`${base}/personajes/${id}`)
            place({ id, ownerId: uid, ...data })
          }}
        />
      )}

      {editor && (
        <CharacterEditor
          id={editor === 'nuevo' ? null : editor}
          onClose={() => setEditor(null)}
          onSaved={(id, data) => {
            // Un personaje nuevo aparece en el tablero, en el centro de la vista, con su ficha abierta.
            if (editor === 'nuevo') {
              nav(`${base}/personajes/${id}`)
              place({ id, ownerId: uid, ...data })
            }
          }}
        />
      )}
    </div>
  )
}
