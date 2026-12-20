// Der Abgleich zwischen Gerät und Cloud (Supabase).
//
// So funktioniert es, in zwei Schritten:
//  1. HOCHLADEN: alles, was auf diesem Gerät geändert wurde (dirty = 1), wird
//     in die Cloud geschickt.
//  2. HERUNTERLADEN: die Cloud wird gefragt "was hat sich seit meinem letzten
//     Abgleich geändert?" – das kommt dann ins lokale Notizbuch.
// Bei einem Konflikt (auf zwei Geräten dasselbe geändert) gewinnt die neuere Änderung.

import { supabase } from '../lib/supabase'
import { db, type BoardRow, type FolderRow, type PlaybookRow, type PlayerRow, type RoleRow, type TeamRow, type TrainingDocRow, type TrainingImageRow } from './db'
import { DEFAULT_KITS } from '../model'

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error'
type Listener = (s: SyncState) => void

let state: SyncState = 'idle'
export let lastError = ''
const listeners = new Set<Listener>()
export function onSyncState(fn: Listener) { listeners.add(fn); fn(state); return () => { listeners.delete(fn) } }
function setState(s: SyncState) { state = s; listeners.forEach((fn) => fn(s)) }

const pullKey = (user: string, table: string) => `taktiktafel.pull.${user}.${table}`

let running: Promise<void> | null = null
let again = false

export async function syncNow(): Promise<void> {
  if (running) { again = true; return running }
  running = (async () => {
    do {
      again = false
      await syncOnce()
    } while (again)
  })().finally(() => { running = null })
  return running
}

async function syncOnce() {
  if (!navigator.onLine) { setState('offline'); return }
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return
  const user = session.user.id
  setState('syncing')
  try {
    await push('folders', await db.folders.where('dirty').equals(1).toArray(), (r: FolderRow) => ({
      id: r.id, name: r.name, sort: r.sort, updated_at: r.updated_at, deleted: r.deleted,
    }))
    await push('boards', await db.boards.where('dirty').equals(1).toArray(), (r: BoardRow) => ({
      id: r.id, folder_id: r.folder_id, playbook_id: r.playbook_id, title: r.title, kind: r.kind,
      data: r.data, updated_at: r.updated_at, deleted: r.deleted,
    }))
    await push('teams', await db.teams.where('dirty').equals(1).toArray(), (r: TeamRow) => ({
      id: r.id, name: r.name, short_name: r.short_name, kits: r.kits, updated_at: r.updated_at, deleted: r.deleted,
    }))
    await fixPlayerSort()
    const playerRows = await db.players.where('dirty').equals(1).toArray()
    const playerOut = (withArchive: boolean) => (r: PlayerRow) => ({
      id: r.id, team_id: r.team_id, name: r.name, number: r.number, position: r.position, photo: r.photo, sort: r.sort, updated_at: r.updated_at, deleted: r.deleted,
      ...(withArchive ? { archived: !!r.archived } : {}),
    })
    try {
      await push('players', playerRows, playerOut(true))
    } catch (e) {
      // Spalte „archived“ fehlt noch in Supabase (07_archiv.sql nicht ausgeführt): ohne sie abgleichen
      if (!String((e as { message?: string })?.message ?? e).includes('archived')) throw e
      console.warn('Supabase: Spalte players.archived fehlt – bitte supabase/07_archiv.sql ausführen')
      await push('players', playerRows, playerOut(false))
    }
    await push('playbooks', await db.playbooks.where('dirty').equals(1).toArray(), (r: PlaybookRow) => ({
      id: r.id, team_id: r.team_id, name: r.name, formation: r.formation, updated_at: r.updated_at, deleted: r.deleted,
    }))
    await push('roles', await db.roles.where('dirty').equals(1).toArray(), (r: RoleRow) => ({
      id: r.id, playbook_id: r.playbook_id, label: r.label, player_id: r.player_id, x: r.x, y: r.y, sort: r.sort, updated_at: r.updated_at, deleted: r.deleted,
    }))
    await pull<TeamRow>(user, 'teams', (r) => ({
      id: r.id, name: r.name, short_name: r.short_name, kits: { ...DEFAULT_KITS, ...(r.kits ?? {}) }, updated_at: r.updated_at, deleted: r.deleted, dirty: 0,
    }))
    await pull<PlayerRow>(user, 'players', (r, cur) => ({
      id: r.id, team_id: r.team_id ?? null, name: r.name, number: r.number, position: r.position, photo: r.photo, sort: r.sort ?? 0, archived: r.archived ?? cur?.archived ?? false, updated_at: r.updated_at, deleted: r.deleted, dirty: 0,
    }))
    await pull<PlaybookRow>(user, 'playbooks', (r) => ({
      id: r.id, team_id: r.team_id ?? null, name: r.name, formation: r.formation, updated_at: r.updated_at, deleted: r.deleted, dirty: 0,
    }))
    await pull<RoleRow>(user, 'roles', (r) => ({
      id: r.id, playbook_id: r.playbook_id, label: r.label, player_id: r.player_id, x: r.x, y: r.y, sort: r.sort ?? 0, updated_at: r.updated_at, deleted: r.deleted, dirty: 0,
    }))
    await pull<FolderRow>(user, 'folders', (r) => ({
      id: r.id, name: r.name, sort: r.sort, updated_at: r.updated_at, deleted: r.deleted, dirty: 0,
    }))
    await pull<BoardRow>(user, 'boards', (r) => ({
      id: r.id, folder_id: r.folder_id, playbook_id: r.playbook_id, title: r.title, kind: r.kind,
      data: r.data, updated_at: r.updated_at, deleted: r.deleted, dirty: 0,
    }))
    await syncTraining(user)
    lastError = ''
    setState('idle')
  } catch (err) {
    console.warn('Abgleich fehlgeschlagen', err)
    const e = err as { message?: string; code?: string; details?: string; hint?: string }
    lastError = [e.message, e.code, e.details, e.hint].filter(Boolean).join(' | ') || String(err)
    setState(navigator.onLine ? 'error' : 'offline')
  }
}

// Früher bekamen neue Spielerinnen die Uhrzeit als Reihenfolge – zu gross für die Datenbank.
// Solche Werte hinten anhängen, Reihenfolge bleibt gleich.
const MAX_INT = 2147483647
async function fixPlayerSort() {
  const all = await db.players.toArray()
  const bad = all.filter((p) => (p.sort ?? 0) > MAX_INT).sort((a, b) => a.sort - b.sort)
  if (!bad.length) return
  let next = all.filter((p) => (p.sort ?? 0) <= MAX_INT).reduce((m, p) => Math.max(m, p.sort ?? 0), 0)
  const now = new Date().toISOString()
  for (const p of bad) await db.players.update(p.id, { sort: ++next, dirty: 1, updated_at: now })
}

// ---------- Trainingsplaner ----------
// Eigene Tabellen. Fehlen sie in der Cloud noch (SQL-Datei 06 nicht ausgeführt),
// läuft der restliche Abgleich trotzdem normal weiter.
export let trainingCloudMissing = false
async function syncTraining(user: string) {
  try {
    await push('tdocs', await db.tdocs.where('dirty').equals(1).toArray(), (r: TrainingDocRow) => ({
      id: r.id, kind: r.kind, team_id: r.team_id, data: r.data, updated_at: r.updated_at, deleted: r.deleted,
    }))
    // Bilder sind groß: einzeln hochladen
    await push('timages', await db.timages.where('dirty').equals(1).toArray(), (r: TrainingImageRow) => ({
      id: r.id, data: r.data, updated_at: r.updated_at, deleted: r.deleted,
    }), 3)
    await pull<TrainingDocRow>(user, 'tdocs', (r) => ({
      id: r.id, kind: r.kind, team_id: r.team_id ?? null, data: r.data ?? {}, updated_at: r.updated_at, deleted: r.deleted, dirty: 0,
    }))
    await pull<TrainingImageRow>(user, 'timages', (r) => ({
      id: r.id, data: r.data, updated_at: r.updated_at, deleted: r.deleted, dirty: 0,
    }), 20)
    trainingCloudMissing = false
  } catch (err) {
    const e = err as { code?: string; message?: string }
    // Tabelle gibt es (noch) nicht
    if (e.code === '42P01' || e.code === 'PGRST205' || /could not find the table/i.test(e.message ?? '')) {
      trainingCloudMissing = true
      return
    }
    throw err
  }
}

// ---------- 1. Hochladen ----------
type LocalTable = 'folders' | 'boards' | 'players' | 'playbooks' | 'roles' | 'teams' | 'tdocs' | 'timages'
const REMOTE: Partial<Record<LocalTable, string>> = { roles: 'playbook_roles', tdocs: 'training_docs', timages: 'training_images' }
const remoteName = (t: LocalTable) => REMOTE[t] ?? t

async function push<R extends { id: string; updated_at: string }>(table: LocalTable, rows: R[], toRemote: (r: R) => object, size = 50) {
  if (!rows.length) return
  for (let i = 0; i < rows.length; i += size) {
    const chunk = rows.slice(i, i + size)
    const { error } = await supabase.from(remoteName(table)).upsert(chunk.map(toRemote), { onConflict: 'id' })
    if (error) throw error
    // nur als "erledigt" markieren, wenn sich die Zeile seitdem nicht wieder geändert hat
    const local = db.table(table)
    await db.transaction('rw', local, async () => {
      for (const r of chunk) {
        const cur = await local.get(r.id)
        if (cur && cur.updated_at === r.updated_at) await local.update(r.id, { dirty: 0 })
      }
    })
  }
}

// ---------- 2. Herunterladen ----------
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function pull<R extends { id: string; updated_at: string; dirty: 0 | 1 }>(user: string, table: LocalTable, toLocal: (r: any, cur?: R) => R, limit = 200) {
  let since = localStorage.getItem(pullKey(user, table)) ?? '1970-01-01T00:00:00Z'
  for (;;) {
    const { data, error } = await supabase.from(remoteName(table)).select('*').gt('synced_at', since).order('synced_at').limit(limit)
    if (error) throw error
    if (!data?.length) break
    const local = db.table(table)
    await db.transaction('rw', local, async () => {
      for (const remote of data) {
        const cur = await local.get(remote.id) as R | undefined
        // Lokal ungespeicherte, neuere Änderung? Dann behalten wir die lokale.
        if (cur && cur.dirty === 1 && cur.updated_at > remote.updated_at) continue
        await local.put(toLocal(remote, cur))
      }
    })
    since = data[data.length - 1].synced_at
    localStorage.setItem(pullKey(user, table), since)
    if (data.length < limit) break
  }
  localStorage.setItem(pullKey(user, table) + '.done', '1')
}

// Wurde diese Tabelle auf diesem Gerät schon einmal vollständig aus der Cloud geladen?
export function pulledOnce(user: string, table: string) { return !!localStorage.getItem(pullKey(user, table) + '.done') }

// Nach dem Abmelden vergessen, wie weit abgeglichen wurde
export function resetSyncMarks(user: string) {
  for (const t of ['folders', 'boards', 'players', 'playbooks', 'roles', 'teams', 'tdocs', 'timages']) { localStorage.removeItem(pullKey(user, t)); localStorage.removeItem(pullKey(user, t) + '.done') }
}

// ---------- Automatisch abgleichen ----------
let timer: number | undefined
export function scheduleSync(delay = 1500) {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => { syncNow() }, delay)
}

export function startAutoSync() {
  const onOnline = () => syncNow()
  const onOffline = () => setState('offline')
  const onVisible = () => { if (document.visibilityState === 'visible') syncNow() }
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  document.addEventListener('visibilitychange', onVisible)
  const interval = window.setInterval(() => syncNow(), 30000)
  syncNow()
  return () => {
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
    document.removeEventListener('visibilitychange', onVisible)
    window.clearInterval(interval)
  }
}
