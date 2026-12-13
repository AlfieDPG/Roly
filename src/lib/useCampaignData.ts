import { onSnapshot } from 'firebase/firestore'
import { useEffect, useMemo, useState } from 'react'
import {
  DEFAULT_BOARD,
  EMPTY_COMBAT,
  normalizeCharacter,
  normalizeSheet,
  type CampaignState,
} from './campaign'
import { boardImagesQuery, campaignRef, chatQuery, entriesQuery, firestoreActions, rollsQuery, secretRollsQuery, sub, subDoc, whisperQuery } from './data'
import { useDoc, useQuery } from './hooks'
import type { BoardImage, BoardState, Campaign, Character, ChatMessage, Combat, Entry, Foe, Item, Picture, Ping, Roll, SavedMap, Sheet, TileMap, Token } from './types'

type Result = { state: CampaignState | null; loading: boolean; error: string | null; campaign: Campaign | null }

/** Carga y mantiene al día, en tiempo real, todo lo de una partida. */
export function useCampaignData(cid: string, uid: string, name: string): Result {
  const camp = useDoc<Campaign>(campaignRef(cid), `campaign:${cid}`)
  const campaign = camp.data
  const member = Boolean(campaign?.memberIds.includes(uid))
  const isGM = campaign?.gmId === uid
  // Hasta confirmar que es miembro no se piden más datos: las reglas los rechazarían.
  const on = <T,>(v: T) => (member ? v : null)
  const k = `${cid}:${member}:${isGM}`

  const chars = useQuery<Character>(on(sub(cid, 'characters')), `chars:${k}`)
  const entries = useQuery<Entry>(on(entriesQuery(cid, isGM)), `entries:${k}`)
  const secrets = useQuery<{ text: string }>(member && isGM ? sub(cid, 'secrets') : null, `secrets:${k}`)
  const foes = useQuery<Foe>(member && isGM ? sub(cid, 'foes') : null, `foes:${k}`)
  const items = useQuery<Item>(member && isGM ? sub(cid, 'items') : null, `items:${k}`)
  const pictures = useQuery<Picture>(member && isGM ? sub(cid, 'pictures') : null, `pictures:${k}`)
  const notes = useDoc<{ n?: Record<string, string> }>(on(subDoc(cid, 'notes', uid)), `notes:${k}:${uid}`)
  const board = useDoc<BoardState>(on(subDoc(cid, 'board', 'state')), `board:${k}`)
  const custom = useDoc<{ src: string }>(on(subDoc(cid, 'board', 'custom')), `custom:${k}`)
  const spot = useDoc<{ src: string; name: string }>(on(subDoc(cid, 'board', 'spot')), `spot:${k}`)
  const mapDoc = useDoc<TileMap>(on(subDoc(cid, 'board', 'map')), `map:${k}`)
  const maps = useQuery<SavedMap>(member && isGM ? sub(cid, 'maps') : null, `maps:${k}`)
  const tokens = useQuery<Token>(on(sub(cid, 'tokens')), `tokens:${k}`)
  const images = useQuery<BoardImage>(on(boardImagesQuery(cid, isGM)), `images:${k}`)
  const pings = useQuery<Ping>(on(sub(cid, 'pings')), `pings:${k}`)
  const combat = useDoc<Combat>(on(subDoc(cid, 'combat', 'current')), `combat:${k}`)
  const pub = useQuery<Roll>(on(rollsQuery(cid)), `rolls:${k}`)
  const sec = useQuery<Roll>(on(secretRollsQuery(cid, uid, isGM)), `secret:${k}:${uid}`)
  const chat = useQuery<ChatMessage>(on(chatQuery(cid)), `chat:${k}`)
  // Privados: el máster, los de todos los jugadores; cada jugador, el suyo.
  const players = (campaign?.memberIds ?? []).filter((m) => m !== campaign?.gmId)
  const whispers = useWhispers(cid, !member ? [] : isGM ? players : [uid])

  const characters = useMemo(
    () => chars.data.map(normalizeCharacter).sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [chars.data],
  )

  // Fichas completas: las propias y, para el máster, todas. De las demás se ve lo revelado (character.shown).
  const readable = characters.filter((c) => isGM || c.ownerId === uid).map((c) => c.id)
  const sheets = useSheets(cid, member ? readable : [])

  const rolls = useMemo(() => {
    const t = (r: Roll) => r.createdAt?.toMillis() ?? Number.MAX_SAFE_INTEGER
    return [...pub.data, ...sec.data].sort((a, b) => t(b) - t(a)).slice(0, 60)
  }, [pub.data, sec.data])

  const inviteCode = campaign?.inviteCode ?? ''
  const act = useMemo(() => firestoreActions(cid, uid, name, inviteCode), [cid, uid, name, inviteCode])

  const state = useMemo<CampaignState | null>(() => {
    if (!campaign || !member) return null
    return {
      campaign,
      uid,
      myName: name,
      isGM,
      characters,
      sheets,
      entries: entries.data,
      foes: [...foes.data].sort((a, b) => a.name.localeCompare(b.name, 'es')),
      items: [...items.data].sort((a, b) => a.name.localeCompare(b.name, 'es')),
      pictures: [...pictures.data].sort((a, b) => a.name.localeCompare(b.name, 'es')),
      spotPicture: spot.data?.src ? { src: spot.data.src, name: spot.data.name ?? '' } : null,
      board: { ...DEFAULT_BOARD, ...(board.data ?? {}) },
      customBackground: custom.data?.src ?? '',
      tileMap: mapDoc.data?.ground ? { w: mapDoc.data.w, h: mapDoc.data.h, ground: mapDoc.data.ground, deco: mapDoc.data.deco, sourceId: mapDoc.data.sourceId, name: mapDoc.data.name } : null,
      maps: [...maps.data].sort((a, b) => a.name.localeCompare(b.name, 'es')),
      tokens: tokens.data,
      images: images.data,
      pings: pings.data,
      combat: { ...EMPTY_COMBAT, ...(combat.data ?? {}) },
      rolls,
      rollsLoading: pub.loading || sec.loading,
      chat: chat.data,
      whispers,
      notes: notes.data?.n ?? {},
      secrets: Object.fromEntries(secrets.data.map((s) => [s.id, s.text])),
      act,
    }
  }, [campaign, member, uid, name, isGM, characters, sheets, entries.data, board.data, custom.data, tokens.data, images.data, pings.data, combat.data, rolls, pub.loading, sec.loading, notes.data, secrets.data, foes.data, items.data, pictures.data, spot.data, act, chat.data, whispers, mapDoc.data, maps.data])

  return { state, loading: camp.loading, error: camp.error, campaign }
}

/** Escucha varias fichas a la vez (una por documento: las reglas no dejan pedirlas todas juntas). */
function useSheets(cid: string, ids: string[]): Record<string, Sheet> {
  const [sheets, setSheets] = useState<Record<string, Sheet>>({})
  const key = [...ids].sort().join(',')
  useEffect(() => {
    const list = key ? key.split(',') : []
    const unsubs = list.map((id) =>
      onSnapshot(
        subDoc(cid, 'sheets', id),
        (snap) => setSheets((s) => ({ ...s, [id]: normalizeSheet(snap.data() as Partial<Sheet>) })),
        () => setSheets((s) => {
          const next = { ...s }
          delete next[id]
          return next
        }),
      ),
    )
    setSheets((s) => Object.fromEntries(Object.entries(s).filter(([id]) => list.includes(id))))
    return () => unsubs.forEach((u) => u())
  }, [cid, key])
  return sheets
}

/** Escucha los privados con el máster de varios jugadores (uno por jugador). */
function useWhispers(cid: string, players: string[]): Record<string, ChatMessage[]> {
  const [map, setMap] = useState<Record<string, ChatMessage[]>>({})
  const key = [...players].sort().join(',')
  useEffect(() => {
    const list = key ? key.split(',') : []
    const unsubs = list.map((p) =>
      onSnapshot(
        whisperQuery(cid, p),
        (snap) => setMap((m) => ({ ...m, [p]: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) })) })),
        () => setMap((m) => ({ ...m, [p]: [] })),
      ),
    )
    setMap((m) => Object.fromEntries(Object.entries(m).filter(([p]) => list.includes(p))))
    return () => unsubs.forEach((u) => u())
  }, [cid, key])
  return map
}
