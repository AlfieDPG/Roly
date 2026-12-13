import { useRef, useState } from 'react'
import { Navigate, useOutletContext } from 'react-router-dom'
import { Empty, Icon } from '../components/ui'
import { isShown, showToAll, useCampaign } from '../lib/campaign'
import { dragToBoard } from '../lib/dnd'
import { imageToDataUrl } from '../lib/image'
import type { Picture } from '../lib/types'
import type { TableOutlet } from './CampaignLayout'

/** Las imágenes se guardan reducidas a este lado como mucho (caben de sobra en un documento). */
export const PICTURE_SIZE = 1400

/** Sube varias imágenes a la biblioteca del máster. Devuelve las que no se han podido subir. */
export async function uploadPictures(files: File[], save: (p: Omit<Picture, 'id'>) => Promise<string>): Promise<string[]> {
  const failed: string[] = []
  for (const f of files) {
    try {
      const img = await imageToDataUrl(f, PICTURE_SIZE)
      await save({ name: f.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Imagen', src: img.src, w: img.width, h: img.height })
    } catch {
      failed.push(f.name)
    }
  }
  return failed
}

/**
 * Imágenes (solo el máster): las prepara antes de la partida (mapas, retratos, escenas, cartas…)
 * y durante la sesión las arrastra al tablero o las enseña a todos en grande.
 */
export function PictureList() {
  const { campaign, isGM, pictures, board, act } = useCampaign()
  const { placePicture } = useOutletContext<TableOutlet>()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)

  if (!isGM) return <Navigate to={`/p/${campaign.id}`} replace />

  async function upload(list: FileList | File[] | null | undefined) {
    const files = [...(list ?? [])].filter((f) => f.type.startsWith('image/'))
    if (!files.length) return
    setBusy(true)
    setError('')
    const failed = await uploadPictures(files, (p) => act.savePicture(null, p))
    if (failed.length) setError(`No se han podido subir: ${failed.join(', ')}`)
    setBusy(false)
  }

  return (
    <div
      className={`page pictures-page ${over ? 'drop-over' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        setOver(false)
        upload(e.dataTransfer.files)
      }}
    >
      <header className="page-head">
        <h1 className="section-title sec-imagenes">
          <Icon name="mona-lisa" /> Imágenes
        </h1>
        <button className="btn primary" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'Subiendo…' : '+ Subir imágenes'}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            upload(e.target.files)
            e.target.value = ''
          }}
        />
      </header>
      <p className="hint">
        Solo las ves tú. Prepáralas antes de la partida (puedes soltar aquí varias a la vez) y luego <strong>arrástralas al tablero</strong> para ponerlas justo donde
        quieras, o enséñalas a todos en grande.
      </p>
      {error && <p className="error">{error}</p>}
      {pictures.length === 0 ? (
        <Empty>Aún no has preparado ninguna imagen.</Empty>
      ) : (
        <div className="picture-grid">
          {pictures.map((p) => {
            const shown = isShown(board, 'picture', p.id)
            return (
              <div key={p.id} className={`card picture-card ${shown ? 'shown' : ''}`}>
                <div className="picture-thumb" {...dragToBoard({ kind: 'picture', id: p.id })}>
                  <img src={p.src} alt={p.name} draggable={false} />
                  {shown && <span className="badge picture-live">Enseñándose</span>}
                </div>
                <input
                  className="picture-name"
                  defaultValue={p.name}
                  key={p.name}
                  maxLength={60}
                  aria-label="Nombre"
                  onBlur={(e) => {
                    const name = e.target.value.trim()
                    if (name && name !== p.name) act.savePicture(p.id, { name, src: p.src, w: p.w, h: p.h })
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                />
                <div className="row tight wrap">
                  <button className="btn small" onClick={() => placePicture(p)} title="Ponerla en el centro de la vista (o arrástrala)">
                    <Icon name="meeple" /> Al tablero
                  </button>
                  <button className={`btn small ${shown ? 'active' : ''}`} onClick={() => (shown ? showToAll(act, null) : act.showPicture(p))}>
                    <Icon name={shown ? 'sight-disabled' : 'eyeball'} /> {shown ? 'Dejar de mostrar' : 'Mostrar a todos'}
                  </button>
                  <span className="spacer" />
                  <button
                    className="btn icon small ghost danger"
                    title="Borrar de la biblioteca (lo que ya esté en el tablero se queda)"
                    aria-label={`Borrar ${p.name}`}
                    onClick={async () => {
                      if (!confirm(`¿Borrar «${p.name}» de tus imágenes? Las copias que ya estén en el tablero se quedan.`)) return
                      if (shown) await showToAll(act, null)
                      await act.deletePicture(p.id)
                    }}
                  >
                    <Icon name="trash-can" />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
