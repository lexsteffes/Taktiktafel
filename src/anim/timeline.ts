// Animationen: Eine Grafik kann mehrere "Schritte" haben (wie beim Daumenkino).
//
// So ist es gespeichert:
//  - doc.objects  = WIE etwas aussieht (Farbe, Nummer, Form, Größe …) – gilt für alle Schritte
//  - doc.steps[i] = WO es in Schritt i steht (Position, Drehung, Pfeilpunkte, sichtbar ja/nein)
//
// Beim Abspielen wird zwischen zwei Schritten weich übergeblendet. Gibt es im
// Schritt einen Pfeil, der bei einer Spielerin startet und dort endet, wo sie im
// nächsten Schritt steht, läuft sie genau entlang dieses Pfeils (auch gebogen).

import { newId, type BoardDoc, type BoardObject, type Pt } from '../model'

export interface Geom {
  x: number; y: number; rotation: number
  points?: Pt[]; ctrl?: Pt | null
  hidden?: boolean
  // Laufweg vom vorigen Schritt hierher: Biegung als Versatz des Biegepunkts von der Mitte der Strecke
  path?: Pt
}
export interface Step { id: string; dur: number; o: Record<string, Geom> }

export const DEFAULT_DUR = 1.5 // Sekunden für die Bewegung zum nächsten Schritt
export const HOLD = 0.4        // kurze Pause auf jedem Schritt

const geomOf = (o: BoardObject): Geom => ({ x: o.x, y: o.y, rotation: o.rotation, points: o.points, ctrl: o.ctrl, hidden: o.hidden, ...(o.path ? { path: o.path } : {}) })
const isDrawing = (o: BoardObject) => o.kind === 'line' || o.kind === 'zone'

export function stepCount(doc: BoardDoc) { return doc.steps?.length ?? 0 }

// Die Objekte so, wie sie in Schritt k aussehen
export function viewObjects(doc: BoardDoc, k: number): BoardObject[] {
  const st = doc.steps?.[Math.min(k, (doc.steps?.length ?? 1) - 1)]
  if (!st) return doc.objects
  return doc.objects.map((o) => ({ ...o, ...(st.o[o.id] ?? {}) }))
}

// Eine Änderung im Editor (in Schritt k) zurück ins gespeicherte Format bringen
export function applyEdit(doc: BoardDoc, k: number, objs: BoardObject[]): BoardDoc {
  if (!doc.steps?.length) return { ...doc, objects: objs }
  const base = new Map(doc.objects.map((o) => [o.id, o]))
  const objects = objs.map((o) => {
    const b = base.get(o.id)
    const { x, y, rotation, points, ctrl, hidden, path, ...look } = o
    void x; void y; void rotation; void points; void ctrl; void hidden; void path
    return b ? { ...b, ...look } : { ...o, hidden: undefined }
  })
  const steps = doc.steps.map((s, i) => {
    const o: Record<string, Geom> = {}
    for (const obj of objs) {
      if (i === k) o[obj.id] = geomOf(obj)
      else if (s.o[obj.id]) o[obj.id] = s.o[obj.id]
      // neu hinzugefügt: Spielsteine erscheinen in allen Schritten, Pfeile/Zonen nur in diesem
      else o[obj.id] = { ...geomOf(obj), hidden: isDrawing(obj) ? true : obj.hidden }
    }
    return { ...s, o }
  })
  return { ...doc, objects, steps }
}

// Neuen Schritt nach Schritt k einfügen. Spielerinnen, von denen ein Laufweg oder
// Dribbling ausgeht, stehen im neuen Schritt automatisch am Ende ihres Pfeils.
export function addStep(doc: BoardDoc, k: number): { doc: BoardDoc; index: number } {
  let d = doc
  if (!d.steps?.length) {
    d = { ...d, steps: [{ id: newId(), dur: DEFAULT_DUR, o: Object.fromEntries(d.objects.map((o) => [o.id, geomOf(o)])) }] }
    k = 0
  }
  const cur = viewObjects(d, k)
  const next: Record<string, Geom> = {}
  for (const o of cur) { const { path, ...g } = geomOf(o); void path; next[o.id] = { ...g, hidden: o.kind === 'line' ? true : o.hidden } }
  const moved = new Set<string>()
  for (const line of cur) {
    if (line.kind !== 'line' || line.hidden || !line.points) continue
    if (line.lineStyle !== 'run' && line.lineStyle !== 'dribble' && line.lineStyle !== 'free') continue
    const p0 = line.points[0], p1 = line.points[line.points.length - 1]
    let best: BoardObject | null = null, bestD = 2.5
    for (const o of cur) {
      if (o.kind !== 'player' || o.hidden || moved.has(o.id)) continue
      const dd = Math.hypot(o.x - p0.x, o.y - p0.y)
      if (dd < bestD) { best = o; bestD = dd }
    }
    if (best) { next[best.id] = { ...next[best.id], x: p1.x, y: p1.y }; moved.add(best.id) }
  }
  const steps = [...d.steps!]
  steps.splice(k + 1, 0, { id: newId(), dur: DEFAULT_DUR, o: next })
  return { doc: { ...d, steps }, index: k + 1 }
}

export function deleteStep(doc: BoardDoc, k: number): BoardDoc {
  if (!doc.steps || doc.steps.length <= 1) return doc
  const steps = doc.steps.filter((_, i) => i !== k)
  if (steps.length === 1) {
    // nur noch ein Schritt übrig: wieder eine normale Grafik
    return { ...doc, objects: viewObjects({ ...doc, steps }, 0), steps: undefined }
  }
  return { ...doc, steps }
}

export function setStepDur(doc: BoardDoc, k: number, dur: number): BoardDoc {
  if (!doc.steps) return doc
  return { ...doc, steps: doc.steps.map((s, i) => (i === k ? { ...s, dur } : s)) }
}

// ---------------------------------------------------------------------------
// Abspielen
// ---------------------------------------------------------------------------
export function totalDuration(doc: BoardDoc, speed = 1): number {
  const s = doc.steps ?? []
  if (s.length < 2) return 0
  let t = HOLD
  for (let i = 1; i < s.length; i++) t += s[i].dur / speed + HOLD
  return t
}

// Wo stehen wir zur Zeit t? -> Schritt i und Fortschritt u (0..1) zum nächsten
export function locate(doc: BoardDoc, t: number, speed = 1): { i: number; u: number } {
  const s = doc.steps ?? []
  let acc = 0
  for (let i = 0; i < s.length - 1; i++) {
    if (t < acc + HOLD) return { i, u: 0 }
    acc += HOLD
    const d = s[i + 1].dur / speed
    if (t < acc + d) return { i, u: (t - acc) / d }
    acc += d
  }
  return { i: Math.max(0, s.length - 1), u: 0 }
}

const ease = (u: number) => u * u * (3 - 2 * u)

function bez(p0: Pt, c: Pt, p1: Pt, t: number): Pt {
  const a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, d = t * t
  return { x: a * p0.x + b * c.x + d * p1.x, y: a * p0.y + b * c.y + d * p1.y }
}

// Punkt bei Anteil u der Weglänge entlang einer Kurve (gleichmäßiges Tempo)
function alongCurve(p0: Pt, c: Pt, p1: Pt, u: number): Pt {
  const n = 48
  const pts = Array.from({ length: n + 1 }, (_, i) => bez(p0, c, p1, i / n))
  const len: number[] = [0]
  for (let i = 1; i <= n; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y))
  const target = u * len[n]
  let i = 1
  while (i < n && len[i] < target) i++
  const seg = len[i] - len[i - 1] || 1
  const f = (target - len[i - 1]) / seg
  return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * f }
}

// Alle Objekte zur Zeit t – mit "fade" (Deckkraft) für Ein-/Ausblenden
export function frameAt(doc: BoardDoc, t: number, speed = 1): BoardObject[] {
  const s = doc.steps ?? []
  if (s.length < 2) return viewObjects(doc, 0)
  const { i, u: raw } = locate(doc, t, speed)
  const A = viewObjects(doc, i)
  if (raw <= 0 || i >= s.length - 1) return A.filter((o) => !o.hidden)
  const B = new Map(viewObjects(doc, i + 1).map((o) => [o.id, o]))
  const u = ease(raw)
  const lines = A.filter((o) => o.kind === 'line' && !o.hidden && o.points && o.lineStyle !== 'line')

  const out: BoardObject[] = []
  for (const a of A) {
    const b = B.get(a.id) ?? a
    if (a.hidden && b.hidden) continue
    let fade = 1
    if (a.hidden && !b.hidden) fade = Math.min(1, raw / 0.3)
    if (!a.hidden && b.hidden) fade = Math.min(1, (1 - raw) / 0.3)

    if (a.kind === 'line' || a.kind === 'zone') {
      const pts = a.points && b.points && a.points.length === b.points.length
        ? a.points.map((p, j) => ({ x: p.x + (b.points![j].x - p.x) * u, y: p.y + (b.points![j].y - p.y) * u }))
        : a.points
      out.push({ ...a, points: pts, fade })
      continue
    }

    const A0 = { x: a.x, y: a.y }, B0 = { x: b.x, y: b.y }
    let pos: Pt = { x: A0.x + (B0.x - A0.x) * u, y: A0.y + (B0.y - A0.y) * u }
    if (b.path && Math.hypot(B0.x - A0.x, B0.y - A0.y) > 0.3) {
      // selbst gebogener Laufweg
      pos = alongCurve(A0, { x: (A0.x + B0.x) / 2 + b.path.x, y: (A0.y + B0.y) / 2 + b.path.y }, B0, u)
    } else if (Math.hypot(B0.x - A0.x, B0.y - A0.y) > 0.3) {
      // Passt ein Pfeil zu dieser Bewegung? Dann entlang des Pfeils laufen.
      let best: BoardObject | null = null, bestScore = 6
      for (const l of lines) {
        const p0 = l.points![0], p1 = l.points![l.points!.length - 1]
        const score = Math.hypot(p0.x - A0.x, p0.y - A0.y) + Math.hypot(p1.x - B0.x, p1.y - B0.y)
        if (Math.hypot(p0.x - A0.x, p0.y - A0.y) < 3 && Math.hypot(p1.x - B0.x, p1.y - B0.y) < 3 && score < bestScore) { best = l; bestScore = score }
      }
      if (best && best.lineStyle === 'free') {
        // Freihand: genau der gezeichneten Spur folgen (nach Strecke), verschoben um die Abweichung am Anfang/Ende
        const P = best.points!, q0 = P[0], q1 = P[P.length - 1]
        const d: number[] = [0]
        for (let j = 1; j < P.length; j++) d.push(d[j - 1] + Math.hypot(P[j].x - P[j - 1].x, P[j].y - P[j - 1].y))
        const target = d[d.length - 1] * u
        let j = 1
        while (j < P.length - 1 && d[j] < target) j++
        const f = d[j] > d[j - 1] ? (target - d[j - 1]) / (d[j] - d[j - 1]) : 0
        const on = { x: P[j - 1].x + (P[j].x - P[j - 1].x) * f, y: P[j - 1].y + (P[j].y - P[j - 1].y) * f }
        const o0 = { x: A0.x - q0.x, y: A0.y - q0.y }, o1 = { x: B0.x - q1.x, y: B0.y - q1.y }
        pos = { x: on.x + o0.x + (o1.x - o0.x) * u, y: on.y + o0.y + (o1.y - o0.y) * u }
      } else if (best) {
        const [p0, p1] = best.points!
        const c = best.ctrl ?? { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }
        const off = { x: (A0.x - p0.x + B0.x - p1.x) / 2, y: (A0.y - p0.y + B0.y - p1.y) / 2 }
        pos = alongCurve(A0, { x: c.x + off.x, y: c.y + off.y }, B0, u)
      }
    }
    let dr = ((b.rotation - a.rotation + 540) % 360) - 180
    if (!Number.isFinite(dr)) dr = 0
    out.push({ ...a, x: pos.x, y: pos.y, rotation: a.rotation + dr * u, fade })
  }
  return out
}

// Sichtbarkeit über mehrere Schritte auf einmal festlegen
export type VisMode = 'only' | 'from' | 'all' | 'until'
export function setVisibility(doc: BoardDoc, ids: string[], k: number, mode: VisMode): BoardDoc {
  if (!doc.steps) return doc
  const steps = doc.steps.map((s, i) => {
    const visible = mode === 'only' ? i === k : mode === 'from' ? i >= k : mode === 'until' ? i <= k : true
    const o = { ...s.o }
    for (const id of ids) if (o[id]) o[id] = { ...o[id], hidden: !visible }
    return { ...s, o }
  })
  return { ...doc, steps }
}

// Alle Schritte löschen, nur die Ausgangsgrafik (Schritt 1) behalten.
// Was in Schritt 1 ausgeblendet war (z. B. später gezeichnete Pfeile), fällt weg.
export function resetToFirst(doc: BoardDoc): BoardDoc {
  if (!doc.steps?.length) return doc
  const objects = viewObjects(doc, 0).filter((o) => !o.hidden).map((o) => ({ ...o, hidden: undefined }))
  return { ...doc, objects, steps: undefined }
}
