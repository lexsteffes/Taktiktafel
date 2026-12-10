// Etappe 2: Editor mit Spielerinnen, Ball und Material.
// Aufbau: links Werkzeuge, Mitte Spielfeld, rechts Einstellungen.

import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { Pitch, LOOKS, bestDirection, type Direction, type LookId, type Orientation } from './pitch/Pitch'
import type { ViewId } from './pitch/geometry'
import { t, type Lang, type TextKey } from './i18n'
import { BoardItem } from './board/Objects'
import { useHistory } from './board/useHistory'
import {
  COLORS, DEFAULT_COLOR, EMPTY_DOC, makeObject, newId,
  type BoardDoc, type BoardObject, type ObjKind, type PlaceTool, type Shape,
} from './model'

const VIEWS: ViewId[] = ['full', 'half', 'third', 'box', 'wing', 'free', 'small']
const LOOK_IDS = Object.keys(LOOKS) as LookId[]
const MATERIAL: ObjKind[] = ['cone', 'disc', 'pole', 'dummy', 'ring', 'ladder', 'goal', 'minigoal']
const STORE_KEY = 'taktiktafel.entwurf'
const DIRECTIONS: [Direction, string][] = [['up', '↑'], ['right', '→'], ['down', '↓'], ['left', '←']]

type Tool = 'select' | PlaceTool

// Zwischenspeicher im Browser, bis die richtige Datenbank kommt (Etappe 3)
function loadDoc(): BoardDoc {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (raw) {
      const d = { ...EMPTY_DOC, ...JSON.parse(raw) } as BoardDoc
      if (!JSON.parse(raw).direction) { d.orientation = 'landscape'; d.direction = bestDirection(d.view, 'landscape') }
      return d
    }
  } catch { /* nichts gespeichert */ }
  return EMPTY_DOC
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('taktiktafel.lang') as Lang) || 'de')
  const { doc, latest, commit, preview, undo, redo, canUndo, canRedo } = useHistory<BoardDoc>(loadDoc())
  const [tool, setTool] = useState<Tool>('select')
  const [selected, setSelected] = useState<string[]>([])
  const [tab, setTab] = useState<'selection' | 'field'>('selection')
  const [materialOpen, setMaterialOpen] = useState(false)
  const [marquee, setMarquee] = useState<null | { x0: number; y0: number; x1: number; y1: number }>(null)

  const groupRef = useRef<SVGGElement>(null)
  const drag = useRef<null | { start: { x: number; y: number }; before: BoardDoc; ids: string[]; moved: boolean }>(null)
  const sliderBefore = useRef<BoardDoc | null>(null)

  const T = (k: TextKey, v?: Record<string, string | number>) => t(k, lang, v)

  // Automatisch speichern
  useEffect(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(doc)) } catch { /* Speicher voll/gesperrt */ }
  }, [doc])
  useEffect(() => { try { localStorage.setItem('taktiktafel.lang', lang) } catch { /* egal */ } }, [lang])

  const sel = useMemo(() => doc.objects.filter((o) => selected.includes(o.id)), [doc, selected])

  // ---------- Hilfsfunktionen ----------
  const update = (fn: (o: BoardObject) => BoardObject, ids = selected) =>
    commit({ ...latest.current, objects: latest.current.objects.map((o) => (ids.includes(o.id) ? fn(o) : o)) })

  const setDocField = <K extends keyof BoardDoc>(key: K, value: BoardDoc[K]) => commit({ ...latest.current, [key]: value })
  // Ansicht oder Format geändert: passende Spielrichtung vorschlagen, damit das Bild gut gefüllt ist
  const setFraming = (view: ViewId, orientation: Orientation) =>
    commit({ ...latest.current, view, orientation, direction: bestDirection(view, orientation) })

  const deleteSelected = () => {
    if (!selected.length) return
    commit({ ...latest.current, objects: latest.current.objects.filter((o) => !selected.includes(o.id)) })
    setSelected([])
  }

  const duplicateSelected = () => {
    const copies = sel.map((o) => ({ ...o, id: newId(), x: o.x + 3, y: o.y + 3 }))
    commit({ ...latest.current, objects: [...latest.current.objects, ...copies] })
    setSelected(copies.map((c) => c.id))
  }

  // Bildschirm-Punkt -> Meter auf dem Feld
  const toPitch = (e: { clientX: number; clientY: number }) => {
    const g = groupRef.current
    const m = g?.getScreenCTM()
    if (!g || !m) return { x: 0, y: 0 }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { x: p.x, y: p.y }
  }

  // ---------- Finger / Maus / Stift ----------
  const onBackgroundDown = (e: RPointerEvent<SVGSVGElement>) => {
    const p = toPitch(e)
    if (tool !== 'select') {
      const obj = makeObject(tool, p.x, p.y, latest.current.objects)
      commit({ ...latest.current, objects: [...latest.current.objects, obj] })
      setSelected([obj.id])
      return
    }
    if (!e.shiftKey) setSelected([])
    e.currentTarget.setPointerCapture(e.pointerId)
    setMarquee({ x0: p.x, y0: p.y, x1: p.x, y1: p.y })
  }

  const onObjectDown = (e: RPointerEvent, obj: BoardObject) => {
    e.stopPropagation()
    let ids = selected
    if (!selected.includes(obj.id)) {
      ids = e.shiftKey ? [...selected, obj.id] : [obj.id]
      setSelected(ids)
    }
    const svg = (e.currentTarget as SVGGElement).ownerSVGElement
    svg?.setPointerCapture(e.pointerId)
    drag.current = { start: toPitch(e), before: latest.current, ids, moved: false }
  }

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const p = toPitch(e)
    const d = drag.current
    if (d) {
      const dx = p.x - d.start.x, dy = p.y - d.start.y
      if (!d.moved && Math.hypot(dx, dy) < 0.3) return
      d.moved = true
      preview({
        ...d.before,
        objects: d.before.objects.map((o) => (d.ids.includes(o.id) ? { ...o, x: o.x + dx, y: o.y + dy } : o)),
      })
    } else if (marquee) {
      setMarquee({ ...marquee, x1: p.x, y1: p.y })
    }
  }

  const onUp = () => {
    const d = drag.current
    if (d?.moved) commit(latest.current, d.before)
    drag.current = null
    if (marquee) {
      const [xa, xb] = [Math.min(marquee.x0, marquee.x1), Math.max(marquee.x0, marquee.x1)]
      const [ya, yb] = [Math.min(marquee.y0, marquee.y1), Math.max(marquee.y0, marquee.y1)]
      if (xb - xa > 0.5 || yb - ya > 0.5) {
        const inside = latest.current.objects.filter((o) => o.x >= xa && o.x <= xb && o.y >= ya && o.y <= yb).map((o) => o.id)
        setSelected((s) => [...new Set([...s, ...inside])])
      }
      setMarquee(null)
    }
  }

  // Tastatur (am Computer): Entf = löschen, Strg+Z = rückgängig
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected()
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo() }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo() }
      if (e.key === 'Escape') { setSelected([]); setTool('select') }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Schieberegler: während des Ziehens nur Vorschau, beim Loslassen ein Rückgängig-Schritt
  const slider = {
    start: () => { sliderBefore.current = latest.current },
    end: () => { if (sliderBefore.current) commit(latest.current, sliderBefore.current); sliderBefore.current = null },
  }
  const setSizeLive = (v: number) => {
    if (!sliderBefore.current) sliderBefore.current = latest.current
    preview({ ...latest.current, objects: latest.current.objects.map((o) => (selected.includes(o.id) ? { ...o, size: v } : o)) })
  }
  const setGlobalLive = (v: number) => {
    if (!sliderBefore.current) sliderBefore.current = latest.current
    preview({ ...latest.current, globalSize: v })
  }

  const players = sel.filter((o) => o.kind === 'player')
  const single = sel.length === 1 ? sel[0] : null
  const rotatable = sel.some((o) => o.kind !== 'player' && o.kind !== 'ball')

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">{T('app.title')}</div>
        <div className="topbar-actions">
          <button className="icon-btn" onClick={undo} disabled={!canUndo} aria-label={T('action.undo')} title={T('action.undo')}>
            <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M5 4L2 7l3 3" /><path d="M2 7h8a4 4 0 0 1 0 8H7" /></svg>
          </button>
          <button className="icon-btn" onClick={redo} disabled={!canRedo} aria-label={T('action.redo')} title={T('action.redo')}>
            <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M11 4l3 3-3 3" /><path d="M14 7H6a4 4 0 0 0 0 8h3" /></svg>
          </button>
          <div className="lang">
            {(['de', 'fr', 'en'] as Lang[]).map((l) => (
              <button key={l} className={'chip small' + (lang === l ? ' on' : '')} onClick={() => setLang(l)}>{l.toUpperCase()}</button>
            ))}
          </div>
        </div>
      </header>

      <div className="body">
        {/* ---------- Werkzeuge ---------- */}
        <nav className="rail">
          <RailBtn on={tool === 'select'} label={T('tool.select')} onClick={() => { setTool('select'); setMaterialOpen(false) }}>
            <svg width="22" height="22" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M4 3l11 6-5 1.5L8 16z" strokeLinejoin="round" /></svg>
          </RailBtn>
          {(['teamA', 'teamB', 'keeper'] as const).map((k) => (
            <RailBtn key={k} on={tool === k} label={T(`tool.${k}`)} onClick={() => { setTool(k); setMaterialOpen(false) }}>
              <span className="dot" style={{ background: DEFAULT_COLOR[k] }} />
            </RailBtn>
          ))}
          <RailBtn on={tool === 'ball'} label={T('tool.ball')} onClick={() => { setTool('ball'); setMaterialOpen(false) }}>
            <Preview kind="ball" />
          </RailBtn>
          <div className="rail-group">
            <RailBtn on={MATERIAL.includes(tool as ObjKind)} label={T('tool.material')} onClick={() => setMaterialOpen((v) => !v)}>
              <Preview kind="cone" />
            </RailBtn>
            {materialOpen && (
              <div className="flyout">
                {MATERIAL.map((m) => (
                  <button key={m} className={'flyout-item' + (tool === m ? ' on' : '')} onClick={() => { setTool(m); setMaterialOpen(false) }}>
                    <Preview kind={m} />
                    <span>{T(`mat.${m}` as TextKey)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </nav>

        {/* ---------- Spielfeld ---------- */}
        <main className="stage">
          {tool !== 'select' && <div className="toast">{T('hint.place')}</div>}
          <div className="pitch-frame">
            <Pitch
              view={doc.view}
              orientation={doc.orientation}
              direction={doc.direction}
              look={doc.look}
              groupRef={groupRef}
              svgProps={{ onPointerDown: onBackgroundDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp }}
            >
              {({ u, counter }) => (
                <>
                  {doc.objects.map((o) => (
                    <BoardItem key={o.id} obj={o} u={u * doc.globalSize} counter={counter} selected={selected.includes(o.id)} onPointerDown={onObjectDown} />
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
              )}
            </Pitch>
          </div>
        </main>

        {/* ---------- Einstellungen ---------- */}
        <aside className="panel">
          <div className="tabs">
            <button className={tab === 'selection' ? 'on' : ''} onClick={() => setTab('selection')}>{T('tab.selection')}</button>
            <button className={tab === 'field' ? 'on' : ''} onClick={() => setTab('field')}>{T('tab.field')}</button>
          </div>

          {tab === 'selection' && (
            <div className="stack">
              {sel.length === 0 ? (
                <p className="hint">{T('hint.nothing')}</p>
              ) : (
                <>
                  <div className="section-title">{T('hint.count', { n: sel.length })}</div>

                  <Field label={T('label.color')}>
                    <div className="swatches">
                      {COLORS.map((c) => (
                        <button key={c} className={'color' + (sel.every((o) => o.color === c) ? ' on' : '')} style={{ background: c }} aria-label={c} onClick={() => update((o) => ({ ...o, color: c }))} />
                      ))}
                    </div>
                  </Field>

                  {players.length > 0 && (
                    <Field label={T('label.shape')}>
                      <div className="segmented three">
                        {(['circle', 'triangle', 'shirt'] as Shape[]).map((s) => (
                          <button key={s} className={players.every((p) => (p.shape ?? 'circle') === s) ? 'on' : ''} onClick={() => update((o) => (o.kind === 'player' ? { ...o, shape: s } : o))}>
                            {T(`shape.${s}`)}
                          </button>
                        ))}
                      </div>
                    </Field>
                  )}

                  {single?.kind === 'player' && (
                    <div className="row">
                      <label className="field narrow">{T('label.number')}
                        <input value={single.number ?? ''} maxLength={3} onChange={(e) => update((o) => ({ ...o, number: e.target.value }))} />
                      </label>
                      <label className="field grow">{T('label.name')}
                        <input value={single.name ?? ''} maxLength={14} onChange={(e) => update((o) => ({ ...o, name: e.target.value }))} />
                      </label>
                    </div>
                  )}

                  <Field label={`${T('size.selection')} · ${Math.round((sel[0]?.size ?? 1) * 100)} %`}>
                    <input type="range" min={0.5} max={2} step={0.05} value={sel[0]?.size ?? 1}
                      onPointerDown={slider.start} onPointerUp={slider.end} onKeyUp={slider.end}
                      onChange={(e) => setSizeLive(Number(e.target.value))} />
                  </Field>

                  {rotatable && (
                    <Field label={T('label.rotate')}>
                      <div className="segmented two">
                        <button onClick={() => update((o) => ({ ...o, rotation: o.rotation - 45 }))}>⟲ 45°</button>
                        <button onClick={() => update((o) => ({ ...o, rotation: o.rotation + 45 }))}>⟳ 45°</button>
                      </div>
                    </Field>
                  )}

                  <div className="segmented two">
                    <button onClick={duplicateSelected}>{T('action.duplicate')}</button>
                    <button className="danger" onClick={deleteSelected}>{T('action.delete')}</button>
                  </div>
                </>
              )}

              <hr />
              <Field label={`${T('size.all')} · ${Math.round(doc.globalSize * 100)} %`}>
                <input type="range" min={0.5} max={1.8} step={0.05} value={doc.globalSize}
                  onPointerDown={slider.start} onPointerUp={slider.end} onKeyUp={slider.end}
                  onChange={(e) => setGlobalLive(Number(e.target.value))} />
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
                </div>
              </Field>
              <Field label={T('label.format')}>
                <div className="segmented two">
                  {(['landscape', 'portrait'] as Orientation[]).map((o) => (
                    <button key={o} className={doc.orientation === o ? 'on' : ''} onClick={() => setFraming(doc.view, o)}>{T(`orient.${o}` as TextKey)}</button>
                  ))}
                </div>
              </Field>
              <Field label={T('label.direction')}>
                <div className="segmented four">
                  {DIRECTIONS.map(([d, arrow]) => (
                    <button key={d} className={doc.direction === d ? 'on' : ''} onClick={() => setDocField('direction', d)} aria-label={d}>{arrow}</button>
                  ))}
                </div>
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
              <button className="chip" onClick={() => { commit({ ...latest.current, objects: [] }); setSelected([]) }}>{T('action.clear')}</button>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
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
function Preview({ kind }: { kind: ObjKind }) {
  const obj: BoardObject = { id: 'p', kind, x: 0, y: 0, size: 1, rotation: 0, color: DEFAULT_COLOR[kind] ?? '#fff' }
  const box = kind === 'goal' ? '-1 -4.5 4.5 9' : kind === 'minigoal' ? '-0.8 -1.6 2.6 3.2' : kind === 'ladder' ? '-2.4 -2.4 4.8 4.8' : '-1.2 -1.2 2.4 2.4'
  return (
    <svg viewBox={box} width="24" height="24" style={{ background: kind === 'goal' || kind === 'minigoal' ? '#2F8A3B' : 'transparent', borderRadius: 4 }}>
      <BoardItem obj={obj} u={1} counter={0} selected={false} onPointerDown={() => {}} />
    </svg>
  )
}
