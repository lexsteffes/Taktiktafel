// Export-Ausschnitt: Rahmen auf dem Bild ziehen, verschieben und an den Ecken anpassen.
// Gespeichert wird er als Anteil des Bildes (0–1) in der Grafik.
import { useRef, type PointerEvent as RPointerEvent } from 'react'
import type { Crop } from '../model'

type Box = { x: number; y: number; w: number; h: number }
type Mode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'new'
const MIN = 0.06
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const isFull = (c: Crop) => c.x <= 0.005 && c.y <= 0.005 && c.w >= 0.99 && c.h >= 0.99

function toFrac(e: RPointerEvent<SVGSVGElement>) {
  const svg = e.currentTarget
  const ctm = svg.getScreenCTM()
  const vb = svg.viewBox.baseVal
  if (!ctm) return { x: 0, y: 0 }
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
  return { x: clamp((p.x - vb.x) / vb.width, 0, 1), y: clamp((p.y - vb.y) / vb.height, 0, 1) }
}

/** Ereignisse für das SVG im Ausschnitt-Modus */
// square = Rahmen bleibt im Seitenverhältnis des Bildes (Breite = Höhe als Anteil)
export function useCropDrag(crop: Crop, setCrop: (c: Crop) => void, square = false) {
  const drag = useRef<null | { mode: Mode; sx: number; sy: number; start: Crop; prev: Crop }>(null)
  return {
    onPointerDown: (e: RPointerEvent<SVGSVGElement>) => {
      e.preventDefault() // keine Textmarkierung beim Ziehen
      const p = toFrac(e)
      const mode = ((e.target as Element).getAttribute('data-crop') as Mode | null) ?? 'new'
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { mode, sx: p.x, sy: p.y, start: mode === 'new' ? { x: p.x, y: p.y, w: 0, h: 0 } : crop, prev: crop }
    },
    onPointerMove: (e: RPointerEvent<SVGSVGElement>) => {
      const d = drag.current
      if (!d) return
      const p = toFrac(e)
      const dx = p.x - d.sx, dy = p.y - d.sy, s = d.start
      if (d.mode === 'move') { setCrop({ ...s, x: clamp(s.x + dx, 0, 1 - s.w), y: clamp(s.y + dy, 0, 1 - s.h) }); return }
      if (square) {
        // fester Eckpunkt gegenüber; Größe = größere der beiden Richtungen, im Bild begrenzt
        const ax = d.mode === 'new' ? d.sx : d.mode.includes('w') ? s.x + s.w : s.x
        const ay = d.mode === 'new' ? d.sy : d.mode.includes('n') ? s.y + s.h : s.y
        const sx = p.x >= ax ? 1 : -1, sy = p.y >= ay ? 1 : -1
        const room = Math.min(sx > 0 ? 1 - ax : ax, sy > 0 ? 1 - ay : ay)
        const size = clamp(Math.max(Math.abs(p.x - ax), Math.abs(p.y - ay)), d.mode === 'new' ? 0 : MIN, room)
        setCrop({ x: sx > 0 ? ax : ax - size, y: sy > 0 ? ay : ay - size, w: size, h: size })
        return
      }
      let l = s.x, t = s.y, r = s.x + s.w, b = s.y + s.h
      if (d.mode === 'new') { l = Math.min(d.sx, p.x); r = Math.max(d.sx, p.x); t = Math.min(d.sy, p.y); b = Math.max(d.sy, p.y) }
      else {
        if (d.mode.includes('w')) l = clamp(l + dx, 0, r - MIN)
        if (d.mode.includes('e')) r = clamp(r + dx, l + MIN, 1)
        if (d.mode.includes('n')) t = clamp(t + dy, 0, b - MIN)
        if (d.mode.includes('s')) b = clamp(b + dy, t + MIN, 1)
      }
      setCrop({ x: l, y: t, w: r - l, h: b - t })
    },
    onPointerUp: () => {
      const d = drag.current
      drag.current = null
      // nur angetippt statt gezogen: alten Rahmen behalten
      if (d?.mode === 'new' && (crop.w < MIN || crop.h < MIN)) setCrop(d.prev.w >= MIN ? d.prev : square ? { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } : { x: 0.1, y: 0.1, w: 0.8, h: 0.8 })
    },
  }
}

/** Zeichnung über dem Bild: abgedunkelter Rand, Rahmen und Ecken (editing) oder nur gestrichelter Rahmen */
export function CropLayer({ box, u, crop, editing }: { box: Box; u: number; crop: Crop; editing: boolean }) {
  const x = box.x + crop.x * box.w, y = box.y + crop.y * box.h, w = crop.w * box.w, h = crop.h * box.h
  if (!editing) {
    return (
      <g pointerEvents="none">
        <rect x={x} y={y} width={w} height={h} fill="none" stroke="#000" strokeOpacity={0.35} strokeWidth={u * 0.16} />
        <rect x={x} y={y} width={w} height={h} fill="none" stroke="#fff" strokeWidth={u * 0.1} strokeDasharray={`${u * 0.6} ${u * 0.4}`} />
      </g>
    )
  }
  const r = u * 0.55
  const corners: [Exclude<Mode, 'move' | 'new'>, number, number][] = [['nw', x, y], ['ne', x + w, y], ['sw', x, y + h], ['se', x + w, y + h]]
  return (
    <g>
      {/* fängt alle Berührungen ab, damit im Ausschnitt-Modus nichts auf dem Feld verschoben wird */}
      <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="transparent" style={{ cursor: 'crosshair' }} />
      <path d={`M${box.x} ${box.y}h${box.w}v${box.h}h${-box.w}z M${x} ${y}v${h}h${w}v${-h}z`} fill="rgba(10,16,12,0.55)" fillRule="evenodd" pointerEvents="none" />
      <rect x={x} y={y} width={w} height={h} fill="transparent" stroke="#fff" strokeWidth={u * 0.12} data-crop="move" style={{ cursor: 'move' }} />
      {[1, 2].map((i) => (
        <g key={i} stroke="#fff" strokeOpacity={0.35} strokeWidth={u * 0.05} pointerEvents="none">
          <line x1={x + (w * i) / 3} y1={y} x2={x + (w * i) / 3} y2={y + h} />
          <line x1={x} y1={y + (h * i) / 3} x2={x + w} y2={y + (h * i) / 3} />
        </g>
      ))}
      {corners.map(([m, cx, cy]) => (
        <g key={m}>
          <circle cx={cx} cy={cy} r={r * 1.8} fill="transparent" data-crop={m} style={{ cursor: m === 'nw' || m === 'se' ? 'nwse-resize' : 'nesw-resize' }} />
          <circle cx={cx} cy={cy} r={r} fill="#fff" stroke="#FFB020" strokeWidth={u * 0.14} pointerEvents="none" />
        </g>
      ))}
    </g>
  )
}
