import { useState } from 'react'
import { ICON_CATEGORIES, ITEM_ICONS } from '../lib/itemIcons'
import { ItemIconView, Modal } from './ui'

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')

/** Ventana para elegir el icono de un objeto, con buscador y categorías. */
export function IconPicker({ value, onPick, onClose }: { value: string; onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const query = norm(q.trim())
  const shown = ITEM_ICONS.filter((i) => (!cat || i.cat === cat) && (!query || norm(i.search).includes(query)))

  return (
    <Modal title="Elige un icono" onClose={onClose}>
      <div className="icon-picker">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: poción, espada, llave…" autoFocus />
        <div className="tag-filter">
          <button className={`tag ${!cat ? 'active' : ''}`} onClick={() => setCat('')}>
            Todos
          </button>
          {ICON_CATEGORIES.map((c) => (
            <button key={c} className={`tag ${cat === c ? 'active' : ''}`} onClick={() => setCat(cat === c ? '' : c)}>
              {c}
            </button>
          ))}
        </div>
        <div className="icon-grid">
          <button className={`icon-cell ${!value ? 'selected' : ''}`} onClick={() => onPick('')} title="Sin icono">
            <span className="item-icon empty" />
            <span>Ninguno</span>
          </button>
          {shown.map((i) => (
            <button key={i.id} className={`icon-cell ${value === i.id ? 'selected' : ''}`} onClick={() => onPick(i.id)} title={i.label}>
              <ItemIconView id={i.id} size={36} />
              <span>{i.label}</span>
            </button>
          ))}
        </div>
        {shown.length === 0 && <p className="hint">No hay ninguno que coincida.</p>}
        <p className="hint credits">
          Iconos de <a href="https://game-icons.net" target="_blank" rel="noreferrer">game-icons.net</a> (CC BY 3.0)
        </p>
      </div>
    </Modal>
  )
}
