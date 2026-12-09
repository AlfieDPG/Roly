import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { firebaseConfig } from '../firebase-config'

export const isConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId)

const app = isConfigured ? initializeApp(firebaseConfig) : null
export const auth = app ? getAuth(app) : (null as never)
export const db = app ? getFirestore(app) : (null as never)
