import { useMemo, useState } from 'react'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { Empty, Icon, ImagePicker, Modal, Portrait, PrivateNotes, TagsInput } from '../components/ui'
import { setEntryRevealed, showToAll, useCampaign } from '../lib/campaign'
import { dragToBoard } from '../lib/dnd'
import type { TableOutlet } from './CampaignLayout'
import type { Entry, EntryKind } from '../lib/types'

const TEXT = {
  npc: {
    title: 'PNJ',
    new: 'Nuevo PNJ',
    empty: (gm: boolean) => (gm ? 'Todavía no hay nadie. Cada persona que conozcan en la partida, aquí.' : 'El máster aún no ha añadido a nadie.'),
  },
  region: {
    title: 'Regiones',
    new: 'Nueva región',
    empty: (gm: boolean) => (gm ? 'Todavía no hay regiones. Ciudades, reinos, mazmorras, facciones…' : 'El máster aún no ha añadido ninguna región.'),
  },
}

export function EntryList({ kind }: { kind: EntryKind }) {
  const { isGM, notes, entries } = useCampaign()
  const [creating, setCreating] = useState(false)
  const nav = useNavigate()
  const [search, setSearch] = useState('')
  const [tag, setTag] = useState('')

  const ofKind = entries.filter((e) => e.kind === kind)
  const regions = new Map(entries.filter((e) => e.kind === 'region').map((r) => [r.id, r.name]))
  const tags = [...new Set(ofKind.flatMap((e) => e.tags))].sort((a, b) => a.localeCompare(b, 'es'))
  const q = search.trim().toLowerCase()
  const shown = ofKind
    .filter((e) => !tag || e.tags.includes(tag))
    .filter((e) => !q || [e.name, e.summary, e.description, ...e.tags, notes[e.id] ?? ''].join(' ').toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))

  return (
    <div className="page">
      <header className="page-head">
        <h1 className={`section-title sec-${kind === 'npc' ? 'pnj' : 'regiones'}`}>
          <Icon name={kind === 'npc' ? 'two-shadows' : 'treasure-map'} /> {TEXT[kind].title}
        </h1>
        {isGM && (
          <button className="btn primary" onClick={() => setCreating(true)}>
            + {TEXT[kind].new}
          </button>
        )}
      </header>
      {creating && (
        <Modal title={TEXT[kind].new} onClose={() => setCreating(false)} wide>
          <EntryEditor
            kind={kind}
            entry={null}
            onDone={(newId) => {
              setCreating(false)
              if (newId) nav(newId)
            }}
          />
        </Modal>
      )}
      {ofKind.length > 0 && (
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
      )}
      {ofKind.length === 0 ? (
        <Empty>{TEXT[kind].empty(isGM)}</Empty>
      ) : shown.length === 0 ? (
        <Empty>No hay nada que coincida.</Empty>
      ) : (
        <div className="grid">
          {shown.map((e) => (
            <Link key={e.id} to={e.id} className={`card entry-card ${e.revealed ? '' : 'hidden-entry'}`} {...dragToBoard({ kind: 'npc', id: e.id }, isGM && kind === 'npc')}>
              <Portrait src={e.image} name={e.name} />
              <div>
                <h3>
                  {e.name}
                  {isGM && !e.revealed && <span className="badge">Oculto</span>}
                </h3>
                {e.summary && <p className="concept">{e.summary}</p>}
                {kind === 'npc' && e.regionId && regions.get(e.regionId) && <p className="hint with-icon"><Icon name="pin" /> {regions.get(e.regionId)}</p>}
                {notes[e.id]?.trim() && <p className="hint with-icon"><Icon name="quill" /> Tienes notas</p>}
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
  const { campaign, isGM, notes, secrets, entries, board, tokens, act } = useCampaign()
  const { placeEntry } = useOutletContext<TableOutlet>()
  const isNew = id === 'nuevo'
  const entry = entries.find((e) => e.id === id)
  const [editing, setEditing] = useState(false)
  const nav = useNavigate()
  const base = `/p/${campaign.id}`

  if (isNew) {
    if (!isGM) return <Empty>Solo el máster puede añadir.</Empty>
    return (
      <Modal title={TEXT[kind].new} onClose={() => nav('..', { relative: 'path', replace: true })} wide>
        <EntryEditor kind={kind} entry={null} onDone={(newId) => nav(newId ? `../${newId}` : '..', { relative: 'path', replace: true })} />
      </Modal>
    )
  }
  if (!entry || entry.kind !== kind)
    return (
      <div className="page">
        <Empty>
          No existe, está oculto o lo han borrado. <Link to=".." relative="path">Volver</Link>
        </Empty>
      </div>
    )

  const region = entries.find((e) => e.id === entry.regionId)
  const people = kind === 'region' ? entries.filter((e) => e.kind === 'npc' && e.regionId === entry.id) : []
  const shownToAll = board.spotlight?.kind === 'entry' && board.spotlight.id === entry.id

  return (
    <div className="page">
      <Link to=".." relative="path" className="back">
        ← {TEXT[kind].title}
      </Link>
      {editing && (
        <Modal title={`Editar ${entry.name}`} onClose={() => setEditing(false)} wide>
          <EntryEditor kind={kind} entry={entry} onDone={() => setEditing(false)} />
        </Modal>
      )}
      {(
        <>
          <header className="entry-head">
            <div {...dragToBoard({ kind: 'npc', id: entry.id }, isGM && kind === 'npc')}>
              <Portrait src={entry.image} name={entry.name} size="xl" />
            </div>
            <div className="entry-title">
              <h1>
                {entry.name}
                {!entry.revealed && <span className="badge">Oculto a los jugadores</span>}
              </h1>
              {entry.summary && <p className="concept">{entry.summary}</p>}
              {region && (
                <p>
                  <Icon name="pin" /> <Link to={`${base}/regiones/${region.id}`}>{region.name}</Link>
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
              {isGM && (
                <div className="row wrap">
                  <button className="btn primary" onClick={() => setEditing(true)}>
                    <Icon name="quill-ink" /> Editar
                  </button>
                  {kind === 'npc' && (
                    <button className="btn" onClick={() => placeEntry(entry)} title="Ponerlo en el centro de la vista y revelarlo (o arrastra su retrato al tablero)">
                      <Icon name="meeple" /> Al tablero{tokens.some((t) => t.refId === entry.id) ? ' (otra vez)' : ''}
                    </button>
                  )}
                  <button
                    className="btn"
                    onClick={async () => {
                      // Para enseñarlo a todos, los jugadores tienen que poder leerlo.
                      if (!shownToAll) await setEntryRevealed(act, entry, true)
                      await showToAll(act, shownToAll ? null : { kind: 'entry', id: entry.id })
                    }}
                  >
                    {shownToAll ? 'Dejar de mostrar' : 'Mostrar a todos'}
                  </button>
                  <button className="btn ghost" onClick={() => setEntryRevealed(act, entry, !entry.revealed)}>
                    <Icon name={entry.revealed ? 'sight-disabled' : 'eyeball'} /> {entry.revealed ? 'Ocultar a los jugadores' : 'Revelar a los jugadores'}
                  </button>
                  <button
                    className="btn ghost danger"
                    onClick={async () => {
                      if (!confirm(`¿Borrar «${entry.name}» para todos?`)) return
                      await act.deleteEntry(entry.id)
                      nav('..', { relative: 'path' })
                    }}
                  >
                    Borrar
                  </button>
                </div>
              )}
            </div>
          </header>
          {entry.description.trim() && (
            <section className="panel">
              <h3>Lo que sabe el grupo</h3>
              <p className="prose">{entry.description}</p>
            </section>
          )}
          {people.length > 0 && (
            <section className="panel">
              <h3>PNJ de aquí</h3>
              <div className="chips">
                {people.map((p) => (
                  <Link key={p.id} to={`${base}/pnj/${p.id}`} className="chip">
                    <Portrait src={p.image} name={p.name} size="xs" round /> {p.name}
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      )}
      <div className="panel">
        {isGM ? (
          <PrivateNotes title="Secretos del máster" hint="Solo lo ves tú, el máster" value={secrets[entry.id] ?? ''} onSave={(t) => act.saveSecret(entry.id, t)} />
        ) : (
          <PrivateNotes title="Tus notas" value={notes[entry.id] ?? ''} onSave={(t) => act.saveNote(entry.id, t)} />
        )}
      </div>
    </div>
  )
}

const strip = (e: Entry): Omit<Entry, 'id'> => ({
  kind: e.kind,
  name: e.name,
  image: e.image,
  summary: e.summary,
  description: e.description,
  tags: e.tags,
  regionId: e.regionId,
  revealed: e.revealed,
  createdBy: e.createdBy,
})

function EntryEditor({ kind, entry, onDone }: { kind: EntryKind; entry: Entry | null; onDone: (id?: string) => void }) {
  const { uid, entries, act } = useCampaign()
  const [e, setE] = useState<Omit<Entry, 'id'>>(
    entry ? strip(entry) : { kind, name: '', image: '', summary: '', description: '', tags: [], regionId: '', revealed: false, createdBy: uid },
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const regions = useMemo(() => entries.filter((r) => r.kind === 'region').sort((a, b) => a.name.localeCompare(b.name, 'es')), [entries])

  async function save() {
    setBusy(true)
    setError('')
    try {
      const id = await act.saveEntry(entry?.id ?? null, { ...e, name: e.name.trim() })
      onDone(entry ? undefined : id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido guardar')
      setBusy(false)
    }
  }

  return (
    <form
      className="entry-editor"
      onSubmit={(ev) => {
        ev.preventDefault()
        save()
      }}
    >
      <div className="entry-editor-top">
        <ImagePicker value={e.image} name={e.name} onChange={(image) => setE({ ...e, image })} size="lg" />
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
          <label className="check">
            <input type="checkbox" checked={!e.revealed} onChange={(ev) => setE({ ...e, revealed: !ev.target.checked })} />
            Oculto a los jugadores (se revela solo al ponerlo en el tablero o al mostrarlo a todos)
          </label>
        </div>
      </div>
      <label className="panel">
        <h3>
          Lo que sabe el grupo <span className="hint">(lo ven los jugadores cuando se revela; lo secreto, en «Secretos del máster»)</span>
        </h3>
        <textarea rows={8} value={e.description} onChange={(ev) => setE({ ...e, description: ev.target.value })} />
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
