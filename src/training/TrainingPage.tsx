// Trainingsplaner: Liste der Trainings, Übungsbibliothek und der Editor für ein Training.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { db, saveTrainingDoc, type PlayerRow, type TeamRow, type TrainingDocRow } from '../data/db'
import { useLive } from '../data/useLive'
import { trainingCloudMissing } from '../data/sync'
import { t, type Lang, type TextKey } from '../i18n'
import { catOf, changed, useCats } from './data'
import { ExerciseCard } from './ExerciseCard'
import { PrintPreview } from './PrintPreview'
import {
  EMPTY_TRAINING, attCounts, fmtDate, isoToday, localeOf, parseIso, posGroup, sortPlayers, timeRanges, totalMin, uid,
  type AttStatus, type CategoryData, type Exercise, type TrainingData,
} from './model'
import { Icon, Menu, Modal, toast } from './ui'
import './training.css'

type TT = (k: TextKey, v?: Record<string, string | number>) => string

const go = (hash: string) => { window.location.hash = hash }
const asTraining = (d: Record<string, unknown> | undefined): TrainingData => ({ ...EMPTY_TRAINING, ...(d as Partial<TrainingData>), att: { ...((d?.att as TrainingData['att']) ?? {}) }, exercises: [...((d?.exercises as Exercise[]) ?? [])] })
const asExercise = (r: TrainingDocRow): Exercise => ({ id: r.id, title: '', cat: '', dur: 15, img: null, desc: '', ...(r.data as Partial<Exercise>) })

/** Mannschaften + gewählte Mannschaft (gleiche Auswahl wie im Kader) */
function useTeam() {
  const teams = useLive(() => db.teams.toArray().then((a) => a.filter((x) => !x.deleted).sort((a, b) => a.name.localeCompare(b.name))), [], [] as TeamRow[])
  const [activeId, setActiveId] = useState<string | null>(() => localStorage.getItem('taktiktafel.team'))
  const team = teams.find((x) => x.id === activeId) ?? teams[0] ?? null
  const pick = (id: string) => { setActiveId(id); try { localStorage.setItem('taktiktafel.team', id) } catch { /* egal */ } }
  return { teams, team, pick }
}

function usePlayers(teamId: string | null) {
  const all = useLive(() => db.players.toArray().then((a) => a.filter((p) => !p.deleted)), [], [] as PlayerRow[])
  return useMemo(() => sortPlayers(teamId ? all.filter((p) => p.team_id === teamId) : all), [all, teamId])
}

async function createTraining(teamId: string | null, from?: TrainingData) {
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
   Übersicht: Trainings + Übungsbibliothek
   ===================================================================== */
export function TrainingPage({ lang, syncBadge }: { lang: Lang; syncBadge: React.ReactNode }) {
  const T: TT = (k, v) => t(k, lang, v)
  type Tab = 'list' | 'library'
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('taktiktafel.trtab') as Tab) || 'list')
  const pickTab = (x: Tab) => { setTab(x); try { localStorage.setItem('taktiktafel.trtab', x) } catch { /* egal */ } }
  const { teams, team, pick } = useTeam()
  const [catsOpen, setCatsOpen] = useState(false)

  return (
    <div className="tp">
      <header className="topbar">
        <button className="back-btn" onClick={() => go('')}>
          <svg width="16" height="16" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M9 2L4 7l5 5" /></svg>
          {T('nav.library')}
        </button>
        {teams.length > 1 && (
          <select className="team-select" value={team?.id ?? ''} onChange={(e) => pick(e.target.value)}>
            {teams.map((x) => <option key={x.id} value={x.id}>{x.name || T('team.defaultName')}</option>)}
          </select>
        )}
        <div className="tabs inline">
          <button className={tab === 'list' ? 'on' : ''} onClick={() => pickTab('list')}>{T('tr.trainings')}</button>
          <button className={tab === 'library' ? 'on' : ''} onClick={() => pickTab('library')}>{T('tr.exercises')}</button>
        </div>
        <div className="topbar-actions">
          {syncBadge}
          <button className="tp-icon-btn" title={T('tr.categories')} onClick={() => setCatsOpen(true)}><Icon name="tag" size={18} /></button>
        </div>
      </header>
      <div className="tp-scroll">
        <CloudHint T={T} />
        {tab === 'list' ? <TrainingList lang={lang} team={team} /> : <ExerciseLibrary lang={lang} />}
      </div>
      {catsOpen && <CategoriesModal lang={lang} onClose={() => setCatsOpen(false)} />}
    </div>
  )
}

function TrainingList({ lang, team }: { lang: Lang; team: TeamRow | null }) {
  const T: TT = (k, v) => t(k, lang, v)
  const cats = useCats(lang)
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
          <div className="tp-strip">{d.exercises.map((e) => <span key={e.id} style={{ background: catOf(cats, e.cat, lang).color, flex: Math.max(1, Number(e.dur) || 1) }} />)}</div>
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

/* ---------- Übungsbibliothek ---------- */
function useExercises() {
  const rows = useLive(() => db.tdocs.where('kind').equals('exercise').toArray(), [], [] as TrainingDocRow[])
  return useMemo(() => rows.filter((r) => !r.deleted).map(asExercise).sort((a, b) => (a.title || '').localeCompare(b.title || '')), [rows])
}
function matches(e: Exercise, q: string, cat: string) {
  return (!cat || e.cat === cat) && (!q || (e.title + ' ' + e.desc.replace(/<[^>]*>/g, ' ')).toLowerCase().includes(q.toLowerCase()))
}
export async function saveToLibrary(e: Exercise, lang: Lang) {
  const { id: _id, ...rest } = e
  void _id
  await saveTrainingDoc({ kind: 'exercise', data: rest as unknown as Record<string, unknown> })
  changed()
  toast(t('tr.savedLib', lang))
}

function ExerciseLibrary({ lang }: { lang: Lang }) {
  const T: TT = (k, v) => t(k, lang, v)
  const cats = useCats(lang)
  const items = useExercises()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const [fresh, setFresh] = useState<string | null>(null)
  const shown = items.filter((e) => e.id === fresh || matches(e, q, cat))
  const add = async () => {
    const row = await saveTrainingDoc({ kind: 'exercise', data: { title: '', cat: '', dur: 15, img: null, desc: '' } })
    changed(); setQ(''); setCat(''); setFresh(row.id)
  }
  return (
    <div className="tp-page">
      <div className="tp-page-head">
        <div><div className="tp-kicker">{T('tr.nav')}</div><h1>{T('tr.exercises')}</h1></div>
        <button className="primary" onClick={add}>+ {T('tr.newExercise')}</button>
      </div>
      <div className="tp-filter">
        <input className="tp-input" type="search" placeholder={T('tr.search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="tp-input" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">{T('tr.allCats')}</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      {!shown.length && <div className="tp-empty"><Icon name="book" size={30} /><p>{items.length ? T('tr.nothing') : T('tr.libEmpty')}</p></div>}
      <div className="tp-ex-list">
        {(fresh ? [...shown.filter((e) => e.id === fresh), ...shown.filter((e) => e.id !== fresh)] : shown).map((e) => <LibItem key={e.id} ex={e} cats={cats} lang={lang} />)}
      </div>
    </div>
  )
}

function LibItem({ ex, cats, lang }: { ex: Exercise; cats: ReturnType<typeof useCats>; lang: Lang }) {
  const [local, setLocal] = useState(ex)
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef(local)
  const flush = useCallback(() => {
    if (timer.current === undefined) return
    window.clearTimeout(timer.current); timer.current = undefined
    const { id, ...rest } = latest.current
    saveTrainingDoc({ id, data: rest as unknown as Record<string, unknown> }).then(changed)
  }, [])
  useEffect(() => { if (timer.current === undefined) { setLocal(ex); latest.current = ex } }, [ex])
  useEffect(() => flush, [flush])
  const onChange = (p: Partial<Exercise>) => {
    const next = { ...latest.current, ...p }
    latest.current = next; setLocal(next)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { timer.current = 0; flush() }, 400)
  }
  return (
    <ExerciseCard ex={local} lang={lang} cats={cats} onChange={onChange}
      onDuplicate={() => saveToLibrary({ ...local, title: `${local.title} ${t('tr.copy', lang)}`.trim() }, lang)}
      onDelete={async () => { if (window.confirm(t('tr.confirmDeleteEx', lang, { name: local.title || '?' }))) { await saveTrainingDoc({ id: ex.id, deleted: true }); changed() } }} />
  )
}

function PickFromLibrary({ lang, onPick, onClose }: { lang: Lang; onPick: (e: Exercise) => void; onClose: () => void }) {
  const T: TT = (k, v) => t(k, lang, v)
  const cats = useCats(lang)
  const items = useExercises()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('')
  const shown = items.filter((e) => matches(e, q, cat))
  return (
    <Modal title={T('tr.fromLibrary')} onClose={onClose} wide>
      <div className="tp-filter">
        <input className="tp-input" type="search" placeholder={T('tr.search')} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <select className="tp-input" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">{T('tr.allCats')}</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="tp-pick-list">
        {!shown.length && <p className="tp-muted">{items.length ? T('tr.nothing') : T('tr.libEmptyPick')}</p>}
        {shown.map((e) => {
          const c = catOf(cats, e.cat, lang)
          return (
            <button key={e.id} type="button" className="tp-pick-row" onClick={() => onPick(e)}>
              <LibThumb id={e.img} />
              <span className="tp-pick-text">
                <b>{e.title || '—'}</b>
                <span><i className="tp-dot" style={{ background: c.color }} /> {c.name} · {T('tr.minutes', { n: e.dur })}</span>
              </span>
            </button>
          )
        })}
      </div>
    </Modal>
  )
}
function LibThumb({ id }: { id: string | null }) {
  const src = useLive(() => (id ? db.timages.get(id).then((r) => r?.data ?? null) : Promise.resolve(null)), [id], null as string | null)
  return <span className="tp-thumb">{src ? <img src={src} alt="" /> : <Icon name="image" />}</span>
}

/* ---------- Kategorien verwalten ---------- */
function CategoriesModal({ lang, onClose }: { lang: Lang; onClose: () => void }) {
  const T: TT = (k, v) => t(k, lang, v)
  const cats = useCats(lang)
  const own = cats.filter((c) => !c.builtin)
  const rows = useLive(() => db.tdocs.where('kind').equals('category').toArray(), [], [] as TrainingDocRow[])
  const set = async (id: string, p: Partial<CategoryData>) => {
    const r = rows.find((x) => x.id === id)
    if (!r) return
    await saveTrainingDoc({ id, data: { ...r.data, ...p } }); changed()
  }
  const add = async () => {
    const name = window.prompt(T('tr.categoryName'))?.trim()
    if (!name) return
    const { newCategory } = await import('./data')
    await newCategory(name, cats)
  }
  return (
    <Modal title={T('tr.categories')} onClose={onClose}>
      <div className="tp-field-label">{T('tr.builtinCats')}</div>
      <div className="tp-cat-chips">
        {cats.filter((c) => c.builtin).map((c) => <span key={c.id} className="tp-cat-chip"><i className="tp-dot" style={{ background: c.color }} />{c.name}</span>)}
      </div>
      <div className="tp-field-label">{T('tr.customCats')}</div>
      {own.map((c) => (
        <div key={c.id} className="tp-cat-row">
          <input type="color" value={c.color} onChange={(e) => set(c.id, { color: e.target.value })} />
          <input className="tp-input" defaultValue={c.name} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== c.name) set(c.id, { name: v }) }} />
          <button type="button" className="tp-icon-btn danger" title={T('action.delete')} onClick={async () => {
            if (window.confirm(T('tr.confirmDeleteCat', { name: c.name }))) { await saveTrainingDoc({ id: c.id, deleted: true }); changed() }
          }}><Icon name="trash" /></button>
        </div>
      ))}
      <button type="button" className="tp-btn" onClick={add}><Icon name="plus" />{T('tr.addCategory')}</button>
    </Modal>
  )
}

/* =====================================================================
   Editor für ein Training
   ===================================================================== */
export function TrainingEditor({ id, lang, syncBadge }: { id: string; lang: Lang; syncBadge: React.ReactNode }) {
  const T: TT = (k, v) => t(k, lang, v)
  const row = useLive(() => db.tdocs.get(id).then((r) => r ?? null), [id], undefined as TrainingDocRow | null | undefined)
  const teams = useLive(() => db.teams.toArray().then((a) => a.filter((x) => !x.deleted)), [], [] as TeamRow[])
  const cats = useCats(lang)
  const [doc, setDoc] = useState<TrainingData | null>(null)
  const [teamId, setTeamId] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const [picking, setPicking] = useState(false)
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

  const players = usePlayers(teamId)
  const team = teams.find((x) => x.id === teamId) ?? null

  if (row === undefined || (row && !row.deleted && !doc)) return <div className="splash" />
  if (!row || row.deleted || !doc) {
    return <div className="splash"><p>{T('tr.empty')}</p><button className="primary" onClick={() => go('#/training')}>{T('tr.trainings')}</button></div>
  }

  const mins = totalMin(doc)
  const ranges = timeRanges(doc)
  const addExercise = (e?: Partial<Exercise>) => update((d) => ({
    ...d, exercises: [...d.exercises, { id: uid(), title: '', cat: d.exercises.length ? '' : 'warmup', dur: 15, img: null, desc: '', ...e }],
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
          </aside>

          <section className="tp-ex-list">
            {doc.exercises.map((e, i) => (
              <ExerciseCard key={e.id} ex={e} lang={lang} cats={cats} index={i} timeRange={ranges[i]}
                onChange={(p) => setEx(i, p)}
                canUp={i > 0} canDown={i < doc.exercises.length - 1}
                onMove={(dir) => update((d) => { const xs = [...d.exercises]; const [x] = xs.splice(i, 1); xs.splice(i + dir, 0, x); return { ...d, exercises: xs } })}
                onDuplicate={() => update((d) => { const xs = [...d.exercises]; xs.splice(i + 1, 0, { ...e, id: uid() }); return { ...d, exercises: xs } })}
                onSaveLib={() => saveToLibrary(e, lang)}
                onDelete={() => { if (window.confirm(T('tr.confirmDeleteEx', { name: e.title || String(i + 1) }))) update((d) => ({ ...d, exercises: d.exercises.filter((x) => x.id !== e.id) })) }} />
            ))}
          </section>

          <div className="tp-add-row">
            <button type="button" className="tp-btn add" onClick={() => addExercise()}><Icon name="plus" />{T('tr.addExercise')}</button>
            <button type="button" className="tp-btn add" onClick={() => setPicking(true)}><Icon name="book" />{T('tr.fromLibrary')}</button>
          </div>
        </div>
      </div>

      {picking && <PickFromLibrary lang={lang} onClose={() => setPicking(false)} onPick={(e) => { setPicking(false); addExercise({ title: e.title, cat: e.cat, dur: e.dur, img: e.img, desc: e.desc }) }} />}
      {preview && <PrintPreview training={doc} teamName={team?.name ?? ''} players={players} cats={cats} lang={lang} onClose={() => setPreview(false)} />}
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
              <span className="tp-att-name">{p.name || '—'}</span>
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
