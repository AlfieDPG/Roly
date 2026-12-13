// Demo para ver y probar el diseño sin Firebase: la mesa con datos inventados en memoria.
// Solo existe en desarrollo (npm run dev → http://localhost:5173/demo.html). No se publica.
// Añade ?jugador a la dirección para verla como jugador en vez de como máster.
import { StrictMode, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router-dom'
import './styles.css'
import { DEFAULT_BOARD, EMPTY_COMBAT, type Actions, type CampaignState } from './lib/campaign'
import { rollExpression } from './lib/dice'
import { newId } from './lib/ids'
import type { BoardImage, BoardState, Campaign, Character, ChatMessage, Combat, Item, Entry, Picture, Ping, Roll, SavedMap, Sheet, TileMap, Token, Foe } from './lib/types'
import { Table } from './pages/CampaignLayout'
import { EntryDetail, EntryList } from './pages/Compendium'
import { CharacterList } from './pages/Characters'
import { FoeList } from './pages/Foes'
import { ItemList } from './pages/Items'
import { PictureList } from './pages/Pictures'
import { SheetPage } from './components/SheetPage'
import { SettingsPage } from './pages/Settings'

const GM = 'uid-master'
const ME = new URLSearchParams(location.search).has('jugador') ? 'uid-ana' : GM
const stamp = (ms = Date.now()) => ({ toMillis: () => ms, toDate: () => new Date(ms) }) as unknown as Roll['createdAt']
const S = (n: string) => n.toLowerCase().replace(/\W/g, '')

const statNames = ['Fuerza física', 'Constitución', 'Agilidad', 'Destreza', 'Voluntad', 'Carisma', 'Inteligencia', 'Conocimiento']
const campaign0: Campaign = {
  id: 'demo',
  name: 'La Corona de Ceniza',
  gmId: GM,
  members: { [GM]: { name: 'Dani', role: 'gm' }, 'uid-ana': { name: 'Ana', role: 'player' }, 'uid-leo': { name: 'Leo', role: 'player' }, 'uid-sara': { name: 'Sara', role: 'player' } },
  memberIds: [GM, 'uid-ana', 'uid-leo', 'uid-sara'],
  inviteCode: 'K7M2QX',
  statDefs: statNames.map((n) => ({ id: S(n), name: n })),
  sectionDefs: [{ id: 'pers', name: 'Personalidad' }, { id: 'fun', name: 'Fun facts' }],
  statRoll: '1d20+{stat}',
  initRoll: '1d20',
  currency: 'monedas de oro',
}
const chars0: Character[] = [
  { id: 'c-ana', ownerId: 'uid-ana', name: 'Ysolde', concept: 'Mercenaria elfa con muy mala suerte', image: '', color: '#d17aa5', race: 'Elfa', show: { name: true, race: true, concept: true }, hp: 14, hpMax: 18 },
  { id: 'c-leo', ownerId: 'uid-leo', name: 'Brom Martillo', concept: 'Herrero enano que odia el agua', image: '', color: '#6b93b8', race: 'Enano', show: { name: true, stats: true }, hp: 4, hpMax: 22 },
  { id: 'c-sara', ownerId: 'uid-sara', name: 'Nix', concept: 'Ladrona que dice ser princesa', image: '', color: '#7fa66a', race: 'Humana', hp: 11, hpMax: 11 },
]
const sheet = (vals: number[], inv: [string, string, number][], pers: string, fun: string): Sheet => ({
  stats: Object.fromEntries(statNames.map((n, i) => [S(n), vals[i]])),
  extraStats: [{ name: 'Tiro con arco', value: 3 }],
  sections: { pers, fun },
  inventory: inv.map(([icon, name, qty]) => ({ id: newId(), icon, name, qty, note: '' })),
  money: 37,
})
const sheets0: Record<string, Sheet> = {
  'c-ana': sheet([2, 1, 4, 3, 0, 1, 2, -1], [['broadsword', 'Espada corta', 1], ['high-shot', 'Arco largo', 1], ['arrow-cluster', 'Flechas', 18], ['health-potion', 'Poción de vida', 2], ['rope-coil', 'Cuerda (15 m)', 1], ['bread', 'Raciones', 3]], 'Desconfiada y leal hasta el final. Cuenta las monedas dos veces.', 'Le tiene miedo a las gallinas.\nColecciona dientes de dragón falsos.'),
  'c-leo': sheet([4, 4, 0, 2, 1, -1, 0, 2], [['warhammer', 'Martillo de guerra', 1], ['anvil', 'Yunque de viaje', 1], ['beer-stein', 'Jarra favorita', 1]], 'Gruñón pero generoso.', 'Nunca se ha bañado en un río.'),
}
const entries0: Entry[] = [
  { id: 'e-mira', kind: 'npc', name: 'Mira la Posadera', image: '', summary: 'Dueña de El Jabalí Tuerto, nos debe un favor', description: 'Sabe más de lo que cuenta.', tags: ['aliada', 'Villaroble'], regionId: 'e-villa', revealed: true, createdBy: GM },
  { id: 'e-sombra', kind: 'npc', name: 'El Hombre de Gris', image: '', summary: 'Nos sigue desde el puerto', description: '', tags: ['misterio'], regionId: '', revealed: false, createdBy: GM },
  { id: 'e-villa', kind: 'region', name: 'Villaroble', image: '', summary: 'Aldea maderera al borde del bosque', description: 'Unos doscientos habitantes.', tags: ['aldea'], regionId: '', revealed: true, createdBy: GM },
]
const tokens0: Token[] = [
  { id: 't-ana', kind: 'pc', refId: 'c-ana', ownerId: 'uid-ana', name: 'Ysolde', image: '', color: '#d17aa5', x: 280, y: 210, size: 1, hp: null, hpMax: null },
  { id: 't-leo', kind: 'pc', refId: 'c-leo', ownerId: 'uid-leo', name: 'Brom Martillo', image: '', color: '#6b93b8', x: 350, y: 280, size: 1, hp: null, hpMax: null },
  { id: 't-sara', kind: 'pc', refId: 'c-sara', ownerId: 'uid-sara', name: 'Nix', image: '', color: '#7fa66a', x: 210, y: 280, size: 1, hp: null, hpMax: null },
  { id: 't-g1', kind: 'custom', refId: '', ownerId: '', name: 'Goblin 1', image: '', color: '#c8553d', x: 630, y: 210, size: 1, hp: 7, hpMax: 7 },
  { id: 't-g2', kind: 'custom', refId: '', ownerId: '', name: 'Goblin 2', image: '', color: '#c8553d', x: 700, y: 350, size: 1, hp: 2, hpMax: 7 },
  { id: 't-ogro', kind: 'custom', refId: '', ownerId: '', name: 'Ogro', image: '', color: '#8a8a8a', x: 770, y: 140, size: 2, hp: 30, hpMax: 30 },
]
const rolls0: Roll[] = [
  { id: 'r1', uid: 'uid-leo', who: 'Leo', character: 'Brom Martillo', label: 'Fuerza física', expr: '1d20 + 4', parts: [{ sign: 1, label: '1d20', dice: [{ v: 20, sides: 20, dropped: false }], value: 20 }, { sign: 1, label: '4', dice: [], value: 4 }], total: 24, secret: false, createdAt: stamp(Date.now() - 60000) },
  { id: 'r2', uid: 'uid-ana', who: 'Ana', character: '', label: '', expr: '2d6', parts: [{ sign: 1, label: '2d6', dice: [{ v: 3, sides: 6, dropped: false }, { v: 5, sides: 6, dropped: false }], value: 8 }], total: 8, secret: false, createdAt: stamp(Date.now() - 120000) },
]

function Demo() {
  const [campaign, setCampaign] = useState(campaign0)
  const [characters, setCharacters] = useState(chars0)
  const [sheets, setSheets] = useState(sheets0)
  const [entries, setEntries] = useState(entries0)
  const [foes, setFoes] = useState<Foe[]>([
    { id: 'f-goblin', name: 'Goblin', image: '', hpMax: 120, bonus: 3, size: 1, color: '#7fa66a', note: 'Va en grupo, huye si cae el jefe.' },
    { id: 'f-ogro', name: 'Ogro de las cuevas', image: '', hpMax: 300, bonus: 6, size: 2, color: '#c8553d', note: '' },
  ])
  const [items, setItems] = useState<Item[]>([
    { id: 'i-espada', name: 'Espada rúnica', qty: 1, icon: 'broadsword', note: 'Brilla cerca de orcos.', kind: 'arma', effects: [{ stat: 'atk', value: 5 }, { stat: S('Fuerza física'), value: 1 }], uses: null },
    { id: 'i-escudo', name: 'Escudo de roble', qty: 1, icon: '', note: '', kind: 'armadura', effects: [{ stat: 'def', value: 4 }, { stat: S('Agilidad'), value: -1 }], uses: 5 },
  ])
  const [pictures, setPictures] = useState<Picture[]>([])
  const [spotPicture, setSpotPicture] = useState<{ src: string; name: string } | null>(null)
  const [board, setBoard] = useState<BoardState>({ ...DEFAULT_BOARD })
  const [custom, setCustom] = useState('')
  const [tileMap, setTileMap] = useState<TileMap | null>(null)
  const [maps, setMaps] = useState<SavedMap[]>([])
  const [tokens, setTokens] = useState(tokens0)
  const [images, setImages] = useState<BoardImage[]>([])
  const [pings, setPings] = useState<Ping[]>([])
  const [combat, setCombat] = useState<Combat>(EMPTY_COMBAT)
  const [rolls, setRolls] = useState(rolls0)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [secrets, setSecrets] = useState<Record<string, string>>({})
  const [chat, setChat] = useState<ChatMessage[]>([
    { id: 'm1', uid: 'uid-leo', who: 'Leo', text: '¿Alguien tiene antorchas?', createdAt: stamp(Date.now() - 90000) },
    { id: 'm2', uid: GM, who: 'Dani', text: 'Oís pasos al fondo del pasillo…', createdAt: stamp(Date.now() - 30000) },
  ])
  const [whispers, setWhispers] = useState<Record<string, ChatMessage[]>>({ 'uid-ana': [{ id: 'w1', uid: GM, who: 'Dani', text: 'Tú notas que la posadera miente.', createdAt: stamp(Date.now() - 50000) }] })
  const ok = async () => {}

  const act = useMemo<Actions>(
    () => ({
      async roll(o) {
        try {
          const r = o.preset ?? rollExpression(o.expr)
          const who = campaign0.members[ME].name
          setRolls((l) => [{ id: o.id ?? newId(), uid: ME, who, character: o.character ?? '', characterId: o.characterId, label: o.label ?? '', expr: r.expr, parts: r.parts, total: r.total, secret: Boolean(o.secret), createdAt: stamp(), action: o.action }, ...l])
          return null
        } catch (e) {
          return (e as Error).message
        }
      },
      async say(text, thread, kind = 'text') {
        const m: ChatMessage = { id: newId(), uid: ME, who: campaign0.members[ME].name, text, kind, createdAt: stamp() }
        if (thread) setWhispers((w) => ({ ...w, [thread]: [m, ...(w[thread] ?? [])] }))
        else setChat((l) => [m, ...l])
      },
      saveNote: async (id, t) => setNotes((n) => ({ ...n, [id]: t })),
      saveSecret: async (id, t) => setSecrets((n) => ({ ...n, [id]: t })),
      async createCharacter(c, s) {
        const id = newId()
        setCharacters((l) => [...l, { ...c, id, ownerId: ME }])
        setSheets((m) => ({ ...m, [id]: s }))
        return id
      },
      async saveCharacter(id, c, s) {
        setCharacters((l) => l.map((x) => (x.id === id ? { ...x, ...c } : x)))
        if (s) setSheets((m) => ({ ...m, [id]: s }))
      },
      async deleteCharacter(id) {
        setCharacters((l) => l.filter((x) => x.id !== id))
        setTokens((l) => l.filter((t) => t.refId !== id))
      },
      patchSheet: async (id, p) => setSheets((m) => ({ ...m, [id]: { ...m[id], ...p } })),
      async saveEntry(id, e) {
        const nid = id ?? newId()
        setEntries((l) => [...l.filter((x) => x.id !== nid), { ...e, id: nid }])
        return nid
      },
      deleteEntry: async (id) => setEntries((l) => l.filter((x) => x.id !== id)),
      updateBoard: async (p) => setBoard((b) => ({ ...b, ...p })),
      saveMap: async (m) => setTileMap(m),
      async storeMap(id, name, m) {
        const mid = id ?? newId()
        setMaps((l) => [...l.filter((x) => x.id !== mid), { w: m.w, h: m.h, ground: m.ground, deco: m.deco, name, id: mid }])
        return mid
      },
      deleteStoredMap: async (id) => setMaps((l) => l.filter((x) => x.id !== id)),
      async setCustomBackground(src) {
        setCustom(src)
        setBoard((b) => ({ ...b, background: 'custom' }))
      },
      async addToken(t) {
        const id = newId()
        setTokens((l) => [...l, { ...t, id }])
        return id
      },
      patchToken: async (id, p) => setTokens((l) => l.map((t) => (t.id === id ? { ...t, ...p } : t))),
      removeToken: async (id) => setTokens((l) => l.filter((t) => t.id !== id)),
      async addImage(i) {
        const id = newId()
        setImages((l) => [...l, { ...i, hidden: i.hidden ?? false, id }])
        return id
      },
      patchImage: async (id, p) => setImages((l) => l.map((i) => (i.id === id ? { ...i, ...p } : i))),
      removeImage: async (id) => setImages((l) => l.filter((i) => i.id !== id)),
      async savePicture(id, p) {
        const pid = id ?? newId()
        setPictures((l) => [...l.filter((x) => x.id !== pid), { ...p, id: pid }])
        return pid
      },
      deletePicture: async (id) => setPictures((l) => l.filter((x) => x.id !== id)),
      async showPicture(p) {
        setSpotPicture({ src: p.src, name: p.name })
        setBoard((b) => ({ ...b, spotlight: { kind: 'picture', id: p.id, at: Date.now() } }))
      },
      ping: async (x, y) => setPings((l) => [...l.filter((p) => p.id !== ME), { id: ME, x, y, name: campaign0.members[ME].name, color: '#d4a24c', at: stamp() }]),
      saveCombat: async (c) => setCombat(c),
      async endSession(o) {
        if (o.tokens) setTokens((l) => l.filter((t) => t.kind === 'pc' && !o.pcTokens))
        if (o.images) setImages([])
        if (o.rolls) setRolls([])
        if (o.chat) {
          setChat([])
          setWhispers({})
        }
        if (o.combat) setCombat(EMPTY_COMBAT)
        setBoard((b) => ({ ...b, spotlight: null, ...(o.background ? { background: 'neutro' } : {}) }))
        if (o.background) setTileMap(null)
        setCampaign((c) => {
          const cur = c.session ?? { n: 1, startedAt: Date.now() }
          return { ...c, session: { n: cur.n + 1, startedAt: Date.now() }, sessions: [...(c.sessions ?? []), { ...cur, endedAt: Date.now() }] }
        })
      },
      async saveFoe(id, f) {
        const fid = id ?? newId()
        setFoes((l) => [...l.filter((x) => x.id !== fid), { ...f, id: fid }])
        return fid
      },
      deleteFoe: async (id) => setFoes((l) => l.filter((x) => x.id !== id)),
      async saveItem(id, it) {
        const iid = id ?? newId()
        setItems((l) => [...l.filter((x) => x.id !== iid), { ...it, id: iid }])
        return iid
      },
      deleteItem: async (id) => setItems((l) => l.filter((x) => x.id !== id)),
      giveItem: async (cid, it) => setSheets((m) => ({ ...m, [cid]: { ...m[cid], inventory: [...(m[cid]?.inventory ?? []), { ...it, id: newId(), equipped: false }] } })),
      updateCampaign: async (p) => setCampaign((c) => ({ ...c, ...p })),
      regenerateInvite: ok,
      removeMember: ok,
    }),
    [],
  )

  const state: CampaignState = {
    campaign,
    uid: ME,
    myName: campaign.members[ME].name,
    isGM: ME === GM,
    characters: [...characters].sort((a, b) => a.name.localeCompare(b.name)),
    sheets: ME === GM ? sheets : Object.fromEntries(Object.entries(sheets).filter(([id]) => characters.find((c) => c.id === id && c.ownerId === ME))),
    entries: ME === GM ? entries : entries.filter((e) => e.revealed),
    foes: ME === GM ? [...foes].sort((a, b) => a.name.localeCompare(b.name)) : [],
    items: ME === GM ? [...items].sort((a, b) => a.name.localeCompare(b.name)) : [],
    pictures: ME === GM ? [...pictures].sort((a, b) => a.name.localeCompare(b.name)) : [],
    spotPicture,
    board,
    customBackground: custom,
    tileMap,
    maps: ME === GM ? [...maps].sort((a, b) => a.name.localeCompare(b.name)) : [],
    tokens,
    images: ME === GM ? images : images.filter((i) => i.hidden === false),
    pings,
    combat,
    rolls,
    rollsLoading: false,
    chat,
    whispers: ME === GM ? whispers : { [ME]: whispers[ME] ?? [] },
    notes,
    secrets: ME === GM ? secrets : {},
    act,
  }
  return <Table state={state} />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <Routes>
        <Route path="/p/:cid" element={<Demo />}>
          <Route index element={null} />
          <Route path="personajes" element={<CharacterList />} />
          <Route path="personajes/:id" element={<SheetPage />} />
          <Route path="pnj" element={<EntryList kind="npc" />} />
          <Route path="pnj/:id" element={<EntryDetail kind="npc" />} />
          <Route path="enemigos" element={<FoeList />} />
          <Route path="objetos" element={<ItemList />} />
          <Route path="imagenes" element={<PictureList />} />
          <Route path="regiones" element={<EntryList kind="region" />} />
          <Route path="regiones/:id" element={<EntryDetail kind="region" />} />
          <Route path="ajustes" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Demo />} />
      </Routes>
    </HashRouter>
  </StrictMode>,
)
