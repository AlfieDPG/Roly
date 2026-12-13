import { Link } from 'react-router-dom'
import { HIDDEN_NAME, characterColor, shownName, useCampaign } from '../lib/campaign'
import { dragToBoard } from '../lib/dnd'
import type { UiIconName } from '../lib/uiIcons'
import { HpBar, Icon, Portrait } from './ui'

/**
 * Barra de la izquierda, siempre del mismo ancho (no se despliega encima de nada).
 * Arriba, las secciones; debajo, un acceso directo a la ficha de cada personaje.
 * Lo que se abre sale en el panel de al lado, que empuja el tablero en vez de taparlo.
 * Pulsar otra vez lo abierto lo cierra.
 */
export function NavRail({ sub, onNewCharacter }: { sub: string; onNewCharacter: () => void }) {
  const { campaign, characters, isGM, uid } = useCampaign()
  const base = `/p/${campaign.id}`
  const section = sub.split('/')[0]
  const sections: [string, UiIconName, string][] = [
    ['personajes', 'cowled', 'Personajes'],
    ['pnj', 'two-shadows', 'PNJ'],
    ['regiones', 'treasure-map', 'Regiones'],
    ...(isGM
      ? ([
          ['enemigos', 'orc-head', 'Enemigos'],
          ['objetos', 'swap-bag', 'Objetos'],
          ['imagenes', 'mona-lisa', 'Imágenes'],
          ['ajustes', 'cog', 'Ajustes'],
        ] as [string, UiIconName, string][])
      : []),
  ]
  // Primero los personajes propios.
  const sorted = [...characters].sort((a, b) => Number(b.ownerId === uid) - Number(a.ownerId === uid))

  return (
    <nav className="rail">
      <Link to="/" className="rail-brand" title={`${campaign.name} · volver a mis partidas`}>
        R
      </Link>

      <ul className="rail-sections">
        {sections.map(([path, icon, label]) => {
          const active = section === path
          return (
            <li key={path}>
              <Link to={active ? base : `${base}/${path}`} className={`rail-item ${active ? 'active' : ''} sec-${path}`} title={active ? `Cerrar ${label}` : label}>
                <Icon name={icon} />
                <span>{label}</span>
              </Link>
            </li>
          )
        })}
      </ul>

      <ul className="rail-sheets">
        {sorted.map((c) => {
          const open = sub === `personajes/${c.id}`
          const name = shownName(c, uid, isGM)
          return (
            <li key={c.id}>
              <Link
                to={open ? base : `${base}/personajes/${c.id}`}
                className={`sheet-tab ${open ? 'open' : ''} ${c.ownerId === uid ? 'mine' : ''}`}
                style={{ ['--c' as string]: characterColor(c) }}
                title={`${name} · ${c.hp}/${c.hpMax} de vida${isGM || c.ownerId === uid ? ' · arrástralo al tablero para ponerlo ahí' : ''}`}
                {...dragToBoard({ kind: 'pc', id: c.id }, isGM || c.ownerId === uid)}
              >
                <Portrait src={c.image} name={name === HIDDEN_NAME ? '?' : name} round size="sm" />
                <HpBar hp={c.hp} hpMax={c.hpMax} small />
              </Link>
            </li>
          )
        })}
        <li>
          <button className="sheet-tab new" onClick={onNewCharacter} title="Nuevo personaje">
            +
          </button>
        </li>
      </ul>
    </nav>
  )
}
