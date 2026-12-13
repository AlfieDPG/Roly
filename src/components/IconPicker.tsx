import { useRef, useState } from 'react'
import { ICON_CATEGORIES, ITEM_ICONS } from '../lib/itemIcons'
import { ImageCropper } from './ImageCropper'
import { Icon, ItemIconView, Modal } from './ui'

/** Las imágenes propias de los objetos se guardan pequeñas: van dentro de cada ficha que los tenga. */
const ITEM_IMAGE_SIZE = 160

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')

/**
 * Ventana para elegir el icono de un objeto, con buscador y categorías, o subir una imagen propia
 * (`onImage`). `image` es la imagen propia que tiene ahora, si la tiene.
 */
export function IconPicker({ value, image, onPick, onImage, onClose }: { value: string; image?: string; onPick: (id: string) => void; onImage?: (src: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const query = norm(q.trim())
  const shown = ITEM_ICONS.filter((i) => (!cat || i.cat === cat) && (!query || norm(i.search).includes(query)))

  return (
    <Modal title="Elige un icono" onClose={onClose}>
      <div className="icon-picker">
        {onImage && (
          <div
            className="own-image"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              const f = e.dataTransfer.files[0]
              if (f?.type.startsWith('image/')) setFile(f)
            }}
          >
            {image ? <ItemIconView id="" image={image} size={52} /> : <span className="own-image-icon"><Icon name="photo-camera" size={30} /></span>}
            <div className="own-image-text">
              <strong>{image ? 'Tiene una imagen propia' : '¿Ninguno te convence?'}</strong>
              <span className="hint">Sube una imagen tuya (o suéltala aquí) y elige qué parte usar.</span>
            </div>
            <button type="button" className="btn small primary" onClick={() => input.current?.click()}>
              {image ? 'Cambiar imagen' : 'Subir imagen'}
            </button>
            <input
              ref={input}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                setError('')
                if (!f) return
                if (!f.type.startsWith('image/')) return setError('Ese archivo no es una imagen')
                setFile(f)
              }}
            />
          </div>
        )}
        {error && <p className="error">{error}</p>}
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
          <button className={`icon-cell ${!value && !image ? 'selected' : ''}`} onClick={() => onPick('')} title="Sin icono">
            <span className="item-icon empty" />
            <span>Ninguno</span>
          </button>
          {shown.map((i) => (
            <button key={i.id} className={`icon-cell ${value === i.id && !image ? 'selected' : ''}`} onClick={() => onPick(i.id)} title={i.label}>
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
      {file && onImage && (
        <ImageCropper
          file={file}
          out={ITEM_IMAGE_SIZE}
          onCancel={() => setFile(null)}
          onDone={(src) => {
            setFile(null)
            onImage(src)
          }}
        />
      )}
    </Modal>
  )
}
