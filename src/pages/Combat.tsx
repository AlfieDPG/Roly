import { useEffect, useState } from 'react'
import { Empty, Loading, Portrait } from '../components/ui'
import { useCampaign } from '../lib/campaign'
import { combatRef, EMPTY_COMBAT, entriesQuery, newId, saveCombat } from '../lib/data'
import { useDoc, useQuery } from '../lib/hooks'
import type { Combat, Combatant, Entry, Side } from '../lib/types'

const SIDES: Record<Side, string> = { pj: 'Jugador', aliado: 'Aliado', enemigo: 'Enemigo' }

const byInitiative = (list: Combatant[]) => [...list].sort((a, b) => b.initiative - a.initiative)

export function CombatPage() {
  const { campaign, isGM, characters, uid } = useCampaign()
  const { data, loading } = useDoc<Combat>(combatRef(campaign.id), `combat:${campaign.id}`)
  const combat: Combat = { ...EMPTY_COMBAT, ...(data ?? {}) }
  const [error, setError] = useState('')

  const save = (next: Combat) => saveCombat(campaign.id, next).catch((e) => setError(e instanceof Error ? e.message : 'No se ha podido guardar'))
  const current = combat.active ? combat.combatants[combat.turn] : undefined
  const myTurn = Boolean(current?.charId && characters.find((c) => c.id === current.charId)?.ownerId === uid)

  if (loading) return <Loading />

  return (
    <div className="page">
      <header className="page-head">
        <h1>Combate</h1>
        {combat.active && <span className="round">Ronda {combat.round}</span>}
      </header>

      {myTurn && <div className="your-turn">¡Es tu turno, {current!.name}!</div>}
      {error && <p className="error">{error}</p>}

      {isGM ? (
        <GMControls combat={combat} save={save} />
      ) : combat.combatants.length === 0 ? (
        <Empty>No hay ningún combate en marcha.</Empty>
      ) : !combat.active ? (
        <Empty>El máster está preparando el combate…</Empty>
      ) : null}

      {(combat.active || isGM) && combat.combatants.length > 0 && (
        <ol className="initiative">
          {combat.combatants.map((c, i) => (
            <CombatantRow key={c.id} c={c} index={i} combat={combat} save={save} />
          ))}
        </ol>
      )}
    </div>
  )
}

function GMControls({ combat, save }: { combat: Combat; save: (c: Combat) => void }) {
  const { campaign, characters, isGM } = useCampaign()
  const entries = useQuery<Entry>(entriesQuery(campaign.id, isGM), `entries:${campaign.id}:${isGM}`)
  const npcs = entries.data.filter((e) => e.kind === 'npc').sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const [name, setName] = useState('')
  const [side, setSide] = useState<Side>('enemigo')
  const [count, setCount] = useState(1)

  const add = (list: Combatant[]) => save({ ...combat, combatants: [...combat.combatants, ...list] })
  const blank = (n: string, s: Side, charId = ''): Combatant => ({ id: newId(), name: n, initiative: 0, hp: null, hpMax: null, side: s, charId, note: '' })

  const missingPCs = characters.filter((c) => !combat.combatants.some((x) => x.charId === c.id))

  function addCustom() {
    const n = name.trim()
    if (!n) return
    const list = count > 1 ? Array.from({ length: count }, (_, i) => blank(`${n} ${i + 1}`, side)) : [blank(n, side)]
    add(list)
    setName('')
    setCount(1)
  }

  function next(d: 1 | -1) {
    const n = combat.combatants.length
    if (!n) return
    let turn = combat.turn + d
    let round = combat.round
    if (turn >= n) {
      turn = 0
      round++
    } else if (turn < 0) {
      if (round === 1) return
      turn = n - 1
      round--
    }
    save({ ...combat, turn, round })
  }

  return (
    <section className="panel gm-controls">
      {combat.active ? (
        <div className="row wrap">
          <button className="btn" onClick={() => next(-1)}>
            ← Turno anterior
          </button>
          <button className="btn primary big" onClick={() => next(1)}>
            Siguiente turno →
          </button>
          <button
            className="btn ghost"
            onClick={() => {
              // El turno sigue siendo de quien lo tenía, aunque cambie de posición.
              const currentId = combat.combatants[combat.turn]?.id
              const combatants = byInitiative(combat.combatants)
              save({ ...combat, combatants, turn: Math.max(0, combatants.findIndex((x) => x.id === currentId)) })
            }}
          >
            Reordenar por iniciativa
          </button>
          <span className="spacer" />
          <button
            className="btn ghost danger"
            onClick={() => {
              if (confirm('¿Terminar el combate? Se vaciará la lista.')) save({ ...EMPTY_COMBAT, showEnemyHp: combat.showEnemyHp })
            }}
          >
            Terminar combate
          </button>
        </div>
      ) : (
        <>
          <p className="hint">
            Añade a quien participa, apunta la iniciativa de cada uno y empieza. Los jugadores lo verán cuando empiece.
          </p>
          <div className="row wrap">
            <button
              className="btn primary big"
              disabled={!combat.combatants.length}
              onClick={() => save({ ...combat, active: true, round: 1, turn: 0, combatants: byInitiative(combat.combatants) })}
            >
              ⚔️ Empezar combate
            </button>
            {combat.combatants.length > 0 && (
              <button className="btn ghost" onClick={() => save({ ...combat, combatants: [] })}>
                Vaciar lista
              </button>
            )}
          </div>
        </>
      )}

      <div className="add-row">
        {missingPCs.length > 0 && (
          <button className="btn small" onClick={() => add(missingPCs.map((c) => blank(c.name, 'pj', c.id)))}>
            + Todos los jugadores ({missingPCs.length})
          </button>
        )}
        {npcs.length > 0 && (
          <select
            value=""
            onChange={(e) => {
              const npc = npcs.find((x) => x.id === e.target.value)
              if (npc) add([blank(npc.name, 'enemigo')])
            }}
          >
            <option value="">+ Añadir un PNJ del compendio…</option>
            {npcs.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <form
        className="row wrap"
        onSubmit={(e) => {
          e.preventDefault()
          addCustom()
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Otro: Goblin, Lobo…" />
        <input type="number" className="narrow" min={1} max={20} value={count} onChange={(e) => setCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} title="Cuántos" />
        <select value={side} onChange={(e) => setSide(e.target.value as Side)}>
          {Object.entries(SIDES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <button className="btn" disabled={!name.trim()}>
          Añadir
        </button>
      </form>
      <label className="check">
        <input type="checkbox" checked={combat.showEnemyHp} onChange={(e) => save({ ...combat, showEnemyHp: e.target.checked })} />
        Los jugadores ven la vida de los enemigos
      </label>
    </section>
  )
}

function CombatantRow({ c, index, combat, save }: { c: Combatant; index: number; combat: Combat; save: (c: Combat) => void }) {
  const { isGM, characters } = useCampaign()
  const pc = characters.find((x) => x.id === c.charId)
  const isTurn = combat.active && combat.turn === index
  const showHp = isGM || c.side !== 'enemigo' || combat.showEnemyHp

  const update = (patch: Partial<Combatant>) =>
    save({ ...combat, combatants: combat.combatants.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) })

  function remove() {
    const combatants = combat.combatants.filter((x) => x.id !== c.id)
    // Si se quita a alguien que va antes, el turno actual no debe saltar a otro.
    let turn = index < combat.turn ? combat.turn - 1 : combat.turn
    if (turn >= combatants.length) turn = 0
    save({ ...combat, combatants, turn })
  }

  const down = c.hp !== null && c.hp <= 0

  return (
    <li className={`combatant side-${c.side} ${isTurn ? 'current' : ''} ${down ? 'down' : ''}`}>
      <div className="init">
        {isGM ? <NumberField value={c.initiative} onCommit={(v) => update({ initiative: v ?? 0 })} title="Iniciativa" /> : c.initiative}
      </div>
      <Portrait src={pc?.image} name={c.name} size="sm" />
      <div className="who">
        {isGM ? <TextField value={c.name} onCommit={(name) => update({ name })} className="name-field" /> : <strong>{c.name}</strong>}
        <span className="hint">{SIDES[c.side]}</span>
        {isGM ? (
          <TextField value={c.note} onCommit={(note) => update({ note })} placeholder="Estados: envenenado, aturdido…" className="note-field" />
        ) : (
          c.note && <span className="note">{c.note}</span>
        )}
      </div>
      {showHp && (
        <div className="hp">
          {isGM ? (
            <>
              <button className="btn icon ghost" onClick={() => update({ hp: (c.hp ?? 0) - 1 })} title="Quitar 1 de vida">
                −
              </button>
              <NumberField value={c.hp} onCommit={(hp) => update({ hp })} title="Vida actual" />
              <span>/</span>
              <NumberField value={c.hpMax} onCommit={(hpMax) => update({ hpMax })} title="Vida máxima" />
              <button className="btn icon ghost" onClick={() => update({ hp: (c.hp ?? 0) + 1 })} title="Curar 1">
                +
              </button>
            </>
          ) : c.hp !== null ? (
            <span>
              ❤ {c.hp}
              {c.hpMax !== null && ` / ${c.hpMax}`}
            </span>
          ) : null}
          {c.hp !== null && c.hpMax ? (
            <div className="hp-bar">
              <div style={{ width: `${Math.max(0, Math.min(100, (c.hp / c.hpMax) * 100))}%` }} />
            </div>
          ) : null}
        </div>
      )}
      {isGM && (
        <div className="row">
          {combat.active && !isTurn && (
            <button className="btn icon ghost" title="Darle el turno" onClick={() => save({ ...combat, turn: index })}>
              ▶
            </button>
          )}
          <button className="btn icon ghost danger" title="Quitar del combate" onClick={remove}>
            ✕
          </button>
        </div>
      )}
    </li>
  )
}

/** Campo numérico que guarda al salir o al pulsar Intro, no con cada tecla. Vacío = sin valor. */
function NumberField({ value, onCommit, title }: { value: number | null; onCommit: (v: number | null) => void; title: string }) {
  const [text, setText] = useState(value === null ? '' : String(value))
  useEffect(() => setText(value === null ? '' : String(value)), [value])
  const commit = () => {
    const v = text.trim() === '' ? null : Number(text)
    if (v !== null && !Number.isFinite(v)) return setText(value === null ? '' : String(value))
    if (v !== value) onCommit(v)
  }
  return (
    <input
      className="num-field"
      inputMode="numeric"
      value={text}
      title={title}
      aria-label={title}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}

function TextField({ value, onCommit, placeholder, className }: { value: string; onCommit: (v: string) => void; placeholder?: string; className?: string }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <input
      className={className}
      value={text}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onCommit(text)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}
