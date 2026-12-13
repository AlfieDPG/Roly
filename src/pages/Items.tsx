import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { ItemFormModal, ItemSummary, blankItem } from '../components/ItemEditor'
import { Empty, Icon, ItemIconView, Modal } from '../components/ui'
import { useCampaign, type CampaignState } from '../lib/campaign'
import type { Character, Item } from '../lib/types'

/** Da un objeto a un personaje y se lo cuenta a su jugador por el privado. */
export async function giveTo(state: CampaignState, c: Character, item: Omit<Item, 'id'> | Item) {
  const { id: _id, ...rest } = item as Item
  await state.act.giveItem(c.id, { ...rest, id: '' })
  if (c.ownerId !== state.campaign.gmId) await state.act.say(`🎁 ${c.name} recibe: ${item.name}${item.qty > 1 ? ` ×${item.qty}` : ''}`, c.ownerId, 'system')
}

/**
 * Objetos (solo el máster): se preparan con sus efectos y usos y se dan a quien sea con un clic.
 * Al darlo se añade una copia al inventario del personaje.
 */
export function ItemList() {
  const state = useCampaign()
  const { campaign, isGM, items, characters, act } = state
  const [editing, setEditing] = useState<Item | 'nuevo' | null>(null)
  const [given, setGiven] = useState('')

  if (!isGM) return <Navigate to={`/p/${campaign.id}`} replace />

  return (
    <div className="page">
      <header className="page-head">
        <h1 className="section-title sec-objetos">
          <Icon name="swap-bag" /> Objetos
        </h1>
        <button className="btn primary" onClick={() => setEditing('nuevo')}>
          + Nuevo objeto
        </button>
      </header>
      <p className="hint">Solo los ves tú. Prepara armas, armaduras y objetos con sus efectos (también negativos) y sus usos, y dáselos a quien los encuentre.</p>
      {given && <p className="saved-note">{given}</p>}
      {items.length === 0 ? (
        <Empty>Aún no has preparado ningún objeto.</Empty>
      ) : (
        <div className="item-list">
          {items.map((it) => (
            <div key={it.id} className="card item-card">
              <ItemIconView id={it.icon} image={it.image} size={44} />
              <div className="item-text">
                <h3>
                  {it.name}
                  {it.qty > 1 && <small> ×{it.qty}</small>}
                </h3>
                <ItemSummary item={it} />
                {it.note && <p className="hint">{it.note}</p>}
              </div>
              <div className="foe-buttons">
                <select
                  value=""
                  onChange={async (e) => {
                    const c = characters.find((x) => x.id === e.target.value)
                    if (!c) return
                    await giveTo(state, c, it)
                    setGiven(`${it.name} → ${c.name}`)
                    setTimeout(() => setGiven(''), 3000)
                  }}
                  aria-label="Dar a"
                >
                  <option value="">🎁 Dar a…</option>
                  {characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button className="btn small ghost" onClick={() => setEditing(it)}>
                  <Icon name="quill-ink" /> Editar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <ItemFormModal
          title={editing === 'nuevo' ? 'Nuevo objeto' : `Editar ${editing.name}`}
          item={editing === 'nuevo' ? blankItem() : editing}
          onClose={() => setEditing(null)}
          onSave={async (it) => {
            await act.saveItem(editing === 'nuevo' ? null : editing.id, it)
          }}
          onDelete={
            editing === 'nuevo'
              ? undefined
              : async () => {
                  if (!confirm(`¿Borrar «${editing.name}»? Los que ya lo tienen se lo quedan.`)) return
                  await act.deleteItem(editing.id)
                  setEditing(null)
                }
          }
        />
      )}
    </div>
  )
}

/** Desde la hoja de un personaje: darle uno de los objetos preparados o uno nuevo. */
export function GiveItemModal({ character, onClose }: { character: Character; onClose: () => void }) {
  const state = useCampaign()
  const { items } = state
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState('')

  if (creating)
    return <ItemFormModal title={`Objeto nuevo para ${character.name}`} item={blankItem()} saveLabel="Dárselo" onClose={onClose} onSave={(it) => giveTo(state, character, it)} />

  return (
    <Modal title={`Dar un objeto a ${character.name}`} onClose={onClose} narrow>
      <div className="chooser">
        <button className="btn primary wide" onClick={() => setCreating(true)}>
          + Crear uno nuevo
        </button>
        <h4>O uno de los preparados</h4>
        {items.length === 0 ? (
          <p className="hint">No hay objetos preparados (sección «Objetos»).</p>
        ) : (
          <div className="chooser-list">
            {items.map((it) => (
              <button
                key={it.id}
                className="card pc-card"
                disabled={Boolean(busy)}
                onClick={async () => {
                  setBusy(it.id)
                  await giveTo(state, character, it)
                  onClose()
                }}
              >
                <ItemIconView id={it.icon} image={it.image} size={36} />
                <div className="pc-card-text">
                  <h3>{it.name}</h3>
                  <ItemSummary item={it} />
                </div>
                <span className="hint">{busy === it.id ? 'Dando…' : 'Dar'}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}
