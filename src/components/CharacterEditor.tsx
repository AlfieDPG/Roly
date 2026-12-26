import { useState } from 'react'
import { PLAYER_COLORS, emptySheet, memberColor, revealAll, shownSheet, useCampaign } from '../lib/campaign'
import { newId } from '../lib/ids'
import { ICON_BY_ID } from '../lib/itemIcons'
import { classesFor, defaultHint, hpFromStats, resolveRules } from '../lib/rules'
import { maxHpOf } from '../lib/items'
import type { Character, Item, Reveal, Sheet } from '../lib/types'
import { IconPicker } from './IconPicker'
import { ItemFormModal, ItemSummary } from './ItemEditor'
import { ColorChoice, EyeToggle, HelpTip, Icon, ImagePicker, ItemIconView, Modal, NumInput, Stepper } from './ui'

type Draft = Omit<Character, 'id' | 'ownerId'>

/**
 * Crear o editar un personaje jugador. Todo cabe en una pantalla: identidad a la izquierda,
 * estadísticas y textos en el centro, inventario a la derecha.
 */
export function CharacterEditor({ id, onClose, onSaved }: { id: string | null; onClose: () => void; onSaved?: (id: string, character: Draft) => void }) {
  const { campaign, characters, sheets, entries, uid, isGM, act } = useCampaign()
  const regions = entries.filter((e) => e.kind === 'region').map((e) => e.name).sort((a, b) => a.localeCompare(b, 'es'))
  // En «Mis personajes» no hay a quién enseñar nada: los ojos solo salen dentro de una partida.
  const inGame = campaign.id !== 'biblioteca'
  const rules = resolveRules(campaign)
  const existing = id ? characters.find((c) => c.id === id) : undefined
  const startHp = rules.enabled ? hpFromStats(rules, {}) : 10
  const [c, setC] = useState<Draft>(() =>
    existing
      ? {
          name: existing.name,
          race: existing.race ?? '',
          origin: existing.origin ?? '',
          concept: existing.concept,
          image: existing.image,
          color: existing.color || memberColor(existing.ownerId),
          show: existing.show ?? {},
          hp: existing.hp,
          hpMax: existing.hpMax,
        }
      : { name: '', race: '', origin: '', concept: '', image: '', color: memberColor(uid), show: {}, hp: startHp, hpMax: startHp },
  )
  const [hpTouched, setHpTouched] = useState(false)
  const [focusStat, setFocusStat] = useState<string | null>(null)
  const [s, setS] = useState<Sheet>(() => {
    const base = (id && sheets[id]) || emptySheet()
    return { ...base, stats: { ...base.stats }, extraStats: [...base.extraStats], sections: { ...base.sections }, inventory: base.inventory.map((i) => ({ ...i })) }
  })
  const [iconFor, setIconFor] = useState<string | null>(null)
  // El máster puede darle efectos y usos a cualquier objeto.
  const [powerFor, setPowerFor] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const currency = campaign.currency || 'monedas'
  // Con reglas, la vida máxima sale de la Constitución y los puntos están contados.
  const autoMax = rules.enabled ? maxHpOf(rules, s) : c.hpMax
  const hpStatName = campaign.statDefs.find((d) => d.id === rules.hpStat)?.name ?? 'Constitución'
  const [editPoints, setEditPoints] = useState(false)
  const budget = rules.pointBudget + (s.bonusPoints ?? 0)
  const used = campaign.statDefs.reduce((sum, d) => sum + (s.stats[d.id] ?? 0), 0)
  const maxFor = (statId: string) => (s.mainStat === statId ? rules.mainMax : rules.statMax)
  const outOfRange = rules.enabled ? campaign.statDefs.filter((d) => (s.stats[d.id] ?? 0) > maxFor(d.id) || (s.stats[d.id] ?? 0) < rules.statMin) : []
  // Si estaba con la vida llena (o es nuevo) y no se ha tocado, sigue llena al cambiar el máximo.
  const wasFull = !existing || existing.hp >= existing.hpMax
  const shownHp = rules.enabled && !hpTouched && wasFull ? autoMax : c.hp
  const focused = campaign.statDefs.find((d) => d.id === focusStat)
  const show = c.show ?? {}
  const setShow = (patch: Reveal) => setC({ ...c, show: { ...show, ...patch } })
  const eye = (key: 'name' | 'race' | 'origin' | 'concept' | 'stats' | 'inventory', what: string) =>
    inGame && <EyeToggle on={Boolean(show[key])} onChange={(on) => setShow({ [key]: on })} what={what} />
  const setItem = (itemId: string, patch: Partial<Item>) => setS({ ...s, inventory: s.inventory.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) })

  async function save() {
    if (!c.name.trim()) return setError('Ponle un nombre')
    setBusy(true)
    setError('')
    const sheet: Sheet = {
      ...s,
      extraStats: s.extraStats.filter((x) => x.name.trim()),
      inventory: s.inventory.filter((i) => i.name.trim()).map((i) => ({ ...i, name: i.name.trim() })),
    }
    const hpMax = rules.enabled ? autoMax : c.hpMax
    const data: Draft = { ...c, name: c.name.trim(), race: (c.race ?? '').trim(), origin: (c.origin ?? '').trim(), hpMax, hp: Math.min(shownHp, hpMax), shown: shownSheet(c.show, sheet) }
    try {
      if (id) {
        await act.saveCharacter(id, data, sheet)
        onSaved?.(id, data)
      } else {
        // Fuera de la llamada: sin onSaved, «onSaved?.(…)» ni siquiera evalúa lo de dentro y no se guardaba.
        const newCharacterId = await act.createCharacter(data, sheet)
        onSaved?.(newCharacterId, data)
      }
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha podido guardar')
      setBusy(false)
    }
  }

  return (
    <Modal onClose={onClose} className="editor-modal">
      <form
        className="char-editor"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <header className="char-editor-head">
          <h2>{id ? `Editar a ${existing?.name ?? ''}` : 'Nuevo personaje'}</h2>
          <div className="row">
            {error && <span className="error">{error}</span>}
            <button type="button" className="btn ghost" onClick={onClose}>
              Cancelar
            </button>
            <button className="btn primary" disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </header>

        <div className="char-editor-body">
          {/* ---------- Identidad ---------- */}
          <section className="ce-col ce-identity">
            <ImagePicker value={c.image} name={c.name} onChange={(image) => setC({ ...c, image })} />
            <div className="ce-colors">
              <ColorChoice value={c.color ?? ''} onChange={(color) => setC({ ...c, color })} colors={PLAYER_COLORS.slice(0, -1)} />
            </div>
            <label>
              <span className="label-row">Nombre {eye('name', 'su nombre')}</span>
              <input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} maxLength={60} autoFocus={!id} placeholder="Nombre del personaje" />
            </label>
            <div className="ce-pair">
              <label>
                <span className="label-row">Raza {eye('race', 'su raza')}</span>
                <input value={c.race ?? ''} onChange={(e) => setC({ ...c, race: e.target.value })} maxLength={40} placeholder="Humana, elfa…" />
              </label>
              <label>
                <span className="label-row">Origen {eye('origin', 'de dónde viene')}</span>
                <input value={c.origin ?? ''} onChange={(e) => setC({ ...c, origin: e.target.value })} maxLength={50} placeholder={regions[0] ?? 'Su región'} list="ce-regions" />
                <datalist id="ce-regions">
                  {regions.map((r) => (
                    <option key={r} value={r} />
                  ))}
                </datalist>
              </label>
            </div>
            <label>
              <span className="label-row">Concepto {eye('concept', 'su concepto')}</span>
              <input value={c.concept} onChange={(e) => setC({ ...c, concept: e.target.value })} maxLength={120} placeholder="Mercenaria elfa con mala suerte" />
            </label>
            <div className="ce-vitals">
              <div className="vital hp">
                <span className="vital-label label-row">
                  Vida
                  {rules.enabled && (
                    <HelpTip>
                      {rules.hpBase} + {hpStatName} × {rules.hpPerPoint}
                    </HelpTip>
                  )}
                </span>
                <div className="row tight">
                  <NumInput
                    value={shownHp}
                    min={0}
                    onChange={(hp) => {
                      setHpTouched(true)
                      setC({ ...c, hp })
                    }}
                    aria-label="Vida actual"
                  />
                  <span>/</span>
                  {rules.enabled ? (
                    <input type="number" value={autoMax} readOnly title={`${rules.hpBase} + ${hpStatName} × ${rules.hpPerPoint}`} aria-label="Vida máxima" />
                  ) : (
                    <NumInput value={c.hpMax} min={1} onChange={(hpMax) => setC({ ...c, hpMax })} aria-label="Vida máxima" />
                  )}
                </div>
              </div>
              <div className="vital money">
                <span className="vital-label">{currency[0].toUpperCase() + currency.slice(1)}</span>
                <NumInput value={s.money} min={0} onChange={(money) => setS({ ...s, money })} aria-label="Dinero" />
              </div>
            </div>
            {inGame && (
              <div className="reveal-box" title="Lo que ven los demás jugadores. Cada parte tiene su ojo; al principio no se ve nada y el nombre sale como «???»">
                <span className="label-text">Los demás ven</span>
                <button type="button" className="btn small" onClick={() => setC({ ...c, show: revealAll(campaign) })}>
                  <Icon name="eyeball" /> Todo
                </button>
                <button type="button" className="btn small ghost" onClick={() => setC({ ...c, show: {} })}>
                  <Icon name="sight-disabled" /> Nada
                </button>
              </div>
            )}
          </section>

          {/* ---------- Estadísticas y textos ---------- */}
          <section className="ce-col ce-main">
            <div className="ce-box">
              <div className="ce-stats-head">
                <h3 className="label-row">Estadísticas {eye('stats', 'sus estadísticas')}</h3>
                {rules.enabled && (
                  <span className="label-row">
                    <span className={`points ${used > budget ? 'over' : used === budget ? 'exact' : ''}`}>
                      {used} / {budget} puntos
                    </span>
                    {isGM ? (
                      <button type="button" className={`help-btn ${editPoints ? 'on' : ''}`} onClick={() => setEditPoints(!editPoints)} title="Cambiar los puntos" aria-label="Cambiar los puntos">
                        ✎
                      </button>
                    ) : (
                      <HelpTip label="¿Quién decide los puntos?">El máster decide cuántos puntos se reparten (y puede dar puntos de más a un personaje).</HelpTip>
                    )}
                  </span>
                )}
              </div>
              {isGM && editPoints && (
                <div className="points-editor">
                  <label title="Para todos los personajes de la partida. Se guarda al momento">
                    Puntos de la partida
                    <NumInput min={0} value={rules.pointBudget} onChange={(pointBudget) => act.updateCampaign({ rules: { ...(campaign.rules ?? {}), pointBudget } })} />
                  </label>
                  <label title="Solo para este personaje (al subir de nivel, por ejemplo)">
                    De más para este
                    <NumInput value={s.bonusPoints ?? 0} onChange={(bonusPoints) => setS({ ...s, bonusPoints })} />
                  </label>
                </div>
              )}
              <div className="ce-stats">
                {campaign.statDefs.map((d) => {
                  const v = s.stats[d.id] ?? 0
                  const main = s.mainStat === d.id
                  const bad = outOfRange.includes(d)
                  return (
                    <div
                      key={d.id}
                      className={`ce-stat ${main ? 'main' : ''} ${bad ? 'bad' : ''}`}
                      title={d.hint || defaultHint(d.name)}
                      onMouseEnter={() => setFocusStat(d.id)}
                      onMouseLeave={() => setFocusStat(null)}
                    >
                      <span>{d.name}</span>
                      <NumInput
                        value={v}
                        onFocus={() => setFocusStat(d.id)}
                        onChange={(n) => setS({ ...s, stats: { ...s.stats, [d.id]: n } })}
                        aria-label={d.name}
                      />
                      {rules.enabled && (
                        <button
                          type="button"
                          className={`main-toggle ${main ? 'on' : ''}`}
                          onClick={() => setS({ ...s, mainStat: main ? '' : d.id })}
                          title={main ? 'Es la estadística principal' : `Hacer principal (hasta ${rules.mainMax})`}
                        >
                          {main ? '★ Principal' : '☆'}
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
              <p className="stat-help">
                {focused ? (
                  <>
                    <strong>{focused.name}:</strong> {focused.hint || defaultHint(focused.name) || 'Sin descripción.'}
                    {classesFor(focused.name) && <span className="hint"> Principal de: {classesFor(focused.name)}.</span>}
                  </>
                ) : rules.enabled ? (
                  <>
                    Reparte {budget} puntos. Cada una va de {rules.statMin} a {rules.statMax}; marca con ☆ la principal de tu clase, que llega a {rules.mainMax}. Pasa el ratón
                    por una para ver para qué sirve.
                  </>
                ) : (
                  'Pasa el ratón por una estadística para ver para qué sirve.'
                )}
                {outOfRange.length > 0 && <span className="error"> Fuera de límites: {outOfRange.map((d) => d.name).join(', ')}.</span>}
              </p>
              <div className="ce-extra">
                {s.extraStats.map((x, i) => (
                  <span key={i} className="ce-extra-stat">
                    <input
                      value={x.name}
                      placeholder="Habilidad propia"
                      onChange={(e) => setS({ ...s, extraStats: s.extraStats.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) })}
                    />
                    <NumInput className="num" value={x.value} onChange={(n) => setS({ ...s, extraStats: s.extraStats.map((y, j) => (j === i ? { ...y, value: n } : y)) })} />
                    <button type="button" className="btn icon ghost danger" onClick={() => setS({ ...s, extraStats: s.extraStats.filter((_, j) => j !== i) })} aria-label="Quitar">
                      ✕
                    </button>
                  </span>
                ))}
                <button type="button" className="btn small ghost" onClick={() => setS({ ...s, extraStats: [...s.extraStats, { name: '', value: 0 }] })}>
                  + Estadística propia
                </button>
              </div>
            </div>
            <div className="ce-sections" style={{ gridTemplateRows: `repeat(${Math.max(1, campaign.sectionDefs.length)}, minmax(0, 1fr))` }}>
              {campaign.sectionDefs.map((d) => (
                <label key={d.id} className="ce-box ce-section">
                  <h3 className="label-row">
                    {d.name}
                    {inGame && <EyeToggle on={Boolean(show.sections?.[d.id])} onChange={(on) => setShow({ sections: { ...show.sections, [d.id]: on } })} what={d.name.toLowerCase()} />}
                  </h3>
                  <textarea value={s.sections[d.id] ?? ''} onChange={(e) => setS({ ...s, sections: { ...s.sections, [d.id]: e.target.value } })} />
                </label>
              ))}
            </div>
          </section>

          {/* ---------- Inventario ---------- */}
          <section className="ce-col ce-box ce-inventory">
            <h3 className="label-row">Inventario {eye('inventory', 'su inventario y su dinero')}</h3>
            <ul className="inv-edit">
              {s.inventory.map((it) => (
                <li key={it.id}>
                  <button type="button" className="inv-icon-btn" onClick={() => setIconFor(it.id)} title="Cambiar el icono o subir una imagen propia">
                    <ItemIconView id={it.icon} image={it.image} size={30} />
                  </button>
                  <span className="inv-edit-name">
                    <input value={it.name} placeholder="Objeto" onChange={(e) => setItem(it.id, { name: e.target.value })} />
                    <ItemSummary item={it} />
                  </span>
                  {isGM && (
                    <button type="button" className="btn icon ghost" onClick={() => setPowerFor(it.id)} title="Efectos, usos y tipo">
                      ⚙
                    </button>
                  )}
                  <Stepper value={it.qty} min={0} title="cantidad" onChange={(qty) => setItem(it.id, { qty })} />
                  <button type="button" className="btn icon ghost danger" onClick={() => setS({ ...s, inventory: s.inventory.filter((x) => x.id !== it.id) })} aria-label="Quitar objeto">
                    ✕
                  </button>
                </li>
              ))}
              {s.inventory.length === 0 && <li className="hint">Mochila vacía.</li>}
            </ul>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const item: Item = { id: newId(), name: '', qty: 1, icon: '', note: '' }
                setS({ ...s, inventory: [...s.inventory, item] })
                setIconFor(item.id)
              }}
            >
              + Añadir objeto
            </button>
          </section>
        </div>
      </form>
      {powerFor && s.inventory.find((i) => i.id === powerFor) && (
        <ItemFormModal
          title="Objeto"
          item={s.inventory.find((i) => i.id === powerFor)!}
          saveLabel="Vale"
          onClose={() => setPowerFor(null)}
          onSave={async (it) => setItem(powerFor, it)}
        />
      )}
      {iconFor && (
        <IconPicker
          value={s.inventory.find((i) => i.id === iconFor)?.icon ?? ''}
          image={s.inventory.find((i) => i.id === iconFor)?.image}
          onClose={() => setIconFor(null)}
          onPick={(icon) => {
            const it = s.inventory.find((i) => i.id === iconFor)
            // Si el objeto aún no tiene nombre, se le pone el del icono.
            setItem(iconFor, { icon, image: '', ...(it && !it.name.trim() && icon ? { name: iconLabel(icon) } : {}) })
            setIconFor(null)
          }}
          onImage={(image) => {
            setItem(iconFor, { image })
            setIconFor(null)
          }}
        />
      )}
    </Modal>
  )
}

const iconLabel = (id: string) => ICON_BY_ID[id]?.label ?? ''
