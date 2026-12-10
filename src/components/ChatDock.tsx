import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { memberColor, memberName, useCampaign } from '../lib/campaign'
import type { ChatMessage, Roll } from '../lib/types'
import { RollItem } from './DiceDock'
import { Icon } from './ui'

type Item = { kind: 'msg'; t: number; m: ChatMessage } | { kind: 'roll'; t: number; r: Roll }

const ms = (x: { createdAt: ChatMessage['createdAt'] }) => x.createdAt?.toMillis() ?? Date.now()
const time = (t: number) => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })

/**
 * Panel de la derecha: el chat. «General» lo ven todos (y ahí salen también las tiradas);
 * «Máster» es el privado de cada jugador con el máster. El máster tiene un privado con cada uno.
 */
export function ChatDock({ rolling, open, onToggle }: { rolling: Set<string>; open: boolean; onToggle: () => void }) {
  const { campaign, uid, isGM, chat, whispers, rolls, act } = useCampaign()
  const players = campaign.memberIds.filter((m) => m !== campaign.gmId)
  const [tab, setTab] = useState<'general' | 'privado'>('general')
  const [pick, setPick] = useState('')
  const thread = isGM ? (players.includes(pick) ? pick : (players[0] ?? '')) : uid
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [openedAt] = useState(() => Date.now())
  const [seen, setSeen] = useState<Record<string, number>>({})
  const feed = useRef<HTMLOListElement>(null)
  const stick = useRef(true)

  const general = useMemo<Item[]>(
    () => [...chat.map((m) => ({ kind: 'msg' as const, t: ms(m), m })), ...rolls.map((r) => ({ kind: 'roll' as const, t: ms(r), r }))].sort((a, b) => a.t - b.t),
    [chat, rolls],
  )
  const privateOf = (p: string): Item[] => (whispers[p] ?? []).map((m) => ({ kind: 'msg' as const, t: ms(m), m })).sort((a, b) => a.t - b.t)
  const items = tab === 'general' ? general : privateOf(thread)
  const key = tab === 'general' ? 'general' : thread

  // Sin leer: mensajes de otros desde la última vez que se miró esa pestaña (o desde que se abrió la página).
  const unread = (k: string) => {
    const since = seen[k] ?? openedAt
    const list = k === 'general' ? chat : (whispers[k] ?? [])
    return list.filter((m) => m.uid !== uid && ms(m) > since).length
  }
  const privateUnread = isGM ? players.reduce((n, p) => n + unread(p), 0) : unread(uid)
  const totalUnread = unread('general') + privateUnread

  // Lo que se está viendo cuenta como leído.
  useEffect(() => {
    if (!open) return
    setSeen((s) => ({ ...s, [key]: Date.now() }))
  }, [open, key, items.length])

  // Bajar al último mensaje si ya se estaba abajo del todo.
  useLayoutEffect(() => {
    const el = feed.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [items.length, key, open])

  async function send() {
    const t = text.trim()
    if (!t) return
    setText('')
    setError('')
    stick.current = true
    try {
      await act.say(t, tab === 'privado' ? thread : undefined)
    } catch (e) {
      setText(t)
      setError(e instanceof Error ? e.message : 'No se ha podido enviar')
    }
  }

  return (
    <aside className={`dice-dock chat-dock ${open ? 'open' : 'closed'}`}>
      <button className="dock-tab" onClick={onToggle} title={open ? 'Ocultar el chat' : 'Mostrar el chat'}>
        {open ? '›' : <Icon name="talk" />}
        {!open && totalUnread > 0 && <span className="unread-badge">{totalUnread}</span>}
      </button>
      {open && (
        <>
          <div className="chat-tabs">
            <button className={tab === 'general' ? 'active' : ''} onClick={() => setTab('general')}>
              General {unread('general') > 0 && <span className="unread-badge">{unread('general')}</span>}
            </button>
            <button className={tab === 'privado' ? 'active' : ''} onClick={() => setTab('privado')} disabled={isGM && !players.length}>
              {isGM ? 'Privados' : 'Máster'} {privateUnread > 0 && tab !== 'privado' && <span className="unread-badge">{privateUnread}</span>}
            </button>
          </div>
          {tab === 'privado' && isGM && (
            <div className="chat-threads">
              {players.map((p) => (
                <button key={p} className={`chip ${p === thread ? 'active' : ''}`} style={{ ['--c' as string]: memberColor(p) }} onClick={() => setPick(p)}>
                  {memberName(campaign, p)}
                  {p !== thread && unread(p) > 0 && <span className="unread-badge">{unread(p)}</span>}
                </button>
              ))}
            </div>
          )}
          {tab === 'privado' && <p className="chat-note hint">{isGM ? `Solo lo veis tú y ${memberName(campaign, thread)}.` : 'Solo lo veis tú y el máster.'}</p>}

          <ol
            className="chat-feed"
            ref={feed}
            onScroll={(e) => {
              const el = e.currentTarget
              stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
            }}
          >
            {items.length === 0 && <li className="hint chat-empty">{tab === 'general' ? 'Aún no hay nada. Escribe algo o tira un dado.' : 'Aún no os habéis escrito.'}</li>}
            {items.map((it) =>
              it.kind === 'roll' ? (
                <RollItem key={it.r.id} r={it.r} mine={it.r.uid === uid} rolling={rolling.has(it.r.id)} />
              ) : it.m.kind === 'system' ? (
                <li key={it.m.id} className="chat-system">
                  {it.m.text}
                </li>
              ) : (
                <li key={it.m.id} className={`chat-msg ${it.m.uid === uid ? 'mine' : ''} ${it.m.uid === campaign.gmId ? 'gm' : ''}`} style={{ ['--c' as string]: memberColor(it.m.uid) }}>
                  <div className="chat-head">
                    <strong>{it.m.who}</strong>
                    {it.m.uid === campaign.gmId && <span className="role-tag gm">Máster</span>}
                    <span className="hint roll-time">{time(it.t)}</span>
                  </div>
                  <p>{it.m.text}</p>
                </li>
              ),
            )}
          </ol>

          <form
            className="chat-form"
            onSubmit={(e) => {
              e.preventDefault()
              send()
            }}
          >
            {error && <p className="error">{error}</p>}
            <textarea
              rows={2}
              value={text}
              maxLength={2000}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  send()
                }
              }}
              placeholder={tab === 'general' ? 'Escribe a todos… (Intro para enviar)' : isGM ? `Escribe a ${memberName(campaign, thread)}…` : 'Escribe al máster…'}
              aria-label="Mensaje"
            />
            <button className="btn primary small" disabled={!text.trim()}>
              Enviar
            </button>
          </form>
        </>
      )}
    </aside>
  )
}
