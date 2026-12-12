// Trikot und Trikot-Muster für Spielsteine (Koordinaten: etwa -1.6 … 1.6, Mitte = 0).
// Wird auf dem Spielfeld, in Vorschauen und bei den Trikotsätzen der Mannschaft verwendet.
import { darker, type KitPattern } from '../model'

// Umriss: Rundhals, Schultern, kurze Ärmel, leicht taillierter Körper, gerundeter Saum
export const JERSEY =
  'M-0.44 -1.3 C-0.3 -1.06 0.3 -1.06 0.44 -1.3 L0.98 -1.16 C1.18 -1.1 1.32 -0.98 1.42 -0.8 L1.58 -0.5 L1.1 -0.2 L0.86 -0.6 ' +
  'C0.83 0.1 0.86 0.8 0.9 1.2 Q0 1.4 -0.9 1.2 C-0.86 0.8 -0.83 0.1 -0.86 -0.6 L-1.1 -0.2 L-1.58 -0.5 L-1.42 -0.8 ' +
  'C-1.32 -0.98 -1.18 -1.1 -0.98 -1.16 Z'
const NECK_FRONT = 'M-0.44 -1.3 C-0.3 -1.06 0.3 -1.06 0.44 -1.3'
const NECK_BACK = 'M-0.44 -1.3 C-0.3 -1.06 0.3 -1.06 0.44 -1.3 Q0 -1.2 -0.44 -1.3 Z'

/** Muster-Flächen (werden auf Trikot oder Kreis zugeschnitten) */
export function PatternFill({ pattern, c2, r }: { pattern?: KitPattern; c2?: string; r?: number }) {
  if (!pattern || pattern === 'plain' || !c2) return null
  const R = r ?? 1.7
  switch (pattern) {
    case 'stripes': {
      const w = r ? 0.34 : 0.27, step = w * 2
      const xs: number[] = []
      for (let x = -w / 2 - step * 4; x < R; x += step) xs.push(x)
      return <g fill={c2}>{xs.map((x) => <rect key={x} x={x} y={-R} width={w} height={R * 2} />)}</g>
    }
    case 'hoops': {
      const h = r ? 0.34 : 0.27, step = h * 2
      const ys: number[] = []
      for (let y = (r ? -h / 2 : -1.02) - step * 4; y < R; y += step) ys.push(y)
      return <g fill={c2}>{ys.map((y) => <rect key={y} x={-R} y={y} width={R * 2} height={h} />)}</g>
    }
    case 'halves':
      return <rect x={0} y={-R} width={R} height={R * 2} fill={c2} />
    case 'sash':
      return <path d={r ? 'M-0.55 -1.6 L0.05 -1.6 L0.55 1.6 L-0.05 1.6 Z' : 'M-1.1 -1.4 L-0.55 -1.4 L1.05 1.5 L0.5 1.5 Z'} fill={c2} transform={r ? 'rotate(-28)' : undefined} />
    case 'sleeves':
      // beim Kreis: oberer Bogen, beim Trikot: die Ärmel
      return r
        ? <rect x={-R} y={-R} width={R * 2} height={R * 0.62} fill={c2} />
        : <path d="M0.98 -1.16 L1.8 -0.9 L1.8 0 L0.86 -0.6 Z M-0.98 -1.16 L-1.8 -0.9 L-1.8 0 L-0.86 -0.6 Z" fill={c2} />
    default:
      return null
  }
}

interface Props {
  id: string
  color: string
  trim?: string            // Kragen und Bündchen (meist Nummernfarbe)
  pattern?: KitPattern
  color2?: string
  shadow?: boolean
}

export function Jersey({ id, color, trim, pattern, color2, shadow = true }: Props) {
  const clip = `jc-${id}`, shade = `js-${id}`
  const edge = darker(color, 0.4)
  const rib = trim ?? darker(color, 0.25)
  return (
    <g>
      <defs>
        <clipPath id={clip}><path d={JERSEY} /></clipPath>
        <linearGradient id={shade} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity={0.26} />
          <stop offset="0.28" stopColor="#000" stopOpacity={0.04} />
          <stop offset="0.46" stopColor="#fff" stopOpacity={0.16} />
          <stop offset="0.62" stopColor="#fff" stopOpacity={0.02} />
          <stop offset="1" stopColor="#000" stopOpacity={0.24} />
        </linearGradient>
      </defs>
      {shadow && <path d={JERSEY} transform="translate(0.05 0.17)" fill="#000" opacity={0.24} />}
      <path d={JERSEY} fill={color} />
      <g clipPath={`url(#${clip})`}>
        <PatternFill pattern={pattern} c2={color2} />
        {/* Bündchen an den Ärmeln */}
        <path d="M1.66 -0.56 L1.06 -0.17 M-1.66 -0.56 L-1.06 -0.17" stroke={rib} strokeWidth={0.26} />
        {/* Stoff: seitliche Schatten, Licht in der Mitte, Ärmelnaht */}
        <path d={JERSEY} fill={`url(#${shade})`} />
        <path d="M0.98 -1.16 C0.9 -0.95 0.86 -0.8 0.86 -0.6 M-0.98 -1.16 C-0.9 -0.95 -0.86 -0.8 -0.86 -0.6" fill="none" stroke="#000" strokeOpacity={0.18} strokeWidth={0.045} />
        <path d="M-0.86 1.02 Q0 1.2 0.9 1.02" fill="none" stroke="#000" strokeOpacity={0.12} strokeWidth={0.05} />
      </g>
      <path d={NECK_BACK} fill={darker(color, 0.45)} />
      <path d={NECK_FRONT} fill="none" stroke={rib} strokeWidth={0.13} strokeLinecap="round" />
      <path d={JERSEY} fill="none" stroke={edge} strokeOpacity={0.75} strokeWidth={0.06} strokeLinejoin="round" />
    </g>
  )
}

/** Muster im Kreis-Spielstein */
export function DiscPattern({ id, pattern, color2 }: { id: string; pattern?: KitPattern; color2?: string }) {
  if (!pattern || pattern === 'plain' || !color2) return null
  const clip = `dc-${id}`
  return (
    <g>
      <defs><clipPath id={clip}><circle r={1.3} /></clipPath></defs>
      <g clipPath={`url(#${clip})`}><PatternFill pattern={pattern} c2={color2} r={1.3} /></g>
    </g>
  )
}

export const KIT_PATTERNS: KitPattern[] = ['plain', 'stripes', 'hoops', 'halves', 'sash', 'sleeves']
