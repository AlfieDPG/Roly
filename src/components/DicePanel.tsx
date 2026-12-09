import { useEffect, useMemo, useRef, useState } from 'react'
import { useCampaign } from '../lib/campaign'
import { rollsQuery, secretRollsQuery } from '../lib/data'
import { useQuery } from '../lib/hooks'
import type { Roll } from '../lib/types'

const QUICK = [4, 6, 8, 10, 12, 20, 100]
const CHAR_KEY = 'roly.rollAs'

export function DicePanel() {
  const { campaign, uid, isGM, characters, roll } = useCampaign()
  const cid = campaign.id

  const pub = useQuery<Roll>(rollsQuery(cid), `rolls:${cid}`)
  const sec = useQuery<Roll>(secretRollsQuery(cid, uid, isGM), `secret:${cid}:${uid}:${isGM}`)

  const rolls = useMemo(() => {
    const all = [...pub.data, ...sec.data]
    // Las tiradas recién hechas aún no tienen hora del servidor: van arriba.
    const t = (r: Roll) => r.createdAt?.toMillis() ?? Number.MAX_SAFE_INTEGER
    return all.sort((a, b) => t(b) - t(a)).slice(0, 60)
  }, [pub.data, sec.data])

  const mine = characters.filter((c) => c.ownerId === uid)
  const [as, setAs] = useState(() => localStorage.getItem(`${CHAR_KEY}.${cid}`) ?? '')
  const asName = (isGM ? characters : mine).find((c) => c.id === as)?.name ?? ''
  useEffect(() => localStorage.setItem(`${CHAR_KEY}.${cid}`, as), [as, cid])

  const [expr, setExpr] = useState('')
  const [label, setLabel] = useState('')
  const [secret, setSecret] = useState(false)
  const [error, setError] = useState('')

  async function doRoll(e: string) {
    const err = await roll({ expr: e, label: label.trim(), character: asName, secret })
    setError(err ?? '')
    if (!err) setLabel('')
  }

  // Las tiradas que ya estaban al abrir la página no se animan; las que llegan después, sí
  // (la animación de .fresh solo se reproduce una vez, al aparecer).
  const initial = useRef<Set<string> | null>(null)
  if (!initial.current && !pub.loading && !sec.loading) initial.current = new Set(rolls.map((r) => r.id))
  const isFresh = (id: string) => Boolean(initial.current && !initial.current.has(id))

  return (
    <aside className="dice-panel">
      <h2>Dados</h2>
      <form
        className="dice-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (expr.trim()) doRoll(expr)
        }}
      >
        <div className="quick-dice">
          {QUICK.map((s) => (
            <button key={s} type="button" className="die-btn" onClick={() => doRoll(`1d${s}`)} title={`Tirar 1d${s}`}>
              d{s}
            </button>
          ))}
        </div>
        <div className="row">
          <input value={expr} onChange={(e) => setExpr(e.target.value)} placeholder="2d6+3, 4d6kh3…" aria-label="Tirada" />
          <button className="btn primary" type="submit">
            Tirar
          </button>
        </div>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="¿Para qué? (opcional)" aria-label="Motivo" />
        <div className="row spread">
          <select value={as} onChange={(e) => setAs(e.target.value)} aria-label="Tirar como">
            <option value="">Tirar como yo</option>
            {(isGM ? characters : mine).map((c) => (
              <option key={c.id} value={c.id}>
                Como {c.name}
              </option>
            ))}
          </select>
          <label className="check" title="Solo la veréis tú y el máster">
            <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />
            Oculta
          </label>
        </div>
        {error && <p className="error">{error}</p>}
      </form>

      <ol className="roll-log">
        {rolls.map((r) => (
          <RollItem key={r.id} r={r} mine={r.uid === uid} fresh={isFresh(r.id)} />
        ))}
        {!pub.loading && rolls.length === 0 && <li className="hint">Todavía no ha tirado nadie.</li>}
      </ol>
    </aside>
  )
}

function RollItem({ r, mine, fresh }: { r: Roll; mine: boolean; fresh: boolean }) {
  const time = r.createdAt?.toDate().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) ?? 'ahora'
  const hasDice = r.parts.some((p) => p.dice.length)
  const single = r.parts.length === 1 && r.parts[0].dice.length === 1 ? r.parts[0].dice[0] : null
  const crit = single && single.v === single.sides ? 'crit' : single && single.v === 1 ? 'fumble' : ''

  return (
    <li className={`roll ${mine ? 'mine' : ''} ${r.secret ? 'secret' : ''} ${fresh ? 'fresh' : ''}`}>
      <div className="roll-head">
        <strong>{r.character || r.who}</strong>
        {r.character && <span className="hint"> ({r.who})</span>}
        <span className="hint roll-time">{time}</span>
      </div>
      {r.label && <div className="roll-label">{r.label}</div>}
      <div className="roll-body">
        <span className={`roll-total ${crit}`}>{r.total}</span>
        <span className="roll-detail">
          <span className="hint">{r.expr}</span>
          {hasDice && (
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
      {r.secret && <div className="hint">🔒 Oculta: solo la ven quien tira y el máster</div>}
    </li>
  )
}
