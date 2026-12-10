// Zeichnet die Objekte (Spielerinnen, Ball, Material) auf das Feld.
// "u" ist eine Grundgröße, die sich nach dem sichtbaren Ausschnitt richtet:
// So sind Spielerinnen auf dem ganzen Feld und im Strafraum ähnlich groß.

import type { PointerEvent } from 'react'
import { textOn, type BoardObject } from '../model'

interface Props {
  obj: BoardObject
  u: number               // Grundgröße in Metern
  portrait: boolean       // Feld gedreht? Dann Schrift zurückdrehen
  selected: boolean
  onPointerDown: (e: PointerEvent, obj: BoardObject) => void
}

// Objekte in echter Größe (Meter), die sich mit dem Feld mitdrehen
const REAL_SIZE = new Set(['goal', 'minigoal', 'ladder'])

export function BoardItem({ obj, u, portrait, selected, onPointerDown }: Props) {
  const real = REAL_SIZE.has(obj.kind)
  const turn = (real ? 0 : portrait ? 90 : 0) + obj.rotation
  const k = real ? obj.size : u * obj.size // Maßstab: echte Meter oder Token-Größe

  return (
    <g
      transform={`translate(${obj.x} ${obj.y}) rotate(${turn}) scale(${k})`}
      onPointerDown={(e) => onPointerDown(e, obj)}
      style={{ cursor: 'grab' }}
    >
      <Shape obj={obj} />
      {selected && <Highlight obj={obj} />}
    </g>
  )
}

// Die eigentliche Form, gezeichnet in "Einheiten" um den Mittelpunkt
function Shape({ obj }: { obj: BoardObject }) {
  const c = obj.color
  switch (obj.kind) {
    case 'player': {
      const fg = textOn(c)
      const edge = c.toUpperCase() === '#FFFFFF' ? '#1A1D21' : '#FFFFFF'
      const body =
        obj.shape === 'triangle' ? <path d="M0 -1.6 L1.5 1.05 L-1.5 1.05 Z" fill={c} stroke={edge} strokeWidth={0.16} strokeLinejoin="round" />
        : obj.shape === 'shirt' ? <path d="M-0.65 -1.35 L-1.5 -0.85 L-1.1 -0.15 L-0.8 -0.35 L-0.8 1.4 L0.8 1.4 L0.8 -0.35 L1.1 -0.15 L1.5 -0.85 L0.65 -1.35 Q0 -0.85 -0.65 -1.35 Z" fill={c} stroke={edge} strokeWidth={0.16} strokeLinejoin="round" />
        : <circle r={1.5} fill={c} stroke={edge} strokeWidth={0.16} />
      const ty = obj.shape === 'triangle' ? 0.55 : obj.shape === 'shirt' ? 0.45 : 0
      return (
        <>
          {body}
          {obj.number && (
            <text y={ty} textAnchor="middle" dominantBaseline="central" fill={fg} fontSize={obj.number.length > 2 ? 0.95 : 1.25} fontWeight={700} fontFamily="Inter, system-ui, sans-serif" style={{ pointerEvents: 'none', userSelect: 'none' }}>
              {obj.number}
            </text>
          )}
          {obj.name && (
            <g style={{ pointerEvents: 'none' }}>
              <rect x={-obj.name.length * 0.34 - 0.4} y={1.75} width={obj.name.length * 0.68 + 0.8} height={1.15} rx={0.57} fill="rgba(14,17,22,0.8)" />
              <text y={2.35} textAnchor="middle" dominantBaseline="central" fill="#fff" fontSize={0.8} fontWeight={600} fontFamily="Inter, system-ui, sans-serif">{obj.name}</text>
            </g>
          )}
        </>
      )
    }
    case 'ball':
      return <Ball />
    case 'cone':
      return (
        <>
          <path d="M0 -1 L0.9 0.75 L-0.9 0.75 Z" fill={c} stroke="rgba(0,0,0,0.35)" strokeWidth={0.08} strokeLinejoin="round" />
          <path d="M-0.45 -0.1 L0.45 -0.1" stroke="#fff" strokeWidth={0.18} />
        </>
      )
    case 'disc':
      return (
        <>
          <circle r={0.75} fill={c} stroke="rgba(0,0,0,0.3)" strokeWidth={0.08} />
          <circle r={0.25} fill="rgba(0,0,0,0.25)" />
        </>
      )
    case 'pole':
      return (
        <>
          <circle r={0.55} fill="#fff" stroke="rgba(0,0,0,0.35)" strokeWidth={0.08} />
          <circle r={0.32} fill={c} />
        </>
      )
    case 'dummy':
      return (
        <>
          <rect x={-1.1} y={-0.45} width={2.2} height={0.9} rx={0.45} fill={c} stroke="rgba(0,0,0,0.35)" strokeWidth={0.08} />
          <circle r={0.38} fill={c} stroke="rgba(0,0,0,0.35)" strokeWidth={0.08} />
        </>
      )
    case 'ring':
      return <circle r={0.9} fill="none" stroke={c} strokeWidth={0.28} />
    case 'ladder': {
      // 4 m lang, 0,5 m breit
      const rungs = Array.from({ length: 9 }, (_, i) => -2 + i * 0.5)
      return (
        <g stroke={c} strokeWidth={0.08} fill="none">
          <line x1={-2} y1={-0.25} x2={2} y2={-0.25} />
          <line x1={-2} y1={0.25} x2={2} y2={0.25} />
          {rungs.map((x) => <line key={x} x1={x} y1={-0.25} x2={x} y2={0.25} />)}
          <rect x={-2.2} y={-0.6} width={4.4} height={1.2} fill="transparent" stroke="none" />
        </g>
      )
    }
    case 'goal':
    case 'minigoal': {
      // Großes Tor 7,32 × 2 m, Minitor 2 × 1 m; Öffnung zeigt nach links (-x)
      const w = obj.kind === 'goal' ? 7.32 : 2
      const d = obj.kind === 'goal' ? 2 : 1
      return (
        <g>
          <rect x={0} y={-w / 2} width={d} height={w} fill="rgba(255,255,255,0.18)" />
          <path d={`M0 ${-w / 2} L${d} ${-w / 2} L${d} ${w / 2} L0 ${w / 2}`} fill="none" stroke={c} strokeWidth={obj.kind === 'goal' ? 0.22 : 0.15} strokeLinejoin="round" />
          <rect x={-0.5} y={-w / 2 - 0.5} width={d + 1} height={w + 1} fill="transparent" />
        </g>
      )
    }
  }
}

function Ball() {
  // Klassischer Fußball mit Fünfecken
  const pt = (r: number, deg: number) => {
    const a = (deg * Math.PI) / 180
    return `${(r * Math.cos(a)).toFixed(3)},${(r * Math.sin(a)).toFixed(3)}`
  }
  const center = [-90, -18, 54, 126, 198].map((a) => pt(0.27, a)).join(' ')
  return (
    <g>
      <circle r={0.75} fill="#fff" stroke="#15181C" strokeWidth={0.08} />
      {[-54, 18, 90, 162, 234].map((a) => (
        <polygon key={a} points={`${pt(0.53, a - 16)} ${pt(0.53, a + 16)} ${pt(0.74, a + 22)} ${pt(0.74, a - 22)}`} fill="#15181C" />
      ))}
      <polygon points={center} fill="#15181C" />
      {[-90, -18, 54, 126, 198].map((a) => (
        <line key={a} x1={pt(0.27, a).split(',')[0]} y1={pt(0.27, a).split(',')[1]} x2={pt(0.53, a).split(',')[0]} y2={pt(0.53, a).split(',')[1]} stroke="#15181C" strokeWidth={0.05} />
      ))}
    </g>
  )
}

// Markierung um ausgewählte Objekte
function Highlight({ obj }: { obj: BoardObject }) {
  if (obj.kind === 'goal' || obj.kind === 'minigoal') {
    const w = obj.kind === 'goal' ? 7.32 : 2, d = obj.kind === 'goal' ? 2 : 1
    return <rect x={-0.6} y={-w / 2 - 0.6} width={d + 1.2} height={w + 1.2} rx={0.4} fill="none" stroke="#FFB020" strokeWidth={0.15} strokeDasharray="0.5 0.35" />
  }
  if (obj.kind === 'ladder') {
    return <rect x={-2.4} y={-0.7} width={4.8} height={1.4} rx={0.3} fill="none" stroke="#FFB020" strokeWidth={0.12} strokeDasharray="0.4 0.3" />
  }
  const r = obj.kind === 'player' ? 2.1 : 1.35
  return <circle r={r} fill="none" stroke="#FFB020" strokeWidth={0.2} strokeDasharray="0.6 0.4" />
}
