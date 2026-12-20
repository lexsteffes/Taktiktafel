// Die App als Ganzes: Anmeldung -> Startseite -> Bibliothek/Editor, Trainings, Kader, Playbooks.
// Welche Seite offen ist, steht in der Adresse (#/g/<id>), damit "Zurück" funktioniert.

import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { db, clearLocal, createBoard, updateBoard, type BoardRow } from './data/db'
import { lastError, onSyncState, resetSyncMarks, scheduleSync, startAutoSync, syncNow, type SyncState } from './data/sync'
import { t, type Lang } from './i18n'
import { Login } from './auth/Login'
import { Library } from './library/Library'
import { Editor } from './editor/Editor'
import { TeamPage } from './team/TeamPage'
import { TrainingEditor, TrainingPage } from './training/TrainingPage'
import { Home } from './home/Home'
import { EMPTY_DOC, type BoardDoc } from './model'

// Für "Als App installieren" am PC/Mac (Chrome, Edge)
interface InstallEvent extends Event { prompt: () => Promise<void> }

function useHashRoute() {
  const [hash, setHash] = useState(window.location.hash)
  useEffect(() => {
    const on = () => setHash(window.location.hash)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  if (hash === '#/library') return 'library'
  const tm = hash.match(/^#\/team(?:\/(team|roster|playbooks))?$/)
  if (tm) return 'team' + (tm[1] ? ':' + tm[1] : '')
  if (hash === '#/training') return 'training'
  const tr = hash.match(/^#\/training\/(.+)$/)
  if (tr) return 'training:' + tr[1]
  const m = hash.match(/^#\/g\/(.+)$/)
  return m ? m[1] : null
}

export default function App() {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem('taktiktafel.lang') as Lang) || 'de')
  const setLang = (l: Lang) => { setLangState(l); try { localStorage.setItem('taktiktafel.lang', l) } catch { /* egal */ } }
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [sync, setSync] = useState<SyncState>('idle')
  const [install, setInstall] = useState<InstallEvent | null>(null)
  const boardId = useHashRoute()

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => onSyncState(setSync), [])

  useEffect(() => {
    const on = (e: Event) => { e.preventDefault(); setInstall(e as InstallEvent) }
    window.addEventListener('beforeinstallprompt', on)
    return () => window.removeEventListener('beforeinstallprompt', on)
  }, [])

  // Angemeldet: alten Entwurf übernehmen und automatischen Abgleich starten
  const userId = session?.user.id
  useEffect(() => {
    if (!userId) return
    const old = localStorage.getItem('taktiktafel.entwurf')
    if (old) {
      try {
        const d = JSON.parse(old) as BoardDoc
        if (d.objects?.length) createBoard({ ...EMPTY_DOC, ...d }, 'Entwurf', null)
      } catch { /* kaputt – ignorieren */ }
      localStorage.removeItem('taktiktafel.entwurf')
    }
    return startAutoSync()
  }, [userId])

  const logout = async () => {
    await syncNow()
    // Nie Daten löschen, die noch nicht in der Cloud sind
    const tables = [db.folders, db.boards, db.players, db.playbooks, db.roles, db.teams, db.tdocs, db.timages]
    const open = (await Promise.all(tables.map((t) => t.where('dirty').equals(1).count()))).reduce((a, b) => a + b, 0)
    if (open > 0 && !window.confirm(t('lib.logoutUnsynced', lang, { n: open }))) return
    if (userId) resetSyncMarks(userId)
    await clearLocal()
    await supabase.auth.signOut()
    window.location.hash = ''
  }

  const badge = <SyncBadge state={sync} lang={lang} />

  if (session === undefined) return <div className="splash" />
  if (!session) return <Login lang={lang} setLang={setLang} />

  if (boardId === 'training') return <TrainingPage lang={lang} syncBadge={badge} />
  if (boardId?.startsWith('training:')) {
    const tid = boardId.slice(9)
    return <TrainingEditor key={tid} id={tid} lang={lang} syncBadge={badge} />
  }
  if (boardId?.startsWith('team')) {
    const tab = boardId.split(':')[1] as 'team' | 'roster' | 'playbooks' | undefined
    return <TeamPage key={boardId} lang={lang} initialTab={tab} onBack={() => { window.location.hash = '' }} syncBadge={badge} />
  }
  if (boardId === 'library') {
    return (
      <Library
        lang={lang} syncBadge={badge}
        onOpen={(id) => { window.location.hash = `#/g/${id}` }}
        onBack={() => { window.location.hash = '' }}
      />
    )
  }
  if (boardId) {
    return <EditorPage key={boardId} id={boardId} lang={lang} setLang={setLang} badge={badge} />
  }
  return (
    <Home
      lang={lang} setLang={setLang} email={session.user.email ?? ''} syncBadge={badge} onLogout={logout}
      installPrompt={install ? () => { install.prompt(); setInstall(null) } : null}
    />
  )
}

// Lädt eine Grafik aus der lokalen Datenbank und öffnet den Editor
function EditorPage({ id, lang, setLang, badge }: { id: string; lang: Lang; setLang: (l: Lang) => void; badge: React.ReactNode }) {
  const [row, setRow] = useState<BoardRow | null | undefined>(undefined)
  useEffect(() => { db.boards.get(id).then((r) => setRow(r ?? null)) }, [id])
  const onSave = useCallback((data: BoardDoc) => {
    updateBoard(id, { data, kind: (data.steps?.length ?? 0) > 1 ? 'animation' : 'graphic' }).then(() => scheduleSync())
  }, [id])
  // neuer Titel gilt sofort (auch für den Dateinamen beim Export)
  const onRename = useCallback((title: string) => { setRow((r) => (r ? { ...r, title } : r)); updateBoard(id, { title }).then(() => scheduleSync()) }, [id])
  const back = () => { window.location.hash = '#/library' }

  if (row === undefined) return <div className="splash" />
  if (row === null) {
    return (
      <div className="splash">
        <p>{t('lib.empty', lang)}</p>
        <button className="primary" onClick={back}>{t('nav.library', lang)}</button>
      </div>
    )
  }
  return (
    <Editor
      initial={{ ...EMPTY_DOC, ...row.data }} title={row.title} lang={lang} setLang={setLang}
      onBack={back} onSave={onSave} onRename={onRename} syncBadge={badge}
    />
  )
}

function SyncBadge({ state, lang }: { state: SyncState; lang: Lang }) {
  return (
    <span className={'sync sync-' + state} title={t(`sync.${state}`, lang)} role="button" tabIndex={0}
      onClick={() => { if (state === 'error') window.alert(lastError); else syncNow() }}>
      <span className="sync-dot" />
      <span className="sync-text">{t(`sync.${state}`, lang)}</span>
    </span>
  )
}
