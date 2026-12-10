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
import type { Character, Entry, Foe } from '../lib/types'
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

/** Lo que las secciones del panel lateral necesitan de la mesa. */
export interface TableOutlet {
  /** Abre el editor: el id del personaje, o «nuevo». */
  editCharacter: (id: string) => void
  /** Abre la ventana de «nuevo personaje» (de cero o de tu biblioteca). */
  newCharacter: () => void
  place: (c: Character) => void
  placeFoe: (f: Foe) => void
  /** Pone un PNJ en el tablero. Al aparecer, los jugadores ya pueden verlo en el compendio. */
  placeEntry: (e: Entry) => void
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
  const { campaign, isGM, uid, tokens, board, rolls, rollsLoading, act } = state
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

  // La sección de texto «Inventario» de las partidas antiguas ahora es una lista de objetos.
  useEffect(() => {
    if (isGM && campaign.sectionDefs.some((d) => d.name.trim().toLowerCase() === 'inventario'))
      act.updateCampaign({ sectionDefs: campaign.sectionDefs.filter((d) => d.name.trim().toLowerCase() !== 'inventario') })
  }, [isGM, campaign.sectionDefs, act])

  function place(c: Character) {
    const p = api.current?.center() ?? { x: 300, y: 300 }
    act.addToken({ kind: 'pc', refId: c.id, ownerId: c.ownerId, name: c.name, image: '', color: characterColor(c), x: Math.round(p.x - 35), y: Math.round(p.y - 35), size: 1, hp: null, hpMax: null })
  }

  function placeFoe(f: Foe) {
    const p = api.current?.center() ?? { x: 300, y: 300 }
    const half = ((board.gridSize || 70) * (f.size || 1)) / 2
    act.addToken(foeToken(f, tokens, p.x - half, p.y - half))
  }

  function placeEntry(e: Entry) {
    const p = api.current?.center() ?? { x: 300, y: 300 }
    const half = (board.gridSize || 70) / 2
    act.addToken({ kind: 'npc', refId: e.id, ownerId: '', name: e.name, image: e.image, color: '#c8553d', x: Math.round(p.x - half), y: Math.round(p.y - half), size: 1, hp: 10, hpMax: 10 })
    setEntryRevealed(act, e, true)
  }

  const outlet: TableOutlet = { editCharacter: setEditor, newCharacter: () => setChooser(true), place, placeFoe, placeEntry }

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
        <Board apiRef={api} onOpenSheet={(id) => nav(`${base}/personajes/${id}`)} onOpenEntry={(id) => nav(`${base}/pnj/${id}`)} />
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
