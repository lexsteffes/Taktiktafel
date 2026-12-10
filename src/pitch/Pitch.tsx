// Zeichnet das Spielfeld als SVG (Vektorgrafik).
// Vorteil von SVG: bleibt bei jeder Größe scharf, lässt sich als Bild/PDF
// exportieren und Spielerinnen können später einfach "darauf" gelegt werden.

import { useId, type ReactNode, type Ref, type SVGProps } from 'react'
import { viewDef, type PitchSize, type ViewId } from './geometry'

export type Orientation = 'landscape' | 'portrait'
export type LookId = 'across' | 'along' | 'checks' | 'diagonal' | 'plain' | 'night' | 'white'

interface LookDef { a: string; b: string; line: string; glow: boolean }

// Farben je Darstellung: a/b = die zwei Rasentöne, line = Linienfarbe
export const LOOKS: Record<LookId, LookDef> = {
  across: { a: '#2F8A3B', b: '#297F35', line: 'rgba(255,255,255,0.82)', glow: true },
  along: { a: '#2F8A3B', b: '#297F35', line: 'rgba(255,255,255,0.82)', glow: true },
  checks: { a: '#2F8A3B', b: '#297F35', line: 'rgba(255,255,255,0.82)', glow: true },
  diagonal: { a: '#2F8A3B', b: '#297F35', line: 'rgba(255,255,255,0.82)', glow: true },
  plain: { a: '#2E8538', b: '#2E8538', line: 'rgba(255,255,255,0.82)', glow: true },
  night: { a: '#1C2A36', b: '#19252F', line: 'rgba(150,200,235,0.6)', glow: true },
  white: { a: '#FFFFFF', b: '#FFFFFF', line: '#1A1A1A', glow: false },
}

interface Props {
  view: ViewId
  orientation: Orientation
  look: LookId
  // alles, was auf dem Feld liegt (Spielerinnen, Pfeile …), in Metern.
  // u = Grundgröße für Spielsteine, passend zum sichtbaren Ausschnitt
  children?: (ctx: { u: number; portrait: boolean }) => ReactNode
  groupRef?: Ref<SVGGElement>       // für die Umrechnung Bildschirm -> Meter
  svgProps?: SVGProps<SVGSVGElement> // z. B. Finger-/Maus-Ereignisse
}

const MARGIN = 3 // Rand um das Feld in Metern

export function Pitch({ view, orientation, look, children, groupRef, svgProps }: Props) {
  const uid = useId().replace(/:/g, '')
  const { size, viewport: vp } = viewDef(view)
  const L = size ? size.length : vp.x1
  const W = size ? size.width : vp.y1
  const colors = LOOKS[look]

  // Hochformat: Feld um 90° drehen, angreifendes Tor oben.
  const portrait = orientation === 'portrait'
  const transform = portrait ? `matrix(0,-1,1,0,0,${L})` : undefined

  // Sichtbarer Ausschnitt (viewBox) inklusive Rand
  const m = MARGIN
  const box = portrait
    ? { x: vp.y0 - m, y: L - vp.x1 - m, w: vp.y1 - vp.y0 + 2 * m, h: vp.x1 - vp.x0 + 2 * m }
    : { x: vp.x0 - m, y: vp.y0 - m, w: vp.x1 - vp.x0 + 2 * m, h: vp.y1 - vp.y0 + 2 * m }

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
        <radialGradient id={`glow-${uid}`} cx="50%" cy="40%" r="75%">
          <stop offset="0%" stopColor="#fff" stopOpacity={look === 'night' ? 0.06 : 0.1} />
          <stop offset="100%" stopColor="#000" stopOpacity={0.3} />
        </radialGradient>
        {/* Alles außerhalb des Ausschnitts wird abgeschnitten (mit runden Ecken) */}
        <clipPath id={`clip-${uid}`}>
          <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={Math.min(box.w, box.h) * 0.025} />
        </clipPath>
        <pattern id={`diag-${uid}`} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="5" height="10" fill={colors.a} />
          <rect x="5" width="5" height="10" fill={colors.b} />
        </pattern>
      </defs>

      <g clipPath={`url(#clip-${uid})`}>
      <g transform={transform} ref={groupRef}>
        <Grass look={look} L={L} W={W} uid={uid} />
        {size && <Lines size={size} color={colors.line} />}
        {children?.({ u: Math.max(box.w, box.h) / 62, portrait })}
      </g>

      {colors.glow && (
        <rect x={box.x} y={box.y} width={box.w} height={box.h} fill={`url(#glow-${uid})`} pointerEvents="none" />
      )}
      {look === 'white' && (
        <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={Math.min(box.w, box.h) * 0.025} fill="none" stroke="#2A323D" strokeWidth={1} className="pitch-lines" />
      )}
      </g>
    </svg>
  )
}

// Rasen: Grundfarbe plus Muster
function Grass({ look, L, W, uid }: { look: LookId; L: number; W: number; uid: string }) {
  const c = LOOKS[look]
  const pad = 20
  const base = <rect x={-pad} y={-pad} width={L + 2 * pad} height={W + 2 * pad} fill={c.a} />

  if (look === 'diagonal') {
    return <rect x={-pad} y={-pad} width={L + 2 * pad} height={W + 2 * pad} fill={`url(#diag-${uid})`} />
  }

  // Streifen quer zum Feld (gleichmäßig über die Länge verteilt)
  const across = (fill: string, opacity = 1) => {
    const n = 12, s = L / n
    return Array.from({ length: n + 6 }, (_, i) => i - 3)
      .filter((i) => i % 2 !== 0)
      .map((i) => <rect key={`a${i}`} x={i * s} y={-pad} width={s} height={W + 2 * pad} fill={fill} opacity={opacity} />)
  }
  // Streifen längs zum Feld
  const along = (fill: string, opacity = 1) => {
    const n = 10, s = W / n
    return Array.from({ length: n + 6 }, (_, i) => i - 3)
      .filter((i) => i % 2 !== 0)
      .map((i) => <rect key={`b${i}`} x={-pad} y={i * s} width={L + 2 * pad} height={s} fill={fill} opacity={opacity} />)
  }

  return (
    <>
      {base}
      {(look === 'across' || look === 'night') && across(c.b)}
      {look === 'along' && along(c.b)}
      {look === 'checks' && (
        <>
          {across(c.b)}
          {along('#ffffff', 0.05)}
        </>
      )}
    </>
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
  const stroke = { fill: 'none', stroke: color, strokeWidth: 2.2 }
  return (
    <g {...stroke} strokeLinejoin="round" className="pitch-lines">
      <rect x={0} y={0} width={L} height={W} />
      <line x1={L / 2} y1={0} x2={L / 2} y2={W} />
      <circle cx={L / 2} cy={cy} r={s.circle} />
      {/* eigenes Tor (links) */}
      <rect x={0} y={cy - s.boxWidth / 2} width={s.boxDepth} height={s.boxWidth} />
      <rect x={0} y={cy - s.areaWidth / 2} width={s.areaDepth} height={s.areaWidth} />
      <path d={arc(s.spot, cy, s.circle, -theta, theta)} />
      <rect x={-2} y={cy - s.goalWidth / 2} width={2} height={s.goalWidth} />
      {/* gegnerisches Tor (rechts) */}
      <rect x={L - s.boxDepth} y={cy - s.boxWidth / 2} width={s.boxDepth} height={s.boxWidth} />
      <rect x={L - s.areaDepth} y={cy - s.areaWidth / 2} width={s.areaDepth} height={s.areaWidth} />
      <path d={arc(L - s.spot, cy, s.circle, Math.PI - theta, Math.PI + theta)} />
      <rect x={L} y={cy - s.goalWidth / 2} width={2} height={s.goalWidth} />
      {/* Eckfahnen-Bögen */}
      <path d={arc(0, 0, 1, 0, Math.PI / 2)} />
      <path d={arc(L, 0, 1, Math.PI / 2, Math.PI)} />
      <path d={arc(L, W, 1, Math.PI, Math.PI * 1.5)} />
      <path d={arc(0, W, 1, Math.PI * 1.5, Math.PI * 2)} />
      {/* Punkte: Anstoß und Elfmeter */}
      <g fill={color} stroke="none">
        <circle cx={L / 2} cy={cy} r={0.35} />
        <circle cx={s.spot} cy={cy} r={0.3} />
        <circle cx={L - s.spot} cy={cy} r={0.3} />
      </g>
    </g>
  )
}
