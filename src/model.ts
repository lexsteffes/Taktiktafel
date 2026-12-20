// Das "Datenmodell": So sieht eine Grafik im Speicher aus.
// Alles, was auf dem Feld liegt, ist ein "Objekt" mit Position in Metern.

import type { ViewId, Viewport } from './pitch/geometry'
import type { Direction, LookId, Orientation } from './pitch/Pitch'
import type { Step } from './anim/timeline'

export type ObjKind =
  | 'player' | 'ball'
  | 'cone' | 'disc' | 'pole' | 'dummy' | 'ring' | 'hurdle' | 'ladder' | 'goal' | 'minigoal'
  | 'line' | 'zone' | 'text'

export type Shape = 'circle' | 'triangle' | 'shirt' | 'photo' | 'vision'
export type KitPattern = 'plain' | 'stripes' | 'hoops' | 'halves' | 'sash' | 'sleeves'
export type LineStyle = 'run' | 'pass' | 'dribble' | 'shot' | 'line' | 'free'
export type ZoneShape = 'rect' | 'ellipse' | 'free'
export interface Pt { x: number; y: number }

export interface BoardObject {
  id: string
  kind: ObjKind
  x: number          // Position entlang des Feldes (Meter)
  y: number          // Position quer (Meter)
  size: number       // 1 = normal, 1.5 = 50 % größer
  rotation: number   // Drehung in Grad
  color: string
  number?: string    // Rückennummer (leer = keine Nummer)
  numColor?: string  // Farbe der Nummer (aus dem Trikotsatz der Mannschaft)
  pattern?: KitPattern // Trikotmuster (Streifen, Ringel …)
  color2?: string    // Zweitfarbe für das Muster
  name?: string      // Name unter der Spielerin
  shape?: Shape      // Darstellung der Spielerin
  photo?: string     // Foto (klein, als Bilddaten)
  // Linien / Pfeile / Zonen
  points?: Pt[]      // Start- und Endpunkt (bei Freiform-Zonen viele Punkte)
  ctrl?: Pt | null   // Biegepunkt einer Linie (null = gerade)
  lineStyle?: LineStyle
  zoneShape?: ZoneShape
  opacity?: number   // Deckkraft der Zonenfläche
  border?: 'solid' | 'dashed' | 'none'
  dash?: 'solid' | 'dashed' | 'dotted'  // Strichart einer Linie (sonst je nach Art)
  head?: boolean                         // Freihand: mit Pfeilspitze?
  strokeW?: number                       // Linienstärke (Faktor) für Linien, Pfeile, Zonenrand
  corner?: 'square' | 'soft' | 'round'   // Ecken bei rechteckigen Zonen
  text?: string      // Inhalt eines Textfelds (Zeilenumbrüche erlaubt)
  textBg?: 'none' | 'dark' | 'light' // Hintergrund des Textfelds
  src?: string       // mit welchem Werkzeug erstellt (z. B. teamA) – für die gemerkte Farbe
  roleId?: string    // verknüpft mit einer Rolle im Playbook (Name/Nummer kommen von dort)
  playerId?: string  // direkt verknüpft mit einer Spielerin aus dem Kader
  hidden?: boolean   // in diesem Schritt ausgeblendet (Animation)
  path?: Pt          // Animation: Biegung des Laufwegs vom vorigen Schritt (Versatz von der Streckenmitte)
  fade?: number      // nur beim Anzeigen: Deckkraft beim Ein-/Ausblenden
}

// Trikotsätze einer Mannschaft
export type KitId = 'home' | 'away' | 'third'
export interface Kit { shirt: string; number: string; keeper: string; keeperNumber: string; pattern?: KitPattern; shirt2?: string }
export type Kits = Record<KitId, Kit>
export const DEFAULT_KITS: Kits = {
  home: { shirt: '#D93A40', number: '#FFFFFF', keeper: '#F2C230', keeperNumber: '#14171A' },
  away: { shirt: '#FFFFFF', number: '#D93A40', keeper: '#3DCB7A', keeperNumber: '#14171A' },
  third: { shirt: '#5BB8F0', number: '#FFFFFF', keeper: '#1A1D21', keeperNumber: '#FFFFFF' },
}

export interface BoardDoc {
  view: ViewId
  orientation: Orientation   // Bildformat Quer/Hoch
  direction: Direction       // Spielrichtung
  look: LookId
  globalSize: number         // Größe aller Spielsteine und Materialien zusammen
  objects: BoardObject[]
  playbookId?: string        // zugeordnetes Playbook (für verknüpfte Rollen)
  kit?: KitId                // welcher Trikotsatz der Mannschaft verwendet wird
  steps?: Step[]             // Animation: Positionen je Schritt (leer = normale Grafik)
  loop?: boolean             // Animation endlos wiederholen
  speed?: number             // Abspieltempo (1 = normal)
  crop?: Crop                // Export-Ausschnitt (Anteile des Bildes, 0–1)
  zoom?: number              // Zoom (1 = ganzes Bild)
  area?: Viewport            // selbst gewählter Feldbereich (Ansicht 'custom'), in Metern
  pan?: Pt                   // Verschiebung beim Zoomen (Bild-Meter, ab Bildmitte)
}

/** Ausschnitt für den Export, als Anteil des Bildes (0–1) */
export interface Crop { x: number; y: number; w: number; h: number }

// 16 Farben zur Auswahl (+ eigene Farbe über den Farbwähler)
export const COLORS = [
  '#D93A40', '#E8577C', '#FF8A1F', '#F2C230',
  '#3DCB7A', '#1F8F4E', '#5BB8F0', '#2F6FEB',
  '#1E3A8A', '#8B5CF6', '#7C4A2D', '#9AA4B2',
  '#FFFFFF', '#5C6470', '#1A1D21', '#00B3B3',
]

function rgb(color: string): number[] {
  const c = color.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) || 0)
}
// Helle Farbe? Dann dunkle Schrift, sonst weiße Schrift.
export function textOn(color: string): string {
  const [r, g, b] = rgb(color)
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? '#14171A' : '#FFFFFF'
}
// Etwas dunklere Variante derselben Farbe (für Ränder)
export function darker(color: string, f = 0.32): string {
  const [r, g, b] = rgb(color).map((v) => Math.round(v * (1 - f)))
  return `rgb(${r},${g},${b})`
}

// Etwas hellere Variante (für Lichtkanten)
export function lighter(color: string, f = 0.35): string {
  const [r, g, b] = rgb(color).map((v) => Math.round(v + (255 - v) * f))
  return `rgb(${r},${g},${b})`
}

// Werkzeuge zum Platzieren / Zeichnen
export type PlaceTool = 'teamA' | 'teamB' | 'keeper' | Exclude<ObjKind, 'player' | 'line' | 'zone'>
export type DrawTool = `line:${LineStyle}` | `zone:${ZoneShape}`

export const DEFAULT_COLOR: Record<string, string> = {
  teamA: '#D93A40', teamB: '#5BB8F0', keeper: '#F2C230',
  ball: '#FFFFFF', cone: '#FF8A1F', disc: '#F2C230', pole: '#F2C230', dummy: '#2F6FEB',
  ring: '#3DCB7A', hurdle: '#FF8A1F', ladder: '#F2C230', goal: '#FFFFFF', minigoal: '#FFFFFF',
  line: '#FFFFFF', zone: '#FFFFFF', text: '#FFFFFF',
}

// Objekte, die man drehen kann
export function isRotatable(o: BoardObject): boolean {
  return ['dummy', 'goal', 'minigoal', 'ladder', 'hurdle', 'text'].includes(o.kind) || (o.kind === 'player' && o.shape === 'vision')
}

let counter = 0
export function newId(): string {
  counter += 1
  return Date.now().toString(36) + '-' + counter.toString(36) + '-' + Math.random().toString(36).slice(2, 6)
}

export function makeObject(tool: PlaceTool, x: number, y: number, size = 1, colorOverride?: string): BoardObject {
  const color = colorOverride ?? DEFAULT_COLOR[tool]
  if (tool === 'teamA' || tool === 'teamB' || tool === 'keeper') {
    return { id: newId(), kind: 'player', x, y, size, rotation: 0, color, number: '', name: '', shape: 'circle', src: tool }
  }
  if (tool === 'text') return { id: newId(), kind: 'text', x, y, size, rotation: 0, color, src: tool, text: 'Text', textBg: 'dark' }
  return { id: newId(), kind: tool, x, y, size, rotation: 0, color, src: tool }
}

export function makeDrawing(tool: DrawTool, p: Pt): BoardObject {
  const [type, variant] = tool.split(':')
  if (type === 'line') {
    return { id: newId(), kind: 'line', x: p.x, y: p.y, size: 1, rotation: 0, color: DEFAULT_COLOR.line, points: [p, p], ctrl: null, lineStyle: variant as LineStyle }
  }
  return { id: newId(), kind: 'zone', x: p.x, y: p.y, size: 1, rotation: 0, color: DEFAULT_COLOR.zone, points: [p, p], zoneShape: variant as ZoneShape, opacity: 0.18, border: 'solid' }
}

// Ein Objekt verschieben (bei Linien/Zonen alle Punkte mit)
export function moveObj(o: BoardObject, dx: number, dy: number): BoardObject {
  return {
    ...o, x: o.x + dx, y: o.y + dy,
    points: o.points?.map((p) => ({ x: p.x + dx, y: p.y + dy })),
    ctrl: o.ctrl ? { x: o.ctrl.x + dx, y: o.ctrl.y + dy } : o.ctrl,
  }
}

// Mittelpunkt (für die Rahmen-Auswahl)
export function centerOf(o: BoardObject): Pt {
  if (!o.points?.length) return { x: o.x, y: o.y }
  const n = o.points.length
  return { x: o.points.reduce((s, p) => s + p.x, 0) / n, y: o.points.reduce((s, p) => s + p.y, 0) / n }
}

export const EMPTY_DOC: BoardDoc = {
  view: 'half', orientation: 'landscape', direction: 'up', look: 'across', globalSize: 0.8, objects: [],
}

// Zeichenreihenfolge: Zonen unten, dann Linien, Tore/Leitern, Spielsteine, Ball oben
export function layerOf(o: BoardObject): number {
  if (o.kind === 'zone') return 0
  if (o.kind === 'line') return 1
  if (o.kind === 'goal' || o.kind === 'minigoal' || o.kind === 'ladder') return 2
  if (o.kind === 'ball') return 4
  if (o.kind === 'text') return 5
  return 3
}
export const byLayer = (objs: BoardObject[]) => [...objs].sort((a, b) => layerOf(a) - layerOf(b))
