// Rückgängig / Wiederholen.
// Wir merken uns frühere Stände der Grafik in einer Liste ("past").
// "commit" speichert eine Änderung mit Verlauf, "preview" nur kurz
// (z. B. während des Ziehens), damit nicht jede kleine Bewegung
// ein eigener Rückgängig-Schritt wird.

import { useCallback, useRef, useState } from 'react'

export function useHistory<T>(initial: T) {
  const [present, setPresent] = useState<T>(initial)
  const current = useRef<T>(initial)
  const past = useRef<T[]>([])
  const future = useRef<T[]>([])

  const set = (v: T) => { current.current = v; setPresent(v) }

  // before: Stand vor einer längeren Aktion (z. B. Ziehen), sonst der aktuelle
  const commit = useCallback((next: T, before?: T) => {
    past.current.push(before ?? current.current)
    if (past.current.length > 100) past.current.shift()
    future.current = []
    set(next)
  }, [])

  const preview = useCallback((next: T) => set(next), [])

  const undo = useCallback(() => {
    const prev = past.current.pop()
    if (prev === undefined) return
    future.current.push(current.current)
    set(prev)
  }, [])

  const redo = useCallback(() => {
    const next = future.current.pop()
    if (next === undefined) return
    past.current.push(current.current)
    set(next)
  }, [])

  return {
    doc: present, latest: current, commit, preview, undo, redo,
    canUndo: past.current.length > 0, canRedo: future.current.length > 0,
  }
}
