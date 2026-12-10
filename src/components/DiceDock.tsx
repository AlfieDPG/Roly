import { useEffect, useState } from 'react'
import { rollLook, useCampaign } from '../lib/campaign'
import type { Roll } from '../lib/types'
import { setSoundEnabled, soundEnabled } from './DiceStage'
import { Icon } from './ui'

const QUICK = [4, 6, 8, 10, 12, 20, 100]
const CHAR_KEY = 'roly.tirarComo'

/**
 * Barra de dados, abajo en el centro del tablero: los dados rápidos, una tirada escrita y,
 * en «⋯», tirar como un personaje, para qué es y el sonido. Lo tirado sale en el chat.
 */
export function DiceBar() {
  const { campaign, uid, isGM, characters, act } = useCampaign()
  const cid = campaign.id
  const choices = isGM ? characters : characters.filter((c) => c.ownerId === uid)
  const [as, setAs] = useState(() => localStorage.getItem(`${CHAR_KEY}.${cid}`) ?? '')
  const asName = choices.find((c) => c.id === as)?.name ?? ''
  useEffect(() => localStorage.setItem(`${CHAR_KEY}.${cid}`, as), [as, cid])

  const [expr, setExpr] = useState('')
  const [label, setLabel] = useState('')
  const [secret, setSecret] = useState(false)
  const [sound, setSound] = useState(soundEnabled)
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')

  async function doRoll(e: string) {
    const err = await act.roll({ expr: e, label: label.trim(), character: asName, ...(asName ? { characterId: as } : {}), secret })
    setError(err ?? '')
    if (!err) {
      setLabel('')
      setExpr('')
    }
  }

  return (
    <form
      className="dice-bar"
      onPointerDown={(e) => e.stopPropagation()}
      onSubmit={(e) => {
        e.preventDefault()
        if (expr.trim()) doRoll(expr)
      }}
    >
      {error && <p className="error dice-bar-error">{error}</p>}
      {more && (
        <div className="popover dice-more">
          <select value={as} onChange={(e) => setAs(e.target.value)} aria-label="Tirar como">
            <option value="">Tirar como yo</option>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                Como {c.name}
              </option>
            ))}
          </select>
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="¿Para qué? (opcional)" aria-label="Motivo" />
          <label className="check">
            <input
              type="checkbox"
              checked={sound}
              onChange={(e) => {
                setSound(e.target.checked)
                setSoundEnabled(e.target.checked)
              }}
            />
            <Icon name={sound ? 'sound-on' : 'sound-off'} /> Sonido de los dados
          </label>
        </div>
      )}
      <div className="quick-dice">
        {QUICK.map((s) => (
          <button key={s} type="button" className="die-btn" onClick={() => doRoll(`1d${s}`)} title={`Tirar 1d${s}`}>
            <DieShape sides={s} />
            <span>d{s}</span>
          </button>
        ))}
      </div>
      <input className="dice-expr" value={expr} onChange={(e) => setExpr(e.target.value)} placeholder="2d6+3…" aria-label="Tirada" />
      <button className="btn primary small" type="submit" disabled={!expr.trim()}>
        Tirar
      </button>
      <label className={`toggle ${secret ? 'on' : ''}`} title="Tirada oculta: solo la veréis tú y el máster">
        <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />
        <Icon name={secret ? 'padlock' : 'padlock-open'} />
      </label>
      <button type="button" className={`btn icon ghost ${more || asName || label ? 'active' : ''}`} onClick={() => setMore(!more)} title={asName ? `Tirando como ${asName}` : 'Más opciones'}>
        ⋯
      </button>
    </form>
  )
}

export function RollItem({ r, mine, rolling }: { r: Roll; mine: boolean; rolling: boolean }) {
  const look = rollLook(r, useCampaign())
  const time = r.createdAt?.toDate().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) ?? 'ahora'
  const hasDice = r.parts.some((p) => p.dice.length)
  const single = r.parts.length === 1 && r.parts[0].dice.length === 1 ? r.parts[0].dice[0] : null
  const crit = single && single.v === single.sides ? 'crit' : single && single.v === 1 ? 'fumble' : ''

  return (
    <li className={`roll ${mine ? 'mine' : ''} ${r.secret ? 'secret' : ''}`} style={{ ['--c' as string]: look.color }}>
      <div className="roll-head">
        <strong>{look.character || r.who}</strong>
        {look.character && <span className="hint"> ({r.who})</span>}
        <span className="hint roll-time">{time}</span>
      </div>
      {r.label && <div className="roll-label">{r.label}</div>}
      <div className="roll-body">
        <span className={`roll-total ${rolling ? 'rolling' : crit}`}>{rolling ? '…' : r.total}</span>
        <span className="roll-detail">
          <span className="hint">{r.expr}</span>
          {hasDice && !rolling && (
            <span className="roll-dice">
              {r.parts.map((p, i) => (
                <span key={i}>
                  {i > 0 && (p.sign < 0 ? ' − ' : ' + ')}
                  {p.dice.length ? (
                    <>
                      [
                      {p.dice.map((d, j) => (
                        <span key={j} className={d.dropped ? 'dropped' : d.v === d.sides ? 'max' : d.v === 1 ? 'min' : ''}>
                          {j > 0 && ', '}
                          {d.v}
                        </span>
                      ))}
                      ]
                    </>
                  ) : (
                    p.value
                  )}
                </span>
              ))}
            </span>
          )}
        </span>
      </div>
      {r.secret && <div className="hint">Solo la ven quien tira y el máster</div>}
    </li>
  )
}

/** Silueta de cada dado para los botones. */
function DieShape({ sides }: { sides: number }) {
  const shapes: Record<number, string> = {
    4: '12,2 22,20 2,20',
    6: '4,4 20,4 20,20 4,20',
    8: '12,1 22,12 12,23 2,12',
    10: '12,1 22,10 12,23 2,10',
    12: '12,1 22,8 19,21 5,21 2,8',
    20: '12,1 21,6 21,18 12,23 3,18 3,6',
    100: '12,1 22,10 12,23 2,10',
  }
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
      <polygon points={shapes[sides]} fill="currentColor" fillOpacity=".18" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  )
}
