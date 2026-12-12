// Anwesenheits-Statistik: Trainingsbeteiligung pro Spielerin und pro Training.
// Gezählt werden vergangene Trainings (bis heute), bei denen die Anwesenheit eingetragen ist.
import { useMemo, useState } from 'react'
import { db, type TeamRow, type TrainingDocRow } from '../data/db'
import { useLive } from '../data/useLive'
import { t, type Lang, type TextKey } from '../i18n'
import { asTraining, usePlayers } from './TrainingPage'
import { fmtDate, isoToday, localeOf, parseIso, posGroup, POS_GROUPS, type TrainingData } from './model'

type Sort = 'pct' | 'name' | 'pos'

const go = (hash: string) => { window.location.hash = hash }
export function AttendanceStats({ lang, team }: { lang: Lang; team: TeamRow | null }) {
  const T = (k: TextKey, v?: Record<string, string | number>) => t(k, lang, v)
  const rows = useLive(() => db.tdocs.where('kind').equals('training').toArray(), [], [] as TrainingDocRow[])
  const roster = usePlayers(team?.id ?? null, true)
  // Zeitraum: leer = alles
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sort, setSort] = useState<Sort>('pct')
  const [open, setOpen] = useState<string | null>(null)

  const today = isoToday()
  const sessions = useMemo(() => rows
    .filter((r) => !r.deleted && (!team || !r.team_id || r.team_id === team.id))
    .map((r) => ({ id: r.id, d: asTraining(r.data) }))
    .filter((x) => x.d.date && x.d.date <= today && (!from || x.d.date >= from) && (!to || x.d.date <= to) && Object.values(x.d.att).some((a) => a?.s))
    .sort((a, b) => (a.d.date + a.d.start).localeCompare(b.d.date + b.d.start)), [rows, team, today, from, to])

  // aktuelle Spielerinnen + archivierte, die im Zeitraum eingetragen sind
  const players = useMemo(() => roster.filter((p) => !p.archived || sessions.some((x) => x.d.att[p.id]?.s)), [roster, sessions])
  const active = players.filter((p) => !p.archived).length || players.length

  const stats = useMemo(() => players.map((p) => {
    let yes = 0, no = 0, maybe = 0, none = 0
    const reasons: Record<string, number> = {}
    const missed: { id: string; d: TrainingData; s: string; r?: string }[] = []
    for (const x of sessions) {
      const a = x.d.att[p.id]
      const s = a?.s ?? ''
      if (s === 'yes') yes++
      else if (s === 'no' || s === 'maybe') {
        if (s === 'no') no++; else maybe++
        const r = a?.r?.trim()
        if (r) reasons[r.toLowerCase()] = (reasons[r.toLowerCase()] ?? 0) + 1
        missed.push({ id: x.id, d: x.d, s, r })
      } else none++
    }
    const counted = yes + no + maybe
    const pct = counted ? Math.round((yes / counted) * 100) : null
    const top = Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 3)
    return { p, yes, no, maybe, none, counted, pct, top, missed: missed.reverse() }
  }), [players, sessions])

  const sorted = [...stats].sort((a, b) =>
    sort === 'name' ? a.p.name.localeCompare(b.p.name)
      : sort === 'pos' ? POS_GROUPS.indexOf(posGroup(a.p.position)) - POS_GROUPS.indexOf(posGroup(b.p.position)) || (a.p.number ?? 999) - (b.p.number ?? 999)
      : (b.pct ?? -1) - (a.pct ?? -1) || a.p.name.localeCompare(b.p.name))

  // Kadergröße je Training: aktuelle Spielerinnen + archivierte, die damals eingetragen waren
  const perSession = sessions.map((x) => ({ ...x, yes: players.filter((p) => x.d.att[p.id]?.s === 'yes').length, size: players.filter((p) => !p.archived || x.d.att[p.id]?.s).length }))
  const avgYes = perSession.length ? perSession.reduce((s, x) => s + x.yes, 0) / perSession.length : 0
  const avgPct = perSession.length ? Math.round((perSession.reduce((s, x) => s + x.yes / Math.max(x.size, 1), 0) / perSession.length) * 100) : 0
  const avgSize = perSession.length ? Math.round(perSession.reduce((s, x) => s + x.size, 0) / perSession.length) : active
  const maxYes = Math.max(...perSession.map((x) => x.size), 1)
  const tone = (pct: number | null) => (pct == null ? '' : pct >= 85 ? 'good' : pct >= 70 ? 'mid' : 'low')

  return (
    <div className="tp-page st">
      <div className="tp-page-head">
        <div><div className="tp-kicker">{team?.name || T('tr.nav')}</div><h1>{T('st.title')}</h1></div>
        <div className="st-range">
          <label><span>{T('st.from')}</span><input type="date" value={from} max={to || today} onChange={(e) => setFrom(e.target.value)} /></label>
          <label><span>{T('st.to')}</span><input type="date" value={to} min={from || undefined} max={today} onChange={(e) => setTo(e.target.value)} /></label>
          {(from || to) && <button className="tp-btn small ghost" onClick={() => { setFrom(''); setTo('') }}>{T('st.all')}</button>}
        </div>
      </div>

      {!players.length ? (
        <div className="tp-empty"><p>{T('tr.noPlayers')}</p></div>
      ) : !sessions.length ? (
        <div className="tp-empty"><p>{T('st.none')}</p></div>
      ) : (
        <>
          <div className="st-kpis">
            <div className="st-kpi"><b>{sessions.length}</b><span>{T('st.sessions')}</span></div>
            <div className={'st-kpi ' + tone(avgPct)}><b>{avgPct}%</b><span>{T('st.avg')}</span></div>
            <div className="st-kpi"><b>{avgYes.toFixed(1).replace('.', lang === 'en' ? '.' : ',')}</b><span>{T('st.avgPlayers', { n: avgSize })}</span></div>
          </div>

          <section className="tp-card st-chart">
            <div className="st-chart-head">{T('st.perSession')}</div>
            <div className="st-bars">
              {perSession.slice(-30).map((x) => {
                const d = parseIso(x.d.date)
                return (
                  <button key={x.id} className="st-bar" title={`${fmtDate(x.d.date, lang)} · ${x.yes}/${x.size}`} onClick={() => go('#/training/' + x.id)}>
                    <span className="st-bar-n">{x.yes}</span>
                    <span className="st-bar-col"><i className={tone(Math.round((x.yes / Math.max(x.size, 1)) * 100))} style={{ height: `${Math.max(4, (x.yes / maxYes) * 100)}%` }} /></span>
                    <span className="st-bar-d">{d?.toLocaleDateString(localeOf(lang), { day: 'numeric', month: 'numeric' })}</span>
                  </button>
                )
              })}
            </div>
          </section>

          <section className="tp-card st-table">
            <div className="st-row st-head">
              <span />
              <button className={sort === 'name' ? 'on' : ''} onClick={() => setSort('name')}>{T('st.sortName')}</button>
              <button className={sort === 'pct' ? 'on' : ''} onClick={() => setSort('pct')}>{T('st.sortPct')}</button>
              <span className="st-col-abs">✕ / ?</span>
              <span className="st-col-why">{T('st.reasons')}</span>
            </div>
            {sorted.map((s) => (
              <div key={s.p.id} className={'st-item' + (open === s.p.id ? ' open' : '')}>
                <button className="st-row" onClick={() => setOpen(open === s.p.id ? null : s.p.id)}>
                  <span className={'tp-pos g-' + posGroup(s.p.position)} onClick={(e) => { e.stopPropagation(); setSort('pos') }}>{s.p.position || (s.p.number ?? '')}</span>
                  <span className="st-name">{s.p.name || '—'}{s.p.archived && <small className="tp-arch">{T('team.archivedTag')}</small>}</span>
                  <span className="st-pct">
                    <span className="st-meter"><i className={tone(s.pct)} style={{ width: `${s.pct ?? 0}%` }} /></span>
                    <b className={tone(s.pct)}>{s.pct == null ? '–' : s.pct + '%'}</b>
                    <small>{s.yes}/{s.counted}</small>
                  </span>
                  <span className="st-col-abs"><i className="no">{s.no}</i> <i className="maybe">{s.maybe}</i></span>
                  <span className="st-col-why">
                    {s.top.map(([r, n]) => <em key={r}>{r.charAt(0).toUpperCase() + r.slice(1)} <small>{n}×</small></em>)}
                    {s.none > 0 && <small className="tp-muted">{T('st.noInfo', { n: s.none })}</small>}
                  </span>
                </button>
                {open === s.p.id && (
                  <div className="st-detail">
                    {s.missed.length ? s.missed.map((m) => (
                      <button key={m.id} className="st-miss" onClick={() => go('#/training/' + m.id)}>
                        <i className={m.s === 'no' ? 'no' : 'maybe'}>{m.s === 'no' ? '✕' : '?'}</i>
                        <span>{fmtDate(m.d.date, lang, false)}</span>
                        <small>{m.r || '–'}</small>
                      </button>
                    )) : <p className="tp-muted small">{T('st.neverMissed')}</p>}
                  </div>
                )}
              </div>
            ))}
          </section>
          <p className="tp-muted small st-note">{T('st.note')}</p>
        </>
      )}
    </div>
  )
}
