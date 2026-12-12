// Startseite nach dem Anmelden: Kacheln für Grafiken, Trainings, Kader und Playbooks.
import { useMemo } from 'react'
import { db, createBoard, type BoardRow, type PlaybookRow, type PlayerRow, type RoleRow, type TrainingDocRow } from '../data/db'
import { useLive } from '../data/useLive'
import { makeRoster } from '../data/roster'
import { t, type Lang, type TextKey } from '../i18n'
import { EMPTY_DOC } from '../model'
import { Thumb } from '../library/Library'
import { asTraining, createTraining, usePlayers, useTeam } from '../training/TrainingPage'
import { attCounts, fmtDate, isoToday, parseIso, localeOf } from '../training/model'
import './home.css'

interface Props {
  lang: Lang
  setLang: (l: Lang) => void
  email: string
  syncBadge: React.ReactNode
  onLogout: () => void
  installPrompt: (() => void) | null
}

const go = (hash: string) => { window.location.hash = hash }

export function Home({ lang, setLang, email, syncBadge, onLogout, installPrompt }: Props) {
  const T = (k: TextKey, v?: Record<string, string | number>) => t(k, lang, v)
  // "Einzahl|Mehrzahl"
  const N = (k: TextKey, n: number) => { const [one, many] = T(k, { n }).split('|'); return n === 1 ? one : (many ?? one) }
  const { team } = useTeam()
  const players = usePlayers(team?.id ?? null)
  const boards = useLive(() => db.boards.toArray().then((b) => b.filter((x) => !x.deleted).sort((a, b) => b.updated_at.localeCompare(a.updated_at))), [], [] as BoardRow[])
  const allPlayers = useLive(() => db.players.toArray(), [], [] as PlayerRow[])
  const roles = useLive(() => db.roles.toArray(), [], [] as RoleRow[])
  const roster = useMemo(() => makeRoster(allPlayers, roles), [allPlayers, roles])
  const books = useLive(() => db.playbooks.toArray().then((a) => a.filter((b) => !b.deleted)), [], [] as PlaybookRow[])
  const trainings = useLive(() => db.tdocs.where('kind').equals('training').toArray(), [], [] as TrainingDocRow[])

  const myBooks = books.filter((b) => !team || !b.team_id || b.team_id === team.id).sort((a, b) => a.name.localeCompare(b.name))
  const anims = boards.filter((b) => b.kind === 'animation').length
  const list = trainings.filter((r) => !r.deleted && (!team || !r.team_id || r.team_id === team.id)).map((r) => ({ id: r.id, d: asTraining(r.data) }))
  const today = isoToday()
  const next = list.filter((x) => x.d.date >= today).sort((a, b) => (a.d.date + a.d.start).localeCompare(b.d.date + b.d.start))[0]
  const last = next ? null : list.sort((a, b) => (b.d.date + b.d.start).localeCompare(a.d.date + a.d.start))[0]
  const shown = next ?? last

  const newGraphic = async () => { const row = await createBoard({ ...EMPTY_DOC }, '', null); go('#/g/' + row.id) }
  const newTraining = async () => go('#/training/' + await createTraining(team?.id ?? null))
  const now = new Date()

  return (
    <div className="home">
      <div className="home-scroll">
        <header className="home-top">
          <div className="home-brand">
            <div className="lib-logo">
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#fff" strokeWidth="1.6"><rect x="2" y="3" width="16" height="14" rx="1.5" /><line x1="10" y1="3" x2="10" y2="17" /><circle cx="10" cy="10" r="2.6" /></svg>
            </div>
            {T('app.title')}
          </div>
          <div className="home-top-right">
            {syncBadge}
            <div className="lang">
              {(['de', 'fr', 'en'] as Lang[]).map((l) => (
                <button key={l} className={'chip small' + (lang === l ? ' on' : '')} onClick={() => setLang(l)}>{l.toUpperCase()}</button>
              ))}
            </div>
          </div>
        </header>

        <div className="home-hello">
          <div className="home-kicker">{now.toLocaleDateString(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <h1>{team?.name || T('home.hello')}</h1>
        </div>

        <div className="home-grid">
          {/* Grafiken & Animationen */}
          <section className="home-tile t-boards" onClick={() => go('#/library')}>
            <TileHead icon={ICONS.board} title={T('home.boards')} sub={boards.length ? [N('home.graphics', boards.length - anims), anims ? N('home.anims', anims) : ''].filter(Boolean).join(' · ') : T('home.noBoards')} />
            {boards.length > 0 && (
              <div className="home-thumbs">
                {boards.slice(0, 3).map((b) => (
                  <button key={b.id} className="home-thumb" title={b.title || T('label.untitled')} onClick={(e) => { e.stopPropagation(); go('#/g/' + b.id) }}>
                    <Thumb doc={b.data} roster={roster} />
                    <span>{b.title || T('label.untitled')}</span>
                  </button>
                ))}
              </div>
            )}
            <TileFoot open={T('home.toLibrary')} action={'+ ' + T('lib.newGraphic')} onAction={newGraphic} />
          </section>

          {/* Trainings */}
          <section className="home-tile t-train" onClick={() => go('#/training')}>
            <TileHead icon={ICONS.calendar} title={T('tr.nav')} sub={list.length ? N('home.trainingsCount', list.length) : T('home.noTraining')} />
            {shown && (() => {
              const d = parseIso(shown.d.date)
              const c = attCounts(shown.d, players)
              return (
                <button className="home-next" onClick={(e) => { e.stopPropagation(); go('#/training/' + shown.id) }}>
                  <span className="home-next-date">
                    <small>{d?.toLocaleDateString(localeOf(lang), { weekday: 'short' })}</small>
                    <b>{d?.getDate() ?? '?'}</b>
                    <small>{d?.toLocaleDateString(localeOf(lang), { month: 'short' })}</small>
                  </span>
                  <span className="home-next-info">
                    <small>{next ? (shown.d.date === today ? T('home.today') : T('home.next')) : T('home.last')}</small>
                    <b>{shown.d.focus || fmtDate(shown.d.date, lang)}</b>
                    <span>
                      {[shown.d.start, T('tr.exCount', { n: shown.d.exercises.length })].filter(Boolean).join(' · ')}
                      {players.length > 0 && <> · <i className="yes">✓ {c.yes}</i>{c.no > 0 && <> <i className="no">✕ {c.no}</i></>}</>}
                    </span>
                  </span>
                </button>
              )
            })()}
            <TileFoot open={T('home.allTrainings')} action={'+ ' + T('tr.new')} onAction={newTraining} />
          </section>

          {/* Kader */}
          <section className="home-tile t-squad" onClick={() => go('#/team/roster')}>
            <TileHead icon={ICONS.users} title={T('team.roster')} sub={players.length ? N('home.playersCount', players.length) : T('home.noPlayers')} />
            {players.length > 0 && (
              <div className="home-faces">
                {players.slice(0, 12).map((p) => (
                  <span key={p.id} className="home-face" title={p.name}>
                    {p.photo ? <img src={p.photo} alt="" /> : <b>{p.number ?? initials(p.name)}</b>}
                  </span>
                ))}
                {players.length > 12 && <span className="home-face more">+{players.length - 12}</span>}
              </div>
            )}
            <TileFoot open={T('home.toSquad')} />
          </section>

          {/* Playbooks */}
          <section className="home-tile t-books" onClick={() => go('#/team/playbooks')}>
            <TileHead icon={ICONS.book} title={T('team.playbooks')} sub={myBooks.length ? N('home.booksCount', myBooks.length) : T('home.noBooks')} />
            {myBooks.length > 0 && (
              <div className="home-books">
                {myBooks.slice(0, 4).map((b) => <span key={b.id} className="home-book">{b.name}</span>)}
              </div>
            )}
            <TileFoot open={T('home.toBooks')} />
          </section>
        </div>

        <footer className="home-foot">
          {installPrompt && <button className="chip" onClick={installPrompt}>{T('lib.install')}</button>}
          <span className="home-user">{email}</span>
          <button className="link" onClick={onLogout}>{T('lib.logout')}</button>
        </footer>
      </div>
    </div>
  )
}

function TileHead({ icon, title, sub }: { icon: string; title: string; sub: string }) {
  return (
    <div className="home-tile-head">
      <span className="home-ic" dangerouslySetInnerHTML={{ __html: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>` }} />
      <div>
        <h2>{title}</h2>
        <p>{sub}</p>
      </div>
    </div>
  )
}

function TileFoot({ open, action, onAction }: { open: string; action?: string; onAction?: () => void }) {
  return (
    <div className="home-tile-foot">
      <span className="home-open">{open} <span aria-hidden>→</span></span>
      {action && onAction && <button className="primary small" onClick={(e) => { e.stopPropagation(); onAction() }}>{action}</button>}
    </div>
  )
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join('')

const ICONS = {
  board: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M12 4v16"/><circle cx="12" cy="12" r="3"/><path d="M2 9h3v6H2M22 9h-3v6h3"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="M8 14h2M14 14h2M8 18h2"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  book: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M9 7h7M9 11h5"/>',
}
