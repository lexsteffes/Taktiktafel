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

class LocalDb extends Dexie {
  folders!: Table<FolderRow, string>
  boards!: Table<BoardRow, string>
  constructor() {
    super('taktiktafel')
    this.version(1).stores({
      folders: 'id, dirty, updated_at',
      boards: 'id, folder_id, dirty, updated_at',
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

// Beim Abmelden: alles Lokale löschen, damit die nächste Person nichts sieht
export async function clearLocal() {
  await db.folders.clear()
  await db.boards.clear()
}
