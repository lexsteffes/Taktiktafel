// Die Datenbank AUF DEM GERÄT (das "Notizbuch").
// Alles wird zuerst hier gespeichert – das geht auch ohne Internet.
// "dirty = 1" heißt: diese Zeile wurde hier geändert und muss noch in die Cloud.

import Dexie, { type Table } from 'dexie'
import { DEFAULT_KITS, type BoardDoc, type Kits } from '../model'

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

// Mannschaft (z. B. "U19 FLF") mit Trikotfarben
export interface TeamRow {
  id: string
  name: string
  short_name: string | null
  kits: Kits
  updated_at: string
  deleted: boolean
  dirty: 0 | 1
}

// Kader: eine Spielerin
export interface PlayerRow {
  id: string
  team_id: string | null
  name: string
  number: number | null
  position: string | null
  photo: string | null
  sort: number
  /** ausgeschieden: nicht mehr im Kader, bleibt aber in Statistik und alten Trainings */
  archived?: boolean
  updated_at: string
  deleted: boolean
  dirty: 0 | 1
}

// Playbook (z. B. "U19 Stammelf")
export interface PlaybookRow {
  id: string
  team_id: string | null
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

// Trainingsplaner: Training, gespeicherte Übung oder eigene Kategorie.
// Der Inhalt steckt in "data" (siehe src/training/model.ts).
export type TrainingKind = 'training' | 'exercise' | 'category'
export interface TrainingDocRow {
  id: string
  kind: TrainingKind
  team_id: string | null
  data: Record<string, unknown>
  updated_at: string
  deleted: boolean
  dirty: 0 | 1
}

// Eingefügte Übungsgrafik (als Bilddaten)
export interface TrainingImageRow {
  id: string
  data: string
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
  teams!: Table<TeamRow, string>
  tdocs!: Table<TrainingDocRow, string>
  timages!: Table<TrainingImageRow, string>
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
    // Version 3: Mannschaften
    this.version(3).stores({
      folders: 'id, dirty, updated_at',
      boards: 'id, folder_id, dirty, updated_at',
      players: 'id, team_id, dirty, updated_at',
      playbooks: 'id, team_id, dirty, updated_at',
      roles: 'id, playbook_id, dirty, updated_at',
      teams: 'id, dirty, updated_at',
    })
    // Version 4: Trainingsplaner
    this.version(4).stores({
      folders: 'id, dirty, updated_at',
      boards: 'id, folder_id, dirty, updated_at',
      players: 'id, team_id, dirty, updated_at',
      playbooks: 'id, team_id, dirty, updated_at',
      roles: 'id, playbook_id, dirty, updated_at',
      teams: 'id, dirty, updated_at',
      tdocs: 'id, kind, team_id, dirty, updated_at',
      timages: 'id, dirty, updated_at',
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

// ---------- Kader / Playbooks / Rollen / Mannschaften ----------
// Speichern läuft in einer "Transaktion": Lesen und Schreiben passieren am Stück.
// So können sich zwei schnell hintereinander gespeicherte Felder nicht gegenseitig
// überschreiben (z. B. Name und Position einer Spielerin).
const uuid = () => crypto.randomUUID()
async function upsert<R extends { id: string }>(table: Table<R, string>, patch: Partial<R> & { id?: string }, defaults: () => Promise<R> | R): Promise<R> {
  return db.transaction('rw', table, async () => {
    const cur = patch.id ? await table.get(patch.id) : undefined
    const base = cur ?? { ...(await defaults()), id: patch.id ?? uuid() }
    const row = { ...base, ...patch, updated_at: now(), dirty: 1 } as R
    await table.put(row)
    return row
  })
}
export function savePlayer(p: Partial<PlayerRow> & { id?: string }) {
  return upsert(db.players, p, async () => ({ id: '', team_id: null, name: '', number: null, position: null, photo: null, sort: await db.players.count(), deleted: false, updated_at: now(), dirty: 1 as const }))
}
export function savePlaybook(p: Partial<PlaybookRow> & { id?: string }) {
  return upsert(db.playbooks, p, () => ({ id: '', team_id: null, name: '', formation: null, deleted: false, updated_at: now(), dirty: 1 as const }))
}
export function saveRole(r: Partial<RoleRow> & { id?: string }) {
  return upsert(db.roles, r, () => ({ id: '', playbook_id: '', label: '', player_id: null, x: 0, y: 0, sort: 0, deleted: false, updated_at: now(), dirty: 1 as const }))
}
export function saveTeam(t: Partial<TeamRow> & { id?: string }) {
  return upsert(db.teams, t, () => ({ id: '', name: '', short_name: null, kits: structuredClone(DEFAULT_KITS), deleted: false, updated_at: now(), dirty: 1 as const }))
}

export function saveTrainingDoc(d: Partial<TrainingDocRow> & { id?: string }) {
  return upsert(db.tdocs, d, () => ({ id: '', kind: 'training' as const, team_id: null, data: {}, deleted: false, updated_at: now(), dirty: 1 as const }))
}
export async function saveTrainingImage(data: string): Promise<string> {
  const row: TrainingImageRow = { id: uuid(), data, updated_at: now(), deleted: false, dirty: 1 }
  await db.timages.put(row)
  return row.id
}

// Beim Abmelden: alles Lokale löschen, damit die nächste Person nichts sieht
export async function clearLocal() {
  await Promise.all([db.folders.clear(), db.boards.clear(), db.players.clear(), db.playbooks.clear(), db.roles.clear(), db.teams.clear(), db.tdocs.clear(), db.timages.clear()])
}
