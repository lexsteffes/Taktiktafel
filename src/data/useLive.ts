// Liest Daten aus der lokalen Datenbank und aktualisiert die Anzeige automatisch,
// sobald sich dort etwas ändert (z. B. nach einem Abgleich mit einem anderen Gerät).
import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'

export function useLive<T>(query: () => Promise<T>, deps: unknown[], initial: T): T {
  const [value, setValue] = useState<T>(initial)
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: setValue, error: (e) => console.warn(e) })
    return () => sub.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return value
}
