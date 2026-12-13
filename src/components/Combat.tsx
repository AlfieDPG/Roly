import { useEffect, useMemo, useRef, useState } from 'react'
import { EMPTY_COMBAT, canSeeHp, memberName, tokenHp, tokenImage, tokenLook, useCampaign, type CampaignState } from '../lib/campaign'
import { rollExpression } from '../lib/dice'
import { actionRoll, customActionRoll, resolveRules } from '../lib/rules'
import { applyDeathSave, conditionTitle, hitWhileDown, isDying, saveTokenConditions, startOfTurn, tokenConditions } from '../lib/conditions'
import type { ActionKind, Combat, CombatSlot, Condition, DeathState, Guard, Roll, RollAction, Rules, Token, TurnSnapshot } from '../lib/types'
import { newId } from '../lib/ids'
import { ConditionEditor } from './Conditions'
import { effectiveStat, isActive, itemBonus, spendUse, usesLeft } from '../lib/items'
import { HpBar, Icon, Modal, NumInput, Portrait } from './ui'

/*
 * Cómo funciona el combate
 * · El máster lo prepara: quién entra, en qué equipo y en qué orden (por Agilidad, los enemigos primero).
 * · El turno solo pasa cuando el máster pulsa «Siguiente».
 * · Quien tiene el turno elige UNA acción (atacar, curar o bufar) y tira 1d20 + su estadística.
 *   Un 20 natural es crítico (20 + el doble de la estadística); un 1, pifia (pierde vida).
 * · Defenderse no es una acción del turno: es una reacción. Al que atacan puede defenderse
 *   (1d20 + su estadística de defensa, que se resta al daño) a cambio de gastar su turno de esa
 *   ronda: si aún no le había tocado, ya no le toca; si ya se había defendido en esa ronda, puede
 *   volver a hacerlo. Si ya jugó su turno en la ronda, no puede. El escudo con lo que sacó lo ven todos.
 * · Los muertos (y los inconscientes que no tiran contra la muerte) salen de la rotación: el turno
 *   se los salta hasta que alguien los cure.
 * · La tirada no cambia nada sola: al máster le sale el resultado ya calculado (con las defensas
 *   y los bufos que haya), lo puede ajustar y lo aplica o lo descarta. También puede cambiar a mano
 *   la vida, las defensas, los bufos y el equipo de cualquiera.
 * · Al empezar cada turno se guarda una foto de la vida de todos. «Atrás» vuelve al turno anterior
 *   y restaura esa foto: deshace lo que pasó desde que empezó ese turno.
 * · Cuando cae un equipo entero (y solo queda uno en pie), el combate termina solo. El máster
 *   puede deshacer ese último golpe si ha sido un error.
 * · Estados: al empezar su turno, el veneno y compañía le quitan vida (lo aplica el máster), lo que
 *   aturde le hace perder el turno y cada estado pierde una ronda.
 * · A 0 de vida (con la regla de D&D), un personaje jugador cae inconsciente y en su turno tira
 *   contra la muerte. Un aliado puede estabilizarle; cualquier curación le despierta.
 */

const MAX_HISTORY = 80
const PLAYERS = 'Jugadores'
const ENEMIES = 'Enemigos'
const TEAM_COLORS: Record<string, string> = { [PLAYERS]: '#5a8fd0', [ENEMIES]: '#d65440' }
const OTHER_COLORS = ['#4cae68', '#9b70d4', '#e8b43a', '#4fb0a5', '#d17aa5']
function teamColor(team: string, all: string[]): string {
  if (TEAM_COLORS[team]) return TEAM_COLORS[team]
  const others = all.filter((t) => !TEAM_COLORS[t])
  return OTHER_COLORS[Math.max(0, others.indexOf(team)) % OTHER_COLORS.length]
}

/** El equipo de cada uno: el que le haya puesto el máster o, si no, jugadores contra el resto. */
const defaultTeam = (t: Token | undefined) => (t?.kind === 'pc' ? PLAYERS : ENEMIES)
const teamOf = (slot: CombatSlot | undefined, t: Token | undefined) => slot?.team || defaultTeam(t)

/** Valor de una estadística de un personaje jugador, con sus objetos equipados (0 si no se puede leer). */
function statOf(state: CampaignState, t: Token | undefined, statId: string): number {
  if (!t || t.kind !== 'pc' || !statId) return 0
  return effectiveStat(state.sheets[t.refId], statId)
}

/** Nombre tal como lo ven todos los jugadores (para lo que queda escrito en el registro de tiradas). */
const publicName = (t: Token, state: CampaignState) => tokenLook(t, { characters: state.characters, uid: '', isGM: false }).name

/**
 * Fuera de la rotación: muerto. Los enemigos y PNJ, a 0 de vida; los personajes jugadores, cuando
 * mueren (o a 0 si no se juega con tiradas contra la muerte) o mientras están estables e inconscientes.
 * En cuanto alguien les cura vuelven a tener turno.
 */
function isOut(state: CampaignState, t: Token | undefined, rules: Rules): boolean {
  if (!t) return true
  const { hp } = tokenHp(t, state.characters)
  if (hp === null || hp > 0) return false
  if (t.kind !== 'pc' || !rules.enabled || !rules.deathSaves) return true
  const c = state.characters.find((x) => x.id === t.refId)
  return Boolean(c?.death?.dead || c?.death?.stable)
}

/** Si ya ha gastado su turno de esta ronda defendiéndose. */
const spentDefending = (combat: Combat, tokenId: string, round = combat.round) => combat.defended?.[tokenId]?.round === round

/**
 * Si alguien puede defenderse de un ataque ahora: tiene que estar en el combate, en pie, sin un
 * estado que le haga perder el turno y, o no haber jugado aún en esta ronda (gasta su turno), o
 * haberse defendido ya en ella (su ronda ya es para defenderse).
 */
function canDefend(state: CampaignState, rules: Rules, t: Token | undefined, attackerId: string): { ok: boolean; why: string } {
  const { combat, characters } = state
  if (!t || t.id === attackerId) return { ok: false, why: '' }
  const idx = combat.order.findIndex((s) => s.tokenId === t.id)
  if (idx < 0) return { ok: false, why: 'No está en el combate' }
  const { hp } = tokenHp(t, characters)
  if (isOut(state, t, rules) || (hp !== null && hp <= 0)) return { ok: false, why: 'Está fuera de combate' }
  const stun = tokenConditions(t, characters).find((c) => c.skip)
  if (stun) return { ok: false, why: `Está ${stun.name.toLowerCase()}` }
  if (spentDefending(combat, t.id)) return { ok: true, why: 'Ya se defiende esta ronda' }
  if (idx > combat.turn) return { ok: true, why: 'Gastará su turno de esta ronda' }
  return { ok: false, why: 'Ya ha jugado su turno en esta ronda' }
}

/** Lo que suma al defenderse: su estadística de defensa y sus armaduras (o su bono, si no es un jugador). */
function defenseBonus(state: CampaignState, t: Token, rules: Rules): number {
  if (t.kind !== 'pc') return t.bonus ?? 0
  return statOf(state, t, rules.defenseStat) + itemBonus(state.sheets[t.refId], 'def')
}

/** Tira la defensa de `t` contra la tirada de ataque `attackRoll`. Devuelve un error o null. */
async function rollDefense(state: CampaignState, rules: Rules, t: Token, attack: { roll: string; actor: string }): Promise<string | null> {
  const { combat, tokens, campaign, act } = state
  const value = defenseBonus(state, t, rules)
  const r = actionRoll(value)
  const attacker = tokens.find((x) => x.id === attack.actor)
  const statName = campaign.statDefs.find((d) => d.id === rules.defenseStat)?.name ?? 'defensa'
  const extra = r.crit ? ' · ¡CRÍTICO!' : r.fumble ? ' · ¡PIFIA!' : ''
  const err = await act.roll({
    expr: r.expr,
    preset: { expr: r.expr, parts: r.parts, total: r.total },
    // La defensa la ven todos (también la de los enemigos).
    secret: false,
    label: `Se defiende${attacker ? ` de ${publicName(attacker, state)}` : ''}${extra}`,
    character: publicName(t, state),
    ...(t.kind === 'pc' ? { characterId: t.refId } : {}),
    action: { kind: 'defend', actor: t.id, target: t.id, against: attack.roll, round: combat.round, turn: combat.turn, turnKey: combat.turnKey ?? '', value: r.value, crit: r.crit, fumble: r.fumble, stat: t.kind === 'pc' ? statName : 'bono' },
  })
  if (err) return err
  // Las armaduras con usos contados gastan uno al defender.
  const sheet = t.kind === 'pc' ? state.sheets[t.refId] : undefined
  if (sheet) {
    let inv = sheet.inventory
    for (const a of inv.filter((it) => it.kind === 'armadura' && isActive(it) && usesLeft(it) !== Infinity)) inv = spendUse(inv, a.id)
    if (inv !== sheet.inventory) await act.patchSheet(t.refId, { inventory: inv })
  }
  return null
}

/** La tirada de defensa contra un ataque, si ya se ha tirado. */
const defenseFor = (rolls: Roll[], attackRollId: string) => rolls.find((r) => r.action?.kind === 'defend' && r.action.against === attackRollId)

function takeSnapshot(state: CampaignState, round: number, turn: number, guards: Guard[], buffs: Record<string, number>, condOverride: Record<string, Condition[]> = {}, defended: Combat['defended'] = state.combat.defended ?? {}): TurnSnapshot {
  const tokenHpMap: Record<string, number> = {}
  for (const t of state.tokens) if (t.kind !== 'pc' && t.hp !== null) tokenHpMap[t.id] = t.hp
  const pcHp: Record<string, number> = {}
  const death: TurnSnapshot['death'] = {}
  for (const c of state.characters) {
    pcHp[c.id] = c.hp
    death[c.id] = c.death ?? null
  }
  const cond: Record<string, Condition[]> = {}
  for (const t of state.tokens) cond[t.id] = condOverride[t.id] ?? tokenConditions(t, state.characters)
  return { round, turn, tokenHp: tokenHpMap, pcHp, guards, buffs, cond, death, defended }
}

async function restoreSnapshot(state: CampaignState, snap: TurnSnapshot) {
  const jobs: Promise<void>[] = []
  for (const t of state.tokens) {
    const hp = snap.tokenHp[t.id]
    if (t.kind !== 'pc' && hp !== undefined && t.hp !== hp) jobs.push(state.act.patchToken(t.id, { hp }))
  }
  for (const c of state.characters) {
    const hp = snap.pcHp[c.id]
    const patch: { hp?: number; death?: DeathState | null } = {}
    if (hp !== undefined && c.hp !== hp) patch.hp = hp
    if (snap.death && c.id in snap.death && JSON.stringify(snap.death[c.id] ?? null) !== JSON.stringify(c.death ?? null)) patch.death = snap.death[c.id] ?? null
    if (Object.keys(patch).length) jobs.push(state.act.saveCharacter(c.id, patch))
  }
  if (snap.cond)
    for (const t of state.tokens) {
      const list = snap.cond[t.id]
      if (list && JSON.stringify(list) !== JSON.stringify(tokenConditions(t, state.characters))) jobs.push(saveTokenConditions(state.act, t, list))
    }
  await Promise.all(jobs)
}

/** Pone la vida de una ficha (la del personaje si es de un jugador), entre 0 y el máximo. */
function setHpTo(state: CampaignState, t: Token, value: number) {
  const { hp, hpMax } = tokenHp(t, state.characters)
  if (hp === null) return Promise.resolve()
  const next = Math.max(0, Math.min(hpMax ?? value, Math.round(value)))
  // Si un personaje vuelve a tener vida, se olvidan sus tiradas contra la muerte.
  return t.kind === 'pc' ? state.act.saveCharacter(t.refId, next > 0 ? { hp: next, death: null } : { hp: next }) : state.act.patchToken(t.id, { hp: next })
}

/**
 * Suma (o resta) vida a una ficha y apunta en `hpNow` cómo queda. Un personaje que ya estaba a 0
 * y recibe daño suma un fallo contra la muerte (dos si es crítico).
 */
async function changeHpBy(state: CampaignState, t: Token, delta: number, hpNow: Record<string, number>, crit = false) {
  const { hp, hpMax } = tokenHp(t, state.characters)
  if (hp === null) return
  const v = Math.max(0, Math.min(hpMax ?? hp + delta, hp + delta))
  hpNow[t.id] = v
  if (t.kind !== 'pc') return state.act.patchToken(t.id, { hp: v })
  const c = state.characters.find((x) => x.id === t.refId)
  const rules = resolveRules(state.campaign)
  let death = c?.death ?? null
  if (rules.deathSaves && delta < 0 && hp <= 0 && c && !c.death?.dead) death = hitWhileDown(c.death, crit)
  if (v > 0) death = null
  return state.act.saveCharacter(t.refId, { hp: v, death })
}

/** Orden inicial: los enemigos primero (si así lo dicen las reglas) y luego de mayor a menor. */
function sortSlots(slots: CombatSlot[], tokens: Token[], enemiesFirst: boolean) {
  const later = (s: CombatSlot) => (enemiesFirst && teamOf(s, tokens.find((t) => t.id === s.tokenId)) === PLAYERS ? 1 : 0)
  return [...slots].sort((a, b) => later(a) - later(b) || b.initiative - a.initiative)
}

function move<T>(list: T[], from: number, to: number): T[] {
  const copy = [...list]
  const [x] = copy.splice(from, 1)
  copy.splice(Math.max(0, Math.min(copy.length, to)), 0, x)
  return copy
}

/**
 * ¿Ha terminado? Cuando solo queda en pie un equipo (o ninguno). `hpNow` lleva la vida que
 * acaba de cambiar y aún no ha llegado de la base de datos.
 */
function winnerOf(state: CampaignState, order: CombatSlot[], hpNow: Record<string, number>): string | null {
  const teams = new Map<string, boolean>() // equipo → ¿le queda alguien en pie?
  for (const s of order) {
    const t = state.tokens.find((x) => x.id === s.tokenId)
    if (!t) continue
    const hp = s.tokenId in hpNow ? hpNow[s.tokenId] : tokenHp(t, state.characters).hp
    const alive = hp === null || hp > 0
    const team = teamOf(s, t)
    teams.set(team, (teams.get(team) ?? false) || alive)
  }
  if (teams.size < 2) return null
  const standing = [...teams].filter(([, alive]) => alive).map(([team]) => team)
  if (standing.length > 1) return null
  return standing[0] ?? 'Nadie'
}

/**
 * Guarda el combate y, si con esta vida ya ha caído un equipo entero, lo termina. `before` es el
 * combate y la vida de antes del cambio: con eso el máster puede deshacer el golpe final.
 */
async function saveOrFinish(state: CampaignState, next: Combat, hpNow: Record<string, number>, before: { combat: Combat; snap: TurnSnapshot }) {
  const winner = next.active ? winnerOf(state, next.order, hpNow) : null
  if (!winner) return state.act.saveCombat(next)
  const { resume: _r, ended: _e, resumeSnap: _s, ...prev } = before.combat
  return state.act.saveCombat({ ...EMPTY_COMBAT, history: [], guards: [], buffs: {}, applied: [], turnKey: '', ended: { winner, at: Date.now(), key: newId() }, resume: prev, resumeSnap: before.snap })
}

// =====================================================================================
// Preparar el combate
// =====================================================================================

type SetupRow = { tokenId: string; on: boolean; initiative: string; team: string }

/** El máster elige quién entra, en qué equipo y en qué orden. */
export function CombatSetup({ onClose }: { onClose: () => void }) {
  const state = useCampaign()
  const { tokens, characters, campaign, combat, act } = state
  const rules = resolveRules(campaign)
  const orderStatName = campaign.statDefs.find((d) => d.id === rules.orderStat)?.name ?? 'Agilidad'
  const formula = campaign.initRoll || '1d20'
  const [rows, setRows] = useState<SetupRow[]>(() => {
    const base = tokens.map((t) => ({ tokenId: t.id, on: true, initiative: rules.enabled && t.kind === 'pc' ? String(statOf(state, t, rules.orderStat)) : '', team: defaultTeam(t) }))
    if (!rules.enabled) return base
    const sorted = sortSlots(
      base.map((r) => ({ tokenId: r.tokenId, initiative: Number(r.initiative) || 0, team: r.team })),
      tokens,
      rules.enemiesFirst,
    )
    return sorted.map((s) => base.find((r) => r.tokenId === s.tokenId)!)
  })
  const [extraTeams, setExtraTeams] = useState<string[]>([])
  const [error, setError] = useState('')
  const teams = [...new Set([PLAYERS, ENEMIES, ...rows.map((r) => r.team), ...extraTeams])]

  const rollOne = () => {
    try {
      return String(rollExpression(formula).total)
    } catch {
      return ''
    }
  }
  const set = (id: string, patch: Partial<SetupRow>) => setRows(rows.map((r) => (r.tokenId === id ? { ...r, ...patch } : r)))
  const sortNow = () => {
    const sorted = sortSlots(
      rows.map((r) => ({ tokenId: r.tokenId, initiative: Number(r.initiative) || 0, team: r.team })),
      tokens,
      rules.enabled && rules.enemiesFirst,
    )
    setRows(sorted.map((s) => rows.find((r) => r.tokenId === s.tokenId)!))
  }

  async function start() {
    const order: CombatSlot[] = rows.filter((r) => r.on).map((r) => ({ tokenId: r.tokenId, initiative: Number(r.initiative) || 0, team: r.team }))
    if (!order.length) return setError('Elige al menos a uno')
    const guards: Guard[] = []
    const buffs = {}
    // Empieza el primero que siga en pie.
    const turn = Math.max(0, order.findIndex((s) => !isOut(state, tokens.find((t) => t.id === s.tokenId), rules)))
    await act.saveCombat({
      ...combat,
      active: true,
      round: 1,
      turn,
      order,
      guards,
      buffs,
      defended: {},
      threats: [],
      applied: [],
      turnKey: newId(),
      history: [takeSnapshot(state, 1, turn, guards, buffs, {}, {})],
      ended: null,
      resume: null,
      resumeSnap: null,
    })
    onClose()
  }

  return (
    <Modal title="Preparar combate" onClose={onClose}>
      {tokens.length === 0 ? (
        <p className="empty">Primero pon fichas en el tablero (botón «Ficha»).</p>
      ) : (
        <>
          <p className="hint">
            {rules.enabled ? (
              <>
                Este es el orden de los turnos: {rules.enemiesFirst ? 'primero los enemigos y luego ' : ''}de más a menos {orderStatName}. Muévelos con las flechas si
                quieres otro orden (por ejemplo, si alguien se adelanta).
              </>
            ) : (
              <>
                Marca quién participa y apunta su iniciativa. El dado tira <code>{formula}</code>.
              </>
            )}{' '}
            El combate termina solo cuando cae un equipo entero.
          </p>
          <div className="row">
            {!rules.enabled && (
              <button className="btn small" onClick={() => setRows(rows.map((r) => (r.on && !r.initiative ? { ...r, initiative: rollOne() } : r)))}>
                <Icon name="rolling-dices" /> Tirar a los que faltan
              </button>
            )}
            <button className="btn small" onClick={sortNow}>
              Ordenar por {rules.enabled ? orderStatName : 'iniciativa'}
            </button>
            <button
              className="btn small ghost"
              onClick={() => {
                const n = prompt('Nombre del equipo nuevo (por ejemplo, «Bandidos» o «Guardia»)')?.trim()
                if (n && !teams.includes(n)) setExtraTeams([...extraTeams, n])
              }}
            >
              + Equipo
            </button>
          </div>
          <ol className="setup-list">
            {rows.map((r, i) => {
              const t = tokens.find((x) => x.id === r.tokenId)!
              const name = tokenLook(t, state).name
              return (
                <li key={r.tokenId} className={r.on ? '' : 'off'} style={{ ['--team' as string]: teamColor(r.team, teams) }}>
                  <span className="setup-pos">{i + 1}</span>
                  <input type="checkbox" checked={r.on} onChange={(e) => set(r.tokenId, { on: e.target.checked })} aria-label={`Incluir a ${name}`} />
                  <Portrait src={tokenImage(t, characters)} name={name} size="sm" round />
                  <span className="setup-name">{name}</span>
                  <select className="team-select" value={r.team} onChange={(e) => set(r.tokenId, { team: e.target.value })} aria-label="Equipo" title="Equipo">
                    {teams.map((tm) => (
                      <option key={tm} value={tm}>
                        {tm}
                      </option>
                    ))}
                  </select>
                  <input
                    className="num"
                    inputMode="numeric"
                    value={r.initiative}
                    placeholder={rules.enabled ? orderStatName.slice(0, 3) : 'Inic.'}
                    onChange={(e) => set(r.tokenId, { initiative: e.target.value })}
                    aria-label={rules.enabled ? orderStatName : 'Iniciativa'}
                    title={rules.enabled ? orderStatName : 'Iniciativa'}
                  />
                  {!rules.enabled && (
                    <button className="btn icon ghost" onClick={() => set(r.tokenId, { initiative: rollOne() })} title={`Tirar ${formula}`}>
                      <Icon name="rolling-dices" />
                    </button>
                  )}
                  <span className="setup-move">
                    <button className="btn icon ghost" disabled={i === 0} onClick={() => setRows(move(rows, i, 0))} title="Adelantar: poner el primero">
                      ⇈
                    </button>
                    <button className="btn icon ghost" disabled={i === 0} onClick={() => setRows(move(rows, i, i - 1))} title="Subir">
                      ▲
                    </button>
                    <button className="btn icon ghost" disabled={i === rows.length - 1} onClick={() => setRows(move(rows, i, i + 1))} title="Bajar">
                      ▼
                    </button>
                  </span>
                </li>
              )
            })}
          </ol>
          <div className="row end">
            {error && <span className="error">{error}</span>}
            <button className="btn ghost" onClick={onClose}>
              Cancelar
            </button>
            <button className="btn primary big" onClick={start}>
              <Icon name="crossed-swords" /> ¡Empezar combate!
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}

// =====================================================================================
// Barra de turnos
// =====================================================================================

/** Barra de turnos encima del tablero mientras hay combate. La ven todos; la lleva el máster. */
export function CombatBar({ onOpenToken }: { onOpenToken: (tokenId: string) => void }) {
  const state = useCampaign()
  const { combat, tokens, characters, campaign, isGM, uid, act, rolls } = state
  const rules = resolveRules(campaign)
  const [banner, setBanner] = useState<{ key: string; text: string; mine: boolean; big?: boolean } | null>(null)
  const lastTurn = useRef<string | null>(null)
  const lastEnded = useRef<string | null | undefined>(undefined)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  // El máster cambia el orden arrastrando las tarjetas.
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null)
  // Turno (turnKey) en el que el máster ha decidido tirar él por el jugador.
  const [takenOver, setTakenOver] = useState('')
  const [busy, setBusy] = useState(false)
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const warned = useRef<Set<string> | null>(null)
  useEffect(() => () => clearTimeout(bannerTimer.current), [])
  /** Enseña un aviso grande un rato. */
  const flash = (b: NonNullable<typeof banner>, ms: number) => {
    clearTimeout(bannerTimer.current)
    setBanner(b)
    bannerTimer.current = setTimeout(() => setBanner(null), ms)
  }

  const slots = combat.order.map((s) => ({ ...s, t: tokens.find((t) => t.id === s.tokenId) })).filter((s): s is typeof s & { t: Token } => Boolean(s.t))
  const teams = [...new Set(slots.map((s) => teamOf(s, s.t)))]
  const current = combat.order[combat.turn]
  const currentToken = tokens.find((t) => t.id === current?.tokenId)
  const nameOf = (t: Token) => tokenLook(t, state).name
  const isMine = (tokenId: string) => {
    const t = tokens.find((x) => x.id === tokenId)
    return Boolean(t && t.kind === 'pc' && t.ownerId === uid)
  }
  const guards = combat.guards ?? []
  const buffs = combat.buffs ?? {}
  const history = combat.history ?? []
  const threats = combat.threats ?? []
  const applied = combat.applied ?? []

  // Aviso grande cada vez que cambia el turno.
  useEffect(() => {
    if (!combat.active || !currentToken) {
      lastTurn.current = null
      return
    }
    const key = `${combat.round}-${combat.turn}-${currentToken.id}`
    if (lastTurn.current === key) return
    const first = lastTurn.current === null
    lastTurn.current = key
    const mine = isMine(currentToken.id)
    const name = nameOf(currentToken)
    flash({ key, text: first ? `¡Empieza el combate! Turno de ${name}` : mine ? `¡Te toca, ${name}!` : `Turno de ${name}`, mine }, 2200)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [combat.active, combat.round, combat.turn, currentToken?.id])

  // Aviso de final cuando cae un equipo (no al abrir la página con un combate ya terminado).
  const endedKey = combat.ended?.key ?? null
  useEffect(() => {
    const prev = lastEnded.current
    lastEnded.current = endedKey
    if (prev === undefined || !endedKey || prev === endedKey) return
    const w = combat.ended!.winner
    flash({ key: endedKey, text: w === 'Nadie' ? '¡Han caído todos!' : `¡Fin del combate! Ganan: ${w}`, mine: false, big: true }, 3500)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endedKey])

  // Acciones tiradas en este turno.
  const turnActions = useMemo(
    () =>
      rolls
        .filter((r) => r.action && (combat.turnKey ? r.action.turnKey === combat.turnKey : r.action.round === combat.round && r.action.turn === combat.turn))
        .reverse(),
    [rolls, combat.round, combat.turn, combat.turnKey],
  )
  // Las defensas van dentro del ataque del que se defienden, no como una acción aparte.
  const pendingActions = turnActions.filter((r) => !r.action!.against)
  // Defensas tiradas que el máster aún no ha aplicado: su escudo ya se ve.
  const pendingDefense = new Map(turnActions.filter((r) => r.action!.against && !applied.includes(r.id)).map((r) => [r.action!.actor, r.action!.fumble ? 0 : r.action!.value]))
  // Ataques ocultos a mis personajes: no veo la tirada, pero me entero y me puedo defender.
  const myThreats = isGM ? [] : threats.filter((th) => th.turnKey === combat.turnKey && !applied.includes(th.roll) && isMine(th.target))

  // «¡Te atacan!» a quien le atacan, para que decida si se defiende.
  useEffect(() => {
    const incoming = [
      ...turnActions.filter((r) => r.action!.kind === 'attack' && isMine(r.action!.target) && !applied.includes(r.id)).map((r) => ({ id: r.id, actor: r.action!.actor })),
      ...myThreats.map((th) => ({ id: th.roll, actor: th.actor })),
    ]
    if (!warned.current) {
      warned.current = new Set(incoming.map((x) => x.id))
      return
    }
    const fresh = incoming.filter((x) => !warned.current!.has(x.id))
    if (!fresh.length) return
    fresh.forEach((x) => warned.current!.add(x.id))
    const a = tokens.find((t) => t.id === fresh[0].actor)
    flash({ key: fresh[0].id, text: `¡${a ? nameOf(a) : 'Alguien'} te ataca!`, mine: true }, 2200)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnActions, threats])

  const bannerView = banner && (
    <div key={banner.key} className={`turn-banner ${banner.mine ? 'mine' : ''} ${banner.big ? 'big' : ''}`}>
      {banner.text}
    </div>
  )

  if (!combat.active) {
    // El máster puede deshacer el golpe que acabó el combate.
    if (isGM && combat.ended && combat.resume)
      return (
        <>
          <div className="combat-ended" onPointerDown={(e) => e.stopPropagation()}>
            <strong>{combat.ended.winner === 'Nadie' ? 'Han caído todos' : `Combate terminado: ganan ${combat.ended.winner}`}</strong>
            <button
              className="btn small"
              onClick={async () => {
                if (combat.resumeSnap) await restoreSnapshot(state, combat.resumeSnap)
                await act.saveCombat({ ...combat.resume!, ended: null, resume: null, resumeSnap: null })
              }}
              title="Devuelve la vida de antes del último golpe y sigue el combate"
            >
              <Icon name="return-arrow" /> Deshacer y seguir
            </button>
            <button className="btn small ghost" onClick={() => act.saveCombat({ ...combat, resume: null, resumeSnap: null })}>
              Vale
            </button>
          </div>
          {bannerView}
        </>
      )
    return bannerView
  }

  async function run(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }

  /**
   * Pasa al siguiente turno (o al que se elija). Aplica los estados de quien empieza (pierden una
   * ronda; el daño queda pendiente para el máster) y guarda la foto del turno que empieza.
   */
  function goTo(turn: number, round: number, skipped: Token[] = []) {
    return run(async () => {
      const nextId = combat.order[turn]?.tokenId
      const nextToken = tokens.find((t) => t.id === nextId)
      // Las defensas de quien empieza su turno ya no valen.
      const g = guards.filter((x) => x.by !== nextId)
      const turnKey = newId()
      let turnStart: Combat['turnStart'] = null
      const condOverride: Record<string, Condition[]> = {}
      // A quien se salta por haberse defendido también se le pasa una ronda de sus estados.
      for (const t of skipped) {
        const list = tokenConditions(t, characters)
        if (!list.length) continue
        const left = startOfTurn(list).next
        if (JSON.stringify(left) === JSON.stringify(list)) continue
        condOverride[t.id] = left
        await saveTokenConditions(act, t, left)
      }
      // Lo de rondas anteriores ya no cuenta.
      const defended = Object.fromEntries(Object.entries(combat.defended ?? {}).filter(([, d]) => d.round >= round))
      if (nextToken) {
        const list = tokenConditions(nextToken, characters)
        if (list.length) {
          const { next: left, dots, skip } = startOfTurn(list)
          if (JSON.stringify(left) !== JSON.stringify(list)) {
            condOverride[nextToken.id] = left
            await saveTokenConditions(act, nextToken, left)
          }
          if (dots.length || skip) turnStart = { tokenId: nextToken.id, turnKey, dots, skip, done: !dots.length }
        }
      }
      const snap = takeSnapshot(state, round, turn, g, buffs, condOverride, defended)
      await act.saveCombat({ ...combat, turn, round, guards: g, defended, threats: [], applied: [], turnKey, turnStart, history: [...history, snap].slice(-MAX_HISTORY) })
    })
  }

  /**
   * Pasa al siguiente que pueda jugar: se salta a los muertos y a quien ya gastó su turno de la
   * ronda defendiéndose (salvo que tenga veneno o algo así pendiente: entonces le toca igual,
   * para que el máster lo aplique, aunque no pueda hacer nada más).
   */
  function next() {
    const n = combat.order.length
    if (!n) return
    let turn = combat.turn
    let round = combat.round
    const skipped: Token[] = []
    for (let i = 0; i < n * 2; i++) {
      turn++
      if (turn >= n) {
        turn = 0
        round++
      }
      const t = tokens.find((x) => x.id === combat.order[turn]?.tokenId)
      if (!t || isOut(state, t, rules)) continue
      if (spentDefending(combat, t.id, round) && !tokenConditions(t, characters).some((c) => c.dot)) {
        skipped.push(t)
        continue
      }
      break
    }
    goTo(turn, round, skipped)
  }

  /** Vuelve al turno anterior y deshace todo lo que ha pasado desde que empezó. */
  function back() {
    if (history.length < 2) return
    const prev = history[history.length - 2]
    const prevToken = tokens.find((t) => t.id === combat.order[prev.turn]?.tokenId)
    const who = prevToken ? nameOf(prevToken) : 'el anterior'
    if (!confirm(`¿Volver al turno de ${who}? Se deshará lo que ha pasado desde que empezó ese turno (vida, defensas, bufos y quién se ha defendido).`)) return
    run(async () => {
      await restoreSnapshot(state, prev)
      await act.saveCombat({ ...combat, round: prev.round, turn: Math.min(prev.turn, combat.order.length - 1), guards: prev.guards, buffs: prev.buffs, defended: prev.defended ?? {}, threats: [], applied: [], turnKey: newId(), turnStart: null, history: history.slice(0, -1) })
    })
  }

  /** Cambia el orden sin cambiar a quién le toca. */
  function reorder(from: number, to: number) {
    const currentId = combat.order[combat.turn]?.tokenId
    const order = move(combat.order, from, to)
    act.saveCombat({ ...combat, order, turn: Math.max(0, order.findIndex((s) => s.tokenId === currentId)) })
  }

  function addToCombat(t: Token) {
    const slot: CombatSlot = { tokenId: t.id, initiative: statOf(state, t, rules.orderStat), team: defaultTeam(t) }
    const currentId = combat.order[combat.turn]?.tokenId
    // Va al final de su grupo: los enemigos tras el último enemigo, los jugadores al final.
    let at = combat.order.length
    if (rules.enabled && rules.enemiesFirst && slot.team !== PLAYERS) {
      at = combat.order.findIndex((s) => teamOf(s, tokens.find((x) => x.id === s.tokenId)) === PLAYERS)
      if (at < 0) at = combat.order.length
    }
    const order = [...combat.order]
    order.splice(at, 0, slot)
    act.saveCombat({ ...combat, order, turn: Math.max(0, order.findIndex((s) => s.tokenId === currentId)) })
    setAdding(false)
  }

  const notIn = tokens.filter((t) => !combat.order.some((s) => s.tokenId === t.id))
  // Cada jugador tira lo de su personaje. El máster tira por enemigos y PNJ, y por un jugador solo si lo pide.
  const playerTurn = Boolean(currentToken && currentToken.kind === 'pc' && currentToken.ownerId !== uid)
  const takeOver = Boolean(takenOver && takenOver === combat.turnKey)
  const canAct = currentToken && (isMine(currentToken.id) || (isGM && (!playerTurn || takeOver)))
  const turnStartHere = Boolean(combat.turnStart && currentToken && combat.turnStart.tokenId === currentToken.id && combat.turnStart.turnKey === combat.turnKey)
  // Por qué pierde este turno quien lo tiene (aturdido, o ya se defendió en esta ronda).
  const currentSpent = Boolean(currentToken && spentDefending(combat, currentToken.id))
  const skipText = !currentToken
    ? ''
    : turnStartHere && combat.turnStart!.skip
      ? `${nameOf(currentToken)} está ${combat.turnStart!.skip.toLowerCase()}`
      : currentSpent
        ? `${nameOf(currentToken)} ya gastó su turno de esta ronda defendiéndose`
        : ''

  return (
    <>
      <div className="combat-wrap" onPointerDown={(e) => e.stopPropagation()}>
        <div className="combat-bar">
          <div className="combat-round">
            <span>Ronda</span>
            <strong>{combat.round}</strong>
          </div>
          <ol className="combat-order">
            {slots.map((s, i) => {
              const { hp, hpMax } = tokenHp(s.t, characters)
              const guard = guards.filter((g) => g.target === s.tokenId).reduce((a, g) => a + g.value, 0)
              const buff = buffs[s.tokenId] ?? 0
              // Su defensa de esta ronda (o la que acaba de tirar): la ven todos.
              const spent = spentDefending(combat, s.tokenId)
              const shield = pendingDefense.get(s.tokenId) ?? (spent ? combat.defended![s.tokenId].value : undefined)
              const out = isOut(state, s.t, rules)
              const look = tokenLook(s.t, state)
              const team = teamOf(s, s.t)
              // De los enemigos, los jugadores no saben ni la vida ni las defensas (salvo que el máster lo enseñe).
              const known = canSeeHp(s.t, isGM)
              const conds = tokenConditions(s.t, characters)
              const pcChar = s.t.kind === 'pc' ? characters.find((c) => c.id === s.t.refId) : undefined
              return (
                <li
                  key={s.tokenId}
                  className={`${i === combat.turn ? 'current' : ''} ${isMine(s.tokenId) ? 'mine' : ''} ${hp !== null && hp <= 0 ? 'down' : ''} ${out ? 'out' : ''} ${spent && i !== combat.turn ? 'spent' : ''} ${drag?.from === i ? 'dragging' : ''} ${drag && drag.over === i && drag.from !== i ? (drag.from < i ? 'drop-after' : 'drop-before') : ''}`}
                  style={{ ['--c' as string]: look.color, ['--team' as string]: teamColor(team, teams) }}
                  onClick={() => onOpenToken(s.tokenId)}
                  title={`${look.name} · ${team}${hp !== null && known ? ` · ${hp}/${hpMax} de vida` : ''}${out ? ' · fuera de combate: no le toca' : ''}${spent ? ' · ya gastó su turno de esta ronda defendiéndose' : ''}${isGM ? ' · arrastra para cambiar el orden' : ''}`}
                  draggable={isGM}
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move'
                    setDrag({ from: i, over: i })
                  }}
                  onDragOver={(e) => {
                    if (!drag) return
                    e.preventDefault()
                    if (drag.over !== i) setDrag({ ...drag, over: i })
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    if (drag && drag.from !== i) reorder(drag.from, i)
                    setDrag(null)
                  }}
                  onDragEnd={() => setDrag(null)}
                >
                  <Portrait src={tokenImage(s.t, characters)} name={look.name} round size="sm" />
                  <span className="co-name">{look.name}</span>
                  {known && hp !== null && <HpBar hp={hp} hpMax={hpMax} small />}
                  <span className="co-status">
                    {out && !pcChar?.death?.dead && !pcChar?.death?.stable && <span className="co-death" title="Muerto: no le toca hasta que le curen">💀</span>}
                    {pcChar?.death?.dead && <span className="co-death" title="Muerto">💀</span>}
                    {pcChar && hp !== null && hp <= 0 && !pcChar.death?.dead && rules.deathSaves && (
                      <span className="co-death" title={pcChar.death?.stable ? 'Estable (inconsciente)' : `Inconsciente: ${pcChar.death?.ok ?? 0} éxitos, ${pcChar.death?.ko ?? 0} fallos`}>
                        {pcChar.death?.stable ? '🛌' : `${'●'.repeat(pcChar.death?.ok ?? 0)}${'✖'.repeat(pcChar.death?.ko ?? 0)}` || '…'}
                      </span>
                    )}
                    {conds.map((c) => (
                      <span key={c.id} className="co-cond" title={conditionTitle(c)}>
                        {c.icon}
                      </span>
                    ))}
                    {shield !== undefined && (
                      <span className={`co-guard defending ${pendingDefense.has(s.tokenId) ? 'pending' : ''}`} title={`Se defiende con ${shield}${spent ? ': ya no le toca en esta ronda' : ''}`}>
                        🛡{shield}
                      </span>
                    )}
                    {guard > 0 && (
                      <span className="co-guard" title={`Protegido: aguanta ${guard} de daño`}>
                        🛡{guard}
                      </span>
                    )}
                    {buff > 0 && (
                      <span className="co-buff" title={`Bufo: +${buff} a su próximo ataque`}>
                        +{buff}
                      </span>
                    )}
                  </span>
                  {isGM && (
                    <button
                      className={`co-edit ${editing === s.tokenId ? 'on' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setEditing(editing === s.tokenId ? null : s.tokenId)
                      }}
                      title="Cambiar vida, defensa, bufo o equipo"
                    >
                      ✎
                    </button>
                  )}
                </li>
              )
            })}
          </ol>
          {isGM && (
            <div className="combat-controls">
              <button className="btn small" onClick={back} disabled={busy || history.length < 2} title="Volver al turno anterior (deshace lo que pasó desde que empezó)">
                ◀ Atrás
              </button>
              <button className="btn small primary" onClick={next} disabled={busy}>
                Siguiente ▶
              </button>
              {notIn.length > 0 && (
                <div className="combat-more">
                  <button className={`btn small wide ${adding ? 'active' : ''}`} onClick={() => setAdding(!adding)} title="Meter en el combate a alguien que está en el tablero">
                    + Añadir
                  </button>
                  {adding && (
                    <div className="popover add-menu">
                      {notIn.map((t) => (
                        <button key={t.id} className="btn small ghost wide" onClick={() => addToCombat(t)}>
                          {nameOf(t)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <button className={`btn small danger-soft ${notIn.length ? '' : 'span-2'}`} onClick={() => confirm('¿Terminar el combate?') && act.saveCombat({ ...EMPTY_COMBAT, history: [], guards: [], buffs: {}, applied: [], turnKey: '', ended: null, resume: null, resumeSnap: null })}>
                Terminar
              </button>
            </div>
          )}
        </div>

        {isGM && editing && <SlotEditor key={editing} tokenId={editing} teams={teams} onClose={() => setEditing(null)} />}

        {rules.enabled && currentToken && (canAct || turnActions.length > 0 || turnStartHere || myThreats.length > 0 || currentSpent || (isGM && playerTurn)) && (
          <div className="combat-panel">
            {turnStartHere && <TurnStartPanel start={combat.turnStart!} />}
            {currentSpent && (
              <p className="turn-skip">
                🛡 <strong>{nameOf(currentToken)}</strong> ya gastó su turno de esta ronda defendiéndose.
              </p>
            )}
            {myThreats.map((th) => (
              <ThreatCard key={th.roll} threat={th} rules={rules} />
            ))}
            {isGM && playerTurn && !canAct && !currentSpent && !pendingActions.some((r) => r.action!.actor === currentToken.id) && (
              <div className="ap-waiting">
                <span>
                  Le toca tirar a <strong>{memberName(campaign, currentToken.ownerId)}</strong> ({nameOf(currentToken)}).
                </span>
                <button className="btn small" onClick={() => setTakenOver(combat.turnKey ?? '')} title="Por si no está o no puede tirar">
                  Tirar yo por él
                </button>
              </div>
            )}
            {canAct && <ActionPicker key={`${currentToken.id}-${combat.turnKey}`} actor={currentToken} rules={rules} done={pendingActions.some((r) => r.action!.actor === currentToken.id)} skipText={skipText} />}
            {pendingActions.map((r) => (
              <PendingAction key={r.id} roll={r} rules={rules} />
            ))}
          </div>
        )}
      </div>
      {bannerView}
    </>
  )
}

// =====================================================================================
// El máster cambia lo que quiera de alguien en combate
// =====================================================================================

function SlotEditor({ tokenId, teams, onClose }: { tokenId: string; teams: string[]; onClose: () => void }) {
  const state = useCampaign()
  const { combat, tokens, characters, act } = state
  const t = tokens.find((x) => x.id === tokenId)
  const slot = combat.order.find((s) => s.tokenId === tokenId)
  const { hp, hpMax } = t ? tokenHp(t, characters) : { hp: null, hpMax: null }
  const guards = combat.guards ?? []
  const buffs = combat.buffs ?? {}
  const [hpText, setHpText] = useState(hp === null ? '' : String(hp))
  const [guard, setGuard] = useState(String(guards.filter((g) => g.target === tokenId).reduce((a, g) => a + g.value, 0)))
  const [buff, setBuff] = useState(String(buffs[tokenId] ?? 0))
  const [team, setTeam] = useState(teamOf(slot, t))
  const [spent, setSpent] = useState(spentDefending(combat, tokenId))
  if (!t || !slot) return null
  const name = tokenLook(t, state).name

  async function save() {
    const g = Math.max(0, Number(guard) || 0)
    const b = Math.max(0, Number(buff) || 0)
    const nb = { ...buffs }
    if (b) nb[tokenId] = b
    else delete nb[tokenId]
    const defended = { ...(combat.defended ?? {}) }
    if (spent && !spentDefending(combat, tokenId)) defended[tokenId] = { round: combat.round, value: 0 }
    if (!spent) delete defended[tokenId]
    const next: Combat = {
      ...combat,
      order: combat.order.map((s) => (s.tokenId === tokenId ? { ...s, team } : s)),
      guards: [...guards.filter((x) => x.target !== tokenId), ...(g ? [{ by: 'gm', target: tokenId, value: g }] : [])],
      buffs: nb,
      defended,
    }
    const before = { combat, snap: takeSnapshot(state, combat.round, combat.turn, guards, buffs) }
    const hpNow: Record<string, number> = {}
    if (hp !== null && hpText.trim() !== '' && Number(hpText) !== hp) {
      const v = Math.min(hpMax ?? Number(hpText), Number(hpText) || 0)
      await setHpTo(state, t!, v)
      hpNow[tokenId] = v
    }
    await saveOrFinish(state, next, hpNow, before)
    onClose()
  }

  function remove() {
    const idx = combat.order.findIndex((s) => s.tokenId === tokenId)
    const order = combat.order.filter((s) => s.tokenId !== tokenId)
    const turn = idx < combat.turn ? combat.turn - 1 : Math.min(combat.turn, Math.max(0, order.length - 1))
    act.saveCombat({ ...combat, order, turn, active: order.length > 0 })
    onClose()
  }

  return (
    <form
      className="slot-editor"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <strong>{name}</strong>
      {hp !== null && (
        <label>
          Vida
          <span className="row tight">
            <input type="number" onFocus={(e) => e.currentTarget.select()} value={hpText} onChange={(e) => setHpText(e.target.value)} />
            <span className="hint">/ {hpMax}</span>
          </span>
        </label>
      )}
      <label className="check small-check" title="Si ya ha gastado su turno de esta ronda defendiéndose, el turno se lo salta">
        <input type="checkbox" checked={spent} onChange={(e) => setSpent(e.target.checked)} />
        Ya gastó su turno de esta ronda
      </label>
      <label title="Protección puesta a mano: daño que aguanta antes de perder vida">
        Protección
        <input type="number" onFocus={(e) => e.currentTarget.select()} min={0} value={guard} onChange={(e) => setGuard(e.target.value)} />
      </label>
      <label title="Daño extra en su próximo ataque">
        Bufo
        <input type="number" onFocus={(e) => e.currentTarget.select()} min={0} value={buff} onChange={(e) => setBuff(e.target.value)} />
      </label>
      <label>
        Equipo
        <select
          value={team}
          onChange={(e) => {
            if (e.target.value !== '__nuevo') return setTeam(e.target.value)
            const n = prompt('Nombre del equipo nuevo')?.trim()
            if (n) setTeam(n)
          }}
        >
          {[...new Set([...teams, team])].map((tm) => (
            <option key={tm} value={tm}>
              {tm}
            </option>
          ))}
          <option value="__nuevo">Otro equipo…</option>
        </select>
      </label>
      <ConditionEditor token={t} />
      <span className="row tight">
        <button className="btn small primary">Guardar</button>
        <button type="button" className="btn small ghost" onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className="btn small ghost danger" onClick={remove} title="Sacarlo del combate (sigue en el tablero)">
          Sacar
        </button>
      </span>
    </form>
  )
}

// =====================================================================================
// Elegir y tirar la acción del turno
// =====================================================================================

const KIND_LABEL: Record<ActionKind, string> = { attack: 'Atacar', defend: 'Defender', heal: 'Curar', buff: 'Bufar', stabilize: 'Estabilizar', death: 'Contra la muerte' }

/** Lo que le pasa a quien empieza su turno por sus estados: daño (lo aplica el máster) o perder el turno. */
function TurnStartPanel({ start }: { start: NonNullable<Combat['turnStart']> }) {
  const state = useCampaign()
  const { combat, tokens, isGM } = state
  const t = tokens.find((x) => x.id === start.tokenId)
  if (!t) return null
  const name = tokenLook(t, state).name
  const total = start.dots.reduce((a, d) => a + d.value, 0)
  const known = canSeeHp(t, isGM)

  async function apply() {
    const before = { combat, snap: takeSnapshot(state, combat.round, combat.turn, combat.guards ?? [], combat.buffs ?? {}) }
    const hpNow: Record<string, number> = {}
    await changeHpBy(state, t!, -total, hpNow)
    await saveOrFinish(state, { ...combat, turnStart: { ...start, done: true } }, hpNow, before)
  }

  return (
    <>
      {start.skip && (
        <p className="turn-skip">
          <strong>{name}</strong> está {start.skip.toLowerCase()}: pierde el turno.
        </p>
      )}
      {start.dots.length > 0 && (
        <div className={`pending-action ${start.done ? 'applied' : ''}`}>
          <span className="pa-value">{known ? `−${total}` : '☠'}</span>
          <span className="pa-text">{known ? `${name}: ${start.dots.map((d) => `${d.name.toLowerCase()} (−${d.value})`).join(', ')}.` : `A ${name} le hace daño estar ${start.dots.map((d) => d.name.toLowerCase()).join(' y ')}.`}</span>
          {start.done ? (
            <span className="hint">Hecho</span>
          ) : isGM ? (
            <span className="pa-buttons">
              <button className="btn small primary" onClick={apply}>
                Aplicar −{total}
              </button>
              <button className="btn small" onClick={() => state.act.saveCombat({ ...combat, turnStart: { ...start, done: true } })}>
                Ignorar
              </button>
            </span>
          ) : (
            <span className="hint">Esperando al máster</span>
          )}
        </div>
      )}
    </>
  )
}

function ActionPicker({ actor, rules, done, skipText }: { actor: Token; rules: Rules; done: boolean; skipText: string }) {
  const state = useCampaign()
  const { campaign, combat, tokens, characters, isGM, act } = state
  const [kind, setKind] = useState<ActionKind>('attack')
  const [attackStat, setAttackStat] = useState(rules.attackStats[0] ?? '')
  const [bonus, setBonus] = useState(actor.bonus ?? 0)
  const [target, setTarget] = useState('')
  const [weaponId, setWeaponId] = useState('')
  const [error, setError] = useState('')
  const pc = actor.kind === 'pc'
  // Las tiradas de los enemigos son secretas por defecto: los jugadores solo ven lo que les pasa.
  const [hidden, setHidden] = useState(!pc)
  const [options, setOptions] = useState(false)
  // ✎: tirada escrita a mano en lugar de la de siempre.
  const [custom, setCustom] = useState<string | null>(null)
  const statName = (id: string) => campaign.statDefs.find((d) => d.id === id)?.name ?? '?'
  const nameOf = (t: Token) => tokenLook(t, state).name

  const participants = combat.order.map((s) => tokens.find((t) => t.id === s.tokenId)).filter((t): t is Token => Boolean(t))
  const team = (t: Token) => teamOf(combat.order.find((s) => s.tokenId === t.id), t)
  const charOf = (t: Token) => (t.kind === 'pc' ? characters.find((c) => c.id === t.refId) : undefined)
  // A los muertos ya no se les ataca (pero sí se les puede curar).
  const foes = participants.filter((t) => team(t) !== team(actor) && !isOut(state, t, rules))
  const friends = participants.filter((t) => team(t) === team(actor))
  // Aliados inconscientes a los que se puede estabilizar.
  const dying = rules.deathSaves ? friends.filter((t) => t.id !== actor.id && isDying(charOf(t))) : []
  // Defenderse no es una acción del turno: se hace al recibir un ataque.
  const kinds: ActionKind[] = ['attack', 'heal', 'buff', ...(dying.length ? (['stabilize'] as ActionKind[]) : [])]
  const suggested = kind === 'attack' ? foes : kind === 'buff' ? friends.filter((t) => t.id !== actor.id) : kind === 'stabilize' ? dying : friends
  // Objetivo por defecto: al atacar, el primer rival en pie; al curar, uno mismo.
  const defaultTarget = kind === 'attack' ? (foes[0]?.id ?? '') : kind === 'buff' || kind === 'stabilize' ? (suggested[0]?.id ?? actor.id) : actor.id
  const chosen = participants.some((t) => t.id === target) ? target : defaultTarget

  const statId = kind === 'attack' ? attackStat : rules.healStat
  // Objetos: el arma con la que ataca suma su daño; armaduras y demás equipados suman siempre.
  const sheet = pc ? state.sheets[actor.refId] : undefined
  const weapons = (sheet?.inventory ?? []).filter((it) => it.kind === 'arma' && isActive(it))
  const weapon = weapons.find((w) => w.id === weaponId) ?? (weaponId === 'none' ? undefined : weapons[0])
  const weaponAtk = (weapon?.effects ?? []).filter((e) => e.stat === 'atk').reduce((a, e) => a + e.value, 0)
  const gear =
    kind === 'attack' ? weaponAtk + itemBonus(sheet, 'atk', (it) => it.kind === 'arma') : kind === 'heal' || kind === 'buff' || kind === 'stabilize' ? itemBonus(sheet, 'heal') : 0
  const value = pc ? statOf(state, actor, statId) + gear : bonus

  const me = charOf(actor)
  const defaultExpr = `1d20${value ? (value > 0 ? `+${value}` : value) : ''}`

  if (me?.death?.dead) return <p className="hint combat-wait">{nameOf(actor)} ha muerto.</p>
  if (skipText && !isGM) return <p className="hint combat-wait">{skipText}: pierdes este turno.</p>
  if (done && !isGM) return <p className="hint combat-wait">Ya has actuado este turno. El máster aplicará el resultado y pasará el turno.</p>

  // Inconsciente: en su turno solo puede tirar contra la muerte.
  if (rules.deathSaves && isDying(me)) {
    const d = me!.death
    return (
      <div className="action-picker">
        <div className="ap-row">
          <strong className="ap-who">{nameOf(actor)} está inconsciente</strong>
          <span className="death-pips" title="Éxitos y fallos">
            {'●'.repeat(d?.ok ?? 0)}
            {'○'.repeat(3 - (d?.ok ?? 0))} · {'✖'.repeat(d?.ko ?? 0)}
            {'○'.repeat(3 - (d?.ko ?? 0))}
          </span>
        </div>
        <p className="hint">Tira 1d20 sin sumar nada: con 10 o más, un éxito; con menos, un fallo. Tres éxitos: estable. Tres fallos: muere. Un 20 le despierta; un 1 son dos fallos.</p>
        <div className="ap-row">
          <button className="btn primary small" onClick={() => roll('death')}>
            <Icon name="skull-crossed-bones" /> Tirar contra la muerte
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </div>
    )
  }

  async function roll(forced?: ActionKind) {
    setError('')
    const k = forced ?? kind
    let r
    try {
      r = k !== 'death' && custom?.trim() ? customActionRoll(custom) : actionRoll(k === 'death' ? 0 : value)
    } catch (e) {
      return setError(e instanceof Error ? e.message : 'No entiendo esa tirada')
    }
    const tgtId = k === 'death' ? actor.id : chosen
    const tgt = tokens.find((t) => t.id === tgtId)
    const targetName = tgt ? publicName(tgt, state) : ''
    const what =
      k === 'death' ? 'Contra la muerte' : k === 'stabilize' ? 'Estabilizar' : k === 'attack' ? `Ataque${weapon ? ` con ${weapon.name}` : ''} (${pc ? statName(statId) : 'bono'})` : k === 'heal' ? 'Curación' : 'Bufo'
    const extra = r.crit ? ' · ¡CRÍTICO!' : r.fumble ? ' · ¡PIFIA!' : ''
    const secret = isGM && hidden
    const id = newId()
    const action: RollAction = { kind: k, actor: actor.id, target: tgtId, round: combat.round, turn: combat.turn, turnKey: combat.turnKey ?? '', value: r.value, crit: r.crit, fumble: r.fumble, stat: k === 'death' ? '' : pc ? statName(statId) : 'bono' }
    const err = await act.roll({
      id,
      expr: r.expr,
      preset: { expr: r.expr, parts: r.parts, total: r.total },
      secret,
      label: `${what}${targetName && tgtId !== actor.id ? ` → ${targetName}` : k === 'heal' ? ' (a sí mismo)' : ''}${extra}`,
      character: publicName(actor, state),
      ...(pc ? { characterId: actor.refId } : {}),
      action,
    })
    if (err) return setError(err)
    // Un ataque oculto a un jugador: no ve la tirada, pero tiene que enterarse para poder defenderse.
    if (secret && k === 'attack' && !r.fumble && tgt?.kind === 'pc' && canDefend(state, rules, tgt, actor.id).ok)
      await act.saveCombat({ ...combat, threats: [...(combat.threats ?? []), { roll: id, actor: actor.id, target: tgt.id, turnKey: combat.turnKey ?? '' }] })
    // El arma gasta un uso al atacar.
    if (sheet && k === 'attack' && weapon && usesLeft(weapon) !== Infinity) await act.patchSheet(actor.refId, { inventory: spendUse(sheet.inventory, weapon.id) })
  }

  return (
    <div className="action-picker">
      <div className="ap-row">
        <strong className="ap-who">{done ? `Otra acción de ${nameOf(actor)}` : `${nameOf(actor)}:`}</strong>
        {kinds.map((k) => (
          <button key={k} className={`btn small ${kind === k ? 'active' : 'ghost'}`} onClick={() => setKind(k)}>
            {KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <div className="ap-row">
        {kind === 'attack' && pc && (
          <select value={attackStat} onChange={(e) => setAttackStat(e.target.value)} aria-label="Con qué ataca">
            {rules.attackStats.map((id) => (
              <option key={id} value={id}>
                {statName(id)} ({statOf(state, actor, id)})
              </option>
            ))}
          </select>
        )}
        {kind === 'attack' && pc && weapons.length > 0 && (
          <select value={weapon?.id ?? 'none'} onChange={(e) => setWeaponId(e.target.value)} aria-label="Con qué arma">
            {weapons.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
                {usesLeft(w) !== Infinity ? ` (${w.uses} usos)` : ''}
              </option>
            ))}
            <option value="none">Sin arma</option>
          </select>
        )}
        {!pc && (
          <label className="row tight hint ap-bonus">
            Bono
            <NumInput value={bonus} onChange={setBonus} />
          </label>
        )}
        <select value={chosen} onChange={(e) => setTarget(e.target.value)} aria-label="Objetivo">
          {[...suggested, ...participants.filter((t) => !suggested.includes(t))].map((t) => (
            <option key={t.id} value={t.id}>
              {t.id === actor.id ? `${nameOf(t)} (a sí mismo)` : `${nameOf(t)}${team(t) !== team(actor) ? '' : ' (aliado)'}`}
            </option>
          ))}
        </select>
        {custom !== null && (
          <input
            className="ap-expr"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && roll()}
            placeholder="2d6+3"
            aria-label="Tirada personalizada"
            autoFocus
          />
        )}
        <button className="btn primary small" onClick={() => roll()} title={isGM && hidden ? 'Tirada oculta: solo la ves tú' : undefined}>
          <Icon name="rolling-dices" /> {isGM && hidden ? '🔒 ' : ''}
          {custom !== null ? 'Tirar' : defaultExpr}
        </button>
        <button
          className={`btn icon small ${custom !== null ? 'active' : ''}`}
          onClick={() => setCustom(custom === null ? defaultExpr : null)}
          title={custom === null ? 'Tirada personalizada (escribirla a mano)' : 'Volver a la tirada normal'}
          aria-label="Tirada personalizada"
        >
          ✎
        </button>
        {isGM && (
          <button className={`btn icon small ${options ? 'active' : ''}`} onClick={() => setOptions(!options)} title="Más opciones" aria-label="Más opciones">
            ⋯
          </button>
        )}
      </div>
      {isGM && options && (
        <div className="ap-row ap-options">
          <label className="check small-check" title="Solo tú ves la tirada; los jugadores ven lo que les pasa al aplicarla">
            <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} />
            Tirada oculta (solo la ves tú)
          </label>
        </div>
      )}
      {skipText && isGM && <p className="hint">{skipText}: le toca perder el turno (puedes hacerle actuar igualmente).</p>}
      {error && <p className="error">{error}</p>}
    </div>
  )
}

// =====================================================================================
// El máster aplica (o descarta) lo que se ha tirado, y puede ajustarlo antes
// =====================================================================================

/**
 * Los botones para defenderse de un ataque: el jugador, de los suyos; el máster, de enemigos y
 * PNJ (y de un jugador si hace falta). Defenderse gasta el turno de esta ronda.
 */
function DefendControls({ attack, rules }: { attack: { roll: string; actor: string; target: string }; rules: Rules }) {
  const state = useCampaign()
  const { tokens, campaign, combat, uid, isGM } = state
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tgt = tokens.find((t) => t.id === attack.target)
  const check = canDefend(state, rules, tgt, attack.actor)
  if (!tgt || !check.ok) return null
  const name = tokenLook(tgt, state).name
  const mine = tgt.kind === 'pc' && tgt.ownerId === uid
  const already = spentDefending(combat, tgt.id)
  const cost = already ? 'ya se está defendiendo esta ronda' : 'gasta su turno de esta ronda'

  async function defend() {
    setBusy(true)
    setError('')
    const err = await rollDefense(state, rules, tgt!, attack)
    if (err) setError(err)
    setBusy(false)
  }

  if (mine)
    return (
      <span className="defend-row">
        <button className="btn small defend-btn" disabled={busy} onClick={defend} title={already ? 'Ya has gastado tu turno de esta ronda en defenderte: puedes volver a hacerlo' : 'Tiras tu defensa, pero pierdes tu turno de esta ronda'}>
          <Icon name="checked-shield" /> Defenderme <small>({already ? 'ya te defiendes esta ronda' : 'gastas tu turno'})</small>
        </button>
        {error && <span className="error">{error}</span>}
      </span>
    )
  if (isGM && tgt.kind !== 'pc')
    return (
      <span className="defend-row">
        <button className="btn small defend-btn" disabled={busy} onClick={defend} title={`${name} tira su defensa y ${cost}`}>
          <Icon name="checked-shield" /> Que se defienda
        </button>
        {error && <span className="error">{error}</span>}
      </span>
    )
  return (
    <span className="defend-row hint">
      🛡 {tgt.kind === 'pc' ? `${memberName(campaign, tgt.ownerId)} puede defender a ${name}` : `${name} puede defenderse`} ({cost}).
      {isGM && (
        <button className="btn small ghost" disabled={busy} onClick={defend}>
          Defender yo por él
        </button>
      )}
      {error && <span className="error">{error}</span>}
    </span>
  )
}

/** Un ataque oculto del máster a uno de mis personajes: no veo la tirada, pero me puedo defender. */
function ThreatCard({ threat, rules }: { threat: NonNullable<Combat['threats']>[number]; rules: Rules }) {
  const state = useCampaign()
  const { tokens, rolls } = state
  const attacker = tokens.find((t) => t.id === threat.actor)
  const tgt = tokens.find((t) => t.id === threat.target)
  const def = defenseFor(rolls, threat.roll)
  const name = (t: Token | undefined) => (t ? tokenLook(t, state).name : '?')
  return (
    <div className="pending-action threat">
      <span className="pa-value">⚔</span>
      <span className="pa-text">
        ¡{name(attacker)} ataca a {name(tgt)}!
        {def ? ` Te defiendes con ${def.action!.fumble ? '0 (pifia)' : def.action!.value}. Esperando al máster.` : ''}
        {!def && <DefendControls attack={threat} rules={rules} />}
      </span>
    </div>
  )
}

function PendingAction({ roll, rules }: { roll: Roll; rules: Rules }) {
  const state = useCampaign()
  const { combat, tokens, isGM, rolls } = state
  const a = roll.action!
  const [target, setTarget] = useState(a.target)
  const [adjust, setAdjust] = useState(0)
  const appliedList = combat.applied ?? []
  const applied = appliedList.includes(roll.id)
  const actor = tokens.find((t) => t.id === a.actor)
  const tgt = tokens.find((t) => t.id === target)
  const guards = combat.guards ?? []
  const buffs = combat.buffs ?? {}
  const participants = combat.order.map((s) => tokens.find((t) => t.id === s.tokenId)).filter((t): t is Token => Boolean(t))
  if (!actor) return null
  const nameOf = (t: Token | undefined) => (t ? tokenLook(t, state).name : '?')
  const self = target === a.actor

  // La defensa del atacado, si se ha defendido (cuenta contra el objetivo que eligió el atacante).
  const defRoll = a.kind === 'attack' && target === a.target ? defenseFor(rolls, roll.id) : undefined
  const defense = defRoll ? (defRoll.action!.fumble ? 0 : defRoll.action!.value) : 0
  // Pifiar al defenderse: no para nada y encima se hace daño.
  const defFumble = Boolean(defRoll?.action!.fumble)
  const selfHarm = defFumble ? rules.fumbleDamage : 0

  const guardOnTarget = guards.filter((g) => g.target === target).reduce((s, g) => s + g.value, 0)
  const buff = buffs[a.actor] ?? 0
  const damage = a.value + buff
  // Lo que se aplica, ya con defensas y bufos; el máster le suma o resta el ajuste.
  const base = a.fumble ? rules.fumbleDamage : a.kind === 'attack' ? Math.max(0, damage - guardOnTarget - defense) : a.value
  const amount = Math.max(0, base + adjust)
  const adj = adjust ? ` (${base} ${adjust > 0 ? '+' : '−'} ${Math.abs(adjust)} del máster)` : ''

  // Tiradas contra la muerte y para estabilizar: no hacen daño ni curan.
  const special = a.kind === 'death' || a.kind === 'stabilize'
  const natural = a.crit ? 20 : a.fumble ? 1 : a.value
  const stabilized = a.kind === 'stabilize' && !a.fumble && a.value >= 10

  let text: string
  if (a.kind === 'death')
    text = `${nameOf(actor)} tira contra la muerte: ${natural >= 20 ? '¡20! Se despierta con 1 de vida.' : natural === 1 ? '¡un 1! Dos fallos.' : natural >= 10 ? 'éxito.' : 'fallo.'}`
  else if (a.kind === 'stabilize') text = `${nameOf(actor)} intenta estabilizar a ${nameOf(tgt)}: ${stabilized ? 'lo consigue (deja de tirar contra la muerte).' : 'no lo consigue.'}`
  else if (a.fumble) text = `¡Pifia! ${nameOf(actor)} pierde ${amount} de vida${adj}.`
  else if (a.kind === 'attack') {
    const protections = [defRoll ? `se defiende con ${defense}${defFumble ? ` (¡pifia! pierde ${selfHarm} más)` : ''}` : '', guardOnTarget ? `tiene ${guardOnTarget} de protección` : ''].filter(Boolean).join(' y ')
    text = `${nameOf(actor)} hace ${damage} de daño${buff ? ` (${a.value} + ${buff} de bufo)` : ''}${a.crit ? ' (crítico)' : ''} a ${nameOf(tgt)}${protections ? `, que ${protections}` : ''}: pierde ${amount + selfHarm}${adj}.`
  } else if (a.kind === 'defend') text = `${nameOf(actor)} protege a ${self ? 'sí mismo' : nameOf(tgt)}: aguantará ${amount} de daño${adj}.`
  else if (a.kind === 'heal') text = `${nameOf(actor)} cura ${amount} de vida a ${self ? 'sí mismo' : nameOf(tgt)}${adj}.`
  else text = `${nameOf(actor)} da +${amount} al próximo ataque de ${nameOf(tgt)}${adj}.`

  // Lo que queda resuelto al aplicar o descartar: el ataque, su defensa y el aviso al jugador.
  const settle = (next: Combat): Combat => ({
    ...next,
    applied: [...appliedList, roll.id, ...(defRoll ? [defRoll.id] : [])],
    threats: (combat.threats ?? []).filter((th) => th.roll !== roll.id),
  })

  async function apply() {
    const before = { combat, snap: takeSnapshot(state, combat.round, combat.turn, guards, buffs) }
    const hpNow: Record<string, number> = {}
    const hurt = (t: Token, delta: number) => changeHpBy(state, t, delta, hpNow, a.crit)
    let next: Combat = { ...combat }
    if (a.kind === 'death' && actor!.kind === 'pc') {
      const c = state.characters.find((x) => x.id === actor!.refId)
      const { death, wake } = applyDeathSave(c?.death, natural)
      if (wake) hpNow[actor!.id] = 1
      await state.act.saveCharacter(actor!.refId, wake ? { hp: 1, death: null } : { death })
    } else if (a.kind === 'stabilize') {
      const c = tgt?.kind === 'pc' ? state.characters.find((x) => x.id === tgt.refId) : undefined
      if (c && stabilized) await state.act.saveCharacter(c.id, { death: { ok: c.death?.ok ?? 0, ko: c.death?.ko ?? 0, stable: true, dead: false } })
    } else if (a.fumble) await hurt(actor!, -amount)
    else if (a.kind === 'attack' && tgt) {
      await hurt(tgt, -(amount + selfHarm))
      const nb = { ...buffs }
      delete nb[a.actor]
      next = { ...next, guards: guards.filter((g) => g.target !== target), buffs: nb }
      // Quien se ha defendido ha gastado su turno de esta ronda (y todos ven con cuánto se defendió).
      if (defRoll) next = { ...next, defended: { ...(combat.defended ?? {}), [tgt.id]: { round: combat.round, value: defense } } }
    } else if (a.kind === 'defend') next = { ...next, guards: [...guards, { by: a.actor, target, value: amount }] }
    else if (a.kind === 'heal' && tgt) await hurt(tgt, amount)
    else if (a.kind === 'buff') next = { ...next, buffs: { ...buffs, [target]: (buffs[target] ?? 0) + amount } }
    await saveOrFinish(state, settle(next), hpNow, before)
  }

  return (
    <div className={`pending-action ${applied ? 'applied' : ''} ${a.crit ? 'crit' : ''} ${a.fumble ? 'fumble' : ''}`}>
      <span className="pa-value" title="Lo que salió en la tirada">
        {a.fumble ? '1' : a.kind === 'death' ? natural : a.value}
      </span>
      <span className="pa-text">
        {text}
        {!applied && a.kind === 'attack' && !a.fumble && !defRoll && target === a.target && <DefendControls attack={{ roll: roll.id, actor: a.actor, target: a.target }} rules={rules} />}
      </span>
      {applied ? (
        <span className="hint">Hecho</span>
      ) : isGM ? (
        <span className="pa-buttons">
          {!a.fumble && !special && (
            <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Objetivo">
              {participants.map((t) => (
                <option key={t.id} value={t.id}>
                  {nameOf(t)}
                </option>
              ))}
            </select>
          )}
          {!special && (
            <label className="pa-adjust" title="Súmale o réstale lo que quieras (un power up, un castigo…)">
              ±
              <NumInput value={adjust} onChange={setAdjust} aria-label="Ajuste del máster" />
            </label>
          )}
          <button className="btn small primary" onClick={apply}>
            Aplicar{special ? '' : ` ${amount + selfHarm}`}
          </button>
          <button className="btn small" onClick={() => state.act.saveCombat(settle(combat))} title="No aplicar esta tirada">
            Descartar
          </button>
        </span>
      ) : (
        <span className="hint">Esperando al máster</span>
      )}
    </div>
  )
}
