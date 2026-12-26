import { addDoc, collection, deleteDoc, doc, query, serverTimestamp, setDoc } from 'firebase/firestore'
import { DEFAULT_BOARD, EMPTY_COMBAT, emptySheet, normalizeSheet, type Actions, type CampaignState } from './campaign'
import { DEFAULT_SECTIONS, DEFAULT_STATS } from './data'
import { db } from './firebase'
import { useQuery } from './hooks'
import { maxHpOf } from './items'
import { resolveRules } from './rules'
import type { Campaign, Character, Sheet } from './types'

/*
 * «Mis personajes»: una biblioteca de cada usuario, fuera de las partidas (users/{uid}/library).
 * Como cada partida tiene sus propias estadísticas (con sus propios ids), aquí se guardan por
 * NOMBRE. Al traer uno a una partida se emparejan por nombre (sin tildes ni mayúsculas); lo que
 * no encaje se guarda como estadística propia o se añade al texto, para no perder nada.
 */

export type Draft = Omit<Character, 'id' | 'ownerId'>

export interface LibraryEntry {
  id: string
  character: Draft
  /** Estadísticas, textos y principal por nombre. */
  sheet: Sheet
}

const libraryCol = (uid: string) => collection(db, 'users', uid, 'library')

export function useLibrary(uid: string | null) {
  const q = uid ? query(libraryCol(uid)) : null
  const r = useQuery<Omit<LibraryEntry, 'id'>>(q, `library:${uid}`)
  const list = r.data.map((e) => ({ id: e.id, character: e.character, sheet: normalizeSheet(e.sheet) }))
  list.sort((a, b) => a.character.name.localeCompare(b.character.name, 'es'))
  return { list, loading: r.loading, error: r.error }
}

/** Si Firebase no deja usar la biblioteca, casi siempre es que las reglas publicadas son antiguas. */
export const LIBRARY_DENIED = 'Firebase no da permiso para «Mis personajes»: hay que publicar el firestore.rules actual en la consola'

export async function saveToLibrary(uid: string, id: string | null, character: Draft, sheet: Sheet): Promise<string> {
  const data = { character, sheet, updatedAt: serverTimestamp() }
  try {
    if (id) {
      await setDoc(doc(libraryCol(uid), id), data)
      return id
    }
    return (await addDoc(libraryCol(uid), data)).id
  } catch (e) {
    if ((e as { code?: string }).code === 'permission-denied') throw new Error(LIBRARY_DENIED, { cause: e })
    throw e
  }
}

export const deleteFromLibrary = (uid: string, id: string) => deleteDoc(doc(libraryCol(uid), id))

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

/** De una ficha de partida (por ids) a la biblioteca (por nombres). */
export function sheetToLibrary(campaign: Campaign, sheet: Sheet): Sheet {
  const name = (list: { id: string; name: string }[], id: string) => list.find((d) => d.id === id)?.name ?? id
  return {
    ...sheet,
    stats: Object.fromEntries(Object.entries(sheet.stats).map(([id, v]) => [name(campaign.statDefs, id), v])),
    sections: Object.fromEntries(Object.entries(sheet.sections).map(([id, t]) => [name(campaign.sectionDefs, id), t])),
    mainStat: sheet.mainStat ? name(campaign.statDefs, sheet.mainStat) : '',
  }
}

/** De la biblioteca a una partida concreta: empareja por nombre y no pierde lo que no encaje. */
export function libraryToCampaign(campaign: Campaign, e: LibraryEntry): { character: Draft; sheet: Sheet } {
  const s = e.sheet
  const stats: Record<string, number> = {}
  const usedStats = new Set<string>()
  for (const d of campaign.statDefs) {
    const key = Object.keys(s.stats).find((k) => norm(k) === norm(d.name))
    if (key !== undefined) {
      stats[d.id] = s.stats[key]
      usedStats.add(key)
    }
  }
  const extraStats = [
    ...s.extraStats,
    ...Object.entries(s.stats)
      .filter(([k, v]) => !usedStats.has(k) && v)
      .map(([name, value]) => ({ name, value })),
  ]
  const sections: Record<string, string> = {}
  const leftovers: string[] = []
  for (const [k, text] of Object.entries(s.sections)) {
    const d = campaign.sectionDefs.find((x) => norm(x.name) === norm(k))
    if (d) sections[d.id] = text
    else if (text.trim()) leftovers.push(`${k}:\n${text.trim()}`)
  }
  const last = campaign.sectionDefs[campaign.sectionDefs.length - 1]
  if (leftovers.length && last) sections[last.id] = [sections[last.id] ?? '', ...leftovers].filter((t) => t.trim()).join('\n\n')
  const mainStat = campaign.statDefs.find((d) => norm(d.name) === norm(s.mainStat ?? ''))?.id ?? ''

  const sheet: Sheet = { ...emptySheet(), ...s, stats, extraStats, sections, mainStat }
  const rules = resolveRules(campaign)
  const hpMax = rules.enabled ? maxHpOf(rules, sheet) : e.character.hpMax
  // En una partida nueva no se ha descubierto nada todavía.
  return { character: { ...e.character, hpMax, hp: hpMax, show: {}, shown: {}, conditions: [], death: null }, sheet }
}

/** Una «partida» de mentira para usar el mismo editor de personajes con la biblioteca. */
export const LIBRARY_CAMPAIGN: Campaign = {
  id: 'biblioteca',
  name: 'Mis personajes',
  gmId: '',
  members: {},
  memberIds: [],
  inviteCode: '',
  statDefs: DEFAULT_STATS.map((n) => ({ id: n, name: n })),
  sectionDefs: DEFAULT_SECTIONS.map((n) => ({ id: n, name: n })),
  statRoll: '1d20+{stat}',
  currency: 'monedas',
}

/**
 * El estado de una «partida» vacía para que el editor de personajes guarde en la biblioteca.
 * Tiene que estar completo: el editor lee cosas como las regiones (aquí no hay ninguna).
 */
export function libraryEditorState(uid: string, list: LibraryEntry[]): CampaignState {
  const act = {
    createCharacter: (c: Draft, sheet: Sheet) => saveToLibrary(uid, null, c, sheet),
    saveCharacter: async (id: string, c: Partial<Draft>, sheet?: Sheet) => {
      const old = list.find((e) => e.id === id)
      await saveToLibrary(uid, id, { ...(old?.character as Draft), ...c }, sheet ?? old?.sheet ?? emptySheet())
    },
  } as unknown as Actions
  return {
    campaign: LIBRARY_CAMPAIGN,
    uid,
    myName: '',
    isGM: false,
    characters: list.map((e) => ({ ...e.character, id: e.id, ownerId: uid })),
    sheets: Object.fromEntries(list.map((e) => [e.id, e.sheet])),
    entries: [],
    foes: [],
    items: [],
    pictures: [],
    spotPicture: null,
    board: DEFAULT_BOARD,
    customBackground: '',
    tileMap: null,
    maps: [],
    tokens: [],
    images: [],
    pings: [],
    combat: EMPTY_COMBAT,
    rolls: [],
    rollsLoading: false,
    chat: [],
    whispers: {},
    notes: {},
    secrets: {},
    act,
  }
}
