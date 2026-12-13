import { useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { HpBar, Icon, Modal, Portrait } from '../components/ui'
import { HIDDEN_NAME, characterColor, memberName, seesAll, shownName, useCampaign } from '../lib/campaign'
import { dragToBoard } from '../lib/dnd'
import { libraryToCampaign, useLibrary, type Draft } from '../lib/library'
import type { TableOutlet } from './CampaignLayout'

/** Los personajes de los jugadores. Pulsar uno abre su ficha en este mismo panel. */
export function CharacterList() {
  const { campaign, characters, uid, isGM } = useCampaign()
  const { newCharacter } = useOutletContext<TableOutlet>()
  const sorted = [...characters].sort((a, b) => Number(b.ownerId === uid) - Number(a.ownerId === uid) || a.name.localeCompare(b.name, 'es'))

  return (
    <div className="page">
      <header className="page-head">
        <h1 className="section-title sec-personajes">
          <Icon name="cowled" /> Personajes
        </h1>
      </header>
      <div className="pc-list">
        {sorted.map((c) => {
          const all = seesAll(c, uid, isGM)
          const name = shownName(c, uid, isGM)
          const sub = [all || c.show?.race ? c.race : '', all || c.show?.origin ? c.origin : '', all || c.show?.concept ? c.concept : ''].filter(Boolean).join(' · ')
          return (
          <Link key={c.id} to={c.id} className="card pc-card" style={{ ['--c' as string]: characterColor(c) }} {...dragToBoard({ kind: 'pc', id: c.id }, isGM || c.ownerId === uid)}>
            <Portrait src={c.image} name={name === HIDDEN_NAME ? '?' : name} size="md" />
            <div className="pc-card-text">
              <h3>{name}</h3>
              {sub && <p className="concept">{sub}</p>}
              <p className="owner-line">
                <span className="owner-dot-inline" /> {c.ownerId === uid ? 'Tuyo' : memberName(campaign, c.ownerId)}
                {all && !c.show?.name && <span className="hint"> · nombre oculto</span>}
              </p>
              <div className="pc-card-hp">
                <HpBar hp={c.hp} hpMax={c.hpMax} />
                <span>
                  {c.hp}/{c.hpMax}
                </span>
              </div>
            </div>
          </Link>
          )
        })}
        <button className="card pc-card new" onClick={newCharacter}>
          <span className="pc-new-plus">+</span>
          <span>Nuevo personaje</span>
        </button>
      </div>
    </div>
  )
}

/** «Nuevo personaje» en una partida: crearlo de cero o traer uno de «Mis personajes». */
export function NewCharacterChooser({ onClose, onScratch, onImported }: { onClose: () => void; onScratch: () => void; onImported: (id: string, data: Draft) => void }) {
  const { campaign, uid, act } = useCampaign()
  const { list, loading } = useLibrary(uid)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  async function bring(id: string) {
    const e = list.find((x) => x.id === id)
    if (!e) return
    setBusy(id)
    setError('')
    try {
      const { character, sheet } = libraryToCampaign(campaign, e)
      onImported(await act.createCharacter(character, sheet), character)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido traer')
      setBusy('')
    }
  }

  return (
    <Modal title="Nuevo personaje" onClose={onClose} narrow>
      <div className="chooser">
        <button className="btn primary wide big" onClick={onScratch}>
          + Crear uno de cero
        </button>
        <h4>O trae uno de tus personajes</h4>
        {loading ? (
          <p className="hint">Cargando…</p>
        ) : list.length === 0 ? (
          <p className="hint">Aún no tienes ninguno guardado. En la pantalla de inicio, en «Mis personajes», puedes prepararlos para usarlos en cualquier partida.</p>
        ) : (
          <div className="chooser-list">
            {list.map((e) => (
              <button key={e.id} className="card pc-card" disabled={Boolean(busy)} onClick={() => bring(e.id)}>
                <Portrait src={e.character.image} name={e.character.name} size="sm" />
                <div className="pc-card-text">
                  <h3>{e.character.name}</h3>
                  {e.character.concept && <p className="concept">{e.character.concept}</p>}
                </div>
                <span className="hint">{busy === e.id ? 'Trayendo…' : 'Traer'}</span>
              </button>
            ))}
          </div>
        )}
        {error && <p className="error">{error}</p>}
        <p className="hint">Se hace una copia para esta partida: los cambios que le hagas aquí no tocan tu biblioteca.</p>
      </div>
    </Modal>
  )
}
