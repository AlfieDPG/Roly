import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { logout, useAuth } from '../lib/auth'
import { createCampaign, joinCampaign, myCampaignsQuery, saveProfileName } from '../lib/data'
import { useQuery } from '../lib/hooks'
import type { Campaign } from '../lib/types'
import { CharacterEditor } from '../components/CharacterEditor'
import { Empty, Icon, Portrait } from '../components/ui'
import { CampaignContext, characterColor, memberColor } from '../lib/campaign'
import { LIBRARY_DENIED, deleteFromLibrary,libraryEditorState, useLibrary } from '../lib/library'

export function Home() {
  const { user, name } = useAuth()
  const uid = user!.uid
  const nav = useNavigate()
  const { data: campaigns, loading } = useQuery<Campaign>(myCampaignsQuery(uid), `mine:${uid}`)

  const [newName, setNewName] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(fn: () => Promise<string>) {
    setBusy(true)
    setError('')
    try {
      nav(`/p/${await fn()}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo ha fallado')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="home">
      <header className="home-head">
        <div>
          <h1 className="brand">Roly</h1>
          <p className="home-tagline">Vuestra mesa de rol</p>
        </div>
        <div className="row">
          <button
            className="btn ghost small"
            onClick={() => {
              const n = prompt('Tu nombre en la mesa', name)?.trim()
              if (n) saveProfileName(uid, n)
            }}
          >
            {name} ✎
          </button>
          <button className="btn ghost small" onClick={logout}>
            Salir
          </button>
        </div>
      </header>

      <div className="home-grid">
      <section className="home-col home-partidas">
        <h2 className="home-title">
          <Icon name="castle" /> Tus partidas
        </h2>
        {loading ? (
          <Empty>Cargando…</Empty>
        ) : campaigns.length === 0 ? (
          <Empty>Aún no estás en ninguna partida. Crea una o únete con el código que te pase el máster.</Empty>
        ) : (
          <div className="campaign-grid">
            {campaigns.map((c) => (
              <Link key={c.id} to={`/p/${c.id}`} className="card campaign-card" style={{ ['--c' as string]: memberColor(c.id) }}>
                <span className={`role-tag ${c.gmId === uid ? 'gm' : ''}`}>{c.gmId === uid ? 'Máster' : 'Jugador'}</span>
                <h3>{c.name}</h3>
                <p className="hint">
                  {c.gmId === uid ? 'Eres el máster' : `Máster: ${c.members[c.gmId]?.name ?? '?'}`} · {c.memberIds.length}{' '}
                  {c.memberIds.length === 1 ? 'persona' : 'personas'}
                  {c.session ? ` · sesión ${c.session.n}` : ''}
                </p>
              </Link>
            ))}
          </div>
        )}

      <div className="home-actions">
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault()
            run(() => createCampaign(uid, name, newName.trim()))
          }}
        >
          <h3>Crear una partida</h3>
          <p className="hint">Serás el máster. Luego pasas el código a los jugadores.</p>
          <div className="row">
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nombre de la partida" maxLength={60} />
            <button className="btn primary" disabled={busy || !newName.trim()}>
              Crear
            </button>
          </div>
        </form>
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault()
            run(() => joinCampaign(uid, name, code))
          }}
        >
          <h3>Unirse con código</h3>
          <p className="hint">El máster lo tiene en Ajustes.</p>
          <div className="row">
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABC123" maxLength={6} className="code-input" />
            <button className="btn primary" disabled={busy || code.trim().length < 6}>
              Unirse
            </button>
          </div>
        </form>
      </div>
      {error && <p className="error">{error}</p>}
      </section>

      <MyCharacters uid={uid} />
      </div>
    </div>
  )
}

/** «Mis personajes»: personajes preparados fuera de las partidas, para traerlos a cualquiera. */
function MyCharacters({ uid }: { uid: string }) {
  const { list, loading, error } = useLibrary(uid)
  const [editing, setEditing] = useState<string | null>(null) // 'nuevo' o el id

  return (
    <section className="home-col home-personajes">
      <div className="section-row">
        <h2 className="home-title">
          <Icon name="cowled" /> Mis personajes
        </h2>
        <button className="btn primary small" onClick={() => setEditing('nuevo')}>
          + Nuevo personaje
        </button>
      </div>
      <p className="hint">Prepáralos aquí y, al entrar en una partida, pulsa «Nuevo personaje» y tráete el que quieras (se lleva una copia).</p>
      {loading ? (
        <Empty>Cargando…</Empty>
      ) : error ? (
        <p className="error">{error === 'permission-denied' ? LIBRARY_DENIED : `No se han podido cargar tus personajes (${error})`}</p>
      ) : list.length === 0 ? (
        <Empty>Aún no tienes personajes guardados.</Empty>
      ) : (
        <div className="library-grid">
          {list.map((e) => (
            <div key={e.id} className="card pc-card library-card" style={{ ['--c' as string]: characterColor({ color: e.character.color, ownerId: uid }) }}>
              <Portrait src={e.character.image} name={e.character.name} size="md" />
              <div className="pc-card-text">
                <h3>{e.character.name}</h3>
                {(e.character.race || e.character.origin || e.character.concept) && <p className="concept">{[e.character.race, e.character.origin, e.character.concept].filter(Boolean).join(' · ')}</p>}
                <div className="row tight">
                  <button className="btn small" onClick={() => setEditing(e.id)}>
                    <Icon name="quill-ink" /> Editar
                  </button>
                  <button
                    className="btn small ghost danger"
                    onClick={() => confirm(`¿Borrar a ${e.character.name} de tus personajes? Las copias que haya en partidas se quedan.`) && deleteFromLibrary(uid, e.id)}
                  >
                    Borrar
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {editing && (
        <CampaignContext.Provider value={libraryEditorState(uid, list)}>
          <CharacterEditor id={editing === 'nuevo' ? null : editing} onClose={() => setEditing(null)} />
        </CampaignContext.Provider>
      )}
    </section>
  )
}
