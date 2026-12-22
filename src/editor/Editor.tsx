// Editor einer Grafik: links Werkzeuge, Mitte Spielfeld, rechts Einstellungen.
// Jede Änderung wird automatisch gespeichert (erst auf dem Gerät, dann in der Cloud).

import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { Pitch, LOOKS, bestDirection, frameOf, type Direction, type LookId, type Orientation } from '../pitch/Pitch'
import { wingViewport, type ViewId, type WingId } from '../pitch/geometry'
import { t, type Lang, type TextKey } from '../i18n'
import { BoardItem, type HandleKind } from '../board/Objects'
import { Jersey, KIT_PATTERNS } from '../board/Jersey'
import { useHistory } from '../board/useHistory'
import { DEFAULT_KITS, textOn, type Crop, type KitId } from '../model'
import { CropLayer, isFull, useCropDrag } from './crop'
import { db, saveRole, type PlaybookRow, type PlayerRow, type RoleRow, type TeamRow } from '../data/db'
import { scheduleSync } from '../data/sync'
import { kitColors } from '../team/TeamPage'
import { useLive } from '../data/useLive'
import { makeRoster, resolve } from '../data/roster'
import { addStep, applyEdit, deleteStep, frameAt, resetToFirst, setStepDur, setVisibility, totalDuration, viewObjects, type VisMode } from '../anim/timeline'
import { canCopyImage, canExportVideo, canShareFile, copyImage, downloadFile, exportGIF, exportImage, getQuality, setQuality, type Quality, exportVideo, shareFile, type ExportResult } from '../export/exporter'
import {
  COLORS, DEFAULT_COLOR, centerOf, isRotatable, makeDrawing, makeObject, moveObj, newId,
  type BoardDoc, type BoardObject, type DrawTool, type LineStyle, type ObjKind, type PlaceTool, type Pt, type Shape, type ZoneShape,
} from '../model'

const VIEWS: ViewId[] = ['full', 'half', 'third', 'box', 'wing', 'free']
const WINGS: WingId[] = ['al', 'ar', 'dl', 'dr']
const LOOK_IDS = Object.keys(LOOKS) as LookId[]
const MATERIAL: ObjKind[] = ['cone', 'disc', 'pole', 'dummy', 'hurdle', 'ring', 'ladder', 'goal', 'minigoal']
const LINE_STYLES: LineStyle[] = ['run', 'pass', 'dribble', 'shot', 'line']
const ZONE_SHAPES: ZoneShape[] = ['rect', 'ellipse', 'free']
const SHAPES: Shape[] = ['circle', 'triangle', 'shirt', 'photo', 'vision']
const DIRECTIONS: [Direction, string][] = [['up', '↑'], ['right', '→'], ['down', '↓'], ['left', '←']]
const TOKEN_METERS = 1.0 // Grundgröße der Spielsteine in Metern (Radius ≈ 1,3 m)

type Tool = 'select' | PlaceTool | DrawTool
type Flyout = null | 'material' | 'lines' | 'zones'

// Foto verkleinern (damit es schnell speichert und synchronisiert)
function shrinkImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const s = 160, c = document.createElement('canvas')
      c.width = s; c.height = s
      const min = Math.min(img.width, img.height)
      c.getContext('2d')!.drawImage(img, (img.width - min) / 2, (img.height - min) / 2, min, min, 0, 0, s, s)
      resolve(c.toDataURL('image/jpeg', 0.82))
    }
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })
}

interface EditorProps {
  initial: BoardDoc
  title: string
  lang: Lang
  setLang: (l: Lang) => void
  onBack: () => void
  onSave: (doc: BoardDoc) => void
  onRename: (title: string) => void
  syncBadge: React.ReactNode
}

export function Editor({ initial, title, lang, setLang, onBack, onSave, onRename, syncBadge }: EditorProps) {
  // „Passend“ gibt es nicht mehr: solche Grafiken als Quer öffnen
  const { doc, latest, commit, preview, undo, redo, canUndo, canRedo } = useHistory<BoardDoc>(
    initial.orientation === 'fit' ? { ...initial, orientation: 'landscape', direction: initial.view === 'custom' ? initial.direction : bestDirection(initial.view, 'landscape') } : initial)
  const [tool, setTool] = useState<Tool>('select')
  const [selected, setSelected] = useState<string[]>([])
  const [multi, setMulti] = useState(false)
  const [tab, setTab] = useState<'selection' | 'field'>('selection')
  // Seitenleiste rechts: klappt automatisch auf, sobald etwas ausgewählt wird
  const [panelOpen, setPanelOpen] = useState(() => !window.matchMedia('(max-width: 1400px)').matches && localStorage.getItem('taktiktafel.panel') !== 'zu')
  useEffect(() => { try { localStorage.setItem('taktiktafel.panel', panelOpen ? 'auf' : 'zu') } catch { /* egal */ } }, [panelOpen])
  const [flyout, setFlyout] = useState<Flyout>(null)
  // Animation: welcher Schritt gerade bearbeitet wird, und ob gerade abgespielt wird
  const [step, setStepState] = useState(0)
  const stepRef = useRef(0)
  const setStep = (k: number) => { stepRef.current = k; setStepState(k) }
  const [playing, setPlaying] = useState(false)
  const [playT, setPlayT] = useState(0)
  const [exportMenu, setExportMenu] = useState(false)
  const [quality, setQ] = useState<Quality>(getQuality)
  const [exporting, setExporting] = useState<null | { label: string; p: number; result?: ExportResult; error?: string }>(null)
  const objsOf = (d: BoardDoc) => viewObjects(d, stepRef.current)
  // Kader & Playbooks (live aus der lokalen Datenbank)
  const squad = useLive(() => db.players.toArray().then((a) => a.filter((p) => !p.deleted && !p.archived).sort((a, b) => (a.number ?? 999) - (b.number ?? 999))), [], [] as PlayerRow[])
  const allRoles = useLive(() => db.roles.toArray().then((a) => a.filter((r) => !r.deleted).sort((a, b) => a.sort - b.sort)), [], [] as RoleRow[])
  const books = useLive(() => db.playbooks.toArray().then((a) => a.filter((b) => !b.deleted)), [], [] as PlaybookRow[])
  const roster = useMemo(() => makeRoster(squad, allRoles), [squad, allRoles])
  const teams = useLive(() => db.teams.toArray(), [], [] as TeamRow[])
  // Trikotsatz der Mannschaft, zu der das Playbook dieser Grafik gehört
  const kitFor = (d: BoardDoc) => {
    const book = books.find((b) => b.id === d.playbookId)
    const team = teams.find((x) => x.id === book?.team_id)
    const id: KitId = d.kit ?? 'home'
    return { ...DEFAULT_KITS[id], ...(team?.kits?.[id] ?? {}) }
  }
  const rf = (o: BoardObject) => resolve(o, roster)
  // Kurzer Hinweis (verschwindet nach 2,5 s, damit er nichts auf dem Feld verdeckt)
  const [toast, setToast] = useState<string | null>(null)
  const [copyMsg, setCopyMsg] = useState<string | null>(null)
  const [marquee, setMarquee] = useState<null | { x0: number; y0: number; x1: number; y1: number }>(null)
  // Zuletzt eingestellte Größe je Objektart – neue Objekte übernehmen sie
  const [lastSize, setLastSize] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem('taktiktafel.groessen') || '{}') } catch { return {} }
  })
  useEffect(() => { try { localStorage.setItem('taktiktafel.groessen', JSON.stringify(lastSize)) } catch { /* egal */ } }, [lastSize])
  // Zuletzt gewählte Farbe je Werkzeug (Team A, Hütchen, Pfeil …)
  const [lastColor, setLastColor] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem('taktiktafel.farben') || '{}') } catch { return {} }
  })
  useEffect(() => { try { localStorage.setItem('taktiktafel.farben', JSON.stringify(lastColor)) } catch { /* egal */ } }, [lastColor])
  const colorOf = (key: string) => lastColor[key] ?? DEFAULT_COLOR[key]
  const setColor = (c: string, live = false) => {
    const fn = (o: BoardObject) => ({ ...o, color: c })
    if (live) slider.live(fn); else update(fn)
    const next = { ...lastColor }
    objsOf(latest.current).filter((o) => selected.includes(o.id)).forEach((o) => { next[o.src ?? o.kind] = c })
    setLastColor(next)
  }
  // Zuletzt gewählte Form und Trikotmuster je Werkzeug (Team A als Dreieck bleibt Dreieck)
  const [lastLook, setLastLook] = useState<Record<string, Partial<BoardObject>>>(() => {
    try { return JSON.parse(localStorage.getItem('taktiktafel.form') || '{}') } catch { return {} }
  })
  useEffect(() => { try { localStorage.setItem('taktiktafel.form', JSON.stringify(lastLook)) } catch { /* egal */ } }, [lastLook])
  const rememberLook = (patch: (o: BoardObject) => Partial<BoardObject>) => {
    const next = { ...lastLook }
    objsOf(latest.current).filter((o) => selected.includes(o.id) && o.kind === 'player').forEach((o) => { const k = o.src ?? o.kind; next[k] = { ...next[k], ...patch(o) } })
    setLastLook(next)
  }
  // Zuletzt eingestellte Drehung je Werkzeug (z. B. Dummys stehen gleich wie der letzte)
  const [lastRot, setLastRot] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem('taktiktafel.drehung') || '{}') } catch { return {} }
  })
  useEffect(() => { try { localStorage.setItem('taktiktafel.drehung', JSON.stringify(lastRot)) } catch { /* egal */ } }, [lastRot])
  const rememberRotation = (ids = selected) => {
    const next = { ...lastRot }
    objsOf(latest.current).filter((o) => ids.includes(o.id) && isRotatable(o)).forEach((o) => { next[o.src ?? o.kind] = o.rotation })
    setLastRot(next)
  }
  const rememberSizes = () => {
    const next = { ...lastSize }
    objsOf(latest.current).filter((o) => selected.includes(o.id) && o.kind !== 'zone').forEach((o) => { next[o.kind] = o.size })
    objsOf(latest.current).filter((o) => selected.includes(o.id) && (o.kind === 'line' || o.kind === 'zone') && o.strokeW).forEach((o) => { next[`${o.kind}-stroke`] = o.strokeW! })
    setLastSize(next)
  }

  const groupRef = useRef<SVGGElement>(null)
  const stageRef = useRef<HTMLElement>(null)
  // Gradanzeige beim Zeichnen einer Linie
  const [measure, setMeasure] = useState<null | { x: number; y: number; text: string }>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const textInput = useRef<HTMLTextAreaElement>(null)
  type Gesture =
    | { type: 'move'; start: Pt; before: BoardDoc; ids: string[]; moved: boolean; tap?: string }
    | { type: 'marquee' }
    | { type: 'draw'; before: BoardDoc; id: string }
    | { type: 'handle'; before: BoardDoc; id: string; handle: HandleKind; counter: number }
  const gesture = useRef<Gesture | null>(null)
  const sliderBefore = useRef<BoardDoc | null>(null)
  const counterRef = useRef(0)
  const uRef = useRef(1)
  const kkRef = useRef(1)

  const T = (k: TextKey, v?: Record<string, string | number>) => t(k, lang, v)

  // Automatisch speichern: kurz nach jeder Änderung (nicht bei jedem Millimeter beim Ziehen)
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return }
    const id = window.setTimeout(() => onSave(doc), 500)
    return () => window.clearTimeout(id)
  }, [doc, onSave])

  const viewObjs = useMemo(() => viewObjects(doc, step), [doc, step])
  const sel = useMemo(() => viewObjs.filter((o) => selected.includes(o.id)), [viewObjs, selected])
  const selKey = selected.join(',')
  // Auf dem iPad (schmaler als 1400 px) schwebt die Seitenleiste über dem Feld:
  // sie öffnet sich beim Antippen eines Objekts und schließt sich wieder, wenn nichts mehr ausgewählt ist.
  const autoOpened = useRef(false)
  // iPad hochkant: Feld oben ausrichten, damit die Einstellungen unten nichts verdecken
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 900px)').matches)
  // iPad / kleiner Laptop: die Seitenleiste schwebt über dem Feld und lässt sich verschieben
  const FLOAT_MQ = '(max-width: 1400px) and (min-width: 901px)'
  const [floating, setFloating] = useState(() => window.matchMedia(FLOAT_MQ).matches)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)'), fq = window.matchMedia(FLOAT_MQ)
    const on = () => { setNarrow(mq.matches); setFloating(fq.matches) }
    mq.addEventListener('change', on); fq.addEventListener('change', on)
    return () => { mq.removeEventListener('change', on); fq.removeEventListener('change', on) }
  }, [])
  // Position der schwebenden Seitenleiste (Abstand links/oben im Arbeitsbereich), null = rechts oben
  const [panelPos, setPanelPos] = useState<{ x: number; y: number } | null>(() => {
    try { return JSON.parse(localStorage.getItem('taktiktafel.panelpos') || 'null') } catch { return null }
  })
  const [panelMin, setPanelMin] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const panelDrag = useRef<null | { dx: number; dy: number; moved: boolean }>(null)
  const clampPanel = (x: number, y: number) => {
    const b = bodyRef.current?.getBoundingClientRect(), p = panelRef.current?.getBoundingClientRect()
    if (!b || !p) return { x, y }
    return { x: Math.min(Math.max(8, x), b.width - p.width - 8), y: Math.min(Math.max(8, y), Math.max(8, b.height - 60)) }
  }
  const grip = {
    onPointerDown: (e: RPointerEvent<HTMLDivElement>) => {
      const p = panelRef.current?.getBoundingClientRect(), b = bodyRef.current?.getBoundingClientRect()
      if (!p || !b) return
      e.currentTarget.setPointerCapture(e.pointerId)
      panelDrag.current = { dx: e.clientX - p.left + b.left, dy: e.clientY - p.top + b.top, moved: false }
    },
    onPointerMove: (e: RPointerEvent<HTMLDivElement>) => {
      const d = panelDrag.current
      if (!d) return
      d.moved = true
      setPanelPos(clampPanel(e.clientX - d.dx, e.clientY - d.dy))
    },
    onPointerUp: () => {
      const d = panelDrag.current
      panelDrag.current = null
      if (d?.moved) setPanelPos((pos) => { try { localStorage.setItem('taktiktafel.panelpos', JSON.stringify(pos)) } catch { /* egal */ } return pos })
    },
  }
  // beim Drehen des iPads o. ä. wieder in den sichtbaren Bereich holen
  useEffect(() => {
    if (!floating || !panelPos || !panelOpen) return
    const c = clampPanel(panelPos.x, panelPos.y)
    if (c.x !== panelPos.x || c.y !== panelPos.y) setPanelPos(c)
  })
  const overlayPanel = () => window.matchMedia('(max-width: 1400px)').matches
  useEffect(() => {
    if (selKey && tool === 'select') {
      if (!panelOpen) autoOpened.current = true
      setPanelOpen(true); setTab('selection')
    } else if (!selKey && autoOpened.current && overlayPanel()) {
      autoOpened.current = false
      setPanelOpen(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selKey])

  // ---------- Hilfsfunktionen ----------
  const replaceObjects = (objects: BoardObject[]) => applyEdit(latest.current, stepRef.current, objects)
  const update = (fn: (o: BoardObject) => BoardObject, ids = selected) =>
    commit(replaceObjects(objsOf(latest.current).map((o) => (ids.includes(o.id) ? fn(o) : o))))
  const setDocField = <K extends keyof BoardDoc>(key: K, value: BoardDoc[K]) => commit({ ...latest.current, [key]: value })
  // Ansicht/Format: Feld neu einpassen (Zoom und Export-Ausschnitt passen dann nicht mehr)
  // Bildformat: immer Quer – nur beim ganzen Feld auch Hoch. Die Spielrichtung wird so gewählt,
  // dass das Feld das Bild füllt (größtmögliches Feld).
  const setFraming = (view: ViewId, orientation: Orientation) => {
    const d = latest.current
    const o: Orientation = view === 'full' && orientation === 'portrait' ? 'portrait' : 'landscape'
    // Flügel: gewählten Flügel behalten (sonst Angriff links)
    const area = view === 'wing' ? (d.view === 'wing' && d.area ? d.area : wingViewport('al')) : undefined
    commit({ ...d, view, orientation: o, direction: bestDirection(view, o, area), area, crop: undefined, zoom: undefined, pan: undefined })
  }
  const wingOf = (d: BoardDoc): WingId | null => {
    if (d.view !== 'wing') return null
    const a = d.area ?? wingViewport('al')
    return WINGS.find((w) => { const v = wingViewport(w); return v.x0 === a.x0 && v.y0 === a.y0 }) ?? null
  }
  const setWing = (w: WingId) => {
    const d = latest.current
    commit({ ...d, view: 'wing', orientation: 'landscape', area: wingViewport(w), direction: d.direction === 'left' ? 'left' : 'right', crop: undefined, zoom: undefined, pan: undefined })
  }

  // ---------- Feldbereich frei wählen ----------
  // Das ganze Feld (in der aktuellen Spielrichtung) wird gezeigt; der Rahmen hat das Format des Bildes
  const [areaEdit, setAreaEdit] = useState<Crop | null>(null)
  const areaEvents = useCropDrag(areaEdit ?? { x: 0, y: 0, w: 1, h: 1 }, setAreaEdit, true)
  const fullSpec = (d: BoardDoc) => ({ view: 'full' as ViewId, orientation: 'landscape' as Orientation, direction: d.direction })
  const fwdM = (m: number[], p: Pt) => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] })
  const invM = (m: number[], q: Pt) => { const det = m[0] * m[3] - m[1] * m[2], x = q.x - m[4], y = q.y - m[5]; return { x: (m[3] * x - m[2] * y) / det, y: (-m[1] * x + m[0] * y) / det } }
  const startArea = () => {
    const d = latest.current
    setPlaying(false); setSelected([]); setMarquee(null); setTool('select'); setCropEdit(null); setPanelOpen(false)
    // aktuell sichtbaren Bereich als Startrahmen (Mitte und Größe)
    const cur = frameOf(d), full = frameOf(fullSpec(d))
    const a = fwdM(full.m, invM(cur.m, { x: cur.box.x, y: cur.box.y })), b = fwdM(full.m, invM(cur.m, { x: cur.box.x + cur.box.w, y: cur.box.y + cur.box.h }))
    const cx = ((a.x + b.x) / 2 - full.box.x) / full.box.w, cy = ((a.y + b.y) / 2 - full.box.y) / full.box.h
    let size = Math.max(Math.abs(b.x - a.x) / full.box.w, Math.abs(b.y - a.y) / full.box.h)
    if (size > 0.9) size = 0.5
    size = Math.min(size, 1)
    const clampF = (v: number) => Math.min(1 - size, Math.max(0, v))
    setAreaEdit({ x: clampF(cx - size / 2), y: clampF(cy - size / 2), w: size, h: size })
  }
  const applyArea = (c: Crop) => {
    const d = latest.current
    const full = frameOf(fullSpec(d))
    const p = invM(full.m, { x: full.box.x + c.x * full.box.w, y: full.box.y + c.y * full.box.h })
    const q = invM(full.m, { x: full.box.x + (c.x + c.w) * full.box.w, y: full.box.y + (c.y + c.h) * full.box.h })
    const r2 = (v: number) => Math.round(v * 100) / 100
    const area = { x0: r2(Math.min(p.x, q.x)), x1: r2(Math.max(p.x, q.x)), y0: r2(Math.min(p.y, q.y)), y1: r2(Math.max(p.y, q.y)) }
    commit({ ...d, view: 'custom', area, orientation: 'landscape', crop: undefined, zoom: undefined, pan: undefined })
    setAreaEdit(null)
  }
  // Spielrichtung umdrehen (Spielerinnen bleiben an ihrem Platz auf dem Feld)
  const setDirection = (direction: Direction) => commit({ ...latest.current, direction, crop: undefined, zoom: undefined, pan: undefined })
  // nur die beiden Richtungen, bei denen das Feld das Bild füllt
  const dirPair = (d: BoardDoc): Direction[] => {
    if (d.view === 'custom') return ['up', 'right', 'down', 'left']
    const fits = d.orientation === 'fit' ? d.direction : bestDirection(d.view, d.orientation, d.area)
    return fits === 'up' || fits === 'down' ? ['up', 'down'] : ['right', 'left']
  }

  // Export-Ausschnitt bearbeiten (null = aus)
  const [cropEdit, setCropEdit] = useState<Crop | null>(null)
  const cropEvents = useCropDrag(cropEdit ?? { x: 0, y: 0, w: 1, h: 1 }, setCropEdit)
  const startCrop = () => { setAreaEdit(null); setPanelOpen(false); setExportMenu(false); setPlaying(false); setSelected([]); setMarquee(null); setTool('select'); setCropEdit(latest.current.crop ?? { x: 0.12, y: 0.12, w: 0.76, h: 0.76 }) }
  const applyCrop = (c: Crop | null) => { commit({ ...latest.current, crop: c && !isFull(c) ? c : undefined }); setCropEdit(null) }

  const deleteSelected = () => {
    if (!selected.length) return
    commit(replaceObjects(objsOf(latest.current).filter((o) => !selected.includes(o.id))))
    setSelected([])
  }
  const duplicateSelected = () => {
    const copies = sel.map((o) => ({ ...moveObj(o, 3, 3), id: newId() }))
    commit(replaceObjects([...objsOf(latest.current), ...copies]))
    setSelected(copies.map((c) => c.id))
  }
  const chooseTool = (next: Tool) => { setTool(next); setFlyout(null) }

  // Bildschirm-Punkt -> Meter auf dem Feld
  const toPitch = (e: { clientX: number; clientY: number }): Pt => {
    const m = groupRef.current?.getScreenCTM()
    if (!m) return { x: 0, y: 0 }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { x: p.x, y: p.y }
  }
  // Endpunkt einer Linie: Winkel (wie auf dem Bildschirm gesehen) und Länge berechnen,
  // nur ganz nahe an waagrecht/senkrecht rastet sie ein
  const snapEnd = (start: Pt, p: Pt, e: { clientX: number; clientY: number }): Pt => {
    const M = groupRef.current?.getScreenCTM()
    if (!M) return p
    const dx = p.x - start.x, dy = p.y - start.y
    const len = Math.hypot(dx, dy)
    const vx = M.a * dx + M.c * dy, vy = M.b * dx + M.d * dy
    let ang = ((Math.atan2(-vy, vx) * 180) / Math.PI + 360) % 360
    let out = p
    // Nur ganz waagrecht oder senkrecht rastet die Linie ein (± 1,5°) – sonst genau dort, wo der Finger ist
    const near = Math.round(ang / 90) * 90
    if (Math.abs(ang - near) < 1.5 && len > 0.5) {
      ang = near % 360
      const sx = Math.cos((ang * Math.PI) / 180), sy = -Math.sin((ang * Math.PI) / 180)
      const det = M.a * M.d - M.b * M.c
      let px = (M.d * sx - M.c * sy) / det, py = (-M.b * sx + M.a * sy) / det
      const pl = Math.hypot(px, py) || 1
      px /= pl; py /= pl
      out = { x: start.x + px * len, y: start.y + py * len }
    }
    const r = stageRef.current?.getBoundingClientRect()
    if (r) setMeasure({ x: e.clientX - r.left, y: e.clientY - r.top, text: `${(Math.round(ang * 10) / 10).toFixed(Math.abs(ang - Math.round(ang)) < 0.05 ? 0 : 1)}° · ${len.toFixed(1)} m` })
    return out
  }

  const capture = (e: RPointerEvent) => {
    const el = e.currentTarget as Element
    const svg = el instanceof SVGSVGElement ? el : (el as SVGElement).ownerSVGElement
    svg?.setPointerCapture(e.pointerId)
  }

  // ---------- Finger / Maus / Stift ----------
  const onBackgroundDown = (e: RPointerEvent<SVGSVGElement>) => {
    setFlyout(null)
    const p = toPitch(e)
    if (tool.includes(':')) {
      const base = makeDrawing(tool as DrawTool, p)
      const obj = { ...base, size: tool.startsWith('line:') ? lastSize.line ?? 1 : 1, color: colorOf(base.kind), strokeW: lastSize[`${base.kind}-stroke`] ?? 1 }
      gesture.current = { type: 'draw', before: latest.current, id: obj.id }
      preview(replaceObjects([...objsOf(latest.current), obj]))
      setSelected([obj.id])
      capture(e)
      return
    }
    if (tool !== 'select') {
      // Knapp neben einen Spielstein getippt? Dann ist der gemeint – nicht ein neues Objekt.
      const near = objsOf(latest.current).filter((o) => o.kind !== 'line' && o.kind !== 'zone' && !o.hidden && !['goal', 'minigoal', 'ladder'].includes(o.kind))
        .map((o) => ({ o, d: Math.hypot(o.x - p.x, o.y - p.y) / (1.3 * kkRef.current * o.size) }))
        .filter((x) => x.d < 1.35).sort((a, b) => a.d - b.d)[0]
      if (near) {
        setTool('select'); setSelected([near.o.id])
        if (!panelOpen) autoOpened.current = true
        setPanelOpen(true); setTab('selection')
        capture(e)
        gesture.current = { type: 'move', start: p, before: latest.current, ids: [near.o.id], moved: false }
        return
      }
      const kind = tool === 'teamA' || tool === 'teamB' || tool === 'keeper' ? 'player' : tool
      const made = makeObject(tool as PlaceTool, p.x, p.y, lastSize[kind] ?? 1, colorOf(tool))
      const look = made.kind === 'player' ? lastLook[tool] ?? {} : {}
      const obj0 = { ...made, ...look }
      const obj = { ...obj0, rotation: isRotatable(obj0) ? lastRot[tool] ?? 0 : 0 }
      commit(replaceObjects([...objsOf(latest.current), obj]))
      setSelected([obj.id])
      if (obj.kind === 'text') { setTool('select'); setTimeout(() => textInput.current?.select(), 50) }
      return
    }
    if (!e.shiftKey && !multi) setSelected([])
    capture(e)
    gesture.current = { type: 'marquee' }
    setMarquee({ x0: p.x, y0: p.y, x1: p.x, y1: p.y })
  }

  const onObjectDown = (e: RPointerEvent, obj: BoardObject) => {
    if (tool.includes(':')) return // beim Zeichnen darf man auch über Spielerinnen ziehen
    if (tool !== 'select') {
      // Mit einem Setz-Werkzeug ist das Innere einer Zone "durchlässig" (Spielerin in die Zone setzen);
      // der Rand einer Zone greift aber die Zone.
      if (obj.kind === 'zone' && !nearZoneEdge(obj, toPitch(e), uRef.current * 1.2)) return
      // Ein bestehendes Objekt angetippt: bearbeiten statt Neues setzen -> zurück zur Auswahl
      setTool('select')
    }
    e.stopPropagation()
    setFlyout(null)
    if (!panelOpen) autoOpened.current = true
    setPanelOpen(true); setTab('selection')
    let ids = selected
    if (multi || e.shiftKey) {
      ids = selected.includes(obj.id) ? selected.filter((i) => i !== obj.id) : [...selected, obj.id]
      setSelected(ids)
      if (!ids.includes(obj.id)) return
    } else if (!selected.includes(obj.id)) {
      ids = [obj.id]
      setSelected(ids)
    }
    capture(e)
    gesture.current = { type: 'move', start: toPitch(e), before: latest.current, ids, moved: false, tap: multi || e.shiftKey ? undefined : obj.id }
  }

  const onHandleDown = (e: RPointerEvent, obj: BoardObject, handle: HandleKind) => {
    e.stopPropagation()
    capture(e)
    gesture.current = { type: 'handle', before: latest.current, id: obj.id, handle, counter: counterRef.current }
  }

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const g = gesture.current
    const p = toPitch(e)
    if (!g) return
    // Auswahlrahmen nur, solange Finger/Maustaste unten ist
    if (g.type === 'marquee') {
      setMarquee((m) => (m ? { ...m, x1: p.x, y1: p.y } : m))
      return
    }
    if (g.type === 'move') {
      const dx = p.x - g.start.x, dy = p.y - g.start.y
      if (!g.moved && Math.hypot(dx, dy) < 0.3) return
      g.moved = true
      preview(applyEdit(g.before, stepRef.current, objsOf(g.before).map((o) => (g.ids.includes(o.id) ? moveObj(o, dx, dy) : o))))
      return
    }
    const cur = objsOf(latest.current)
    if (g.type === 'draw') {
      preview(replaceObjects(cur.map((o) => {
        if (o.id !== g.id) return o
        if (o.kind === 'zone' && o.zoneShape === 'free') {
          const last = o.points![o.points!.length - 1]
          return Math.hypot(p.x - last.x, p.y - last.y) > 0.8 ? { ...o, points: [...o.points!, p] } : o
        }
        if (o.kind === 'line' && o.lineStyle === 'free') {
          const last = o.points![o.points!.length - 1]
          return Math.hypot(p.x - last.x, p.y - last.y) > 0.35 ? { ...o, points: [...o.points!, p] } : o
        }
        if (o.kind === 'line') return { ...o, points: [o.points![0], snapEnd(o.points![0], p, e)] }
        return { ...o, points: [o.points![0], p] }
      })))
      return
    }
    // Griff ziehen
    preview(replaceObjects(cur.map((o) => {
      if (o.id !== g.id) return o
      if (g.handle === 'path') {
        // Laufweg biegen: Griff sitzt in der Kurvenmitte -> Versatz des Biegepunkts von der Streckenmitte
        const prev = viewObjects(latest.current, stepRef.current - 1).find((x) => x.id === o.id)
        if (!prev) return o
        const mx = (prev.x + o.x) / 2, my = (prev.y + o.y) / 2
        const path = { x: 2 * (p.x - mx), y: 2 * (p.y - my) }
        return { ...o, path: Math.hypot(path.x, path.y) < 0.8 ? undefined : path }
      }
      if (g.handle === 'rotate') {
        const real = ['goal', 'minigoal', 'ladder'].includes(o.kind)
        const deg = (Math.atan2(p.y - o.y, p.x - o.x) * 180) / Math.PI + 90 - (real ? 0 : g.counter)
        return { ...o, rotation: Math.round(deg / 5) * 5 }
      }
      const pts = [...o.points!]
      // Zonen: die beiden anderen Ecken ziehen
      if (g.handle === 'c01') return { ...o, points: [{ x: p.x, y: pts[0].y }, { x: pts[1].x, y: p.y }, ...pts.slice(2)] }
      if (g.handle === 'c10') return { ...o, points: [{ x: pts[0].x, y: p.y }, { x: p.x, y: pts[1].y }, ...pts.slice(2)] }
      if (g.handle === 'p0') pts[0] = o.kind === 'line' ? snapEnd(pts[1], p, e) : p
      if (g.handle === 'p1') pts[1] = o.kind === 'line' ? snapEnd(pts[0], p, e) : p
      if (g.handle === 'mid') {
        // Der Griff sitzt in der Mitte der Kurve -> daraus den Biegepunkt berechnen
        return { ...o, ctrl: { x: 2 * p.x - (pts[0].x + pts[1].x) / 2, y: 2 * p.y - (pts[0].y + pts[1].y) / 2 } }
      }
      return { ...o, points: pts }
    })))
  }

  const onUp = () => {
    setMeasure(null)
    const g = gesture.current
    gesture.current = null
    if (g?.type === 'move' && g.moved) commit(latest.current, g.before)
    // Nur angetippt (nicht verschoben) in einer Gruppe: dann ist genau dieses Objekt gemeint
    if (g?.type === 'move' && !g.moved && g.tap && g.ids.length > 1) setSelected([g.tap])
    if (g?.type === 'handle') { commit(latest.current, g.before); if (g.handle === 'rotate') rememberRotation([g.id]) }
    if (g?.type === 'draw') {
      const o = objsOf(latest.current).find((x) => x.id === g.id)
      const pts = o?.points ?? []
      const span = pts.length ? Math.hypot(pts[pts.length - 1].x - pts[0].x, pts[pts.length - 1].y - pts[0].y) : 0
      const tooSmall = o?.zoneShape === 'free' ? pts.length < 4 : o?.lineStyle === 'free' ? pts.length < 3 : span < 1
      if (tooSmall) { preview(g.before); setSelected([]) }
      else commit(latest.current, g.before)
    }
    if (g?.type === 'marquee' && marquee) {
      const [xa, xb] = [Math.min(marquee.x0, marquee.x1), Math.max(marquee.x0, marquee.x1)]
      const [ya, yb] = [Math.min(marquee.y0, marquee.y1), Math.max(marquee.y0, marquee.y1)]
      if (xb - xa > 0.5 || yb - ya > 0.5) {
        const inside = objsOf(latest.current)
          .filter((o) => { const c = centerOf(o); return c.x >= xa && c.x <= xb && c.y >= ya && c.y <= yb })
          .map((o) => o.id)
        setSelected((s) => [...new Set([...s, ...inside])])
      }
    }
    setMarquee(null)
  }

  // ---------- Animation ----------
  const speed = doc.speed ?? 1
  const total = totalDuration(doc, speed)
  useEffect(() => {
    if (!playing) return
    let raf = 0
    const start = performance.now() - playT * 1000
    const tick = (now: number) => {
      let tt = (now - start) / 1000
      if (tt > total + 0.5) {
        if (latest.current.loop !== false) { setPlayT(0); setPlaying(false); setTimeout(() => setPlaying(true), 0); return }
        setPlaying(false); setPlayT(0); setStep((latest.current.steps?.length ?? 1) - 1); return
      }
      tt = Math.min(tt, total)
      setPlayT(tt)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing])
  const togglePlay = () => {
    if (!isAnim) return
    if (playing) { setPlaying(false); return }
    setSelected([]); setMarquee(null); setPlayT(0); setPlaying(true)
  }
  const goStep = (i: number) => { setPlaying(false); setStep(i) }
  const newStep = () => {
    const { doc: d, index } = addStep(latest.current, stepRef.current)
    commit(d); setPlaying(false); setStep(index)
  }
  const removeStep = () => {
    if (!window.confirm(T('anim.confirmDelete', { n: step + 1 }))) return
    const d = deleteStep(latest.current, stepRef.current)
    commit(d); setStep(Math.max(0, Math.min(stepRef.current, (d.steps?.length ?? 1) - 1)))
  }
  const removeAllSteps = () => {
    if (!window.confirm(T('anim.confirmReset'))) return
    setPlaying(false); setSelected([])
    commit(resetToFirst(latest.current)); setStep(0)
  }
  const runExport = async (kind: 'png' | 'mp4' | 'gif') => {
    setExportMenu(false); setPlaying(false)
    const label = kind === 'png' ? T('exp.png') : kind === 'mp4' ? T('exp.mp4') : T('exp.gif')
    setExporting({ label, p: 0 })
    try {
      const result = kind === 'png' ? await exportImage(latest.current, stepRef.current, title, rf)
        : kind === 'mp4' ? await exportVideo(latest.current, title, (p) => setExporting({ label, p }), rf)
        : await exportGIF(latest.current, title, (p) => setExporting({ label, p }), rf)
      setExporting({ label, p: 1, result })
    } catch (err) {
      const e = err as Error
      setExporting({ label, p: 0, error: e.message === 'video-unsupported' ? T('exp.noVideo') : `${T('exp.failed')} ${e.name}: ${e.message}` })
    }
  }

  // Tastatur (am Computer)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === ' ' && isAnim) { e.preventDefault(); togglePlay() }
      if (areaEdit) { if (e.key === 'Escape') setAreaEdit(null); if (e.key === 'Enter') applyArea(areaEdit); return }
      if (cropEdit) { if (e.key === 'Escape') setCropEdit(null); if (e.key === 'Enter') applyCrop(cropEdit); return }
      if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected()
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo() }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); setSelected(objsOf(latest.current).map((o) => o.id)) }
      if (e.key === 'Escape') { setSelected([]); setTool('select'); setCropEdit(null) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Schieberegler: während des Ziehens Vorschau, beim Loslassen ein Rückgängig-Schritt
  const slider = {
    start: () => { sliderBefore.current = latest.current },
    end: () => { if (sliderBefore.current) commit(latest.current, sliderBefore.current); sliderBefore.current = null },
    live: (fn: (o: BoardObject) => BoardObject) => {
      if (!sliderBefore.current) sliderBefore.current = latest.current
      preview(replaceObjects(objsOf(latest.current).map((o) => (selected.includes(o.id) ? fn(o) : o))))
    },
  }
  const stepperEvents = { onStart: slider.start, onEnd: slider.end }

  const onPhoto = async (file: File | undefined) => {
    if (!file) return
    const data = await shrinkImage(file)
    update((o) => (o.kind === 'player' ? { ...o, shape: 'photo', photo: data } : o))
  }

  // Nummern ein/aus: beim Einschalten bekommen alle markierten ohne Nummer die nächste freie
  // Spielerin mit einer Rolle / Kaderspielerin verknüpfen oder lösen
  const linkTo = (value: string) => {
    const [type, id] = value.split(':')
    update((o) => {
      if (o.kind !== 'player') return o
      if (!type) {
        // lösen: aktuellen Namen/Nummer als feste Werte übernehmen
        const shown = rf(o)
        return { ...o, roleId: undefined, playerId: undefined, number: shown.number ?? '', name: shown.name ?? '' }
      }
      const base = { ...o, roleId: type === 'role' ? id : undefined, playerId: type === 'player' ? id : undefined }
      return { ...base, number: o.number ? '#' : '#', name: o.name || '#' }
    })
  }
  const insertLineup = () => {
    if (!doc.playbookId) return
    const rs = allRoles.filter((r) => r.playbook_id === doc.playbookId)
    const existing = new Set(objsOf(latest.current).map((o) => o.roleId).filter(Boolean))
    const kit = kitFor(latest.current)
    const created = rs.filter((r) => !existing.has(r.id)).map((r) => ({
      ...makeObject(r.label.startsWith('TW') ? 'keeper' : 'teamA', r.x, r.y, lastSize.player ?? 1),
      ...kitColors(kit, r.label),
      roleId: r.id, number: '#', name: '#',
    }))
    if (!created.length) return
    commit(replaceObjects([...objsOf(latest.current), ...created]))
    setSelected(created.map((c) => c.id))
  }

  // Trikotsatz wechseln: alle verknüpften Rollen bekommen die Farben dieses Satzes
  const chooseKit = (id: KitId) => {
    const d = { ...latest.current, kit: id }
    const kit = kitFor(d)
    const roleLabel = (o: BoardObject) => allRoles.find((r) => r.id === o.roleId)?.label ?? ''
    commit({ ...d, objects: d.objects.map((o) => (o.kind === 'player' && o.roleId ? { ...o, ...kitColors(kit, roleLabel(o)) } : o)) })
  }

  const toggleNumbers = (on: boolean) => {
    const objs = objsOf(latest.current)
    if (!on) return update((o) => (o.kind === 'player' ? { ...o, number: '' } : o))
    let next = Math.max(0, ...objs.filter((o) => o.kind === 'player').map((o) => Number(o.number) || 0)) + 1
    update((o) => (o.kind === 'player' && !o.number ? { ...o, number: o.roleId || o.playerId ? '#' : String(next++) } : o))
  }

  const players = sel.filter((o) => o.kind === 'player')
  const lines = sel.filter((o) => o.kind === 'line')
  const zones = sel.filter((o) => o.kind === 'zone')
  const texts = sel.filter((o) => o.kind === 'text')
  const tokens = sel.filter((o) => o.kind !== 'line' && o.kind !== 'zone')
  const single = sel.length === 1 ? sel[0] : null
  const rotatables = sel.filter(isRotatable)
  const isDraw = tool.includes(':')
  useEffect(() => {
    const msg = tool !== 'select' ? (tool.includes(':') ? T('hint.draw') : T('hint.place')) : multi ? T('hint.multi') : null
    setToast(msg)
    if (!msg) return
    const id = window.setTimeout(() => setToast(null), 2500)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, multi])
  const k = TOKEN_METERS * doc.globalSize

  // Zeichenreihenfolge: Zonen unten, dann Linien, dann Spielsteine
  // Was gerade gezeigt wird: beim Abspielen das berechnete Bild, sonst der aktuelle Schritt
  const steps = doc.steps ?? []
  const isAnim = steps.length > 1
  const shownObjs = playing ? frameAt(doc, playT, doc.speed ?? 1) : viewObjs.map((o) => (o.hidden ? { ...o, fade: 0.3 } : o))
  const ordered = [...shownObjs].map(rf).sort((a, b) => layer(a) - layer(b))
  // Geisterbild: wo Spielsteine im vorherigen Schritt standen
  const ghosts = !playing && step > 0 ? viewObjects(doc, step - 1).filter((g) => {
    const now = viewObjs.find((o) => o.id === g.id)
    return now && !g.hidden && !now.hidden && g.kind !== 'line' && g.kind !== 'zone' && Math.hypot(now.x - g.x, now.y - g.y) > 0.5
  }) : []

  return (
    <div className="app">
      <header className="topbar">
        <button className="back-btn" onClick={() => { onSave(latest.current); onBack() }}>
          <svg width="16" height="16" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 2L4 7l5 5" /></svg>
          {T('nav.library')}
        </button>
        <input className="title-input" defaultValue={title} placeholder={T('label.untitled')} aria-label={T('label.title')}
          onBlur={(e) => { if (e.target.value !== title) onRename(e.target.value) }}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
        {syncBadge}
        <div className="topbar-actions">
          <div className="export-wrap">
            <button className="primary small" onClick={() => setExportMenu((v) => !v)}>{T('exp.button')}</button>
            {exportMenu && (
              <div className="card-menu export-menu">
                <div className="card-menu-label">{T('exp.quality')}</div>
                <div className="segmented three exp-quality">
                  {(['low', 'mid', 'high'] as Quality[]).map((q) => (
                    <button key={q} className={quality === q ? 'on' : ''} onClick={() => { setQuality(q); setQ(q) }}>{T(`exp.q.${q}`)}</button>
                  ))}
                </div>
                <div className="card-menu-label exp-q-hint">{T(`exp.qHint.${quality}`)}</div>
                <div className="card-menu-sep" />
                <button onClick={() => runExport('png')}>{T('exp.image')}</button>
                <button onClick={() => runExport('mp4')} disabled={!isAnim || !canExportVideo()}>{T('exp.mp4')}</button>
                <button onClick={() => runExport('gif')} disabled={!isAnim}>{T('exp.gif')}</button>
                {!isAnim && <div className="card-menu-label">{T('exp.onlyAnim')}</div>}
                <div className="card-menu-sep" />
                <button onClick={startCrop}>{doc.crop ? T('crop.change') : T('crop.choose')}</button>
                {doc.crop && <button onClick={() => { setExportMenu(false); applyCrop(null) }}>{T('crop.remove')}</button>}
              </div>
            )}
          </div>
          <button className="icon-btn" onClick={undo} disabled={!canUndo} aria-label={T('action.undo')} title={T('action.undo')}>
            <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M5 4L2 7l3 3" /><path d="M2 7h8a4 4 0 0 1 0 8H7" /></svg>
          </button>
          <button className="icon-btn" onClick={redo} disabled={!canRedo} aria-label={T('action.redo')} title={T('action.redo')}>
            <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M11 4l3 3-3 3" /><path d="M14 7H6a4 4 0 0 0 0 8h3" /></svg>
          </button>
          <button className={'icon-btn' + (panelOpen ? ' on' : '')} onClick={() => { autoOpened.current = false; setPanelOpen((v) => !v) }} aria-label="Seitenleiste" title="Seitenleiste">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="2" y="3" width="14" height="12" rx="2" /><line x1="11" y1="3" x2="11" y2="15" /></svg>
          </button>
          <div className="lang">
            {(['de', 'fr', 'en'] as Lang[]).map((l) => (
              <button key={l} className={'chip small' + (lang === l ? ' on' : '')} onClick={() => setLang(l)}>{l.toUpperCase()}</button>
            ))}
          </div>
        </div>
      </header>

      {exporting && (
        <div className="modal-back">
          <div className="modal">
            <div className="section-title">{exporting.label}</div>
            {exporting.error ? (
              <>
                <p className="login-msg">{exporting.error}</p>
                <button className="chip" onClick={() => setExporting(null)}>OK</button>
              </>
            ) : exporting.result ? (
              <>
                <p className="hint">{T('exp.ready')} <b>{exporting.result.filename}</b> ({Math.max(1, Math.round(exporting.result.blob.size / 1024))} KB)</p>
                {canShareFile(exporting.result) ? (
                  <button className="primary share-btn" onClick={() => shareFile(exporting.result!).catch(() => {})}>
                    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13V3M6 7l4-4 4 4" /><path d="M5 10v6.5h10V10" /></svg>
                    {T('exp.share')}
                  </button>
                ) : <p className="hint small-top">{T('exp.noShare')}</p>}
                {canCopyImage(exporting.result) && (
                  <button className="chip" onClick={() => copyImage(exporting.result!).then(() => setCopyMsg(T('exp.copied'))).catch(() => setCopyMsg(T('exp.copyFailed')))}>{T('exp.copy')}</button>
                )}
                {copyMsg && <p className="hint small-top">{copyMsg}</p>}
                <button className="chip" onClick={() => downloadFile(exporting.result!)}>{T('exp.download')}</button>
                <button className="link" onClick={() => { setExporting(null); setCopyMsg(null) }}>{T('exp.close')}</button>
              </>
            ) : (
              <>
                <div className="progress"><div style={{ width: `${Math.round(exporting.p * 100)}%` }} /></div>
                <div className="hint">{Math.round(exporting.p * 100)} %</div>
              </>
            )}
          </div>
        </div>
      )}
      <div className="body" ref={bodyRef}>
        {/* ---------- Werkzeuge ---------- */}
        <nav className="rail">
          <RailBtn on={tool === 'select'} label={T('tool.select')} onClick={() => chooseTool('select')}>
            <svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M4 3l11 6-5 1.5L8 16z" strokeLinejoin="round" /></svg>
          </RailBtn>
          {(['teamA', 'teamB', 'keeper'] as const).map((key) => (
            <RailBtn key={key} on={tool === key} label={T(`tool.${key}`)} onClick={() => chooseTool(key)}>
              {lastLook[key]?.shape && lastLook[key]?.shape !== 'circle'
                ? <svg width="22" height="22" viewBox="-2 -2.4 4 4.4"><BoardItem obj={{ id: 'rail-' + key, kind: 'player', x: 0, y: 0, size: 0.85, rotation: 0, color: colorOf(key), number: '', ...lastLook[key] }} k={1} hu={1} counter={0} selected={false} showHandles={false} onPointerDown={() => {}} /></svg>
                : <span className="dot" style={{ background: colorOf(key) }} />}
            </RailBtn>
          ))}
          <RailBtn on={tool === 'ball'} label={T('tool.ball')} onClick={() => chooseTool('ball')}><Preview kind="ball" /></RailBtn>

          <div className="rail-group">
            <RailBtn on={MATERIAL.includes(tool as ObjKind)} label={T('tool.material')} onClick={() => setFlyout(flyout === 'material' ? null : 'material')}>
              <Preview kind="cone" />
            </RailBtn>
            {flyout === 'material' && (
              <div className="flyout">
                {MATERIAL.map((m) => (
                  <button key={m} className={'flyout-item' + (tool === m ? ' on' : '')} onClick={() => chooseTool(m as PlaceTool)}>
                    <Preview kind={m} color={colorOf(m)} /><span>{T(`mat.${m}` as TextKey)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rail-group">
            <RailBtn on={tool.startsWith('line:') && tool !== 'line:free'} label={T('tool.lines')} onClick={() => setFlyout(flyout === 'lines' ? null : 'lines')}>
              <LineIcon style={tool.startsWith('line:') && tool !== 'line:free' ? (tool.split(':')[1] as LineStyle) : 'pass'} />
            </RailBtn>
            {flyout === 'lines' && (
              <div className="flyout">
                {LINE_STYLES.map((s) => (
                  <button key={s} className={'flyout-item' + (tool === `line:${s}` ? ' on' : '')} onClick={() => chooseTool(`line:${s}`)}>
                    <LineIcon style={s} /><span>{T(`line.${s}`)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rail-group">
            <RailBtn on={tool.startsWith('zone:')} label={T('tool.zones')} onClick={() => setFlyout(flyout === 'zones' ? null : 'zones')}>
              <ZoneIcon shape={tool.startsWith('zone:') ? (tool.split(':')[1] as ZoneShape) : 'rect'} />
            </RailBtn>
            {flyout === 'zones' && (
              <div className="flyout">
                {ZONE_SHAPES.map((s) => (
                  <button key={s} className={'flyout-item' + (tool === `zone:${s}` ? ' on' : '')} onClick={() => chooseTool(`zone:${s}`)}>
                    <ZoneIcon shape={s} /><span>{T(`zone.${s}`)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <RailBtn on={tool === 'line:free'} label={T('tool.pen')} onClick={() => chooseTool('line:free')}>
            <svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M13.5 3.5l3 3L7 16l-3.6.6L4 13z" /><path d="M11.5 5.5l3 3" /></svg>
          </RailBtn>
          <RailBtn on={tool === 'text'} label={T('tool.text')} onClick={() => chooseTool('text')}>
            <svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 5V3.5h12V5M10 3.5v13M7.5 16.5h5" /></svg>
          </RailBtn>
        </nav>

        {/* ---------- Spielfeld ---------- */}
        <main className="stage" ref={stageRef}>
          {measure && <div className="measure" style={{ left: measure.x + 18, top: measure.y - 44 }}>{measure.text}</div>}
          {toast && <div className="toast">{toast}</div>}
          {tool !== 'select' && !areaEdit && !cropEdit && !playing && (
            <div className="tool-pill">
              <span>{T(tool.includes(':') ? 'tool.drawActive' : 'tool.placeActive')}</span>
              <button onClick={() => setTool('select')}>{T('tool.done')}</button>
            </div>
          )}
          <div className="pitch-frame">
            <Pitch
              {...(areaEdit ? fullSpec(doc) : { view: doc.view, orientation: doc.orientation, direction: doc.direction, zoom: doc.zoom, pan: doc.pan, area: doc.area })}
              look={doc.look}
              groupRef={groupRef}
              overlay={(box, u) => (areaEdit ? <CropLayer box={box} u={u} crop={areaEdit} editing /> : cropEdit ? <CropLayer box={box} u={u} crop={cropEdit} editing />
                : doc.crop && !playing ? <CropLayer box={box} u={u} crop={doc.crop} editing={false} /> : null)}
              svgProps={{ preserveAspectRatio: narrow ? 'xMidYMin meet' : 'xMidYMid meet', ...(areaEdit ? areaEvents : cropEdit ? cropEvents : playing ? { onPointerDown: () => setPlaying(false) } : { onPointerDown: onBackgroundDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp, onLostPointerCapture: onUp }) }}
            >
              {({ u, counter, ts }) => {
                const kk = k * ts
                counterRef.current = counter; uRef.current = u; kkRef.current = kk
                return (
                  <>
                    {ghosts.map((g) => {
                      // Laufweg vom vorigen Schritt: dünn gestrichelt, nur im Editor, mit Griff zum Biegen
                      const now = viewObjs.find((o) => o.id === g.id)!
                      const mx = (g.x + now.x) / 2, my = (g.y + now.y) / 2
                      const c = { x: mx + (now.path?.x ?? 0), y: my + (now.path?.y ?? 0) }
                      const hx = (mx + c.x) / 2, hy = (my + c.y) / 2
                      const sel = selected.length === 1 && selected[0] === g.id
                      return (
                        <g key={'path-' + g.id} className="run-path">
                          <path d={`M${g.x} ${g.y} Q${c.x} ${c.y} ${now.x} ${now.y}`} fill="none" stroke="#fff" strokeOpacity={0.55}
                            strokeWidth={u * 0.18} strokeDasharray={`${u * 0.6} ${u * 0.5}`} strokeLinecap="round" pointerEvents="none" />
                          <circle cx={hx} cy={hy} r={u * (sel ? 0.55 : 0.4)} fill={sel ? '#FFB020' : '#fff'} fillOpacity={sel ? 1 : 0.6}
                            stroke="rgba(0,0,0,0.35)" strokeWidth={u * 0.08} style={{ cursor: 'grab' }}
                            onPointerDown={(e) => { setSelected([g.id]); onHandleDown(e, now, 'path') }} />
                          <circle cx={hx} cy={hy} r={u * 0.9} fill="transparent"
                            onPointerDown={(e) => { setSelected([g.id]); onHandleDown(e, now, 'path') }} />
                        </g>
                      )
                    })}
                    {ghosts.map((g) => (
                      <g key={'ghost-' + g.id} pointerEvents="none">
                        <BoardItem obj={{ ...rf(g), fade: 0.28, name: '' }} k={kk} hu={u} counter={counter} selected={false} showHandles={false} onPointerDown={() => {}} />
                      </g>
                    ))}
                    {ordered.map((o) => (
                      <BoardItem key={o.id} obj={o} k={kk} hu={u} counter={counter}
                        selected={!playing && selected.includes(o.id)} showHandles={!playing && selected.length === 1 && !isDraw}
                        linked={!playing && !!(o.roleId || o.playerId)} onPointerDown={onObjectDown} onHandleDown={onHandleDown} />
                    ))}
                    {marquee && (
                      <rect
                        x={Math.min(marquee.x0, marquee.x1)} y={Math.min(marquee.y0, marquee.y1)}
                        width={Math.abs(marquee.x1 - marquee.x0)} height={Math.abs(marquee.y1 - marquee.y0)}
                        fill="rgba(255,176,32,0.12)" stroke="#FFB020" strokeWidth={1.5} strokeDasharray="5 4"
                        className="pitch-lines" pointerEvents="none"
                      />
                    )}
                  </>
                )
              }}
            </Pitch>
          </div>
          {areaEdit && (
            <div className="crop-bar">
              <span>{T('area.hint')}</span>
              <button className="chip" onClick={() => setAreaEdit(null)}>{T('print.cancel')}</button>
              <button className="primary small" onClick={() => applyArea(areaEdit)}>{T('crop.apply')}</button>
            </div>
          )}
          {cropEdit && (
            <div className="crop-bar">
              <span>{T('crop.hint')}</span>
              <button className="chip" onClick={() => setCropEdit(null)}>{T('print.cancel')}</button>
              <button className="chip" onClick={() => applyCrop(null)}>{T('crop.whole')}</button>
              <button className="primary small" onClick={() => applyCrop(cropEdit)}>{T('crop.apply')}</button>
            </div>
          )}
          <div className="timeline" style={areaEdit || cropEdit ? { display: 'none' } : undefined}>
            <button className={'play' + (playing ? ' on' : '')} onClick={togglePlay} disabled={!isAnim} aria-label={playing ? T('anim.pause') : T('anim.play')} title={playing ? T('anim.pause') : T('anim.play')}>
              {playing
                ? <svg width="18" height="18" viewBox="0 0 14 14"><rect x="3" y="2" width="3" height="10" rx="1" fill="currentColor" /><rect x="8" y="2" width="3" height="10" rx="1" fill="currentColor" /></svg>
                : <svg width="18" height="18" viewBox="0 0 14 14"><path d="M3.5 2l8.5 5-8.5 5z" fill="currentColor" /></svg>}
            </button>
            <div className="steps">
              {(isAnim ? steps : [null]).map((_, i) => (
                <button key={i} className={'step-chip' + (!playing && step === i ? ' on' : '')} onClick={() => goStep(i)}>{i + 1}</button>
              ))}
              <button className="step-add" onClick={newStep}>+ {T('anim.step')}</button>
            </div>
            {isAnim ? (
              <div className="timeline-opts">
                {step > 0 && (
                  <div className="timeline-dur">
                    <span>{T('anim.duration')}</span>
                    <Stepper value={steps[step]?.dur ?? 1.5} min={0.25} max={8} step={0.25} factor={1} decimals={2} unit="s" {...stepperEvents}
                      onLive={(v) => { if (!sliderBefore.current) sliderBefore.current = latest.current; preview(setStepDur(latest.current, stepRef.current, v)) }} />
                  </div>
                )}
                <div className="segmented four small">
                  {[0.5, 1, 1.5, 2].map((v) => (
                    <button key={v} className={speed === v ? 'on' : ''} onClick={() => setDocField('speed', v)}>{String(v).replace('.', ',')}×</button>
                  ))}
                </div>
                <label className="switch"><input type="checkbox" checked={doc.loop !== false} onChange={(e) => setDocField('loop', e.target.checked)} /><span>{T('anim.loop')}</span></label>
                <button className="chip" onClick={removeAllSteps}>{T('anim.reset')}</button>
                <button className="icon-btn" onClick={removeStep} aria-label={T('anim.deleteStep')} title={T('anim.deleteStep')}>
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.8 9.5h6.4L12 4" /></svg>
                </button>
              </div>
            ) : (
              <span className="hint small-top timeline-hint">{T('anim.hint')}</span>
            )}
          </div>
        </main>

        {/* ---------- Einstellungen ---------- */}
        {panelOpen && <aside ref={panelRef} className={'panel' + (floating ? ' floating' : '') + (floating && panelMin ? ' collapsed' : '')}
          style={floating && panelPos ? { left: panelPos.x, top: panelPos.y, right: 'auto', maxHeight: `calc(100% - ${panelPos.y + 8}px)` } : undefined}>
          {floating && (
            <div className="panel-grip" {...grip} title={T('panel.move')}>
              <span className="grip-bar" />
              <button className="panel-mini" onPointerDown={(e) => e.stopPropagation()} onClick={() => setPanelMin((v) => !v)}
                aria-label={panelMin ? T('panel.expand') : T('panel.collapse')} title={panelMin ? T('panel.expand') : T('panel.collapse')}>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">{panelMin ? <path d="M3 5l4 4 4-4" /> : <path d="M3 9l4-4 4 4" />}</svg>
              </button>
            </div>
          )}
          <button className="panel-close" aria-label="Schließen" onClick={() => { autoOpened.current = false; setPanelOpen(false) }}>
            <svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 3l8 8M11 3l-8 8" /></svg>
          </button>
          <div className="tabs">
            <button className={tab === 'selection' ? 'on' : ''} onClick={() => setTab('selection')}>{T('tab.selection')}</button>
            <button className={tab === 'field' ? 'on' : ''} onClick={() => setTab('field')}>{T('tab.field')}</button>
          </div>

          {tab === 'selection' && (
            <div className="stack sel-panel">
              {sel.length === 0 ? (
                <>
                  <p className="hint">{T('hint.nothing')}</p>
                  <p className="hint small-top">{T('hint.handles')}</p>
                  <div className="sel-quick">
                    <button className={'chip' + (multi ? ' on' : '')} onClick={() => setMulti(!multi)}>{T('label.multi')}</button>
                    <button className="chip" onClick={() => setSelected(viewObjs.map((o) => o.id))}>{T('action.selectAll')}</button>
                  </div>
                </>
              ) : (
                <>
                  <div className="sel-head">
                    <span className="sel-count">{T('hint.count', { n: sel.length })}</span>
                    <button className="icon-btn" onClick={duplicateSelected} aria-label={T('action.duplicate')} title={T('action.duplicate')}>
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><rect x="5" y="5" width="8.5" height="8.5" rx="1.5" /><path d="M11 5V3.5A1.5 1.5 0 0 0 9.5 2h-6A1.5 1.5 0 0 0 2 3.5v6A1.5 1.5 0 0 0 3.5 11H5" /></svg>
                    </button>
                    <button className="icon-btn danger" onClick={deleteSelected} aria-label={T('action.delete')} title={T('action.delete')}>
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.8 9.5h6.4L12 4" /></svg>
                    </button>
                  </div>
                  <div className="sel-quick">
                    <button className={'chip' + (multi ? ' on' : '')} onClick={() => setMulti(!multi)}>{T('label.multi')}</button>
                    {single && <button className="chip" onClick={() => setSelected(viewObjs.filter((o) => o.kind === single.kind && o.color === single.color).map((o) => o.id))}>{T('action.selectSameShort')}</button>}
                    <button className="chip" onClick={() => setSelected(viewObjs.map((o) => o.id))}>{T('action.selectAllShort')}</button>
                  </div>

                  <Field label={T('label.color')}>
                    <div className="swatches">
                      {COLORS.map((c) => (
                        <button key={c} className={'color' + (sel.every((o) => o.color === c) ? ' on' : '')} style={{ background: c }} aria-label={c} onClick={() => setColor(c)} />
                      ))}
                      <label className={'color custom' + (sel.every((o) => o.color === sel[0].color) && !COLORS.includes(sel[0].color) ? ' on' : '')} title={T('label.customColor')}>
                        <input type="color" value={sel[0].color.startsWith('#') ? sel[0].color : '#ffffff'} onChange={(e) => setColor(e.target.value, true)} onBlur={slider.end} />
                      </label>
                    </div>
                  </Field>

                  {(tokens.length > 0 || lines.length > 0) && (
                    <Field label={lines.length && !tokens.length ? T('label.size') : T('size.selection')}>
                      <Stepper value={sel.find((o) => o.kind !== 'zone')?.size ?? 1} min={0.1} max={3} step={0.05} factor={100} unit="%"
                        onStart={slider.start} onEnd={() => { slider.end(); rememberSizes() }}
                        onLive={(v) => slider.live((o) => (o.kind === 'zone' ? o : { ...o, size: v }))} />
                    </Field>
                  )}

                  {rotatables.length > 0 && (
                    <Field label={T('label.rotation')}>
                      <Stepper value={((rotatables[0].rotation % 360) + 360) % 360} min={0} max={359} step={5} factor={1} unit="°"
                        onStart={slider.start} onEnd={() => { slider.end(); rememberRotation() }}
                        onLive={(v) => slider.live((o) => (isRotatable(o) ? { ...o, rotation: v } : o))} />
                    </Field>
                  )}

                  {players.length > 0 && (
                    <>
                      <Field label={T('label.shape')}>
                        <div className="segmented five">
                          {SHAPES.map((s) => (
                            <button key={s} className={players.every((p) => (p.shape ?? 'circle') === s) ? 'on' : ''}
                              onClick={() => {
                                if (s === 'photo' && !players.every((p) => p.photo)) { photoInput.current?.click(); return }
                                update((o) => (o.kind === 'player' ? { ...o, shape: s } : o))
                                if (s !== 'photo') rememberLook(() => ({ shape: s }))
                              }}>
                              <ShapeIcon shape={s} />
                              <span>{T(`shape.${s}`)}</span>
                            </button>
                          ))}
                        </div>
                        <input ref={photoInput} type="file" accept="image/*" hidden onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = '' }} />
                        {players.some((p) => p.shape === 'photo') && (
                          <button className="chip full" onClick={() => photoInput.current?.click()}>{T('action.uploadPhoto')}</button>
                        )}
                      </Field>

                      <details className="sel-more">
                        <summary>{T('kit.pattern')}</summary>
                        <div className="kit-patterns">
                          {KIT_PATTERNS.map((pt) => (
                            <button key={pt} title={T(`kit.p.${pt}`)} className={'kit-pat' + (players.every((p) => (p.pattern ?? 'plain') === pt) ? ' on' : '')}
                              onClick={() => { update((o) => (o.kind === 'player' ? { ...o, pattern: pt, color2: o.color2 ?? o.numColor ?? textOn(o.color) } : o)); rememberLook((o) => ({ pattern: pt, color2: o.color2 ?? o.numColor ?? textOn(o.color) })) }}>
                              <svg width="30" height="30" viewBox="-1.75 -1.6 3.5 3.2" aria-hidden="true">
                                <Jersey id={'ed-pat-' + pt} color={players[0].color} trim={players[0].numColor} pattern={pt} color2={players[0].color2 ?? players[0].numColor ?? textOn(players[0].color)} shadow={false} />
                              </svg>
                            </button>
                          ))}
                        </div>
                        {players.some((p) => (p.pattern ?? 'plain') !== 'plain') && (
                          <div className="mini-swatches pattern-colors">
                            <span className="field-label">{T('kit.shirt2')}</span>
                            {COLORS.map((c) => (
                              <button key={c} aria-label={c} className={'mini' + (players.every((p) => p.color2?.toUpperCase() === c.toUpperCase()) ? ' on' : '')} style={{ background: c }}
                                onClick={() => { update((o) => (o.kind === 'player' ? { ...o, color2: c } : o)); rememberLook(() => ({ color2: c })) }} />
                            ))}
                          </div>
                        )}
                      </details>

                      <label className="switch">
                        <input type="checkbox" checked={players.every((p) => !!p.number)} onChange={(e) => toggleNumbers(e.target.checked)} />
                        <span>{T('label.showNumber')}</span>
                      </label>

                      {single?.kind === 'player' && (
                        <label className="field">{T('link.title')}
                          <select value={single.roleId ? 'role:' + single.roleId : single.playerId ? 'player:' + single.playerId : ''}
                            onChange={(e) => linkTo(e.target.value)}>
                            <option value="">{T('link.free')}</option>
                            {doc.playbookId && (
                              <optgroup label={T('link.roles')}>
                                {allRoles.filter((r) => r.playbook_id === doc.playbookId).map((r) => {
                                  const p = r.player_id ? squad.find((x) => x.id === r.player_id) : undefined
                                  return <option key={r.id} value={'role:' + r.id}>{r.label}{p ? ` – ${p.name}` : ''}</option>
                                })}
                              </optgroup>
                            )}
                            <optgroup label={T('link.players')}>
                              {squad.map((p) => <option key={p.id} value={'player:' + p.id}>{p.number != null ? p.number + ' · ' : ''}{p.name}</option>)}
                            </optgroup>
                          </select>
                        </label>
                      )}
                      {single?.kind === 'player' && single.roleId && (() => {
                        const role = allRoles.find((r) => r.id === single.roleId)
                        if (!role) return null
                        const book = books.find((b) => b.id === role.playbook_id)
                        const used = new Set(allRoles.filter((r) => r.playbook_id === role.playbook_id && r.id !== role.id && r.player_id).map((r) => r.player_id))
                        return (
                          <label className="field role-swap">{T('link.swapIn', { role: role.label })}
                            <select value={role.player_id ?? ''} onChange={async (e) => {
                              const pid = e.target.value || null
                              // Hat die gewählte Spielerin schon eine andere Rolle? Dann tauschen die beiden.
                              const other = pid ? allRoles.find((r) => r.playbook_id === role.playbook_id && r.player_id === pid && r.id !== role.id) : undefined
                              if (other) await saveRole({ id: other.id, player_id: role.player_id })
                              await saveRole({ id: role.id, player_id: pid })
                              scheduleSync(500)
                            }}>
                              <option value="">–</option>
                              {squad.map((p) => <option key={p.id} value={p.id}>{p.number != null ? p.number + ' · ' : ''}{p.name}{used.has(p.id) ? ' ⇄' : ''}</option>)}
                            </select>
                            <span className="hint small-top">{T('link.swapHint', { book: book?.name ?? '' })}</span>
                          </label>
                        )
                      })()}
                      {single?.kind === 'player' && (single.roleId || single.playerId) && (
                        <>
                          <p className="hint small-top">{T('link.linkedTo')}</p>
                          <label className="switch">
                            <input type="checkbox" checked={!!single.name} onChange={(e) => update((o) => ({ ...o, name: e.target.checked ? '#' : '' }))} />
                            <span>{T('link.showName')}</span>
                          </label>
                        </>
                      )}
                      {single?.kind === 'player' && !single.roleId && !single.playerId && (
                        <div className="row">
                          {single.number ? (
                            <label className="field narrow">{T('label.number')}
                              <input value={single.number} maxLength={3} onChange={(e) => update((o) => ({ ...o, number: e.target.value }))} />
                            </label>
                          ) : null}
                          <label className="field grow">{T('label.name')}
                            <input value={single.name ?? ''} maxLength={16} onChange={(e) => update((o) => ({ ...o, name: e.target.value }))} />
                          </label>
                        </div>
                      )}
                    </>
                  )}

                  {texts.length > 0 && (
                    <>
                      {single?.kind === 'text' && (
                        <label className="field">{T('label.text')}
                          <textarea ref={textInput} rows={3} value={single.text ?? ''} onChange={(e) => update((o) => ({ ...o, text: e.target.value }))} />
                        </label>
                      )}
                      <Field label={T('label.textBg')}>
                        <div className="segmented three">
                          {(['dark', 'light', 'none'] as const).map((b) => (
                            <button key={b} className={texts.every((x) => (x.textBg ?? 'dark') === b) ? 'on' : ''} onClick={() => update((o) => (o.kind === 'text' ? { ...o, textBg: b } : o))}>{T(`bg.${b}`)}</button>
                          ))}
                        </div>
                      </Field>
                    </>
                  )}

                  {lines.length > 0 && (
                    <>
                      {lines.some((l) => l.lineStyle !== 'free') && <Field label={T('label.lineType')}>
                        <div className="segmented five">
                          {LINE_STYLES.map((s) => (
                            <button key={s} className={lines.every((l) => l.lineStyle === s) ? 'on' : ''} onClick={() => update((o) => (o.kind === 'line' && o.lineStyle !== 'free' ? { ...o, lineStyle: s } : o))}>
                              <LineIcon style={s} /><span>{T(`line.${s}`)}</span>
                            </button>
                          ))}
                        </div>
                      </Field>}
                      <Field label={T('label.dash')}>
                        <div className="segmented three">
                          {(['solid', 'dashed', 'dotted'] as const).map((d) => (
                            <button key={d} className={lines.every((l) => (l.dash ?? (l.lineStyle === 'run' ? 'dashed' : 'solid')) === d) ? 'on' : ''} onClick={() => update((o) => (o.kind === 'line' ? { ...o, dash: d } : o))}>{T(`dash.${d}`)}</button>
                          ))}
                        </div>
                      </Field>
                      {lines.some((l) => l.lineStyle === 'free') && (
                        <label className="switch"><input type="checkbox" checked={lines.every((l) => l.head !== false)} onChange={(e) => update((o) => (o.kind === 'line' && o.lineStyle === 'free' ? { ...o, head: e.target.checked } : o))} /><span>{T('label.arrowHead')}</span></label>
                      )}
                      <Field label={T('label.lineWidth')}>
                        <Stepper value={lines[0].strokeW ?? 1} min={0.3} max={3} step={0.05} factor={100} unit="%" {...stepperEvents}
                          onLive={(v) => slider.live((o) => (o.kind === 'line' ? { ...o, strokeW: v } : o))} onEnd={() => { slider.end(); rememberSizes() }} />
                      </Field>
                      {lines.some((l) => l.ctrl && l.lineStyle !== 'free') && (
                        <button className="chip full" onClick={() => update((o) => (o.kind === 'line' ? { ...o, ctrl: null } : o))}>{T('action.straighten')}</button>
                      )}
                    </>
                  )}

                  {zones.length > 0 && (
                    <>
                      <Field label={T('label.opacity')}>
                        <Stepper value={zones[0].opacity ?? 0.25} min={0} max={0.8} step={0.05} factor={100} unit="%" {...stepperEvents}
                          onLive={(v) => slider.live((o) => (o.kind === 'zone' ? { ...o, opacity: v } : o))} />
                      </Field>
                      <Field label={T('label.border')}>
                        <div className="segmented three">
                          {(['solid', 'dashed', 'none'] as const).map((b) => (
                            <button key={b} className={zones.every((z) => (z.border ?? 'solid') === b) ? 'on' : ''} onClick={() => update((o) => (o.kind === 'zone' ? { ...o, border: b } : o))}>{T(`border.${b}`)}</button>
                          ))}
                        </div>
                      </Field>
                      {zones.some((z) => (z.border ?? 'solid') !== 'none') && (
                        <Field label={T('label.lineWidth')}>
                          <Stepper value={zones[0].strokeW ?? 1} min={0.3} max={4} step={0.05} factor={100} unit="%" {...stepperEvents}
                            onLive={(v) => slider.live((o) => (o.kind === 'zone' ? { ...o, strokeW: v } : o))} onEnd={() => { slider.end(); rememberSizes() }} />
                        </Field>
                      )}
                      {zones.some((z) => (z.zoneShape ?? 'rect') === 'rect') && (
                        <Field label={T('label.corners')}>
                          <div className="segmented three">
                            {(['square', 'soft', 'round'] as const).map((c) => (
                              <button key={c} className={zones.every((z) => (z.corner ?? 'soft') === c) ? 'on' : ''} onClick={() => update((o) => (o.kind === 'zone' ? { ...o, corner: c } : o))}>{T(`corner.${c}`)}</button>
                            ))}
                          </div>
                        </Field>
                      )}
                    </>
                  )}

                  {isAnim && (
                    <Field label={T('anim.group', { n: step + 1 })}>
                      <label className="switch">
                        <input type="checkbox" checked={sel.every((o) => !o.hidden)} onChange={(e) => update((o) => ({ ...o, hidden: !e.target.checked }))} />
                        <span>{T('anim.visible', { n: step + 1 })}</span>
                      </label>
                      <div className="vis-grid">
                        {(['only', 'from', 'until', 'all'] as VisMode[]).map((m) => (
                          <button key={m} className="chip" onClick={() => commit(setVisibility(latest.current, selected, stepRef.current, m))}>{T(`vis.${m}`)}</button>
                        ))}
                      </div>
                      {step > 0 && sel.length === 1 && sel[0].path && (
                        <button className="chip full" onClick={() => update((o) => ({ ...o, path: undefined }))}>{T('anim.straight')}</button>
                      )}
                    </Field>
                  )}
                </>
              )}

              <hr />
              <Field label={T('size.all')}>
                <Stepper value={doc.globalSize} min={0.1} max={3} step={0.05} factor={100} unit="%" {...stepperEvents}
                  onLive={(v) => { if (!sliderBefore.current) sliderBefore.current = latest.current; preview({ ...latest.current, globalSize: v }) }} />
              </Field>
              <p className="hint small">{T('hint.allSize')}</p>
            </div>
          )}

          {tab === 'field' && (
            <div className="stack">
              <Field label={T('label.view')}>
                <div className="grid3">
                  {VIEWS.map((v) => (
                    <button key={v} className={'chip' + (doc.view === v ? ' on' : '')} onClick={() => setFraming(v, doc.orientation)}>{T(`view.${v}` as TextKey)}</button>
                  ))}
                  <button className={'chip' + (doc.view === 'custom' ? ' on' : '')} onClick={startArea}>{T('view.custom')}</button>
                </div>
                {doc.view === 'wing' && (
                  <div className="wing-pick">
                    {WINGS.map((w) => (
                      <button key={w} className={'chip small' + (wingOf(doc) === w ? ' on' : '')} onClick={() => setWing(w)}>{T(`wing.${w}` as TextKey)}</button>
                    ))}
                  </div>
                )}
              </Field>
              {(doc.view === 'full' || doc.orientation !== 'landscape') && (
                <Field label={T('label.format')}>
                  <div className="segmented two">
                    {(['landscape', 'portrait'] as Orientation[]).map((o) => (
                      <button key={o} className={doc.orientation === o ? 'on' : ''} onClick={() => setFraming(doc.view, o)}>{T(`orient.${o}` as TextKey)}</button>
                    ))}
                  </div>
                </Field>
              )}
              <Field label={T('label.direction')}>
                <div className="segmented two dirs">
                  {DIRECTIONS.filter(([d]) => dirPair(doc).includes(d)).map(([d, arrow]) => (
                    <button key={d} className={doc.direction === d ? 'on' : ''} onClick={() => setDirection(d)} aria-label={d}>{arrow}</button>
                  ))}
                </div>
              </Field>
              <Field label={T('link.playbook')}>
                <label className="field">
                  <select value={doc.playbookId ?? ''} onChange={(e) => setDocField('playbookId', e.target.value || undefined)}>
                    <option value="">{T('link.none')}</option>
                    {books.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </label>
                {doc.playbookId && (
                  <>
                    <div className="field-label" style={{ marginTop: 10 }}>{T('kit.choose')}</div>
                    <div className="segmented three">
                      {(['home', 'away', 'third'] as KitId[]).map((k) => (
                        <button key={k} className={(doc.kit ?? 'home') === k ? 'on' : ''} onClick={() => chooseKit(k)}>{T(`kit.${k}`)}</button>
                      ))}
                    </div>
                    <button className="chip full" onClick={insertLineup}>{T('link.lineup')}</button>
                  </>
                )}
              </Field>
              <Field label={T('label.look')}>
                <div className="grid2">
                  {LOOK_IDS.map((l) => (
                    <button key={l} className={'swatch' + (doc.look === l ? ' on' : '')} onClick={() => setDocField('look', l)}>
                      <span className={`swatch-color look-${l}`} />
                      {T(`look.${l}` as TextKey)}
                    </button>
                  ))}
                </div>
              </Field>
              <button className="chip" onClick={() => { commit(replaceObjects([])); setSelected([]) }}>{T('action.clear')}</button>
            </div>
          )}
        </aside>}
      </div>
    </div>
  )
}

// Regler mit −/+ Knöpfen und Zahlenfeld (für genaue Werte)
function Stepper({ value, min, max, step, factor, unit, onStart, onLive, onEnd, decimals = 0 }: {
  value: number; min: number; max: number; step: number; factor: number; unit: string; decimals?: number
  onStart: () => void; onLive: (v: number) => void; onEnd: () => void
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step))
  const setOnce = (v: number) => { onStart(); onLive(clamp(v)); onEnd() }
  const shown = Number((value * factor).toFixed(decimals))
  return (
    <div className="stepper">
      <button aria-label="−" onClick={() => setOnce(value - step)}>−</button>
      <input type="range" min={min} max={max} step={step} value={value}
        onPointerDown={onStart} onPointerUp={onEnd} onKeyUp={onEnd} onTouchEnd={onEnd}
        onChange={(e) => onLive(Number(e.target.value))} />
      <button aria-label="+" onClick={() => setOnce(value + step)}>+</button>
      <label className="num">
        <input key={shown} type="text" inputMode="decimal" defaultValue={String(shown).replace('.', ',')}
          onBlur={(e) => { const n = Number(e.target.value.replace(',', '.')); if (!Number.isNaN(n) && n !== shown) { onStart(); onLive(Math.min(max, Math.max(min, n / factor))); onEnd() } }}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
        <span>{unit}</span>
      </label>
    </div>
  )
}

function layer(o: BoardObject) {
  if (o.kind === 'zone') return 0
  if (o.kind === 'line') return 1
  if (o.kind === 'goal' || o.kind === 'minigoal' || o.kind === 'ladder') return 2
  if (o.kind === 'ball') return 4
  return 3
}

function RailBtn({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button className={'rail-btn' + (on ? ' on' : '')} onClick={onClick} title={label}>
      <span className="rail-icon">{children}</span>
      <span className="rail-label">{label}</span>
    </button>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="field-block">
      <div className="field-label">{label}</div>
      {children}
    </div>
  )
}

// Kleine Vorschau eines Objekts für Menüs
function Preview({ kind, color }: { kind: ObjKind; color?: string }) {
  const obj: BoardObject = { id: 'p-' + kind, kind, x: 0, y: 0, size: 1, rotation: 0, color: color ?? DEFAULT_COLOR[kind] ?? '#fff' }
  const box = kind === 'goal' ? '-1 -4.5 4.5 9' : kind === 'minigoal' ? '-0.8 -1.6 2.6 3.2' : kind === 'ladder' ? '-2.4 -2.4 4.8 4.8'
    : kind === 'dummy' || kind === 'hurdle' ? '-1.6 -1.6 3.2 3.2' : '-1 -1 2 2'
  const dark = kind === 'goal' || kind === 'minigoal' || kind === 'ring' || kind === 'disc'
  return (
    <svg viewBox={box} width="26" height="26" style={{ background: dark ? '#3D7A28' : 'transparent', borderRadius: 4 }}>
      <BoardItem obj={obj} k={1} hu={1} counter={0} selected={false} showHandles={false} onPointerDown={() => {}} />
    </svg>
  )
}

function LineIcon({ style }: { style: LineStyle }) {
  const d = style === 'dribble' ? 'M2 12 q2.5 -4 5 0 t5 0 t5 0 h3' : style === 'free' ? 'M2 16 C6 4 11 20 15 10 S19 9 20 12' : 'M2 12 h18'
  return (
    <svg width="30" height="24" viewBox="0 0 30 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      {style === 'shot' ? <><path d="M2 10 h18" /><path d="M2 14 h18" /></> : <path d={d} strokeDasharray={style === 'run' ? '3 3' : undefined} />}
      {style !== 'line' && <path d="M20 7 l7 5 -7 5z" fill="currentColor" stroke="none" />}
    </svg>
  )
}

// Liegt der Punkt nahe am Rand einer Zone? (dann ist die Zone gemeint, nicht ihr Inneres)
function nearZoneEdge(z: BoardObject, p: Pt, tol: number) {
  const pts = z.points ?? []
  if (pts.length < 2) return false
  if ((z.zoneShape ?? 'rect') === 'free') {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length]
      const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L))
      if (Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y) < tol) return true
    }
    return false
  }
  const x0 = Math.min(pts[0].x, pts[1].x), x1 = Math.max(pts[0].x, pts[1].x), y0 = Math.min(pts[0].y, pts[1].y), y1 = Math.max(pts[0].y, pts[1].y)
  if (z.zoneShape === 'ellipse') {
    const rx = (x1 - x0) / 2, ry = (y1 - y0) / 2, cx = x0 + rx, cy = y0 + ry
    const r = Math.hypot((p.x - cx) / (rx || 1), (p.y - cy) / (ry || 1))
    return Math.abs(r - 1) * Math.min(rx, ry) < tol
  }
  return Math.min(Math.abs(p.x - x0), Math.abs(p.x - x1), Math.abs(p.y - y0), Math.abs(p.y - y1)) < tol
}

function ZoneIcon({ shape }: { shape: ZoneShape }) {
  return (
    <svg width="26" height="24" viewBox="0 0 26 24" fill="rgba(120,130,140,0.18)" stroke="currentColor" strokeWidth="1.8">
      {shape === 'rect' && <rect x="3" y="4" width="20" height="16" rx="2" />}
      {shape === 'ellipse' && <ellipse cx="13" cy="12" rx="10" ry="8" />}
      {shape === 'free' && <path d="M4 14 Q3 5 11 5 Q17 3 21 8 Q25 15 17 19 Q8 22 4 14Z" />}
    </svg>
  )
}

function ShapeIcon({ shape }: { shape: Shape }) {
  return (
    <svg width="22" height="22" viewBox="-2 -2.4 4 4.4">
      <BoardItem obj={{ id: 'ic-' + shape, kind: 'player', x: 0, y: 0, size: 0.85, rotation: 0, color: '#D93A40', shape, number: '' }} k={1} hu={1} counter={0} selected={false} showHandles={false} onPointerDown={() => {}} />
    </svg>
  )
}
