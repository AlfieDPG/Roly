import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { FieldListEditor, Icon, NumInput } from '../components/ui'
import { memberColor, useCampaign } from '../lib/campaign'
import { rollExpression, statFormula } from '../lib/dice'
import { defaultHint, resolveRules } from '../lib/rules'
import type { FieldDef, Rules } from '../lib/types'

export function SettingsPage() {
  const { campaign, isGM, uid, act } = useCampaign()
  const [name, setName] = useState(campaign.name)
  const [stats, setStats] = useState<FieldDef[]>(campaign.statDefs)
  const [sections, setSections] = useState<FieldDef[]>(campaign.sectionDefs)
  const [statRoll, setStatRoll] = useState(campaign.statRoll)
  const [initRoll, setInitRoll] = useState(campaign.initRoll || '1d20')
  const [currency, setCurrency] = useState(campaign.currency || 'monedas')
  const [rules, setRules] = useState<Rules>(() => resolveRules(campaign))
  const setRule = (patch: Partial<Rules>) => setRules({ ...rules, ...patch })
  const named = stats.filter((s) => s.name.trim())
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  if (!isGM) return <Navigate to={`/p/${campaign.id}`} replace />

  const check = (f: () => void) => {
    try {
      f()
      return ''
    } catch (e) {
      return e instanceof Error ? e.message : 'Fórmula no válida'
    }
  }
  const statError = !statRoll.includes('{stat}') ? 'Pon {stat} donde va el valor de la estadística' : check(() => rollExpression(statFormula(statRoll, 3)))
  const initError = check(() => rollExpression(initRoll))

  async function save() {
    setError('')
    setMsg('')
    // Firestore no guarda campos vacíos «undefined»: la explicación solo va si la hay.
    const clean = (l: FieldDef[]) =>
      l
        .map((f) => ({ id: f.id, name: f.name.trim(), ...(f.hint?.trim() ? { hint: f.hint.trim() } : {}) }))
        .filter((f) => f.name)
    try {
      await act.updateCampaign({
        name: name.trim() || campaign.name,
        statDefs: clean(stats),
        sectionDefs: clean(sections),
        statRoll,
        initRoll,
        currency: currency.trim() || 'monedas',
        rules,
      })
      setMsg('Guardado. Todos lo ven ya.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido guardar')
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1 className="section-title sec-ajustes">
          <Icon name="cog" /> Ajustes
        </h1>
      </header>

      <div className="settings-grid">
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
            <button className="btn small ghost" onClick={() => confirm('El código actual dejará de funcionar. ¿Seguro?') && act.regenerateInvite()}>
              Cambiar
            </button>
          </div>
        </section>

        <section className="panel">
          <h3>Miembros</h3>
          {campaign.memberIds.map((id) => (
            <div key={id} className="row member-row">
              <span className="member-dot" style={{ background: memberColor(id) }}>
                {(campaign.members[id]?.name ?? '?')[0]?.toUpperCase()}
              </span>
              <span className="spacer">{campaign.members[id]?.name}</span>
              {id === campaign.gmId ? (
                <span className="badge">Máster</span>
              ) : (
                <button
                  className="btn small ghost danger"
                  onClick={() => confirm(`¿Echar a ${campaign.members[id]?.name} de la partida? Sus personajes se quedan.`) && act.removeMember(id)}
                >
                  Echar
                </button>
              )}
            </div>
          ))}
          {campaign.memberIds.length === 1 && campaign.memberIds[0] === uid && <p className="hint">De momento solo estás tú.</p>}
        </section>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!statError && !initError) save()
        }}
      >
        <div className="settings-grid">
          <section className="panel">
            <h3>Partida</h3>
            <label>
              Nombre
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
            </label>
            <label>
              Nombre del dinero
              <input value={currency} onChange={(e) => setCurrency(e.target.value)} maxLength={30} placeholder="monedas, coronas, piezas de oro…" />
            </label>
          </section>
          <section className="panel">
            <h3>Tiradas</h3>
            <label>
              Al pulsar una estadística <span className="hint">({'{stat}'} es su valor)</span>
              <input value={statRoll} onChange={(e) => setStatRoll(e.target.value)} className="mono" />
            </label>
            {statError && <p className="error">{statError}</p>}
            <label>
              Iniciativa en combate
              <input value={initRoll} onChange={(e) => setInitRoll(e.target.value)} className="mono" />
            </label>
            {initError && <p className="error">{initError}</p>}
          </section>
          <section className="panel">
            <h3>Estadísticas</h3>
            <p className="hint">Las que tienen todas las fichas. Renombrarlas o reordenarlas no borra los valores; quitar una la quita de todas.</p>
            <FieldListEditor value={stats} onChange={setStats} addLabel="Añadir estadística" hintPlaceholder={defaultHint} />
          </section>
          <section className="panel rules-panel">
            <h3>Reglas de combate</h3>
            <label className="check">
              <input type="checkbox" checked={rules.enabled} onChange={(e) => setRule({ enabled: e.target.checked })} />
              Usar las reglas (acciones con crítico y pifia, vida y puntos calculados)
            </label>
            {rules.enabled && (
              <>
                <div className="rules-grid">
                  <StatSelect label="Orden de turno" value={rules.orderStat} stats={named} onChange={(orderStat) => setRule({ orderStat })} />
                  <StatSelect label="Defender" value={rules.defenseStat} stats={named} onChange={(defenseStat) => setRule({ defenseStat })} />
                  <StatSelect label="Curar y bufar" value={rules.healStat} stats={named} onChange={(healStat) => setRule({ healStat })} />
                  <StatSelect label="La vida depende de" value={rules.hpStat} stats={named} onChange={(hpStat) => setRule({ hpStat })} />
                </div>
                <div>
                  <span className="label-text">Se puede atacar con</span>
                  <div className="chips">
                    {named.map((s) => (
                      <label key={s.id} className="check chip-check">
                        <input
                          type="checkbox"
                          checked={rules.attackStats.includes(s.id)}
                          onChange={(e) => setRule({ attackStats: e.target.checked ? [...rules.attackStats, s.id] : rules.attackStats.filter((x) => x !== s.id) })}
                        />
                        {s.name}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="rules-grid numbers">
                  <NumField label="Puntos a repartir" value={rules.pointBudget} onChange={(pointBudget) => setRule({ pointBudget })} />
                  <NumField label="Mínimo por estadística" value={rules.statMin} onChange={(statMin) => setRule({ statMin })} />
                  <NumField label="Máximo por estadística" value={rules.statMax} onChange={(statMax) => setRule({ statMax })} />
                  <NumField label="Máximo de la principal" value={rules.mainMax} onChange={(mainMax) => setRule({ mainMax })} />
                  <NumField label="Vida base" value={rules.hpBase} onChange={(hpBase) => setRule({ hpBase })} />
                  <NumField label="Vida por punto" value={rules.hpPerPoint} onChange={(hpPerPoint) => setRule({ hpPerPoint })} />
                  <NumField label="Vida que quita una pifia" value={rules.fumbleDamage} onChange={(fumbleDamage) => setRule({ fumbleDamage })} />
                </div>
                <label className="check">
                  <input type="checkbox" checked={rules.enemiesFirst} onChange={(e) => setRule({ enemiesFirst: e.target.checked })} />
                  En cada ronda, los enemigos van primero
                </label>
                <label className="check">
                  <input type="checkbox" checked={rules.deathSaves} onChange={(e) => setRule({ deathSaves: e.target.checked })} />
                  A 0 de vida, los personajes caen inconscientes y tiran contra la muerte (como en D&D)
                </label>
                <p className="hint">
                  Crítico (un 20 en el dado): 20 + el doble de la estadística. Pifia (un 1): pierde {rules.fumbleDamage} de vida. Vida máxima: {rules.hpBase} +{' '}
                  {named.find((s) => s.id === rules.hpStat)?.name ?? '?'} × {rules.hpPerPoint}.
                </p>
              </>
            )}
          </section>
          <section className="panel">
            <h3>Textos de la ficha</h3>
            <p className="hint">Bloques de texto libre (el inventario va aparte, como lista de objetos).</p>
            <FieldListEditor value={sections} onChange={setSections} addLabel="Añadir sección" />
          </section>
        </div>

        <div className="sticky-actions">
          {msg && <span className="ok">{msg}</span>}
          {error && <span className="error">{error}</span>}
          <button className="btn primary" disabled={Boolean(statError || initError)}>
            Guardar cambios
          </button>
        </div>
      </form>
    </div>
  )
}

function StatSelect({ label, value, stats, onChange }: { label: string; value: string; stats: FieldDef[]; onChange: (id: string) => void }) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {stats.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  )
}

function NumField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label>
      {label}
      <NumInput value={value} onChange={onChange} />
    </label>
  )
}
