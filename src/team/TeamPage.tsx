// Kader & Playbooks
//  - Kader: alle Spielerinnen (Name, Nummer, Position, Foto)
//  - Playbooks: Grundordnung mit Rollen; jede Rolle bekommt eine Spielerin.
//    Wird hier eine Spielerin ausgetauscht, ändern sich alle verknüpften Grafiken.

import { useMemo, useRef, useState } from 'react'
import { useEffect } from 'react'
import { db, savePlaybook, savePlayer, saveRole, saveTeam, type PlaybookRow, type PlayerRow, type RoleRow, type TeamRow } from '../data/db'
import { useLive } from '../data/useLive'
import { onSyncState, pulledOnce, scheduleSync, type SyncState } from '../data/sync'
import { supabase } from '../lib/supabase'
import { FORMATIONS, shortName } from '../data/roster'
import { t, type Lang, type TextKey } from '../i18n'
import { Pitch } from '../pitch/Pitch'
import { BoardItem } from '../board/Objects'
import { COLORS, DEFAULT_KITS, type BoardObject, type Kit, type KitId, type KitPattern, type Pt } from '../model'
import { Jersey, KIT_PATTERNS } from '../board/Jersey'

interface Props { lang: Lang; onBack: () => void; syncBadge: React.ReactNode; initialTab?: 'team' | 'roster' | 'playbooks' }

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

export function TeamPage({ lang, onBack, syncBadge, initialTab }: Props) {
  const T = (k: TextKey, v?: Record<string, string | number>) => t(k, lang, v)
  type Tab = 'team' | 'roster' | 'playbooks'
  const [tab, setTab] = useState<Tab>(() => initialTab || (localStorage.getItem('taktiktafel.teamtab') as Tab) || 'roster')
  const pickTab = (x: Tab) => { setTab(x); try { localStorage.setItem('taktiktafel.teamtab', x) } catch { /* egal */ } }

  const teams = useLive(() => db.teams.toArray().then((a) => a.filter((x) => !x.deleted).sort((a, b) => a.name.localeCompare(b.name))), [], null as TeamRow[] | null)
  const [activeId, setActiveId] = useState<string | null>(() => localStorage.getItem('taktiktafel.team'))
  const team = teams?.find((x) => x.id === activeId) ?? teams?.[0] ?? null
  const pickTeam = (id: string) => { setActiveId(id); try { localStorage.setItem('taktiktafel.team', id) } catch { /* egal */ } }

  // Beim ersten Mal automatisch eine Mannschaft anlegen und vorhandene Spielerinnen/Playbooks zuordnen
  const [sync, setSync] = useState<SyncState>('idle')
  useEffect(() => onSyncState(setSync), [])
  useEffect(() => {
    if (!teams) return
    ;(async () => {
      // Angemeldet, aber die Mannschaften wurden noch nie aus der Cloud geladen? Dann warten –
      // sonst entsteht eine leere zweite Mannschaft und der Kader scheint weg zu sein.
      const { data: { session } } = await supabase.auth.getSession()
      const cloudKnown = !session || pulledOnce(session.user.id, 'teams') && pulledOnce(session.user.id, 'players')
      if (!cloudKnown) return
      // Früher automatisch angelegte, leere Mannschaft neben einer echten wieder entfernen
      if (teams.length > 1) {
        const ps = (await db.players.toArray()).filter((p) => !p.deleted)
        const bs = (await db.playbooks.toArray()).filter((b) => !b.deleted)
        const empty = teams.filter((x) => !ps.some((p) => p.team_id === x.id) && !bs.some((b) => b.team_id === x.id))
        const auto = empty.filter((x) => ['Meine Mannschaft', 'Mon équipe', 'My team'].includes(x.name))
        if (auto.length && auto.length < teams.length) {
          for (const x of auto) await saveTeam({ ...x, deleted: true })
          if (auto.some((x) => x.id === activeId)) { const keep = teams.find((x) => !auto.includes(x)); if (keep) pickTeam(keep.id) }
          changed()
          return
        }
      }
      let first = teams[0]
      if (!first) { first = await saveTeam({ name: T('team.defaultName') }); pickTeam(first.id); changed() }
      const loosePlayers = (await db.players.toArray()).filter((p) => !p.team_id)
      for (const p of loosePlayers) await savePlayer({ ...p, team_id: first.id })
      const looseBooks = (await db.playbooks.toArray()).filter((b) => !b.team_id)
      for (const b of looseBooks) await savePlaybook({ ...b, team_id: first.id })
      if (loosePlayers.length || looseBooks.length) changed()
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teams?.length, sync])

  const allPlayers = useLive(() => db.players.toArray().then((a) => a.filter((p) => !p.deleted).sort((a, b) => a.sort - b.sort || a.updated_at.localeCompare(b.updated_at))), [], [] as PlayerRow[])
  // feste Reihenfolge (wie angelegt), damit beim Tippen nichts umspringt
  const players = allPlayers.filter((p) => p.team_id === team?.id)

  const newTeam = async () => {
    const name = window.prompt(T('team.teamName'))?.trim()
    if (!name) return
    const x = await saveTeam({ name }); changed(); pickTeam(x.id); pickTab('team')
  }

  return (
    <div className="team">
      <header className="topbar">
        <button className="back-btn" onClick={onBack}>
          <svg width="16" height="16" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 2L4 7l5 5" /></svg>
          {T('nav.home')}
        </button>
        {teams && teams.length > 0 && (
          <select className="team-select" value={team?.id ?? ''} onChange={(e) => (e.target.value === '__new' ? newTeam() : pickTeam(e.target.value))}>
            {teams.map((x) => <option key={x.id} value={x.id}>{x.name || T('team.defaultName')}</option>)}
            <option value="__new">+ {T('team.newTeam')}</option>
          </select>
        )}
        <div className="tabs inline three">
          <button className={tab === 'team' ? 'on' : ''} onClick={() => pickTab('team')}>{T('team.team')}</button>
          <button className={tab === 'roster' ? 'on' : ''} onClick={() => pickTab('roster')}>{T('team.roster')}</button>
          <button className={tab === 'playbooks' ? 'on' : ''} onClick={() => pickTab('playbooks')}>{T('team.playbooks')}</button>
        </div>
        <div className="topbar-actions">{syncBadge}</div>
      </header>
      {!team ? <div className="splash" />
        : tab === 'team' ? <TeamTab T={T} team={team} onNew={newTeam} onDeleted={() => setActiveId(null)} />
        : tab === 'roster' ? <RosterTab T={T} players={players} team={team} />
        : <PlaybooksTab T={T} players={players} team={team} />}
    </div>
  )
}

type TT = (k: TextKey, v?: Record<string, string | number>) => string
const changed = () => scheduleSync(800)

// ---------------------------------------------------------------------------
// Kader
// ---------------------------------------------------------------------------
function RosterTab({ T, players, team }: { T: TT; players: PlayerRow[]; team: TeamRow }) {
  const photoFor = useRef<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const add = async () => {
    await savePlayer({ team_id: team.id, name: '', number: null, sort: players.reduce((m, p) => Math.max(m, p.sort ?? 0), 0) + 1 }); changed()
    setTimeout(() => (document.querySelector('.roster-row:last-child .num-in') as HTMLInputElement | null)?.focus(), 80)
  }
  // nur die geänderten Felder speichern (nie eine veraltete Kopie der ganzen Zeile)
  const set = async (p: PlayerRow, patch: Partial<PlayerRow>) => { await savePlayer({ id: p.id, ...patch }); changed() }
  const archived = players.filter((p) => p.archived)
  const active = players.filter((p) => !p.archived)
  const [showArchive, setShowArchive] = useState(false)
  const del = (p: PlayerRow) => { if (window.confirm(T('team.confirmDeleteArchived', { name: p.name || '?' }))) set(p, { deleted: true }) }
  const trash = <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.8 9.5h6.4L12 4" /></svg>

  return (
    <div className="roster">
      <div className="roster-head">
        <h1>{T('team.roster')} · {team.name}</h1>
        <button className="primary" onClick={add}>+ {T('team.addPlayer')}</button>
      </div>
      {active.length === 0 && <p className="hint">{T('team.emptyRoster')}</p>}
      <input ref={fileInput} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = ''
        const p = players.find((x) => x.id === photoFor.current)
        if (f && p) set(p, { photo: await shrink(f) })
      }} />
      <div className="roster-list">
        {active.map((p) => (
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
            <button className="icon-btn" aria-label={T('team.archive')} title={T('team.archive') + ' – ' + T('team.archiveHint')} onClick={() => set(p, { archived: true })}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><path d="M2 3.5h12v3H2zM3 6.5v7h10v-7M6.5 9h3" /></svg>
            </button>
            <button className="icon-btn" aria-label={T('action.delete')} title={T('action.delete')} onClick={() => del(p)}>{trash}</button>
          </div>
        ))}
      </div>
      {archived.length > 0 && (
        <div className="roster-archive">
          <button className="link roster-archive-toggle" onClick={() => setShowArchive(!showArchive)}>
            {showArchive ? '▾' : '▸'} {T('team.archivedList', { n: archived.length })}
          </button>
          {showArchive && (
            <>
              <p className="hint">{T('team.archiveHint')}</p>
              <div className="roster-list">
                {archived.map((p) => (
                  <div key={p.id} className="roster-row archived">
                    <span className="avatar">{p.photo ? <img src={p.photo} alt="" /> : <span>{p.number ?? ''}</span>}</span>
                    <span className="arch-name">{p.name || '—'}</span>
                    <span className="arch-pos">{p.position ?? ''}</span>
                    <button className="link" onClick={() => set(p, { archived: false })}>{T('team.restore')}</button>
                    <button className="icon-btn" aria-label={T('action.delete')} title={T('action.delete')} onClick={() => del(p)}>{trash}</button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Playbooks
// ---------------------------------------------------------------------------
function PlaybooksTab({ T, players, team }: { T: TT; players: PlayerRow[]; team: TeamRow }) {
  const allBooks = useLive(() => db.playbooks.toArray().then((a) => a.filter((b) => !b.deleted).sort((a, b) => a.name.localeCompare(b.name))), [], [] as PlaybookRow[])
  const books = allBooks.filter((b) => b.team_id === team.id)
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
    const b = await savePlaybook({ team_id: team.id, name, formation })
    let i = 0
    for (const [label, x, y] of FORMATIONS[formation]) await saveRole({ playbook_id: b.id, label, x, y, sort: i++ })
    changed(); pick(b.id)
  }
  const applyFormation = async (f: string) => {
    if (!book) return
    const spots = FORMATIONS[f]
    for (let i = 0; i < spots.length; i++) {
      const [label, x, y] = spots[i]
      if (roles[i]) await saveRole({ id: roles[i].id, label, x, y, sort: i })
      else await saveRole({ playbook_id: book.id, label, x, y, sort: i })
    }
    await savePlaybook({ id: book.id, formation: f })
    changed()
  }
  const assign = async (playerId: string | null) => {
    if (!role) return
    // Ist die Spielerin schon auf einer anderen Rolle? Dann tauschen die beiden.
    const other = playerId ? roles.find((r) => r.player_id === playerId && r.id !== role.id) : undefined
    if (other) await saveRole({ id: other.id, player_id: role.player_id })
    await saveRole({ id: role.id, player_id: playerId })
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
      ...kitColors(team.kits.home, r.label), shape: 'circle',
      number: p?.number != null ? String(p.number) : '', name: p ? shortName(p.name) : r.label,
    }
  })

  if (!book) {
    return (
      <div className="roster">
        <div className="roster-head"><h1>{T('team.playbooks')} · {team.name}</h1><button className="primary" onClick={createBook}>+ {T('team.newBook')}</button></div>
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
          <button className="link" onClick={async () => { const n = window.prompt(T('lib.newName'), book.name)?.trim(); if (n) { await savePlaybook({ id: book.id, name: n }); changed() } }}>{T('lib.rename')}</button>
          <button className="link danger" onClick={async () => { if (window.confirm(T('lib.confirmDelete', { name: book.name }))) { await savePlaybook({ id: book.id, deleted: true }); changed(); setActive(null) } }}>{T('action.delete')}</button>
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
                if (d?.moved && livePos[d.id]) { await saveRole({ id: d.id, ...livePos[d.id] }); changed() }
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
              <input key={role.id + role.label} defaultValue={role.label} onBlur={async (e) => { if (e.target.value.trim() && e.target.value !== role.label) { await saveRole({ id: role.id, label: e.target.value.trim() }); changed() } }} />
            </label>
            <div className="login-msg">{T('team.affects', { name: book.name, n: used })}</div>
            <div className="field-label">{T('team.pickPlayer')}</div>
            <div className="pick-list">
              {players.filter((p) => !p.archived || p.id === role.player_id).map((p) => {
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
            <button className="link danger" onClick={async () => { await saveRole({ id: role.id, deleted: true }); setSelRole(null); changed() }}>{T('team.deleteRole')}</button>
          </>
        ) : (
          <p className="hint">{T('team.pickRole')}</p>
        )}
      </aside>
    </div>
  )
}

export function kitColors(kit: Kit, roleLabel: string): { color: string; numColor: string; pattern: KitPattern; color2?: string } {
  const gk = /^(TW|GK|G)\b/i.test(roleLabel.trim())
  return gk
    ? { color: kit.keeper, numColor: kit.keeperNumber, pattern: 'plain', color2: undefined }
    : { color: kit.shirt, numColor: kit.number, pattern: kit.pattern ?? 'plain', color2: kit.shirt2 }
}

// ---------------------------------------------------------------------------
// Mannschaft: Name und Trikotfarben
// ---------------------------------------------------------------------------
function TeamTab({ T, team, onNew, onDeleted }: { T: TT; team: TeamRow; onNew: () => void; onDeleted: () => void }) {
  const set = async (patch: Partial<TeamRow>) => { await saveTeam({ id: team.id, ...patch }); changed() }
  const setKit = (id: KitId, patch: Partial<Kit>) => set({ kits: { ...DEFAULT_KITS, ...team.kits, [id]: { ...DEFAULT_KITS[id], ...team.kits[id], ...patch } } })
  const kits: KitId[] = ['home', 'away', 'third']
  return (
    <div className="roster">
      <div className="roster-head">
        <h1>{T('team.team')}</h1>
        <button className="chip" onClick={onNew}>+ {T('team.newTeam')}</button>
      </div>
      <div className="team-form">
        <label className="field">{T('team.teamName')}
          <input key={team.id + team.name} defaultValue={team.name} onBlur={(e) => { if (e.target.value.trim() !== team.name) set({ name: e.target.value.trim() }) }} />
        </label>
        <label className="field">{T('team.shortName')}
          <input key={team.id + (team.short_name ?? '')} defaultValue={team.short_name ?? ''} maxLength={6} placeholder="z. B. LUX" onBlur={(e) => set({ short_name: e.target.value.trim() || null })} />
        </label>
      </div>
      <h2 className="sub">{T('team.kits')}</h2>
      <p className="hint">{T('team.kitsHint')}</p>
      <div className="kits">
        {kits.map((id) => {
          const kit = { ...DEFAULT_KITS[id], ...team.kits?.[id] }
          return (
            <div key={id} className="kit-card">
              <div className="kit-title">{T(`kit.${id}`)}</div>
              <div className="kit-preview">
                <KitShirt id={id + '-f'} shirt={kit.shirt} number={kit.number} n="8" pattern={kit.pattern} color2={kit.shirt2} />
                <KitShirt id={id + '-k'} shirt={kit.keeper} number={kit.keeperNumber} n="1" />
              </div>
              <ColorRow label={T('kit.shirt')} value={kit.shirt} onPick={(c) => setKit(id, { shirt: c })} />
              <div className="color-row">
                <span>{T('kit.pattern')}</span>
                <div className="kit-patterns">
                  {KIT_PATTERNS.map((p) => (
                    <button key={p} title={T(`kit.p.${p}`)} className={'kit-pat' + ((kit.pattern ?? 'plain') === p ? ' on' : '')}
                      onClick={() => setKit(id, { pattern: p, shirt2: kit.shirt2 ?? (kit.number.toUpperCase() === kit.shirt.toUpperCase() ? '#FFFFFF' : kit.number) })}>
                      <KitShirt id={`${id}-p-${p}`} shirt={kit.shirt} number={kit.number} pattern={p} color2={kit.shirt2 ?? kit.number} size={34} />
                    </button>
                  ))}
                </div>
              </div>
              {(kit.pattern ?? 'plain') !== 'plain' && <ColorRow label={T('kit.shirt2')} value={kit.shirt2 ?? kit.number} onPick={(c) => setKit(id, { shirt2: c })} />}
              <ColorRow label={T('kit.number')} value={kit.number} onPick={(c) => setKit(id, { number: c })} />
              <ColorRow label={T('kit.keeper')} value={kit.keeper} onPick={(c) => setKit(id, { keeper: c })} />
              <ColorRow label={T('kit.keeperNumber')} value={kit.keeperNumber} onPick={(c) => setKit(id, { keeperNumber: c })} />
            </div>
          )
        })}
      </div>
      <button className="link danger" onClick={async () => { if (window.confirm(T('lib.confirmDelete', { name: team.name }))) { await set({ deleted: true }); onDeleted() } }}>{T('team.deleteTeam')}</button>
    </div>
  )
}

function ColorRow({ label, value, onPick }: { label: string; value: string; onPick: (c: string) => void }) {
  return (
    <div className="color-row">
      <span>{label}</span>
      <div className="mini-swatches">
        {COLORS.map((c) => <button key={c} aria-label={c} className={'mini' + (c.toUpperCase() === value.toUpperCase() ? ' on' : '')} style={{ background: c }} onClick={() => onPick(c)} />)}
        <input type="color" value={value} onChange={(e) => onPick(e.target.value)} aria-label={label} />
      </div>
    </div>
  )
}

function KitShirt({ id, shirt, number, n, pattern, color2, size = 72 }: { id: string; shirt: string; number: string; n?: string; pattern?: KitPattern; color2?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-1.75 -1.6 3.5 3.2" aria-hidden="true">
      <Jersey id={'kit-' + id} color={shirt} trim={number} pattern={pattern} color2={color2} shadow={size > 40} />
      {n && <text y={0.12} textAnchor="middle" dominantBaseline="central" fontSize={1.0} fontWeight={800} fill={number} stroke={shirt} strokeWidth={0.1} paintOrder="stroke" fontFamily="Inter, system-ui, sans-serif">{n}</text>}
    </svg>
  )
}
