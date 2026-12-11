// Bibliothek: links Ordner, rechts alle Grafiken als Vorschaukarten.
import { useMemo, useState } from 'react'
import { db, createBoard, createFolder, updateBoard, updateFolder, type BoardRow, type FolderRow, type PlayerRow, type RoleRow } from '../data/db'
import { makeRoster, resolve, type Roster } from '../data/roster'
import { useLive } from '../data/useLive'
import { scheduleSync } from '../data/sync'
import { t, type Lang, type TextKey } from '../i18n'
import { EMPTY_DOC, byLayer, type BoardDoc } from '../model'
import { Pitch } from '../pitch/Pitch'
import { BoardItem } from '../board/Objects'
import { viewObjects } from '../anim/timeline'
import { usePrint, type PerPage } from '../print/PrintSheet'

const ALL = '__all__', UNFILED = '__none__'

interface Props {
  lang: Lang
  setLang: (l: Lang) => void
  onOpen: (id: string) => void
  onTeam: () => void
  onTraining: () => void
  onLogout: () => void
  syncBadge: React.ReactNode
  email: string
  installPrompt: (() => void) | null
}

export function Library({ lang, setLang, onOpen, onTeam, onTraining, onLogout, syncBadge, email, installPrompt }: Props) {
  const T = (k: TextKey, v?: Record<string, string | number>) => t(k, lang, v)
  const folders = useLive(() => db.folders.toArray().then((f) => f.filter((x) => !x.deleted).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name))), [], [] as FolderRow[])
  const boards = useLive(() => db.boards.toArray().then((b) => b.filter((x) => !x.deleted).sort((a, b) => b.updated_at.localeCompare(a.updated_at))), [], [] as BoardRow[])
  const squad = useLive(() => db.players.toArray(), [], [] as PlayerRow[])
  const roles = useLive(() => db.roles.toArray(), [], [] as RoleRow[])
  const roster = useMemo(() => makeRoster(squad, roles), [squad, roles])
  const [active, setActive] = useState<string>(() => localStorage.getItem('taktiktafel.ordner') ?? ALL)
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState<string | null>(null)
  // Drucken: Auswahlmodus
  const [printSel, setPrintSel] = useState<string[] | null>(null)
  const [per, setPer] = useState<PerPage>(() => (Number(localStorage.getItem('taktiktafel.proSeite')) || 4) as PerPage)
  const [allSteps, setAllSteps] = useState(false)
  const [white, setWhite] = useState(false)
  const printer = usePrint(lang)
  const togglePrint = (id: string) => setPrintSel((s) => (s ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : s))
  const doPrint = () => {
    if (!printSel?.length) return
    try { localStorage.setItem('taktiktafel.proSeite', String(per)) } catch { /* egal */ }
    const chosen = printSel.map((id) => shown.find((b) => b.id === id)).filter((b): b is BoardRow => !!b)
    printer.start(chosen, per, allSteps, white, (o) => resolve(o, roster)).then(() => setPrintSel(null))
  }

  const pick = (id: string) => { setActive(id); try { localStorage.setItem('taktiktafel.ordner', id) } catch { /* egal */ } }
  const changed = () => scheduleSync(300)

  const shown = useMemo(() => boards.filter((b) =>
    (active === ALL || (active === UNFILED ? !b.folder_id || !folders.some((f) => f.id === b.folder_id) : b.folder_id === active)) &&
    (!query || b.title.toLowerCase().includes(query.toLowerCase()))), [boards, folders, active, query])

  const activeName = active === ALL ? T('lib.all') : active === UNFILED ? T('lib.unfiled') : folders.find((f) => f.id === active)?.name ?? T('lib.all')

  const newGraphic = async () => {
    const folder = active !== ALL && active !== UNFILED ? active : null
    const row = await createBoard({ ...EMPTY_DOC }, '', folder)
    changed()
    onOpen(row.id)
  }
  const newFolder = async () => {
    const name = window.prompt(T('lib.folderName'))?.trim()
    if (!name) return
    const f = await createFolder(name)
    changed(); pick(f.id)
  }
  const renameFolder = async (f: FolderRow) => {
    const name = window.prompt(T('lib.newName'), f.name)?.trim()
    if (name) { await updateFolder(f.id, { name }); changed() }
  }
  const deleteFolder = async (f: FolderRow) => {
    if (!window.confirm(T('lib.confirmDeleteFolder', { name: f.name }))) return
    await updateFolder(f.id, { deleted: true })
    for (const b of boards.filter((x) => x.folder_id === f.id)) await updateBoard(b.id, { folder_id: null })
    changed(); pick(ALL)
  }
  const boardAction = async (b: BoardRow, action: string) => {
    setMenu(null)
    if (action === 'rename') {
      const title = window.prompt(T('lib.newName'), b.title)
      if (title !== null) await updateBoard(b.id, { title: title.trim() })
    } else if (action === 'duplicate') {
      await createBoard(structuredClone(b.data), b.title ? `${b.title} (2)` : '', b.folder_id)
    } else if (action === 'delete') {
      if (!window.confirm(T('lib.confirmDelete', { name: b.title || T('label.untitled') }))) return
      await updateBoard(b.id, { deleted: true })
    } else if (action.startsWith('move:')) {
      const target = action.slice(5)
      await updateBoard(b.id, { folder_id: target === UNFILED ? null : target })
    }
    changed()
  }

  const count = (id: string) => boards.filter((b) => (id === ALL ? true : id === UNFILED ? !b.folder_id : b.folder_id === id)).length

  return (
    <div className="library" onClick={() => setMenu(null)}>
      <aside className="lib-side">
        <div className="lib-brand">
          <div className="lib-logo">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#fff" strokeWidth="1.6"><rect x="2" y="3" width="16" height="14" rx="1.5" /><line x1="10" y1="3" x2="10" y2="17" /><circle cx="10" cy="10" r="2.6" /></svg>
          </div>
          {T('app.title')}
        </div>
        <input className="lib-search" type="search" placeholder={T('lib.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="lib-section">{T('lib.folders')}</div>
        <nav className="lib-folders">
          {[{ id: ALL, name: T('lib.all') }, ...folders, { id: UNFILED, name: T('lib.unfiled') }].map((f) => {
            const real = f.id !== ALL && f.id !== UNFILED
            return (
              <div key={f.id} className={'folder' + (active === f.id ? ' on' : '')}>
                <button className="folder-main" onClick={() => pick(f.id)}>
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M1.5 4.5v8a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1H8L6.5 3h-4a1 1 0 0 0-1 1.5z" /></svg>
                  <span className="folder-name">{f.name}</span>
                  <span className="folder-count">{count(f.id)}</span>
                </button>
                {real && active === f.id && (
                  <span className="folder-tools">
                    <button aria-label={T('lib.rename')} title={T('lib.rename')} onClick={() => renameFolder(f as FolderRow)}>
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M11 2.5l2.5 2.5L6 12.5 3 13l.5-3z" /></svg>
                    </button>
                    <button aria-label={T('action.delete')} title={T('action.delete')} onClick={() => deleteFolder(f as FolderRow)}>
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.8 9.5h6.4L12 4" /></svg>
                    </button>
                  </span>
                )}
              </div>
            )
          })}
          <button className="folder-add" onClick={newFolder}>+ {T('lib.newFolder')}</button>
        </nav>
        <button className="team-link" onClick={onTeam}>
          <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="6" cy="5" r="2.5" /><path d="M1.5 14c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4" /><circle cx="11.5" cy="5.5" r="2" /><path d="M12 10c1.6.3 2.6 1.6 2.6 3.5" /></svg>
          {T('team.nav')}
        </button>
        <button className="team-link" onClick={onTraining}>
          <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="2.5" width="12" height="11.5" rx="1.5" /><path d="M2 6h12M5.5 1v3M10.5 1v3M5 9h2M9 9h2M5 11.5h2" /></svg>
          {T('tr.nav')}
        </button>
        <div className="lib-foot">
          {installPrompt && <button className="chip full" onClick={installPrompt}>{T('lib.install')}</button>}
          <div className="lang">
            {(['de', 'fr', 'en'] as Lang[]).map((l) => (
              <button key={l} className={'chip small' + (lang === l ? ' on' : '')} onClick={() => setLang(l)}>{l.toUpperCase()}</button>
            ))}
          </div>
          <div className="lib-user">{email}</div>
          <button className="link" onClick={onLogout}>{T('lib.logout')}</button>
        </div>
      </aside>

      <main className="lib-main">
        <div className="lib-head">
          <div>
            <div className="lib-crumb">{T('nav.library')}</div>
            <h1>{activeName}</h1>
          </div>
          <div className="lib-head-right">
            {syncBadge}
            <button className="chip print-chip" onClick={() => setPrintSel(printSel ? null : [])}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 6V2h8v4M4 12H2.5V7a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v5H12" /><rect x="4" y="9.5" width="8" height="4.5" /></svg>
              {T('print.button')}
            </button>
            <button className="primary" onClick={newGraphic}>+ {T('lib.newGraphic')}</button>
          </div>
        </div>

        {shown.length === 0 ? (
          <p className="hint lib-empty">{T('lib.empty')}</p>
        ) : (
          <div className="lib-grid">
            {shown.map((b) => (
              <div key={b.id} className={'card' + (printSel?.includes(b.id) ? ' picked' : '')}>
                <button className="card-open" onClick={() => (printSel ? togglePrint(b.id) : onOpen(b.id))}>
                  {printSel && <span className={'pick-check' + (printSel.includes(b.id) ? ' on' : '')}>✓</span>}
                  <Thumb doc={b.data} roster={roster} />
                  <span className="card-badge">{b.kind === 'animation' ? T('lib.animation') : T('lib.graphic')}</span>
                </button>
                <div className="card-foot">
                  <button className="card-title" onClick={() => (printSel ? togglePrint(b.id) : onOpen(b.id))}>
                    <span>{b.title || T('label.untitled')}</span>
                    <small>{new Date(b.updated_at).toLocaleString(lang === 'en' ? 'en-GB' : lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>
                  </button>
                  <div className="card-menu-wrap" onClick={(e) => e.stopPropagation()}>
                    <button className="card-dots" aria-label="Menü" onClick={() => setMenu(menu === b.id ? null : b.id)}>⋯</button>
                    {menu === b.id && (
                      <div className="card-menu">
                        <button onClick={() => boardAction(b, 'rename')}>{T('lib.rename')}</button>
                        <button onClick={() => boardAction(b, 'duplicate')}>{T('action.duplicate')}</button>
                        <div className="card-menu-label">{T('lib.move')}</div>
                        {folders.map((f) => (
                          <button key={f.id} className={b.folder_id === f.id ? 'on' : ''} onClick={() => boardAction(b, 'move:' + f.id)}>{f.name}</button>
                        ))}
                        <button className={!b.folder_id ? 'on' : ''} onClick={() => boardAction(b, 'move:' + UNFILED)}>{T('lib.unfiled')}</button>
                        <button className="danger" onClick={() => boardAction(b, 'delete')}>{T('action.delete')}</button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
        {printSel && (
          <div className="print-bar" onClick={(e) => e.stopPropagation()}>
            <div className="print-bar-info">
              <b>{printSel.length ? T('print.selected', { n: printSel.length }) : T('print.choose')}</b>
              <button className="link" onClick={() => setPrintSel(printSel.length === shown.length ? [] : shown.map((b) => b.id))}>{T('print.all')}</button>
            </div>
            <div className="print-bar-opts">
              <span className="field-label">{T('print.perPage')}</span>
              <div className="segmented four small">
                {([1, 2, 4, 6] as PerPage[]).map((n) => <button key={n} className={per === n ? 'on' : ''} onClick={() => setPer(n)}>{n}</button>)}
              </div>
              <label className="switch"><input type="checkbox" checked={allSteps} onChange={(e) => setAllSteps(e.target.checked)} /><span>{T('print.allSteps')}</span></label>
              <label className="switch"><input type="checkbox" checked={white} onChange={(e) => setWhite(e.target.checked)} /><span>{T('print.white')}</span></label>
            </div>
            <div className="print-bar-actions">
              <button className="link" onClick={() => setPrintSel(null)}>{T('print.cancel')}</button>
              <button className="primary" disabled={!printSel.length || printer.progress !== null} onClick={doPrint}>{T('print.go')}</button>
            </div>
            <p className="hint small-top">{T('print.tip')}</p>
          </div>
        )}
      </main>
      {printer.progress !== null && (
        <div className="modal-back"><div className="modal">
          <div className="section-title">{T('print.making')}</div>
          <div className="progress"><div style={{ width: `${Math.round(printer.progress * 100)}%` }} /></div>
        </div></div>
      )}
      {printer.sheet}
    </div>
  )
}

// Kleine Vorschau einer Grafik
function Thumb({ doc, roster }: { doc: BoardDoc; roster: Roster }) {
  const d = { ...EMPTY_DOC, ...doc }
  return (
    <div className="thumb">
      <Pitch view={d.view} orientation={d.orientation} direction={d.direction} look={d.look}>
        {({ u, counter }) => byLayer(viewObjects(d, 0).filter((o) => !o.hidden).map((o) => resolve(o, roster))).map((o) => (
          <BoardItem key={o.id} obj={o} k={1.0 * d.globalSize} hu={u} counter={counter} selected={false} showHandles={false} onPointerDown={() => {}} />
        ))}
      </Pitch>
    </div>
  )
}
