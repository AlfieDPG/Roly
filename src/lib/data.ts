import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { db } from './firebase'
import { rollExpression } from './dice'
import { newId } from './ids'
import { memberColor, type Actions } from './campaign'
import type { FieldDef } from './types'

// ---------- Referencias ----------

export const campaignRef = (cid: string) => doc(db, 'campaigns', cid)
export const sub = (cid: string, name: string) => collection(db, 'campaigns', cid, name)
export const subDoc = (cid: string, name: string, id: string) => doc(db, 'campaigns', cid, name, id)

export const myCampaignsQuery = (uid: string) => query(collection(db, 'campaigns'), where('memberIds', 'array-contains', uid))
export const rollsQuery = (cid: string) => query(sub(cid, 'rolls'), orderBy('createdAt', 'desc'), limit(60))
export const secretRollsQuery = (cid: string, uid: string, isGM: boolean) =>
  isGM ? query(sub(cid, 'secretRolls'), orderBy('createdAt', 'desc'), limit(60)) : query(sub(cid, 'secretRolls'), where('uid', '==', uid), limit(60))
export const chatQuery = (cid: string) => query(sub(cid, 'chat'), orderBy('createdAt', 'desc'), limit(100))
export const whisperCol = (cid: string, player: string) => collection(db, 'campaigns', cid, 'whispers', player, 'msgs')
export const whisperQuery = (cid: string, player: string) => query(whisperCol(cid, player), orderBy('createdAt', 'desc'), limit(100))
/** Las imágenes del tablero: el máster, todas; los jugadores, solo las que no estén ocultas. */
export const boardImagesQuery = (cid: string, isGM: boolean) => (isGM ? query(sub(cid, 'boardImages')) : query(sub(cid, 'boardImages'), where('hidden', '==', false)))
export const entriesQuery = (cid: string, isGM: boolean) =>
  isGM ? query(sub(cid, 'entries')) : query(sub(cid, 'entries'), where('revealed', '==', true))

export { newId } from './ids'

// ---------- Perfil ----------

export async function saveProfileName(uid: string, name: string) {
  await setDoc(doc(db, 'users', uid), { name }, { merge: true })
  const mine = await getDocs(myCampaignsQuery(uid))
  await Promise.all(mine.docs.map((d) => updateDoc(d.ref, { [`members.${uid}.name`]: name })))
}

// ---------- Partidas ----------

export const DEFAULT_STATS = ['Fuerza física', 'Constitución', 'Agilidad', 'Destreza', 'Voluntad', 'Carisma', 'Inteligencia', 'Conocimiento']
export const DEFAULT_SECTIONS = ['Personalidad', 'Fun facts']

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
function makeCode() {
  const buf = new Uint32Array(6)
  crypto.getRandomValues(buf)
  return Array.from(buf, (n) => CODE_CHARS[n % CODE_CHARS.length]).join('')
}

async function freeCode() {
  for (let i = 0; i < 10; i++) {
    const code = makeCode()
    if (!(await getDoc(doc(db, 'invites', code))).exists()) return code
  }
  throw new Error('No se ha podido generar un código, inténtalo otra vez')
}

export async function createCampaign(uid: string, userName: string, name: string) {
  const ref = doc(collection(db, 'campaigns'))
  const code = await freeCode()
  const defs = (names: string[]): FieldDef[] => names.map((n) => ({ id: newId(), name: n }))
  const batch = writeBatch(db)
  batch.set(ref, {
    name,
    gmId: uid,
    members: { [uid]: { name: userName, role: 'gm' } },
    memberIds: [uid],
    inviteCode: code,
    statDefs: defs(DEFAULT_STATS),
    sectionDefs: defs(DEFAULT_SECTIONS),
    statRoll: '1d20+{stat}',
    initRoll: '1d20',
    currency: 'monedas',
    createdAt: serverTimestamp(),
  })
  batch.set(doc(db, 'invites', code), { campaignId: ref.id })
  await batch.commit()
  return ref.id
}

export async function joinCampaign(uid: string, userName: string, rawCode: string) {
  const code = rawCode.trim().toUpperCase()
  const invite = await getDoc(doc(db, 'invites', code))
  if (!invite.exists()) throw new Error('No hay ninguna partida con ese código')
  const cid = invite.data().campaignId as string
  try {
    await updateDoc(campaignRef(cid), {
      memberIds: arrayUnion(uid),
      [`members.${uid}`]: { name: userName, role: 'player' },
      joinCode: code,
    })
  } catch (e) {
    // Si ya era miembro, la regla rechaza el cambio: comprobamos si la puede leer.
    const snap = await getDoc(campaignRef(cid)).catch(() => null)
    if (!snap?.exists()) throw e
  }
  return cid
}

// ---------- Acciones de una partida (las usa toda la interfaz a través del contexto) ----------

export function firestoreActions(cid: string, uid: string, name: string, inviteCode: string): Actions {
  const ref = (col: string, id: string) => subDoc(cid, col, id)
  return {
    async roll(opts) {
      try {
        const result = opts.preset ?? rollExpression(opts.expr)
        const col = sub(cid, opts.secret ? 'secretRolls' : 'rolls')
        await setDoc(opts.id ? doc(col, opts.id) : doc(col), {
          ...(opts.action ? { action: opts.action } : {}),
          uid,
          who: name,
          character: opts.character ?? '',
          ...(opts.characterId ? { characterId: opts.characterId } : {}),
          label: opts.label ?? '',
          expr: result.expr,
          parts: result.parts,
          total: result.total,
          secret: Boolean(opts.secret),
          createdAt: serverTimestamp(),
        })
        return null
      } catch (e) {
        return e instanceof Error ? e.message : 'No se ha podido tirar'
      }
    },
    async say(text, thread, kind = 'text') {
      const t = text.trim().slice(0, 2000)
      if (!t) return
      await addDoc(thread ? whisperCol(cid, thread) : sub(cid, 'chat'), { uid, who: name, text: t, kind, createdAt: serverTimestamp() })
    },
    saveNote: (id, text) => setDoc(ref('notes', uid), { n: { [id]: text } }, { merge: true }),
    saveSecret: (id, text) => setDoc(ref('secrets', id), { text }),

    async createCharacter(character, sheet) {
      const c = doc(sub(cid, 'characters'))
      const batch = writeBatch(db)
      batch.set(c, { ...character, ownerId: uid, createdAt: serverTimestamp() })
      batch.set(ref('sheets', c.id), sheet)
      await batch.commit()
      return c.id
    },
    async saveCharacter(id, character, sheet) {
      if (Object.keys(character).length) await updateDoc(ref('characters', id), character)
      if (sheet) await setDoc(ref('sheets', id), sheet)
    },
    async deleteCharacter(id) {
      const tokens = await getDocs(query(sub(cid, 'tokens'), where('refId', '==', id)))
      await Promise.all(tokens.docs.map((t) => deleteDoc(t.ref)))
      // Primero la ficha: su regla consulta al personaje para saber quién es el dueño.
      await deleteDoc(ref('sheets', id))
      await deleteDoc(ref('characters', id))
    },
    patchSheet: (id, patch) => updateDoc(ref('sheets', id), patch),

    async saveEntry(id, entry) {
      if (id) {
        await setDoc(ref('entries', id), { ...entry, updatedAt: serverTimestamp() })
        return id
      }
      return (await addDoc(sub(cid, 'entries'), { ...entry, updatedAt: serverTimestamp() })).id
    },
    async deleteEntry(id) {
      await deleteDoc(ref('entries', id))
      await deleteDoc(ref('secrets', id)).catch(() => {})
    },

    async saveFoe(id, foe) {
      if (id) {
        await setDoc(ref('foes', id), foe)
        return id
      }
      return (await addDoc(sub(cid, 'foes'), foe)).id
    },
    deleteFoe: (id) => deleteDoc(ref('foes', id)),

    async saveItem(id, item) {
      if (id) {
        await setDoc(ref('items', id), item)
        return id
      }
      return (await addDoc(sub(cid, 'items'), item)).id
    },
    deleteItem: (id) => deleteDoc(ref('items', id)),
    giveItem: (characterId, item) => updateDoc(ref('sheets', characterId), { inventory: arrayUnion({ ...item, id: newId(), equipped: false }) }),

    updateBoard: (patch) => setDoc(ref('board', 'state'), patch, { merge: true }),
    saveMap: (map) =>
      map
        ? setDoc(ref('board', 'map'), { w: map.w, h: map.h, ground: map.ground, deco: map.deco, sourceId: map.sourceId ?? '', name: map.name ?? '' })
        : deleteDoc(ref('board', 'map')),
    storeMap: async (id, name, map) => {
      const data = { name, w: map.w, h: map.h, ground: map.ground, deco: map.deco }
      if (id) {
        await setDoc(ref('maps', id), data)
        return id
      }
      return (await addDoc(sub(cid, 'maps'), data)).id
    },
    deleteStoredMap: (id) => deleteDoc(ref('maps', id)),
    setCustomBackground: async (src) => {
      await setDoc(ref('board', 'custom'), { src })
      await setDoc(ref('board', 'state'), { background: 'custom' }, { merge: true })
    },
    addToken: async (t) => (await addDoc(sub(cid, 'tokens'), t)).id,
    patchToken: (id, patch) => updateDoc(ref('tokens', id), patch),
    removeToken: (id) => deleteDoc(ref('tokens', id)),
    addImage: async (img) => (await addDoc(sub(cid, 'boardImages'), { ...img, hidden: img.hidden ?? false })).id,
    patchImage: (id, patch) => updateDoc(ref('boardImages', id), patch),
    removeImage: (id) => deleteDoc(ref('boardImages', id)),
    ping: (x, y) => setDoc(ref('pings', uid), { x, y, name, color: memberColor(uid), at: serverTimestamp() }),

    async savePicture(id, picture) {
      if (id) {
        await setDoc(ref('pictures', id), picture)
        return id
      }
      return (await addDoc(sub(cid, 'pictures'), { ...picture, createdAt: serverTimestamp() })).id
    },
    deletePicture: (id) => deleteDoc(ref('pictures', id)),
    async showPicture(p) {
      // Los jugadores no pueden leer la biblioteca: se copia la imagen a board/spot, que sí ven.
      await setDoc(ref('board', 'spot'), { src: p.src, name: p.name })
      await setDoc(ref('board', 'state'), { spotlight: { kind: 'picture', id: p.id, at: Date.now() } }, { merge: true })
    },

    saveCombat: (combat) => setDoc(ref('combat', 'current'), combat),

    async endSession(opts) {
      const del = async (col: string, keep: (d: Record<string, unknown>) => boolean = () => false) => {
        const docs = (await getDocs(sub(cid, col))).docs.filter((d) => !keep(d.data()))
        // De 400 en 400: un lote de Firestore admite 500 cambios como mucho.
        for (let i = 0; i < docs.length; i += 400) {
          const batch = writeBatch(db)
          docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref))
          await batch.commit()
        }
      }
      if (opts.tokens) await del('tokens', (t) => t.kind === 'pc' && !opts.pcTokens)
      if (opts.images) await del('boardImages')
      if (opts.rolls) {
        await del('rolls')
        await del('secretRolls')
      }
      if (opts.chat) {
        await del('chat')
        const camp = (await getDoc(campaignRef(cid))).data()
        for (const m of (camp?.memberIds as string[] | undefined) ?? []) {
          const docs = (await getDocs(whisperCol(cid, m))).docs
          for (let i = 0; i < docs.length; i += 400) {
            const batch = writeBatch(db)
            docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref))
            await batch.commit()
          }
        }
      }
      if (opts.combat) await setDoc(ref('combat', 'current'), { active: false, round: 1, turn: 0, order: [], history: [], guards: [], buffs: {}, applied: [], turnKey: '' })
      await setDoc(ref('board', 'state'), { spotlight: null, ...(opts.background ? { background: 'neutro' } : {}) }, { merge: true })
      await deleteDoc(ref('board', 'spot')).catch(() => {})
      if (opts.background) await deleteDoc(ref('board', 'map'))
      const snap = await getDoc(campaignRef(cid))
      const cur = (snap.data()?.session as { n: number; startedAt: number } | undefined) ?? { n: 1, startedAt: Date.now() }
      await updateDoc(campaignRef(cid), { session: { n: cur.n + 1, startedAt: Date.now() }, sessions: arrayUnion({ ...cur, endedAt: Date.now() }) })
    },

    updateCampaign: (patch) => updateDoc(campaignRef(cid), patch),
    async regenerateInvite() {
      const code = await freeCode()
      const batch = writeBatch(db)
      batch.set(doc(db, 'invites', code), { campaignId: cid })
      batch.delete(doc(db, 'invites', inviteCode))
      batch.update(campaignRef(cid), { inviteCode: code })
      await batch.commit()
    },
    removeMember: (memberUid) => updateDoc(campaignRef(cid), { memberIds: arrayRemove(memberUid), [`members.${memberUid}`]: deleteField() }),
  }
}
