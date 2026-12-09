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
import type { Campaign, Combat, Entry, FieldDef, Sheet } from './types'

// ---------- Referencias ----------

export const campaignRef = (cid: string) => doc(db, 'campaigns', cid)
export const sub = (cid: string, name: string) => collection(db, 'campaigns', cid, name)
export const subDoc = (cid: string, name: string, id: string) => doc(db, 'campaigns', cid, name, id)

export const myCampaignsQuery = (uid: string) => query(collection(db, 'campaigns'), where('memberIds', 'array-contains', uid))
export const rollsQuery = (cid: string) => query(sub(cid, 'rolls'), orderBy('createdAt', 'desc'), limit(60))
export const secretRollsQuery = (cid: string, uid: string, isGM: boolean) =>
  isGM ? query(sub(cid, 'secretRolls'), orderBy('createdAt', 'desc'), limit(60)) : query(sub(cid, 'secretRolls'), where('uid', '==', uid), limit(60))
export const entriesQuery = (cid: string, isGM: boolean) =>
  isGM ? query(sub(cid, 'entries')) : query(sub(cid, 'entries'), where('revealed', '==', true))

export const newId = () => doc(collection(db, '_')).id

// ---------- Perfil ----------

export async function saveProfileName(uid: string, name: string) {
  await setDoc(doc(db, 'users', uid), { name }, { merge: true })
  const mine = await getDocs(myCampaignsQuery(uid))
  await Promise.all(mine.docs.map((d) => updateDoc(d.ref, { [`members.${uid}.name`]: name })))
}

// ---------- Partidas ----------

export const DEFAULT_STATS = ['Fuerza física', 'Constitución', 'Agilidad', 'Destreza', 'Voluntad', 'Carisma', 'Inteligencia', 'Conocimiento']
export const DEFAULT_SECTIONS = ['Inventario', 'Personalidad', 'Fun facts']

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

export async function regenerateInvite(c: Campaign) {
  const code = await freeCode()
  const batch = writeBatch(db)
  batch.set(doc(db, 'invites', code), { campaignId: c.id })
  batch.delete(doc(db, 'invites', c.inviteCode))
  batch.update(campaignRef(c.id), { inviteCode: code })
  await batch.commit()
}

export async function removeMember(cid: string, uid: string) {
  await updateDoc(campaignRef(cid), { memberIds: arrayRemove(uid), [`members.${uid}`]: deleteField() })
}

export async function updateCampaign(cid: string, data: Partial<Omit<Campaign, 'id'>>) {
  await updateDoc(campaignRef(cid), data)
}

// ---------- Personajes jugadores ----------

export async function createCharacter(cid: string, uid: string, name: string) {
  const ref = doc(sub(cid, 'characters'))
  const batch = writeBatch(db)
  batch.set(ref, { ownerId: uid, name, concept: '', image: '', sheetPublic: true, createdAt: serverTimestamp() })
  const sheet: Sheet = { stats: {}, extraStats: [], sections: {} }
  batch.set(subDoc(cid, 'sheets', ref.id), sheet)
  await batch.commit()
  return ref.id
}

export async function deleteCharacter(cid: string, id: string) {
  // Primero la ficha: la regla de la ficha consulta al personaje para saber quién es el dueño.
  await deleteDoc(subDoc(cid, 'sheets', id))
  await deleteDoc(subDoc(cid, 'characters', id))
}

// ---------- Compendio (PNJs y regiones) ----------

export async function saveEntry(cid: string, id: string | null, data: Omit<Entry, 'id'>) {
  if (id) {
    await setDoc(subDoc(cid, 'entries', id), { ...data, updatedAt: serverTimestamp() })
    return id
  }
  const ref = await addDoc(sub(cid, 'entries'), { ...data, updatedAt: serverTimestamp() })
  return ref.id
}

export async function deleteEntry(cid: string, id: string, isGM: boolean) {
  await deleteDoc(subDoc(cid, 'entries', id))
  if (isGM) await deleteDoc(subDoc(cid, 'secrets', id)).catch(() => {})
}

// ---------- Notas privadas ----------

export async function saveNote(cid: string, uid: string, entityId: string, text: string) {
  await setDoc(subDoc(cid, 'notes', uid), { n: { [entityId]: text } }, { merge: true })
}

// ---------- Tiradas ----------

export async function postRoll(
  cid: string,
  uid: string,
  who: string,
  opts: { expr: string; label?: string; character?: string; secret?: boolean },
) {
  const result = rollExpression(opts.expr)
  await addDoc(sub(cid, opts.secret ? 'secretRolls' : 'rolls'), {
    uid,
    who,
    character: opts.character ?? '',
    label: opts.label ?? '',
    expr: result.expr,
    parts: result.parts,
    total: result.total,
    secret: Boolean(opts.secret),
    createdAt: serverTimestamp(),
  })
  return result
}

// ---------- Combate ----------

export const combatRef = (cid: string) => subDoc(cid, 'combat', 'current')
export const EMPTY_COMBAT: Combat = { active: false, round: 1, turn: 0, showEnemyHp: false, combatants: [] }

export async function saveCombat(cid: string, combat: Combat) {
  await setDoc(combatRef(cid), combat)
}
