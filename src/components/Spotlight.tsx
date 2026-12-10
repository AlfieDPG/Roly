import { useState } from 'react'
import { seesAll, shownName, useCampaign } from '../lib/campaign'

/**
 * Lo que el máster está enseñando a todos en grande: una imagen del tablero o un PNJ o región
 * del compendio («¡Entra en la taberna…!»). Cada jugador puede cerrarlo para sí; el máster lo quita para todos.
 */
export function Spotlight() {
  const { board, images, entries, characters, isGM, uid, act } = useCampaign()
  const s = board.spotlight
  const key = s ? `${s.kind}:${s.id}` : ''
  const [hidden, setHidden] = useState('')
  if (!s || hidden === key) return null

  let src = ''
  let title = ''
  let text = ''
  if (s.kind === 'image') src = images.find((i) => i.id === s.id)?.src ?? ''
  if (s.kind === 'entry') {
    const e = entries.find((x) => x.id === s.id)
    if (e) ({ image: src, name: title, summary: text } = e)
  }
  if (s.kind === 'character') {
    const c = characters.find((x) => x.id === s.id)
    if (c) {
      src = c.image
      title = shownName(c, uid, isGM)
      text = seesAll(c, uid, isGM) || c.show?.concept ? c.concept : ''
    }
  }
  if (!src && !title) return null

  return (
    <div className="spotlight" onClick={() => !isGM && setHidden(key)}>
      <figure onClick={(e) => e.stopPropagation()}>
        {src && <img src={src} alt={title} />}
        {(title || text) && (
          <figcaption>
            {title && <h2>{title}</h2>}
            {text && <p>{text}</p>}
          </figcaption>
        )}
        <div className="row end">
          {isGM ? (
            <button className="btn" onClick={() => act.updateBoard({ spotlight: null })}>
              Dejar de mostrar a todos
            </button>
          ) : (
            <button className="btn ghost" onClick={() => setHidden(key)}>
              Cerrar
            </button>
          )}
        </div>
      </figure>
    </div>
  )
}
