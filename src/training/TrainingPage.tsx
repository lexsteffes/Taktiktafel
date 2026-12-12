// Trainingsplaner: Liste der Trainings und der Editor für ein Training.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { db, saveTrainingDoc, type PlayerRow, type TeamRow, type TrainingDocRow } from '../data/db'
import { useLive } from '../data/useLive'
import { trainingCloudMissing } from '../data/sync'
import { t, type Lang, type TextKey } from '../i18n'
import { changed } from './data'
import { ExerciseCard } from './ExerciseCard'
import { PrintPreview } from './PrintPreview'
import { AttendanceStats } from './Stats'
import {
  EMPTY_TRAINING, GROUP_COLORS, attCounts, autoSplit, exColor, fmtDate, isoToday, localeOf, parseIso, posGroup, sortPlayers, timeRanges, totalMin, uid,
  type AttStatus, type Exercise, type Group, type TrainingData,
} from './model'
import { Icon, Menu, toast } from './ui'
import './training.css'

type TT = (k: TextKey, v?: Record<string, string | number>) => string

const go = (hash: string) => { window.location.hash = hash }
export const asTraining = (d: Record<string, unknown> | undefined): TrainingData => ({ ...EMPTY_TRAINING, ...(d as Partial<TrainingData>), att: { ...((d?.att as TrainingData['att']) ?? {}) }, exercises: [...((d?.exercises as Exercise[]) ?? [])] })

/** Mannschaften + gewählte Mannschaft (gleiche Auswahl wie im Kader) */
export function useTeam() {
  const teams = useLive(() => db.teams.toArray().then((a) => a.filter((x) => !x.deleted).sort((a, b) => a.name.localeCompare(b.name))), [], [] as TeamRow[])
  const [activeId, setActiveId] = useState<string | null>(() => localStorage.getItem('taktiktafel.team'))
  const team = teams.find((x) => x.id === activeId) ?? teams[0] ?? null
  const pick = (id: string) => { setActiveId(id); try { localStorage.setItem('taktiktafel.team', id) } catch { /* egal */ } }
  return { teams, team, pick }
}

/** Kader der Mannschaft; archivierte nur mit withArchived */
export function usePlayers(teamId: string | null, withArchived = false) {
  const all = useLive(() => db.players.toArray().then((a) => a.filter((p) => !p.deleted)), [], [] as PlayerRow[])
  return useMemo(() => sortPlayers(all.filter((p) => (!teamId || p.team_id === teamId) && (withArchived || !p.archived))), [all, teamId, withArchived])
}

export async function createTraining(teamId: string | null, from?: TrainingData) {
  const last = (await db.tdocs.where('kind').equals('training').toArray()).filter((x) => !x.deleted)
    .map((x) => asTraining(x.data)).sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start))[0]
  const base = from ?? last
  const data: TrainingData = {
    ...EMPTY_TRAINING,
    date: isoToday(),
    start: base?.start || '18:00',
    place: base?.place || '',
    focus: from?.focus ?? '',
    notes: from?.notes ?? '',
    exercises: from ? from.exercises.map((e) => ({ ...e, id: uid() })) : [],
    att: {},
  }
  const row = await saveTrainingDoc({ kind: 'training', team_id: teamId, data: data as unknown as Record<string, unknown> })
  changed()
  return row.id
}

function CloudHint({ T }: { T: TT }) {
  const [missing, setMissing] = useState(trainingCloudMissing)
  useEffect(() => { const i = window.setInterval(() => setMissing(trainingCloudMissing), 3000); return () => window.clearInterval(i) }, [])
  return missing ? <div className="tp-callout"><Icon name="alert" />{T('tr.cloudMissing')}</div> : null
}

/* =====================================================================
   Übersicht: alle Trainings der Mannschaft
   ===================================================================== */
export function TrainingPage({ lang, syncBadge }: { lang: Lang; syncBadge: React.ReactNode }) {
  const T: TT = (k, v) => t(k, lang, v)
  const { teams, team, pick } = useTeam()
  type Tab = 'list' | 'stats'
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('taktiktafel.trtab') as Tab) === 'stats' ? 'stats' : 'list')
  const pickTab = (x: Tab) => { setTab(x); try { localStorage.setItem('taktiktafel.trtab', x) } catch { /* egal */ } }

  return (
    <div className="tp">
      <header className="topbar">
        <button className="back-btn" onClick={() => go('')}>
          <svg width="16" height="16" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 2L4 7l5 5" /></svg>
          {T('nav.home')}
        </button>
        {teams.length > 1 && (
          <select className="team-select" value={team?.id ?? ''} onChange={(e) => pick(e.target.value)}>
            {teams.map((x) => <option key={x.id} value={x.id}>{x.name || T('team.defaultName')}</option>)}
          </select>
        )}
        <div className="tabs inline">
          <button className={tab === 'list' ? 'on' : ''} onClick={() => pickTab('list')}>{T('tr.trainings')}</button>
          <button className={tab === 'stats' ? 'on' : ''} onClick={() => pickTab('stats')}>{T('st.tab')}</button>
        </div>
        <div className="topbar-actions">
          {syncBadge}
        </div>
      </header>
      <div className="tp-scroll">
        <CloudHint T={T} />
        {tab === 'list' ? <TrainingList lang={lang} team={team} /> : <AttendanceStats lang={lang} team={team} />}
      </div>
    </div>
  )
}

function TrainingList({ lang, team }: { lang: Lang; team: TeamRow | null }) {
  const T: TT = (k, v) => t(k, lang, v)
  const rows = useLive(() => db.tdocs.where('kind').equals('training').toArray(), [], [] as TrainingDocRow[])
  const players = usePlayers(team?.id ?? null)
  const list = rows.filter((r) => !r.deleted && (!team || !r.team_id || r.team_id === team.id))
    .map((r) => ({ row: r, d: asTraining(r.data) }))
    .sort((a, b) => (b.d.date + b.d.start).localeCompare(a.d.date + a.d.start))
  const today = isoToday()
  const upcoming = list.filter((x) => x.d.date >= today).reverse()
  const past = list.filter((x) => x.d.date < today)

  const newOne = async () => go('#/training/' + await createTraining(team?.id ?? null))

  const item = ({ row, d }: { row: TrainingDocRow; d: TrainingData }) => {
    const c = attCounts(d, players)
    const date = parseIso(d.date)
    return (
      <div key={row.id} className="tp-row" onClick={(e) => { if (!(e.target as Element).closest('.tp-menu-wrap')) go('#/training/' + row.id) }}>
        <div className="tp-row-date">
          <small>{date?.toLocaleDateString(localeOf(lang), { weekday: 'short' })}</small>
          <b>{date?.getDate() ?? '?'}</b>
          <small>{date?.toLocaleDateString(localeOf(lang), { month: 'short' })}</small>
        </div>
        <div className="tp-row-info">
          <b>{d.focus || T('tr.noFocus')}</b>
          <div className="tp-strip">{d.exercises.map((e, i) => <span key={e.id} style={{ background: exColor(i), flex: Math.max(1, Number(e.dur) || 1) }} />)}</div>
          <small className="tp-muted">{[d.start, T('tr.minutes', { n: totalMin(d) }), T('tr.exCount', { n: d.exercises.length }), d.place].filter(Boolean).join(' · ')}</small>
        </div>
        <div className="tp-row-att">
          <span className="yes"><Icon name="check" size={13} />{c.yes}</span>
          <span className="no"><Icon name="x" size={13} />{c.no}</span>
        </div>
        <Menu items={[
          { label: T('tr.duplicate'), icon: 'copy', onClick: async () => go('#/training/' + await createTraining(row.team_id, d)) },
          { label: T('action.delete'), icon: 'trash', danger: true, onClick: async () => { if (window.confirm(T('tr.confirmDelete'))) { await saveTrainingDoc({ id: row.id, deleted: true }); changed() } } },
        ]} />
      </div>
    )
  }

  return (
    <div className="tp-page">
      <div className="tp-page-head">
        <div>
          <div className="tp-kicker">{team?.name || T('tr.nav')}</div>
          <h1>{T('tr.trainings')}</h1>
        </div>
        <button className="primary" onClick={newOne}>+ {T('tr.new')}</button>
      </div>
      {!list.length && (
        <div className="tp-empty">
          <Icon name="calendar" size={30} />
          <p>{T('tr.empty')}</p>
          <button className="primary" onClick={newOne}>+ {T('tr.new')}</button>
        </div>
      )}
      {upcoming.length > 0 && <><h2 className="tp-section">{T('tr.upcoming')}</h2>{upcoming.map(item)}</>}
      {past.length > 0 && <><h2 className="tp-section">{T('tr.past')}</h2>{past.map(item)}</>}
    </div>
  )
}

/* =====================================================================
   Editor für ein Training
   ===================================================================== */
export function TrainingEditor({ id, lang, syncBadge }: { id: string; lang: Lang; syncBadge: React.ReactNode }) {
  const T: TT = (k, v) => t(k, lang, v)
  const row = useLive(() => db.tdocs.get(id).then((r) => r ?? null), [id], undefined as TrainingDocRow | null | undefined)
  const teams = useLive(() => db.teams.toArray().then((a) => a.filter((x) => !x.deleted)), [], [] as TeamRow[])
  const [doc, setDoc] = useState<TrainingData | null>(null)
  const [teamId, setTeamId] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const latest = useRef<TrainingData | null>(null)
  const lastWrite = useRef('')
  const timer = useRef<number | undefined>(undefined)

  // Vom Gerät laden – und Änderungen von anderen Geräten übernehmen, solange hier nichts ungespeichert ist
  useEffect(() => {
    if (!row || row.deleted) return
    if (timer.current !== undefined) return
    if (latest.current && row.updated_at <= lastWrite.current) return
    const d = asTraining(row.data)
    latest.current = d; setDoc(d); setTeamId(row.team_id)
  }, [row])

  const flush = useCallback(() => {
    if (timer.current === undefined || !latest.current) return
    window.clearTimeout(timer.current); timer.current = undefined
    saveTrainingDoc({ id, data: latest.current as unknown as Record<string, unknown> }).then((r) => { lastWrite.current = r.updated_at; changed() })
  }, [id])
  useEffect(() => {
    const before = () => flush()
    window.addEventListener('pagehide', before)
    return () => { window.removeEventListener('pagehide', before); flush() }
  }, [flush])

  const update = (fn: (d: TrainingData) => TrainingData) => {
    if (!latest.current) return
    const next = fn(latest.current)
    latest.current = next; setDoc(next)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { timer.current = 0; flush() }, 400)
  }
  const set = (p: Partial<TrainingData>) => update((d) => ({ ...d, ...p }))
  const setEx = (i: number, p: Partial<Exercise>) => update((d) => ({ ...d, exercises: d.exercises.map((e, j) => (j === i ? { ...e, ...p } : e)) }))

  // archivierte Spielerinnen nur, wenn sie in diesem Training schon eingetragen sind
  const withArchived = usePlayers(teamId, true)
  const players = useMemo(() => withArchived.filter((p) => !p.archived || !!doc?.att[p.id]?.s), [withArchived, doc])
  const team = teams.find((x) => x.id === teamId) ?? null

  if (row === undefined || (row && !row.deleted && !doc)) return <div className="splash" />
  if (!row || row.deleted || !doc) {
    return <div className="splash"><p>{T('tr.empty')}</p><button className="primary" onClick={() => go('#/training')}>{T('tr.trainings')}</button></div>
  }

  const mins = totalMin(doc)
  const ranges = timeRanges(doc)
  const addExercise = (e?: Partial<Exercise>) => update((d) => ({
    ...d, exercises: [...d.exercises, { id: uid(), title: '', dur: 15, img: null, desc: '', ...e }],
  }))

  return (
    <div className="tp">
      <header className="topbar">
        <button className="back-btn" onClick={() => { flush(); go('#/training') }}>
          <svg width="16" height="16" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 2L4 7l5 5" /></svg>
          {T('tr.trainings')}
        </button>
        <div className="topbar-actions">
          {syncBadge}
          <button className="primary tp-primary" onClick={() => { flush(); setPreview(true) }}><Icon name="printer" />{T('tr.preview')}</button>
          <Menu items={[
            { label: T('tr.new'), icon: 'plus', onClick: async () => { flush(); go('#/training/' + await createTraining(teamId)) } },
            { label: T('tr.duplicate'), icon: 'copy', onClick: async () => { flush(); go('#/training/' + await createTraining(teamId, doc)); toast(T('tr.copied')) } },
            { label: T('tr.delete'), icon: 'trash', danger: true, onClick: async () => {
              if (!window.confirm(T('tr.confirmDelete'))) return
              window.clearTimeout(timer.current); timer.current = undefined
              await saveTrainingDoc({ id, deleted: true }); changed(); go('#/training')
            } },
          ]} />
        </div>
      </header>

      <div className="tp-scroll">
        <CloudHint T={T} />
        <div className="tp-layout">
          <section className="tp-head tp-card">
            <div className="tp-kicker">{team?.name || T('tr.session')}</div>
            <h1 className="tp-h1">{fmtDate(doc.date, lang)}</h1>
            <div className="tp-fields">
              <label className="tp-field"><span>{T('tr.date')}</span><input className="tp-input" type="date" value={doc.date} onChange={(e) => set({ date: e.target.value })} /></label>
              <label className="tp-field"><span>{T('tr.start')}</span><input className="tp-input" type="time" step={300} value={doc.start} onChange={(e) => set({ start: e.target.value })} /></label>
              <label className="tp-field"><span>{T('tr.place')}</span><input className="tp-input" value={doc.place} placeholder={T('tr.placeHint')} onChange={(e) => set({ place: e.target.value })} /></label>
              {teams.length > 1 && (
                <label className="tp-field"><span>{T('team.team')}</span>
                  <select className="tp-input" value={teamId ?? ''} onChange={async (e) => { const v = e.target.value || null; setTeamId(v); await saveTrainingDoc({ id, team_id: v }); changed() }}>
                    {teams.map((x) => <option key={x.id} value={x.id}>{x.name || T('team.defaultName')}</option>)}
                  </select>
                </label>
              )}
              <label className="tp-field wide"><span>{T('tr.focus')}</span><input className="tp-input" value={doc.focus} placeholder={T('tr.focusHint')} onChange={(e) => set({ focus: e.target.value })} /></label>
              <label className="tp-field wide"><span>{T('tr.notes')}</span><textarea className="tp-input" rows={1} value={doc.notes} placeholder={T('tr.notesHint')} onChange={(e) => set({ notes: e.target.value })} /></label>
            </div>
            <div className="tp-summary">
              <span className="tp-chip"><Icon name="clock" size={13} /><b>{T('tr.minutes', { n: mins })}</b></span>
              {doc.start && <span className="tp-chip">{ranges.length ? `${doc.start}–${ranges[ranges.length - 1].split('–')[1]}` : doc.start}</span>}
              <span className="tp-chip">{T('tr.exCount', { n: doc.exercises.length })}</span>
            </div>
          </section>

          <aside className="tp-att-col">
            <AttendancePanel doc={doc} players={players} lang={lang} onChange={(att) => set({ att })} />
            {players.length > 0 && <GroupsPanel doc={doc} players={players} lang={lang} onChange={set} />}
          </aside>

          <section className="tp-ex-list">
            {doc.exercises.map((e, i) => (
              <ExerciseCard key={e.id} ex={e} lang={lang} index={i} timeRange={ranges[i]}
                onChange={(p) => setEx(i, p)}
                canUp={i > 0} canDown={i < doc.exercises.length - 1}
                onMove={(dir) => update((d) => { const xs = [...d.exercises]; const [x] = xs.splice(i, 1); xs.splice(i + dir, 0, x); return { ...d, exercises: xs } })}
                onDuplicate={() => update((d) => { const xs = [...d.exercises]; xs.splice(i + 1, 0, { ...e, id: uid() }); return { ...d, exercises: xs } })}
                onDelete={() => { if (window.confirm(T('tr.confirmDeleteEx', { name: e.title || String(i + 1) }))) update((d) => ({ ...d, exercises: d.exercises.filter((x) => x.id !== e.id) })) }} />
            ))}
          </section>

          <div className="tp-add-row">
            <button type="button" className="tp-btn add" onClick={() => addExercise()}><Icon name="plus" />{T('tr.addExercise')}</button>
          </div>
        </div>
      </div>

      {preview && <PrintPreview training={doc} teamName={team?.name ?? ''} players={players} lang={lang} onClose={() => setPreview(false)} />}
    </div>
  )
}

/* ---------- Anwesenheit ---------- */
function AttendancePanel({ doc, players, lang, onChange }: { doc: TrainingData; players: PlayerRow[]; lang: Lang; onChange: (att: TrainingData['att']) => void }) {
  const T: TT = (k, v) => t(k, lang, v)
  const c = attCounts(doc, players)
  const reasons = T('tr.reasons').split('|')
  const setS = (pid: string, s: AttStatus) => {
    const cur = doc.att[pid] ?? { s: '' }
    onChange({ ...doc.att, [pid]: { ...cur, s: cur.s === s ? '' : s } })
  }
  return (
    <div className="tp-card tp-att">
      <div className="tp-att-head">
        <h3>{T('tr.attendance')}</h3>
        <div className="tp-att-sum">
          <span className="yes" title={T('tr.yes')}>{c.yes}</span>
          <span className="no" title={T('tr.no')}>{c.no}</span>
          <span className="maybe" title={T('tr.maybe')}>{c.maybe}</span>
          <span className="tp-muted">/ {c.total}</span>
        </div>
      </div>
      {players.length > 0 ? (
        <div className="tp-att-quick">
          <button type="button" className="tp-btn small" onClick={() => {
            const att = { ...doc.att }
            players.forEach((p) => { if (!att[p.id]?.s) att[p.id] = { s: 'yes' } })
            onChange(att)
          }}>{T('tr.allYes')}</button>
          <button type="button" className="tp-btn small ghost" onClick={() => { if (window.confirm(T('tr.confirmReset'))) onChange({}) }}>{T('tr.reset')}</button>
        </div>
      ) : (
        <div className="tp-att-empty">
          <p className="tp-muted small">{T('tr.noPlayers')}</p>
          <button type="button" className="tp-btn small" onClick={() => go('#/team')}><Icon name="users" size={14} />{T('tr.toRoster')}</button>
        </div>
      )}
      <datalist id="tp-reasons">{reasons.map((r) => <option key={r} value={r} />)}</datalist>
      <div className="tp-att-list">
        {players.map((p) => {
          const a = doc.att[p.id] ?? { s: '' }
          return (
            <div key={p.id} className={'tp-att-row' + (a.s ? ' s-' + a.s : '')}>
              <span className={'tp-pos g-' + posGroup(p.position)}>{p.position || (p.number ?? '')}</span>
              <span className="tp-att-name">{p.name || '—'}{p.archived && <small className="tp-arch">{T('team.archivedTag')}</small>}</span>
              <span className="tp-seg">
                <button type="button" className={'yes' + (a.s === 'yes' ? ' on' : '')} title={T('tr.yes')} onClick={() => setS(p.id, 'yes')}><Icon name="check" size={14} /></button>
                <button type="button" className={'no' + (a.s === 'no' ? ' on' : '')} title={T('tr.no')} onClick={() => setS(p.id, 'no')}><Icon name="x" size={14} /></button>
                <button type="button" className={'maybe' + (a.s === 'maybe' ? ' on' : '')} title={T('tr.maybe')} onClick={() => setS(p.id, 'maybe')}>?</button>
              </span>
              {(a.s === 'no' || a.s === 'maybe') && (
                <input className="tp-att-reason" list="tp-reasons" placeholder={T('tr.reason')} value={a.r ?? ''}
                  onChange={(e) => onChange({ ...doc.att, [p.id]: { ...a, r: e.target.value } })} />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ---------- Gruppen ---------- */
// Anwesende auf Gruppen verteilen (z. B. nach Leibchenfarbe). Im PDF steht die Anwesenheit dann nach Gruppen.
function GroupsPanel({ doc, players, lang, onChange }: { doc: TrainingData; players: PlayerRow[]; lang: Lang; onChange: (p: Partial<TrainingData>) => void }) {
  const T: TT = (k, v) => t(k, lang, v)
  const groups = doc.groups ?? []
  const here = sortPlayers(players).filter((p) => ['yes', 'maybe'].includes(doc.att[p.id]?.s ?? ''))
  const gOf = (pid: string) => groups.find((g) => g.id === doc.att[pid]?.g)?.id ?? ''
  const withGroups = (att: TrainingData['att'], gs: Group[]) => onChange({ att, groups: gs })

  const create = (n: number) => {
    const gs = Array.from({ length: n }, (_, i) => ({ id: uid(), name: T('tr.groupN', { n: i + 1 }), color: GROUP_COLORS[i % GROUP_COLORS.length] }))
    withGroups(assign(doc.att, autoSplit(here, gs.map((g) => g.id))), gs)
  }
  const assign = (att: TrainingData['att'], map: Record<string, string>) => {
    const next = { ...att }
    for (const p of here) next[p.id] = { ...(next[p.id] ?? { s: '' }), g: map[p.id] || undefined }
    return next
  }
  const setG = (pid: string, gid: string) => {
    const cur = doc.att[pid] ?? { s: '' as AttStatus }
    onChange({ att: { ...doc.att, [pid]: { ...cur, g: cur.g === gid ? undefined : gid } } })
  }
  const editGroup = (id: string, p: Partial<Group>) => onChange({ groups: groups.map((g) => (g.id === id ? { ...g, ...p } : g)) })
  const addGroup = () => {
    const used = new Set(groups.map((g) => g.color))
    const color = GROUP_COLORS.find((c) => !used.has(c)) ?? GROUP_COLORS[groups.length % GROUP_COLORS.length]
    onChange({ groups: [...groups, { id: uid(), name: T('tr.groupN', { n: groups.length + 1 }), color }] })
  }
  const removeGroup = (id: string) => {
    const att = { ...doc.att }
    for (const k of Object.keys(att)) if (att[k].g === id) att[k] = { ...att[k], g: undefined }
    withGroups(att, groups.filter((g) => g.id !== id))
  }
  const nextColor = (c: string) => GROUP_COLORS[(GROUP_COLORS.indexOf(c) + 1) % GROUP_COLORS.length]

  return (
    <div className="tp-card tp-grp">
      <div className="tp-att-head">
        <h3>{T('tr.groups')}</h3>
        {groups.length > 0 && <span className="tp-muted small">{T('tr.groupsCount', { n: here.length })}</span>}
      </div>
      {!groups.length ? (
        <div className="tp-grp-start">
          <p className="tp-muted small">{T('tr.groupsHint')}</p>
          <div className="tp-grp-quick">
            {[2, 3, 4].map((n) => (
              <button key={n} type="button" className="tp-btn small" disabled={!here.length} onClick={() => create(n)}>{T('tr.nGroups', { n })}</button>
            ))}
          </div>
          {!here.length && <p className="tp-muted small">{T('tr.groupsNeedAtt')}</p>}
        </div>
      ) : (
        <>
          <div className="tp-grp-list">
            {groups.map((g) => {
              const members = here.filter((p) => gOf(p.id) === g.id)
              return (
                <div key={g.id} className="tp-grp-box" style={{ '--g': g.color } as React.CSSProperties}>
                  <div className="tp-grp-head">
                    <button type="button" className="tp-grp-dot" title={T('tr.groupColor')} onClick={() => editGroup(g.id, { color: nextColor(g.color) })} />
                    <input className="tp-grp-name" value={g.name} onChange={(e) => editGroup(g.id, { name: e.target.value })} />
                    <span className="tp-grp-n">{members.length}</span>
                    <button type="button" className="tp-icon-btn" title={T('tr.removeGroup')} onClick={() => removeGroup(g.id)}><Icon name="x" size={14} /></button>
                  </div>
                  <div className="tp-grp-names">{members.length ? members.map((p) => p.name).join(', ') : <span className="tp-muted">–</span>}</div>
                </div>
              )
            })}
          </div>
          <div className="tp-att-quick">
            <button type="button" className="tp-btn small" disabled={!here.length} onClick={() => {
              if (!here.some((p) => gOf(p.id)) || window.confirm(T('tr.confirmShuffle'))) withGroups(assign(doc.att, autoSplit(here, groups.map((g) => g.id))), groups)
            }}><Icon name="shuffle" size={14} />{T('tr.shuffle')}</button>
            {groups.length < GROUP_COLORS.length && <button type="button" className="tp-btn small ghost" onClick={addGroup}><Icon name="plus" size={14} />{T('tr.addGroup')}</button>}
            <button type="button" className="tp-btn small ghost" onClick={() => {
              if (!window.confirm(T('tr.confirmNoGroups'))) return
              const att = { ...doc.att }
              for (const k of Object.keys(att)) if (att[k].g) att[k] = { ...att[k], g: undefined }
              withGroups(att, [])
            }}>{T('tr.removeGroups')}</button>
          </div>
          <div className="tp-grp-assign">
            {here.map((p) => {
              const cur = gOf(p.id)
              return (
                <div key={p.id} className="tp-grp-row">
                  <span className={'tp-pos g-' + posGroup(p.position)}>{p.position || (p.number ?? '')}</span>
                  <span className="tp-att-name">{p.name || '—'}</span>
                  <span className="tp-grp-pick">
                    {groups.map((g) => (
                      <button key={g.id} type="button" title={g.name} className={cur === g.id ? 'on' : ''} style={{ '--g': g.color } as React.CSSProperties} onClick={() => setG(p.id, g.id)} />
                    ))}
                  </span>
                </div>
              )
            })}
            {!here.length && <p className="tp-muted small">{T('tr.groupsNeedAtt')}</p>}
          </div>
        </>
      )}
    </div>
  )
}
