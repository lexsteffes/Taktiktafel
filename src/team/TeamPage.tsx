// Kader & Playbooks
//  - Kader: alle Spielerinnen (Name, Nummer, Position, Foto)
//  - Playbooks: Grundordnung mit Rollen; jede Rolle bekommt eine Spielerin.
//    Wird hier eine Spielerin ausgetauscht, ändern sich alle verknüpften Grafiken.

import { useMemo, useRef, useState } from 'react'
import { db, savePlaybook, savePlayer, saveRole, type PlaybookRow, type PlayerRow, type RoleRow } from '../data/db'
import { useLive } from '../data/useLive'
import { scheduleSync } from '../data/sync'
import { FORMATIONS, shortName } from '../data/roster'
import { t, type Lang, type TextKey } from '../i18n'
import { Pitch } from '../pitch/Pitch'
import { BoardItem } from '../board/Objects'
import type { BoardObject, Pt } from '../model'

interface Props { lang: Lang; onBack: () => void; syncBadge: React.ReactNode }

function shrink(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const s = 160, c = document.createElement('canvas'); c.width = s; c.height = s
      const m = Math.min(img.width, img.height)
      c.getContext('2d')!.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, s, s)
      resolve(c.toDataURL('image/jpeg', 0.82))
    }
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })
}

export function TeamPage({ lang, onBack, syncBadge }: Props) {
  const T = (k: TextKey, v?: Record<string, string | number>) => t(k, lang, v)
  const [tab, setTab] = useState<'roster' | 'playbooks'>(() => (localStorage.getItem('taktiktafel.teamtab') as 'roster') || 'roster')
  const pickTab = (x: 'roster' | 'playbooks') => { setTab(x); try { localStorage.setItem('taktiktafel.teamtab', x) } catch { /* egal */ } }
  // feste Reihenfolge (wie angelegt), damit beim Tippen nichts umspringt
  const players = useLive(() => db.players.toArray().then((a) => a.filter((p) => !p.deleted).sort((a, b) => a.sort - b.sort || a.updated_at.localeCompare(b.updated_at))), [], [] as PlayerRow[])

  return (
    <div className="team">
      <header className="topbar">
        <button className="back-btn" onClick={onBack}>
          <svg width="16" height="16" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 2L4 7l5 5" /></svg>
          {T('nav.library')}
        </button>
        <div className="tabs inline">
          <button className={tab === 'roster' ? 'on' : ''} onClick={() => pickTab('roster')}>{T('team.roster')}</button>
          <button className={tab === 'playbooks' ? 'on' : ''} onClick={() => pickTab('playbooks')}>{T('team.playbooks')}</button>
        </div>
        <div className="topbar-actions">{syncBadge}</div>
      </header>
      {tab === 'roster' ? <RosterTab T={T} players={players} /> : <PlaybooksTab T={T} players={players} />}
    </div>
  )
}

type TT = (k: TextKey, v?: Record<string, string | number>) => string
const changed = () => scheduleSync(800)

// ---------------------------------------------------------------------------
// Kader
// ---------------------------------------------------------------------------
function RosterTab({ T, players }: { T: TT; players: PlayerRow[] }) {
  const photoFor = useRef<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const add = async () => {
    await savePlayer({ name: '', number: null, sort: Date.now() }); changed()
    setTimeout(() => (document.querySelector('.roster-row:last-child .num-in') as HTMLInputElement | null)?.focus(), 80)
  }
  const set = async (p: PlayerRow, patch: Partial<PlayerRow>) => { await savePlayer({ ...p, ...patch }); changed() }

  return (
    <div className="roster">
      <div className="roster-head">
        <h1>{T('team.roster')}</h1>
        <button className="primary" onClick={add}>+ {T('team.addPlayer')}</button>
      </div>
      {players.length === 0 && <p className="hint">{T('team.emptyRoster')}</p>}
      <input ref={fileInput} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = ''
        const p = players.find((x) => x.id === photoFor.current)
        if (f && p) set(p, { photo: await shrink(f) })
      }} />
      <div className="roster-list">
        {players.map((p) => (
          <div key={p.id} className="roster-row">
            <button className="avatar" onClick={() => { photoFor.current = p.id; fileInput.current?.click() }} title={T('team.photo')}>
              {p.photo ? <img src={p.photo} alt="" /> : <span>{p.number ?? '+'}</span>}
            </button>
            <input className="num-in" inputMode="numeric" placeholder="Nr." defaultValue={p.number ?? ''} key={'n' + p.id + p.number}
              onBlur={(e) => { const v = e.target.value.trim(); const n = v === '' ? null : Number(v); if (n !== p.number && (n === null || !Number.isNaN(n))) set(p, { number: n }) }} />
            <input className="name-in" placeholder={T('label.name')} defaultValue={p.name} key={'a' + p.id + p.name}
              onBlur={(e) => { if (e.target.value !== p.name) set(p, { name: e.target.value.trim() }) }} />
            <input className="pos-in" placeholder={T('team.position')} defaultValue={p.position ?? ''} key={'p' + p.id + p.position}
              onBlur={(e) => { if (e.target.value !== (p.position ?? '')) set(p, { position: e.target.value.trim() || null }) }} />
            {p.photo && <button className="link" onClick={() => set(p, { photo: null })}>{T('team.removePhoto')}</button>}
            <button className="icon-btn" aria-label={T('action.delete')} onClick={() => { if (window.confirm(T('lib.confirmDelete', { name: p.name || '?' }))) set(p, { deleted: true }) }}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.8 9.5h6.4L12 4" /></svg>
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Playbooks
// ---------------------------------------------------------------------------
function PlaybooksTab({ T, players }: { T: TT; players: PlayerRow[] }) {
  const books = useLive(() => db.playbooks.toArray().then((a) => a.filter((b) => !b.deleted).sort((a, b) => a.name.localeCompare(b.name))), [], [] as PlaybookRow[])
  const allRoles = useLive(() => db.roles.toArray().then((a) => a.filter((r) => !r.deleted)), [], [] as RoleRow[])
  const boards = useLive(() => db.boards.toArray().then((a) => a.filter((b) => !b.deleted)), [], [] as { data: { playbookId?: string } }[])
  const [active, setActive] = useState<string | null>(() => localStorage.getItem('taktiktafel.playbook'))
  const book = books.find((b) => b.id === active) ?? books[0]
  const roles = useMemo(() => allRoles.filter((r) => r.playbook_id === book?.id).sort((a, b) => a.sort - b.sort), [allRoles, book])
  const [selRole, setSelRole] = useState<string | null>(null)
  const role = roles.find((r) => r.id === selRole) ?? null
  const used = boards.filter((b) => b.data?.playbookId === book?.id).length
  const playerById = new Map(players.map((p) => [p.id, p]))

  const pick = (id: string) => { setActive(id); setSelRole(null); try { localStorage.setItem('taktiktafel.playbook', id) } catch { /* egal */ } }

  const createBook = async () => {
    const name = window.prompt(T('team.bookName'))?.trim()
    if (!name) return
    const formation = '4-3-3'
    const b = await savePlaybook({ name, formation })
    let i = 0
    for (const [label, x, y] of FORMATIONS[formation]) await saveRole({ playbook_id: b.id, label, x, y, sort: i++ })
    changed(); pick(b.id)
  }
  const applyFormation = async (f: string) => {
    if (!book) return
    const spots = FORMATIONS[f]
    for (let i = 0; i < spots.length; i++) {
      const [label, x, y] = spots[i]
      if (roles[i]) await saveRole({ ...roles[i], label, x, y, sort: i })
      else await saveRole({ playbook_id: book.id, label, x, y, sort: i })
    }
    await savePlaybook({ ...book, formation: f })
    changed()
  }
  const assign = async (playerId: string | null) => {
    if (!role) return
    // Ist die Spielerin schon auf einer anderen Rolle? Dann tauschen die beiden.
    const other = playerId ? roles.find((r) => r.player_id === playerId && r.id !== role.id) : undefined
    if (other) await saveRole({ ...other, player_id: role.player_id })
    await saveRole({ ...role, player_id: playerId })
    changed()
  }

  // Rollen auf dem Feld verschieben
  const groupRef = useRef<SVGGElement>(null)
  const drag = useRef<null | { id: string; start: Pt; orig: Pt; moved: boolean }>(null)
  const [livePos, setLivePos] = useState<Record<string, Pt>>({})
  const toPitch = (e: { clientX: number; clientY: number }): Pt => {
    const m = groupRef.current?.getScreenCTM()
    if (!m) return { x: 0, y: 0 }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { x: p.x, y: p.y }
  }
  const tokens: BoardObject[] = roles.map((r) => {
    const p = r.player_id ? playerById.get(r.player_id) : undefined
    const pos = livePos[r.id] ?? { x: r.x, y: r.y }
    return {
      id: r.id, kind: 'player', x: pos.x, y: pos.y, size: 1.25, rotation: 0,
      color: r.label.startsWith('TW') ? '#F2C230' : '#D93A40', shape: 'circle',
      number: p?.number != null ? String(p.number) : '', name: p ? shortName(p.name) : r.label,
    }
  })

  if (!book) {
    return (
      <div className="roster">
        <div className="roster-head"><h1>{T('team.playbooks')}</h1><button className="primary" onClick={createBook}>+ {T('team.newBook')}</button></div>
        <p className="hint">{T('team.emptyBooks')}</p>
      </div>
    )
  }

  return (
    <div className="books">
      <aside className="books-list">
        {books.map((b) => (
          <button key={b.id} className={'folder-main' + (b.id === book.id ? ' on' : '')} onClick={() => pick(b.id)}>
            <span className="folder-name">{b.name}</span>
            <span className="folder-count">{b.formation}</span>
          </button>
        ))}
        <button className="folder-add" onClick={createBook}>+ {T('team.newBook')}</button>
        <div className="books-tools">
          <button className="link" onClick={async () => { const n = window.prompt(T('lib.newName'), book.name)?.trim(); if (n) { await savePlaybook({ ...book, name: n }); changed() } }}>{T('lib.rename')}</button>
          <button className="link danger" onClick={async () => { if (window.confirm(T('lib.confirmDelete', { name: book.name }))) { await savePlaybook({ ...book, deleted: true }); changed(); setActive(null) } }}>{T('action.delete')}</button>
        </div>
      </aside>

      <section className="books-pitch">
        <div className="row between wrap">
          <div className="segmented formations">
            {Object.keys(FORMATIONS).map((f) => (
              <button key={f} className={book.formation === f ? 'on' : ''} onClick={() => { if (window.confirm(T('team.confirmFormation', { f }))) applyFormation(f) }}>{f}</button>
            ))}
          </div>
          <button className="chip" onClick={async () => { await saveRole({ playbook_id: book.id, label: T('team.newRole'), x: 52, y: 34, sort: roles.length }); changed() }}>+ {T('team.addRole')}</button>
        </div>
        <div className="books-frame">
          <Pitch view="full" orientation="portrait" direction="up" look="across" groupRef={groupRef}
            svgProps={{
              onPointerMove: (e) => {
                const d = drag.current; if (!d) return
                const p = toPitch(e)
                if (!d.moved && Math.hypot(p.x - d.start.x, p.y - d.start.y) < 0.5) return
                d.moved = true
                setLivePos({ [d.id]: { x: d.orig.x + p.x - d.start.x, y: d.orig.y + p.y - d.start.y } })
              },
              onPointerUp: async () => {
                const d = drag.current; drag.current = null
                if (d?.moved && livePos[d.id]) { const r = roles.find((x) => x.id === d.id)!; await saveRole({ ...r, ...livePos[d.id] }); changed() }
                setLivePos({})
              },
              onPointerDown: () => setSelRole(null),
            }}>
            {({ u, counter }) => tokens.map((o) => (
              <BoardItem key={o.id} obj={o} k={1.0} hu={u} counter={counter} selected={o.id === selRole} showHandles={false}
                onPointerDown={(e) => {
                  e.stopPropagation(); setSelRole(o.id)
                  const svg = (e.currentTarget as SVGElement).ownerSVGElement; svg?.setPointerCapture(e.pointerId)
                  drag.current = { id: o.id, start: toPitch(e), orig: { x: o.x, y: o.y }, moved: false }
                }} />
            ))}
          </Pitch>
        </div>
        <p className="hint small-top">{T('team.dragHint')}</p>
      </section>

      <aside className="books-side">
        {role ? (
          <>
            <label className="field">{T('team.roleName')}
              <input key={role.id + role.label} defaultValue={role.label} onBlur={async (e) => { if (e.target.value.trim() && e.target.value !== role.label) { await saveRole({ ...role, label: e.target.value.trim() }); changed() } }} />
            </label>
            <div className="login-msg">{T('team.affects', { name: book.name, n: used })}</div>
            <div className="field-label">{T('team.pickPlayer')}</div>
            <div className="pick-list">
              {players.map((p) => {
                const on = role.player_id === p.id
                const elsewhere = roles.find((r) => r.player_id === p.id && r.id !== role.id)
                return (
                  <button key={p.id} className={'pick' + (on ? ' on' : '')} onClick={() => assign(on ? null : p.id)}>
                    <span className="pick-num">{p.number ?? '–'}</span>
                    <span className="pick-name">{p.name || '?'}<small>{elsewhere ? elsewhere.label : p.position ?? ''}</small></span>
                    <span className="pick-tag">{on ? T('team.current') : elsewhere ? T('team.swap') : T('team.assign')}</span>
                  </button>
                )
              })}
              {players.length === 0 && <p className="hint">{T('team.emptyRoster')}</p>}
            </div>
            <button className="link danger" onClick={async () => { await saveRole({ ...role, deleted: true }); setSelRole(null); changed() }}>{T('team.deleteRole')}</button>
          </>
        ) : (
          <p className="hint">{T('team.pickRole')}</p>
        )}
      </aside>
    </div>
  )
}
