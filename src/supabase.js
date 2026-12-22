import { createClient } from '@supabase/supabase-js'

// Stesso progetto dell'app Android. Questa è la chiave pubblicabile (fatta per stare nelle app).
export const SUPABASE_URL = 'https://jwezwufbzvidtdaldwdg.supabase.co'
const KEY = 'sb_publishable_uDAcDj0MgqGfEWyk8l7AvQ_v6aZQOvg'

export const sb = createClient(SUPABASE_URL, KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'myfit-auth' }
})

/** Messaggi d'errore in italiano */
export function errorText(e) {
  const m = (e && (e.message || e.error_description || e.msg)) || String(e || 'Errore')
  if (/Invalid login credentials/i.test(m)) return 'Email o password non corretti'
  if (/already registered|already exists/i.test(m)) return 'Esiste già un account con questa email'
  if (/Password should be at least/i.test(m)) return 'La password deve avere almeno 6 caratteri'
  if (/duplicate key.*username|profiles_username_key/i.test(m)) return 'Nome utente già preso'
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Nessuna connessione a internet'
  if (/valid email|invalid email/i.test(m)) return 'Email non valida'
  return m
}
