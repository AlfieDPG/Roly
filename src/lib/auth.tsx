import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { auth, db } from './firebase'

interface AuthState {
  user: User | null
  /** Nombre que ven los demás. Vacío hasta que el usuario lo elige la primera vez. */
  name: string
  loading: boolean
}

const AuthContext = createContext<AuthState>({ user: null, name: '', loading: true })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [name, setName] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => onAuthStateChanged(auth, (u) => {
    setUser(u)
    // Con sesión, se espera a leer su perfil antes de enseñar nada.
    setLoading(Boolean(u))
  }), [])

  useEffect(() => {
    if (!user) return
    return onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        setName((snap.data()?.name as string) ?? '')
        setLoading(false)
      },
      () => setLoading(false),
    )
  }, [user])

  return <AuthContext.Provider value={{ user, name: user ? name : '', loading }}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)

// Las cuentas sin Google usan un correo inventado: el usuario «pepe» es pepe@roly.invalid.
// Por eso no pueden recuperar la contraseña. No cambies el dominio o esas cuentas dejarán de entrar.
const usernameToEmail = (u: string) => `${u.trim().toLowerCase()}@roly.invalid`

export const loginWithGoogle = () => signInWithPopup(auth, new GoogleAuthProvider())
export const loginWithPassword = (u: string, p: string) => signInWithEmailAndPassword(auth, usernameToEmail(u), p)
export const registerWithPassword = (u: string, p: string) => createUserWithEmailAndPassword(auth, usernameToEmail(u), p)
export const logout = () => signOut(auth)

export function authErrorMessage(e: unknown): string {
  const code = (e as { code?: string })?.code ?? ''
  const messages: Record<string, string> = {
    'auth/invalid-credential': 'Usuario o contraseña incorrectos',
    'auth/wrong-password': 'Usuario o contraseña incorrectos',
    'auth/user-not-found': 'Ese usuario no existe',
    'auth/email-already-in-use': 'Ese nombre de usuario ya está cogido',
    'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres',
    'auth/invalid-email': 'El usuario solo puede tener letras, números, puntos y guiones',
    'auth/popup-closed-by-user': 'Has cerrado la ventana de Google antes de terminar',
    'auth/unauthorized-domain': 'Esta dirección no está autorizada en Firebase (ver LEEME.md, paso 2)',
    'auth/operation-not-allowed': 'Este método de inicio de sesión no está activado en Firebase (ver LEEME.md, paso 2)',
  }
  return messages[code] ?? (e instanceof Error ? e.message : 'Algo ha fallado')
}
