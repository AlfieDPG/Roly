import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { FieldListEditor } from '../components/ui'
import { useCampaign } from '../lib/campaign'
import { regenerateInvite, removeMember, updateCampaign } from '../lib/data'
import { rollExpression, statFormula } from '../lib/dice'
import type { FieldDef } from '../lib/types'

export function SettingsPage() {
  const { campaign, isGM, uid } = useCampaign()
  const [name, setName] = useState(campaign.name)
  const [stats, setStats] = useState<FieldDef[]>(campaign.statDefs)
  const [sections, setSections] = useState<FieldDef[]>(campaign.sectionDefs)
  const [statRoll, setStatRoll] = useState(campaign.statRoll)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  // Si otro cambio llega mientras no se está editando, se refleja.
  useEffect(() => setName(campaign.name), [campaign.name])

  if (!isGM) return <Navigate to="../fichas" relative="path" replace />

  let formulaError = ''
  try {
    if (!statRoll.includes('{stat}')) formulaError = 'Pon {stat} donde va el valor de la estadística'
    else rollExpression(statFormula(statRoll, 3))
  } catch (e) {
    formulaError = e instanceof Error ? e.message : 'Fórmula no válida'
  }

  async function save() {
    setError('')
    setMsg('')
    const clean = (l: FieldDef[]) => l.map((f) => ({ ...f, name: f.name.trim() })).filter((f) => f.name)
    try {
      await updateCampaign(campaign.id, { name: name.trim() || campaign.name, statDefs: clean(stats), sectionDefs: clean(sections), statRoll })
      setMsg('Guardado. Todos lo ven ya.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido guardar')
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>Ajustes de la partida</h1>
      </header>

      <section className="panel">
        <h3>Invitar jugadores</h3>
        <p className="hint">Pásales este código. Lo meten en la pantalla de inicio, en «Unirse con código».</p>
        <div className="row">
          <span className="invite-code">{campaign.inviteCode}</span>
          <button
            className="btn small"
            onClick={() => {
              navigator.clipboard.writeText(campaign.inviteCode)
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }}
          >
            {copied ? 'Copiado' : 'Copiar'}
          </button>
          <button
            className="btn small ghost"
            onClick={() => confirm('El código actual dejará de funcionar. ¿Seguro?') && regenerateInvite(campaign)}
          >
            Cambiar código
          </button>
        </div>
      </section>

      <section className="panel">
        <h3>Miembros</h3>
        {campaign.memberIds.map((id) => (
          <div key={id} className="row member-row">
            <span>{campaign.members[id]?.name}</span>
            {id === campaign.gmId ? (
              <span className="badge">Máster</span>
            ) : (
              <button
                className="btn small ghost danger"
                onClick={() => confirm(`¿Echar a ${campaign.members[id]?.name} de la partida? Sus personajes se quedan.`) && removeMember(campaign.id, id)}
              >
                Echar
              </button>
            )}
          </div>
        ))}
        {campaign.memberIds.length === 1 && campaign.memberIds[0] === uid && <p className="hint">De momento solo estás tú.</p>}
      </section>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!formulaError) save()
        }}
      >
        <section className="panel">
          <h3>Nombre de la partida</h3>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </section>

        <div className="sections">
          <section className="panel">
            <h3>Estadísticas</h3>
            <p className="hint">Las que tienen todas las fichas. Puedes renombrarlas y reordenarlas sin perder los valores. Si quitas una, desaparece de todas las fichas.</p>
            <FieldListEditor value={stats} onChange={setStats} addLabel="Añadir estadística" />
          </section>
          <section className="panel">
            <h3>Secciones de texto</h3>
            <p className="hint">Los bloques de texto libre de cada ficha.</p>
            <FieldListEditor value={sections} onChange={setSections} addLabel="Añadir sección" />
          </section>
        </div>

        <section className="panel">
          <h3>Tirada al pulsar una estadística</h3>
          <p className="hint">
            <code>{'{stat}'}</code> se cambia por el valor. Ejemplos: <code>1d20+{'{stat}'}</code>, <code>{'{stat}'}d6</code>,{' '}
            <code>2d6+{'{stat}'}</code>.
          </p>
          <input value={statRoll} onChange={(e) => setStatRoll(e.target.value)} className="mono" />
          {formulaError && <p className="error">{formulaError}</p>}
        </section>

        <div className="sticky-actions">
          {msg && <span className="ok">{msg}</span>}
          {error && <span className="error">{error}</span>}
          <button className="btn primary" disabled={Boolean(formulaError)}>
            Guardar cambios
          </button>
        </div>
      </form>
    </div>
  )
}
