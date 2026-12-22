// Zeichnet alles, was auf dem Feld liegt: Spielerinnen, Ball, Material,
// Pfeile/Linien und Zonen – plus die Griffe zum Drehen, Biegen und Ziehen.
//
// Zwei Maßstäbe:
//  k  = Größe der Spielsteine in Metern (wächst beim Hineinzoomen mit)
//  hu = Bildschirm-Einheit für Griffe und Linienstärke (bleibt beim Zoomen gleich)

import type { PointerEvent } from 'react'
import { darker, lighter, textOn, type BoardObject, type Pt } from '../model'
import { DiscPattern, Jersey } from './Jersey'

// c01 = Ecke (p0.x, p1.y), c10 = Ecke (p1.x, p0.y) – die beiden anderen Ecken einer Zone
export type HandleKind = 'p0' | 'p1' | 'mid' | 'rotate' | 'c01' | 'c10' | 'path'

interface ItemProps {
  obj: BoardObject
  k: number
  hu: number
  counter: number
  selected: boolean
  showHandles: boolean
  onPointerDown: (e: PointerEvent, obj: BoardObject) => void
  onHandleDown?: (e: PointerEvent, obj: BoardObject, h: HandleKind) => void
  linked?: boolean   // nur im Editor: kleines Kettensymbol für verknüpfte Spielerinnen
}

// Objekte in echter Größe (Meter), die sich mit dem Feld mitdrehen
const REAL_SIZE = new Set(['goal', 'minigoal', 'ladder'])
const AMBER = '#FFB020'
// Material und Ball wären in echter Grösse neben den Spielsteinen kaum zu sehen -> etwas grösser zeichnen
const MAT_SCALE: Record<string, number> = { ball: 1.4, cone: 1.8, disc: 1.8, pole: 1.6, dummy: 1.4, hurdle: 1.5, ring: 1.4 }

export function BoardItem(props: ItemProps) {
  const { obj } = props
  const inner = obj.kind === 'line' ? <LineItem {...props} /> : obj.kind === 'zone' ? <ZoneItem {...props} /> : <TokenItem {...props} />
  // fade < 1: halb durchsichtig (ausgeblendet in diesem Schritt, Geisterbild oder Überblendung)
  return obj.fade !== undefined && obj.fade < 1 ? <g opacity={obj.fade}>{inner}</g> : inner
}

// ---------------------------------------------------------------------------
// Spielsteine und Material
// ---------------------------------------------------------------------------
function TokenItem({ obj, k, hu, counter, selected, showHandles, onPointerDown, onHandleDown, linked }: ItemProps) {
  const real = REAL_SIZE.has(obj.kind)
  // Spielerinnen stehen immer aufrecht – nur die Form „Blick“ hat eine Richtung
  const rot = obj.kind === 'player' && obj.shape !== 'vision' ? 0 : obj.rotation
  const turn = (real ? 0 : counter) + rot
  const scale = real ? obj.size : k * obj.size * (MAT_SCALE[obj.kind] ?? 1)
  const handleR = (0.5 * hu) / scale
  const rotR = rotateHandleDistance(obj)
  // Schrift (Nummer/Name) soll nie mitgedreht werden
  const textTurn = -rot

  return (
    <g transform={`translate(${obj.x} ${obj.y}) rotate(${turn}) scale(${scale})`}>
      <g onPointerDown={(e) => onPointerDown(e, obj)} style={{ cursor: 'grab' }}>
        <Shape obj={obj} textTurn={textTurn} />
        {linked && obj.kind === 'player' && (
          <g transform={`rotate(${textTurn}) translate(-1.2 -1.15) scale(1.15)`} pointerEvents="none">
            <circle r={0.5} fill="#fff" stroke="#2E8B57" strokeWidth={0.08} />
            <g fill="none" stroke="#1E6B40" strokeWidth={0.1} strokeLinecap="round" transform="rotate(-45)">
              <rect x={-0.36} y={-0.13} width={0.36} height={0.26} rx={0.13} />
              <rect x={0} y={-0.13} width={0.36} height={0.26} rx={0.13} />
            </g>
          </g>
        )}
      </g>
      {selected && <Highlight obj={obj} />}
      {selected && showHandles && rotR !== null && onHandleDown && (
        <g onPointerDown={(e) => onHandleDown(e, obj, 'rotate')} style={{ cursor: 'grab' }}>
          <line x1={0} y1={0} x2={0} y2={-rotR} stroke={AMBER} strokeWidth={handleR * 0.25} />
          <circle cy={-rotR} r={handleR} fill="#fff" stroke={AMBER} strokeWidth={handleR * 0.35} />
          <path d={`M${-handleR * 0.45} ${-rotR} a${handleR * 0.45} ${handleR * 0.45} 0 1 1 ${handleR * 0.45} ${handleR * 0.45}`} fill="none" stroke="#14171A" strokeWidth={handleR * 0.18} />
        </g>
      )}
    </g>
  )
}

function rotateHandleDistance(o: BoardObject): number | null {
  switch (o.kind) {
    case 'player': return o.shape === 'vision' ? 2.9 : null
    case 'dummy': return 2.1
    case 'hurdle': return 1.9
    case 'ladder': return 1.4
    case 'goal': return 5.2
    case 'minigoal': return 2.1
    case 'text': return textLines(o).length * 1.0 + 1.8
    default: return null
  }
}

function Shape({ obj, textTurn }: { obj: BoardObject; textTurn: number }) {
  const c = obj.color
  switch (obj.kind) {
    case 'player': return <Player obj={obj} textTurn={textTurn} />
    case 'ball': return <Ball id={obj.id} />
    case 'cone': // Markierungshaube, leicht von schräg oben gesehen (wie auf dem Platz)
      return <DomeCone id={obj.id} c={c} />
    case 'disc': // flacher Markierungsteller
      return <FlatDisc id={obj.id} c={c} />
    case 'pole': return <Pole id={obj.id} c={c} />
    case 'dummy': return <Dummy id={obj.id} c={c} />
    case 'ring': return <Ring c={c} />
    case 'hurdle': return <Hurdle id={obj.id} c={c} />
    case 'ladder': return <Ladder c={c} />
    case 'goal':
    case 'minigoal':
      return <Goal id={obj.id} big={obj.kind === 'goal'} color={c} />
    case 'text':
      return <TextBox obj={obj} />
    default:
      return null
  }
}

function Player({ obj, textTurn }: { obj: BoardObject; textTurn: number }) {
  const c = obj.color
  const fg = obj.numColor ?? textOn(c)
  const ring = c.toUpperCase() === '#FFFFFF' ? '#2A2F36' : '#FFFFFF'
  const shape = obj.shape ?? 'circle'
  const clipId = `ph-${obj.id}`
  const num = obj.number?.trim()
  const name = obj.name?.trim()
  const labelY = shape === 'shirt' ? 1.75 : 1.8

  return (
    <g>
      {/* Blickrichtung: Sichtkegel nach vorne */}
      {shape === 'vision' && (
        <path d={`M0 0 L${-Math.sin(0.62) * 5.5} ${-Math.cos(0.62) * 5.5} A5.5 5.5 0 0 1 ${Math.sin(0.62) * 5.5} ${-Math.cos(0.62) * 5.5} Z`}
          fill={c} opacity={0.28} stroke={c} strokeWidth={0.06} strokeOpacity={0.7} />
      )}
      {/* weicher Schatten unter dem Spielstein */}
      {shape !== 'shirt' && <circle cy={0.18} r={1.38} fill="#000" opacity={0.22} />}

      {shape === 'circle' || shape === 'vision' ? (
        <>
          <circle r={1.3} fill={c} />
          <DiscPattern id={obj.id} pattern={obj.pattern} color2={obj.color2} />
          <circle r={1.3} fill="none" stroke={ring} strokeWidth={0.2} />
          {shape === 'vision' && <path d="M-0.42 -1.02 L0 -1.55 L0.42 -1.02 Z" fill={ring} />}
        </>
      ) : shape === 'triangle' ? (
        <path d="M0 -1.45 L1.35 0.95 L-1.35 0.95 Z" fill={c} stroke={ring} strokeWidth={0.18} strokeLinejoin="round" />
      ) : shape === 'shirt' ? (
        <Jersey id={obj.id} color={c} trim={obj.numColor} pattern={obj.pattern} color2={obj.color2} />
      ) : (
        <g>
          <clipPath id={clipId}><circle r={1.2} /></clipPath>
          <circle r={1.3} fill={c} />
          {obj.photo
            ? <image href={obj.photo} x={-1.2} y={-1.2} width={2.4} height={2.4} clipPath={`url(#${clipId})`} preserveAspectRatio="xMidYMid slice" />
            : <circle r={1.2} fill="#5C6470" />}
          <circle r={1.25} fill="none" stroke={c} strokeWidth={0.18} />
        </g>
      )}

      <g transform={`rotate(${textTurn})`} style={{ pointerEvents: 'none', userSelect: 'none' }}>
        {num && shape !== 'photo' && (
          <text y={shape === 'triangle' ? 0.32 : shape === 'shirt' ? 0.14 : 0.02} textAnchor="middle" dominantBaseline="central" fill={fg}
            fontSize={(num.length > 2 ? 0.9 : 1.15) * (shape === 'shirt' ? 0.92 : 1)} fontWeight={shape === 'shirt' ? 800 : 700} fontFamily="Inter, system-ui, sans-serif" letterSpacing={-0.03}
            {...(obj.pattern && obj.pattern !== 'plain' && obj.color2 ? { stroke: c, strokeWidth: 0.12, paintOrder: 'stroke' } : {})}>
            {num}
          </text>
        )}
        {num && shape === 'photo' && (
          <g>
            <circle cx={0.95} cy={-0.95} r={0.55} fill={c} stroke="#fff" strokeWidth={0.1} />
            <text x={0.95} y={-0.93} textAnchor="middle" dominantBaseline="central" fill={fg} fontSize={0.62} fontWeight={700} fontFamily="Inter, system-ui, sans-serif">{num}</text>
          </g>
        )}
        {name && (
          <text y={labelY} textAnchor="middle" dominantBaseline="hanging" fill="#fff" fontSize={1.4} fontWeight={700}
            fontFamily="'Barlow Condensed', 'Arial Narrow', Inter, sans-serif" stroke="rgba(0,0,0,0.55)" strokeWidth={0.3} paintOrder="stroke" letterSpacing={0.03}>
            {name.toUpperCase()}
          </text>
        )}
      </g>
    </g>
  )
}

function DomeCone({ id, c }: { id: string; c: string }) {
  const g = `cone-${id}`
  // Grundfläche ist eine flache Ellipse, darüber eine abgerundete Kuppel mit kleiner Spitze
  const body = 'M-0.78 0.22 C-0.7 0.02 -0.42 -0.34 -0.2 -0.47 Q0 -0.56 0.2 -0.47 C0.42 -0.34 0.7 0.02 0.78 0.22 Q0 0.5 -0.78 0.22 Z'
  return (
    <g>
      <defs>
        <linearGradient id={g} x1="0" y1="-0.55" x2="0" y2="0.4" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={lighter(c, 0.38)} />
          <stop offset="0.45" stopColor={c} />
          <stop offset="1" stopColor={darker(c, 0.3)} />
        </linearGradient>
        <linearGradient id={`${g}-s`} x1="-0.8" y1="0" x2="0.8" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#000" stopOpacity="0.18" />
          <stop offset="0.4" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.22" />
        </linearGradient>
      </defs>
      <ellipse cx={0.08} cy={0.32} rx={0.86} ry={0.26} fill="#000" opacity={0.22} />
      <path d={body} fill={`url(#${g})`} />
      <path d={body} fill={`url(#${g}-s)`} />
      <ellipse cx={0} cy={-0.47} rx={0.17} ry={0.06} fill={darker(c, 0.45)} />
      <path d="M-0.45 -0.2 Q-0.3 -0.38 -0.12 -0.42" fill="none" stroke="#fff" strokeOpacity={0.45} strokeWidth={0.06} strokeLinecap="round" />
      <path d="M-0.78 0.22 Q0 0.5 0.78 0.22" fill="none" stroke={darker(c, 0.4)} strokeWidth={0.04} />
    </g>
  )
}

function FlatDisc({ id, c }: { id: string; c: string }) {
  const g = `disc-${id}`
  return (
    <g>
      <defs>
        <radialGradient id={g} cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor={lighter(c, 0.35)} />
          <stop offset="0.6" stopColor={c} />
          <stop offset="1" stopColor={darker(c, 0.18)} />
        </radialGradient>
      </defs>
      <ellipse cx={0.06} cy={0.12} rx={0.66} ry={0.4} fill="#000" opacity={0.2} />
      <ellipse rx={0.62} ry={0.36} fill={`url(#${g})`} stroke={darker(c, 0.3)} strokeWidth={0.035} />
      <ellipse rx={0.42} ry={0.22} fill="none" stroke={darker(c, 0.12)} strokeWidth={0.03} strokeOpacity={0.7} />
    </g>
  )
}

// Textfeld: mehrere Zeilen, optional mit Hintergrund
const textLines = (o: BoardObject) => (o.text ?? '').split('\n')
function textBox(o: BoardObject) {
  const lines = textLines(o)
  const fs = 1.5, lh = fs * 1.3
  const maxLen = Math.max(1, ...lines.map((l) => l.length))
  const w = maxLen * fs * 0.58 + 1.2, h = lines.length * lh + 0.7
  return { lines, fs, lh, w, h }
}
function TextBox({ obj }: { obj: BoardObject }) {
  const { lines, fs, lh, w, h } = textBox(obj)
  const bg = obj.textBg ?? 'dark'
  return (
    <g>
      {bg !== 'none'
        ? <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.45} fill={bg === 'dark' ? 'rgba(20,24,30,0.78)' : 'rgba(255,255,255,0.9)'} />
        : <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="transparent" />}
      <text textAnchor="middle" fill={bg === 'light' && obj.color.toUpperCase() === '#FFFFFF' ? '#1A1D21' : obj.color} fontSize={fs} fontWeight={600} fontFamily="Inter, system-ui, sans-serif"
        stroke={bg === 'none' ? 'rgba(0,0,0,0.45)' : undefined} strokeWidth={bg === 'none' ? 0.18 : undefined} paintOrder="stroke"
        style={{ userSelect: 'none' }}>
        {lines.map((l, i) => (
          <tspan key={i} x={0} y={-((lines.length - 1) * lh) / 2 + i * lh} dominantBaseline="central">{l || ' '}</tspan>
        ))}
      </text>
    </g>
  )
}


// Fussball von oben: Kugel mit Schattierung, Fünfecken und Nähten
function Ball({ id }: { id: string }) {
  const g = `ball-${id}`
  const P = (r: number, deg: number, cx = 0, cy = 0) => {
    const a = (deg * Math.PI) / 180
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)]
  }
  const poly = (pts: number[][]) => pts.map((p) => p.map((v) => v.toFixed(3)).join(',')).join(' ')
  const R = 0.6
  const center = [0, 1, 2, 3, 4].map((i) => P(0.19, -90 + i * 72))
  // äussere Fünfecke, jeweils mit einer Spitze zur Mitte
  const outer = [0, 1, 2, 3, 4].map((i) => {
    const dir = -90 + 36 + i * 72
    const [cx, cy] = P(0.5, dir)
    return [0, 1, 2, 3, 4].map((j) => P(0.17, dir + 180 + j * 72, cx, cy))
  })
  const seam = '#7D858F'
  return (
    <g>
      <defs>
        <radialGradient id={g} cx="0.36" cy="0.32" r="0.75">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="0.6" stopColor="#F1F3F5" />
          <stop offset="1" stopColor="#B9C0C8" />
        </radialGradient>
        <clipPath id={g + '-c'}><circle r={R} /></clipPath>
      </defs>
      <ellipse cx={0.1} cy={0.16} rx={R * 1.02} ry={R * 0.95} fill="#000" opacity={0.25} />
      <circle r={R} fill={`url(#${g})`} />
      <g clipPath={`url(#${g + '-c'})`}>
        {/* Nähte: Mitte -> äussere Fünfecke und zwischen ihnen */}
        <g stroke={seam} strokeWidth={0.025} fill="none">
          {center.map((c, i) => {
            const o = outer[(i + 4) % 5][0]
            void o
            const dir = -90 + i * 72
            const [x2, y2] = P(0.36, dir)
            return <line key={'s' + i} x1={c[0]} y1={c[1]} x2={x2} y2={y2} />
          })}
          {outer.map((pts, i) => {
            const dir = -90 + 36 + i * 72
            const [x2, y2] = P(0.75, dir + 36)
            const [x3, y3] = P(0.75, dir - 36)
            return <g key={'o' + i}><line x1={pts[2][0]} y1={pts[2][1]} x2={x2} y2={y2} /><line x1={pts[3][0]} y1={pts[3][1]} x2={x3} y2={y3} /></g>
          })}
          {[0, 1, 2, 3, 4].map((i) => {
            const dir = -90 + i * 72
            const [x1, y1] = P(0.36, dir)
            return <g key={'h' + i}>
              <line x1={x1} y1={y1} x2={outer[i][1][0]} y2={outer[i][1][1]} />
              <line x1={x1} y1={y1} x2={outer[(i + 4) % 5][4][0]} y2={outer[(i + 4) % 5][4][1]} />
            </g>
          })}
        </g>
        <polygon points={poly(center)} fill="#1F242A" />
        {outer.map((pts, i) => <polygon key={i} points={poly(pts)} fill="#1F242A" />)}
      </g>
      {/* Glanzlicht und Kante */}
      <ellipse cx={-0.2} cy={-0.24} rx={0.17} ry={0.11} transform="rotate(-35 -0.2 -0.24)" fill="#fff" opacity={0.55} />
      <circle r={R} fill="none" stroke="#3A4047" strokeWidth={0.045} />
    </g>
  )
}

// Tor von oben: Schatten, Netz, Rahmen und runde Pfosten
function Goal({ id, big, color }: { id: string; big: boolean; color: string }) {
  // Öffnung zeigt nach links (-x)
  const w = big ? 7.32 : 2, d = big ? 2 : 1, s = big ? 0.3 : 0.2
  const bar = big ? 0.24 : 0.14, g = `goal-${id}`
  const lines = []
  for (let y = -w / 2 + s; y < w / 2 - 0.01; y += s) lines.push(<line key={`h${y.toFixed(2)}`} x1={0} y1={y} x2={d} y2={y} />)
  for (let x = s; x < d - 0.01; x += s) lines.push(<line key={`v${x.toFixed(2)}`} x1={x} y1={-w / 2} x2={x} y2={w / 2} />)
  return (
    <g>
      <defs>
        <linearGradient id={g} x1={-bar} y1="0" x2={bar} y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={lighter(color, 0.5)} />
          <stop offset="0.5" stopColor={color} />
          <stop offset="1" stopColor={darker(color, 0.3)} />
        </linearGradient>
      </defs>
      <rect x={0.15} y={-w / 2 + 0.2} width={d} height={w} rx={0.15} fill="#000" opacity={0.2} />
      <rect x={0} y={-w / 2} width={d} height={w} fill="rgba(255,255,255,0.14)" />
      <g stroke="rgba(0,0,0,0.22)" strokeWidth={big ? 0.06 : 0.045}>{lines}</g>
      <g stroke="rgba(255,255,255,0.6)" strokeWidth={big ? 0.035 : 0.025}>{lines}</g>
      <path d={`M0 ${-w / 2} L${d} ${-w / 2} L${d} ${w / 2} L0 ${w / 2}`} fill="none" stroke={darker(color, 0.4)} strokeWidth={bar * 0.7} strokeLinejoin="round" />
      <path d={`M0 ${-w / 2} L${d} ${-w / 2} L${d} ${w / 2} L0 ${w / 2}`} fill="none" stroke={darker(color, 0.15)} strokeWidth={bar * 0.45} strokeLinejoin="round" />
      <line x1={0.06} y1={-w / 2 + 0.08} x2={0.06} y2={w / 2 + 0.08} stroke="#000" strokeOpacity={0.25} strokeWidth={bar * 1.3} strokeLinecap="round" />
      <line x1={0} y1={-w / 2} x2={0} y2={w / 2} stroke={darker(color, 0.45)} strokeWidth={bar * 1.25} strokeLinecap="round" />
      <line x1={0} y1={-w / 2} x2={0} y2={w / 2} stroke={`url(#${g})`} strokeWidth={bar} strokeLinecap="round" />
      {[-w / 2, w / 2].map((y) => <circle key={y} cy={y} r={bar * 0.85} fill={color} stroke={darker(color, 0.35)} strokeWidth={bar * 0.2} />)}
      <rect x={-0.6} y={-w / 2 - 0.6} width={d + 1.2} height={w + 1.2} fill="transparent" />
    </g>
  )
}

// Slalomstange: leicht schräg von vorne gesehen, mit Fuß und Schatten
function Pole({ id, c }: { id: string; c: string }) {
  const g = `pole-${id}`
  return (
    <g>
      <defs>
        <linearGradient id={g} x1="-0.14" y1="0" x2="0.14" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={darker(c, 0.25)} />
          <stop offset="0.35" stopColor={lighter(c, 0.4)} />
          <stop offset="1" stopColor={darker(c, 0.35)} />
        </linearGradient>
        <radialGradient id={`${g}-b`} cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#5A6068" />
          <stop offset="1" stopColor="#24282D" />
        </radialGradient>
      </defs>
      <path d="M0 0.2 L1.35 0.75 L1.25 0.88 L-0.1 0.32 Z" fill="#000" opacity={0.18} />
      <ellipse cx={0.05} cy={0.26} rx={0.46} ry={0.17} fill="#000" opacity={0.25} />
      <ellipse cy={0.2} rx={0.48} ry={0.18} fill={`url(#${g}-b)`} />
      <rect x={-0.13} y={-1.65} width={0.26} height={1.85} rx={0.04} fill={`url(#${g})`} />
      <rect x={-0.13} y={-0.35} width={0.26} height={0.12} fill="#fff" opacity={0.8} />
      <rect x={-0.13} y={-1.05} width={0.26} height={0.12} fill="#fff" opacity={0.8} />
      <ellipse cy={-1.65} rx={0.13} ry={0.035} fill={lighter(c, 0.3)} />
      <rect x={-0.45} y={-1.8} width={0.9} height={2.2} fill="transparent" />
    </g>
  )
}

// Freistoß-Dummy von oben: Standfüße, Körper mit Wölbung, Kopf
function Dummy({ id, c }: { id: string; c: string }) {
  const g = `dummy-${id}`
  return (
    <g>
      <defs>
        <linearGradient id={g} x1="0" y1="-0.36" x2="0" y2="0.36" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={lighter(c, 0.35)} />
          <stop offset="0.55" stopColor={c} />
          <stop offset="1" stopColor={darker(c, 0.35)} />
        </linearGradient>
        <radialGradient id={`${g}-h`} cx="0.38" cy="0.32" r="0.75">
          <stop offset="0" stopColor={lighter(c, 0.45)} />
          <stop offset="0.6" stopColor={c} />
          <stop offset="1" stopColor={darker(c, 0.3)} />
        </radialGradient>
      </defs>
      <rect x={-1.05} y={-0.22} width={2.3} height={0.72} rx={0.36} fill="#000" opacity={0.22} />
      <g fill="#2A2F35">
        <rect x={-0.95} y={-0.62} width={0.16} height={1.24} rx={0.08} />
        <rect x={0.79} y={-0.62} width={0.16} height={1.24} rx={0.08} />
      </g>
      <rect x={-1.15} y={-0.36} width={2.3} height={0.72} rx={0.36} fill={`url(#${g})`} stroke={darker(c, 0.4)} strokeWidth={0.04} />
      <path d="M-0.95 -0.2 Q0 -0.3 0.95 -0.2" fill="none" stroke="#fff" strokeOpacity={0.35} strokeWidth={0.06} strokeLinecap="round" />
      <circle r={0.34} fill={`url(#${g}-h)`} stroke={darker(c, 0.4)} strokeWidth={0.04} />
    </g>
  )
}

// Koordinationsring: runder Schlauch mit Glanz und Schatten
function Ring({ c }: { c: string }) {
  return (
    <g>
      <circle cx={0.08} cy={0.12} r={0.85} fill="none" stroke="#000" strokeOpacity={0.22} strokeWidth={0.2} />
      <circle r={0.85} fill="none" stroke={darker(c, 0.3)} strokeWidth={0.2} />
      <circle r={0.85} fill="none" stroke={c} strokeWidth={0.13} />
      <path d="M-0.72 -0.38 A0.82 0.82 0 0 1 0.2 -0.8" fill="none" stroke="#fff" strokeOpacity={0.55} strokeWidth={0.05} strokeLinecap="round" />
      <circle r={1} fill="transparent" />
    </g>
  )
}

// Hürde von oben: runde Querstange auf zwei Füßen
function Hurdle({ id, c }: { id: string; c: string }) {
  const g = `hurdle-${id}`
  return (
    <g>
      <defs>
        <linearGradient id={g} x1="0" y1="-0.12" x2="0" y2="0.12" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={lighter(c, 0.45)} />
          <stop offset="0.5" stopColor={c} />
          <stop offset="1" stopColor={darker(c, 0.35)} />
        </linearGradient>
      </defs>
      <rect x={-1.05} y={0.05} width={2.3} height={0.24} rx={0.12} fill="#000" opacity={0.2} />
      {[-1.1, 1.1].map((x) => (
        <g key={x}>
          <rect x={x - 0.11} y={-0.4} width={0.22} height={0.8} rx={0.1} fill={darker(c, 0.3)} />
          <rect x={x - 0.11} y={-0.4} width={0.22} height={0.8} rx={0.1} fill="none" stroke="#000" strokeOpacity={0.25} strokeWidth={0.03} />
        </g>
      ))}
      <rect x={-1.15} y={-0.11} width={2.3} height={0.22} rx={0.11} fill={`url(#${g})`} />
      <rect x={-1.4} y={-0.6} width={2.8} height={1.2} fill="transparent" />
    </g>
  )
}

// Koordinationsleiter: zwei Gurte, flache Sprossen, Schatten
function Ladder({ c }: { c: string }) {
  const rungs = Array.from({ length: 9 }, (_, i) => -2 + i * 0.5)
  const strap = darker(c, 0.55)
  return (
    <g>
      <g fill="#000" opacity={0.18}>
        {rungs.map((x) => <rect key={x} x={x - 0.02} y={-0.22} width={0.09} height={0.52} rx={0.02} />)}
      </g>
      <g stroke={strap} strokeWidth={0.05}>
        <line x1={-2.05} y1={-0.25} x2={2.05} y2={-0.25} />
        <line x1={-2.05} y1={0.25} x2={2.05} y2={0.25} />
      </g>
      {rungs.map((x) => (
        <g key={x}>
          <rect x={x - 0.04} y={-0.27} width={0.08} height={0.54} rx={0.02} fill={c} stroke={darker(c, 0.3)} strokeWidth={0.012} />
          <line x1={x - 0.015} y1={-0.24} x2={x - 0.015} y2={0.24} stroke="#fff" strokeOpacity={0.45} strokeWidth={0.015} />
        </g>
      ))}
      <rect x={-2.2} y={-0.6} width={4.4} height={1.2} fill="transparent" />
    </g>
  )
}

function Highlight({ obj }: { obj: BoardObject }) {
  const st = { fill: 'none', stroke: AMBER, strokeDasharray: '0.45 0.3' }
  if (obj.kind === 'goal' || obj.kind === 'minigoal') {
    const w = obj.kind === 'goal' ? 7.32 : 2, d = obj.kind === 'goal' ? 2 : 1
    return <rect x={-0.6} y={-w / 2 - 0.6} width={d + 1.2} height={w + 1.2} rx={0.4} strokeWidth={0.12} {...st} pointerEvents="none" />
  }
  if (obj.kind === 'ladder') return <rect x={-2.4} y={-0.7} width={4.8} height={1.4} rx={0.3} strokeWidth={0.1} {...st} pointerEvents="none" />
  if (obj.kind === 'text') {
    const { w, h } = textBox(obj)
    return <rect x={-w / 2 - 0.3} y={-h / 2 - 0.3} width={w + 0.6} height={h + 0.6} rx={0.5} strokeWidth={0.1} {...st} pointerEvents="none" />
  }
  if (obj.kind === 'dummy' || obj.kind === 'hurdle') return <rect x={-1.5} y={-0.75} width={3} height={1.5} rx={0.5} strokeWidth={0.12} {...st} pointerEvents="none" />
  const r = obj.kind === 'player' ? 1.85 : 1.05
  return <circle r={r} strokeWidth={0.16} {...st} pointerEvents="none" />
}

// ---------------------------------------------------------------------------
// Linien und Pfeile
// ---------------------------------------------------------------------------
function bez(p0: Pt, c: Pt, p1: Pt, t: number): Pt {
  const a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t
  return { x: a * p0.x + b * c.x + d * p1.x, y: a * p0.y + b * c.y + d * p1.y }
}
export function curveMid(o: BoardObject): Pt {
  const [p0, p1] = o.points!
  const c = o.ctrl ?? { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }
  return bez(p0, c, p1, 0.5)
}

// Punkte entlang der Linie (gleichmäßig verteilt)
function sample(o: BoardObject, n = 60): Pt[] {
  if (o.lineStyle === 'free' || o.points!.length > 2) return smoothOpen(o.points!)
  const [p0, p1] = o.points!
  const c = o.ctrl ?? { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }
  return Array.from({ length: n + 1 }, (_, i) => bez(p0, c, p1, i / n))
}
// Freihandlinie glätten (Chaikin), Anfang und Ende bleiben fest
export function smoothOpen(pts: Pt[], rounds = 2): Pt[] {
  let p = pts
  for (let r = 0; r < rounds && p.length > 2; r++) {
    const q: Pt[] = [p[0]]
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1]
      q.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 })
    }
    q.push(p[p.length - 1])
    p = q
  }
  return p
}
const toPath = (pts: Pt[]) => 'M' + pts.map((p) => `${p.x.toFixed(3)} ${p.y.toFixed(3)}`).join(' L')

function offsetPath(pts: Pt[], off: (i: number, dist: number) => number): Pt[] {
  let dist = 0
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
    if (i > 0) dist += Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y)
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1
    const o = off(i, dist)
    return { x: p.x - (dy / len) * o, y: p.y + (dx / len) * o }
  })
}

function LineItem({ obj, hu, selected, showHandles, onPointerDown, onHandleDown }: ItemProps) {
  const style = obj.lineStyle ?? 'pass'
  const w = 0.24 * hu * obj.size * (obj.strokeW ?? 1)
  const free = style === 'free'
  const head = style !== 'line' && !(free && obj.head === false)
  const pts = sample(obj)
  const total = pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0)
  // Pfeilspitze: Richtung = Richtung der Kurve ganz am Ende (Tangente),
  // die Linie endet genau am Fuß der Spitze – so sitzt sie auch bei Bögen sauber.
  const headLen = 1.15 * hu * obj.size
  const p0 = obj.points![0], p1 = obj.points![obj.points!.length - 1]
  let tx: number, ty: number
  if (free) {
    // Richtung am Ende: Punkt etwas weiter hinten auf der Linie suchen
    let j = pts.length - 2
    while (j > 0 && Math.hypot(pts[j].x - p1.x, pts[j].y - p1.y) < headLen * 0.8) j--
    tx = p1.x - pts[Math.max(0, j)].x; ty = p1.y - pts[Math.max(0, j)].y
  } else {
    const c = obj.ctrl ?? { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }
    tx = p1.x - c.x; ty = p1.y - c.y
  }
  if (Math.hypot(tx, ty) < 1e-6) { tx = p1.x - p0.x; ty = p1.y - p0.y }
  const tl = Math.hypot(tx, ty) || 1
  const ux = tx / tl, uy = ty / tl
  const end = pts[pts.length - 1]
  const baseC = { x: end.x - ux * headLen, y: end.y - uy * headLen }
  let body = pts
  if (head && total > headLen * 1.2) {
    let cut = pts.length - 1
    while (cut > 1 && Math.hypot(pts[cut].x - end.x, pts[cut].y - end.y) < headLen) cut--
    body = [...pts.slice(0, cut + 1), baseC]
  }
  const hw = 0.5 * headLen
  const headPts = [
    end,
    { x: baseC.x - uy * hw, y: baseC.y + ux * hw },
    { x: baseC.x + uy * hw, y: baseC.y - ux * hw },
  ]

  let strokes: string[] = [toPath(body)]
  if (style === 'dribble') {
    const amp = 0.42 * hu * obj.size, wave = 2.1 * hu * obj.size
    const bodyLen = Math.max(0.001, total - headLen)
    const straight = Math.min(1.2 * hu, bodyLen * 0.3)
    strokes = [toPath(offsetPath(body, (_, dist) => (dist < bodyLen - straight ? Math.sin((dist / wave) * Math.PI * 2) * amp : 0)))]
  } else if (style === 'shot') {
    const g = 0.22 * hu * obj.size
    strokes = [toPath(offsetPath(body, () => g)), toPath(offsetPath(body, () => -g))]
  }
  const ds = obj.dash ?? (style === 'run' ? 'dashed' : 'solid')
  const dsc = Math.max(1, (obj.strokeW ?? 1) * 0.8)
  const dash = ds === 'dashed' ? `${0.75 * hu * dsc} ${0.5 * hu * dsc}` : ds === 'dotted' ? `0.001 ${w * 2.2}` : undefined

  return (
    <g>
      <g onPointerDown={(e) => onPointerDown(e, obj)} style={{ cursor: 'grab' }}>
        {/* breiter, unsichtbarer Streifen zum leichteren Antippen */}
        <path d={toPath(pts)} fill="none" stroke="transparent" strokeWidth={1.8 * hu} strokeLinecap="round" />
        {selected && <path d={toPath(pts)} fill="none" stroke={AMBER} strokeOpacity={0.45} strokeWidth={w + 0.5 * hu} strokeLinecap="round" />}
        {strokes.map((d, i) => (
          <path key={i} d={d} fill="none" stroke={obj.color} strokeWidth={style === 'shot' ? w * 0.8 : w} strokeDasharray={dash} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {head && <polygon points={headPts.map((p) => `${p.x},${p.y}`).join(' ')} fill={obj.color} stroke={obj.color} strokeWidth={w * 0.4} strokeLinejoin="round" />}
      </g>
      {selected && showHandles && onHandleDown && !free && (
        <>
          <Handle at={obj.points![0]} hu={hu} onDown={(e) => onHandleDown(e, obj, 'p0')} />
          <Handle at={obj.points![1]} hu={hu} onDown={(e) => onHandleDown(e, obj, 'p1')} />
          <Handle at={curveMid(obj)} hu={hu} onDown={(e) => onHandleDown(e, obj, 'mid')} bend />
        </>
      )}
    </g>
  )
}

// ---------------------------------------------------------------------------
// Zonen
// ---------------------------------------------------------------------------
function smoothClosed(pts: Pt[]): string {
  if (pts.length < 3) return toPath(pts)
  const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
  let d = `M${mid(pts[pts.length - 1], pts[0]).x} ${mid(pts[pts.length - 1], pts[0]).y}`
  pts.forEach((p, i) => { const m = mid(p, pts[(i + 1) % pts.length]); d += ` Q${p.x} ${p.y} ${m.x} ${m.y}` })
  return d + 'Z'
}

function ZoneItem({ obj, hu, selected, showHandles, onPointerDown, onHandleDown }: ItemProps) {
  const [p0, p1] = obj.points!
  const x = Math.min(p0.x, p1.x), y = Math.min(p0.y, p1.y)
  const w = Math.abs(p1.x - p0.x), h = Math.abs(p1.y - p0.y)
  const sw = 0.16 * hu * (obj.strokeW ?? 1)
  const common = {
    fill: obj.color, fillOpacity: obj.opacity ?? 0.25,
    stroke: obj.border === 'none' ? 'none' : obj.color, strokeWidth: sw, strokeOpacity: 0.95,
    strokeDasharray: obj.border === 'dashed' ? `${0.7 * hu} ${0.45 * hu}` : undefined,
    strokeLinejoin: 'round' as const,
  }
  const shape = obj.zoneShape === 'ellipse'
    ? <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} {...common} />
    : obj.zoneShape === 'free'
      ? <path d={smoothClosed(obj.points!)} {...common} />
      : <rect x={x} y={y} width={w} height={h} rx={obj.corner === 'square' ? 0 : obj.corner === 'round' ? Math.min(w, h) * 0.3 : 0.6 * hu} {...common} />
  return (
    <g>
      <g onPointerDown={(e) => onPointerDown(e, obj)} style={{ cursor: 'grab' }}>
        {shape}
        {selected && (obj.zoneShape === 'free'
          ? <path d={smoothClosed(obj.points!)} fill="none" stroke={AMBER} strokeWidth={sw * 1.4} />
          : <rect x={x} y={y} width={w} height={h} fill="none" stroke={AMBER} strokeWidth={sw} strokeDasharray={`${0.4 * hu} ${0.3 * hu}`} />)}
      </g>
      {selected && showHandles && onHandleDown && obj.zoneShape !== 'free' && (
        <>
          <Handle at={p0} hu={hu} onDown={(e) => onHandleDown(e, obj, 'p0')} />
          <Handle at={p1} hu={hu} onDown={(e) => onHandleDown(e, obj, 'p1')} />
          <Handle at={{ x: p0.x, y: p1.y }} hu={hu} onDown={(e) => onHandleDown(e, obj, 'c01')} />
          <Handle at={{ x: p1.x, y: p0.y }} hu={hu} onDown={(e) => onHandleDown(e, obj, 'c10')} />
        </>
      )}
    </g>
  )
}

function Handle({ at, hu, onDown, bend }: { at: Pt; hu: number; onDown: (e: PointerEvent) => void; bend?: boolean }) {
  // Feiner Ring mit offener Mitte: man sieht genau, wo der Punkt sitzt
  return (
    <g onPointerDown={onDown} style={{ cursor: 'grab' }}>
      <circle cx={at.x} cy={at.y} r={1.1 * hu} fill="transparent" />
      <circle cx={at.x} cy={at.y} r={0.34 * hu} fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth={0.16 * hu} />
      <circle cx={at.x} cy={at.y} r={0.34 * hu} fill="none" stroke={bend ? AMBER : '#fff'} strokeWidth={0.09 * hu} />
      <circle cx={at.x} cy={at.y} r={0.07 * hu} fill={bend ? AMBER : '#fff'} stroke="rgba(0,0,0,0.4)" strokeWidth={0.03 * hu} />
    </g>
  )
}
