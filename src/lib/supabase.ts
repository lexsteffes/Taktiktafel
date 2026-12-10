// Verbindung zur Cloud-Datenbank (Supabase).
// Die beiden Werte stehen in der Datei .env.local und sind öffentlich –
// geschützt werden die Daten durch die Regeln in der Datenbank (RLS).
import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_KEY,
)
