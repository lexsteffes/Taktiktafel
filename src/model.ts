// Das "Datenmodell": So sieht eine Grafik im Speicher aus.
// Alles, was auf dem Feld liegt, ist ein "Objekt" mit Position in Metern.

import type { ViewId } from './pitch/geometry'
import type { Direction, LookId, Orientation } from './pitch/Pitch'

export type ObjKind =
  | 'player' | 'ball'
  | 'cone' | 'disc' | 'pole' | 'dummy' | 'ring' | 'ladder' | 'goal' | 'minigoal'

export type Shape = 'circle' | 'triangle' | 'shirt'

export interface BoardObject {
  id: string
  kind: ObjKind
  x: number          // Position entlang des Feldes (Meter)
  y: number          // Position quer (Meter)
  size: number       // 1 = normal, 1.5 = 50 % größer
  rotation: number   // Drehung in Grad (für Tore, Leitern …)
  color: string
  number?: string    // Rückennummer (nur Spielerinnen)
  name?: string      // Name (nur Spielerinnen)
  shape?: Shape      // Form (nur Spielerinnen)
}

export interface BoardDoc {
  view: ViewId
  orientation: Orientation   // Bildformat Quer/Hoch
  direction: Direction       // Spielrichtung (wohin Team A angreift)
  look: LookId
  globalSize: number // Größe aller Objekte zusammen
  objects: BoardObject[]
}

export const COLORS = [
  '#D93A40', // Rot
  '#5BB8F0', // Hellblau
  '#F2C230', // Gelb
  '#3DCB7A', // Grün
  '#FF8A1F', // Orange
  '#8B5CF6', // Lila
  '#FFFFFF', // Weiß
  '#1A1D21', // Schwarz
]

// Helle Farbe? Dann dunkle Schrift, sonst weiße Schrift.
export function textOn(color: string): string {
  const c = color.replace('#', '')
  const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16)
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? '#14171A' : '#FFFFFF'
}

// Vorlagen für neue Objekte
export type PlaceTool = 'teamA' | 'teamB' | 'keeper' | ObjKind

export const DEFAULT_COLOR: Record<string, string> = {
  teamA: '#D93A40', teamB: '#5BB8F0', keeper: '#F2C230',
  ball: '#FFFFFF', cone: '#FF8A1F', disc: '#F2C230', pole: '#D93A40',
  dummy: '#F2C230', ring: '#3DCB7A', ladder: '#F2C230', goal: '#FFFFFF', minigoal: '#FFFFFF',
}

let counter = 0
export function newId(): string {
  counter += 1
  return Date.now().toString(36) + '-' + counter.toString(36) + '-' + Math.random().toString(36).slice(2, 6)
}

export function makeObject(tool: PlaceTool, x: number, y: number, existing: BoardObject[]): BoardObject {
  const color = DEFAULT_COLOR[tool]
  if (tool === 'teamA' || tool === 'teamB' || tool === 'keeper') {
    // Nächste freie Nummer in dieser Farbe vorschlagen
    const used = existing.filter((o) => o.kind === 'player' && o.color === color).map((o) => Number(o.number) || 0)
    const next = tool === 'keeper' ? 1 : Math.max(0, ...used) + 1
    return { id: newId(), kind: 'player', x, y, size: 1, rotation: 0, color, number: String(next), name: '', shape: 'circle' }
  }
  return { id: newId(), kind: tool, x, y, size: 1, rotation: 0, color }
}

export const EMPTY_DOC: BoardDoc = {
  view: 'half', orientation: 'landscape', direction: 'up', look: 'across', globalSize: 1, objects: [],
}
