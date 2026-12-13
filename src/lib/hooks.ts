import { onSnapshot, type DocumentReference, type Query } from 'firebase/firestore'
import { useEffect, useRef, useState } from 'react'

type State<T> = { data: T; loading: boolean; error: string | null }
/** Lo cargado y para qué `key`: si la key ha cambiado, lo que hay es de la consulta anterior. */
type Stored<T> = State<T> & { key: string | null }

/** Escucha un documento en tiempo real. `key` debe cambiar cuando cambia la referencia. */
export function useDoc<T>(ref: DocumentReference | null, key: string): State<(T & { id: string }) | null> {
  const [state, setState] = useState<Stored<(T & { id: string }) | null>>({ key: null, data: null, loading: true, error: null })
  useEffect(() => {
    if (!ref) {
      setState({ key, data: null, loading: false, error: null })
      return
    }
    setState((s) => ({ ...s, loading: true }))
    return onSnapshot(
      ref,
      (snap) => setState({ key, data: snap.exists() ? ({ id: snap.id, ...snap.data() } as T & { id: string }) : null, loading: false, error: null }),
      (err) => setState({ key, data: null, loading: false, error: err.code }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  // Justo al cambiar la key (antes de que llegue nada nuevo) se sigue cargando.
  return { data: state.data, error: state.error, loading: state.loading || state.key !== key }
}

/** Escucha una consulta en tiempo real. `key` debe cambiar cuando cambia la consulta. */
export function useQuery<T>(q: Query | null, key: string): State<(T & { id: string })[]> {
  const [state, setState] = useState<Stored<(T & { id: string })[]>>({ key: null, data: [], loading: true, error: null })
  useEffect(() => {
    if (!q) {
      setState({ key, data: [], loading: false, error: null })
      return
    }
    setState((s) => ({ ...s, loading: true }))
    return onSnapshot(
      q,
      (snap) => setState({ key, data: snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T & { id: string }), loading: false, error: null }),
      (err) => setState({ key, data: [], loading: false, error: err.code }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return { data: state.data, error: state.error, loading: state.loading || state.key !== key }
}

/** Devuelve una función que llama a `fn` cuando el usuario lleva `ms` sin cambiar nada. */
export function useDebounced<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latest = useRef(fn)
  latest.current = fn
  useEffect(() => () => clearTimeout(timer.current), [])
  return (...args: A) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => latest.current(...args), ms)
  }
}
