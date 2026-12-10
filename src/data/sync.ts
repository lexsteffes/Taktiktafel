// Der Abgleich zwischen Gerät und Cloud (Supabase).
//
// So funktioniert es, in zwei Schritten:
//  1. HOCHLADEN: alles, was auf diesem Gerät geändert wurde (dirty = 1), wird
//     in die Cloud geschickt.
//  2. HERUNTERLADEN: die Cloud wird gefragt "was hat sich seit meinem letzten
//     Abgleich geändert?" – das kommt dann ins lokale Notizbuch.
// Bei einem Konflikt (auf zwei Geräten dasselbe geändert) gewinnt die neuere Änderung.

import { supabase } from '../lib/supabase'
import { db, type BoardRow, type FolderRow, type PlaybookRow, type PlayerRow, type RoleRow, type TeamRow } from './db'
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
    await push('players', await db.players.where('dirty').equals(1).toArray(), (r: PlayerRow) => ({
      id: r.id, team_id: r.team_id, name: r.name, number: r.number, position: r.position, photo: r.photo, sort: r.sort, updated_at: r.updated_at, deleted: r.deleted,
    }))
    await push('playbooks', await db.playbooks.where('dirty').equals(1).toArray(), (r: PlaybookRow) => ({
      id: r.id, team_id: r.team_id, name: r.name, formation: r.formation, updated_at: r.updated_at, deleted: r.deleted,
    }))
    await push('roles', await db.roles.where('dirty').equals(1).toArray(), (r: RoleRow) => ({
      id: r.id, playbook_id: r.playbook_id, label: r.label, player_id: r.player_id, x: r.x, y: r.y, sort: r.sort, updated_at: r.updated_at, deleted: r.deleted,
    }))
    await pull<TeamRow>(user, 'teams', (r) => ({
      id: r.id, name: r.name, short_name: r.short_name, kits: { ...DEFAULT_KITS, ...(r.kits ?? {}) }, updated_at: r.updated_at, deleted: r.deleted, dirty: 0,
    }))
    await pull<PlayerRow>(user, 'players', (r) => ({
      id: r.id, team_id: r.team_id ?? null, name: r.name, number: r.number, position: r.position, photo: r.photo, sort: r.sort ?? 0, updated_at: r.updated_at, deleted: r.deleted, dirty: 0,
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
    lastError = ''
    setState('idle')
  } catch (err) {
    console.warn('Abgleich fehlgeschlagen', err)
    const e = err as { message?: string; code?: string; details?: string; hint?: string }
    lastError = [e.message, e.code, e.details, e.hint].filter(Boolean).join(' | ') || String(err)
    setState(navigator.onLine ? 'error' : 'offline')
  }
}

// ---------- 1. Hochladen ----------
type LocalTable = 'folders' | 'boards' | 'players' | 'playbooks' | 'roles' | 'teams'
const remoteName = (t: LocalTable) => (t === 'roles' ? 'playbook_roles' : t)

async function push<R extends { id: string; updated_at: string }>(table: LocalTable, rows: R[], toRemote: (r: R) => object) {
  if (!rows.length) return
  for (let i = 0; i < rows.length; i += 50) {
    const chunk = rows.slice(i, i + 50)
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
async function pull<R extends { id: string; updated_at: string; dirty: 0 | 1 }>(user: string, table: LocalTable, toLocal: (r: any) => R) {
  let since = localStorage.getItem(pullKey(user, table)) ?? '1970-01-01T00:00:00Z'
  for (;;) {
    const { data, error } = await supabase.from(remoteName(table)).select('*').gt('synced_at', since).order('synced_at').limit(200)
    if (error) throw error
    if (!data?.length) break
    const local = db.table(table)
    await db.transaction('rw', local, async () => {
      for (const remote of data) {
        const cur = await local.get(remote.id) as R | undefined
        // Lokal ungespeicherte, neuere Änderung? Dann behalten wir die lokale.
        if (cur && cur.dirty === 1 && cur.updated_at > remote.updated_at) continue
        await local.put(toLocal(remote))
      }
    })
    since = data[data.length - 1].synced_at
    localStorage.setItem(pullKey(user, table), since)
    if (data.length < 200) break
  }
}

// Nach dem Abmelden vergessen, wie weit abgeglichen wurde
export function resetSyncMarks(user: string) {
  for (const t of ['folders', 'boards', 'players', 'playbooks', 'roles', 'teams']) localStorage.removeItem(pullKey(user, t))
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
