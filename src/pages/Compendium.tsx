import { setDoc } from 'firebase/firestore'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Empty, ImagePicker, Loading, Portrait, PrivateNotes, TagsInput } from '../components/ui'
import { memberName, useCampaign } from '../lib/campaign'
import { deleteEntry, entriesQuery, saveEntry, subDoc } from '../lib/data'
import { useDoc, useQuery } from '../lib/hooks'
import type { Entry, EntryKind } from '../lib/types'

const TEXT = {
  npc: { title: 'Personajes', one: 'personaje', new: 'Nuevo personaje', empty: 'Todavía no habéis apuntado a nadie. Cada persona que conozcáis en la partida, aquí.' },
  region: { title: 'Regiones', one: 'región', new: 'Nueva región', empty: 'Todavía no hay regiones. Ciudades, reinos, mazmorras, facciones…' },
}

/** Todas las entradas que el usuario puede ver, de los dos tipos (para enlazar PNJs con regiones). */
function useEntries() {
  const { campaign, isGM } = useCampaign()
  return useQuery<Entry>(entriesQuery(campaign.id, isGM), `entries:${campaign.id}:${isGM}`)
}

export function EntryList({ kind }: { kind: EntryKind }) {
  const { isGM, notes } = useCampaign()
  const { data, loading } = useEntries()
  const [search, setSearch] = useState('')
  const [tag, setTag] = useState('')

  const ofKind = data.filter((e) => e.kind === kind)
  const regions = new Map(data.filter((e) => e.kind === 'region').map((r) => [r.id, r.name]))
  const tags = [...new Set(ofKind.flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b, 'es'))
  const q = search.trim().toLowerCase()
  const shown = ofKind
    .filter((e) => !tag || e.tags.includes(tag))
    .filter((e) => !q || [e.name, e.summary, e.description, ...e.tags, notes[e.id] ?? ''].join(' ').toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))

  return (
    <div className="page">
      <header className="page-head">
        <h1>{TEXT[kind].title}</h1>
        <Link className="btn primary" to="nuevo">
          + {TEXT[kind].new}
        </Link>
      </header>
      <div className="filters">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar (también en tus notas)…" />
        {tags.length > 0 && (
          <div className="tag-filter">
            <button className={`tag ${!tag ? 'active' : ''}`} onClick={() => setTag('')}>
              Todas
            </button>
            {tags.map((t) => (
              <button key={t} className={`tag ${tag === t ? 'active' : ''}`} onClick={() => setTag(tag === t ? '' : t)}>
                {t}
              </button>
            ))}
          </div>
        )}
      </div>
      {loading ? (
        <Loading />
      ) : ofKind.length === 0 ? (
        <Empty>{TEXT[kind].empty}</Empty>
      ) : shown.length === 0 ? (
        <Empty>No hay nada que coincida.</Empty>
      ) : (
        <div className="grid">
          {shown.map((e) => (
            <Link key={e.id} to={e.id} className={`card char-card ${e.revealed ? '' : 'hidden-entry'}`}>
              <Portrait src={e.image} name={e.name} />
              <div>
                <h3>
                  {e.name}
                  {isGM && !e.revealed && <span className="badge">Oculto</span>}
                </h3>
                {e.summary && <p className="concept">{e.summary}</p>}
                {kind === 'npc' && e.regionId && regions.get(e.regionId) && <p className="hint">📍 {regions.get(e.regionId)}</p>}
                {e.tags.length > 0 && (
                  <div className="tags">
                    {e.tags.map((t) => (
                      <span key={t} className="tag">
                        {t}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

export function EntryDetail({ kind }: { kind: EntryKind }) {
  const { id = '' } = useParams()
  const { campaign, isGM, uid, notes, saveNote } = useCampaign()
  const { data, loading } = useEntries()
  const isNew = id === 'nuevo'
  const entry = data.find((e) => e.id === id)
  const [editing, setEditing] = useState(false)
  const nav = useNavigate()

  if (isNew) {
    return (
      <div className="page">
        <Link to=".." relative="path" className="back">
          ← {TEXT[kind].title}
        </Link>
        <EntryEditor kind={kind} entry={null} all={data} onDone={(newId) => nav(newId ? `../${newId}` : '..', { relative: 'path', replace: true })} />
      </div>
    )
  }
  if (loading) return <Loading />
  if (!entry || entry.kind !== kind)
    return (
      <div className="page">
        <Empty>
          No existe, el máster lo ha ocultado o lo han borrado. <Link to=".." relative="path">Volver</Link>
        </Empty>
      </div>
    )

  const region = data.find((e) => e.id === entry.regionId)
  const people = kind === 'region' ? data.filter((e) => e.kind === 'npc' && e.regionId === entry.id) : []
  const canEdit = isGM || entry.revealed
  const canDelete = isGM || entry.createdBy === uid

  return (
    <div className="page">
      <Link to=".." relative="path" className="back">
        ← {TEXT[kind].title}
      </Link>
      {editing ? (
        <EntryEditor kind={kind} entry={entry} all={data} onDone={() => setEditing(false)} />
      ) : (
        <>
          <header className="sheet-head">
            <Portrait src={entry.image} name={entry.name} size="lg" />
            <div className="sheet-title">
              <h1>
                {entry.name}
                {!entry.revealed && <span className="badge">Oculto a los jugadores</span>}
              </h1>
              {entry.summary && <p className="concept">{entry.summary}</p>}
              {region && (
                <p>
                  📍 <Link to={`../../regiones/${region.id}`} relative="path">{region.name}</Link>
                </p>
              )}
              {entry.tags.length > 0 && (
                <div className="tags">
                  {entry.tags.map((t) => (
                    <span key={t} className="tag">
                      {t}
                    </span>
                  ))}
                </div>
              )}
              <p className="hint">Añadido por {memberName(campaign, entry.createdBy)}</p>
              <div className="row">
                {canEdit && (
                  <button className="btn" onClick={() => setEditing(true)}>
                    ✎ Editar
                  </button>
                )}
                {canDelete && (
                  <button
                    className="btn ghost danger"
                    onClick={async () => {
                      if (!confirm(`¿Borrar «${entry.name}» para todos?`)) return
                      await deleteEntry(campaign.id, entry.id, isGM)
                      nav('..', { relative: 'path' })
                    }}
                  >
                    Borrar
                  </button>
                )}
              </div>
            </div>
          </header>
          <section className="panel">
            <h3>Lo que sabe el grupo</h3>
            {entry.description.trim() ? <p className="prose">{entry.description}</p> : <p className="hint">Nada todavía.</p>}
          </section>
          {people.length > 0 && (
            <section className="panel">
              <h3>Personajes de aquí</h3>
              <div className="chips">
                {people.map((p) => (
                  <Link key={p.id} to={`../../personajes/${p.id}`} relative="path" className="chip">
                    <Portrait src={p.image} name={p.name} size="sm" /> {p.name}
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      )}
      {isGM && <GMSecret id={entry.id} />}
      <PrivateNotes title="Tus notas" value={notes[entry.id] ?? ''} onSave={(t) => saveNote(entry.id, t)} />
    </div>
  )
}

function GMSecret({ id }: { id: string }) {
  const { campaign } = useCampaign()
  const ref = subDoc(campaign.id, 'secrets', id)
  const { data, loading } = useDoc<{ text: string }>(ref, `secret:${campaign.id}:${id}`)
  if (loading) return null
  return (
    <PrivateNotes
      title="Secretos del máster"
      value={data?.text ?? ''}
      onSave={(text) => setDoc(subDoc(campaign.id, 'secrets', id), { text })}
    />
  )
}

function EntryEditor({ kind, entry, all, onDone }: { kind: EntryKind; entry: Entry | null; all: Entry[]; onDone: (id?: string) => void }) {
  const { campaign, uid, isGM } = useCampaign()
  const [e, setE] = useState<Omit<Entry, 'id'>>(
    entry ?? { kind, name: '', image: '', summary: '', description: '', tags: [], regionId: '', revealed: true, createdBy: uid },
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const regions = useMemo(() => all.filter((r) => r.kind === 'region').sort((a, b) => a.name.localeCompare(b.name, 'es')), [all])

  async function save() {
    setBusy(true)
    setError('')
    try {
      // Se copia campo a campo para no guardar de vuelta el id ni la fecha que trae el documento leído.
      const id = await saveEntry(campaign.id, entry?.id ?? null, {
        kind: e.kind,
        name: e.name.trim(),
        image: e.image,
        summary: e.summary,
        description: e.description,
        tags: e.tags,
        regionId: e.regionId,
        revealed: e.revealed,
        createdBy: e.createdBy,
      })
      onDone(entry ? undefined : id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido guardar')
      setBusy(false)
    }
  }

  return (
    <form
      className="editor"
      onSubmit={(ev) => {
        ev.preventDefault()
        save()
      }}
    >
      <div className="editor-top">
        <ImagePicker value={e.image} name={e.name} onChange={(image) => setE({ ...e, image })} />
        <div className="editor-fields">
          <label>
            Nombre
            <input value={e.name} onChange={(ev) => setE({ ...e, name: ev.target.value })} autoFocus maxLength={80} />
          </label>
          <label>
            Resumen <span className="hint">(una línea)</span>
            <input
              value={e.summary}
              onChange={(ev) => setE({ ...e, summary: ev.target.value })}
              maxLength={140}
              placeholder={kind === 'npc' ? 'Posadera de Villaroble, nos debe un favor' : 'Puerto pirata al sur del continente'}
            />
          </label>
          {kind === 'npc' && (
            <label>
              Región
              <select value={e.regionId} onChange={(ev) => setE({ ...e, regionId: ev.target.value })}>
                <option value="">Sin región</option>
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Etiquetas
            <TagsInput value={e.tags} onChange={(tags) => setE({ ...e, tags })} />
          </label>
          {isGM && (
            <label className="check">
              <input type="checkbox" checked={!e.revealed} onChange={(ev) => setE({ ...e, revealed: !ev.target.checked })} />
              Ocultar a los jugadores (solo lo verás tú hasta que lo reveles)
            </label>
          )}
        </div>
      </div>
      <label className="panel">
        <h3>Lo que sabe el grupo</h3>
        <textarea rows={10} value={e.description} onChange={(ev) => setE({ ...e, description: ev.target.value })} />
      </label>
      <div className="sticky-actions">
        {error && <span className="error">{error}</span>}
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Cancelar
        </button>
        <button className="btn primary" disabled={busy || !e.name.trim()}>
          {busy ? 'Guardando…' : 'Guardar'}
        </button>
      </div>
    </form>
  )
}
