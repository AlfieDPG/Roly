import { useState } from 'react'
import { Navigate, useOutletContext } from 'react-router-dom'
import { ColorChoice, Empty, Icon, ImagePicker, Modal, NumInput, Portrait } from '../components/ui'
import { TOKEN_COLORS } from '../lib/boards'
import { useCampaign } from '../lib/campaign'
import { dragToBoard } from '../lib/dnd'
import type { Foe } from '../lib/types'
import type { TableOutlet } from './CampaignLayout'

/**
 * Enemigos preparados (solo el máster): se crean con calma antes de la partida, con su foto,
 * vida y bono, y en mitad de la sesión se ponen en el tablero con un clic.
 */
export function FoeList() {
  const { campaign, isGM, foes, tokens } = useCampaign()
  const { placeFoe } = useOutletContext<TableOutlet>()
  const [editing, setEditing] = useState<Foe | 'nuevo' | null>(null)

  if (!isGM) return <Navigate to={`/p/${campaign.id}`} replace />

  return (
    <div className="page">
      <header className="page-head">
        <h1 className="section-title sec-enemigos">
          <Icon name="orc-head" /> Enemigos
        </h1>
        <button className="btn primary" onClick={() => setEditing('nuevo')}>
          + Nuevo enemigo
        </button>
      </header>
      <p className="hint">Solo los ves tú. Prepáralos antes de la partida y, cuando aparezcan, <strong>arrástralos al tablero</strong> justo donde quieras: salen con su foto y su vida.</p>
      {foes.length === 0 ? (
        <Empty>Aún no has preparado ningún enemigo.</Empty>
      ) : (
        <div className="foe-list">
          {foes.map((f) => {
            const onBoard = tokens.filter((t) => t.refId === f.id).length
            return (
              <div key={f.id} className="card foe-card" style={{ ['--c' as string]: f.color }} {...dragToBoard({ kind: 'foe', id: f.id })}>
                <Portrait src={f.image} name={f.name} size="md" round />
                <div className="foe-text">
                  <h3>{f.name}</h3>
                  <p className="foe-stats">
                    <span>
                      <Icon name="health-normal" /> {f.hpMax}
                    </span>
                    <span title="Suma a sus tiradas de combate">+{f.bonus} a las tiradas</span>
                    {f.size > 1 && <span>Tamaño {f.size}</span>}
                  </p>
                  {f.note && <p className="hint foe-note">{f.note}</p>}
                </div>
                <div className="foe-buttons">
                  <button className="btn small primary" onClick={() => placeFoe(f)} title="Ponerlo en el centro de la vista (o arrastra la tarjeta al tablero)">
                    <Icon name="meeple" /> Al tablero{onBoard ? ` (${onBoard})` : ''}
                  </button>
                  <button className="btn small ghost" onClick={() => setEditing(f)}>
                    <Icon name="quill-ink" /> Editar
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {editing && <FoeEditor foe={editing === 'nuevo' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function FoeEditor({ foe, onClose }: { foe: Foe | null; onClose: () => void }) {
  const { act } = useCampaign()
  const [f, setF] = useState<Omit<Foe, 'id'>>(
    foe
      ? { name: foe.name, image: foe.image, hpMax: foe.hpMax, bonus: foe.bonus, size: foe.size, color: foe.color, note: foe.note, showHp: Boolean(foe.showHp) }
      : { name: '', image: '', hpMax: 200, bonus: 0, size: 1, color: TOKEN_COLORS[0], note: '', showHp: false },
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    setBusy(true)
    try {
      await act.saveFoe(foe?.id ?? null, { ...f, name: f.name.trim() })
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido guardar')
      setBusy(false)
    }
  }

  return (
    <Modal title={foe ? `Editar ${foe.name}` : 'Nuevo enemigo'} onClose={onClose}>
      <form
        className="foe-editor"
        onSubmit={(e) => {
          e.preventDefault()
          if (f.name.trim()) save()
        }}
      >
        <ImagePicker value={f.image} name={f.name} onChange={(image) => setF({ ...f, image })} size="lg" round />
        <div className="editor-fields">
          <label>
            Nombre
            <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus maxLength={60} placeholder="Goblin, lobo, bandido…" />
          </label>
          <div className="rules-grid">
            <label>
              Vida
              <NumInput min={1} value={f.hpMax} onChange={(hpMax) => setF({ ...f, hpMax })} />
            </label>
            <label>
              Bono a sus tiradas
              <NumInput value={f.bonus} onChange={(bonus) => setF({ ...f, bonus })} />
            </label>
            <label>
              Tamaño (casillas)
              <NumInput min={1} max={6} value={f.size} onChange={(size) => setF({ ...f, size })} />
            </label>
          </div>
          <div>
            <span className="label-text">Color del borde</span>
            <ColorChoice value={f.color} onChange={(color) => setF({ ...f, color })} colors={TOKEN_COLORS} />
          </div>
          <label className="check">
            <input type="checkbox" checked={Boolean(f.showHp)} onChange={(e) => setF({ ...f, showHp: e.target.checked })} />
            Los jugadores ven su vida <span className="hint">(si no, solo tú)</span>
          </label>
          <label>
            Notas <span className="hint">(solo para ti)</span>
            <textarea rows={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Habilidades, cómo se comporta, qué suelta al morir…" />
          </label>
        </div>
        <div className="row end foe-editor-actions">
          {error && <span className="error">{error}</span>}
          {foe && (
            <button
              type="button"
              className="btn ghost danger"
              onClick={async () => {
                if (!confirm(`¿Borrar «${foe.name}»? Las fichas que ya estén en el tablero se quedan.`)) return
                await act.deleteFoe(foe.id)
                onClose()
              }}
            >
              <Icon name="trash-can" /> Borrar
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" disabled={busy || !f.name.trim()}>
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
