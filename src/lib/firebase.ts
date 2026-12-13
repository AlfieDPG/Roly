import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore'
import { firebaseConfig } from '../firebase-config'

export const isConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId)

const app = isConfigured ? initializeApp(firebaseConfig) : null
export const auth = app ? getAuth(app) : (null as never)
// Un campo sin valor («undefined») se ignora en vez de hacer fallar el guardado entero.
/** Al recargar en caliente (npm run dev) este archivo se vuelve a ejecutar y Firestore ya está creado. */
function firestore(): Firestore {
  try {
    return initializeFirestore(app!, { ignoreUndefinedProperties: true })
  } catch {
    return getFirestore(app!)
  }
}
export const db = app ? firestore() : (null as never)
