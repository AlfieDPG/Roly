import { updateDoc, setDoc } from 'firebase/firestore'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Empty, ImagePicker, Loading, Portrait, PrivateNotes } from '../components/ui'
import { memberName, useCampaign } from '../lib/campaign'
import { createCharacter, deleteCharacter, subDoc } from '../lib/data'
import { statFormula } from '../lib/dice'
import { useDoc } from '../lib/hooks'
import type { Character, Sheet } from '../lib/types'

export function CharacterList() {
  const { campaign, characters, uid } = useCampaign()
  const nav = useNavigate()
  const [busy, setBusy] = useState(false)

  async function create() {
    const name = prompt('Nombre del personaje')?.trim()
    if (!name) return
    setBusy(true)
    try {
      nav(await createCharacter(campaign.id, uid, name))
    } finally {
      setBusy(false)
    }
  }

  const mine = characters.filter((c) => c.ownerId === uid)
  const others = characters.filter((c) => c.ownerId !== uid)

  return (
    <div className="page">
      <header className="page-head">
        <h1>Fichas</h1>
        <button className="btn primary" onClick={create} disabled={busy}>
          + Nueva ficha
        </button>
      </header>
      {characters.length === 0 && <Empty>Nadie ha creado su ficha todavía.</Empty>}
      {mine.length > 0 && (
        <>
          <h2 className="section-title">Tuyas</h2>
          <CardGrid list={mine} />
        </>
      )}
      {others.length > 0 && (
        <>
          <h2 className="section-title">Del resto del grupo</h2>
          <CardGrid list={others} />
        </>
      )}
    </div>
  )
}

function CardGrid({ list }: { list: Character[] }) {
  const { campaign } = useCampaign()
  return (
    <div className="grid">
      {list.map((c) => (
        <Link key={c.id} to={c.id} className="card char-card">
          <Portrait src={c.image} name={c.name} />
          <div>
            <h3>{c.name}</h3>
            {c.concept && <p className="concept">{c.concept}</p>}
            <p className="hint">
              {memberName(campaign, c.ownerId)}
              {!c.sheetPublic && ' · 🔒 ficha privada'}
            </p>
          </div>
        </Link>
      ))}
    </div>
  )
}

export function CharacterSheet() {
  const { id = '' } = useParams()
  const { campaign, characters, uid, isGM, notes, saveNote } = useCampaign()
  const character = characters.find((c) => c.id === id)
  const canEdit = Boolean(character && (character.ownerId === uid || isGM))
  const canRead = Boolean(character && (character.sheetPublic || canEdit))
  const sheet = useDoc<Sheet>(canRead ? subDoc(campaign.id, 'sheets', id) : null, `sheet:${campaign.id}:${id}:${canRead}`)
  const [editing, setEditing] = useState(false)
  const nav = useNavigate()

  if (!character) return <div className="page"><Empty>Esta ficha no existe o la han borrado. <Link to="..">Volver</Link></Empty></div>

  return (
    <div className="page">
      <Link to=".." relative="path" className="back">
        ← Fichas
      </Link>
      {editing && sheet.data ? (
        <SheetEditor character={character} sheet={sheet.data} onDone={() => setEditing(false)} />
      ) : (
        <>
          <header className="sheet-head">
            <Portrait src={character.image} name={character.name} size="lg" />
            <div className="sheet-title">
              <h1>{character.name}</h1>
              {character.concept && <p className="concept">{character.concept}</p>}
              <p className="hint">
                De {memberName(campaign, character.ownerId)}
                {!character.sheetPublic && ' · 🔒 Ficha privada: solo la ven su dueño y el máster'}
              </p>
              {canEdit && (
                <div className="row">
                  <button className="btn" onClick={() => setEditing(true)} disabled={!sheet.data}>
                    ✎ Editar ficha
                  </button>
                  <button
                    className="btn ghost danger"
                    onClick={async () => {
                      if (!confirm(`¿Borrar a ${character.name} para siempre?`)) return
                      await deleteCharacter(campaign.id, character.id)
                      nav('..', { relative: 'path' })
                    }}
                  >
                    Borrar
                  </button>
                </div>
              )}
            </div>
          </header>
          {!canRead ? (
            <Empty>La ficha de {character.name} es privada. Apunta abajo lo que vayas descubriendo.</Empty>
          ) : sheet.loading ? (
            <Loading />
          ) : sheet.data ? (
            <SheetView character={character} sheet={sheet.data} canRoll={canEdit} />
          ) : (
            <Empty>No se ha podido cargar la ficha.</Empty>
          )}
        </>
      )}
      {character.ownerId !== uid && (
        <PrivateNotes
          title={`Lo que sabes de ${character.name}`}
          value={notes[character.id] ?? ''}
          onSave={(t) => saveNote(character.id, t)}
        />
      )}
    </div>
  )
}

function SheetView({ character, sheet, canRoll }: { character: Character; sheet: Sheet; canRoll: boolean }) {
  const { campaign, roll } = useCampaign()
  const [error, setError] = useState('')
  const stats = [
    ...campaign.statDefs.map((d) => ({ key: d.id, name: d.name, value: sheet.stats[d.id] ?? 0 })),
    ...sheet.extraStats.map((s, i) => ({ key: `x${i}`, name: s.name, value: s.value })),
  ]

  async function rollStat(name: string, value: number) {
    setError((await roll({ expr: statFormula(campaign.statRoll, value), label: name, character: character.name })) ?? '')
  }

  return (
    <>
      <section className="panel">
        <header className="panel-head">
          <h3>Estadísticas</h3>
          {canRoll && <span className="hint">Pulsa una para tirar {campaign.statRoll.replace('{stat}', 'valor')}</span>}
        </header>
        <div className="stats">
          {stats.map((s) =>
            canRoll ? (
              <button key={s.key} className="stat" onClick={() => rollStat(s.name, s.value)} title={`Tirar ${s.name}`}>
                <span className="stat-value">{s.value}</span>
                <span className="stat-name">{s.name}</span>
              </button>
            ) : (
              <div key={s.key} className="stat">
                <span className="stat-value">{s.value}</span>
                <span className="stat-name">{s.name}</span>
              </div>
            ),
          )}
        </div>
        {error && <p className="error">{error}</p>}
      </section>
      <div className="sections">
        {campaign.sectionDefs.map((d) => (
          <section className="panel" key={d.id}>
            <h3>{d.name}</h3>
            {sheet.sections[d.id]?.trim() ? <p className="prose">{sheet.sections[d.id]}</p> : <p className="hint">Vacío</p>}
          </section>
        ))}
      </div>
    </>
  )
}

function SheetEditor({ character, sheet, onDone }: { character: Character; sheet: Sheet; onDone: () => void }) {
  const { campaign } = useCampaign()
  const [c, setC] = useState({ name: character.name, concept: character.concept, image: character.image, sheetPublic: character.sheetPublic })
  const [s, setS] = useState<Sheet>({ stats: { ...sheet.stats }, extraStats: [...sheet.extraStats], sections: { ...sheet.sections } })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    setBusy(true)
    setError('')
    try {
      await updateDoc(subDoc(campaign.id, 'characters', character.id), { ...c, name: c.name.trim() || character.name })
      await setDoc(subDoc(campaign.id, 'sheets', character.id), {
        ...s,
        extraStats: s.extraStats.filter((x) => x.name.trim()),
      })
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido guardar')
    } finally {
      setBusy(false)
    }
  }

  const num = (v: string) => (v === '' || v === '-' ? 0 : Number(v) || 0)

  return (
    <form
      className="editor"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <div className="editor-top">
        <ImagePicker value={c.image} name={c.name} onChange={(image) => setC({ ...c, image })} />
        <div className="editor-fields">
          <label>
            Nombre
            <input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} maxLength={60} />
          </label>
          <label>
            Concepto <span className="hint">(una línea: raza, oficio, lo que le define)</span>
            <input value={c.concept} onChange={(e) => setC({ ...c, concept: e.target.value })} maxLength={120} />
          </label>
          <label className="check">
            <input type="checkbox" checked={c.sheetPublic} onChange={(e) => setC({ ...c, sheetPublic: e.target.checked })} />
            Los demás jugadores pueden ver la ficha entera
          </label>
          <p className="hint">Si lo desmarcas, solo verán el nombre, el concepto y la imagen. El máster siempre la ve.</p>
        </div>
      </div>

      <section className="panel">
        <h3>Estadísticas</h3>
        <div className="stats edit">
          {campaign.statDefs.map((d) => (
            <label key={d.id} className="stat">
              <input
                type="number"
                className="stat-value"
                value={s.stats[d.id] ?? 0}
                onChange={(e) => setS({ ...s, stats: { ...s.stats, [d.id]: num(e.target.value) } })}
              />
              <span className="stat-name">{d.name}</span>
            </label>
          ))}
        </div>
        <h4>Estadísticas propias de este personaje</h4>
        <p className="hint">Para lo que solo tenga él (una habilidad especial, un poder…). Las comunes las cambia el máster en Ajustes.</p>
        {s.extraStats.map((x, i) => (
          <div className="row" key={i}>
            <input
              value={x.name}
              placeholder="Nombre"
              onChange={(e) => setS({ ...s, extraStats: s.extraStats.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) })}
            />
            <input
              type="number"
              className="narrow"
              value={x.value}
              onChange={(e) => setS({ ...s, extraStats: s.extraStats.map((y, j) => (j === i ? { ...y, value: num(e.target.value) } : y)) })}
            />
            <button type="button" className="btn icon ghost danger" onClick={() => setS({ ...s, extraStats: s.extraStats.filter((_, j) => j !== i) })}>
              ✕
            </button>
          </div>
        ))}
        <button type="button" className="btn small ghost" onClick={() => setS({ ...s, extraStats: [...s.extraStats, { name: '', value: 0 }] })}>
          + Añadir estadística propia
        </button>
      </section>

      <div className="sections">
        {campaign.sectionDefs.map((d) => (
          <label className="panel" key={d.id}>
            <h3>{d.name}</h3>
            <textarea rows={7} value={s.sections[d.id] ?? ''} onChange={(e) => setS({ ...s, sections: { ...s.sections, [d.id]: e.target.value } })} />
          </label>
        ))}
      </div>

      <div className="sticky-actions">
        {error && <span className="error">{error}</span>}
        <button type="button" className="btn ghost" onClick={onDone}>
          Cancelar
        </button>
        <button className="btn primary" disabled={busy}>
          {busy ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  )
}
