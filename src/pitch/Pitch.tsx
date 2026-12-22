// Zeichnet das Spielfeld als SVG (Vektorgrafik).
// Vorteil von SVG: bleibt bei jeder Größe scharf, lässt sich als Bild/PDF
// exportieren und Spielerinnen können einfach "darauf" gelegt werden.
//
// Das Bild hat immer dieselbe Form (Quer 3:2 oder Hoch 2:3).
// Bei "Halb", "Drittel" usw. wird nur hineingezoomt – wie mit einer Kamera.

import { memo, useId, type ReactNode, type Ref, type SVGProps } from 'react'
import { viewDef, type PitchSize, type ViewId, type Viewport } from './geometry'
import grassTexture from '../assets/grass.jpg' // Rasenbild, erzeugt mit tools/grass-generator.py

// Bildformat: Quer, Hoch oder Passend (Bild hat genau die Form des gezeigten Feldteils)
export type Orientation = 'landscape' | 'portrait' | 'fit'
export type Direction = 'right' | 'up' | 'left' | 'down' // wohin das Team angreift
export type LookId = 'across' | 'along' | 'checks' | 'diagonal' | 'plain' | 'night' | 'white'

interface LookDef { a: string; b: string; line: string; grain: number; texture?: boolean }

// a/b = die zwei Rasentöne, line = Linienfarbe, grain = Stärke der Rasenstruktur
export const LOOKS: Record<LookId, LookDef> = {
  across: { a: '#3A7226', b: '#3A7226', line: 'rgba(255,255,255,0.92)', grain: 0.55, texture: true },
  along: { a: '#3A7226', b: '#3A7226', line: 'rgba(255,255,255,0.92)', grain: 0.55, texture: true },
  checks: { a: '#3A7226', b: '#3A7226', line: 'rgba(255,255,255,0.92)', grain: 0.55, texture: true },
  diagonal: { a: '#3A7226', b: '#3A7226', line: 'rgba(255,255,255,0.92)', grain: 0.55, texture: true },
  plain: { a: '#3A7226', b: '#3A7226', line: 'rgba(255,255,255,0.92)', grain: 0.55, texture: true },
  night: { a: '#1C2A36', b: '#19252F', line: 'rgba(150,200,235,0.6)', grain: 0.4 },
  white: { a: '#FFFFFF', b: '#FFFFFF', line: '#111111', grain: 0 },
}

export const FRAME_ASPECT: Record<'landscape' | 'portrait', number> = { landscape: 3 / 2, portrait: 2 / 3 }

// Drehung des Feldes je Spielrichtung (als Matrix) und Gegendrehung für Schrift
function rotation(dir: Direction, L: number, W: number) {
  switch (dir) {
    case 'right': return { m: [1, 0, 0, 1, 0, 0], counter: 0 }
    case 'up': return { m: [0, -1, 1, 0, 0, L], counter: 90 }
    case 'left': return { m: [-1, 0, 0, -1, L, W], counter: 180 }
    case 'down': return { m: [0, 1, -1, 0, W, 0], counter: -90 }
  }
}

// Welche Spielrichtung füllt das Bild am besten? (wird beim Wechsel der Ansicht vorgeschlagen)
export function bestDirection(view: ViewId, orientation: 'landscape' | 'portrait', area?: Viewport): Direction {
  const { viewport: v } = viewDef(view, area)
  const along = (v.x1 - v.x0) / (v.y1 - v.y0) // Seitenverhältnis, wenn das Feld waagerecht liegt
  const target = FRAME_ASPECT[orientation]
  const fitH = Math.abs(Math.log(along / target))
  const fitV = Math.abs(Math.log(1 / along / target))
  return fitH <= fitV ? 'right' : 'up'
}

interface Props {
  view: ViewId
  orientation: Orientation
  direction: Direction
  look: LookId
  // alles, was auf dem Feld liegt, in Metern. u = Grundgröße für Spielsteine,
  // counter = Gegendrehung, damit Nummern immer aufrecht stehen
  // ts = Faktor für die Größe der Spielsteine: beim Zoomen und bei einem selbst gewählten Bereich
  // bleiben sie am Bildschirm so groß wie in der Ansicht „Halb“ (das Feld wird größer, die Steine nicht)
  children?: (ctx: { u: number; counter: number; ts: number }) => ReactNode
  groupRef?: Ref<SVGGElement>       // für die Umrechnung Bildschirm -> Meter
  svgProps?: SVGProps<SVGSVGElement> // z. B. Finger-/Maus-Ereignisse
  layer?: 'all' | 'background' | 'objects' // für den Export: nur Hintergrund oder nur Objekte
  // Zeichnung über dem ganzen Bild in Bild-Koordinaten (z. B. Export-Ausschnitt), u = Bildschirm-Einheit
  area?: Viewport                   // selbst gewählter Bereich (Ansicht 'custom')
  zoom?: number                     // 1 = ganzes Bild
  pan?: { x: number; y: number }    // Verschiebung beim Zoomen
  overlay?: (box: { x: number; y: number; w: number; h: number }, u: number) => ReactNode
}

const MARGIN_M = 3 // Rand um den Ausschnitt in Metern

// Ausschnitt, Drehung und Bildgröße berechnen (für Ansicht, Format, Spielrichtung)
function computeFrame(view: ViewId, orientation: Orientation, direction: Direction, area?: Viewport) {
  const { size, viewport: vp } = viewDef(view, area)
  const MARGIN = view === 'custom' ? 0 : MARGIN_M
  const L = size ? size.length : vp.x1
  const W = size ? size.width : vp.y1
  const { m, counter } = rotation(direction, L, W)
  const pts = [[vp.x0, vp.y0], [vp.x1, vp.y0], [vp.x0, vp.y1], [vp.x1, vp.y1]].map(([x, y]) => [
    m[0] * x + m[2] * y + m[4],
    m[1] * x + m[3] * y + m[5],
  ])
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
  let bx = Math.min(...xs) - MARGIN, by = Math.min(...ys) - MARGIN
  let bw = Math.max(...xs) - Math.min(...xs) + 2 * MARGIN
  let bh = Math.max(...ys) - Math.min(...ys) + 2 * MARGIN
  // auf das feste Bildformat erweitern (zentriert), damit die Bildgröße gleich bleibt
  // Passend: Form des Feldteils, nur extreme Streifen werden etwas aufgefüllt
  const A = orientation === 'fit' ? Math.min(2.4, Math.max(1 / 2.4, bw / bh)) : FRAME_ASPECT[orientation]
  if (bw / bh < A) { const nw = bh * A; bx -= (nw - bw) / 2; bw = nw }
  else if (bw / bh > A) { const nh = bw / A; by -= (nh - bh) / 2; bh = nh }
  return { size, L, W, m, counter, box: { x: bx, y: by, w: bw, h: bh }, radius: Math.min(bw, bh) * 0.022 }
}

export type Box = { x: number; y: number; w: number; h: number }

// Bildbreite der Ansicht „Halb“ (Quer) – Bezug für die Größe der Spielsteine
const HALF_W = computeFrame('half', 'landscape', 'up').box.w
/** Größenfaktor für Spielsteine (siehe children): Zoom und eigener Bereich vergrößern sie nicht */
export function tokenScale(view: ViewId, base: Box, box: Box) {
  // Kleinere Feldteile (Drittel, Strafraum, Flügel): Spielsteine etwas kleiner, damit sie nicht riesig wirken
  const f = base.w / HALF_W
  // Freies Feld (ohne Linien, meist kleine Übungen): Objekte etwas grösser, damit sie gut sichtbar sind
  const v = view === 'custom' ? f : view === 'free' ? 0.85 : Math.min(1, Math.max(0.65, f))
  return v * (box.w / base.w)
}
export const MAX_ZOOM = 3

// Zoom (1 = ganzes Bild) und Verschiebung (Mitte, in Bild-Metern relativ zur Bildmitte).
// Der sichtbare Ausschnitt bleibt immer innerhalb des ungezoomten Bildes.
export function zoomBox(base: Box, zoom = 1, pan?: { x: number; y: number }): Box {
  const z = Math.min(MAX_ZOOM, Math.max(1, zoom))
  const w = base.w / z, h = base.h / z
  const cx = Math.min(Math.max(base.x + base.w / 2 + (pan?.x ?? 0), base.x + w / 2), base.x + base.w - w / 2)
  const cy = Math.min(Math.max(base.y + base.h / 2 + (pan?.y ?? 0), base.y + h / 2), base.y + base.h - h / 2)
  return { x: cx - w / 2, y: cy - h / 2, w, h }
}

export interface FrameSpec { view: ViewId; orientation: Orientation; direction: Direction; zoom?: number; pan?: { x: number; y: number }; area?: Viewport }
/** Sichtbarer Bildausschnitt mit Zoom: box = sichtbar, base = ungezoomt, m = Drehung des Feldes */
export function frameOf(d: FrameSpec) {
  const f = computeFrame(d.view, d.orientation, d.direction, d.area)
  return { m: f.m, counter: f.counter, base: f.box, box: zoomBox(f.box, d.zoom, d.pan), L: f.L, W: f.W }
}

export function Pitch({ view, orientation, direction, look, children, groupRef, svgProps, layer = 'all', overlay, zoom, pan, area }: Props) {
  const uid = useId().replace(/:/g, '')
  const f = computeFrame(view, orientation, direction, area)
  const { m, counter } = f
  const box = zoomBox(f.box, zoom, pan)
  const radius = Math.min(box.w, box.h) * 0.022

  return (
    <svg
      viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
      width="100%"
      height="100%"
      preserveAspectRatio="xMidYMid meet"
      style={{ display: 'block', touchAction: 'none' }}
      {...svgProps}
    >
      <defs>
        <clipPath id={`clip-${uid}`}>
          <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={radius} />
        </clipPath>
      </defs>
      <g clipPath={`url(#clip-${uid})`}>
        {/* Rasen + Linien: wird nur neu gezeichnet, wenn sich Ansicht oder Darstellung ändert */}
        {layer !== 'objects' && <Backdrop view={view} orientation={orientation} direction={direction} look={look} uid={uid} area={area} />}
        {/* unsichtbare Ebene für die Umrechnung Bildschirm -> Meter */}
        <g transform={`matrix(${m.join(',')})`} ref={groupRef} />
        <g transform={`matrix(${m.join(',')})`}>
          {layer !== 'background' && children?.({ u: Math.max(box.w, box.h) / 62, counter, ts: tokenScale(view, f.box, box) })}
        </g>
      </g>
      {look === 'white' && layer !== 'objects' && (
        <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={radius} fill="none" stroke="#2A323D" strokeWidth={1} className="pitch-lines" pointerEvents="none" />
      )}
      {overlay?.(box, Math.max(box.w, box.h) / 62)}
    </svg>
  )
}

// Hintergrund (Rasen, Streifen, Linien, Lichtverlauf). "memo" heißt: React zeichnet
// ihn nur neu, wenn sich eine seiner Eigenschaften ändert – nicht bei jedem Hütchen.
const Backdrop = memo(function Backdrop({ view, orientation, direction, look, uid, area }: {
  view: ViewId; orientation: Orientation; direction: Direction; look: LookId; uid: string; area?: Viewport
}) {
  const { size, L, W, m, box } = computeFrame(view, orientation, direction, area)
  const colors = LOOKS[look]
  const tile = box.w / 3.2 // Kachelgröße des Rasenbildes
  return (
    <g pointerEvents="none">
      <defs>
        <pattern id={`diag-${uid}`} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="5" height="10" fill="rgba(255,255,255,0.07)" />
          <rect x="5" width="5" height="10" fill="rgba(0,0,0,0.09)" />
        </pattern>
        <pattern id={`turf-${uid}`} patternUnits="userSpaceOnUse" x={box.x} y={box.y} width={tile} height={tile}>
          <image href={grassTexture} width={tile} height={tile} preserveAspectRatio="none" />
        </pattern>
        <radialGradient id={`glow-${uid}`} cx="50%" cy="45%" r="75%">
          <stop offset="0%" stopColor="#fff" stopOpacity={0.05} />
          <stop offset="100%" stopColor="#000" stopOpacity={0.22} />
        </radialGradient>
      </defs>
      {colors.texture && <rect x={box.x} y={box.y} width={box.w} height={box.h} fill={`url(#turf-${uid})`} />}
      <g transform={`matrix(${m.join(',')})`}>
        <Grass look={look} L={L} W={W} uid={uid} />
        {size && <Lines size={size} color={colors.line} />}
        {size && <PitchGoal x0={0} dir={-1} cy={W / 2} w={size.goalWidth} print={look === 'white'} />}
        {size && <PitchGoal x0={L} dir={1} cy={W / 2} w={size.goalWidth} print={look === 'white'} />}
      </g>
      {look !== 'white' && <rect x={box.x} y={box.y} width={box.w} height={box.h} fill={`url(#glow-${uid})`} />}
    </g>
  )
})

// Rasen: Grundfarbe plus Mähmuster (in Feld-Koordinaten, dreht sich also mit)
function Grass({ look, L, W, uid }: { look: LookId; L: number; W: number; uid: string }) {
  const c = LOOKS[look]
  const pad = 80
  if (c.texture) {
    // Mähstreifen als helle/dunkle Schleier über dem Rasenbild
    const light = 'rgba(255,255,255,0.075)', dark = 'rgba(0,0,0,0.09)'
    const bands = (alongField: boolean) => {
      const n = alongField ? 10 : 12, s = alongField ? W / n : L / n
      return Array.from({ length: n + 24 }, (_, i) => i - 12).map((i) =>
        alongField
          ? <rect key={`b${i}`} x={-pad} y={i * s} width={L + 2 * pad} height={s} fill={i % 2 ? dark : light} />
          : <rect key={`a${i}`} x={i * s} y={-pad} width={s} height={W + 2 * pad} fill={i % 2 ? dark : light} />)
    }
    if (look === 'diagonal') return <rect x={-pad} y={-pad} width={L + 2 * pad} height={W + 2 * pad} fill={`url(#diag-${uid})`} />
    if (look === 'across') return <>{bands(false)}</>
    if (look === 'along') return <>{bands(true)}</>
    if (look === 'checks') return <g opacity={0.8}>{bands(false)}{bands(true)}</g>
    return null
  }
  if (look === 'diagonal') {
    return <rect x={-pad} y={-pad} width={L + 2 * pad} height={W + 2 * pad} fill={`url(#diag-${uid})`} />
  }
  const across = (fill: string, opacity = 1) => {
    const n = 12, s = L / n
    return Array.from({ length: n + 24 }, (_, i) => i - 12)
      .filter((i) => i % 2 !== 0)
      .map((i) => <rect key={`a${i}`} x={i * s} y={-pad} width={s} height={W + 2 * pad} fill={fill} opacity={opacity} />)
  }
  const along = (fill: string, opacity = 1) => {
    const n = 10, s = W / n
    return Array.from({ length: n + 24 }, (_, i) => i - 12)
      .filter((i) => i % 2 !== 0)
      .map((i) => <rect key={`b${i}`} x={-pad} y={i * s} width={L + 2 * pad} height={s} fill={fill} opacity={opacity} />)
  }
  return (
    <>
      <rect x={-pad} y={-pad} width={L + 2 * pad} height={W + 2 * pad} fill={c.a} />
      {(look === 'across' || look === 'night') && across(c.b)}
      {look === 'along' && along(c.b)}
      {look === 'checks' && (<>{across(c.b)}{along('#ffffff', 0.05)}</>)}
    </>
  )
}

// Tor hinter der Torlinie, von oben gesehen: Pfosten, Latte, Netz und Schatten
function PitchGoal({ x0, dir, cy, w, print }: { x0: number; dir: 1 | -1; cy: number; w: number; print: boolean }) {
  const d = 2, top = cy - w / 2, bot = cy + w / 2
  const xb = x0 + dir * d               // Rückseite des Netzes
  const frame = print ? '#1A1D21' : '#FFFFFF'
  const net = print ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.5)'
  const mesh = []
  const step = 0.3
  for (let y = top + step; y < bot - 0.01; y += step) mesh.push(<line key={`h${y.toFixed(2)}`} x1={x0} y1={y} x2={xb} y2={y} />)
  for (let t = step; t < d - 0.01; t += step) mesh.push(<line key={`v${t.toFixed(2)}`} x1={x0 + dir * t} y1={top} x2={x0 + dir * t} y2={bot} />)
  const xl = Math.min(x0, xb)
  return (
    <g pointerEvents="none">
      {!print && <rect x={xl + 0.25} y={top + 0.3} width={d} height={w} rx={0.3} fill="#000" opacity={0.2} />}
      <rect x={xl} y={top} width={d} height={w} fill={print ? 'rgba(0,0,0,0.04)' : 'rgba(255,255,255,0.14)'} />
      <g stroke={net} strokeWidth={0.04}>{mesh}</g>
      {/* Netzrahmen hinten und seitlich */}
      <path d={`M${x0} ${top} L${xb} ${top} L${xb} ${bot} L${x0} ${bot}`} fill="none" stroke={frame} strokeOpacity={0.75} strokeWidth={0.1} strokeLinejoin="round" />
      {/* Latte und Pfosten */}
      <line x1={x0} y1={top} x2={x0} y2={bot} stroke={print ? '#1A1D21' : '#000'} strokeOpacity={print ? 1 : 0.25} strokeWidth={0.36} transform={print ? undefined : 'translate(0.08 0.1)'} />
      <line x1={x0} y1={top} x2={x0} y2={bot} stroke={frame} strokeWidth={0.26} strokeLinecap="round" />
      {[top, bot].map((y) => (
        <circle key={y} cx={x0} cy={y} r={0.22} fill={frame} stroke={print ? '#fff' : 'rgba(0,0,0,0.35)'} strokeWidth={0.05} />
      ))}
    </g>
  )
}

// Punkte auf einem Kreisbogen (für Strafraumbogen und Eckfahnen)
function arc(cx: number, cy: number, r: number, from: number, to: number): string {
  const pts: string[] = []
  for (let i = 0; i <= 24; i++) {
    const a = from + ((to - from) * i) / 24
    pts.push(`${(cx + r * Math.cos(a)).toFixed(3)},${(cy + r * Math.sin(a)).toFixed(3)}`)
  }
  return 'M' + pts.join(' L')
}

// Alle Spielfeldlinien
function Lines({ size: s, color }: { size: PitchSize; color: string }) {
  const L = s.length, W = s.width, cy = W / 2
  const theta = Math.acos((s.boxDepth - s.spot) / s.circle)
  return (
    <g fill="none" stroke={color} strokeWidth={2.6} strokeLinejoin="round" className="pitch-lines" pointerEvents="none">
      <rect x={0} y={0} width={L} height={W} />
      <line x1={L / 2} y1={0} x2={L / 2} y2={W} />
      <circle cx={L / 2} cy={cy} r={s.circle} />
      <rect x={0} y={cy - s.boxWidth / 2} width={s.boxDepth} height={s.boxWidth} />
      <rect x={0} y={cy - s.areaWidth / 2} width={s.areaDepth} height={s.areaWidth} />
      <path d={arc(s.spot, cy, s.circle, -theta, theta)} />
      <rect x={L - s.boxDepth} y={cy - s.boxWidth / 2} width={s.boxDepth} height={s.boxWidth} />
      <rect x={L - s.areaDepth} y={cy - s.areaWidth / 2} width={s.areaDepth} height={s.areaWidth} />
      <path d={arc(L - s.spot, cy, s.circle, Math.PI - theta, Math.PI + theta)} />
      <path d={arc(0, 0, 1, 0, Math.PI / 2)} />
      <path d={arc(L, 0, 1, Math.PI / 2, Math.PI)} />
      <path d={arc(L, W, 1, Math.PI, Math.PI * 1.5)} />
      <path d={arc(0, W, 1, Math.PI * 1.5, Math.PI * 2)} />
      <g fill={color} stroke="none">
        <circle cx={L / 2} cy={cy} r={0.35} />
        <circle cx={s.spot} cy={cy} r={0.3} />
        <circle cx={L - s.spot} cy={cy} r={0.3} />
      </g>
    </g>
  )
}
