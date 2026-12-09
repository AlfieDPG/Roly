import { onSnapshot, type DocumentReference, type Query } from 'firebase/firestore'
import { useEffect, useRef, useState } from 'react'

type State<T> = { data: T; loading: boolean; error: string | null }

/** Escucha un documento en tiempo real. `key` debe cambiar cuando cambia la referencia. */
export function useDoc<T>(ref: DocumentReference | null, key: string): State<(T & { id: string }) | null> {
  const [state, setState] = useState<State<(T & { id: string }) | null>>({ data: null, loading: true, error: null })
  useEffect(() => {
    if (!ref) {
      setState({ data: null, loading: false, error: null })
      return
    }
    setState((s) => ({ ...s, loading: true }))
    return onSnapshot(
      ref,
      (snap) => setState({ data: snap.exists() ? ({ id: snap.id, ...snap.data() } as T & { id: string }) : null, loading: false, error: null }),
      (err) => setState({ data: null, loading: false, error: err.code }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return state
}

/** Escucha una consulta en tiempo real. `key` debe cambiar cuando cambia la consulta. */
export function useQuery<T>(q: Query | null, key: string): State<(T & { id: string })[]> {
  const [state, setState] = useState<State<(T & { id: string })[]>>({ data: [], loading: true, error: null })
  useEffect(() => {
    if (!q) {
      setState({ data: [], loading: false, error: null })
      return
    }
    setState((s) => ({ ...s, loading: true }))
    return onSnapshot(
      q,
      (snap) => setState({ data: snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T & { id: string }), loading: false, error: null }),
      (err) => setState({ data: [], loading: false, error: err.code }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return state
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
