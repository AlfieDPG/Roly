import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { logout, useAuth } from '../lib/auth'
import { createCampaign, joinCampaign, myCampaignsQuery, saveProfileName } from '../lib/data'
import { useQuery } from '../lib/hooks'
import type { Campaign } from '../lib/types'
import { Empty } from '../components/ui'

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
        <h1 className="brand">Roly</h1>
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

      <section>
        <h2>Tus partidas</h2>
        {loading ? (
          <Empty>Cargando…</Empty>
        ) : campaigns.length === 0 ? (
          <Empty>Aún no estás en ninguna partida. Crea una o únete con el código que te pase el máster.</Empty>
        ) : (
          <div className="grid">
            {campaigns.map((c) => (
              <Link key={c.id} to={`/p/${c.id}`} className="card campaign-card">
                <h3>{c.name}</h3>
                <p className="hint">
                  {c.gmId === uid ? 'Eres el máster' : `Máster: ${c.members[c.gmId]?.name ?? '?'}`} · {c.memberIds.length}{' '}
                  {c.memberIds.length === 1 ? 'persona' : 'personas'}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="home-actions">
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
      </section>
      {error && <p className="error">{error}</p>}
    </div>
  )
}
