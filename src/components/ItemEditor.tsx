import { useState } from 'react'
import { useCampaign } from '../lib/campaign'
import { ICON_BY_ID } from '../lib/itemIcons'
import { ITEM_KINDS, SPECIAL_EFFECTS, effectsText, usesLeft, usesText } from '../lib/items'
import type { Item, ItemKind } from '../lib/types'
import { IconPicker } from './IconPicker'
import { ItemIconView, Modal, NumInput } from './ui'

/** Tipo, efectos (positivos o negativos), usos (contados o infinitos) y nota de un objeto. */
export function ItemPowerFields({ item, onChange }: { item: Omit<Item, 'id'>; onChange: (patch: Partial<Item>) => void }) {
  const { campaign } = useCampaign()
  const effects = item.effects ?? []
  const infinite = usesLeft(item as Item) === Infinity
  const options = [...Object.entries(SPECIAL_EFFECTS).map(([id, name]) => ({ id, name })), ...campaign.statDefs.map((d) => ({ id: d.id, name: d.name }))]

  return (
    <div className="item-power">
      <div className="row tight wrap">
        <div className="seg" role="radiogroup" aria-label="Tipo">
          {ITEM_KINDS.map((k) => (
            <button type="button" key={k.id} className={(item.kind ?? 'objeto') === k.id ? 'active' : ''} onClick={() => onChange({ kind: k.id as ItemKind })}>
              {k.icon} {k.label}
            </button>
          ))}
        </div>
        <label className="row tight item-uses" title="Las armas gastan un uso al atacar; las armaduras, al defender; lo demás, al pulsar «Usar»">
          Usos
          {infinite ? <input type="number" value="" placeholder="∞" disabled aria-label="Usos" /> : <NumInput min={0} value={item.uses ?? 0} onChange={(uses) => onChange({ uses })} aria-label="Usos" />}
          <span className="check">
            <input type="checkbox" checked={infinite} onChange={(e) => onChange({ uses: e.target.checked ? null : 1 })} /> Infinitos
          </span>
        </label>
      </div>
      <div className="item-effects">
        {effects.map((ef, i) => (
          <span key={i} className="item-effect">
            <NumInput
              value={ef.value}
              onChange={(n) => onChange({ effects: effects.map((x, j) => (j === i ? { ...x, value: n } : x)) })}
              aria-label="Cuánto (negativo para restar)"
              title="Negativo para restar"
            />
            <select value={ef.stat} onChange={(e) => onChange({ effects: effects.map((x, j) => (j === i ? { ...x, stat: e.target.value } : x)) })} aria-label="A qué">
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <button type="button" className="btn icon ghost danger" onClick={() => onChange({ effects: effects.filter((_, j) => j !== i) })} aria-label="Quitar efecto">
              ✕
            </button>
          </span>
        ))}
        <button type="button" className="btn small ghost" onClick={() => onChange({ effects: [...effects, { stat: (item.kind ?? 'objeto') === 'armadura' ? 'def' : 'atk', value: 1 }] })}>
          + Efecto
        </button>
      </div>
    </div>
  )
}

/** «⚔️ +5 daño al atacar · 3 usos · equipado». */
export function ItemSummary({ item }: { item: Item }) {
  const { campaign } = useCampaign()
  const fx = effectsText(campaign, item)
  const kind = ITEM_KINDS.find((k) => k.id === item.kind)
  if (!fx && !kind && item.uses == null) return null
  return (
    <span className="item-summary">
      {kind && <span>{kind.icon}</span>}
      {fx && <span className="item-fx">{fx}</span>}
      {(item.uses != null || fx) && <span className={usesLeft(item) === 0 ? 'item-spent' : ''}>{usesText(item)}</span>}
    </span>
  )
}

export const blankItem = (): Omit<Item, 'id'> => ({ name: '', qty: 1, icon: '', note: '', kind: 'objeto', effects: [], uses: null })

/** Ventana para crear o editar un objeto entero (el máster, al prepararlo o al darlo). */
export function ItemFormModal({ title, item, onSave, onClose, onDelete, saveLabel = 'Guardar' }: { title: string; item: Omit<Item, 'id'>; onSave: (it: Omit<Item, 'id'>) => Promise<void>; onClose: () => void; onDelete?: () => void; saveLabel?: string }) {
  const [it, setIt] = useState(item)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    if (!it.name.trim()) return setError('Ponle un nombre')
    setBusy(true)
    try {
      await onSave({ ...it, name: it.name.trim() })
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido guardar')
      setBusy(false)
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <form
        className="item-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div className="row item-form-top">
          <button type="button" className="inv-icon-btn big" onClick={() => setPicking(true)} title="Cambiar el icono o subir una imagen propia">
            <ItemIconView id={it.icon} image={it.image} size={52} />
          </button>
          <label className="grow">
            Nombre
            <input value={it.name} onChange={(e) => setIt({ ...it, name: e.target.value })} autoFocus maxLength={60} placeholder="Espada rúnica, poción, amuleto…" />
          </label>
          <label className="item-qty">
            Cantidad
            <NumInput min={1} value={it.qty} onChange={(qty) => setIt({ ...it, qty })} />
          </label>
        </div>
        <ItemPowerFields item={it} onChange={(p) => setIt({ ...it, ...p })} />
        <label>
          Nota
          <textarea rows={2} value={it.note} onChange={(e) => setIt({ ...it, note: e.target.value })} placeholder="De dónde sale, qué hace de especial…" />
        </label>
        <div className="row end">
          {error && <span className="error">{error}</span>}
          {onDelete && (
            <button type="button" className="btn ghost danger" onClick={onDelete}>
              Borrar
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" disabled={busy}>
            {busy ? 'Guardando…' : saveLabel}
          </button>
        </div>
      </form>
      {picking && (
        <IconPicker
          value={it.icon}
          image={it.image}
          onClose={() => setPicking(false)}
          onPick={(icon) => {
            setIt({ ...it, icon, image: '', ...(!it.name.trim() && icon ? { name: ICON_BY_ID[icon]?.label ?? '' } : {}) })
            setPicking(false)
          }}
          onImage={(image) => {
            setIt({ ...it, image })
            setPicking(false)
          }}
        />
      )}
    </Modal>
  )
}
