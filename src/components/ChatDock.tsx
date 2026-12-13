import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { memberColor, memberName, useCampaign } from '../lib/campaign'
import type { ChatMessage } from '../lib/types'
import { RollItem } from './DiceDock'
import { Icon } from './ui'

type Tab = 'general' | 'privado' | 'tiradas'

const ms = (x: { createdAt: ChatMessage['createdAt'] }) => x.createdAt?.toMillis() ?? Date.now()
const time = (t: number) => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
const byTime = (a: { createdAt: ChatMessage['createdAt'] }, b: { createdAt: ChatMessage['createdAt'] }) => ms(a) - ms(b)

/**
 * Panel de la derecha, con tres pestañas separadas:
 * · «General»: lo que escribe todo el grupo.
 * · «Máster»: el privado de cada jugador con el máster. El máster tiene una conversación con
 *   cada jugador: primero elige con quién habla y luego ve solo esa conversación.
 * · «Tiradas»: el registro de dados de todos.
 */
export function ChatDock({ rolling, open, onToggle }: { rolling: Set<string>; open: boolean; onToggle: () => void }) {
  const { campaign, uid, isGM, chat, whispers, rolls, characters, act } = useCampaign()
  const players = campaign.memberIds.filter((m) => m !== campaign.gmId)
  const [tab, setTab] = useState<Tab>('general')
  // Con quién habla el máster ('' = la lista de conversaciones). Con un solo jugador, directo a él.
  const [pick, setPick] = useState('')
  const thread = isGM ? (players.includes(pick) ? pick : players.length === 1 ? players[0] : '') : uid
  // Lo que se está escribiendo, por pestaña y conversación (no se mezcla al cambiar de una a otra).
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [openedAt] = useState(() => Date.now())
  const [seen, setSeen] = useState<Record<string, number>>({})
  const feed = useRef<HTMLOListElement>(null)
  const stick = useRef(true)

  const general = useMemo(() => [...chat].sort(byTime), [chat])
  const log = useMemo(() => [...rolls].sort(byTime), [rolls])
  const privateOf = (p: string) => [...(whispers[p] ?? [])].sort(byTime)
  const key = tab === 'privado' ? `p:${thread}` : tab
  const text = drafts[key] ?? ''
  const setText = (t: string, k = key) => setDrafts((d) => ({ ...d, [k]: t }))
  const count = tab === 'general' ? general.length : tab === 'tiradas' ? log.length : thread ? (whispers[thread]?.length ?? 0) : -1

  // Sin leer: lo de los demás desde la última vez que se miró (o desde que se abrió la página).
  const since = (k: string) => seen[k] ?? openedAt
  const unreadIn = (k: string, list: { uid: string; createdAt: ChatMessage['createdAt'] }[]) => list.filter((m) => m.uid !== uid && ms(m) > since(k)).length
  const unreadThread = (p: string) => unreadIn(`p:${p}`, whispers[p] ?? [])
  const unread = {
    general: unreadIn('general', chat),
    privado: isGM ? players.reduce((n, p) => n + unreadThread(p), 0) : unreadThread(uid),
    tiradas: unreadIn('tiradas', rolls),
  }
  // En la pestañita del panel cerrado no cuentan las tiradas: ya salen en grande en el tablero.
  const totalUnread = unread.general + unread.privado

  // Lo que se está viendo cuenta como leído.
  useEffect(() => {
    if (!open || (tab === 'privado' && !thread)) return
    setSeen((s) => ({ ...s, [key]: Date.now() }))
  }, [open, key, count, tab, thread])

  // Al cambiar de pestaña o de conversación, abajo del todo; si llega algo, solo si ya se estaba abajo.
  useLayoutEffect(() => {
    stick.current = true
  }, [key])
  useLayoutEffect(() => {
    const el = feed.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [count, key, open])

  async function send() {
    const t = text.trim()
    const k = key
    if (!t) return
    setText('')
    setError('')
    stick.current = true
    try {
      await act.say(t, tab === 'privado' ? thread : undefined)
    } catch (e) {
      setText(t, k)
      setError(e instanceof Error ? e.message : 'No se ha podido enviar')
    }
  }

  const charactersOf = (p: string) =>
    characters
      .filter((c) => c.ownerId === p)
      .map((c) => c.name)
      .join(', ')
  const inList = tab === 'privado' && isGM && !thread
  const canWrite = tab === 'general' || (tab === 'privado' && Boolean(thread))

  const messages = (list: ChatMessage[]) =>
    list.map((m) =>
      m.kind === 'system' ? (
        <li key={m.id} className="chat-system">
          {m.text}
        </li>
      ) : (
        <li key={m.id} className={`chat-msg ${m.uid === uid ? 'mine' : ''} ${m.uid === campaign.gmId ? 'gm' : ''}`} style={{ ['--c' as string]: memberColor(m.uid) }}>
          <div className="chat-head">
            <strong>{m.who}</strong>
            {m.uid === campaign.gmId && <span className="role-tag gm">Máster</span>}
            <span className="hint roll-time">{time(ms(m))}</span>
          </div>
          <p>{m.text}</p>
        </li>
      ),
    )

  const tabButton = (t: Tab, label: string) => (
    <button className={tab === t ? 'active' : ''} onClick={() => setTab(t)} disabled={t === 'privado' && isGM && !players.length}>
      {label}
      {tab !== t && unread[t] > 0 && <span className="unread-badge">{unread[t]}</span>}
    </button>
  )

  return (
    <aside className={`dice-dock chat-dock ${open ? 'open' : 'closed'}`}>
      <button className="dock-tab" onClick={onToggle} title={open ? 'Ocultar el chat' : 'Mostrar el chat'}>
        {open ? '›' : <Icon name="talk" />}
        {!open && totalUnread > 0 && <span className="unread-badge">{totalUnread}</span>}
      </button>
      {open && (
        <>
          <div className="chat-tabs">
            {tabButton('general', 'General')}
            {tabButton('privado', isGM ? 'Privados' : 'Máster')}
            {tabButton('tiradas', 'Tiradas')}
          </div>

          {tab === 'privado' && thread && (
            <div className="chat-thread-head" style={{ ['--c' as string]: isGM ? memberColor(thread) : memberColor(campaign.gmId) }}>
              {isGM && players.length > 1 && (
                <button className="btn icon ghost" onClick={() => setPick('')} title="Ver todas las conversaciones" aria-label="Volver a las conversaciones">
                  ‹
                </button>
              )}
              <span className="chat-thread-dot" />
              <span className="chat-thread-name">
                <strong>{isGM ? memberName(campaign, thread) : memberName(campaign, campaign.gmId)}</strong>
                <span className="hint">{isGM ? charactersOf(thread) || 'Sin personaje' : 'El máster'} · solo lo veis los dos</span>
              </span>
            </div>
          )}

          {inList ? (
            <ul className="chat-inbox">
              <li className="hint chat-inbox-help">¿Con quién quieres hablar? Cada conversación es solo entre tú y ese jugador.</li>
              {players.map((p) => {
                const msgs = privateOf(p)
                const last = msgs[msgs.length - 1]
                const n = unreadThread(p)
                return (
                  <li key={p}>
                    <button className={`chat-inbox-row ${n ? 'unread' : ''}`} style={{ ['--c' as string]: memberColor(p) }} onClick={() => setPick(p)}>
                      <span className="chat-thread-dot" />
                      <span className="chat-inbox-text">
                        <span className="chat-inbox-top">
                          <strong>{memberName(campaign, p)}</strong>
                          {last && <span className="hint roll-time">{time(ms(last))}</span>}
                        </span>
                        <span className="hint chat-inbox-sub">{charactersOf(p) || 'Sin personaje'}</span>
                        <span className="chat-inbox-last">{last ? `${last.uid === uid ? 'Tú: ' : ''}${last.text}` : 'Aún no os habéis escrito'}</span>
                      </span>
                      {n > 0 && <span className="unread-badge">{n}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <ol
              className="chat-feed"
              ref={feed}
              onScroll={(e) => {
                const el = e.currentTarget
                stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
              }}
            >
              {tab === 'general' && (general.length ? messages(general) : <li className="hint chat-empty">Aún no hay mensajes. Escribe algo a todos.</li>)}
              {tab === 'privado' && (privateOf(thread).length ? messages(privateOf(thread)) : <li className="hint chat-empty">Aún no os habéis escrito.</li>)}
              {tab === 'tiradas' &&
                (log.length ? (
                  log.map((r) => <RollItem key={r.id} r={r} mine={r.uid === uid} rolling={rolling.has(r.id)} />)
                ) : (
                  <li className="hint chat-empty">Aún no ha tirado nadie. Usa la barra de dados de abajo.</li>
                ))}
            </ol>
          )}

          {canWrite && (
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
                placeholder={tab === 'general' ? 'Escribe a todos… (Intro para enviar)' : isGM ? `Escribe solo a ${memberName(campaign, thread)}…` : 'Escribe solo al máster…'}
                aria-label="Mensaje"
              />
              <button className="btn primary small" disabled={!text.trim()}>
                Enviar
              </button>
            </form>
          )}
        </>
      )}
    </aside>
  )
}
