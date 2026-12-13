import { useState } from 'react'
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import type { TableOutlet } from '../pages/CampaignLayout'
import { HIDDEN_NAME, characterColor, memberName, revealAll, seesAll, shownName, shownSheet, useCampaign } from '../lib/campaign'
import { statFormula } from '../lib/dice'
import { saveToLibrary, sheetToLibrary } from '../lib/library'
import { defaultHint } from '../lib/rules'
import type { Reveal } from '../lib/types'
import { ConditionChips, ConditionEditor } from './Conditions'
import { ItemSummary } from './ItemEditor'
import { GiveItemModal } from '../pages/Items'
import { itemBonus, isActive, spendUse, usesLeft } from '../lib/items'
import { EyeToggle, HpBar, Icon, ItemIconView, Portrait, PrivateNotes, Stepper } from './ui'

/**
 * Ficha de un personaje jugador, en el panel de la izquierda (el tablero sigue a la vista).
 * Su dueño y el máster pueden tirar con sus estadísticas y cambiar vida, dinero y objetos al vuelo.
 */
export function SheetPage() {
  const { id = '' } = useParams()
  const { editCharacter, place } = useOutletContext<TableOutlet>()
  const { campaign, characters, sheets, uid, isGM, notes, tokens, act } = useCampaign()
  const c = characters.find((x) => x.id === id)
  const sheet = sheets[id]
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [giving, setGiving] = useState(false)
  const nav = useNavigate()
  const base = `/p/${campaign.id}`

  if (!c)
    return (
      <div className="page">
        <p className="empty">
          Este personaje ya no existe. <Link to={`${base}/personajes`}>Ver todos</Link>
        </p>
      </div>
    )
  const canEdit = c.ownerId === uid || isGM
  // Su dueño y el máster lo ven todo (y deciden qué se enseña); los demás, solo lo revelado.
  const all = seesAll(c, uid, isGM)
  const show = c.show ?? {}
  const view = all && sheet ? sheet : (c.shown ?? {})
  const name = shownName(c, uid, isGM)
  const race = all || show.race ? c.race : ''
  const origin = all || show.origin ? c.origin : ''
  const concept = all || show.concept ? c.concept : ''
  const setShow = (next: Reveal) => act.saveCharacter(c.id, { show: next, ...(sheet ? { shown: shownSheet(next, sheet) } : {}) })
  const eye = (key: 'name' | 'race' | 'origin' | 'concept' | 'stats' | 'inventory', what: string) =>
    all && <EyeToggle on={Boolean(show[key])} onChange={(on) => setShow({ ...show, [key]: on })} what={what} />
  const nothingShown = !all && !show.name && !show.race && !show.origin && !show.concept && !view.stats && !view.inventory && !Object.keys(view.sections ?? {}).length
  const currency = campaign.currency || 'monedas'
  const onBoard = tokens.some((t) => t.kind === 'pc' && t.refId === c.id)

  async function rollStat(name: string, value: number) {
    setError((await act.roll({ expr: statFormula(campaign.statRoll, value), label: name, character: c!.name, characterId: c!.id })) ?? '')
  }

  const stats = view.stats
    ? [
        // Con lo que suman o restan los objetos equipados (si se ven).
        ...campaign.statDefs.map((d) => {
          const base = view.stats![d.id] ?? 0
          const extra = view.inventory ? itemBonus({ ...emptyView, inventory: view.inventory }, d.id) : 0
          return { key: d.id, name: d.name, value: base + extra, extra, hint: d.hint || defaultHint(d.name), main: view.mainStat === d.id }
        }),
        ...(view.extraStats ?? []).map((s, i) => ({ key: `x${i}`, name: s.name, value: s.value, extra: 0, hint: '', main: false })),
      ]
    : null
  const inventory = view.inventory ?? null

  return (
    <article className="sheet" style={{ ['--owner' as string]: characterColor(c) }}>
      <header className="sheet-head">
        <Portrait src={c.image} name={name === HIDDEN_NAME ? '?' : name} size="lg" />
        <div className="sheet-title">
          <h2 className="label-row">
            {name} {eye('name', 'su nombre')}
          </h2>
          {(race || origin || all) && (
            <p className="sheet-sub label-row">
              {(race || all) && (
                <span className="label-row">
                  {race || <span className="hint">Sin raza</span>} {eye('race', 'su raza')}
                </span>
              )}
              {(origin || all) && (
                <span className="label-row sheet-origin">
                  📍 {origin || <span className="hint">Sin origen</span>} {eye('origin', 'de dónde viene')}
                </span>
              )}
            </p>
          )}
          {(concept || (all && c.concept)) && (
            <p className="concept label-row">
              {concept} {eye('concept', 'su concepto')}
            </p>
          )}
          <p className="owner-line">
            <span className="owner-dot-inline" /> De {memberName(campaign, c.ownerId)}
          </p>
        </div>
      </header>
      {all && (
        <div className="reveal-bar">
          <span>Qué ven los demás:</span>
          <button className="btn small" onClick={() => setShow(revealAll(campaign))}>
            <Icon name="eyeball" /> Todo
          </button>
          <button className="btn small ghost" onClick={() => setShow({})}>
            <Icon name="sight-disabled" /> Nada
          </button>
        </div>
      )}

      <div className="sheet-body">
        <div className="vitals">
          <div className="vital-block">
            <div className="vital-top">
              <span className="vital-name hp">
                <Icon name="health-normal" /> Vida
              </span>
              {canEdit ? (
                <Stepper value={c.hp} title="vida" onChange={(hp) => act.saveCharacter(c.id, { hp: Math.max(0, Math.min(hp, c.hpMax)), ...(hp > 0 ? { death: null } : {}) })} />
              ) : (
                <strong>
                  {c.hp} / {c.hpMax}
                </strong>
              )}
              {canEdit && <span className="hint">/ {c.hpMax}</span>}
            </div>
            <HpBar hp={c.hp} hpMax={c.hpMax} />
            {c.death?.dead ? (
              <span className="death-line dead">💀 Ha muerto</span>
            ) : c.hp <= 0 ? (
              <span className="death-line">
                {c.death?.stable ? '🛌 Inconsciente, pero estable' : `Inconsciente · ${c.death?.ok ?? 0} éxitos, ${c.death?.ko ?? 0} fallos contra la muerte`}
              </span>
            ) : null}
          </div>
          {view.money !== undefined && (
            <div className="vital-block money">
              <div className="vital-top">
                <span className="vital-name money">
                  <Icon name="two-coins" /> {currency[0].toUpperCase() + currency.slice(1)}
                </span>
                {canEdit && sheet ? <Stepper value={sheet.money} min={0} title="dinero" onChange={(money) => act.patchSheet(c.id, { money })} /> : <strong>{view.money}</strong>}
              </div>
            </div>
          )}
        </div>

        {isGM ? <ConditionEditor character={c} /> : <ConditionChips list={c.conditions ?? []} />}
        {nothingShown && <p className="empty">Aún no sabes nada de este personaje. Apunta abajo lo que vayas descubriendo.</p>}
        {all && !sheet && <p className="hint">Cargando la ficha…</p>}
        {stats && (
            <section>
              <h3 className="sheet-section label-row">
                Estadísticas {canEdit && <small>pulsa para tirar</small>} {eye('stats', 'sus estadísticas')}
              </h3>
              <div className="stat-grid">
                {stats.map((s) =>
                  canEdit ? (
                    <button key={s.key} className={`stat-chip ${s.main ? 'main' : ''}`} onClick={() => rollStat(s.name, s.value)} title={`${s.hint ? `${s.hint}\n` : ''}Tirar ${statFormula(campaign.statRoll, s.value)}`}>
                      <span className="stat-value">{s.value}</span>
                      <span className="stat-name">{s.name}</span>
                      {s.extra !== 0 && <span className="stat-extra">{s.extra > 0 ? `+${s.extra}` : s.extra} objetos</span>}
                    </button>
                  ) : (
                    <div key={s.key} className={`stat-chip ${s.main ? 'main' : ''}`} title={s.hint}>
                      <span className="stat-value">{s.value}</span>
                      <span className="stat-name">{s.name}</span>
                    </div>
                  ),
                )}
              </div>
              {error && <p className="error">{error}</p>}
            </section>
        )}

        {inventory && (
            <section>
              <h3 className="sheet-section label-row">Inventario {eye('inventory', 'su inventario y su dinero')}</h3>
              {inventory.length === 0 ? (
                <p className="hint inv-empty">Mochila vacía.</p>
              ) : (
                <ul className="inv-list">
                  {inventory.map((it) => (
                    <li key={it.id} className={`${it.qty <= 0 || usesLeft(it) === 0 ? 'spent' : ''} ${isActive(it) ? 'equipped' : ''}`} title={it.note || undefined}>
                      <ItemIconView id={it.icon} image={it.image} size={30} />
                      <span className="inv-name">
                        {it.name}
                        <ItemSummary item={it} />
                      </span>
                      {canEdit && sheet && (it.effects?.length ?? 0) > 0 && (
                        <button
                          className={`btn small ${it.equipped ? 'active' : 'ghost'}`}
                          onClick={() => act.patchSheet(c.id, { inventory: sheet.inventory.map((x) => (x.id === it.id ? { ...x, equipped: !x.equipped } : x)) })}
                          title={it.equipped ? 'Quitárselo (deja de aplicar sus efectos)' : 'Equipárselo (aplica sus efectos)'}
                        >
                          {it.equipped ? 'Equipado' : 'Equipar'}
                        </button>
                      )}
                      {canEdit && sheet && usesLeft(it) !== Infinity && usesLeft(it) > 0 && (
                        <button className="btn small ghost" onClick={() => act.patchSheet(c.id, { inventory: spendUse(sheet.inventory, it.id) })} title="Gastar un uso">
                          Usar
                        </button>
                      )}
                      {canEdit && sheet ? (
                        <Stepper
                          value={it.qty}
                          min={0}
                          title={it.name}
                          onChange={(qty) => act.patchSheet(c.id, { inventory: sheet.inventory.map((x) => (x.id === it.id ? { ...x, qty } : x)) })}
                        />
                      ) : (
                        <span className="inv-qty">×{it.qty}</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
        )}

        {campaign.sectionDefs.map((d) =>
          view.sections?.[d.id]?.trim() ? (
            <section key={d.id}>
              <h3 className="sheet-section label-row">
                {d.name}
                {all && <EyeToggle on={Boolean(show.sections?.[d.id])} onChange={(on) => setShow({ ...show, sections: { ...show.sections, [d.id]: on } })} what={d.name.toLowerCase()} />}
              </h3>
              <p className="prose">{view.sections[d.id]}</p>
            </section>
          ) : null,
        )}

        {c.ownerId !== uid && <PrivateNotes title={name === HIDDEN_NAME ? 'Lo que sabes de este personaje' : `Lo que sabes de ${name}`} value={notes[c.id] ?? ''} onSave={(t) => act.saveNote(c.id, t)} rows={4} />}
      </div>

      {canEdit && (
        <footer className="sheet-foot">
          <button className="btn primary" onClick={() => editCharacter(c.id)}>
            <Icon name="quill-ink" /> Editar
          </button>
          {isGM && (
            <button className="btn" onClick={() => setGiving(true)} title="Darle un objeto (preparado o nuevo)">
              <Icon name="swap-bag" /> Dar objeto
            </button>
          )}
          {!onBoard && (
            <button className="btn" onClick={() => place(c)}>
              <Icon name="meeple" /> Al tablero
            </button>
          )}
          {c.ownerId === uid && sheet && (
            <button
              className="btn ghost"
              title="Guarda una copia en «Mis personajes» para usarlo en otras partidas"
              onClick={async () => {
                const { id: _id, ownerId: _o, ...draft } = c
                await saveToLibrary(uid, null, draft, sheetToLibrary(campaign, sheet))
                setSaved('Guardado en «Mis personajes»')
                setTimeout(() => setSaved(''), 2500)
              }}
            >
              <Icon name="book-pile" /> {saved || 'Guardar copia'}
            </button>
          )}
          <span className="spacer" />
          <button
            className="btn icon ghost danger"
            title="Borrar el personaje"
            aria-label="Borrar el personaje"
            onClick={async () => {
              if (!confirm(`¿Borrar a ${c.name} para siempre?`)) return
              nav(`${base}/personajes`)
              await act.deleteCharacter(c.id)
            }}
          >
            <Icon name="trash-can" />
          </button>
        </footer>
      )}
      {giving && <GiveItemModal character={c} onClose={() => setGiving(false)} />}
    </article>
  )
}

const emptyView = { stats: {}, extraStats: [], sections: {}, inventory: [], money: 0 }
