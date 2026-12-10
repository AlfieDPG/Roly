import { useState } from 'react'
import { useCampaign } from '../lib/campaign'
import { CONDITIONS, conditionTitle, makeCondition, saveTokenConditions, tokenConditions } from '../lib/conditions'
import type { Character, Condition, Token } from '../lib/types'

/** Los estados de alguien, en pequeñito (para fichas, tablero y combate). */
export function ConditionChips({ list }: { list: Condition[] }) {
  if (!list.length) return null
  return (
    <span className="cond-chips">
      {list.map((c) => (
        <span key={c.id} className="cond-chip" title={conditionTitle(c)}>
          {c.icon} {c.name}
          {c.rounds !== null && <small>{c.rounds}</small>}
        </span>
      ))}
    </span>
  )
}

/**
 * Poner y quitar estados (solo el máster). Se guarda al momento. Vale para una ficha del tablero
 * o, sin ficha, para un personaje jugador.
 */
export function ConditionEditor({ token, character }: { token?: Token; character?: Character }) {
  const { characters, act } = useCampaign()
  const list = token ? tokenConditions(token, characters) : (character?.conditions ?? [])
  const save = (next: Condition[]) => (token ? saveTokenConditions(act, token, next) : character ? act.saveCharacter(character.id, { conditions: next }) : Promise.resolve())
  const [pick, setPick] = useState(CONDITIONS[0].name)
  const [rounds, setRounds] = useState('3')
  const preset = CONDITIONS.find((c) => c.name === pick) ?? CONDITIONS[0]
  const [dot, setDot] = useState('')
  const [adding, setAdding] = useState(false)

  function add() {
    const r = rounds.trim() === '' ? null : Math.max(1, Number(rounds) || 1)
    const c = makeCondition(preset, r)
    if (preset.dot && dot.trim() !== '') c.dot = Math.max(0, Number(dot) || 0)
    save([...list.filter((x) => x.name !== c.name), c])
    setAdding(false)
  }

  // Compacto: lo normal es tener uno o dos estados, así que el formulario solo sale al pulsar «+».
  return (
    <div className="cond-editor">
      <div className="cond-line">
        <span className="label-text">Estados</span>
        {list.length === 0 && !adding && <span className="hint">ninguno</span>}
        {list.map((c) => (
          <span key={c.id} className="cond-chip" title={conditionTitle(c)}>
            {c.icon} {c.name}
            {c.rounds !== null && <small>{c.rounds}</small>}
            <button type="button" onClick={() => save(list.filter((x) => x.id !== c.id))} aria-label={`Quitar ${c.name}`}>
              ✕
            </button>
          </span>
        ))}
        <button type="button" className={`btn icon small cond-plus ${adding ? 'active' : ''}`} onClick={() => setAdding(!adding)} title="Poner un estado" aria-label="Poner un estado">
          {adding ? '−' : '+'}
        </button>
      </div>
      {adding && (
        <div className="cond-add">
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Estado" title={preset.hint}>
            {CONDITIONS.map((p) => (
              <option key={p.name} value={p.name}>
                {p.icon} {p.name}
              </option>
            ))}
          </select>
          <input type="number" onFocus={(e) => e.currentTarget.select()} min={1} value={rounds} onChange={(e) => setRounds(e.target.value)} placeholder="∞" title="Rondas que dura (vacío: hasta que se quite)" aria-label="Rondas" />
          {preset.dot && <input type="number" onFocus={(e) => e.currentTarget.select()} min={0} value={dot} onChange={(e) => setDot(e.target.value)} placeholder={String(preset.dot)} title="Vida que quita en cada turno" aria-label="Daño por turno" />}
          <button type="button" className="btn small primary" onClick={add}>
            Poner
          </button>
        </div>
      )}
      {adding && <span className="hint cond-hint">{preset.hint} · rondas vacías = hasta que lo quites</span>}
    </div>
  )
}
