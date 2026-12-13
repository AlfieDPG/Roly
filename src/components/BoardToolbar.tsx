import { useState, type MutableRefObject } from 'react'
import { BACKGROUNDS, TOKEN_COLORS } from '../lib/boards'
import { characterColor, foeToken, setEntryRevealed, useCampaign, type EndSessionOptions } from '../lib/campaign'
import { dragToBoard } from '../lib/dnd'
import { pickImage } from '../lib/image'
import type { Token } from '../lib/types'
import type { BoardApi } from './Board'
import { CombatSetup } from './Combat'
import { MapThumb } from './MapPainter'
import { ColorChoice, Icon, Portrait } from './ui'

type Menu = 'background' | 'token' | 'session' | null

/** Herramientas del máster encima del tablero: fondo, cuadrícula, imágenes, fichas y combate. */
export function BoardToolbar({ api }: { api: MutableRefObject<BoardApi | null> }) {
  const { campaign, board, tileMap, maps, characters, entries, foes, tokens, combat, act } = useCampaign()
  const [menu, setMenu] = useState<Menu>(null)
  const [setup, setSetup] = useState(false)
  const [error, setError] = useState('')
  const [custom, setCustom] = useState({ name: '', color: TOKEN_COLORS[0] })

  const center = () => api.current?.center() ?? { x: 300, y: 300 }
  const cell = board.gridSize || 70
  const at = (i = 0) => {
    const c = center()
    const snap = (v: number) => Math.round(v / cell) * cell
    return { x: snap(c.x - cell / 2 + (i % 5) * cell), y: snap(c.y - cell / 2 + Math.floor(i / 5) * cell) }
  }
  const base = (t: Partial<Token>, i = 0): Omit<Token, 'id'> => ({
    kind: 'custom', refId: '', ownerId: '', name: '', image: '', color: TOKEN_COLORS[0], size: 1, hp: null, hpMax: null, ...at(i), ...t,
  })

  const missingPCs = characters.filter((c) => !tokens.some((t) => t.kind === 'pc' && t.refId === c.id))
  const npcs = entries.filter((e) => e.kind === 'npc').sort((a, b) => a.name.localeCompare(b.name, 'es'))

  async function run(fn: () => Promise<unknown>) {
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido')
    }
  }

  return (
    <div className="board-toolbar" onPointerDown={(e) => e.stopPropagation()}>
      <div className="toolbar-group">
        <button className={`btn small ${menu === 'background' ? 'active' : ''}`} onClick={() => setMenu(menu === 'background' ? null : 'background')}>
          <Icon name="forest-camp" /> Fondo
        </button>
        <label className="btn small toggle-btn" title="Cuadrícula">
          <input type="checkbox" checked={board.grid} onChange={(e) => act.updateBoard({ grid: e.target.checked })} />
          Cuadrícula
        </label>
        <button
          className="btn small"
          onClick={() =>
            run(async () => {
              const img = await pickImage(1400)
              if (!img) return
              const w = Math.min(520, img.width)
              const h = Math.round((w * img.height) / img.width)
              const c = center()
              await act.addImage({ src: img.src, x: Math.round(c.x - w / 2), y: Math.round(c.y - h / 2), w, h })
            })
          }
        >
          <Icon name="wooden-sign" /> Imagen
        </button>
        <button className={`btn small ${menu === 'token' ? 'active' : ''}`} onClick={() => setMenu(menu === 'token' ? null : 'token')}>
          <Icon name="meeple" /> Ficha
        </button>
      </div>
      <button className={`btn small combat-btn ${combat.active ? 'on' : ''}`} onClick={() => (combat.active ? null : setSetup(true))} disabled={combat.active}>
        <Icon name="crossed-swords" /> {combat.active ? 'En combate' : 'Combate'}
      </button>
      <button className={`btn small session-btn ${menu === 'session' ? 'active' : ''}`} onClick={() => setMenu(menu === 'session' ? null : 'session')} title="Terminar la sesión y preparar la siguiente">
        <Icon name="hourglass" /> Sesión {campaign.session?.n ?? 1}
      </button>
      {error && <span className="error">{error}</span>}

      {menu === 'session' && <SessionMenu onDone={() => setMenu(null)} />}

      {menu === 'background' && (
        <div className="popover toolbar-menu bg-menu">
          <div className="bg-grid">
            {BACKGROUNDS.map((b) => (
              <button key={b.id} className={`bg-choice ${board.background === b.id ? 'selected' : ''}`} onClick={() => act.updateBoard({ background: b.id })}>
                <span style={{ background: b.color }} />
                {b.name}
              </button>
            ))}
          </div>
          <div className="maps-head">
            <h4>Mapas dibujados</h4>
            <button
              className="btn small primary"
              onClick={() => {
                setMenu(null)
                api.current?.editMap(null)
              }}
            >
              <Icon name="paint-brush" /> Nuevo mapa
            </button>
          </div>
          {maps.length === 0 ? (
            <p className="hint">Dibuja mazmorras, bosques o pueblos sobre la cuadrícula. Se guardan aquí y los pones en el tablero cuando quieras.</p>
          ) : (
            <ul className="map-list">
              {maps.map((m) => {
                const placed = tileMap?.sourceId === m.id
                return (
                  <li key={m.id} className={placed ? 'placed' : ''}>
                    <MapThumb map={m} />
                    <span className="map-name">
                      {m.name}
                      {placed && <small>En el tablero</small>}
                    </span>
                    {placed ? (
                      <button className="btn small" onClick={() => run(() => act.saveMap(null))}>
                        Quitar
                      </button>
                    ) : (
                      <button className="btn small primary" onClick={() => run(() => act.saveMap({ w: m.w, h: m.h, ground: m.ground, deco: m.deco, sourceId: m.id, name: m.name }))}>
                        Poner
                      </button>
                    )}
                    <button
                      className="btn small"
                      onClick={() => {
                        setMenu(null)
                        api.current?.editMap(m.id)
                      }}
                    >
                      Editar
                    </button>
                    <button className="btn icon small ghost danger" title="Borrar de la biblioteca" onClick={() => confirm(`¿Borrar el mapa «${m.name}»?`) && run(() => act.deleteStoredMap(m.id))}>
                      ✕
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {tileMap && !maps.some((m) => m.id === tileMap.sourceId) && (
            <button className="btn small wide" onClick={() => run(() => act.saveMap(null))}>
              Quitar el mapa del tablero
            </button>
          )}
          <h4>Imagen de fondo</h4>
          <button
            className="btn small wide"
            onClick={() =>
              run(async () => {
                const img = await pickImage(2200)
                if (img) await act.setCustomBackground(img.src)
              })
            }
          >
            Subir un mapa propio
          </button>
          <label className="row tight hint">
            Tamaño de casilla
            <input type="range" min={40} max={140} step={5} value={cell} onChange={(e) => act.updateBoard({ gridSize: Number(e.target.value) })} />
          </label>
        </div>
      )}

      {menu === 'token' && (
        <div className="popover toolbar-menu token-menu">
          <p className="hint">Pulsa para ponerlo en el centro, o arrástralo al tablero para ponerlo justo ahí.</p>
          <h4>Personajes jugadores</h4>
          {missingPCs.length === 0 ? (
            <p className="hint">Todos están ya en el tablero.</p>
          ) : (
            <div className="row wrap">
              <button
                className="btn small primary"
                onClick={() => run(() => Promise.all(missingPCs.map((c, i) => act.addToken(base({ kind: 'pc', refId: c.id, ownerId: c.ownerId, name: c.name, color: characterColor(c) }, i)))))}
              >
                Todos ({missingPCs.length})
              </button>
              {missingPCs.map((c) => (
                <button key={c.id} className="btn small" {...dragToBoard({ kind: 'pc', id: c.id })} onClick={() => run(() => act.addToken(base({ kind: 'pc', refId: c.id, ownerId: c.ownerId, name: c.name, color: characterColor(c) })))}>
                  {c.name}
                </button>
              ))}
            </div>
          )}
          <h4>Enemigos preparados</h4>
          {foes.length === 0 ? (
            <p className="hint">Prepáralos en la sección «Enemigos» (con foto, vida y bono).</p>
          ) : (
            <div className="row wrap">
              {foes.map((f) => (
                <button
                  key={f.id}
                  className="btn small foe-chip"
                  {...dragToBoard({ kind: 'foe', id: f.id })}
                  onClick={() => {
                    const p = at()
                    run(() => act.addToken(foeToken(f, tokens, p.x, p.y)))
                  }}
                  title={`${f.hpMax} de vida · +${f.bonus}`}
                >
                  <Portrait src={f.image} name={f.name} size="xs" round /> {f.name}
                </button>
              ))}
            </div>
          )}
          <h4>Del compendio (PNJ)</h4>
          {npcs.length === 0 ? (
            <p className="hint">Aún no hay personajes en el compendio.</p>
          ) : (
            <select
              value=""
              onChange={(e) => {
                const n = npcs.find((x) => x.id === e.target.value)
                // Al aparecer en el tablero, los jugadores ya pueden verlo en el compendio.
                if (n) run(() => Promise.all([act.addToken(base({ kind: 'npc', refId: n.id, name: n.name, image: n.image, color: '#c8553d', hp: 10, hpMax: 10 })), setEntryRevealed(act, n, true)]))
              }}
            >
              <option value="">Elegir personaje…</option>
              {npcs.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                  {n.revealed ? '' : ' (oculto: se revelará)'}
                </option>
              ))}
            </select>
          )}
          <h4>Ficha suelta</h4>
          <form
            className="row wrap"
            onSubmit={(e) => {
              e.preventDefault()
              if (!custom.name.trim()) return
              run(() => act.addToken(base({ name: custom.name.trim(), color: custom.color, hp: 10, hpMax: 10 })))
              setCustom({ ...custom, name: '' })
            }}
          >
            <input value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} placeholder="Goblin, lobo, cofre…" />
            <ColorChoice value={custom.color} onChange={(color) => setCustom({ ...custom, color })} colors={TOKEN_COLORS} />
            <button className="btn small" disabled={!custom.name.trim()}>
              Añadir
            </button>
          </form>
        </div>
      )}

      {setup && <CombatSetup onClose={() => setSetup(false)} />}
    </div>
  )
}

const fmtDate = (ms: number) => new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })

/** Terminar la sesión: se vacía lo que se elija y empieza la siguiente. */
function SessionMenu({ onDone }: { onDone: () => void }) {
  const { campaign, act } = useCampaign()
  const n = campaign.session?.n ?? 1
  const [o, setO] = useState<EndSessionOptions>({ tokens: true, pcTokens: false, images: true, rolls: true, combat: true, background: false, chat: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const check = (key: keyof EndSessionOptions, label: string, disabled = false) => (
    <label className="check">
      <input type="checkbox" checked={o[key]} disabled={disabled} onChange={(e) => setO({ ...o, [key]: e.target.checked })} />
      {label}
    </label>
  )
  const past = [...(campaign.sessions ?? [])].reverse().slice(0, 5)

  async function end() {
    if (!confirm(`¿Terminar la sesión ${n} y empezar la ${n + 1}?`)) return
    setBusy(true)
    setError('')
    try {
      await act.endSession(o)
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido')
      setBusy(false)
    }
  }

  return (
    <div className="popover toolbar-menu session-menu">
      <h4>
        Sesión {n}
        {campaign.session?.startedAt ? <span className="hint"> · desde el {fmtDate(campaign.session.startedAt)}</span> : null}
      </h4>
      <p className="hint">Al terminarla empieza la {n + 1}. Elige qué se limpia de la mesa:</p>
      {check('tokens', 'Quitar enemigos y fichas sueltas del tablero')}
      {check('pcTokens', 'Quitar también las fichas de los jugadores', !o.tokens)}
      {check('images', 'Quitar las imágenes del tablero')}
      {check('rolls', 'Borrar el registro de dados')}
      {check('combat', 'Terminar el combate')}
      {check('background', 'Volver al fondo neutro y quitar el mapa dibujado')}
      {check('chat', 'Borrar el chat (también los privados)')}
      <p className="hint">Los personajes, sus fichas, los PNJ, las regiones y los enemigos preparados no se tocan.</p>
      {error && <p className="error">{error}</p>}
      <button className="btn primary wide" disabled={busy} onClick={end}>
        {busy ? 'Limpiando…' : `Terminar sesión ${n}`}
      </button>
      {past.length > 0 && (
        <>
          <h4>Anteriores</h4>
          <ul className="session-list">
            {past.map((p) => (
              <li key={p.n}>
                Sesión {p.n} <span className="hint">· {fmtDate(p.startedAt)} – {fmtDate(p.endedAt)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
