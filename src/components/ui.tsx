import { useEffect, useRef, useState, type ReactNode } from 'react'
import { imageToDataUrl } from '../lib/image'
import { useDebounced } from '../lib/hooks'
import { newId } from '../lib/data'
import type { FieldDef } from '../lib/types'

/** Imagen cuadrada con la inicial del nombre si no hay dibujo. */
export function Portrait({ src, name, size = 'md' }: { src?: string; name: string; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <div className={`portrait portrait-${size}`}>
      {src ? <img src={src} alt={name} /> : <span>{(name.trim()[0] ?? '?').toUpperCase()}</span>}
    </div>
  )
}

export function ImagePicker({ value, name, onChange }: { value: string; name: string; onChange: (v: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function pick(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      onChange(await imageToDataUrl(file))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido leer la imagen')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="image-picker"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        pick(e.dataTransfer.files[0])
      }}
    >
      <Portrait src={value} name={name} size="lg" />
      <div className="row">
        <button type="button" className="btn small" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? 'Cargando…' : value ? 'Cambiar imagen' : 'Subir imagen'}
        </button>
        {value && (
          <button type="button" className="btn small ghost" onClick={() => onChange('')}>
            Quitar
          </button>
        )}
      </div>
      <p className="hint">O arrastra la imagen aquí</p>
      {error && <p className="error">{error}</p>}
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  )
}

/** Cuaderno privado: solo lo ve quien lo escribe. Se guarda solo al dejar de escribir. */
export function PrivateNotes({
  title,
  value,
  onSave,
}: {
  title: string
  value: string
  onSave: (text: string) => Promise<void>
}) {
  const [text, setText] = useState(value)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const dirty = useRef(false)

  // Si cambia desde otra pestaña y aquí no se está escribiendo, se actualiza.
  useEffect(() => {
    if (!dirty.current) setText(value)
  }, [value])

  const save = useDebounced((t: string) => {
    setStatus('saving')
    onSave(t)
      .then(() => {
        dirty.current = false
        setStatus('saved')
      })
      .catch(() => setStatus('error'))
  }, 700)

  return (
    <section className="panel notes">
      <header className="panel-head">
        <h3>{title}</h3>
        <span className="hint">
          🔒 Solo lo ves tú
          {status === 'saving' && ' · Guardando…'}
          {status === 'saved' && ' · Guardado'}
          {status === 'error' && ' · No se ha podido guardar'}
        </span>
      </header>
      <textarea
        value={text}
        placeholder="Apunta aquí lo que vas descubriendo…"
        rows={6}
        onChange={(e) => {
          dirty.current = true
          setText(e.target.value)
          save(e.target.value)
        }}
      />
    </section>
  )
}

/** Lista editable de campos (estadísticas o secciones): renombrar, reordenar, quitar y añadir. */
export function FieldListEditor({ value, onChange, addLabel }: { value: FieldDef[]; onChange: (v: FieldDef[]) => void; addLabel: string }) {
  const move = (i: number, d: number) => {
    const next = [...value]
    const [item] = next.splice(i, 1)
    next.splice(i + d, 0, item)
    onChange(next)
  }
  return (
    <div className="field-list">
      {value.map((f, i) => (
        <div className="row" key={f.id}>
          <input value={f.name} onChange={(e) => onChange(value.map((x) => (x.id === f.id ? { ...x, name: e.target.value } : x)))} />
          <button type="button" className="btn icon ghost" title="Subir" disabled={i === 0} onClick={() => move(i, -1)}>
            ↑
          </button>
          <button type="button" className="btn icon ghost" title="Bajar" disabled={i === value.length - 1} onClick={() => move(i, 1)}>
            ↓
          </button>
          <button type="button" className="btn icon ghost danger" title="Quitar" onClick={() => onChange(value.filter((x) => x.id !== f.id))}>
            ✕
          </button>
        </div>
      ))}
      <button type="button" className="btn small ghost" onClick={() => onChange([...value, { id: newId(), name: '' }])}>
        + {addLabel}
      </button>
    </div>
  )
}

export function TagsInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState('')
  const add = () => {
    const t = text.trim()
    if (t && !value.includes(t)) onChange([...value, t])
    setText('')
  }
  return (
    <div className="tags-input">
      {value.map((t) => (
        <span className="tag" key={t}>
          {t}
          <button type="button" onClick={() => onChange(value.filter((x) => x !== t))} aria-label={`Quitar ${t}`}>
            ×
          </button>
        </span>
      ))}
      <input
        value={text}
        placeholder="Añadir etiqueta y pulsar Intro"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault()
            add()
          }
        }}
        onBlur={add}
      />
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

export function Loading() {
  return <div className="empty">Cargando…</div>
}
