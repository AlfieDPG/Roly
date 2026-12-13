import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDebounced } from '../lib/hooks'
import { ICON_BY_ID } from '../lib/itemIcons'
import { UI_ICONS, type UiIconName } from '../lib/uiIcons'
import { newId } from '../lib/ids'
import type { FieldDef } from '../lib/types'
import { ImageCropper } from './ImageCropper'

/** Imagen cuadrada (o redonda) con la inicial del nombre si no hay dibujo. */
export function Portrait({ src, name, size = 'md', round }: { src?: string; name: string; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; round?: boolean }) {
  return (
    <div className={`portrait portrait-${size} ${round ? 'round' : ''}`}>
      {src ? <img src={src} alt={name} draggable={false} /> : <span>{(name.trim()[0] ?? '?').toUpperCase()}</span>}
    </div>
  )
}

const openModals: symbol[] = []

export function Modal({ title, onClose, children, narrow, wide, className = '' }: { title?: string; onClose: () => void; children: ReactNode; narrow?: boolean; wide?: boolean; className?: string }) {
  useEffect(() => {
    // Escape solo cierra la ventana de más arriba (p. ej. los iconos, no el editor de debajo).
    const me = Symbol()
    openModals.push(me)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && openModals[openModals.length - 1] === me && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      openModals.splice(openModals.indexOf(me), 1)
    }
  }, [onClose])
  return createPortal(
    <div className="modal-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${narrow ? 'narrow' : ''} ${wide ? 'wide' : ''} ${className}`} role="dialog" aria-label={title}>
        {title && (
          <header className="modal-head">
            <h2>{title}</h2>
            <button className="btn icon ghost" onClick={onClose} aria-label="Cerrar">
              ✕
            </button>
          </header>
        )}
        {children}
      </div>
    </div>,
    document.body,
  )
}

/** Icono de la interfaz (game-icons.net), del color del texto. */
export function Icon({ name, size }: { name: UiIconName; size?: number | string }) {
  return <svg className="ui-icon" viewBox="0 0 512 512" width={size} height={size} aria-hidden dangerouslySetInnerHTML={{ __html: UI_ICONS[name] }} />
}

/** Icono de objeto de game-icons.net, o la imagen propia del objeto si la tiene. */
export function ItemIconView({ id, image, size = 28 }: { id: string; image?: string; size?: number }) {
  if (image) return <img className="item-icon item-img" src={image} alt="" width={size} height={size} draggable={false} />
  const icon = ICON_BY_ID[id]
  if (!icon) return <span className="item-icon empty" style={{ width: size, height: size }} />
  return (
    <svg className={`item-icon cat-${icon.cat}`} viewBox="0 0 512 512" width={size} height={size} aria-label={icon.label} dangerouslySetInnerHTML={{ __html: icon.body }} />
  )
}

export function HpBar({ hp, hpMax, small }: { hp: number | null; hpMax: number | null; small?: boolean }) {
  if (hp === null || !hpMax) return null
  const pct = Math.max(0, Math.min(100, (hp / hpMax) * 100))
  const tone = pct > 60 ? 'good' : pct > 25 ? 'mid' : 'low'
  return (
    <div className={`hp-bar ${tone} ${small ? 'small' : ''}`} title={`${hp} / ${hpMax}`}>
      <div style={{ width: `${pct}%` }} />
    </div>
  )
}

/**
 * Elegir imagen. Con `crop` abre el recortador cuadrado (retratos); sin él la reduce tal cual
 * (imágenes para el tablero).
 */
export function ImagePicker({
  value,
  name,
  onChange,
  round,
  size = 'xl',
}: {
  value: string
  name: string
  onChange: (v: string) => void
  round?: boolean
  size?: 'lg' | 'xl'
}) {
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')

  function pick(f: File | undefined) {
    setError('')
    if (!f) return
    if (!f.type.startsWith('image/')) return setError('Ese archivo no es una imagen')
    setFile(f)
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
      <button type="button" className="image-picker-face" onClick={() => input.current?.click()} title={value ? 'Cambiar imagen' : 'Subir imagen'}>
        <Portrait src={value} name={name || '?'} size={size} round={round} />
      </button>
      <span className="row tight image-picker-actions">
        <button type="button" className="btn small" onClick={() => input.current?.click()}>
          {value ? 'Cambiar imagen' : 'Subir imagen'}
        </button>
        {value && (
          <button type="button" className="btn small" onClick={() => onChange('')}>
            Quitar
          </button>
        )}
      </span>
      {error && <p className="error">{error}</p>}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          pick(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {file && (
        <ImageCropper
          file={file}
          round={round}
          onCancel={() => setFile(null)}
          onDone={(url) => {
            setFile(null)
            onChange(url)
          }}
        />
      )}
    </div>
  )
}

/** Cuaderno privado: solo lo ve quien lo escribe. Se guarda solo al dejar de escribir. */
export function PrivateNotes({ title, value, onSave, hint = 'Solo lo ves tú', rows = 5 }: { title: string; value: string; onSave: (text: string) => Promise<void>; hint?: string; rows?: number }) {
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
    <section className="notes">
      <header className="panel-head">
        <h3>{title}</h3>
        <span className="hint">
          {hint}
          {status === 'saving' && ' · Guardando…'}
          {status === 'saved' && ' · Guardado'}
          {status === 'error' && ' · No se ha podido guardar'}
        </span>
      </header>
      <textarea
        value={text}
        placeholder="Apunta aquí lo que vas descubriendo…"
        rows={rows}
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
export function FieldListEditor({ value, onChange, addLabel, hintPlaceholder }: { value: FieldDef[]; onChange: (v: FieldDef[]) => void; addLabel: string; hintPlaceholder?: (name: string) => string }) {
  const move = (i: number, d: number) => {
    const next = [...value]
    const [item] = next.splice(i, 1)
    next.splice(i + d, 0, item)
    onChange(next)
  }
  return (
    <div className="field-list">
      {value.map((f, i) => (
        <div className={`row field-row ${hintPlaceholder ? 'with-hint' : ''}`} key={f.id}>
          <input value={f.name} onChange={(e) => onChange(value.map((x) => (x.id === f.id ? { ...x, name: e.target.value } : x)))} />
          {hintPlaceholder && (
            <input
              className="field-hint"
              value={f.hint ?? ''}
              placeholder={hintPlaceholder(f.name) || 'Para qué sirve'}
              onChange={(e) => onChange(value.map((x) => (x.id === f.id ? { ...x, hint: e.target.value } : x)))}
              aria-label={`Para qué sirve ${f.name}`}
            />
          )}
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

/** Número con botones − y +. Guarda al salir del campo o con Intro. */
export function Stepper({ value, onChange, min, title, step = 1 }: { value: number; onChange: (v: number) => void; min?: number; title: string; step?: number }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const set = (v: number) => onChange(min !== undefined ? Math.max(min, v) : v)
  return (
    <span className="stepper">
      <button type="button" className="btn icon ghost" onClick={() => set(value - step)} aria-label={`Restar ${title}`}>
        −
      </button>
      <input
        inputMode="numeric"
        value={text}
        aria-label={title}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const v = Number(text)
          if (Number.isFinite(v) && text.trim() !== '') set(Math.round(v))
          else setText(String(value))
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <button type="button" className="btn icon ghost" onClick={() => set(value + step)} aria-label={`Sumar ${title}`}>
        +
      </button>
    </span>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

export function Loading() {
  return <div className="empty">Cargando…</div>
}

/** Ojo para decidir si los demás ven una parte de la ficha. */
export function EyeToggle({ on, onChange, what }: { on: boolean; onChange: (on: boolean) => void; what: string }) {
  return (
    <button
      type="button"
      className={`eye-toggle ${on ? 'on' : ''}`}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onChange(!on)
      }}
      title={on ? `Los demás ven ${what}. Pulsa para ocultarlo` : `Solo lo veis tú y el máster. Pulsa para enseñar ${what} a todos`}
      aria-pressed={on}
    >
      <Icon name={on ? 'eyeball' : 'sight-disabled'} />
    </button>
  )
}

/** Botoncito «?» que enseña (o esconde) una explicación justo debajo. */
export function HelpTip({ children, label = 'Cómo se calcula' }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={`help-btn ${open ? 'on' : ''}`} onClick={() => setOpen(!open)} aria-label={label} title={label} aria-expanded={open}>
        ?
      </button>
      {open && <span className="help-text">{children}</span>}
    </>
  )
}

/** Muestras de color y, la última, un arcoíris que abre el selector de color del sistema. */
export function ColorChoice({ value, onChange, colors }: { value: string; onChange: (c: string) => void; colors: string[] }) {
  return (
    <div className="swatches" role="radiogroup" aria-label="Color">
      {colors.map((col) => (
        <button type="button" key={col} className={`swatch ${value === col ? 'selected' : ''}`} style={{ background: col }} onClick={() => onChange(col)} aria-label={`Color ${col}`} />
      ))}
      <label className="swatch multi" title="Elegir otro color">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff'} onChange={(e) => onChange(e.target.value)} aria-label="Otro color" />
      </label>
    </div>
  )
}

type NumInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'min' | 'max'> & {
  value: number
  onChange: (n: number) => void
  min?: number
  max?: number
}

/**
 * Campo de número que se deja vaciar y reescribir: al entrar se selecciona entero (escribes «5» y pone 5,
 * no «05»), y mientras está vacío no cambia nada. Al salir, si se ha quedado vacío, vuelve al valor que tenía.
 */
export function NumInput({ value, onChange, min, max, onFocus, onBlur, ...rest }: NumInputProps) {
  const [text, setText] = useState(String(value))
  const editing = useRef(false)
  useEffect(() => {
    if (!editing.current) setText(String(value))
  }, [value])
  const fit = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, Math.round(n)))
  return (
    <input
      {...rest}
      type="number"
      min={min}
      max={max}
      value={text}
      onFocus={(e) => {
        editing.current = true
        e.currentTarget.select()
        onFocus?.(e)
      }}
      onChange={(e) => {
        const t = e.target.value
        setText(t)
        const n = Number(t)
        if (t.trim() !== '' && Number.isFinite(n) && fit(n) !== value) onChange(fit(n))
      }}
      onBlur={(e) => {
        editing.current = false
        const n = Number(text)
        const v = text.trim() === '' || !Number.isFinite(n) ? value : fit(n)
        setText(String(v))
        if (v !== value) onChange(v)
        onBlur?.(e)
      }}
    />
  )
}
