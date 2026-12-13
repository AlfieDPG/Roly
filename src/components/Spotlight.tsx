import { useEffect, useState } from 'react'
import { seesAll, showToAll, shownName, useCampaign } from '../lib/campaign'

/**
 * Lo que el máster está enseñando a todos en grande: una imagen del tablero o de su biblioteca,
 * o un PNJ o región del compendio («¡Entra en la taberna…!»). Cada jugador puede cerrarlo para sí;
 * el máster lo quita para todos (con el botón, con Esc o pulsando fuera).
 */
export function Spotlight() {
  const { board, images, entries, characters, spotPicture, isGM, uid, act } = useCampaign()
  const s = board.spotlight
  // Con la hora: si el máster vuelve a enseñar lo mismo, le sale otra vez a quien lo había cerrado.
  const key = s ? `${s.kind}:${s.id}:${s.at ?? ''}` : ''
  const [hidden, setHidden] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  let src = ''
  let title = ''
  let text = ''
  if (s?.kind === 'image') src = images.find((i) => i.id === s.id)?.src ?? ''
  // De las imágenes de la biblioteca no se enseña el nombre: es para el máster («mapa del final»…).
  if (s?.kind === 'picture' && spotPicture) src = spotPicture.src
  if (s?.kind === 'entry') {
    const e = entries.find((x) => x.id === s.id)
    if (e) ({ image: src, name: title, summary: text } = e)
  }
  if (s?.kind === 'character') {
    const c = characters.find((x) => x.id === s.id)
    if (c) {
      src = c.image
      title = shownName(c, uid, isGM)
      text = seesAll(c, uid, isGM) || c.show?.concept ? c.concept : ''
    }
  }
  const visible = Boolean(s && hidden !== key && (src || title))

  async function close() {
    if (!isGM) return setHidden(key)
    setBusy(true)
    setError('')
    try {
      await showToAll(act, null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido quitar')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!visible) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, key, isGM])

  if (!visible) return null

  return (
    <div className="spotlight" onClick={close} title={isGM ? 'Pulsa fuera para dejar de mostrarlo a todos' : 'Pulsa fuera para cerrarlo'}>
      <figure onClick={(e) => e.stopPropagation()}>
        {src && <img src={src} alt={title} />}
        {(title || text) && (
          <figcaption>
            {title && <h2>{title}</h2>}
            {text && <p>{text}</p>}
          </figcaption>
        )}
        <div className="row end">
          {error && <span className="error">{error}</span>}
          {isGM ? (
            <button className="btn primary" disabled={busy} onClick={close}>
              {busy ? 'Quitando…' : 'Dejar de mostrar a todos'}
            </button>
          ) : (
            <button className="btn ghost" onClick={close}>
              Cerrar
            </button>
          )}
        </div>
      </figure>
    </div>
  )
}
