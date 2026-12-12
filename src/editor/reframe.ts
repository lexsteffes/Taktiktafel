// Spielrichtung wechseln, ohne dass sich das Bild ändert: Das Feld dreht sich
// unter den Spielerinnen, Spielerinnen/Pfeile/Zonen bleiben auf dem Bild an derselben
// Stelle und gleich groß. Das Feld wird dabei kleiner oder größer (Zoom wird zurückgesetzt).
import { frameOf, type Direction } from '../pitch/Pitch'
import type { BoardDoc, BoardObject, Pt } from '../model'
import type { Geom } from '../anim/timeline'

type M = number[]
const fwd = (m: M, p: Pt): Pt => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] })
function inv(m: M, q: Pt): Pt {
  const det = m[0] * m[3] - m[1] * m[2]
  const x = q.x - m[4], y = q.y - m[5]
  return { x: (m[3] * x - m[2] * y) / det, y: (-m[1] * x + m[0] * y) / det }
}
const REAL = new Set(['goal', 'minigoal', 'ladder'])

export function reframe(doc: BoardDoc, direction: Direction): BoardDoc {
  if (direction === doc.direction) return doc
  const A = frameOf(doc.view, doc.orientation, doc.direction, doc.zoom, doc.pan)
  const B = frameOf(doc.view, doc.orientation, direction)
  const s = B.box.w / A.box.w // Meter pro Bildbreite: neu / alt
  const map = (p: Pt): Pt => {
    const q = fwd(A.m, p)
    return inv(B.m, { x: B.box.x + (q.x - A.box.x) * s, y: B.box.y + (q.y - A.box.y) * s })
  }
  // Echte Gegenstände (Tore, Leiter) drehen sich mit dem Feld – gegensteuern
  const turn = B.counter - A.counter
  const real = new Set(doc.objects.filter((o) => REAL.has(o.kind)).map((o) => o.id))
  const geom = <G extends Partial<Geom> & { x: number; y: number; rotation: number }>(g: G, isReal: boolean): G => ({
    ...g,
    ...map(g),
    rotation: isReal ? g.rotation + turn : g.rotation,
    ...(g.points ? { points: g.points.map(map) } : {}),
    ...(g.ctrl ? { ctrl: map(g.ctrl) } : {}),
  })
  const objects: BoardObject[] = doc.objects.map((o) => ({ ...geom(o, REAL.has(o.kind)), ...(REAL.has(o.kind) ? { size: o.size * s } : {}) }))
  const steps = doc.steps?.map((st) => ({
    ...st, o: Object.fromEntries(Object.entries(st.o).map(([id, g]) => [id, geom(g, real.has(id))])),
  }))
  return {
    ...doc, direction, objects, ...(steps ? { steps } : {}),
    zoom: undefined, pan: undefined,
    // Spielsteine sind in Metern groß -> mitskalieren, damit sie am Bildschirm gleich groß bleiben
    globalSize: Math.round(doc.globalSize * s * 1000) / 1000,
  }
}
