// Eine Übung: Titel, Kategorie, Dauer, Grafik und Beschreibung.
// Wird im Training und in der Übungsbibliothek verwendet.
import { useEffect, useMemo, useRef, useState } from 'react'
import { db, type BoardRow, type PlayerRow, type RoleRow } from '../data/db'
import { useLive } from '../data/useLive'
import { makeRoster, resolve, type Roster } from '../data/roster'
import { t, type Lang, type TextKey } from '../i18n'
import { EMPTY_DOC, byLayer, type BoardDoc } from '../model'
import { Pitch } from '../pitch/Pitch'
import { BoardItem } from '../board/Objects'
import { viewObjects } from '../anim/timeline'
import { exportPNG } from '../export/exporter'
import { blobFromClipboard, blobFromPaste, catOf, newCategory, storeImage, useImage } from './data'
import { sanitize, type Cat, type Exercise } from './model'
import { Icon, Menu, Modal, toast } from './ui'

interface Props {
  ex: Exercise
  lang: Lang
  cats: Cat[]
  index?: number
  timeRange?: string
  onChange: (patch: Partial<Exercise>) => void
  onMove?: (dir: -1 | 1) => void
  canUp?: boolean
  canDown?: boolean
  onDuplicate?: () => void
  onSaveLib?: () => void
  onDelete?: () => void
}

export function ExerciseCard({ ex, lang, cats, index, timeRange, onChange, onMove, canUp, canDown, onDuplicate, onSaveLib, onDelete }: Props) {
  const T = (k: TextKey, v?: Record<string, string | number>) => t(k, lang, v)
  const cat = catOf(cats, ex.cat, lang)
  const [busy, setBusy] = useState(false)

  const take = async (blob: Blob | null) => {
    if (!blob) return
    setBusy(true)
    try { onChange({ img: await storeImage(blob) }) } catch { toast(T('tr.badImage'), true) } finally { setBusy(false) }
  }

  return (
    <div className="tp-ex" style={{ '--c': cat.color } as React.CSSProperties}
      onPaste={(e) => { const b = blobFromPaste(e); if (b) { e.preventDefault(); take(b) } }}>
      <div className="tp-ex-head">
        {index != null && <span className="tp-ex-num">{String(index + 1).padStart(2, '0')}</span>}
        <input className="tp-ex-title" placeholder={T('tr.exTitle')} value={ex.title} onChange={(e) => onChange({ title: e.target.value })} />
        <div className="tp-ex-tools">
          {onMove && <button type="button" className="tp-icon-btn" title={T('tr.moveUp')} disabled={!canUp} onClick={() => onMove(-1)}><Icon name="up" /></button>}
          {onMove && <button type="button" className="tp-icon-btn" title={T('tr.moveDown')} disabled={!canDown} onClick={() => onMove(1)}><Icon name="down" /></button>}
          <Menu items={[
            onDuplicate && { label: T('action.duplicate'), icon: 'copy', onClick: onDuplicate },
            onSaveLib && { label: T('tr.saveLib'), icon: 'book', onClick: onSaveLib },
            onDelete && { label: T('action.delete'), icon: 'trash', danger: true, onClick: onDelete },
          ]} />
        </div>
      </div>
      <div className="tp-ex-meta">
        <CategorySelect value={ex.cat} cats={cats} lang={lang} onPick={(cat) => onChange({ cat })} />
        <div className="tp-dur">
          <button type="button" className="tp-icon-btn" title="−5" onClick={() => onChange({ dur: Math.max(0, (Number(ex.dur) || 0) - 5) })}>−</button>
          <input inputMode="numeric" value={ex.dur} onChange={(e) => onChange({ dur: Math.max(0, Math.min(240, Number(e.target.value.replace(/\D/g, '')) || 0)) })} />
          <span>{T('tr.minutes', { n: '' }).trim()}</span>
          <button type="button" className="tp-icon-btn" title="+5" onClick={() => onChange({ dur: (Number(ex.dur) || 0) + 5 })}>+</button>
        </div>
        {timeRange && <span className="tp-ex-time">{timeRange}</span>}
      </div>
      <div className="tp-ex-body">
        <ImageZone id={ex.img} busy={busy} lang={lang} onTake={take} onRemove={() => onChange({ img: null })} />
        <RichText key={ex.id} html={ex.desc} lang={lang} onChange={(desc) => onChange({ desc })} />
      </div>
    </div>
  )
}

/* ---------- Kategorie ---------- */
function CategorySelect({ value, cats, lang, onPick }: { value: string; cats: Cat[]; lang: Lang; onPick: (id: string) => void }) {
  const c = cats.find((x) => x.id === value)
  return (
    <select className={'tp-cat' + (c ? '' : ' empty')} style={{ '--c': c?.color ?? '#A1A6B0' } as React.CSSProperties} value={value}
      onChange={async (e) => {
        if (e.target.value !== '__new') return onPick(e.target.value)
        const name = window.prompt(t('tr.categoryName', lang))?.trim()
        if (name) onPick(await newCategory(name, cats))
      }}>
      <option value="">{t('tr.chooseCategory', lang)}</option>
      {cats.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      {value && !c && <option value={value}>{t('tr.deletedCat', lang)}</option>}
      <option value="__new">{t('tr.newCategory', lang)}</option>
    </select>
  )
}

/* ---------- Beschreibung mit einfacher Formatierung ---------- */
function RichText({ html, lang, onChange }: { html: string; lang: Lang; onChange: (html: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  // Nur von außen setzen (erstes Laden / Abgleich), nie während man tippt
  useEffect(() => {
    const el = ref.current
    if (el && document.activeElement !== el && el.innerHTML !== html) el.innerHTML = sanitize(html)
  }, [html])
  const emit = () => ref.current && onChange(sanitize(ref.current.innerHTML))
  const cmd = (c: string, arg?: string) => (e: React.MouseEvent) => {
    e.preventDefault()
    ref.current?.focus()
    document.execCommand(c, false, arg)
    emit()
  }
  const T = (k: TextKey) => t(k, lang)
  return (
    <div className="tp-rt">
      <div className="tp-rt-bar">
        <button type="button" title={T('tr.bold')} onMouseDown={cmd('bold')}><Icon name="bold" size={15} /></button>
        <button type="button" title={T('tr.italic')} onMouseDown={cmd('italic')}><Icon name="italic" size={15} /></button>
        <button type="button" title={T('tr.list')} onMouseDown={cmd('insertUnorderedList')}><Icon name="list" size={15} /></button>
        <button type="button" title={T('tr.olist')} onMouseDown={cmd('insertOrderedList')}><Icon name="olist" size={15} /></button>
        <span className="tp-rt-sep" />
        <button type="button" className="txt" onMouseDown={cmd('insertHTML', `<p><b>${T('tr.coaching')}:</b></p><ul><li>&#8203;</li></ul>`)}>
          <Icon name="target" size={14} />{T('tr.coaching')}
        </button>
      </div>
      <div ref={ref} className="tp-rt-area" contentEditable suppressContentEditableWarning data-placeholder={T('tr.descHint')}
        onInput={emit} onBlur={emit}
        onPaste={(e) => {
          if (blobFromPaste(e)) return // Bild → übernimmt die Karte
          e.preventDefault()
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'))
        }} />
    </div>
  )
}

/* ---------- Grafik ---------- */
function ImageZone({ id, busy, lang, onTake, onRemove }: { id: string | null; busy: boolean; lang: Lang; onTake: (b: Blob | null) => void; onRemove: () => void }) {
  const src = useImage(id)
  const file = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false)
  const [pick, setPick] = useState(false)
  const T = (k: TextKey) => t(k, lang)
  const paste = async () => {
    try { onTake(await blobFromClipboard(lang)) } catch (e) { toast((e as Error).message, true) }
  }
  return (
    <div className={'tp-img' + (drag ? ' drag' : '') + (busy ? ' busy' : '')} tabIndex={0}
      onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); onTake([...e.dataTransfer.files].find((f) => f.type.startsWith('image/')) ?? null) }}>
      {id ? (
        <div className="tp-img-view">{src ? <img src={src} alt="" /> : <span className="tp-muted small">{T('tr.imgMissing')}</span>}</div>
      ) : (
        <div className="tp-img-empty">
          <Icon name="image" size={26} />
          <div>{T('tr.imgPaste')}</div>
          <small>{T('tr.imgHint')}</small>
        </div>
      )}
      <div className="tp-img-actions">
        <button type="button" className="tp-btn small" onClick={paste}><Icon name="clipboard" size={14} />{T('tr.paste')}</button>
        <button type="button" className="tp-btn small" onClick={() => file.current?.click()}><Icon name="folder" size={14} />{T('tr.file')}</button>
        <button type="button" className="tp-btn small" onClick={() => setPick(true)} title={T('tr.pickBoard')}><Icon name="pitch" size={14} />{T('tr.fromBoard')}</button>
        {id && <button type="button" className="tp-btn small icon danger" title={T('tr.removeImg')} onClick={onRemove}><Icon name="trash" size={14} /></button>}
      </div>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { onTake(e.target.files?.[0] ?? null); e.target.value = '' }} />
      {busy && <div className="tp-img-busy">{T('tr.imgBusy')}</div>}
      {pick && <BoardPicker lang={lang} onClose={() => setPick(false)} onBlob={(b) => { setPick(false); onTake(b) }} />}
    </div>
  )
}

/* ---------- Grafik aus der Taktiktafel übernehmen ---------- */
function BoardPicker({ lang, onClose, onBlob }: { lang: Lang; onClose: () => void; onBlob: (b: Blob) => void }) {
  const boards = useLive(() => db.boards.toArray().then((b) => b.filter((x) => !x.deleted).sort((a, b) => b.updated_at.localeCompare(a.updated_at))), [], [] as BoardRow[])
  const squad = useLive(() => db.players.toArray(), [], [] as PlayerRow[])
  const roles = useLive(() => db.roles.toArray(), [], [] as RoleRow[])
  const roster = useMemo(() => makeRoster(squad, roles), [squad, roles])
  const [q, setQ] = useState('')
  const [steps, setSteps] = useState<Record<string, number>>({})
  const [making, setMaking] = useState(false)
  const T = (k: TextKey) => t(k, lang)
  const shown = boards.filter((b) => !q || b.title.toLowerCase().includes(q.toLowerCase()))

  const choose = async (b: BoardRow) => {
    setMaking(true)
    try {
      const doc = { ...EMPTY_DOC, ...b.data }
      const r = await exportPNG(doc, steps[b.id] ?? 0, b.title, (o) => resolve(o, roster), 1600)
      onBlob(r.blob)
    } catch { toast(T('tr.badImage'), true); setMaking(false) }
  }

  return (
    <Modal title={T('tr.pickBoard')} onClose={onClose} wide>
      <p className="tp-muted small">{T('tr.pickBoardHint')}</p>
      <input className="tp-input" type="search" placeholder={T('tr.search')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="tp-board-grid">
        {shown.length === 0 && <p className="tp-muted">{T('tr.nothing')}</p>}
        {shown.map((b) => {
          const n = b.data.steps?.length ?? 0
          return (
            <div key={b.id} className="tp-board-card">
              <button type="button" className="tp-board-open" disabled={making} onClick={() => choose(b)}>
                <Thumb doc={b.data} roster={roster} step={steps[b.id] ?? 0} />
                <span>{b.title || T('label.untitled')}</span>
              </button>
              {n > 1 && (
                <select className="tp-input small" value={steps[b.id] ?? 0} onChange={(e) => setSteps({ ...steps, [b.id]: Number(e.target.value) })}>
                  {Array.from({ length: n }, (_, i) => <option key={i} value={i}>{T('tr.step')} {i + 1}</option>)}
                </select>
              )}
            </div>
          )
        })}
      </div>
      {making && <div className="tp-muted small">{T('tr.making')}</div>}
    </Modal>
  )
}

function Thumb({ doc, roster, step }: { doc: BoardDoc; roster: Roster; step: number }) {
  const d = { ...EMPTY_DOC, ...doc }
  return (
    <div className="thumb">
      <Pitch view={d.view} orientation={d.orientation} direction={d.direction} look={d.look}>
        {({ u, counter }) => byLayer(viewObjects(d, step).filter((o) => !o.hidden).map((o) => resolve(o, roster))).map((o) => (
          <BoardItem key={o.id} obj={o} k={1.0 * d.globalSize} hu={u} counter={counter} selected={false} showHandles={false} onPointerDown={() => {}} />
        ))}
      </Pitch>
    </div>
  )
}
