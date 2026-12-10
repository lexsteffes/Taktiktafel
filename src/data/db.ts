// Die Datenbank AUF DEM GERÄT (das "Notizbuch").
// Alles wird zuerst hier gespeichert – das geht auch ohne Internet.
// "dirty = 1" heißt: diese Zeile wurde hier geändert und muss noch in die Cloud.

import Dexie, { type Table } from 'dexie'
import type { BoardDoc } from '../model'

export interface FolderRow {
  id: string
  name: string
  sort: number
  updated_at: string
  deleted: boolean
  dirty: 0 | 1
}

export interface BoardRow {
  id: string
  folder_id: string | null
  playbook_id: string | null
  title: string
  kind: 'graphic' | 'animation'
  data: BoardDoc
  updated_at: string
  deleted: boolean
  dirty: 0 | 1
}

// Kader: eine Spielerin
export interface PlayerRow {
  id: string
  name: string
  number: number | null
  position: string | null
  photo: string | null
  sort: number
  updated_at: string
  deleted: boolean
  dirty: 0 | 1
}

// Playbook (z. B. "U19 Stammelf")
export interface PlaybookRow {
  id: string
  name: string
  formation: string | null
  updated_at: string
  deleted: boolean
  dirty: 0 | 1
}

// Rolle in einem Playbook (z. B. "Sechserin" -> Spielerin X), Position in Metern
export interface RoleRow {
  id: string
  playbook_id: string
  label: string
  player_id: string | null
  x: number
  y: number
  sort: number
  updated_at: string
  deleted: boolean
  dirty: 0 | 1
}

class LocalDb extends Dexie {
  folders!: Table<FolderRow, string>
  boards!: Table<BoardRow, string>
  players!: Table<PlayerRow, string>
  playbooks!: Table<PlaybookRow, string>
  roles!: Table<RoleRow, string>
  constructor() {
    super('taktiktafel')
    this.version(1).stores({
      folders: 'id, dirty, updated_at',
      boards: 'id, folder_id, dirty, updated_at',
    })
    // Version 2: Kader, Playbooks und Rollen dazu
    this.version(2).stores({
      folders: 'id, dirty, updated_at',
      boards: 'id, folder_id, dirty, updated_at',
      players: 'id, dirty, updated_at',
      playbooks: 'id, dirty, updated_at',
      roles: 'id, playbook_id, dirty, updated_at',
    })
  }
}

export const db = new LocalDb()

export const now = () => new Date().toISOString()

// ---------- Ordner ----------
export async function createFolder(name: string): Promise<FolderRow> {
  const count = await db.folders.count()
  const row: FolderRow = { id: crypto.randomUUID(), name, sort: count, updated_at: now(), deleted: false, dirty: 1 }
  await db.folders.put(row)
  return row
}
export async function updateFolder(id: string, patch: Partial<FolderRow>) {
  await db.folders.update(id, { ...patch, updated_at: now(), dirty: 1 })
}

// ---------- Grafiken ----------
export async function createBoard(data: BoardDoc, title: string, folder_id: string | null): Promise<BoardRow> {
  const row: BoardRow = {
    id: crypto.randomUUID(), folder_id, playbook_id: null, title, kind: 'graphic',
    data, updated_at: now(), deleted: false, dirty: 1,
  }
  await db.boards.put(row)
  return row
}
export async function updateBoard(id: string, patch: Partial<BoardRow>) {
  await db.boards.update(id, { ...patch, updated_at: now(), dirty: 1 })
}

// ---------- Kader / Playbooks / Rollen ----------
const uuid = () => crypto.randomUUID()
export async function savePlayer(p: Partial<PlayerRow> & { id?: string }): Promise<PlayerRow> {
  const cur = p.id ? await db.players.get(p.id) : undefined
  const row: PlayerRow = {
    id: p.id ?? uuid(), name: '', number: null, position: null, photo: null, sort: (await db.players.count()),
    deleted: false, ...cur, ...p, updated_at: now(), dirty: 1,
  } as PlayerRow
  await db.players.put(row)
  return row
}
export async function savePlaybook(p: Partial<PlaybookRow> & { id?: string }): Promise<PlaybookRow> {
  const cur = p.id ? await db.playbooks.get(p.id) : undefined
  const row: PlaybookRow = { id: p.id ?? uuid(), name: '', formation: null, deleted: false, ...cur, ...p, updated_at: now(), dirty: 1 } as PlaybookRow
  await db.playbooks.put(row)
  return row
}
export async function saveRole(r: Partial<RoleRow> & { id?: string }): Promise<RoleRow> {
  const cur = r.id ? await db.roles.get(r.id) : undefined
  const row: RoleRow = { id: r.id ?? uuid(), playbook_id: '', label: '', player_id: null, x: 0, y: 0, sort: 0, deleted: false, ...cur, ...r, updated_at: now(), dirty: 1 } as RoleRow
  await db.roles.put(row)
  return row
}

// Beim Abmelden: alles Lokale löschen, damit die nächste Person nichts sieht
export async function clearLocal() {
  await Promise.all([db.folders.clear(), db.boards.clear(), db.players.clear(), db.playbooks.clear(), db.roles.clear()])
}
