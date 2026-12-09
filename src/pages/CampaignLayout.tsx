import { useCallback, useMemo } from 'react'
import { Link, NavLink, Outlet, useParams } from 'react-router-dom'
import { DicePanel } from '../components/DicePanel'
import { useAuth } from '../lib/auth'
import { CampaignContext, type CampaignState } from '../lib/campaign'
import { campaignRef, postRoll, saveNote, sub, subDoc } from '../lib/data'
import { useDoc, useQuery } from '../lib/hooks'
import type { Campaign, Character } from '../lib/types'

export function CampaignLayout() {
  const { cid = '' } = useParams()
  const { user, name } = useAuth()
  const uid = user!.uid

  const { data: campaign, loading, error } = useDoc<Campaign>(campaignRef(cid), `campaign:${cid}`)
  const member = Boolean(campaign?.memberIds.includes(uid))
  // Hasta confirmar que es miembro no se piden más datos: las reglas los rechazarían.
  const chars = useQuery<Character>(member ? sub(cid, 'characters') : null, `chars:${cid}:${member}`)
  const notesDoc = useDoc<{ n?: Record<string, string> }>(member ? subDoc(cid, 'notes', uid) : null, `notes:${cid}:${uid}:${member}`)

  const save = useCallback((id: string, text: string) => saveNote(cid, uid, id, text), [cid, uid])
  const roll = useCallback<CampaignState['roll']>(
    async (opts) => {
      try {
        await postRoll(cid, uid, name, opts)
        return null
      } catch (e) {
        return e instanceof Error ? e.message : 'No se ha podido tirar'
      }
    },
    [cid, uid, name],
  )

  const state = useMemo<CampaignState | null>(
    () =>
      campaign && member
        ? {
            campaign,
            uid,
            myName: name,
            isGM: campaign.gmId === uid,
            characters: [...chars.data].sort((a, b) => a.name.localeCompare(b.name, 'es')),
            notes: notesDoc.data?.n ?? {},
            saveNote: save,
            roll,
          }
        : null,
    [campaign, member, uid, name, chars.data, notesDoc.data, save, roll],
  )

  if (loading) return <div className="center-screen">Cargando partida…</div>
  if (!state)
    return (
      <div className="center-screen">
        <div className="card login">
          <h2>No puedes ver esta partida</h2>
          <p className="hint">
            {error === 'permission-denied' || campaign ? 'No eres miembro, o el máster te ha quitado.' : 'Esta partida no existe.'}
          </p>
          <Link className="btn" to="/">
            Volver
          </Link>
        </div>
      </div>
    )

  const tabs = [
    ['fichas', 'Fichas', '📜'],
    ['personajes', 'Personajes', '👤'],
    ['regiones', 'Regiones', '🗺️'],
    ['combate', 'Combate', '⚔️'],
    ...(state.isGM ? [['ajustes', 'Ajustes', '⚙️']] : []),
  ]

  return (
    <CampaignContext.Provider value={state}>
      <div className="layout">
        <nav className="sidebar">
          <Link to="/" className="brand small">
            Roly
          </Link>
          <div className="campaign-name">{state.campaign.name}</div>
          <div className="hint">{state.isGM ? 'Eres el máster' : `Juegas como ${name}`}</div>
          <ul>
            {tabs.map(([path, label, icon]) => (
              <li key={path}>
                <NavLink to={path}>
                  <span aria-hidden>{icon}</span> {label}
                </NavLink>
              </li>
            ))}
          </ul>
          <div className="members">
            <div className="hint">En la mesa</div>
            {state.campaign.memberIds.map((id) => (
              <div key={id} className="member">
                {state.campaign.members[id]?.name}
                {id === state.campaign.gmId && <span className="badge">Máster</span>}
              </div>
            ))}
          </div>
        </nav>
        <main className="content">
          <Outlet />
        </main>
        <DicePanel />
      </div>
    </CampaignContext.Provider>
  )
}
